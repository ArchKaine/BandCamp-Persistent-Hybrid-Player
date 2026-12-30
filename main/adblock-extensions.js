'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Manages the built-in session-level network/cosmetic AdBlocker and the
 * unpacked Chrome Extension loader (e.g., uBlock Origin Lite MV3 / DNR).
 */
function createAdblockExtensionsManager({
  session,
  dialog,
  partition,
  webVideoEngine,
  getSettings,
  saveSettings,
  getWindowState,
  scheduleWindowStateSave,
  getDeckWindow,
  getMainWindow,
  getBandcampView
}) {
  let adBlockEnabled = true;
  let adBlockBlockedCount = 0;
  let adBlockStatsTimer = null;

  // resolvedDir -> { id, name, version, path, loaded, error }
  const loadedBrowserExtensions = new Map();

  function scheduleAdBlockStatsBroadcast() {
    if (adBlockStatsTimer) return;
    adBlockStatsTimer = setTimeout(() => {
      adBlockStatsTimer = null;
      const deckWindow = getDeckWindow();
      if (deckWindow && !deckWindow.isDestroyed()) {
        deckWindow.webContents.send('deck:adblock-stats', {
          enabled: adBlockEnabled,
          blockedCount: adBlockBlockedCount
        });
      }
    }, 350);
  }

  function maybeInjectYouTubeAdCleaner(wc, targetUrl) {
    if (!adBlockEnabled || !wc || wc.isDestroyed() || !targetUrl) return;
    try {
      const host = new URL(targetUrl).hostname.toLowerCase();
      if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
        wc.executeJavaScript(webVideoEngine.getYouTubeCosmeticAdBlockScript(), true).catch(() => {});
      }
    } catch {}
  }

  function setAdBlockEnabled(enabled, { persistDeckPref = true, broadcastImmediate = true } = {}) {
    adBlockEnabled = Boolean(enabled);
    if (persistDeckPref) {
      const ws = getWindowState();
      if (ws && ws.deck) {
        ws.deck.adBlockEnabled = adBlockEnabled;
        scheduleWindowStateSave();
      }
    }
    if (adBlockEnabled) {
      const view = getBandcampView();
      if (view && view.webContents && !view.webContents.isDestroyed()) {
        maybeInjectYouTubeAdCleaner(view.webContents, view.webContents.getURL() || '');
      }
    }
    if (broadcastImmediate) {
      const deckWindow = getDeckWindow();
      if (deckWindow && !deckWindow.isDestroyed()) {
        deckWindow.webContents.send('deck:adblock-stats', {
          enabled: adBlockEnabled,
          blockedCount: adBlockBlockedCount
        });
      }
    } else {
      scheduleAdBlockStatsBroadcast();
    }
    return getAdBlockStatus();
  }

  function getAdBlockStatus() {
    return { ok: true, enabled: adBlockEnabled, blockedCount: adBlockBlockedCount };
  }

  function installSessionAdBlocker() {
    const ws = getWindowState();
    adBlockEnabled = ws?.deck?.adBlockEnabled !== false;
    const ses = session.fromPartition(partition);
    ses.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] },
      (details, callback) => {
        if (adBlockEnabled && details?.url && webVideoEngine.shouldBlockAdRequest(details.url)) {
          adBlockBlockedCount += 1;
          scheduleAdBlockStatsBroadcast();
          callback({ cancel: true });
          return;
        }
        callback({});
      }
    );
  }

  async function loadSingleBrowserExtension(dirPath) {
    const resolvedDir = path.resolve(String(dirPath || '').trim());
    const manifestPath = path.join(resolvedDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      const errEntry = {
        id: '',
        name: path.basename(resolvedDir),
        version: '',
        path: resolvedDir,
        loaded: false,
        error: 'manifest.json not found in folder'
      };
      loadedBrowserExtensions.set(resolvedDir, errEntry);
      return { ok: false, error: errEntry.error, extension: errEntry };
    }
    try {
      const ses = session.fromPartition(partition);
      const loadFn = (ses.extensions && typeof ses.extensions.loadExtension === 'function')
        ? (p, o) => ses.extensions.loadExtension(p, o)
        : (typeof ses.loadExtension === 'function' ? (p, o) => ses.loadExtension(p, o) : null);
      if (!loadFn) {
        throw new Error('This Electron runtime does not support loading Chrome extensions');
      }
      const ext = await loadFn(resolvedDir, { allowFileAccess: true });
      let manifestName = ext?.name || path.basename(resolvedDir);
      let manifestVer = ext?.version || '';
      try {
        const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        if (m.name && !String(m.name).startsWith('__MSG_')) manifestName = m.name;
        if (m.version) manifestVer = m.version;
      } catch {}
      const entry = {
        id: ext?.id || '',
        name: manifestName,
        version: manifestVer,
        path: resolvedDir,
        loaded: true,
        error: ''
      };
      loadedBrowserExtensions.set(resolvedDir, entry);
      return { ok: true, extension: entry };
    } catch (err) {
      const errMsg = String(err?.message || err || 'Extension failed to load');
      const errEntry = {
        id: '',
        name: path.basename(resolvedDir),
        version: '',
        path: resolvedDir,
        loaded: false,
        error: errMsg
      };
      loadedBrowserExtensions.set(resolvedDir, errEntry);
      return { ok: false, error: errMsg, extension: errEntry };
    }
  }

  async function loadSavedBrowserExtensions() {
    const s = getSettings();
    const dirs = Array.isArray(s?.browserExtensionDirs) ? s.browserExtensionDirs : [];
    for (const dir of dirs) {
      try {
        await loadSingleBrowserExtension(dir);
      } catch {}
    }
  }

  function listBrowserExtensions() {
    const s = getSettings();
    const dirs = Array.isArray(s?.browserExtensionDirs) ? s.browserExtensionDirs : [];
    return dirs.map((dir) => {
      const resolvedDir = path.resolve(dir);
      const known = loadedBrowserExtensions.get(resolvedDir);
      if (known) return { ...known };
      return {
        id: '',
        name: path.basename(resolvedDir),
        version: '',
        path: resolvedDir,
        loaded: false,
        error: ''
      };
    });
  }

  function registerIpc(ipcMain) {
    ipcMain.handle('deck:bc-view-get-adblock', () => getAdBlockStatus());

    ipcMain.handle('deck:bc-view-set-adblock', (_e, enabled) => {
      return setAdBlockEnabled(enabled, { persistDeckPref: true, broadcastImmediate: true });
    });

    ipcMain.handle('deck:ext-list', () => {
      return { ok: true, extensions: listBrowserExtensions() };
    });

    ipcMain.handle('deck:ext-add', async () => {
      const deckWindow = getDeckWindow();
      const mainWindow = getMainWindow();
      const parentWin = (deckWindow && !deckWindow.isDestroyed()) ? deckWindow : mainWindow;
      const pick = await dialog.showOpenDialog(parentWin, {
        title: 'Select Unpacked Chrome Extension Folder (contains manifest.json)',
        properties: ['openDirectory']
      });
      if (pick.canceled || !pick.filePaths?.length) {
        return { ok: false, canceled: true, extensions: listBrowserExtensions() };
      }
      const resolvedDir = path.resolve(pick.filePaths[0]);
      const res = await loadSingleBrowserExtension(resolvedDir);
      if (!res.ok) {
        return { ok: false, error: res.error, extensions: listBrowserExtensions() };
      }
      const s = getSettings();
      if (!Array.isArray(s.browserExtensionDirs)) s.browserExtensionDirs = [];
      if (!s.browserExtensionDirs.includes(resolvedDir)) {
        s.browserExtensionDirs.push(resolvedDir);
        saveSettings();
      }
      return { ok: true, extension: res.extension, extensions: listBrowserExtensions() };
    });

    ipcMain.handle('deck:ext-remove', async (_e, opts = {}) => {
      const targetPath = opts?.path ? path.resolve(String(opts.path)) : '';
      const targetId = String(opts?.id || '').trim();
      const ses = session.fromPartition(partition);
      const existing = targetPath ? loadedBrowserExtensions.get(targetPath) : null;
      const removeId = targetId || existing?.id || '';
      if (removeId) {
        try {
          if (ses.extensions && typeof ses.extensions.removeExtension === 'function') {
            ses.extensions.removeExtension(removeId);
          } else if (typeof ses.removeExtension === 'function') {
            ses.removeExtension(removeId);
          }
        } catch {}
      }
      if (targetPath) loadedBrowserExtensions.delete(targetPath);
      const s = getSettings();
      if (Array.isArray(s.browserExtensionDirs)) {
        s.browserExtensionDirs = s.browserExtensionDirs.filter((d) => {
          const r = path.resolve(d);
          if (targetPath && r === targetPath) return false;
          const meta = loadedBrowserExtensions.get(r);
          if (removeId && meta?.id === removeId) {
            loadedBrowserExtensions.delete(r);
            return false;
          }
          return true;
        });
        saveSettings();
      }
      return { ok: true, extensions: listBrowserExtensions() };
    });
  }

  return {
    getAdBlockStatus,
    setAdBlockEnabled,
    scheduleAdBlockStatsBroadcast,
    maybeInjectYouTubeAdCleaner,
    installSessionAdBlocker,
    loadSingleBrowserExtension,
    loadSavedBrowserExtensions,
    listBrowserExtensions,
    registerIpc
  };
}

module.exports = { createAdblockExtensionsManager };
