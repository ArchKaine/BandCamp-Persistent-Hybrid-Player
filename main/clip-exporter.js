'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const CLIP_FORMAT_MAP = {
  wav: { ext: 'wav', kind: 'audio', label: 'WAV (Lossless PCM 48kHz)', codecArgs: ['-vn', '-c:a', 'pcm_s24le'] },
  flac: { ext: 'flac', kind: 'audio', label: 'FLAC (Lossless)', codecArgs: ['-vn', '-c:a', 'flac'] },
  mp3: { ext: 'mp3', kind: 'audio', label: 'MP3 (320 kbps)', codecArgs: ['-vn', '-c:a', 'libmp3lame', '-b:a', '320k'] },
  mp4: { ext: 'mp4', kind: 'video', label: 'MP4 (Stream Copy / Fast)', codecArgs: ['-c', 'copy', '-movflags', '+faststart'] },
  mkv: { ext: 'mkv', kind: 'video', label: 'MKV (Stream Copy)', codecArgs: ['-c', 'copy'] }
};

function sanitizeBaseName(name) {
  return String(name || 'clip')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'clip';
}

function buildFfmpegClipArgs({
  inputPath,
  outputPath,
  startSec = 0,
  endSec = 0,
  format = 'wav',
  reencodeVideo = false
} = {}) {
  const fmtKey = String(format || 'wav').toLowerCase();
  const spec = CLIP_FORMAT_MAP[fmtKey];
  if (!spec) throw new Error(`Unsupported clip format: ${fmtKey}`);
  const s = Number(startSec);
  const e = Number(endSec);
  if (!Number.isFinite(s) || s < 0) throw new Error('Invalid start time.');
  if (!Number.isFinite(e) || e <= s) throw new Error('End time must be greater than start time.');
  if (!inputPath || typeof inputPath !== 'string') throw new Error('Missing input path.');
  if (!outputPath || typeof outputPath !== 'string') throw new Error('Missing output path.');

  const duration = Math.max(0.05, e - s);
  const args = [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-ss', s.toFixed(3),
    '-i', inputPath,
    '-t', duration.toFixed(3),
    '-avoid_negative_ts', 'make_zero'
  ];

  if (spec.kind === 'video' && reencodeVideo) {
    args.push('-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k');
    if (fmtKey === 'mp4') args.push('-movflags', '+faststart');
  } else {
    args.push(...spec.codecArgs);
  }

  args.push(outputPath);
  return args;
}

function exportMediaClip({
  ffmpegBin = 'ffmpeg',
  inputPath,
  outputPath,
  startSec,
  endSec,
  format = 'wav',
  reencodeVideo = false
} = {}) {
  return new Promise((resolve) => {
    if (!inputPath || !fs.existsSync(inputPath)) {
      resolve({ ok: false, error: 'Source file not found on disk (A–B clip export currently supports local files).' });
      return;
    }
    let args;
    try {
      args = buildFfmpegClipArgs({ inputPath, outputPath, startSec, endSec, format, reencodeVideo });
    } catch (err) {
      resolve({ ok: false, error: err?.message || String(err) });
      return;
    }
    try {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    } catch (err) {
      resolve({ ok: false, error: err?.message || String(err) });
      return;
    }

    let stderr = '';
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const child = spawn(ffmpegBin, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true
    });
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < 4000) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      finish({ ok: false, error: err?.message || String(err) });
    });
    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        const sizeBytes = fs.statSync(outputPath).size;
        finish({
          ok: true,
          outputPath,
          format: String(format || 'wav').toLowerCase(),
          durationSec: Number((Number(endSec) - Number(startSec)).toFixed(3)),
          sizeBytes
        });
      } else {
        finish({ ok: false, error: stderr.trim() || `ffmpeg exited with code ${code}` });
      }
    });
  });
}

function createClipExporterManager(deps = {}) {
  const {
    app,
    dialog,
    shell,
    resolveFfmpeg,
    getOwnerWindow
  } = deps;

  function registerIpc(ipcMain) {
    ipcMain.handle('deck:clip-export', async (_event, opts = {}) => {
      try {
        const inputPath = String(opts?.inputPath || '').trim();
        if (!inputPath || !fs.existsSync(inputPath)) {
          return { ok: false, error: 'Source file not found on disk (local files only).' };
        }
        const startSec = Number(opts?.startSec ?? 0);
        const endSec = Number(opts?.endSec ?? 0);
        if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) {
          return { ok: false, error: 'Invalid A–B clip range.' };
        }
        const format = CLIP_FORMAT_MAP[String(opts?.format || '').toLowerCase()]
          ? String(opts.format).toLowerCase()
          : (opts?.isVideo ? 'mp4' : 'wav');
        const spec = CLIP_FORMAT_MAP[format];

        let outputPath = typeof opts?.outputPath === 'string' && opts.outputPath.trim() ? opts.outputPath.trim() : '';
        if (!outputPath) {
          const base = sanitizeBaseName(opts?.title || path.basename(inputPath, path.extname(inputPath)));
          const rangeTag = `${Math.floor(startSec)}s-${Math.ceil(endSec)}s`;
          const defaultDir = app.getPath('music') || app.getPath('downloads') || app.getPath('home');
          const owner = typeof getOwnerWindow === 'function' ? getOwnerWindow() : undefined;
          const res = await dialog.showSaveDialog(owner || undefined, {
            title: `Export A–B Clip (${spec.label})`,
            defaultPath: path.join(defaultDir, `${base} [${rangeTag}].${spec.ext}`),
            filters: [
              { name: spec.label, extensions: [spec.ext] },
              { name: 'WAV (Lossless)', extensions: ['wav'] },
              { name: 'FLAC (Lossless)', extensions: ['flac'] },
              { name: 'MP3 (320k)', extensions: ['mp3'] },
              { name: 'MP4 (Video Copy)', extensions: ['mp4'] },
              { name: 'MKV (Video Copy)', extensions: ['mkv'] }
            ]
          });
          if (res.canceled || !res.filePath) return { ok: false, canceled: true };
          outputPath = res.filePath;
        }

        const outExt = path.extname(outputPath).replace(/^\./, '').toLowerCase();
        const resolvedFormat = CLIP_FORMAT_MAP[outExt] ? outExt : format;
        const ffmpegBin = (typeof resolveFfmpeg === 'function' ? resolveFfmpeg() : null) || 'ffmpeg';
        const result = await exportMediaClip({
          ffmpegBin,
          inputPath,
          outputPath,
          startSec,
          endSec,
          format: resolvedFormat,
          reencodeVideo: Boolean(opts?.reencodeVideo)
        });
        if (result.ok && opts?.reveal !== false && shell?.showItemInFolder) {
          try { shell.showItemInFolder(result.outputPath); } catch {}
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
  CLIP_FORMAT_MAP,
  sanitizeBaseName,
  buildFfmpegClipArgs,
  exportMediaClip,
  createClipExporterManager
};
