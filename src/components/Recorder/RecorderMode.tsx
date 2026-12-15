import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppWindow,
  Check,
  Circle,
  EyeOff,
  Loader2,
  Monitor,
  RefreshCw,
  Sparkles,
  Square,
  Wand2,
} from 'lucide-react';
import { useEditor, useEditorDispatch } from '../../context/EditorContext';
import { useRecorder } from '../../hooks/useRecorder';
import { createDemoRecording } from '../../engine/demo';
import { autoZoomsFromClicks, uid } from '../../engine/zoom';
import { formatTime } from '../../engine/format';
import { desktop, isDesktop, type DesktopSource } from '../../desktop/bridge';
import { Logo } from '../ui/Logo';
import { Toggle } from '../ui/Section';
import type { RecordingSession } from '../../types';

export function RecorderMode() {
  const state = useEditor();
  const dispatch = useEditorDispatch();
  const videoRef = useRef<HTMLVideoElement>(null);
  const webcamRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [includeMic, setIncludeMic] = useState(false);
  const [includeWebcam, setIncludeWebcam] = useState(false);
  const [includeSystemAudio, setIncludeSystemAudio] = useState(true);
  const [sources, setSources] = useState<DesktopSource[]>([]);
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  const finishRef = useRef<() => void>(() => undefined);
  const { status, error, stream, webcamStream, elapsed, clickCount, start, stop, attachPreview } =
    useRecorder({
      onAutoStop: () => finishRef.current(),
    });

  const native = isDesktop();
  const capturesWholeScreen = selectedSource?.startsWith('screen:') ?? false;
  const selected = sources.find((source) => source.id === selectedSource) ?? null;

  const loadSources = useCallback(() => {
    const bridge = desktop();
    if (!bridge) return;
    setSourcesLoading(true);
    bridge
      .getSources()
      .then((list) => {
        setSources(list);
        setSelectedSource((current) =>
          current && list.some((source) => source.id === current)
            ? current
            : (list[0]?.id ?? null),
        );
      })
      .catch(() => setSources([]))
      .finally(() => setSourcesLoading(false));
  }, []);

  useEffect(() => {
    if (!native) return;
    loadSources();
  }, [native, loadSources]);

  const finish = useCallback(async () => {
    const result = await stop();
    if (!result) return;
    const video = videoRef.current;
    const width = video?.videoWidth || 1920;
    const height = video?.videoHeight || 1080;
    const session: RecordingSession = {
      id: uid('session'),
      blob: result.blob,
      url: URL.createObjectURL(result.blob),
      duration: Math.max(0.5, result.duration),
      width,
      height,
      mimeType: result.mimeType,
      createdAt: Date.now(),
      clicks: result.clicks,
      pointers: result.pointers,
      hasMic: result.hasMic,
      hasSystemAudio: result.hasSystemAudio,
      webcam:
        result.webcamBlob && webcamRef.current
          ? {
              blob: result.webcamBlob,
              url: URL.createObjectURL(result.webcamBlob),
              width: webcamRef.current.videoWidth || 1280,
              height: webcamRef.current.videoHeight || 720,
            }
          : null,
    };
    dispatch({
      type: 'LOAD_SESSION',
      session,
      zooms: autoZoomsFromClicks(result.clicks, session.duration, state.settings.zoomLevel),
    });
  }, [dispatch, state.settings.zoomLevel, stop]);

  finishRef.current = () => {
    void finish();
  };

  useEffect(() => {
    const bridge = desktop();
    if (!bridge) return;
    return bridge.onStopRequested(() => finishRef.current());
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (stream) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    } else {
      video.srcObject = null;
    }
  }, [stream]);

  useEffect(() => {
    const video = webcamRef.current;
    if (!video) return;
    if (webcamStream) {
      video.srcObject = webcamStream;
      void video.play().catch(() => undefined);
    } else {
      video.srcObject = null;
    }
  }, [webcamStream]);

  useEffect(() => {
    if (status === 'recording') attachPreview(previewRef.current, videoRef.current);
  }, [status, attachPreview]);

  const handleDemo = async () => {
    setDemoError(null);
    setDemoLoading(true);
    try {
      const session = await createDemoRecording();
      dispatch({
        type: 'LOAD_SESSION',
        session,
        zooms: autoZoomsFromClicks(session.clicks, session.duration, state.settings.zoomLevel),
      });
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Could not build the sample recording.');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleStart = () => {
    if (native) {
      const bridge = desktop();
      if (!bridge) return;
      const sourceId = selectedSource;
      if (!sourceId) {
        setDemoError('Pick a screen or window to record.');
        return;
      }
      void start({
        includeMic,
        includeWebcam,
        hideSelf: capturesWholeScreen,
        streamProvider: async () => {
          await bridge.selectSource(sourceId, includeSystemAudio);
          return navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 60, max: 60 } },
            audio: true,
          });
        },
      });
      return;
    }
    void start({ includeMic, includeWebcam });
  };

  const recording = status === 'recording';
  const busy = status === 'requesting' || status === 'stopping';

  return (
    <div className="h-full overflow-y-auto bg-ink-950">
      <div className="relative mx-auto flex min-h-full w-full max-w-6xl flex-col px-6 py-6 lg:px-10 lg:py-8">
        <div className="pointer-events-none absolute -top-32 left-1/2 h-72 w-[680px] max-w-[90%] -translate-x-1/2 rounded-full bg-accent-500/[0.07] blur-[120px]" />

        <header className="relative flex items-center justify-between">
          <Logo
            size={38}
            subtitle={native ? 'Native desktop recorder' : 'Canvas-native screen recorder'}
          />
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.025] px-2.5 py-1 text-[10px] text-zinc-400">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  recording
                    ? 'bg-red-500'
                    : busy
                      ? 'bg-amber-400'
                      : 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.5)]'
                }`}
              />
              {recording ? 'Recording' : busy ? 'Preparing…' : 'Ready to record'}
            </span>
          </div>
        </header>

        <div className="relative mt-8 grid flex-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0">
            <h1 className="max-w-xl text-[32px] font-semibold leading-[1.12] tracking-[-0.025em] text-white">
              Record once.
              <br />
              <span className="text-zinc-500">Let the camera do the rest.</span>
            </h1>
            <p className="mt-3 max-w-lg text-[13px] leading-relaxed text-zinc-400">
              Capture a screen or window, then shape padding, backgrounds, webcam and
              spring-driven zooms. Every frame is composited on a canvas, so the export
              matches the preview exactly.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              {[
                { icon: Sparkles, label: 'Auto-zoom on clicks' },
                { icon: Monitor, label: '4K · 60 fps MP4' },
                { icon: Wand2, label: 'Frame-perfect canvas' },
              ].map((item) => (
                <span
                  key={item.label}
                  className="flex items-center gap-1.5 rounded-full border border-white/[0.055] bg-white/[0.02] px-2.5 py-1 text-[10px] text-zinc-400"
                >
                  <item.icon className="h-3 w-3 text-accent-400" />
                  {item.label}
                </span>
              ))}
            </div>

            {native && (
              <div className="mt-7">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                    Choose what to record
                  </p>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-zinc-600">
                      {sources.length} source{sources.length === 1 ? '' : 's'}
                    </span>
                    <button
                      type="button"
                      onClick={loadSources}
                      disabled={sourcesLoading || recording}
                      title="Refresh sources"
                      aria-label="Refresh sources"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-40"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${sourcesLoading ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>
                </div>
                {sourcesLoading ? (
                  <div className="flex h-28 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.015] text-xs text-zinc-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Looking for screens and windows…
                  </div>
                ) : sources.length ? (
                  <div className="grid max-h-[300px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                    {sources.map((source) => {
                      const active = source.id === selectedSource;
                      const isWindow = source.id.startsWith('window:');
                      return (
                        <button
                          key={source.id}
                          type="button"
                          disabled={recording}
                          onClick={() => setSelectedSource(source.id)}
                          className={`group relative overflow-hidden rounded-xl border text-left transition ${
                            active
                              ? 'border-accent-400/70 bg-accent-500/[0.06] ring-1 ring-accent-500/25'
                              : 'border-white/[0.07] bg-white/[0.015] hover:border-white/20'
                          }`}
                        >
                          <img
                            src={source.thumbnail}
                            alt=""
                            className="aspect-video w-full object-cover"
                          />
                          {active && (
                            <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-500 text-white shadow">
                              <Check className="h-2.5 w-2.5" />
                            </span>
                          )}
                          <span className="flex items-center gap-1.5 px-2 py-1.5 text-[10px] text-zinc-400">
                            {isWindow ? (
                              <AppWindow className="h-3 w-3 shrink-0 text-zinc-500" />
                            ) : (
                              <Monitor className="h-3 w-3 shrink-0 text-zinc-500" />
                            )}
                            <span className="truncate">{source.name}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-xl border border-white/[0.06] bg-white/[0.015] px-4 py-3 text-xs text-zinc-500">
                    No capture sources were found. Check your screen-recording permissions.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-ink-900/80 p-3 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]">
            <div
              ref={previewRef}
              className={`relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl bg-[#050507] ring-1 transition ${
                recording ? 'ring-red-500/50' : 'ring-white/[0.07]'
              }`}
            >
              <div className="stage-dots pointer-events-none absolute inset-0 opacity-40" />
              {!stream && selected && (
                <>
                  <img
                    src={selected.thumbnail}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover opacity-45"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#050507] via-[#050507]/55 to-[#050507]/15" />
                </>
              )}
              <video
                ref={videoRef}
                muted
                playsInline
                className={`relative h-full w-full object-contain ${stream ? 'block' : 'hidden'}`}
              />
              {webcamStream && (
                <video
                  ref={webcamRef}
                  muted
                  playsInline
                  className="pointer-events-none absolute bottom-3 right-3 h-24 w-24 rounded-full border-2 border-white/20 object-cover shadow-xl"
                  style={{ transform: 'scaleX(-1)' }}
                />
              )}
              {!stream && (
                <div className="relative flex flex-col items-center gap-2.5 px-6 text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03]">
                    <Monitor className="h-5 w-5 text-zinc-400" />
                  </div>
                  <div>
                    <p className="text-[12px] font-medium text-zinc-200">
                      {native && selected ? selected.name : 'Nothing is being captured yet'}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-500">
                      {native
                        ? selected
                          ? 'Selected · press Record screen to begin'
                          : 'Pick a screen or window, then start recording.'
                        : 'Choose a screen, window, or tab to begin.'}
                    </p>
                  </div>
                </div>
              )}

              {recording && (
                <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-2.5 py-1 backdrop-blur">
                  <span className="rec-pulse h-1.5 w-1.5 rounded-full bg-red-500" />
                  <span className="font-mono text-[11px] tabular-nums text-white">
                    {formatTime(elapsed)}
                  </span>
                  <span className="text-[10px] text-zinc-400">· {clickCount} clicks</span>
                </div>
              )}
            </div>

            <div className="mt-3 space-y-2.5 px-1">
              <Toggle
                label="Microphone"
                checked={includeMic}
                onChange={setIncludeMic}
                disabled={recording || busy}
              />
              <Toggle
                label="Webcam bubble"
                checked={includeWebcam}
                onChange={setIncludeWebcam}
                disabled={recording || busy}
              />
              {native && (
                <Toggle
                  label="System audio"
                  checked={includeSystemAudio}
                  onChange={setIncludeSystemAudio}
                  disabled={recording || busy}
                />
              )}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => (recording ? void finish() : handleStart())}
              className={`mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[12px] font-semibold text-white transition disabled:opacity-60 ${
                recording
                  ? 'bg-zinc-700 hover:bg-zinc-600'
                  : 'bg-red-500 shadow-[0_10px_30px_-10px_rgba(239,68,68,0.7),inset_0_1px_0_rgba(255,255,255,0.18)] hover:bg-red-400'
              }`}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : recording ? (
                <Square className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Circle className="h-3.5 w-3.5 fill-current" />
              )}
              {status === 'requesting'
                ? 'Waiting for screen…'
                : status === 'stopping'
                  ? 'Finishing…'
                  : recording
                    ? 'Stop recording'
                    : 'Record screen'}
            </button>

            <button
              type="button"
              disabled={recording || busy || demoLoading}
              onClick={() => void handleDemo()}
              className="mt-2 flex h-9 w-full items-center justify-center gap-2 rounded-lg text-[11px] font-medium text-zinc-400 ring-1 ring-white/[0.07] transition hover:bg-white/[0.04] hover:text-zinc-200 disabled:opacity-50"
            >
              {demoLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              Try a sample recording
            </button>

            {capturesWholeScreen && !recording && (
              <p className="mt-2.5 flex items-start gap-1.5 px-1 text-[10px] leading-relaxed text-zinc-500">
                <EyeOff className="mt-0.5 h-3 w-3 shrink-0" />
                RayFlow hides itself during a full-screen recording. A floating bar lets
                you stop it.
              </p>
            )}
            {!capturesWholeScreen && (
              <p className="mt-2.5 px-1 text-[10px] leading-relaxed text-zinc-600">
                {native
                  ? 'System audio and OS cursor are captured natively.'
                  : 'System audio is captured when the browser offers it.'}
              </p>
            )}
          </div>
        </div>

        {(error || demoError) && (
          <div className="relative mt-5 rounded-xl border border-red-500/25 bg-red-500/[0.08] px-4 py-3 text-xs text-red-300">
            {error ?? demoError}
          </div>
        )}

        <div className="relative mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.055] pt-4">
          <div className="flex flex-wrap items-center gap-5 text-[10px] text-zinc-600">
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-zinc-500">01</span>
              Record a screen or window
            </span>
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-zinc-500">02</span>
              Auto-zoom from your clicks
            </span>
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-zinc-500">03</span>
              Export MP4 at 60 fps
            </span>
          </div>
          <span className="text-[10px] text-zinc-600">Local rendering · 4K ready</span>
        </div>
      </div>
    </div>
  );
}
