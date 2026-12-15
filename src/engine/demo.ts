import type { ClickEvent, PointerSample, RecordingSession } from '../types';
import { pickRecorderMime } from './recorder';
import { uid } from './zoom';

const DEMO_DURATION = 6;
const WIDTH = 1280;
const HEIGHT = 720;
const WEBCAM_SIZE = 480;

const MOVE_PLAN = [
  { t: 0.0, x: 0.5, y: 0.52 },
  { t: 1.0, x: 0.33, y: 0.41 },
  { t: 2.6, x: 0.62, y: 0.36 },
  { t: 4.4, x: 0.46, y: 0.73 },
  { t: 5.7, x: 0.71, y: 0.55 },
];
const CLICK_PLAN = [1.2, 2.8, 4.6];

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function cursorAt(time: number) {
  for (let i = 0; i < MOVE_PLAN.length - 1; i += 1) {
    const from = MOVE_PLAN[i];
    const to = MOVE_PLAN[i + 1];
    if (time >= from.t && time <= to.t) {
      const progress = easeInOut((time - from.t) / Math.max(0.001, to.t - from.t));
      return { x: lerp(from.x, to.x, progress), y: lerp(from.y, to.y, progress) };
    }
  }
  return MOVE_PLAN[MOVE_PLAN.length - 1];
}

function drawDemoFrame(ctx: CanvasRenderingContext2D, time: number) {
  const gradient = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  gradient.addColorStop(0, '#0f172a');
  gradient.addColorStop(0.55, '#1e1b4b');
  gradient.addColorStop(1, '#0b1020');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Menu bar
  ctx.fillStyle = 'rgba(9, 12, 22, 0.85)';
  ctx.fillRect(0, 0, WIDTH, 34);
  const dots = ['#ff5f57', '#febc2e', '#28c840'];
  dots.forEach((color, index) => {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(22 + index * 20, 17, 6, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '500 13px Inter, system-ui, sans-serif';
  ctx.fillText('rayflow — design review', 96, 22);

  // App window
  const wx = 70;
  const wy = 62;
  const ww = WIDTH - 140;
  const wh = HEIGHT - 132;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.roundRect(wx, wy, ww, wh, 16);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(wx, wy, ww, wh, 16);
  ctx.clip();

  // Sidebar
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(wx, wy, 236, wh);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '700 15px Inter, system-ui, sans-serif';
  ctx.fillText('Workspace', wx + 24, wy + 40);
  const items = ['Overview', 'Recordings', 'Zooms', 'Exports', 'Settings'];
  items.forEach((item, index) => {
    const y = wy + 76 + index * 44;
    if (index === 1) {
      ctx.fillStyle = 'rgba(109, 94, 252, 0.18)';
      ctx.beginPath();
      ctx.roundRect(wx + 14, y - 22, 208, 36, 9);
      ctx.fill();
    }
    ctx.fillStyle = index === 1 ? '#c7c2ff' : 'rgba(255,255,255,0.55)';
    ctx.font = '500 14px Inter, system-ui, sans-serif';
    ctx.fillText(item, wx + 30, y);
  });

  // Content
  const cx = wx + 236 + 40;
  ctx.fillStyle = '#f4f4f5';
  ctx.font = '700 28px Inter, system-ui, sans-serif';
  ctx.fillText('Product walkthrough', cx, wy + 62);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = '400 14px Inter, system-ui, sans-serif';
  ctx.fillText('Auto-zoom, padding and motion — rendered on canvas at 60fps.', cx, wy + 90);

  const cards = [
    { label: 'Recordings', value: '12' },
    { label: 'Zoom hits', value: '38' },
    { label: 'Exports', value: '7' },
  ];
  cards.forEach((card, index) => {
    const bx = cx + index * 236;
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.beginPath();
    ctx.roundRect(bx, wy + 116, 212, 104, 14);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '500 12px Inter, system-ui, sans-serif';
    ctx.fillText(card.label.toUpperCase(), bx + 20, wy + 146);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 30px Inter, system-ui, sans-serif';
    ctx.fillText(card.value, bx + 20, wy + 186);
  });

  // Animated timeline bar
  const barY = wy + 262;
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.beginPath();
  ctx.roundRect(cx, barY, ww - 236 - 80, 120, 14);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(cx + 24, barY + 58, ww - 236 - 128, 8);
  const progress = (Math.sin(time * 1.2) * 0.5 + 0.5) * 0.85 + 0.1;
  const fillGradient = ctx.createLinearGradient(cx, 0, cx + ww, 0);
  fillGradient.addColorStop(0, '#8b7dff');
  fillGradient.addColorStop(1, '#22d3ee');
  ctx.fillStyle = fillGradient;
  ctx.beginPath();
  ctx.roundRect(cx + 24, barY + 58, (ww - 236 - 128) * progress, 8, 4);
  ctx.fill();

  // Button
  ctx.fillStyle = '#6d5efc';
  ctx.beginPath();
  ctx.roundRect(cx + 24, barY + 84, 128, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 12px Inter, system-ui, sans-serif';
  ctx.fillText('Share recording', cx + 44, barY + 104);

  ctx.restore();
}

function drawWebcamFrame(ctx: CanvasRenderingContext2D, time: number) {
  const size = WEBCAM_SIZE;
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, '#312e81');
  gradient.addColorStop(1, '#0f766e');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const bob = Math.sin(time * 1.4) * 6;
  const cx = size / 2;
  const cy = size * 0.46 + bob;

  // Shoulders
  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath();
  ctx.ellipse(cx, size * 0.98, size * 0.42, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head
  ctx.fillStyle = '#f5c6a5';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.22, 0, Math.PI * 2);
  ctx.fill();

  // Hair
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.04, size * 0.225, Math.PI, Math.PI * 2);
  ctx.fill();

  // Eyes (blink every ~2.4s)
  const blink = Math.sin(time * 2.6) > 0.94 ? 0.15 : 1;
  ctx.fillStyle = '#111827';
  for (const offset of [-0.07, 0.07]) {
    ctx.beginPath();
    ctx.ellipse(
      cx + size * offset,
      cy + size * 0.01,
      size * 0.018,
      size * 0.026 * blink,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Smile
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = size * 0.012;
  ctx.beginPath();
  ctx.arc(cx, cy + size * 0.06, size * 0.06, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Ring light
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = size * 0.02;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * Builds a real WebM recording of a synthetic desktop so the editor and the
 * export pipeline can be exercised without screen-capture permissions.
 */
export async function createDemoRecording(): Promise<RecordingSession> {
  if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder is not supported.');

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable.');

  const canvasStream = canvas.captureStream(60);

  // A soft synthesized pad plus click ticks gives the demo a real audio track,
  // so waveform editing, fades and music mixing can be exercised without a
  // microphone or system-audio permission.
  let audioCtx: AudioContext | null = null;
  let demoAudio: MediaStream | null = null;
  try {
    const AudioCtor: typeof AudioContext =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtor) {
      audioCtx = new AudioCtor();
      await audioCtx.resume().catch(() => undefined);
      const destination = audioCtx.createMediaStreamDestination();
      const master = audioCtx.createGain();
      const now = audioCtx.currentTime;
      // Leave a short silent lead-in/out so the editor's silence trim has
      // something real to detect.
      master.gain.setValueAtTime(0, now);
      master.gain.setValueAtTime(0, now + 0.35);
      master.gain.linearRampToValueAtTime(0.5, now + 0.55);
      master.gain.setValueAtTime(0.5, now + 5.2);
      master.gain.linearRampToValueAtTime(0, now + 5.7);
      master.connect(destination);

      const pad = audioCtx.createGain();
      pad.gain.value = 0.16;
      pad.connect(master);
      [196, 246.94, 293.66].forEach((frequency, index) => {
        const oscillator = audioCtx!.createOscillator();
        oscillator.type = index === 0 ? 'sine' : 'triangle';
        oscillator.frequency.value = frequency;
        const gain = audioCtx!.createGain();
        gain.gain.value = index === 0 ? 0.5 : 0.18;
        oscillator.connect(gain).connect(pad);
        oscillator.start();
      });

      const lfo = audioCtx.createOscillator();
      lfo.frequency.value = 0.18;
      const lfoGain = audioCtx.createGain();
      lfoGain.gain.value = 0.05;
      lfo.connect(lfoGain).connect(pad.gain);
      lfo.start();

      const startAt = audioCtx.currentTime + 0.06;
      CLICK_PLAN.forEach((clickTime) => {
        const oscillator = audioCtx!.createOscillator();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(880, startAt + clickTime);
        oscillator.frequency.exponentialRampToValueAtTime(1320, startAt + clickTime + 0.06);
        const gain = audioCtx!.createGain();
        gain.gain.setValueAtTime(0.0001, startAt + clickTime);
        gain.gain.exponentialRampToValueAtTime(0.32, startAt + clickTime + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + clickTime + 0.16);
        oscillator.connect(gain).connect(master);
        oscillator.start(startAt + clickTime);
        oscillator.stop(startAt + clickTime + 0.2);
      });

      demoAudio = destination.stream;
    }
  } catch {
    audioCtx = null;
    demoAudio = null;
  }

  const stream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...(demoAudio ? demoAudio.getAudioTracks() : []),
  ]);
  const mimeType = pickRecorderMime();
  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: 9_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  const webcamCanvas = document.createElement('canvas');
  webcamCanvas.width = WEBCAM_SIZE;
  webcamCanvas.height = WEBCAM_SIZE;
  const webcamCtx = webcamCanvas.getContext('2d');
  if (!webcamCtx) throw new Error('Canvas 2D is unavailable.');
  const webcamStream = webcamCanvas.captureStream(30);
  const webcamRecorder = new MediaRecorder(webcamStream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: 2_500_000,
  });
  const webcamChunks: BlobPart[] = [];
  webcamRecorder.ondataavailable = (event) => {
    if (event.data.size > 0) webcamChunks.push(event.data);
  };

  const clicks: ClickEvent[] = [];
  const pointers: PointerSample[] = [];
  const startedAt = performance.now();
  let nextSample = 0;
  let clickIndex = 0;

  drawDemoFrame(ctx, 0);
  drawWebcamFrame(webcamCtx, 0);
  recorder.start(250);
  webcamRecorder.start(250);

  await new Promise<void>((resolve) => {
    const frame = () => {
      const time = (performance.now() - startedAt) / 1000;
      drawDemoFrame(ctx, time);
      drawWebcamFrame(webcamCtx, time);

      if (time >= nextSample) {
        const point = cursorAt(time);
        pointers.push({ time, x: point.x, y: point.y });
        nextSample = time + 0.05;
      }
      while (clickIndex < CLICK_PLAN.length && time >= CLICK_PLAN[clickIndex]) {
        const point = cursorAt(CLICK_PLAN[clickIndex]);
        clicks.push({ id: uid('click'), time: CLICK_PLAN[clickIndex], x: point.x, y: point.y });
        clickIndex += 1;
      }

      if (time >= DEMO_DURATION) {
        resolve();
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });

  const blob = await new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    recorder.stop();
  });
  const webcamBlob = await new Promise<Blob>((resolve) => {
    webcamRecorder.onstop = () =>
      resolve(new Blob(webcamChunks, { type: mimeType || 'video/webm' }));
    webcamRecorder.stop();
  });
  stream.getTracks().forEach((track) => track.stop());
  webcamStream.getTracks().forEach((track) => track.stop());
  demoAudio?.getTracks().forEach((track) => track.stop());
  void audioCtx?.close().catch(() => undefined);

  return {
    id: uid('session'),
    blob,
    url: URL.createObjectURL(blob),
    duration: DEMO_DURATION,
    width: WIDTH,
    height: HEIGHT,
    mimeType: mimeType || 'video/webm',
    createdAt: Date.now(),
    clicks,
    pointers,
    hasMic: false,
    hasSystemAudio: Boolean(demoAudio),
    webcam: {
      blob: webcamBlob,
      url: URL.createObjectURL(webcamBlob),
      width: WEBCAM_SIZE,
      height: WEBCAM_SIZE,
    },
  };
}
