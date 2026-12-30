'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { resolveSafeEntryPath, isMacOsMetadataEntry } = require('../zip-utils');

const BACKUP_FORMAT = 'omnideck-profile-backup';
const BACKUP_VERSION = 1;
const PROFILE_JSON_FILES = [
  'gm-store.json',
  'desktop-settings.json',
  'window-state.json',
  'local-files.json'
];
const PROFILE_DIRS = ['playlists', 'plugins'];

function collectDirFiles(rootDir, prefix, out = []) {
  if (!rootDir || !fs.existsSync(rootDir)) return out;
  let entries = [];
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const abs = path.join(rootDir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (isMacOsMetadataEntry(rel)) continue;
    if (entry.isDirectory()) {
      collectDirFiles(abs, rel, out);
    } else if (entry.isFile()) {
      out.push({ abs, rel });
    }
  }
  return out;
}

function writeZipAtomic(zip, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    zip.writeZip(tmpPath);
    try {
      fs.renameSync(tmpPath, outPath);
    } catch {
      fs.copyFileSync(tmpPath, outPath);
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  } catch (err) {
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

function snapshotSqliteDb(dbPath, dbManager, tmpDir) {
  if (!fs.existsSync(dbPath)) return null;
  const snapPath = path.join(tmpDir, 'omnideck.db');
  const rawDb = dbManager?.db;
  if (rawDb && typeof rawDb.exec === 'function') {
    try {
      const escaped = snapPath.replace(/'/g, "''");
      rawDb.exec(`VACUUM INTO '${escaped}'`);
      if (fs.existsSync(snapPath)) return snapPath;
    } catch {
      // Fallback to checkpoint + file copy below
      try { rawDb.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch {}
    }
  }
  fs.copyFileSync(dbPath, snapPath);
  return snapPath;
}

function exportProfileBackup({
  userDataDir,
  outPath,
  appVersion = '0.0.0',
  includePlugins = true,
  dbManager = null
} = {}) {
  if (!userDataDir || !outPath) {
    return { ok: false, error: 'Missing userDataDir or outPath.' };
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-backup-'));
  try {
    const zip = new AdmZip();
    const items = [];
    let totalBytes = 0;

    for (const fileName of PROFILE_JSON_FILES) {
      const abs = path.join(userDataDir, fileName);
      if (!fs.existsSync(abs)) continue;
      const buf = fs.readFileSync(abs);
      zip.addFile(fileName, buf);
      items.push(fileName);
      totalBytes += buf.length;
    }

    const dbPath = path.join(userDataDir, 'omnideck.db');
    const snapDb = snapshotSqliteDb(dbPath, dbManager, tmpDir);
    if (snapDb && fs.existsSync(snapDb)) {
      const buf = fs.readFileSync(snapDb);
      zip.addFile('omnideck.db', buf);
      items.push('omnideck.db');
      totalBytes += buf.length;
    }

    const playlistsFiles = collectDirFiles(path.join(userDataDir, 'playlists'), 'playlists');
    for (const f of playlistsFiles) {
      const buf = fs.readFileSync(f.abs);
      zip.addFile(f.rel, buf);
      items.push(f.rel);
      totalBytes += buf.length;
    }

    if (includePlugins) {
      const pluginFiles = collectDirFiles(path.join(userDataDir, 'plugins'), 'plugins');
      for (const f of pluginFiles) {
        const buf = fs.readFileSync(f.abs);
        zip.addFile(f.rel, buf);
        items.push(f.rel);
        totalBytes += buf.length;
      }
    }

    const manifest = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      appVersion: String(appVersion || '0.0.0'),
      createdAt: new Date().toISOString(),
      platform: process.platform,
      includePlugins: Boolean(includePlugins),
      itemCount: items.length,
      totalBytes,
      items
    };
    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
    writeZipAtomic(zip, outPath);

    const stat = fs.statSync(outPath);
    return {
      ok: true,
      outPath,
      sizeBytes: stat.size,
      manifest
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 }); } catch {}
  }
}

function inspectProfileBackup(zipPath) {
  if (!zipPath || !fs.existsSync(zipPath)) {
    return { ok: false, error: 'Backup archive not found.' };
  }
  const guardRoot = path.join(os.tmpdir(), 'omnideck-backup-guard');
  try {
    const zip = new AdmZip(zipPath);
    const entries = zip.getEntries();
    let totalBytes = 0;
    let entryCount = 0;
    let hasDb = false;
    let hasStore = false;
    let hasPlugins = false;
    let hasPlaylists = false;
    let manifestEntry = null;

    for (const entry of entries) {
      const name = String(entry.entryName || '').replace(/\\/g, '/');
      if (!resolveSafeEntryPath(guardRoot, name)) {
        return { ok: false, error: `Unsafe path in backup archive: ${entry.entryName}` };
      }
      if (entry.isDirectory || isMacOsMetadataEntry(name)) continue;
      if (name === 'manifest.json') {
        manifestEntry = entry;
        continue;
      }
      entryCount++;
      totalBytes += Number(entry.header?.size || 0);
      if (name === 'omnideck.db') hasDb = true;
      else if (name === 'gm-store.json') hasStore = true;
      else if (name.startsWith('plugins/')) hasPlugins = true;
      else if (name.startsWith('playlists/')) hasPlaylists = true;
    }

    if (!manifestEntry) {
      return { ok: false, error: 'Archive is missing manifest.json (not an OmniDeck profile backup).' };
    }
    const manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
    if (manifest?.format !== BACKUP_FORMAT || Number(manifest?.version) !== BACKUP_VERSION) {
      return { ok: false, error: 'Unsupported backup archive format or version.' };
    }

    return {
      ok: true,
      zipPath,
      manifest,
      entryCount,
      totalBytes,
      hasDb,
      hasStore,
      hasPlugins,
      hasPlaylists
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

function isAllowedRestoreRel(rel) {
  if (PROFILE_JSON_FILES.includes(rel)) return true;
  if (rel === 'omnideck.db') return true;
  for (const dir of PROFILE_DIRS) {
    if (rel.startsWith(`${dir}/`)) return true;
  }
  return false;
}

function copyIfExists(src, dst) {
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true, force: true });
  return true;
}

function restoreProfileBackup({
  zipPath,
  userDataDir,
  closeDbs = null
} = {}) {
  if (!userDataDir) {
    return { ok: false, error: 'Missing userDataDir.' };
  }
  const check = inspectProfileBackup(zipPath);
  if (!check.ok) return check;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-restore-'));
  try {
    const zip = new AdmZip(zipPath);
    const staged = [];
    for (const entry of zip.getEntries()) {
      const name = String(entry.entryName || '').replace(/\\/g, '/');
      if (entry.isDirectory || isMacOsMetadataEntry(name) || name === 'manifest.json') continue;
      if (!isAllowedRestoreRel(name)) continue;
      const outPath = resolveSafeEntryPath(tmpDir, name);
      if (!outPath) {
        return { ok: false, error: `Unsafe path in backup archive: ${entry.entryName}` };
      }
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, entry.getData());
      staged.push(name);
    }

    if (!staged.length) {
      return { ok: false, error: 'Backup archive contains no restorable profile files.' };
    }

    fs.mkdirSync(userDataDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safetyBackupDir = path.join(userDataDir, `profile-pre-restore-${stamp}`);
    fs.mkdirSync(safetyBackupDir, { recursive: true });
    for (const f of [...PROFILE_JSON_FILES, 'omnideck.db', ...PROFILE_DIRS]) {
      copyIfExists(path.join(userDataDir, f), path.join(safetyBackupDir, f));
    }

    const restoringDb = staged.includes('omnideck.db');
    if (restoringDb && typeof closeDbs === 'function') {
      try { closeDbs(); } catch {}
    }

    if (restoringDb) {
      for (const sidecar of ['omnideck.db-wal', 'omnideck.db-shm']) {
        try { fs.rmSync(path.join(userDataDir, sidecar), { force: true }); } catch {}
      }
    }

    const restoringDirs = new Set(
      PROFILE_DIRS.filter((dir) => staged.some((rel) => rel.startsWith(`${dir}/`)))
    );
    for (const dir of restoringDirs) {
      try {
        fs.rmSync(path.join(userDataDir, dir), { recursive: true, force: true, maxRetries: 5, retryDelay: 60 });
      } catch {}
    }

    for (const rel of staged) {
      const src = path.join(tmpDir, rel);
      const dst = path.join(userDataDir, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.cpSync(src, dst, { force: true });
    }

    return {
      ok: true,
      restored: staged,
      restoredCount: staged.length,
      safetyBackupDir,
      requiresRelaunch: true
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 }); } catch {}
  }
}

function createProfileBackupManager(deps = {}) {
  const {
    app,
    dialog,
    userDataDir,
    getDbManager,
    closeAllDbs,
    getOwnerWindow
  } = deps;

  function registerIpc(ipcMain) {
    ipcMain.handle('deck:backup-export', async (_event, opts = {}) => {
      try {
        let outPath = typeof opts?.outPath === 'string' && opts.outPath.trim() ? opts.outPath.trim() : '';
        if (!outPath) {
          const dateTag = new Date().toISOString().slice(0, 10);
          const owner = typeof getOwnerWindow === 'function' ? getOwnerWindow() : undefined;
          const res = await dialog.showSaveDialog(owner || undefined, {
            title: 'Export OmniDeck Profile Backup',
            defaultPath: path.join(app.getPath('documents') || app.getPath('home'), `omnideck-profile-${dateTag}.zip`),
            filters: [{ name: 'OmniDeck Backup Archive (*.zip)', extensions: ['zip'] }]
          });
          if (res.canceled || !res.filePath) return { ok: false, canceled: true };
          outPath = res.filePath;
        }
        const dbMgr = typeof getDbManager === 'function' ? getDbManager(userDataDir) : null;
        return exportProfileBackup({
          userDataDir,
          outPath,
          appVersion: app.getVersion(),
          includePlugins: opts?.includePlugins !== false,
          dbManager: dbMgr
        });
      } catch (err) {
        return { ok: false, error: err?.message || String(err) };
      }
    });

    ipcMain.handle('deck:backup-inspect', async (_event, opts = {}) => {
      try {
        let zipPath = typeof opts?.zipPath === 'string' && opts.zipPath.trim() ? opts.zipPath.trim() : '';
        if (!zipPath) {
          const owner = typeof getOwnerWindow === 'function' ? getOwnerWindow() : undefined;
          const res = await dialog.showOpenDialog(owner || undefined, {
            title: 'Select OmniDeck Profile Backup',
            properties: ['openFile'],
            filters: [{ name: 'OmniDeck Backup Archive (*.zip)', extensions: ['zip'] }]
          });
          if (res.canceled || !res.filePaths?.[0]) return { ok: false, canceled: true };
          zipPath = res.filePaths[0];
        }
        return inspectProfileBackup(zipPath);
      } catch (err) {
        return { ok: false, error: err?.message || String(err) };
      }
    });

    ipcMain.handle('deck:backup-restore', async (_event, opts = {}) => {
      try {
        const zipPath = typeof opts?.zipPath === 'string' ? opts.zipPath.trim() : '';
        if (!zipPath) return { ok: false, error: 'Missing backup archive path.' };
        const result = restoreProfileBackup({
          zipPath,
          userDataDir,
          closeDbs: closeAllDbs
        });
        if (result.ok && opts?.relaunch) {
          setTimeout(() => {
            try {
              app.relaunch();
              app.exit(0);
            } catch {}
          }, 250);
        }
        return result;
      } catch (err) {
        return { ok: false, error: err?.message || String(err) };
      }
    });
  }

  return { registerIpc };
}

module.exports = {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  PROFILE_JSON_FILES,
  PROFILE_DIRS,
  exportProfileBackup,
  inspectProfileBackup,
  restoreProfileBackup,
  createProfileBackupManager
};
