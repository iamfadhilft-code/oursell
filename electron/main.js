const { app, BrowserWindow, Menu, ipcMain, shell } = require('electron');
const path = require('path');

const APP_URL = process.env.OURSELL_APP_URL || 'https://oursell.vercel.app';
const APP_ORIGIN = (() => {
  try {
    return new URL(APP_URL).origin;
  } catch {
    return 'https://oursell.vercel.app';
  }
})();
const IS_DEV = process.env.NODE_ENV === 'development' || Boolean(process.env.OURSELL_APP_URL);

let mainWindow = null;
let splashWindow = null;
let autoUpdater = null;

try {
  autoUpdater = require('electron-updater').autoUpdater;
} catch {
  autoUpdater = null;
}

if (process.platform === 'win32') {
  app.setAppUserModelId('com.oursell.pos');
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 440,
    height: 320,
    frame: false,
    resizable: false,
    movable: true,
    alwaysOnTop: true,
    center: true,
    show: true,
    backgroundColor: '#080B0B',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  splashWindow.loadFile(path.join(__dirname, 'splash.html'));
  splashWindow.on('closed', () => {
    splashWindow = null;
  });
}

function closeSplashAndShowMain() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }
    mainWindow.focus();
  }
}

function buildAppMenu() {
  const template = [
    {
      label: 'OURSELL POS',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.reload(),
        },
        {
          label: 'Toggle Fullscreen',
          accelerator: 'F11',
          click: () => {
            if (mainWindow) {
              mainWindow.setFullScreen(!mainWindow.isFullScreen());
            }
          },
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit OURSELL POS' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        {
          label: 'Toggle Fullscreen',
          accelerator: 'F11',
          click: () => {
            if (mainWindow) {
              mainWindow.setFullScreen(!mainWindow.isFullScreen());
            }
          },
        },
        ...(IS_DEV ? [{ type: 'separator' }, { role: 'toggleDevTools' }] : []),
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createWindow() {
  const splashStart = Date.now();
  let revealed = false;

  const revealMain = () => {
    if (revealed) return;
    revealed = true;
    const elapsed = Date.now() - splashStart;
    const remaining = Math.max(0, 750 - elapsed);
    setTimeout(closeSplashAndShowMain, remaining);
  };

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    resizable: true,
    maximizable: true,
    minimizable: true,
    fullscreenable: true,
    autoHideMenuBar: true,
    backgroundColor: '#080B0B',
    title: 'OURSELL POS',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      partition: 'persist:oursell',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  mainWindow.once('ready-to-show', revealMain);

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (validatedURL && validatedURL.startsWith('file://')) return;
    mainWindow.loadFile(path.join(__dirname, 'offline.html'));
    revealMain();
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (navigationUrl.startsWith('file://')) return;
    try {
      const parsed = new URL(navigationUrl);
      if (parsed.origin === APP_ORIGIN) return;
      // Allow Supabase Auth / OAuth redirects if configured
      if (parsed.hostname.endsWith('.supabase.co')) return;
    } catch {
      // fall through to prevent
    }
    event.preventDefault();
    if (navigationUrl.startsWith('https://')) {
      shell.openExternal(navigationUrl);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Allow blank/same-origin windows for POS receipt printing
    if (!url || url === 'about:blank' || url.startsWith(APP_ORIGIN)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          backgroundColor: '#080B0B',
          icon: path.join(__dirname, 'assets', 'icon.png'),
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            partition: 'persist:oursell',
          },
        },
      };
    }
    if (url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(APP_URL);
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

ipcMain.handle('oursell:get-app-info', () => ({
  name: 'OURSELL POS',
  version: app.getVersion(),
  platform: process.platform,
  arch: process.arch,
  appUrl: APP_URL,
  isFullScreen: mainWindow ? mainWindow.isFullScreen() : false,
}));

ipcMain.handle('oursell:toggle-fullscreen', () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('oursell:retry-connection', () => {
  if (mainWindow) {
    mainWindow.loadURL(APP_URL);
  }
});

ipcMain.handle('oursell:check-updates', async () => {
  if (autoUpdater && app.isPackaged) {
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
  if (autoUpdater && app.isPackaged) {
    return autoUpdater.downloadUpdate();
  }
  return null;
});

ipcMain.handle('oursell:install-update', () => {
  if (autoUpdater && app.isPackaged) {
    autoUpdater.quitAndInstall();
  }
});

app.whenReady().then(() => {
  buildAppMenu();
  createSplashWindow();
  createWindow();
  setupAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
