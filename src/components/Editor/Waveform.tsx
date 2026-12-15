import { useEffect, useRef } from 'react';

interface WaveformProps {
  peaks: number[];
  tone?: 'voice' | 'music';
  className?: string;
}

const TONES = {
  voice: ['#aab3ff', '#6d7bff'],
  music: ['#5eead4', '#22d3ee'],
} as const;

/** Canvas peak meter used by the audio and music timeline lanes. */
export function Waveform({ peaks, tone = 'voice', className = '' }: WaveformProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const draw = () => {
      const rect = wrap.getBoundingClientRect();
      const width = Math.max(2, Math.round(rect.width));
      const height = Math.max(2, Math.round(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!peaks.length) return;

      const [top, bottom] = TONES[tone];
      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, top);
      gradient.addColorStop(1, bottom);
      ctx.fillStyle = gradient;

      const step = width / peaks.length;
      const barWidth = Math.max(1, Math.min(4, step * 0.62));
      const mid = height / 2;
      for (let index = 0; index < peaks.length; index += 1) {
        const amplitude = Math.max(0.035, Math.min(1, peaks[index]));
        const barHeight = Math.max(1.5, amplitude * (height - 4));
        const x = index * step + (step - barWidth) / 2;
        const y = mid - barHeight / 2;
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, barWidth / 2);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, barWidth, barHeight);
        }
      }
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [peaks, tone]);

  return (
    <div ref={wrapRef} className={`pointer-events-none ${className}`} aria-hidden>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
