const {
  app,
  BrowserWindow,
  WebContentsView,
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
  clipboard,
  protocol,
  nativeImage
} = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { getDbManager, closeAllDbs } = require('./db-manager');
const { DEFAULT_DECK_PREFS, applyDeckPrefsPatch } = require('./deck-prefs-schema');

const { extractEmbeddedArt, extractEmbeddedLyrics } = require('./tag-engine');
const { inspectAudioZip, parseWszSkin } = require('./zip-utils');
const {
  VIDEO_EXTENSIONS,
  VIDEO_EXT_SET,
  isVideoPath,
  convertSrtToVtt,
  parseFfmpegDurationSec
} = require('./video-utils');
const webVideoEngine = require('./web-video-engine');

const PARTITION = 'persist:bandcamp';
const BANDCAMP_HOME = 'https://bandcamp.com/';
const DESKTOP_NAME = 'io.github.archkaine.BandcampPlayer.desktop';
const STORAGE_KEY = 'bc_persistent_player_state';
const UPDATE_META_KEY = 'bc_persistent_update_meta';
const ALLOWED_UPDATE_URL =
  'https://raw.githubusercontent.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/main/BCH_Player.js';

const USER_DATA_DIR = app.getPath('userData');
const STORE_PATH = path.join(USER_DATA_DIR, 'gm-store.json');
const SETTINGS_PATH = path.join(USER_DATA_DIR, 'desktop-settings.json');
const WINDOW_STATE_PATH = path.join(USER_DATA_DIR, 'window-state.json');
const LOCAL_FILES_PATH = path.join(USER_DATA_DIR, 'local-files.json');
const EXTERNAL_SCRIPT_PATH = path.join(USER_DATA_DIR, 'BCH_Player.js');
const BUNDLED_SCRIPT_PATH = path.join(__dirname, 'BCH_Player.js');
const ICON_PATH = path.join(__dirname, 'icon.png');
const DECK_HTML_PATH = path.join(__dirname, 'deck.html');
const INSTALL_PROJECTM_SCRIPT = path.join(__dirname, 'install-projectm.sh');

const ALLOWED_XHR_HOSTS = [
  'bandcamp.com',
  'bcbits.com',
  'raw.githubusercontent.com'
];

const AUDIO_EXTENSIONS = new Set([
  '.mp3', '.flac', '.ogg', '.oga', '.opus', '.wav', '.m4a', '.aac', '.webm',
  '.mp4', '.m4b', '.aiff', '.aif', '.alac',
  ...VIDEO_EXTENSIONS
]);

const MIME_MAP = {
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg; codecs=opus',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.m4b': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.ogv': 'video/ogg',
  '.ts': 'video/mp2t',
  '.alac': 'audio/mp4',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.aac': 'audio/aac',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
};

const COVER_FILENAMES = [
  'cover.jpg', 'cover.jpeg', 'cover.png', 'cover.webp',
  'folder.jpg', 'folder.jpeg', 'folder.png',
  'front.jpg', 'front.png', 'album.jpg', 'album.png'
];

const VALID_BROWSER_START_MODES = new Set(['minimized', 'open', 'hidden']);

const DEFAULT_SETTINGS = {
  openDeckOnStart: true,
  browserStartMode: 'minimized',
  preventSuspend: true,
  notifyOnTrackChange: true,
  globalShortcutsEnabled: true,
  disableHardwareAcceleration: false,
  projectmBin: '',
  projectmArgs: [],
  browserExtensionDirs: [],
  shortcuts: {
    'play-pause': 'CommandOrControl+Alt+P',
    prev: 'CommandOrControl+Alt+Left',
    next: 'CommandOrControl+Alt+Right',
    mute: 'CommandOrControl+Alt+M',
    stop: 'CommandOrControl+Alt+X',
    'toggle-detach': 'CommandOrControl+Alt+D',
    'show-hide': 'CommandOrControl+Alt+B',
    'toggle-projectm': 'CommandOrControl+Alt+V'
  }
};

const DEFAULT_WINDOW_STATE = {
  main: { width: 1280, height: 860, isMaximized: false },
  deck: { ...DEFAULT_DECK_PREFS }
};

const SHADE_HEIGHT = 72;
const DECK_MIN_WIDTH = 480;
const DECK_MIN_EXPANDED_HEIGHT = 270;

const CLI_LOW_SPEC = process.argv.includes('--low-spec') || process.argv.includes('--eco');
const CLI_DISABLE_GPU = process.argv.includes('--disable-gpu');
let earlyDisableHwAccel = false;
try {
  if (fs.existsSync(SETTINGS_PATH)) {
    const rawEarly = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
    if (rawEarly && rawEarly.disableHardwareAcceleration === true) earlyDisableHwAccel = true;
  }
} catch {}
const EARLY_DISABLE_HW_ACCEL = Boolean(earlyDisableHwAccel || CLI_DISABLE_GPU);
if (EARLY_DISABLE_HW_ACCEL) {
  app.disableHardwareAcceleration();
}

function evaluateGpuStatus(featureStatus, basicInfo, opts = {}) {
  const disableHw = Boolean(opts.disableHardwareAcceleration);
  const forcedCli = Boolean(opts.forcedCliLowSpec);
  const swRe = /swiftshader|llvmpipe|softpipe|lavapipe|microsoft basic render|vmware|virtualbox|bochs|qxl|virtio/i;
  let softwareRendering = disableHw;
  let reason = disableHw ? 'Hardware acceleration disabled' : '';
  let deviceDesc = '';

  const fsObj = featureStatus && typeof featureStatus === 'object' ? featureStatus : null;
  if (!softwareRendering && fsObj) {
    const comp = String(fsObj.gpu_compositing || '');
    const c2d = String(fsObj['2d_canvas'] || '');
    const webgl = String(fsObj.webgl || '');
    if (comp && !/^enabled/i.test(comp)) {
      softwareRendering = true;
      reason = `GPU compositing ${comp}`;
    } else if (/^(?:unavailable|disabled|software)/i.test(c2d) || /^(?:unavailable|disabled|software)/i.test(webgl)) {
      softwareRendering = true;
      reason = `2D/WebGL software fallback (${c2d || webgl})`;
    }
  }

  const devices = Array.isArray(basicInfo?.gpuDevice) ? basicInfo.gpuDevice : null;
  if (devices) {
    const active = devices.find((d) => d && d.active) || devices[0] || null;
    if (active) {
      deviceDesc = [active.driverVendor, active.driverVersion, active.description, active.deviceString]
        .filter(Boolean)
        .join(' ')
        .trim();
    }
    const allBlob = devices.map((d) => JSON.stringify(d || {})).join(' ');
    if (!softwareRendering && (swRe.test(allBlob) || (devices.length === 0 && process.platform !== 'darwin'))) {
      softwareRendering = true;
      reason = devices.length === 0 ? 'No hardware GPU device detected' : `Software GPU renderer (${deviceDesc || 'software'})`;
    }
  }

  const summary = softwareRendering
    ? (reason || 'Software / No GPU')
    : (deviceDesc ? `Hardware GPU (${deviceDesc.slice(0, 64)})` : 'Hardware GPU');

  return {
    hardwareAccelerated: !softwareRendering,
    softwareRendering,
    reason,
    summary,
    disableHardwareAcceleration: disableHw,
    forcedCliLowSpec: forcedCli
  };
}

let gpuStatus = evaluateGpuStatus(null, null, {
  disableHardwareAcceleration: EARLY_DISABLE_HW_ACCEL,
  forcedCliLowSpec: CLI_LOW_SPEC
});

// Must be called BEFORE app.whenReady()
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'bc-local',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
      bypassCSP: true
    }
  }
]);

// Align Linux XDG App ID with the installed .desktop file for Wayland icons,
// notification attribution, and org.freedesktop.portal.GlobalShortcuts.
if (process.platform === 'linux' && typeof app.setDesktopName === 'function') {
  app.setDesktopName(DESKTOP_NAME);
} else if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId('io.github.archkaine.BandcampPlayer');
}

// Allow smooth cross-navigation and Studio Deck playback without extra click prompts.
// Electron 38.2+ detects Wayland automatically via XDG_SESSION_TYPE (pass --ozone-platform=x11 to force X11).
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disk-cache-size', String(512 * 1024 * 1024));
app.commandLine.appendSwitch('media-cache-size', String(512 * 1024 * 1024));

// Single-instance lock prevents two processes from fighting over gm-store.json or audio
const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  console.log('[SingleInstance] Another OmniDeck Studio instance is already running — focusing it and exiting.');
  app.quit();
}

let mainWindow = null;
let deckWindow = null;
let lastDeckBlurAt = 0;
let lastMainBlurAt = 0;
let tray = null;
let downloadsWatcher = null;
let pendingMacOpenFiles = [];
let macOpenFilesTimer = null;
let isQuitting = false;
let missingScriptShown = false;
let browserUserRequested = false;
let pendingMainMaximize = false;
let activeOwnerId = null;
let store = {};
let settings = cloneDefaults(DEFAULT_SETTINGS);
let windowState = cloneDefaults(DEFAULT_WINDOW_STATE);
let localTrackMap = new Map(); // id -> absolute audio file path
let localArtMap = new Map();   // id -> absolute image file path
let localPathToId = new Map(); // normalized path -> id
let artPathToId = new Map();   // normalized image path -> id
let saveTimer = null;
let winStateTimer = null;
let isCheckingUpdate = false;
let isCheckingAppUpdate = false;
const APP_UPDATE_RELEASES_API = 'https://api.github.com/repos/ArchKaine/BandCamp-Persistent-Hybrid-Player/releases/latest';
const APP_UPDATE_PKG_FALLBACK = 'https://raw.githubusercontent.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/main/package.json';
const APP_RELEASES_PAGE = 'https://github.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/releases';
const APP_UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;
let autoUpdaterRef = null;
let autoUpdaterInitialized = false;
let appUpdateTimer = null;
let appUpdateState = {
  available: false,
  currentVersion: app.getVersion(),
  latestVersion: app.getVersion(),
  releaseUrl: APP_RELEASES_PAGE,
  assetUrl: '',
  assetName: '',
  canAutoUpdate: false,
  status: 'idle',
  progress: 0,
  bytesPerSecond: 0,
  error: '',
  checkedAt: 0,
  dismissedVersion: ''
};

function isAutoUpdateSupported() {
  if (!app.isPackaged) return false;
  if (process.platform === 'linux') return Boolean(process.env.APPIMAGE);
  if (process.platform === 'win32') {
    return !process.env.PORTABLE_EXECUTABLE_FILE && !process.env.PORTABLE_EXECUTABLE_DIR;
  }
  if (process.platform === 'darwin') {
    return Boolean(process.env.OMNIDECK_ENABLE_MAC_AUTOUPDATE);
  }
  return false;
}

function pickBestReleaseAsset(assets) {
  if (!Array.isArray(assets) || !assets.length) return { url: '', name: '' };
  const valid = assets.filter((a) => {
    const u = String(a?.browser_download_url || '');
    return u.startsWith('https://github.com/ArchKaine/') && a?.name;
  });
  const findFirst = (pred) => valid.find((a) => pred(String(a.name).toLowerCase()));
  let pick = null;
  if (process.platform === 'linux') {
    pick = process.env.APPIMAGE
      ? findFirst((n) => n.endsWith('.appimage'))
      : (findFirst((n) => n.endsWith('.rpm')) || findFirst((n) => n.endsWith('.appimage')));
  } else if (process.platform === 'darwin') {
    const archHint = (process.arch === 'arm64' || Boolean(app.runningUnderARM64Translation)) ? 'arm64' : 'x64';
    pick = findFirst((n) => n.endsWith('.dmg') && n.includes(archHint))
      || findFirst((n) => n.endsWith('.zip') && n.includes(archHint))
      || findFirst((n) => n.endsWith('.dmg') && n.includes('universal'))
      || findFirst((n) => n.endsWith('.zip') && n.includes('universal'))
      || findFirst((n) => n.endsWith('.dmg'))
      || findFirst((n) => n.endsWith('.zip'));
  } else if (process.platform === 'win32') {
    const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR);
    pick = isPortable
      ? (findFirst((n) => n.endsWith('-portable.exe')) || findFirst((n) => n.endsWith('.exe')))
      : (findFirst((n) => n.endsWith('-setup.exe')) || findFirst((n) => n.endsWith('.exe')));
  }
  return pick
    ? { url: String(pick.browser_download_url), name: String(pick.name) }
    : { url: '', name: '' };
}

function initAutoUpdater() {
  if (autoUpdaterInitialized) return;
  autoUpdaterInitialized = true;
  appUpdateState.canAutoUpdate = isAutoUpdateSupported();
  if (!appUpdateState.canAutoUpdate) return;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      appUpdateState.status = 'checking';
      appUpdateState.error = '';
      broadcastAppUpdateState();
    });

    autoUpdater.on('update-available', (info) => {
      const ver = String(info?.version || '').replace(/^v/i, '').trim();
      const dismissedVersion = String(settings?.dismissedAppUpdateVersion || '');
      appUpdateState = {
        ...appUpdateState,
        available: Boolean(ver && ver !== dismissedVersion),
        currentVersion: app.getVersion(),
        latestVersion: ver || app.getVersion(),
        releaseUrl: ver ? `${APP_RELEASES_PAGE}/tag/v${ver}` : APP_RELEASES_PAGE,
        status: 'available',
        progress: 0,
        bytesPerSecond: 0,
        error: '',
        checkedAt: Date.now(),
        dismissedVersion,
        canAutoUpdate: true
      };
      broadcastAppUpdateState();
    });

    autoUpdater.on('update-not-available', () => {
      appUpdateState = {
        ...appUpdateState,
        available: false,
        currentVersion: app.getVersion(),
        latestVersion: app.getVersion(),
        status: 'up-to-date',
        progress: 0,
        bytesPerSecond: 0,
        error: '',
        checkedAt: Date.now(),
        canAutoUpdate: true
      };
      broadcastAppUpdateState();
    });

    autoUpdater.on('download-progress', (p) => {
      appUpdateState = {
        ...appUpdateState,
        status: 'downloading',
        progress: Math.max(0, Math.min(100, Math.round(Number(p?.percent || 0)))),
        bytesPerSecond: Math.round(Number(p?.bytesPerSecond || 0)),
        error: ''
      };
      broadcastAppUpdateState();
    });

    autoUpdater.on('update-downloaded', (info) => {
      const ver = String(info?.version || appUpdateState.latestVersion || '').replace(/^v/i, '').trim();
      appUpdateState = {
        ...appUpdateState,
        available: true,
        latestVersion: ver || appUpdateState.latestVersion,
        status: 'downloaded',
        progress: 100,
        bytesPerSecond: 0,
        error: '',
        canAutoUpdate: true
      };
      broadcastAppUpdateState();
    });

    autoUpdater.on('error', (err) => {
      appUpdateState = {
        ...appUpdateState,
        status: 'error',
        bytesPerSecond: 0,
        error: String(err?.message || err || 'Update error')
      };
      broadcastAppUpdateState();
    });

    autoUpdaterRef = autoUpdater;
  } catch (err) {
    console.warn('[AppUpdate] electron-updater unavailable:', err?.message || err);
    appUpdateState.canAutoUpdate = false;
  }
}

function compareAppSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function broadcastAppUpdateState() {
  if (deckWindow && !deckWindow.isDestroyed()) {
    try { deckWindow.webContents.send('deck:app-update', appUpdateState); } catch {}
  }
}

async function checkAppUpdate(force = false) {
  initAutoUpdater();
  const now = Date.now();
  if (isCheckingAppUpdate) return appUpdateState;
  if (appUpdateState.status === 'downloading' || appUpdateState.status === 'downloaded') {
    return appUpdateState;
  }
  if (!force && appUpdateState.checkedAt && (now - appUpdateState.checkedAt) < APP_UPDATE_INTERVAL_MS) {
    return appUpdateState;
  }
  isCheckingAppUpdate = true;
  const currentVersion = app.getVersion();
  const dismissedVersion = String(settings?.dismissedAppUpdateVersion || '');
  appUpdateState.status = 'checking';
  appUpdateState.error = '';
  broadcastAppUpdateState();

  try {
    if (autoUpdaterRef && appUpdateState.canAutoUpdate) {
      try {
        await autoUpdaterRef.checkForUpdates();
        if (appUpdateState.status !== 'error') {
          return appUpdateState;
        }
      } catch (err) {
        console.warn('[AppUpdate] electron-updater check failed, falling back to GitHub API:', err?.message || err);
      }
    }

    const ses = session.fromPartition(PARTITION);
    let latestVersion = '';
    let releaseUrl = APP_RELEASES_PAGE;
    let asset = { url: '', name: '' };

    try {
      const res = await ses.fetch(APP_UPDATE_RELEASES_API, {
        headers: {
          'Accept': 'application/vnd.github+json',
          'User-Agent': `OmniDeck-Studio/${currentVersion}`
        }
      });
      if (res && res.ok) {
        const data = await res.json();
        if (data && data.tag_name) {
          latestVersion = String(data.tag_name).replace(/^v/i, '').trim();
          if (data.html_url && String(data.html_url).startsWith('https://github.com/ArchKaine/')) {
            releaseUrl = String(data.html_url);
          }
          asset = pickBestReleaseAsset(data.assets);
        }
      }
    } catch {}

    if (!latestVersion) {
      const resPkg = await ses.fetch(APP_UPDATE_PKG_FALLBACK, {
        headers: { 'User-Agent': `OmniDeck-Studio/${currentVersion}` }
      });
      if (resPkg && resPkg.ok) {
        const pkg = await resPkg.json();
        if (pkg && pkg.version) latestVersion = String(pkg.version).trim();
      }
    }

    const isNewer = Boolean(latestVersion && compareAppSemver(latestVersion, currentVersion) > 0);
    appUpdateState = {
      ...appUpdateState,
      available: isNewer && latestVersion !== dismissedVersion,
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      releaseUrl,
      assetUrl: asset.url,
      assetName: asset.name,
      canAutoUpdate: isAutoUpdateSupported(),
      status: isNewer ? 'available' : 'up-to-date',
      progress: 0,
      bytesPerSecond: 0,
      error: '',
      checkedAt: Date.now(),
      dismissedVersion
    };
    broadcastAppUpdateState();
  } catch (err) {
    console.warn('[AppUpdate] Check failed:', err?.message || err);
    appUpdateState = {
      ...appUpdateState,
      status: 'error',
      error: String(err?.message || err || 'Update check failed'),
      checkedAt: Date.now()
    };
    broadcastAppUpdateState();
  } finally {
    isCheckingAppUpdate = false;
  }
  return appUpdateState;
}

function scheduleAppUpdateChecks() {
  initAutoUpdater();
  if (appUpdateTimer) return;
  setTimeout(() => { checkAppUpdate(false); }, 8000);
  appUpdateTimer = setInterval(() => { checkAppUpdate(false); }, APP_UPDATE_INTERVAL_MS);
}
let powerBlockerId = null;
let projectmProc = null;
let projectmBinaryInUse = '';
let projectmControlled = false;
let projectmLiveState = null;
let projectmPresetCache = { dir: '', presets: [], scannedAt: 0 };
let projectmInstalling = false;
let projectmInstallMode = '';
let lastNotifiedTrackKey = '';
let lastNotifyAt = 0;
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

function normalizePathKey(p) {
  const resolved = path.resolve(String(p || ''));
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function writeTextAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  fs.writeFileSync(tmp, content, 'utf8');
  const delays = [15, 30, 60];
  try {
    let renamed = false;
    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        fs.renameSync(tmp, filePath);
        renamed = true;
        break;
      } catch (err) {
        lastErr = err;
        const code = err && err.code;
        if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') throw err;
        if (attempt < delays.length) {
          try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delays[attempt]); } catch {}
        }
      }
    }
    if (!renamed) {
      const code = lastErr && lastErr.code;
      if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') {
        fs.writeFileSync(filePath, content, 'utf8');
      } else if (lastErr) {
        throw lastErr;
      }
    }
  } finally {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
  }
}

function writeJsonAtomic(filePath, data) {
  try {
    writeTextAtomic(filePath, JSON.stringify(data, null, 2));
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
  saveTimer = setTimeout(flushStore, 500);
}

function loadLocalFileMaps() {
  const parsed = readJsonFile(LOCAL_FILES_PATH, null);
  localTrackMap = new Map();
  localArtMap = new Map();
  localPathToId = new Map();
  artPathToId = new Map();

  if (!parsed || typeof parsed !== 'object') return;
  if (parsed.tracks && typeof parsed.tracks === 'object') {
    for (const [id, filePath] of Object.entries(parsed.tracks)) {
      if (typeof filePath === 'string' && fs.existsSync(filePath)) {
        const resolved = path.resolve(filePath);
        localTrackMap.set(id, resolved);
        localPathToId.set(normalizePathKey(resolved), id);
      }
    }
  }
  if (parsed.art && typeof parsed.art === 'object') {
    for (const [id, filePath] of Object.entries(parsed.art)) {
      if (typeof filePath === 'string' && fs.existsSync(filePath)) {
        const resolved = path.resolve(filePath);
        localArtMap.set(id, resolved);
        artPathToId.set(normalizePathKey(resolved), id);
      }
    }
  }
}

function saveLocalFileMaps() {
  writeJsonAtomic(LOCAL_FILES_PATH, {
    tracks: Object.fromEntries(localTrackMap.entries()),
    art: Object.fromEntries(localArtMap.entries())
  });
}

function loadSettings() {
  const parsed = readJsonFile(SETTINGS_PATH, null);
  const base = cloneDefaults(DEFAULT_SETTINGS);
  let migrated = false;

  if (parsed && typeof parsed === 'object') {
    if (typeof parsed.openDeckOnStart === 'boolean') base.openDeckOnStart = parsed.openDeckOnStart;
    else migrated = true;
    if (typeof parsed.browserStartMode === 'string' && VALID_BROWSER_START_MODES.has(parsed.browserStartMode)) {
      base.browserStartMode = parsed.browserStartMode;
    } else {
      migrated = true;
    }
    if (typeof parsed.preventSuspend === 'boolean') base.preventSuspend = parsed.preventSuspend;
    if (typeof parsed.notifyOnTrackChange === 'boolean') base.notifyOnTrackChange = parsed.notifyOnTrackChange;
    if (typeof parsed.globalShortcutsEnabled === 'boolean') base.globalShortcutsEnabled = parsed.globalShortcutsEnabled;
    if (typeof parsed.disableHardwareAcceleration === 'boolean') base.disableHardwareAcceleration = parsed.disableHardwareAcceleration;
    if (typeof parsed.projectmBin === 'string') base.projectmBin = parsed.projectmBin.trim();
    else migrated = true;
    if (Array.isArray(parsed.projectmArgs)) {
      base.projectmArgs = parsed.projectmArgs.filter((x) => typeof x === 'string');
    } else {
      migrated = true;
    }
    if (Array.isArray(parsed.browserExtensionDirs)) {
      const seenExt = new Set();
      base.browserExtensionDirs = parsed.browserExtensionDirs
        .filter((x) => typeof x === 'string' && x.trim())
        .map((x) => path.resolve(x.trim()))
        .filter((p) => { if (seenExt.has(p)) return false; seenExt.add(p); return true; });
    } else {
      migrated = true;
    }
    if (parsed.shortcuts && typeof parsed.shortcuts === 'object') {
      for (const action of Object.keys(base.shortcuts)) {
        if (typeof parsed.shortcuts[action] === 'string') {
          base.shortcuts[action] = parsed.shortcuts[action].trim();
        } else {
          migrated = true;
        }
      }
    }
    if (migrated) writeJsonAtomic(SETTINGS_PATH, base);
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
    if (parsed.deck && typeof parsed.deck === 'object') {
      base.deck.width = clampDim(parsed.deck.width, DECK_MIN_WIDTH, maxW, DEFAULT_WINDOW_STATE.deck.width);
      base.deck.height = clampDim(parsed.deck.height, DECK_MIN_EXPANDED_HEIGHT, maxH, DEFAULT_WINDOW_STATE.deck.height);
      if (typeof parsed.deck.x === 'number' && Number.isFinite(parsed.deck.x)) base.deck.x = Math.round(parsed.deck.x);
      if (typeof parsed.deck.y === 'number' && Number.isFinite(parsed.deck.y)) base.deck.y = Math.round(parsed.deck.y);
      base.deck.isMaximized = Boolean(parsed.deck.isMaximized);
      base.deck.shaded = Boolean(parsed.deck.shaded);
      base.deck.alwaysOnTop = Boolean(parsed.deck.alwaysOnTop);
      applyDeckPrefsPatch(base.deck, parsed.deck);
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
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || mainWindow.isMinimized() || mainWindow.isFullScreen()) return;
  const maximized = mainWindow.isMaximized();
  windowState.main.isMaximized = maximized;
  if (!maximized) {
    const [w, h] = mainWindow.getSize();
    if (w >= 640 && h >= 480) {
      windowState.main.width = w;
      windowState.main.height = h;
    }
  }
  scheduleWindowStateSave();
}

function recordDeckWindowSize() {
  if (!deckWindow || deckWindow.isDestroyed() || deckWindow.isMinimized() || deckWindow.isFullScreen()) return;
  const [w, h] = deckWindow.getSize();
  if (w >= DECK_MIN_WIDTH) {
    windowState.deck.width = w;
  }
  // Never overwrite saved expanded height while rolled up in Windowshade mode
  if (!windowState.deck.shaded && h >= DECK_MIN_EXPANDED_HEIGHT) {
    windowState.deck.height = h;
  }
  scheduleWindowStateSave();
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

  writeTextAtomic(EXTERNAL_SCRIPT_PATH, code);
  recordUpdateMeta(version, true);
  return { ok: true, version };
}

function getDialogParent() {
  if (deckWindow && !deckWindow.isDestroyed() && deckWindow.isVisible() && !deckWindow.isMinimized()) return deckWindow;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) return mainWindow;
  return undefined;
}

function isAnyPlayerWindowFocused() {
  if (deckWindow && !deckWindow.isDestroyed() && deckWindow.isVisible() && deckWindow.isFocused()) {
    return true;
  }
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && mainWindow.isFocused()) {
    return true;
  }
  return false;
}

function focusPreferredWindow() {
  const target = (deckWindow && !deckWindow.isDestroyed() && deckWindow.isVisible())
    ? deckWindow
    : (mainWindow && !mainWindow.isDestroyed() ? mainWindow : deckWindow);
  if (target && !target.isDestroyed()) {
    if (target.isMinimized()) target.restore();
    target.show();
    target.focus();
  }
}

function hideWindowSafely(win, onHidden) {
  if (!win || win.isDestroyed()) return;
  if (process.platform === 'darwin' && win.isFullScreen()) {
    win.once('leave-full-screen', () => {
      if (!win.isDestroyed()) {
        win.hide();
        if (typeof onHidden === 'function') onHidden();
      }
    });
    win.setFullScreen(false);
    return;
  }
  win.hide();
  if (typeof onHidden === 'function') onHidden();
}

function showMainWindow(url) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  browserUserRequested = true;
  if (url && isBandcampUrl(url)) {
    mainWindow.loadURL(url);
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  if (pendingMainMaximize) {
    pendingMainMaximize = false;
    mainWindow.maximize();
  }
  mainWindow.focus();
}

function toggleMainWindowVisibility() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible() && !mainWindow.isMinimized() && isWindowFocusedForTrayToggle(mainWindow, lastMainBlurAt)) {
    hideWindowSafely(mainWindow);
  } else {
    showMainWindow();
  }
}

// -----------------------------------------------------------------------------
// Custom bc-local:// protocol with strict allowlist & full HTTP Range seeking
// -----------------------------------------------------------------------------
const missingTrackArtCache = new Set();
const trackArtInflight = new Map();

function findFolderCoverCaseInsensitive(audioPath) {
  const imgExts = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);
  const preferredNames = ['cover', 'folder', 'front', 'album', 'artwork', 'albumart'];

  const scanDir = (dir, strictPreferredOnly) => {
    try {
      const entries = fs.readdirSync(dir);
      const images = entries.filter((name) => !name.startsWith('.') && imgExts.has(path.extname(name).toLowerCase()));
      if (!images.length) return null;
      for (const pref of preferredNames) {
        const hit = images.find((name) => path.basename(name, path.extname(name)).toLowerCase() === pref);
        if (hit) return path.join(dir, hit);
      }
      if (strictPreferredOnly) return null;
      const partial = images.find((name) => /cover|front|folder|album|art/i.test(name));
      if (partial) return path.join(dir, partial);
      if (images.length === 1) return path.join(dir, images[0]);
    } catch {}
    return null;
  };

  const dir = path.dirname(audioPath);
  const direct = scanDir(dir, false);
  if (direct) return direct;

  // Check one folder up only if this looks like a multi-disc subfolder (CD 1, Disc 2, Side A, etc.)
  const baseName = path.basename(dir);
  if (/^(cd|disc|disk|side|vol|volume|part)\s*[\dA-Za-z-]+$/i.test(baseName)) {
    const parent = path.dirname(dir);
    if (parent && parent !== dir) {
      return scanDir(parent, true);
    }
  }
  return null;
}

async function extractEmbeddedArtViaMutagen(audioPath) {
  try {
    const art = await extractEmbeddedArt(audioPath);
    if (!art || !art.buffer || !art.buffer.length) return null;
    const url = saveEmbeddedArtBuffer(audioPath, art.mime || 'image/jpeg', art.buffer);
    if (url && url.startsWith('bc-local://art/')) {
      const h = url.slice('bc-local://art/'.length);
      return localArtMap.get(h) || null;
    }
  } catch {}
  return null;
}

let activeLibraryManager = null;
const missingAlbumArtCache = new Set();
const albumArtInflight = new Map();

const WEAK_TAG_RE = /^(unknown|unknown artist|unknown album|various|various artists|va|misc|miscellaneous|singles?|none|n\/a|untitled|default|soundtrack)$/i;
const TRAP_WORDS = [
  'karaoke', 'tribute', 'lullaby', '8-bit', 'chiptune', 'made famous',
  'backing track', 'in the style of', 'piano version', 'acoustic cover',
  'greatest hits', 'best of', 'very best', 'essential', 'anthology', 'complete recordings'
];

function normMetaStr(str, isAlbum = false) {
  let s = String(str || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (isAlbum) {
    s = s.replace(/\s*[\(\[]\s*(remaster(ed)?|deluxe|expanded|special|anniversary|bonus|explicit|clean|edition|version|disc\s*\d+|cd\s*\d+)[^\)\]]*[\)\]]/gi, '');
    s = s.replace(/\s*-\s*(ep|single)\s*$/i, '');
  } else {
    s = s.replace(/^the\s+/i, '');
  }
  s = s.replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  return s;
}

function diceSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigrams = new Map();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) || 0) + 1);
  }
  let hits = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const cnt = bigrams.get(bg) || 0;
    if (cnt > 0) {
      bigrams.set(bg, cnt - 1);
      hits++;
    }
  }
  return (2 * hits) / ((a.length - 1) + (b.length - 1));
}

function hasUnwantedTrapWord(candText, userText) {
  const cLow = String(candText || '').toLowerCase();
  const uLow = String(userText || '').toLowerCase();
  return TRAP_WORDS.some((w) => cLow.includes(w) && !uLow.includes(w));
}

async function fetchStrictOnlineCover(audioPath) {
  const track = activeLibraryManager?.getTrackByPath?.(audioPath) || activeLibraryManager?.data?.tracks?.[audioPath];
  if (!track) return null;

  const rawArtist = String(track.albumArtist || track.artist || '').trim();
  const rawAlbum = String(track.album || '').trim();
  const rawYear = Number(track.year) || 0;

  if (!rawArtist || !rawAlbum || WEAK_TAG_RE.test(rawArtist) || WEAK_TAG_RE.test(rawAlbum)) {
    return null;
  }

  const nArtist = normMetaStr(rawArtist, false);
  const nAlbum = normMetaStr(rawAlbum, true);
  if (nArtist.length < 2 || nAlbum.length < 2) return null;

  const albumKey = `${nArtist}::${nAlbum}`;
  const albumHash = crypto.createHash('sha1').update('alb:').update(albumKey).digest('hex').slice(0, 16);
  const artDir = path.join(USER_DATA_DIR, 'cover-cache');

  for (const ext of ['.jpg', '.png', '.webp']) {
    const cand = path.join(artDir, `alb-${albumHash}${ext}`);
    if (fs.existsSync(cand)) return cand;
  }

  if (missingAlbumArtCache.has(albumKey)) return null;
  if (albumArtInflight.has(albumKey)) return albumArtInflight.get(albumKey);

  const job = (async () => {
    try {
      const q = encodeURIComponent(`${rawArtist} ${rawAlbum}`);
      const url = `https://itunes.apple.com/search?term=${q}&media=music&entity=album&limit=10`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5500);
      const resp = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'OmniDeckStudio/5.0' } });
      clearTimeout(timer);
      if (!resp.ok) {
        missingAlbumArtCache.add(albumKey);
        return null;
      }
      const data = await resp.json();
      const results = Array.isArray(data?.results) ? data.results : [];

      let best = null;
      let bestScore = -1;
      const userCombined = `${rawArtist} ${rawAlbum}`;

      for (const r of results) {
        const cArtist = String(r.artistName || '');
        const cAlbum = String(r.collectionName || '');
        if (!cArtist || !cAlbum || !r.artworkUrl100) continue;
        if (hasUnwantedTrapWord(`${cArtist} ${cAlbum}`, userCombined)) continue;

        const aSim = diceSimilarity(nArtist, normMetaStr(cArtist, false));
        const alSim = diceSimilarity(nAlbum, normMetaStr(cAlbum, true));

        // Strict dual-field gate: both artist AND album must be >= 0.90
        if (aSim < 0.90 || alSim < 0.90) continue;

        let score = aSim + alSim;
        if (rawYear > 1900 && r.releaseDate) {
          const rYear = Number(String(r.releaseDate).slice(0, 4)) || 0;
          if (rYear > 1900) {
            const diff = Math.abs(rYear - rawYear);
            if (diff <= 1) score += 0.25;
            else if (diff <= 3) score += 0.1;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          best = r;
        }
      }

      if (!best) {
        missingAlbumArtCache.add(albumKey);
        return null;
      }

      const hiResUrl = String(best.artworkUrl100).replace(/\/\d+x\d+bb\./, '/600x600bb.');
      const imgCtrl = new AbortController();
      const imgTimer = setTimeout(() => imgCtrl.abort(), 7000);
      const imgResp = await fetch(hiResUrl, { signal: imgCtrl.signal });
      clearTimeout(imgTimer);
      if (!imgResp.ok) {
        missingAlbumArtCache.add(albumKey);
        return null;
      }

      const ct = String(imgResp.headers.get('content-type') || '').toLowerCase();
      if (!ct.startsWith('image/')) {
        missingAlbumArtCache.add(albumKey);
        return null;
      }

      const buf = Buffer.from(await imgResp.arrayBuffer());
      if (buf.length < 1024 || buf.length > 8 * 1024 * 1024) {
        missingAlbumArtCache.add(albumKey);
        return null;
      }

      fs.mkdirSync(artDir, { recursive: true });
      const ext = ct.includes('png') ? '.png' : ct.includes('webp') ? '.webp' : '.jpg';
      const outPath = path.join(artDir, `alb-${albumHash}${ext}`);
      fs.writeFileSync(outPath, buf);
      return outPath;
    } catch {
      missingAlbumArtCache.add(albumKey);
      return null;
    }
  })().finally(() => {
    albumArtInflight.delete(albumKey);
  });

  albumArtInflight.set(albumKey, job);
  return job;
}

async function resolveTrackArtOnDemand(audioPath) {
  const hash = crypto.createHash('sha1').update(audioPath).update(':cover').digest('hex').slice(0, 16);
  const cached = localArtMap.get(hash);
  if (cached && fs.existsSync(cached)) return cached;

  const artDir = path.join(USER_DATA_DIR, 'cover-cache');
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']) {
    const cand = path.join(artDir, `${hash}${ext}`);
    if (fs.existsSync(cand)) {
      localArtMap.set(hash, cand);
      artPathToId.set(normalizePathKey(cand), hash);
      return cand;
    }
  }

  if (missingTrackArtCache.has(audioPath)) return null;
  if (trackArtInflight.has(audioPath)) return trackArtInflight.get(audioPath);

  const job = (async () => {
    // 1. Try embedded art via built-in tag engine (FLAC, MP3, M4A, Opus, Ogg)
    const embedded = await extractEmbeddedArtViaMutagen(audioPath);
    if (embedded && fs.existsSync(embedded)) return embedded;
    // 2. Fallback to case-insensitive sibling (or multi-disc parent) folder cover
    const folderArt = findFolderCoverCaseInsensitive(audioPath);
    if (folderArt && fs.existsSync(folderArt)) return folderArt;
    // 3. Strict dual-field online cover lookup (cached per artist+album, never modifies files)
    const onlineArt = await fetchStrictOnlineCover(audioPath);
    if (onlineArt && fs.existsSync(onlineArt)) {
      localArtMap.set(hash, onlineArt);
      artPathToId.set(normalizePathKey(onlineArt), hash);
      return onlineArt;
    }
    missingTrackArtCache.add(audioPath);
    return null;
  })().finally(() => {
    trackArtInflight.delete(audioPath);
  });

  trackArtInflight.set(audioPath, job);
  return job;
}

const activeVideoTranscodes = new Set();
const webStreamRegistry = new Map(); // webId -> { url, subtitle, duration }
const webStreamPlanCache = new Map(); // `${url}|${quality}|${lowSpec}` -> { expiresAt, plan, duration, subtitle }

function registerWebTrackEntry(track) {
  if (!track || !track.webId || !track.webUrl) return track;
  webStreamRegistry.set(track.webId, {
    url: track.webUrl,
    subtitle: track.webSubtitle || null,
    duration: Number(track.duration) || 0
  });
  const q = webVideoEngine.sanitizeQuality(track.webQuality || 'auto');
  track.streamUrl = `bc-local://web-stream/${encodeURIComponent(track.webId)}?q=${encodeURIComponent(q)}&u=${encodeURIComponent(track.webUrl)}`;
  return track;
}

function getPreferredAudioLang() {
  try {
    return String(app.getLocale() || 'en').trim() || 'en';
  } catch {
    return 'en';
  }
}

async function getOrResolveWebPlan(webUrl, quality, lowSpec, langOverride) {
  const q = webVideoEngine.sanitizeQuality(quality);
  const lang = (langOverride && String(langOverride).trim() && String(langOverride).trim().toLowerCase() !== 'auto')
    ? String(langOverride).trim()
    : getPreferredAudioLang();
  const cacheKey = `${webUrl}|${q}|${lowSpec ? 1 : 0}|${lang}`;
  const cached = webStreamPlanCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }
  const resolved = await webVideoEngine.resolveStreamInfoForUrl(webUrl, {
    quality: q,
    lowSpec,
    preferredLang: lang,
    userDataDir: USER_DATA_DIR
  });
  if (!resolved.ok || !resolved.plan) return resolved;
  const entry = {
    ok: true,
    plan: resolved.plan,
    duration: resolved.duration || 0,
    subtitle: resolved.subtitle || null,
    audioLangs: resolved.audioLangs || [],
    chapters: resolved.chapters || [],
    expiresAt: Date.now() + 12 * 60 * 1000
  };
  webStreamPlanCache.set(cacheKey, entry);
  if (webStreamPlanCache.size > 60) {
    const oldestKey = webStreamPlanCache.keys().next().value;
    if (oldestKey) webStreamPlanCache.delete(oldestKey);
  }
  return entry;
}

function stopAllVideoTranscodes() {
  for (const proc of [...activeVideoTranscodes]) {
    try { proc.kill('SIGKILL'); } catch {}
    activeVideoTranscodes.delete(proc);
  }
}

function registerLocalAudioProtocol() {
  const localProtocolHandler = async (request) => {
    try {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
            'Access-Control-Allow-Headers': 'Range'
          }
        });
      }

      const parsed = new URL(request.url);
      const id = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));

      // Web Video / YouTube stream proxy (direct HTTP Range pass-through, VP9+Opus WebM remux, or ffmpeg transcode)
      if (parsed.hostname === 'web-stream') {
        const reg = webStreamRegistry.get(id) || null;
        const webUrl = reg?.url || parsed.searchParams.get('u') || '';
        if (!webUrl || !webVideoEngine.isHttpUrl(webUrl)) {
          return new Response('Web stream URL not found', { status: 404 });
        }
        const quality = webVideoEngine.sanitizeQuality(parsed.searchParams.get('q') || 'auto');
        const startSec = Math.max(0, Number(parsed.searchParams.get('t')) || 0);
        const lowSpec = parsed.searchParams.get('low') === '1';
        const langOverride = String(parsed.searchParams.get('lang') || '').trim();

        const resolved = await getOrResolveWebPlan(webUrl, quality, lowSpec, langOverride);
        if (!resolved?.ok || !resolved.plan) {
          return new Response(resolved?.error || 'Could not resolve web stream', { status: 502 });
        }
        const plan = resolved.plan;

        if (plan.mode === 'direct-proxy' && startSec < 0.05) {
          const upstreamUrl = plan.videoUrl || plan.audioUrl;
          const upHeaders = {
            'User-Agent': 'Mozilla/5.0 OmniDeckStudio/5.0',
            ...(plan.headers && typeof plan.headers === 'object' ? plan.headers : {})
          };
          const reqRange = request.headers.get('range');
          if (reqRange) upHeaders.Range = reqRange;
          const upRes = await fetch(upstreamUrl, {
            method: request.method === 'HEAD' ? 'HEAD' : 'GET',
            headers: upHeaders,
            redirect: 'follow',
            signal: request.signal
          });
          const outHeaders = {
            'Content-Type': upRes.headers.get('content-type') || plan.contentType || 'video/webm',
            'Accept-Ranges': upRes.headers.get('accept-ranges') || 'bytes',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges'
          };
          const cl = upRes.headers.get('content-length');
          const cr = upRes.headers.get('content-range');
          if (cl) outHeaders['Content-Length'] = cl;
          if (cr) outHeaders['Content-Range'] = cr;
          return new Response(request.method === 'HEAD' ? null : upRes.body, {
            status: upRes.status,
            headers: outHeaders
          });
        }

        const { resolveFfmpegCommand } = require('./library-manager');
        const ffmpegBin = findExecutable(['ffmpeg']) || resolveFfmpegCommand();
        const reconnectArgs = ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5'];
        const syncInputArgs = ['-fflags', '+genpts+discardcorrupt'];
        const syncOutArgs = ['-avoid_negative_ts', 'make_zero'];
        const headerLines = Object.entries(plan.headers || {})
          .filter(([k, v]) => k && v && !/^host|accept-encoding|connection$/i.test(k))
          .map(([k, v]) => `${k}: ${v}`)
          .join('\r\n');
        const headerArgs = headerLines ? ['-headers', `${headerLines}\r\n`] : [];
        const seekArgs = startSec > 0.05 ? ['-ss', startSec.toFixed(2)] : [];
        let args = [];

        if (plan.mode === 'ffmpeg-audio') {
          const srcUrl = plan.audioUrl || plan.videoUrl;
          args = [
            '-hide_banner', '-loglevel', 'error',
            ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs,
            '-i', srcUrl,
            '-vn',
            '-c:a', 'libopus', '-b:a', '192k',
            ...syncOutArgs,
            '-f', 'webm', '-cluster_time_limit', '1000',
            'pipe:1'
          ];
        } else if (plan.mode === 'ffmpeg-remux-webm' && plan.videoUrl && plan.audioUrl) {
          args = [
            '-hide_banner', '-loglevel', 'error',
            ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.videoUrl,
            ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.audioUrl,
            '-map', '0:v:0', '-map', '1:a:0',
            '-c:v', 'copy', '-c:a', 'copy',
            ...syncOutArgs,
            '-f', 'webm', '-cluster_time_limit', '1000', '-cluster_size_limit', '2097152',
            'pipe:1'
          ];
        } else if (plan.mode === 'ffmpeg-remux-video-transcode-audio' && plan.videoUrl && plan.audioUrl) {
          args = [
            '-hide_banner', '-loglevel', 'error',
            ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.videoUrl,
            ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.audioUrl,
            '-map', '0:v:0', '-map', '1:a:0',
            '-c:v', 'copy',
            '-c:a', 'libopus', '-b:a', '192k',
            ...syncOutArgs,
            '-f', 'webm', '-cluster_time_limit', '1000', '-cluster_size_limit', '2097152',
            'pipe:1'
          ];
        } else {
          const scaleExpr = lowSpec ? "scale='min(854,iw)':-2" : "scale='min(1280,iw)':-2";
          const vBitrate = lowSpec ? '1200k' : '2500k';
          const inputArgs = (plan.videoUrl && plan.audioUrl)
            ? [
                ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.videoUrl,
                ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.audioUrl,
                '-map', '0:v:0', '-map', '1:a:0'
              ]
            : [
                ...syncInputArgs, ...reconnectArgs, ...headerArgs, ...seekArgs, '-i', plan.videoUrl || plan.audioUrl,
                '-map', '0:v:0?', '-map', '0:a:0?'
              ];
          args = [
            '-hide_banner', '-loglevel', 'error',
            ...inputArgs,
            '-vf', scaleExpr,
            '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '6',
            '-crf', lowSpec ? '32' : '28', '-b:v', vBitrate,
            '-c:a', 'libopus', '-b:a', '192k',
            ...syncOutArgs,
            '-f', 'webm', '-cluster_time_limit', '1000', '-cluster_size_limit', '2097152',
            'pipe:1'
          ];
        }

        const proc = spawn(ffmpegBin, args, {
          stdio: ['ignore', 'pipe', 'ignore'],
          windowsHide: true
        });
        activeVideoTranscodes.add(proc);
        const cleanupProc = () => {
          activeVideoTranscodes.delete(proc);
          try { if (!proc.killed) proc.kill('SIGKILL'); } catch {}
        };
        proc.once('close', () => activeVideoTranscodes.delete(proc));
        proc.once('error', cleanupProc);
        if (request.signal) {
          request.signal.addEventListener('abort', cleanupProc, { once: true });
        }
        const webStream = Readable.toWeb(proc.stdout);
        return new Response(webStream, {
          status: 200,
          headers: {
            'Content-Type': plan.mode === 'ffmpeg-audio' ? 'audio/webm' : 'video/webm',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*'
          }
        });
      }

      // Live ffmpeg WebM (VP8 + Opus) fallback transcode stream for codecs Electron cannot decode natively (e.g. H.264/HEVC/MKV/AC-3)
      if (parsed.hostname === 'video-transcode') {
        const srcPath = localTrackMap.get(id) || null;
        if (!srcPath || !fs.existsSync(srcPath)) {
          return new Response('Not found', { status: 404 });
        }
        const startSec = Math.max(0, Number(parsed.searchParams.get('t')) || 0);
        const lowSpec = parsed.searchParams.get('low') === '1';
        const { resolveFfmpegCommand } = require('./library-manager');
        const ffmpegBin = findExecutable(['ffmpeg']) || resolveFfmpegCommand();
        const scaleExpr = lowSpec ? "scale='min(854,iw)':-2" : "scale='min(1280,iw)':-2";
        const vBitrate = lowSpec ? '1200k' : '2500k';
        const args = [
          '-hide_banner',
          '-loglevel', 'error',
          ...(startSec > 0.05 ? ['-ss', startSec.toFixed(2)] : []),
          '-i', srcPath,
          '-map', '0:v:0?',
          '-map', '0:a:0?',
          '-vf', scaleExpr,
          '-c:v', 'libvpx',
          '-deadline', 'realtime',
          '-cpu-used', '6',
          '-crf', lowSpec ? '32' : '28',
          '-b:v', vBitrate,
          '-c:a', 'libopus',
          '-b:a', '192k',
          '-f', 'webm',
          '-cluster_time_limit', '1000',
          '-cluster_size_limit', '2097152',
          'pipe:1'
        ];
        const proc = spawn(ffmpegBin, args, {
          stdio: ['ignore', 'pipe', 'ignore'],
          windowsHide: true
        });
        activeVideoTranscodes.add(proc);
        const cleanupProc = () => {
          activeVideoTranscodes.delete(proc);
          try { if (!proc.killed) proc.kill('SIGKILL'); } catch {}
        };
        proc.once('close', () => activeVideoTranscodes.delete(proc));
        proc.once('error', cleanupProc);
        if (request.signal) {
          request.signal.addEventListener('abort', cleanupProc, { once: true });
        }
        const webStream = Readable.toWeb(proc.stdout);
        return new Response(webStream, {
          status: 200,
          headers: {
            'Content-Type': 'video/webm',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*'
          }
        });
      }

      let filePath = null;
      if (parsed.hostname === 'track') {
        filePath = localTrackMap.get(id) || null;
      } else if (parsed.hostname === 'art') {
        filePath = localArtMap.get(id) || null;
        if (!filePath || !fs.existsSync(filePath)) {
          const artDir = path.join(USER_DATA_DIR, 'cover-cache');
          for (const ext of ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']) {
            const cand = path.join(artDir, `${id}${ext}`);
            if (fs.existsSync(cand)) {
              filePath = cand;
              localArtMap.set(id, cand);
              artPathToId.set(normalizePathKey(cand), id);
              break;
            }
          }
        }
      } else if (parsed.hostname === 'track-art') {
        const audioPath = localTrackMap.get(id) || null;
        if (audioPath && fs.existsSync(audioPath)) {
          filePath = await resolveTrackArtOnDemand(audioPath);
        }
      }
      if (!filePath || !fs.existsSync(filePath)) {
        if (parsed.hostname === 'art' || parsed.hostname === 'track-art') {
          return new Response(null, {
            status: 204,
            headers: { 'Access-Control-Allow-Origin': '*' }
          });
        }
        return new Response('Not found', { status: 404 });
      }

      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_MAP[ext] || (ext === '.gif' ? 'image/gif' : ext === '.bmp' ? 'image/bmp' : 'application/octet-stream');
      const baseHeaders = {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges'
      };

      if (fileSize === 0) {
        return new Response(null, { status: 200, headers: { ...baseHeaders, 'Content-Length': '0' } });
      }

      const rangeHeader = request.headers.get('range');
      let start = 0;
      let end = fileSize - 1;
      let status = 200;

      if (rangeHeader) {
        const m = rangeHeader.match(/bytes=(\d*)-(\d*)/i);
        if (m) {
          if (m[1] === '' && m[2] !== '') {
            // Suffix range: bytes=-N
            const suffix = parseInt(m[2], 10);
            start = Math.max(0, fileSize - suffix);
            end = fileSize - 1;
          } else {
            start = m[1] !== '' ? parseInt(m[1], 10) : 0;
            end = m[2] !== '' ? parseInt(m[2], 10) : fileSize - 1;
          }
          if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= fileSize || start > end) {
            return new Response(null, {
              status: 416,
              headers: { ...baseHeaders, 'Content-Range': `bytes */${fileSize}` }
            });
          }
          end = Math.min(end, fileSize - 1);
          status = 206;
          baseHeaders['Content-Range'] = `bytes ${start}-${end}/${fileSize}`;
        }
      }

      const contentLength = end - start + 1;
      baseHeaders['Content-Length'] = String(contentLength);

      if (request.method === 'HEAD') {
        return new Response(null, { status, headers: baseHeaders });
      }

      const nodeStream = fs.createReadStream(filePath, { start, end });
      const streamKey = normalizePathKey(filePath);
      let streamSet = activeLocalStreams.get(streamKey);
      if (!streamSet) {
        streamSet = new Set();
        activeLocalStreams.set(streamKey, streamSet);
      }
      streamSet.add(nodeStream);
      const cleanupStream = () => {
        const s = activeLocalStreams.get(streamKey);
        if (s) {
          s.delete(nodeStream);
          if (s.size === 0) activeLocalStreams.delete(streamKey);
        }
      };
      nodeStream.once('close', cleanupStream);
      nodeStream.on('error', cleanupStream);
      if (request.signal) {
        request.signal.addEventListener('abort', () => {
          nodeStream.destroy();
        }, { once: true });
      }
      const webStream = Readable.toWeb(nodeStream);
      return new Response(webStream, { status, headers: baseHeaders });
    } catch (err) {
      console.error('[bc-local] error:', err);
      return new Response('Internal error', { status: 500 });
    }
  };

  // Register on both defaultSession and persist:bandcamp so Studio Deck (on PARTITION)
  // can stream local FLAC/MP3/video files and cover art cleanly.
  protocol.handle('bc-local', localProtocolHandler);
  session.fromPartition(PARTITION).protocol.handle('bc-local', localProtocolHandler);
}

const activeLocalStreams = new Map();

function releaseLocalFileHandles(filePath) {
  if (!filePath || typeof filePath !== 'string') return;
  const key = normalizePathKey(filePath);
  const streams = activeLocalStreams.get(key);
  if (!streams) return;
  activeLocalStreams.delete(key);
  for (const st of streams) {
    try { st.destroy(); } catch {}
  }
}

function getOrCreateLocalTrackId(absPath) {
  const key = normalizePathKey(absPath);
  const existing = localPathToId.get(key);
  if (existing) return existing;
  const id = crypto.createHash('sha1').update(absPath).digest('hex').slice(0, 16);
  localTrackMap.set(id, absPath);
  localPathToId.set(key, id);
  return id;
}

const ART_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif']);
const ART_SUBDIR_NAMES = new Set(['artwork', 'art', 'covers', 'cover', 'scans', 'images', 'img', 'booklet']);
const ART_EXACT_NAMES = new Set([
  'cover', 'folder', 'front', 'album', 'albumart', 'albumartsmall',
  'artwork', 'thumb', 'jacket', 'cover_front', 'front_cover'
]);
const dirArtCache = new Map();

function scoreArtCandidate(fileName, sizeBytes) {
  const base = path.basename(fileName, path.extname(fileName)).toLowerCase().trim();
  const clean = base.replace(/[\s._-]+/g, '');
  let score = 400; // non-standard image in folder (e.g. "Artist - Album.jpg")

  if (ART_EXACT_NAMES.has(base) || ART_EXACT_NAMES.has(clean)) {
    score = 1000;
  } else if (/(^|[\s._-])(front|cover|folder|albumart|artwork|jacket)([\s._-]|$)/.test(base)) {
    score = 750;
  } else if (/front|cover|folder|album/.test(base)) {
    score = 600;
  }

  if (/(back|tray|inlay|spine|obi|matrix|booklet|insert|inner|lyric|disc|disk|\bcd\s*\d*\b)/.test(base)) {
    score -= 350;
  }

  // Prefer higher-res images on ties, ignore tiny corrupt/icon files
  if (sizeBytes < 1024) score -= 500;
  else score += Math.min(80, Math.floor(Math.log10(sizeBytes) * 12));

  return score;
}

function findBestImageInDir(dirPath) {
  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return null;
  }
  let best = null;
  for (const ent of entries) {
    if (ent.name.startsWith('.') || !ent.isFile()) continue;
    const ext = path.extname(ent.name).toLowerCase();
    if (!ART_IMAGE_EXTS.has(ext)) continue;
    const full = path.join(dirPath, ent.name);
    let size = 0;
    try { size = fs.statSync(full).size; } catch { continue; }
    const score = scoreArtCandidate(ent.name, size);
    if (!best || score > best.score || (score === best.score && size > best.size)) {
      best = { full, score, size };
    }
  }
  return best;
}

function registerArtFile(filePath) {
  const resolved = path.resolve(filePath);
  const key = normalizePathKey(resolved);
  let id = artPathToId.get(key);
  if (!id) {
    id = crypto.createHash('sha1').update(resolved).digest('hex').slice(0, 16);
    localArtMap.set(id, resolved);
    artPathToId.set(key, id);
  }
  return `bc-local://art/${id}`;
}

function getOrCreateArtUrlForDir(dirPath) {
  if (!dirPath) return '';
  const resolvedDir = path.resolve(dirPath);
  const cacheKey = normalizePathKey(resolvedDir);
  const cached = dirArtCache.get(cacheKey);
  if (cached && (!cached.filePath || fs.existsSync(cached.filePath))) {
    return cached.url;
  }

  // 1. Check track's own folder (standard + non-standard names, case-insensitive)
  let best = findBestImageInDir(resolvedDir);

  // 2. Fallback: common artwork subfolders (Artwork/, Art/, Covers/, Scans/, etc.)
  if (!best) {
    try {
      const entries = fs.readdirSync(resolvedDir, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        if (!ART_SUBDIR_NAMES.has(ent.name.toLowerCase())) continue;
        const subBest = findBestImageInDir(path.join(resolvedDir, ent.name));
        if (subBest && (!best || subBest.score > best.score)) best = subBest;
      }
    } catch {}
  }

  // 3. Fallback: parent folder for multi-disc layouts (CD1, Disc 1, Disk 2, etc.)
  if (!best) {
    const leaf = path.basename(resolvedDir).toLowerCase();
    if (/^(cd|disc|disk|part|side)[\s._-]*\d+/.test(leaf)) {
      best = findBestImageInDir(path.dirname(resolvedDir));
    }
  }

  if (best) {
    const url = registerArtFile(best.full);
    dirArtCache.set(cacheKey, { url, filePath: best.full });
    return url;
  }

  dirArtCache.set(cacheKey, { url: '', filePath: '' });
  return '';
}

// -----------------------------------------------------------------------------
// Embedded Audio Tag Reader (ID3v2, FLAC Vorbis Comments + PICTURE, Ogg Vorbis/Opus)
// -----------------------------------------------------------------------------
function synchsafeToInt(b0, b1, b2, b3) {
  return ((b0 & 0x7f) << 21) | ((b1 & 0x7f) << 14) | ((b2 & 0x7f) << 7) | (b3 & 0x7f);
}

function decodeId3Text(buf, encoding) {
  if (!buf || !buf.length) return '';
  if (encoding === 0) {
    return buf.toString('latin1').replace(/\0+$/g, '').trim();
  }
  if (encoding === 1) {
    // UTF-16 with BOM
    if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
      return buf.slice(2).toString('utf16le').replace(/\0+$/g, '').trim();
    }
    if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
      const swapped = Buffer.allocUnsafe(buf.length - 2);
      for (let i = 2; i + 1 < buf.length; i += 2) {
        swapped[i - 2] = buf[i + 1];
        swapped[i - 1] = buf[i];
      }
      return swapped.toString('utf16le').replace(/\0+$/g, '').trim();
    }
    return buf.toString('utf16le').replace(/\0+$/g, '').trim();
  }
  if (encoding === 2) {
    // UTF-16BE without BOM
    const swapped = Buffer.allocUnsafe(buf.length - (buf.length % 2));
    for (let i = 0; i + 1 < buf.length; i += 2) {
      swapped[i] = buf[i + 1];
      swapped[i + 1] = buf[i];
    }
    return swapped.toString('utf16le').replace(/\0+$/g, '').trim();
  }
  return buf.toString('utf8').replace(/\0+$/g, '').trim();
}

function saveEmbeddedArtBuffer(absAudioPath, mime, imgBuf) {
  if (!imgBuf || !imgBuf.length || imgBuf.length > 12 * 1024 * 1024) return '';
  let ext = '.jpg';
  if (imgBuf.length >= 4 && imgBuf[0] === 0x89 && imgBuf[1] === 0x50 && imgBuf[2] === 0x4E && imgBuf[3] === 0x47) ext = '.png';
  else if (imgBuf.length >= 12 && imgBuf.toString('ascii', 0, 4) === 'RIFF' && imgBuf.toString('ascii', 8, 12) === 'WEBP') ext = '.webp';
  else if (imgBuf.length >= 4 && imgBuf.toString('ascii', 0, 4) === 'GIF8') ext = '.gif';
  else if (imgBuf.length >= 2 && imgBuf[0] === 0x42 && imgBuf[1] === 0x4D) ext = '.bmp';
  else if (/png/i.test(mime || '')) ext = '.png';
  else if (/webp/i.test(mime || '')) ext = '.webp';
  else if (/gif/i.test(mime || '')) ext = '.gif';
  else if (/bmp/i.test(mime || '')) ext = '.bmp';
  const hash = crypto.createHash('sha1').update(absAudioPath).update(':cover').digest('hex').slice(0, 16);
  const artDir = path.join(USER_DATA_DIR, 'cover-cache');
  const outPath = path.join(artDir, `${hash}${ext}`);
  try {
    if (!fs.existsSync(outPath)) {
      fs.mkdirSync(artDir, { recursive: true });
      fs.writeFileSync(outPath, imgBuf);
    }
    const resolved = path.resolve(outPath);
    localArtMap.set(hash, resolved);
    artPathToId.set(normalizePathKey(resolved), hash);
    return `bc-local://art/${hash}`;
  } catch {
    return '';
  }
}

const ID3V1_GENRES = [
  'Blues','Classic Rock','Country','Dance','Disco','Funk','Grunge','Hip-Hop','Jazz','Metal',
  'New Age','Oldies','Other','Pop','R&B','Rap','Reggae','Rock','Techno','Industrial',
  'Alternative','Ska','Death Metal','Pranks','Soundtrack','Euro-Techno','Ambient','Trip-Hop',
  'Vocal','Jazz+Funk','Fusion','Trance','Classical','Instrumental','Acid','House','Game',
  'Sound Clip','Gospel','Noise','AlternRock','Bass','Soul','Punk','Space','Meditative',
  'Instrumental Pop','Instrumental Rock','Ethnic','Gothic','Darkwave','Techno-Industrial',
  'Electronic','Pop-Folk','Eurodance','Dream','Southern Rock','Comedy','Cult','Gangsta',
  'Top 40','Christian Rap','Pop/Funk','Jungle','Native American','Cabaret','New Wave',
  'Psychadelic','Rave','Showtunes','Trailer','Lo-Fi','Tribal','Acid Punk','Acid Jazz',
  'Polka','Retro','Musical','Rock & Roll','Hard Rock'
];
function normalizeGenreTag(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  const m = txt.match(/^\(?(\d{1,3})\)?$/);
  if (m) {
    const idx = Number(m[1]);
    if (ID3V1_GENRES[idx]) return ID3V1_GENRES[idx];
  }
  return txt.replace(/^\(\d+\)\s*/, '').trim();
}

function parseId3v2Tags(absPath) {
  const result = { title: '', artist: '', album: '', genre: '', trackNum: 0, duration: 0, artUrl: '' };
  let fd = null;
  try {
    fd = fs.openSync(absPath, 'r');
    const hdr = Buffer.alloc(10);
    if (fs.readSync(fd, hdr, 0, 10, 0) < 10) return result;
    if (hdr.toString('ascii', 0, 3) !== 'ID3') return result;

    const major = hdr[3];
    const flags = hdr[5];
    const tagSize = synchsafeToInt(hdr[6], hdr[7], hdr[8], hdr[9]);
    const readLen = Math.min(tagSize, 6 * 1024 * 1024);
    const body = Buffer.alloc(readLen);
    const bytesRead = fs.readSync(fd, body, 0, readLen, 10);
    if (bytesRead <= 0) return result;

    let pos = 0;
    if (flags & 0x40) {
      // Skip extended header
      if (major === 3 && pos + 4 <= bytesRead) {
        const extSize = body.readUInt32BE(pos);
        pos += 4 + extSize;
      } else if (major === 4 && pos + 4 <= bytesRead) {
        const extSize = synchsafeToInt(body[pos], body[pos + 1], body[pos + 2], body[pos + 3]);
        pos += extSize;
      }
    }

    let bestArt = null; // { rank, mime, data }
    while (pos + 10 <= bytesRead) {
      let frameId = '';
      let frameSize = 0;
      let frameFlags = 0;
      let hdrLen = 10;

      if (major === 2) {
        if (pos + 6 > bytesRead) break;
        frameId = body.toString('ascii', pos, pos + 3);
        frameSize = (body[pos + 3] << 16) | (body[pos + 4] << 8) | body[pos + 5];
        hdrLen = 6;
      } else {
        frameId = body.toString('ascii', pos, pos + 4);
        frameFlags = body.readUInt16BE(pos + 8);
        frameSize = major === 4
          ? synchsafeToInt(body[pos + 4], body[pos + 5], body[pos + 6], body[pos + 7])
          : body.readUInt32BE(pos + 4);
      }

      if (!/^[A-Z0-9]{3,4}$/.test(frameId) || frameSize <= 0 || pos + hdrLen + frameSize > bytesRead) break;
      const payload = body.slice(pos + hdrLen, pos + hdrLen + frameSize);
      pos += hdrLen + frameSize;

      // Skip compressed/encrypted frames for safety
      if (major >= 3 && (frameFlags & 0x000c)) continue;

      if (frameId === 'TIT2' || frameId === 'TT2') {
        result.title = decodeId3Text(payload.slice(1), payload[0]);
      } else if (frameId === 'TPE1' || frameId === 'TP1') {
        result.artist = decodeId3Text(payload.slice(1), payload[0]);
      } else if (frameId === 'TALB' || frameId === 'TAL') {
        result.album = decodeId3Text(payload.slice(1), payload[0]);
      } else if (frameId === 'TCON' && !result.genre) {
        result.genre = normalizeGenreTag(decodeId3Text(payload.slice(1), payload[0]));
      } else if (frameId === 'TRCK' || frameId === 'TRK') {
        const rawTrk = decodeId3Text(payload.slice(1), payload[0]);
        const n = parseInt(rawTrk.split('/')[0], 10);
        if (Number.isFinite(n) && n > 0) result.trackNum = n;
      } else if (frameId === 'TLEN') {
        const ms = parseInt(decodeId3Text(payload.slice(1), payload[0]), 10);
        if (Number.isFinite(ms) && ms > 0) result.duration = ms / 1000;
      } else if (frameId === 'APIC' || frameId === 'PIC') {
        const enc = payload[0];
        let p = 1;
        let mime = 'image/jpeg';
        if (frameId === 'PIC') {
          const fmt = payload.slice(p, p + 3).toString('ascii').toUpperCase();
          mime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
          p += 3;
        } else {
          const nul = payload.indexOf(0, p);
          if (nul === -1) continue;
          mime = payload.slice(p, nul).toString('ascii') || 'image/jpeg';
          p = nul + 1;
        }
        const picType = payload[p] ?? 0;
        p += 1;
        if (enc === 1 || enc === 2) {
          while (p + 1 < payload.length && !(payload[p] === 0 && payload[p + 1] === 0)) p += 2;
          p += 2;
        } else {
          const nul2 = payload.indexOf(0, p);
          p = nul2 === -1 ? payload.length : nul2 + 1;
        }
        if (p < payload.length) {
          const rank = picType === 3 ? 2 : (picType === 0 ? 1 : 0);
          if (!bestArt || rank > bestArt.rank) {
            bestArt = { rank, mime, data: payload.slice(p) };
          }
        }
      }
    }

    if (bestArt) {
      result.artUrl = saveEmbeddedArtBuffer(absPath, bestArt.mime, bestArt.data);
    }
  } catch {
    // ignore malformed ID3
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
  return result;
}

function parseFlacPictureBlock(buf, absPath) {
  if (buf.length < 32) return '';
  let off = 0;
  const picType = buf.readUInt32BE(off); off += 4;
  const mimeLen = buf.readUInt32BE(off); off += 4;
  if (off + mimeLen + 20 > buf.length) return '';
  const mime = buf.slice(off, off + mimeLen).toString('ascii') || 'image/jpeg';
  off += mimeLen;
  const descLen = buf.readUInt32BE(off); off += 4;
  off += descLen + 16; // width, height, depth, colors
  if (off + 4 > buf.length) return '';
  const dataLen = buf.readUInt32BE(off); off += 4;
  if (off + dataLen > buf.length) return '';
  // Accept any valid picture type (Front Cover, Other, Illustration, etc.)
  return saveEmbeddedArtBuffer(absPath, mime, buf.slice(off, off + dataLen));
}

function parseVorbisComments(buf, result, absPath) {
  if (buf.length < 8) return;
  let off = 0;
  const vendorLen = buf.readUInt32LE(off); off += 4;
  if (off + vendorLen + 4 > buf.length) return;
  off += vendorLen;
  const count = buf.readUInt32LE(off); off += 4;

  let bestArtUrl = result.artUrl || '';
  for (let i = 0; i < count && off + 4 <= buf.length; i++) {
    const len = buf.readUInt32LE(off); off += 4;
    if (off + len > buf.length) break;
    const entry = buf.slice(off, off + len).toString('utf8');
    off += len;
    const eq = entry.indexOf('=');
    if (eq === -1) continue;
    const key = entry.slice(0, eq).toUpperCase();
    const val = entry.slice(eq + 1).trim();
    if (!val) continue;
    if (key === 'TITLE' && !result.title) result.title = val;
    else if ((key === 'ARTIST' || key === 'ALBUMARTIST') && !result.artist) result.artist = val;
    else if (key === 'ALBUM' && !result.album) result.album = val;
    else if (key === 'GENRE' && !result.genre) result.genre = normalizeGenreTag(val);
    else if ((key === 'TRACKNUMBER' || key === 'TRACK') && !result.trackNum) {
      const n = parseInt(val.split('/')[0], 10);
      if (Number.isFinite(n) && n > 0) result.trackNum = n;
    } else if (key === 'METADATA_BLOCK_PICTURE' && !bestArtUrl) {
      try {
        const picBuf = Buffer.from(val, 'base64');
        const url = parseFlacPictureBlock(picBuf, absPath);
        if (url) bestArtUrl = url;
      } catch {}
    }
  }
  if (bestArtUrl) result.artUrl = bestArtUrl;
}

function parseFlacTags(absPath) {
  const result = { title: '', artist: '', album: '', trackNum: 0, duration: 0, artUrl: '' };
  let fd = null;
  try {
    fd = fs.openSync(absPath, 'r');
    const hdr = Buffer.alloc(4);
    if (fs.readSync(fd, hdr, 0, 4, 0) < 4 || hdr.toString('ascii') !== 'fLaC') return result;

    let pos = 4;
    while (true) {
      const bh = Buffer.alloc(4);
      if (fs.readSync(fd, bh, 0, 4, pos) < 4) break;
      const isLast = (bh[0] & 0x80) !== 0;
      const blockType = bh[0] & 0x7f;
      const blockLen = (bh[1] << 16) | (bh[2] << 8) | bh[3];
      pos += 4;

      if (blockType === 0 && blockLen >= 18) {
        // STREAMINFO
        const si = Buffer.alloc(18);
        if (fs.readSync(fd, si, 0, 18, pos) === 18) {
          const sampleRate = (si[10] << 12) | (si[11] << 4) | ((si[12] >> 4) & 0x0f);
          const totalSamplesHi = si[13] & 0x0f;
          const totalSamplesLo = si.readUInt32BE(14);
          const totalSamples = totalSamplesHi * 0x100000000 + totalSamplesLo;
          if (sampleRate > 0 && totalSamples > 0) {
            result.duration = totalSamples / sampleRate;
          }
        }
      } else if (blockType === 4 && blockLen > 0 && blockLen <= 4 * 1024 * 1024) {
        const vc = Buffer.alloc(blockLen);
        if (fs.readSync(fd, vc, 0, blockLen, pos) === blockLen) {
          parseVorbisComments(vc, result, absPath);
        }
      } else if (blockType === 6 && !result.artUrl && blockLen > 0 && blockLen <= 12 * 1024 * 1024) {
        const pic = Buffer.alloc(blockLen);
        if (fs.readSync(fd, pic, 0, blockLen, pos) === blockLen) {
          result.artUrl = parseFlacPictureBlock(pic, absPath);
        }
      }

      pos += blockLen;
      if (isLast) break;
    }
  } catch {
    // ignore malformed FLAC
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
  return result;
}

function parseOggVorbisTags(absPath) {
  const result = { title: '', artist: '', album: '', trackNum: 0, duration: 0, artUrl: '' };
  let fd = null;
  try {
    const stat = fs.statSync(absPath);
    const readSize = Math.min(stat.size, 256 * 1024);
    fd = fs.openSync(absPath, 'r');
    const buf = Buffer.alloc(readSize);
    const n = fs.readSync(fd, buf, 0, readSize, 0);
    if (n < 64) return result;

    // Locate Vorbis comment header packet ("\x03vorbis") inside initial pages
    const marker = Buffer.from('\x03vorbis', 'latin1');
    const idx = buf.indexOf(marker);
    if (idx !== -1 && idx + 7 < n) {
      parseVorbisComments(buf.slice(idx + 7, n), result, absPath);
    }
  } catch {
    // ignore
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
  return result;
}

function readEmbeddedAudioMetadata(absPath) {
  const ext = path.extname(absPath).toLowerCase();
  if (ext === '.flac') return parseFlacTags(absPath);
  if (ext === '.ogg' || ext === '.oga') return parseOggVorbisTags(absPath);
  if (ext === '.mp3' || ext === '.wav' || ext === '.aiff') return parseId3v2Tags(absPath);
  return { title: '', artist: '', album: '', genre: '', trackNum: 0, duration: 0, artUrl: '' };
}

function parseLocalFilenameMetadata(absPath, overrideTitle, overrideDuration) {
  const ext = path.extname(absPath).toLowerCase();
  const format = ext.replace(/^\./, '').toUpperCase() || 'AUDIO';
  const baseName = path.basename(absPath, ext).replace(/_/g, ' ').trim();
  const parentDir = path.dirname(absPath);
  const albumFolder = path.basename(parentDir);
  const grandParentFolder = path.basename(path.dirname(parentDir));

  let trackNum = 1;
  let artist = '';
  let title = baseName;

  const numLead = baseName.match(/^(\d{1,3})\s*[-.)_]+\s*(.+)$/);
  if (numLead) {
    trackNum = parseInt(numLead[1], 10) || 1;
    title = numLead[2].trim();
  }

  const dashParts = title.split(/\s+-\s+/);
  if (dashParts.length >= 2) {
    artist = dashParts[0].trim();
    title = dashParts.slice(1).join(' - ').trim();
  }

  if (!artist) {
    artist = (grandParentFolder && !/^(Music|Audio|Downloads|home|mnt|media|Users)$/i.test(grandParentFolder))
      ? grandParentFolder
      : albumFolder || 'Local Artist';
  }

  const tags = readEmbeddedAudioMetadata(absPath);
  const siblingArt = getOrCreateArtUrlForDir(parentDir);

  return {
    title: overrideTitle || tags.title || title || baseName,
    artist: tags.artist || artist,
    albumTitle: tags.album || albumFolder || 'Local Files',
    trackNum: tags.trackNum || trackNum,
    duration: (Number.isFinite(overrideDuration) && overrideDuration > 0)
      ? overrideDuration
      : (tags.duration || 0),
    format,
    genre: tags.genre || '',
    artUrl: tags.artUrl || siblingArt
  };
}

function buildLocalTracksFromPaths(rawPaths, overrideMap = new Map()) {
  const tracks = [];
  let dirty = false;

  const addOne = (candidate) => {
    if (!candidate || typeof candidate !== 'string') return;
    let resolved;
    try {
      resolved = path.resolve(candidate);
      if (!fs.existsSync(resolved)) return;
      const st = fs.statSync(resolved);
      if (st.isDirectory()) {
        const entries = fs.readdirSync(resolved).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        for (const entry of entries) {
          if (entry.startsWith('.') || entry === '__MACOSX') continue;
          addOne(path.join(resolved, entry));
        }
        return;
      }
      if (path.basename(resolved).startsWith('._')) return;
      const ext = path.extname(resolved).toLowerCase();
      if (!AUDIO_EXTENSIONS.has(ext)) return;
    } catch {
      return;
    }

    const id = getOrCreateLocalTrackId(resolved);
    const metaOverride = overrideMap.get(normalizePathKey(resolved)) || overrideMap.get(resolved) || {};
    const meta = parseLocalFilenameMetadata(resolved, metaOverride.title, metaOverride.duration);
    dirty = true;

    const isVideo = isVideoPath(resolved);
    tracks.push({
      id: `local-${id}`,
      trackId: null,
      bandId: null,
      tralbumId: null,
      tralbumType: 't',
      trackNum: meta.trackNum,
      title: meta.title,
      artist: meta.artist,
      albumTitle: meta.albumTitle,
      artUrl: meta.artUrl,
      streamUrl: `bc-local://track/${id}`,
      duration: meta.duration,
      pageUrl: '',
      releaseUrl: '',
      isLocal: true,
      isVideo,
      mediaType: isVideo ? 'video' : 'audio',
      localPath: resolved,
      format: meta.format
    });
  };

  for (const p of rawPaths) addOne(p);
  if (dirty) saveLocalFileMaps();
  return tracks;
}

function parseM3uPlaylist(m3uPath) {
  const baseDir = path.dirname(path.resolve(m3uPath));
  const rawBuf = fs.readFileSync(m3uPath);
  let raw = '';
  if (rawBuf.length >= 2 && rawBuf[0] === 0xff && rawBuf[1] === 0xfe) {
    raw = rawBuf.subarray(2).toString('utf16le');
  } else {
    raw = rawBuf.toString('utf8').replace(/^\uFEFF/, '');
  }
  const lines = raw.split(/\r?\n/);
  const localPaths = [];
  const overrides = new Map();
  const remoteTracks = [];
  let pendingMeta = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF:')) {
      const m = line.match(/^#EXTINF:\s*(-?\d+(?:\.\d+)?)\s*,(.*)$/);
      if (m) {
        const dur = Math.max(0, parseFloat(m[1]) || 0);
        const label = m[2].trim();
        pendingMeta = { duration: dur, title: label };
      }
      continue;
    }
    if (line.startsWith('#')) continue;

    if (/^https?:\/\//i.test(line)) {
      let title = pendingMeta?.title || path.basename(line.split('?')[0]) || 'Stream';
      let artist = 'Stream';
      const parts = title.split(/\s+-\s+/);
      if (parts.length >= 2) {
        artist = parts[0].trim();
        title = parts.slice(1).join(' - ').trim();
      }
      remoteTracks.push({
        id: `m3u-${crypto.createHash('sha1').update(line).digest('hex').slice(0, 12)}`,
        trackId: null,
        bandId: null,
        tralbumId: null,
        tralbumType: 't',
        trackNum: remoteTracks.length + 1,
        title,
        artist,
        albumTitle: path.basename(m3uPath, path.extname(m3uPath)),
        artUrl: '',
        streamUrl: line,
        duration: pendingMeta?.duration || 0,
        pageUrl: isBandcampUrl(line) ? line : '',
        releaseUrl: isBandcampUrl(line) ? line : '',
        isLocal: false,
        format: 'STREAM'
      });
      pendingMeta = null;
      continue;
    }

    let candidate = line;
    if (/^file:\/\//i.test(candidate)) {
      try {
        const { fileURLToPath } = require('node:url');
        candidate = fileURLToPath(candidate);
      } catch {
        try {
          candidate = decodeURIComponent(new URL(candidate).pathname).replace(/^\/([A-Za-z]:)/, '$1');
        } catch {
          candidate = candidate.replace(/^file:\/\/\/([A-Za-z]:)/i, '$1').replace(/^file:\/\//i, '');
        }
      }
    }
    const abs = path.isAbsolute(candidate) ? path.resolve(candidate) : path.resolve(baseDir, candidate);
    if (pendingMeta) {
      overrides.set(normalizePathKey(abs), pendingMeta);
      pendingMeta = null;
    }
    localPaths.push(abs);
  }

  return [...buildLocalTracksFromPaths(localPaths, overrides), ...remoteTracks];
}

// -----------------------------------------------------------------------------
// Bandcamp helpers (play-count beacon + expired stream token refresh)
// -----------------------------------------------------------------------------
function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));
}

async function pingBandcampPlayStat(track) {
  if (!track || !track.trackId || track.isLocal) return;
  try {
    const origin = track.releaseUrl && isBandcampUrl(track.releaseUrl)
      ? new URL(track.releaseUrl).origin
      : 'https://bandcamp.com';
    const params = new URLSearchParams({
      track_id: String(track.trackId),
      ...(track.bandId ? { band_id: String(track.bandId) } : {}),
      ...(track.tralbumId ? { tralbum_id: String(track.tralbumId) } : {}),
      tralbum_type: track.tralbumType || 't'
    });
    const ses = session.fromPartition(PARTITION);
    await ses.fetch(`${origin}/statdownload/track?${params.toString()}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: params.toString()
    });
  } catch {
    // non-fatal
  }
}

async function refreshBandcampStreams(releaseUrl) {
  if (!releaseUrl || !isBandcampUrl(releaseUrl)) return { ok: false, tracks: [] };
  try {
    const ses = session.fromPartition(PARTITION);
    const res = await ses.fetch(releaseUrl);
    if (!res.ok) return { ok: false, tracks: [] };
    const html = await res.text();
    const match = html.match(/data-tralbum="([^"]+)"/i) || html.match(/data-tralbum='([^']+)'/i);
    if (!match) return { ok: false, tracks: [] };
    const tralbum = JSON.parse(decodeHtmlEntities(match[1]));
    const fresh = (tralbum.trackinfo || [])
      .filter((t) => t && t.file && t.file['mp3-128'])
      .map((t, idx) => ({
        trackNum: t.track_num || idx + 1,
        streamUrl: t.file['mp3-128']
      }));
    return { ok: fresh.length > 0, tracks: fresh };
  } catch (err) {
    return { ok: false, reason: String(err), tracks: [] };
  }
}

// -----------------------------------------------------------------------------
// projectM & PipeWire detection and process management
// -----------------------------------------------------------------------------
function isExecutableFile(filePath) {
  try {
    if (!fs.statSync(filePath).isFile()) return false;
    if (process.platform !== 'win32') fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveMacAppBundleExecutable(bundlePath) {
  if (process.platform !== 'darwin' || !bundlePath || !bundlePath.toLowerCase().endsWith('.app')) return '';
  try {
    if (!fs.statSync(bundlePath).isDirectory()) return '';
    const plistPath = path.join(bundlePath, 'Contents', 'Info.plist');
    if (fs.existsSync(plistPath)) {
      const plist = fs.readFileSync(plistPath, 'utf8');
      const m = plist.match(/<key>CFBundleExecutable<\/key>\s*<string>([^<]+)<\/string>/);
      if (m && m[1]) {
        const execPath = path.join(bundlePath, 'Contents', 'MacOS', m[1].trim());
        if (isExecutableFile(execPath)) return execPath;
      }
    }
    const macOsDir = path.join(bundlePath, 'Contents', 'MacOS');
    if (fs.existsSync(macOsDir)) {
      for (const entry of fs.readdirSync(macOsDir)) {
        const cand = path.join(macOsDir, entry);
        if (isExecutableFile(cand)) return cand;
      }
    }
  } catch {}
  return '';
}

function findWinGetFfmpegDirs(localAppData) {
  const dirs = [];
  if (!localAppData) return dirs;
  const pkgsDir = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  try {
    if (!fs.existsSync(pkgsDir)) return dirs;
    for (const pkg of fs.readdirSync(pkgsDir, { withFileTypes: true })) {
      if (!pkg.isDirectory() || !/ffmpeg/i.test(pkg.name)) continue;
      const pkgPath = path.join(pkgsDir, pkg.name);
      const directBin = path.join(pkgPath, 'bin');
      if (isExecutableFile(path.join(directBin, 'ffmpeg.exe'))) {
        dirs.push(directBin);
        continue;
      }
      for (const sub of fs.readdirSync(pkgPath, { withFileTypes: true })) {
        if (!sub.isDirectory()) continue;
        const nestedBin = path.join(pkgPath, sub.name, 'bin');
        if (isExecutableFile(path.join(nestedBin, 'ffmpeg.exe'))) dirs.push(nestedBin);
      }
    }
  } catch {}
  return dirs;
}

function findExecutable(names) {
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const home = app.getPath('home');
  let extraDirs = [];
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const programFiles = process.env.ProgramFiles || process.env.PROGRAMFILES || 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || '';
    const programData = process.env.ProgramData || 'C:\\ProgramData';
    extraDirs = [
      ...(localAppData ? [path.join(localAppData, 'Microsoft', 'WinGet', 'Links')] : []),
      'C:\\ffmpeg\\bin',
      path.join(programFiles, 'ffmpeg', 'bin'),
      ...(programFilesX86 ? [path.join(programFilesX86, 'ffmpeg', 'bin')] : []),
      path.join(home, 'scoop', 'shims'),
      path.join(programData, 'chocolatey', 'bin'),
      ...(localAppData ? [path.join(localAppData, 'Programs', 'projectM')] : []),
      ...findWinGetFfmpegDirs(localAppData)
    ];
  } else if (process.platform === 'darwin') {
    extraDirs = ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin', '/usr/bin', path.join(home, '.local/bin')];
  } else {
    extraDirs = ['/usr/local/bin', '/usr/bin', path.join(home, '.local/bin')];
  }
  const allDirs = [...new Set([...pathDirs, ...extraDirs])];

  for (const name of names) {
    if (!name) continue;
    if (path.isAbsolute(name)) {
      if (isExecutableFile(name)) return name;
      if (process.platform === 'darwin') {
        const appExec = resolveMacAppBundleExecutable(name);
        if (appExec) return appExec;
      }
      if (process.platform === 'win32') {
        for (const ext of ['.exe', '.cmd', '.bat']) {
          if (isExecutableFile(name + ext)) return name + ext;
        }
      }
      continue;
    }
    const suffixes = process.platform === 'win32'
      ? (/\.(exe|cmd|bat|com)$/i.test(name) ? [''] : ['.exe', '.cmd', '.bat'])
      : [''];
    for (const dir of allDirs) {
      for (const ext of suffixes) {
        const candidate = path.join(dir, name + ext);
        if (isExecutableFile(candidate)) return candidate;
      }
    }
  }
  return '';
}

function findPresetDir() {
  const home = app.getPath('home');
  const candidates = [
    path.join(home, '.local/share/projectM/presets'),
    '/usr/local/share/projectM/presets',
    '/usr/share/projectM/presets',
    path.join(home, 'Music/projectM/presets'),
    path.join(home, '.projectM/presets')
  ];
  if (process.platform === 'win32') {
    if (process.env.APPDATA) candidates.unshift(path.join(process.env.APPDATA, 'projectM', 'presets'));
    if (process.env.LOCALAPPDATA) candidates.unshift(path.join(process.env.LOCALAPPDATA, 'projectM', 'presets'));
    const programFiles = process.env.ProgramFiles || process.env.PROGRAMFILES;
    if (programFiles) candidates.push(path.join(programFiles, 'projectM', 'presets'));
  } else if (process.platform === 'darwin') {
    candidates.unshift(
      path.join(home, 'Library', 'Application Support', 'projectM', 'presets'),
      '/opt/homebrew/share/projectM/presets'
    );
  }
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir;
    } catch {
      // ignore
    }
  }
  return '';
}

function findSteamProjectM() {
  const home = app.getPath('home');
  const steamRoots = [];
  if (process.platform === 'win32') {
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const pf = process.env.ProgramFiles || process.env.PROGRAMFILES || 'C:\\Program Files';
    const baseDirs = [path.join(pf86, 'Steam'), path.join(pf, 'Steam')];
    for (const base of baseDirs) {
      steamRoots.push(path.join(base, 'steamapps', 'common'));
      const vdfPath = path.join(base, 'steamapps', 'libraryfolders.vdf');
      try {
        if (fs.existsSync(vdfPath)) {
          const vdf = fs.readFileSync(vdfPath, 'utf8');
          for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) {
            const libRoot = m[1].replace(/\\\\/g, '\\');
            steamRoots.push(path.join(libRoot, 'steamapps', 'common'));
          }
        }
      } catch {}
    }
  } else {
    steamRoots.push(
      path.join(home, '.local/share/Steam/steamapps/common'),
      path.join(home, '.steam/steam/steamapps/common'),
      path.join(home, '.var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common')
    );
  }
  const binNames = process.platform === 'win32'
    ? ['projectMSDL.exe', 'projectM-SDL.exe', 'projectM.exe', path.join('bin', 'projectMSDL.exe')]
    : ['projectMSDL', 'projectM-SDL', 'projectM', 'bin/projectMSDL'];
  for (const root of [...new Set(steamRoots)]) {
    try {
      if (!fs.existsSync(root)) continue;
      const entries = fs.readdirSync(root);
      for (const name of entries) {
        if (!/^projectm/i.test(name)) continue;
        const dir = path.join(root, name);
        for (const binName of binNames) {
          const cand = path.join(dir, binName);
          if (isExecutableFile(cand)) return cand;
        }
      }
    } catch {
      // ignore
    }
  }
  return '';
}

function isFlatpakInstalled(appId) {
  const home = app.getPath('home');
  const dirs = [
    path.join(home, '.local/share/flatpak/app', appId),
    path.join('/var/lib/flatpak/app', appId)
  ];
  return dirs.some((d) => {
    try {
      return fs.existsSync(d);
    } catch {
      return false;
    }
  });
}

function detectProjectMTarget() {
  const home = app.getPath('home');

  // 0. Prefer OmniDeck's controlled native libprojectM 4.x host when built
  const controlledHost = findExecutable([
    path.join(home, '.local/bin/omnideck-projectm-host'),
    path.join(home, '.local/opt/projectm/bin/omnideck-projectm-host')
  ]);
  const isDefaultOrProjectMSDL = !settings.projectmBin || /(?:^|[\\/])(?:projectMSDL|omnideck-projectm-host)(?:\.exe)?$/i.test(settings.projectmBin);
  if (controlledHost && isDefaultOrProjectMSDL) {
    return {
      kind: 'binary',
      bin: controlledHost,
      label: controlledHost,
      source: '4.x Controlled Host',
      controlled: true
    };
  }

  // 1. User-configured binary or flatpak:<appId>
  if (settings.projectmBin) {
    if (settings.projectmBin.startsWith('flatpak:')) {
      const appId = settings.projectmBin.slice('flatpak:'.length).trim();
      if (appId && findExecutable(['flatpak']) && isFlatpakInstalled(appId)) {
        return { kind: 'flatpak', appId, bin: 'flatpak', label: `Flatpak (${appId})`, source: 'Flatpak', controlled: false };
      }
    } else {
      const custom = findExecutable([settings.projectmBin]);
      if (custom) {
        const isControlled = /(?:^|[\\/])omnideck-projectm-host(?:\.exe)?$/i.test(custom);
        const isBuild4 = custom.includes('.local/opt/projectm') || /(?:^|[\\/])projectMSDL(?:\.exe)?$/i.test(custom) || isControlled;
        return { kind: 'binary', bin: custom, label: custom, source: isControlled ? '4.x Controlled Host' : (isBuild4 ? '4.x Local' : 'Custom'), controlled: isControlled };
      }
    }
  }

  // 2. Local libprojectM 4.x build installed by install-projectm.sh
  const local4 = findExecutable([
    path.join(home, '.local/bin/projectMSDL'),
    path.join(home, '.local/opt/projectm/bin/projectMSDL'),
    path.join(home, '.local/opt/projectm/projectMSDL')
  ]);
  if (local4) {
    return { kind: 'binary', bin: local4, label: local4, source: '4.x Local' };
  }

  // 3. System PATH binaries (prefer 4.x frontends before 3.x pulseaudio)
  const sys4 = findExecutable(['projectMSDL', 'projectM-qt', 'frontend-qt', 'projectM-SDL', 'projectm-sdl', 'projectM-SDL2']);
  if (sys4) {
    return { kind: 'binary', bin: sys4, label: sys4, source: 'System' };
  }

  // 3b. macOS .app bundles in /Applications or ~/Applications
  if (process.platform === 'darwin') {
    const macApp = findExecutable([
      '/Applications/projectMSDL.app',
      '/Applications/projectM.app',
      path.join(home, 'Applications/projectMSDL.app'),
      path.join(home, 'Applications/projectM.app')
    ]);
    if (macApp) {
      return { kind: 'binary', bin: macApp, label: macApp, source: 'App Bundle' };
    }
  }

  // 4. Steam Linux projectM build (DRM-free frontend-sdl-cpp)
  const steamBin = findSteamProjectM();
  if (steamBin) {
    return { kind: 'binary', bin: steamBin, label: steamBin, source: 'Steam' };
  }

  // 5. Nobara/Fedora 3.x RPM package
  const sys3 = findExecutable(['projectM-pulseaudio', 'projectM-jack']);
  if (sys3) {
    return { kind: 'binary', bin: sys3, label: sys3, source: 'RPM (3.x)' };
  }

  // 6. Flathub Flatpak net.sourceforge.projectM
  if (findExecutable(['flatpak']) && isFlatpakInstalled('net.sourceforge.projectM')) {
    return {
      kind: 'flatpak',
      appId: 'net.sourceforge.projectM',
      bin: 'flatpak',
      label: 'Flatpak (net.sourceforge.projectM)',
      source: 'Flatpak'
    };
  }

  return null;
}

// --- Cross-Platform projectM Audio Loopback Watchdog ---
let projectmLoopback = {
  state: 'idle',
  target: '',
  actual: '',
  message: 'Idle',
  rebindCount: 0,
  lastCheckedAt: 0
};
let projectmWatchdogTimer = null;
let projectmStartupTimers = [];
let projectmWatchdogBusy = false;
let projectmWinDeviceSig = '';

function execFileAsync(bin, args = [], timeout = 2500) {
  return new Promise((resolve) => {
    const { execFile } = require('node:child_process');
    try {
      execFile(bin, args, { encoding: 'utf8', timeout, maxBuffer: 2 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
        if (err) return resolve({ ok: false, stdout: '', error: err.message });
        resolve({ ok: true, stdout: String(stdout || '') });
      });
    } catch (err) {
      resolve({ ok: false, stdout: '', error: String(err?.message || err) });
    }
  });
}

function stopProjectMWatchdog() {
  if (projectmWatchdogTimer) {
    clearInterval(projectmWatchdogTimer);
    projectmWatchdogTimer = null;
  }
  for (const t of projectmStartupTimers) clearTimeout(t);
  projectmStartupTimers = [];
  projectmWatchdogBusy = false;
  projectmWinDeviceSig = '';
  projectmLoopback = {
    state: 'idle',
    target: '',
    actual: '',
    message: 'Idle',
    rebindCount: 0,
    lastCheckedAt: 0
  };
}

function parsePactlBlocks(text, headerPrefix) {
  const blocks = [];
  let cur = null;
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    if (rawLine.startsWith(headerPrefix)) {
      if (cur) blocks.push(cur);
      const id = rawLine.slice(headerPrefix.length).trim().split(/\s+/)[0];
      cur = { id, props: {}, fields: {} };
      continue;
    }
    if (!cur) continue;
    const eqIdx = rawLine.indexOf('=');
    if (eqIdx > 0 && /^\s+[\w.-]+\s*=/.test(rawLine)) {
      const k = rawLine.slice(0, eqIdx).trim();
      const v = rawLine.slice(eqIdx + 1).trim().replace(/^"(.*)"$/, '$1');
      cur.props[k] = v;
    } else {
      const colIdx = rawLine.indexOf(':');
      if (colIdx > 0) {
        const k = rawLine.slice(0, colIdx).trim();
        const v = rawLine.slice(colIdx + 1).trim();
        cur.fields[k] = v;
      }
    }
  }
  if (cur) blocks.push(cur);
  return blocks;
}

async function resolveLinuxTargetMonitor() {
  const sinksRes = await execFileAsync('pactl', ['list', 'short', 'sinks']);
  if (!sinksRes.ok) return '';
  const sinkById = new Map();
  for (const line of sinksRes.stdout.split(/\r?\n/)) {
    const parts = line.trim().split(/\t+/);
    if (parts.length >= 2) sinkById.set(parts[0], parts[1]);
  }

  // Prefer the sink Studio Deck / Electron is actively playing audio to
  const inputsRes = await execFileAsync('pactl', ['list', 'sink-inputs']);
  if (inputsRes.ok) {
    const inputs = parsePactlBlocks(inputsRes.stdout, 'Sink Input #');
    const deckMatch = inputs.find((inp) => {
      const name = `${inp.props['application.name'] || ''} ${inp.props['application.process.binary'] || ''}`;
      return /bandcamp|electron|chromium/i.test(name) && sinkById.has(inp.fields['Sink']);
    });
    if (deckMatch) {
      const sinkName = sinkById.get(deckMatch.fields['Sink']);
      if (sinkName) return `${sinkName}.monitor`;
    }
  }

  const defRes = await execFileAsync('pactl', ['get-default-sink']);
  const defSink = defRes.ok ? defRes.stdout.trim() : '';
  return defSink ? `${defSink}.monitor` : '';
}

async function verifyLinuxProjectMLoopback() {
  const targetMonitor = await resolveLinuxTargetMonitor();
  if (!targetMonitor) {
    return { state: 'warn', target: '', actual: '', message: 'No active PipeWire/PulseAudio sink detected' };
  }

  const sourcesRes = await execFileAsync('pactl', ['list', 'short', 'sources']);
  if (!sourcesRes.ok) {
    return { state: 'warn', target: targetMonitor, actual: '', message: 'pactl unavailable' };
  }
  const sourceById = new Map();
  let targetSourceId = '';
  for (const line of sourcesRes.stdout.split(/\r?\n/)) {
    const parts = line.trim().split(/\t+/);
    if (parts.length >= 2) {
      sourceById.set(parts[0], parts[1]);
      if (parts[1] === targetMonitor) targetSourceId = parts[0];
    }
  }

  const soRes = await execFileAsync('pactl', ['list', 'source-outputs']);
  if (!soRes.ok) {
    return { state: 'warn', target: targetMonitor, actual: '', message: 'Could not inspect source-outputs' };
  }
  const outputs = parsePactlBlocks(soRes.stdout, 'Source Output #');
  const pmPid = projectmProc?.pid ? String(projectmProc.pid) : '';
  const pmStreams = outputs.filter((so) => {
    const pid = so.props['application.process.id'] || '';
    const appInfo = `${so.props['application.name'] || ''} ${so.props['application.process.binary'] || ''} ${so.props['media.name'] || ''}`;
    return (pmPid && pid === pmPid) || /projectm/i.test(appInfo);
  });

  if (!pmStreams.length) {
    return { state: 'warn', target: targetMonitor, actual: '', message: 'Waiting for projectM audio stream…' };
  }

  let rebound = false;
  let actualSource = '';
  for (const st of pmStreams) {
    const curSourceId = st.fields['Source'] || '';
    const curSourceName = sourceById.get(curSourceId) || curSourceId;
    actualSource = curSourceName;
    const isMatch = (targetSourceId && curSourceId === targetSourceId) || curSourceName === targetMonitor;
    if (!isMatch) {
      const mv = await execFileAsync('pactl', ['move-source-output', st.id, targetMonitor]);
      if (mv.ok) {
        rebound = true;
        actualSource = targetMonitor;
      } else {
        return {
          state: 'warn',
          target: targetMonitor,
          actual: curSourceName,
          message: `Drift detected (on ${curSourceName}); rebind failed`
        };
      }
    }
  }

  const shortName = targetMonitor.replace(/\.monitor$/, '').split('.').slice(-2).join('.');
  return {
    state: rebound ? 'rebound' : 'ok',
    target: targetMonitor,
    actual: actualSource || targetMonitor,
    message: rebound ? `Rebound → ${shortName}.monitor` : `Locked → ${shortName}.monitor`,
    rebound
  };
}

async function getWindowsAudioSignature() {
  const ps = "(Get-CimInstance Win32_SoundDevice | Where-Object { $_.Status -eq 'OK' } | Select-Object -ExpandProperty Name) -join '|'";
  const res = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], 3500);
  return res.ok ? res.stdout.trim() : '';
}

async function verifyWindowsProjectMLoopback(forceRestart = false) {
  const sig = await getWindowsAudioSignature();
  if (!sig) {
    return { state: 'ok', target: 'WASAPI Loopback', actual: 'Default', message: 'WASAPI loopback active' };
  }
  if (!projectmWinDeviceSig) {
    projectmWinDeviceSig = sig;
    return { state: 'ok', target: 'WASAPI Loopback', actual: sig.split('|')[0], message: 'WASAPI loopback ready' };
  }
  if (sig !== projectmWinDeviceSig || forceRestart) {
    projectmWinDeviceSig = sig;
    if (forceRestart && projectmProc && projectmProc.exitCode === null) {
      stopProjectM();
      setTimeout(() => { toggleProjectM(); }, 350);
      return { state: 'rebound', target: 'WASAPI Loopback', actual: sig.split('|')[0], message: 'Relaunched projectM for new output', rebound: true };
    }
    return { state: 'warn', target: 'WASAPI Loopback', actual: sig.split('|')[0], message: 'Windows audio devices changed — click Rebind' };
  }
  return { state: 'ok', target: 'WASAPI Loopback', actual: sig.split('|')[0], message: 'WASAPI loopback locked' };
}

async function verifyMacProjectMLoopback() {
  const sas = findExecutable(['SwitchAudioSource']);
  if (sas) {
    const curRes = await execFileAsync(sas, ['-c', '-t', 'input']);
    const allRes = await execFileAsync(sas, ['-a', '-t', 'input']);
    const cur = curRes.ok ? curRes.stdout.trim() : '';
    const devices = allRes.ok ? allRes.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [];
    const loopbackDev = devices.find((d) => /blackhole|loopback|soundflower|vb-cable/i.test(d));
    if (loopbackDev) {
      if (cur !== loopbackDev) {
        const sw = await execFileAsync(sas, ['-s', loopbackDev, '-t', 'input']);
        if (sw.ok) {
          return { state: 'rebound', target: loopbackDev, actual: loopbackDev, message: `Rebound → ${loopbackDev}`, rebound: true };
        }
      }
      return { state: 'ok', target: loopbackDev, actual: cur || loopbackDev, message: `Locked → ${loopbackDev}` };
    }
  }

  const sp = await execFileAsync('system_profiler', ['SPAudioDataType', '-json'], 4000);
  if (sp.ok) {
    try {
      const data = JSON.parse(sp.stdout || '{}');
      const items = (data.SPAudioDataType || []).flatMap((g) => g._items || []);
      const lb = items.find((d) => /blackhole|loopback|soundflower|vb-cable/i.test(String(d._name || '')));
      if (lb) {
        return { state: 'ok', target: lb._name, actual: lb._name, message: `Loopback present (${lb._name})` };
      }
    } catch { /* ignore */ }
  }
  return { state: 'warn', target: 'Virtual Loopback', actual: '', message: 'No BlackHole/Loopback device detected' };
}

async function verifyProjectMLoopback(forceRestart = false) {
  if (!projectmProc || projectmProc.exitCode !== null || projectmProc.killed) {
    return projectmLoopback;
  }
  if (projectmWatchdogBusy) return projectmLoopback;
  projectmWatchdogBusy = true;
  try {
    let res;
    if (process.platform === 'linux') {
      res = await verifyLinuxProjectMLoopback();
    } else if (process.platform === 'win32') {
      res = await verifyWindowsProjectMLoopback(forceRestart);
    } else if (process.platform === 'darwin') {
      res = await verifyMacProjectMLoopback();
    } else {
      res = { state: 'ok', target: 'Default', actual: 'Default', message: 'Active' };
    }

    const prevKey = `${projectmLoopback.state}|${projectmLoopback.message}`;
    projectmLoopback = {
      state: res.state || 'ok',
      target: res.target || '',
      actual: res.actual || '',
      message: res.message || 'Checked',
      rebindCount: projectmLoopback.rebindCount + (res.rebound ? 1 : 0),
      lastCheckedAt: Date.now()
    };
    const nextKey = `${projectmLoopback.state}|${projectmLoopback.message}`;
    if (res.rebound) {
      console.log(`[projectM Watchdog] ${projectmLoopback.message}`);
    }
    if (prevKey !== nextKey || forceRestart) {
      emitProjectMStatus();
    }
  } finally {
    projectmWatchdogBusy = false;
  }
  return projectmLoopback;
}

function startProjectMWatchdog() {
  stopProjectMWatchdog();
  projectmLoopback.state = 'checking';
  projectmLoopback.message = 'Verifying loopback…';
  emitProjectMStatus();

  // Verify shortly after launch (catches SDL/PipeWire init overrides)
  projectmStartupTimers.push(setTimeout(() => { verifyProjectMLoopback(false); }, 1500));
  projectmStartupTimers.push(setTimeout(() => { verifyProjectMLoopback(false); }, 4200));

  // Gentle periodic check while running
  const intervalMs = process.platform === 'linux' ? 12000 : 15000;
  projectmWatchdogTimer = setInterval(() => {
    verifyProjectMLoopback(false);
  }, intervalMs);
}

function getProjectMStatus() {
  const target = detectProjectMTarget();
  const running = Boolean(projectmProc && projectmProc.exitCode === null && !projectmProc.killed);
  return {
    running,
    controlled: Boolean(running ? projectmControlled : target?.controlled),
    liveState: running ? projectmLiveState : null,
    installing: Boolean(projectmInstalling),
    installMode: projectmInstallMode,
    binary: target ? target.label : '',
    source: target ? target.source : '',
    activeBinary: projectmBinaryInUse,
    presetDir: findPresetDir(),
    hasQpwgraph: Boolean(findExecutable(['qpwgraph'])),
    hasFlatpak: Boolean(findExecutable(['flatpak'])),
    hasDnf: Boolean(findExecutable(['dnf'])),
    loopback: { ...projectmLoopback }
  };
}

function sendProjectMCommand(payload) {
  if (!projectmProc || projectmProc.exitCode !== null || projectmProc.killed || !projectmControlled) {
    return { ok: false, error: 'Controlled projectM host is not running.' };
  }
  if (!projectmProc.stdin || !projectmProc.stdin.writable) {
    return { ok: false, error: 'projectM control pipe is closed.' };
  }
  try {
    projectmProc.stdin.write(`${JSON.stringify(payload || {})}\n`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

function listProjectMPresets(force = false) {
  const dir = findPresetDir();
  if (!dir || !fs.existsSync(dir)) return { ok: true, dir: dir || '', presets: [] };
  const now = Date.now();
  if (!force && projectmPresetCache.dir === dir && now - projectmPresetCache.scannedAt < 30000) {
    return { ok: true, dir, presets: projectmPresetCache.presets };
  }
  const presets = [];
  const walk = (cur) => {
    let entries = [];
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (ent.name.startsWith('.')) continue;
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        if (presets.length < 15000) walk(full);
      } else if (ent.isFile() && ent.name.toLowerCase().endsWith('.milk')) {
        const rel = path.relative(dir, full);
        presets.push({
          name: ent.name.slice(0, -5),
          rel,
          path: full
        });
      }
    }
  };
  walk(dir);
  presets.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  projectmPresetCache = { dir, presets, scannedAt: now };
  return { ok: true, dir, presets };
}

function emitProjectMStatus() {
  const status = getProjectMStatus();
  if (deckWindow && !deckWindow.isDestroyed()) {
    deckWindow.webContents.send('deck:projectm-changed', status);
  }
  updateTrayMenu();
  return status;
}

function stopProjectM() {
  if (projectmProc && projectmProc.exitCode === null && !projectmProc.killed) {
    try {
      if (projectmControlled && projectmProc.stdin && projectmProc.stdin.writable) {
        try { projectmProc.stdin.write('{"cmd":"quit"}\n'); } catch {}
      }
      if (projectmBinaryInUse.startsWith('flatpak:')) {
        const appId = projectmBinaryInUse.slice('flatpak:'.length);
        const flatpakBin = findExecutable(['flatpak']);
        if (flatpakBin && appId) spawn(flatpakBin, ['kill', appId], { stdio: 'ignore' });
      }
      projectmProc.kill('SIGTERM');
    } catch {
      // ignore
    }
  }
  projectmProc = null;
  projectmBinaryInUse = '';
  projectmControlled = false;
  projectmLiveState = null;
  stopProjectMWatchdog();
}

function launchTerminalInstaller(mode) {
  const script = INSTALL_PROJECTM_SCRIPT;
  if (!fs.existsSync(script)) {
    return { ok: false, reason: 'install-projectm.sh not found in app directory.' };
  }
  const cmdArgs = ['bash', script, `--mode=${mode}`, '--hold'];
  const terminals = [
    { bin: 'konsole', args: ['-e', ...cmdArgs] },
    { bin: 'ptyxis', args: ['--', ...cmdArgs] },
    { bin: 'alacritty', args: ['-e', ...cmdArgs] },
    { bin: 'kitty', args: [...cmdArgs] },
    { bin: 'gnome-terminal', args: ['--', ...cmdArgs] },
    { bin: 'xterm', args: ['-e', ...cmdArgs] }
  ];

  for (const term of terminals) {
    const exe = findExecutable([term.bin]);
    if (!exe) continue;
    projectmInstalling = true;
    projectmInstallMode = mode;
    emitProjectMStatus();
    try {
      const child = spawn(exe, term.args, { stdio: 'ignore' });
      child.on('exit', () => {
        projectmInstalling = false;
        projectmInstallMode = '';
        loadSettings();
        emitSettingsChanged();
        emitProjectMStatus();
      });
      child.on('error', () => {
        projectmInstalling = false;
        projectmInstallMode = '';
        emitProjectMStatus();
      });
      return { ok: true, terminal: term.bin };
    } catch (err) {
      projectmInstalling = false;
      projectmInstallMode = '';
      emitProjectMStatus();
      return { ok: false, reason: String(err?.message || err) };
    }
  }

  return {
    ok: false,
    reason: `No supported terminal emulator found (konsole, ptyxis, alacritty, kitty, xterm). Run manually:

  bash "${script}" --mode=${mode}`
  };
}

function installProjectM(mode) {
  if (projectmInstalling) {
    return Promise.resolve({ ok: false, reason: 'An installation is already in progress.', status: getProjectMStatus() });
  }

  if (mode === 'build4') {
    const launched = launchTerminalInstaller('build4');
    if (!launched.ok) {
      dialog.showMessageBox(getDialogParent(), {
        type: 'warning',
        title: 'Could Not Open Terminal',
        message: 'Could not launch the projectM 4.x builder automatically.',
        detail: launched.reason,
        buttons: ['OK']
      });
    }
    return Promise.resolve({ ...launched, status: getProjectMStatus() });
  }

  if (mode === 'rpm') {
    const pkexecBin = findExecutable(['pkexec']);
    const dnfBin = findExecutable(['dnf']);
    if (!pkexecBin || !dnfBin) {
      return Promise.resolve({ ok: false, reason: 'pkexec or dnf not available on this system.', status: getProjectMStatus() });
    }
    projectmInstalling = true;
    projectmInstallMode = 'rpm';
    emitProjectMStatus();

    return new Promise((resolve) => {
      let stderr = '';
      const child = spawn(pkexecBin, [dnfBin, 'install', '-y', 'projectM-pulseaudio'], {
        stdio: ['ignore', 'pipe', 'pipe']
      });
      child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
      child.on('error', (err) => {
        projectmInstalling = false;
        projectmInstallMode = '';
        const status = emitProjectMStatus();
        resolve({ ok: false, reason: String(err?.message || err), status });
      });
      child.on('exit', (code) => {
        projectmInstalling = false;
        projectmInstallMode = '';
        if (code === 0) {
          const bin = findExecutable(['projectM-pulseaudio']) || '/usr/bin/projectM-pulseaudio';
          settings.projectmBin = bin;
          saveSettings();
          emitSettingsChanged();
          const status = emitProjectMStatus();
          resolve({ ok: true, binary: bin, status });
        } else {
          const status = emitProjectMStatus();
          const canceled = code === 126 || code === 127;
          resolve({
            ok: false,
            canceled,
            reason: canceled ? 'Authentication canceled.' : (stderr.trim().slice(-400) || `dnf exited with code ${code}`),
            status
          });
        }
      });
    });
  }

  if (mode === 'flatpak') {
    const flatpakBin = findExecutable(['flatpak']);
    if (!flatpakBin) {
      return Promise.resolve({ ok: false, reason: 'flatpak is not installed.', status: getProjectMStatus() });
    }
    projectmInstalling = true;
    projectmInstallMode = 'flatpak';
    emitProjectMStatus();

    return new Promise((resolve) => {
      const addRemote = spawn(flatpakBin, [
        'remote-add', '--user', '--if-not-exists', 'flathub',
        'https://dl.flathub.org/repo/flathub.flatpakrepo'
      ], { stdio: 'ignore' });

      addRemote.on('exit', () => {
        let stderr = '';
        const child = spawn(flatpakBin, ['install', '-y', '--user', 'flathub', 'net.sourceforge.projectM'], {
          stdio: ['ignore', 'pipe', 'pipe']
        });
        child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
        child.on('error', (err) => {
          projectmInstalling = false;
          projectmInstallMode = '';
          const status = emitProjectMStatus();
          resolve({ ok: false, reason: String(err?.message || err), status });
        });
        child.on('exit', (code) => {
          projectmInstalling = false;
          projectmInstallMode = '';
          if (code === 0) {
            settings.projectmBin = 'flatpak:net.sourceforge.projectM';
            saveSettings();
            emitSettingsChanged();
            const status = emitProjectMStatus();
            resolve({ ok: true, binary: settings.projectmBin, status });
          } else {
            const status = emitProjectMStatus();
            resolve({ ok: false, reason: stderr.trim().slice(-400) || `flatpak exited with code ${code}`, status });
          }
        });
      });
      addRemote.on('error', (err) => {
        projectmInstalling = false;
        projectmInstallMode = '';
        const status = emitProjectMStatus();
        resolve({ ok: false, reason: String(err?.message || err), status });
      });
    });
  }

  return Promise.resolve({ ok: false, reason: `Unknown install mode: ${mode}`, status: getProjectMStatus() });
}

function toggleProjectM() {
  if (projectmProc && projectmProc.exitCode === null && !projectmProc.killed) {
    stopProjectM();
    emitProjectMStatus();
    return getProjectMStatus();
  }

  const target = detectProjectMTarget();
  if (!target) {
    if (process.platform !== 'linux') {
      dialog.showMessageBox(getDialogParent(), {
        type: 'info',
        title: 'projectM Visualizer',
        message: 'No external projectM binary was detected.',
        detail:
          'Tip: Open the built-in MilkDrop panel in OmniDeck Studio for zero-setup WebGL2 MilkDrop 2 visuals, ' +
          'or select a local projectM executable.',
        buttons: ['Select Binary…', 'Cancel'],
        defaultId: 0,
        cancelId: 1
      }).then(async (res) => {
        if (res.response === 0) await pickProjectMBinary();
      });
      return getProjectMStatus();
    }
    dialog.showMessageBox(getDialogParent(), {
      type: 'info',
      title: 'Install projectM Visualizer',
      message: 'No projectM visualizer was detected on your system.',
      detail:
        'Choose how you want Studio Deck to install it on Nobara:\n\n' +
        '• Build 4.x (Recommended) — Compiles libprojectM 4.x + projectMSDL + Cream of the Crop presets + MilkDrop textures in Konsole (~2–4 min).\n' +
        '• Quick RPM (3.x) — Installs Fedora/Nobara projectM-pulseaudio via Polkit prompt (~20 sec).\n' +
        '• Flatpak (3.x, No Root) — Installs net.sourceforge.projectM from Flathub.',
      buttons: ['Build 4.x (Full MilkDrop)', 'Quick RPM (3.x)', 'Flatpak (No Root)', 'Select Binary…', 'Cancel'],
      defaultId: 0,
      cancelId: 4
    }).then(async (res) => {
      if (res.response === 0) await installProjectM('build4');
      else if (res.response === 1) {
        const out = await installProjectM('rpm');
        if (out.ok) toggleProjectM();
        else if (!out.canceled) {
          dialog.showMessageBox(getDialogParent(), {
            type: 'warning',
            title: 'projectM RPM Install Failed',
            message: 'Could not install projectM-pulseaudio.',
            detail: out.reason || '',
            buttons: ['OK']
          });
        }
      } else if (res.response === 2) {
        const out = await installProjectM('flatpak');
        if (out.ok) toggleProjectM();
        else {
          dialog.showMessageBox(getDialogParent(), {
            type: 'warning',
            title: 'projectM Flatpak Install Failed',
            message: 'Could not install net.sourceforge.projectM from Flathub.',
            detail: out.reason || '',
            buttons: ['OK']
          });
        }
      } else if (res.response === 3) {
        await pickProjectMBinary();
      }
    });
    return getProjectMStatus();
  }

  const extraArgs = Array.isArray(settings.projectmArgs) ? settings.projectmArgs : [];
  const spawnCmd = target.kind === 'flatpak' ? findExecutable(['flatpak']) || 'flatpak' : target.bin;
  const spawnArgs = target.kind === 'flatpak' ? ['run', target.appId, ...extraArgs] : extraArgs;
  const activeKey = target.kind === 'flatpak' ? `flatpak:${target.appId}` : target.bin;

  try {
    const spawnEnv = { ...process.env };
    if (process.platform === 'linux' && !spawnEnv.PULSE_SOURCE) {
      try {
        const { execFileSync } = require('node:child_process');
        const defaultSink = execFileSync('pactl', ['get-default-sink'], {
          encoding: 'utf8',
          timeout: 1500
        }).trim();
        if (defaultSink) {
          spawnEnv.SDL_AUDIODRIVER = 'pulseaudio';
          spawnEnv.PULSE_SOURCE = `${defaultSink}.monitor`;
        }
      } catch {
        // pactl unavailable; fall back to default audio routing
      }
    }
    const isControlled = Boolean(target.controlled);
    const titleArg = (isControlled && desktopState?.title)
      ? ['--title', desktopState.artist ? `${desktopState.artist} — ${desktopState.title}` : desktopState.title]
      : [];
    const child = spawn(spawnCmd, [...spawnArgs, ...titleArg], {
      stdio: isControlled ? ['pipe', 'pipe', 'ignore'] : 'ignore',
      env: spawnEnv,
      windowsHide: isControlled
    });
    projectmProc = child;
    projectmBinaryInUse = activeKey;
    projectmControlled = isControlled;
    projectmLiveState = null;

    if (isControlled && child.stdout) {
      let stdoutBuf = '';
      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8');
        let nl = stdoutBuf.indexOf('\n');
        while (nl >= 0) {
          const line = stdoutBuf.slice(0, nl).trim();
          stdoutBuf = stdoutBuf.slice(nl + 1);
          if (line.startsWith('{')) {
            try {
              const msg = JSON.parse(line);
              if (msg && msg.event === 'state') {
                projectmLiveState = msg;
                if (deckWindow && !deckWindow.isDestroyed()) {
                  deckWindow.webContents.send('deck:projectm-state', msg);
                }
              }
            } catch {}
          }
          nl = stdoutBuf.indexOf('\n');
        }
      });
    }

    child.on('exit', () => {
      if (projectmProc === child) {
        projectmProc = null;
        projectmBinaryInUse = '';
        projectmControlled = false;
        projectmLiveState = null;
        stopProjectMWatchdog();
        emitProjectMStatus();
      }
    });
    startProjectMWatchdog();
    child.on('error', (err) => {
      if (projectmProc === child) {
        projectmProc = null;
        projectmBinaryInUse = '';
        projectmControlled = false;
        projectmLiveState = null;
        emitProjectMStatus();
      }
      dialog.showMessageBox(getDialogParent(), {
        type: 'warning',
        title: 'Could Not Launch projectM',
        message: `Failed to start "${target.label}".`,
        detail: String(err?.message || err),
        buttons: ['OK']
      });
    });
  } catch (err) {
    dialog.showMessageBox(getDialogParent(), {
      type: 'warning',
      title: 'Could Not Launch projectM',
      message: `Failed to start "${target.label}".`,
      detail: String(err?.message || err),
      buttons: ['OK']
    });
  }

  return emitProjectMStatus();
}

async function pickProjectMBinary() {
  const opts = {
    title: 'Select projectM Executable',
    defaultPath: process.platform === 'darwin'
      ? '/Applications'
      : (process.platform === 'linux' ? '/usr/local/bin' : app.getPath('home')),
    properties: ['openFile']
  };
  if (process.platform === 'win32') {
    opts.filters = [
      { name: 'Executables', extensions: ['exe'] },
      { name: 'All Files', extensions: ['*'] }
    ];
  }
  const res = await dialog.showOpenDialog(getDialogParent(), opts);
  if (res.canceled || !res.filePaths.length) return getProjectMStatus();
  settings.projectmBin = res.filePaths[0];
  saveSettings();
  return emitProjectMStatus();
}

function openQpwgraph() {
  const bin = findExecutable(['qpwgraph']);
  if (!bin) return false;
  try {
    const child = spawn(bin, [], { stdio: 'ignore', detached: true });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

// -----------------------------------------------------------------------------
// Power save blocker, notifications & global shortcuts
// -----------------------------------------------------------------------------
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
  if (!settings.globalShortcutsEnabled) return;

  const bindings = settings.shortcuts || {};
  for (const [action, accelerator] of Object.entries(bindings)) {
    if (!accelerator) continue;
    try {
      const ok = globalShortcut.register(accelerator, () => {
        if (action === 'show-hide') {
          toggleMainWindowVisibility();
        } else if (action === 'toggle-projectm') {
          toggleProjectM();
        } else if (action === 'toggle-detach') {
          toggleDeckWindow();
        } else {
          sendPlayerCommand(action);
        }
      });
      if (!ok) {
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
        title: 'Userscript Update Available',
        message: `A newer version of BCH_Player.js is available (v${localVer} → v${remoteVer}).`,
        detail: 'Install the update into your user config folder and reload the Bandcamp browser window now?',
        buttons: ['Install & Reload', 'Later'],
        defaultId: 0,
        cancelId: 1
      });
      if (choice.response === 0) {
        writeTextAtomic(EXTERNAL_SCRIPT_PATH, code);
        recordUpdateMeta(remoteVer, true);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.reload();
        }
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
  if (deckWindow && !deckWindow.isDestroyed() && (activeOwnerId === deckWindow.webContents.id || cmd === 'toggle-shade')) {
    target = deckWindow;
  } else if (activeOwnerId !== null) {
    target = BrowserWindow.getAllWindows().find(
      (w) => !w.isDestroyed() && w.webContents.id === activeOwnerId
    );
  }
  if (!target) {
    target = (deckWindow && !deckWindow.isDestroyed()) ? deckWindow : mainWindow;
  }
  if (target && !target.isDestroyed()) {
    target.webContents.send('bc:command', cmd);
  }
}

// -----------------------------------------------------------------------------
// Studio Deck Window
// -----------------------------------------------------------------------------
function isWindowFocusedForTrayToggle(win, lastBlurAt) {
  return Boolean(
    win &&
    !win.isDestroyed() &&
    (win.isFocused() || (process.platform === 'win32' && Date.now() - lastBlurAt < 400))
  );
}

function setupWindowsWindowChrome(win) {
  if (process.platform !== 'win32' || !win || win.isDestroyed()) return;
  // Remove Electron's hidden default File/Edit/View menu bar so Alt never steals focus or hijacks Alt+V
  win.removeMenu();
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '');
    const keyLow = key.toLowerCase();
    if (key === 'F11' && !input.control && !input.alt && !input.meta && !input.shift) {
      event.preventDefault();
      if (!win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
    } else if (
      (key === 'F12' && !input.control && !input.alt && !input.meta) ||
      (input.control && input.shift && !input.alt && !input.meta && keyLow === 'i')
    ) {
      event.preventDefault();
      if (!win.isDestroyed()) win.webContents.toggleDevTools();
    }
  });
}

function applyDeckShadeBounds(shaded) {
  if (!deckWindow || deckWindow.isDestroyed()) return;
  if (shaded && deckWindow.isFullScreen()) {
    windowState.deck.shaded = false;
    deckWindow.setFullScreen(false);
    return;
  }
  windowState.deck.shaded = Boolean(shaded);

  if (shaded) {
    if (deckWindow.isMaximized()) deckWindow.unmaximize();
    const currentW = deckWindow.getSize()[0];
    const targetW = Math.max(DECK_MIN_WIDTH, currentW);
    deckWindow.setMinimumSize(DECK_MIN_WIDTH, SHADE_HEIGHT);
    deckWindow.setMaximumSize(process.platform === 'linux' ? 4096 : 0, SHADE_HEIGHT);
    deckWindow.setSize(targetW, SHADE_HEIGHT);
    try {
      const b = deckWindow.getBounds();
      const wa = screen.getDisplayMatching(b).workArea;
      const clampedX = Math.max(wa.x, Math.min(b.x, wa.x + wa.width - b.width));
      const clampedY = Math.max(wa.y, Math.min(b.y, wa.y + wa.height - SHADE_HEIGHT));
      if (clampedX !== b.x || clampedY !== b.y) {
        deckWindow.setPosition(clampedX, clampedY);
      }
    } catch {}
  } else {
    const currentW = deckWindow.getSize()[0];
    if (process.platform === 'win32' || process.platform === 'darwin') {
      deckWindow.setMaximumSize(0, 0);
    } else {
      deckWindow.setMaximumSize(4096, 4096);
    }
    deckWindow.setMinimumSize(DECK_MIN_WIDTH, DECK_MIN_EXPANDED_HEIGHT);
    const targetH = Math.max(DECK_MIN_EXPANDED_HEIGHT, windowState.deck.height || 560);
    deckWindow.setSize(Math.max(DECK_MIN_WIDTH, currentW), targetH);
  }
  scheduleWindowStateSave();
}

function attachDiagnostics(win, label) {
  const { webContents } = win;
  webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame && (errorCode === -3 || errorCode === -20)) return; // ignore canceled or ad-blocked sub-frame loads
    console.error(`[${label}] did-fail-load (${errorCode}): ${errorDescription} — ${validatedURL}`);
  });
  webContents.on('render-process-gone', (_event, details) => {
    console.error(`[${label}] render-process-gone:`, details);
  });
  webContents.on('preload-error', (_event, preloadPath, err) => {
    console.error(`[${label}] preload-error in ${preloadPath}:`, err);
  });
  webContents.on('console-message', (arg1, arg2, arg3, arg4, arg5) => {
    // Support both Electron 35+ single-object signature and legacy positional arguments
    let level = '';
    let message = '';
    let line = 0;
    let sourceId = '';
    if (arg1 && typeof arg1 === 'object' && 'message' in arg1) {
      level = String(arg1.level || '').toLowerCase();
      message = String(arg1.message || '');
      line = Number(arg1.lineNumber) || 0;
      sourceId = String(arg1.sourceId || '');
    } else {
      const legacyLevels = { 0: 'verbose', 1: 'info', 2: 'warning', 3: 'error' };
      level = legacyLevels[arg2] || String(arg2 || '');
      message = String(arg3 || '');
      line = Number(arg4) || 0;
      sourceId = String(arg5 || '');
    }
    if (level === 'error' || level === 'warning') {
      console.warn(`[${label}:${level}] ${message}${sourceId ? ` (${sourceId}:${line})` : ''}`);
    }
  });
}

function emitSettingsChanged() {
  if (deckWindow && !deckWindow.isDestroyed()) {
    deckWindow.webContents.send('deck:settings-changed', settings);
  }
}

function isBoundsVisibleOnAnyDisplay(bounds) {
  try {
    const { screen } = require('electron');
    const displays = screen.getAllDisplays();
    if (!displays || !displays.length) return false;
    return displays.some((d) => {
      const wa = d.workArea;
      const overlapX = Math.max(0, Math.min(bounds.x + bounds.width, wa.x + wa.width) - Math.max(bounds.x, wa.x));
      const overlapY = Math.max(0, Math.min(bounds.y + bounds.height, wa.y + wa.height) - Math.max(bounds.y, wa.y));
      return overlapX >= Math.min(120, bounds.width) && overlapY >= Math.min(40, bounds.height);
    });
  } catch {
    return false;
  }
}

function getInitialDeckCoords(width, height) {
  const savedX = windowState.deck && Number.isFinite(windowState.deck.x) ? Math.round(windowState.deck.x) : null;
  const savedY = windowState.deck && Number.isFinite(windowState.deck.y) ? Math.round(windowState.deck.y) : null;
  if (savedX !== null && savedY !== null && isBoundsVisibleOnAnyDisplay({ x: savedX, y: savedY, width, height })) {
    return { x: savedX, y: savedY };
  }
  try {
    const { screen } = require('electron');
    const wa = screen.getPrimaryDisplay().workArea;
    return {
      x: Math.round(wa.x + Math.max(0, (wa.width - width) / 2)),
      y: Math.round(wa.y + Math.max(0, (wa.height - height) / 2))
    };
  } catch {
    return {};
  }
}

function recordDeckWindowPosition() {
  if (!deckWindow || deckWindow.isDestroyed() || deckWindow.isMinimized() || deckWindow.isFullScreen()) return;
  const isMax = deckWindow.isMaximized();
  windowState.deck.isMaximized = isMax;
  if (!isMax) {
    const b = deckWindow.getBounds();
    if (Number.isFinite(b.x) && Number.isFinite(b.y) && b.x > -30000 && b.y > -30000) {
      windowState.deck.x = b.x;
      windowState.deck.y = b.y;
    }
  }
  recordDeckWindowSize();
}

function createDeckWindow() {
  if (deckWindow && !deckWindow.isDestroyed()) return deckWindow;

  const initialWidth = Math.max(DECK_MIN_WIDTH, windowState.deck.width || 820);
  const initialHeight = windowState.deck.shaded
    ? SHADE_HEIGHT
    : Math.max(DECK_MIN_EXPANDED_HEIGHT, windowState.deck.height || 560);
  const initialPos = getInitialDeckCoords(initialWidth, initialHeight);

  deckWindow = new BrowserWindow({
    width: initialWidth,
    height: initialHeight,
    ...(Number.isFinite(initialPos.x) ? { x: initialPos.x } : {}),
    ...(Number.isFinite(initialPos.y) ? { y: initialPos.y } : {}),
    minWidth: DECK_MIN_WIDTH,
    minHeight: windowState.deck.shaded ? SHADE_HEIGHT : DECK_MIN_EXPANDED_HEIGHT,
    maxHeight: windowState.deck.shaded ? SHADE_HEIGHT : undefined,
    show: false,
    frame: false,
    transparent: false,
    backgroundColor: '#0f1115',
    autoHideMenuBar: true,
    alwaysOnTop: Boolean(windowState.deck.alwaysOnTop),
    title: 'OmniDeck Studio',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      partition: PARTITION,
      preload: path.join(__dirname, 'deck-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });
  setupWindowsWindowChrome(deckWindow);
  deckWindow.on('blur', () => { lastDeckBlurAt = Date.now(); });

  attachDiagnostics(deckWindow, 'StudioDeck');

  let shownOnce = false;
  const revealDeck = () => {
    if (shownOnce || !deckWindow || deckWindow.isDestroyed()) return;
    shownOnce = true;
    deckWindow.show();
    if (windowState.deck.isMaximized && !windowState.deck.shaded) {
      deckWindow.maximize();
    }
    deckWindow.focus();
    updateTrayMenu();
  };
  deckWindow.once('ready-to-show', revealDeck);
  // Fallback in case Wayland delays ready-to-show on a frameless window
  setTimeout(revealDeck, 700);

  deckWindow.on('move', recordDeckWindowPosition);
  deckWindow.on('resize', recordDeckWindowPosition);
  deckWindow.on('maximize', recordDeckWindowPosition);
  deckWindow.on('unmaximize', recordDeckWindowPosition);
  deckWindow.on('hide', () => {
    recordDeckWindowPosition();
    flushWindowState();
  });
  deckWindow.on('close', (e) => {
    recordDeckWindowPosition();
    flushWindowState();
    if (!isQuitting) {
      e.preventDefault();
      hideWindowSafely(deckWindow, updateTrayMenu);
    }
  });
  deckWindow.on('closed', () => {
    deckWindow = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      activeOwnerId = mainWindow.webContents.id;
    }
    updateTrayMenu();
  });

  deckWindow.webContents.on('will-navigate', (e, url) => {
    if (url && url !== deckWindow.webContents.getURL()) {
      e.preventDefault();
    }
  });

  deckWindow.loadFile(DECK_HTML_PATH);
  return deckWindow;
}

function showDeckWindow() {
  const win = createDeckWindow();
  scheduleAppUpdateChecks();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  updateTrayMenu();
}

function toggleDeckWindow() {
  if (deckWindow && !deckWindow.isDestroyed() && deckWindow.isVisible() && isWindowFocusedForTrayToggle(deckWindow, lastDeckBlurAt)) {
    hideWindowSafely(deckWindow, updateTrayMenu);
  } else {
    showDeckWindow();
  }
}

function centerDeckWindowOnPrimary() {
  const win = createDeckWindow();
  scheduleAppUpdateChecks();
  if (win.isFullScreen()) win.setFullScreen(false);
  if (win.isMinimized()) win.restore();
  if (win.isMaximized()) win.unmaximize();
  try {
    const { screen } = require('electron');
    const wa = screen.getPrimaryDisplay().workArea;
    const cur = win.getBounds();
    const width = Math.min(Math.max(DECK_MIN_WIDTH, cur.width || 820), wa.width);
    const height = windowState.deck.shaded
      ? SHADE_HEIGHT
      : Math.min(Math.max(DECK_MIN_EXPANDED_HEIGHT, cur.height || 560), wa.height);
    const x = Math.round(wa.x + (wa.width - width) / 2);
    const y = Math.round(wa.y + (wa.height - height) / 2);
    win.setBounds({ x, y, width, height });
    windowState.deck.x = x;
    windowState.deck.y = y;
    windowState.deck.width = width;
    if (!windowState.deck.shaded) windowState.deck.height = height;
    windowState.deck.isMaximized = false;
    flushWindowState();
  } catch {
    win.center();
  }
  win.show();
  win.focus();
  updateTrayMenu();
}

// -----------------------------------------------------------------------------
// Tray Menu
// -----------------------------------------------------------------------------
function updateTrayMenu() {
  if (!tray) return;
  const nowPlayingText = desktopState.hasTrack
    ? `${desktopState.isPlaying ? '▶' : '❚❚'} ${desktopState.title}${desktopState.artist ? ` — ${desktopState.artist}` : ''}`
    : 'Studio Deck — Bandcamp';

  tray.setToolTip(nowPlayingText.slice(0, 120));
  const pmStatus = getProjectMStatus();
  const deckVisible = Boolean(deckWindow && !deckWindow.isDestroyed() && deckWindow.isVisible());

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
    { type: 'separator' },
    {
      label: deckVisible ? 'Focus Studio Deck' : 'Open Studio Deck',
      click: () => showDeckWindow()
    },
    {
      label: 'Center Studio Deck on Primary Screen',
      click: () => centerDeckWindowOnPrimary()
    },
    {
      label: pmStatus.running ? 'Close projectM Visualizer' : 'Launch projectM Visualizer',
      click: () => toggleProjectM()
    },
    {
      label: 'Show Bandcamp Browser',
      click: () => showMainWindow()
    },
    { type: 'separator' },
    {
      label: 'Desktop Options',
      submenu: [
        {
          label: 'Open Studio Deck on Launch',
          type: 'checkbox',
          checked: Boolean(settings.openDeckOnStart),
          click: (item) => {
            settings.openDeckOnStart = Boolean(item.checked);
            saveSettings();
            emitSettingsChanged();
          }
        },
        {
          label: 'Bandcamp Browser on Launch',
          submenu: [
            {
              label: 'Minimized (Taskbar / Selectable)',
              type: 'radio',
              checked: settings.browserStartMode === 'minimized',
              click: () => {
                settings.browserStartMode = 'minimized';
                saveSettings();
                emitSettingsChanged();
              }
            },
            {
              label: 'Open Normally',
              type: 'radio',
              checked: settings.browserStartMode === 'open',
              click: () => {
                settings.browserStartMode = 'open';
                saveSettings();
                emitSettingsChanged();
              }
            },
            {
              label: 'Hidden (Tray Only)',
              type: 'radio',
              checked: settings.browserStartMode === 'hidden',
              click: () => {
                settings.browserStartMode = 'hidden';
                saveSettings();
                emitSettingsChanged();
              }
            }
          ]
        },
        {
          label: 'Prevent Sleep While Playing',
          type: 'checkbox',
          checked: Boolean(settings.preventSuspend),
          click: (item) => {
            settings.preventSuspend = Boolean(item.checked);
            saveSettings();
            syncPowerSaveBlocker();
            emitSettingsChanged();
          }
        },
        {
          label: 'Track-Change Notifications',
          type: 'checkbox',
          checked: Boolean(settings.notifyOnTrackChange),
          click: (item) => {
            settings.notifyOnTrackChange = Boolean(item.checked);
            saveSettings();
            emitSettingsChanged();
          }
        },
        {
          label: process.platform === 'darwin' ? 'Global Shortcuts (⌘⌥…)' : 'Global Shortcuts (Ctrl+Alt+…)',
          type: 'checkbox',
          checked: Boolean(settings.globalShortcutsEnabled),
          click: (item) => {
            settings.globalShortcutsEnabled = Boolean(item.checked);
            saveSettings();
            registerGlobalShortcuts();
            emitSettingsChanged();
          }
        },
        { type: 'separator' },
        {
          label: process.platform === 'linux' ? 'Install / Setup projectM' : 'projectM Visualizer Setup',
          submenu: [
            ...(process.platform === 'linux'
              ? [
                  {
                    label: 'Build libprojectM 4.x + Presets (Konsole)…',
                    enabled: !pmStatus.installing,
                    click: () => installProjectM('build4')
                  },
                  {
                    label: 'Quick Install Nobara RPM (projectM-pulseaudio)…',
                    enabled: !pmStatus.installing && pmStatus.hasDnf,
                    click: async () => {
                      const out = await installProjectM('rpm');
                      if (out.ok) toggleProjectM();
                    }
                  },
                  {
                    label: 'Install Flatpak (net.sourceforge.projectM, No Root)…',
                    enabled: !pmStatus.installing && pmStatus.hasFlatpak,
                    click: async () => {
                      const out = await installProjectM('flatpak');
                      if (out.ok) toggleProjectM();
                    }
                  },
                  { type: 'separator' }
                ]
              : []),
            {
              label: 'Select projectM Executable…',
              click: () => pickProjectMBinary()
            },
            {
              label: 'Rescan for projectM',
              click: () => emitProjectMStatus()
            }
          ]
        },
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
            emitSettingsChanged();
            emitProjectMStatus();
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
      click: () => checkForUpdatesFromTray()
    },
    { type: 'separator' },
    {
      label: 'Restart',
      click: () => {
        isQuitting = true;
        const opts = process.env.APPIMAGE
          ? { execPath: process.env.APPIMAGE, args: process.argv.slice(1) }
          : (process.platform === 'win32' && process.env.PORTABLE_EXECUTABLE_FILE
            ? { execPath: process.env.PORTABLE_EXECUTABLE_FILE, args: process.argv.slice(1) }
            : undefined);
        app.relaunch(opts);
        app.quit();
      }
    },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]));
}

// -----------------------------------------------------------------------------
// Bandcamp Browser Window
// -----------------------------------------------------------------------------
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
      { label: 'Open Studio Deck', click: () => showDeckWindow() },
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
  attachDiagnostics(win, isMain ? 'Browser' : 'BrowserChild');
  attachContextMenu(win);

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
      try {
        const enhPath = path.join(__dirname, 'browser-enhancer.js');
        if (fs.existsSync(enhPath)) {
          const enhCode = fs.readFileSync(enhPath, 'utf8');
          await webContents.executeJavaScript(enhCode, true);
        }
      } catch (enhErr) {
        console.warn('[Inject] browser-enhancer.js failed:', enhErr?.message || enhErr);
      }
      console.log(`[Inject] Loaded BCH_Player.js v${scriptInfo.version || '?'} from ${scriptInfo.path}`);
    } catch (err) {
      console.error('[Inject] Failed:', err);
    }
  });

  webContents.on('destroyed', () => {
    if (activeOwnerId === webContents.id) {
      activeOwnerId = (deckWindow && !deckWindow.isDestroyed())
        ? deckWindow.webContents.id
        : (mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents.id : null);
      updateTrayMenu();
    }
  });

  webContents.setWindowOpenHandler(({ url }) => {
    if (isBandcampUrl(url)) {
      // Redirect BCH_Player.js detach button (⧉) straight into our sleek Studio Deck
      if (isDetachedUrl(url)) {
        showDeckWindow();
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

  webContents.on('did-create-window', (childWin) => {
    setupWindowsWindowChrome(childWin);
    wireWindow(childWin, false);
  });

  if (isMain) {
    win.on('resize', recordMainWindowSize);
    win.on('maximize', recordMainWindowSize);
    win.on('unmaximize', recordMainWindowSize);
    win.on('close', (e) => {
      recordMainWindowSize();
      flushWindowState();
      if (!isQuitting && (tray || process.platform === 'darwin' || (deckWindow && !deckWindow.isDestroyed()))) {
        e.preventDefault();
        hideWindowSafely(win);
      }
    });
  }
}

// -----------------------------------------------------------------------------
// IPC Registration
// -----------------------------------------------------------------------------
function registerIpc() {
  ipcMain.on('gm:init-sync', (event) => {
    event.returnValue = { senderId: event.sender.id, data: store };
  });

  ipcMain.on('gm:set', (event, { key, value }) => {
    applyStoreWrite(key, value, event.sender.id, false);
  });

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

    const prevOwnerId = activeOwnerId;
    if (info.isPlaying || info.isOwner || activeOwnerId === null) {
      activeOwnerId = event.sender.id;
    }
    if (
      info.isPlaying &&
      prevOwnerId !== null &&
      prevOwnerId !== event.sender.id &&
      windowState?.deck?.exclusiveAudioSync !== false
    ) {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed() && win.webContents.id === prevOwnerId) {
          win.webContents.send('bc:command', 'pause-yield');
        }
      }
    }

    const prevTrackSig = `${desktopState.artist}::${desktopState.title}`;
    desktopState = {
      hasTrack: Boolean(info.hasTrack),
      isPlaying: Boolean(info.isPlaying),
      muted: Boolean(info.muted),
      title: String(info.title || ''),
      artist: String(info.artist || '')
    };
    const nextTrackSig = `${desktopState.artist}::${desktopState.title}`;
    if (projectmControlled && projectmProc && nextTrackSig !== prevTrackSig && desktopState.title) {
      const label = desktopState.artist ? `${desktopState.artist} — ${desktopState.title}` : desktopState.title;
      sendProjectMCommand({ cmd: 'title', text: label });
    }

    syncPowerSaveBlocker();
    maybeNotifyTrackChange();
    updateTrayMenu();
  });

  let lastBrowserTheme = null;
  ipcMain.on('bc:theme-changed', (_event, theme) => {
    if (!theme || typeof theme !== 'object') return;
    lastBrowserTheme = theme;
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('bc:theme-changed', theme);
      }
    }
  });
  ipcMain.handle('deck:get-browser-theme', () => lastBrowserTheme);

  let lastPlaybackMirror = null;
  ipcMain.on('bc:playback-mirror', (event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    if (payload.isPlaying || payload.isOwner || activeOwnerId === null) {
      activeOwnerId = event.sender.id;
    }
    lastPlaybackMirror = { ...payload, senderId: event.sender.id, ts: Date.now() };
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && win.webContents.id !== event.sender.id) {
        win.webContents.send('bc:playback-mirror', lastPlaybackMirror);
      }
    }
  });
  ipcMain.handle('bc:get-playback-mirror', () => lastPlaybackMirror);

  ipcMain.on('bc:remote-command', (event, cmd) => {
    if (activeOwnerId === null || activeOwnerId === event.sender.id) return;
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && win.webContents.id === activeOwnerId) {
        win.webContents.send('bc:command', cmd);
      }
    }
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

  // --- Studio Deck IPC ---
  ipcMain.handle('deck:get-init', (event) => ({
    senderId: event.sender.id,
    store,
    settings,
    deckPrefs: windowState.deck,
    gpuStatus,
    projectm: getProjectMStatus(),
    scriptVersion: resolveUserscriptInfo()?.version || '1.6.1'
  }));
  ipcMain.handle('deck:get-gpu-status', () => gpuStatus);

  ipcMain.on('deck:minimize', () => {
    if (deckWindow && !deckWindow.isDestroyed()) deckWindow.minimize();
  });

  ipcMain.on('deck:hide', () => {
    if (deckWindow && !deckWindow.isDestroyed()) {
      hideWindowSafely(deckWindow, updateTrayMenu);
    }
  });

  ipcMain.handle('deck:toggle-pin', () => {
    if (!deckWindow || deckWindow.isDestroyed()) return false;
    const next = !Boolean(windowState.deck.alwaysOnTop);
    windowState.deck.alwaysOnTop = next;
    deckWindow.setAlwaysOnTop(next);
    scheduleWindowStateSave();
    return next;
  });

  ipcMain.handle('deck:set-shade', (_event, shaded) => {
    applyDeckShadeBounds(Boolean(shaded));
    return windowState.deck.shaded;
  });

  ipcMain.on('deck:show-browser', (_event, url) => {
    showMainWindow(url);
  });

  ipcMain.on('deck:dock-to-browser', (event, payload) => {
    if (payload && typeof payload === 'object') {
      applyStoreWrite(STORAGE_KEY, payload, event.sender.id, true);
    }
    showMainWindow();
    if (deckWindow && !deckWindow.isDestroyed()) {
      hideWindowSafely(deckWindow, updateTrayMenu);
    }
  });

  ipcMain.on('deck:open-external', (_event, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
  });

  ipcMain.on('deck:save-prefs', (_event, patch) => {
    if (!patch || typeof patch !== 'object') return;
    applyDeckPrefsPatch(windowState.deck, patch);
    if (typeof patch.adBlockEnabled === 'boolean') {
      adBlockEnabled = patch.adBlockEnabled;
      scheduleAdBlockStatsBroadcast();
    }
    scheduleWindowStateSave();
  });

  ipcMain.handle('deck:get-settings', () => settings);
  ipcMain.handle('deck:search-album-art', async (_e, opts = {}) => {
  const LIGATURES = {
    'Æ': 'AE', 'æ': 'ae', 'Œ': 'OE', 'œ': 'oe', 'ß': 'ss',
    'Ø': 'O', 'ø': 'o', 'Ł': 'L', 'ł': 'l', 'Đ': 'D', 'đ': 'd',
    'Ð': 'D', 'ð': 'd', 'Þ': 'Th', 'þ': 'th'
  };
  const foldToAscii = (s) => String(s || '')
    .replace(/[ÆæŒœßØøŁłĐđÐðÞþ]/g, (ch) => LIGATURES[ch] || ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'")
    .trim();
  const cleanNoise = (s) => String(s || '')
    .replace(/[\[(](?:[^\]()]*?(?:flac|mp3|wav|alac|24bit|16bit|remaster|deluxe|edition|explicit|bonus|disc\s*\d+|cd\s*\d+)[^\]()]*)[\])]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const artist = cleanNoise(opts.artist || '');
  const album = cleanNoise(opts.album || '');
  const rawQuery = cleanNoise(opts.query || `${artist} ${album}`);
  if (!rawQuery) return { ok: true, results: [] };

  const asciiQuery = foldToAscii(rawQuery);
  const queries = asciiQuery && asciiQuery.toLowerCase() !== rawQuery.toLowerCase()
    ? [rawQuery, asciiQuery]
    : [rawQuery];

  const results = [];
  const seen = new Set();
  const addResult = (item) => {
    if (!item || !item.url || seen.has(item.url)) return;
    seen.add(item.url);
    results.push(item);
  };

  const fetchJson = async (url, headers = {}) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7000);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'OmniDeckStudio/5.0 (https://github.com/ArchKaine)', ...headers }
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  };

  // 1. iTunes Search API: query raw + ASCII-folded (fixes Ænima -> Aenima, Björk -> Bjork, etc.)
  const itunesTask = (async () => {
    let found = 0;
    const parseItunes = (data) => {
      if (!data || !Array.isArray(data.results)) return;
      for (const r of data.results) {
        const thumb = r.artworkUrl100 || r.artworkUrl60;
        if (!thumb) continue;
        const hiRes = thumb.replace(/\/\d+x\d+bb\./, '/600x600bb.');
        const before = results.length;
        addResult({
          title: r.collectionName || r.trackName || rawQuery,
          artist: r.artistName || '',
          thumb,
          url: hiRes,
          source: 'iTunes'
        });
        if (results.length > before) found++;
      }
    };

    const albumHits = await Promise.all(
      queries.map((q) => fetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=album&limit=8`))
    );
    for (const d of albumHits) parseItunes(d);

    // Fallback to general music search (catches track-title queries when album tag is missing)
    if (found === 0) {
      const songData = await fetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(asciiQuery || rawQuery)}&media=music&limit=8`);
      parseItunes(songData);
    }
  })();

  // 2. MusicBrainz Release Groups + Cover Art Archive (canonical cover across all pressings)
  const mbTask = (async () => {
    const parseMb = (data) => {
      if (!data || !Array.isArray(data['release-groups'])) return 0;
      let added = 0;
      for (const rg of data['release-groups']) {
        if (!rg.id) continue;
        const mbArtist = Array.isArray(rg['artist-credit'])
          ? rg['artist-credit'].map((c) => c.name || c.artist?.name || '').join('')
          : '';
        const before = results.length;
        addResult({
          title: rg.title || rawQuery,
          artist: mbArtist,
          thumb: `https://coverartarchive.org/release-group/${rg.id}/front-250`,
          url: `https://coverartarchive.org/release-group/${rg.id}/front-500`,
          source: 'CoverArtArchive'
        });
        if (results.length > before) added++;
      }
      return added;
    };

    const primaryMbQ = (artist && album && rawQuery.toLowerCase() === `${artist} ${album}`.toLowerCase())
      ? `releasegroup:(${album.replace(/[()"]/g, '')}) AND artist:(${artist.replace(/[()"]/g, '')})`
      : rawQuery;
    const d1 = await fetchJson(
      `https://musicbrainz.org/ws/2/release-group/?query=${encodeURIComponent(primaryMbQ)}&fmt=json&limit=6`,
      { Accept: 'application/json' }
    );
    const n1 = parseMb(d1);

    if (n1 === 0 && asciiQuery && asciiQuery.toLowerCase() !== primaryMbQ.toLowerCase()) {
      const d2 = await fetchJson(
        `https://musicbrainz.org/ws/2/release-group/?query=${encodeURIComponent(asciiQuery)}&fmt=json&limit=6`,
        { Accept: 'application/json' }
      );
      parseMb(d2);
    }
  })();

  await Promise.allSettled([itunesTask, mbTask]);
  return { ok: true, results };
});

ipcMain.handle('deck:save-album-art', async (_e, opts = {}) => {
  try {
    const trackPath = String(opts.trackPath || '').trim();
    let buf = null;
    let ext = '.jpg';

    if (opts.pickLocal) {
      const win = (deckWindow && !deckWindow.isDestroyed()) ? deckWindow : undefined;
      const picked = await dialog.showOpenDialog(win, {
        title: 'Choose Album Cover Image',
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
      });
      if (picked.canceled || !picked.filePaths || !picked.filePaths[0]) {
        return { ok: false, canceled: true };
      }
      const srcFile = picked.filePaths[0];
      buf = fs.readFileSync(srcFile);
      ext = (path.extname(srcFile) || '.jpg').toLowerCase();
      if (ext === '.jpeg') ext = '.jpg';
    } else if (opts.imageUrl) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 10000);
      try {
        const res = await fetch(opts.imageUrl, {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'OmniDeckStudio/5.0 (https://github.com/ArchKaine)' }
        });
        if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('png')) ext = '.png';
        else if (ct.includes('webp')) ext = '.webp';
        buf = Buffer.from(await res.arrayBuffer());
      } finally {
        clearTimeout(t);
      }
    }

    if (!buf || !buf.length) return { ok: false, error: 'Empty image data' };

    let fsTrackPath = trackPath;
    if (fsTrackPath.startsWith('file://')) {
      try {
        const { fileURLToPath } = require('url');
        fsTrackPath = fileURLToPath(fsTrackPath);
      } catch {
        fsTrackPath = decodeURIComponent(fsTrackPath.replace(/^file:\/\/\/([A-Za-z]:)/, '$1').replace(/^file:\/\//, ''));
      }
    }
    let savedPath = '';
    if (fsTrackPath && !fsTrackPath.includes('://') && fs.existsSync(path.dirname(fsTrackPath))) {
      savedPath = path.join(path.dirname(fsTrackPath), `cover${ext}`);
      fs.writeFileSync(savedPath, buf);
    }

    const mime = ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : 'image/jpeg');
    const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
    return { ok: true, savedPath, dataUrl };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

let lyricsWindow = null;

function createOrShowLyricsWindow() {
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    if (lyricsWindow.isMinimized()) lyricsWindow.restore();
    lyricsWindow.show();
    lyricsWindow.focus();
    return lyricsWindow;
  }
  lyricsWindow = new BrowserWindow({
    width: 390,
    height: 560,
    minWidth: 280,
    minHeight: 260,
    backgroundColor: '#11141c',
    autoHideMenuBar: true,
    title: 'OmniDeck — Lyrics',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'lyrics-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  if (process.platform === 'win32') lyricsWindow.removeMenu();
  lyricsWindow.loadFile(path.join(__dirname, 'lyrics-window.html'));
  lyricsWindow.on('closed', () => {
    lyricsWindow = null;
    if (deckWindow && !deckWindow.isDestroyed()) {
      deckWindow.webContents.send('deck:lyrics-window-closed');
    }
  });
  return lyricsWindow;
}

ipcMain.handle('deck:open-lyrics-window', () => {
  createOrShowLyricsWindow();
  return { ok: true, open: true };
});

ipcMain.handle('deck:close-lyrics-window', () => {
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.close();
  }
  return { ok: true, open: false };
});

ipcMain.on('deck:lyrics-sync', (_e, payload) => {
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.webContents.send('lyrics:update', payload);
  }
});

ipcMain.on('lyrics:request-sync', () => {
  if (deckWindow && !deckWindow.isDestroyed()) {
    deckWindow.webContents.send('deck:lyrics-request-sync');
  }
});

ipcMain.on('lyrics:seek', (_e, time) => {
  if (deckWindow && !deckWindow.isDestroyed()) {
    deckWindow.webContents.send('deck:lyrics-seek', time);
  }
});

ipcMain.handle('lyrics:set-aot', (_e, flag) => {
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.setAlwaysOnTop(Boolean(flag));
  }
  return { ok: true };
});

let bandcampView = null;
let bandcampViewAttached = false;

function sendBcViewState() {
  if (!bandcampView || !deckWindow || deckWindow.isDestroyed()) return;
  const wc = bandcampView.webContents;
  if (!wc || wc.isDestroyed()) return;
  deckWindow.webContents.send('deck:bc-view-state', {
    url: wc.getURL() || BANDCAMP_HOME,
    title: wc.getTitle() || 'Bandcamp',
    canGoBack: wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack(),
    canGoForward: wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward(),
    loading: wc.isLoading()
  });
}

function ensureBandcampView() {
  if (!deckWindow || deckWindow.isDestroyed()) return null;
  if (bandcampView && bandcampView.webContents && !bandcampView.webContents.isDestroyed()) {
    if (!bandcampViewAttached) {
      deckWindow.contentView.addChildView(bandcampView);
      bandcampViewAttached = true;
    }
    return bandcampView;
  }

  bandcampView = new WebContentsView({
    webPreferences: {
      ...getSharedWebPreferences(),
      backgroundThrottling: false
    }
  });
  deckWindow.contentView.addChildView(bandcampView);
  bandcampViewAttached = true;
  bandcampView.setVisible(false);

  const wc = bandcampView.webContents;
  const maybeInjectYouTubeAdCleaner = (targetUrl) => {
    if (!adBlockEnabled || !targetUrl) return;
    try {
      const host = new URL(targetUrl).hostname.toLowerCase();
      if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
        wc.executeJavaScript(webVideoEngine.getYouTubeCosmeticAdBlockScript(), true).catch(() => {});
      }
    } catch {}
  };

  wc.on('did-finish-load', async () => {
    sendBcViewState();
    const curUrl = wc.getURL();
    maybeInjectYouTubeAdCleaner(curUrl);
    if (!isBandcampUrl(curUrl)) return;
    const scriptInfo = resolveUserscriptInfo();
    if (!scriptInfo) return;
    try {
      const shimCode = fs.readFileSync(path.join(__dirname, 'gm-shim.js'), 'utf8');
      await wc.executeJavaScript(shimCode, true);
      await wc.executeJavaScript(scriptInfo.code, true);
      await wc.executeJavaScript('window.__bchEmbeddedInDeck = true;', true);
      const enhPath = path.join(__dirname, 'browser-enhancer.js');
      if (fs.existsSync(enhPath)) {
        const enhCode = fs.readFileSync(enhPath, 'utf8');
        await wc.executeJavaScript(enhCode, true);
      }
    } catch (err) {
      console.error('[EmbeddedBandcamp] Inject failed:', err);
    }
  });

  const pauseEmbeddedMedia = () => {
    try {
      if (wc && !wc.isDestroyed()) {
        wc.executeJavaScript(
          `(() => { document.querySelectorAll('video, audio').forEach((m) => { try { m.pause(); m.muted = true; } catch {} }); return true; })()`,
          true
        ).catch(() => {});
      }
    } catch {}
  };

  const maybeAutoInterceptWebVideo = (targetUrl, fromWillNavigate = false) => {
    if (!autoSendWebVideos || !targetUrl || !webVideoEngine.isDirectWatchVideoUrl(targetUrl)) return false;
    if (!deckWindow || deckWindow.isDestroyed()) return false;
    const now = Date.now();
    if (targetUrl === lastAutoSentVideoUrl && now - lastAutoSentVideoAt < 2500) {
      pauseEmbeddedMedia();
      return true;
    }
    lastAutoSentVideoUrl = targetUrl;
    lastAutoSentVideoAt = now;
    pauseEmbeddedMedia();
    setTimeout(pauseEmbeddedMedia, 250);
    if (!fromWillNavigate) {
      try {
        const canBack = wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack();
        if (canBack) {
          if (wc.navigationHistory) wc.navigationHistory.goBack();
          else wc.goBack();
        }
      } catch {}
    }
    deckWindow.webContents.send('deck:web-auto-send', {
      url: targetUrl,
      switchToVideoTab: true
    });
    return true;
  };

  wc.on('will-navigate', (e, url) => {
    if (maybeAutoInterceptWebVideo(url, true)) {
      e.preventDefault();
    }
  });
  wc.on('did-start-loading', sendBcViewState);
  wc.on('did-stop-loading', sendBcViewState);
  wc.on('did-navigate', (_e, url) => {
    sendBcViewState();
    maybeAutoInterceptWebVideo(url, false);
  });
  wc.on('did-navigate-in-page', (_e, url) => {
    sendBcViewState();
    maybeInjectYouTubeAdCleaner(url);
    maybeAutoInterceptWebVideo(url, false);
  });
  wc.on('page-title-updated', sendBcViewState);

  wc.setWindowOpenHandler(({ url }) => {
    if (maybeAutoInterceptWebVideo(url, true)) {
      return { action: 'deny' };
    }
    if (isBandcampUrl(url) || webVideoEngine.isKnownWebVideoUrl(url)) {
      wc.loadURL(url);
      return { action: 'deny' };
    }
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  deckWindow.once('closed', () => {
    bandcampViewAttached = false;
    if (bandcampView && bandcampView.webContents && !bandcampView.webContents.isDestroyed()) {
      try { bandcampView.webContents.destroy(); } catch {}
    }
    bandcampView = null;
  });

  wc.loadURL(BANDCAMP_HOME);
  return bandcampView;
}

let autoSendWebVideos = true;
let lastAutoSentVideoUrl = '';
let lastAutoSentVideoAt = 0;

ipcMain.handle('deck:bc-view-set-autosend', (_e, enabled) => {
  autoSendWebVideos = Boolean(enabled);
  return { ok: true, enabled: autoSendWebVideos };
});

ipcMain.handle('deck:bc-view-get-autosend', () => {
  return { ok: true, enabled: autoSendWebVideos };
});

ipcMain.handle('deck:bc-view-get-adblock', () => {
  return { ok: true, enabled: adBlockEnabled, blockedCount: adBlockBlockedCount };
});

ipcMain.handle('deck:bc-view-set-adblock', (_e, enabled) => {
  adBlockEnabled = Boolean(enabled);
  if (windowState && windowState.deck) {
    windowState.deck.adBlockEnabled = adBlockEnabled;
    scheduleWindowStateSave();
  }
  if (adBlockEnabled && bandcampView && bandcampView.webContents && !bandcampView.webContents.isDestroyed()) {
    try {
      const curUrl = bandcampView.webContents.getURL() || '';
      const host = new URL(curUrl).hostname.toLowerCase();
      if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
        bandcampView.webContents.executeJavaScript(webVideoEngine.getYouTubeCosmeticAdBlockScript(), true).catch(() => {});
      }
    } catch {}
  }
  if (deckWindow && !deckWindow.isDestroyed()) {
    deckWindow.webContents.send('deck:adblock-stats', {
      enabled: adBlockEnabled,
      blockedCount: adBlockBlockedCount
    });
  }
  return { ok: true, enabled: adBlockEnabled, blockedCount: adBlockBlockedCount };
});

ipcMain.handle('deck:bc-view-set-bounds', (_e, opts = {}) => {
  if (!deckWindow || deckWindow.isDestroyed()) return { ok: false };
  const visible = Boolean(opts.visible);
  if (!visible) {
    if (bandcampView && bandcampView.webContents && !bandcampView.webContents.isDestroyed()) {
      bandcampView.setVisible(false);
    }
    return { ok: true, visible: false };
  }
  const view = ensureBandcampView();
  if (!view) return { ok: false };
  const x = Math.max(0, Math.round(Number(opts.x) || 0));
  const y = Math.max(0, Math.round(Number(opts.y) || 0));
  const width = Math.max(100, Math.round(Number(opts.width) || 400));
  const height = Math.max(100, Math.round(Number(opts.height) || 300));
  view.setBounds({ x, y, width, height });
  view.setVisible(true);
  sendBcViewState();
  return { ok: true, visible: true };
});

ipcMain.handle('deck:bc-view-nav', (_e, opts = {}) => {
  const view = ensureBandcampView();
  if (!view) return { ok: false };
  const wc = view.webContents;
  const action = String(opts.action || '');
  if (action === 'back') {
    if (wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack()) {
      if (wc.navigationHistory) wc.navigationHistory.goBack();
      else wc.goBack();
    }
  } else if (action === 'forward') {
    if (wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward()) {
      if (wc.navigationHistory) wc.navigationHistory.goForward();
      else wc.goForward();
    }
  } else if (action === 'reload') {
    wc.reload();
  } else if (action === 'home') {
    wc.loadURL(BANDCAMP_HOME);
  } else if (action === 'youtube') {
    wc.loadURL('https://www.youtube.com/');
  } else if (action === 'ytmusic') {
    wc.loadURL('https://music.youtube.com/');
  } else if (action === 'vimeo') {
    wc.loadURL('https://vimeo.com/watch');
  } else if (action === 'url' && opts.url) {
    const target = webVideoEngine.normalizeNavInput(opts.url);
    if (target) wc.loadURL(target);
  }
  return { ok: true };
});

ipcMain.handle('deck:bc-view-pause-media', async () => {
  if (!bandcampView || !bandcampView.webContents || bandcampView.webContents.isDestroyed()) {
    return { ok: false };
  }
  try {
    await bandcampView.webContents.executeJavaScript(
      `(() => { document.querySelectorAll('video, audio').forEach((m) => { try { m.pause(); } catch {} }); return true; })()`,
      true
    );
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('deck:bc-view-get-url', () => {
  if (!bandcampView || !bandcampView.webContents || bandcampView.webContents.isDestroyed()) {
    return { ok: false, url: '' };
  }
  return {
    ok: true,
    url: bandcampView.webContents.getURL() || '',
    title: bandcampView.webContents.getTitle() || ''
  };
});

// Web Video & YouTube Engine IPC (yt-dlp status, one-click installer, URL/playlist resolver, search, subtitles, SponsorBlock)
ipcMain.handle('deck:web-ytdlp-status', async () => {
  return webVideoEngine.getYtDlpStatus(USER_DATA_DIR);
});

ipcMain.handle('deck:web-ytdlp-install', async () => {
  return webVideoEngine.installOrUpdateYtDlp(USER_DATA_DIR, (info) => {
    if (deckWindow && !deckWindow.isDestroyed()) {
      deckWindow.webContents.send('deck:web-ytdlp-progress', info);
    }
  });
});

ipcMain.handle('deck:web-resolve-url', async (_e, opts = {}) => {
  const url = String(opts?.url || '').trim();
  const quality = webVideoEngine.sanitizeQuality(opts?.quality || 'auto');
  const res = await webVideoEngine.resolveWebUrl(url, {
    quality,
    audioOnly: Boolean(opts?.audioOnly) || quality === 'audio',
    singleOnly: Boolean(opts?.singleOnly),
    playlistLimit: Number(opts?.playlistLimit) || 50,
    userDataDir: USER_DATA_DIR
  });
  if (res?.ok && Array.isArray(res.tracks)) {
    res.tracks.forEach((tr) => registerWebTrackEntry(tr));
    if (res.tracks.length === 1 && res.rawInfo) {
      const lowSpec = Boolean(opts?.lowSpec);
      const lang = getPreferredAudioLang();
      const plan = webVideoEngine.selectPlayableFormats(res.rawInfo, quality, lowSpec, lang);
      if (plan) {
        const cacheKey = `${res.tracks[0].webUrl}|${quality}|${lowSpec ? 1 : 0}|${lang}`;
        webStreamPlanCache.set(cacheKey, {
          ok: true,
          plan,
          duration: res.tracks[0].duration || 0,
          subtitle: res.tracks[0].webSubtitle || null,
          audioLangs: res.tracks[0].webAudioLangs || [],
          chapters: res.tracks[0].chapters || [],
          expiresAt: Date.now() + 12 * 60 * 1000
        });
      }
    }
    delete res.rawInfo;
  }
  return res;
});

ipcMain.handle('deck:web-search', async (_e, opts = {}) => {
  return webVideoEngine.searchWebVideos(opts?.query || '', {
    limit: Number(opts?.limit) || 12,
    userDataDir: USER_DATA_DIR
  });
});

ipcMain.handle('deck:web-fetch-subtitle', async (_e, opts = {}) => {
  const webId = String(opts?.webId || '').trim();
  const webUrl = String(opts?.webUrl || '').trim();
  let subEntry = opts?.subtitle && opts.subtitle.url ? opts.subtitle : null;
  if (!subEntry && webId && webStreamRegistry.has(webId)) {
    subEntry = webStreamRegistry.get(webId)?.subtitle || null;
  }
  if (!subEntry && webUrl && webVideoEngine.isHttpUrl(webUrl)) {
    const resolved = await getOrResolveWebPlan(webUrl, opts?.quality || 'auto', Boolean(opts?.lowSpec));
    if (resolved?.subtitle) subEntry = resolved.subtitle;
  }
  if (!subEntry) return { ok: false };
  return webVideoEngine.fetchWebSubtitleVtt(subEntry);
});

ipcMain.handle('deck:web-sponsorblock', async (_e, opts = {}) => {
  return webVideoEngine.fetchSponsorBlockSegments(opts?.url || opts?.videoId || '', opts?.categories);
});

ipcMain.handle('deck:ext-list', () => {
  return { ok: true, extensions: listBrowserExtensions() };
});

ipcMain.handle('deck:ext-add', async () => {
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
  if (!Array.isArray(settings.browserExtensionDirs)) settings.browserExtensionDirs = [];
  if (!settings.browserExtensionDirs.includes(resolvedDir)) {
    settings.browserExtensionDirs.push(resolvedDir);
    saveSettings();
  }
  return { ok: true, extension: res.extension, extensions: listBrowserExtensions() };
});

ipcMain.handle('deck:ext-remove', async (_e, opts = {}) => {
  const targetPath = opts?.path ? path.resolve(String(opts.path)) : '';
  const targetId = String(opts?.id || '').trim();
  const ses = session.fromPartition(PARTITION);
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
  if (Array.isArray(settings.browserExtensionDirs)) {
    settings.browserExtensionDirs = settings.browserExtensionDirs.filter((d) => {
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

ipcMain.handle('bc:pop-in-to-deck', (_e) => {
  const url = (mainWindow && !mainWindow.isDestroyed())
    ? (mainWindow.webContents.getURL() || BANDCAMP_HOME)
    : BANDCAMP_HOME;
  if (mainWindow && !mainWindow.isDestroyed()) {
    hideWindowSafely(mainWindow);
  }
  if (!deckWindow || deckWindow.isDestroyed()) {
    createDeckWindow();
  }
  if (deckWindow && !deckWindow.isDestroyed()) {
    if (deckWindow.isMinimized()) deckWindow.restore();
    deckWindow.show();
    deckWindow.focus();
    const view = ensureBandcampView();
    if (view && url && isBandcampUrl(url) && view.webContents.getURL() !== url) {
      view.webContents.loadURL(url);
    }
    deckWindow.webContents.send('deck:activate-bandcamp-tab');
  }
  return { ok: true, url };
});

ipcMain.handle('deck:bc-view-popout', () => {
  const url = (bandcampView && bandcampView.webContents && !bandcampView.webContents.isDestroyed())
    ? (bandcampView.webContents.getURL() || BANDCAMP_HOME)
    : BANDCAMP_HOME;
  if (bandcampView) bandcampView.setVisible(false);
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    if (url && isBandcampUrl(url) && mainWindow.webContents.getURL() !== url) {
      mainWindow.loadURL(url);
    }
  }
  return { ok: true, url };
});

ipcMain.handle('deck:get-app-update', () => {
    appUpdateState.dismissedVersion = String(settings?.dismissedAppUpdateVersion || '');
    if (appUpdateState.latestVersion && appUpdateState.latestVersion === appUpdateState.dismissedVersion) {
      appUpdateState.available = false;
    }
    return appUpdateState;
  });
  ipcMain.handle('deck:check-app-update', () => checkAppUpdate(true));
  ipcMain.handle('deck:dismiss-app-update', (_event, ver) => {
    const v = String(ver || appUpdateState.latestVersion || '').trim();
    if (v) {
      settings.dismissedAppUpdateVersion = v;
      try { writeJsonAtomic(SETTINGS_PATH, settings); } catch {}
      appUpdateState.dismissedVersion = v;
      appUpdateState.available = false;
      broadcastAppUpdateState();
    }
    return appUpdateState;
  });
  ipcMain.handle('deck:open-app-update', () => {
    const target = String(appUpdateState.assetUrl || appUpdateState.releaseUrl || APP_RELEASES_PAGE);
    if (target.startsWith('https://github.com/ArchKaine/')) {
      shell.openExternal(target);
      return true;
    }
    return false;
  });

  ipcMain.handle('deck:download-app-update', async () => {
    initAutoUpdater();
    if (autoUpdaterRef && appUpdateState.canAutoUpdate) {
      if (appUpdateState.status === 'downloading' || appUpdateState.status === 'downloaded') {
        return { ok: true, mode: 'auto', status: appUpdateState.status };
      }
      appUpdateState.status = 'downloading';
      appUpdateState.progress = 0;
      appUpdateState.error = '';
      broadcastAppUpdateState();
      autoUpdaterRef.downloadUpdate().catch((err) => {
        appUpdateState.status = 'error';
        appUpdateState.error = String(err?.message || err || 'Download failed');
        broadcastAppUpdateState();
      });
      return { ok: true, mode: 'auto' };
    }
    const target = String(appUpdateState.assetUrl || appUpdateState.releaseUrl || APP_RELEASES_PAGE);
    if (target.startsWith('https://github.com/ArchKaine/')) {
      shell.openExternal(target);
      return { ok: true, mode: 'external', url: target };
    }
    return { ok: false, error: 'No valid download URL available.' };
  });

  ipcMain.handle('deck:install-app-update', () => {
    if (autoUpdaterRef && appUpdateState.status === 'downloaded') {
      isQuitting = true;
      setImmediate(() => autoUpdaterRef.quitAndInstall(false, true));
      return { ok: true };
    }
    return { ok: false, error: 'No downloaded update is ready to install.' };
  });

  ipcMain.handle('deck:update-settings', (_event, patch) => {
    if (patch && typeof patch === 'object') {
      if (typeof patch.openDeckOnStart === 'boolean') settings.openDeckOnStart = patch.openDeckOnStart;
      if (typeof patch.browserStartMode === 'string' && VALID_BROWSER_START_MODES.has(patch.browserStartMode)) {
        settings.browserStartMode = patch.browserStartMode;
      }
      if (typeof patch.preventSuspend === 'boolean') {
        settings.preventSuspend = patch.preventSuspend;
        syncPowerSaveBlocker();
      }
      if (typeof patch.notifyOnTrackChange === 'boolean') {
        settings.notifyOnTrackChange = patch.notifyOnTrackChange;
      }
      if (typeof patch.globalShortcutsEnabled === 'boolean') {
        settings.globalShortcutsEnabled = patch.globalShortcutsEnabled;
        registerGlobalShortcuts();
      }
      if (typeof patch.disableHardwareAcceleration === 'boolean') {
        settings.disableHardwareAcceleration = patch.disableHardwareAcceleration;
      }
      if (patch.shortcuts && typeof patch.shortcuts === 'object') {
        settings.shortcuts = { ...(settings.shortcuts || {}) };
        for (const [act, acc] of Object.entries(patch.shortcuts)) {
          if (typeof acc === 'string') settings.shortcuts[act] = acc.trim();
        }
        registerGlobalShortcuts();
      }
      saveSettings();
      updateTrayMenu();
      if (deckWindow && !deckWindow.isDestroyed()) {
        deckWindow.webContents.send('deck:settings-changed', settings);
      }
    }
    return settings;
  });

  const { LibraryManager } = require('./library-manager');
  const libraryManager = new LibraryManager({
    configDir: app.getPath('userData'),
    buildLocalTracksFromPaths,
    getDialogParent,
    getDeckWindow: () => deckWindow,
    isShaded: () => Boolean(windowState && windowState.deck && windowState.deck.shaded),
    releaseLocalFileHandles,
    getGpuStatus: () => gpuStatus
  });
  activeLibraryManager = libraryManager;
  libraryManager.registerIpc();

  const { PluginManager } = require('./plugin-manager');
  const pluginManager = new PluginManager({
    configDir: app.getPath('userData'),
    getDb: () => getDbManager(app.getPath('userData')),
    getDialogParent
  });
  pluginManager.registerIpc();

  ipcMain.handle('deck:pick-audio-files', async () => {
    const res = await dialog.showOpenDialog(getDialogParent(), {
      title: 'Add Local Audio & Video Files',
      defaultPath: (() => { try { return app.getPath('music'); } catch { return path.join(app.getPath('home'), 'Music'); } })(),
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Media Files (Audio & Video)', extensions: ['mp3', 'flac', 'ogg', 'oga', 'opus', 'wav', 'm4a', 'aac', 'webm', 'mp4', 'm4b', 'aiff', 'aif', 'alac', 'mkv', 'mov', 'm4v', 'avi', 'ogv', 'ts'] },
        { name: 'Audio Files', extensions: ['mp3', 'flac', 'ogg', 'oga', 'opus', 'wav', 'm4a', 'aac', 'm4b', 'aiff', 'aif', 'alac'] },
        { name: 'Video Files', extensions: ['mp4', 'm4v', 'mkv', 'webm', 'mov', 'avi', 'ogv', 'ts'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (res.canceled || !res.filePaths.length) return [];
    return buildLocalTracksFromPaths(res.filePaths);
  });

  ipcMain.handle('deck:find-subtitles', async (_event, videoPath) => {
    if (!videoPath || typeof videoPath !== 'string') return { ok: false };
    try {
      const resolved = path.resolve(videoPath);
      const dir = path.dirname(resolved);
      const base = path.basename(resolved, path.extname(resolved));
      if (!fs.existsSync(dir)) return { ok: false };
      const exactCandidates = [
        path.join(dir, `${base}.vtt`),
        path.join(dir, `${base}.srt`),
        path.join(dir, `${base}.en.vtt`),
        path.join(dir, `${base}.en.srt`)
      ];
      let hit = exactCandidates.find((p) => fs.existsSync(p)) || null;
      if (!hit) {
        const baseLower = base.toLowerCase();
        const entries = fs.readdirSync(dir);
        const fuzzy = entries.find((f) => {
          const low = f.toLowerCase();
          return (low.endsWith('.vtt') || low.endsWith('.srt')) && low.startsWith(baseLower);
        });
        if (fuzzy) hit = path.join(dir, fuzzy);
      }
      if (!hit) return { ok: false };
      const raw = fs.readFileSync(hit, 'utf8');
      return {
        ok: true,
        path: hit,
        label: path.basename(hit),
        vtt: convertSrtToVtt(raw)
      };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('deck:pick-subtitle-file', async () => {
    const res = await dialog.showOpenDialog(getDialogParent(), {
      title: 'Load Subtitle File (.srt / .vtt)',
      properties: ['openFile'],
      filters: [
        { name: 'Subtitle Files', extensions: ['vtt', 'srt'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    try {
      const subPath = res.filePaths[0];
      const raw = fs.readFileSync(subPath, 'utf8');
      return {
        ok: true,
        path: subPath,
        label: path.basename(subPath),
        vtt: convertSrtToVtt(raw)
      };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('deck:read-subtitle-file', async (_event, filePath) => {
    if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) {
      return { ok: false, error: 'Subtitle file not found' };
    }
    const ext = path.extname(filePath).toLowerCase();
    if (ext !== '.srt' && ext !== '.vtt') {
      return { ok: false, error: 'Unsupported subtitle format' };
    }
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      return {
        ok: true,
        path: filePath,
        label: path.basename(filePath),
        vtt: convertSrtToVtt(raw)
      };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('deck:probe-media', async (_event, filePath) => {
    if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) {
      return { ok: false };
    }
    try {
      const { resolveFfmpegCommand } = require('./library-manager');
      const ffmpegBin = findExecutable(['ffmpeg']) || resolveFfmpegCommand();
      return await new Promise((resolve) => {
        const proc = spawn(ffmpegBin, ['-hide_banner', '-i', filePath], {
          stdio: ['ignore', 'ignore', 'pipe'],
          windowsHide: true
        });
        let stderr = '';
        let settled = false;
        const done = (payload) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(payload);
        };
        const timer = setTimeout(() => {
          try { proc.kill('SIGKILL'); } catch {}
          done({ ok: false, error: 'probe timeout' });
        }, 6000);
        proc.stderr.on('data', (d) => {
          stderr += d.toString('utf8');
          if (stderr.length > 32768) stderr = stderr.slice(-32768);
        });
        proc.on('error', (err) => done({ ok: false, error: err?.message || String(err) }));
        proc.on('close', () => {
          const duration = parseFfmpegDurationSec(stderr);
          const hasVideo = /Stream\s+#\d+:\d+[^:\n]*:\s*Video:/i.test(stderr);
          const resMatch = stderr.match(/Video:[^\n]*?,\s*(\d{2,5})x(\d{2,5})/);
          done({
            ok: true,
            duration,
            hasVideo,
            width: resMatch ? parseInt(resMatch[1], 10) : 0,
            height: resMatch ? parseInt(resMatch[2], 10) : 0
          });
        });
      });
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('deck:pick-audio-folder', async () => {
    const res = await dialog.showOpenDialog(getDialogParent(), {
      title: 'Add Music Folder',
      defaultPath: (() => { try { return app.getPath('music'); } catch { return path.join(app.getPath('home'), 'Music'); } })(),
      properties: ['openDirectory', 'multiSelections']
    });
    if (res.canceled || !res.filePaths.length) return [];
    return buildLocalTracksFromPaths(res.filePaths);
  });

  ipcMain.handle('deck:register-paths', (_event, paths) => {
    if (!Array.isArray(paths) || !paths.length) return [];
    const results = [];
    const regularPaths = [];
    for (const p of paths) {
      if (typeof p !== 'string' || !p) continue;
      if (/\.(m3u|m3u8)$/i.test(p) && fs.existsSync(p)) {
        try {
          results.push(...parseM3uPlaylist(p));
        } catch (err) {
          console.warn('[M3U] Failed to parse dropped playlist:', err);
        }
      } else {
        regularPaths.push(p);
      }
    }
    if (regularPaths.length) {
      results.push(...buildLocalTracksFromPaths(regularPaths));
    }
    return results;
  });

  ipcMain.handle('deck:import-m3u', async () => {
    const res = await dialog.showOpenDialog(getDialogParent(), {
      title: 'Import M3U / M3U8 Playlist',
      defaultPath: (() => { try { return app.getPath('music'); } catch { return path.join(app.getPath('home'), 'Music'); } })(),
      properties: ['openFile'],
      filters: [{ name: 'Playlists', extensions: ['m3u', 'm3u8'] }]
    });
    if (res.canceled || !res.filePaths.length) return [];
    try {
      return parseM3uPlaylist(res.filePaths[0]);
    } catch (err) {
      dialog.showErrorBox('Playlist Import Failed', String(err?.message || err));
      return [];
    }
  });

  // --- Lyrics, Winamp .wsz Skin, and Winamp .eqf EQ Preset Handlers ---
  const parseLrcLines = (rawText) => {
    const lines = [];
    const re = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    for (const rawLine of String(rawText || '').split(/\r?\n/)) {
      const times = [];
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(rawLine)) !== null) {
        const min = parseInt(m[1], 10);
        const sec = parseInt(m[2], 10);
        const frac = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) / 1000 : 0;
        times.push(min * 60 + sec + frac);
      }
      if (!times.length) continue;
      const text = rawLine.replace(re, '').trim();
      for (const t of times) lines.push({ time: t, text });
    }
    lines.sort((a, b) => a.time - b.time);
    return lines;
  };

  ipcMain.handle('deck:read-lyrics', async (_event, filePath) => {
    if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) {
      return { ok: false, text: '', synced: [], source: '' };
    }
    try {
      const ext = path.extname(filePath);
      const lrcPath = ext ? filePath.slice(0, -ext.length) + '.lrc' : `${filePath}.lrc`;
      if (fs.existsSync(lrcPath)) {
        const rawBuf = fs.readFileSync(lrcPath);
        let raw = '';
        if (rawBuf.length >= 2 && rawBuf[0] === 0xff && rawBuf[1] === 0xfe) {
          raw = rawBuf.subarray(2).toString('utf16le');
        } else {
          raw = rawBuf.toString('utf8').replace(/^\uFEFF/, '');
        }
        const synced = parseLrcLines(raw);
        if (raw.trim()) {
          return { ok: true, source: 'lrc', text: raw.trim(), synced };
        }
      }
    } catch { /* fall through to embedded tags */ }

    try {
      const res = await extractEmbeddedLyrics(filePath);
      if (res.ok && (res.text || (Array.isArray(res.synced) && res.synced.length))) {
        const synced = (Array.isArray(res.synced) && res.synced.length)
          ? res.synced
          : parseLrcLines(res.text);
        return {
          ok: true,
          source: synced.length ? 'embedded-lrc' : 'embedded',
          text: res.text || synced.map((l) => l.text).join('\n'),
          synced
        };
      }
    } catch { /* ignore */ }
    return { ok: false, text: '', synced: [], source: '' };
  });

  ipcMain.handle('deck:import-wsz', async (_event, inputPath) => {
    let filePath = typeof inputPath === 'string' ? inputPath : '';
    if (!filePath) {
      const res = await dialog.showOpenDialog(getDialogParent(), {
        title: 'Import Winamp Skin (.wsz)',
        filters: [
          { name: 'Winamp Skins', extensions: ['wsz', 'zip'] },
          { name: 'All Files', extensions: ['*'] }
        ],
        properties: ['openFile']
      });
      if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
      filePath = res.filePaths[0];
    }
    if (!fs.existsSync(filePath)) return { ok: false, error: 'Skin file not found.' };

    try {
      const data = parseWszSkin(filePath);
      if (!data.ok) return { ok: false, error: data.error || 'Could not parse skin archive.' };
      const name = path.basename(filePath, path.extname(filePath));
      return { ok: true, name, filePath, pledit: data.pledit || {}, visColors: data.visColors || [] };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  });

  ipcMain.handle('deck:import-eqf', async (_event, inputPath) => {
    let filePath = typeof inputPath === 'string' ? inputPath : '';
    if (!filePath) {
      const res = await dialog.showOpenDialog(getDialogParent(), {
        title: 'Import Winamp EQ Preset (.eqf)',
        filters: [
          { name: 'Winamp EQ Presets', extensions: ['eqf'] },
          { name: 'All Files', extensions: ['*'] }
        ],
        properties: ['openFile']
      });
      if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
      filePath = res.filePaths[0];
    }
    if (!fs.existsSync(filePath)) return { ok: false, error: 'EQF file not found.' };

    try {
      const buf = fs.readFileSync(filePath);
      const header = buf.subarray(0, 31).toString('latin1');
      if (!header.startsWith('Winamp EQ library file v1.1')) {
        return { ok: false, error: 'Not a valid Winamp .eqf v1.1 file.' };
      }
      const presets = [];
      const fallbackName = path.basename(filePath, path.extname(filePath));
      const byteToDb = (b) => {
        const clamped = Math.max(0, Math.min(63, b));
        return Math.round(((31.5 - clamped) / 31.5) * 12 * 10) / 10;
      };
      for (let off = 31; off + 268 <= buf.length; off += 268) {
        const nameBuf = buf.subarray(off, off + 257);
        const nul = nameBuf.indexOf(0);
        const rawName = (nul >= 0 ? nameBuf.subarray(0, nul) : nameBuf).toString('latin1').trim();
        const bands = [];
        for (let i = 0; i < 10; i++) bands.push(byteToDb(buf[off + 257 + i]));
        const preamp = byteToDb(buf[off + 267]);
        presets.push({ name: rawName || fallbackName, preamp, bands });
      }
      if (!presets.length) return { ok: false, error: 'No EQ presets found inside file.' };
      return { ok: true, presets };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  });

  // --- Waveform Scrubber Cache & Extractor ---
  const WAVEFORM_CACHE_PATH = path.join(USER_DATA_DIR, 'waveform-cache.json');
  let waveformCache = null;

  const loadWaveformCache = () => {
    if (!waveformCache) {
      const raw = readJsonFile(WAVEFORM_CACHE_PATH, {});
      waveformCache = (raw && typeof raw === 'object') ? raw : {};
    }
    return waveformCache;
  };

  const saveWaveformCache = () => {
    if (!waveformCache) return;
    const keys = Object.keys(waveformCache);
    if (keys.length > 600) {
      for (const k of keys.slice(0, keys.length - 500)) delete waveformCache[k];
    }
    writeJsonAtomic(WAVEFORM_CACHE_PATH, waveformCache);
  };

  const getWaveformKey = (filePath) => {
    try {
      const st = fs.statSync(filePath);
      return `${filePath}|${st.size}|${Math.floor(st.mtimeMs)}`;
    } catch {
      return '';
    }
  };

  const extractPeaksViaFfmpeg = (filePath, numBars = 140) => new Promise((resolve) => {
    const { spawn } = require('node:child_process');
    let settled = false;
    const finish = (val) => { if (!settled) { settled = true; resolve(val); } };
    try {
      const ffmpegBin = findExecutable(['ffmpeg']) || 'ffmpeg';
      const proc = spawn(ffmpegBin, [
        '-v', 'error', '-i', filePath,
        '-ac', '1', '-ar', '2000', '-f', 'f32le', 'pipe:1'
      ], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });

      const chunks = [];
      let totalBytes = 0;
      const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(null); }, 8000);

      proc.stdout.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes <= 48 * 1024 * 1024) chunks.push(chunk);
      });
      proc.on('error', () => { clearTimeout(timer); finish(null); });
      proc.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0 || totalBytes < 16) return finish(null);
        const buf = Buffer.concat(chunks);
        const samples = Math.floor(buf.length / 4);
        if (samples < numBars) return finish(null);
        const step = samples / numBars;
        const rawPeaks = new Array(numBars);
        let maxVal = 0.001;
        for (let i = 0; i < numBars; i++) {
          const start = Math.floor(i * step);
          const end = Math.min(samples, Math.floor((i + 1) * step));
          let peak = 0;
          for (let j = start; j < end; j++) {
            const v = Math.abs(buf.readFloatLE(j * 4));
            if (v > peak) peak = v;
          }
          rawPeaks[i] = peak;
          if (peak > maxVal) maxVal = peak;
        }
        const norm = rawPeaks.map((v) => Math.round(Math.max(0.06, Math.min(1, v / maxVal)) * 1000) / 1000);
        finish(norm);
      });
    } catch {
      finish(null);
    }
  });

  ipcMain.handle('deck:get-waveform', async (_event, filePath) => {
    if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) {
      return { ok: false };
    }
    const key = getWaveformKey(filePath);
    if (!key) return { ok: false };
    const db = getDbManager(USER_DATA_DIR);
    const cachedPeaks = db.getWaveform(key);
    if (cachedPeaks) {
      return { ok: true, peaks: cachedPeaks, cached: true };
    }
    const peaks = await extractPeaksViaFfmpeg(filePath, 140);
    if (peaks) {
      db.saveWaveform(key, peaks);
      return { ok: true, peaks, cached: false };
    }
    return { ok: false, needsClientDecode: true };
  });

  ipcMain.handle('deck:save-waveform', (_event, { filePath, peaks }) => {
    if (!filePath || !Array.isArray(peaks) || !peaks.length) return false;
    const key = getWaveformKey(filePath);
    if (!key) return false;
    const db = getDbManager(USER_DATA_DIR);
    const norm = peaks.slice(0, 200).map((v) => Math.round(Math.max(0.05, Math.min(1, Number(v) || 0.05)) * 1000) / 1000);
    return db.saveWaveform(key, norm);
  });

  // --- EQ Pack Export / Import ---
  ipcMain.handle('deck:export-eq-pack', async (_event, pack) => {
    const res = await dialog.showSaveDialog(getDialogParent(), {
      title: 'Export EQ Preset Pack',
      defaultPath: path.join(app.getPath('home'), 'bandcamp-eq-pack.json'),
      filters: [{ name: 'EQ Preset Pack (JSON)', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    try {
      const payload = {
        format: 'bandcamp-eq-pack',
        version: 1,
        exportedAt: new Date().toISOString(),
        customPresets: (pack && typeof pack.customPresets === 'object') ? pack.customPresets : {},
        albumPins: (pack && typeof pack.albumPins === 'object') ? pack.albumPins : {},
        genreOverrides: (pack && typeof pack.genreOverrides === 'object') ? pack.genreOverrides : {}
      };
      fs.writeFileSync(res.filePath, JSON.stringify(payload, null, 2), 'utf8');
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  });

  ipcMain.handle('deck:import-eq-pack', async () => {
    const res = await dialog.showOpenDialog(getDialogParent(), {
      title: 'Import EQ Preset Pack',
      filters: [{ name: 'EQ Preset Pack (JSON)', extensions: ['json'] }],
      properties: ['openFile']
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    try {
      const parsed = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8'));
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: 'Invalid JSON file.' };
      }
      return {
        ok: true,
        customPresets: (parsed.customPresets && typeof parsed.customPresets === 'object') ? parsed.customPresets : {},
        albumPins: (parsed.albumPins && typeof parsed.albumPins === 'object') ? parsed.albumPins : {},
        genreOverrides: (parsed.genreOverrides && typeof parsed.genreOverrides === 'object') ? parsed.genreOverrides : {}
      };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  });

  // --- Browser Enhancer Nav, Dark Mode, Local Playback & ~/Downloads Watcher ---
  ipcMain.on('bc:nav-back', (event) => {
    const wc = event.sender;
    if (wc && !wc.isDestroyed() && wc.navigationHistory?.canGoBack?.()) wc.navigationHistory.goBack();
    else if (wc && !wc.isDestroyed() && wc.canGoBack?.()) wc.goBack();
  });
  ipcMain.on('bc:nav-forward', (event) => {
    const wc = event.sender;
    if (wc && !wc.isDestroyed() && wc.navigationHistory?.canGoForward?.()) wc.navigationHistory.goForward();
    else if (wc && !wc.isDestroyed() && wc.canGoForward?.()) wc.goForward();
  });
  ipcMain.on('bc:nav-reload', (event) => {
    const wc = event.sender;
    if (wc && !wc.isDestroyed()) wc.reload();
  });
  ipcMain.on('bc:nav-go', (event, rawUrl) => {
    const wc = event.sender;
    if (!wc || wc.isDestroyed() || typeof rawUrl !== 'string') return;
    try {
      const u = new URL(rawUrl);
      if (u.protocol === 'https:' || u.protocol === 'http:') wc.loadURL(u.toString());
    } catch { /* ignore invalid URL */ }
  });
  ipcMain.handle('bc:nav-state', (event) => {
    const wc = event.sender;
    if (!wc || wc.isDestroyed()) return { canGoBack: false, canGoForward: false, url: '' };
    return {
      canGoBack: Boolean(wc.navigationHistory?.canGoBack?.() ?? wc.canGoBack?.()),
      canGoForward: Boolean(wc.navigationHistory?.canGoForward?.() ?? wc.canGoForward?.()),
      url: wc.getURL() || ''
    };
  });
  ipcMain.on('bc:focus-deck', () => {
    if (!deckWindow || deckWindow.isDestroyed()) createDeckWindow();
    if (deckWindow && !deckWindow.isDestroyed()) {
      if (deckWindow.isMinimized()) deckWindow.restore();
      deckWindow.show();
      deckWindow.focus();
    }
  });
  ipcMain.handle('bc:get-browser-prefs', () => {
    const saved = readJsonFile(SETTINGS_PATH, {});
    const wszAccent = windowState?.deck?.wszSkin?.pledit?.current || '';
    return {
      darkMode: Boolean(saved?.browserDarkMode),
      accentHex: /^#[0-9a-f]{6}$/i.test(wszAccent) ? wszAccent : '#1da0c3'
    };
  });
  ipcMain.handle('bc:set-browser-dark-mode', (_event, enabled) => {
    const saved = readJsonFile(SETTINGS_PATH, {});
    const next = { ...(saved && typeof saved === 'object' ? saved : {}), browserDarkMode: Boolean(enabled) };
    writeJsonAtomic(SETTINGS_PATH, next);
    if (typeof settings === 'object' && settings) settings.browserDarkMode = Boolean(enabled);
    return { ok: true, darkMode: Boolean(enabled) };
  });
  ipcMain.on('bc:play-local-paths', (_event, payload) => {
    const paths = Array.isArray(payload?.paths) ? payload.paths : [];
    if (!paths.length) return;
    if (!deckWindow || deckWindow.isDestroyed()) createDeckWindow();
    const sendCmd = () => {
      if (deckWindow && !deckWindow.isDestroyed()) {
        deckWindow.webContents.send('bc:command', {
          type: 'play-local-paths',
          paths,
          mode: payload?.mode || 'play'
        });
      }
    };
    if (deckWindow && !deckWindow.isDestroyed()) {
      if (deckWindow.webContents.isLoading()) deckWindow.webContents.once('did-finish-load', sendCmd);
      else sendCmd();
    }
  });

  // OS-only ~/Downloads .zip watcher (never touches Bandcamp servers)
  if (!global.__bchDownloadsWatcherStarted) {
    global.__bchDownloadsWatcherStarted = true;
    try {
      const downloadsDir = app.getPath('downloads');
      if (downloadsDir && fs.existsSync(downloadsDir)) {
        const seenZips = new Map();
        const zipTimers = new Map();
        const checkZipCandidate = (zipPath, retried = false) => {
          if (!zipPath || !/\.zip$/i.test(zipPath) || !fs.existsSync(zipPath)) return;
          let st;
          try { st = fs.statSync(zipPath); } catch { return; }
          if (!st.isFile() || st.size < 1024) return;
          const sig = `${st.size}:${Math.floor(st.mtimeMs)}`;
          if (seenZips.get(zipPath) === sig) return;

          const info = inspectAudioZip(zipPath);
          if (!info.ok) {
            if (!retried) {
              clearTimeout(zipTimers.get(zipPath));
              zipTimers.set(zipPath, setTimeout(() => {
                zipTimers.delete(zipPath);
                checkZipCandidate(zipPath, true);
              }, 1500));
            }
            return;
          }
          seenZips.set(zipPath, sig);
          if (info.audioCount > 0 && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('bc:download-zip-detected', {
              zipPath,
              fileName: path.basename(zipPath),
              audioCount: info.audioCount
            });
          }
        };

        downloadsWatcher = fs.watch(downloadsDir, (_evt, filename) => {
          if (!filename || !/\.zip$/i.test(String(filename))) return;
          const full = path.join(downloadsDir, String(filename));
          clearTimeout(zipTimers.get(full));
          zipTimers.set(full, setTimeout(() => {
            zipTimers.delete(full);
            checkZipCandidate(full, false);
          }, 1800));
        });
        downloadsWatcher.on('error', () => {
          try { downloadsWatcher?.close(); } catch {}
          downloadsWatcher = null;
        });
      }
    } catch { /* ignore watcher failure */ }
  }

  // --- Parametric AutoEQ / EqualizerAPO (.txt) Importer ---
  ipcMain.handle('deck:import-autoeq', async () => {
    const res = await dialog.showOpenDialog(getDialogParent(), {
      title: 'Import AutoEQ / EqualizerAPO Profile (.txt)',
      filters: [{ name: 'AutoEQ / EqualizerAPO Profile', extensions: ['txt'] }],
      properties: ['openFile']
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    try {
      const filePath = res.filePaths[0];
      const raw = fs.readFileSync(filePath, 'utf8');
      let preamp = 0;
      const filters = [];
      for (const line of raw.split(/\r?\n/)) {
        const preMatch = line.match(/^\s*Preamp:\s*([+-]?\d+(?:\.\d+)?)\s*dB/i);
        if (preMatch) {
          preamp = Number(preMatch[1]) || 0;
          continue;
        }
        const fMatch = line.match(
          /^\s*Filter\s+\d+:\s*ON\s+(PK|LSC|HSC|LS|HS|LP|HP)\s+Fc\s+(\d+(?:\.\d+)?)\s*Hz(?:\s+Gain\s+([+-]?\d+(?:\.\d+)?)\s*dB)?(?:\s+Q\s+(\d+(?:\.\d+)?))?/i
        );
        if (fMatch) {
          const code = fMatch[1].toUpperCase();
          const typeMap = {
            PK: 'peaking',
            LSC: 'lowshelf',
            LS: 'lowshelf',
            HSC: 'highshelf',
            HS: 'highshelf',
            LP: 'lowpass',
            HP: 'highpass'
          };
          const freq = Number(fMatch[2]);
          const gain = fMatch[3] !== undefined ? Number(fMatch[3]) : 0;
          const q = fMatch[4] !== undefined ? Number(fMatch[4]) : 1.41;
          if (Number.isFinite(freq) && freq > 10 && freq < 24000) {
            filters.push({ type: typeMap[code] || 'peaking', freq, gain, q });
          }
        }
      }
      if (!filters.length) {
        return { ok: false, error: 'No valid EqualizerAPO Filter lines found in file.' };
      }
      const name = path.basename(filePath, path.extname(filePath));
      return { ok: true, name, preamp, filters };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  });

  ipcMain.handle('deck:export-m3u', async (_event, { tracks, defaultName }) => {
    if (!Array.isArray(tracks) || !tracks.length) return { ok: false };
    const safeName = String(defaultName || 'bandcamp-queue').replace(/[^a-z0-9._-]+/gi, '_') + '.m3u8';
    const res = await dialog.showSaveDialog(getDialogParent(), {
      title: 'Export M3U8 Playlist',
      defaultPath: path.join((() => { try { return app.getPath('music'); } catch { return path.join(app.getPath('home'), 'Music'); } })(), safeName),
      filters: [{ name: 'Extended M3U Playlist', extensions: ['m3u8'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false };

    const lines = ['#EXTM3U'];
    for (const t of tracks) {
      const dur = Math.round(Number(t.duration) || -1);
      const label = `${t.artist ? `${t.artist} - ` : ''}${t.title || 'Track'}`;
      const target = t.isLocal && t.localPath ? t.localPath : (t.streamUrl || '');
      if (!target) continue;
      lines.push(`#EXTINF:${dur},${label}`);
      lines.push(target);
    }

    fs.writeFileSync(res.filePath, lines.join('\n') + '\n', 'utf8');
    return { ok: true, filePath: res.filePath };
  });

  ipcMain.on('deck:ping-play-stat', (_event, track) => {
    pingBandcampPlayStat(track);
  });

  ipcMain.handle('deck:refresh-stream-url', (_event, releaseUrl) =>
    refreshBandcampStreams(releaseUrl)
  );

  ipcMain.handle('deck:projectm-status', () => getProjectMStatus());
  ipcMain.handle('deck:projectm-toggle', () => toggleProjectM());
  ipcMain.handle('deck:projectm-pick-bin', () => pickProjectMBinary());
  ipcMain.handle('deck:projectm-install', (_event, mode) => installProjectM(mode));
  ipcMain.handle('deck:projectm-rescan', () => emitProjectMStatus());
  ipcMain.handle('deck:projectm-verify-audio', async () => { await verifyProjectMLoopback(true); return getProjectMStatus(); });
  ipcMain.handle('deck:projectm-open-presets', () => {
    const dir = findPresetDir();
    if (dir) {
      shell.openPath(dir);
      return true;
    }
    return false;
  });
  ipcMain.handle('deck:open-qpwgraph', () => openQpwgraph());
  ipcMain.handle('deck:projectm-command', (_e, payload) => sendProjectMCommand(payload));
  ipcMain.handle('deck:projectm-list-presets', (_e, force) => listProjectMPresets(Boolean(force)));
  ipcMain.on('deck:check-updates', () => checkForUpdatesFromTray());
}

function createTray() {
  if (!fs.existsSync(ICON_PATH)) return;

  let trayIcon = ICON_PATH;
  if (process.platform === 'darwin') {
    try {
      const base = nativeImage.createFromPath(ICON_PATH);
      if (base && !base.isEmpty()) {
        const img = nativeImage.createEmpty();
        const r1 = base.resize({ width: 18, height: 18, quality: 'best' });
        const r2 = base.resize({ width: 36, height: 36, quality: 'best' });
        img.addRepresentation({ scaleFactor: 1.0, buffer: r1.toPNG() });
        img.addRepresentation({ scaleFactor: 2.0, buffer: r2.toPNG() });
        if (!img.isEmpty()) trayIcon = img;
      }
    } catch {}
  } else if (process.platform === 'win32') {
    try {
      const base = nativeImage.createFromPath(ICON_PATH);
      if (base && !base.isEmpty()) {
        const img = nativeImage.createEmpty();
        const r1 = base.resize({ width: 16, height: 16, quality: 'best' });
        const r2 = base.resize({ width: 32, height: 32, quality: 'best' });
        img.addRepresentation({ scaleFactor: 1.0, buffer: r1.toPNG() });
        img.addRepresentation({ scaleFactor: 2.0, buffer: r2.toPNG() });
        if (!img.isEmpty()) trayIcon = img;
      }
    } catch {}
  }

  tray = new Tray(trayIcon);
  if (process.platform !== 'darwin') {
    tray.on('click', () => {
      if (deckWindow && !deckWindow.isDestroyed()) {
        toggleDeckWindow();
      } else {
        toggleMainWindowVisibility();
      }
    });
  }
  updateTrayMenu();
}

function installBandcampCorsBypass() {
  // Enables Web Audio API (10-band EQ, limiter, spectrum, oscilloscope) on cross-origin
  // Bandcamp (*.bcbits.com / bandcamp.com) and M3U media streams inside Studio Deck
  // without touching non-media requests in the Bandcamp browser window.
  const ses = session.fromPartition(PARTITION);
  ses.webRequest.onHeadersReceived(
    { urls: ['<all_urls>'] },
    (details, callback) => {
      const fromDeck = Boolean(
        deckWindow && !deckWindow.isDestroyed() && details.webContentsId === deckWindow.webContents.id
      );
      const isMedia = details.resourceType === 'media';
      if (!fromDeck && !isMedia) {
        callback({ responseHeaders: details.responseHeaders });
        return;
      }
      const headers = { ...details.responseHeaders };
      for (const k of Object.keys(headers)) {
        const lower = k.toLowerCase();
        if (lower === 'access-control-allow-origin' || lower === 'access-control-allow-credentials') {
          delete headers[k];
        }
      }
      headers['Access-Control-Allow-Origin'] = ['*'];
      callback({ responseHeaders: headers });
    }
  );
}

let adBlockEnabled = true;
let adBlockBlockedCount = 0;
let adBlockStatsTimer = null;

function scheduleAdBlockStatsBroadcast() {
  if (adBlockStatsTimer) return;
  adBlockStatsTimer = setTimeout(() => {
    adBlockStatsTimer = null;
    if (deckWindow && !deckWindow.isDestroyed()) {
      deckWindow.webContents.send('deck:adblock-stats', {
        enabled: adBlockEnabled,
        blockedCount: adBlockBlockedCount
      });
    }
  }, 350);
}

// Unpacked Chrome Extension Loader (e.g., uBlock Origin Lite MV3 / content-script & DNR extensions)
const loadedBrowserExtensions = new Map(); // resolvedDir -> { id, name, version, path, loaded, error }

async function loadSingleBrowserExtension(dirPath) {
  const resolvedDir = path.resolve(String(dirPath || '').trim());
  const manifestPath = path.join(resolvedDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    const errEntry = { id: '', name: path.basename(resolvedDir), version: '', path: resolvedDir, loaded: false, error: 'manifest.json not found in folder' };
    loadedBrowserExtensions.set(resolvedDir, errEntry);
    return { ok: false, error: errEntry.error, extension: errEntry };
  }
  try {
    const ses = session.fromPartition(PARTITION);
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
    const errEntry = { id: '', name: path.basename(resolvedDir), version: '', path: resolvedDir, loaded: false, error: errMsg };
    loadedBrowserExtensions.set(resolvedDir, errEntry);
    return { ok: false, error: errMsg, extension: errEntry };
  }
}

async function loadSavedBrowserExtensions() {
  const dirs = Array.isArray(settings?.browserExtensionDirs) ? settings.browserExtensionDirs : [];
  for (const dir of dirs) {
    try {
      await loadSingleBrowserExtension(dir);
    } catch {}
  }
}

function listBrowserExtensions() {
  const dirs = Array.isArray(settings?.browserExtensionDirs) ? settings.browserExtensionDirs : [];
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

function installSessionAdBlocker() {
  adBlockEnabled = windowState?.deck?.adBlockEnabled !== false;
  const ses = session.fromPartition(PARTITION);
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

function extractLaunchMediaPaths(argv, cwd) {
  if (!Array.isArray(argv)) return [];
  const startIdx = app.isPackaged ? 1 : 2;
  const out = [];
  for (const rawArg of argv.slice(startIdx)) {
    if (!rawArg || typeof rawArg !== 'string' || rawArg.startsWith('-')) continue;
    try {
      const resolved = path.isAbsolute(rawArg) ? path.resolve(rawArg) : path.resolve(cwd || process.cwd(), rawArg);
      if (!fs.existsSync(resolved)) continue;
      const st = fs.statSync(resolved);
      if (st.isDirectory()) {
        out.push(resolved);
      } else if (st.isFile()) {
        const ext = path.extname(resolved).toLowerCase();
        if (AUDIO_EXTENSIONS.has(ext) || ext === '.m3u' || ext === '.m3u8') {
          out.push(resolved);
        }
      }
    } catch {}
  }
  return out;
}

function dispatchOpenFiles(paths) {
  if (!Array.isArray(paths) || !paths.length) return;
  const win = createDeckWindow();
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  const sendCmd = () => {
    if (deckWindow && !deckWindow.isDestroyed()) {
      deckWindow.webContents.send('bc:command', {
        type: 'play-local-paths',
        paths,
        mode: 'play'
      });
    }
  };
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', sendCmd);
  else sendCmd();
}

app.on('second-instance', (_event, commandLine, workingDirectory) => {
  const mediaPaths = extractLaunchMediaPaths(commandLine, workingDirectory);
  if (mediaPaths.length) {
    dispatchOpenFiles(mediaPaths);
  } else {
    focusPreferredWindow();
  }
});

function dispatchMacOpenFiles() {
  if (!pendingMacOpenFiles.length) return;
  const paths = pendingMacOpenFiles.splice(0, pendingMacOpenFiles.length);
  dispatchOpenFiles(paths);
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (!filePath || typeof filePath !== 'string') return;
  pendingMacOpenFiles.push(filePath);
  if (!app.isReady()) return;
  clearTimeout(macOpenFilesTimer);
  macOpenFilesTimer = setTimeout(() => {
    macOpenFilesTimer = null;
    dispatchMacOpenFiles();
  }, 150);
});

function setupMacApplicationMenu() {
  if (process.platform !== 'darwin') return;
  const template = [
    {
      label: app.name || 'OmniDeck Studio',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        {
          label: 'Preferences…',
          accelerator: 'Command+,',
          click: () => {
            showDeckWindow();
            if (deckWindow && !deckWindow.isDestroyed()) {
              const sendOpen = () => {
                if (deckWindow && !deckWindow.isDestroyed()) {
                  deckWindow.webContents.send('bc:command', 'open-prefs');
                }
              };
              if (deckWindow.webContents.isLoading()) deckWindow.webContents.once('did-finish-load', sendOpen);
              else sendOpen();
            }
          }
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'close' },
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { label: 'Show Studio Deck', click: () => showDeckWindow() },
        { label: 'Show Bandcamp Browser', click: () => showMainWindow() },
        { label: 'Center Studio Deck on Primary Screen', click: () => centerDeckWindowOnPrimary() },
        { type: 'separator' },
        { role: 'front' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

if (gotSingleLock) {
  app.whenReady().then(() => {
    loadStore();
    loadLocalFileMaps();
    loadSettings();
    loadWindowState();
    try {
      const feat = typeof app.getGPUFeatureStatus === 'function' ? app.getGPUFeatureStatus() : null;
      gpuStatus = evaluateGpuStatus(feat, null, {
        disableHardwareAcceleration: EARLY_DISABLE_HW_ACCEL,
        forcedCliLowSpec: CLI_LOW_SPEC
      });
      if (typeof app.getGPUInfo === 'function') {
        app.getGPUInfo('basic').then((info) => {
          const next = evaluateGpuStatus(feat, info, {
            disableHardwareAcceleration: EARLY_DISABLE_HW_ACCEL,
            forcedCliLowSpec: CLI_LOW_SPEC
          });
          const changed = next.softwareRendering !== gpuStatus.softwareRendering || next.summary !== gpuStatus.summary;
          gpuStatus = next;
          if (changed && deckWindow && !deckWindow.isDestroyed()) {
            deckWindow.webContents.send('deck:gpu-status-changed', gpuStatus);
          }
        }).catch(() => {});
      }
    } catch {}
    registerLocalAudioProtocol();
    installBandcampCorsBypass();
    installSessionAdBlocker();
    loadSavedBrowserExtensions().catch(() => {});
    registerIpc();
    registerGlobalShortcuts();
    setupMacApplicationMenu();

    console.log(
      `[Startup] Bandcamp Studio Deck v${app.getVersion()} (Electron ${process.versions.electron}, ` +
      `browserStartMode=${settings.browserStartMode}, openDeckOnStart=${settings.openDeckOnStart})`
    );

    pendingMainMaximize = Boolean(windowState.main.isMaximized);

    mainWindow = new BrowserWindow({
      width: windowState.main.width,
      height: windowState.main.height,
      show: false,
      autoHideMenuBar: true,
      title: 'Bandcamp',
      icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
      webPreferences: {
        ...getSharedWebPreferences(),
        backgroundThrottling: false
      }
    });
    setupWindowsWindowChrome(mainWindow);
    mainWindow.on('blur', () => { lastMainBlurAt = Date.now(); });

    mainWindow.on('restore', () => {
      if (pendingMainMaximize && mainWindow && !mainWindow.isDestroyed()) {
        pendingMainMaximize = false;
        mainWindow.maximize();
      }
    });

    const startMode = (!settings.openDeckOnStart && !fs.existsSync(ICON_PATH) && settings.browserStartMode === 'hidden')
      ? 'minimized'
      : settings.browserStartMode;

    mainWindow.once('ready-to-show', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (browserUserRequested || startMode === 'open') {
        mainWindow.show();
        if (pendingMainMaximize) {
          pendingMainMaximize = false;
          mainWindow.maximize();
        }
        if (!settings.openDeckOnStart || browserUserRequested) {
          mainWindow.focus();
        }
      } else if (startMode === 'minimized') {
        if (process.platform === 'darwin' && settings.openDeckOnStart) {
          // Leave hidden on macOS launch when Studio Deck opens to avoid a flash and rogue Dock minimized tile
          return;
        }
        if (process.platform === 'win32') {
          mainWindow.minimize();
          return;
        }
        // Map without stealing focus, then minimize so KWin/Wayland keeps it selectable in the taskbar & Alt+Tab
        mainWindow.once('show', () => {
          setTimeout(() => {
            if (!browserUserRequested && settings.browserStartMode === 'minimized' && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMinimized()) {
              mainWindow.minimize();
            }
            if (settings.openDeckOnStart && deckWindow && !deckWindow.isDestroyed() && deckWindow.isVisible()) {
              deckWindow.focus();
            }
          }, 120);
        });
        mainWindow.showInactive();
      }
      // startMode === 'hidden': leave hidden until opened from Tray, Studio Deck globe icon, or Ctrl+Alt+B
    });

    activeOwnerId = mainWindow.webContents.id;
    wireWindow(mainWindow, true);
    createTray();
    mainWindow.loadURL(BANDCAMP_HOME);

    if (settings.openDeckOnStart) {
      createDeckWindow();
      activeOwnerId = deckWindow.webContents.id;
      updateTrayMenu();
    }
    const cliMediaPaths = extractLaunchMediaPaths(process.argv, process.cwd());
    if (cliMediaPaths.length) {
      pendingMacOpenFiles.push(...cliMediaPaths);
    }
    if (pendingMacOpenFiles.length) {
      dispatchMacOpenFiles();
    }
  });
}


// ---------------------------------------------------------------------------
// PipeWire / PulseAudio System Volume Watcher (event-driven for Contour AUTO)
// ---------------------------------------------------------------------------
let sysVolProc = null;
let sysVolDebounce = null;
let sysVolLast = { supported: false, volume: 1.0, muted: false, source: 'none' };

function broadcastSystemVolume(info) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win && !win.isDestroyed() && win.webContents) {
      win.webContents.send('deck:sys-volume-changed', info);
    }
  }
}

function readSystemVolume() {
  return new Promise((resolve) => {
    if (process.platform !== 'linux') {
      sysVolLast = { supported: false, volume: 1.0, muted: false, source: 'none' };
      resolve(sysVolLast);
      return;
    }
    const p = spawn('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@'], {
      stdio: ['ignore', 'pipe', 'ignore']
    });
    let out = '';
    p.stdout.on('data', (d) => { out += d.toString('utf8'); });
    p.on('error', () => resolve(sysVolLast));
    p.on('close', (code) => {
      if (code === 0) {
        const m = out.match(/Volume:\s*([0-9]+(?:\.[0-9]+)?)/i);
        if (m) {
          const vol = Math.max(0, Math.min(1.5, parseFloat(m[1])));
          const muted = /\[MUTED\]/i.test(out);
          const changed =
            !sysVolLast.supported ||
            Math.abs(sysVolLast.volume - vol) >= 0.005 ||
            sysVolLast.muted !== muted;
          sysVolLast = { supported: true, volume: vol, muted, source: 'wpctl' };
          if (changed) broadcastSystemVolume(sysVolLast);
        }
      }
      resolve(sysVolLast);
    });
  });
}

function startSystemVolumeWatcher() {
  if (process.platform !== 'linux' || sysVolProc) return;
  try {
    const proc = spawn('pactl', ['subscribe'], {
      stdio: ['ignore', 'pipe', 'ignore']
    });
    sysVolProc = proc;
    let buf = '';
    proc.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      let relevant = false;
      for (const line of lines) {
        if (/\b(sink|server)\b/i.test(line)) {
          relevant = true;
          break;
        }
      }
      if (relevant) {
        if (sysVolDebounce) clearTimeout(sysVolDebounce);
        sysVolDebounce = setTimeout(() => {
          sysVolDebounce = null;
          readSystemVolume();
        }, 45);
      }
    });
    proc.on('error', () => {
      if (sysVolProc === proc) sysVolProc = null;
    });
    proc.on('close', () => {
      if (sysVolProc === proc) sysVolProc = null;
    });
  } catch {
    sysVolProc = null;
  }
}

function stopSystemVolumeWatcher() {
  if (sysVolDebounce) {
    clearTimeout(sysVolDebounce);
    sysVolDebounce = null;
  }
  if (sysVolProc) {
    try { sysVolProc.kill('SIGTERM'); } catch {}
    sysVolProc = null;
  }
}

ipcMain.handle('deck:get-system-volume', async () => {
  startSystemVolumeWatcher();
  return readSystemVolume();
});

app.on('before-quit', () => {
  recordDeckWindowSize();
  flushWindowState();
  isQuitting = true;
  stopProjectM();
  stopAllVideoTranscodes();
  stopSystemVolumeWatcher();
  if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
    powerSaveBlocker.stop(powerBlockerId);
    powerBlockerId = null;
  }
  // Persist queue & playback position cleanly as paused so reopening won't surprise-blast audio
  if (store[STORAGE_KEY] && typeof store[STORAGE_KEY] === 'object') {
    store[STORAGE_KEY] = {
      ...store[STORAGE_KEY],
      isPlaying: false,
      handingOff: false,
      updatedAt: Date.now()
    };
  }
  flushStore();
  flushWindowState();
  saveLocalFileMaps();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (downloadsWatcher) {
    try { downloadsWatcher.close(); } catch {}
    downloadsWatcher = null;
  }
  if (activeLibraryManager?.closeWatchers) {
    try { activeLibraryManager.closeWatchers(); } catch {}
  }
  if (activeLibraryManager && activeLibraryManager._lufsWorker) {
    try { activeLibraryManager._lufsWorker.terminate(); } catch {}
    activeLibraryManager._lufsWorker = null;
  }
});

app.on('activate', () => {
  if (typeof app.show === 'function') app.show();
  if (deckWindow && !deckWindow.isDestroyed()) {
    if (deckWindow.isMinimized()) deckWindow.restore();
    deckWindow.show();
    deckWindow.focus();
  } else if (mainWindow && !mainWindow.isDestroyed() && !settings.openDeckOnStart) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  } else {
    createDeckWindow();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => { closeAllDbs(); });
