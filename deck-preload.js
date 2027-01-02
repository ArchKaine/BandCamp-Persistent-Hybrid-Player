const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('deckBridge', {
  platform: process.platform,
  getInit: () => ipcRenderer.invoke('deck:get-init'),
  setStore: (key, value) => ipcRenderer.send('gm:set', { key, value }),
  setStoreSync: (key, value) => ipcRenderer.sendSync('gm:set-sync', { key, value }),
  deleteStore: (key) => ipcRenderer.send('gm:delete', { key }),
  onStoreChanged: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('gm:changed', handler);
    return () => ipcRenderer.removeListener('gm:changed', handler);
  },

  reportState: (info) => ipcRenderer.send('bc:desktop-state', info),
  sendMirror: (payload) => ipcRenderer.send('bc:playback-mirror', payload),
  getMirror: () => ipcRenderer.invoke('bc:get-playback-mirror'),
  onMirror: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('bc:playback-mirror', handler);
    return () => ipcRenderer.removeListener('bc:playback-mirror', handler);
  },
  sendRemoteCommand: (cmd) => ipcRenderer.send('bc:remote-command', cmd),
  getBrowserTheme: () => ipcRenderer.invoke('deck:get-browser-theme'),
  onBrowserTheme: (cb) => {
    const handler = (_event, theme) => cb(theme);
    ipcRenderer.on('bc:theme-changed', handler);
    return () => ipcRenderer.removeListener('bc:theme-changed', handler);
  },
  onCommand: (cb) => {
    const handler = (_event, cmd) => cb(cmd);
    ipcRenderer.on('bc:command', handler);
    return () => ipcRenderer.removeListener('bc:command', handler);
  },

  // Window chrome controls
  minimizeWindow: () => ipcRenderer.send('deck:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.send('deck:toggle-maximize'),
  hideWindow: () => ipcRenderer.send('deck:hide'),
  togglePin: () => ipcRenderer.invoke('deck:toggle-pin'),
  setShadeMode: (shaded) => ipcRenderer.invoke('deck:set-shade', shaded),
  showBrowser: (url) => ipcRenderer.send('deck:show-browser', url),
  dockToBrowser: (payload) => ipcRenderer.send('deck:dock-to-browser', payload),
  openExternal: (url) => ipcRenderer.send('deck:open-external', url),

  // Preferences & UI layout persistence
  saveDeckPrefs: (patch) => ipcRenderer.send('deck:save-prefs', patch),
  getSettings: () => ipcRenderer.invoke('deck:get-settings'),
  updateSettings: (patch) => ipcRenderer.invoke('deck:update-settings', patch),
  onSettingsChanged: (cb) => {
    const handler = (_event, next) => cb(next);
    ipcRenderer.on('deck:settings-changed', handler);
    return () => ipcRenderer.removeListener('deck:settings-changed', handler);
  },
  getGpuStatus: () => ipcRenderer.invoke('deck:get-gpu-status'),
  onGpuStatusChanged: (cb) => {
    const handler = (_event, st) => cb(st);
    ipcRenderer.on('deck:gpu-status-changed', handler);
    return () => ipcRenderer.removeListener('deck:gpu-status-changed', handler);
  },

  // Local audio & M3U playlist helpers
  pickAudioFiles: () => ipcRenderer.invoke('deck:pick-audio-files'),
  pickAudioFolder: () => ipcRenderer.invoke('deck:pick-audio-folder'),
  registerDroppedPaths: (paths) => ipcRenderer.invoke('deck:register-paths', paths),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || file?.path || '';
    } catch {
      return file?.path || '';
    }
  },
  importM3u: () => ipcRenderer.invoke('deck:import-m3u'),
  exportM3u: (tracks, defaultName) => ipcRenderer.invoke('deck:export-m3u', { tracks, defaultName }),
  readLyrics: (filePath) => ipcRenderer.invoke('deck:read-lyrics', filePath),
  findSubtitles: (filePath) => ipcRenderer.invoke('deck:find-subtitles', filePath),
  pickSubtitleFile: () => ipcRenderer.invoke('deck:pick-subtitle-file'),
  readSubtitleFile: (filePath) => ipcRenderer.invoke('deck:read-subtitle-file', filePath),
  probeMedia: (filePath) => ipcRenderer.invoke('deck:probe-media', filePath),
  importWsz: (filePath) => ipcRenderer.invoke('deck:import-wsz', filePath),
  importEqf: (filePath) => ipcRenderer.invoke('deck:import-eqf', filePath),
  importAutoEq: () => ipcRenderer.invoke('deck:import-autoeq'),
  exportEqPack: (pack) => ipcRenderer.invoke('deck:export-eq-pack', pack),
  importEqPack: () => ipcRenderer.invoke('deck:import-eq-pack'),
  getWaveform: (filePath) => ipcRenderer.invoke('deck:get-waveform', filePath),
  saveWaveform: (filePath, peaks) => ipcRenderer.invoke('deck:save-waveform', { filePath, peaks }),

  // Bandcamp helpers (play-count beacon + expired token refresh)
  pingPlayStat: (track) => ipcRenderer.send('deck:ping-play-stat', track),
  refreshStreamUrl: (releaseUrl) => ipcRenderer.invoke('deck:refresh-stream-url', releaseUrl),

  // projectM & PipeWire helpers
  getProjectMStatus: () => ipcRenderer.invoke('deck:projectm-status'),
  toggleProjectM: () => ipcRenderer.invoke('deck:projectm-toggle'),
  pickProjectMBinary: () => ipcRenderer.invoke('deck:projectm-pick-bin'),
  installProjectM: (mode) => ipcRenderer.invoke('deck:projectm-install', mode),
  rescanProjectM: () => ipcRenderer.invoke('deck:projectm-rescan'),
  verifyProjectMAudio: () => ipcRenderer.invoke('deck:projectm-verify-audio'),
  openPresetFolder: () => ipcRenderer.invoke('deck:projectm-open-presets'),
  openQpwgraph: () => ipcRenderer.invoke('deck:open-qpwgraph'),
  getSystemVolume: () => ipcRenderer.invoke('deck:get-system-volume'),
  onSystemVolume: (cb) => {
    const handler = (_event, info) => cb(info);
    ipcRenderer.on('deck:sys-volume-changed', handler);
    return () => ipcRenderer.removeListener('deck:sys-volume-changed', handler);
  },
  onProjectMStatus: (cb) => {
    const handler = (_event, status) => cb(status);
    ipcRenderer.on('deck:projectm-changed', handler);
    return () => ipcRenderer.removeListener('deck:projectm-changed', handler);
  },
  sendProjectMCommand: (payload) => ipcRenderer.invoke('deck:projectm-command', payload),
  listProjectMPresets: (force) => ipcRenderer.invoke('deck:projectm-list-presets', Boolean(force)),
  onProjectMState: (cb) => {
    const handler = (_event, st) => cb(st);
    ipcRenderer.on('deck:projectm-state', handler);
    return () => ipcRenderer.removeListener('deck:projectm-state', handler);
  },

  // Media Library Manager
  library: {
    getSnapshot: () => ipcRenderer.invoke('lib:get-snapshot'),
    setWindowLayout: (opts) => ipcRenderer.invoke('lib:set-window-layout', opts),
    loadM3uPlaylist: (m3uPath) => ipcRenderer.invoke('lib:load-m3u-playlist', m3uPath),
    saveSmartPlaylist: (rule) => ipcRenderer.invoke('lib:save-smart-playlist', rule),
    deleteSmartPlaylist: (id) => ipcRenderer.invoke('lib:delete-smart-playlist', id),
    listSavedStreams: () => ipcRenderer.invoke('lib:list-saved-streams'),
    saveStream: (entry) => ipcRenderer.invoke('lib:save-stream', entry),
    deleteSavedStream: (idOrUrl) => ipcRenderer.invoke('lib:delete-saved-stream', idOrUrl),
    recordStreamPlay: (idOrUrl) => ipcRenderer.invoke('lib:record-stream-play', idOrUrl),
    saveProgress: (payload) => ipcRenderer.invoke('lib:save-progress', payload),
    getProgress: (mediaKey) => ipcRenderer.invoke('lib:get-progress', mediaKey),
    listContinue: (limit) => ipcRenderer.invoke('lib:list-continue', limit),
    clearProgress: (mediaKey) => ipcRenderer.invoke('lib:clear-progress', mediaKey),
    writeTagsBatch: (payload) => ipcRenderer.invoke('lib:write-tags-batch', payload),
    addWatchFolder: () => ipcRenderer.invoke('lib:add-watch-folder'),
    importWindowsMusicLibrary: () => ipcRenderer.invoke('lib:import-windows-music-library'),
    addWatchPath: (dirPath) => ipcRenderer.invoke('lib:add-watch-path', dirPath),
    addDroppedPaths: (paths) => ipcRenderer.invoke('lib:add-dropped-paths', paths),
    removeWatchFolder: (dirPath) => ipcRenderer.invoke('lib:remove-watch-folder', dirPath),
    rescan: (opts) => ipcRenderer.invoke('lib:rescan', opts),
    checkPythonEnv: () => ipcRenderer.invoke('lib:check-python-env'),
    recordPlay: (track) => ipcRenderer.invoke('lib:record-play', track),
    resolveTracks: (filePaths) => ipcRenderer.invoke('lib:resolve-tracks', filePaths),
    pruneMissing: () => ipcRenderer.invoke('lib:prune-missing'),
    findDuplicates: () => ipcRenderer.invoke('lib:find-duplicates'),
    revealInFolder: (filePath) => ipcRenderer.invoke('lib:reveal-in-folder', filePath),
    trashFile: (filePath) => ipcRenderer.invoke('lib:trash-file', filePath),
    readTags: (filePath) => ipcRenderer.invoke('lib:read-tags', filePath),
    writeTags: (payload) => ipcRenderer.invoke('lib:write-tags', payload),
    pickCoverImage: () => ipcRenderer.invoke('lib:pick-cover-image'),
    calculateReplayGain: (opts) => ipcRenderer.invoke('lib:calc-replaygain', opts),
    inspectSpectrum: (filePath) => ipcRenderer.invoke('lib:inspect-spectrum', filePath),
    analyzeDR: (opts) => ipcRenderer.invoke('lib:analyze-dr', opts),
    analyzeAudiophile: (payload) => ipcRenderer.invoke('lib:analyze-audiophile', payload),
    analyzeBpmKey: (opts) => ipcRenderer.invoke('lib:analyze-bpm-key', opts),
    analyzeBatch: (opts) => ipcRenderer.invoke('lib:analyze-batch', opts),
    getHardwareProfile: (profile) => ipcRenderer.invoke('lib:get-hw-profile', profile),
    cancelBatchAnalysis: () => ipcRenderer.invoke('lib:cancel-batch-analysis'),
    analyzeSingleIfMissing: (payload) => ipcRenderer.invoke('lib:analyze-single-missing', payload),
    onBatchAnalysisProgress: (cb) => { const fn = (_e, p) => cb(p); ipcRenderer.on('lib:batch-analysis-progress', fn); return () => ipcRenderer.removeListener('lib:batch-analysis-progress', fn); },
    onBpmKeyProgress: (cb) => { const fn = (_e, p) => cb(p); ipcRenderer.on('lib:bpmkey-progress', fn); return () => ipcRenderer.removeListener('lib:bpmkey-progress', fn); },
    onDRProgress: (cb) => { const fn = (_e, p) => cb(p); ipcRenderer.on('lib:dr-progress', fn); return () => ipcRenderer.removeListener('lib:dr-progress', fn); },
    cancelReplayGain: () => ipcRenderer.invoke('lib:cancel-replaygain'),
    previewOrganize: (opts) => ipcRenderer.invoke('lib:preview-organize', opts),
    organizeFiles: (opts) => ipcRenderer.invoke('lib:organize-files', opts),
    mbSearch: (opts) => ipcRenderer.invoke('lib:mb-search', opts),
    mbReleaseDetails: (releaseId) => ipcRenderer.invoke('lib:mb-release-details', releaseId),
    mbDownloadCover: (releaseId) => ipcRenderer.invoke('lib:mb-download-cover', releaseId),
    mbFpcalcStatus: () => ipcRenderer.invoke('lib:mb-fpcalc-status'),
    mbFingerprint: (opts) => ipcRenderer.invoke('lib:mb-fingerprint', opts),
    pickOutputDir: () => ipcRenderer.invoke('lib:pick-output-dir'),
    transcodeFiles: (opts) => ipcRenderer.invoke('lib:transcode-files', opts),
    cancelTranscode: () => ipcRenderer.invoke('lib:cancel-transcode'),
    onTranscodeProgress: (cb) => {
      const handler = (_e, p) => cb(p);
      ipcRenderer.on('lib:transcode-progress', handler);
      return () => ipcRenderer.removeListener('lib:transcode-progress', handler);
    },
    onReplayGainProgress: (cb) => {
      const handler = (_e, p) => cb(p);
      ipcRenderer.on('lib:rg-progress', handler);
      return () => ipcRenderer.removeListener('lib:rg-progress', handler);
    },
    onUpdated: (cb) => {
      const handler = (_e, snap) => cb(snap);
      ipcRenderer.on('lib:updated', handler);
      return () => ipcRenderer.removeListener('lib:updated', handler);
    },
    onProgress: (cb) => {
      const handler = (_e, p) => cb(p);
      ipcRenderer.on('lib:progress', handler);
      return () => ipcRenderer.removeListener('lib:progress', handler);
    }
  },

  // Detached Lyrics Window
  openLyricsWindow: () => ipcRenderer.invoke('deck:open-lyrics-window'),
  closeLyricsWindow: () => ipcRenderer.invoke('deck:close-lyrics-window'),
  syncLyricsWindow: (payload) => ipcRenderer.send('deck:lyrics-sync', payload),
  onLyricsWindowClosed: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('deck:lyrics-window-closed', handler);
    return () => ipcRenderer.removeListener('deck:lyrics-window-closed', handler);
  },
  onLyricsRequestSync: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('deck:lyrics-request-sync', handler);
    return () => ipcRenderer.removeListener('deck:lyrics-request-sync', handler);
  },
  onLyricsSeek: (cb) => {
    const handler = (_e, time) => cb(time);
    ipcRenderer.on('deck:lyrics-seek', handler);
    return () => ipcRenderer.removeListener('deck:lyrics-seek', handler);
  },

  // Embedded Hybrid Web / Bandcamp Tab (WebContentsView)
  bandcampView: {
    setBounds: (opts) => ipcRenderer.invoke('deck:bc-view-set-bounds', opts),
    nav: (opts) => ipcRenderer.invoke('deck:bc-view-nav', opts),
    pauseMedia: () => ipcRenderer.invoke('deck:bc-view-pause-media'),
    getCurrentUrl: () => ipcRenderer.invoke('deck:bc-view-get-url'),
    setAutoSend: (enabled) => ipcRenderer.invoke('deck:bc-view-set-autosend', Boolean(enabled)),
    getAutoSend: () => ipcRenderer.invoke('deck:bc-view-get-autosend'),
    setAdBlock: (enabled) => ipcRenderer.invoke('deck:bc-view-set-adblock', Boolean(enabled)),
    getAdBlock: () => ipcRenderer.invoke('deck:bc-view-get-adblock'),
    onAdBlockStats: (cb) => {
      const handler = (_e, st) => cb(st);
      ipcRenderer.on('deck:adblock-stats', handler);
      return () => ipcRenderer.removeListener('deck:adblock-stats', handler);
    },
    popOut: () => ipcRenderer.invoke('deck:bc-view-popout'),
    onActivate: (cb) => {
      const handler = () => cb();
      ipcRenderer.on('deck:activate-bandcamp-tab', handler);
      return () => ipcRenderer.removeListener('deck:activate-bandcamp-tab', handler);
    },
    onState: (cb) => {
      const handler = (_e, st) => cb(st);
      ipcRenderer.on('deck:bc-view-state', handler);
      return () => ipcRenderer.removeListener('deck:bc-view-state', handler);
    }
  },

  // Web Video & YouTube Engine (yt-dlp + Direct URLs + Subtitles + SponsorBlock)
  webVideo: {
    getStatus: () => ipcRenderer.invoke('deck:web-ytdlp-status'),
    installYtDlp: () => ipcRenderer.invoke('deck:web-ytdlp-install'),
    resolveUrl: (opts) => ipcRenderer.invoke('deck:web-resolve-url', opts),
    search: (opts) => ipcRenderer.invoke('deck:web-search', opts),
    fetchSubtitle: (opts) => ipcRenderer.invoke('deck:web-fetch-subtitle', opts),
    getSponsorSegments: (opts) => ipcRenderer.invoke('deck:web-sponsorblock', opts),
    onAutoSend: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('deck:web-auto-send', handler);
      return () => ipcRenderer.removeListener('deck:web-auto-send', handler);
    },
    onInstallProgress: (cb) => {
      const handler = (_e, info) => cb(info);
      ipcRenderer.on('deck:web-ytdlp-progress', handler);
      return () => ipcRenderer.removeListener('deck:web-ytdlp-progress', handler);
    }
  },

  // Unpacked Chrome Extensions (e.g. uBlock Origin Lite)
  browserExtensions: {
    list: () => ipcRenderer.invoke('deck:ext-list'),
    add: () => ipcRenderer.invoke('deck:ext-add'),
    remove: (opts) => ipcRenderer.invoke('deck:ext-remove', opts)
  },

  // Cross-platform OS Launcher & System Integration
  launcher: {
    getStatus: () => ipcRenderer.invoke('deck:launcher-status'),
    install: (opts) => ipcRenderer.invoke('deck:launcher-install', opts || {}),
    remove: () => ipcRenderer.invoke('deck:launcher-remove'),
    setLoginItem: (enabled) => ipcRenderer.invoke('deck:launcher-set-login', Boolean(enabled)),
    registerProtocol: () => ipcRenderer.invoke('deck:launcher-register-protocol'),
    dismissPrompt: () => ipcRenderer.invoke('deck:launcher-dismiss-prompt')
  },

  // Unified Profile Backup & Restore (.zip)
  backup: {
    exportProfile: (opts) => ipcRenderer.invoke('deck:backup-export', opts || {}),
    inspectProfile: (opts) => ipcRenderer.invoke('deck:backup-inspect', opts || {}),
    restoreProfile: (opts) => ipcRenderer.invoke('deck:backup-restore', opts || {})
  },

  // A-B Clip Export (ffmpeg)
  clip: {
    exportClip: (opts) => ipcRenderer.invoke('deck:clip-export', opts || {})
  },

  // Plugin Manager
  plugins: {
    list: () => ipcRenderer.invoke('plugins:list'),
    getEnabledBundles: () => ipcRenderer.invoke('plugins:get-enabled-bundles'),
    setEnabled: (id, enabled) => ipcRenderer.invoke('plugins:set-enabled', { id, enabled }),
    openDir: () => ipcRenderer.invoke('plugins:open-dir'),
    installArchive: (archivePath) => ipcRenderer.invoke('plugins:install-archive', archivePath || null),
    uninstall: (id) => ipcRenderer.invoke('plugins:uninstall', { id })
  },

  // Web Bluetooth Device Picker (Coyote V3 BLE)
  onBleDevices: (cb) => {
    const handler = (_e, list) => cb(list);
    ipcRenderer.on('deck:ble-devices', handler);
    return () => ipcRenderer.removeListener('deck:ble-devices', handler);
  },
  selectBleDevice: (deviceId) => ipcRenderer.send('deck:ble-select', deviceId || ''),

  // PipeWire System-Wide Speaker Matrix
  speakerMatrix: {
    getState: () => ipcRenderer.invoke('speaker-matrix:get-state'),
    start: () => ipcRenderer.invoke('speaker-matrix:start'),
    stop: () => ipcRenderer.invoke('speaker-matrix:stop'),
    update: (payload) => ipcRenderer.invoke('speaker-matrix:update', payload || {}),
    setAutostart: (enabled) => ipcRenderer.invoke('speaker-matrix:autostart', Boolean(enabled)),
    savePreset: (name) => ipcRenderer.invoke('speaker-matrix:save-preset', name),
    deletePreset: (name) => ipcRenderer.invoke('speaker-matrix:delete-preset', name),
    setMetering: (enabled) => ipcRenderer.invoke('speaker-matrix:meter', Boolean(enabled)),
    listMics: () => ipcRenderer.invoke('speaker-matrix:list-mics'),
    calibrate: (micSource) => ipcRenderer.invoke('speaker-matrix:calibrate', micSource),
    pickIrFile: () => ipcRenderer.invoke('speaker-matrix:pick-ir'),
    getSmartState: () => ipcRenderer.invoke('speaker-matrix:smart-state'),
    updateSmartConfig: (patch) => ipcRenderer.invoke('speaker-matrix:smart-update', patch || {}),
    startBuses: () => ipcRenderer.invoke('speaker-matrix:buses-start'),
    stopBuses: () => ipcRenderer.invoke('speaker-matrix:buses-stop'),
    listAppStreams: () => ipcRenderer.invoke('speaker-matrix:list-apps'),
    moveAppStream: (inputId, busName) => ipcRenderer.invoke('speaker-matrix:move-app', { inputId, busName }),
    addHotplugRule: (rule) => ipcRenderer.invoke('speaker-matrix:add-rule', rule || {}),
    removeHotplugRule: (id) => ipcRenderer.invoke('speaker-matrix:remove-rule', id),
    saveClasses: (classes) => ipcRenderer.invoke('speaker-matrix:save-classes', classes),
    setActiveClass: (classId) => ipcRenderer.invoke('speaker-matrix:set-active-class', classId),
    lockA2dp: () => ipcRenderer.invoke('speaker-matrix:lock-a2dp'),
    updateMixMatrix: (payload) => ipcRenderer.invoke('speaker-matrix:update-mix', payload || {}),
    updateXoverLink: (patch) => ipcRenderer.invoke('speaker-matrix:update-xover-link', patch || {}),
    setBusCrosspoint: (payload) => ipcRenderer.invoke('speaker-matrix:set-bus-xpt', payload || {}),
    saveUiPrefs: (patch) => ipcRenderer.invoke('speaker-matrix:save-ui-prefs', patch || {}),
    onEvent: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('speaker-matrix:event', handler);
      return () => ipcRenderer.removeListener('speaker-matrix:event', handler);
    }
  },

  // DG-LAB Coyote V3 App-Relay WebSocket
  coyoteWs: {
    start: (opts) => ipcRenderer.invoke('coyote-ws:start', opts || {}),
    stop: () => ipcRenderer.invoke('coyote-ws:stop'),
    getState: () => ipcRenderer.invoke('coyote-ws:get-state'),
    sendStrength: (ch, value, mode = 2) => ipcRenderer.send('coyote-ws:strength', { ch, value, mode }),
    sendPulse: (ch, frames) => ipcRenderer.send('coyote-ws:pulse', { ch, frames }),
    clear: (ch) => ipcRenderer.send('coyote-ws:clear', { ch }),
    onEvent: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('coyote-ws:event', handler);
      return () => ipcRenderer.removeListener('coyote-ws:event', handler);
    }
  },

  // Album Art Lookup
  searchAlbumArt: (opts) => ipcRenderer.invoke('deck:search-album-art', opts),
  saveAlbumArt: (opts) => ipcRenderer.invoke('deck:save-album-art', opts),

  // Updates
  installUpdate: (url) => ipcRenderer.invoke('bc:install-update', url),
  checkUpdates: () => ipcRenderer.send('deck:check-updates'),
  getAppUpdate: () => ipcRenderer.invoke('deck:get-app-update'),
  checkAppUpdate: () => ipcRenderer.invoke('deck:check-app-update'),
  dismissAppUpdate: (ver) => ipcRenderer.invoke('deck:dismiss-app-update', ver),
  openAppUpdate: () => ipcRenderer.invoke('deck:open-app-update'),
  downloadAppUpdate: () => ipcRenderer.invoke('deck:download-app-update'),
  installAppUpdate: () => ipcRenderer.invoke('deck:install-app-update'),
  onAppUpdate: (cb) => {
    const handler = (_e, info) => cb(info);
    ipcRenderer.on('deck:app-update', handler);
    return () => ipcRenderer.removeListener('deck:app-update', handler);
  }
});
