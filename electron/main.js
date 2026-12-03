const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');

const APP_URL = process.env.OURSELL_APP_URL || 'https://oursell.app';
let mainWindow = null;
let autoUpdater = null;

try {
  // Optional in dev if electron-updater is not yet installed
  autoUpdater = require('electron-updater').autoUpdater;
} catch {
  autoUpdater = null;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#080B0B',
    title: 'OURSELL Desktop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(APP_URL);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

function setupAutoUpdater() {
  if (!autoUpdater) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    mainWindow?.webContents.send('oursell:update-status', { status: 'checking' });
  });

  autoUpdater.on('update-available', (info) => {
    mainWindow?.webContents.send('oursell:update-status', {
      status: 'available',
      version: info.version,
      releaseNotes: info.releaseNotes || '',
    });
  });

  autoUpdater.on('update-not-available', () => {
    mainWindow?.webContents.send('oursell:update-status', { status: 'up-to-date' });
  });

  autoUpdater.on('download-progress', (progress) => {
    mainWindow?.webContents.send('oursell:update-status', {
      status: 'downloading',
      percent: Math.round(progress.percent || 0),
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    mainWindow?.webContents.send('oursell:update-status', {
      status: 'downloaded',
      version: info.version,
    });
  });

  autoUpdater.on('error', (err) => {
    mainWindow?.webContents.send('oursell:update-status', {
      status: 'error',
      message: err?.message || 'Update check failed',
    });
  });
}

ipcMain.handle('oursell:check-updates', async () => {
  if (autoUpdater) {
    return autoUpdater.checkForUpdates();
  }
  const platform = process.platform === 'darwin' ? 'macos' : 'windows';
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  const res = await fetch(
    `${APP_URL}/api/downloads/updates?platform=${platform}&arch=${arch}&currentVersion=${app.getVersion()}`
  );
  return res.json();
});

ipcMain.handle('oursell:download-update', async () => {
  if (autoUpdater) {
    return autoUpdater.downloadUpdate();
  }
  return null;
});

ipcMain.handle('oursell:install-update', () => {
  if (autoUpdater) {
    autoUpdater.quitAndInstall();
  }
});

app.whenReady().then(() => {
  createWindow();
  setupAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
