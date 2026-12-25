const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  session,
  shell,
  dialog,
  globalShortcut,
  powerSaveBlocker,
  Notification,
  screen,
  clipboard
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const PARTITION = 'persist:bandcamp';
const BANDCAMP_HOME = 'https://bandcamp.com/';
const DESKTOP_NAME = 'io.github.archkaine.BandcampPlayer.desktop';
const UPDATE_META_KEY = 'bc_persistent_update_meta';
const ALLOWED_UPDATE_URL =
  'https://raw.githubusercontent.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/main/BCH_Player.js';

const USER_DATA_DIR = app.getPath('userData');
const STORE_PATH = path.join(USER_DATA_DIR, 'gm-store.json');
const SETTINGS_PATH = path.join(USER_DATA_DIR, 'desktop-settings.json');
const WINDOW_STATE_PATH = path.join(USER_DATA_DIR, 'window-state.json');
const EXTERNAL_SCRIPT_PATH = path.join(USER_DATA_DIR, 'BCH_Player.js');
const BUNDLED_SCRIPT_PATH = path.join(__dirname, 'BCH_Player.js');
const ICON_PATH = path.join(__dirname, 'icon.png');

const ALLOWED_XHR_HOSTS = [
  'bandcamp.com',
  'bcbits.com',
  'raw.githubusercontent.com'
];

const DEFAULT_SETTINGS = {
  preventSuspend: true,
  notifyOnTrackChange: true,
  globalShortcutsEnabled: true,
  shortcuts: {
    'play-pause': 'CommandOrControl+Alt+P',
    prev: 'CommandOrControl+Alt+Left',
    next: 'CommandOrControl+Alt+Right',
    mute: 'CommandOrControl+Alt+M',
    stop: 'CommandOrControl+Alt+X',
    'toggle-detach': 'CommandOrControl+Alt+D',
    'show-hide': 'CommandOrControl+Alt+B'
  }
};

const DEFAULT_WINDOW_STATE = {
  main: { width: 1280, height: 860, isMaximized: false },
  detached: { width: 960, height: 540 }
};

// Keep Linux XDG App ID aligned with the installed .desktop file for Wayland icons,
// notification attribution, and org.freedesktop.portal.GlobalShortcuts.
if (process.platform === 'linux' && typeof app.setDesktopName === 'function') {
  app.setDesktopName(DESKTOP_NAME);
}

// Let playback resume automatically across page navigations and the detached mini-window.
// Electron 38.2+ detects Wayland automatically via XDG_SESSION_TYPE (pass --ozone-platform=x11 to force X11).
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Prevent running two instances that fight over gm-store.json and audio streams
const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
}

let mainWindow = null;
let detachedWindow = null;
let tray = null;
let isQuitting = false;
let missingScriptShown = false;
let activeOwnerId = null;
let store = {};
let settings = cloneDefaults(DEFAULT_SETTINGS);
let windowState = cloneDefaults(DEFAULT_WINDOW_STATE);
let saveTimer = null;
let winStateTimer = null;
let isCheckingUpdate = false;
let powerBlockerId = null;
let lastNotifiedTrackKey = '';
let lastNotifyAt = 0;
let registeredShortcuts = [];
const activeXhr = new Map();

let desktopState = {
  hasTrack: false,
  isPlaying: false,
  muted: false,
  title: '',
  artist: ''
};

function cloneDefaults(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function readJsonFile(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.warn(`[Config] Failed to read ${path.basename(filePath)}:`, err);
  }
  return fallback;
}

function writeJsonAtomic(filePath, data) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  } catch (err) {
    console.error(`[Config] Failed to write ${path.basename(filePath)}:`, err);
  }
}

function loadStore() {
  const parsed = readJsonFile(STORE_PATH, {});
  store = (parsed && typeof parsed === 'object') ? parsed : {};
}

function flushStore() {
  clearTimeout(saveTimer);
  saveTimer = null;
  writeJsonAtomic(STORE_PATH, store);
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushStore, 250);
}

function loadSettings() {
  const parsed = readJsonFile(SETTINGS_PATH, null);
  const base = cloneDefaults(DEFAULT_SETTINGS);
  if (parsed && typeof parsed === 'object') {
    if (typeof parsed.preventSuspend === 'boolean') base.preventSuspend = parsed.preventSuspend;
    if (typeof parsed.notifyOnTrackChange === 'boolean') base.notifyOnTrackChange = parsed.notifyOnTrackChange;
    if (typeof parsed.globalShortcutsEnabled === 'boolean') base.globalShortcutsEnabled = parsed.globalShortcutsEnabled;
    if (parsed.shortcuts && typeof parsed.shortcuts === 'object') {
      for (const action of Object.keys(base.shortcuts)) {
        if (typeof parsed.shortcuts[action] === 'string') {
          base.shortcuts[action] = parsed.shortcuts[action].trim();
        }
      }
    }
  } else {
    writeJsonAtomic(SETTINGS_PATH, base);
  }
  settings = base;
}

function saveSettings() {
  writeJsonAtomic(SETTINGS_PATH, settings);
}

function clampDim(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function getWorkAreaBounds() {
  try {
    const wa = screen.getPrimaryDisplay().workAreaSize;
    return {
      maxW: Math.max(800, wa.width),
      maxH: Math.max(600, wa.height)
    };
  } catch {
    return { maxW: 3840, maxH: 2160 };
  }
}

function loadWindowState() {
  const parsed = readJsonFile(WINDOW_STATE_PATH, null);
  const { maxW, maxH } = getWorkAreaBounds();
  const base = cloneDefaults(DEFAULT_WINDOW_STATE);
  if (parsed && typeof parsed === 'object') {
    if (parsed.main && typeof parsed.main === 'object') {
      base.main.width = clampDim(parsed.main.width, 640, maxW, DEFAULT_WINDOW_STATE.main.width);
      base.main.height = clampDim(parsed.main.height, 480, maxH, DEFAULT_WINDOW_STATE.main.height);
      base.main.isMaximized = Boolean(parsed.main.isMaximized);
    }
    if (parsed.detached && typeof parsed.detached === 'object') {
      base.detached.width = clampDim(parsed.detached.width, 640, maxW, DEFAULT_WINDOW_STATE.detached.width);
      base.detached.height = clampDim(parsed.detached.height, 360, maxH, DEFAULT_WINDOW_STATE.detached.height);
    }
  }
  windowState = base;
}

function flushWindowState() {
  clearTimeout(winStateTimer);
  winStateTimer = null;
  writeJsonAtomic(WINDOW_STATE_PATH, windowState);
}

function scheduleWindowStateSave() {
  clearTimeout(winStateTimer);
  winStateTimer = setTimeout(flushWindowState, 350);
}

function recordMainWindowSize() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const maximized = mainWindow.isMaximized();
  windowState.main.isMaximized = maximized;
  // Preserve last unmaximized dimensions so unmaximizing restores cleanly
  if (!maximized) {
    const [w, h] = mainWindow.getSize();
    if (w >= 640 && h >= 480) {
      windowState.main.width = w;
      windowState.main.height = h;
    }
  }
  scheduleWindowStateSave();
}

function recordDetachedWindowSize(win) {
  if (!win || win.isDestroyed()) return;
  // Use content size because the detached popup is created with useContentSize: true
  const [w, h] = win.getContentSize();
  if (w >= 640 && h >= 360) {
    windowState.detached.width = w;
    windowState.detached.height = h;
    scheduleWindowStateSave();
  }
}

function matchHost(hostname, allowedBase) {
  return hostname === allowedBase || hostname.endsWith(`.${allowedBase}`);
}

function isBandcampUrl(rawUrl) {
  try {
    const { protocol, hostname } = new URL(rawUrl);
    return (protocol === 'https:' || protocol === 'http:') && matchHost(hostname, 'bandcamp.com');
  } catch {
    return false;
  }
}

function isAllowedXhrUrl(rawUrl) {
  try {
    const { protocol, hostname } = new URL(rawUrl);
    if (protocol !== 'https:' && protocol !== 'http:') return false;
    return ALLOWED_XHR_HOSTS.some((base) => matchHost(hostname, base));
  } catch {
    return false;
  }
}

function isDetachedUrl(rawUrl) {
  try {
    return isBandcampUrl(rawUrl) && new URL(rawUrl).searchParams.get('bc_detached_player') === '1';
  } catch {
    return false;
  }
}

function parseScriptVersion(code) {
  if (!code || typeof code !== 'string') return '';
  const match = code.match(/^\s*\/\/\s*@version\s+([^\s]+)/m);
  return match?.[1]?.trim() || '';
}

function compareVersions(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

function resolveUserscriptInfo() {
  const hasExt = fs.existsSync(EXTERNAL_SCRIPT_PATH);
  const hasBundled = fs.existsSync(BUNDLED_SCRIPT_PATH);
  if (!hasExt && !hasBundled) return null;

  if (hasExt && !hasBundled) {
    const code = fs.readFileSync(EXTERNAL_SCRIPT_PATH, 'utf8');
    return { path: EXTERNAL_SCRIPT_PATH, code, version: parseScriptVersion(code) };
  }
  if (!hasExt && hasBundled) {
    const code = fs.readFileSync(BUNDLED_SCRIPT_PATH, 'utf8');
    return { path: BUNDLED_SCRIPT_PATH, code, version: parseScriptVersion(code) };
  }

  // Both exist: choose the newer @version (prefer userData override on ties)
  // so dropping a newer bundled BCH_Player.js later is never shadowed by an old update.
  const extCode = fs.readFileSync(EXTERNAL_SCRIPT_PATH, 'utf8');
  const bundledCode = fs.readFileSync(BUNDLED_SCRIPT_PATH, 'utf8');
  const extVer = parseScriptVersion(extCode);
  const bundledVer = parseScriptVersion(bundledCode);
  if (compareVersions(bundledVer, extVer) > 0) {
    return { path: BUNDLED_SCRIPT_PATH, code: bundledCode, version: bundledVer };
  }
  return { path: EXTERNAL_SCRIPT_PATH, code: extCode, version: extVer };
}

function broadcastChange(key, oldValue, newValue, originSenderId) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('gm:changed', { key, oldValue, newValue, originSenderId });
    }
  }
}

function applyStoreWrite(key, value, senderId, immediate = false) {
  const oldValue = Object.prototype.hasOwnProperty.call(store, key) ? store[key] : undefined;
  store[key] = value;
  if (immediate) flushStore();
  else scheduleSave();
  broadcastChange(key, oldValue, value, senderId);
}

function recordUpdateMeta(remoteVersion, clearDismissed = false) {
  const prev = store[UPDATE_META_KEY] && typeof store[UPDATE_META_KEY] === 'object'
    ? store[UPDATE_META_KEY]
    : {};
  const next = {
    lastCheckedAt: Date.now(),
    latestVersion: remoteVersion || prev.latestVersion || '',
    dismissedVersion: clearDismissed ? '' : (prev.dismissedVersion || '')
  };
  applyStoreWrite(UPDATE_META_KEY, next, -1, true);
}

async function fetchAndSaveUpdate() {
  const ses = session.fromPartition(PARTITION);
  const res = await ses.fetch(ALLOWED_UPDATE_URL, {
    headers: { 'Cache-Control': 'no-cache' }
  });
  if (!res.ok) {
    return { ok: false, reason: `HTTP ${res.status}` };
  }
  const code = await res.text();
  const version = parseScriptVersion(code);
  if (!code.includes('// ==UserScript==') || !version) {
    return { ok: false, reason: 'invalid-script' };
  }

  fs.mkdirSync(path.dirname(EXTERNAL_SCRIPT_PATH), { recursive: true });
  const tmp = `${EXTERNAL_SCRIPT_PATH}.tmp`;
  fs.writeFileSync(tmp, code, 'utf8');
  fs.renameSync(tmp, EXTERNAL_SCRIPT_PATH);
  recordUpdateMeta(version, true);
  return { ok: true, version };
}

function reloadPlayerWindows() {
  if (detachedWindow && !detachedWindow.isDestroyed()) {
    detachedWindow.webContents.reload();
  } else if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.reload();
  }
}

function getDialogParent() {
  if (detachedWindow && !detachedWindow.isDestroyed() && detachedWindow.isVisible()) return detachedWindow;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) return mainWindow;
  return undefined;
}

function isAnyPlayerWindowFocused() {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && mainWindow.isFocused()) {
    return true;
  }
  if (detachedWindow && !detachedWindow.isDestroyed() && detachedWindow.isVisible() && detachedWindow.isFocused()) {
    return true;
  }
  return false;
}

function focusPreferredWindow() {
  const target = (detachedWindow && !detachedWindow.isDestroyed() && detachedWindow.isVisible())
    ? detachedWindow
    : mainWindow;
  if (target && !target.isDestroyed()) {
    if (target.isMinimized()) target.restore();
    target.show();
    target.focus();
  }
}

function toggleMainWindowVisibility() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

function syncPowerSaveBlocker() {
  const shouldBlock = Boolean(settings.preventSuspend && desktopState.isPlaying);
  if (shouldBlock && powerBlockerId === null) {
    powerBlockerId = powerSaveBlocker.start('prevent-app-suspension');
  } else if (!shouldBlock && powerBlockerId !== null) {
    if (powerSaveBlocker.isStarted(powerBlockerId)) {
      powerSaveBlocker.stop(powerBlockerId);
    }
    powerBlockerId = null;
  }
}

function maybeNotifyTrackChange() {
  if (!desktopState.hasTrack || !desktopState.title) {
    lastNotifiedTrackKey = '';
    return;
  }
  if (!desktopState.isPlaying) return;

  const trackKey = `${desktopState.artist}—${desktopState.title}`;
  if (trackKey === lastNotifiedTrackKey) return;
  lastNotifiedTrackKey = trackKey;

  if (!settings.notifyOnTrackChange || isAnyPlayerWindowFocused()) return;
  if (!Notification.isSupported()) return;

  const now = Date.now();
  if (now - lastNotifyAt < 1200) return;
  lastNotifyAt = now;

  try {
    const note = new Notification({
      title: desktopState.title,
      body: desktopState.artist || 'Bandcamp',
      silent: true,
      urgency: 'low',
      icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined
    });
    note.on('click', () => {
      focusPreferredWindow();
    });
    note.show();
  } catch (err) {
    console.warn('[Notify] Failed to show track notification:', err);
  }
}

function registerGlobalShortcuts() {
  globalShortcut.unregisterAll();
  registeredShortcuts = [];
  if (!settings.globalShortcutsEnabled) return;

  const bindings = settings.shortcuts || {};
  for (const [action, accelerator] of Object.entries(bindings)) {
    if (!accelerator) continue;
    try {
      const ok = globalShortcut.register(accelerator, () => {
        if (action === 'show-hide') {
          toggleMainWindowVisibility();
        } else {
          sendPlayerCommand(action);
        }
      });
      if (ok) {
        registeredShortcuts.push({ action, accelerator });
      } else {
        console.warn(`[Shortcuts] Could not register ${action} (${accelerator})`);
      }
    } catch (err) {
      console.warn(`[Shortcuts] Invalid accelerator for ${action} (${accelerator}):`, err);
    }
  }
}

async function checkForUpdatesFromTray() {
  if (isCheckingUpdate) return;
  isCheckingUpdate = true;
  try {
    const localInfo = resolveUserscriptInfo();
    const localVer = localInfo?.version || '0.0.0';
    const ses = session.fromPartition(PARTITION);
    const res = await ses.fetch(ALLOWED_UPDATE_URL, {
      headers: { 'Cache-Control': 'no-cache' }
    });
    if (!res.ok) {
      throw new Error(`GitHub returned HTTP ${res.status}`);
    }
    const code = await res.text();
    const remoteVer = parseScriptVersion(code);
    if (!code.includes('// ==UserScript==') || !remoteVer) {
      throw new Error('Remote file did not contain a valid userscript header.');
    }

    recordUpdateMeta(remoteVer, false);

    if (compareVersions(remoteVer, localVer) > 0) {
      const choice = await dialog.showMessageBox(getDialogParent(), {
        type: 'info',
        title: 'Player Update Available',
        message: `A newer version of BCH_Player.js is available (v${localVer} → v${remoteVer}).`,
        detail: 'Install the update into your user config folder and reload the active player window now?',
        buttons: ['Install & Reload', 'Later'],
        defaultId: 0,
        cancelId: 1
      });
      if (choice.response === 0) {
        fs.mkdirSync(path.dirname(EXTERNAL_SCRIPT_PATH), { recursive: true });
        const tmp = `${EXTERNAL_SCRIPT_PATH}.tmp`;
        fs.writeFileSync(tmp, code, 'utf8');
        fs.renameSync(tmp, EXTERNAL_SCRIPT_PATH);
        recordUpdateMeta(remoteVer, true);
        reloadPlayerWindows();
      }
    } else {
      await dialog.showMessageBox(getDialogParent(), {
        type: 'info',
        title: 'No Updates Available',
        message: `BCH_Player.js is up to date (local v${localVer}, GitHub v${remoteVer}).`,
        buttons: ['OK']
      });
    }
  } catch (err) {
    await dialog.showMessageBox(getDialogParent(), {
      type: 'warning',
      title: 'Update Check Failed',
      message: 'Could not check GitHub for BCH_Player.js updates.',
      detail: String(err?.message || err),
      buttons: ['OK']
    });
  } finally {
    isCheckingUpdate = false;
  }
}

function sendPlayerCommand(cmd) {
  let target = null;
  if (cmd === 'toggle-detach') {
    target = (detachedWindow && !detachedWindow.isDestroyed()) ? detachedWindow : mainWindow;
  } else if (activeOwnerId !== null) {
    target = BrowserWindow.getAllWindows().find(
      (w) => !w.isDestroyed() && w.webContents.id === activeOwnerId
    );
  }
  if (!target) {
    target = (detachedWindow && !detachedWindow.isDestroyed()) ? detachedWindow : mainWindow;
  }
  if (target && !target.isDestroyed()) {
    target.webContents.send('bc:command', cmd);
  }
}

function updateTrayMenu() {
  if (!tray) return;
  const nowPlayingText = desktopState.hasTrack
    ? `${desktopState.isPlaying ? '▶' : '❚❚'} ${desktopState.title}${desktopState.artist ? ` — ${desktopState.artist}` : ''}`
    : 'Bandcamp Persistent Hybrid Player';

  tray.setToolTip(nowPlayingText.slice(0, 120));
  const hasMini = Boolean(detachedWindow && !detachedWindow.isDestroyed());

  tray.setContextMenu(Menu.buildFromTemplate([
    { label: nowPlayingText.slice(0, 64), enabled: false },
    { type: 'separator' },
    {
      label: desktopState.isPlaying ? 'Pause' : 'Play',
      enabled: desktopState.hasTrack,
      click: () => sendPlayerCommand('play-pause')
    },
    {
      label: 'Previous Track',
      enabled: desktopState.hasTrack,
      click: () => sendPlayerCommand('prev')
    },
    {
      label: 'Next Track',
      enabled: desktopState.hasTrack,
      click: () => sendPlayerCommand('next')
    },
    {
      label: 'Stop',
      enabled: desktopState.hasTrack,
      click: () => sendPlayerCommand('stop')
    },
    {
      label: desktopState.muted ? 'Unmute' : 'Mute',
      enabled: desktopState.hasTrack,
      click: () => sendPlayerCommand('mute')
    },
    {
      label: hasMini ? 'Dock Mini Player' : 'Open 16:9 Mini Player',
      enabled: desktopState.hasTrack,
      click: () => sendPlayerCommand('toggle-detach')
    },
    { type: 'separator' },
    {
      label: 'Show Bandcamp',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: 'Desktop Options',
      submenu: [
        {
          label: 'Prevent Sleep While Playing',
          type: 'checkbox',
          checked: Boolean(settings.preventSuspend),
          click: (item) => {
            settings.preventSuspend = Boolean(item.checked);
            saveSettings();
            syncPowerSaveBlocker();
          }
        },
        {
          label: 'Track-Change Notifications',
          type: 'checkbox',
          checked: Boolean(settings.notifyOnTrackChange),
          click: (item) => {
            settings.notifyOnTrackChange = Boolean(item.checked);
            saveSettings();
          }
        },
        {
          label: 'Global Shortcuts (Ctrl+Alt+…)',
          type: 'checkbox',
          checked: Boolean(settings.globalShortcutsEnabled),
          click: (item) => {
            settings.globalShortcutsEnabled = Boolean(item.checked);
            saveSettings();
            registerGlobalShortcuts();
          }
        },
        { type: 'separator' },
        {
          label: 'Edit desktop-settings.json',
          click: () => {
            if (!fs.existsSync(SETTINGS_PATH)) saveSettings();
            shell.openPath(SETTINGS_PATH);
          }
        },
        {
          label: 'Reload Desktop Settings',
          click: () => {
            loadSettings();
            registerGlobalShortcuts();
            syncPowerSaveBlocker();
            updateTrayMenu();
          }
        },
        {
          label: 'Open Config Folder',
          click: () => {
            fs.mkdirSync(USER_DATA_DIR, { recursive: true });
            shell.openPath(USER_DATA_DIR);
          }
        }
      ]
    },
    {
      label: 'Check for Updates…',
      click: () => {
        checkForUpdatesFromTray();
      }
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]));
}

function getSharedWebPreferences() {
  return {
    partition: PARTITION,
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: false
  };
}

function attachContextMenu(win) {
  const { webContents } = win;
  webContents.on('context-menu', (_event, params) => {
    const template = [];

    if (params.linkURL) {
      template.push(
        {
          label: 'Open Link in Browser',
          click: () => shell.openExternal(params.linkURL)
        },
        {
          label: 'Copy Link Address',
          click: () => clipboard.writeText(params.linkURL)
        },
        { type: 'separator' }
      );
    }

    if (params.selectionText) {
      template.push({ role: 'copy' });
    }
    if (params.isEditable) {
      template.push(
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      );
    }
    if (template.length && template[template.length - 1].type !== 'separator') {
      template.push({ type: 'separator' });
    }

    template.push(
      {
        label: 'Back',
        enabled: webContents.navigationHistory.canGoBack(),
        click: () => webContents.navigationHistory.goBack()
      },
      {
        label: 'Forward',
        enabled: webContents.navigationHistory.canGoForward(),
        click: () => webContents.navigationHistory.goForward()
      },
      { label: 'Reload', click: () => webContents.reload() },
      { type: 'separator' },
      {
        label: 'Inspect Element',
        click: () => webContents.inspectElement(params.x, params.y)
      }
    );

    Menu.buildFromTemplate(template).popup({ window: win });
  });
}

function wireWindow(win, isMain = false) {
  const { webContents } = win;

  attachContextMenu(win);

  // Equivalent to @run-at document-idle, restricted to *.bandcamp.com
  webContents.on('did-finish-load', async () => {
    if (!isBandcampUrl(webContents.getURL())) return;
    const scriptInfo = resolveUserscriptInfo();
    if (!scriptInfo) {
      if (!missingScriptShown) {
        missingScriptShown = true;
        dialog.showErrorBox(
          'Missing BCH_Player.js',
          `Place BCH_Player.js in:\n\n${BUNDLED_SCRIPT_PATH}\n\n(or ${EXTERNAL_SCRIPT_PATH}) and restart.`
        );
      }
      return;
    }

    try {
      const shimCode = fs.readFileSync(path.join(__dirname, 'gm-shim.js'), 'utf8');
      await webContents.executeJavaScript(shimCode, true);
      await webContents.executeJavaScript(scriptInfo.code, true);
    } catch (err) {
      console.error('[Inject] Failed:', err);
    }
  });

  webContents.on('destroyed', () => {
    if (activeOwnerId === webContents.id) {
      activeOwnerId = (mainWindow && !mainWindow.isDestroyed()) ? mainWindow.webContents.id : null;
      updateTrayMenu();
    }
  });

  webContents.setWindowOpenHandler(({ url }) => {
    if (isBandcampUrl(url)) {
      if (isDetachedUrl(url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: windowState.detached.width,
            height: windowState.detached.height,
            minWidth: 640,
            minHeight: 360,
            useContentSize: true,
            alwaysOnTop: true,
            autoHideMenuBar: true,
            title: 'Bandcamp Persistent Player',
            icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
            webPreferences: getSharedWebPreferences()
          }
        };
      }

      // Clicking a release link inside the detached mini-window loads it in the main window
      if (!isMain && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadURL(url);
        mainWindow.show();
        mainWindow.focus();
        return { action: 'deny' };
      }

      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1200,
          height: 820,
          autoHideMenuBar: true,
          icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
          webPreferences: getSharedWebPreferences()
        }
      };
    }

    shell.openExternal(url);
    return { action: 'deny' };
  });

  webContents.on('did-create-window', (childWin, details) => {
    if (isDetachedUrl(details.url)) {
      detachedWindow = childWin;
      childWin.on('resize', () => recordDetachedWindowSize(childWin));
      childWin.on('close', () => recordDetachedWindowSize(childWin));
      childWin.on('closed', () => {
        detachedWindow = null;
        if (mainWindow && !mainWindow.isDestroyed()) {
          activeOwnerId = mainWindow.webContents.id;
        }
        updateTrayMenu();
      });
      updateTrayMenu();
    }
    wireWindow(childWin, false);
  });

  if (isMain) {
    win.on('resize', recordMainWindowSize);
    win.on('maximize', recordMainWindowSize);
    win.on('unmaximize', recordMainWindowSize);
    win.on('close', (e) => {
      recordMainWindowSize();
      flushWindowState();
      // Only hide to tray if a tray icon actually exists; otherwise quit cleanly
      if (!isQuitting && tray) {
        e.preventDefault();
        win.hide();
      }
    });
  }
}

function registerIpc() {
  ipcMain.on('gm:init-sync', (event) => {
    event.returnValue = {
      senderId: event.sender.id,
      data: store
    };
  });

  ipcMain.on('gm:set', (event, { key, value }) => {
    applyStoreWrite(key, value, event.sender.id, false);
  });

  // Used strictly during handoff so the receiving window sees state immediately
  ipcMain.on('gm:set-sync', (event, { key, value }) => {
    applyStoreWrite(key, value, event.sender.id, true);
    event.returnValue = true;
  });

  ipcMain.on('gm:delete', (event, { key }) => {
    const oldValue = Object.prototype.hasOwnProperty.call(store, key) ? store[key] : undefined;
    delete store[key];
    scheduleSave();
    broadcastChange(key, oldValue, undefined, event.sender.id);
  });

  ipcMain.on('bc:desktop-state', (event, info) => {
    if (!info || typeof info !== 'object') return;
    const isSenderActiveOwner = event.sender.id === activeOwnerId;
    const shouldAccept =
      Boolean(info.isPlaying) ||
      Boolean(info.isOwner) ||
      activeOwnerId === null ||
      isSenderActiveOwner;

    if (!shouldAccept) return;

    if (info.isPlaying || info.isOwner || activeOwnerId === null) {
      activeOwnerId = event.sender.id;
    }

    desktopState = {
      hasTrack: Boolean(info.hasTrack),
      isPlaying: Boolean(info.isPlaying),
      muted: Boolean(info.muted),
      title: String(info.title || ''),
      artist: String(info.artist || '')
    };

    syncPowerSaveBlocker();
    maybeNotifyTrackChange();
    updateTrayMenu();
  });

  ipcMain.handle('bc:install-update', async (_event, url) => {
    if (url !== ALLOWED_UPDATE_URL) {
      return { ok: false, reason: 'disallowed-url' };
    }
    try {
      return await fetchAndSaveUpdate();
    } catch (err) {
      return { ok: false, reason: String(err) };
    }
  });

  ipcMain.on('gm:xhr-abort', (_event, { reqId }) => {
    const ctrl = activeXhr.get(reqId);
    if (ctrl) ctrl.abort();
  });

  ipcMain.handle('gm:xhr', async (_event, { reqId, opts }) => {
    if (!opts?.url || !isAllowedXhrUrl(opts.url)) {
      return { error: true, status: 0, statusText: 'Blocked by @connect allowlist', responseText: '' };
    }

    const ctrl = new AbortController();
    activeXhr.set(reqId, ctrl);
    const timer = setTimeout(() => ctrl.abort(new Error('timeout')), opts.timeout || 30000);

    try {
      const ses = session.fromPartition(PARTITION);
      const method = (opts.method || 'GET').toUpperCase();
      const fetchOpts = { method, headers: opts.headers || {}, signal: ctrl.signal };
      if (opts.data !== undefined && method !== 'GET' && method !== 'HEAD') {
        fetchOpts.body = opts.data;
      }

      const res = await ses.fetch(opts.url, fetchOpts);
      const responseText = await res.text();
      const headerLines = [];
      res.headers.forEach((v, k) => headerLines.push(`${k}: ${v}`));

      return {
        status: res.status,
        statusText: res.statusText,
        finalUrl: res.url,
        responseHeaders: headerLines.join('\r\n'),
        responseText
      };
    } catch (err) {
      if (ctrl.signal.aborted && ctrl.signal.reason?.message === 'timeout') {
        return { timedOut: true, status: 0, statusText: 'Timeout', responseText: '' };
      }
      return { error: true, status: 0, statusText: String(err), responseText: '' };
    } finally {
      clearTimeout(timer);
      activeXhr.delete(reqId);
    }
  });
}

function createTray() {
  if (!fs.existsSync(ICON_PATH)) return;

  tray = new Tray(ICON_PATH);
  tray.on('click', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  updateTrayMenu();
}

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

if (gotSingleLock) {
  app.whenReady().then(() => {
    loadStore();
    loadSettings();
    loadWindowState();
    registerIpc();
    registerGlobalShortcuts();

    mainWindow = new BrowserWindow({
      width: windowState.main.width,
      height: windowState.main.height,
      autoHideMenuBar: true,
      title: 'Bandcamp',
      icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
      webPreferences: getSharedWebPreferences()
    });

    if (windowState.main.isMaximized) {
      mainWindow.maximize();
    }

    activeOwnerId = mainWindow.webContents.id;
    wireWindow(mainWindow, true);
    createTray();
    mainWindow.loadURL(BANDCAMP_HOME);
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
    powerSaveBlocker.stop(powerBlockerId);
    powerBlockerId = null;
  }
  flushStore();
  flushWindowState();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
