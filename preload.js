const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('serialAPI', {
  list: () => ipcRenderer.invoke('serial:list'),
  open: (path, baudRate = 9600) => ipcRenderer.invoke('serial:open', { path, baudRate }),
  close: () => ipcRenderer.invoke('serial:close'),
  write: (data) => ipcRenderer.invoke('serial:write', data),
  onData: (callback) => {
    const listener = (_event, line) => callback(line);
    ipcRenderer.on('serial:data', listener);
    return () => ipcRenderer.removeListener('serial:data', listener);
  },
  onClosed: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('serial:closed', listener);
    return () => ipcRenderer.removeListener('serial:closed', listener);
  },
  onError: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('serial:error', listener);
    return () => ipcRenderer.removeListener('serial:error', listener);
  }
}); 