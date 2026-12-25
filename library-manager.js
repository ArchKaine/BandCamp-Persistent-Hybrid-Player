const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { app, dialog, shell, screen, BrowserWindow, ipcMain } = require('electron');

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.ogg', '.oga', '.opus', '.wav', '.m4a', '.aac', '.webm']);
const PLAYLIST_EXTS = new Set(['.m3u', '.m3u8']);

const DEFAULT_SMART_PLAYLISTS = [
  { id: 'sp-lossless', name: 'Lossless (FLAC/WAV)', codecs: ['FLAC', 'WAV'], query: '', genre: '', minPlays: 0, maxAgeDays: 0 },
  { id: 'sp-30days', name: 'Added Last 30d', codecs: [], query: '', genre: '', minPlays: 0, maxAgeDays: 30 },
  { id: 'sp-heavy', name: 'Heavy Rotation (3+)', codecs: [], query: '', genre: '', minPlays: 3, maxAgeDays: 0 }
];

const PY_SCAN_SCRIPT = `
import sys, json, os, mutagen

def first_val(tags, keys):
    if not tags:
        return ""
    for k in keys:
        v = tags.get(k)
        if v:
            return str(v[0]).strip() if isinstance(v, list) else str(v).strip()
    return ""

def has_art(raw):
    if raw is None:
        return False
    try:
        if hasattr(raw, 'pictures') and raw.pictures:
            return True
        if raw.tags:
            if hasattr(raw.tags, 'getall') and raw.tags.getall('APIC'):
                return True
            if 'covr' in raw.tags and raw.tags['covr']:
                return True
            if 'metadata_block_picture' in raw.tags and raw.tags['metadata_block_picture']:
                return True
    except Exception:
        pass
    return False

paths = json.loads(sys.stdin.read() or "[]")
out = {}
for p in paths:
    try:
        raw = mutagen.File(p)
        easy = mutagen.File(p, easy=True)
        tags = easy.tags if easy and easy.tags else {}
        duration = float(getattr(getattr(raw, 'info', None), 'length', 0.0) or 0.0)
        bitrate = int((getattr(getattr(raw, 'info', None), 'bitrate', 0) or 0) // 1000)
        codec = os.path.splitext(p)[1].lstrip('.').upper()
        title = first_val(tags, ['title']) or os.path.splitext(os.path.basename(p))[0]
        artist = first_val(tags, ['artist', 'albumartist']) or 'Unknown Artist'
        album = first_val(tags, ['album']) or 'Unknown Album'
        genre = first_val(tags, ['genre'])
        year = first_val(tags, ['date', 'year'])[:4]
        track_no = first_val(tags, ['tracknumber']).split('/')[0]
        out[p] = {
            "title": title,
            "artist": artist,
            "album": album,
            "genre": genre,
            "year": year,
            "trackNo": track_no,
            "duration": round(duration, 2),
            "bitrate": bitrate,
            "codec": codec,
            "hasArt": has_art(raw)
        }
    except Exception as e:
        out[p] = {
            "title": os.path.splitext(os.path.basename(p))[0],
            "artist": "Unknown Artist",
            "album": "Unknown Album",
            "genre": "",
            "year": "",
            "trackNo": "",
            "duration": 0,
            "bitrate": 0,
            "codec": os.path.splitext(p)[1].lstrip('.').upper(),
            "hasArt": False,
            "error": str(e)
        }
print(json.dumps(out))
`;

const PY_TAG_IO_SCRIPT = `
import sys, json, os, base64, mimetypes
import mutagen
from mutagen.id3 import ID3, APIC, ID3NoHeaderError
from mutagen.flac import FLAC, Picture
from mutagen.mp4 import MP4, MP4Cover

req = json.loads(sys.stdin.read() or "{}")
mode = req.get("mode")

def get_easy(path):
    easy = mutagen.File(path, easy=True)
    if easy is None:
        raise RuntimeError("Unsupported audio format")
    if easy.tags is None:
        easy.add_tags()
    return easy

def first_val(tags, key):
    v = tags.get(key)
    if not v:
        return ""
    return str(v[0]).strip() if isinstance(v, list) else str(v).strip()

def extract_art(path):
    raw = mutagen.File(path)
    if raw is None:
        return None
    try:
        if hasattr(raw, 'pictures') and raw.pictures:
            pic = raw.pictures[0]
            return f"data:{pic.mime or 'image/jpeg'};base64,{base64.b64encode(pic.data).decode('ascii')}"
        if raw.tags:
            if hasattr(raw.tags, 'getall'):
                apics = raw.tags.getall('APIC')
                if apics:
                    pic = apics[0]
                    return f"data:{pic.mime or 'image/jpeg'};base64,{base64.b64encode(pic.data).decode('ascii')}"
            if 'covr' in raw.tags and raw.tags['covr']:
                cov = raw.tags['covr'][0]
                mime = 'image/png' if getattr(cov, 'imageformat', None) == MP4Cover.FORMAT_PNG else 'image/jpeg'
                return f"data:{mime};base64,{base64.b64encode(bytes(cov)).decode('ascii')}"
            if 'metadata_block_picture' in raw.tags and raw.tags['metadata_block_picture']:
                pic = Picture(base64.b64decode(raw.tags['metadata_block_picture'][0]))
                return f"data:{pic.mime or 'image/jpeg'};base64,{base64.b64encode(pic.data).decode('ascii')}"
    except Exception:
        return None
    return None

def apply_tags_and_art(p, t, art_action, img_bytes, mime, allow_clear_blank=True):
    easy = get_easy(p)
    mapping = {
        "title": "title",
        "artist": "artist",
        "album": "album",
        "genre": "genre",
        "year": "date",
        "trackNo": "tracknumber"
    }
    for k, mk in mapping.items():
        if k in t:
            val = str(t[k] if t[k] is not None else "").strip()
            if val:
                easy.tags[mk] = [val]
            elif allow_clear_blank and mk in easy.tags:
                del easy.tags[mk]
    easy.save()

    ext = os.path.splitext(p)[1].lower()
    if art_action in ("set", "clear"):
        if ext == ".mp3":
            try:
                id3 = ID3(p)
            except ID3NoHeaderError:
                id3 = ID3()
            id3.delall("APIC")
            if img_bytes:
                id3.add(APIC(encoding=3, mime=mime, type=3, desc="Cover", data=img_bytes))
            id3.save(p)
        elif ext == ".flac":
            fl = FLAC(p)
            fl.clear_pictures()
            if img_bytes:
                pic = Picture()
                pic.type = 3
                pic.mime = mime
                pic.desc = "Cover"
                pic.data = img_bytes
                fl.add_picture(pic)
            fl.save()
        elif ext in (".m4a", ".mp4", ".aac"):
            mp4 = MP4(p)
            if img_bytes:
                fmt = MP4Cover.FORMAT_PNG if "png" in mime else MP4Cover.FORMAT_JPEG
                mp4["covr"] = [MP4Cover(img_bytes, imageformat=fmt)]
            elif "covr" in mp4:
                del mp4["covr"]
            mp4.save()
        elif ext in (".ogg", ".oga", ".opus"):
            og = mutagen.File(p)
            if og is not None:
                if img_bytes:
                    pic = Picture()
                    pic.type = 3
                    pic.mime = mime
                    pic.desc = "Cover"
                    pic.data = img_bytes
                    og["metadata_block_picture"] = [base64.b64encode(pic.write()).decode("ascii")]
                elif "metadata_block_picture" in og:
                    del og["metadata_block_picture"]
                og.save()

if mode == "read":
    p = req.get("path", "")
    easy = get_easy(p)
    tags = easy.tags or {}
    print(json.dumps({
        "ok": True,
        "tags": {
            "title": first_val(tags, "title"),
            "artist": first_val(tags, "artist"),
            "album": first_val(tags, "album"),
            "genre": first_val(tags, "genre"),
            "year": first_val(tags, "date")[:4],
            "trackNo": first_val(tags, "tracknumber")
        },
        "artDataUrl": extract_art(p)
    }))
elif mode in ("write", "write_batch"):
    paths = [req.get("path", "")] if mode == "write" else (req.get("paths") or [])
    t = req.get("tags") or {}
    art_action = req.get("artAction", "keep")
    art_path = req.get("artPath", "")
    img_bytes = None
    mime = "image/jpeg"
    if art_action == "set" and art_path and os.path.exists(art_path):
        with open(art_path, "rb") as fh:
            img_bytes = fh.read()
        mime = mimetypes.guess_type(art_path)[0] or "image/jpeg"

    updated = []
    errors = []
    for p in paths:
        try:
            apply_tags_and_art(p, t, art_action, img_bytes, mime, allow_clear_blank=(mode == "write"))
            updated.append(p)
        except Exception as e:
            errors.append({"path": p, "error": str(e)})
    print(json.dumps({"ok": len(updated) > 0 or len(errors) == 0, "updated": updated, "errors": errors}))
else:
    print(json.dumps({"ok": False, "error": "Unknown mode"}))
`;

function runPythonJson(script, payload) {
  return new Promise((resolve, reject) => {
    const proc = spawn('python3', ['-c', script], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    proc.stdout.on('data', (d) => { out += d.toString(); });
    proc.stderr.on('data', (d) => { err += d.toString(); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) return reject(new Error(err.trim() || `python3 exited ${code}`));
      try {
        resolve(JSON.parse(out.trim() || '{}'));
      } catch (e) {
        reject(new Error(`Invalid JSON from python3: ${e.message}`));
      }
    });
    proc.stdin.end(JSON.stringify(payload));
  });
}

function partialFileHash(filePath, size) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const chunk = Math.min(32768, size);
    const hash = crypto.createHash('sha1');
    const buf = Buffer.alloc(chunk);
    const n1 = fs.readSync(fd, buf, 0, chunk, 0);
    hash.update(buf.subarray(0, n1));
    if (size > chunk) {
      const n2 = fs.readSync(fd, buf, 0, chunk, Math.max(0, size - chunk));
      hash.update(buf.subarray(0, n2));
    }
    fs.closeSync(fd);
    return `${size}:${hash.digest('hex')}`;
  } catch {
    return null;
  }
}

function walkLibraryFiles(dir, audioOut = [], playlistOut = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkLibraryFiles(full, audioOut, playlistOut);
    } else if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      if (AUDIO_EXTS.has(ext)) audioOut.push(full);
      else if (PLAYLIST_EXTS.has(ext)) playlistOut.push(full);
    }
  }
}

function parseM3uPaths(m3uPath) {
  if (!m3uPath || !fs.existsSync(m3uPath)) return [];
  const baseDir = path.dirname(m3uPath);
  const lines = fs.readFileSync(m3uPath, 'utf8').split(/\r?\n/);
  const resolved = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let candidate = line;
    if (/^file:\/\//i.test(candidate)) {
      try { candidate = decodeURIComponent(new URL(candidate).pathname); } catch {}
    } else if (!path.isAbsolute(candidate)) {
      candidate = path.resolve(baseDir, candidate);
    }
    if (fs.existsSync(candidate)) resolved.push(candidate);
  }
  return resolved;
}

class LibraryManager {
  constructor({ configDir, buildLocalTracksFromPaths, getDialogParent, getDeckWindow, isShaded }) {
    this.configDir = configDir || path.join(app.getPath('home'), '.config', 'bandcamp-hybrid-desktop');
    this.indexPath = path.join(this.configDir, 'library-index.json');
    this.buildLocalTracksFromPaths = buildLocalTracksFromPaths;
    this.getDialogParent = getDialogParent;
    this.getDeckWindow = getDeckWindow || (() => null);
    this.isShaded = isShaded || (() => false);
    this.watchers = new Map();
    this.scanTimer = null;
    this.scanning = false;
    this.preLibraryBounds = null;
    this.libraryExpanded = false;
    this.data = this._load();
    this._syncWatchers();
  }

  _load() {
    try {
      if (fs.existsSync(this.indexPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.indexPath, 'utf8'));
        return {
          version: 2,
          watchDirs: Array.isArray(parsed.watchDirs) ? parsed.watchDirs : [],
          tracks: parsed.tracks && typeof parsed.tracks === 'object' ? parsed.tracks : {},
          playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
          smartPlaylists: Array.isArray(parsed.smartPlaylists) ? parsed.smartPlaylists : [...DEFAULT_SMART_PLAYLISTS],
          lastScanAt: parsed.lastScanAt || 0
        };
      }
    } catch (err) {
      console.warn('[Library] Failed to load index:', err);
    }
    return {
      version: 2,
      watchDirs: [],
      tracks: {},
      playlists: [],
      smartPlaylists: [...DEFAULT_SMART_PLAYLISTS],
      lastScanAt: 0
    };
  }

  _save() {
    try {
      fs.mkdirSync(this.configDir, { recursive: true });
      const tmp = this.indexPath + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data), 'utf8');
      fs.renameSync(tmp, this.indexPath);
    } catch (err) {
      console.warn('[Library] Failed to save index:', err);
    }
  }

  _broadcast(channel, payload) {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send(channel, payload);
    }
  }

  getSnapshot() {
    return {
      watchDirs: [...this.data.watchDirs],
      tracks: Object.values(this.data.tracks),
      playlists: [...(this.data.playlists || [])],
      smartPlaylists: [...(this.data.smartPlaylists || DEFAULT_SMART_PLAYLISTS)],
      lastScanAt: this.data.lastScanAt,
      scanning: this.scanning
    };
  }

  _syncWatchers() {
    for (const [dir, watcher] of this.watchers.entries()) {
      if (!this.data.watchDirs.includes(dir)) {
        try { watcher.close(); } catch {}
        this.watchers.delete(dir);
      }
    }
    for (const dir of this.data.watchDirs) {
      if (this.watchers.has(dir) || !fs.existsSync(dir)) continue;
      try {
        const w = fs.watch(dir, { recursive: true }, () => this._scheduleScan());
        w.on('error', () => {});
        this.watchers.set(dir, w);
      } catch {
        try {
          const w = fs.watch(dir, () => this._scheduleScan());
          w.on('error', () => {});
          this.watchers.set(dir, w);
        } catch {}
      }
    }
  }

  _scheduleScan() {
    if (this.scanTimer) clearTimeout(this.scanTimer);
    this.scanTimer = setTimeout(() => {
      this.scanTimer = null;
      this.scanAll().catch(() => {});
    }, 1500);
  }

  setWindowLayout({ libraryOpen }) {
    const win = this.getDeckWindow();
    if (!win || win.isDestroyed() || this.isShaded()) return false;
    const b = win.getBounds();
    const wa = screen.getDisplayMatching(b).workArea;

    if (libraryOpen && !this.libraryExpanded) {
      this.preLibraryBounds = { width: b.width, height: b.height };
      const targetW = Math.min(wa.width - 24, Math.max(b.width, 860));
      const targetH = Math.min(wa.height - 32, Math.max(b.height + 360, 760));
      const nextX = Math.max(wa.x, Math.min(b.x, wa.x + wa.width - targetW));
      const nextY = Math.max(wa.y, Math.min(b.y, wa.y + wa.height - targetH));
      win.setBounds({ x: nextX, y: nextY, width: targetW, height: targetH }, true);
      this.libraryExpanded = true;
    } else if (!libraryOpen && this.libraryExpanded) {
      const prev = this.preLibraryBounds || { width: b.width, height: Math.max(420, b.height - 360) };
      const targetW = Math.min(wa.width - 24, prev.width);
      const targetH = Math.min(wa.height - 32, prev.height);
      win.setBounds({ x: b.x, y: b.y, width: targetW, height: targetH }, true);
      this.preLibraryBounds = null;
      this.libraryExpanded = false;
    }
    return true;
  }

  async addWatchDir(dirPath) {
    if (!dirPath || !fs.existsSync(dirPath)) return this.getSnapshot();
    const resolved = path.resolve(dirPath);
    if (!this.data.watchDirs.includes(resolved)) {
      this.data.watchDirs.push(resolved);
      this._save();
      this._syncWatchers();
    }
    await this.scanAll();
    return this.getSnapshot();
  }

  async removeWatchDir(dirPath) {
    const resolved = path.resolve(dirPath);
    this.data.watchDirs = this.data.watchDirs.filter((d) => d !== resolved);
    for (const key of Object.keys(this.data.tracks)) {
      const stillCovered = this.data.watchDirs.some((d) => key === d || key.startsWith(d + path.sep));
      if (!stillCovered) delete this.data.tracks[key];
    }
    this.data.playlists = (this.data.playlists || []).filter((pl) =>
      this.data.watchDirs.some((d) => pl.path === d || pl.path.startsWith(d + path.sep))
    );
    this._save();
    this._syncWatchers();
    const snap = this.getSnapshot();
    this._broadcast('lib:updated', snap);
    return snap;
  }

  async scanAll() {
    if (this.scanning) return this.getSnapshot();
    this.scanning = true;
    this._broadcast('lib:progress', { scanning: true, scanned: 0, total: 0 });
    try {
      const foundAudio = new Set();
      const foundPlaylists = new Set();
      for (const dir of this.data.watchDirs) {
        if (!fs.existsSync(dir)) continue;
        const aList = [];
        const pList = [];
        walkLibraryFiles(dir, aList, pList);
        aList.forEach((f) => foundAudio.add(f));
        pList.forEach((f) => foundPlaylists.add(f));
      }

      // Also discover playlists saved in ~/.config/bandcamp-hybrid-desktop/playlists
      const cfgPlDir = path.join(this.configDir, 'playlists');
      if (fs.existsSync(cfgPlDir)) {
        const aList = [];
        const pList = [];
        walkLibraryFiles(cfgPlDir, aList, pList);
        pList.forEach((f) => foundPlaylists.add(f));
      }

      for (const existingPath of Object.keys(this.data.tracks)) {
        if (!foundAudio.has(existingPath) && !fs.existsSync(existingPath)) {
          delete this.data.tracks[existingPath];
        }
      }

      // Update M3U/M3U8 playlist list
      const playlists = [];
      for (const plPath of foundPlaylists) {
        try {
          const st = fs.statSync(plPath);
          const count = parseM3uPaths(plPath).length;
          playlists.push({
            path: plPath,
            name: path.basename(plPath, path.extname(plPath)),
            trackCount: count,
            mtimeMs: st.mtimeMs
          });
        } catch {}
      }
      playlists.sort((a, b) => a.name.localeCompare(b.name));
      this.data.playlists = playlists;

      const toScan = [];
      const statsMap = new Map();
      for (const f of foundAudio) {
        let st;
        try { st = fs.statSync(f); } catch { continue; }
        statsMap.set(f, st);
        const prev = this.data.tracks[f];
        if (!prev || prev.mtimeMs !== st.mtimeMs || prev.size !== st.size) {
          toScan.push(f);
        }
      }

      const batchSize = 120;
      let done = 0;
      const now = Date.now();
      for (let i = 0; i < toScan.length; i += batchSize) {
        const batch = toScan.slice(i, i + batchSize);
        const metaMap = await runPythonJson(PY_SCAN_SCRIPT, batch);
        for (const f of batch) {
          const st = statsMap.get(f);
          const m = metaMap[f] || {};
          const prev = this.data.tracks[f];
          this.data.tracks[f] = {
            path: f,
            title: m.title || path.basename(f, path.extname(f)),
            artist: m.artist || 'Unknown Artist',
            album: m.album || 'Unknown Album',
            genre: m.genre || '',
            year: m.year || '',
            trackNo: m.trackNo || '',
            duration: Number(m.duration) || 0,
            bitrate: Number(m.bitrate) || 0,
            codec: m.codec || path.extname(f).slice(1).toUpperCase(),
            hasArt: !!m.hasArt,
            size: st ? st.size : 0,
            mtimeMs: st ? st.mtimeMs : 0,
            addedAt: prev ? prev.addedAt : now,
            playCount: prev ? (prev.playCount || 0) : 0,
            lastPlayedAt: prev ? (prev.lastPlayedAt || 0) : 0
          };
        }
        done += batch.length;
        this._broadcast('lib:progress', { scanning: true, scanned: done, total: toScan.length });
      }

      this.data.lastScanAt = Date.now();
      this._save();
    } finally {
      this.scanning = false;
      const snap = this.getSnapshot();
      this._broadcast('lib:progress', { scanning: false, scanned: 0, total: 0 });
      this._broadcast('lib:updated', snap);
    }
    return this.getSnapshot();
  }

  async rescanFiles(filePaths) {
    const existing = filePaths.filter((p) => p && fs.existsSync(p));
    if (!existing.length) return;
    const metaMap = await runPythonJson(PY_SCAN_SCRIPT, existing);
    for (const filePath of existing) {
      const st = fs.statSync(filePath);
      const m = metaMap[filePath] || {};
      const prev = this.data.tracks[filePath];
      this.data.tracks[filePath] = {
        path: filePath,
        title: m.title || path.basename(filePath, path.extname(filePath)),
        artist: m.artist || 'Unknown Artist',
        album: m.album || 'Unknown Album',
        genre: m.genre || '',
        year: m.year || '',
        trackNo: m.trackNo || '',
        duration: Number(m.duration) || 0,
        bitrate: Number(m.bitrate) || 0,
        codec: m.codec || path.extname(filePath).slice(1).toUpperCase(),
        hasArt: !!m.hasArt,
        size: st.size,
        mtimeMs: st.mtimeMs,
        addedAt: prev ? prev.addedAt : Date.now(),
        playCount: prev ? (prev.playCount || 0) : 0,
        lastPlayedAt: prev ? (prev.lastPlayedAt || 0) : 0
      };
    }
    this._save();
    this._broadcast('lib:updated', this.getSnapshot());
  }

  recordPlay(track) {
    if (!track) return false;
    let entry = null;
    const lp = track.localPath || track.path;
    if (lp && this.data.tracks[lp]) {
      entry = this.data.tracks[lp];
    } else if (track.title) {
      const tNorm = String(track.title).trim().toLowerCase();
      const aNorm = String(track.artist || '').trim().toLowerCase();
      entry = Object.values(this.data.tracks).find(
        (x) => x.title.toLowerCase() === tNorm && (!aNorm || x.artist.toLowerCase() === aNorm)
      );
    }
    if (!entry) return false;
    entry.playCount = (entry.playCount || 0) + 1;
    entry.lastPlayedAt = Date.now();
    this._save();
    this._broadcast('lib:updated', this.getSnapshot());
    return true;
  }

  pruneMissing() {
    let removed = 0;
    for (const p of Object.keys(this.data.tracks)) {
      if (!fs.existsSync(p)) {
        delete this.data.tracks[p];
        removed++;
      }
    }
    this.data.playlists = (this.data.playlists || []).filter((pl) => fs.existsSync(pl.path));
    if (removed > 0) {
      this._save();
      this._broadcast('lib:updated', this.getSnapshot());
    }
    return { removed, snapshot: this.getSnapshot() };
  }

  findDuplicates() {
    const all = Object.values(this.data.tracks);
    const bySize = new Map();
    for (const t of all) {
      if (!bySize.has(t.size)) bySize.set(t.size, []);
      bySize.get(t.size).push(t);
    }

    const groups = [];
    const exactSeen = new Set();

    for (const [size, list] of bySize.entries()) {
      if (list.length < 2 || size === 0) continue;
      const byHash = new Map();
      for (const t of list) {
        const h = partialFileHash(t.path, size);
        if (!h) continue;
        if (!byHash.has(h)) byHash.set(h, []);
        byHash.get(h).push(t);
      }
      for (const dupes of byHash.values()) {
        if (dupes.length > 1) {
          dupes.forEach((d) => exactSeen.add(d.path));
          groups.push({ reason: 'Exact File Match', tracks: dupes });
        }
      }
    }

    const byMeta = new Map();
    for (const t of all) {
      if (exactSeen.has(t.path)) continue;
      const key = `${(t.artist || '').trim().toLowerCase()}::${(t.title || '').trim().toLowerCase()}`;
      if (!key || key === 'unknown artist::') continue;
      if (!byMeta.has(key)) byMeta.set(key, []);
      byMeta.get(key).push(t);
    }
    for (const dupes of byMeta.values()) {
      if (dupes.length > 1) {
        groups.push({ reason: 'Same Artist & Title', tracks: dupes });
      }
    }

    return groups;
  }

  saveSmartPlaylist(rule) {
    if (!rule || !rule.name) return this.getSnapshot();
    const id = rule.id || `sp-${Date.now()}`;
    const clean = {
      id,
      name: String(rule.name).trim(),
      codecs: Array.isArray(rule.codecs) ? rule.codecs.map((c) => String(c).trim().toUpperCase()).filter(Boolean) : [],
      query: String(rule.query || '').trim(),
      genre: String(rule.genre || '').trim(),
      minPlays: Math.max(0, Number(rule.minPlays) || 0),
      maxAgeDays: Math.max(0, Number(rule.maxAgeDays) || 0)
    };
    const list = this.data.smartPlaylists || [];
    const idx = list.findIndex((x) => x.id === id);
    if (idx >= 0) list[idx] = clean;
    else list.push(clean);
    this.data.smartPlaylists = list;
    this._save();
    const snap = this.getSnapshot();
    this._broadcast('lib:updated', snap);
    return snap;
  }

  deleteSmartPlaylist(id) {
    this.data.smartPlaylists = (this.data.smartPlaylists || []).filter((x) => x.id !== id);
    this._save();
    const snap = this.getSnapshot();
    this._broadcast('lib:updated', snap);
    return snap;
  }

  async trashFiles(filePaths) {
    const list = Array.isArray(filePaths) ? filePaths : [filePaths];
    let removed = 0;
    for (const fp of list) {
      if (fp && fs.existsSync(fp)) {
        await shell.trashItem(fp);
        delete this.data.tracks[fp];
        removed++;
      }
    }
    if (removed > 0) {
      this._save();
      this._broadcast('lib:updated', this.getSnapshot());
    }
    return { ok: removed > 0, removed, snapshot: this.getSnapshot() };
  }

  async readTags(filePath) {
    return runPythonJson(PY_TAG_IO_SCRIPT, { mode: 'read', path: filePath });
  }

  async writeTags({ path: filePath, tags, artAction, artPath }) {
    const res = await runPythonJson(PY_TAG_IO_SCRIPT, {
      mode: 'write',
      path: filePath,
      tags,
      artAction: artAction || 'keep',
      artPath: artPath || ''
    });
    if (res && res.ok) await this.rescanFiles([filePath]);
    return res;
  }

  async writeTagsBatch({ paths, tags, artAction, artPath }) {
    const res = await runPythonJson(PY_TAG_IO_SCRIPT, {
      mode: 'write_batch',
      paths: paths || [],
      tags: tags || {},
      artAction: artAction || 'keep',
      artPath: artPath || ''
    });
    if (res && Array.isArray(res.updated) && res.updated.length) {
      await this.rescanFiles(res.updated);
    }
    return res;
  }

  registerIpc() {
    ipcMain.handle('lib:get-snapshot', () => this.getSnapshot());
    ipcMain.handle('lib:set-window-layout', (_e, opts) => this.setWindowLayout(opts || {}));
    ipcMain.handle('lib:add-watch-folder', async () => {
      const res = await dialog.showOpenDialog(this.getDialogParent(), {
        title: 'Add Watched Music Folder',
        defaultPath: path.join(app.getPath('home'), 'Music'),
        properties: ['openDirectory', 'multiSelections']
      });
      if (res.canceled || !res.filePaths.length) return this.getSnapshot();
      for (const dir of res.filePaths) await this.addWatchDir(dir);
      return this.getSnapshot();
    });
    ipcMain.handle('lib:add-watch-path', (_e, dirPath) => this.addWatchDir(dirPath));
    ipcMain.handle('lib:remove-watch-folder', (_e, dirPath) => this.removeWatchDir(dirPath));
    ipcMain.handle('lib:rescan', () => this.scanAll());
    ipcMain.handle('lib:record-play', (_e, track) => this.recordPlay(track));
    ipcMain.handle('lib:resolve-tracks', (_e, filePaths) => {
      if (!Array.isArray(filePaths) || !filePaths.length) return [];
      return this.buildLocalTracksFromPaths(filePaths);
    });
    ipcMain.handle('lib:load-m3u-playlist', (_e, m3uPath) => {
      const paths = parseM3uPaths(m3uPath);
      return paths.length ? this.buildLocalTracksFromPaths(paths) : [];
    });
    ipcMain.handle('lib:save-smart-playlist', (_e, rule) => this.saveSmartPlaylist(rule));
    ipcMain.handle('lib:delete-smart-playlist', (_e, id) => this.deleteSmartPlaylist(id));
    ipcMain.handle('lib:prune-missing', () => this.pruneMissing());
    ipcMain.handle('lib:find-duplicates', () => this.findDuplicates());
    ipcMain.handle('lib:reveal-in-folder', (_e, filePath) => {
      if (filePath && fs.existsSync(filePath)) shell.showItemInFolder(filePath);
      return true;
    });
    ipcMain.handle('lib:trash-file', (_e, filePath) => this.trashFiles(filePath));
    ipcMain.handle('lib:read-tags', (_e, filePath) => this.readTags(filePath));
    ipcMain.handle('lib:write-tags', (_e, payload) => this.writeTags(payload));
    ipcMain.handle('lib:write-tags-batch', (_e, payload) => this.writeTagsBatch(payload));
    ipcMain.handle('lib:pick-cover-image', async () => {
      const res = await dialog.showOpenDialog(this.getDialogParent(), {
        title: 'Select Cover Art Image',
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
      });
      if (res.canceled || !res.filePaths.length) return null;
      return res.filePaths[0];
    });
  }
}

module.exports = { LibraryManager };
