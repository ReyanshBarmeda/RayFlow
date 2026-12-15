import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { Crosshair, Pause, Play } from 'lucide-react';
import { useEditor, useEditorDispatch } from '../../context/EditorContext';
import { usePlayback } from '../../context/PlaybackContext';
import { formatTimeDetailed, ratioOf } from '../../engine/format';

const SPEEDS = [1, 1.25, 1.5] as const;

export function Stage({ canvasRef }: { canvasRef: RefObject<HTMLCanvasElement | null> }) {
  const { session, settings, currentTime, playing, zooms, selectedZoomId } = useEditor();
  const dispatch = useEditorDispatch();
  const { seek, rendererRef } = usePlayback();
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 640, height: 360 });

  const duration = session?.duration ?? 0;
  const ratio = ratioOf(settings.aspectRatio, session ? session.width / session.height : 16 / 9);
  const end = settings.trimEnd || duration;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const compute = () => {
      const rect = element.getBoundingClientRect();
      const availableW = Math.max(160, rect.width - 80);
      const availableH = Math.max(90, rect.height - 160);
      let width = availableW;
      let height = width / ratio;
      if (height > availableH) {
        height = availableH;
        width = height * ratio;
      }
      setSize({ width: Math.round(width), height: Math.round(height) });
    };
    compute();
    const observer = new ResizeObserver(compute);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ratio]);

  const activeZoom = zooms.find((zoom) => currentTime >= zoom.start && currentTime <= zoom.end);
  const isSquare = settings.aspectRatio === '1:1';

  const handleCanvasClick = (event: MouseEvent<HTMLCanvasElement>) => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const point = renderer.screenToVideoPoint(event.clientX, event.clientY);
    if (selectedZoomId) {
      dispatch({
        type: 'UPDATE_ZOOM',
        id: selectedZoomId,
        patch: { x: point.x, y: point.y },
      });
    } else if (isSquare) {
      const crop = renderer.cropFocusForSourcePoint(point);
      dispatch({
        type: 'SET_SETTINGS',
        patch: { cropX: crop.cropX, cropY: crop.cropY },
      });
    }
  };

  return (
    <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#070709]">
      <div className="stage-dots pointer-events-none absolute inset-0 opacity-60" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[560px] w-[760px] max-w-[90%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-500/[0.065] blur-[140px]" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between px-5 pt-3.5">
        <div className="flex items-center gap-1.5">
          <span className="rounded-md border border-white/[0.06] bg-white/[0.035] px-2 py-1 text-[10px] font-semibold tracking-[0.02em] text-zinc-300">
            {settings.aspectRatio === 'auto' ? 'AUTO' : settings.aspectRatio}
          </span>
          {activeZoom && (
            <span className="rounded-md border border-accent-500/25 bg-accent-500/10 px-2 py-1 text-[10px] font-semibold text-accent-300">
              {activeZoom.scale.toFixed(2)}× zoom
            </span>
          )}
        </div>
        <span className="rounded-md border border-white/[0.04] bg-black/20 px-2 py-1 font-mono text-[10px] tabular-nums text-zinc-600">
          {size.width}×{size.height}
        </span>
      </div>

      {(selectedZoomId || isSquare) && (
        <div className="pointer-events-none absolute left-1/2 top-3.5 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-accent-500/20 bg-accent-500/[0.08] px-3 py-1 text-[10px] font-medium text-accent-200 backdrop-blur">
          <Crosshair className="h-3 w-3" />
          {selectedZoomId ? 'Click the canvas to set focus · Esc to deselect' : 'Click the canvas to move the 1:1 crop'}
        </div>
      )}

      <div
        ref={containerRef}
        className="relative flex min-h-0 flex-1 items-center justify-center px-10 pb-24 pt-16"
      >
        <div className="relative" style={{ width: size.width, height: size.height }}>
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            className={`h-full w-full rounded-[14px] shadow-[0_40px_100px_-24px_rgba(0,0,0,0.92)] ring-1 ring-white/[0.08] ${
              selectedZoomId || isSquare ? 'cursor-crosshair' : 'cursor-default'
            }`}
          />
          {isSquare && settings.squareGuides && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[14px]">
              <div className="absolute inset-[8%] rounded-sm border border-dashed border-white/20" />
              <div className="absolute left-1/2 top-0 h-full w-px bg-white/[0.08]" />
              <div className="absolute left-0 top-1/2 h-px w-full bg-white/[0.08]" />
              <span className="absolute left-2 top-2 rounded bg-black/50 px-1.5 py-0.5 font-mono text-[9px] text-white/60">
                1:1 · 1080×1080
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-5 z-20 flex justify-center px-6">
        <div className="glass flex w-full max-w-[680px] items-center gap-3 rounded-2xl border border-white/[0.08] px-2.5 py-2 shadow-[0_24px_70px_-18px_rgba(0,0,0,0.95)]">
          <button
            type="button"
            onClick={() => dispatch({ type: 'SET_PLAYING', playing: !playing })}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-ink-950 shadow-sm transition hover:scale-[1.04] hover:bg-zinc-200 active:scale-95"
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
            )}
          </button>

          <span className="w-[92px] shrink-0 font-mono text-[11px] tabular-nums text-zinc-400">
            {formatTimeDetailed(currentTime)}
            <span className="text-zinc-600"> / {formatTimeDetailed(end)}</span>
          </span>

          <input
            type="range"
            min={0}
            max={Math.max(0.1, duration)}
            step={0.01}
            value={Math.min(currentTime, duration)}
            onPointerDown={() => dispatch({ type: 'SET_PLAYING', playing: false })}
            onChange={(event) => seek(Number(event.target.value))}
            aria-label="Scrub timeline"
            className="min-w-0 flex-1"
          />

          <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/[0.055] bg-black/25 p-0.5">
            {SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                onClick={() => dispatch({ type: 'SET_SETTINGS', patch: { playbackSpeed: speed } })}
                className={`rounded-[6px] px-1.5 py-1 text-[10px] font-medium transition ${
                  settings.playbackSpeed === speed
                    ? 'bg-white/[0.09] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {speed}×
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
