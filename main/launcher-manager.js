'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const APP_ID = 'io.github.archkaine.BandcampPlayer';
const LEGACY_APP_ID = 'bandcamp-hybrid-desktop';
const APP_NAME = 'OmniDeck Studio';
const PROTOCOL_SCHEME = 'omnideck';
const MEDIA_MIME_TYPES = [
  'audio/mpeg',
  'audio/flac',
  'audio/ogg',
  'audio/opus',
  'audio/wav',
  'audio/x-wav',
  'audio/mp4',
  'audio/aac',
  'audio/x-aiff',
  'audio/x-mpegurl',
  'application/vnd.apple.mpegurl',
  'video/mp4',
  'video/webm',
  'video/x-matroska',
  'video/quicktime',
  'video/x-msvideo',
  `x-scheme-handler/${PROTOCOL_SCHEME}`
];

function quoteDesktopExecArg(arg) {
  const s = String(arg || '');
  return `"${s.replace(/(["\\$`])/g, '\\$1')}"`;
}

/**
 * Resolves the executable + arguments for OS launcher entries across
 * AppImage, Windows portable, packaged builds, and dev checkouts.
 */
function resolveLaunchTarget({
  isPackaged = false,
  execPath = process.execPath,
  appPath = process.cwd(),
  env = process.env,
  platform = process.platform
} = {}) {
  if (platform === 'linux' && env?.APPIMAGE && fs.existsSync(env.APPIMAGE)) {
    const target = path.resolve(env.APPIMAGE);
    return {
      mode: 'appimage',
      target,
      args: [],
      workDir: path.dirname(target),
      execLine: quoteDesktopExecArg(target)
    };
  }
  if (platform === 'win32' && env?.PORTABLE_EXECUTABLE_FILE && fs.existsSync(env.PORTABLE_EXECUTABLE_FILE)) {
    const target = path.resolve(env.PORTABLE_EXECUTABLE_FILE);
    return {
      mode: 'portable',
      target,
      args: [],
      workDir: path.dirname(target),
      execLine: quoteDesktopExecArg(target)
    };
  }
  if (isPackaged) {
    const target = path.resolve(execPath);
    return {
      mode: 'packaged',
      target,
      args: [],
      workDir: path.dirname(target),
      execLine: quoteDesktopExecArg(target)
    };
  }
  const target = path.resolve(execPath);
  const resolvedApp = path.resolve(appPath);
  return {
    mode: 'dev',
    target,
    args: [resolvedApp],
    workDir: resolvedApp,
    execLine: `${quoteDesktopExecArg(target)} ${quoteDesktopExecArg(resolvedApp)}`
  };
}

function getLauncherPaths({
  platform = process.platform,
  homeDir = os.homedir(),
  env = process.env,
  appId = APP_ID
} = {}) {
  if (platform === 'linux') {
    const dataHome = env?.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME)
      ? env.XDG_DATA_HOME
      : path.join(homeDir, '.local', 'share');
    const appsDir = path.join(dataHome, 'applications');
    const iconDir = path.join(dataHome, 'icons', 'hicolor', '256x256', 'apps');
    return {
      platform,
      dataHome,
      appsDir,
      desktopFile: path.join(appsDir, `${appId}.desktop`),
      legacyDesktopFile: path.join(appsDir, `${LEGACY_APP_ID}.desktop`),
      iconDir,
      iconFile: path.join(iconDir, `${appId}.png`),
      legacyIconFile: path.join(iconDir, `${LEGACY_APP_ID}.png`)
    };
  }
  if (platform === 'win32') {
    const appData = env?.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    const programsDir = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    return {
      platform,
      programsDir,
      startMenuShortcut: path.join(programsDir, `${APP_NAME}.lnk`),
      desktopShortcut: path.join(homeDir, 'Desktop', `${APP_NAME}.lnk`)
    };
  }
  return {
    platform,
    applicationsDir: path.join(homeDir, 'Applications')
  };
}

function buildLinuxDesktopEntry({
  appId = APP_ID,
  appName = APP_NAME,
  execLine,
  workDir,
  iconName = APP_ID,
  includeMimeTypes = true
}) {
  const lines = [
    '[Desktop Entry]',
    'Type=Application',
    `Name=${appName}`,
    'Comment=Cross-platform desktop media studio with 10-band EQ & DSP, Video Stage, SponsorBlock, Media Library, projectM, and Bandcamp bridge',
    `Exec=${execLine} %U`,
    `Path=${workDir}`
  ];
  if (iconName) lines.push(`Icon=${iconName}`);
  lines.push(
    'Terminal=false',
    'Categories=AudioVideo;Audio;Video;Music;Player;',
    `StartupWMClass=${appId}`,
    'StartupNotify=true',
    'Keywords=omnideck;bandcamp;youtube;music;video;player;equalizer;projectm;'
  );
  if (includeMimeTypes) {
    lines.push(`MimeType=${MEDIA_MIME_TYPES.join(';')};`);
  }
  lines.push(
    'Actions=ForceX11;LowSpec;',
    '',
    '[Desktop Action ForceX11]',
    'Name=Launch in X11 Mode',
    `Exec=${execLine} --ozone-platform=x11 %U`,
    '',
    '[Desktop Action LowSpec]',
    'Name=Launch in Low-Performance Mode',
    `Exec=${execLine} --low-spec %U`,
    ''
  );
  return lines.join('\n');
}

function getLinuxInotifyInfo(platform = process.platform) {
  if (platform !== 'linux') return null;
  const readNum = (p) => {
    try {
      const raw = fs.readFileSync(p, 'utf8').trim();
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    } catch {
      return null;
    }
  };
  const maxUserInstances = readNum('/proc/sys/fs/inotify/max_user_instances');
  const maxUserWatches = readNum('/proc/sys/fs/inotify/max_user_watches');
  const lowInstances = maxUserInstances !== null && maxUserInstances < 512;
  return {
    maxUserInstances,
    maxUserWatches,
    lowInstances,
    tip: lowInstances
      ? 'sudo sysctl fs.inotify.max_user_instances=1024 fs.inotify.max_user_watches=524288'
      : ''
  };
}

function runQuiet(cmd, args) {
  try {
    spawnSync(cmd, args, { stdio: 'ignore', windowsHide: true });
  } catch {}
}

function createLauncherManager({
  app,
  shell,
  iconPath,
  appPath,
  getSettings,
  saveSettings
}) {
  function getTarget() {
    return resolveLaunchTarget({
      isPackaged: Boolean(app.isPackaged),
      execPath: process.execPath,
      appPath: appPath || app.getAppPath(),
      env: process.env,
      platform: process.platform
    });
  }

  function isProtocolRegistered() {
    try {
      if (typeof app.isDefaultProtocolClient === 'function') {
        if (app.isPackaged) return Boolean(app.isDefaultProtocolClient(PROTOCOL_SCHEME));
        return Boolean(app.isDefaultProtocolClient(PROTOCOL_SCHEME, process.execPath, [path.resolve(appPath || app.getAppPath())]));
      }
    } catch {}
    return false;
  }

  function registerProtocolHandler() {
    try {
      if (typeof app.setAsDefaultProtocolClient !== 'function') return false;
      if (app.isPackaged) return Boolean(app.setAsDefaultProtocolClient(PROTOCOL_SCHEME));
      return Boolean(app.setAsDefaultProtocolClient(PROTOCOL_SCHEME, process.execPath, [path.resolve(appPath || app.getAppPath())]));
    } catch {
      return false;
    }
  }

  function getLoginItemEnabled() {
    try {
      if (typeof app.getLoginItemSettings === 'function') {
        const st = app.getLoginItemSettings();
        return Boolean(st?.openAtLogin);
      }
    } catch {}
    return false;
  }

  function setLoginItemEnabled(enabled) {
    try {
      if (typeof app.setLoginItemSettings !== 'function') {
        return { ok: false, openAtLogin: false, error: 'Login item API unavailable' };
      }
      const openAtLogin = Boolean(enabled);
      if (process.platform === 'linux') {
        // Electron handles desktop autostart files on modern versions; fall back gracefully
        app.setLoginItemSettings({ openAtLogin });
      } else {
        app.setLoginItemSettings({ openAtLogin });
      }
      return { ok: true, openAtLogin: getLoginItemEnabled() };
    } catch (err) {
      return { ok: false, openAtLogin: getLoginItemEnabled(), error: String(err?.message || err) };
    }
  }

  function getStatus() {
    const platform = process.platform;
    const paths = getLauncherPaths({ platform });
    const target = getTarget();
    let installed = false;
    let stale = false;
    let launcherFile = '';
    let hasMimeTypes = false;

    if (platform === 'linux') {
      launcherFile = paths.desktopFile;
      if (fs.existsSync(paths.desktopFile)) {
        installed = true;
        try {
          const content = fs.readFileSync(paths.desktopFile, 'utf8');
          stale = !content.includes(target.execLine);
          hasMimeTypes = content.includes('MimeType=');
        } catch {}
      }
    } else if (platform === 'win32') {
      launcherFile = paths.startMenuShortcut;
      installed = fs.existsSync(paths.startMenuShortcut);
      hasMimeTypes = installed;
    } else {
      installed = Boolean(app.isPackaged);
      launcherFile = app.isPackaged ? process.execPath : '';
      hasMimeTypes = installed;
    }

    const s = getSettings ? getSettings() : {};
    return {
      ok: true,
      platform,
      mode: target.mode,
      installed,
      stale,
      hasMimeTypes,
      launcherFile,
      canInstall: platform === 'linux' || platform === 'win32',
      openAtLogin: getLoginItemEnabled(),
      protocolScheme: PROTOCOL_SCHEME,
      protocolRegistered: isProtocolRegistered(),
      promptDismissed: Boolean(s?.launcherPromptDismissed),
      inotify: getLinuxInotifyInfo(platform)
    };
  }

  function refreshDesktopCaches(paths) {
    if (paths.platform !== 'linux') return;
    runQuiet('update-desktop-database', [paths.appsDir]);
    if (fs.existsSync(paths.iconFile)) {
      runQuiet('gtk-update-icon-cache', ['-f', '-t', path.join(paths.dataHome, 'icons', 'hicolor')]);
    }
    runQuiet('kbuildsycoca6', []);
  }

  function installLauncher({ includeMimeTypes = true, createDesktopShortcut = false } = {}) {
    const platform = process.platform;
    const paths = getLauncherPaths({ platform });
    const target = getTarget();

    if (platform === 'linux') {
      try {
        fs.mkdirSync(paths.appsDir, { recursive: true });
        try { if (fs.existsSync(paths.legacyDesktopFile)) fs.unlinkSync(paths.legacyDesktopFile); } catch {}
        try { if (fs.existsSync(paths.legacyIconFile)) fs.unlinkSync(paths.legacyIconFile); } catch {}

        let iconName = '';
        if (iconPath && fs.existsSync(iconPath)) {
          fs.mkdirSync(paths.iconDir, { recursive: true });
          fs.copyFileSync(iconPath, paths.iconFile);
          iconName = APP_ID;
        }
        const desktopContent = buildLinuxDesktopEntry({
          appId: APP_ID,
          appName: APP_NAME,
          execLine: target.execLine,
          workDir: target.workDir,
          iconName,
          includeMimeTypes
        });
        fs.writeFileSync(paths.desktopFile, desktopContent, { mode: 0o644 });
        refreshDesktopCaches(paths);
        registerProtocolHandler();
        if (getSettings && saveSettings) {
          const s = getSettings();
          if (s) {
            s.launcherPromptDismissed = true;
            saveSettings();
          }
        }
        return { ...getStatus(), ok: true, message: `Installed launcher at ${paths.desktopFile}` };
      } catch (err) {
        return { ...getStatus(), ok: false, error: String(err?.message || err) };
      }
    }

    if (platform === 'win32') {
      try {
        fs.mkdirSync(paths.programsDir, { recursive: true });
        const opts = {
          target: target.target,
          args: target.args.join(' '),
          cwd: target.workDir,
          description: `${APP_NAME} — Media Studio with 10-band EQ, Video Stage & Bandcamp bridge`,
          icon: iconPath && fs.existsSync(iconPath) ? iconPath : target.target,
          iconIndex: 0,
          appUserModelId: APP_ID
        };
        const wroteStart = shell.writeShortcutLink(paths.startMenuShortcut, 'replace', opts);
        if (createDesktopShortcut) {
          shell.writeShortcutLink(paths.desktopShortcut, 'replace', opts);
        }
        registerProtocolHandler();
        if (getSettings && saveSettings) {
          const s = getSettings();
          if (s) {
            s.launcherPromptDismissed = true;
            saveSettings();
          }
        }
        return {
          ...getStatus(),
          ok: Boolean(wroteStart),
          message: wroteStart ? 'Start Menu shortcut registered.' : 'Could not write shortcut.'
        };
      } catch (err) {
        return { ...getStatus(), ok: false, error: String(err?.message || err) };
      }
    }

    registerProtocolHandler();
    return {
      ...getStatus(),
      ok: true,
      message: `Registered ${PROTOCOL_SCHEME}:// protocol handler (drag OmniDeck Studio to /Applications for Dock integration).`
    };
  }

  function removeLauncher() {
    const platform = process.platform;
    const paths = getLauncherPaths({ platform });
    try {
      if (platform === 'linux') {
        for (const f of [paths.desktopFile, paths.legacyDesktopFile, paths.iconFile, paths.legacyIconFile]) {
          try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
        }
        refreshDesktopCaches(paths);
      } else if (platform === 'win32') {
        for (const f of [paths.startMenuShortcut, paths.desktopShortcut]) {
          try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
        }
      }
      return { ...getStatus(), ok: true, message: 'Removed app launcher entry.' };
    } catch (err) {
      return { ...getStatus(), ok: false, error: String(err?.message || err) };
    }
  }

  function refreshIfInstalledAndStale() {
    const st = getStatus();
    if (st.installed && st.stale && st.platform === 'linux') {
      return installLauncher({ includeMimeTypes: st.hasMimeTypes });
    }
    return st;
  }

  function registerIpc(ipcMain) {
    ipcMain.handle('deck:launcher-status', () => getStatus());
    ipcMain.handle('deck:launcher-install', (_e, opts = {}) => installLauncher(opts));
    ipcMain.handle('deck:launcher-remove', () => removeLauncher());
    ipcMain.handle('deck:launcher-set-login', (_e, enabled) => setLoginItemEnabled(enabled));
    ipcMain.handle('deck:launcher-register-protocol', () => {
      const ok = registerProtocolHandler();
      return { ...getStatus(), ok };
    });
    ipcMain.handle('deck:launcher-dismiss-prompt', () => {
      if (getSettings && saveSettings) {
        const s = getSettings();
        if (s) {
          s.launcherPromptDismissed = true;
          saveSettings();
        }
      }
      return { ok: true };
    });
  }

  return {
    getStatus,
    installLauncher,
    removeLauncher,
    refreshIfInstalledAndStale,
    registerProtocolHandler,
    getLoginItemEnabled,
    setLoginItemEnabled,
    registerIpc
  };
}

module.exports = {
  APP_ID,
  APP_NAME,
  PROTOCOL_SCHEME,
  MEDIA_MIME_TYPES,
  resolveLaunchTarget,
  getLauncherPaths,
  buildLinuxDesktopEntry,
  getLinuxInotifyInfo,
  createLauncherManager
};
