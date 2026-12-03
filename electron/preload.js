const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('oursellDesktop', {
  platform: process.platform,
  arch: process.arch,
  getAppInfo: () => ipcRenderer.invoke('oursell:get-app-info'),
  toggleFullScreen: () => ipcRenderer.invoke('oursell:toggle-fullscreen'),
  retryConnection: () => ipcRenderer.invoke('oursell:retry-connection'),
  checkForUpdates: () => ipcRenderer.invoke('oursell:check-updates'),
  downloadUpdate: () => ipcRenderer.invoke('oursell:download-update'),
  installUpdate: () => ipcRenderer.invoke('oursell:install-update'),
  onUpdateStatus: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('oursell:update-status', handler);
    return () => ipcRenderer.removeListener('oursell:update-status', handler);
  },
});
