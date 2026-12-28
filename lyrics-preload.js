'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lyricsBridge', {
  onUpdate: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on('lyrics:update', handler);
    return () => ipcRenderer.removeListener('lyrics:update', handler);
  },
  seek: (time) => ipcRenderer.send('lyrics:seek', time),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('lyrics:set-aot', Boolean(flag)),
  requestSync: () => ipcRenderer.send('lyrics:request-sync')
});
