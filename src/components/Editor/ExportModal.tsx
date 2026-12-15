import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Download, Loader2, X } from 'lucide-react';
import { useEditor, useEditorDispatch } from '../../context/EditorContext';
import { usePlayback } from '../../context/PlaybackContext';
import { exportDimensions, exportVideo } from '../../engine/exporter';
import { downloadBlob, formatBytes, formatTime } from '../../engine/format';
import type { ExportResolution, ExportResult } from '../../types';

type Phase = 'ready' | 'running' | 'done' | 'error';

function slugify(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'recording'
  );
}

const RESOLUTION_OPTIONS: Array<{ id: ExportResolution; label: string; detail: string }> = [
  { id: '4k', label: '4K', detail: '2160p' },
  { id: '2k', label: '2K', detail: '1440p' },
  { id: '1080', label: '1080p', detail: 'Full HD' },
];

function initialResolution(): ExportResolution {
  try {
    const stored = localStorage.getItem('rayflow:export-resolution');
    if (stored === '4k' || stored === '2k' || stored === '1080') return stored;
  } catch {
    /* storage may be unavailable */
  }
  return '1080';
}

export function ExportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session, settings, zooms, title, music } = useEditor();
  const dispatch = useEditorDispatch();
  const { rendererRef, videoRef, webcamRef, musicRef } = usePlayback();

  const [phase, setPhase] = useState<Phase>('ready');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resolution, setResolution] = useState<ExportResolution>(initialResolution);
  const abortRef = useRef<AbortController | null>(null);

  const chooseResolution = (value: ExportResolution) => {
    setResolution(value);
    try {
      localStorage.setItem('rayflow:export-resolution', value);
    } catch {
      /* storage may be unavailable */
    }
  };

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setPhase('ready');
      setProgress(0);
      setResult(null);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const start = async () => {
    const renderer = rendererRef.current;
    const video = videoRef.current;
    if (!session || !renderer || !video) {
      setError('The recording is not ready yet.');
      setPhase('error');
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('running');
    setProgress(0);
    setError(null);
    setResult(null);
    dispatch({ type: 'SET_EXPORTING', exporting: true, progress: 0 });

    try {
      const output = await exportVideo({
        session,
        settings,
        zooms,
        renderer,
        video,
        webcam: webcamRef?.current ?? null,
        music: musicRef?.current ?? null,
        resolution,
        signal: controller.signal,
        onProgress: (value) => {
          setProgress(value);
          dispatch({ type: 'SET_EXPORT_PROGRESS', progress: value });
        },
      });
      setResult(output);
      setPhase('done');
      dispatch({ type: 'SET_EXPORTING', exporting: false, progress: 1 });
      downloadBlob(output.blob, `${slugify(title)}.${output.extension}`);
    } catch (err) {
      if (controller.signal.aborted) {
        setPhase('ready');
        setProgress(0);
        dispatch({ type: 'SET_EXPORTING', exporting: false, progress: 0 });
        return;
      }
      const message = err instanceof Error ? err.message : 'Export failed.';
      setError(message);
      setPhase('error');
      dispatch({ type: 'SET_EXPORTING', exporting: false, error: message });
    } finally {
      abortRef.current = null;
    }
  };

  const clipLength = Math.max(0, settings.trimEnd - settings.trimStart);
  const dimsFor = (tier: ExportResolution) =>
    exportDimensions(
      settings.aspectRatio,
      session?.width ?? 1920,
      session?.height ?? 1080,
      tier,
    );
  const output = dimsFor(resolution);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="modal-in w-full max-w-[440px] overflow-hidden rounded-[20px] border border-white/[0.09] bg-ink-850 shadow-[0_50px_140px_-30px_rgba(0,0,0,0.95)]">
        <div className="flex items-start justify-between border-b border-white/[0.06] px-5 py-4">
          <div>
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-white">
              Export video
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-500">MP4 · H.264 + AAC · 60 fps</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
            aria-label="Close export dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                Resolution
              </span>
              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 ring-1 ring-emerald-500/20">
                60 fps
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {RESOLUTION_OPTIONS.map((option) => {
                const active = resolution === option.id;
                const dims = dimsFor(option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={phase === 'running'}
                    onClick={() => chooseResolution(option.id)}
                    className={`relative rounded-lg px-2 py-2 text-left ring-1 transition disabled:opacity-50 ${
                      active
                        ? 'bg-accent-500/[0.12] ring-accent-400/50'
                        : 'bg-white/[0.02] ring-white/[0.055] hover:bg-white/[0.04] hover:ring-white/[0.14]'
                    }`}
                  >
                    <span
                      className={`block text-[11px] font-semibold ${
                        active ? 'text-white' : 'text-zinc-300'
                      }`}
                    >
                      {option.label}
                    </span>
                    <span className="block text-[10px] text-zinc-500">{option.detail}</span>
                    <span className="mt-1 block font-mono text-[9px] tabular-nums text-zinc-500">
                      {dims.width}×{dims.height}
                    </span>
                    {active && (
                      <Check className="absolute right-1.5 top-1.5 h-3 w-3 text-accent-300" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <dl className="space-y-2.5 rounded-xl border border-white/[0.05] bg-white/[0.015] p-3.5 text-[11px]">
            <div className="flex justify-between">
              <dt className="text-zinc-500">Clip length</dt>
              <dd className="font-mono tabular-nums text-zinc-300">{formatTime(clipLength)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Output</dt>
              <dd className="font-mono tabular-nums text-zinc-300">
                {output.width}×{output.height} · 60 fps
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Format</dt>
              <dd className="text-zinc-300">MP4 · H.264 + AAC</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Audio</dt>
              <dd className="text-zinc-300">
                {settings.muted
                  ? 'Muted'
                  : session?.hasMic || session?.hasSystemAudio
                    ? music
                      ? 'Recording + music'
                      : 'Included'
                    : music
                      ? 'Music only'
                      : 'Silent'}
              </dd>
            </div>
            {music && !settings.muted && (
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-zinc-500">Music</dt>
                <dd className="truncate text-right text-emerald-300">
                  {music.name} · {Math.round(settings.musicVolume * 100)}%
                </dd>
              </div>
            )}
          </dl>

          {phase === 'ready' && (
            <p className="text-[11px] leading-relaxed text-zinc-500">
              Export plays the timeline once from {formatTime(settings.trimStart)} to{' '}
              {formatTime(settings.trimEnd || session?.duration || 0)} and encodes MP4 at 60
              fps. Keep this window visible for a clean capture.
            </p>
          )}

          {phase === 'running' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-400" />
                  Recording canvas…
                </span>
                <span className="font-mono tabular-nums text-zinc-400">
                  {Math.round(progress * 100)}%
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-accent-600 via-accent-500 to-accent-300 transition-[width] duration-150"
                  style={{ width: `${Math.max(2, progress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {phase === 'done' && result && (
            <div className="flex items-start gap-2 rounded-xl bg-emerald-500/[0.08] p-3 ring-1 ring-emerald-500/20">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div className="text-[11px] leading-relaxed text-emerald-200">
                <p className="font-medium">Export complete</p>
                <p className="mt-0.5 text-emerald-300/70">
                  {formatBytes(result.blob.size)} · {result.extension.toUpperCase()} ·{' '}
                  {result.width}×{result.height} · {formatTime(result.duration)}
                </p>
              </div>
            </div>
          )}

          {phase === 'error' && error && (
            <div className="flex items-start gap-2 rounded-xl bg-red-500/[0.08] p-3 ring-1 ring-red-500/20">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <p className="text-[11px] leading-relaxed text-red-200">{error}</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/[0.06] bg-white/[0.012] px-5 py-3.5">
          {phase === 'running' ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="rounded-lg px-3 py-2 text-[11px] font-medium text-zinc-300 ring-1 ring-white/[0.08] transition hover:bg-white/[0.05]"
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-2 text-[11px] font-medium text-zinc-500 transition hover:text-zinc-200"
            >
              Close
            </button>
          )}

          {phase === 'done' && result ? (
            <button
              type="button"
              onClick={() => downloadBlob(result.blob, `${slugify(title)}.${result.extension}`)}
              className="flex items-center gap-2 rounded-lg bg-accent-500 px-4 py-2 text-[11px] font-semibold text-white shadow-[0_6px_20px_-6px_rgba(109,123,255,0.75)] transition hover:bg-accent-600"
            >
              <Download className="h-3.5 w-3.5" />
              Download again
            </button>
          ) : (
            <button
              type="button"
              disabled={phase === 'running'}
              onClick={() => void start()}
              className="flex items-center gap-2 rounded-lg bg-accent-500 px-4 py-2 text-[11px] font-semibold text-white shadow-[0_6px_20px_-6px_rgba(109,123,255,0.75),inset_0_1px_0_rgba(255,255,255,0.15)] transition hover:bg-accent-600 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {phase === 'running' ? 'Exporting…' : phase === 'error' ? 'Retry export' : 'Start export'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
