import { contextBridge, ipcRenderer } from 'electron';

/** Minimal bridge for the floating recording bar. */
contextBridge.exposeInMainWorld('hud', {
  stop: () => ipcRenderer.send('hud:stop'),
});
