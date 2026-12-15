import type { ClickEvent, PointerSample, ProjectSettings, ZoomKeyframe } from '../types';
import { getBackground, paintBackground } from './backgrounds';
import { clamp, ratioOf } from './format';
import { DampedSpring, SPRING_PRESETS } from './spring';

export interface CameraState {
  scale: number;
  focusX: number;
  focusY: number;
}

export interface FrameSize {
  width: number;
  height: number;
}

export interface NormalizedPoint {
  x: number;
  y: number;
}

const CURSOR_SPRING = { stiffness: 280, damping: 36, mass: 0.75 };
const RIPPLE_DURATION = 0.55;

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.max(0, Math.min(radius, Math.min(width, height) / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.arcTo(x + width, y, x + width, y + r, r);
  ctx.lineTo(x + width, y + height - r);
  ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
  ctx.lineTo(x + r, y + height);
  ctx.arcTo(x, y + height, x, y + height - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/**
 * Frame-by-frame compositor. Everything visible in the preview — padding,
 * background, rounded window, shadow, camera zoom/pan, cursor and ripples — is
 * drawn here, so the exported canvas stream is pixel-identical to the preview.
 *
 * Animation state (springs, camera, cursor) lives in this class, never in React
 * state, so a 60fps render loop never triggers a re-render.
 */
export class CanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private video: HTMLVideoElement | null = null;
  private webcam: HTMLVideoElement | null = null;

  width = 960;
  height = 540;
  dpr = 1;

  settings: ProjectSettings;
  zooms: ZoomKeyframe[] = [];
  clicks: ClickEvent[] = [];
  pointers: PointerSample[] = [];

  /** Set by the export loop so the preview RAF can yield the canvas. */
  externallyDriven = false;

  private scaleSpring = new DampedSpring(1);
  private focusXSpring = new DampedSpring(0.5);
  private focusYSpring = new DampedSpring(0.5);
  private cursorX = new DampedSpring(0.5);
  private cursorY = new DampedSpring(0.5);
  private cursorInitialized = false;

  private frame: FrameSize = { width: 0, height: 0 };
  /** Aspect ratio of the source recording, used to invert the cover crop. */
  private sourceAspect = 16 / 9;
  private camera: CameraState = { scale: 1, focusX: 0.5, focusY: 0.5 };
  private bgCache: HTMLCanvasElement | null = null;
  private bgKey = '';
  private lastTime = 0;
  /** Converts authoring units (defined at 1080p) into current canvas pixels. */
  private uiScale = 1;

  constructor(canvas: HTMLCanvasElement, settings: ProjectSettings) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.settings = settings;
  }

  setVideo(video: HTMLVideoElement | null) {
    this.video = video;
    this.cursorInitialized = false;
  }

  setWebcam(webcam: HTMLVideoElement | null) {
    this.webcam = webcam;
  }

  setSettings(settings: ProjectSettings) {
    if (settings.background !== this.settings.background) this.bgCache = null;
    this.settings = settings;
  }

  setZooms(zooms: ZoomKeyframe[]) {
    this.zooms = [...zooms].sort((a, b) => a.start - b.start);
  }

  setClicks(clicks: ClickEvent[]) {
    this.clicks = clicks;
  }

  setPointers(pointers: PointerSample[]) {
    this.pointers = pointers;
    this.cursorInitialized = false;
  }

  resize(cssWidth: number, cssHeight: number, dpr = window.devicePixelRatio || 1) {
    const width = Math.max(2, Math.round(cssWidth));
    const height = Math.max(2, Math.round(cssHeight));
    this.width = width;
    this.height = height;
    this.dpr = Math.min(Math.max(dpr, 1), 2);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.bgCache = null;
  }

  /** Switches the backing store to a fixed export resolution (dpr = 1). */
  setOutputSize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.dpr = 1;
    this.canvas.width = width;
    this.canvas.height = height;
    this.bgCache = null;
  }

  getCameraTarget(time: number): CameraState {
    let active: ZoomKeyframe | null = null;
    for (const zoom of this.zooms) {
      if (time >= zoom.start && time <= zoom.end) {
        if (!active || zoom.start >= active.start) active = zoom;
      }
    }
    if (!active) return { scale: 1, focusX: 0.5, focusY: 0.5 };
    const source = active.follow
      ? this.pointerAt(time)
      : { x: clamp(active.x, 0, 1), y: clamp(active.y, 0, 1) };
    // Zoom focal points are stored in source-video space. The window shows a
    // cover crop, so translate the point into the visible frame before the
    // camera pans to it.
    const point = this.sourceToFramePoint(source.x, source.y);
    const margin = active.follow ? 0.08 : 0;
    return {
      scale: clamp(active.scale, 1, 3),
      focusX: clamp(point.x, margin, 1 - margin),
      focusY: clamp(point.y, margin, 1 - margin),
    };
  }

  /**
   * Maps a normalized source-video point into the visible, cover-cropped frame.
   * Points outside the crop stick to the nearest frame edge.
   */
  private sourceToFramePoint(x: number, y: number, frame = this.frame): NormalizedPoint {
    if (!frame.width || !frame.height) return { x, y };
    const sourceAspect = this.sourceAspect;
    const frameAspect = frame.width / frame.height;
    if (sourceAspect > frameAspect) {
      const visible = frameAspect / sourceAspect;
      const origin = clamp(this.settings.cropX, 0, 1) * (1 - visible);
      return { x: clamp((x - origin) / visible, 0, 1), y };
    }
    const visible = sourceAspect / frameAspect;
    const origin = clamp(this.settings.cropY, 0, 1) * (1 - visible);
    return { x, y: clamp((y - origin) / visible, 0, 1) };
  }

  /** Jumps the camera (and cursor) to the target for a time — used for scrubbing. */
  snap(time: number) {
    const target = this.getCameraTarget(time);
    this.scaleSpring.reset(target.scale);
    this.focusXSpring.reset(target.focusX);
    this.focusYSpring.reset(target.focusY);
    const pointer = this.pointerAt(time);
    this.cursorX.reset(pointer.x);
    this.cursorY.reset(pointer.y);
    this.cursorInitialized = true;
  }

  render(time: number, dt: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.lastTime = time;

    const { width: W, height: H, dpr } = this;
    this.uiScale = Math.min(W, H) / 1080;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    this.drawBackground(ctx, W, H);

    const video = this.video;
    const ready = Boolean(video && video.readyState >= 2 && video.videoWidth > 0);
    if (!video || !ready) {
      this.drawPlaceholder(ctx, W, H);
      return;
    }

    const frame = this.layoutFrame(W, H, video);
    this.frame = frame;
    this.sourceAspect = video.videoWidth / Math.max(1, video.videoHeight);

    const config = SPRING_PRESETS[this.settings.springSpeed];
    const target = this.getCameraTarget(time);
    this.scaleSpring.target = target.scale;
    this.focusXSpring.target = target.focusX;
    this.focusYSpring.target = target.focusY;

    if (dt > 0) {
      this.scaleSpring.step(dt, config);
      this.focusXSpring.step(dt, config);
      this.focusYSpring.step(dt, config);

      const pointer = this.pointerAt(time);
      if (!this.cursorInitialized) {
        this.cursorX.reset(pointer.x);
        this.cursorY.reset(pointer.y);
        this.cursorInitialized = true;
      }
      this.cursorX.target = pointer.x;
      this.cursorY.target = pointer.y;
      this.cursorX.step(dt, CURSOR_SPRING);
      this.cursorY.step(dt, CURSOR_SPRING);
    } else {
      this.snap(time);
    }

    const camera: CameraState = {
      scale: this.scaleSpring.value,
      focusX: this.focusXSpring.value,
      focusY: this.focusYSpring.value,
    };
    this.camera = camera;

    const motion = this.settings.motionBlur
      ? Math.min(
          10,
          Math.abs(this.scaleSpring.velocity) * 110 +
            Math.hypot(this.focusXSpring.velocity, this.focusYSpring.velocity) * 48,
        )
      : 0;

    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(camera.scale, camera.scale);
    ctx.translate(-camera.focusX * frame.width, -camera.focusY * frame.height);
    this.drawWindow(ctx, video, frame, camera.scale, motion);
    this.drawCursor(ctx, time, frame, camera.scale);
    this.drawWebcam(ctx, frame);
    ctx.restore();
  }

  /** Maps a pointer position on the canvas back into normalized video space. */
  screenToVideoPoint(clientX: number, clientY: number): NormalizedPoint {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * (this.width / rect.width);
    const y = (clientY - rect.top) * (this.height / rect.height);
    const { scale, focusX, focusY } = this.camera;
    const frame = this.frame;
    if (!frame.width || !frame.height) return { x: 0.5, y: 0.5 };
    const localX = (x - this.width / 2) / scale + focusX * frame.width;
    const localY = (y - this.height / 2) / scale + focusY * frame.height;
    const frameX = clamp(localX / frame.width, 0, 1);
    const frameY = clamp(localY / frame.height, 0, 1);

    // The window draws the recording with "cover" cropping, so invert that
    // mapping before handing the point back to zoom or 1:1 crop controls.
    const frameAspect = frame.width / frame.height;
    if (this.sourceAspect > frameAspect) {
      const visible = frameAspect / this.sourceAspect;
      return {
        x: clamp(
          clamp(this.settings.cropX, 0, 1) * (1 - visible) + frameX * visible,
          0,
          1,
        ),
        y: frameY,
      };
    }
    const visible = this.sourceAspect / frameAspect;
    return {
      x: frameX,
      y: clamp(
        clamp(this.settings.cropY, 0, 1) * (1 - visible) + frameY * visible,
        0,
        1,
      ),
    };
  }

  /**
   * Converts a source-video point into crop offsets that place that point in the
   * middle of the visible square frame. Used by click-to-position square crops.
   */
  cropFocusForSourcePoint(point: NormalizedPoint): { cropX: number; cropY: number } {
    const frame = this.frame;
    if (!frame.width || !frame.height) {
      return { cropX: point.x, cropY: point.y };
    }
    const frameAspect = frame.width / frame.height;
    let { cropX, cropY } = this.settings;
    if (this.sourceAspect > frameAspect) {
      const visible = frameAspect / this.sourceAspect;
      const max = 1 - visible;
      cropX = max > 0.001 ? clamp((point.x - visible / 2) / max, 0, 1) : 0.5;
    } else {
      const visible = this.sourceAspect / frameAspect;
      const max = 1 - visible;
      cropY = max > 0.001 ? clamp((point.y - visible / 2) / max, 0, 1) : 0.5;
    }
    return { cropX, cropY };
  }

  private layoutFrame(width: number, height: number, video: HTMLVideoElement): FrameSize {
    const padding = clamp(this.settings.padding * this.uiScale, 0, Math.min(width, height) * 0.4);
    const availableW = Math.max(60, width - padding * 2);
    const availableH = Math.max(60, height - padding * 2);
    const videoAspect = video.videoWidth / Math.max(1, video.videoHeight);
    const aspect = ratioOf(this.settings.aspectRatio, videoAspect);
    let frameW = availableW;
    let frameH = frameW / aspect;
    if (frameH > availableH) {
      frameH = availableH;
      frameW = frameH * aspect;
    }
    return { width: frameW, height: frameH };
  }

  private drawBackground(ctx: CanvasRenderingContext2D, width: number, height: number) {
    const key = `${width}x${height}@${this.dpr}|${this.settings.background}`;
    if (!this.bgCache || this.bgKey !== key) {
      this.bgCache = paintBackground(getBackground(this.settings.background), width, height, this.dpr);
      this.bgKey = key;
    }
    ctx.drawImage(this.bgCache, 0, 0, width, height);
  }

  private drawWindow(
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    frame: FrameSize,
    scale: number,
    motion = 0,
  ) {
    const { width: fw, height: fh } = frame;
    const radius = clamp(this.settings.borderRadius * this.uiScale, 0, Math.min(fw, fh) / 2);
    const shadow = clamp(this.settings.shadowBlur * this.uiScale, 0, 120);

    if (shadow > 0) {
      ctx.save();
      roundRectPath(ctx, 0, 0, fw, fh, radius);
      ctx.shadowColor = `rgba(0, 0, 0, ${0.28 + Math.min(0.34, shadow / 260)})`;
      ctx.shadowBlur = shadow / scale;
      ctx.shadowOffsetY = (shadow * 0.22) / scale;
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    roundRectPath(ctx, 0, 0, fw, fh, radius);
    ctx.clip();
    if (motion > 0.15) ctx.filter = `blur(${Math.min(4, motion / Math.max(0.4, scale))}px)`;
    this.drawVideoCover(
      ctx,
      video,
      fw,
      fh,
      this.settings.cropX,
      this.settings.cropY,
    );
    ctx.filter = 'none';

    const inset = clamp(this.settings.inset * this.uiScale, 0, 24);
    if (inset > 0) {
      ctx.save();
      roundRectPath(ctx, inset / 2, inset / 2, fw - inset, fh - inset, Math.max(0, radius - inset / 2));
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = inset;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, 0.5 / scale, 0.5 / scale, fw - 1 / scale, fh - 1 / scale, radius);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = 1 / scale;
    ctx.stroke();
    ctx.restore();
  }

  private drawVideoCover(
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    fw: number,
    fh: number,
    focusX = 0.5,
    focusY = 0.5,
  ) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return;
    const videoAspect = vw / vh;
    const frameAspect = fw / fh;
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;
    if (videoAspect > frameAspect) {
      sw = vh * frameAspect;
      sx = (vw - sw) * clamp(focusX, 0, 1);
    } else {
      sh = vw / frameAspect;
      sy = (vh - sh) * clamp(focusY, 0, 1);
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, fw, fh);
  }

  private pointerAt(time: number): NormalizedPoint {
    const samples = this.pointers;
    if (!samples.length) {
      const click = this.lastClickAt(time);
      return click ?? { x: 0.5, y: 0.5 };
    }
    let low = 0;
    let high = samples.length - 1;
    let index = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (samples[mid].time <= time) {
        index = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    if (index < 0) index = 0;
    const sample = samples[index];
    return { x: clamp(sample.x, 0, 1), y: clamp(sample.y, 0, 1) };
  }

  private lastClickAt(time: number): NormalizedPoint | null {
    let found: ClickEvent | null = null;
    for (const click of this.clicks) {
      if (click.time <= time && (!found || click.time > found.time)) found = click;
    }
    return found ? { x: found.x, y: found.y } : null;
  }

  private drawCursor(
    ctx: CanvasRenderingContext2D,
    time: number,
    frame: FrameSize,
    scale: number,
  ) {
    if (!this.settings.showCursor) return;
    if (!this.pointers.length && !this.clicks.length) return;

    const cursor = this.sourceToFramePoint(
      clamp(this.cursorX.value, 0, 1),
      clamp(this.cursorY.value, 0, 1),
      frame,
    );
    const px = cursor.x * frame.width;
    const py = cursor.y * frame.height;
    const ui = this.uiScale;
    const size = clamp(this.settings.cursorSize * ui, 10, 64) / scale;

    // Click ripples (screen-space size, drawn before the cursor).
    for (const click of this.clicks) {
      const elapsed = time - click.time;
      if (elapsed < 0 || elapsed > RIPPLE_DURATION) continue;
      const progress = elapsed / RIPPLE_DURATION;
      const radius = ((6 + progress * 26) * ui) / scale;
      const ripple = this.sourceToFramePoint(click.x, click.y, frame);
      ctx.save();
      ctx.globalAlpha = (1 - progress) * 0.75;
      ctx.beginPath();
      ctx.arc(ripple.x * frame.width, ripple.y * frame.height, radius, 0, Math.PI * 2);
      ctx.strokeStyle = '#8b7dff';
      ctx.lineWidth = (2.5 * ui) / scale;
      ctx.stroke();
      ctx.globalAlpha = (1 - progress) * 0.18;
      ctx.fillStyle = '#8b7dff';
      ctx.fill();
      ctx.restore();
    }

    const s = size / 24;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(s, s);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 10 / Math.max(0.35, scale);
    ctx.shadowOffsetY = 2 / Math.max(0.35, scale);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 19);
    ctx.lineTo(4.8, 14.6);
    ctx.lineTo(8, 21.4);
    ctx.lineTo(11.4, 19.8);
    ctx.lineTo(8.2, 13.2);
    ctx.lineTo(14, 13.2);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.stroke();
    ctx.restore();
  }

  private drawWebcam(ctx: CanvasRenderingContext2D, frame: FrameSize) {
    const webcam = this.webcam;
    if (!this.settings.webcamEnabled || !webcam) return;
    if (webcam.readyState < 2 || !webcam.videoWidth) return;

    const { width: fw, height: fh } = frame;
    const diameter = clamp((this.settings.webcamSize / 100) * fw, fw * 0.1, Math.min(fw, fh) * 0.6);
    const margin = Math.max(8, fw * 0.035);
    const positions: Record<ProjectSettings['webcamPosition'], { x: number; y: number }> = {
      'bottom-right': { x: fw - diameter - margin, y: fh - diameter - margin },
      'bottom-left': { x: margin, y: fh - diameter - margin },
      'top-right': { x: fw - diameter - margin, y: margin },
      'top-left': { x: margin, y: margin },
    };
    const { x, y } = positions[this.settings.webcamPosition] ?? positions['bottom-right'];
    const circle = this.settings.webcamShape === 'circle';
    const radius = circle ? diameter / 2 : diameter * 0.22;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = Math.max(10, diameter * 0.16);
    ctx.shadowOffsetY = diameter * 0.04;
    roundRectPath(ctx, x, y, diameter, diameter, radius);
    ctx.fillStyle = '#0b0b0f';
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, x, y, diameter, diameter, radius);
    ctx.clip();
    const vw = webcam.videoWidth;
    const vh = webcam.videoHeight;
    const scale = Math.max(diameter / vw, diameter / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = x + (diameter - dw) / 2;
    const dy = y + (diameter - dh) / 2;
    if (this.settings.webcamMirror) {
      const centerX = x + diameter / 2;
      const centerY = y + diameter / 2;
      ctx.translate(centerX, centerY);
      ctx.scale(-1, 1);
      ctx.translate(-centerX, -centerY);
    }
    ctx.drawImage(webcam, dx, dy, dw, dh);
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, x, y, diameter, diameter, radius);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = Math.max(1.5, diameter * 0.012);
    ctx.stroke();
    ctx.restore();
  }

  private drawPlaceholder(ctx: CanvasRenderingContext2D, width: number, height: number) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '600 15px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Waiting for video…', width / 2, height / 2);
    ctx.restore();
  }

  get currentTime(): number {
    return this.lastTime;
  }

  get element(): HTMLCanvasElement {
    return this.canvas;
  }

  get frameSize(): FrameSize {
    return this.frame;
  }

  get cameraState(): CameraState {
    return this.camera;
  }
}
