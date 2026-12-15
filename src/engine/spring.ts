import type { SpringSpeed } from '../types';

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass: number;
}

/**
 * Presets are tuned for camera moves on a 60fps canvas render loop.
 * `slow` glides, `smooth` is the balanced default, `snappy` is crisp.
 */
export const SPRING_PRESETS: Record<SpringSpeed, SpringConfig> = {
  slow: { stiffness: 42, damping: 16, mass: 1.15 },
  smooth: { stiffness: 110, damping: 23, mass: 1 },
  snappy: { stiffness: 220, damping: 31, mass: 0.9 },
};

/**
 * Damped harmonic oscillator integrated with fixed sub-steps.
 * Sub-stepping keeps the spring stable when a frame is dropped (large dt)
 * while still being deterministic for any given dt sequence.
 */
export class DampedSpring {
  value: number;
  target: number;
  velocity = 0;

  constructor(value: number, target = value) {
    this.value = value;
    this.target = target;
  }

  reset(value: number) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  step(dt: number, config: SpringConfig): number {
    if (dt <= 0) return this.value;
    const clamped = Math.min(dt, 0.1);
    const substeps = Math.max(1, Math.ceil(clamped / (1 / 240)));
    const h = clamped / substeps;
    for (let i = 0; i < substeps; i += 1) {
      const force = -config.stiffness * (this.value - this.target);
      const friction = -config.damping * this.velocity;
      const acceleration = (force + friction) / config.mass;
      this.velocity += acceleration * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }

  /** True while the spring is visually settled on its target. */
  get settled(): boolean {
    return Math.abs(this.velocity) < 0.0005 && Math.abs(this.target - this.value) < 0.0005;
  }
}
