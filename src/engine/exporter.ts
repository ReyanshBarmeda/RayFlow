import type {
  ExportResolution,
  ExportResult,
  RecordingSession,
  ZoomKeyframe,
} from '../types';
import { fadeEnvelope } from './audio';
import { clamp, ratioOf } from './format';
import type { CanvasRenderer } from './renderer';

export interface ExportOptions {
  session: RecordingSession;
  settings: import('../types').ProjectSettings;
  zooms: ZoomKeyframe[];
  renderer: CanvasRenderer;
  video: HTMLVideoElement;
  webcam?: HTMLVideoElement | null;
  music?: HTMLAudioElement | null;
  /** Target output size; defaults to 1080p. */
  resolution?: ExportResolution;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

interface AudioHub {
  context: AudioContext;
  destination: MediaStreamAudioDestinationNode;
  /** Speaker monitoring path; muted while the export records the canvas. */
  monitor: GainNode;
  sources: WeakSet<HTMLMediaElement>;
}

let hub: AudioHub | null = null;

function ensureAudioHub(): AudioHub | null {
  try {
    if (hub && hub.context.state !== 'closed') return hub;
    const AudioCtor: typeof AudioContext =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const context = new AudioCtor();
    const destination = context.createMediaStreamDestination();
    const monitor = context.createGain();
    monitor.gain.value = 1;
    monitor.connect(context.destination);
    hub = { context, destination, monitor, sources: new WeakSet() };
    return hub;
  } catch (error) {
    console.warn('Audio mixing unavailable, exporting video only.', error);
    return null;
  }
}

function attachElement(audio: AudioHub, element: HTMLMediaElement): boolean {
  if (audio.sources.has(element)) return true;
  try {
    const source = audio.context.createMediaElementSource(element);
    source.connect(audio.destination);
    source.connect(audio.monitor);
    audio.sources.add(element);
    return true;
  } catch (error) {
    console.warn('Could not route audio element into the export.', error);
    return false;
  }
}

// MP4 (H.264 + AAC) is the only delivery format. Chromium negotiates the
// profile/level it can actually encode, so these are capability probes.
const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
];

const RESOLUTION_LONG_EDGE: Record<ExportResolution, number> = {
  '4k': 3840,
  '2k': 2560,
  '1080': 1920,
};

const RESOLUTION_SHORT_EDGE: Record<ExportResolution, number> = {
  '4k': 2160,
  '2k': 1440,
  '1080': 1080,
};

const VIDEO_BITRATE: Record<ExportResolution, number> = {
  '4k': 40_000_000,
  '2k': 20_000_000,
  '1080': 10_000_000,
};

function createRecorder(
  stream: MediaStream,
  withAudio: boolean,
  resolution: ExportResolution,
): { recorder: MediaRecorder; mimeType: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const mimeType of MIME_CANDIDATES) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    try {
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: VIDEO_BITRATE[resolution],
        ...(withAudio ? { audioBitsPerSecond: 192_000 } : {}),
      });
      return { recorder, mimeType };
    } catch (error) {
      console.warn(`MediaRecorder rejected ${mimeType}`, error);
    }
  }
  return null;
}

/**
 * Maps the project aspect ratio onto the chosen delivery tier. Landscape uses
 * the long edge for width, portrait uses it for height, and square uses the
 * short edge so a 1:1 "4K" clip is 2160×2160 rather than 3840×3840.
 */
export function exportDimensions(
  aspectRatio: string,
  videoWidth: number,
  videoHeight: number,
  resolution: ExportResolution,
) {
  const ratio = ratioOf(aspectRatio, videoWidth / Math.max(1, videoHeight));
  const long = RESOLUTION_LONG_EDGE[resolution];
  const short = RESOLUTION_SHORT_EDGE[resolution];
  if (Math.abs(ratio - 1) < 0.001) return { width: short, height: short };
  if (ratio > 1) {
    const height = Math.round(long / ratio);
    return { width: long, height: height - (height % 2) };
  }
  const width = Math.round(long * ratio);
  return { width: width - (width % 2), height: long };
}

function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  if (Math.abs(video.currentTime - time) < 0.001) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('The recorded video could not be seeked.'));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, 2500);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    video.currentTime = time;
  });
}

function waitForMedia(element: HTMLMediaElement, timeout = 3000): Promise<void> {
  if (element.readyState >= 2) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timer);
      element.removeEventListener('loadeddata', finish);
      element.removeEventListener('canplay', finish);
      element.removeEventListener('error', finish);
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const timer = window.setTimeout(finish, timeout);
    element.addEventListener('loadeddata', finish);
    element.addEventListener('canplay', finish);
    element.addEventListener('error', finish);
  });
}

/**
 * Renders the canvas pipeline in real time from trimStart → trimEnd while
 * MediaRecorder captures canvas.captureStream(60) plus the recording's audio.
 * The exact same CanvasRenderer used for the preview drives the export, so the
 * output file matches what the user sees frame for frame.
 */
export async function exportVideo(options: ExportOptions): Promise<ExportResult> {
  const {
    session,
    settings,
    zooms,
    renderer,
    video,
    webcam,
    music,
    resolution = '1080',
    onProgress,
    signal,
  } = options;

  if (!renderer || !video) throw new Error('Nothing to export yet.');
  if (video.readyState < 2) throw new Error('The recording is still loading. Try again in a moment.');

  const duration = session.duration;
  const start = clamp(settings.trimStart, 0, Math.max(0, duration - 0.2));
  const end = clamp(settings.trimEnd || duration, start + 0.2, duration);
  if (end - start < 0.2) throw new Error('The trimmed clip is too short to export.');

  const previous = { width: renderer.width, height: renderer.height, dpr: renderer.dpr };
  const { width, height } = exportDimensions(
    settings.aspectRatio,
    video.videoWidth,
    video.videoHeight,
    resolution,
  );
  renderer.setOutputSize(width, height);
  renderer.setZooms(zooms);
  renderer.setWebcam(webcam ?? null);

  const hasRecordingAudio = session.hasSystemAudio || session.hasMic;
  const withAudio = (hasRecordingAudio || Boolean(music)) && !settings.muted;
  const audio = withAudio ? ensureAudioHub() : null;
  let recordAudioAttached = false;
  let musicAudioAttached = false;
  if (audio) {
    await audio.context.resume().catch(() => undefined);
    audio.monitor.gain.value = 0;
    recordAudioAttached = hasRecordingAudio ? attachElement(audio, video) : false;
    musicAudioAttached = music ? attachElement(audio, music) : false;
  }
  const hasAudioTrack = Boolean(audio && (recordAudioAttached || musicAudioAttached));

  video.pause();
  video.muted = !recordAudioAttached;
  video.volume = settings.muted ? 0 : clamp(settings.volume, 0, 1);
  video.playbackRate = 1;
  await seekTo(video, start);
  if (music) {
    music.pause();
    music.loop = settings.musicLoop;
    music.playbackRate = 1;
    music.muted = !musicAudioAttached;
    music.volume = settings.muted ? 0 : clamp(settings.musicVolume, 0, 1);
    await waitForMedia(music, 3000);
    try {
      music.currentTime = clamp(settings.musicStart, 0, Math.max(0, music.duration - 0.01));
    } catch {
      /* music may not be seekable yet */
    }
  }
  if (webcam) {
    webcam.pause();
    webcam.playbackRate = 1;
    try {
      webcam.currentTime = start;
    } catch {
      /* webcam may not be seekable yet */
    }
  }
  renderer.snap(start);
  renderer.render(start, 0);

  const canvasStream = renderer.element.captureStream(60);
  const stream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...(hasAudioTrack && audio ? audio.destination.stream.getAudioTracks() : []),
  ]);

  const created = createRecorder(stream, hasAudioTrack, resolution);
  if (!created) {
    renderer.resize(previous.width, previous.height, previous.dpr);
    throw new Error('MP4 export is not supported by this build. Update RayFlow and try again.');
  }
  const { recorder, mimeType } = created;
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  renderer.externallyDriven = true;
  recorder.start(250);

  let blob: Blob | null = null;
  try {
    await video.play();
    if (webcam) await webcam.play().catch(() => undefined);
    if (music && musicAudioAttached) await music.play().catch(() => undefined);
    await new Promise<void>((resolve, reject) => {
      let last = performance.now();
      let frame = 0;
      const step = () => {
        if (signal?.aborted) {
          reject(new DOMException('Export cancelled', 'AbortError'));
          return;
        }
        const now = performance.now();
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const time = video.currentTime;
        const envelope = fadeEnvelope(
          time,
          start,
          end,
          settings.audioFadeIn,
          settings.audioFadeOut,
        );
        video.volume = settings.muted ? 0 : clamp(settings.volume * envelope, 0, 1);
        if (music && musicAudioAttached) {
          const musicEnvelope = fadeEnvelope(
            time,
            start,
            end,
            settings.musicFadeIn,
            settings.musicFadeOut,
          );
          music.volume = settings.muted
            ? 0
            : clamp(settings.musicVolume * musicEnvelope, 0, 1);
          if (!settings.musicLoop && music.currentTime >= music.duration - 0.03 && !music.paused) {
            music.pause();
          }
        }
        renderer.render(time, dt);
        onProgress?.(clamp((time - start) / Math.max(0.001, end - start), 0, 1));
        if (time >= end || video.ended) {
          resolve();
          return;
        }
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
      signal?.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
    });
  } finally {
    video.pause();
    webcam?.pause();
    music?.pause();
    if (audio) audio.monitor.gain.value = 1;
    if (recorder.state !== 'inactive') recorder.stop();
    blob = await stopped;
    // Only stop the canvas tracks. The shared audio destination stays alive for
    // preview audio and the next export.
    canvasStream.getTracks().forEach((track) => track.stop());
    renderer.externallyDriven = false;
    renderer.resize(previous.width, previous.height, previous.dpr);
    renderer.snap(start);
    video.muted = false;
    video.volume = settings.muted ? 0 : clamp(settings.volume, 0, 1);
    if (music) {
      music.muted = false;
      music.volume = settings.muted ? 0 : clamp(settings.musicVolume, 0, 1);
    }
  }

  if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
  onProgress?.(1);
  const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
  return {
    blob: blob ?? new Blob([], { type: mimeType }),
    mimeType,
    extension,
    duration: end - start,
    width,
    height,
  };
}
