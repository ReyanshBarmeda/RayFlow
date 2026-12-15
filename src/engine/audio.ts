import type { AudioAnalysis, MusicTrack, ProjectSettings } from '../types';
import { clamp } from './format';
import { uid } from './zoom';

let sharedContext: AudioContext | null = null;

/** Lazily creates one AudioContext for decoding and analysis. */
export function audioContext(): AudioContext | null {
  try {
    if (!sharedContext || sharedContext.state === 'closed') {
      const Ctor: typeof AudioContext =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      sharedContext = new Ctor();
    }
    return sharedContext;
  } catch {
    return null;
  }
}

const decodeCache = new WeakMap<Blob, Promise<AudioBuffer | null>>();

/** Decodes any audio-bearing blob (WebM/MP4/MP3/WAV) once and caches the result. */
export function decodeAudio(blob: Blob): Promise<AudioBuffer | null> {
  const cached = decodeCache.get(blob);
  if (cached) return cached;

  const promise = (async () => {
    const context = audioContext();
    if (!context) return null;
    try {
      const bytes = await blob.arrayBuffer();
      return await context.decodeAudioData(bytes.slice(0));
    } catch {
      return null;
    }
  })();

  decodeCache.set(blob, promise);
  return promise;
}

/** Normalized peak envelope suitable for a timeline waveform. */
export function computePeaks(buffer: AudioBuffer, buckets = 320): number[] {
  const count = Math.max(24, Math.min(1200, Math.round(buckets)));
  const bucketSize = Math.max(1, Math.floor(buffer.length / count));
  const channels = Math.min(2, buffer.numberOfChannels);
  const peaks = new Array<number>(count).fill(0);

  for (let channel = 0; channel < channels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let bucket = 0; bucket < count; bucket += 1) {
      const start = bucket * bucketSize;
      const end = Math.min(data.length, start + bucketSize);
      let peak = 0;
      for (let index = start; index < end; index += 4) {
        const value = Math.abs(data[index]);
        if (value > peak) peak = value;
      }
      if (peak > peaks[bucket]) peaks[bucket] = peak;
    }
  }

  const max = peaks.reduce((value, peak) => Math.max(value, peak), 0.0001);
  return peaks.map((peak) => Math.round(Math.sqrt(clamp(peak / max, 0, 1)) * 1000) / 1000);
}

/**
 * Finds the first and last audible window of a recording so the editor can
 * offer a one-click "trim silence" pass. Uses short RMS windows rather than
 * raw peaks, so a single transient does not keep a silent lead-in.
 */
export function detectSilence(
  buffer: AudioBuffer,
  thresholdDb = -47,
): { start: number; end: number } | null {
  const windowSeconds = 0.05;
  const windowLength = Math.max(1, Math.round(buffer.sampleRate * windowSeconds));
  const total = Math.floor(buffer.length / windowLength);
  if (!total) return null;
  const threshold = 10 ** (thresholdDb / 20);

  const windowRms = (index: number) => {
    const start = index * windowLength;
    const end = Math.min(buffer.length, start + windowLength);
    let sum = 0;
    let samples = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
      const data = buffer.getChannelData(channel);
      for (let sample = start; sample < end; sample += 2) {
        sum += data[sample] * data[sample];
        samples += 1;
      }
    }
    return Math.sqrt(sum / Math.max(1, samples));
  };

  let first = -1;
  let last = -1;
  for (let index = 0; index < total; index += 1) {
    if (windowRms(index) >= threshold) {
      if (first < 0) first = index;
      last = index;
    }
  }
  if (first < 0) return null;

  const start = Math.max(0, first * windowSeconds - 0.08);
  const end = Math.min(buffer.duration, (last + 1) * windowSeconds + 0.08);
  if (start <= 0.01 && end >= buffer.duration - 0.01) return null;
  return { start, end };
}

export async function analyzeRecording(blob: Blob): Promise<AudioAnalysis> {
  const buffer = await decodeAudio(blob);
  if (!buffer) return { peaks: [], silence: null };
  return {
    peaks: computePeaks(buffer, 360),
    silence: detectSilence(buffer),
  };
}

function probeDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    let settled = false;
    const finish = (value: number) => {
      if (settled) return;
      settled = true;
      audio.src = '';
      resolve(Number.isFinite(value) && value > 0 ? value : 0);
    };
    const timer = window.setTimeout(() => finish(audio.duration), 4000);
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => {
      window.clearTimeout(timer);
      finish(audio.duration);
    });
    audio.addEventListener('error', () => {
      window.clearTimeout(timer);
      finish(0);
    });
    audio.src = url;
  });
}

export async function createMusicTrack(file: File): Promise<MusicTrack> {
  const url = URL.createObjectURL(file);
  const buffer = await decodeAudio(file);
  const duration = buffer?.duration ?? (await probeDuration(url));
  return {
    id: uid('music'),
    name: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Background music',
    blob: file,
    url,
    duration,
    waveform: buffer ? computePeaks(buffer, 480) : [],
  };
}

/** Smooth fade multiplier for a clip-local time. */
export function fadeEnvelope(
  time: number,
  start: number,
  end: number,
  fadeIn: number,
  fadeOut: number,
): number {
  if (time < start || time > end) return 0;
  let value = 1;
  if (fadeIn > 0.001) {
    const progress = clamp((time - start) / fadeIn, 0, 1);
    value = Math.min(value, progress * progress * (3 - 2 * progress));
  }
  if (fadeOut > 0.001) {
    const progress = clamp((end - time) / fadeOut, 0, 1);
    value = Math.min(value, progress * progress * (3 - 2 * progress));
  }
  return clamp(value, 0, 1);
}

/** Timeline position inside the music track for a given project time. */
export function musicTimeAt(
  time: number,
  settings: ProjectSettings,
  musicDuration: number,
): number {
  if (musicDuration <= 0) return 0;
  const local = time - settings.trimStart + settings.musicStart;
  if (local <= 0) return 0;
  if (settings.musicLoop) return local % musicDuration;
  return Math.min(local, Math.max(0, musicDuration - 0.001));
}
