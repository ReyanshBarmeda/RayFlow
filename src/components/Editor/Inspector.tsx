import { useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import {
  Camera,
  Check,
  Crop,
  Frame,
  LayoutTemplate,
  Loader2,
  Music2,
  Palette,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BACKGROUNDS } from '../../engine/backgrounds';
import { createMusicTrack } from '../../engine/audio';
import { formatTime } from '../../engine/format';
import { useEditor, useEditorDispatch } from '../../context/EditorContext';
import type { AspectRatio, BackgroundPreset, SpringSpeed } from '../../types';
import { Section, Toggle } from '../ui/Section';
import { Segmented } from '../ui/Segmented';
import { Slider } from '../ui/Slider';
import { Waveform } from './Waveform';

function swatchStyle(preset: BackgroundPreset): CSSProperties {
  if (preset.kind === 'solid') return { background: preset.colors[0] };
  return { background: `linear-gradient(${preset.angle ?? 135}deg, ${preset.colors.join(', ')})` };
}

const FORMATS: { value: AspectRatio; label: string; detail: string; ratio: string }[] = [
  { value: '16:9', label: 'Landscape', detail: 'YouTube · desktop', ratio: '16:9' },
  { value: '9:16', label: 'Portrait', detail: 'Shorts · Reels', ratio: '9:16' },
  { value: '1:1', label: 'Square', detail: 'Feed · social', ratio: '1:1' },
];

const WEBCAM_POSITIONS = [
  ['top-left', 'Top left'],
  ['top-right', 'Top right'],
  ['bottom-left', 'Bottom left'],
  ['bottom-right', 'Bottom right'],
] as const;

function positionStyle(position: (typeof WEBCAM_POSITIONS)[number][0]): CSSProperties {
  const edge = 5;
  if (position === 'top-left') return { left: edge, top: edge };
  if (position === 'top-right') return { right: edge, top: edge };
  if (position === 'bottom-left') return { left: edge, bottom: edge };
  return { right: edge, bottom: edge };
}

export function Inspector() {
  const { settings, session, currentTime, music, audioPeaks, audioSilence } = useEditor();
  const dispatch = useEditorDispatch();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);

  const patch = (value: Partial<typeof settings>) =>
    dispatch({ type: 'SET_SETTINGS', patch: value });

  const duration = session?.duration ?? 0;
  const clipLength = Math.max(0.2, settings.trimEnd - settings.trimStart);
  const fadeLimit = clipLength / 2;
  const isSquare = settings.aspectRatio === '1:1';

  const applyFormat = (aspectRatio: AspectRatio) => {
    if (aspectRatio === '16:9') {
      patch({ aspectRatio, padding: 48, borderRadius: 18 });
    } else if (aspectRatio === '9:16') {
      patch({ aspectRatio, padding: 36, borderRadius: 20 });
    } else {
      patch({
        aspectRatio,
        padding: 40,
        borderRadius: 20,
        cropX: 0.5,
        cropY: 0.5,
        squareGuides: true,
      });
    }
  };

  const trimSilence = () => {
    if (!audioSilence) return;
    patch({
      trimStart: Math.max(0, Number(audioSilence.start.toFixed(2))),
      trimEnd: Math.min(duration, Number(audioSilence.end.toFixed(2))),
    });
  };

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
    <aside className="flex w-[318px] shrink-0 flex-col border-l border-white/[0.06] bg-ink-900/70">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.06] px-4">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-500" />
          <span className="text-[11px] font-semibold tracking-[0.01em] text-zinc-300">
            Inspector
          </span>
        </div>
        <button
          type="button"
          onClick={() => dispatch({ type: 'RESET' })}
          title="Reset all settings"
          aria-label="Reset all settings"
          className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        <div className="h-full overflow-y-auto pb-4">
        <Section
          title="Format"
          icon={<LayoutTemplate className="h-3.5 w-3.5" />}
        >
          <div className="grid grid-cols-3 gap-1.5">
            {FORMATS.map((format) => {
              const active = settings.aspectRatio === format.value;
              return (
                <button
                  key={format.value}
                  type="button"
                  onClick={() => applyFormat(format.value)}
                  className={`relative rounded-xl p-2 text-left ring-1 transition ${
                    active
                      ? 'bg-accent-500/[0.12] ring-accent-400/50'
                      : 'bg-white/[0.02] ring-white/[0.055] hover:bg-white/[0.04] hover:ring-white/[0.14]'
                  }`}
                  title={format.detail}
                >
                  <span className="flex h-8 items-center justify-center">
                    <span
                      className={`block rounded-[3px] border ${
                        format.value === '16:9'
                          ? 'h-4 w-7'
                          : format.value === '9:16'
                            ? 'h-7 w-4'
                            : 'h-6 w-6'
                      } ${active ? 'border-accent-300 bg-accent-400/20' : 'border-zinc-600'}`}
                    />
                  </span>
                  <span
                    className={`mt-1 block text-[10px] font-medium ${
                      active ? 'text-accent-200' : 'text-zinc-400'
                    }`}
                  >
                    {format.label}
                  </span>
                  <span className="block font-mono text-[9px] text-zinc-600">{format.ratio}</span>
                  {active && (
                    <Check className="absolute right-1.5 top-1.5 h-3 w-3 text-accent-300" />
                  )}
                </button>
              );
            })}
          </div>
          {isSquare && (
            <div className="flex items-center justify-between rounded-lg border border-accent-500/20 bg-accent-500/[0.08] px-2.5 py-2">
              <span className="flex items-center gap-1.5 text-[10px] font-medium text-accent-200">
                <Square className="h-3 w-3" />
                Square workspace
              </span>
              <span className="font-mono text-[9px] text-accent-300/70">1080 × 1080</span>
            </div>
          )}
        </Section>

        <Section title="Window" icon={<Frame className="h-3.5 w-3.5" />}>
          <Slider
            label="Padding"
            value={settings.padding}
            min={0}
            max={120}
            onChange={(padding) => patch({ padding })}
            suffix="px"
          />
          <Slider
            label="Corner radius"
            value={settings.borderRadius}
            min={0}
            max={48}
            onChange={(borderRadius) => patch({ borderRadius })}
            suffix="px"
          />
          <Slider
            label="Shadow blur"
            value={settings.shadowBlur}
            min={0}
            max={120}
            onChange={(shadowBlur) => patch({ shadowBlur })}
            suffix="px"
          />
          <Slider
            label="Inset"
            value={settings.inset}
            min={0}
            max={24}
            onChange={(inset) => patch({ inset })}
            suffix="px"
          />
        </Section>

        {isSquare && (
          <Section
            title="Square crop"
            icon={<Crop className="h-3.5 w-3.5" />}
            action={
              <button
                type="button"
                onClick={() => patch({ cropX: 0.5, cropY: 0.5 })}
                className="flex items-center gap-1 text-[10px] text-zinc-500 transition hover:text-zinc-300"
              >
                <Crop className="h-3 w-3" />
                Center
              </button>
            }
          >
            <Slider
              label="Horizontal focus"
              value={settings.cropX}
              min={0}
              max={1}
              step={0.01}
              onChange={(cropX) => patch({ cropX })}
              format={(value) => `${Math.round(value * 100)}%`}
            />
            <Slider
              label="Vertical focus"
              value={settings.cropY}
              min={0}
              max={1}
              step={0.01}
              onChange={(cropY) => patch({ cropY })}
              format={(value) => `${Math.round(value * 100)}%`}
            />
            <Toggle
              label="Safe-area guides"
              checked={settings.squareGuides}
              onChange={(squareGuides) => patch({ squareGuides })}
            />
            <p className="text-[10px] leading-relaxed text-zinc-600">
              Click the canvas with no zoom selected to move the square crop. Guides are
              preview-only and never exported.
            </p>
          </Section>
        )}

        <Section title="Background" icon={<Palette className="h-3.5 w-3.5" />}>
          <div className="grid grid-cols-3 gap-2">
            {BACKGROUNDS.map((preset) => {
              const active = settings.background === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => patch({ background: preset.id })}
                  className="group text-left"
                  title={preset.name}
                >
                  <span className="relative block">
                    <span
                      className={`block h-12 w-full rounded-lg ring-1 transition ${
                        active
                          ? 'ring-2 ring-white/80 ring-offset-2 ring-offset-ink-900'
                          : 'ring-white/10 group-hover:ring-white/25'
                      }`}
                      style={swatchStyle(preset)}
                    />
                    {active && (
                      <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </span>
                  <span
                    className={`mt-1.5 block truncate text-[10px] ${
                      active ? 'text-zinc-200' : 'text-zinc-500'
                    }`}
                  >
                    {preset.name}
                  </span>
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="Camera" icon={<Video className="h-3.5 w-3.5" />}>
          <Slider
            label="Default zoom level"
            value={settings.zoomLevel}
            min={1.3}
            max={2.5}
            step={0.05}
            onChange={(zoomLevel) => patch({ zoomLevel })}
            format={(value) => `${value.toFixed(2)}×`}
          />
          <div>
            <p className="mb-1.5 text-[11px] font-medium text-zinc-400">Spring speed</p>
            <Segmented<SpringSpeed>
              value={settings.springSpeed}
              onChange={(springSpeed) => patch({ springSpeed })}
              options={[
                { value: 'slow', label: 'Slow' },
                { value: 'smooth', label: 'Smooth' },
                { value: 'snappy', label: 'Snappy' },
              ]}
            />
          </div>
          <Toggle
            label="Render custom cursor"
            checked={settings.showCursor}
            onChange={(showCursor) => patch({ showCursor })}
          />
          <Slider
            label="Cursor size"
            value={settings.cursorSize}
            min={14}
            max={48}
            onChange={(cursorSize) => patch({ cursorSize })}
            suffix="px"
          />
          <Toggle
            label="Motion blur"
            checked={settings.motionBlur}
            onChange={(motionBlur) => patch({ motionBlur })}
          />
        </Section>

        {session?.webcam && (
          <Section title="Webcam" icon={<Camera className="h-3.5 w-3.5" />}>
            <Toggle
              label="Show webcam bubble"
              checked={settings.webcamEnabled}
              onChange={(webcamEnabled) => patch({ webcamEnabled })}
            />
            <Slider
              label="Bubble size"
              value={settings.webcamSize}
              min={12}
              max={40}
              onChange={(webcamSize) => patch({ webcamSize })}
              suffix="%"
            />
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-zinc-400">Shape</p>
              <Segmented<'circle' | 'rounded'>
                value={settings.webcamShape}
                onChange={(webcamShape) => patch({ webcamShape })}
                options={[
                  { value: 'circle', label: 'Circle' },
                  { value: 'rounded', label: 'Rounded' },
                ]}
              />
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-zinc-400">Position</p>
              <div className="grid grid-cols-4 gap-1.5">
                {WEBCAM_POSITIONS.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => patch({ webcamPosition: value })}
                    title={label}
                    aria-label={label}
                    className={`relative h-9 rounded-lg ring-1 transition ${
                      settings.webcamPosition === value
                        ? 'bg-accent-500/[0.12] ring-accent-500/40'
                        : 'bg-white/[0.02] ring-white/[0.055] hover:bg-white/[0.04] hover:ring-white/[0.14]'
                    }`}
                  >
                    <span
                      className={`absolute h-2.5 w-3 rounded-[2px] ${
                        settings.webcamPosition === value ? 'bg-accent-300' : 'bg-zinc-600'
                      }`}
                      style={positionStyle(value)}
                    />
                  </button>
                ))}
              </div>
            </div>
            <Toggle
              label="Mirror webcam"
              checked={settings.webcamMirror}
              onChange={(webcamMirror) => patch({ webcamMirror })}
            />
          </Section>
        )}

        <Section
          title="Recording audio"
          icon={<Volume2 className="h-3.5 w-3.5" />}
          action={
            <button
              type="button"
              onClick={() => patch({ muted: !settings.muted })}
              className="flex items-center gap-1 text-[10px] text-zinc-500 transition hover:text-zinc-300"
            >
              {settings.muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
              {settings.muted ? 'Muted' : 'On'}
            </button>
          }
        >
          {audioPeaks.length > 0 && (
            <div className="h-9 overflow-hidden rounded-lg bg-black/25 px-1 ring-1 ring-white/[0.055]">
              <Waveform peaks={audioPeaks} tone="voice" className="relative h-full" />
            </div>
          )}
          <Slider
            label="Volume"
            value={settings.volume}
            min={0}
            max={1}
            step={0.01}
            onChange={(volume) => patch({ volume })}
            format={(value) => `${Math.round(value * 100)}%`}
          />
          <Slider
            label="Fade in"
            value={settings.audioFadeIn}
            min={0}
            max={Math.max(0.1, fadeLimit)}
            step={0.05}
            onChange={(audioFadeIn) => patch({ audioFadeIn })}
            format={(value) => `${value.toFixed(1)}s`}
          />
          <Slider
            label="Fade out"
            value={settings.audioFadeOut}
            min={0}
            max={Math.max(0.1, fadeLimit)}
            step={0.05}
            onChange={(audioFadeOut) => patch({ audioFadeOut })}
            format={(value) => `${value.toFixed(1)}s`}
          />
          <button
            type="button"
            disabled={!audioSilence}
            onClick={trimSilence}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/[0.04] px-2 py-1.5 text-[10px] font-medium text-zinc-300 ring-1 ring-white/[0.055] transition hover:bg-white/[0.07] disabled:opacity-40"
          >
            <Scissors className="h-3 w-3" />
            {audioSilence ? 'Trim silent edges' : 'No silent edges detected'}
          </button>
        </Section>

        <Section
          title="Music"
          icon={<Music2 className="h-3.5 w-3.5" />}
          action={
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 text-[10px] text-zinc-500 transition hover:text-emerald-300"
            >
              <Upload className="h-3 w-3" />
              {music ? 'Replace' : 'Import'}
            </button>
          }
        >
          {music ? (
            <>
              <div className="rounded-lg bg-black/25 p-2 ring-1 ring-white/[0.055]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-emerald-200">
                    <Music2 className="h-3 w-3 shrink-0" />
                    <span className="truncate">{music.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'SET_MUSIC', music: null })}
                    className="shrink-0 rounded p-0.5 text-zinc-500 transition hover:bg-red-500/10 hover:text-red-300"
                    aria-label="Remove background music"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
                <div className="mt-1.5 h-8 overflow-hidden">
                  <Waveform peaks={music.waveform} tone="music" className="relative h-full" />
                </div>
                <p className="mt-1 font-mono text-[9px] text-zinc-600">
                  {formatTime(music.duration)} · local file
                </p>
              </div>
              <Slider
                label="Music volume"
                value={settings.musicVolume}
                min={0}
                max={1}
                step={0.01}
                onChange={(musicVolume) => patch({ musicVolume })}
                format={(value) => `${Math.round(value * 100)}%`}
              />
              <Toggle
                label="Loop to fill the clip"
                checked={settings.musicLoop}
                onChange={(musicLoop) => patch({ musicLoop })}
              />
              <Slider
                label="Start offset"
                value={settings.musicStart}
                min={0}
                max={Math.max(0.1, music.duration)}
                step={0.1}
                onChange={(musicStart) => patch({ musicStart })}
                format={(value) => formatTime(value)}
              />
              <Slider
                label="Fade in"
                value={settings.musicFadeIn}
                min={0}
                max={Math.max(0.1, fadeLimit)}
                step={0.05}
                onChange={(musicFadeIn) => patch({ musicFadeIn })}
                format={(value) => `${value.toFixed(1)}s`}
              />
              <Slider
                label="Fade out"
                value={settings.musicFadeOut}
                min={0}
                max={Math.max(0.1, fadeLimit)}
                step={0.05}
                onChange={(musicFadeOut) => patch({ musicFadeOut })}
                format={(value) => `${value.toFixed(1)}s`}
              />
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={musicBusy}
                className="flex w-full flex-col items-center gap-1.5 rounded-xl border border-dashed border-white/[0.09] bg-white/[0.015] px-3 py-4 text-[10px] text-zinc-500 transition hover:border-emerald-400/30 hover:bg-emerald-400/[0.03] hover:text-emerald-300 disabled:opacity-60"
              >
                {musicBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Music2 className="h-4 w-4" />
                )}
                <span>{musicBusy ? 'Decoding audio…' : 'Import a music file'}</span>
                <span className="text-[9px] text-zinc-600">MP3 · WAV · M4A · OGG</span>
              </button>
              <p className="text-[10px] leading-relaxed text-zinc-600">
                Add a background track, loop it under the clip, and fade it in and out.
              </p>
            </>
          )}
          {musicError && <p className="text-[10px] text-red-300">{musicError}</p>}
        </Section>

        <Section
          title="Trim"
          icon={<Scissors className="h-3.5 w-3.5" />}
          action={
            <span className="font-mono text-[9px] text-zinc-500">
              {formatTime(settings.trimStart)} – {formatTime(settings.trimEnd)}
            </span>
          }
        >
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() =>
                patch({ trimStart: Math.min(currentTime, settings.trimEnd - 0.2) })
              }
              className="rounded-lg bg-white/[0.04] px-2 py-1.5 text-[10px] font-medium text-zinc-300 ring-1 ring-white/[0.055] transition hover:bg-white/[0.07]"
            >
              Start → playhead
            </button>
            <button
              type="button"
              onClick={() =>
                patch({ trimEnd: Math.max(currentTime, settings.trimStart + 0.2) })
              }
              className="rounded-lg bg-white/[0.04] px-2 py-1.5 text-[10px] font-medium text-zinc-300 ring-1 ring-white/[0.055] transition hover:bg-white/[0.07]"
            >
              End → playhead
            </button>
          </div>
          <button
            type="button"
            onClick={() => patch({ trimStart: 0, trimEnd: duration })}
            className="w-full rounded-lg px-2 py-1.5 text-[10px] font-medium text-zinc-500 ring-1 ring-white/[0.055] transition hover:bg-white/[0.04] hover:text-zinc-200"
          >
            Reset trim
          </button>
        </Section>

        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0b0b10] to-transparent" />
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(event) => void handleMusicFile(event)}
      />
    </aside>
  );
}
