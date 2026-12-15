import type { CSSProperties } from 'react';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  format?: (value: number) => string;
  onChange: (value: number) => void;
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  format,
  onChange,
}: SliderProps) {
  const fill = max === min ? 0 : ((value - min) / (max - min)) * 100;
  return (
    <label className="block select-none">
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="text-[11px] font-medium text-zinc-400">{label}</span>
        <span className="rounded-md bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-300 ring-1 ring-white/[0.04]">
          {format ? format(value) : `${Math.round(value * 10) / 10}${suffix}`}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ '--fill': `${fill}%` } as CSSProperties}
        aria-label={label}
      />
    </label>
  );
}
