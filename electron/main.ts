import { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, screen, session } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';

const isDev = !app.isPackaged;
const DEV_URL = 'http://localhost:5173';

let mainWindow: BrowserWindow | null = null;
let hudWindow: BrowserWindow | null = null;
let pendingSourceId: string | null = null;
let pendingAudio = true;
let capturedSource: Electron.DesktopCapturerSource | null = null;
let trackingTimer: ReturnType<typeof setInterval> | null = null;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0B0B0F',
    title: 'RayFlow',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  if (isDev) {
    void mainWindow.loadURL(DEV_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    destroyHud();
    stopTracking();
  });
}

/**
 * Floating control bar used while RayFlow itself is hidden during a full-screen
 * recording. Content protection keeps the bar out of the captured frames on
 * Windows and macOS.
 */
function createHud() {
  if (hudWindow && !hudWindow.isDestroyed()) return;
  const display = displayForCapture();
  const width = 268;
  const height = 64;
  hudWindow = new BrowserWindow({
    width,
    height,
    x: Math.round(display.bounds.x + (display.bounds.width - width) / 2),
    y: display.bounds.y + display.bounds.height - height - 40,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'hud-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  hudWindow.setAlwaysOnTop(true, 'screen-saver');
  hudWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  hudWindow.setContentProtection(true);
  hudWindow.once('ready-to-show', () => hudWindow?.showInactive());
  void hudWindow.loadFile(path.join(__dirname, 'hud.html'));
  hudWindow.on('closed', () => {
    hudWindow = null;
  });
}

function destroyHud() {
  if (hudWindow && !hudWindow.isDestroyed()) hudWindow.destroy();
  hudWindow = null;
}

/** Hides RayFlow so a full-screen capture never records its own preview. */
function setAppHidden(hidden: boolean) {
  if (hidden) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    createHud();
    mainWindow.hide();
    return;
  }
  destroyHud();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
  }
}

function displayForCapture(): Electron.Display {
  const displayId = capturedSource?.display_id;
  if (displayId) {
    const match = screen.getAllDisplays().find((display) => String(display.id) === displayId);
    if (match) return match;
  }
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
}

function stopTracking() {
  if (trackingTimer) {
    clearInterval(trackingTimer);
    trackingTimer = null;
  }
  globalShortcut.unregisterAll();
}

function startTracking() {
  stopTracking();
  const display = displayForCapture();
  const { bounds } = display;

  trackingTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const point = screen.getCursorScreenPoint();
    const x = (point.x - bounds.x) / Math.max(1, bounds.width);
    const y = (point.y - bounds.y) / Math.max(1, bounds.height);
    if (x < -0.02 || x > 1.02 || y < -0.02 || y > 1.02) return;
    mainWindow.webContents.send('capture:cursor', [
      { epoch: Date.now(), x: clamp01(x), y: clamp01(y) },
    ]);
  }, 33);

  // Manual click marker for clicks made outside the preview (F9 while recording).
  try {
    globalShortcut.register('F9', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      const point = screen.getCursorScreenPoint();
      const x = (point.x - bounds.x) / Math.max(1, bounds.width);
      const y = (point.y - bounds.y) / Math.max(1, bounds.height);
      mainWindow.webContents.send('capture:click', {
        epoch: Date.now(),
        x: clamp01(x),
        y: clamp01(y),
      });
    });
  } catch {
    /* hotkey may be taken by another app */
  }
}

function registerCaptureHandlers() {
  const defaultSession = session.defaultSession;

  defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        const source =
          sources.find((candidate) => candidate.id === pendingSourceId) ??
          sources.find((candidate) => candidate.id === capturedSource?.id) ??
          sources[0];
        if (!source) {
          callback({});
          return;
        }
        capturedSource = source;
        // System-audio loopback is supported on Windows and macOS; Linux capture
        // is video-only through this API.
        const withAudio = pendingAudio && process.platform !== 'linux';
        callback(withAudio ? { video: source, audio: 'loopback' } : { video: source });
      } catch (error) {
        console.error('Display media request failed', error);
        callback({});
      }
    },
    { useSystemPicker: false },
  );

  defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'media' || permission === 'display-capture');
  });
}

function registerIpc() {
  ipcMain.handle('capture:get-sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 480, height: 270 },
      fetchWindowIcons: true,
    });
    const selfId = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getMediaSourceId() : null;
    return sources
      .filter((source) => source.id !== selfId && !source.name.startsWith('RayFlow'))
      .map((source) => ({
        id: source.id,
        name: source.name,
        displayId: source.display_id,
        thumbnail: source.thumbnail.toDataURL(),
        appIcon: source.appIcon ? source.appIcon.toDataURL() : null,
      }));
  });

  ipcMain.handle(
    'capture:select-source',
    (_event, payload: { id: string; audio?: boolean }) => {
      pendingSourceId = payload.id;
      pendingAudio = payload.audio ?? true;
      return true;
    },
  );

  ipcMain.handle('capture:track', (_event, enabled: boolean) => {
    if (enabled) startTracking();
    else stopTracking();
    return true;
  });

  ipcMain.handle('capture:hide-self', (_event, hidden: boolean) => {
    setAppHidden(Boolean(hidden));
    return true;
  });

  ipcMain.on('hud:stop', () => {
    setAppHidden(false);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('recorder:stop');
    }
  });

  ipcMain.handle('capture:hotkey', (_event, enabled: boolean) => {
    if (!enabled) globalShortcut.unregister('F9');
    return true;
  });

  ipcMain.handle(
    'file:save',
    async (_event, payload: { name: string; data: ArrayBuffer }) => {
      if (!mainWindow) return { saved: false };
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        defaultPath: payload.name,
        filters: [
          { name: 'Video', extensions: ['webm', 'mp4'] },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      if (canceled || !filePath) return { saved: false };
      await fs.writeFile(filePath, Buffer.from(payload.data));
      return { saved: true, path: filePath };
    },
  );
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    registerCaptureHandlers();
    registerIpc();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    stopTracking();
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', () => {
    destroyHud();
    stopTracking();
  });
}
