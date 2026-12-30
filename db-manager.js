'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const instances = new Map();

class OmniDeckDB {
  constructor(configDir) {
    this.configDir = configDir;
    fs.mkdirSync(this.configDir, { recursive: true });
    this.dbPath = path.join(this.configDir, 'omnideck.db');
    this.db = new DatabaseSync(this.dbPath);

    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA synchronous = NORMAL;
      PRAGMA temp_store = MEMORY;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT
      );

      CREATE TABLE IF NOT EXISTS watch_dirs (
        dir TEXT PRIMARY KEY
      );

      CREATE TABLE IF NOT EXISTS tracks (
        path TEXT PRIMARY KEY,
        artist TEXT,
        album TEXT,
        title TEXT,
        genre TEXT,
        year INTEGER,
        duration REAL,
        bitrate INTEGER,
        format TEXT,
        plays INTEGER DEFAULT 0,
        dr REAL,
        bpm REAL,
        camelot TEXT,
        lufs REAL,
        true_peak REAL,
        lra REAL,
        crest_factor REAL,
        spec_status TEXT,
        mtime REAL,
        size INTEGER,
        raw_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tracks_artist ON tracks(artist);
      CREATE INDEX IF NOT EXISTS idx_tracks_album ON tracks(album);
      CREATE INDEX IF NOT EXISTS idx_tracks_genre ON tracks(genre);
      CREATE INDEX IF NOT EXISTS idx_tracks_plays ON tracks(plays);
      CREATE INDEX IF NOT EXISTS idx_tracks_dr ON tracks(dr);
      CREATE INDEX IF NOT EXISTS idx_tracks_spec_status ON tracks(spec_status);

      CREATE TABLE IF NOT EXISTS playlists (
        id TEXT PRIMARY KEY,
        raw_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS smart_playlists (
        id TEXT PRIMARY KEY,
        raw_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS waveforms (
        cache_key TEXT PRIMARY KEY,
        peaks_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS saved_streams (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        kind TEXT NOT NULL,
        url TEXT NOT NULL,
        title TEXT,
        artist TEXT,
        album TEXT,
        thumbnail TEXT,
        duration REAL,
        tags TEXT,
        added_at INTEGER NOT NULL,
        last_played_at INTEGER DEFAULT 0,
        plays INTEGER DEFAULT 0,
        raw_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_saved_streams_source ON saved_streams(source);
      CREATE INDEX IF NOT EXISTS idx_saved_streams_added_at ON saved_streams(added_at DESC);

      CREATE TABLE IF NOT EXISTS media_progress (
        media_key TEXT PRIMARY KEY,
        source TEXT,
        title TEXT,
        artist TEXT,
        thumbnail TEXT,
        url TEXT,
        position_sec REAL NOT NULL,
        duration_sec REAL,
        updated_at INTEGER NOT NULL,
        completed INTEGER DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_media_progress_updated ON media_progress(updated_at DESC);
    `);

    this._stmts = {
      getMeta: this.db.prepare('SELECT value FROM meta WHERE key = ?'),
      setMeta: this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
      upsertTrack: this.db.prepare(`
        INSERT INTO tracks (
          path, artist, album, title, genre, year, duration, bitrate, format,
          plays, dr, bpm, camelot, lufs, true_peak, lra, crest_factor,
          spec_status, mtime, size, raw_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(path) DO UPDATE SET
          artist = excluded.artist,
          album = excluded.album,
          title = excluded.title,
          genre = excluded.genre,
          year = excluded.year,
          duration = excluded.duration,
          bitrate = excluded.bitrate,
          format = excluded.format,
          plays = excluded.plays,
          dr = excluded.dr,
          bpm = excluded.bpm,
          camelot = excluded.camelot,
          lufs = excluded.lufs,
          true_peak = excluded.true_peak,
          lra = excluded.lra,
          crest_factor = excluded.crest_factor,
          spec_status = excluded.spec_status,
          mtime = excluded.mtime,
          size = excluded.size,
          raw_json = excluded.raw_json
      `),
      getWaveform: this.db.prepare('SELECT peaks_json FROM waveforms WHERE cache_key = ?'),
      upsertWaveform: this.db.prepare(`
        INSERT INTO waveforms (cache_key, peaks_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(cache_key) DO UPDATE SET
          peaks_json = excluded.peaks_json,
          updated_at = excluded.updated_at
      `),
      countWaveforms: this.db.prepare('SELECT COUNT(*) AS c FROM waveforms'),
      trimWaveforms: this.db.prepare(`
        DELETE FROM waveforms
        WHERE cache_key IN (
          SELECT cache_key FROM waveforms ORDER BY updated_at ASC LIMIT ?
        )
      `),
      listSavedStreams: this.db.prepare('SELECT * FROM saved_streams ORDER BY added_at DESC'),
      getSavedStream: this.db.prepare('SELECT * FROM saved_streams WHERE id = ? OR url = ? LIMIT 1'),
      upsertSavedStream: this.db.prepare(`
        INSERT INTO saved_streams (
          id, source, kind, url, title, artist, album, thumbnail, duration, tags, added_at, last_played_at, plays, raw_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          source = excluded.source,
          kind = excluded.kind,
          url = excluded.url,
          title = excluded.title,
          artist = excluded.artist,
          album = excluded.album,
          thumbnail = excluded.thumbnail,
          duration = excluded.duration,
          tags = excluded.tags,
          raw_json = excluded.raw_json
      `),
      deleteSavedStream: this.db.prepare('DELETE FROM saved_streams WHERE id = ? OR url = ?'),
      recordStreamPlay: this.db.prepare('UPDATE saved_streams SET plays = plays + 1, last_played_at = ? WHERE id = ? OR url = ?'),
      upsertProgress: this.db.prepare(`
        INSERT INTO media_progress (
          media_key, source, title, artist, thumbnail, url, position_sec, duration_sec, updated_at, completed
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(media_key) DO UPDATE SET
          source = excluded.source,
          title = excluded.title,
          artist = excluded.artist,
          thumbnail = excluded.thumbnail,
          url = excluded.url,
          position_sec = excluded.position_sec,
          duration_sec = excluded.duration_sec,
          updated_at = excluded.updated_at,
          completed = excluded.completed
      `),
      getProgress: this.db.prepare('SELECT * FROM media_progress WHERE media_key = ?'),
      listContinue: this.db.prepare('SELECT * FROM media_progress WHERE completed = 0 AND position_sec >= 5 ORDER BY updated_at DESC LIMIT ?'),
      deleteProgress: this.db.prepare('DELETE FROM media_progress WHERE media_key = ?')
    };

    this._lastTrackJson = new Map();

    if (!this.getMeta('schema_version')) {
      this.setMeta('schema_version', '1');
    }

    this._migrateLegacyJsonIfNeeded();
    this._migrateSchemaColumnsIfNeeded();
    this._migrateSchemaV3IfNeeded();
  }

  _migrateSchemaColumnsIfNeeded() {
    const ver = Number(this.getMeta('schema_version', '1')) || 1;
    if (ver >= 2) return;
    try {
      const rows = this.db.prepare('SELECT path, raw_json FROM tracks').all();
      const upd = this.db.prepare(
        'UPDATE tracks SET plays = ?, dr = ?, spec_status = ?, mtime = ? WHERE path = ?'
      );
      this.db.exec('BEGIN');
      for (const row of rows) {
        try {
          const t = JSON.parse(row.raw_json);
          const plays = Number(t.plays ?? t.playCount ?? 0) || 0;
          const drRaw = t.drScore ?? t.dr;
          const dr = (drRaw !== null && drRaw !== undefined && Number.isFinite(Number(drRaw))) ? Number(drRaw) : null;
          const spec = t.spectralStatus || t.specStatus || t.spec || null;
          const mtimeRaw = t.mtimeMs ?? t.mtime;
          const mtime = (mtimeRaw !== null && mtimeRaw !== undefined && Number.isFinite(Number(mtimeRaw))) ? Number(mtimeRaw) : null;
          upd.run(plays, dr, spec, mtime, row.path);
        } catch {}
      }
      this.setMeta('schema_version', '2');
      this.db.exec('COMMIT');
    } catch (err) {
      try { this.db.exec('ROLLBACK'); } catch {}
      console.warn('[DB] Schema v2 column backfill failed:', err?.message || err);
    }
  }

  _migrateSchemaV3IfNeeded() {
    const ver = Number(this.getMeta('schema_version', '1')) || 1;
    if (ver >= 3) return;
    try {
      this.setMeta('schema_version', '3');
    } catch (err) {
      console.warn('[DB] Schema v3 migration failed:', err?.message || err);
    }
  }

  getMeta(key, fallback = null) {
    const row = this._stmts.getMeta.get(key);
    return row ? row.value : fallback;
  }

  setMeta(key, value) {
    this._stmts.setMeta.run(key, String(value));
  }

  _backupLegacyFile(srcPath) {
    try {
      if (!fs.existsSync(srcPath)) return;
      if (!this._backupDir) {
        this._backupDir = path.join(this.configDir, `json-backup-pre-sqlite-${Date.now()}`);
        fs.mkdirSync(this._backupDir, { recursive: true });
      }
      const dest = path.join(this._backupDir, path.basename(srcPath));
      if (!fs.existsSync(dest)) fs.copyFileSync(srcPath, dest);
    } catch (err) {
      console.warn('[DB] Backup failed for', srcPath, err?.message || err);
    }
  }

  _migrateLegacyJsonIfNeeded() {
    // 1. Migrate library-index.json
    if (this.getMeta('migrated_library_json') !== '1') {
      const libPath = path.join(this.configDir, 'library-index.json');
      if (fs.existsSync(libPath)) {
        try {
          this._backupLegacyFile(libPath);
          const parsed = JSON.parse(fs.readFileSync(libPath, 'utf8'));
          this.saveLibraryState({
            watchDirs: Array.isArray(parsed.watchDirs) ? parsed.watchDirs : [],
            tracks: parsed.tracks && typeof parsed.tracks === 'object' ? parsed.tracks : {},
            playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
            smartPlaylists: Array.isArray(parsed.smartPlaylists) ? parsed.smartPlaylists : [],
            lastScanAt: parsed.lastScanAt || 0
          });
          console.log(`[DB] Migrated library-index.json (${Object.keys(parsed.tracks || {}).length} tracks) to SQLite`);
        } catch (err) {
          console.warn('[DB] Failed migrating library-index.json:', err?.message || err);
        }
      }
      this.setMeta('migrated_library_json', '1');
    }

    // 2. Migrate waveform-cache.json
    if (this.getMeta('migrated_waveform_json') !== '1') {
      const wfPath = path.join(this.configDir, 'waveform-cache.json');
      if (fs.existsSync(wfPath)) {
        try {
          this._backupLegacyFile(wfPath);
          const parsed = JSON.parse(fs.readFileSync(wfPath, 'utf8'));
          if (parsed && typeof parsed === 'object') {
            const entries = Object.entries(parsed);
            const now = Date.now();
            this.db.exec('BEGIN');
            try {
              for (const [k, peaks] of entries) {
                if (Array.isArray(peaks) && peaks.length) {
                  this._stmts.upsertWaveform.run(k, JSON.stringify(peaks), now);
                }
              }
              this.db.exec('COMMIT');
              console.log(`[DB] Migrated waveform-cache.json (${entries.length} waveforms) to SQLite`);
            } catch (e) {
              this.db.exec('ROLLBACK');
              throw e;
            }
          }
        } catch (err) {
          console.warn('[DB] Failed migrating waveform-cache.json:', err?.message || err);
        }
      }
      this.setMeta('migrated_waveform_json', '1');
    }
  }

  loadLibraryState(defaultSmartPlaylists = []) {
    const watchDirs = this.db.prepare('SELECT dir FROM watch_dirs').all().map((r) => r.dir);
    const tracks = {};
    this._lastTrackJson.clear();
    for (const row of this.db.prepare('SELECT path, raw_json FROM tracks').all()) {
      try {
        tracks[row.path] = JSON.parse(row.raw_json);
        this._lastTrackJson.set(row.path, row.raw_json);
      } catch { /* ignore malformed row */ }
    }
    const playlists = [];
    for (const row of this.db.prepare('SELECT raw_json FROM playlists').all()) {
      try { playlists.push(JSON.parse(row.raw_json)); } catch {}
    }
    const smartPlaylists = [];
    for (const row of this.db.prepare('SELECT raw_json FROM smart_playlists').all()) {
      try { smartPlaylists.push(JSON.parse(row.raw_json)); } catch {}
    }
    const lastScanAt = Number(this.getMeta('lastScanAt', '0')) || 0;
    return {
      version: 2,
      watchDirs,
      tracks,
      playlists,
      smartPlaylists: smartPlaylists.length ? smartPlaylists : [...defaultSmartPlaylists],
      lastScanAt
    };
  }

  saveLibraryState(data) {
    if (!data || typeof data !== 'object') return;
    const watchDirs = Array.isArray(data.watchDirs) ? data.watchDirs : [];
    const tracksObj = data.tracks && typeof data.tracks === 'object' ? data.tracks : {};
    const playlists = Array.isArray(data.playlists) ? data.playlists : [];
    const smartPlaylists = Array.isArray(data.smartPlaylists) ? data.smartPlaylists : [];

    this.db.exec('BEGIN');
    try {
      this.db.exec('DELETE FROM watch_dirs');
      const insDir = this.db.prepare('INSERT OR IGNORE INTO watch_dirs (dir) VALUES (?)');
      for (const d of watchDirs) {
        if (typeof d === 'string' && d) insDir.run(d);
      }

      const incomingPaths = new Set();
      for (const [p, t] of Object.entries(tracksObj)) {
        if (!p || !t) continue;
        incomingPaths.add(p);
        const serialized = JSON.stringify(t);
        if (this._lastTrackJson.get(p) === serialized) continue;
        const drVal = t.drScore ?? t.dr;
        const mtimeVal = t.mtimeMs ?? t.mtime;
        this._stmts.upsertTrack.run(
          p,
          t.artist || '',
          t.album || '',
          t.title || '',
          t.genre || '',
          Number.isFinite(Number(t.year)) ? Number(t.year) : null,
          Number.isFinite(Number(t.duration)) ? Number(t.duration) : null,
          Number.isFinite(Number(t.bitrate)) ? Number(t.bitrate) : null,
          t.format || t.ext || '',
          Number(t.plays ?? t.playCount ?? 0) || 0,
          (drVal !== null && drVal !== undefined && Number.isFinite(Number(drVal))) ? Number(drVal) : null,
          Number.isFinite(Number(t.bpm)) ? Number(t.bpm) : null,
          t.camelot || t.key || null,
          Number.isFinite(Number(t.lufs)) ? Number(t.lufs) : null,
          Number.isFinite(Number(t.truePeak)) ? Number(t.truePeak) : null,
          Number.isFinite(Number(t.lra)) ? Number(t.lra) : null,
          Number.isFinite(Number(t.crestFactor)) ? Number(t.crestFactor) : null,
          t.spectralStatus || t.specStatus || t.spec || null,
          (mtimeVal !== null && mtimeVal !== undefined && Number.isFinite(Number(mtimeVal))) ? Number(mtimeVal) : null,
          Number.isFinite(Number(t.size)) ? Number(t.size) : null,
          serialized
        );
        this._lastTrackJson.set(p, serialized);
      }

      // Prune tracks that were removed from the library
      const delTrack = this.db.prepare('DELETE FROM tracks WHERE path = ?');
      for (const existingPath of [...this._lastTrackJson.keys()]) {
        if (!incomingPaths.has(existingPath)) {
          delTrack.run(existingPath);
          this._lastTrackJson.delete(existingPath);
        }
      }

      this.db.exec('DELETE FROM playlists');
      const insPl = this.db.prepare('INSERT INTO playlists (id, raw_json) VALUES (?, ?)');
      playlists.forEach((pl, idx) => {
        const id = String(pl?.id || pl?.path || pl?.name || `pl_${idx}`);
        insPl.run(id, JSON.stringify(pl));
      });

      this.db.exec('DELETE FROM smart_playlists');
      const insSpl = this.db.prepare('INSERT INTO smart_playlists (id, raw_json) VALUES (?, ?)');
      smartPlaylists.forEach((spl, idx) => {
        const id = String(spl?.id || spl?.name || `spl_${idx}`);
        insSpl.run(id, JSON.stringify(spl));
      });

      this.setMeta('lastScanAt', Number(data.lastScanAt || 0));
      this.db.exec('COMMIT');
    } catch (err) {
      try { this.db.exec('ROLLBACK'); } catch {}
      console.warn('[DB] saveLibraryState failed:', err?.message || err);
    }
  }

  getWaveform(key) {
    if (!key) return null;
    try {
      const row = this._stmts.getWaveform.get(key);
      if (!row) return null;
      const peaks = JSON.parse(row.peaks_json);
      return Array.isArray(peaks) && peaks.length ? peaks : null;
    } catch {
      return null;
    }
  }

  saveWaveform(key, peaks) {
    if (!key || !Array.isArray(peaks) || !peaks.length) return false;
    try {
      this._stmts.upsertWaveform.run(key, JSON.stringify(peaks), Date.now());
      const countRow = this._stmts.countWaveforms.get();
      if (countRow && countRow.c > 15000) {
        this._stmts.trimWaveforms.run(countRow.c - 14000);
      }
      return true;
    } catch (err) {
      console.warn('[DB] saveWaveform failed:', err?.message || err);
      return false;
    }
  }

  _hydrateStreamRow(row) {
    if (!row) return null;
    let raw = {};
    try { raw = JSON.parse(row.raw_json || '{}'); } catch {}
    return {
      ...raw,
      id: row.id,
      source: row.source,
      kind: row.kind,
      url: row.url,
      title: row.title || raw.title || row.url,
      artist: row.artist || raw.artist || '',
      album: row.album || raw.album || '',
      thumbnail: row.thumbnail || raw.thumbnail || '',
      duration: Number(row.duration) || Number(raw.duration) || 0,
      tags: row.tags ? String(row.tags).split(',').map((s) => s.trim()).filter(Boolean) : [],
      addedAt: Number(row.added_at) || 0,
      lastPlayedAt: Number(row.last_played_at) || 0,
      playCount: Number(row.plays) || 0
    };
  }

  listSavedStreams() {
    try {
      return this._stmts.listSavedStreams.all().map((r) => this._hydrateStreamRow(r)).filter(Boolean);
    } catch (err) {
      console.warn('[DB] listSavedStreams failed:', err?.message || err);
      return [];
    }
  }

  saveStream(entry) {
    if (!entry || !entry.url) return null;
    const url = String(entry.url).trim();
    if (!/^https?:\/\//i.test(url)) return null;
    const meta = normalizeStreamKey(url, entry.source);
    const id = String(entry.id || meta.id);
    const source = String(entry.source || meta.source || 'web');
    const kind = String(entry.kind || (entry.isAudioOnly ? 'audio' : 'video'));
    const tagsArr = Array.isArray(entry.tags)
      ? entry.tags.map((t) => String(t).trim()).filter(Boolean)
      : (typeof entry.tags === 'string' ? entry.tags.split(',').map((t) => t.trim()).filter(Boolean) : []);
    const existing = this._stmts.getSavedStream.get(id, url);
    const addedAt = existing ? Number(existing.added_at) || Date.now() : Date.now();
    const lastPlayedAt = existing ? Number(existing.last_played_at) || 0 : (Number(entry.lastPlayedAt) || 0);
    const plays = existing ? Number(existing.plays) || 0 : (Number(entry.playCount || entry.plays) || 0);
    const raw = {
      ...entry,
      id,
      source,
      kind,
      url,
      tags: tagsArr
    };
    this._stmts.upsertSavedStream.run(
      id,
      source,
      kind,
      url,
      String(entry.title || url).trim(),
      String(entry.artist || '').trim(),
      String(entry.album || '').trim(),
      String(entry.thumbnail || entry.artUrl || '').trim(),
      Number.isFinite(Number(entry.duration)) ? Number(entry.duration) : 0,
      tagsArr.join(', '),
      addedAt,
      lastPlayedAt,
      plays,
      JSON.stringify(raw)
    );
    return this._hydrateStreamRow(this._stmts.getSavedStream.get(id, url));
  }

  deleteSavedStream(idOrUrl) {
    const key = String(idOrUrl || '').trim();
    if (!key) return false;
    try {
      this._stmts.deleteSavedStream.run(key, key);
      return true;
    } catch {
      return false;
    }
  }

  recordStreamPlay(idOrUrl) {
    const key = String(idOrUrl || '').trim();
    if (!key) return false;
    try {
      const meta = normalizeStreamKey(key);
      this._stmts.recordStreamPlay.run(Date.now(), meta.id, key);
      return true;
    } catch {
      return false;
    }
  }

  saveProgress(payload) {
    if (!payload || typeof payload !== 'object') return null;
    const mediaKey = String(payload.mediaKey || payload.url || payload.path || '').trim();
    if (!mediaKey) return null;
    const positionSec = Math.max(0, Number(payload.positionSec) || 0);
    const durationSec = Math.max(0, Number(payload.durationSec) || 0);
    const completed = (durationSec > 0 && (positionSec >= durationSec - 5 || positionSec / durationSec >= 0.95)) ? 1 : 0;
    const now = Date.now();
    this._stmts.upsertProgress.run(
      mediaKey,
      String(payload.source || 'local'),
      String(payload.title || ''),
      String(payload.artist || ''),
      String(payload.thumbnail || ''),
      String(payload.url || payload.path || ''),
      positionSec,
      durationSec,
      now,
      completed
    );
    return {
      mediaKey,
      source: String(payload.source || 'local'),
      title: String(payload.title || ''),
      artist: String(payload.artist || ''),
      thumbnail: String(payload.thumbnail || ''),
      url: String(payload.url || payload.path || ''),
      positionSec,
      durationSec,
      updatedAt: now,
      completed: Boolean(completed)
    };
  }

  getProgress(mediaKey) {
    const key = String(mediaKey || '').trim();
    if (!key) return null;
    try {
      const row = this._stmts.getProgress.get(key);
      if (!row) return null;
      return {
        mediaKey: row.media_key,
        source: row.source || 'local',
        title: row.title || '',
        artist: row.artist || '',
        thumbnail: row.thumbnail || '',
        url: row.url || '',
        positionSec: Number(row.position_sec) || 0,
        durationSec: Number(row.duration_sec) || 0,
        updatedAt: Number(row.updated_at) || 0,
        completed: Boolean(row.completed)
      };
    } catch {
      return null;
    }
  }

  listContinueItems(limit = 24) {
    const lim = Math.max(1, Math.min(100, Number(limit) || 24));
    try {
      return this._stmts.listContinue.all(lim).map((row) => ({
        mediaKey: row.media_key,
        source: row.source || 'local',
        title: row.title || '',
        artist: row.artist || '',
        thumbnail: row.thumbnail || '',
        url: row.url || '',
        positionSec: Number(row.position_sec) || 0,
        durationSec: Number(row.duration_sec) || 0,
        updatedAt: Number(row.updated_at) || 0,
        completed: false
      }));
    } catch {
      return [];
    }
  }

  clearProgress(mediaKey) {
    const key = String(mediaKey || '').trim();
    if (!key) return false;
    try {
      this._stmts.deleteProgress.run(key);
      return true;
    } catch {
      return false;
    }
  }

  close() {
    try { this.db.close(); } catch {}
  }
}

function normalizeStreamKey(rawUrl, sourceHint = '') {
  const s = String(rawUrl || '').trim();
  const hint = String(sourceHint || '').trim().toLowerCase();
  if (/^(yt|bc|vimeo|web):/i.test(s)) {
    const [prefix] = s.split(':', 1);
    return { id: s, source: hint || prefix.toLowerCase() };
  }
  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (id) return { id: `yt:${id}`, source: 'youtube' };
    }
    if (host.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return { id: `yt:${v}`, source: 'youtube' };
      const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{6,})/);
      if (m) return { id: `yt:${m[1]}`, source: 'youtube' };
      const list = u.searchParams.get('list');
      if (list) return { id: `ytlist:${list}`, source: 'youtube' };
    }
    if (host.includes('bandcamp.com')) {
      u.hash = '';
      u.search = '';
      return { id: `bc:${u.toString()}`, source: 'bandcamp' };
    }
    if (host.includes('vimeo.com')) {
      const m = u.pathname.match(/^\/(\d+)/);
      if (m) return { id: `vimeo:${m[1]}`, source: 'vimeo' };
    }
    return { id: `web:${u.toString()}`, source: hint || 'web' };
  } catch {
    return { id: `web:${s}`, source: hint || 'web' };
  }
}

function getDbManager(configDir) {
  const resolved = path.resolve(configDir);
  const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  if (!instances.has(key)) {
    instances.set(key, new OmniDeckDB(resolved));
  }
  return instances.get(key);
}

function closeAllDbs() {
  for (const inst of instances.values()) {
    inst.close();
  }
  instances.clear();
}

module.exports = { getDbManager, closeAllDbs, normalizeStreamKey };
