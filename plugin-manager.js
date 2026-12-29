/* ============================================================================
 * OmniDeck Studio v5 — Main-Process Plugin Manager
 * Discovers, validates, persists state for, and packages plugins in
 * <userData>/plugins/<plugin-id>/manifest.json
 * ============================================================================ */
const { ipcMain, dialog, shell } = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const DISABLED_META_KEY = 'plugins_disabled_json';
const SEEDED_META_KEY = 'plugins_bundled_seeded_json';
const VALID_ID_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const RESERVED_IDS = new Set([
  'eq', 'queue', 'library', 'analysis', 'lyrics', 'audio-lab', 'dsp-rack'
]);

function copyDirRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const dirent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, dirent.name);
    const destPath = path.join(destDir, dirent.name);
    if (dirent.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (dirent.isFile()) {
      fs.writeFileSync(destPath, fs.readFileSync(srcPath));
    }
  }
}

function resolvePythonCmd() {
  const candidates = process.platform === 'win32'
    ? [
        { cmd: 'py', args: ['-3'] },
        { cmd: 'python3', args: [] },
        { cmd: 'python', args: [] }
      ]
    : process.platform === 'darwin'
      ? [
          { cmd: '/opt/homebrew/bin/python3', args: [] },
          { cmd: '/usr/local/bin/python3', args: [] },
          { cmd: 'python3', args: [] },
          { cmd: 'python', args: [] }
        ]
      : [
          { cmd: 'python3', args: [] },
          { cmd: 'python', args: [] }
        ];
  for (const c of candidates) {
    try {
      const r = spawnSync(c.cmd, [...c.args, '--version'], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: 3000
      });
      if (r.status === 0) return c;
    } catch {}
  }
  return candidates[candidates.length - 1];
}

function resolveInside(baseDir, relPath) {
  if (!relPath || typeof relPath !== 'string') return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relPath);
  if (resolvedTarget === resolvedBase || !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

class PluginManager {
  constructor({ configDir, bundledDir, getDb, getDialogParent }) {
    this.configDir = configDir;
    this.pluginsDir = path.join(configDir, 'plugins');
    this.bundledDir = bundledDir || path.join(__dirname, 'bundled-plugins');
    this.getDb = getDb;
    this.getDialogParent = getDialogParent;
    this.ensurePluginsDir();
    this.seedBundledPlugins();
  }

  ensurePluginsDir() {
    try {
      fs.mkdirSync(this.pluginsDir, { recursive: true });
    } catch (err) {
      console.warn('[PluginManager] Could not create plugins dir:', err?.message || err);
    }
  }

  _getSeededSet() {
    try {
      const db = this.getDb?.();
      const raw = db?.getMeta?.(SEEDED_META_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch {
      return new Set();
    }
  }

  _saveSeededSet(seededSet) {
    try {
      const db = this.getDb?.();
      db?.setMeta?.(SEEDED_META_KEY, JSON.stringify([...seededSet].sort()));
    } catch (err) {
      console.warn('[PluginManager] Failed to save seeded bundled plugins:', err?.message || err);
    }
  }

  seedBundledPlugins() {
    if (!this.bundledDir || !fs.existsSync(this.bundledDir)) return [];
    const seeded = this._getSeededSet();
    let changed = false;
    const newlySeeded = [];

    let dirEntries = [];
    try {
      dirEntries = fs.readdirSync(this.bundledDir, { withFileTypes: true });
    } catch (err) {
      console.warn('[PluginManager] Could not read bundled plugins dir:', err?.message || err);
      return [];
    }

    for (const dirent of dirEntries) {
      if (!dirent.isDirectory() || dirent.name.startsWith('.')) continue;
      const srcDir = path.join(this.bundledDir, dirent.name);
      const manifestPath = path.join(srcDir, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;

      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        const id = String(manifest?.id || '').trim();
        if (!VALID_ID_RE.test(id) || RESERVED_IDS.has(id)) continue;

        const destDir = path.join(this.pluginsDir, id);
        if (fs.existsSync(destDir)) {
          if (!seeded.has(id)) {
            seeded.add(id);
            changed = true;
          }
        } else if (!seeded.has(id)) {
          copyDirRecursive(srcDir, destDir);
          seeded.add(id);
          newlySeeded.push(id);
          changed = true;
        }
      } catch (err) {
        console.warn(`[PluginManager] Failed to seed bundled plugin "${dirent.name}":`, err?.message || err);
      }
    }

    if (changed) this._saveSeededSet(seeded);
    return newlySeeded;
  }

  _getDisabledSet() {
    try {
      const db = this.getDb?.();
      const raw = db?.getMeta?.(DISABLED_META_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch {
      return new Set();
    }
  }

  _saveDisabledSet(disabledSet) {
    try {
      const db = this.getDb?.();
      db?.setMeta?.(DISABLED_META_KEY, JSON.stringify([...disabledSet].sort()));
    } catch (err) {
      console.warn('[PluginManager] Failed to save disabled plugins:', err?.message || err);
    }
  }

  scanPlugins() {
    this.ensurePluginsDir();
    const disabled = this._getDisabledSet();
    const entries = [];

    let dirEntries = [];
    try {
      dirEntries = fs.readdirSync(this.pluginsDir, { withFileTypes: true });
    } catch (err) {
      return [{ id: '_scan_error', name: 'Plugin Scan Error', valid: false, enabled: false, error: err?.message || String(err) }];
    }

    const seenIds = new Set();
    for (const dirent of dirEntries) {
      if (!dirent.isDirectory() || dirent.name.startsWith('.')) continue;
      const folderPath = path.join(this.pluginsDir, dirent.name);
      const manifestPath = path.join(folderPath, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;

      try {
        const raw = fs.readFileSync(manifestPath, 'utf8');
        const manifest = JSON.parse(raw);

        const id = String(manifest?.id || '').trim();
        const name = String(manifest?.name || '').trim();
        const version = String(manifest?.version || '').trim();
        const mainRel = String(manifest?.main || '').trim();
        const styleRel = manifest?.style ? String(manifest.style).trim() : null;

        if (!VALID_ID_RE.test(id)) {
          throw new Error(`Invalid plugin id "${id}" (use lowercase letters, numbers, hyphens, underscores).`);
        }
        if (RESERVED_IDS.has(id)) {
          throw new Error(`Plugin id "${id}" is reserved by OmniDeck core.`);
        }
        if (seenIds.has(id)) {
          throw new Error(`Duplicate plugin id "${id}".`);
        }
        if (!name || !version || !mainRel) {
          throw new Error('manifest.json must specify id, name, version, and main.');
        }

        const mainAbs = resolveInside(folderPath, mainRel);
        if (!mainAbs || !fs.existsSync(mainAbs)) {
          throw new Error(`Entry script "${mainRel}" not found inside plugin folder.`);
        }

        let styleAbs = null;
        if (styleRel) {
          styleAbs = resolveInside(folderPath, styleRel);
          if (!styleAbs || !fs.existsSync(styleAbs)) {
            throw new Error(`Stylesheet "${styleRel}" not found inside plugin folder.`);
          }
        }

        seenIds.add(id);
        entries.push({
          id,
          name,
          version,
          description: String(manifest.description || ''),
          author: String(manifest.author || ''),
          minAppVersion: String(manifest.minAppVersion || ''),
          panels: Array.isArray(manifest.panels) ? manifest.panels : [],
          folderName: dirent.name,
          folderPath,
          mainRel,
          mainAbs,
          styleRel,
          styleAbs,
          manifest,
          valid: true,
          enabled: !disabled.has(id),
          error: null
        });
      } catch (err) {
        entries.push({
          id: dirent.name,
          name: dirent.name,
          version: '—',
          description: '',
          author: '',
          folderName: dirent.name,
          folderPath,
          valid: false,
          enabled: false,
          error: err?.message || String(err)
        });
      }
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));
    return entries;
  }

  getEnabledBundles() {
    const plugins = this.scanPlugins();
    const bundles = [];
    for (const p of plugins) {
      if (!p.valid || !p.enabled) continue;
      try {
        const js = fs.readFileSync(p.mainAbs, 'utf8');
        const css = p.styleAbs ? fs.readFileSync(p.styleAbs, 'utf8') : '';
        bundles.push({
          id: p.id,
          name: p.name,
          version: p.version,
          main: p.mainRel,
          manifest: p.manifest,
          js,
          css
        });
      } catch (err) {
        console.warn(`[PluginManager] Failed to read bundle for "${p.id}":`, err?.message || err);
      }
    }
    return bundles;
  }

  setEnabled(id, enabled) {
    const disabled = this._getDisabledSet();
    if (enabled) disabled.delete(id);
    else disabled.add(id);
    this._saveDisabledSet(disabled);
    return { ok: true, plugins: this.listForRenderer() };
  }

  uninstall(id) {
    const plugins = this.scanPlugins();
    const target = plugins.find((p) => p.id === id);
    if (!target || !target.folderPath) {
      return { ok: false, error: `Plugin "${id}" not found.` };
    }
    const safePath = resolveInside(this.pluginsDir, target.folderName);
    if (!safePath) {
      return { ok: false, error: 'Refusing to delete path outside plugins directory.' };
    }
    fs.rmSync(safePath, { recursive: true, force: true });
    const disabled = this._getDisabledSet();
    disabled.delete(id);
    this._saveDisabledSet(disabled);
    return { ok: true, plugins: this.listForRenderer() };
  }

  async installArchive(archivePath = null) {
    this.ensurePluginsDir();
    let targetFile = archivePath;
    if (!targetFile) {
      const res = await dialog.showOpenDialog(this.getDialogParent?.(), {
        title: 'Install OmniDeck Plugin (.odplugin / .zip)',
        properties: ['openFile'],
        filters: [
          { name: 'OmniDeck Plugins', extensions: ['odplugin', 'zip'] }
        ]
      });
      if (res.canceled || !res.filePaths?.length) return { ok: false, canceled: true };
      targetFile = res.filePaths[0];
    }
    if (!fs.existsSync(targetFile)) {
      return { ok: false, error: 'Archive file not found.' };
    }

    const pyScript = [
      'import json, os, shutil, sys, tempfile, zipfile',
      'archive, dest_root = sys.argv[1], sys.argv[2]',
      'with tempfile.TemporaryDirectory() as tmp:',
      '    with zipfile.ZipFile(archive, "r") as zf:',
      '        for info in zf.infolist():',
      '            target = os.path.realpath(os.path.join(tmp, info.filename))',
      '            if not target.startswith(os.path.realpath(tmp) + os.sep) and target != os.path.realpath(tmp):',
      '                raise ValueError("Unsafe path in archive: " + info.filename)',
      '        zf.extractall(tmp)',
      '    manifest_dir = None',
      '    for root, _dirs, files in os.walk(tmp):',
      '        if "manifest.json" in files:',
      '            manifest_dir = root',
      '            break',
      '    if not manifest_dir:',
      '        raise ValueError("Archive does not contain a manifest.json")',
      '    with open(os.path.join(manifest_dir, "manifest.json"), "r", encoding="utf-8") as f:',
      '        m = json.load(f)',
      '    pid = str(m.get("id", "")).strip()',
      '    if not pid or "/" in pid or "\\\\" in pid or pid in (".", ".."):',
      '        raise ValueError("Invalid plugin id in manifest.json")',
      '    out_dir = os.path.join(dest_root, pid)',
      '    if os.path.exists(out_dir):',
      '        shutil.rmtree(out_dir)',
      '    shutil.copytree(manifest_dir, out_dir)',
      '    print(json.dumps({"ok": True, "id": pid}))'
    ].join('\n');

    const py = resolvePythonCmd();
    return await new Promise((resolve) => {
      const proc = spawn(py.cmd, [...py.args, '-c', pyScript, targetFile, this.pluginsDir], { windowsHide: true });
      let stdout = '';
      let stderr = '';
      proc.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
      proc.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
      proc.on('error', (err) => {
        resolve({ ok: false, error: `Python archive installer unavailable: ${err?.message || err}` });
      });
      proc.on('close', (code) => {
        if (code !== 0) {
          resolve({ ok: false, error: (stderr || `Installer exited with code ${code}`).trim() });
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim());
          resolve({ ok: true, id: parsed.id, plugins: this.listForRenderer() });
        } catch {
          resolve({ ok: true, plugins: this.listForRenderer() });
        }
      });
    });
  }

  listForRenderer() {
    return this.scanPlugins().map(({
      id, name, version, description, author, minAppVersion, panels, folderName, valid, enabled, error
    }) => ({
      id, name, version, description, author, minAppVersion, panels, folderName, valid, enabled, error
    }));
  }

  registerIpc() {
    ipcMain.handle('plugins:list', () => ({
      ok: true,
      dir: this.pluginsDir,
      plugins: this.listForRenderer()
    }));
    ipcMain.handle('plugins:get-enabled-bundles', () => ({
      ok: true,
      dir: this.pluginsDir,
      bundles: this.getEnabledBundles()
    }));
    ipcMain.handle('plugins:set-enabled', (_e, payload) => {
      if (!payload?.id) return { ok: false, error: 'Missing plugin id.' };
      return this.setEnabled(String(payload.id), Boolean(payload.enabled));
    });
    ipcMain.handle('plugins:open-dir', async () => {
      this.ensurePluginsDir();
      const err = await shell.openPath(this.pluginsDir);
      return { ok: !err, dir: this.pluginsDir, error: err || null };
    });
    ipcMain.handle('plugins:install-archive', async (_e, archivePath) => {
      return await this.installArchive(archivePath || null);
    });
    ipcMain.handle('plugins:uninstall', (_e, payload) => {
      if (!payload?.id) return { ok: false, error: 'Missing plugin id.' };
      return this.uninstall(String(payload.id));
    });
  }
}

module.exports = { PluginManager };
