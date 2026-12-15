export interface DesktopSource {
  id: string;
  name: string;
  displayId: string;
  thumbnail: string;
  appIcon: string | null;
}

export interface CursorSample {
  epoch: number;
  x: number;
  y: number;
}

export interface SaveResult {
  saved: boolean;
  path?: string;
}

export interface DesktopApi {
  isElectron: true;
  platform: string;
  getSources: () => Promise<DesktopSource[]>;
  selectSource: (id: string, audio: boolean) => Promise<boolean>;
  startCursorTracking: () => Promise<boolean>;
  stopCursorTracking: () => Promise<boolean>;
  registerClickHotkey: (enabled: boolean) => Promise<boolean>;
  saveFile: (name: string, data: ArrayBuffer) => Promise<SaveResult>;
  setAppHidden: (hidden: boolean) => Promise<boolean>;
  onCursor: (callback: (samples: CursorSample[]) => void) => () => void;
  onGlobalClick: (callback: (sample: CursorSample) => void) => () => void;
  onStopRequested: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    desktop?: DesktopApi;
  }
}

export function desktop(): DesktopApi | null {
  if (typeof window === 'undefined') return null;
  return window.desktop ?? null;
}

export function isDesktop(): boolean {
  return desktop() !== null;
}
