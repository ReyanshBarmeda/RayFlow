import type { ClickEvent, PointerSample } from '../types';
import { clamp } from './format';
import { uid } from './zoom';

export interface RecorderStopResult {
  blob: Blob;
  mimeType: string;
  duration: number;
  clicks: ClickEvent[];
  pointers: PointerSample[];
  hasMic: boolean;
  hasSystemAudio: boolean;
  webcamBlob: Blob | null;
}

export interface RecorderOptions {
  includeMic: boolean;
  includeWebcam: boolean;
  /** Electron supplies the stream through the main-process display-media handler. */
  streamProvider?: () => Promise<MediaStream>;
}

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  for (const candidate of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return '';
}

function startSilentRecorder(stream: MediaStream): { recorder: MediaRecorder; chunks: BlobPart[] } | null {
  try {
    const mime = pickRecorderMime();
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.start(500);
    return { recorder, chunks };
  } catch {
    return null;
  }
}

/**
 * Screen capture + input telemetry.
 *
 * In the browser, pointer positions come from the preview surface. In Electron,
 * the main process streams real OS cursor coordinates and F9 click markers, so
 * zooms can follow the cursor outside the app window.
 */
export class ScreenRecorder {
  private displayStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  private webcamStream: MediaStream | null = null;
  private mixedAudio: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private recorder: MediaRecorder | null = null;
  private webcamRecorder: MediaRecorder | null = null;
  private webcamChunks: BlobPart[] = [];
  private chunks: Blob[] = [];
  private startedAt = 0;
  private startEpoch = 0;
  private clicks: ClickEvent[] = [];
  private pointers: PointerSample[] = [];
  private lastSampleAt = 0;
  private detachTelemetry: (() => void) | null = null;

  mimeType = '';
  hasMic = false;
  hasSystemAudio = false;
  onStreamEnded: (() => void) | null = null;

  get isRecording(): boolean {
    return this.recorder?.state === 'recording';
  }

  get elapsed(): number {
    if (!this.startedAt) return 0;
    return (performance.now() - this.startedAt) / 1000;
  }

  get previewStream(): MediaStream | null {
    return this.displayStream;
  }

  get webcamPreview(): MediaStream | null {
    return this.webcamStream;
  }

  get clickCount(): number {
    return this.clicks.length;
  }

  async start(options: RecorderOptions): Promise<MediaStream> {
    if (!options.streamProvider) {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
        throw new Error('Screen capture is not supported in this browser.');
      }
    }

    const displayStream = options.streamProvider
      ? await options.streamProvider()
      : await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 60, max: 60 } },
          audio: true,
        });
    this.displayStream = displayStream;
    this.hasSystemAudio = displayStream.getAudioTracks().length > 0;

    if (options.includeMic) {
      try {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        this.hasMic = this.micStream.getAudioTracks().length > 0;
      } catch (error) {
        console.warn('Microphone unavailable, continuing without it.', error);
        this.hasMic = false;
      }
    }

    if (options.includeWebcam) {
      try {
        this.webcamStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
          audio: false,
        });
        const webcam = startSilentRecorder(this.webcamStream);
        if (webcam) {
          this.webcamRecorder = webcam.recorder;
          this.webcamChunks = webcam.chunks;
        }
      } catch (error) {
        console.warn('Webcam unavailable, continuing without it.', error);
        this.webcamStream = null;
      }
    }

    this.mixedAudio = await this.buildMixedAudio(displayStream, this.micStream);

    const tracks: MediaStreamTrack[] = [...displayStream.getVideoTracks()];
    if (this.mixedAudio) tracks.push(...this.mixedAudio.getAudioTracks());
    const combined = new MediaStream(tracks);

    this.mimeType = pickRecorderMime();
    this.chunks = [];
    this.clicks = [];
    this.pointers = [];
    this.recorder = new MediaRecorder(combined, {
      ...(this.mimeType ? { mimeType: this.mimeType } : {}),
      videoBitsPerSecond: 12_000_000,
      audioBitsPerSecond: 128_000,
    });
    this.recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) this.chunks.push(event.data);
    };

    const videoTrack = displayStream.getVideoTracks()[0];
    videoTrack?.addEventListener('ended', () => this.onStreamEnded?.());

    this.startedAt = performance.now();
    this.startEpoch = Date.now();
    this.recorder.start(500);
    return displayStream;
  }

  /** Real OS cursor samples forwarded from Electron. */
  ingestSamples(samples: { epoch: number; x: number; y: number }[]) {
    if (!this.isRecording) return;
    const now = this.elapsed;
    for (const sample of samples) {
      const time = (sample.epoch - this.startEpoch) / 1000;
      if (time < 0 || time > now + 0.25) continue;
      this.pointers.push({
        time: Math.min(time, now),
        x: clamp(sample.x, 0, 1),
        y: clamp(sample.y, 0, 1),
      });
    }
  }

  /** F9 marker from Electron: a click made outside the preview surface. */
  ingestClick(sample: { epoch: number; x: number; y: number }) {
    if (!this.isRecording) return;
    const time = clamp((sample.epoch - this.startEpoch) / 1000, 0, this.elapsed);
    const x = clamp(sample.x, 0, 1);
    const y = clamp(sample.y, 0, 1);
    this.clicks.push({ id: uid('click'), time, x, y });
    this.pointers.push({ time, x, y });
  }

  /** Tracks pointer movement/clicks over the preview and stores normalized samples. */
  attachTelemetry(element: HTMLElement, video: HTMLVideoElement) {
    this.detachTelemetry?.();

    const toNormalized = (clientX: number, clientY: number) => {
      const rect = element.getBoundingClientRect();
      const vw = video.videoWidth || 16;
      const vh = video.videoHeight || 9;
      if (!rect.width || !rect.height) return null;
      const scale = Math.min(rect.width / vw, rect.height / vh);
      const drawW = vw * scale;
      const drawH = vh * scale;
      const offsetX = rect.left + (rect.width - drawW) / 2;
      const offsetY = rect.top + (rect.height - drawH) / 2;
      const x = (clientX - offsetX) / drawW;
      const y = (clientY - offsetY) / drawH;
      if (x < 0 || x > 1 || y < 0 || y > 1) return null;
      return { x: clamp(x, 0, 1), y: clamp(y, 0, 1) };
    };

    const onMove = (event: PointerEvent) => {
      if (!this.isRecording) return;
      const now = performance.now();
      if (now - this.lastSampleAt < 40) return;
      const point = toNormalized(event.clientX, event.clientY);
      if (!point) return;
      this.lastSampleAt = now;
      this.pointers.push({ time: this.elapsed, x: point.x, y: point.y });
    };

    const onClick = (event: PointerEvent) => {
      if (!this.isRecording) return;
      const point = toNormalized(event.clientX, event.clientY);
      if (!point) return;
      const time = this.elapsed;
      this.clicks.push({ id: uid('click'), time, x: point.x, y: point.y });
      this.pointers.push({ time, x: point.x, y: point.y });
    };

    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerdown', onClick);
    this.detachTelemetry = () => {
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerdown', onClick);
    };
  }

  async stop(): Promise<RecorderStopResult> {
    const recorder = this.recorder;
    if (!recorder) throw new Error('Recorder has not been started.');
    const duration = this.elapsed;

    const blob = await new Promise<Blob>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Recorder did not flush in time.')), 8000);
      recorder.onstop = () => {
        window.clearTimeout(timeout);
        resolve(new Blob(this.chunks, { type: this.mimeType || 'video/webm' }));
      };
      if (recorder.state === 'inactive') {
        window.clearTimeout(timeout);
        resolve(new Blob(this.chunks, { type: this.mimeType || 'video/webm' }));
        return;
      }
      recorder.stop();
    });

    let webcamBlob: Blob | null = null;
    if (this.webcamRecorder && this.webcamRecorder.state !== 'inactive') {
      webcamBlob = await new Promise<Blob>((resolve) => {
        this.webcamRecorder!.onstop = () =>
          resolve(new Blob(this.webcamChunks, { type: this.webcamRecorder!.mimeType || 'video/webm' }));
        this.webcamRecorder!.stop();
      });
    }

    const result: RecorderStopResult = {
      blob,
      mimeType: this.mimeType || blob.type || 'video/webm',
      duration,
      clicks: [...this.clicks].sort((a, b) => a.time - b.time),
      pointers: [...this.pointers].sort((a, b) => a.time - b.time),
      hasMic: this.hasMic,
      hasSystemAudio: this.hasSystemAudio,
      webcamBlob,
    };
    this.cleanup();
    return result;
  }

  private async buildMixedAudio(
    display: MediaStream,
    mic: MediaStream | null,
  ): Promise<MediaStream | null> {
    const systemAudio = display.getAudioTracks();
    if (!systemAudio.length && !mic) return null;
    try {
      const AudioCtor: typeof AudioContext =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const context = new AudioCtor();
      await context.resume().catch(() => undefined);
      const destination = context.createMediaStreamDestination();

      if (systemAudio.length) {
        const source = context.createMediaStreamSource(new MediaStream(systemAudio));
        source.connect(destination);
      }
      if (mic) {
        const source = context.createMediaStreamSource(mic);
        const gain = context.createGain();
        gain.gain.value = 1;
        source.connect(gain).connect(destination);
      }
      this.audioContext = context;
      return destination.stream;
    } catch (error) {
      console.warn('Audio mixing failed, recording video only.', error);
      return null;
    }
  }

  private cleanup() {
    this.detachTelemetry?.();
    this.detachTelemetry = null;
    this.displayStream?.getTracks().forEach((track) => track.stop());
    this.micStream?.getTracks().forEach((track) => track.stop());
    this.webcamStream?.getTracks().forEach((track) => track.stop());
    this.mixedAudio?.getTracks().forEach((track) => track.stop());
    void this.audioContext?.close().catch(() => undefined);
    this.displayStream = null;
    this.micStream = null;
    this.webcamStream = null;
    this.mixedAudio = null;
    this.audioContext = null;
    this.recorder = null;
    this.webcamRecorder = null;
    this.webcamChunks = [];
    this.startedAt = 0;
  }
}
