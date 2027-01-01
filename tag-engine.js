'use strict';

const fs = require('node:fs');
const path = require('node:path');
const taglib = require('node-taglib-sharp');

const { File: TagLibFile, ByteVector, Picture, PictureType } = taglib;

let mmPromise = null;
function getMM() {
  if (!mmPromise) mmPromise = import('music-metadata');
  return mmPromise;
}

const IMAGE_MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp'
};

const ID3V1_GENRES = [
  'Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop', 'Jazz', 'Metal',
  'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock', 'Techno', 'Industrial',
  'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack', 'Euro-Techno', 'Ambient', 'Trip-Hop',
  'Vocal', 'Jazz+Funk', 'Fusion', 'Trance', 'Classical', 'Instrumental', 'Acid', 'House', 'Game',
  'Sound Clip', 'Gospel', 'Noise', 'AlternRock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative',
  'Instrumental Pop', 'Instrumental Rock', 'Ethnic', 'Gothic', 'Darkwave', 'Techno-Industrial',
  'Electronic', 'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta',
  'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret', 'New Wave',
  'Psychadelic', 'Rave', 'Showtunes', 'Trailer', 'Lo-Fi', 'Tribal', 'Acid Punk', 'Acid Jazz',
  'Polka', 'Retro', 'Musical', 'Rock & Roll', 'Hard Rock'
];

function sniffImageMime(data, fallback = 'image/jpeg') {
  if (!data || data.length < 4) return fallback;
  if (data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) return 'image/png';
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (
    data.length >= 12 &&
    data[0] === 0x52 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x46 &&
    data[8] === 0x57 && data[9] === 0x45 && data[10] === 0x42 && data[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (data[0] === 0x47 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x38) return 'image/gif';
  if (data[0] === 0x42 && data[1] === 0x4d) return 'image/bmp';
  return fallback && String(fallback).includes('/') ? String(fallback) : 'image/jpeg';
}

function cleanGenreToken(tok) {
  const t = String(tok || '').replace(/\0/g, '').trim();
  if (!t) return '';
  if (t.startsWith('(') && t.includes(')')) {
    const close = t.indexOf(')');
    const inner = t.slice(1, close);
    const tail = t.slice(close + 1).trim();
    if (/^\d+$/.test(inner)) {
      const idx = parseInt(inner, 10);
      return tail || ID3V1_GENRES[idx] || '';
    }
  }
  if (/^\d+$/.test(t)) {
    const idx = parseInt(t, 10);
    return ID3V1_GENRES[idx] || t;
  }
  return t;
}

function cleanGenres(rawGenres) {
  const vals = [];
  const seen = new Set();
  const push = (v) => {
    if (v === null || v === undefined) return;
    if (Array.isArray(v)) {
      v.forEach(push);
      return;
    }
    for (const part of String(v).replace(/;/g, '/').split('/')) {
      const c = cleanGenreToken(part);
      if (c && !seen.has(c.toLowerCase())) {
        seen.add(c.toLowerCase());
        vals.push(c);
      }
    }
  };
  push(rawGenres);
  return vals.slice(0, 3).join(' / ');
}

function parseRgNum(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const s = String(val).trim().toLowerCase().replace(/db$/i, '').trim();
  const num = Number(s);
  return Number.isFinite(num) ? num : null;
}

function extractNativeValueText(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (v instanceof Uint8Array || Buffer.isBuffer(v)) {
    return Buffer.from(v).toString('utf8');
  }
  if (typeof v === 'object') {
    if (v.value !== undefined) return extractNativeValueText(v.value);
    if (v.text !== undefined) {
      return Array.isArray(v.text) ? v.text.map(extractNativeValueText).filter(Boolean).join('\n') : extractNativeValueText(v.text);
    }
  }
  return '';
}

function extractReplayGain(common, native) {
  const res = {
    rgTrackGain: null,
    rgTrackPeak: null,
    rgAlbumGain: null,
    rgAlbumPeak: null
  };

  if (common) {
    if (common.replayGainTrackGain && Number.isFinite(common.replayGainTrackGain.dB)) {
      res.rgTrackGain = Math.round(common.replayGainTrackGain.dB * 10000) / 10000;
    }
    if (common.replayGainTrackPeak && Number.isFinite(common.replayGainTrackPeak.ratio)) {
      res.rgTrackPeak = Math.round(common.replayGainTrackPeak.ratio * 1000000) / 1000000;
    }
    if (common.replayGainAlbumGain && Number.isFinite(common.replayGainAlbumGain.dB)) {
      res.rgAlbumGain = Math.round(common.replayGainAlbumGain.dB * 10000) / 10000;
    }
    if (common.replayGainAlbumPeak && Number.isFinite(common.replayGainAlbumPeak.ratio)) {
      res.rgAlbumPeak = Math.round(common.replayGainAlbumPeak.ratio * 1000000) / 1000000;
    }
  }

  if (
    res.rgTrackGain !== null &&
    res.rgTrackPeak !== null &&
    res.rgAlbumGain !== null &&
    res.rgAlbumPeak !== null
  ) {
    return res;
  }

  // Fallback: inspect native tags across ID3v2 TXXX, Vorbis/APE, and iTunes freeform atoms
  if (native && typeof native === 'object') {
    const keyMap = {
      replaygain_track_gain: ['rgTrackGain', 4],
      replaygain_track_peak: ['rgTrackPeak', 6],
      replaygain_album_gain: ['rgAlbumGain', 4],
      replaygain_album_peak: ['rgAlbumPeak', 6]
    };
    for (const tags of Object.values(native)) {
      if (!Array.isArray(tags)) continue;
      for (const item of tags) {
        if (!item || !item.id) continue;
        let kl = String(item.id).toLowerCase();
        if (kl.startsWith('txxx:')) kl = kl.slice(5);
        else if (kl.startsWith('----:com.apple.itunes:')) kl = kl.slice('----:com.apple.itunes:'.length);
        const target = keyMap[kl];
        if (!target || res[target[0]] !== null) continue;
        const num = parseRgNum(extractNativeValueText(item.value));
        if (num !== null) {
          const mult = Math.pow(10, target[1]);
          res[target[0]] = Math.round(num * mult) / mult;
        }
      }
    }
  }

  return res;
}

function getTagEngineStatus() {
  return {
    ok: true,
    engine: 'native-js',
    reader: 'music-metadata',
    writer: 'node-taglib-sharp',
    hasPython: true,
    hasMutagen: true,
    cmd: 'built-in',
    executable: 'Built-in Tag Engine (music-metadata + node-taglib-sharp)',
    platform: process.platform,
    error: ''
  };
}

const { extractBandcampUrl } = require('./main/bandcamp-art');

async function scanOneFile(mm, filePath) {
  const codec = path.extname(filePath).replace(/^\./, '').toUpperCase();
  const baseName = path.basename(filePath, path.extname(filePath));
  try {
    const meta = await mm.parseFile(filePath, { duration: true });
    const common = meta.common || {};
    const format = meta.format || {};
    const native = meta.native || {};
    const duration = Number(format.duration) || 0;
    const rawBr = Number(format.bitrate) || 0;
    const bitrate = rawBr > 0 ? Math.round(rawBr / 1000) : 0;
    const firstStr = (v) => String(Array.isArray(v) ? (v[0] ?? '') : (v ?? '')).trim();
    const artist = String(common.artist || common.albumArtist || common.albumartist || '').trim() || 'Unknown Artist';
    const albumArtist = String(common.albumArtist || common.albumartist || '').trim();
    const album = String(common.album || '').trim() || 'Unknown Album';
    const title = String(common.title || '').trim() || baseName;
    const genre = cleanGenres(common.genres ?? common.genre);
    const year = common.year ? String(common.year).slice(0, 4) : (common.date ? String(common.date).slice(0, 4) : '');
    const rawTrackNo = common.trackNumber ?? (common.track && common.track.no);
    const trackNo = rawTrackNo ? String(rawTrackNo) : '';
    const hasArt = Array.isArray(common.picture) && common.picture.length > 0;
    const musicBrainzReleaseId = firstStr(common.musicbrainz_albumid);
    const musicBrainzReleaseGroupId = firstStr(common.musicbrainz_releasegroupid);
    const musicBrainzTrackId = firstStr(common.musicbrainz_trackid || common.musicbrainz_recordingid);
    const bandcampUrl = extractBandcampUrl(common);
    const rg = extractReplayGain(common, native);

    return {
      title,
      artist,
      albumArtist,
      album,
      genre,
      year,
      trackNo,
      duration: Math.round(duration * 100) / 100,
      bitrate,
      codec,
      hasArt,
      musicBrainzReleaseId,
      musicBrainzReleaseGroupId,
      musicBrainzTrackId,
      bandcampUrl,
      ...rg
    };
  } catch (err) {
    return {
      title: baseName,
      artist: 'Unknown Artist',
      album: 'Unknown Album',
      genre: '',
      year: '',
      trackNo: '',
      duration: 0,
      bitrate: 0,
      codec,
      hasArt: false,
      rgTrackGain: null,
      rgTrackPeak: null,
      rgAlbumGain: null,
      rgAlbumPeak: null,
      error: err && err.message ? err.message : String(err)
    };
  }
}

async function scanAudioFiles(filePaths, concurrency = 8) {
  const list = Array.isArray(filePaths) ? filePaths : [];
  if (!list.length) return {};
  const mm = await getMM();
  const out = {};
  const workers = Math.max(1, Math.min(concurrency, list.length));
  let idx = 0;

  async function worker() {
    while (idx < list.length) {
      const i = idx++;
      const p = list[i];
      if (!p) continue;
      out[p] = await scanOneFile(mm, p);
    }
  }

  await Promise.all(Array.from({ length: workers }, () => worker()));
  return out;
}

async function extractEmbeddedArt(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const mm = await getMM();
    const meta = await mm.parseFile(filePath, { skipCovers: false });
    const pics = meta?.common?.picture;
    if (!Array.isArray(pics) || !pics.length) return null;
    const pic = (typeof mm.selectCover === 'function' ? mm.selectCover(pics) : null) || pics[0];
    if (!pic || !pic.data || !pic.data.length) return null;
    const buf = Buffer.from(pic.data);
    const mime = sniffImageMime(buf, pic.format || 'image/jpeg');
    return {
      mime,
      buffer: buf,
      dataUrl: `data:${mime};base64,${buf.toString('base64')}`
    };
  } catch {
    return null;
  }
}

async function extractEmbeddedLyrics(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { ok: false, text: '', synced: [] };
  }
  try {
    const mm = await getMM();
    const meta = await mm.parseFile(filePath, { skipCovers: true });
    const commonLyrics = meta?.common?.lyrics;
    let text = '';
    let synced = [];

    // 1. Normalized common.lyrics from music-metadata
    if (Array.isArray(commonLyrics) && commonLyrics.length) {
      for (const entry of commonLyrics) {
        if (!entry) continue;
        if (typeof entry === 'string' && entry.trim()) {
          text = entry.trim();
          break;
        }
        if (Array.isArray(entry.syncText) && entry.syncText.length) {
          const rows = entry.syncText
            .filter((r) => r && Number.isFinite(Number(r.timestamp)))
            .map((r) => ({ time: Math.round((Number(r.timestamp) / 1000) * 1000) / 1000, text: String(r.text || '').trim() }));
          if (rows.length) {
            rows.sort((a, b) => a.time - b.time);
            synced = rows;
            text = rows.map((r) => r.text).filter(Boolean).join('\n');
            break;
          }
        }
        if (typeof entry.text === 'string' && entry.text.trim()) {
          text = entry.text.trim();
          break;
        }
      }
    }

    // 2. Fallback: scan native frames for non-standard lyric tags
    if (!text && !synced.length && meta?.native && typeof meta.native === 'object') {
      const exactTargets = new Set([
        'uslt', 'sylt', '©lyr', 'lyrics', 'unsyncedlyrics', 'unsynced lyrics',
        'syncedlyrics', 'synced lyrics', 'wm/lyrics', 'wm/lyrics_synchronised'
      ]);
      for (const tags of Object.values(meta.native)) {
        if (!Array.isArray(tags)) continue;
        for (const item of tags) {
          if (!item || !item.id) continue;
          const idLow = String(item.id).trim().toLowerCase();
          const isMatch =
            exactTargets.has(idLow) ||
            idLow.startsWith('uslt') ||
            idLow.startsWith('txxx:lyrics') ||
            idLow.startsWith('txxx:unsyncedlyrics') ||
            idLow.startsWith('txxx:unsynced lyrics') ||
            idLow.startsWith('txxx:syncedlyrics') ||
            idLow.startsWith('txxx:synced lyrics') ||
            (idLow.startsWith('----:com.apple.itunes:') && idLow.includes('lyric')) ||
            idLow.startsWith('lyrics-') ||
            idLow.startsWith('lyrics:') ||
            idLow.startsWith('unsyncedlyrics-') ||
            idLow.startsWith('unsyncedlyrics:') ||
            idLow.startsWith('syncedlyrics-') ||
            idLow.startsWith('syncedlyrics:');
          if (!isMatch) continue;
          const val = extractNativeValueText(item.value).trim();
          if (val) {
            text = val;
            break;
          }
        }
        if (text) break;
      }
    }

    return {
      ok: Boolean(text.trim() || synced.length),
      text: text.trim(),
      synced
    };
  } catch (err) {
    return { ok: false, text: '', synced: [], error: err && err.message ? err.message : String(err) };
  }
}

async function readTrackTags(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { ok: false, error: 'File not found' };
  }
  try {
    const mm = await getMM();
    const meta = await mm.parseFile(filePath, { skipCovers: false });
    const common = meta.common || {};
    const pics = common.picture;
    let artDataUrl = null;
    if (Array.isArray(pics) && pics.length) {
      const pic = (typeof mm.selectCover === 'function' ? mm.selectCover(pics) : null) || pics[0];
      if (pic && pic.data && pic.data.length) {
        const buf = Buffer.from(pic.data);
        const mime = sniffImageMime(buf, pic.format || 'image/jpeg');
        artDataUrl = `data:${mime};base64,${buf.toString('base64')}`;
      }
    }
    return {
      ok: true,
      tags: {
        title: String(common.title || '').trim(),
        artist: String(common.artist || '').trim(),
        album: String(common.album || '').trim(),
        genre: cleanGenres(common.genres ?? common.genre),
        year: common.year ? String(common.year).slice(0, 4) : (common.date ? String(common.date).slice(0, 4) : ''),
        trackNo: (common.trackNumber ?? (common.track && common.track.no)) ? String(common.trackNumber ?? common.track.no) : ''
      },
      artDataUrl
    };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

function applyTagsToFile(filePath, tags = {}, artAction = 'keep', imgBytes = null, mime = 'image/jpeg', allowClearBlank = true) {
  const file = TagLibFile.createFromPath(filePath);
  try {
    const tag = file.tag;
    if ('title' in tags) {
      const val = String(tags.title ?? '').trim();
      if (val) tag.title = val;
      else if (allowClearBlank) tag.title = '';
    }
    if ('artist' in tags) {
      const val = String(tags.artist ?? '').trim();
      if (val) tag.performers = [val];
      else if (allowClearBlank) tag.performers = [];
    }
    if ('album' in tags) {
      const val = String(tags.album ?? '').trim();
      if (val) tag.album = val;
      else if (allowClearBlank) tag.album = '';
    }
    if ('genre' in tags) {
      const val = String(tags.genre ?? '').trim();
      if (val) tag.genres = val.split(/[;/]+/).map((s) => s.trim()).filter(Boolean);
      else if (allowClearBlank) tag.genres = [];
    }
    if ('year' in tags) {
      const val = String(tags.year ?? '').trim();
      if (val) {
        const y = parseInt(val.slice(0, 4), 10);
        if (Number.isFinite(y) && y > 0) tag.year = y;
      } else if (allowClearBlank) {
        tag.year = 0;
      }
    }
    if ('trackNo' in tags || 'trackNumber' in tags) {
      const val = String(tags.trackNo ?? tags.trackNumber ?? '').trim();
      if (val) {
        const n = parseInt(val.split('/')[0], 10);
        if (Number.isFinite(n) && n >= 0) tag.track = n;
      } else if (allowClearBlank) {
        tag.track = 0;
      }
    }
    if ('discNo' in tags || 'discNumber' in tags) {
      const val = String(tags.discNo ?? tags.discNumber ?? '').trim();
      if (val) {
        const d = parseInt(val.split('/')[0], 10);
        if (Number.isFinite(d) && d >= 0) tag.disc = d;
      } else if (allowClearBlank) {
        tag.disc = 0;
      }
    }
    if ('albumArtist' in tags) {
      const val = String(tags.albumArtist ?? '').trim();
      if (val) tag.albumArtists = [val];
      else if (allowClearBlank) tag.albumArtists = [];
    }
    if ('label' in tags || 'publisher' in tags) {
      const val = String(tags.label ?? tags.publisher ?? '').trim();
      try {
        if (val) tag.publisher = val;
        else if (allowClearBlank) tag.publisher = '';
      } catch { /* format may not support publisher */ }
    }
    for (const mbKey of ['musicBrainzReleaseId', 'musicBrainzReleaseGroupId', 'musicBrainzTrackId']) {
      if (mbKey in tags) {
        const val = String(tags[mbKey] ?? '').trim();
        try {
          if (val) tag[mbKey] = val;
          else if (allowClearBlank) tag[mbKey] = '';
        } catch { /* format may not support MBID frame */ }
      }
    }

    if (artAction === 'set' && imgBytes && imgBytes.length) {
      const bv = ByteVector.fromByteArray(imgBytes);
      const pic = Picture.fromFullData(bv, PictureType.FrontCover, mime || 'image/jpeg', 'Cover');
      tag.pictures = [pic];
    } else if (artAction === 'clear') {
      tag.pictures = [];
    }

    file.save();
  } finally {
    file.dispose();
  }
}

async function retryOnWinLock(fn, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const code = err && err.code;
      if (i < attempts - 1 && (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES')) {
        await new Promise((r) => setTimeout(r, 80 * (i + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function writeTagsInternal(paths, tags = {}, artAction = 'keep', artPath = '', allowClearBlank = true) {
  let imgBytes = null;
  let mime = 'image/jpeg';
  if (artAction === 'set' && artPath && fs.existsSync(artPath)) {
    imgBytes = fs.readFileSync(artPath);
    const ext = path.extname(artPath).toLowerCase();
    mime = sniffImageMime(imgBytes, IMAGE_MIME_BY_EXT[ext] || 'image/jpeg');
  }

  const updated = [];
  const errors = [];
  for (const p of paths) {
    if (!p) continue;
    try {
      await retryOnWinLock(() => applyTagsToFile(p, tags, artAction, imgBytes, mime, allowClearBlank));
      updated.push(p);
    } catch (err) {
      errors.push({ path: p, error: err && err.message ? err.message : String(err) });
    }
  }
  return {
    ok: updated.length > 0 || errors.length === 0,
    updated,
    errors
  };
}

async function writeTrackTags({ path: filePath, tags, artAction, artPath }) {
  return writeTagsInternal([filePath], tags || {}, artAction || 'keep', artPath || '', true);
}

async function writeTrackTagsBatch({ paths, tags, artAction, artPath }) {
  return writeTagsInternal(Array.isArray(paths) ? paths : [], tags || {}, artAction || 'keep', artPath || '', false);
}

async function writeReplayGainTags(items) {
  const results = {};
  const list = Array.isArray(items) ? items : [];
  for (const item of list) {
    const p = item?.path;
    if (!p) continue;
    try {
      await retryOnWinLock(() => {
        let file = null;
        try {
          file = TagLibFile.createFromPath(p);
          const tag = file.tag;
          if (item.rgTrackGain !== null && item.rgTrackGain !== undefined && Number.isFinite(Number(item.rgTrackGain))) {
            tag.replayGainTrackGain = Math.round(Number(item.rgTrackGain) * 100) / 100;
          }
          if (item.rgTrackPeak !== null && item.rgTrackPeak !== undefined && Number.isFinite(Number(item.rgTrackPeak))) {
            tag.replayGainTrackPeak = Math.round(Number(item.rgTrackPeak) * 1000000) / 1000000;
          }
          if (item.rgAlbumGain !== null && item.rgAlbumGain !== undefined && Number.isFinite(Number(item.rgAlbumGain))) {
            tag.replayGainAlbumGain = Math.round(Number(item.rgAlbumGain) * 100) / 100;
          }
          if (item.rgAlbumPeak !== null && item.rgAlbumPeak !== undefined && Number.isFinite(Number(item.rgAlbumPeak))) {
            tag.replayGainAlbumPeak = Math.round(Number(item.rgAlbumPeak) * 1000000) / 1000000;
          }
          file.save();
        } finally {
          if (file) {
            try { file.dispose(); } catch {}
          }
        }
      });
      results[p] = { ok: true };
    } catch (err) {
      results[p] = { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }
  return results;
}

module.exports = {
  getTagEngineStatus,
  scanAudioFiles,
  extractEmbeddedArt,
  extractEmbeddedLyrics,
  readTrackTags,
  writeTrackTags,
  writeTrackTagsBatch,
  writeReplayGainTags,
  sniffImageMime,
  cleanGenres,
  extractReplayGain
};
