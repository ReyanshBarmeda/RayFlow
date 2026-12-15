import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Crosshair,
  Film,
  Loader2,
  Music2,
  MousePointer2,
  Plus,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useEditor, useEditorDispatch } from '../../context/EditorContext';
import { usePlayback } from '../../context/PlaybackContext';
import { createMusicTrack } from '../../engine/audio';
import { autoZoomsFromClicks, createZoom, MIN_ZOOM_DURATION } from '../../engine/zoom';
import { clamp, formatTime } from '../../engine/format';
import type { ZoomKeyframe } from '../../types';
import { Waveform } from './Waveform';

export function Timeline() {
  const { session, settings, zooms, currentTime, selectedZoomId, music, audioPeaks } = useEditor();
  const dispatch = useEditorDispatch();
  const { seek } = usePlayback();

  const trackRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);

  const duration = Math.max(0.1, session?.duration ?? 0.1);

  useEffect(() => {
    const element = trackRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setTrackWidth(entry.contentRect.width);
    });
    observer.observe(element);
    setTrackWidth(element.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, []);

  const toPx = (time: number) => (time / duration) * trackWidth;
  const selected = zooms.find((zoom) => zoom.id === selectedZoomId) ?? null;
  const trimWidth = Math.max(0, toPx(settings.trimEnd) - toPx(settings.trimStart));
  const audioFadeIn = Math.min(settings.audioFadeIn, settings.trimEnd - settings.trimStart);
  const audioFadeOut = Math.min(settings.audioFadeOut, settings.trimEnd - settings.trimStart);

  const ticks = useMemo(() => {
    const step = duration <= 12 ? 1 : duration <= 40 ? 2 : duration <= 120 ? 5 : 10;
    const list: number[] = [];
    for (let time = 0; time <= duration + 0.001; time += step) list.push(time);
    return list;
  }, [duration]);

  /** Keeps the recording waveform aligned with the current trim range. */
  const trimmedAudioPeaks = useMemo(() => {
    if (!audioPeaks.length) return audioPeaks;
    const from = Math.floor((settings.trimStart / duration) * audioPeaks.length);
    const to = Math.max(from + 1, Math.ceil((settings.trimEnd / duration) * audioPeaks.length));
    return audioPeaks.slice(from, to);
  }, [audioPeaks, duration, settings.trimEnd, settings.trimStart]);

  /** Tiles or offsets the imported music across the visible timeline. */
  const musicPeaks = useMemo(() => {
    if (!music || !music.waveform.length) return [];
    const buckets = Math.max(60, Math.min(700, Math.round(trackWidth / 2.4)));
    const peaks = new Array<number>(buckets).fill(0);
    for (let bucket = 0; bucket < buckets; bucket += 1) {
      const time = ((bucket + 0.5) / buckets) * duration;
      if (time < settings.trimStart || time > settings.trimEnd) continue;
      const local = time - settings.trimStart + settings.musicStart;
      if (local < 0) continue;
      if (!settings.musicLoop && local >= music.duration) continue;
      const position = settings.musicLoop ? local % music.duration : local;
      const index = Math.min(
        music.waveform.length - 1,
        Math.floor((position / Math.max(0.001, music.duration)) * music.waveform.length),
      );
      peaks[bucket] = music.waveform[index] ?? 0;
    }
    return peaks;
  }, [duration, music, settings.musicLoop, settings.musicStart, settings.trimEnd, settings.trimStart, trackWidth]);

  const beginPointerDrag = (
    event: ReactPointerEvent,
    onMove: (deltaSeconds: number) => void,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const track = trackRef.current;
    if (!track) return;
    const width = Math.max(1, track.getBoundingClientRect().width);
    const startX = event.clientX;
    const move = (pointerEvent: PointerEvent) => {
      const delta = ((pointerEvent.clientX - startX) / width) * duration;
      onMove(delta);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const scrubFrom = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const time = ((clientX - rect.left) / Math.max(1, rect.width)) * duration;
    seek(clamp(time, 0, duration));
  };

  const startScrub = (event: ReactPointerEvent) => {
    dispatch({ type: 'SET_PLAYING', playing: false });
    scrubFrom(event.clientX);
    const move = (pointerEvent: PointerEvent) => scrubFrom(pointerEvent.clientX);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const startTrim = (edge: 'start' | 'end') => (event: ReactPointerEvent) => {
    const initialStart = settings.trimStart;
    const initialEnd = settings.trimEnd;
    beginPointerDrag(event, (delta) => {
      if (edge === 'start') {
        dispatch({
          type: 'SET_SETTINGS',
          patch: { trimStart: clamp(initialStart + delta, 0, initialEnd - 0.2) },
        });
      } else {
        dispatch({
          type: 'SET_SETTINGS',
          patch: { trimEnd: clamp(initialEnd + delta, initialStart + 0.2, duration) },
        });
      }
    });
  };

  const startFade = (edge: 'in' | 'out') => (event: ReactPointerEvent) => {
    const clipLength = Math.max(0, settings.trimEnd - settings.trimStart);
    const limit = clipLength / 2;
    const initial = edge === 'in' ? settings.audioFadeIn : settings.audioFadeOut;
    beginPointerDrag(event, (delta) => {
      if (edge === 'in') {
        dispatch({
          type: 'SET_SETTINGS',
          patch: { audioFadeIn: clamp(initial + delta, 0, limit) },
        });
      } else {
        dispatch({
          type: 'SET_SETTINGS',
          patch: { audioFadeOut: clamp(initial - delta, 0, limit) },
        });
      }
    });
  };

  const startZoomDrag = (zoom: ZoomKeyframe, mode: 'move' | 'start' | 'end') => (
    event: ReactPointerEvent,
  ) => {
    dispatch({ type: 'SELECT_ZOOM', id: zoom.id });
    beginPointerDrag(event, (delta) => {
      if (mode === 'move') {
        const length = zoom.end - zoom.start;
        const start = clamp(zoom.start + delta, 0, Math.max(0, duration - length));
        dispatch({ type: 'UPDATE_ZOOM', id: zoom.id, patch: { start, end: start + length } });
      } else if (mode === 'start') {
        dispatch({
          type: 'UPDATE_ZOOM',
          id: zoom.id,
          patch: { start: clamp(zoom.start + delta, 0, zoom.end - MIN_ZOOM_DURATION) },
        });
      } else {
        dispatch({
          type: 'UPDATE_ZOOM',
          id: zoom.id,
          patch: { end: clamp(zoom.end + delta, zoom.start + MIN_ZOOM_DURATION, duration) },
        });
      }
    });
  };

  const handleAddZoom = () => {
    let focus = { x: 0.5, y: 0.5 };
    if (session?.clicks.length) {
      let best = session.clicks[0];
      let bestDelta = Infinity;
      for (const click of session.clicks) {
        const delta = Math.abs(click.time - currentTime);
        if (delta < bestDelta) {
          bestDelta = delta;
          best = click;
        }
      }
      if (bestDelta <= 3) focus = { x: best.x, y: best.y };
    }
    const zoom = createZoom(currentTime, duration, settings.zoomLevel, focus.x, focus.y);
    dispatch({ type: 'ADD_ZOOM', zoom });
    seek(zoom.start);
  };

  const handleAutoZoom = () => {
    if (!session) return;
    dispatch({
      type: 'SET_ZOOMS',
      zooms: autoZoomsFromClicks(session.clicks, duration, settings.zoomLevel),
    });
  };

  const openMusicPicker = () => fileInputRef.current?.click();

  const handleMusicFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setMusicBusy(true);
    setMusicError(null);
    try {
      const track = await createMusicTrack(file);
      dispatch({ type: 'SET_MUSIC', music: track });
    } catch {
      setMusicError('Could not read that audio file.');
    } finally {
      setMusicBusy(false);
    }
  };

  return (
    <div className="shrink-0 border-t border-white/[0.06] bg-ink-900/60">
      <div className="flex h-12 items-center justify-between gap-3 border-b border-white/[0.06] px-4">
        <div className="flex min-w-0 items-center gap-2.5 overflow-hidden">
          <span className="text-[11px] font-semibold tracking-[0.01em] text-zinc-300">
            Timeline
          </span>
          <span className="font-mono text-[10px] tabular-nums text-zinc-600">
            {formatTime(duration)}
          </span>
          <span className="rounded-md bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-500">
            {zooms.length} zoom{zooms.length === 1 ? '' : 's'}
          </span>
          {music && (
            <span className="flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-300">
              <Music2 className="h-2.5 w-2.5" />
              Music
            </span>
          )}
          {selected && (
            <span className="flex items-center gap-1 rounded-md bg-accent-500/15 px-1.5 py-0.5 text-[10px] text-accent-300">
              <Crosshair className="h-2.5 w-2.5" />
              {selected.scale.toFixed(2)}× · {formatTime(selected.start)}–{formatTime(selected.end)}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleAddZoom}
            className="flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-accent-500/15 px-2.5 text-[10px] font-medium text-accent-300 ring-1 ring-accent-500/25 transition hover:bg-accent-500/25"
          >
            <Plus className="h-3 w-3" />
            Add zoom
          </button>
          <button
            type="button"
            onClick={handleAutoZoom}
            disabled={!session?.clicks.length}
            className="flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[10px] font-medium text-zinc-400 ring-1 ring-white/[0.08] transition hover:bg-white/[0.05] hover:text-zinc-200 disabled:opacity-40"
          >
            <Wand2 className="h-3 w-3" />
            Auto from clicks
          </button>
          <button
            type="button"
            disabled={!selected || !session?.pointers.length}
            onClick={() =>
              selected &&
              dispatch({
                type: 'UPDATE_ZOOM',
                id: selected.id,
                patch: { follow: !selected.follow },
              })
            }
            className={`flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[10px] font-medium ring-1 transition disabled:opacity-40 ${
              selected?.follow
                ? 'bg-accent-500/15 text-accent-300 ring-accent-500/30'
                : 'text-zinc-400 ring-white/[0.08] hover:bg-white/[0.05] hover:text-zinc-200'
            }`}
          >
            <MousePointer2 className="h-3 w-3" />
            Follow cursor
          </button>
          {selected && (
            <label className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 ring-1 ring-white/[0.08]">
              <span className="text-[9px] text-zinc-500">Zoom</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={selected.scale}
                onChange={(event) =>
                  dispatch({
                    type: 'UPDATE_ZOOM',
                    id: selected.id,
                    patch: { scale: Number(event.target.value) },
                  })
                }
                className="w-16"
                aria-label="Selected zoom scale"
              />
              <span className="w-7 font-mono text-[9px] tabular-nums text-zinc-300">
                {selected.scale.toFixed(1)}×
              </span>
            </label>
          )}
          <button
            type="button"
            disabled={!selected}
            onClick={() => selected && dispatch({ type: 'DELETE_ZOOM', id: selected.id })}
            title="Delete selected zoom"
            aria-label="Delete selected zoom"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 ring-1 ring-white/[0.08] transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className="flex gap-3 px-4 pb-4 pt-3">
        <div className="w-16 shrink-0 select-none">
          <div className="h-6" />
          <div className="mt-1 flex h-11 items-center gap-1.5 text-[10px] font-medium text-zinc-500">
            <Film className="h-3 w-3" />
            Video
          </div>
          <div className="mt-1.5 flex h-11 items-center gap-1.5 text-[10px] font-medium text-zinc-500">
            <WaveformIcon />
            Audio
          </div>
          <div className="mt-1.5 flex h-9 items-center gap-1.5 text-[10px] font-medium text-zinc-500">
            <Crosshair className="h-3 w-3" />
            Zooms
          </div>
          <div className="mt-1.5 flex h-11 items-center gap-1.5 text-[10px] font-medium text-zinc-500">
            <Music2 className="h-3 w-3" />
            Music
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-6 cursor-pointer" onPointerDown={startScrub}>
            {ticks.map((tick) => (
              <div key={tick} className="absolute top-0" style={{ left: toPx(tick) }}>
                <div className="h-1.5 w-px bg-white/[0.14]" />
                <span className="absolute left-1 top-1.5 font-mono text-[9px] text-zinc-600">
                  {formatTime(tick)}
                </span>
              </div>
            ))}
          </div>

          <div
            ref={trackRef}
            className="relative mt-1 select-none"
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) {
                dispatch({ type: 'SELECT_ZOOM', id: null });
                startScrub(event);
              }
            }}
          >
            {/* Video track */}
            <div
              className="relative h-11 overflow-hidden rounded-lg bg-white/[0.025] ring-1 ring-white/[0.055]"
              onPointerDown={startScrub}
            >
              <div
                className="absolute inset-y-0 overflow-hidden rounded-md bg-gradient-to-r from-accent-500/[0.22] via-accent-500/[0.13] to-accent-500/[0.06] ring-1 ring-inset ring-accent-400/25"
                style={{ left: toPx(settings.trimStart), width: trimWidth }}
              >
                <div
                  className="pointer-events-none absolute inset-0 opacity-[0.05]"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(90deg, #fff 0 1px, transparent 1px 16px)',
                  }}
                />
                <div className="flex h-full items-center justify-between gap-2 px-3">
                  <span className="truncate text-[10px] font-medium text-zinc-200">
                    Screen recording
                  </span>
                  <span className="shrink-0 font-mono text-[9px] tabular-nums text-zinc-400">
                    {formatTime(duration)}
                  </span>
                </div>
                <div
                  onPointerDown={startTrim('start')}
                  className="absolute -left-1 top-0 flex h-full w-3 cursor-ew-resize items-center justify-center"
                  title="Trim start"
                >
                  <span className="h-5 w-[3px] rounded-full bg-accent-200/90 shadow shadow-black/40" />
                </div>
                <div
                  onPointerDown={startTrim('end')}
                  className="absolute -right-1 top-0 flex h-full w-3 cursor-ew-resize items-center justify-center"
                  title="Trim end"
                >
                  <span className="h-5 w-[3px] rounded-full bg-accent-200/90 shadow shadow-black/40" />
                </div>
              </div>
              <div
                className="pointer-events-none absolute inset-y-0 left-0 bg-ink-950/55"
                style={{ width: toPx(settings.trimStart) }}
              />
              <div
                className="pointer-events-none absolute inset-y-0 right-0 bg-ink-950/55"
                style={{ width: Math.max(0, trackWidth - toPx(settings.trimEnd)) }}
              />
            </div>

            {/* Recorded audio track */}
            <div
              className="relative mt-1.5 h-11 overflow-hidden rounded-lg bg-white/[0.025] ring-1 ring-white/[0.055]"
              onPointerDown={startScrub}
            >
              <div
                className="absolute inset-y-0 overflow-hidden rounded-md bg-accent-500/[0.045]"
                style={{ left: toPx(settings.trimStart), width: trimWidth }}
              >
                {trimmedAudioPeaks.length ? (
                  <Waveform
                    peaks={trimmedAudioPeaks}
                    tone="voice"
                    className="absolute inset-x-0 inset-y-1.5"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-[10px] text-zinc-600">
                    No audio in this recording
                  </div>
                )}
                {audioFadeIn > 0 && (
                  <div
                    className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-ink-950/85 to-transparent"
                    style={{ width: toPx(audioFadeIn) }}
                  />
                )}
                {audioFadeOut > 0 && (
                  <div
                    className="pointer-events-none absolute inset-y-0 right-0 bg-gradient-to-l from-ink-950/85 to-transparent"
                    style={{ width: toPx(audioFadeOut) }}
                  />
                )}
              </div>
              <div
                className="pointer-events-none absolute inset-y-0 left-0 bg-ink-950/55"
                style={{ width: toPx(settings.trimStart) }}
              />
              <div
                className="pointer-events-none absolute inset-y-0 right-0 bg-ink-950/55"
                style={{ width: Math.max(0, trackWidth - toPx(settings.trimEnd)) }}
              />
              <div
                onPointerDown={startFade('in')}
                className="absolute top-0 z-10 flex h-full w-3 -translate-x-1/2 cursor-ew-resize items-start justify-center pt-0.5"
                style={{ left: toPx(settings.trimStart + audioFadeIn) }}
                title="Drag to set the audio fade-in"
              >
                <span className="h-2 w-2 rounded-full bg-accent-200 shadow shadow-black/50" />
              </div>
              <div
                onPointerDown={startFade('out')}
                className="absolute top-0 z-10 flex h-full w-3 -translate-x-1/2 cursor-ew-resize items-start justify-center pt-0.5"
                style={{ left: toPx(settings.trimEnd - audioFadeOut) }}
                title="Drag to set the audio fade-out"
              >
                <span className="h-2 w-2 rounded-full bg-accent-200 shadow shadow-black/50" />
              </div>
              <span className="pointer-events-none absolute left-2 top-1 text-[9px] font-medium uppercase tracking-wide text-zinc-500">
                Recording audio
              </span>
            </div>

            {/* Zoom track */}
            <div
              className="relative mt-1.5 h-9 overflow-hidden rounded-lg bg-white/[0.02] ring-1 ring-white/[0.045]"
              onPointerDown={(event) => {
                dispatch({ type: 'SELECT_ZOOM', id: null });
                startScrub(event);
              }}
            >
              {zooms.map((zoom) => {
                const left = toPx(zoom.start);
                const width = Math.max(14, toPx(zoom.end) - toPx(zoom.start));
                const active = zoom.id === selectedZoomId;
                return (
                  <div
                    key={zoom.id}
                    onPointerDown={startZoomDrag(zoom, 'move')}
                    onClick={(event) => event.stopPropagation()}
                    className={`absolute top-1 flex h-7 cursor-grab items-center overflow-hidden rounded-md px-1.5 text-[10px] font-semibold transition active:cursor-grabbing ${
                      active
                        ? 'bg-gradient-to-r from-accent-500/45 to-accent-600/30 text-white ring-1 ring-accent-300/70'
                        : 'bg-gradient-to-r from-accent-500/20 to-accent-600/10 text-accent-200/90 ring-1 ring-accent-500/20 hover:from-accent-500/30 hover:to-accent-600/20'
                    }`}
                    style={{ left, width }}
                    title={`${zoom.scale.toFixed(2)}× · ${formatTime(zoom.start)}–${formatTime(zoom.end)}`}
                  >
                    <span className="pointer-events-none truncate">{zoom.scale.toFixed(1)}×</span>
                    <div
                      onPointerDown={startZoomDrag(zoom, 'start')}
                      className="absolute left-0 top-0 h-full w-1.5 cursor-ew-resize bg-white/10 hover:bg-white/30"
                    />
                    <div
                      onPointerDown={startZoomDrag(zoom, 'end')}
                      className="absolute right-0 top-0 h-full w-1.5 cursor-ew-resize bg-white/10 hover:bg-white/30"
                    />
                  </div>
                );
              })}
              {!zooms.length && (
                <div className="pointer-events-none flex h-full items-center justify-center text-[10px] text-zinc-600">
                  No zooms yet — record clicks, or add one at the playhead
                </div>
              )}
            </div>

            {/* Music track */}
            <div
              className="relative mt-1.5 h-11 overflow-hidden rounded-lg bg-white/[0.025] ring-1 ring-white/[0.055]"
              onPointerDown={startScrub}
            >
              {music ? (
                <>
                  <div
                    className="absolute inset-y-0 overflow-hidden rounded-md bg-emerald-400/[0.045]"
                    style={{ left: toPx(settings.trimStart), width: trimWidth }}
                  >
                    <Waveform
                      peaks={musicPeaks}
                      tone="music"
                      className="absolute inset-x-0 inset-y-1.5"
                    />
                  </div>
                  <div
                    className="pointer-events-none absolute inset-y-0 left-0 bg-ink-950/55"
                    style={{ width: toPx(settings.trimStart) }}
                  />
                  <div
                    className="pointer-events-none absolute inset-y-0 right-0 bg-ink-950/55"
                    style={{ width: Math.max(0, trackWidth - toPx(settings.trimEnd)) }}
                  />
                  <span className="pointer-events-none absolute left-2 top-1 flex max-w-[60%] items-center gap-1 truncate text-[9px] font-medium text-emerald-200/80">
                    <Music2 className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">{music.name}</span>
                    {settings.musicLoop && (
                      <span className="rounded bg-emerald-500/20 px-1 text-[8px] uppercase tracking-wide">
                        loop
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={openMusicPicker}
                    className="absolute right-8 top-1 rounded px-1.5 py-0.5 text-[9px] text-emerald-200/70 transition hover:bg-white/10 hover:text-emerald-100"
                  >
                    replace
                  </button>
                  <button
                    type="button"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => dispatch({ type: 'SET_MUSIC', music: null })}
                    className="absolute right-1 top-1 rounded p-0.5 text-emerald-200/60 transition hover:bg-red-500/15 hover:text-red-300"
                    aria-label="Remove background music"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={openMusicPicker}
                  disabled={musicBusy}
                  className="flex h-full w-full items-center justify-center gap-1.5 text-[10px] font-medium text-zinc-500 transition hover:bg-white/[0.03] hover:text-emerald-300 disabled:opacity-60"
                >
                  {musicBusy ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Reading audio…
                    </>
                  ) : (
                    <>
                      <Plus className="h-3 w-3" />
                      Add background music
                    </>
                  )}
                </button>
              )}
            </div>

            {musicError && <p className="mt-1 text-[10px] text-red-300">{musicError}</p>}

            {/* Playhead */}
            <div
              className="pointer-events-none absolute -top-7 bottom-0 z-20 w-px bg-accent-400/90"
              style={{ left: toPx(currentTime) }}
            >
              <span className="absolute -left-[3px] top-0 h-1.5 w-1.5 rounded-full bg-accent-300 shadow shadow-accent-500/50" />
            </div>
          </div>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(event) => void handleMusicFile(event)}
      />
    </div>
  );
}

function WaveformIcon() {
  return (
    <span className="flex h-3 w-3 items-end justify-between gap-[1px]" aria-hidden>
      <span className="h-1 w-[2px] rounded-full bg-current" />
      <span className="h-2.5 w-[2px] rounded-full bg-current" />
      <span className="h-1.5 w-[2px] rounded-full bg-current" />
      <span className="h-3 w-[2px] rounded-full bg-current" />
    </span>
  );
}
