import type { ClickEvent, ZoomKeyframe } from '../types';
import { clamp } from './format';

let counter = 0;

export function uid(prefix = 'id'): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}`;
}

export const MIN_ZOOM_DURATION = 0.7;

export function createZoom(
  time: number,
  duration: number,
  scale: number,
  x = 0.5,
  y = 0.5,
): ZoomKeyframe {
  const length = clamp(2.4, MIN_ZOOM_DURATION, 6);
  const start = clamp(time - 0.35, 0, Math.max(0, duration - MIN_ZOOM_DURATION));
  const end = clamp(start + length, start + MIN_ZOOM_DURATION, duration);
  return {
    id: uid('zoom'),
    start,
    end,
    x: clamp(x, 0, 1),
    y: clamp(y, 0, 1),
    scale: clamp(scale, 1, 3),
  };
}

/**
 * Groups clicks into short clusters and turns each cluster into a zoom
 * segment, so a freshly recorded session already has auto-zooms that the user
 * can then drag, resize or delete.
 */
export function autoZoomsFromClicks(
  clicks: ClickEvent[],
  duration: number,
  scale: number,
): ZoomKeyframe[] {
  if (!clicks.length || duration <= 0) return [];
  const sorted = [...clicks].sort((a, b) => a.time - b.time);
  const clusters: ClickEvent[][] = [];
  let current: ClickEvent[] = [];
  for (const click of sorted) {
    const last = current[current.length - 1];
    if (last && click.time - last.time > 1.6) {
      clusters.push(current);
      current = [];
    }
    current.push(click);
  }
  if (current.length) clusters.push(current);

  const zooms: ZoomKeyframe[] = [];
  for (const cluster of clusters) {
    const first = cluster[0];
    const last = cluster[cluster.length - 1];
    const start = clamp(first.time - 0.4, 0, Math.max(0, duration - MIN_ZOOM_DURATION));
    const end = clamp(last.time + 1.2, start + MIN_ZOOM_DURATION, duration);
    if (end - start < MIN_ZOOM_DURATION) continue;
    const avgX = cluster.reduce((sum, c) => sum + c.x, 0) / cluster.length;
    const avgY = cluster.reduce((sum, c) => sum + c.y, 0) / cluster.length;
    zooms.push({
      id: uid('zoom'),
      start,
      end,
      x: clamp(avgX, 0, 1),
      y: clamp(avgY, 0, 1),
      scale: clamp(scale, 1, 3),
    });
  }
  return zooms;
}

export function sortZooms(zooms: ZoomKeyframe[]): ZoomKeyframe[] {
  return [...zooms].sort((a, b) => a.start - b.start);
}

export function normalizeZoom(zoom: ZoomKeyframe, duration: number): ZoomKeyframe {
  const maxStart = Math.max(0, duration - MIN_ZOOM_DURATION);
  const start = clamp(zoom.start, 0, maxStart);
  const end = clamp(zoom.end, start + MIN_ZOOM_DURATION, Math.max(start + MIN_ZOOM_DURATION, duration));
  return { ...zoom, start, end };
}
