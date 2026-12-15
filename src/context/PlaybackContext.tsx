import { createContext, useContext, type RefObject } from 'react';
import type { CanvasRenderer } from '../engine/renderer';

export interface PlaybackApi {
  seek: (time: number) => void;
  getTime: () => number;
  rendererRef: RefObject<CanvasRenderer | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  webcamRef?: RefObject<HTMLVideoElement | null>;
  musicRef?: RefObject<HTMLAudioElement | null>;
}

export const PlaybackContext = createContext<PlaybackApi | null>(null);

export function usePlayback(): PlaybackApi {
  const api = useContext(PlaybackContext);
  if (!api) throw new Error('usePlayback must be used inside <PlaybackContext.Provider>.');
  return api;
}
