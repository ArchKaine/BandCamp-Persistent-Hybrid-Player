'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const AdmZip = require('adm-zip');

const DEFAULT_AUDIO_EXTS = new Set([
  '.flac', '.mp3', '.wav', '.ogg', '.oga', '.opus', '.m4a', '.aac', '.aiff', '.aif', '.alac', '.webm', '.wma', '.wv', '.ape'
]);

const DEFAULT_EXTRACT_EXTS = new Set([
  '.flac', '.mp3', '.wav', '.ogg', '.oga', '.opus', '.m4a', '.aac', '.aiff', '.aif', '.alac',
  '.jpg', '.jpeg', '.png', '.webp', '.lrc', '.txt', '.pdf'
]);

const WIN_RESERVED_NAME_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;

function sanitizeWinPathSegment(seg) {
  let cleaned = String(seg || '')
    .replace(/[<>:"|?*\x00-\x1f]/g, '_')
    .replace(/[\s.]+$/g, '');
  if (!cleaned) return '_';
  if (WIN_RESERVED_NAME_RE.test(cleaned)) cleaned = `_${cleaned}`;
  return cleaned;
}

function resolveSafeEntryPath(destRoot, entryName) {
  if (!entryName || typeof entryName !== 'string') return null;
  const normalized = entryName.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return null;
  const cleanRel = path.posix.normalize(normalized);
  if (cleanRel === '..' || cleanRel.startsWith('../') || cleanRel.includes('\0')) return null;

  const resolvedRoot = path.resolve(destRoot);
  const resolvedTarget = path.resolve(resolvedRoot, ...cleanRel.split('/'));
  const cmpRoot = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
  const cmpTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  const rootPrefix = cmpRoot.endsWith(path.sep) ? cmpRoot : cmpRoot + path.sep;
  if (cmpTarget !== cmpRoot && !cmpTarget.startsWith(rootPrefix)) {
    return null;
  }
  return resolvedTarget;
}

function isMacOsMetadataEntry(entryName) {
  const parts = String(entryName || '').replace(/\\/g, '/').split('/').filter(Boolean);
  if (!parts.length) return true;
  if (parts.some((p) => p === '__MACOSX' || p === '.DS_Store')) return true;
  return parts[parts.length - 1].startsWith('._');
}

function inspectAudioZip(zipPath, audioExts = DEFAULT_AUDIO_EXTS) {
  if (!zipPath || !fs.existsSync(zipPath)) {
    return { ok: false, hasAudio: false, audioCount: 0, totalFiles: 0, error: 'Archive not found.' };
  }
  try {
    const zip = new AdmZip(zipPath);
    const entries = zip.getEntries();
    let totalFiles = 0;
    let audioCount = 0;
    for (const entry of entries) {
      if (entry.isDirectory || isMacOsMetadataEntry(entry.entryName)) continue;
      totalFiles++;
      const ext = path.extname(entry.entryName).toLowerCase();
      if (audioExts.has(ext)) audioCount++;
    }
    return { ok: true, hasAudio: audioCount > 0, audioCount, totalFiles };
  } catch (err) {
    return { ok: false, hasAudio: false, audioCount: 0, totalFiles: 0, error: err && err.message ? err.message : String(err) };
  }
}

function extractAudioZip(zipPath, destDir, allowedExts = DEFAULT_EXTRACT_EXTS, opts = {}) {
  if (!zipPath || !fs.existsSync(zipPath)) {
    return { ok: false, extracted: 0, destDir: destDir || '', error: 'Archive not found.' };
  }
  const winSafe = opts?.winSafe ?? (process.platform === 'win32');
  try {
    const zip = new AdmZip(zipPath);
    fs.mkdirSync(destDir, { recursive: true });
    let extracted = 0;
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory || isMacOsMetadataEntry(entry.entryName)) continue;
      const ext = path.extname(entry.entryName).toLowerCase();
      if (!allowedExts.has(ext)) continue;
      let outPath = resolveSafeEntryPath(destDir, entry.entryName);
      if (!outPath) continue;
      if (winSafe) {
        const cleanRel = path.posix.normalize(String(entry.entryName).replace(/\\/g, '/'));
        const sanitizedRel = cleanRel.split('/').filter(Boolean).map((seg) => sanitizeWinPathSegment(seg)).join('/');
        outPath = resolveSafeEntryPath(destDir, sanitizedRel);
        if (!outPath) continue;
      }
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, entry.getData());
      extracted++;
    }
    return { ok: true, extracted, destDir };
  } catch (err) {
    return { ok: false, extracted: 0, destDir, error: err && err.message ? err.message : String(err) };
  }
}

function parseWszSkin(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { ok: false, error: 'Skin file not found.' };
  }
  try {
    const zip = new AdmZip(filePath);
    const entries = zip.getEntries();
    const findEntry = (targetLower) => entries.find((e) => {
      if (e.isDirectory || isMacOsMetadataEntry(e.entryName)) return false;
      const base = String(e.entryName || '').replace(/\\/g, '/').split('/').pop() || '';
      return base.toLowerCase() === targetLower;
    });

    const pledit = {};
    const pf = findEntry('pledit.txt');
    if (pf) {
      const raw = pf.getData().toString('latin1');
      for (const line of raw.split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Za-z]+)\s*=\s*(.+?)\s*$/);
        if (m) pledit[m[1].toLowerCase()] = m[2].trim();
      }
    }

    const visColors = [];
    const vf = findEntry('viscolor.txt');
    if (vf) {
      const raw = vf.getData().toString('latin1');
      for (const line of raw.split(/\r?\n/)) {
        const m = line.match(/^\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
        if (m) {
          const hex = m.slice(1, 4).map((x) => Math.max(0, Math.min(255, parseInt(x, 10))).toString(16).padStart(2, '0')).join('');
          visColors.push(`#${hex}`);
        }
      }
    }

    return { ok: true, pledit, visColors };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

function findManifestDir(rootDir) {
  const stack = [rootDir];
  while (stack.length) {
    const cur = stack.shift();
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    if (entries.some((e) => e.isFile() && e.name === 'manifest.json')) return cur;
    for (const e of entries) {
      if (e.isDirectory() && e.name !== '__MACOSX') stack.push(path.join(cur, e.name));
    }
  }
  return null;
}

function extractPluginArchive(archivePath, destRoot) {
  if (!archivePath || !fs.existsSync(archivePath)) {
    return { ok: false, error: 'Archive file not found.' };
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-plugin-'));
  try {
    const zip = new AdmZip(archivePath);
    const entries = zip.getEntries();

    // Validate ALL entries for zip-slip path traversal before writing anything
    for (const entry of entries) {
      const safe = resolveSafeEntryPath(tmpDir, entry.entryName);
      if (!safe) {
        return { ok: false, error: `Unsafe path in archive: ${entry.entryName}` };
      }
    }

    for (const entry of entries) {
      if (isMacOsMetadataEntry(entry.entryName)) continue;
      const safe = resolveSafeEntryPath(tmpDir, entry.entryName);
      if (!safe) continue;
      if (entry.isDirectory) {
        fs.mkdirSync(safe, { recursive: true });
      } else {
        fs.mkdirSync(path.dirname(safe), { recursive: true });
        fs.writeFileSync(safe, entry.getData());
      }
    }

    const manifestDir = findManifestDir(tmpDir);
    if (!manifestDir) {
      return { ok: false, error: 'Archive does not contain a manifest.json' };
    }

    const manifest = JSON.parse(fs.readFileSync(path.join(manifestDir, 'manifest.json'), 'utf8'));
    const pid = String(manifest?.id || '').trim();
    if (!pid || pid.includes('/') || pid.includes('\\') || pid === '.' || pid === '..') {
      return { ok: false, error: 'Invalid plugin id in manifest.json' };
    }

    fs.mkdirSync(destRoot, { recursive: true });
    const outDir = path.join(destRoot, pid);
    if (fs.existsSync(outDir)) {
      fs.rmSync(outDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
    }
    fs.cpSync(manifestDir, outDir, { recursive: true });
    return { ok: true, id: pid };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 }); } catch {}
  }
}

module.exports = {
  sanitizeWinPathSegment,
  resolveSafeEntryPath,
  isMacOsMetadataEntry,
  inspectAudioZip,
  extractAudioZip,
  parseWszSkin,
  extractPluginArchive
};
