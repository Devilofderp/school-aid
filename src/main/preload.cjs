const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('school', {
  call: (name, ...args) => ipcRenderer.invoke('call', name, args),
  pathOf: (file) => webUtils.getPathForFile(file),
  on: (handler) => { ipcRenderer.on('event', (_event, name, value) => handler(name, value)); },
});
