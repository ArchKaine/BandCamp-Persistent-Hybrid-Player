const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('__bcDesktopBridge', {
  getInitSync: () => ipcRenderer.sendSync('gm:init-sync'),
  setValue: (key, value) => ipcRenderer.send('gm:set', { key, value }),
  setValueSync: (key, value) => ipcRenderer.sendSync('gm:set-sync', { key, value }),
  deleteValue: (key) => ipcRenderer.send('gm:delete', { key }),
  onChange: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('gm:changed', handler);
    return () => ipcRenderer.removeListener('gm:changed', handler);
  },
  xhr: (reqId, opts) => ipcRenderer.invoke('gm:xhr', { reqId, opts }),
  abortXhr: (reqId) => ipcRenderer.send('gm:xhr-abort', { reqId }),

  reportState: (info) => ipcRenderer.send('bc:desktop-state', info),
  reportTheme: (theme) => ipcRenderer.send('bc:theme-changed', theme),
  onCommand: (cb) => {
    const handler = (_event, cmd) => cb(cmd);
    ipcRenderer.on('bc:command', handler);
    return () => ipcRenderer.removeListener('bc:command', handler);
  },
  sendMirror: (payload) => ipcRenderer.send('bc:playback-mirror', payload),
  getMirror: () => ipcRenderer.invoke('bc:get-playback-mirror'),
  onMirror: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('bc:playback-mirror', handler);
    return () => ipcRenderer.removeListener('bc:playback-mirror', handler);
  },
  sendRemoteCommand: (cmd) => ipcRenderer.send('bc:remote-command', cmd),
  installUpdate: (url) => ipcRenderer.invoke('bc:install-update', url)
});
