'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let appVersion = '5.0.3';
try {
  const pkg = require('../package.json');
  if (pkg && pkg.version) appVersion = String(pkg.version);
} catch { /* ignore */ }

const MB_USER_AGENT = `OmniDeckStudio/${appVersion} (https://github.com/ArchKaine/BandCamp-Persistent-Hybrid-Player)`;
const MB_HEADERS = {
  'User-Agent': MB_USER_AGENT,
  'Accept': 'application/json'
};

const MIN_INTERVAL_MS = 1100;
let queueTail = Promise.resolve();
let lastRequestAt = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeLucene(input) {
  return String(input || '')
    .trim()
    .replace(/([+\-!(){}[\]^"~*?:\\/]|&&|\|\|)/g, '\\$1');
}

function formatArtistCredit(credit) {
  if (!Array.isArray(credit)) return '';
  return credit
    .map((a) => `${a.name || a.artist?.name || ''}${a.joinphrase || ''}`)
    .join('')
    .trim();
}

function buildReleaseQuery({ artist, album, title } = {}) {
  const parts = [];
  const cleanAlbum = escapeLucene(album);
  const cleanArtist = escapeLucene(artist);
  const cleanTitle = escapeLucene(title);
  if (cleanAlbum) parts.push(`release:"${cleanAlbum}"`);
  if (cleanArtist) parts.push(`artist:"${cleanArtist}"`);
  if (!parts.length && cleanTitle) parts.push(`"${cleanTitle}"`);
  return parts.join(' AND ');
}

function buildRecordingQuery({ artist, title, album } = {}) {
  const parts = [];
  const cleanTitle = escapeLucene(title);
  const cleanArtist = escapeLucene(artist);
  const cleanAlbum = escapeLucene(album);
  if (cleanTitle) parts.push(`recording:"${cleanTitle}"`);
  if (cleanArtist) parts.push(`artist:"${cleanArtist}"`);
  if (cleanAlbum) parts.push(`release:"${cleanAlbum}"`);
  return parts.join(' AND ');
}

function normalizeTrackTitle(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matchTrackToRelease(localTrack, mbTracks, fallbackIndex = 0, usedIndices = new Set()) {
  if (!Array.isArray(mbTracks) || !mbTracks.length) return null;

  const pick = (idx) => {
    if (idx < 0 || idx >= mbTracks.length || usedIndices.has(idx)) return null;
    usedIndices.add(idx);
    return mbTracks[idx];
  };

  // 1. Normalized title match
  const normLocal = normalizeTrackTitle(localTrack?.title);
  if (normLocal) {
    const idx = mbTracks.findIndex((m, i) => !usedIndices.has(i) && normalizeTrackTitle(m.title) === normLocal);
    if (idx !== -1) return pick(idx);
  }

  // 2. Track number match
  const rawNo = parseInt(String(localTrack?.trackNo ?? localTrack?.trackNumber ?? ''), 10);
  if (Number.isFinite(rawNo) && rawNo > 0) {
    const idx = mbTracks.findIndex((m, i) => !usedIndices.has(i) && Number(m.number) === rawNo);
    if (idx !== -1) return pick(idx);
  }

  // 3. Duration proximity match (within ±4 seconds)
  const localSec = Number(localTrack?.duration || 0);
  if (Number.isFinite(localSec) && localSec > 5) {
    let bestIdx = -1;
    let bestDiff = 4.1;
    for (let i = 0; i < mbTracks.length; i++) {
      if (usedIndices.has(i)) continue;
      const mbSec = Number(mbTracks[i].lengthMs || 0) / 1000;
      if (mbSec <= 0) continue;
      const diff = Math.abs(mbSec - localSec);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1) return pick(bestIdx);
  }

  // 4. Positional fallback
  if (fallbackIndex >= 0 && fallbackIndex < mbTracks.length && !usedIndices.has(fallbackIndex)) {
    return pick(fallbackIndex);
  }
  const firstUnused = mbTracks.findIndex((_m, i) => !usedIndices.has(i));
  return firstUnused !== -1 ? pick(firstUnused) : null;
}

function enqueueMbRequest(fn) {
  const run = async () => {
    const wait = Math.max(0, lastRequestAt + MIN_INTERVAL_MS - Date.now());
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    return fn();
  };
  const next = queueTail.then(run, run);
  queueTail = next.catch(() => {});
  return next;
}

async function mbFetchJson(url, { retries = 2, timeoutMs = 12000 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const resp = await enqueueMbRequest(async () => {
      const opts = { headers: MB_HEADERS };
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        opts.signal = AbortSignal.timeout(timeoutMs);
      }
      return fetch(url, opts);
    });

    if (resp.ok) {
      return { ok: true, status: resp.status, data: await resp.json() };
    }
    if ((resp.status === 503 || resp.status === 429) && attempt < retries) {
      const retryAfter = parseInt(resp.headers.get('retry-after') || '', 10);
      const backoffMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 5000)
        : 1200 * (attempt + 1);
      await sleep(backoffMs);
      continue;
    }
    return { ok: false, status: resp.status, error: `MusicBrainz HTTP ${resp.status}` };
  }
  return { ok: false, status: 503, error: 'MusicBrainz rate-limited (HTTP 503)' };
}

const PENALIZED_SECONDARY_TYPES = new Set([
  'compilation', 'live', 'remix', 'dj-mix', 'mixtape/street', 'demo', 'interview', 'audiobook'
]);

function scoreReleaseCandidate(release, { trackCount = 0, year = '', album = '' } = {}) {
  let rank = Number(release?.score || 0);
  const status = String(release?.status || '').toLowerCase();
  if (status === 'official') rank += 15;
  else if (status === 'bootleg') rank -= 40;
  else if (status === 'pseudo-release') rank -= 25;

  const primaryType = String(release?.primaryType || '').toLowerCase();
  if (primaryType === 'album') rank += 10;

  const albumLow = String(album || '').toLowerCase();
  const secTypes = Array.isArray(release?.secondaryTypes) ? release.secondaryTypes : [];
  for (const st of secTypes) {
    const low = String(st || '').toLowerCase();
    if (PENALIZED_SECONDARY_TYPES.has(low) && !albumLow.includes(low)) {
      rank -= 30;
    }
  }

  const wantedTracks = Number(trackCount) || 0;
  const candTracks = Number(release?.trackCount) || 0;
  if (wantedTracks > 0 && candTracks > 0) {
    const diff = Math.abs(candTracks - wantedTracks);
    if (diff === 0) rank += 40;
    else if (diff === 1) rank += 12;
    else if (diff >= 5) rank -= 15;
  }

  const wantedYear = parseInt(String(year || '').slice(0, 4), 10);
  const candYear = parseInt(String(release?.year || '').slice(0, 4), 10);
  if (Number.isFinite(wantedYear) && wantedYear > 1900 && Number.isFinite(candYear) && candYear > 1900) {
    const yDiff = Math.abs(candYear - wantedYear);
    if (yDiff <= 1) rank += 12;
    else if (yDiff <= 3) rank += 5;
  }

  const fmt = String(release?.format || '').toLowerCase();
  if (fmt.includes('digital') || fmt === 'cd') rank += 3;

  return Math.round(rank * 10) / 10;
}

async function searchReleases({ artist, album, title, limit = 8, trackCount = 0, year = '' } = {}) {
  const query = buildReleaseQuery({ artist, album, title });
  if (!query) return { ok: false, error: 'Provide an artist or album name to search.' };

  const targetLimit = Math.max(1, Math.min(25, Number(limit) || 8));
  const fetchLimit = Math.min(25, Math.max(targetLimit, 15));
  const url = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(query)}&fmt=json&limit=${fetchLimit}`;
  const res = await mbFetchJson(url);
  if (!res.ok) return { ok: false, error: res.error };

  const releases = (res.data?.releases || []).map((r) => {
    const rg = r['release-group'] || {};
    const rgId = rg.id || '';
    const format = Array.isArray(r.media) && r.media[0]?.format ? r.media[0].format : '';
    const item = {
      id: r.id,
      releaseGroupId: rgId,
      title: r.title || '',
      artist: formatArtistCredit(r['artist-credit']),
      date: r.date || '',
      year: (r.date || '').slice(0, 4),
      country: r.country || '',
      format,
      status: r.status || '',
      primaryType: rg['primary-type'] || '',
      secondaryTypes: Array.isArray(rg['secondary-types']) ? rg['secondary-types'] : [],
      trackCount: r['track-count'] || 0,
      score: r.score || 0,
      coverUrl: `https://coverartarchive.org/release/${r.id}/front-250`,
      fallbackCoverUrl: rgId ? `https://coverartarchive.org/release-group/${rgId}/front-250` : ''
    };
    item.rankScore = scoreReleaseCandidate(item, { trackCount, year, album });
    return item;
  });

  releases.sort((a, b) => (b.rankScore - a.rankScore) || (b.score - a.score));
  return { ok: true, mode: 'release', releases: releases.slice(0, targetLimit) };
}

async function searchRecordings({ artist, title, album, limit = 8 } = {}) {
  const query = buildRecordingQuery({ artist, title, album });
  if (!query) return { ok: false, error: 'Provide a track title or artist name to search recordings.' };

  const url = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(query)}&fmt=json&limit=${Math.max(1, Math.min(25, Number(limit) || 8))}`;
  const res = await mbFetchJson(url);
  if (!res.ok) return { ok: false, error: res.error };

  const recordings = (res.data?.recordings || []).map((rec) => {
    const rel = Array.isArray(rec.releases) && rec.releases.length ? rec.releases[0] : null;
    const rgId = rel?.['release-group']?.id || '';
    const releaseId = rel?.id || '';
    const year = (rec['first-release-date'] || rel?.date || '').slice(0, 4);
    const genreList = (rec.tags || [])
      .slice()
      .sort((a, b) => (b.count || 0) - (a.count || 0))
      .slice(0, 3)
      .map((g) => g.name)
      .filter(Boolean);
    return {
      id: rec.id,
      releaseId,
      releaseGroupId: rgId,
      title: rec.title || '',
      album: rel?.title || '',
      artist: formatArtistCredit(rec['artist-credit']),
      year,
      genre: genreList.join(', '),
      lengthMs: rec.length || 0,
      score: rec.score || 0,
      coverUrl: releaseId
        ? `https://coverartarchive.org/release/${releaseId}/front-250`
        : (rgId ? `https://coverartarchive.org/release-group/${rgId}/front-250` : '')
    };
  });
  return { ok: true, mode: 'recording', recordings };
}

async function getReleaseDetails(releaseId) {
  if (!releaseId) return { ok: false, error: 'Missing release ID' };
  const url = `https://musicbrainz.org/ws/2/release/${encodeURIComponent(releaseId)}?inc=recordings+artist-credits+genres+tags+release-groups+labels&fmt=json`;
  const res = await mbFetchJson(url);
  if (!res.ok) return { ok: false, error: res.error };

  const r = res.data || {};
  const artist = formatArtistCredit(r['artist-credit']);
  const rg = r['release-group'] || {};
  const rgId = rg.id || '';
  const originalYear = (rg['first-release-date'] || '').slice(0, 4);
  const pressingYear = (r.date || '').slice(0, 4);

  const rawGenres = (r.genres && r.genres.length)
    ? r.genres
    : ((rg.genres && rg.genres.length) ? rg.genres : (r.tags || []));
  const genreList = rawGenres
    .slice()
    .sort((a, b) => (b.count || 0) - (a.count || 0))
    .slice(0, 3)
    .map((g) => g.name)
    .filter(Boolean);

  const label = Array.isArray(r['label-info']) && r['label-info'][0]?.label?.name
    ? r['label-info'][0].label.name
    : '';

  const tracks = [];
  let runningNum = 1;
  for (const medium of (r.media || [])) {
    const discNumber = Number(medium.position || 1);
    for (const tr of (medium.tracks || [])) {
      tracks.push({
        number: Number(tr.position || runningNum),
        discNumber,
        title: tr.title || tr.recording?.title || '',
        artist: formatArtistCredit(tr['artist-credit']) || artist,
        lengthMs: tr.length || tr.recording?.length || 0,
        recordingId: tr.recording?.id || ''
      });
      runningNum += 1;
    }
  }

  return {
    ok: true,
    release: {
      id: r.id,
      releaseGroupId: rgId,
      album: r.title || '',
      artist,
      year: originalYear || pressingYear,
      pressingYear,
      originalYear,
      label,
      genre: genreList.join(', '),
      coverUrl: `https://coverartarchive.org/release/${r.id}/front-500`,
      fallbackCoverUrl: rgId ? `https://coverartarchive.org/release-group/${rgId}/front-500` : '',
      tracks
    }
  };
}

async function searchReleaseGroups({ artist, album, rawQuery, asciiQuery, limit = 6 } = {}) {
  const lim = Math.max(1, Math.min(20, Number(limit) || 6));
  const primaryMbQ = (artist && album && String(rawQuery || '').toLowerCase() === `${artist} ${album}`.toLowerCase())
    ? `releasegroup:"${escapeLucene(album)}" AND artist:"${escapeLucene(artist)}"`
    : escapeLucene(rawQuery || `${artist || ''} ${album || ''}`);
  if (!primaryMbQ) return [];

  const r1 = await mbFetchJson(
    `https://musicbrainz.org/ws/2/release-group/?query=${encodeURIComponent(primaryMbQ)}&fmt=json&limit=${lim}`
  );
  let groups = (r1.ok && Array.isArray(r1.data?.['release-groups'])) ? r1.data['release-groups'] : [];

  const cleanAscii = escapeLucene(asciiQuery);
  if (groups.length === 0 && cleanAscii && cleanAscii.toLowerCase() !== primaryMbQ.toLowerCase()) {
    const r2 = await mbFetchJson(
      `https://musicbrainz.org/ws/2/release-group/?query=${encodeURIComponent(cleanAscii)}&fmt=json&limit=${lim}`
    );
    if (r2.ok && Array.isArray(r2.data?.['release-groups'])) {
      groups = r2.data['release-groups'];
    }
  }
  return groups;
}

async function fetchExternalJson(url, timeoutMs = 7000) {
  try {
    const opts = { headers: MB_HEADERS, redirect: 'follow' };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      opts.signal = AbortSignal.timeout(timeoutMs);
    }
    const resp = await fetch(url, opts);
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

async function fetchValidatedImage(url, timeoutMs = 12000) {
  const opts = {
    headers: { 'User-Agent': MB_USER_AGENT },
    redirect: 'follow'
  };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    opts.signal = AbortSignal.timeout(timeoutMs);
  }
  const resp = await fetch(url, opts);
  if (!resp.ok) return { ok: false, status: resp.status };
  const ct = String(resp.headers.get('content-type') || '').toLowerCase();
  if (!ct.startsWith('image/')) return { ok: false, status: 'non-image' };
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length < 1024 || buf.length > 10 * 1024 * 1024) {
    return { ok: false, status: 'invalid-size' };
  }
  const ext = ct.includes('png') ? '.png' : (ct.includes('webp') ? '.webp' : '.jpg');
  return { ok: true, buf, ext };
}

function foldCoverQuery(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function findFallbackCoverUrls(artist, album) {
  const cleanArtist = foldCoverQuery(artist);
  const cleanAlbum = foldCoverQuery(album);
  if (!cleanArtist || !cleanAlbum) return [];

  const urls = [];

  // 1. Deezer
  const dzQ = encodeURIComponent(`artist:"${cleanArtist}" album:"${cleanAlbum}"`);
  const dz = await fetchExternalJson(`https://api.deezer.com/search/album?q=${dzQ}&limit=5`);
  const dzHit = Array.isArray(dz?.data) ? dz.data.find((r) => r.cover_xl || r.cover_big || r.cover_medium) : null;
  if (dzHit) {
    urls.push({ source: 'deezer', url: dzHit.cover_xl || dzHit.cover_big || dzHit.cover_medium });
  }

  // 2. iTunes
  const itQ = encodeURIComponent(`${cleanArtist} ${cleanAlbum}`);
  const it = await fetchExternalJson(`https://itunes.apple.com/search?term=${itQ}&media=music&entity=album&limit=5`);
  const itHit = Array.isArray(it?.results) ? it.results.find((r) => r.artworkUrl100) : null;
  if (itHit) {
    urls.push({
      source: 'itunes',
      url: String(itHit.artworkUrl100).replace(/\/\d+x\d+bb\./, '/600x600bb.')
    });
  }

  // 3. TheAudioDB
  const adbUrl = `https://www.theaudiodb.com/api/v1/json/123/searchalbum.php?s=${encodeURIComponent(cleanArtist)}&a=${encodeURIComponent(cleanAlbum)}`;
  const adb = await fetchExternalJson(adbUrl);
  const adbHit = Array.isArray(adb?.album) ? adb.album.find((a) => a.strAlbumThumbHQ || a.strAlbumThumb) : null;
  if (adbHit) {
    urls.push({ source: 'theaudiodb', url: adbHit.strAlbumThumbHQ || adbHit.strAlbumThumb });
  }

  return urls;
}

async function downloadCoverArt(releaseId, releaseGroupId = '', meta = {}) {
  const candidates = [];
  if (releaseId) {
    candidates.push({
      source: 'release',
      key: releaseId,
      url: `https://coverartarchive.org/release/${encodeURIComponent(releaseId)}/front-500`
    });
  }
  if (releaseGroupId) {
    candidates.push({
      source: 'release-group',
      key: releaseGroupId,
      url: `https://coverartarchive.org/release-group/${encodeURIComponent(releaseGroupId)}/front-500`
    });
  }

  let artist = String(meta?.artist || '').trim();
  let album = String(meta?.album || '').trim();
  if (!candidates.length && (!artist || !album)) {
    return { ok: false, error: 'Missing release ID' };
  }

  let lastStatus = 404;
  for (const cand of candidates) {
    try {
      const img = await fetchValidatedImage(cand.url, 12000);
      if (!img.ok) {
        lastStatus = img.status;
        continue;
      }
      const safeKey = String(cand.key || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '');
      const outPath = path.join(os.tmpdir(), `bch-mb-cover-${safeKey}${img.ext}`);
      fs.writeFileSync(outPath, img.buf);
      return { ok: true, filePath: outPath, source: cand.source };
    } catch (err) {
      lastStatus = err?.message || 'fetch error';
    }
  }

  // Fallback to Deezer -> iTunes -> TheAudioDB when CAA misses
  if ((!artist || !album) && releaseId) {
    const relRes = await mbFetchJson(
      `https://musicbrainz.org/ws/2/release/${encodeURIComponent(releaseId)}?inc=artist-credits&fmt=json`
    );
    if (relRes.ok && relRes.data) {
      if (!artist) artist = formatArtistCredit(relRes.data['artist-credit']);
      if (!album) album = String(relRes.data.title || '').trim();
    }
  }

  if (artist && album) {
    const fallbacks = await findFallbackCoverUrls(artist, album);
    const safeKey = String(releaseId || releaseGroupId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '');
    for (const fb of fallbacks) {
      try {
        const img = await fetchValidatedImage(fb.url, 10000);
        if (!img.ok) {
          lastStatus = img.status;
          continue;
        }
        const outPath = path.join(os.tmpdir(), `bch-mb-cover-${safeKey}-${fb.source}${img.ext}`);
        fs.writeFileSync(outPath, img.buf);
        return { ok: true, filePath: outPath, source: fb.source };
      } catch (err) {
        lastStatus = err?.message || 'fetch error';
      }
    }
  }

  return { ok: false, error: `No cover art found (HTTP ${lastStatus})` };
}

// --- Chromaprint (fpcalc) & AcoustID Audio Fingerprinting ---
const ACOUSTID_MIN_INTERVAL_MS = 380;
let acoustidQueueTail = Promise.resolve();
let lastAcoustidAt = 0;

function enqueueAcoustidRequest(fn) {
  const run = async () => {
    const wait = Math.max(0, lastAcoustidAt + ACOUSTID_MIN_INTERVAL_MS - Date.now());
    if (wait > 0) await sleep(wait);
    lastAcoustidAt = Date.now();
    return fn();
  };
  const next = acoustidQueueTail.then(run, run);
  acoustidQueueTail = next.catch(() => {});
  return next;
}

function getFpcalcCandidates() {
  const envBin = String(process.env.FPCALC_PATH || '').trim();
  const isWin = process.platform === 'win32';
  const list = [];
  if (envBin) list.push(envBin);
  list.push(isWin ? 'fpcalc.exe' : 'fpcalc');
  if (!isWin) {
    list.push('/usr/bin/fpcalc', '/usr/local/bin/fpcalc', '/opt/homebrew/bin/fpcalc');
  }
  return [...new Set(list)];
}

function execFileAsync(bin, args, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
      } else {
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
      }
    });
  });
}

async function detectFpcalc() {
  for (const bin of getFpcalcCandidates()) {
    try {
      const { stdout } = await execFileAsync(bin, ['-version'], 4000);
      const version = stdout.trim().split(/\r?\n/)[0] || 'fpcalc';
      return { available: true, path: bin, version };
    } catch { /* try next candidate */ }
  }
  return { available: false, path: '', version: '' };
}

function parseFpcalcOutput(stdout) {
  const raw = String(stdout || '').trim();
  if (!raw) return null;
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      const duration = Math.round(Number(parsed.duration || 0));
      const fingerprint = String(parsed.fingerprint || '').trim();
      if (duration > 0 && fingerprint) return { duration, fingerprint };
    } catch { /* fall through to key=value parser */ }
  }
  let duration = 0;
  let fingerprint = '';
  for (const line of raw.split(/\r?\n/)) {
    const mDur = /^DURATION=(\d+(?:\.\d+)?)$/i.exec(line.trim());
    if (mDur) duration = Math.round(Number(mDur[1]));
    const mFp = /^FINGERPRINT=(.+)$/i.exec(line.trim());
    if (mFp) fingerprint = mFp[1].trim();
  }
  if (duration > 0 && fingerprint) return { duration, fingerprint };
  return null;
}

async function computeFingerprint(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { ok: false, error: 'Audio file not found on disk.' };
  }
  const detected = await detectFpcalc();
  if (!detected.available) {
    return {
      ok: false,
      code: 'FPCALC_MISSING',
      error: 'Chromaprint (fpcalc) not found. Install libchromaprint-tools (Linux), brew install chromaprint (macOS), or place fpcalc.exe on PATH.'
    };
  }
  try {
    const { stdout } = await execFileAsync(detected.path, ['-json', filePath], 30000);
    const parsed = parseFpcalcOutput(stdout);
    if (parsed) return { ok: true, ...parsed };
  } catch { /* retry without -json for older fpcalc builds */ }

  try {
    const { stdout } = await execFileAsync(detected.path, [filePath], 30000);
    const parsed = parseFpcalcOutput(stdout);
    if (parsed) return { ok: true, ...parsed };
    return { ok: false, error: 'fpcalc returned an empty fingerprint.' };
  } catch (err) {
    return { ok: false, error: `fpcalc failed: ${String(err?.message || err)}` };
  }
}

function parseAcoustIdResponse(json) {
  if (!json || json.status !== 'ok' || !Array.isArray(json.results)) return [];
  const seen = new Set();
  const out = [];
  const sortedResults = json.results.slice().sort((a, b) => (b.score || 0) - (a.score || 0));

  for (const res of sortedResults) {
    const scorePct = Math.round(Number(res.score || 0) * 100);
    for (const rec of (res.recordings || [])) {
      if (!rec || !rec.id || seen.has(rec.id)) continue;
      seen.add(rec.id);

      const artist = Array.isArray(rec.artists)
        ? rec.artists.map((a) => `${a.name || ''}${a.joinphrase || ''}`).join('').trim()
        : '';
      const rg = Array.isArray(rec.releasegroups) && rec.releasegroups.length ? rec.releasegroups[0] : null;
      const rel = (rg && Array.isArray(rg.releases) && rg.releases.length)
        ? rg.releases[0]
        : (Array.isArray(rec.releases) && rec.releases.length ? rec.releases[0] : null);
      const rgId = rg?.id || '';
      const releaseId = rel?.id || '';
      const album = rg?.title || rel?.title || '';
      const year = String(rel?.date?.year || rg?.date?.year || '').slice(0, 4);

      out.push({
        id: rec.id,
        releaseId,
        releaseGroupId: rgId,
        title: rec.title || '',
        album,
        artist,
        year,
        genre: '',
        lengthMs: Math.round(Number(rec.duration || 0) * 1000),
        score: scorePct,
        coverUrl: releaseId
          ? `https://coverartarchive.org/release/${releaseId}/front-250`
          : (rgId ? `https://coverartarchive.org/release-group/${rgId}/front-250` : '')
      });
    }
  }
  return out;
}

async function lookupAcoustId({ filePath, apiKey } = {}) {
  const key = String(apiKey || process.env.ACOUSTID_API_KEY || '').trim();
  if (!key) {
    return {
      ok: false,
      code: 'API_KEY_MISSING',
      error: 'Enter an AcoustID API key (free at acoustid.org/new-application) to identify audio.'
    };
  }
  const fp = await computeFingerprint(filePath);
  if (!fp.ok) return fp;

  const body = new URLSearchParams({
    client: key,
    duration: String(fp.duration),
    fingerprint: fp.fingerprint,
    meta: 'recordings+releasegroups+releases'
  });

  const resp = await enqueueAcoustidRequest(async () => {
    const opts = {
      method: 'POST',
      headers: {
        'User-Agent': MB_USER_AGENT,
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: body.toString()
    };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      opts.signal = AbortSignal.timeout(15000);
    }
    return fetch('https://api.acoustid.org/v2/lookup', opts);
  });

  if (!resp.ok) {
    return { ok: false, error: `AcoustID HTTP ${resp.status}` };
  }
  const json = await resp.json();
  if (json.status !== 'ok') {
    return { ok: false, error: json.error?.message || 'AcoustID lookup failed.' };
  }
  const recordings = parseAcoustIdResponse(json);
  return { ok: true, mode: 'fingerprint', duration: fp.duration, recordings, rawResults: json.results || [] };
}

function selectSamplePaths(filePaths, maxSamples = 4) {
  const clean = [...new Set((Array.isArray(filePaths) ? filePaths : []).filter(Boolean))];
  const cap = Math.max(1, Math.min(8, Number(maxSamples) || 4));
  if (clean.length <= cap) return clean;
  const picked = [];
  for (let i = 0; i < cap; i++) {
    const idx = Math.round((i * (clean.length - 1)) / (cap - 1));
    if (!picked.includes(clean[idx])) picked.push(clean[idx]);
  }
  return picked;
}

function buildAcoustIdConsensus(trackSnapshots, totalTracks = 0) {
  const snapshots = Array.isArray(trackSnapshots) ? trackSnapshots : [];
  const sampledCount = snapshots.length;
  if (!sampledCount) return [];

  const votes = new Map();

  for (const snap of snapshots) {
    const perTrackBest = new Map();
    const rawResults = Array.isArray(snap?.rawResults) ? snap.rawResults : [];

    for (const res of rawResults) {
      const scorePct = Math.round(Number(res?.score || 0) * 100);
      for (const rec of (res?.recordings || [])) {
        const artist = Array.isArray(rec?.artists)
          ? rec.artists.map((a) => `${a.name || ''}${a.joinphrase || ''}`).join('').trim()
          : '';
        for (const rg of (rec?.releasegroups || [])) {
          const rgId = rg?.id || '';
          const rgTitle = rg?.title || '';
          const primaryType = rg?.type || '';
          const secondaryTypes = Array.isArray(rg?.secondarytypes) ? rg.secondarytypes : [];
          for (const rel of (rg?.releases || [])) {
            if (!rel?.id) continue;
            const prev = perTrackBest.get(rel.id);
            if (!prev || scorePct > prev.score) {
              perTrackBest.set(rel.id, {
                id: rel.id,
                releaseGroupId: rgId,
                title: rel.title || rgTitle,
                artist,
                year: String(rel.date?.year || rg.date?.year || '').slice(0, 4),
                trackCount: Number(rel.track_count || 0),
                primaryType,
                secondaryTypes,
                score: scorePct
              });
            }
          }
        }
      }
    }

    for (const [relId, cand] of perTrackBest.entries()) {
      const agg = votes.get(relId) || {
        ...cand,
        matchedTracks: 0,
        scoreSum: 0
      };
      agg.matchedTracks += 1;
      agg.scoreSum += cand.score;
      if (!agg.artist && cand.artist) agg.artist = cand.artist;
      if (!agg.year && cand.year) agg.year = cand.year;
      if (!agg.trackCount && cand.trackCount) agg.trackCount = cand.trackCount;
      votes.set(relId, agg);
    }
  }

  const out = [];
  for (const agg of votes.values()) {
    const avgScore = Math.round(agg.scoreSum / Math.max(1, agg.matchedTracks));
    let consensusScore = (agg.matchedTracks * 100) + avgScore;

    if (String(agg.primaryType || '').toLowerCase() === 'album') consensusScore += 10;
    for (const st of (agg.secondaryTypes || [])) {
      if (PENALIZED_SECONDARY_TYPES.has(String(st || '').toLowerCase())) {
        consensusScore -= 30;
      }
    }
    if (totalTracks > 0 && agg.trackCount > 0) {
      const diff = Math.abs(agg.trackCount - totalTracks);
      if (diff === 0) consensusScore += 35;
      else if (diff === 1) consensusScore += 10;
      else if (diff >= 5) consensusScore -= 15;
    }

    out.push({
      id: agg.id,
      releaseGroupId: agg.releaseGroupId,
      title: agg.title || '',
      artist: agg.artist || '',
      year: agg.year || '',
      trackCount: agg.trackCount || 0,
      primaryType: agg.primaryType || '',
      secondaryTypes: agg.secondaryTypes || [],
      matchedTracks: agg.matchedTracks,
      sampledTracks: sampledCount,
      score: avgScore,
      consensusScore,
      coverUrl: `https://coverartarchive.org/release/${agg.id}/front-250`,
      fallbackCoverUrl: agg.releaseGroupId
        ? `https://coverartarchive.org/release-group/${agg.releaseGroupId}/front-250`
        : ''
    });
  }

  out.sort((a, b) => (b.consensusScore - a.consensusScore) || (b.matchedTracks - a.matchedTracks) || (b.score - a.score));
  return out.slice(0, 8);
}

async function lookupAcoustIdAlbum({ filePaths, apiKey, maxSamples = 4 } = {}) {
  const samplePaths = selectSamplePaths(filePaths, maxSamples);
  if (!samplePaths.length) {
    return { ok: false, error: 'No audio files provided for album fingerprinting.' };
  }

  const snapshots = [];
  let firstRecordings = [];
  let lastError = '';

  for (const fpPath of samplePaths) {
    const res = await lookupAcoustId({ filePath: fpPath, apiKey });
    if (!res.ok) {
      if (res.code === 'API_KEY_MISSING' || res.code === 'FPCALC_MISSING') return res;
      lastError = res.error || lastError;
      continue;
    }
    if (!firstRecordings.length && Array.isArray(res.recordings)) {
      firstRecordings = res.recordings;
    }
    snapshots.push({ filePath: fpPath, rawResults: res.rawResults || [] });
  }

  if (!snapshots.length) {
    return { ok: false, error: lastError || 'AcoustID lookup failed for all sampled tracks.' };
  }

  const totalTracks = Array.isArray(filePaths) ? filePaths.length : samplePaths.length;
  const releases = buildAcoustIdConsensus(snapshots, totalTracks);
  return {
    ok: true,
    mode: 'fingerprint-album',
    sampledTracks: snapshots.length,
    totalTracks,
    releases,
    recordings: firstRecordings
  };
}

module.exports = {
  MB_USER_AGENT,
  MB_HEADERS,
  escapeLucene,
  formatArtistCredit,
  buildReleaseQuery,
  buildRecordingQuery,
  normalizeTrackTitle,
  matchTrackToRelease,
  scoreReleaseCandidate,
  selectSamplePaths,
  buildAcoustIdConsensus,
  mbFetchJson,
  searchReleases,
  searchRecordings,
  getReleaseDetails,
  searchReleaseGroups,
  downloadCoverArt,
  detectFpcalc,
  parseFpcalcOutput,
  computeFingerprint,
  parseAcoustIdResponse,
  lookupAcoustId,
  lookupAcoustIdAlbum
};
