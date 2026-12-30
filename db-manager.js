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
      `)
    };

    this._lastTrackJson = new Map();

    if (!this.getMeta('schema_version')) {
      this.setMeta('schema_version', '1');
    }

    this._migrateLegacyJsonIfNeeded();
    this._migrateSchemaColumnsIfNeeded();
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

  close() {
    try { this.db.close(); } catch {}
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

module.exports = { getDbManager, closeAllDbs };
