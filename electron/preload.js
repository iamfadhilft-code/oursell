const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('oursellDesktop', {
  platform: process.platform,
  arch: process.arch,
  checkForUpdates: () => ipcRenderer.invoke('oursell:check-updates'),
  downloadUpdate: () => ipcRenderer.invoke('oursell:download-update'),
  installUpdate: () => ipcRenderer.invoke('oursell:install-update'),
  onUpdateStatus: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('oursell:update-status', handler);
    return () => ipcRenderer.removeListener('oursell:update-status', handler);
  },
});
