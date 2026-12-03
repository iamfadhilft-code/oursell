const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');

const APP_URL = process.env.OURSELL_APP_URL || 'https://oursell.vercel.app';
let mainWindow = null;
let autoUpdater = null;

try {
  autoUpdater = require('electron-updater').autoUpdater;
} catch {
  autoUpdater = null;
}

function showStartupError(errorCode = '') {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const safeCode = String(errorCode).replace(/[<>&"]/g, '');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>OURSELL - Connection problem</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#080b0b;color:#f5f7f6;font:15px Arial,sans-serif}
main{width:min(440px,calc(100% - 40px));padding:36px;border:1px solid #174d3c;border-radius:20px;background:#101816;text-align:center}
.logo{font-size:28px;font-weight:800;letter-spacing:-1px}.logo span{color:#10b981}
p{color:#aab7b1;line-height:1.6}.error{font-size:12px;color:#81918a}
button{margin-top:18px;padding:13px 24px;border:0;border-radius:10px;background:#10b981;color:#04130e;font-weight:700;cursor:pointer}
</style>
</head>
<body><main><div class="logo">OURSELL<span>.</span></div>
<h2>Unable to connect</h2>
<p>OURSELL could not load. Check your internet connection and try again.</p>
<div class="error">Connection error: ${safeCode}</div>
<button onclick="location.href='${APP_URL}'">Retry</button>
</main></body></html>`;

  mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).catch(() => {});
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: '#080B0B',
    title: 'OURSELL Desktop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _description, validatedURL, isMainFrame) => {
    if (isMainFrame && validatedURL.startsWith(APP_URL) && errorCode !== -3) {
      showStartupError(errorCode);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== APP_URL && !url.startsWith(APP_URL + '/')) {
      event.preventDefault();
      if (url.startsWith('https://')) shell.openExternal(url);
    }
  });

  mainWindow.loadURL(APP_URL).catch((error) => {
    showStartupError(error?.code || error?.message || 'LOAD_FAILED');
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
      status: 'available', version: info.version, releaseNotes: info.releaseNotes || '',
    });
  });
  autoUpdater.on('update-not-available', () => {
    mainWindow?.webContents.send('oursell:update-status', { status: 'up-to-date' });
  });
  autoUpdater.on('download-progress', (progress) => {
    mainWindow?.webContents.send('oursell:update-status', {
      status: 'downloading', percent: Math.round(progress.percent || 0),
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    mainWindow?.webContents.send('oursell:update-status', { status: 'downloaded', version: info.version });
  });
  autoUpdater.on('error', (err) => {
    mainWindow?.webContents.send('oursell:update-status', {
      status: 'error', message: err?.message || 'Update check failed',
    });
  });
}

ipcMain.handle('oursell:check-updates', async () => {
  if (autoUpdater) return autoUpdater.checkForUpdates();
  const platform = process.platform === 'darwin' ? 'macos' : 'windows';
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  const res = await fetch(`${APP_URL}/api/downloads/updates?platform=${platform}&arch=${arch}&currentVersion=${app.getVersion()}`);
  return res.json();
});

ipcMain.handle('oursell:download-update', async () => autoUpdater ? autoUpdater.downloadUpdate() : null);
ipcMain.handle('oursell:install-update', () => {
  if (autoUpdater) autoUpdater.quitAndInstall();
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
