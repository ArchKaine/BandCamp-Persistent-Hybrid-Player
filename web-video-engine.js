/* ============================================================================
 * OmniDeck Studio — Web Video & YouTube Engine (yt-dlp + Direct URLs)
 * Resolves YouTube / Vimeo / Twitch / PeerTube / SoundCloud / playlists /
 * direct HTTP media URLs, manages one-click yt-dlp binary installation,
 * fetches WebVTT subtitles, and provides stream format selection for
 * bc-local://web-stream/<id> playback through the Web Audio DSP chain.
 * ============================================================================ */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { VIDEO_EXT_SET, getExtLower, convertSrtToVtt } = require('./video-utils');

const DIRECT_AUDIO_EXT_SET = new Set(['.mp3', '.flac', '.ogg', '.oga', '.opus', '.wav', '.m4a', '.aac', '.m4b']);
const STREAM_MANIFEST_EXT_SET = new Set(['.m3u8', '.mpd']);
const VALID_QUALITIES = new Set(['auto', '1080p', '720p', '480p', 'audio']);

const KNOWN_WEB_VIDEO_HOSTS = [
  'youtube.com', 'youtu.be', 'music.youtube.com',
  'vimeo.com', 'twitch.tv', 'dailymotion.com',
  'soundcloud.com', 'archive.org', 'odysee.com',
  'rumble.com', 'bilibili.com', 'nicovideo.jp',
  'tiktok.com', 'instagram.com', 'reddit.com', 'v.redd.it',
  'bandcamp.com'
];

function isHttpUrl(raw) {
  return /^https?:\/\/[^\s]+$/i.test(String(raw || '').trim());
}

function isDirectMediaUrl(raw) {
  if (!isHttpUrl(raw)) return false;
  const ext = getExtLower(raw);
  return VIDEO_EXT_SET.has(ext) || DIRECT_AUDIO_EXT_SET.has(ext);
}

function isStreamManifestUrl(raw) {
  if (!isHttpUrl(raw)) return false;
  return STREAM_MANIFEST_EXT_SET.has(getExtLower(raw));
}

function isKnownWebVideoUrl(raw) {
  if (!isHttpUrl(raw)) return false;
  try {
    const host = new URL(String(raw).trim()).hostname.toLowerCase();
    return KNOWN_WEB_VIDEO_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

function isDirectWatchVideoUrl(raw) {
  if (!isHttpUrl(raw)) return false;
  if (isDirectMediaUrl(raw) || isStreamManifestUrl(raw)) return true;
  try {
    const u = new URL(String(raw).trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    const p = u.pathname || '/';
    if (host === 'youtube.com' || host === 'music.youtube.com') {
      if (p === '/watch' && u.searchParams.get('v')) return true;
      if (/^\/(?:shorts|live)\/[A-Za-z0-9_-]{6,}/.test(p)) return true;
      return false;
    }
    if (host === 'youtu.be') {
      return /^\/[A-Za-z0-9_-]{6,}/.test(p);
    }
    if (host === 'vimeo.com') {
      return /^\/\d{4,}(?:\/|$)/.test(p);
    }
    if (host === 'dailymotion.com') {
      return /^\/video\/[A-Za-z0-9]+/.test(p);
    }
    if (host === 'twitch.tv') {
      return /^\/videos\/\d+/.test(p);
    }
    return false;
  } catch {
    return false;
  }
}

function normalizeNavInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s) && !/\s/.test(s)) {
    return `https://${s}`;
  }
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(s)}`;
}

function sanitizeQuality(q) {
  const low = String(q || 'auto').trim().toLowerCase();
  return VALID_QUALITIES.has(low) ? low : 'auto';
}

function getManagedYtDlpPath(userDataDir) {
  const binName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  return path.join(userDataDir, 'bin', binName);
}

function getYtDlpDownloadAssetName(platform = process.platform, arch = process.arch) {
  if (platform === 'win32') return 'yt-dlp.exe';
  if (platform === 'darwin') return 'yt-dlp_macos';
  if (platform === 'linux' && (arch === 'arm64' || arch === 'aarch64')) return 'yt-dlp_linux_aarch64';
  return 'yt-dlp_linux';
}

function findYtDlpBinary(userDataDir) {
  if (userDataDir) {
    const managed = getManagedYtDlpPath(userDataDir);
    if (fs.existsSync(managed)) return { path: managed, managed: true };
  }
  const names = process.platform === 'win32' ? ['yt-dlp.exe', 'yt-dlp'] : ['yt-dlp'];
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const extraDirs = process.platform === 'win32'
    ? [
        path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links'),
        path.join(process.env.USERPROFILE || '', 'scoop', 'shims'),
        'C:\\ProgramData\\chocolatey\\bin'
      ]
    : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', path.join(process.env.HOME || '', '.local', 'bin')];

  for (const dir of [...pathDirs, ...extraDirs]) {
    if (!dir) continue;
    for (const name of names) {
      const full = path.join(dir, name);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          return { path: full, managed: false };
        }
      } catch {}
    }
  }
  return { path: '', managed: false };
}

function runCommandCapture(bin, args, timeoutMs = 45000) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let proc = null;
    const done = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };
    const timer = setTimeout(() => {
      try { if (proc && !proc.killed) proc.kill('SIGKILL'); } catch {}
      done({ ok: false, code: -1, stdout, stderr: `${stderr}\nTimed out after ${timeoutMs}ms`.trim() });
    }, timeoutMs);

    try {
      proc = spawn(bin, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      });
    } catch (err) {
      done({ ok: false, code: -1, stdout: '', stderr: err?.message || String(err) });
      return;
    }

    proc.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    proc.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    proc.on('error', (err) => done({ ok: false, code: -1, stdout, stderr: err?.message || String(err) }));
    proc.on('close', (code) => done({ ok: code === 0, code: code ?? -1, stdout, stderr }));
  });
}

async function getYtDlpStatus(userDataDir) {
  const found = findYtDlpBinary(userDataDir);
  if (!found.path) {
    return { installed: false, path: '', version: '', managed: false };
  }
  const ver = await runCommandCapture(found.path, ['--version'], 8000);
  return {
    installed: ver.ok,
    path: found.path,
    version: ver.ok ? ver.stdout.trim().split(/\r?\n/)[0] : '',
    managed: found.managed
  };
}

async function installOrUpdateYtDlp(userDataDir, onProgress = null) {
  if (!userDataDir) return { ok: false, error: 'Missing userData directory' };
  const asset = getYtDlpDownloadAssetName(process.platform, process.arch);
  const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`;
  const target = getManagedYtDlpPath(userDataDir);
  const binDir = path.dirname(target);
  const tmpTarget = `${target}.tmp-${process.pid}-${Date.now()}`;

  try {
    fs.mkdirSync(binDir, { recursive: true });
    if (typeof onProgress === 'function') onProgress({ stage: 'downloading', asset, percent: 0 });
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'OmniDeckStudio/5.0' }
    });
    if (!res.ok) {
      return { ok: false, error: `Download failed (HTTP ${res.status})` };
    }
    const totalBytes = Number(res.headers.get('content-length')) || 0;
    const chunks = [];
    let received = 0;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(Buffer.from(value));
          received += value.byteLength;
          if (typeof onProgress === 'function' && totalBytes > 0) {
            onProgress({ stage: 'downloading', asset, percent: Math.min(99, Math.round((received / totalBytes) * 100)) });
          }
        }
      }
    } else {
      const buf = Buffer.from(await res.arrayBuffer());
      chunks.push(buf);
    }
    const finalBuf = Buffer.concat(chunks);
    if (finalBuf.length < 100000) {
      return { ok: false, error: 'Downloaded yt-dlp binary appears incomplete.' };
    }
    fs.writeFileSync(tmpTarget, finalBuf);
    if (process.platform !== 'win32') {
      fs.chmodSync(tmpTarget, 0o755);
    }
    fs.renameSync(tmpTarget, target);
    const status = await getYtDlpStatus(userDataDir);
    if (!status.installed) {
      return { ok: false, error: 'Installed yt-dlp binary failed verification.' };
    }
    if (typeof onProgress === 'function') onProgress({ stage: 'done', asset, percent: 100, version: status.version });
    return { ok: true, ...status };
  } catch (err) {
    try { if (fs.existsSync(tmpTarget)) fs.unlinkSync(tmpTarget); } catch {}
    return { ok: false, error: err?.message || String(err) };
  }
}

function pickBestThumbnail(info) {
  if (!info || typeof info !== 'object') return '';
  if (typeof info.thumbnail === 'string' && info.thumbnail) return info.thumbnail;
  if (Array.isArray(info.thumbnails) && info.thumbnails.length) {
    const sorted = [...info.thumbnails]
      .filter((t) => t && t.url)
      .sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)));
    const mid = sorted.find((t) => (t.width || 0) <= 640) || sorted[0];
    if (mid?.url) return mid.url;
  }
  return '';
}

function pickBestSubtitleEntry(info) {
  if (!info || typeof info !== 'object') return null;
  const sources = [
    { map: info.subtitles, auto: false },
    { map: info.automatic_captions, auto: true }
  ];
  const langPrefs = ['en', 'en-US', 'en-GB', 'en-orig'];
  for (const src of sources) {
    if (!src.map || typeof src.map !== 'object') continue;
    const keys = Object.keys(src.map);
    const orderedKeys = [
      ...langPrefs.filter((k) => keys.includes(k)),
      ...keys.filter((k) => /^en[-_]/i.test(k) && !langPrefs.includes(k)),
      ...keys.filter((k) => !langPrefs.includes(k) && !/^en[-_]/i.test(k))
    ];
    for (const lang of orderedKeys) {
      const list = Array.isArray(src.map[lang]) ? src.map[lang] : [];
      const vtt = list.find((item) => item && item.url && String(item.ext || '').toLowerCase() === 'vtt')
        || list.find((item) => item && item.url && String(item.ext || '').toLowerCase() === 'srt');
      if (vtt) {
        return {
          url: vtt.url,
          ext: String(vtt.ext || 'vtt').toLowerCase(),
          lang,
          label: `${lang}${src.auto ? ' (auto)' : ''}`
        };
      }
    }
  }
  return null;
}

function selectPlayableFormats(info, quality = 'auto', lowSpec = false, preferredLang = 'en') {
  const q = sanitizeQuality(quality);
  const maxHeight = q === '1080p' ? 1080 : q === '720p' ? 720 : q === '480p' ? 480 : (lowSpec ? 480 : 1080);
  const formats = Array.isArray(info?.formats) ? info.formats : [];
  const prefBase = String(preferredLang || 'en').trim().toLowerCase().split(/[-_]/)[0] || 'en';

  const isAudioOnlyFmt = (f) => f && f.url && (!f.vcodec || f.vcodec === 'none') && f.acodec && f.acodec !== 'none';
  const isVideoOnlyFmt = (f) => f && f.url && f.vcodec && f.vcodec !== 'none' && (!f.acodec || f.acodec === 'none');
  const isProgressiveFmt = (f) => f && f.url && f.vcodec && f.vcodec !== 'none' && f.acodec && f.acodec !== 'none';
  const isDirectHttp = (f) => !['m3u8', 'm3u8_native', 'http_dash_segments'].includes(String(f?.protocol || ''));

  const scoreLanguage = (f) => {
    const lang = String(f?.language || '').trim().toLowerCase();
    const langBase = lang.split(/[-_]/)[0];
    const note = String(f?.format_note || '').toLowerCase();
    const fmtId = String(f?.format_id || '').toLowerCase();
    const langPref = Number(f?.language_preference);
    const isOriginal = note.includes('original') || (Number.isFinite(langPref) && langPref >= 5);
    const isDubbed = note.includes('dubbed') || note.includes('auto-dub') || (Number.isFinite(langPref) && langPref < 0);
    const isDescriptive = note.includes('descriptive') || note.includes('audio description');
    const isDrc = note.includes('drc') || fmtId.includes('-drc');

    let ls = 0;
    if (!lang) {
      ls += 4500;
    } else if (langBase === prefBase) {
      ls += 6000;
    } else if (isOriginal) {
      ls += 2000;
    } else {
      ls -= 8000;
    }
    if (isOriginal) ls += 3000;
    if (isDubbed) ls -= 4000;
    if (isDescriptive) ls -= 5000;
    if (isDrc) ls -= 50;
    return ls;
  };

  const scoreAudio = (f) => {
    let s = scoreLanguage(f) + Number(f.abr || f.tbr || 0);
    const ac = String(f.acodec || '').toLowerCase();
    if (ac.includes('opus')) s += 400;
    else if (ac.includes('mp4a') || ac.includes('aac')) s += 200;
    if (isDirectHttp(f)) s += 150;
    return s;
  };

  if (q === 'audio') {
    const audioCandidates = formats.filter(isAudioOnlyFmt).sort((a, b) => scoreAudio(b) - scoreAudio(a));
    if (audioCandidates.length) {
      const best = audioCandidates[0];
      return {
        mode: isDirectHttp(best) ? 'direct-proxy' : 'ffmpeg-audio',
        audioUrl: best.url,
        videoUrl: '',
        contentType: best.ext === 'webm' ? 'audio/webm' : best.ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg',
        headers: best.http_headers || info?.http_headers || {},
        canRemuxWebm: false,
        height: 0
      };
    }
    const prog = formats.filter(isProgressiveFmt).sort((a, b) => scoreAudio(b) - scoreAudio(a));
    if (prog.length) {
      return {
        mode: 'ffmpeg-audio',
        audioUrl: prog[0].url,
        videoUrl: '',
        contentType: 'audio/webm',
        headers: prog[0].http_headers || info?.http_headers || {},
        canRemuxWebm: false,
        height: 0
      };
    }
  }

  // Prefer VP9/VP8 video + Opus audio for near-zero-CPU WebM remux at high res!
  const vidCandidates = formats
    .filter((f) => isVideoOnlyFmt(f) && (Number(f.height) || 0) <= maxHeight && isDirectHttp(f))
    .sort((a, b) => {
      const ha = Number(a.height) || 0;
      const hb = Number(b.height) || 0;
      if (hb !== ha) return hb - ha;
      const aVp = /^vp0?9|^vp8/i.test(String(a.vcodec || '')) ? 1 : 0;
      const bVp = /^vp0?9|^vp8/i.test(String(b.vcodec || '')) ? 1 : 0;
      if (bVp !== aVp) return bVp - aVp;
      return (Number(b.tbr) || 0) - (Number(a.tbr) || 0);
    });
  const audCandidates = formats
    .filter((f) => isAudioOnlyFmt(f) && isDirectHttp(f))
    .sort((a, b) => scoreAudio(b) - scoreAudio(a));

  const progCandidates = formats
    .filter((f) => isProgressiveFmt(f) && (Number(f.height) || 0) <= maxHeight && isDirectHttp(f))
    .sort((a, b) => {
      const langDiff = scoreLanguage(b) - scoreLanguage(a);
      if (Math.abs(langDiff) >= 1000) return langDiff;
      const ha = Number(a.height) || 0;
      const hb = Number(b.height) || 0;
      if (hb !== ha) return hb - ha;
      const aNative = ['webm', 'mp4'].includes(String(a.ext || '').toLowerCase()) ? 1 : 0;
      const bNative = ['webm', 'mp4'].includes(String(b.ext || '').toLowerCase()) ? 1 : 0;
      if (bNative !== aNative) return bNative - aNative;
      return (Number(b.tbr) || 0) - (Number(a.tbr) || 0);
    });

  const bestVid = vidCandidates[0] || null;
  const bestAud = audCandidates[0] || null;
  const bestProg = progCandidates[0] || null;

  // If a progressive WebM/MP4 matches or beats available video-only resolution, proxy directly for instant Range seeking!
  if (bestProg && (!bestVid || (Number(bestProg.height) || 0) >= (Number(bestVid.height) || 0))) {
    const ext = String(bestProg.ext || '').toLowerCase();
    if (ext === 'webm' || ext === 'mp4') {
      return {
        mode: 'direct-proxy',
        videoUrl: bestProg.url,
        audioUrl: '',
        contentType: ext === 'webm' ? 'video/webm' : 'video/mp4',
        headers: bestProg.http_headers || info?.http_headers || {},
        canRemuxWebm: false,
        height: Number(bestProg.height) || 0
      };
    }
  }

  // Separate video + audio streams (standard for YouTube 720p/1080p)
  if (bestVid && bestAud) {
    const isWebmVideo = /^vp0?9|^vp8/i.test(String(bestVid.vcodec || ''));
    const isWebmAudio = /opus|vorbis/i.test(String(bestAud.acodec || ''));
    return {
      mode: (isWebmVideo && isWebmAudio) ? 'ffmpeg-remux-webm' : 'ffmpeg-transcode-webm',
      videoUrl: bestVid.url,
      audioUrl: bestAud.url,
      contentType: 'video/webm',
      headers: bestVid.http_headers || info?.http_headers || {},
      canRemuxWebm: isWebmVideo && isWebmAudio,
      height: Number(bestVid.height) || 0
    };
  }

  // Fallback to any direct or HLS/manifest URL on the info object
  const fallbackFmt = formats
    .filter((f) => f && f.url && (Number(f.height) || 0) <= maxHeight)
    .sort((a, b) => (Number(b.height) || 0) - (Number(a.height) || 0))[0] || formats.find((f) => f && f.url);
  const fallbackUrl = fallbackFmt?.url || info?.url || '';
  if (!fallbackUrl) return null;

  const isManifest = ['m3u8', 'm3u8_native'].includes(String(fallbackFmt?.protocol || '')) || isStreamManifestUrl(fallbackUrl);
  return {
    mode: isManifest ? 'ffmpeg-transcode-webm' : 'direct-proxy',
    videoUrl: fallbackUrl,
    audioUrl: '',
    contentType: isManifest ? 'video/webm' : (String(fallbackFmt?.ext || '').toLowerCase() === 'mp4' ? 'video/mp4' : 'video/webm'),
    headers: fallbackFmt?.http_headers || info?.http_headers || {},
    canRemuxWebm: false,
    height: Number(fallbackFmt?.height) || 0
  };
}

function makeWebTrackId(url) {
  return crypto.createHash('sha1').update(String(url || '')).digest('hex').slice(0, 16);
}

function buildWebTrackFromEntry(entry, opts = {}) {
  const webpageUrl = String(entry?.webpage_url || entry?.original_url || entry?.url || '').trim();
  const idHash = makeWebTrackId(webpageUrl || entry?.id || String(Date.now()));
  const quality = sanitizeQuality(opts.quality || 'auto');
  const isAudioOnly = quality === 'audio' || Boolean(opts.audioOnly);
  const dur = Number(entry?.duration);
  const site = String(entry?.extractor_key || entry?.extractor || '').replace(/Tab$/i, '') || (() => {
    try { return new URL(webpageUrl).hostname.replace(/^www\./, ''); } catch { return 'Web'; }
  })();
  const sub = pickBestSubtitleEntry(entry);

  return {
    id: `web-${idHash}`,
    webId: idHash,
    trackId: null,
    bandId: null,
    tralbumId: null,
    tralbumType: 't',
    trackNum: Number(opts.trackNum) || 1,
    title: String(entry?.title || entry?.fulltitle || webpageUrl || 'Web Video').trim(),
    artist: String(entry?.uploader || entry?.channel || entry?.artist || site).trim(),
    albumTitle: String(opts.albumTitle || entry?.playlist_title || site || 'Web Video').trim(),
    artUrl: pickBestThumbnail(entry),
    streamUrl: `bc-local://web-stream/${idHash}?q=${encodeURIComponent(isAudioOnly ? 'audio' : quality)}`,
    duration: (Number.isFinite(dur) && dur > 0) ? dur : 0,
    pageUrl: webpageUrl,
    releaseUrl: webpageUrl,
    webUrl: webpageUrl,
    isLocal: false,
    isWebVideo: true,
    isVideo: !isAudioOnly,
    mediaType: isAudioOnly ? 'audio' : 'video',
    webQuality: isAudioOnly ? 'audio' : quality,
    webSubtitle: sub || null,
    format: isAudioOnly ? 'OPUS' : 'WEB'
  };
}

function buildDirectUrlTrack(rawUrl, opts = {}) {
  const url = String(rawUrl || '').trim();
  const idHash = makeWebTrackId(url);
  const ext = getExtLower(url);
  const isAudio = DIRECT_AUDIO_EXT_SET.has(ext) || opts.quality === 'audio' || Boolean(opts.audioOnly);
  let title = 'Web Stream';
  let host = 'Web';
  try {
    const u = new URL(url);
    host = u.hostname.replace(/^www\./, '');
    const base = decodeURIComponent(path.basename(u.pathname || ''));
    if (base) title = base.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || base;
  } catch {}
  return {
    id: `web-${idHash}`,
    webId: idHash,
    trackId: null,
    bandId: null,
    tralbumId: null,
    tralbumType: 't',
    trackNum: 1,
    title,
    artist: host,
    albumTitle: 'Web Stream',
    artUrl: '',
    streamUrl: `bc-local://web-stream/${idHash}?q=${encodeURIComponent(isAudio ? 'audio' : sanitizeQuality(opts.quality))}`,
    duration: 0,
    pageUrl: url,
    releaseUrl: url,
    webUrl: url,
    isLocal: false,
    isWebVideo: true,
    isDirectWebUrl: true,
    isVideo: !isAudio,
    mediaType: isAudio ? 'audio' : 'video',
    webQuality: isAudio ? 'audio' : sanitizeQuality(opts.quality),
    webSubtitle: null,
    format: (ext.replace(/^\./, '') || 'WEB').toUpperCase()
  };
}

async function resolveWebUrl(rawUrl, opts = {}) {
  const url = String(rawUrl || '').trim();
  if (!isHttpUrl(url)) {
    return { ok: false, error: 'Please enter a valid http:// or https:// URL.' };
  }
  if (isDirectMediaUrl(url)) {
    const tr = buildDirectUrlTrack(url, opts);
    return { ok: true, isPlaylist: false, tracks: [tr], rawInfo: null };
  }
  if (isStreamManifestUrl(url)) {
    const tr = buildDirectUrlTrack(url, opts);
    return { ok: true, isPlaylist: false, tracks: [tr], rawInfo: null };
  }

  const found = findYtDlpBinary(opts.userDataDir);
  if (!found.path) {
    return {
      ok: false,
      needsYtDlp: true,
      error: 'yt-dlp is required for YouTube and web video sites. Click "Install yt-dlp" to set it up in one click.'
    };
  }

  const isPlaylistUrl = /[?&]list=|^https?:\/\/(?:www\.|music\.)?youtube\.com\/playlist/i.test(url) && !opts.singleOnly;
  const args = [
    '--dump-single-json',
    '--no-warnings',
    '--ignore-errors',
    ...(isPlaylistUrl ? ['--flat-playlist', '--playlist-end', String(Math.min(100, Number(opts.playlistLimit) || 50))] : ['--no-playlist']),
    url
  ];

  const res = await runCommandCapture(found.path, args, isPlaylistUrl ? 60000 : 45000);
  if (!res.ok || !res.stdout.trim()) {
    return {
      ok: false,
      error: (res.stderr || 'yt-dlp could not resolve this URL.').split(/\r?\n/).filter(Boolean).slice(-2).join(' — ')
    };
  }

  try {
    const jsonLine = res.stdout.trim().split(/\r?\n/).find((l) => l.trim().startsWith('{')) || res.stdout.trim();
    const info = JSON.parse(jsonLine);
    if (Array.isArray(info.entries) && info.entries.length) {
      const playlistTitle = info.title || 'Web Playlist';
      const tracks = info.entries
        .filter((e) => e && (e.url || e.webpage_url || e.id))
        .map((e, idx) => {
          const normalized = { ...e };
          if (!normalized.webpage_url) {
            if (normalized.url && isHttpUrl(normalized.url)) {
              normalized.webpage_url = normalized.url;
            } else if (normalized.id && /youtube/i.test(String(info.extractor || url))) {
              normalized.webpage_url = `https://www.youtube.com/watch?v=${normalized.id}`;
            }
          }
          return buildWebTrackFromEntry(normalized, {
            ...opts,
            albumTitle: playlistTitle,
            trackNum: idx + 1
          });
        });
      return { ok: true, isPlaylist: true, playlistTitle, tracks, rawInfo: info };
    }
    const tr = buildWebTrackFromEntry(info, opts);
    return { ok: true, isPlaylist: false, tracks: [tr], rawInfo: info };
  } catch (err) {
    return { ok: false, error: `Failed to parse yt-dlp metadata: ${err?.message || err}` };
  }
}

async function searchWebVideos(query, opts = {}) {
  const q = String(query || '').trim();
  if (!q) return { ok: false, error: 'Enter a search query.', items: [] };
  const found = findYtDlpBinary(opts.userDataDir);
  if (!found.path) {
    return {
      ok: false,
      needsYtDlp: true,
      error: 'yt-dlp is required for built-in YouTube Search. Click "Install yt-dlp" to install it in one click.',
      items: []
    };
  }
  const limit = Math.max(1, Math.min(25, Number(opts.limit) || 12));
  const res = await runCommandCapture(
    found.path,
    ['--flat-playlist', '--dump-single-json', '--no-warnings', `ytsearch${limit}:${q}`],
    35000
  );
  if (!res.ok || !res.stdout.trim()) {
    return {
      ok: false,
      error: (res.stderr || 'YouTube search failed.').split(/\r?\n/).filter(Boolean).slice(-2).join(' — '),
      items: []
    };
  }
  try {
    const info = JSON.parse(res.stdout.trim().split(/\r?\n/).find((l) => l.trim().startsWith('{')) || res.stdout.trim());
    const entries = Array.isArray(info.entries) ? info.entries : [];
    const items = entries
      .filter((e) => e && (e.id || e.url || e.webpage_url))
      .map((e) => {
        const webpageUrl = (e.webpage_url && isHttpUrl(e.webpage_url))
          ? e.webpage_url
          : (e.url && isHttpUrl(e.url))
            ? e.url
            : `https://www.youtube.com/watch?v=${e.id}`;
        return {
          id: e.id || makeWebTrackId(webpageUrl),
          title: String(e.title || 'Untitled').trim(),
          artist: String(e.uploader || e.channel || 'YouTube').trim(),
          duration: Number.isFinite(Number(e.duration)) ? Number(e.duration) : 0,
          viewCount: Number.isFinite(Number(e.view_count)) ? Number(e.view_count) : 0,
          thumbnail: pickBestThumbnail(e),
          webpageUrl
        };
      });
    return { ok: true, items };
  } catch (err) {
    return { ok: false, error: `Search parse error: ${err?.message || err}`, items: [] };
  }
}

async function resolveStreamInfoForUrl(webUrl, opts = {}) {
  const url = String(webUrl || '').trim();
  if (!isHttpUrl(url)) return { ok: false, error: 'Invalid web URL' };

  if (isDirectMediaUrl(url)) {
    const ext = getExtLower(url);
    const isAud = DIRECT_AUDIO_EXT_SET.has(ext) || opts.quality === 'audio';
    return {
      ok: true,
      plan: {
        mode: (opts.quality === 'audio' && !DIRECT_AUDIO_EXT_SET.has(ext)) ? 'ffmpeg-audio' : 'direct-proxy',
        videoUrl: isAud ? '' : url,
        audioUrl: isAud ? url : '',
        contentType: ext === '.webm' ? 'video/webm' : ext === '.mp4' ? 'video/mp4' : 'application/octet-stream',
        headers: {},
        canRemuxWebm: false,
        height: 0
      },
      duration: 0,
      subtitle: null
    };
  }

  if (isStreamManifestUrl(url)) {
    return {
      ok: true,
      plan: {
        mode: opts.quality === 'audio' ? 'ffmpeg-audio' : 'ffmpeg-transcode-webm',
        videoUrl: url,
        audioUrl: opts.quality === 'audio' ? url : '',
        contentType: opts.quality === 'audio' ? 'audio/webm' : 'video/webm',
        headers: {},
        canRemuxWebm: false,
        height: 0
      },
      duration: 0,
      subtitle: null
    };
  }

  const found = findYtDlpBinary(opts.userDataDir);
  if (!found.path) {
    return { ok: false, needsYtDlp: true, error: 'yt-dlp is not installed.' };
  }

  const res = await runCommandCapture(
    found.path,
    ['--dump-single-json', '--no-playlist', '--no-warnings', url],
    45000
  );
  if (!res.ok || !res.stdout.trim()) {
    return { ok: false, error: (res.stderr || 'Could not resolve stream URLs.').split(/\r?\n/).filter(Boolean).slice(-2).join(' — ') };
  }
  try {
    const info = JSON.parse(res.stdout.trim().split(/\r?\n/).find((l) => l.trim().startsWith('{')) || res.stdout.trim());
    const plan = selectPlayableFormats(info, opts.quality || 'auto', Boolean(opts.lowSpec), opts.preferredLang || 'en');
    if (!plan) return { ok: false, error: 'No playable stream formats found.' };
    return {
      ok: true,
      plan,
      duration: Number.isFinite(Number(info.duration)) ? Number(info.duration) : 0,
      subtitle: pickBestSubtitleEntry(info),
      title: info.title || '',
      artist: info.uploader || info.channel || '',
      artUrl: pickBestThumbnail(info)
    };
  } catch (err) {
    return { ok: false, error: `Stream format parse error: ${err?.message || err}` };
  }
}

async function fetchWebSubtitleVtt(subEntry) {
  if (!subEntry || !isHttpUrl(subEntry.url)) return { ok: false };
  try {
    const res = await fetch(subEntry.url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 OmniDeckStudio/5.0' }
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const raw = await res.text();
    if (!raw.trim()) return { ok: false };
    return {
      ok: true,
      label: subEntry.label || subEntry.lang || 'CC',
      vtt: convertSrtToVtt(raw)
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

module.exports = {
  VALID_QUALITIES,
  isHttpUrl,
  isDirectMediaUrl,
  isStreamManifestUrl,
  isKnownWebVideoUrl,
  isDirectWatchVideoUrl,
  normalizeNavInput,
  sanitizeQuality,
  getManagedYtDlpPath,
  getYtDlpDownloadAssetName,
  findYtDlpBinary,
  getYtDlpStatus,
  installOrUpdateYtDlp,
  pickBestThumbnail,
  pickBestSubtitleEntry,
  selectPlayableFormats,
  makeWebTrackId,
  buildWebTrackFromEntry,
  buildDirectUrlTrack,
  resolveWebUrl,
  searchWebVideos,
  resolveStreamInfoForUrl,
  fetchWebSubtitleVtt
};
