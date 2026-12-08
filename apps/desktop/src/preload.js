const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('schoolMdmDesktop', {
  isDesktop: true,
  getAppInfo: () => ipcRenderer.invoke('desktop:get-app-info'),
  checkForUpdates: () => ipcRenderer.invoke('desktop:check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('desktop:download-update'),
  installUpdate: () => ipcRenderer.invoke('desktop:install-update'),
  installLocalUpdateFile: () => ipcRenderer.invoke('desktop:install-local-update'),
  openDataFolder: () => ipcRenderer.invoke('desktop:open-data-folder'),
  onUpdateStatus: (callback) => {
    const listener = (_event, status) => {
      callback(status);
    };
    ipcRenderer.on('desktop:update-status', listener);
    return () => {
      ipcRenderer.removeListener('desktop:update-status', listener);
    };
  },
});
