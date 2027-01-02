const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');

const SAMPLE_RATE = 48000;
const SWEEP_SEC = 2.2;
const F_START = 40;
const F_END = 16000;

function runCmd(cmd, args, timeoutMs = 4000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function nextPow2(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wlenR = Math.cos(ang);
    const wlenI = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wR = 1, wI = 0;
      for (let j = 0; j < half; j++) {
        const uR = re[i + j], uI = im[i + j];
        const vR = re[i + j + half] * wR - im[i + j + half] * wI;
        const vI = re[i + j + half] * wI + im[i + j + half] * wR;
        re[i + j] = uR + vR;
        im[i + j] = uI + vI;
        re[i + j + half] = uR - vR;
        im[i + j + half] = uI - vI;
        const nextR = wR * wlenR - wI * wlenI;
        wI = wR * wlenI + wI * wlenR;
        wR = nextR;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

function generateLogSweep() {
  const nSweep = Math.round(SAMPLE_RATE * SWEEP_SEC);
  const padPre = Math.round(SAMPLE_RATE * 0.25);
  const padPost = Math.round(SAMPLE_RATE * 0.35);
  const total = padPre + nSweep + padPost;
  const sweep = new Float32Array(nSweep);
  const invSweep = new Float32Array(nSweep);

  const T = SWEEP_SEC;
  const K = (2 * Math.PI * F_START * T) / Math.log(F_END / F_START);
  const L = T / Math.log(F_END / F_START);
  const fade = Math.round(SAMPLE_RATE * 0.03);

  for (let i = 0; i < nSweep; i++) {
    const t = i / SAMPLE_RATE;
    let env = 1;
    if (i < fade) env = 0.5 * (1 - Math.cos((Math.PI * i) / fade));
    else if (i > nSweep - fade) env = 0.5 * (1 - Math.cos((Math.PI * (nSweep - 1 - i)) / fade));
    const val = Math.sin(K * (Math.exp(t / L) - 1)) * 0.42 * env;
    sweep[i] = val;
    // Amplitude-weighted time-reversed inverse filter
    const decay = Math.exp(-t / L);
    invSweep[nSweep - 1 - i] = val * decay;
  }

  const pcm = new Float32Array(total);
  pcm.set(sweep, padPre);
  return { pcm, invSweep, padPre, nSweep };
}

function writeMonoWav16(filePath, samples) {
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

async function listMicSources() {
  if (process.platform !== 'linux') return [];
  const res = await runCmd('pactl', ['list', 'sources']);
  if (!res.ok) return [];
  const list = [];
  let cur = null;
  for (const raw of res.stdout.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('Source #')) {
      if (cur) list.push(cur);
      cur = { name: '', description: '' };
    } else if (cur) {
      if (line.startsWith('Name:')) cur.name = line.slice(5).trim();
      else if (line.startsWith('Description:')) cur.description = line.slice(12).trim();
    }
  }
  if (cur) list.push(cur);
  return list
    .filter((s) => s.name && !s.name.endsWith('.monitor'))
    .map((s) => ({ name: s.name, description: s.description || s.name }));
}

function recordAndPlaySweep(wavPath, sinkName, micSource, durationMs) {
  return new Promise((resolve) => {
    const chunks = [];
    const rec = spawn('parec', [
      '--format=float32le',
      `--rate=${SAMPLE_RATE}`,
      '--channels=1',
      '--latency-msec=20',
      '-d', micSource
    ], { stdio: ['ignore', 'pipe', 'ignore'] });

    rec.stdout.on('data', (c) => chunks.push(c));

    // Slight pre-roll so recording stream is locked before playback starts
    const playTimer = setTimeout(() => {
      const play = spawn('pw-play', ['--target', sinkName, wavPath], { stdio: 'ignore' });
      play.on('exit', () => {
        setTimeout(() => {
          try { rec.kill('SIGTERM'); } catch { /* ignore */ }
        }, 250);
      });
    }, 180);

    const guardTimer = setTimeout(() => {
      try { rec.kill('SIGTERM'); } catch { /* ignore */ }
    }, durationMs + 1800);

    rec.on('exit', () => {
      clearTimeout(playTimer);
      clearTimeout(guardTimer);
      const raw = Buffer.concat(chunks);
      const count = Math.floor(raw.length / 4);
      const out = new Float32Array(count);
      for (let i = 0; i < count; i++) out[i] = raw.readFloatLE(i * 4);
      resolve(out);
    });
  });
}

function analyzeCapture(recorded, invSweep, padPre) {
  if (!recorded || recorded.length < SAMPLE_RATE) {
    return { ok: false, error: 'Recording too short or silent.' };
  }
  const nFft = nextPow2(recorded.length + invSweep.length);
  const reA = new Float64Array(nFft);
  const imA = new Float64Array(nFft);
  const reB = new Float64Array(nFft);
  const imB = new Float64Array(nFft);

  for (let i = 0; i < recorded.length; i++) reA[i] = recorded[i];
  for (let i = 0; i < invSweep.length; i++) reB[i] = invSweep[i];

  fft(reA, imA, false);
  fft(reB, imB, false);
  for (let i = 0; i < nFft; i++) {
    const r = reA[i] * reB[i] - imA[i] * imB[i];
    const m = reA[i] * imB[i] + imA[i] * reB[i];
    reA[i] = r;
    imA[i] = m;
  }
  fft(reA, imA, true);

  // Locate peak impulse in valid correlation window
  let peakIdx = 0;
  let peakVal = 0;
  const searchLo = Math.max(0, invSweep.length - 1);
  const searchHi = Math.min(nFft - 1, invSweep.length + recorded.length);
  for (let i = searchLo; i < searchHi; i++) {
    const v = Math.abs(reA[i]);
    if (v > peakVal) { peakVal = v; peakIdx = i; }
  }
  if (peakVal < 1e-4) {
    return { ok: false, error: 'Mic did not detect sweep (check volume / mic mute).' };
  }

  const arrivalSamples = peakIdx - (invSweep.length - 1) - padPre;
  const arrivalMs = (arrivalSamples / SAMPLE_RATE) * 1000;

  // Window 4096 samples around impulse for room frequency response
  const irN = 4096;
  const irRe = new Float64Array(irN);
  const irIm = new Float64Array(irN);
  const start = Math.max(0, peakIdx - 64);
  for (let i = 0; i < irN && start + i < nFft; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (irN - 1)));
    irRe[i] = reA[start + i] * w;
  }
  fft(irRe, irIm, false);

  // Compute 1/6-octave smoothed magnitude curve (40 Hz .. 12 kHz)
  const pts = [];
  const steps = 42;
  for (let s = 0; s < steps; s++) {
    const f = 40 * Math.pow(12000 / 40, s / (steps - 1));
    const fLo = f / Math.pow(2, 1 / 12);
    const fHi = f * Math.pow(2, 1 / 12);
    const kLo = Math.max(1, Math.floor((fLo * irN) / SAMPLE_RATE));
    const kHi = Math.min(irN / 2 - 1, Math.ceil((fHi * irN) / SAMPLE_RATE));
    let sumP = 0, cnt = 0;
    for (let k = kLo; k <= kHi; k++) {
      sumP += irRe[k] * irRe[k] + irIm[k] * irIm[k];
      cnt++;
    }
    const db = 10 * Math.log10(Math.max(1e-12, sumP / Math.max(1, cnt)));
    pts.push({ f: Math.round(f), db });
  }

  // Normalize curve to median dB in 250 Hz - 4 kHz reference band
  const refVals = pts.filter((p) => p.f >= 250 && p.f <= 4000).map((p) => p.db).sort((a, b) => a - b);
  const refDb = refVals.length ? refVals[Math.floor(refVals.length / 2)] : 0;
  for (const p of pts) p.db = Number(Math.max(-18, Math.min(18, p.db - refDb)).toFixed(1));

  // Detect strongest room-mode boom peak in 45 Hz - 380 Hz
  let boom = null;
  for (const p of pts) {
    if (p.f >= 45 && p.f <= 380 && p.db >= 3.5) {
      if (!boom || p.db > boom.db) boom = p;
    }
  }
  const suggestedPeakCut = boom
    ? { freq: boom.f, gain: Number(Math.max(-10, -boom.db * 0.75).toFixed(1)), q: 2.2 }
    : null;

  return { ok: true, arrivalMs: Number(arrivalMs.toFixed(2)), suggestedPeakCut, curve: pts };
}

async function runRoomCalibration({ speakers, micSource, onProgress }) {
  if (process.platform !== 'linux') return { ok: false, error: 'Calibration is Linux-only.' };
  const active = (speakers || []).filter((s) => s.enabled && s.sink);
  if (!active.length) return { ok: false, error: 'No enabled speakers to calibrate.' };
  if (!micSource) return { ok: false, error: 'Select a microphone input first.' };

  const { pcm, invSweep, padPre } = generateLogSweep();
  const wavPath = path.join(os.tmpdir(), `omnideck-sweep-${process.pid}.wav`);
  writeMonoWav16(wavPath, pcm);

  const results = [];
  try {
    for (let i = 0; i < active.length; i++) {
      const spk = active[i];
      if (typeof onProgress === 'function') {
        onProgress(`Sweeping ${spk.label} (${i + 1}/${active.length})…`);
      }
      const rec = await recordAndPlaySweep(wavPath, spk.sink, micSource, Math.round((pcm.length / SAMPLE_RATE) * 1000));
      const analysis = analyzeCapture(rec, invSweep, padPre);
      results.push({
        sink: spk.sink,
        label: spk.label,
        ...analysis
      });
      await new Promise((r) => setTimeout(r, 300));
    }
  } finally {
    try { fs.unlinkSync(wavPath); } catch { /* ignore */ }
  }

  const valid = results.filter((r) => r.ok && Number.isFinite(r.arrivalMs));
  if (!valid.length) {
    return { ok: false, error: results[0]?.error || 'Calibration sweep failed.', results };
  }

  // Farthest speaker (largest arrivalMs) gets 0 ms delay; closer speakers delayed to match
  const maxArrival = Math.max(...valid.map((r) => r.arrivalMs));
  for (const r of results) {
    if (r.ok && Number.isFinite(r.arrivalMs)) {
      const delta = Math.max(0, Math.min(45, maxArrival - r.arrivalMs));
      r.suggestedDelayMs = Number((Math.round(delta * 2) / 2).toFixed(1));
    } else {
      r.suggestedDelayMs = 0;
    }
  }

  return { ok: true, results };
}

module.exports = { listMicSources, runRoomCalibration };
