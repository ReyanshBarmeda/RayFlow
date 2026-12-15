import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, useEditorDispatch } from '../../context/EditorContext';
import { PlaybackContext, type PlaybackApi } from '../../context/PlaybackContext';
import { analyzeRecording } from '../../engine/audio';
import { useCanvasRenderer } from '../../hooks/useCanvasRenderer';
import { Inspector } from './Inspector';
import { Stage } from './Stage';
import { Timeline } from './Timeline';
import { TopBar } from './TopBar';
import { ExportModal } from './ExportModal';

export function EditorMode() {
  const state = useEditor();
  const dispatch = useEditorDispatch();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const webcamRef = useRef<HTMLVideoElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const onTime = useCallback(
    (time: number) => dispatch({ type: 'SET_TIME', time }),
    [dispatch],
  );
  const onEnded = useCallback(
    () => dispatch({ type: 'SET_PLAYING', playing: false }),
    [dispatch],
  );

  const { rendererRef, seek, getTime } = useCanvasRenderer({
    canvasRef,
    videoRef,
    webcamRef,
    musicRef,
    music: state.music,
    session: state.session,
    settings: state.settings,
    zooms: state.zooms,
    playing: state.playing,
    speed: state.settings.playbackSpeed,
    onTime,
    onEnded,
  });

  const playback = useMemo<PlaybackApi>(
    () => ({ seek, getTime, rendererRef, videoRef, webcamRef, musicRef }),
    [seek, getTime, rendererRef],
  );

  const duration = state.session?.duration ?? 0;
  const playing = state.playing;
  const selectedZoomId = state.selectedZoomId;
  const sessionId = state.session?.id;

  // Decode the recording audio once so the timeline can draw its waveform and
  // offer a silence-trim suggestion.
  useEffect(() => {
    if (!state.session) return;
    let cancelled = false;
    void analyzeRecording(state.session.blob).then((analysis) => {
      if (!cancelled) dispatch({ type: 'SET_AUDIO_ANALYSIS', analysis });
    });
    return () => {
      cancelled = true;
    };
  }, [dispatch, sessionId, state.session]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (mod && (event.key === 'z' || event.key === 'Z')) {
        event.preventDefault();
        dispatch({ type: event.shiftKey ? 'REDO' : 'UNDO' });
        return;
      }
      if (mod && (event.key === 'y' || event.key === 'Y')) {
        event.preventDefault();
        dispatch({ type: 'REDO' });
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        dispatch({ type: 'SET_PLAYING', playing: !playing });
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        seek(Math.max(0, getTime() - (event.shiftKey ? 5 : 1)));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        seek(Math.min(duration, getTime() + (event.shiftKey ? 5 : 1)));
      } else if (event.key === 'Escape') {
        dispatch({ type: 'SELECT_ZOOM', id: null });
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedZoomId) {
        dispatch({ type: 'DELETE_ZOOM', id: selectedZoomId });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatch, duration, getTime, playing, seek, selectedZoomId]);

  return (
    <PlaybackContext.Provider value={playback}>
      <div className="flex h-full flex-col bg-ink-950">
        <TopBar onExport={() => setExportOpen(true)} />
        <div className="flex min-h-0 flex-1">
          <Stage canvasRef={canvasRef} />
          <Inspector />
        </div>
        <Timeline />
        <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />

        <video
          ref={videoRef}
          src={state.session?.url}
          className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0"
          playsInline
          preload="auto"
          aria-hidden
        />
        {state.session?.webcam && (
          <video
            ref={webcamRef}
            src={state.session.webcam.url}
            className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0"
            playsInline
            muted
            preload="auto"
            aria-hidden
          />
        )}
        {state.music && (
          <audio
            ref={musicRef}
            src={state.music.url}
            loop={state.settings.musicLoop}
            preload="auto"
            aria-hidden
          />
        )}
      </div>
    </PlaybackContext.Provider>
  );
}
