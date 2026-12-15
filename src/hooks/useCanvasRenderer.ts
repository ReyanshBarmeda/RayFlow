import { useCallback, useEffect, useRef } from 'react';
import { fadeEnvelope, musicTimeAt } from '../engine/audio';
import { CanvasRenderer } from '../engine/renderer';
import type { MusicTrack, ProjectSettings, RecordingSession, ZoomKeyframe } from '../types';

export interface UseCanvasRendererOptions {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  webcamRef?: React.RefObject<HTMLVideoElement | null>;
  musicRef?: React.RefObject<HTMLAudioElement | null>;
  music: MusicTrack | null;
  session: RecordingSession | null;
  settings: ProjectSettings;
  zooms: ZoomKeyframe[];
  playing: boolean;
  speed: number;
  onTime: (time: number) => void;
  onEnded: () => void;
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

/**
 * Owns the 60fps render loop. All animation state lives in refs and inside the
 * CanvasRenderer instance; React only receives a throttled (~15fps) time value
 * for the scrubber.
 */
export function useCanvasRenderer(options: UseCanvasRendererOptions) {
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const timeRef = useRef(0);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const lastSyncRef = useRef(0);
  const lastSessionRef = useRef<string | null>(null);

  useEffect(() => {
    const canvas = optionsRef.current.canvasRef.current;
    if (!canvas) return;

    const renderer = new CanvasRenderer(canvas, optionsRef.current.settings);
    rendererRef.current = renderer;
    renderer.setVideo(optionsRef.current.videoRef.current);
    renderer.setWebcam(optionsRef.current.webcamRef?.current ?? null);

    const initial = canvas.getBoundingClientRect();
    if (initial.width > 1 && initial.height > 1) renderer.resize(initial.width, initial.height);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 1 && height > 1) renderer.resize(width, height);
    });
    observer.observe(canvas);

    let raf = 0;
    let last = performance.now();

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const opts = optionsRef.current;
      const video = opts.videoRef.current;
      const active = rendererRef.current;
      if (!active || !video) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;

      // The export loop owns the canvas while it runs.
      if (active.externallyDriven) return;

      if (opts.session && opts.session.id !== lastSessionRef.current) {
        lastSessionRef.current = opts.session.id;
        timeRef.current = 0;
        active.setClicks(opts.session.clicks);
        active.setPointers(opts.session.pointers);
        active.snap(0);
      }

      active.setSettings(opts.settings);
      active.setZooms(opts.zooms);
      active.setWebcam(opts.webcamRef?.current ?? null);
      const end = opts.settings.trimEnd || opts.session?.duration || 0;
      const envelope = fadeEnvelope(
        timeRef.current,
        opts.settings.trimStart,
        end,
        opts.settings.audioFadeIn,
        opts.settings.audioFadeOut,
      );
      video.volume = opts.settings.muted ? 0 : clamp01(opts.settings.volume * envelope);
      video.muted = opts.settings.muted;
      const webcam = opts.webcamRef?.current ?? null;
      const music = opts.musicRef?.current ?? null;

      if (music) {
        music.loop = opts.settings.musicLoop;
        music.playbackRate = opts.speed;
        const track = opts.music;
        const musicEnvelope = fadeEnvelope(
          timeRef.current,
          opts.settings.trimStart,
          end,
          opts.settings.musicFadeIn,
          opts.settings.musicFadeOut,
        );
        music.volume = opts.settings.muted || !track
          ? 0
          : clamp01(opts.settings.musicVolume * musicEnvelope);
      }

      if (opts.playing) {
        if (video.paused) void video.play().catch(() => undefined);
        video.playbackRate = opts.speed;
        if (webcam && webcam.paused) void webcam.play().catch(() => undefined);
        if (webcam) webcam.playbackRate = opts.speed;
        if (music && opts.music) {
          const local = timeRef.current - opts.settings.trimStart + opts.settings.musicStart;
          const beyond = !opts.settings.musicLoop && local >= opts.music.duration;
          if (beyond) {
            if (!music.paused) music.pause();
          } else {
            const desired = musicTimeAt(timeRef.current, opts.settings, opts.music.duration);
            if (Math.abs(music.currentTime - desired) > 0.35) {
              try {
                music.currentTime = desired;
              } catch {
                /* metadata may still be loading */
              }
            }
            if (music.paused) void music.play().catch(() => undefined);
          }
        }
        if (end > 0 && video.currentTime >= end - 0.02) {
          video.pause();
          webcam?.pause();
          music?.pause();
          timeRef.current = end;
          opts.onEnded();
        } else {
          timeRef.current = video.currentTime;
        }
      } else {
        if (!video.paused) video.pause();
        if (webcam && !webcam.paused) webcam.pause();
        if (music && !music.paused) music.pause();
      }

      active.render(timeRef.current, dt);

      if (now - lastSyncRef.current > 66) {
        lastSyncRef.current = now;
        opts.onTime(timeRef.current);
      }
    };

    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      rendererRef.current = null;
    };
  }, []);

  const seek = useCallback((time: number) => {
    const opts = optionsRef.current;
    const duration = opts.session?.duration ?? 0;
    const clamped = Math.max(0, Math.min(duration, time));
    timeRef.current = clamped;
    const video = opts.videoRef.current;
    if (video) {
      try {
        video.currentTime = clamped;
      } catch {
        /* seeking before metadata is harmless */
      }
    }
    const webcam = opts.webcamRef?.current;
    if (webcam) {
      try {
        webcam.currentTime = clamped;
      } catch {
        /* seeking before metadata is harmless */
      }
    }
    const music = opts.musicRef?.current;
    if (music && opts.music) {
      try {
        music.currentTime = musicTimeAt(clamped, opts.settings, opts.music.duration);
      } catch {
        /* seeking before metadata is harmless */
      }
      if (!opts.playing && !music.paused) music.pause();
    }
    const renderer = rendererRef.current;
    if (renderer) {
      renderer.snap(clamped);
      renderer.render(clamped, 0);
    }
    opts.onTime(clamped);
  }, []);

  const getTime = useCallback(() => timeRef.current, []);

  return { rendererRef, seek, getTime };
}
