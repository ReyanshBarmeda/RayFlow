import { contextBridge, ipcRenderer } from 'electron';

type CursorSample = { epoch: number; x: number; y: number };

const api = {
  isElectron: true as const,
  platform: typeof process !== 'undefined' ? process.platform : 'unknown',
  getSources: () => ipcRenderer.invoke('capture:get-sources'),
  selectSource: (id: string, audio: boolean) =>
    ipcRenderer.invoke('capture:select-source', { id, audio }),
  startCursorTracking: () => ipcRenderer.invoke('capture:track', true),
  stopCursorTracking: () => ipcRenderer.invoke('capture:track', false),
  registerClickHotkey: (enabled: boolean) => ipcRenderer.invoke('capture:hotkey', enabled),
  saveFile: (name: string, data: ArrayBuffer) => ipcRenderer.invoke('file:save', { name, data }),
  setAppHidden: (hidden: boolean) => ipcRenderer.invoke('capture:hide-self', hidden),
  onCursor: (callback: (samples: CursorSample[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, samples: CursorSample[]) => callback(samples);
    ipcRenderer.on('capture:cursor', listener);
    return () => ipcRenderer.removeListener('capture:cursor', listener);
  },
  onGlobalClick: (callback: (sample: CursorSample) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, sample: CursorSample) => callback(sample);
    ipcRenderer.on('capture:click', listener);
    return () => ipcRenderer.removeListener('capture:click', listener);
  },
  onStopRequested: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('recorder:stop', listener);
    return () => ipcRenderer.removeListener('recorder:stop', listener);
  },
};

contextBridge.exposeInMainWorld('desktop', api);
