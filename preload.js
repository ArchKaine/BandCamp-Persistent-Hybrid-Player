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
  popInToDeck: () => ipcRenderer.invoke('bc:pop-in-to-deck'),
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
  installUpdate: (url) => ipcRenderer.invoke('bc:install-update', url),
  navBack: () => ipcRenderer.send('bc:nav-back'),
  navForward: () => ipcRenderer.send('bc:nav-forward'),
  navReload: () => ipcRenderer.send('bc:nav-reload'),
  navGo: (url) => ipcRenderer.send('bc:nav-go', url),
  getNavState: () => ipcRenderer.invoke('bc:nav-state'),
  focusDeck: () => ipcRenderer.send('bc:focus-deck'),
  getBrowserPrefs: () => ipcRenderer.invoke('bc:get-browser-prefs'),
  setBrowserDarkMode: (enabled) => ipcRenderer.invoke('bc:set-browser-dark-mode', enabled),
  lookupLocalAlbums: (items) => ipcRenderer.invoke('lib:lookup-local-albums', items),
  playLocalPaths: (paths, mode) => ipcRenderer.send('bc:play-local-paths', { paths, mode }),
  unzipToMusic: (zipPath) => ipcRenderer.invoke('lib:unzip-to-music', { zipPath }),
  onDownloadZipDetected: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('bc:download-zip-detected', handler);
    return () => ipcRenderer.removeListener('bc:download-zip-detected', handler);
  }
});
