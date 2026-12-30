'use strict';

const { parentPort } = require('node:worker_threads');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function findWinGetFfmpegBinaries(localAppData) {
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

function resolveWorkerFfmpeg(preferred) {
  if (typeof preferred === 'string' && preferred.trim()) return preferred.trim();
  if (process.platform === 'darwin') {
    for (const candidate of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/local/bin/ffmpeg']) {
      if (fs.existsSync(candidate)) return candidate;
    }
  } else if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const programFiles = process.env.ProgramFiles || process.env.PROGRAMFILES || 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || '';
    const programData = process.env.ProgramData || 'C:\\ProgramData';
    const userHome = process.env.USERPROFILE || os.homedir();
    const candidates = [
      ...(localAppData ? [path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe')] : []),
      'C:\\ffmpeg\\bin\\ffmpeg.exe',
      path.join(programFiles, 'ffmpeg', 'bin', 'ffmpeg.exe'),
      ...(programFilesX86 ? [path.join(programFilesX86, 'ffmpeg', 'bin', 'ffmpeg.exe')] : []),
      path.join(userHome, 'scoop', 'shims', 'ffmpeg.exe'),
      path.join(programData, 'chocolatey', 'bin', 'ffmpeg.exe'),
      ...findWinGetFfmpegBinaries(localAppData)
    ];
    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) return candidate;
    }
  }
  return 'ffmpeg';
}

function analyzeFile(filePath, ffmpegBin) {
  return new Promise((resolve) => {
    const args = [
      '-hide_banner',
      '-nostats',
      '-threads', '1',
      '-i', filePath,
      '-af', 'ebur128=peak=true,astats=metadata=0:reset=0',
      '-f', 'null',
      '-'
    ];
    const proc = spawn(resolveWorkerFfmpeg(ffmpegBin), args, { windowsHide: true });

    // Lower OS priority so ffmpeg never competes with Electron UI or Web Audio
    try {
      if (proc.pid) os.setPriority(proc.pid, 15);
    } catch {}

    let stderr = '';
    proc.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    proc.on('error', (err) => {
      resolve({ ok: false, error: `ffmpeg error: ${err?.message || err}` });
    });
    proc.on('close', (code) => {
      if (code !== 0 && !stderr.includes('Integrated loudness:')) {
        resolve({ ok: false, error: `ffmpeg exited with code ${code}` });
        return;
      }

      const grabLast = (re) => {
        let m, last = null;
        while ((m = re.exec(stderr)) !== null) last = m[1];
        const n = last !== null ? Number(last) : NaN;
        return Number.isFinite(n) ? n : null;
      };

      const lufs = grabLast(/Integrated loudness:[\s\S]*?I:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS/g);
      const lra = grabLast(/Loudness range:[\s\S]*?LRA:\s*([-+]?\d+(?:\.\d+)?)\s*LU/g);
      const truePeak = grabLast(/True peak:[\s\S]*?Peak:\s*([-+]?\d+(?:\.\d+)?)\s*dBFS/g);

      const overallIdx = stderr.lastIndexOf('Overall');
      const astatsTail = overallIdx >= 0 ? stderr.slice(overallIdx) : stderr;
      const grabTail = (re) => {
        const m = astatsTail.match(re);
        const n = m ? Number(m[1]) : NaN;
        return Number.isFinite(n) ? n : null;
      };

      const dcOffset = grabTail(/DC offset:\s*([-+]?\d+(?:\.\d+)?)/i);
      const peakDb = grabTail(/Peak level dB:\s*([-+]?\d+(?:\.\d+)?)/i);
      const rmsDb = grabTail(/RMS level dB:\s*([-+]?\d+(?:\.\d+)?)/i);
      const noiseFloorDb = grabTail(/Noise floor dB:\s*([-+]?\d+(?:\.\d+)?)/i);
      let crestFactor = null;
      if (peakDb !== null && rmsDb !== null) {
        crestFactor = Math.round((peakDb - rmsDb) * 100) / 100;
      }

      resolve({
        ok: true,
        metrics: {
          lufs,
          truePeak,
          lra,
          crestFactor,
          rmsDb,
          dcOffset: dcOffset !== null ? Math.round(dcOffset * 100000) / 100000 : null,
          noiseFloorDb
        }
      });
    });
  });
}

// Process jobs sequentially inside the worker thread so CPU stays flat
let queue = Promise.resolve();
parentPort.on('message', (msg) => {
  if (!msg || !msg.id) return;
  queue = queue.then(async () => {
    const res = await analyzeFile(msg.filePath, msg.ffmpegBin);
    parentPort.postMessage({ id: msg.id, ...res });
  });
});
