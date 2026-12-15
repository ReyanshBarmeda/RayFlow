import { useCallback, useEffect, useRef, useState } from 'react';
import { ScreenRecorder, type RecorderStopResult } from '../engine/recorder';
import { desktop } from '../desktop/bridge';

export type RecorderStatus = 'idle' | 'requesting' | 'recording' | 'stopping' | 'error';

export interface StartRecordingOptions {
  includeMic: boolean;
  includeWebcam: boolean;
  /** Electron supplies the stream through the main-process display-media handler. */
  streamProvider?: () => Promise<MediaStream>;
  /** Hide RayFlow itself while capturing a full screen so it cannot record its own preview. */
  hideSelf?: boolean;
}

function humanizeError(error: unknown): string {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
        return 'Screen capture permission was denied. Allow sharing and try again.';
      case 'NotFoundError':
        return 'No screen or window was selected.';
      case 'NotReadableError':
        return 'The screen could not be captured — it may be protected or in use.';
      case 'AbortError':
        return 'Screen selection was cancelled.';
      default:
        return error.message || 'Screen capture failed.';
    }
  }
  return error instanceof Error ? error.message : 'Screen capture failed.';
}

export function useRecorder(options?: { onAutoStop?: () => void }) {
  const recorderRef = useRef<ScreenRecorder | null>(null);
  const onAutoStopRef = useRef(options?.onAutoStop);
  onAutoStopRef.current = options?.onAutoStop;
  const cleanupsRef = useRef<Array<() => void>>([]);

  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [clickCount, setClickCount] = useState(0);

  const detachDesktop = useCallback(() => {
    cleanupsRef.current.forEach((cleanup) => cleanup());
    cleanupsRef.current = [];
    const bridge = desktop();
    if (bridge) {
      void bridge.stopCursorTracking().catch(() => undefined);
      void bridge.registerClickHotkey(false).catch(() => undefined);
      void bridge.setAppHidden(false).catch(() => undefined);
    }
  }, []);

  useEffect(() => detachDesktop, [detachDesktop]);

  useEffect(() => {
    if (status !== 'recording') return;
    const id = window.setInterval(() => {
      const recorder = recorderRef.current;
      if (!recorder) return;
      setElapsed(recorder.elapsed);
      setClickCount(recorder.clickCount);
    }, 200);
    return () => window.clearInterval(id);
  }, [status]);

  const start = useCallback(
    async (options: StartRecordingOptions) => {
      if (recorderRef.current) return;
      setError(null);
      setStatus('requesting');
      const recorder = new ScreenRecorder();
      recorderRef.current = recorder;
      recorder.onStreamEnded = () => onAutoStopRef.current?.();
      const bridge = desktop();
      if (bridge && options.hideSelf) {
        // Hide before capture starts so no frame contains RayFlow's own preview.
        await bridge.setAppHidden(true).catch(() => undefined);
      }
      try {
        const media = await recorder.start({
          includeMic: options.includeMic,
          includeWebcam: options.includeWebcam,
          streamProvider: options.streamProvider,
        });
        setStream(media);
        setWebcamStream(recorder.webcamPreview);
        setElapsed(0);
        setClickCount(0);
        setStatus('recording');

        if (bridge) {
          const offCursor = bridge.onCursor((samples) => recorder.ingestSamples(samples));
          const offClick = bridge.onGlobalClick((sample) => recorder.ingestClick(sample));
          cleanupsRef.current.push(offCursor, offClick);
          void bridge.startCursorTracking().catch(() => undefined);
          void bridge.registerClickHotkey(true).catch(() => undefined);
        }
      } catch (err) {
        recorderRef.current = null;
        setStatus('error');
        setError(humanizeError(err));
        if (bridge && options.hideSelf) {
          void bridge.setAppHidden(false).catch(() => undefined);
        }
      }
    },
    [],
  );

  const stop = useCallback(async (): Promise<RecorderStopResult | null> => {
    const recorder = recorderRef.current;
    if (!recorder) return null;
    setStatus('stopping');
    detachDesktop();
    try {
      return await recorder.stop();
    } catch (err) {
      setError(humanizeError(err));
      return null;
    } finally {
      recorderRef.current = null;
      setStream(null);
      setWebcamStream(null);
      setStatus('idle');
      setElapsed(0);
      setClickCount(0);
    }
  }, [detachDesktop]);

  const attachPreview = useCallback((element: HTMLElement | null, video: HTMLVideoElement | null) => {
    const recorder = recorderRef.current;
    if (!recorder || !element || !video) return;
    recorder.attachTelemetry(element, video);
  }, []);

  return {
    status,
    error,
    stream,
    webcamStream,
    elapsed,
    clickCount,
    start,
    stop,
    attachPreview,
  };
}
