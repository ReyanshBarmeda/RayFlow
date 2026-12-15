import type { BackgroundPreset } from '../types';

/**
 * Every preset is rendered procedurally on the canvas (no images, no network),
 * so the preview and the export share the exact same pixels.
 */
export const BACKGROUNDS: BackgroundPreset[] = [
  {
    id: 'aurora',
    name: 'Aurora',
    kind: 'gradient',
    colors: ['#6d5efc', '#22d3ee', '#f472b6'],
    angle: 135,
    pattern: 'mesh',
  },
  {
    id: 'sunset',
    name: 'Sunset',
    kind: 'gradient',
    colors: ['#ff8a4c', '#ff2d78', '#7c3aed'],
    angle: 160,
    pattern: 'mesh',
  },
  {
    id: 'ocean',
    name: 'Ocean',
    kind: 'gradient',
    colors: ['#0ea5e9', '#0f766e', '#0b1020'],
    angle: 120,
    pattern: 'mesh',
  },
  {
    id: 'grape',
    name: 'Grape',
    kind: 'gradient',
    colors: ['#7c3aed', '#db2777', '#1e1b4b'],
    angle: 140,
    pattern: 'mesh',
  },
  {
    id: 'mint',
    name: 'Mint',
    kind: 'gradient',
    colors: ['#34d399', '#22d3ee', '#0f172a'],
    angle: 110,
    pattern: 'mesh',
  },
  {
    id: 'ember',
    name: 'Ember',
    kind: 'gradient',
    colors: ['#f59e0b', '#ef4444', '#111827'],
    angle: 150,
    pattern: 'mesh',
  },
  {
    id: 'grid',
    name: 'Grid',
    kind: 'wallpaper',
    colors: ['#0f172a', '#1e293b'],
    angle: 135,
    pattern: 'grid',
  },
  {
    id: 'dots',
    name: 'Dots',
    kind: 'wallpaper',
    colors: ['#111827', '#1f2937'],
    angle: 135,
    pattern: 'dots',
  },
  { id: 'midnight', name: 'Midnight', kind: 'solid', colors: ['#0b0b0f'] },
  { id: 'slate', name: 'Slate', kind: 'solid', colors: ['#16161d'] },
  { id: 'graphite', name: 'Graphite', kind: 'solid', colors: ['#2b2b35'] },
  { id: 'paper', name: 'Paper', kind: 'solid', colors: ['#f4f4f5'] },
];

export const DEFAULT_BACKGROUND_ID = 'aurora';

export function getBackground(id: string): BackgroundPreset {
  return BACKGROUNDS.find((preset) => preset.id === id) ?? BACKGROUNDS[0];
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const value = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const int = Number.parseInt(value, 16);
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Paints the full background at device resolution and returns the canvas so the
 * renderer can cache it until the size or preset changes.
 */
export function paintBackground(
  preset: BackgroundPreset,
  width: number,
  height: number,
  dpr: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(dpr, dpr);

  const [base] = preset.colors;

  if (preset.kind === 'solid') {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
    paintVignette(ctx, width, height, 0.18);
    return canvas;
  }

  const angle = ((preset.angle ?? 135) * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.hypot(width, height) / 2;
  const dx = Math.cos(angle) * radius;
  const dy = Math.sin(angle) * radius;
  const gradient = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  preset.colors.forEach((color, index) => {
    gradient.addColorStop(index / Math.max(1, preset.colors.length - 1), color);
  });
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  if (preset.pattern === 'mesh') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const blobs = [
      { x: 0.18, y: 0.22, r: 0.55, c: preset.colors[0], a: 0.5 },
      { x: 0.82, y: 0.16, r: 0.5, c: preset.colors[1], a: 0.45 },
      { x: 0.62, y: 0.86, r: 0.62, c: preset.colors[2] ?? preset.colors[1], a: 0.42 },
    ];
    for (const blob of blobs) {
      const radial = ctx.createRadialGradient(
        blob.x * width,
        blob.y * height,
        0,
        blob.x * width,
        blob.y * height,
        blob.r * Math.max(width, height),
      );
      radial.addColorStop(0, rgba(blob.c, blob.a));
      radial.addColorStop(1, rgba(blob.c, 0));
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  if (preset.pattern === 'grid') {
    const step = Math.max(28, Math.round(Math.min(width, height) / 24));
    ctx.strokeStyle = 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; x < width; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
    }
    for (let y = step; y < height; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();
  }

  if (preset.pattern === 'dots') {
    const step = Math.max(18, Math.round(Math.min(width, height) / 32));
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let y = step / 2; y < height; y += step) {
      for (let x = step / 2; x < width; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  paintVignette(ctx, width, height, 0.32);
  return canvas;
}

function paintVignette(ctx: CanvasRenderingContext2D, width: number, height: number, strength: number) {
  const radial = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.25,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.75,
  );
  radial.addColorStop(0, 'rgba(0,0,0,0)');
  radial.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, height);
}
