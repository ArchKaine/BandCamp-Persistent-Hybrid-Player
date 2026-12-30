const { getDbManager } = require('./db-manager');
const {
  getTagEngineStatus,
  scanAudioFiles,
  readTrackTags,
  writeTrackTags,
  writeTrackTagsBatch,
  writeReplayGainTags
} = require('./tag-engine');
const { inspectAudioZip, extractAudioZip } = require('./zip-utils');
const { VIDEO_EXTENSIONS, isVideoPath } = require('./video-utils');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { fileURLToPath } = require('url');
const { app, dialog, shell, screen, BrowserWindow, ipcMain } = require('electron');

const AUDIO_EXTS = new Set([
  '.mp3', '.flac', '.ogg', '.oga', '.opus', '.wav', '.m4a', '.aac', '.webm',
  '.mp4', '.m4b', '.aiff', '.aif', '.alac', '.wma', '.wv', '.ape',
  ...VIDEO_EXTENSIONS
]);
const PLAYLIST_EXTS = new Set(['.m3u', '.m3u8']);

const DEFAULT_SMART_PLAYLISTS = [
  { id: 'sp-lossless', name: 'Lossless (FLAC/WAV)', codecs: ['FLAC', 'WAV'], query: '', genre: '', minPlays: 0, maxAgeDays: 0 },
  { id: 'sp-30days', name: 'Added Last 30d', codecs: [], query: '', genre: '', minPlays: 0, maxAgeDays: 30 },
  { id: 'sp-heavy', name: 'Heavy Rotation (3+)', codecs: [], query: '', genre: '', minPlays: 3, maxAgeDays: 0 }
];

function getDefaultMusicDir() {
  try {
    return app.getPath('music');
  } catch {
    return path.join(app.getPath('home'), 'Music');
  }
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

const WIN_SKIP_DIRS = new Set(['$recycle.bin', 'system volume information']);
const WIN_RESERVED_NAME_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;

function normalizePathKey(p, isWin = process.platform === 'win32') {
  const resolved = (isWin ? path.win32 : path).resolve(String(p || ''));
  return isWin ? resolved.toLowerCase() : resolved;
}

function isPathInsideDir(targetPath, dirPath, isWin = process.platform === 'win32') {
  const pMod = isWin ? path.win32 : path;
  let t = pMod.resolve(String(targetPath || ''));
  let d = pMod.resolve(String(dirPath || ''));
  if (isWin) {
    t = t.toLowerCase();
    d = d.toLowerCase();
  }
  const prefix = d.endsWith(pMod.sep) ? d : d + pMod.sep;
  return t === d || t.startsWith(prefix);
}

function sanitizePathSegment(val, fallback = 'Unknown') {
  let cleaned = String(val || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .trim();
  if (!cleaned) cleaned = fallback;
  if (WIN_RESERVED_NAME_RE.test(cleaned)) cleaned = `_${cleaned}`;
  return cleaned;
}

function findWinGetFfmpegCandidates(localAppData) {
  const found = [];
  if (!localAppData) return found;
  const pkgsDir = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  try {
    if (!fs.existsSync(pkgsDir)) return found;
    for (const pkg of fs.readdirSync(pkgsDir, { withFileTypes: true })) {
      if (!pkg.isDirectory() || !/ffmpeg/i.test(pkg.name)) continue;
      const pkgPath = path.join(pkgsDir, pkg.name);
      const direct = path.join(pkgPath, 'bin', 'ffmpeg.exe');
      if (fs.existsSync(direct)) {
        found.push(direct);
        continue;
      }
      for (const sub of fs.readdirSync(pkgPath, { withFileTypes: true })) {
        if (!sub.isDirectory()) continue;
        const nested = path.join(pkgPath, sub.name, 'bin', 'ffmpeg.exe');
        if (fs.existsSync(nested)) found.push(nested);
      }
    }
  } catch {}
  return found;
}

function walkLibraryFiles(dir, audioOut = [], playlistOut = [], visitedDirs = new Set(), errors = null) {
  let realDir = dir;
  try { realDir = fs.realpathSync(dir); } catch {}
  const visitKey = process.platform === 'win32' ? realDir.toLowerCase() : realDir;
  if (visitedDirs.has(visitKey)) return;
  visitedDirs.add(visitKey);

  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (Array.isArray(errors)) {
      errors.push({ dir, error: err && err.message ? err.message : String(err) });
    }
    return;
  }
  for (const ent of entries) {
    if (ent.name.startsWith('.') || ent.name === '__MACOSX') continue;
    if (process.platform === 'win32' && WIN_SKIP_DIRS.has(ent.name.toLowerCase())) continue;
    const full = path.join(dir, ent.name);
    let isDir = ent.isDirectory();
    let isFile = ent.isFile();
    // On Windows (OneDrive Files On-Demand, NTFS junctions, DrivePool/WinFsp/SMB),
    // reparse points often report UV_DIRENT_UNKNOWN where both isDirectory() and isFile() are false.
    if ((!isDir && !isFile) || ent.isSymbolicLink()) {
      try {
        const st = fs.statSync(full);
        isDir = st.isDirectory();
        isFile = st.isFile();
      } catch {
        continue;
      }
    }
    if (isDir) {
      walkLibraryFiles(full, audioOut, playlistOut, visitedDirs, errors);
    } else if (isFile) {
      const ext = path.extname(ent.name).toLowerCase();
      if (AUDIO_EXTS.has(ext)) audioOut.push(full);
      else if (PLAYLIST_EXTS.has(ext)) playlistOut.push(full);
    }
  }
}

function decodeXmlBuffer(buf) {
  if (!buf || !buf.length) return '';
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf8');
  }
  if (buf.includes(0)) {
    return buf.toString('utf16le');
  }
  return buf.toString('utf8');
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function parseWindowsLibraryMsUrls(buf, appRef = app) {
  const xml = decodeXmlBuffer(buf);
  const oneDriveBase = process.env.OneDrive || process.env.OneDriveConsumer || '';
  const knownFolders = {
    '{4BD8D571-6D19-48D3-BE97-422220080E43}': () => appRef.getPath('music'),
    '{A0C69A99-21C8-4671-8703-7934162FCF1D}': () => oneDriveBase ? path.join(oneDriveBase, 'Music') : '',
    '{3214FAB5-9757-4298-BB61-92A9DEAA44FF}': () => path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Music'),
    '{FDD39AD0-238F-46AF-ADB4-6C85480369C7}': () => appRef.getPath('documents'),
    '{374DE290-123F-4565-9164-39C4925E467B}': () => appRef.getPath('downloads'),
    '{B4BFCC3A-DB2C-424C-B029-7FE99A87C641}': () => appRef.getPath('desktop')
  };
  const out = [];
  const re = /<url>([^<]+)<\/url>/gi;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const raw = decodeXmlEntities(m[1].trim());
    let target = '';
    if (/^knownfolder:/i.test(raw)) {
      const guid = raw.slice('knownfolder:'.length).trim().toUpperCase();
      if (knownFolders[guid]) {
        try { target = knownFolders[guid](); } catch {}
      }
    } else if (/^file:\/\/\//i.test(raw)) {
      try {
        target = decodeURIComponent(raw.replace(/^file:\/\/\//i, '')).replace(/\//g, '\\');
      } catch {
        target = raw.replace(/^file:\/\/\//i, '').replace(/\//g, '\\');
      }
    } else if (/^file:\/\//i.test(raw)) {
      // UNC share: file://server/share/path -> \\server\share\path
      try {
        target = '\\\\' + decodeURIComponent(raw.slice('file://'.length)).replace(/\//g, '\\');
      } catch {
        target = '\\\\' + raw.slice('file://'.length).replace(/\//g, '\\');
      }
    } else if (/^[a-zA-Z]:[\\/]/.test(raw) || raw.startsWith('\\\\')) {
      target = raw;
    }
    if (target && !out.includes(target)) out.push(target);
  }
  return out;
}

function parseM3uPaths(m3uPath) {
  if (!m3uPath || !fs.existsSync(m3uPath)) return [];
  const baseDir = path.dirname(m3uPath);
  const rawText = decodeXmlBuffer(fs.readFileSync(m3uPath)).replace(/^\uFEFF/, '');
  const lines = rawText.split(/\r?\n/);
  const resolved = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let candidate = line;
    if (/^file:\/\//i.test(candidate)) {
      try {
        candidate = fileURLToPath(candidate);
      } catch {
        try {
          candidate = decodeURIComponent(new URL(candidate).pathname).replace(/^\/([A-Za-z]:)/, '$1');
        } catch {
          candidate = candidate.replace(/^file:\/\/\/([A-Za-z]:)/i, '$1').replace(/^file:\/\//i, '');
        }
      }
    } else if (!path.isAbsolute(candidate)) {
      candidate = path.resolve(baseDir, candidate);
    }
    if (fs.existsSync(candidate)) resolved.push(candidate);
  }
  return resolved;
}


let cachedFfmpegCmd = null;
function resolveFfmpegCommand() {
  if (cachedFfmpegCmd) return cachedFfmpegCmd;
  const candidates = [];
  if (process.platform === 'darwin') {
    candidates.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/local/bin/ffmpeg', 'ffmpeg');
  } else if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const programFiles = process.env.ProgramFiles || process.env.PROGRAMFILES || 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || '';
    const programData = process.env.ProgramData || 'C:\\ProgramData';
    const userHome = process.env.USERPROFILE || require('os').homedir();
    candidates.push('ffmpeg');
    if (localAppData) candidates.push(path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'));
    candidates.push('C:\\ffmpeg\\bin\\ffmpeg.exe');
    candidates.push(path.join(programFiles, 'ffmpeg', 'bin', 'ffmpeg.exe'));
    if (programFilesX86) candidates.push(path.join(programFilesX86, 'ffmpeg', 'bin', 'ffmpeg.exe'));
    candidates.push(path.join(userHome, 'scoop', 'shims', 'ffmpeg.exe'));
    candidates.push(path.join(programData, 'chocolatey', 'bin', 'ffmpeg.exe'));
    candidates.push(...findWinGetFfmpegCandidates(localAppData));
  } else {
    candidates.push('ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg');
  }
  for (const cmd of candidates) {
    try {
      const r = spawnSync(cmd, ['-version'], { stdio: 'ignore', windowsHide: true, timeout: 3000 });
      if (r.status === 0) {
        cachedFfmpegCmd = cmd;
        return cmd;
      }
    } catch {}
  }
  return 'ffmpeg';
}


function _broadcastLibChannel(channel, payload) {
  try {
    const { BrowserWindow } = require('electron');
    for (const w of BrowserWindow.getAllWindows()) {
      if (w && !w.isDestroyed() && w.webContents) w.webContents.send(channel, payload);
    }
  } catch {}
}

function _resolveAnalysisFfmpeg() {
  return resolveFfmpegCommand();
}

function runFfmpegVolumedetect(ffmpegBin, filePath, filterChain) {
  return new Promise((resolve) => {
    const args = ['-v', 'info', '-nostdin', '-i', filePath];
    if (filterChain) args.push('-af', filterChain);
    args.push('-f', 'null', '-');
    const proc = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    proc.stderr.on('data', (d) => { err += d.toString(); });
    proc.on('error', (e) => resolve({ ok: false, error: e.message }));
    proc.on('close', () => {
      const meanM = err.match(/mean_volume:\s*(-?[0-9.]+)\s*dB/i);
      const maxM = err.match(/max_volume:\s*(-?[0-9.]+)\s*dB/i);
      resolve({
        ok: true,
        meanDb: meanM ? parseFloat(meanM[1]) : -91,
        maxDb: maxM ? parseFloat(maxM[1]) : -91
      });
    });
  });
}


function getHardwareProfile(requestedProfile = 'auto', gpuStatus = null) {
  const os = require('os');
  const cores = Math.max(1, (os.cpus() || []).length || 4);
  const ramGb = Math.max(1, Math.round((os.totalmem() || 0) / (1024 ** 3)));
  const softwareGpu = Boolean(gpuStatus && gpuStatus.softwareRendering);
  let detectedTier = 'balanced';
  if (softwareGpu) detectedTier = 'low';
  else if (cores >= 12 || ramGb >= 32 || (cores >= 8 && ramGb >= 24)) detectedTier = 'high';
  else if (cores <= 4 || ramGb <= 8) detectedTier = 'low';

  const tier = ['low', 'balanced', 'high'].includes(requestedProfile) ? requestedProfile : detectedTier;
  const presets = {
    low:      { workers: 1, throttleMs: 200, initialRows: 300,  chunkRows: 250,  searchDebounceMs: 180, startupDelaySec: 10 },
    balanced: { workers: 2, throttleMs: 60,  initialRows: 800,  chunkRows: 500,  searchDebounceMs: 100, startupDelaySec: 5 },
    high:     { workers: Math.max(2, Math.min(6, Math.floor(cores / 3))), throttleMs: 0, initialRows: 2000, chunkRows: 1000, searchDebounceMs: 40, startupDelaySec: 2 }
  };
  return {
    cores,
    ramGb,
    detectedTier,
    profile: requestedProfile,
    tier,
    softwareGpu,
    gpuSummary: String(gpuStatus?.summary || ''),
    ...presets[tier]
  };
}

const LOSSLESS_EXTS = new Set(['.flac', '.wav', '.alac', '.aiff', '.aif', '.ape', '.wv']);

async function analyzeTrackSpectrumHeadless(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (!LOSSLESS_EXTS.has(ext)) {
    return { ok: true, skipped: true, spectralStatus: 'lossy-src', spectralCutoffKhz: null };
  }
  const ffmpegBin = _resolveAnalysisFfmpeg();
  const full = await runFfmpegVolumedetect(ffmpegBin, filePath, null);
  if (!full.ok) return { ok: false, error: full.error || 'volumedetect failed' };
  const hi16 = await runFfmpegVolumedetect(ffmpegBin, filePath, 'highpass=f=16000,highpass=f=16000');
  const hi19 = await runFfmpegVolumedetect(ffmpegBin, filePath, 'highpass=f=19000,highpass=f=19000');
  const drop16 = (full.meanDb ?? -91) - (hi16.meanDb ?? -91);
  const drop19 = (full.meanDb ?? -91) - (hi19.meanDb ?? -91);

  let spectralStatus = 'clean';
  let spectralCutoffKhz = 22;
  if ((hi16.meanDb ?? -91) < -74 || drop16 > 52) {
    spectralStatus = 'shelf-16k';
    spectralCutoffKhz = 16;
  } else if ((hi19.meanDb ?? -91) < -78 || drop19 > 56) {
    spectralStatus = 'shelf-19k';
    spectralCutoffKhz = 19;
  }
  return { ok: true, spectralStatus, spectralCutoffKhz };
}

async function inspectTrackSpectrum(filePath) {
  const ffmpegBin = _resolveAnalysisFfmpeg();
  const os = require('os');
  const tmpPng = path.join(os.tmpdir(), `omnideck-spec-${Date.now()}-${Math.random().toString(36).slice(2)}.png`);
  try {
    // 1. Render spectrogram PNG
    await new Promise((resolve, reject) => {
      const proc = spawn(ffmpegBin, [
        '-y', '-v', 'error', '-nostdin', '-i', filePath,
        '-lavfi', 'showspectrumpic=s=920x340:mode=combined:color=magma:scale=log:fscale=lin:legend=1',
        tmpPng
      ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
      let stderr = '';
      proc.stderr.on('data', (d) => { stderr += d.toString(); });
      proc.on('error', reject);
      proc.on('close', (code) => code === 0 ? resolve() : reject(new Error(stderr.trim() || `ffmpeg exited ${code}`)));
    });
    const pngBase64 = fs.readFileSync(tmpPng).toString('base64');
    try { fs.unlinkSync(tmpPng); } catch {}

    // 2. Measure full-band vs 16 kHz+ and 19 kHz+ shelves
    const [full, hi16, hi19] = await Promise.all([
      runFfmpegVolumedetect(ffmpegBin, filePath, null),
      runFfmpegVolumedetect(ffmpegBin, filePath, 'highpass=f=16000,highpass=f=16000'),
      runFfmpegVolumedetect(ffmpegBin, filePath, 'highpass=f=19000,highpass=f=19000')
    ]);

    const ext = path.extname(filePath).toLowerCase().replace('.', '');
    const isLossless = ['flac', 'wav', 'aiff', 'aif', 'alac', 'wv'].includes(ext);
    const drop16 = (full.meanDb - hi16.meanDb);
    const drop19 = (full.meanDb - hi19.meanDb);

    let verdict = 'Authentic Lossless';
    let severity = 'good';
    if (!isLossless) {
      verdict = `Lossy Source (${ext.toUpperCase()})`;
      severity = 'info';
    } else if (hi16.maxDb < -62 || drop16 > 56) {
      verdict = 'Suspect Low-Bitrate Transcode (~16 kHz cutoff)';
      severity = 'bad';
    } else if (hi19.maxDb < -66 || drop19 > 62) {
      verdict = 'Possible 320k MP3 Transcode (~19–20 kHz shelf)';
      severity = 'warn';
    }

    return {
      ok: true,
      imageDataUrl: `data:image/png;base64,${pngBase64}`,
      ext: ext.toUpperCase(),
      isLossless,
      fullMeanDb: full.meanDb,
      fullMaxDb: full.maxDb,
      hi16MeanDb: hi16.meanDb,
      hi16MaxDb: hi16.maxDb,
      hi19MeanDb: hi19.meanDb,
      hi19MaxDb: hi19.maxDb,
      verdict,
      severity
    };
  } catch (err) {
    try { if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng); } catch {}
    return { ok: false, error: err.message || String(err) };
  }
}


const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const PITCH_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const CAMELOT_MAJOR = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];
const CAMELOT_MINOR = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A'];

function pearsonCorr(a, b) {
  const n = a.length;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma, xb = b[i] - mb;
    num += xa * xb; da += xa * xa; db += xb * xb;
  }
  const den = Math.sqrt(da * db);
  return den > 1e-12 ? num / den : 0;
}

function analyzeTrackBpmKey(filePath) {
  return new Promise((resolve) => {
    const ffmpegBin = _resolveAnalysisFfmpeg();
    const sr = 11025;
    const proc = spawn(ffmpegBin, [
      '-v', 'error', '-nostdin', '-i', filePath,
      '-t', '75', '-ac', '1', '-ar', String(sr), '-f', 'f32le', 'pipe:1'
    ], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });

    const chunks = [];
    let stderr = '';
    proc.stdout.on('data', (d) => chunks.push(d));
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (e) => resolve({ ok: false, error: e.message }));
    proc.on('close', (code) => {
      if (code !== 0) return resolve({ ok: false, error: stderr.trim() || `ffmpeg exited ${code}` });
      const raw = Buffer.concat(chunks);
      const totalSamples = Math.floor(raw.length / 4);
      if (totalSamples < sr * 4) return resolve({ ok: false, error: 'Audio too short for analysis' });

      const samples = new Float32Array(totalSamples);
      for (let i = 0; i < totalSamples; i++) samples[i] = raw.readFloatLE(i * 4);

      // 1. BPM via onset-strength autocorrelation (60 - 180 BPM)
      const hop = 256;
      const nFrames = Math.floor(totalSamples / hop);
      const env = new Float32Array(nFrames);
      let prevE = 0;
      for (let f = 0; f < nFrames; f++) {
        let sum = 0;
        const base = f * hop;
        for (let i = 0; i < hop; i++) { const s = samples[base + i]; sum += s * s; }
        const e = Math.sqrt(sum / hop);
        env[f] = Math.max(0, e - prevE);
        prevE = e;
      }

      const fps = sr / hop;
      const minLag = Math.max(1, Math.floor((fps * 60) / 180));
      const maxLag = Math.min(nFrames - 2, Math.ceil((fps * 60) / 60));
      let bestLag = minLag;
      let bestScore = -1;
      for (let lag = minLag; lag <= maxLag; lag++) {
        let acc = 0;
        const limit = nFrames - lag;
        for (let i = 0; i < limit; i++) acc += env[i] * env[i + lag];
        // Slight Gaussian prior around 118 BPM to reduce octave-folding
        const candBpm = (fps * 60) / lag;
        const prior = 1 + 0.12 * Math.exp(-Math.pow((candBpm - 118) / 45, 2));
        const sc = (acc / Math.max(1, limit)) * prior;
        if (sc > bestScore) { bestScore = sc; bestLag = lag; }
      }
      const bpm = Math.round((fps * 60) / bestLag);

      // 2. Musical Key via 12-bin Goertzel Chromagram (C3..B5)
      const chroma = new Float64Array(12);
      const winSize = 2048;
      const step = 4096;
      const coeffs = [];
      for (let midi = 48; midi < 84; midi++) {
        const hz = 440 * Math.pow(2, (midi - 69) / 12);
        coeffs.push({ pc: midi % 12, c: 2 * Math.cos((2 * Math.PI * hz) / sr) });
      }
      for (let start = 0; start + winSize <= totalSamples; start += step) {
        for (let k = 0; k < coeffs.length; k++) {
          const { pc, c } = coeffs[k];
          let s1 = 0, s2 = 0;
          for (let i = 0; i < winSize; i++) {
            const s0 = samples[start + i] + c * s1 - s2;
            s2 = s1; s1 = s0;
          }
          const power = s1 * s1 + s2 * s2 - c * s1 * s2;
          if (power > 0) chroma[pc] += Math.sqrt(power);
        }
      }

      let bestKey = 'C', bestCamelot = '8B', bestCorr = -2;
      for (let root = 0; root < 12; root++) {
        const rot = new Array(12);
        for (let i = 0; i < 12; i++) rot[i] = chroma[(i + root) % 12];
        const cMaj = pearsonCorr(rot, KS_MAJOR);
        if (cMaj > bestCorr) { bestCorr = cMaj; bestKey = PITCH_NAMES[root]; bestCamelot = CAMELOT_MAJOR[root]; }
        const cMin = pearsonCorr(rot, KS_MINOR);
        if (cMin > bestCorr) { bestCorr = cMin; bestKey = `${PITCH_NAMES[root]}m`; bestCamelot = CAMELOT_MINOR[root]; }
      }

      resolve({ ok: true, bpm, musicalKey: bestKey, camelot: bestCamelot });
    });
  });
}

function analyzeTrackDR(filePath) {
  return new Promise((resolve) => {
    const ffmpegBin = _resolveAnalysisFfmpeg();
    const sr = 44100;
    const blockSamples = sr * 3; // 3-second TT-DR blocks
    const proc = spawn(ffmpegBin, [
      '-v', 'error', '-nostdin', '-i', filePath,
      '-f', 'f32le', '-ac', '2', '-ar', String(sr), 'pipe:1'
    ], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });

    const rmsBlocksL = [], rmsBlocksR = [];
    const peakBlocksL = [], peakBlocksR = [];
    let sumL = 0, sumR = 0, pkL = 0, pkR = 0, count = 0;
    let clipRunL = 0, clipRunR = 0, clippedSamples = 0;
    let leftover = Buffer.alloc(0);

    proc.stdout.on('data', (chunk) => {
      const buf = leftover.length ? Buffer.concat([leftover, chunk]) : chunk;
      const frameBytes = 8; // 2 channels * 4 bytes float32
      const usable = buf.length - (buf.length % frameBytes);
      leftover = usable < buf.length ? buf.subarray(usable) : Buffer.alloc(0);

      for (let off = 0; off < usable; off += frameBytes) {
        const l = buf.readFloatLE(off);
        const r = buf.readFloatLE(off + 4);
        const al = Math.abs(l);
        const ar = Math.abs(r);
        sumL += l * l;
        sumR += r * r;
        if (al > pkL) pkL = al;
        if (ar > pkR) pkR = ar;

        if (al >= 0.9999) { clipRunL++; if (clipRunL === 3) clippedSamples++; } else clipRunL = 0;
        if (ar >= 0.9999) { clipRunR++; if (clipRunR === 3) clippedSamples++; } else clipRunR = 0;

        count++;
        if (count >= blockSamples) {
          rmsBlocksL.push(Math.sqrt((2 * sumL) / count));
          rmsBlocksR.push(Math.sqrt((2 * sumR) / count));
          peakBlocksL.push(pkL);
          peakBlocksR.push(pkR);
          sumL = sumR = pkL = pkR = count = 0;
        }
      }
    });

    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (e) => resolve({ ok: false, error: e.message }));
    proc.on('close', (code) => {
      if (code !== 0) return resolve({ ok: false, error: stderr.trim() || `ffmpeg exited ${code}` });
      if (count > sr * 0.5) {
        rmsBlocksL.push(Math.sqrt((2 * sumL) / count));
        rmsBlocksR.push(Math.sqrt((2 * sumR) / count));
        peakBlocksL.push(pkL);
        peakBlocksR.push(pkR);
      }
      if (!rmsBlocksL.length) return resolve({ ok: false, error: 'No audio samples decoded' });

      const calcChannelDR = (rmsArr, pkArr) => {
        const sortedRms = rmsArr.slice().sort((a, b) => b - a);
        const topN = Math.max(1, Math.ceil(sortedRms.length * 0.2));
        let sq = 0;
        for (let i = 0; i < topN; i++) sq += sortedRms[i] * sortedRms[i];
        const rms20 = Math.sqrt(sq / topN);
        const sortedPk = pkArr.slice().sort((a, b) => b - a);
        const peak2 = sortedPk.length >= 2 ? sortedPk[1] : sortedPk[0];
        if (rms20 <= 1e-9 || peak2 <= 1e-9) return 0;
        return 20 * Math.log10(peak2 / rms20);
      };

      const drL = calcChannelDR(rmsBlocksL, peakBlocksL);
      const drR = calcChannelDR(rmsBlocksR, peakBlocksR);
      const drScore = Math.round(((drL + drR) / 2) * 10) / 10;
      const maxPeak = Math.max(...peakBlocksL, ...peakBlocksR, 1e-9);
      const peakDb = Math.round(20 * Math.log10(maxPeak) * 10) / 10;
      resolve({ ok: true, drScore, peakDb, clippedSamples });
    });
  });
}

function analyzeTrackReplayGain(filePath, registerProc) {
  return new Promise((resolve) => {
    const cmd = resolveFfmpegCommand();
    const proc = spawn(cmd, ['-hide_banner', '-nostats', '-i', filePath, '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-'], {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true
    });
    if (registerProc) registerProc(proc);
    let errBuf = '';
    proc.stderr.on('data', (chunk) => {
      errBuf += chunk.toString('utf8');
      if (errBuf.length > 65536) errBuf = errBuf.slice(-32768);
    });
    proc.on('error', (err) => resolve({ ok: false, error: String(err) }));
    proc.on('close', (code) => {
      if (code !== 0) return resolve({ ok: false, error: `ffmpeg exited ${code}` });
      const idx = errBuf.lastIndexOf('Summary:');
      const tail = idx >= 0 ? errBuf.slice(idx) : errBuf.slice(-2048);
      const mI = tail.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/i);
      const mP = tail.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/i);
      if (!mI) return resolve({ ok: false, error: 'Could not parse EBU R128 loudness' });
      const lufs = parseFloat(mI[1]);
      const peakDbfs = mP ? parseFloat(mP[1]) : 0;
      const trackGain = Math.round((-18.0 - lufs) * 100) / 100;
      const trackPeak = Math.round(Math.pow(10, peakDbfs / 20) * 1000000) / 1000000;
      resolve({ ok: true, lufs, trackGain, trackPeak });
    });
  });
}

const MAX_LINUX_RECURSIVE_SUBDIRS = 48;

function shouldUseRecursiveWatch(dir, platform = process.platform, maxLinuxSubdirs = MAX_LINUX_RECURSIVE_SUBDIRS) {
  if (platform !== 'linux') {
    return { recursive: true, subdirs: 0, reason: 'native-recursive' };
  }
  const cap = Math.max(0, Number(maxLinuxSubdirs) || 0);
  let subdirs = 0;
  const queue = [dir];
  const visited = new Set();
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur || visited.has(cur)) continue;
    visited.add(cur);
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent || !ent.name || ent.name.startsWith('.') || ent.name === 'node_modules') continue;
      if (ent.isSymbolicLink && ent.isSymbolicLink()) continue;
      let isDir = false;
      try {
        isDir = ent.isDirectory();
      } catch {
        isDir = false;
      }
      if (!isDir) continue;
      subdirs += 1;
      if (subdirs > cap) {
        return { recursive: false, subdirs, reason: 'linux-inotify-cap' };
      }
      queue.push(path.join(cur, ent.name));
    }
  }
  return { recursive: true, subdirs, reason: 'linux-small-tree' };
}

class LibraryManager {
  constructor({ configDir, buildLocalTracksFromPaths, getDialogParent, getDeckWindow, isShaded, releaseLocalFileHandles, getGpuStatus }) {
    this.configDir = configDir || app.getPath('userData');
    this.indexPath = path.join(this.configDir, 'library-index.json');
    this.db = getDbManager(this.configDir);
    this.buildLocalTracksFromPaths = buildLocalTracksFromPaths;
    this.getDialogParent = getDialogParent;
    this.getDeckWindow = getDeckWindow || (() => null);
    this.isShaded = isShaded || (() => false);
    this.releaseLocalFileHandles = typeof releaseLocalFileHandles === 'function' ? releaseLocalFileHandles : () => {};
    this.getGpuStatus = typeof getGpuStatus === 'function' ? getGpuStatus : null;
    this.watchers = new Map();
    this.watcherHealth = new Map();
    this.scanTimer = null;
    this.scanning = false;
    this._rescanPending = false;
    this._forceRescanPending = false;
    this._scanPromise = null;
    this.lastScanSummary = null;
    this.preLibraryBounds = null;
    this.libraryExpanded = false;
    this.data = this._load();
    this._syncWatchers();
  }

  closeWatchers() {
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
    for (const watcher of this.watchers.values()) {
      try { watcher.close(); } catch {}
    }
    this.watchers.clear();
  }

  _hasWatchDir(dir) {
    const key = normalizePathKey(dir);
    return (this.data.watchDirs || []).some((d) => normalizePathKey(d) === key);
  }

  getTrackByPath(filePath) {
    if (!filePath || !this.data?.tracks) return null;
    if (this.data.tracks[filePath]) return this.data.tracks[filePath];
    if (process.platform === 'win32') {
      const targetKey = normalizePathKey(filePath);
      const hitKey = Object.keys(this.data.tracks).find((k) => normalizePathKey(k) === targetKey);
      if (hitKey) return this.data.tracks[hitKey];
    }
    return null;
  }

  _load() {
    try {
      return this.db.loadLibraryState(DEFAULT_SMART_PLAYLISTS);
    } catch (err) {
      console.warn('[Library] Failed to load SQLite index:', err);
      return {
        version: 2,
        watchDirs: [],
        tracks: {},
        playlists: [],
        smartPlaylists: [...DEFAULT_SMART_PLAYLISTS],
        lastScanAt: 0
      };
    }
  }

  _save() {
    try {
      this.db.saveLibraryState(this.data);
    } catch (err) {
      console.warn('[Library] Failed to save SQLite index:', err);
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
      scanning: this.scanning,
      lastScanSummary: this.lastScanSummary,
      tagEngine: getTagEngineStatus(),
      watcherHealth: [...this.watcherHealth.entries()].map(([dir, info]) => ({ dir, ...info })),
      savedStreams: this.db.listSavedStreams ? this.db.listSavedStreams() : [],
      continueItems: this.db.listContinueItems ? this.db.listContinueItems(30) : []
    };
  }

  _syncWatchers() {
    for (const [dir, watcher] of this.watchers.entries()) {
      if (!this._hasWatchDir(dir)) {
        try { watcher.close(); } catch {}
        this.watchers.delete(dir);
        this.watcherHealth.delete(dir);
      }
    }
    const attachTopLevel = (dir, reason, warning = '') => {
      try {
        const w = fs.watch(dir, () => this._scheduleScan());
        w.on('error', (err) => {
          const code = err?.code || '';
          if (code === 'EMFILE' || code === 'ENOSPC') {
            try { w.close(); } catch {}
            this.watchers.delete(dir);
            this.watcherHealth.set(dir, {
              mode: 'disabled',
              reason: code,
              warning: `File watcher limit reached (${code}). Use Rescan or raise fs.inotify.max_user_instances.`
            });
          }
        });
        this.watchers.set(dir, w);
        this.watcherHealth.set(dir, { mode: 'top-level', reason, warning });
        return true;
      } catch (err) {
        this.watcherHealth.set(dir, {
          mode: 'disabled',
          reason: err?.code || 'watch-error',
          warning: String(err?.message || err || 'Could not watch directory')
        });
        return false;
      }
    };
    for (const dir of this.data.watchDirs) {
      const dirKey = normalizePathKey(dir);
      const alreadyWatching = [...this.watchers.keys()].some((k) => normalizePathKey(k) === dirKey);
      if (alreadyWatching || !fs.existsSync(dir)) continue;
      const decision = shouldUseRecursiveWatch(dir);
      if (!decision.recursive) {
        attachTopLevel(
          dir,
          decision.reason,
          `Large folder tree (>${MAX_LINUX_RECURSIVE_SUBDIRS} subdirs) — watching top-level on Linux to preserve inotify handles.`
        );
        continue;
      }
      try {
        const w = fs.watch(dir, { recursive: true }, () => this._scheduleScan());
        w.on('error', (err) => {
          const code = err?.code || '';
          if (code === 'EMFILE' || code === 'ENOSPC') {
            try { w.close(); } catch {}
            this.watchers.delete(dir);
            attachTopLevel(
              dir,
              `fallback-${code}`,
              `Switched to top-level watcher after ${code} to preserve system inotify handles.`
            );
          }
        });
        this.watchers.set(dir, w);
        this.watcherHealth.set(dir, { mode: 'recursive', reason: decision.reason, warning: '' });
      } catch (err) {
        attachTopLevel(
          dir,
          err?.code || 'recursive-unsupported',
          err?.code === 'EMFILE' || err?.code === 'ENOSPC'
            ? `Switched to top-level watcher after ${err.code} to preserve system inotify handles.`
            : ''
        );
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
    if (!win || win.isDestroyed() || this.isShaded() || win.isFullScreen?.() || win.isMaximized?.()) return false;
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

  _resolveWatchTargets(inputPath) {
    if (!inputPath || !fs.existsSync(inputPath)) return [];
    const resolved = path.resolve(inputPath);
    try {
      const st = fs.statSync(resolved);
      if (st.isDirectory()) return [resolved];
      // Windows virtual Library manifest (.library-ms) -> expand to real member folders
      if (process.platform === 'win32' && resolved.toLowerCase().endsWith('.library-ms')) {
        const rawBuf = fs.readFileSync(resolved);
        const candidates = parseWindowsLibraryMsUrls(rawBuf, app);
        const out = [];
        for (const target of candidates) {
          const abs = path.resolve(target);
          try {
            if (fs.existsSync(abs) && fs.statSync(abs).isDirectory() && !out.some((x) => normalizePathKey(x) === normalizePathKey(abs))) {
              out.push(abs);
            }
          } catch {}
        }
        return out;
      }
    } catch {}
    return [];
  }

  async addWatchDir(dirPath) {
    const targets = this._resolveWatchTargets(dirPath);
    if (!targets.length) return this.getSnapshot();
    let added = false;
    for (const resolved of targets) {
      if (!this._hasWatchDir(resolved)) {
        this.data.watchDirs.push(resolved);
        added = true;
      }
    }
    if (added) {
      this._save();
      this._syncWatchers();
    }
    await this.scanAll();
    return this.getSnapshot();
  }

  async removeWatchDir(dirPath) {
    const resolvedKey = normalizePathKey(dirPath);
    this.data.watchDirs = this.data.watchDirs.filter((d) => normalizePathKey(d) !== resolvedKey);
    for (const key of Object.keys(this.data.tracks)) {
      const stillCovered = this.data.watchDirs.some((d) => isPathInsideDir(key, d));
      if (!stillCovered) delete this.data.tracks[key];
    }
    this.data.playlists = (this.data.playlists || []).filter((pl) =>
      this.data.watchDirs.some((d) => isPathInsideDir(pl.path, d))
    );
    this._save();
    this._syncWatchers();
    const snap = this.getSnapshot();
    this._broadcast('lib:updated', snap);
    return snap;
  }

  async addDroppedPaths(rawPaths) {
    const list = Array.isArray(rawPaths) ? rawPaths.filter((p) => typeof p === 'string' && p) : [];
    if (!list.length) {
      return { ok: false, addedDirs: [], totalTracks: Object.keys(this.data.tracks).length, snapshot: this.getSnapshot() };
    }
    const candidateDirs = [];
    for (const p of list) {
      const resolved = path.resolve(p);
      if (!fs.existsSync(resolved)) continue;
      try {
        const st = fs.statSync(resolved);
        if (st.isDirectory() || resolved.toLowerCase().endsWith('.library-ms')) {
          candidateDirs.push(...this._resolveWatchTargets(resolved));
        } else if (st.isFile() && AUDIO_EXTS.has(path.extname(resolved).toLowerCase())) {
          candidateDirs.push(path.dirname(resolved));
        }
      } catch {}
    }
    const seenKeys = new Set();
    const uniqueDirs = [];
    for (const dir of candidateDirs) {
      const k = normalizePathKey(dir);
      if (!seenKeys.has(k)) {
        seenKeys.add(k);
        uniqueDirs.push(dir);
      }
    }
    const addedDirs = [];
    for (const dir of uniqueDirs) {
      if (!this._hasWatchDir(dir)) {
        this.data.watchDirs.push(dir);
        addedDirs.push(dir);
      }
    }
    if (addedDirs.length) {
      this._save();
      this._syncWatchers();
    }
    if (uniqueDirs.length) {
      await this.scanAll();
    }
    const snap = this.getSnapshot();
    return {
      ok: uniqueDirs.length > 0,
      addedDirs,
      totalTracks: snap.tracks.length,
      snapshot: snap
    };
  }

  async scanAll(opts = {}) {
    const reqForce = Boolean(opts && opts.forceRescan);
    if (this.scanning) {
      this._rescanPending = true;
      if (reqForce) this._forceRescanPending = true;
      return this._scanPromise || this.getSnapshot();
    }
    this.scanning = true;
    this._forceRescanPending = reqForce;
    this._scanPromise = (async () => {
      try {
        do {
          const forceRescan = this._forceRescanPending;
          this._rescanPending = false;
          this._forceRescanPending = false;
          this._broadcast('lib:progress', { scanning: true, scanned: 0, total: 0 });
          const summary = {
            dirsChecked: 0,
            missingDirs: [],
            unreadableDirs: [],
            filesFound: 0,
            scannedCount: 0,
            totalIndexed: 0,
            error: ''
          };
          try {
            const foundAudio = new Set();
            const foundPlaylists = new Set();
            for (const dir of this.data.watchDirs) {
              summary.dirsChecked++;
              if (!fs.existsSync(dir)) {
                summary.missingDirs.push(dir);
                continue;
              }
              const aList = [];
              const pList = [];
              const dirErrors = [];
              walkLibraryFiles(dir, aList, pList, new Set(), dirErrors);
              if (dirErrors.length) summary.unreadableDirs.push(...dirErrors);
              aList.forEach((f) => foundAudio.add(f));
              pList.forEach((f) => foundPlaylists.add(f));
            }
            summary.filesFound = foundAudio.size;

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

            const pyOk = true;
            const toScan = [];
            const statsMap = new Map();
            for (const f of foundAudio) {
              let st;
              try { st = fs.statSync(f); } catch { continue; }
              statsMap.set(f, st);
              const prev = this.data.tracks[f];
              const needsTagUpgrade = pyOk && prev && (
                prev.tagFallback ||
                (Number(prev.duration || 0) === 0 && Number(prev.bitrate || 0) === 0)
              );
              if (forceRescan || !prev || prev.mtimeMs !== st.mtimeMs || prev.size !== st.size || needsTagUpgrade) {
                toScan.push(f);
              }
            }
            summary.scannedCount = toScan.length;

            const batchSize = 120;
            let done = 0;
            const now = Date.now();
            for (let i = 0; i < toScan.length; i += batchSize) {
              const batch = toScan.slice(i, i + batchSize);
              let metaMap = {};
              try {
                metaMap = await scanAudioFiles(batch) || {};
              } catch (err) {
                console.warn('[LibraryManager] Tag scan failed; using filename fallback:', err && err.message ? err.message : err);
              }
              for (const f of batch) {
                const st = statsMap.get(f);
                const m = metaMap[f] || {};
                const prev = this.data.tracks[f];
                const parentAlbum = path.basename(path.dirname(f)) || 'Unknown Album';
                const grandParentArtist = path.basename(path.dirname(path.dirname(f))) || 'Unknown Artist';
                this.data.tracks[f] = {
                  path: f,
                  title: m.title || path.basename(f, path.extname(f)),
                  artist: m.artist || grandParentArtist,
                  album: m.album || parentAlbum,
                  genre: m.genre || '',
                  year: m.year || '',
                  trackNo: m.trackNo || '',
                  duration: Number(m.duration) || 0,
                  rgTrackGain: typeof m.rgTrackGain === 'number' ? m.rgTrackGain : null,
                  rgTrackPeak: typeof m.rgTrackPeak === 'number' ? m.rgTrackPeak : null,
                  rgAlbumGain: typeof m.rgAlbumGain === 'number' ? m.rgAlbumGain : null,
                  rgAlbumPeak: typeof m.rgAlbumPeak === 'number' ? m.rgAlbumPeak : null,
                  bitrate: Number(m.bitrate) || 0,
                  codec: m.codec || path.extname(f).slice(1).toUpperCase(),
                  mediaType: isVideoPath(f) ? 'video' : 'audio',
                  hasArt: !!m.hasArt,
                  size: st ? st.size : 0,
                  mtimeMs: st ? st.mtimeMs : 0,
                  addedAt: prev ? prev.addedAt : now,
                  playCount: prev ? (prev.playCount || 0) : 0,
                  lastPlayedAt: prev ? (prev.lastPlayedAt || 0) : 0,
                  drScore: prev ? (prev.drScore ?? null) : null,
                  clippedSamples: prev ? (prev.clippedSamples ?? 0) : 0,
                  drPeakDb: prev ? (prev.drPeakDb ?? null) : null,
                  bpm: prev ? (prev.bpm ?? null) : null,
                  musicalKey: prev ? (prev.musicalKey || '') : '',
                  camelot: prev ? (prev.camelot || '') : '',
                  spectralStatus: prev ? (prev.spectralStatus || '') : '',
                  spectralCutoffKhz: prev ? (prev.spectralCutoffKhz ?? null) : null,
                  tagFallback: !pyOk || Boolean(m.error) || (!m.title && !m.duration && !m.bitrate)
                };
              }
              done += batch.length;
              this._broadcast('lib:progress', { scanning: true, scanned: done, total: toScan.length });
              await new Promise((r) => setImmediate(r));
            }

            summary.totalIndexed = Object.keys(this.data.tracks).length;
            this.data.lastScanAt = Date.now();
            this._save();
          } catch (err) {
            summary.error = err && err.message ? err.message : String(err);
            console.warn('[LibraryManager] scanAll error:', summary.error);
          }
          this.lastScanSummary = summary;
        } while (this._rescanPending);
      } finally {
        this.scanning = false;
        this._rescanPending = false;
        this._scanPromise = null;
        const snap = this.getSnapshot();
        this._broadcast('lib:progress', { scanning: false, scanned: 0, total: 0 });
        this._broadcast('lib:updated', snap);
      }
      return this.getSnapshot();
    })();
    return this._scanPromise;
  }

  async rescanFiles(filePaths) {
    const existing = filePaths.filter((p) => p && fs.existsSync(p));
    if (!existing.length) return;
    let metaMap = {};
    try {
      metaMap = await scanAudioFiles(existing) || {};
    } catch (err) {
      console.warn('[LibraryManager] Tag rescan failed; using filename fallback:', err && err.message ? err.message : err);
    }
    for (const filePath of existing) {
      const st = fs.statSync(filePath);
      const m = metaMap[filePath] || {};
      const prev = this.getTrackByPath(filePath);
      this.data.tracks[filePath] = {
        path: filePath,
        title: m.title || path.basename(filePath, path.extname(filePath)),
        artist: m.artist || 'Unknown Artist',
        album: m.album || 'Unknown Album',
        genre: m.genre || '',
        year: m.year || '',
        trackNo: m.trackNo || '',
        duration: Number(m.duration) || 0,
        rgTrackGain: typeof m.rgTrackGain === 'number' ? m.rgTrackGain : null,
        rgTrackPeak: typeof m.rgTrackPeak === 'number' ? m.rgTrackPeak : null,
        rgAlbumGain: typeof m.rgAlbumGain === 'number' ? m.rgAlbumGain : null,
        rgAlbumPeak: typeof m.rgAlbumPeak === 'number' ? m.rgAlbumPeak : null,
        bitrate: Number(m.bitrate) || 0,
        codec: m.codec || path.extname(filePath).slice(1).toUpperCase(),
        mediaType: isVideoPath(filePath) ? 'video' : 'audio',
        hasArt: !!m.hasArt,
        size: st.size,
        mtimeMs: st.mtimeMs,
        addedAt: prev ? prev.addedAt : Date.now(),
        playCount: prev ? (prev.playCount || 0) : 0,
        lastPlayedAt: prev ? (prev.lastPlayedAt || 0) : 0,
            drScore: prev ? (prev.drScore ?? null) : null,
            clippedSamples: prev ? (prev.clippedSamples ?? 0) : 0,
            drPeakDb: prev ? (prev.drPeakDb ?? null) : null,
            bpm: prev ? (prev.bpm ?? null) : null,
            musicalKey: prev ? (prev.musicalKey || '') : '',
            camelot: prev ? (prev.camelot || '') : '',
            spectralStatus: prev ? (prev.spectralStatus || '') : '',
            spectralCutoffKhz: prev ? (prev.spectralCutoffKhz ?? null) : null
      };
    }
    this._save();
    this._broadcast('lib:updated', this.getSnapshot());
  }

  recordPlay(track) {
    if (!track) return false;
    let entry = null;
    const lp = track.localPath || track.path;
    if (lp) {
      entry = this.getTrackByPath(lp);
    }
    if (!entry && track.title) {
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
    const errors = [];
    for (const fp of list) {
      if (!fp || !fs.existsSync(fp)) continue;
      this.releaseLocalFileHandles(fp);
      let trashed = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await shell.trashItem(fp);
          trashed = true;
          break;
        } catch (err) {
          const code = err && err.code;
          if (attempt === 0 && (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES')) {
            await new Promise((r) => setTimeout(r, 120));
            continue;
          }
          errors.push({ path: fp, error: err && err.message ? err.message : String(err) });
        }
      }
      if (trashed) {
        if (fp in this.data.tracks) {
          delete this.data.tracks[fp];
        } else if (process.platform === 'win32') {
          const k = normalizePathKey(fp);
          for (const key of Object.keys(this.data.tracks)) {
            if (normalizePathKey(key) === k) delete this.data.tracks[key];
          }
        }
        removed++;
      }
    }
    if (removed > 0) {
      this._save();
      this._broadcast('lib:updated', this.getSnapshot());
    }
    return { ok: removed > 0, removed, errors, snapshot: this.getSnapshot() };
  }

  async readTags(filePath) {
    return readTrackTags(filePath);
  }

  async writeTags({ path: filePath, tags, artAction, artPath }) {
    if (filePath) this.releaseLocalFileHandles(filePath);
    const res = await writeTrackTags({
      path: filePath,
      tags,
      artAction: artAction || 'keep',
      artPath: artPath || ''
    });
    if (res && res.ok) await this.rescanFiles([filePath]);
    return res;
  }

  async writeTagsBatch({ paths, tags, artAction, artPath }) {
    if (Array.isArray(paths)) {
      for (const p of paths) this.releaseLocalFileHandles(p);
    }
    const res = await writeTrackTagsBatch({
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


  _emitRgProgress(payload) {
    try {
      const { BrowserWindow } = require('electron');
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w.isDestroyed()) w.webContents.send('lib:rg-progress', payload);
      }
    } catch {}
  }

  cancelReplayGain() {
    this._rgCancelled = true;
    if (this._rgActiveProc) {
      try { this._rgActiveProc.kill(); } catch {}
    }
    return { ok: true };
  }

  _getTrackStore() {
    const store = this.data?.tracks || this.index?.tracks || this.tracks || {};
    const isArr = Array.isArray(store);
    const allTracks = isArr ? store : Object.values(store);
    const byPath = new Map();
    const byPathLower = process.platform === 'win32' ? new Map() : null;
    for (const t of allTracks) {
      if (!t || !t.path) continue;
      byPath.set(t.path, t);
      if (byPathLower) byPathLower.set(normalizePathKey(t.path), t);
    }
    const lookup = (p) => {
      if (!p) return null;
      return byPath.get(p) || (byPathLower ? byPathLower.get(normalizePathKey(p)) : null) || null;
    };
    return { store, isArr, allTracks, byPath, lookup };
  }

  _saveAndBroadcastAnalysis() {
    if (typeof this._save === 'function') this._save();
    else if (typeof this.saveIndex === 'function') this.saveIndex();
    else if (typeof this.save === 'function') this.save();
    const snap = typeof this.getSnapshot === 'function' ? this.getSnapshot() : {};
    if (typeof this._broadcast === 'function') this._broadcast('lib:updated', snap);
    else _broadcastLibChannel('lib:updated', snap);
  }

  cancelBatchAnalysis() {
    this._batchAnalysisCancelled = true;
    return { ok: true };
  }

  async analyzeSingleIfMissing(filePath, opts = {}) {
    if (!filePath) return { ok: false, error: 'Missing filePath' };
    if (isVideoPath(filePath) && !opts.force) return { ok: true, changed: false, skipped: true };
    const { lookup } = this._getTrackStore();
    const t = lookup(filePath);
    if (!t) return { ok: false, error: 'Track not in library' };

    const runDR = opts.runDR !== false;
    const runBpmKey = opts.runBpmKey !== false;
    const runSpectrum = opts.runSpectrum !== false;
    const isLossless = LOSSLESS_EXTS.has(path.extname(t.path || '').toLowerCase());

    let changed = false;
    if (runDR && t.drScore == null) {
      const r = await analyzeTrackDR(t.path);
      if (r.ok) { t.drScore = r.drScore; t.clippedSamples = r.clippedSamples; t.drPeakDb = r.peakDb; changed = true; }
    }
    if (runBpmKey && (t.bpm == null || !t.camelot)) {
      const r = await analyzeTrackBpmKey(t.path);
      if (r.ok) { t.bpm = r.bpm; t.musicalKey = r.musicalKey; t.camelot = r.camelot; changed = true; }
    }
    if (runSpectrum && isLossless && !t.spectralStatus) {
      const r = await analyzeTrackSpectrumHeadless(t.path);
      if (r.ok && !r.skipped) { t.spectralStatus = r.spectralStatus; t.spectralCutoffKhz = r.spectralCutoffKhz; changed = true; }
    }
    if (changed) this._saveAndBroadcastAnalysis();
    return { ok: true, changed };
  }

  async analyzeBatch(opts = {}) {
    if (this._batchAnalysisRunning) {
      return { ok: false, error: 'Batch analysis already running' };
    }
    this._batchAnalysisRunning = true;
    this._batchAnalysisCancelled = false;

    const hw = getHardwareProfile(opts.performanceProfile || 'auto', this.getGpuStatus?.());
    const concurrency = Math.max(1, Math.min(8, Number(opts.concurrency ?? hw.workers)));
    const throttleMs = Math.max(0, Math.min(2000, Number(opts.throttleMs ?? hw.throttleMs)));
    const runDR = opts.runDR !== false;
    const runBpmKey = opts.runBpmKey !== false;
    const runSpectrum = opts.runSpectrum !== false;
    const force = Boolean(opts.force);
    const paths = Array.isArray(opts.paths) ? opts.paths : [];

    const { allTracks, lookup } = this._getTrackStore();
    const candidates = paths.length
      ? paths.map((p) => lookup(p)).filter(Boolean)
      : allTracks.filter((t) => t && t.path && !isVideoPath(t.path));

    const targets = candidates.filter((t) => {
      if (isVideoPath(t.path) && !paths.length) return false;
      if (force) return true;
      const isLossless = LOSSLESS_EXTS.has(path.extname(t.path || '').toLowerCase());
      const needDR = runDR && t.drScore == null;
      const needBpm = runBpmKey && (t.bpm == null || !t.camelot);
      const needSpec = runSpectrum && isLossless && !t.spectralStatus;
      return needDR || needBpm || needSpec;
    });

    if (!targets.length) {
      this._batchAnalysisRunning = false;
      _broadcastLibChannel('lib:batch-analysis-progress', { running: false, done: 0, total: 0, updated: 0, failed: 0, message: 'All tracks already analyzed.' });
      return { ok: true, total: 0, updated: 0, failed: 0 };
    }

    let cursor = 0, done = 0, updated = 0, failed = 0, dirtySinceSave = 0;
    const workerCount = Math.min(concurrency, targets.length);
    const saveInterval = Math.max(5, workerCount * 3);

    const runWorker = async () => {
      while (!this._batchAnalysisCancelled) {
        const idx = cursor++;
        if (idx >= targets.length) break;
        const t = targets[idx];
        const isLossless = LOSSLESS_EXTS.has(path.extname(t.path || '').toLowerCase());
        let trackChanged = false;
        let trackFailed = false;

        if (runDR && (force || t.drScore == null)) {
          const r = await analyzeTrackDR(t.path);
          if (r.ok) { t.drScore = r.drScore; t.clippedSamples = r.clippedSamples; t.drPeakDb = r.peakDb; trackChanged = true; }
          else trackFailed = true;
        }
        if (!this._batchAnalysisCancelled && runBpmKey && (force || t.bpm == null || !t.camelot)) {
          const r = await analyzeTrackBpmKey(t.path);
          if (r.ok) { t.bpm = r.bpm; t.musicalKey = r.musicalKey; t.camelot = r.camelot; trackChanged = true; }
          else trackFailed = true;
        }
        if (!this._batchAnalysisCancelled && runSpectrum && isLossless && (force || !t.spectralStatus)) {
          const r = await analyzeTrackSpectrumHeadless(t.path);
          if (r.ok && !r.skipped) { t.spectralStatus = r.spectralStatus; t.spectralCutoffKhz = r.spectralCutoffKhz; trackChanged = true; }
          else if (!r.ok) trackFailed = true;
        }

        done++;
        if (trackChanged) { updated++; dirtySinceSave++; }
        if (trackFailed) failed++;

        _broadcastLibChannel('lib:batch-analysis-progress', {
          running: true, done, total: targets.length, updated, failed, workers: workerCount,
          title: t.title || path.basename(t.path)
        });

        if (dirtySinceSave >= saveInterval) {
          dirtySinceSave = 0;
          this._saveAndBroadcastAnalysis();
        }
        if (throttleMs > 0 && !this._batchAnalysisCancelled) {
          await new Promise((r) => setTimeout(r, throttleMs));
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
      if (dirtySinceSave > 0) this._saveAndBroadcastAnalysis();
      const cancelled = this._batchAnalysisCancelled;
      _broadcastLibChannel('lib:batch-analysis-progress', {
        running: false, done, total: targets.length, updated, failed, cancelled, workers: workerCount,
        message: cancelled
          ? `Batch analysis stopped (${done}/${targets.length}, ${updated} updated).`
          : `Batch analysis complete (${workerCount} workers): ${updated}/${targets.length} updated${failed ? `, ${failed} failed` : ''}.`
      });
      return { ok: true, total: targets.length, done, updated, failed, cancelled, workers: workerCount };
    } finally {
      this._batchAnalysisRunning = false;
      this._batchAnalysisCancelled = false;
    }
  }

  async analyzeBpmKey(opts = {}) {
    const paths = Array.isArray(opts.paths) ? opts.paths : [];
    const { allTracks, lookup } = this._getTrackStore();
    const targets = paths.length
      ? paths.map((p) => lookup(p)).filter(Boolean)
      : allTracks.filter((t) => t && t.path && !isVideoPath(t.path) && (t.bpm == null || !t.camelot));
    let done = 0, updated = 0, failed = 0, lastError = '';
    for (const t of targets) {
      const res = await analyzeTrackBpmKey(t.path);
      done++;
      if (res.ok) {
        t.bpm = res.bpm;
        t.musicalKey = res.musicalKey;
        t.camelot = res.camelot;
        updated++;
      } else {
        failed++;
        lastError = res.error || 'unknown error';
      }
      _broadcastLibChannel('lib:bpmkey-progress', {
        done, total: targets.length, title: t.title || path.basename(t.path), updated, failed
      });
    }
    if (updated > 0) this._saveAndBroadcastAnalysis();
    return { ok: true, total: targets.length, updated, failed, lastError };
  }

  async analyzeAudiophileMetrics(filePath, opts = {}) {
    if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) {
      return { ok: false, error: 'File not found.' };
    }
    const force = Boolean(opts.force);
    const track = this.getTrackByPath(filePath) || (typeof this._getTrackStore === 'function' ? this._getTrackStore()?.lookup?.(filePath) : null) || null;
    if (!force && track && track.lufs !== null && track.lufs !== undefined && track.truePeak !== null && track.truePeak !== undefined && Number.isFinite(Number(track.lufs)) && Number.isFinite(Number(track.truePeak))) {
      return {
        ok: true,
        cached: true,
        metrics: {
          lufs: track.lufs,
          truePeak: track.truePeak,
          lra: track.lra ?? null,
          crestFactor: track.crestFactor ?? null,
          rmsDb: track.rmsDb ?? null,
          dcOffset: track.dcOffset ?? null,
          noiseFloorDb: track.noiseFloorDb ?? null
        },
        track
      };
    }

    const result = await this._runLufsWorker(filePath);
    if (!result || !result.ok) {
      return result || { ok: false, error: 'LUFS worker failed.' };
    }

    const metrics = result.metrics || {};
    if (track) {
      if (metrics.lufs !== null && metrics.lufs !== undefined) track.lufs = metrics.lufs;
      if (metrics.truePeak !== null && metrics.truePeak !== undefined) track.truePeak = metrics.truePeak;
      if (metrics.lra !== null && metrics.lra !== undefined) track.lra = metrics.lra;
      if (metrics.crestFactor !== null && metrics.crestFactor !== undefined) track.crestFactor = metrics.crestFactor;
      if (metrics.rmsDb !== null && metrics.rmsDb !== undefined) track.rmsDb = metrics.rmsDb;
      if (metrics.dcOffset !== null && metrics.dcOffset !== undefined) track.dcOffset = metrics.dcOffset;
      if (metrics.noiseFloorDb !== null && metrics.noiseFloorDb !== undefined) track.noiseFloorDb = metrics.noiseFloorDb;
      track.audiophileAnalyzedAt = Date.now();
      if (opts.batch) {
        if (!this._lufsFlushTimer) {
          this._lufsFlushTimer = setTimeout(() => {
            this._lufsFlushTimer = null;
            this._saveAndBroadcastAnalysis();
          }, 2500);
        }
      } else {
        this._saveAndBroadcastAnalysis();
      }
    }

    return { ok: true, cached: false, metrics, track };
  }

  _runLufsWorker(filePath) {
    if (!this._lufsWorker) {
      const { Worker } = require('node:worker_threads');
      const workerPath = path.join(__dirname, 'lufs-worker.js');
      this._lufsWorkerPending = new Map();
      this._lufsWorkerSeq = 1;
      const w = new Worker(workerPath);
      w.on('message', (msg) => {
        const cb = this._lufsWorkerPending?.get(msg?.id);
        if (cb) {
          this._lufsWorkerPending.delete(msg.id);
          cb(msg);
        }
      });
      const resetWorker = (errMsg) => {
        if (this._lufsWorkerPending) {
          for (const cb of this._lufsWorkerPending.values()) {
            cb({ ok: false, error: errMsg });
          }
          this._lufsWorkerPending.clear();
        }
        this._lufsWorker = null;
      };
      w.on('error', (err) => resetWorker(`LUFS worker error: ${err?.message || err}`));
      w.on('exit', (code) => {
        if (code !== 0) resetWorker(`LUFS worker exited (${code})`);
        else this._lufsWorker = null;
      });
      this._lufsWorker = w;
    }

    return new Promise((resolve) => {
      const id = this._lufsWorkerSeq++;
      this._lufsWorkerPending.set(id, resolve);
      this._lufsWorker.postMessage({ id, filePath, ffmpegBin: _resolveAnalysisFfmpeg() });
    });
  }

  async analyzeDynamicRange(opts = {}) {
    const paths = Array.isArray(opts.paths) ? opts.paths : [];
    const { allTracks, lookup } = this._getTrackStore();
    const targets = paths.length
      ? paths.map((p) => lookup(p)).filter(Boolean)
      : allTracks.filter((t) => t && t.path && !isVideoPath(t.path) && t.drScore == null);
    let done = 0, updated = 0, failed = 0, lastError = '';
    for (const t of targets) {
      const res = await analyzeTrackDR(t.path);
      done++;
      if (res.ok) {
        t.drScore = res.drScore;
        t.clippedSamples = res.clippedSamples;
        t.drPeakDb = res.peakDb;
        updated++;
      } else {
        failed++;
        lastError = res.error || 'unknown error';
      }
      _broadcastLibChannel('lib:dr-progress', {
        done, total: targets.length, title: t.title || path.basename(t.path), updated, failed
      });
    }
    if (updated > 0) this._saveAndBroadcastAnalysis();
    return { ok: true, total: targets.length, updated, failed, lastError };
  }

  async calculateReplayGain(opts = {}) {
    if (this._rgRunning) {
      return { ok: false, error: 'ReplayGain calculation already running' };
    }
    this._rgRunning = true;
    this._rgCancelled = false;
    this._rgActiveProc = null;

    const force = Boolean(opts.force);
    const reqPaths = Array.isArray(opts.paths) && opts.paths.length ? new Set(opts.paths) : null;
    const { allTracks, lookup } = this._getTrackStore();

    let targets = reqPaths
      ? Array.from(reqPaths).map((p) => lookup(p)).filter(Boolean)
      : allTracks.filter((t) => t && t.path && !isVideoPath(t.path));

    if (!force) {
      targets = targets.filter((t) => typeof t.rgTrackGain !== 'number');
    }

    const total = targets.length;
    if (!total) {
      this._rgRunning = false;
      this._emitRgProgress({ running: false, done: 0, total: 0, updated: 0, message: 'All selected tracks already have ReplayGain tags.' });
      return { ok: true, updated: 0, total: 0 };
    }

    // Group targets by album so Album Gain & Peak are calculated properly
    const groups = new Map();
    for (const t of targets) {
      const alb = (t.album || '').trim().toLowerCase();
      const art = (t.artist || '').trim().toLowerCase();
      const key = (!alb || alb === 'unknown album') ? `single::${t.path}` : `${art}::${alb}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }

    let done = 0;
    let updated = 0;
    let failed = 0;

    try {
      this._emitRgProgress({ running: true, done: 0, total, updated: 0, file: '' });

      for (const groupTracks of groups.values()) {
        if (this._rgCancelled) break;
        const measured = [];

        for (const t of groupTracks) {
          if (this._rgCancelled) break;
          this._emitRgProgress({
            running: true,
            done,
            total,
            updated,
            file: path.basename(t.path)
          });
          const res = await analyzeTrackReplayGain(t.path, (proc) => { this._rgActiveProc = proc; });
          this._rgActiveProc = null;
          done++;
          if (res.ok) {
            measured.push({ track: t, ...res });
          } else {
            failed++;
          }
        }

        if (this._rgCancelled || !measured.length) continue;

        // Duration-weighted energy average for Album Gain + max Album Peak
        let sumPower = 0;
        let sumWeight = 0;
        let albumPeak = 0;
        for (const m of measured) {
          const w = Math.max(1, Number(m.track.duration) || 1);
          sumPower += w * Math.pow(10, m.lufs / 10);
          sumWeight += w;
          if (m.trackPeak > albumPeak) albumPeak = m.trackPeak;
        }
        const albumLufs = 10 * Math.log10(sumPower / Math.max(1, sumWeight));
        const albumGain = Math.round((-18.0 - albumLufs) * 100) / 100;
        albumPeak = Math.round(albumPeak * 1000000) / 1000000;

        const writeItems = measured.map((m) => ({
          path: m.track.path,
          rgTrackGain: m.trackGain,
          rgTrackPeak: m.trackPeak,
          rgAlbumGain: albumGain,
          rgAlbumPeak: albumPeak
        }));

        try {
          for (const item of writeItems) this.releaseLocalFileHandles(item.path);
          const writeRes = await writeReplayGainTags(writeItems);
          for (const item of writeItems) {
            if (writeRes && writeRes[item.path]?.ok) {
              const t = lookup(item.path);
              if (t) {
                t.rgTrackGain = item.rgTrackGain;
                t.rgTrackPeak = item.rgTrackPeak;
                t.rgAlbumGain = item.rgAlbumGain;
                t.rgAlbumPeak = item.rgAlbumPeak;
                try {
                  const st = fs.statSync(item.path);
                  if ('mtimeMs' in t) t.mtimeMs = st.mtimeMs;
                  if ('mtime' in t) t.mtime = st.mtimeMs;
                } catch {}
              }
              updated++;
            } else {
              failed++;
            }
          }
          this._saveAndBroadcastAnalysis();
        } catch {
          failed += writeItems.length;
        }
      }

      const msg = this._rgCancelled
        ? `Cancelled (${updated} tagged before stop).`
        : `Done: ${updated} track(s) tagged${failed ? `, ${failed} failed` : ''}.`;
      this._emitRgProgress({ running: false, done, total, updated, failed, cancelled: this._rgCancelled, message: msg });
      return { ok: true, updated, failed, total, cancelled: this._rgCancelled };
    } finally {
      this._rgRunning = false;
      this._rgActiveProc = null;
    }
  }

  registerIpc() {
    ipcMain.handle('lib:get-snapshot', () => this.getSnapshot());
    ipcMain.handle('lib:set-window-layout', (_e, opts) => this.setWindowLayout(opts || {}));
    ipcMain.handle('lib:add-watch-folder', async () => {
      const res = await dialog.showOpenDialog(this.getDialogParent(), {
        title: 'Add Watched Music Folder',
        defaultPath: getDefaultMusicDir(),
        properties: ['openDirectory', 'multiSelections']
      });
      if (res.canceled || !res.filePaths.length) return this.getSnapshot();
      for (const dir of res.filePaths) await this.addWatchDir(dir);
      return this.getSnapshot();
    });
    ipcMain.handle('lib:import-windows-music-library', async () => {
      if (process.platform !== 'win32') {
        return { ok: false, added: 0, message: 'Windows Libraries are only available on Windows.', snapshot: this.getSnapshot() };
      }
      const appData = process.env.APPDATA || app.getPath('appData');
      const musicLibMs = path.join(appData, 'Microsoft', 'Windows', 'Libraries', 'Music.library-ms');
      let targets = fs.existsSync(musicLibMs) ? this._resolveWatchTargets(musicLibMs) : [];
      if (!targets.length) {
        const fallbacks = [];
        try { fallbacks.push(app.getPath('music')); } catch {}
        const oneDriveBase = process.env.OneDrive || process.env.OneDriveConsumer || '';
        if (oneDriveBase) fallbacks.push(path.join(oneDriveBase, 'Music'));
        else if (process.env.USERPROFILE) fallbacks.push(path.join(process.env.USERPROFILE, 'OneDrive', 'Music'));
        for (const fb of fallbacks) {
          if (!fb) continue;
          try {
            const abs = path.resolve(fb);
            if (fs.existsSync(abs) && fs.statSync(abs).isDirectory() && !targets.some((t) => normalizePathKey(t) === normalizePathKey(abs))) {
              targets.push(abs);
            }
          } catch {}
        }
      }
      if (!targets.length) {
        return { ok: false, added: 0, message: 'No folders found in Windows Music Library.', snapshot: this.getSnapshot() };
      }
      let added = 0;
      for (const dir of targets) {
        if (!this._hasWatchDir(dir)) {
          this.data.watchDirs.push(dir);
          added++;
        }
      }
      if (added > 0) {
        this._save();
        this._syncWatchers();
      }
      if (added > 0 || Object.keys(this.data.tracks).length === 0) {
        await this.scanAll();
      }
      const total = Object.keys(this.data.tracks).length;
      const msg = added > 0
        ? `Imported ${added} folder(s) from Windows Music Library (${total} track(s) indexed).`
        : `All ${targets.length} Windows Music Library folder(s) are already watched (${total} track(s) indexed).`;
      return { ok: true, added, dirs: targets, message: msg, snapshot: this.getSnapshot() };
    });
    ipcMain.handle('lib:add-watch-path', (_e, dirPath) => this.addWatchDir(dirPath));
    ipcMain.handle('lib:add-dropped-paths', (_e, rawPaths) => this.addDroppedPaths(rawPaths));
    ipcMain.handle('lib:remove-watch-folder', (_e, dirPath) => this.removeWatchDir(dirPath));
    ipcMain.handle('lib:rescan', (_e, opts) => this.scanAll(opts || {}));
    ipcMain.handle('lib:check-python-env', () => {
      const status = getTagEngineStatus();
      this._broadcast('lib:updated', this.getSnapshot());
      return status;
    });
    ipcMain.handle('lib:record-play', (_e, track) => this.recordPlay(track));
    const enrichTracksFromIndex = (tracks) => {
      if (!Array.isArray(tracks) || !tracks.length) return [];
      const store = this.index?.tracks || this.data?.tracks || this.tracks;
      const lookup = (p) => {
        if (!p || !store) return null;
        if (store instanceof Map) {
          if (store.has(p)) return store.get(p);
          if (process.platform === 'win32') {
            const k = normalizePathKey(p);
            for (const [sp, sv] of store.entries()) {
              if (sp && normalizePathKey(sp) === k) return sv;
            }
          }
          return null;
        }
        if (Array.isArray(store)) {
          const exact = store.find((t) => t && t.path === p);
          if (exact) return exact;
          if (process.platform === 'win32') {
            const k = normalizePathKey(p);
            return store.find((t) => t && t.path && normalizePathKey(t.path) === k) || null;
          }
          return null;
        }
        if (typeof store === 'object') {
          if (store[p]) return store[p];
          if (process.platform === 'win32') {
            const k = normalizePathKey(p);
            const hitKey = Object.keys(store).find((sp) => normalizePathKey(sp) === k);
            if (hitKey) return store[hitKey];
          }
          return null;
        }
        return null;
      };
      for (const tr of tracks) {
        const hit = lookup(tr.localPath || tr.filePath || tr.path);
        if (!hit) continue;
        if (Number.isFinite(Number(hit.duration)) && Number(hit.duration) > 0 && !(Number(tr.duration) > 0)) {
          tr.duration = Number(hit.duration);
        }
        if (hit.genre && !tr.genre) tr.genre = hit.genre;
        if (hit.year && !tr.year) tr.year = hit.year;
        if (hit.albumArtist && !tr.albumArtist) tr.albumArtist = hit.albumArtist;
        if (Number.isFinite(Number(hit.bitrate)) && Number(hit.bitrate) > 0 && !(Number(tr.bitrate) > 0)) {
          tr.bitrate = Number(hit.bitrate);
        }
        for (const k of [
          'rgTrackGain', 'rgTrackPeak', 'rgAlbumGain', 'rgAlbumPeak',
          'lufs', 'truePeak', 'drScore', 'bpm', 'musicalKey', 'camelot',
          'spectralStatus', 'spectralCutoffKhz', 'playCount', 'lastPlayedAt'
        ]) {
          if (hit[k] !== undefined && hit[k] !== null && hit[k] !== '' && (tr[k] === undefined || tr[k] === null || tr[k] === '')) {
            tr[k] = hit[k];
          }
        }
      }
      return tracks;
    };
    ipcMain.handle('lib:resolve-tracks', async (_e, filePaths) => {
      if (!Array.isArray(filePaths) || !filePaths.length) return [];
      const tracks = await this.buildLocalTracksFromPaths(filePaths);
      return enrichTracksFromIndex(tracks);
    });
    ipcMain.handle('lib:load-m3u-playlist', async (_e, m3uPath) => {
      const paths = parseM3uPaths(m3uPath);
      if (!paths.length) return [];
      const tracks = await this.buildLocalTracksFromPaths(paths);
      return enrichTracksFromIndex(tracks);
    });
    ipcMain.handle('lib:save-smart-playlist', (_e, rule) => this.saveSmartPlaylist(rule));
    ipcMain.handle('lib:delete-smart-playlist', (_e, id) => this.deleteSmartPlaylist(id));
    ipcMain.handle('lib:list-saved-streams', () => this.db.listSavedStreams());
    ipcMain.handle('lib:save-stream', (_e, entry) => {
      const saved = this.db.saveStream(entry);
      const snap = this.getSnapshot();
      this._broadcast('lib:updated', snap);
      return { ok: Boolean(saved), stream: saved, snapshot: snap };
    });
    ipcMain.handle('lib:delete-saved-stream', (_e, idOrUrl) => {
      const ok = this.db.deleteSavedStream(idOrUrl);
      const snap = this.getSnapshot();
      this._broadcast('lib:updated', snap);
      return { ok, snapshot: snap };
    });
    ipcMain.handle('lib:record-stream-play', (_e, idOrUrl) => {
      const ok = this.db.recordStreamPlay(idOrUrl);
      return { ok };
    });
    ipcMain.handle('lib:save-progress', (_e, payload) => {
      const saved = this.db.saveProgress(payload);
      return { ok: Boolean(saved), progress: saved };
    });
    ipcMain.handle('lib:get-progress', (_e, mediaKey) => this.db.getProgress(mediaKey));
    ipcMain.handle('lib:list-continue', (_e, limit) => this.db.listContinueItems(limit));
    ipcMain.handle('lib:clear-progress', (_e, mediaKey) => {
      const ok = this.db.clearProgress(mediaKey);
      const snap = this.getSnapshot();
      this._broadcast('lib:updated', snap);
      return { ok, snapshot: snap };
    });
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
    ipcMain.handle('lib:calc-replaygain', (_e, opts) => this.calculateReplayGain(opts || {}));
    ipcMain.handle('lib:inspect-spectrum', async (_e, filePath) => inspectTrackSpectrum(filePath));
    ipcMain.handle('lib:analyze-dr', async (_e, opts) => this.analyzeDynamicRange(opts || {}));
    ipcMain.handle('lib:analyze-audiophile', async (_e, payload) => this.analyzeAudiophileMetrics(payload?.path, payload || {}));
    ipcMain.handle('lib:analyze-bpm-key', async (_e, opts) => this.analyzeBpmKey(opts || {}));
    ipcMain.handle('lib:analyze-batch', async (_e, opts) => this.analyzeBatch(opts || {}));
    ipcMain.handle('lib:get-hw-profile', (_e, profile) => getHardwareProfile(profile || 'auto', this.getGpuStatus?.()));
    ipcMain.handle('lib:cancel-batch-analysis', () => this.cancelBatchAnalysis());
    ipcMain.handle('lib:analyze-single-missing', async (_e, payload) => this.analyzeSingleIfMissing(payload?.path, payload || {}));
    ipcMain.handle('lib:cancel-replaygain', () => this.cancelReplayGain());
    // --- Auto-Organize / Batch Rename Files ---
    const sanitizeSegment = (val, fallback = 'Unknown') => sanitizePathSegment(val, fallback);

    const getTrackRecordByPath = (p) => {
      const store = this.index?.tracks || this.data?.tracks || this.tracks;
      if (!store || !p) return null;
      if (store instanceof Map) {
        if (store.has(p)) return store.get(p);
        if (process.platform === 'win32') {
          const k = normalizePathKey(p);
          for (const [sp, sv] of store.entries()) {
            if (sp && normalizePathKey(sp) === k) return sv;
          }
        }
        return null;
      }
      if (Array.isArray(store)) {
        const exact = store.find((t) => t && t.path === p);
        if (exact) return exact;
        if (process.platform === 'win32') {
          const k = normalizePathKey(p);
          return store.find((t) => t && t.path && normalizePathKey(t.path) === k) || null;
        }
        return null;
      }
      if (typeof store === 'object') {
        if (store[p]) return store[p];
        if (process.platform === 'win32') {
          const k = normalizePathKey(p);
          const hitKey = Object.keys(store).find((sp) => normalizePathKey(sp) === k);
          if (hitKey) return store[hitKey];
        }
        return null;
      }
      return null;
    };

    const renameWithRetry = async (fromPath, toPath) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          fs.renameSync(fromPath, toPath);
          return;
        } catch (err) {
          const code = err && err.code;
          if (attempt < 2 && (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES')) {
            await new Promise((r) => setTimeout(r, 60 * (attempt + 1)));
            continue;
          }
          throw err;
        }
      }
    };

    const getDefaultOrganizeBase = (filePaths) => {
      const dirs = this.index?.watchDirs || this.data?.watchDirs || this.watchDirs || [];
      if (Array.isArray(dirs) && dirs.length && dirs[0]) return dirs[0];
      return filePaths.length ? path.dirname(filePaths[0]) : app.getPath('music');
    };

    const buildOrganizePlan = (filePaths, pattern, baseDir) => {
      const root = (baseDir && typeof baseDir === 'string' && baseDir.trim())
        ? baseDir.trim()
        : getDefaultOrganizeBase(filePaths);
      const tpl = String(pattern || '{artist}/{album}/{track} - {title}').trim();
      const seenTargets = new Set();
      const items = [];

      for (const src of filePaths) {
        if (!src || !fs.existsSync(src)) continue;
        const rec = getTrackRecordByPath(src) || {};
        const ext = path.extname(src);
        const baseName = path.basename(src, ext);
        const rawTrackNum = Number(rec.trackNumber || rec.track || 0);
        const trackStr = rawTrackNum > 0 ? String(rawTrackNum).padStart(2, '0') : '00';
        const tokens = {
          artist: sanitizeSegment(rec.artist, 'Unknown Artist'),
          album: sanitizeSegment(rec.album, 'Unknown Album'),
          title: sanitizeSegment(rec.title || baseName, baseName),
          track: trackStr,
          year: sanitizeSegment(rec.year || '', '0000'),
          genre: sanitizeSegment((rec.genre || '').split(/[;,/|]/)[0], 'Unknown')
        };
        const relRendered = tpl
          .split(/[\\/]+/)
          .map((seg) => {
            const replaced = seg.replace(/\{(artist|album|title|track|year|genre)\}/gi, (_, k) => tokens[k.toLowerCase()] || '');
            return sanitizeSegment(replaced, 'Track');
          })
          .filter(Boolean)
          .join(path.sep);
        const dest = path.resolve(root, `${relRendered}${ext}`);
        const changed = path.resolve(src) !== dest;
        const isCaseOnlyRename = changed && (process.platform === 'darwin' || process.platform === 'win32')
          && path.resolve(src).toLowerCase() === dest.toLowerCase();
        const conflict = changed && (seenTargets.has(dest.toLowerCase()) || (!isCaseOnlyRename && fs.existsSync(dest)));
        seenTargets.add(dest.toLowerCase());
        items.push({ from: src, to: dest, changed, conflict, isCaseOnlyRename });
      }
      return { ok: true, baseDir: root, items };
    };

    ipcMain.handle('lib:preview-organize', (_e, { paths, pattern, baseDir }) => {
      if (!Array.isArray(paths) || !paths.length) return { ok: false, items: [] };
      return buildOrganizePlan(paths, pattern, baseDir);
    });

    ipcMain.handle('lib:organize-files', async (_e, { paths, pattern, baseDir }) => {
      if (!Array.isArray(paths) || !paths.length) return { ok: false, moved: [], skipped: 0, errors: [] };
      const plan = buildOrganizePlan(paths, pattern, baseDir);
      const moved = [];
      const errors = [];
      let skipped = 0;

      for (const item of plan.items) {
        if (!item.changed || item.conflict) {
          skipped += 1;
          continue;
        }
        try {
          fs.mkdirSync(path.dirname(item.to), { recursive: true });
          this.releaseLocalFileHandles(item.from);
          if (item.isCaseOnlyRename) {
            const tmpPath = `${item.to}.omnideck-case-${process.pid}-${Date.now()}`;
            await renameWithRetry(item.from, tmpPath);
            await renameWithRetry(tmpPath, item.to);
          } else {
            try {
              await renameWithRetry(item.from, item.to);
            } catch (err) {
              if (err && err.code === 'EXDEV') {
                fs.copyFileSync(item.from, item.to);
                fs.unlinkSync(item.from);
              } else {
                throw err;
              }
            }
          }
          moved.push({ from: item.from, to: item.to });
        } catch (err) {
          errors.push({ from: item.from, error: String(err?.message || err) });
        }
      }

      if (moved.length && typeof this.scanAll === 'function') {
        try { await this.scanAll(); } catch { /* ignore */ }
      }
      return { ok: true, moved, skipped, errors };
    });

    // --- MusicBrainz & Cover Art Archive Auto-Tagger ---
    const MB_HEADERS = {
      'User-Agent': 'BandcampPersistentHybridPlayer/3.4.0 (https://github.com/ArchKaine/BandCamp-Persistent-Hybrid-Player)',
      'Accept': 'application/json'
    };

    ipcMain.handle('lib:mb-search', async (_e, { artist, album, title }) => {
      try {
        const parts = [];
        if (album) parts.push(`release:"${String(album).replace(/"/g, '')}"`);
        if (artist) parts.push(`artist:"${String(artist).replace(/"/g, '')}"`);
        if (!parts.length && title) parts.push(`"${String(title).replace(/"/g, '')}"`);
        if (!parts.length) return { ok: false, error: 'Provide an artist or album name to search.' };

        const q = encodeURIComponent(parts.join(' AND '));
        const url = `https://musicbrainz.org/ws/2/release/?query=${q}&fmt=json&limit=8`;
        const resp = await fetch(url, { headers: MB_HEADERS });
        if (!resp.ok) return { ok: false, error: `MusicBrainz HTTP ${resp.status}` };
        const json = await resp.json();
        const releases = (json.releases || []).map((r) => ({
          id: r.id,
          title: r.title || '',
          artist: (r['artist-credit'] || []).map((a) => `${a.name || a.artist?.name || ''}${a.joinphrase || ''}`).join('').trim(),
          date: r.date || '',
          year: (r.date || '').slice(0, 4),
          country: r.country || '',
          trackCount: r['track-count'] || 0,
          score: r.score || 0,
          coverUrl: `https://coverartarchive.org/release/${r.id}/front-250`
        }));
        return { ok: true, releases };
      } catch (err) {
        return { ok: false, error: String(err?.message || err) };
      }
    });

    ipcMain.handle('lib:mb-release-details', async (_e, releaseId) => {
      if (!releaseId) return { ok: false, error: 'Missing release ID' };
      try {
        const url = `https://musicbrainz.org/ws/2/release/${encodeURIComponent(releaseId)}?inc=recordings+artist-credits+genres+tags&fmt=json`;
        const resp = await fetch(url, { headers: MB_HEADERS });
        if (!resp.ok) return { ok: false, error: `MusicBrainz HTTP ${resp.status}` };
        const r = await resp.json();
        const artist = (r['artist-credit'] || []).map((a) => `${a.name || a.artist?.name || ''}${a.joinphrase || ''}`).join('').trim();
        const genreList = (r.genres && r.genres.length ? r.genres : (r.tags || []))
          .sort((a, b) => (b.count || 0) - (a.count || 0))
          .slice(0, 3)
          .map((g) => g.name)
          .filter(Boolean);
        const tracks = [];
        let runningNum = 1;
        for (const medium of (r.media || [])) {
          for (const tr of (medium.tracks || [])) {
            tracks.push({
              number: Number(tr.position || runningNum),
              title: tr.title || tr.recording?.title || '',
              lengthMs: tr.length || tr.recording?.length || 0
            });
            runningNum += 1;
          }
        }
        return {
          ok: true,
          release: {
            id: r.id,
            album: r.title || '',
            artist,
            year: (r.date || '').slice(0, 4),
            genre: genreList.join(', '),
            coverUrl: `https://coverartarchive.org/release/${r.id}/front-500`,
            tracks
          }
        };
      } catch (err) {
        return { ok: false, error: String(err?.message || err) };
      }
    });

    ipcMain.handle('lib:mb-download-cover', async (_e, releaseId) => {
      if (!releaseId) return { ok: false, error: 'Missing release ID' };
      try {
        const os = require('node:os');
        const url = `https://coverartarchive.org/release/${encodeURIComponent(releaseId)}/front-500`;
        const resp = await fetch(url, { headers: MB_HEADERS, redirect: 'follow' });
        if (!resp.ok) return { ok: false, error: `No cover art found (HTTP ${resp.status})` };
        const ct = resp.headers.get('content-type') || 'image/jpeg';
        const ext = ct.includes('png') ? '.png' : (ct.includes('webp') ? '.webp' : '.jpg');
        const buf = Buffer.from(await resp.arrayBuffer());
        const outPath = path.join(os.tmpdir(), `bch-mb-cover-${releaseId}${ext}`);
        fs.writeFileSync(outPath, buf);
        return { ok: true, filePath: outPath };
      } catch (err) {
        return { ok: false, error: String(err?.message || err) };
      }
    });
    // --- Local-Only Browser Lookup ("Owned Locally" Badges) & Downloads Unzipper ---
    const normMeta = (s) => String(s || '')
      .toLowerCase()
      .replace(/\([^)]*(deluxe|remaster|bonus|edition|lp|ep|single)[^)]*\)/gi, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

    const getAllTracksList = () => {
      const store = this.index?.tracks || this.data?.tracks || this.tracks;
      if (!store) return [];
      if (store instanceof Map) return Array.from(store.values());
      if (Array.isArray(store)) return store;
      if (typeof store === 'object') return Object.values(store);
      return [];
    };

    ipcMain.handle('lib:lookup-local-albums', (_e, items) => {
      if (!Array.isArray(items) || !items.length) return {};
      const all = getAllTracksList();
      const byExact = new Map();
      const byAlbumOnly = new Map();

      for (const tr of all) {
        if (!tr || !tr.path) continue;
        const a = normMeta(tr.artist);
        const b = normMeta(tr.album);
        if (!b) continue;
        const exactKey = `${a}||${b}`;
        if (!byExact.has(exactKey)) byExact.set(exactKey, []);
        byExact.get(exactKey).push(tr);
        if (!byAlbumOnly.has(b)) byAlbumOnly.set(b, []);
        byAlbumOnly.get(b).push(tr);
      }

      const summarize = (list) => {
        const sorted = [...list].sort((x, y) => (Number(x.trackNumber || 0) - Number(y.trackNumber || 0)) || String(x.path).localeCompare(String(y.path)));
        const codecs = [...new Set(sorted.map((t) => String(t.codec || path.extname(t.path).slice(1)).toUpperCase()).filter(Boolean))];
        const preferred = codecs.find((c) => ['FLAC', 'WAV', 'ALAC', 'AIFF'].includes(c)) || codecs[0] || 'LOCAL';
        return { codec: preferred, count: sorted.length, paths: sorted.map((t) => t.path) };
      };

      const out = {};
      for (const it of items) {
        if (!it || !it.key) continue;
        const na = normMeta(it.artist);
        const nb = normMeta(it.album);
        if (!nb) continue;
        let match = byExact.get(`${na}||${nb}`);
        if (!match && !na) {
          const albMatches = byAlbumOnly.get(nb);
          if (albMatches && albMatches.length) match = albMatches;
        }
        if (match && match.length) out[it.key] = summarize(match);
      }
      return out;
    });

    ipcMain.handle('lib:inspect-zip', async (_e, zipPath) => {
      return inspectAudioZip(zipPath);
    });

    ipcMain.handle('lib:unzip-to-music', async (_e, { zipPath, targetDir } = {}) => {
      if (!zipPath || !fs.existsSync(zipPath)) return { ok: false, error: 'Archive not found.' };
      const dirs = this.index?.watchDirs || this.data?.watchDirs || this.watchDirs || [];
      const baseDir = (targetDir && fs.existsSync(targetDir))
        ? targetDir
        : ((Array.isArray(dirs) && dirs[0]) ? dirs[0] : app.getPath('music'));
      const folderName = sanitizePathSegment(path.basename(zipPath, path.extname(zipPath)), 'Extracted Album');
      const destDir = path.join(baseDir, folderName);

      const res = extractAudioZip(zipPath, destDir);
      if (res.ok && typeof this.scanAll === 'function') {
        try { await this.scanAll(); } catch { /* ignore */ }
      }
      return res;
    });

    ipcMain.handle('lib:pick-cover-image', async () => {
      const res = await dialog.showOpenDialog(this.getDialogParent(), {
        title: 'Select Cover Art Image',
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
      });
      if (res.canceled || !res.filePaths.length) return null;
      return res.filePaths[0];
    });

    ipcMain.handle('lib:pick-output-dir', async () => {
      const res = await dialog.showOpenDialog(this.getDialogParent(), {
        title: 'Select Output Folder for Transcoded Files',
        properties: ['openDirectory', 'createDirectory']
      });
      if (res.canceled || !res.filePaths.length) return null;
      return res.filePaths[0];
    });

    ipcMain.handle('lib:cancel-transcode', () => {
      this._transcodeCancelled = true;
      if (this._transcodeProc) {
        try { this._transcodeProc.kill('SIGTERM'); } catch {}
      }
      return { ok: true };
    });

    ipcMain.handle('lib:transcode-files', async (_e, opts = {}) => {
      const { spawn } = require('child_process');
      const fs = require('fs');
      const path = require('path');
      const { BrowserWindow } = require('electron');

      const paths = Array.isArray(opts.paths) ? opts.paths.filter(Boolean) : [];
      const outDir = opts.outDir || '';
      const preset = opts.preset || 'opus-160';
      const preserveStructure = opts.preserveStructure !== false;

      if (!paths.length) return { ok: false, error: 'No input files selected.' };
      if (!outDir) return { ok: false, error: 'No output folder selected.' };

      const PRESETS = {
        'opus-160': { ext: '.opus', args: ['-map', '0:a:0', '-vn', '-c:a', 'libopus', '-b:a', '160k', '-vbr', 'on', '-map_metadata', '0'] },
        'opus-128': { ext: '.opus', args: ['-map', '0:a:0', '-vn', '-c:a', 'libopus', '-b:a', '128k', '-vbr', 'on', '-map_metadata', '0'] },
        'mp3-v0':   { ext: '.mp3',  args: ['-map', '0:a:0', '-map', '0:v:0?', '-c:a', 'libmp3lame', '-q:a', '0', '-c:v', 'copy', '-id3v2_version', '3', '-map_metadata', '0'] },
        'mp3-320':  { ext: '.mp3',  args: ['-map', '0:a:0', '-map', '0:v:0?', '-c:a', 'libmp3lame', '-b:a', '320k', '-c:v', 'copy', '-id3v2_version', '3', '-map_metadata', '0'] },
        'aac-256':  { ext: '.m4a',  args: ['-map', '0:a:0', '-map', '0:v:0?', '-c:a', 'aac', '-b:a', '256k', '-c:v', 'copy', '-disposition:v:0', 'attached_pic', '-map_metadata', '0'] },
        'flac':     { ext: '.flac', args: ['-map', '0:a:0', '-map', '0:v:0?', '-c:a', 'flac', '-c:v', 'copy', '-map_metadata', '0'] }
      };
      const cfg = PRESETS[preset] || PRESETS['opus-160'];

      const sanitize = (s) => sanitizePathSegment(s, 'Unknown');

      const sendProg = (payload) => {
        for (const w of BrowserWindow.getAllWindows()) {
          if (!w.isDestroyed()) w.webContents.send('lib:transcode-progress', payload);
        }
      };

      const { lookup } = this._getTrackStore();

      this._transcodeCancelled = false;
      let done = 0;
      let okCount = 0;
      const errors = [];
      const total = paths.length;

      sendProg({ done: 0, total, current: '', ok: 0, errors: 0, cancelled: false });

      for (const inPath of paths) {
        if (this._transcodeCancelled) break;
        const base = path.basename(inPath, path.extname(inPath));
        const meta = lookup(inPath);
        let targetDir = outDir;
        if (preserveStructure) {
          if (meta && (meta.artist || meta.album)) {
            targetDir = path.join(outDir, sanitize(meta.artist || 'Unknown Artist'), sanitize(meta.album || 'Unknown Album'));
          } else {
            targetDir = path.join(outDir, sanitize(path.basename(path.dirname(inPath))));
          }
        }
        try { fs.mkdirSync(targetDir, { recursive: true }); } catch {}

        let outPath = path.join(targetDir, `${base}${cfg.ext}`);
        const resolvedOut = path.resolve(outPath);
        const resolvedIn = path.resolve(inPath);
        const isSamePath = (process.platform === 'win32' || process.platform === 'darwin')
          ? resolvedOut.toLowerCase() === resolvedIn.toLowerCase()
          : resolvedOut === resolvedIn;
        if (isSamePath) {
          outPath = path.join(targetDir, `${base} (converted)${cfg.ext}`);
        }

        sendProg({ done, total, current: path.basename(inPath), ok: okCount, errors: errors.length, cancelled: false });

        const res = await new Promise((resolve) => {
          let errTail = '';
          const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', inPath, ...cfg.args, outPath];
          const ffmpegBin = resolveFfmpegCommand();
          const proc = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
          this._transcodeProc = proc;
          proc.stderr.on('data', (d) => { errTail = (errTail + d.toString()).slice(-600); });
          proc.on('error', (err) => {
            this._transcodeProc = null;
            resolve({ ok: false, error: err.message || 'Failed to spawn ffmpeg' });
          });
          proc.on('close', (code) => {
            this._transcodeProc = null;
            if (this._transcodeCancelled) resolve({ ok: false, cancelled: true });
            else if (code === 0) resolve({ ok: true });
            else resolve({ ok: false, error: errTail.trim() || `ffmpeg exited with code ${code}` });
          });
        });

        if (res.cancelled) break;
        if (res.ok) okCount++;
        else errors.push({ path: inPath, error: res.error });
        done++;
        sendProg({ done, total, current: path.basename(inPath), ok: okCount, errors: errors.length, cancelled: false });
      }

      const cancelled = Boolean(this._transcodeCancelled);
      sendProg({ done, total, current: '', ok: okCount, errors: errors.length, cancelled, finished: true });
      return { ok: errors.length === 0 && !cancelled, done, total, okCount, errors, cancelled, outDir };
    });
  }
}

module.exports = {
  LibraryManager,
  walkLibraryFiles,
  parseWindowsLibraryMsUrls,
  decodeXmlBuffer,
  resolveFfmpegCommand,
  isPathInsideDir,
  sanitizePathSegment,
  parseM3uPaths,
  analyzeTrackSpectrumHeadless,
  getHardwareProfile,
  shouldUseRecursiveWatch
};
