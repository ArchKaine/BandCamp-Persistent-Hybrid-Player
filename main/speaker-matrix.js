const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const { listMicSources, runRoomCalibration } = require('./speaker-calibration');

const MATRIX_SINK_NAME = 'omnideck_speaker_matrix';
const MATRIX_SINK_DESC = 'OmniDeck_Speaker_Matrix';
const AUTOSTART_FILE = path.join(os.homedir(), '.config', 'autostart', 'omnideck-speaker-matrix.desktop');

const LIM_PLUGIN = 'tap_limiter';
const LIM_LABEL = 'tap_limiter';
const LIM_IN = 'Input';
const LIM_OUT = 'Output';
const LIM_CTRL = 'Limit Level [dB]';
const HAS_TAP_LIMITER = ['/usr/lib/ladspa/tap_limiter.so', '/usr/lib64/ladspa/tap_limiter.so'].some((p) => fs.existsSync(p));

const DEFAULT_CLASSES = [
  { id: 'speakers', name: 'Room Speakers', autoSwitchOnConnect: false, lockA2dp: false },
  { id: 'bt_headphones', name: 'BT Headphones', autoSwitchOnConnect: true, lockA2dp: true },
  { id: 'wired_headphones', name: 'Wired Headphones', autoSwitchOnConnect: false, lockA2dp: false },
  { id: 'nearfield', name: 'Nearfield / Comms', autoSwitchOnConnect: false, lockA2dp: false }
];

const BAND_ROLES = ['full', 'sub', 'lowmid', 'mid', 'high'];
const ORDERED_BANDS = ['sub', 'lowmid', 'mid', 'high'];

function runCmd(cmd, args, timeoutMs = 4000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? (err.code ?? 1) : 0, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function clamp(v, lo, hi, fallback = lo) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
}

function sanitizeOrder(v) {
  const n = Number(v);
  return (n === 12 || n === 24 || n === 48) ? n : 24;
}

function guessClassId(sinkName, description) {
  const s = `${sinkName || ''} ${description || ''}`.toLowerCase();
  if (/bluez_output|bluez_sink|bluetooth/.test(s)) return 'bt_headphones';
  if (/headphone|headset|earphone|dac/.test(s)) return 'wired_headphones';
  return 'speakers';
}

function sanitizeClassId(raw, fallback = 'custom') {
  const clean = String(raw || '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);
  return clean || fallback;
}

function sanitizeClasses(list) {
  const src = Array.isArray(list) && list.length ? list : DEFAULT_CLASSES;
  const seen = new Set();
  const out = [];
  src.forEach((c, i) => {
    const name = String(c?.name || '').trim().slice(0, 36);
    if (!name) return;
    let id = sanitizeClassId(c?.id || name, `class_${i}`);
    while (seen.has(id)) id = `${id}_${i}`;
    seen.add(id);
    out.push({ id, name, autoSwitchOnConnect: Boolean(c?.autoSwitchOnConnect), lockA2dp: Boolean(c?.lockA2dp) });
  });
  return out.length ? out : DEFAULT_CLASSES.map((c) => ({ ...c }));
}

function sanitizeBandRole(raw) {
  return BAND_ROLES.includes(raw) ? raw : 'full';
}

function sanitizeXoverLink(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawFreqs = Array.isArray(src.freqs) ? src.freqs : [100, 800, 3200];
  const f0 = clamp(rawFreqs[0], 35, 1200, 100);
  const f1 = clamp(rawFreqs[1], Math.max(f0 + 40, 120), 6000, Math.max(f0 + 100, 800));
  const f2 = clamp(rawFreqs[2], Math.max(f1 + 100, 500), 16000, Math.max(f1 + 400, 3200));
  return {
    enabled: Boolean(src.enabled),
    order: sanitizeOrder(src.order ?? 24),
    monoSub: Boolean(src.monoSub),
    freqs: [Math.round(f0), Math.round(f1), Math.round(f2)]
  };
}

function applyLinkedCrossovers(speakers, xoverLink) {
  if (!xoverLink?.enabled || !Array.isArray(speakers)) return speakers;
  const activeBands = ORDERED_BANDS.filter((r) => speakers.some((s) => s.enabled && s.bandRole === r));
  if (activeBands.length < 2) return speakers;
  const ord = sanitizeOrder(xoverLink.order);
  const freqs = xoverLink.freqs || [100, 800, 3200];
  return speakers.map((spk) => {
    const bIdx = activeBands.indexOf(spk.bandRole);
    if (bIdx === -1) return spk;
    const next = { ...spk, xoverOrder: ord };
    if (bIdx === 0) {
      next.lpfHz = freqs[0];
      if (xoverLink.monoSub) next.width = 0;
    } else if (bIdx === activeBands.length - 1) {
      next.hpfHz = freqs[bIdx - 1];
      next.lpfHz = 20000;
    } else {
      next.hpfHz = freqs[bIdx - 1];
      next.lpfHz = freqs[bIdx];
    }
    return next;
  });
}

const DEFAULT_SPEAKER = (idx, sink, label) => ({
  id: `spk_${idx}`,
  sink,
  label: label || `Speaker ${String.fromCharCode(65 + idx)}`,
  classId: guessClassId(sink, label),
  bandRole: 'full',
  enabled: true,
  trimDb: 0,
  mute: false,
  solo: false,
  phaseInvert: false,
  bypassEq: false,
  delayMs: 0,
  xoverOrder: 24,
  width: 100,
  irEnabled: false,
  irPath: '',
  limiterEnabled: false,
  limiterCeilingDb: -1.0,
  hpfHz: 20,
  lpfHz: 20000,
  lowFreq: 100,
  lowGain: 0,
  lowQ: 0.707,
  midFreq: 1000,
  midGain: 0,
  midQ: 1.0,
  highFreq: 6000,
  highGain: 0,
  highQ: 0.707
});

function sanitizeSpeaker(raw, idx = 0) {
  const base = DEFAULT_SPEAKER(idx, String(raw?.sink || ''), String(raw?.label || ''));
  return {
    id: String(raw?.id || base.id),
    sink: String(raw?.sink || '').trim(),
    label: String(raw?.label || base.label).trim().slice(0, 48),
    classId: sanitizeClassId(raw?.classId || guessClassId(raw?.sink, raw?.label), 'speakers'),
    bandRole: sanitizeBandRole(raw?.bandRole),
    enabled: raw?.enabled !== false,
    trimDb: clamp(raw?.trimDb, -24, 6, 0),
    mute: Boolean(raw?.mute),
    solo: Boolean(raw?.solo),
    phaseInvert: Boolean(raw?.phaseInvert),
    bypassEq: Boolean(raw?.bypassEq),
    delayMs: clamp(raw?.delayMs, 0, 50, 0),
    xoverOrder: sanitizeOrder(raw?.xoverOrder),
    width: clamp(raw?.width, 0, 200, 100),
    irEnabled: Boolean(raw?.irEnabled),
    irPath: String(raw?.irPath || '').trim(),
    limiterEnabled: Boolean(raw?.limiterEnabled),
    limiterCeilingDb: clamp(raw?.limiterCeilingDb, -12, 0, -1.0),
    hpfHz: clamp(raw?.hpfHz, 20, 1000, 20),
    lpfHz: clamp(raw?.lpfHz, 120, 20000, 20000),
    lowFreq: clamp(raw?.lowFreq, 30, 500, 100),
    lowGain: clamp(raw?.lowGain, -15, 15, 0),
    lowQ: clamp(raw?.lowQ, 0.3, 4.0, 0.707),
    midFreq: clamp(raw?.midFreq, 180, 6000, 1000),
    midGain: clamp(raw?.midGain, -15, 15, 0),
    midQ: clamp(raw?.midQ, 0.3, 6.0, 1.0),
    highFreq: clamp(raw?.highFreq, 2000, 16000, 6000),
    highGain: clamp(raw?.highGain, -15, 15, 0),
    highQ: clamp(raw?.highQ, 0.3, 4.0, 0.707)
  };
}

function friendlySinkName(sinkName, description) {
  if (description && description.trim() && description !== sinkName) return description.trim().slice(0, 40);
  const s = String(sinkName || '');
  if (s.includes('iec958')) return 'Optical / SPDIF Out';
  if (s.includes('hdmi')) return 'HDMI Audio Out';
  const usbMatch = s.match(/usb-([^-]+)_([^_-]+)/i);
  if (usbMatch) return `${usbMatch[1]} ${usbMatch[2]}`.replace(/_/g, ' ');
  return s.replace(/^alsa_output\./, '').slice(0, 36);
}

function xoverStages(freq, order, isHpf, bypassed) {
  const offFreq = isHpf ? 1.0 : 23900.0;
  if (bypassed || (isHpf && freq <= 21) || (!isHpf && freq >= 19900)) {
    return [{ f: offFreq, q: 0.7071 }, { f: offFreq, q: 0.7071 }, { f: offFreq, q: 0.7071 }, { f: offFreq, q: 0.7071 }];
  }
  if (order === 12) return [{ f: freq, q: 0.7071 }, { f: offFreq, q: 0.7071 }, { f: offFreq, q: 0.7071 }, { f: offFreq, q: 0.7071 }];
  if (order === 24) return [{ f: freq, q: 0.7071 }, { f: freq, q: 0.7071 }, { f: offFreq, q: 0.7071 }, { f: offFreq, q: 0.7071 }];
  return [{ f: freq, q: 0.5412 }, { f: freq, q: 1.3066 }, { f: freq, q: 0.5412 }, { f: freq, q: 1.3066 }];
}

function fftRadix2(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wlenR = Math.cos(ang), wlenI = Math.sin(ang), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wR = 1, wI = 0;
      for (let j = 0; j < half; j++) {
        const uR = re[i + j], uI = im[i + j];
        const vR = re[i + j + half] * wR - im[i + j + half] * wI;
        const vI = re[i + j + half] * wI + im[i + j + half] * wR;
        re[i + j] = uR + vR; im[i + j] = uI + vI;
        re[i + j + half] = uR - vR; im[i + j + half] = uI - vI;
        const nextR = wR * wlenR - wI * wlenI;
        wI = wR * wlenI + wI * wlenR; wR = nextR;
      }
    }
  }
}

const FFT_N = 512;
const HANN_WIN = new Float32Array(FFT_N);
for (let i = 0; i < FFT_N; i++) HANN_WIN[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_N - 1)));
const RTA_BINS = 36;
const RTA_EDGES = [];
for (let b = 0; b <= RTA_BINS; b++) {
  const f = 25 * Math.pow(18000 / 25, b / RTA_BINS);
  RTA_EDGES.push(Math.max(1, Math.min(FFT_N / 2 - 1, Math.round((f * FFT_N) / 48000))));
}

class SpeakerMatrixManager {
  constructor({ configDir, onEvent }) {
    this.configDir = configDir;
    this.workDir = path.join(configDir, 'speaker-matrix');
    this.stateFile = path.join(this.workDir, 'state.json');
    this.confFile = path.join(this.workDir, 'matrix.conf');
    this.pidFile = path.join(this.workDir, 'filter-chain.pid');
    this.scriptFile = path.join(this.workDir, 'start-matrix.sh');
    this.onEvent = typeof onEvent === 'function' ? onEvent : () => {};

    this.state = {
      balance: 0,
      loudnessEnabled: false,
      activeClassId: 'speakers',
      deviceClasses: DEFAULT_CLASSES.map((c) => ({ ...c })),
      classMasters: {},
      systemClassSends: { speakers: { enabled: true, gainDb: 0 } },
      xoverLink: sanitizeXoverLink({}),
      wasRunning: false,
      uiPrefs: { rtaEnabled: true, filterByActiveClass: false, selectedIdx: 0, dockOpen: true, dockTab: 'mix', dockWidth: 380 },
      speakers: [],
      presets: {}
    };
    this._nodeIdCache = new Map();
    this._pushTimers = new Map();
    this._meterProc = null;
    this._meterActive = false;
    this._loudnessTimer = null;
    this._lastVolPct = 100;

    this._ensureDir();
    this._loadState();
  }

  _ensureDir() {
    try { fs.mkdirSync(this.workDir, { recursive: true }); } catch { /* ignore */ }
  }

  _loadState() {
    try {
      if (fs.existsSync(this.stateFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          this.state.balance = clamp(parsed.balance, -1, 1, 0);
          this.state.loudnessEnabled = Boolean(parsed.loudnessEnabled);
          this.state.deviceClasses = sanitizeClasses(parsed.deviceClasses);
          const validIds = new Set(this.state.deviceClasses.map((c) => c.id));
          this.state.activeClassId = validIds.has(parsed.activeClassId) ? parsed.activeClassId : this.state.deviceClasses[0].id;
          if (parsed.classMasters && typeof parsed.classMasters === 'object') this.state.classMasters = parsed.classMasters;
          if (parsed.systemClassSends && typeof parsed.systemClassSends === 'object') {
            this.state.systemClassSends = parsed.systemClassSends;
          } else {
            this.state.systemClassSends = { [this.state.activeClassId]: { enabled: true, gainDb: 0 } };
          }
          this.state.xoverLink = sanitizeXoverLink(parsed.xoverLink);
          this.state.wasRunning = Boolean(parsed.wasRunning);
          if (parsed.uiPrefs && typeof parsed.uiPrefs === 'object') {
            this.state.uiPrefs = { ...this.state.uiPrefs, ...parsed.uiPrefs };
          }
          if (Array.isArray(parsed.speakers)) {
            this.state.speakers = parsed.speakers.map((s, i) => sanitizeSpeaker(s, i)).filter((s) => s.sink);
          }
          if (parsed.presets && typeof parsed.presets === 'object') this.state.presets = parsed.presets;
        }
      }
    } catch { /* ignore */ }
  }

  _saveState() {
    try {
      this._ensureDir();
      fs.writeFileSync(this.stateFile, JSON.stringify(this.state, null, 2) + '\n', 'utf8');
    } catch (err) {
      console.warn('[SpeakerMatrix] Failed to save state:', err?.message || err);
    }
  }

  async detectHardwareSinks() {
    if (process.platform !== 'linux') return [];
    const res = await runCmd('pactl', ['list', 'sinks']);
    if (!res.ok) return [];
    const sinks = [];
    let current = null;
    for (const rawLine of res.stdout.split('\n')) {
      const line = rawLine.trim();
      if (line.startsWith('Sink #')) {
        if (current) sinks.push(current);
        current = { name: '', description: '', state: '' };
      } else if (current) {
        if (line.startsWith('State:')) current.state = line.slice(6).trim();
        else if (line.startsWith('Name:')) current.name = line.slice(5).trim();
        else if (line.startsWith('Description:')) current.description = line.slice(12).trim();
      }
    }
    if (current) sinks.push(current);
    return sinks
      .filter((s) => s.name && /^(alsa_output|bluez_sink|bluez_output)/.test(s.name))
      .filter((s) => !s.name.startsWith('omnideck_spk_') && !s.name.startsWith('omnideck_class_') && s.name !== MATRIX_SINK_NAME && s.name !== 'combined_audio')
      .map((s) => ({ name: s.name, description: friendlySinkName(s.name, s.description), state: s.state }));
  }

  async _syncSpeakersWithHardware() {
    const hw = await this.detectHardwareSinks();
    const byName = new Map(this.state.speakers.map((s) => [s.sink, s]));
    const validClasses = new Set(this.state.deviceClasses.map((c) => c.id));
    const fallbackClass = this.state.deviceClasses[0]?.id || 'speakers';
    const merged = [];
    hw.forEach((h, idx) => {
      const existing = byName.get(h.name);
      if (existing) {
        const cls = validClasses.has(existing.classId) ? existing.classId : fallbackClass;
        merged.push(sanitizeSpeaker({ ...existing, classId: cls, label: existing.label || h.description }, idx));
      } else {
        const spk = DEFAULT_SPEAKER(idx, h.name, h.description);
        if (!validClasses.has(spk.classId)) spk.classId = fallbackClass;
        merged.push(spk);
      }
    });
    if (merged.length > 0) {
      this.state.speakers = merged;
      this._saveState();
    }
    return hw;
  }

  async _isMatrixRunning() {
    if (process.platform !== 'linux') return false;
    const res = await runCmd('pactl', ['list', 'short', 'sinks']);
    return res.ok && res.stdout.split('\n').some((l) => l.includes(`\t${MATRIX_SINK_NAME}\t`));
  }

  _getClassMaster(classId) {
    const m = this.state.classMasters?.[classId];
    return { trimDb: clamp(m?.trimDb, -24, 6, 0), delayMs: clamp(m?.delayMs, 0, 300, 0), mute: Boolean(m?.mute) };
  }

  _getSystemSend(classId) {
    const s = this.state.systemClassSends?.[classId];
    if (!s) return { enabled: classId === this.state.activeClassId, gainDb: 0 };
    return { enabled: Boolean(s.enabled), gainDb: clamp(s.gainDb, -24, 6, 0) };
  }

  _computeEffectiveGain(spk, idx, anySolo) {
    const cm = this._getClassMaster(spk.classId);
    if (!spk.enabled || spk.mute || cm.mute || (anySolo && !spk.solo)) return 0;
    let balDb = 0;
    const bal = clamp(this.state.balance, -1, 1, 0);
    if (idx === 0 && bal > 0) balDb = -bal * 18;
    else if (idx === 1 && bal < 0) balDb = bal * 18;
    const sysSend = this._getSystemSend(spk.classId);
    const sendDb = sysSend.enabled ? sysSend.gainDb : 0;
    const totalDb = clamp(spk.trimDb + balDb + cm.trimDb + sendDb, -48, 6, 0);
    const lin = Math.pow(10, totalDb / 20);
    return spk.phaseInvert ? -lin : lin;
  }

  _computeEffectiveDelaySec(spk) {
    const cm = this._getClassMaster(spk.classId);
    return Number((clamp(spk.delayMs + cm.delayMs, 0, 480, 0) / 1000).toFixed(5));
  }

  _computeWidthGains(spk, gain) {
    const w = clamp(spk.width, 0, 200, 100) / 100;
    return { same: gain * ((1 + w) / 2), cross: gain * ((1 - w) / 2) };
  }

  _computeLoudnessBoosts() {
    if (!this.state.loudnessEnabled) return { bass: 0, high: 0 };
    const atten = Math.max(0, (100 - clamp(this._lastVolPct, 5, 100, 100)) / 100);
    return { bass: Number((atten * 7.5).toFixed(2)), high: Number((atten * 3.2).toFixed(2)) };
  }

  _buildPipewireConf() {
    const active = this.state.speakers.filter((s) => s.enabled && s.sink);
    const anySolo = active.some((s) => s.solo);
    const loud = this._computeLoudnessBoosts();

    const modules = active.map((spk, idx) => {
      const vName = `omnideck_spk_${idx}`;
      const gain = this._computeEffectiveGain(spk, idx, anySolo);
      const wg = this._computeWidthGains(spk, gain);
      const hpfSt = xoverStages(spk.hpfHz, spk.xoverOrder, true, spk.bypassEq);
      const lpfSt = xoverStages(spk.lpfHz, spk.xoverOrder, false, spk.bypassEq);
      const lowG = clamp((spk.bypassEq ? 0 : spk.lowGain) + loud.bass, -15, 15, 0);
      const midG = spk.bypassEq ? 0 : spk.midGain;
      const highG = clamp((spk.bypassEq ? 0 : spk.highGain) + loud.high, -15, 15, 0);
      const delayS = this._computeEffectiveDelaySec(spk);
      const desc = `OmniDeck Matrix — ${spk.label}`.replace(/"/g, "'");
      const useIr = Boolean(spk.irEnabled && spk.irPath && fs.existsSync(spk.irPath));
      const safeIrPath = String(spk.irPath || '').replace(/\\/g, '/').replace(/"/g, '');
      const useLim = Boolean(spk.limiterEnabled && HAS_TAP_LIMITER);

      const makeChannelNodes = (ch) => {
        const g1 = ch === 'l' ? wg.same : wg.cross;
        const g2 = ch === 'l' ? wg.cross : wg.same;
        return `
          { type = builtin name = hpf1_${ch} label = bq_highpass  control = { "Freq" = ${hpfSt[0].f.toFixed(1)} "Q" = ${hpfSt[0].q} "Gain" = 0.0 } }
          { type = builtin name = hpf2_${ch} label = bq_highpass  control = { "Freq" = ${hpfSt[1].f.toFixed(1)} "Q" = ${hpfSt[1].q} "Gain" = 0.0 } }
          { type = builtin name = hpf3_${ch} label = bq_highpass  control = { "Freq" = ${hpfSt[2].f.toFixed(1)} "Q" = ${hpfSt[2].q} "Gain" = 0.0 } }
          { type = builtin name = hpf4_${ch} label = bq_highpass  control = { "Freq" = ${hpfSt[3].f.toFixed(1)} "Q" = ${hpfSt[3].q} "Gain" = 0.0 } }
          { type = builtin name = lpf1_${ch} label = bq_lowpass   control = { "Freq" = ${lpfSt[0].f.toFixed(1)} "Q" = ${lpfSt[0].q} "Gain" = 0.0 } }
          { type = builtin name = lpf2_${ch} label = bq_lowpass   control = { "Freq" = ${lpfSt[1].f.toFixed(1)} "Q" = ${lpfSt[1].q} "Gain" = 0.0 } }
          { type = builtin name = lpf3_${ch} label = bq_lowpass   control = { "Freq" = ${lpfSt[2].f.toFixed(1)} "Q" = ${lpfSt[2].q} "Gain" = 0.0 } }
          { type = builtin name = lpf4_${ch} label = bq_lowpass   control = { "Freq" = ${lpfSt[3].f.toFixed(1)} "Q" = ${lpfSt[3].q} "Gain" = 0.0 } }
          { type = builtin name = low_${ch}  label = bq_lowshelf  control = { "Freq" = ${spk.lowFreq.toFixed(1)} "Q" = ${spk.lowQ.toFixed(3)} "Gain" = ${lowG.toFixed(2)} } }
          { type = builtin name = mid_${ch}  label = bq_peaking   control = { "Freq" = ${spk.midFreq.toFixed(1)} "Q" = ${spk.midQ.toFixed(3)} "Gain" = ${midG.toFixed(2)} } }
          { type = builtin name = high_${ch} label = bq_highshelf control = { "Freq" = ${spk.highFreq.toFixed(1)} "Q" = ${spk.highQ.toFixed(3)} "Gain" = ${highG.toFixed(2)} } }
          { type = builtin name = dly_${ch}  label = delay        config = { "Max Delay (s)" = 0.5 } control = { "Delay (s)" = ${delayS} } }${useIr ? `
          { type = builtin name = conv_${ch} label = convolver    config = { filename = "${safeIrPath}" channel = ${ch === 'l' ? 0 : 1} } }` : ''}
          { type = builtin name = trim_${ch} label = mixer        control = { "Gain 1" = ${g1.toFixed(5)} "Gain 2" = ${g2.toFixed(5)} } }${useLim ? `
          { type = ladspa  name = lim_${ch}  plugin = "${LIM_PLUGIN}" label = "${LIM_LABEL}" control = { "${LIM_CTRL}" = ${spk.limiterCeilingDb.toFixed(2)} } }` : ''}`;
      };

      const makeChannelLinks = (ch) => `
          { output = "hpf1_${ch}:Out" input = "hpf2_${ch}:In" }
          { output = "hpf2_${ch}:Out" input = "hpf3_${ch}:In" }
          { output = "hpf3_${ch}:Out" input = "hpf4_${ch}:In" }
          { output = "hpf4_${ch}:Out" input = "lpf1_${ch}:In" }
          { output = "lpf1_${ch}:Out" input = "lpf2_${ch}:In" }
          { output = "lpf2_${ch}:Out" input = "lpf3_${ch}:In" }
          { output = "lpf3_${ch}:Out" input = "lpf4_${ch}:In" }
          { output = "lpf4_${ch}:Out" input = "low_${ch}:In" }
          { output = "low_${ch}:Out"  input = "mid_${ch}:In" }
          { output = "mid_${ch}:Out"  input = "high_${ch}:In" }
          { output = "high_${ch}:Out" input = "dly_${ch}:In" }${useIr ? `
          { output = "dly_${ch}:Out"  input = "conv_${ch}:In" }` : ''}${useLim ? `
          { output = "trim_${ch}:Out" input = "lim_${ch}:${LIM_IN}" }` : ''}`;

      const preTrim = useIr ? 'conv' : 'dly';
      const outPort = useLim ? `lim_l:${LIM_OUT}` : 'trim_l:Out';
      const outPortR = useLim ? `lim_r:${LIM_OUT}` : 'trim_r:Out';

      return `  {
    name = libpipewire-module-filter-chain
    args = {
      node.description = "${desc}"
      media.name = "${desc}"
      filter.graph = {
        nodes = [${makeChannelNodes('l')}${makeChannelNodes('r')}
        ]
        links = [${makeChannelLinks('l')}${makeChannelLinks('r')}
          { output = "${preTrim}_l:Out" input = "trim_l:In 1" }
          { output = "${preTrim}_r:Out" input = "trim_l:In 2" }
          { output = "${preTrim}_l:Out" input = "trim_r:In 1" }
          { output = "${preTrim}_r:Out" input = "trim_r:In 2" }
        ]
        inputs  = [ "hpf1_l:In" "hpf1_r:In" ]
        outputs = [ "${outPort}" "${outPortR}" ]
      }
      audio.channels = 2
      audio.position = [ FL FR ]
      capture.props = { node.name = "${vName}" media.class = Audio/Sink }
      playback.props = { node.name = "${vName}_out" node.passive = true target.object = "${spk.sink}" }
    }
  }`;
    });

    return `# Auto-generated by OmniDeck Studio Speaker Matrix
context.properties = { core.daemon = false core.name = omnideck-speaker-matrix }
context.spa-libs = { audio.convert.* = audioconvert/libspa-audioconvert support.* = support/libspa-support }
context.modules = [
  { name = libpipewire-module-rt args = { nice.level = -11 } flags = [ ifexists nofail ] }
  { name = libpipewire-module-protocol-native }
  { name = libpipewire-module-client-node }
  { name = libpipewire-module-adapter }
${modules.join('\n')}
]
`;
  }

  _writeStandaloneScript() {
    const active = this.state.speakers.filter((s) => s.enabled && s.sink);
    const slaves = active.map((_, i) => `omnideck_spk_${i}`).join(',');
    const script = `#!/bin/bash
set -e
CONF="${this.confFile}"
PIDFILE="${this.pidFile}"
SLAVES="${slaves}"
if [[ "$1" == "--stop" ]]; then
  pactl unload-module module-combine-sink >/dev/null 2>&1 || true
  if [[ -f "$PIDFILE" ]]; then kill "$(cat "$PIDFILE")" >/dev/null 2>&1 || true; rm -f "$PIDFILE"; fi
  exit 0
fi
pactl unload-module module-combine-sink >/dev/null 2>&1 || true
if [[ -f "$PIDFILE" ]]; then kill "$(cat "$PIDFILE")" >/dev/null 2>&1 || true; rm -f "$PIDFILE"; fi
[[ -z "$SLAVES" ]] && exit 1
nohup pipewire -c "$CONF" >/dev/null 2>&1 &
echo $! > "$PIDFILE"
for _ in $(seq 1 20); do pactl list short sinks | grep -q "omnideck_spk_0" && break; sleep 0.15; done
pactl load-module module-combine-sink sink_name=${MATRIX_SINK_NAME} sink_properties=device.description="${MATRIX_SINK_DESC}" slaves="$SLAVES" >/dev/null
pactl set-default-sink ${MATRIX_SINK_NAME} >/dev/null 2>&1 || true
`;
    fs.writeFileSync(this.scriptFile, script, { encoding: 'utf8', mode: 0o755 });
  }

  async _refreshNodeIdCache() {
    this._nodeIdCache.clear();
    if (process.platform !== 'linux') return;
    const res = await runCmd('pw-dump', [], 5000);
    if (!res.ok) return;
    try {
      for (const o of JSON.parse(res.stdout)) {
        const name = o?.info?.props?.['node.name'];
        if (typeof name === 'string' && /^omnideck_spk_\d+$/.test(name) && Number.isFinite(o.id)) {
          this._nodeIdCache.set(name, o.id);
        }
      }
    } catch { /* ignore */ }
  }

  async _pushSpeakerProps(idx) {
    const active = this.state.speakers.filter((s) => s.enabled && s.sink);
    const spk = active[idx];
    if (!spk) return;
    const vName = `omnideck_spk_${idx}`;
    let nodeId = this._nodeIdCache.get(vName);
    if (!nodeId) { await this._refreshNodeIdCache(); nodeId = this._nodeIdCache.get(vName); }
    if (!nodeId) return;

    const anySolo = active.some((s) => s.solo);
    const gain = this._computeEffectiveGain(spk, idx, anySolo);
    const wg = this._computeWidthGains(spk, gain);
    const hpfSt = xoverStages(spk.hpfHz, spk.xoverOrder, true, spk.bypassEq);
    const lpfSt = xoverStages(spk.lpfHz, spk.xoverOrder, false, spk.bypassEq);
    const loud = this._computeLoudnessBoosts();
    const lowG = clamp((spk.bypassEq ? 0 : spk.lowGain) + loud.bass, -15, 15, 0);
    const midG = spk.bypassEq ? 0 : spk.midGain;
    const highG = clamp((spk.bypassEq ? 0 : spk.highGain) + loud.high, -15, 15, 0);
    const delayS = this._computeEffectiveDelaySec(spk);

    const params = [];
    for (const ch of ['l', 'r']) {
      const g1 = ch === 'l' ? wg.same : wg.cross;
      const g2 = ch === 'l' ? wg.cross : wg.same;
      for (let s = 0; s < 4; s++) {
        params.push(`"hpf${s + 1}_${ch}:Freq" ${hpfSt[s].f.toFixed(1)}`, `"hpf${s + 1}_${ch}:Q" ${hpfSt[s].q}`, `"lpf${s + 1}_${ch}:Freq" ${lpfSt[s].f.toFixed(1)}`, `"lpf${s + 1}_${ch}:Q" ${lpfSt[s].q}`);
      }
      params.push(
        `"low_${ch}:Freq" ${spk.lowFreq.toFixed(1)}`, `"low_${ch}:Q" ${spk.lowQ.toFixed(3)}`, `"low_${ch}:Gain" ${lowG.toFixed(2)}`,
        `"mid_${ch}:Freq" ${spk.midFreq.toFixed(1)}`, `"mid_${ch}:Q" ${spk.midQ.toFixed(3)}`, `"mid_${ch}:Gain" ${midG.toFixed(2)}`,
        `"high_${ch}:Freq" ${spk.highFreq.toFixed(1)}`, `"high_${ch}:Q" ${spk.highQ.toFixed(3)}`, `"high_${ch}:Gain" ${highG.toFixed(2)}`,
        `"dly_${ch}:Delay (s)" ${delayS}`, `"trim_${ch}:Gain 1" ${g1.toFixed(5)}`, `"trim_${ch}:Gain 2" ${g2.toFixed(5)}`
      );
      if (spk.limiterEnabled && HAS_TAP_LIMITER) params.push(`"lim_${ch}:${LIM_CTRL}" ${spk.limiterCeilingDb.toFixed(2)}`);
    }
    await runCmd('pw-cli', ['set-param', String(nodeId), 'Props', `{ params = [ ${params.join(' ')} ] }`], 2000);
  }

  _schedulePush(idx) {
    if (this._pushTimers.has(idx)) clearTimeout(this._pushTimers.get(idx));
    this._pushTimers.set(idx, setTimeout(() => { this._pushTimers.delete(idx); this._pushSpeakerProps(idx).catch(() => {}); }, 35));
  }

  _syncLoudnessPoller() {
    if (this._loudnessTimer) { clearInterval(this._loudnessTimer); this._loudnessTimer = null; }
    if (!this.state.loudnessEnabled || process.platform !== 'linux') return;
    const poll = async () => {
      const res = await runCmd('pactl', ['get-sink-volume', MATRIX_SINK_NAME], 1500);
      if (!res.ok) return;
      const m = res.stdout.match(/(\d+)%/);
      if (!m) return;
      const pct = clamp(Number(m[1]), 0, 150, 100);
      if (Math.abs(pct - this._lastVolPct) >= 2) {
        this._lastVolPct = pct;
        this.state.speakers.filter((s) => s.enabled && s.sink).forEach((_, idx) => this._schedulePush(idx));
      }
    };
    poll().catch(() => {});
    this._loudnessTimer = setInterval(() => poll().catch(() => {}), 1200);
  }

  setMetering(enabled) {
    if (process.platform !== 'linux') return { ok: false };
    const want = Boolean(enabled);
    if (want === this._meterActive) return { ok: true };
    this._meterActive = want;
    if (!want) { this._stopMeterProc(); return { ok: true }; }
    this._startMeterProc();
    return { ok: true };
  }

  _stopMeterProc() {
    if (this._meterProc) { try { this._meterProc.kill('SIGTERM'); } catch { /* ignore */ } this._meterProc = null; }
  }

  _startMeterProc() {
    this._stopMeterProc();
    const proc = spawn('parec', ['--format=float32le', '--rate=48000', '--channels=2', '--latency-msec=40', '-d', `${MATRIX_SINK_NAME}.monitor`], { stdio: ['ignore', 'pipe', 'ignore'] });
    this._meterProc = proc;
    const ringL = new Float32Array(FFT_N), ringR = new Float32Array(FFT_N), re = new Float32Array(FFT_N), im = new Float32Array(FFT_N);
    let writePos = 0, lastEmit = 0, carry = Buffer.alloc(0);

    proc.stdout.on('data', (chunk) => {
      if (!this._meterActive) return;
      const buf = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      const usable = Math.floor(buf.length / 8) * 8;
      carry = usable < buf.length ? buf.subarray(usable) : Buffer.alloc(0);
      for (let off = 0; off < usable; off += 8) {
        ringL[writePos] = buf.readFloatLE(off);
        ringR[writePos] = buf.readFloatLE(off + 4);
        writePos = (writePos + 1) & (FFT_N - 1);
      }
      const now = Date.now();
      if (now - lastEmit < 48) return;
      lastEmit = now;

      let peakL = 0, peakR = 0, sumLR = 0, sumLL = 0, sumRR = 0;
      for (let i = 0; i < FFT_N; i++) {
        const idx = (writePos + i) & (FFT_N - 1), l = ringL[idx], r = ringR[idx];
        const al = Math.abs(l), ar = Math.abs(r);
        if (al > peakL) peakL = al;
        if (ar > peakR) peakR = ar;
        sumLR += l * r; sumLL += l * l; sumRR += r * r;
        re[i] = 0.5 * (l + r) * HANN_WIN[i]; im[i] = 0;
      }
      fftRadix2(re, im);
      const bins = new Array(RTA_BINS);
      for (let b = 0; b < RTA_BINS; b++) {
        const lo = RTA_EDGES[b], hi = Math.max(lo + 1, RTA_EDGES[b + 1]);
        let maxMag = 0;
        for (let k = lo; k < hi; k++) {
          const mag = Math.hypot(re[k], im[k]) / (FFT_N * 0.25);
          if (mag > maxMag) maxMag = mag;
        }
        const db = 20 * Math.log10(Math.max(1e-5, maxMag));
        bins[b] = Math.max(0, Math.min(1, (db + 66) / 66));
      }
      const denom = Math.sqrt(sumLL * sumRR);
      this.onEvent({
        type: 'meter', bins,
        peakLDb: Number((20 * Math.log10(Math.max(1e-4, peakL))).toFixed(1)),
        peakRDb: Number((20 * Math.log10(Math.max(1e-4, peakR))).toFixed(1)),
        corr: Number((denom > 1e-7 ? Math.max(-1, Math.min(1, sumLR / denom)) : 1).toFixed(2)),
        volumePct: this._lastVolPct, loudnessBoost: this._computeLoudnessBoosts()
      });
    });
    proc.on('exit', () => { if (this._meterProc === proc) this._meterProc = null; });
  }

  _readOdsThemePreset() {
    if (this.state.uiPrefs?.themePreset) return this.state.uiPrefs.themePreset;
    for (const f of [path.join(this.configDir, 'deck-prefs.json'), path.join(this.configDir, 'deck_prefs.json')]) {
      try {
        if (fs.existsSync(f)) {
          const parsed = JSON.parse(fs.readFileSync(f, 'utf8'));
          if (typeof parsed?.themePreset === 'string' && parsed.themePreset.trim()) return parsed.themePreset.trim();
        }
      } catch { /* ignore */ }
    }
    return 'studio-matte';
  }

  async getState() {
    const hw = await this._syncSpeakersWithHardware();
    const running = await this._isMatrixRunning();
    const autostart = fs.existsSync(AUTOSTART_FILE);
    if (running && this.state.loudnessEnabled && !this._loudnessTimer) this._syncLoudnessPoller();
    return {
      supported: process.platform === 'linux',
      limiterAvailable: HAS_TAP_LIMITER,
      running,
      autostart,
      matrixSink: MATRIX_SINK_NAME,
      hardwareSinks: hw,
      balance: this.state.balance,
      loudnessEnabled: this.state.loudnessEnabled,
      activeClassId: this.state.activeClassId,
      deviceClasses: this.state.deviceClasses,
      classMasters: this.state.classMasters,
      systemClassSends: this.state.systemClassSends,
      xoverLink: this.state.xoverLink,
      wasRunning: this.state.wasRunning,
      uiPrefs: this.state.uiPrefs,
      odsThemePreset: this._readOdsThemePreset(),
      bluetoothCards: await this.getBluetoothStatus(),
      volumePct: this._lastVolPct,
      loudnessBoost: this._computeLoudnessBoosts(),
      speakers: this.state.speakers,
      presets: this.state.presets
    };
  }

  async start() {
    if (process.platform !== 'linux') return { ok: false, error: 'PipeWire Speaker Matrix is Linux-only.' };
    await this._syncSpeakersWithHardware();
    const active = this.state.speakers.filter((s) => s.enabled && s.sink);
    if (!active.length) return { ok: false, error: 'No enabled hardware sinks found.' };

    await this.stop({ silent: true });
    this._ensureDir();
    fs.writeFileSync(this.confFile, this._buildPipewireConf(), 'utf8');
    this._writeStandaloneScript();

    const child = spawn('pipewire', ['-c', this.confFile], { detached: true, stdio: 'ignore' });
    child.unref();
    fs.writeFileSync(this.pidFile, String(child.pid), 'utf8');

    let ready = false;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const list = await runCmd('pactl', ['list', 'short', 'sinks']);
      if (list.stdout.includes('omnideck_spk_0')) { ready = true; break; }
    }
    if (!ready) return { ok: false, error: 'Timed out waiting for PipeWire filter-chain nodes.' };

    const byClass = new Map();
    active.forEach((spk, i) => {
      const cid = spk.classId || this.state.deviceClasses[0]?.id || 'speakers';
      if (!byClass.has(cid)) byClass.set(cid, []);
      byClass.get(cid).push(`omnideck_spk_${i}`);
    });
    for (const cls of this.state.deviceClasses) {
      const cSlaves = byClass.get(cls.id);
      if (!cSlaves || !cSlaves.length) continue;
      const safeDesc = `OmniDeck_Class_${cls.name}`.replace(/[^a-zA-Z0-9_-]+/g, '_');
      await runCmd('pactl', ['load-module', 'module-combine-sink', `sink_name=omnideck_class_${cls.id}`, `sink_properties=device.description="${safeDesc}"`, `slaves=${cSlaves.join(',')}`]);
    }

    const enabledSysSlaves = [];
    for (const cls of this.state.deviceClasses) {
      if (this._getSystemSend(cls.id).enabled && byClass.has(cls.id)) enabledSysSlaves.push(...byClass.get(cls.id));
    }
    const activeClassSlaves = byClass.get(this.state.activeClassId);
    const mainSlaves = enabledSysSlaves.length
      ? enabledSysSlaves.join(',')
      : ((activeClassSlaves && activeClassSlaves.length) ? activeClassSlaves.join(',') : active.map((_, i) => `omnideck_spk_${i}`).join(','));

    const mod = await runCmd('pactl', ['load-module', 'module-combine-sink', `sink_name=${MATRIX_SINK_NAME}`, `sink_properties=device.description="${MATRIX_SINK_DESC}"`, `slaves=${mainSlaves}`]);
    if (!mod.ok) return { ok: false, error: mod.stderr.trim() || 'Failed to load module-combine-sink.' };

    await runCmd('pactl', ['set-default-sink', MATRIX_SINK_NAME]);
    const activeClsObj = this.state.deviceClasses.find((c) => c.id === this.state.activeClassId);
    if (activeClsObj?.lockA2dp) await this.lockBluetoothA2dp().catch(() => {});

    await this._refreshNodeIdCache();
    this._syncLoudnessPoller();
    if (this._meterActive) this._startMeterProc();

    this.state.wasRunning = true;
    this._saveState();
    const st = await this.getState();
    this.onEvent({ type: 'state', state: st });
    return { ok: true, state: st };
  }

  async stop(opts = {}) {
    if (process.platform !== 'linux') return { ok: true };
    this._stopMeterProc();
    if (this._loudnessTimer) { clearInterval(this._loudnessTimer); this._loudnessTimer = null; }
    await runCmd('pactl', ['unload-module', 'module-combine-sink']);
    try {
      if (fs.existsSync(this.pidFile)) {
        const pid = Number(fs.readFileSync(this.pidFile, 'utf8').trim());
        if (Number.isFinite(pid) && pid > 1) { try { process.kill(pid, 'SIGTERM'); } catch { /* ignore */ } }
        fs.unlinkSync(this.pidFile);
      }
    } catch { /* ignore */ }
    this._nodeIdCache.clear();
    if (!opts.silent) {
      this.state.wasRunning = false;
      this._saveState();
      const st = await this.getState();
      this.onEvent({ type: 'state', state: st });
      return { ok: true, state: st };
    }
    return { ok: true };
  }

  async updateParams({ balance, loudnessEnabled, speakers }) {
    const prevTopo = this.state.speakers.map((s) => `${s.sink}|${s.classId}|${s.enabled}|${s.irEnabled}|${s.irPath}|${s.limiterEnabled}`).join(';');
    if (typeof balance === 'number') this.state.balance = clamp(balance, -1, 1, 0);
    if (typeof loudnessEnabled === 'boolean') { this.state.loudnessEnabled = loudnessEnabled; this._syncLoudnessPoller(); }
    if (Array.isArray(speakers)) {
      const cleaned = speakers.map((s, i) => sanitizeSpeaker(s, i)).filter((s) => s.sink);
      this.state.speakers = applyLinkedCrossovers(cleaned, this.state.xoverLink);
    }
    const nextTopo = this.state.speakers.map((s) => `${s.sink}|${s.classId}|${s.enabled}|${s.irEnabled}|${s.irPath}|${s.limiterEnabled}`).join(';');
    this._saveState();
    try { fs.writeFileSync(this.confFile, this._buildPipewireConf(), 'utf8'); this._writeStandaloneScript(); } catch { /* ignore */ }

    if (prevTopo !== nextTopo && await this._isMatrixRunning()) {
      await this.start();
      return { ok: true, reloaded: true };
    }
    this.state.speakers.filter((s) => s.enabled && s.sink).forEach((_, idx) => this._schedulePush(idx));
    return { ok: true };
  }

  async setAutostart(enabled) {
    if (process.platform !== 'linux') return { ok: false, error: 'Linux only' };
    try {
      if (enabled) {
        this._ensureDir();
        fs.writeFileSync(this.confFile, this._buildPipewireConf(), 'utf8');
        this._writeStandaloneScript();
        fs.mkdirSync(path.dirname(AUTOSTART_FILE), { recursive: true });
        fs.writeFileSync(AUTOSTART_FILE, `[Desktop Entry]\nType=Application\nExec=bash -c "sleep 5 && ${this.scriptFile}"\nHidden=false\nNoDisplay=false\nX-KDE-autostart-after=panel\nName=OmniDeck Speaker Matrix\nComment=System-wide PipeWire dual-speaker crossover & EQ matrix\n`, 'utf8');
      } else if (fs.existsSync(AUTOSTART_FILE)) {
        fs.unlinkSync(AUTOSTART_FILE);
      }
      return { ok: true, state: await this.getState() };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  async savePreset(name) {
    const clean = String(name || '').trim().slice(0, 48);
    if (!clean) return { ok: false, error: 'Preset name required.' };
    this.state.presets[clean] = { balance: this.state.balance, loudnessEnabled: this.state.loudnessEnabled, speakers: this.state.speakers.map((s) => ({ ...s })) };
    this._saveState();
    return { ok: true, presets: this.state.presets };
  }

  async deletePreset(name) {
    if (this.state.presets[name]) { delete this.state.presets[name]; this._saveState(); }
    return { ok: true, presets: this.state.presets };
  }

  async listMics() { return listMicSources(); }

  async runCalibration(micSource) {
    await this._syncSpeakersWithHardware();
    return runRoomCalibration({ speakers: this.state.speakers, micSource, onProgress: (msg) => this.onEvent({ type: 'cal-progress', message: msg }) });
  }

  async saveClasses(classes) {
    this.state.deviceClasses = sanitizeClasses(classes);
    const validIds = new Set(this.state.deviceClasses.map((c) => c.id));
    const fallback = this.state.deviceClasses[0].id;
    if (!validIds.has(this.state.activeClassId)) this.state.activeClassId = fallback;
    this.state.speakers.forEach((s) => { if (!validIds.has(s.classId)) s.classId = fallback; });
    this._saveState();
    if (await this._isMatrixRunning()) await this.start();
    const st = await this.getState();
    this.onEvent({ type: 'state', state: st });
    return { ok: true, state: st };
  }

  async setActiveClass(classId) {
    const valid = this.state.deviceClasses.find((c) => c.id === classId);
    if (!valid) return { ok: false, error: 'Unknown device class.' };
    this.state.activeClassId = valid.id;
    const nextSys = {};
    this.state.deviceClasses.forEach((c) => { nextSys[c.id] = { enabled: c.id === valid.id, gainDb: this.state.systemClassSends?.[c.id]?.gainDb ?? 0 }; });
    this.state.systemClassSends = nextSys;
    this._saveState();
    if (valid.lockA2dp) await this.lockBluetoothA2dp().catch(() => {});
    if (await this._isMatrixRunning()) await this.start();
    const st = await this.getState();
    this.onEvent({ type: 'state', state: st });
    return { ok: true, state: st };
  }

  async getBluetoothStatus() {
    if (process.platform !== 'linux') return [];
    const res = await runCmd('pactl', ['list', 'cards'], 3000);
    if (!res.ok) return [];
    const cards = [];
    let cur = null, inProfiles = false;
    for (const raw of res.stdout.split('\n')) {
      const line = raw.trim();
      if (line.startsWith('Card #')) {
        if (cur && cur.name.startsWith('bluez_card.')) cards.push(cur);
        cur = { name: '', alias: '', activeProfile: '', profiles: [] };
        inProfiles = false;
      } else if (cur) {
        if (line.startsWith('Name:')) cur.name = line.slice(5).trim();
        else if (line.startsWith('device.description =')) cur.alias = line.split('=')[1].replace(/"/g, '').trim();
        else if (line.startsWith('Profiles:')) inProfiles = true;
        else if (line.startsWith('Active Profile:')) { inProfiles = false; cur.activeProfile = line.slice(15).trim(); }
        else if (line.startsWith('Ports:')) inProfiles = false;
        else if (inProfiles && line.includes(':')) { const p = line.split(':')[0].trim(); if (p) cur.profiles.push(p); }
      }
    }
    if (cur && cur.name.startsWith('bluez_card.')) cards.push(cur);
    return cards;
  }

  async lockBluetoothA2dp() {
    const cards = await this.getBluetoothStatus();
    if (!cards.length) return { ok: false, error: 'No Bluetooth audio devices connected.' };
    const prefOrder = ['a2dp-sink-ldac', 'a2dp-sink-aptx_hd', 'a2dp-sink-aptx', 'a2dp-sink-aac', 'a2dp-sink-sbc_xq', 'a2dp-sink'];
    const applied = [];
    for (const c of cards) {
      let best = prefOrder.find((p) => c.profiles.includes(p)) || c.profiles.find((p) => p.startsWith('a2dp-sink'));
      if (best) { await runCmd('pactl', ['set-card-profile', c.name, best], 3000); applied.push({ card: c.alias || c.name, profile: best }); }
    }
    const st = await this.getState();
    this.onEvent({ type: 'state', state: st });
    return { ok: applied.length > 0, applied, state: st };
  }

  async updateMixMatrix({ classMasters, systemClassSends } = {}) {
    const prevKey = this.state.deviceClasses.map((c) => `${c.id}:${this._getSystemSend(c.id).enabled ? 1 : 0}`).join(',');
    if (classMasters && typeof classMasters === 'object') {
      const nextM = { ...this.state.classMasters };
      for (const [cid, val] of Object.entries(classMasters)) {
        nextM[cid] = { trimDb: clamp(val?.trimDb, -24, 6, 0), delayMs: clamp(val?.delayMs, 0, 300, 0), mute: Boolean(val?.mute) };
      }
      this.state.classMasters = nextM;
    }
    if (systemClassSends && typeof systemClassSends === 'object') {
      const nextS = { ...this.state.systemClassSends };
      for (const [cid, val] of Object.entries(systemClassSends)) {
        nextS[cid] = { enabled: Boolean(val?.enabled), gainDb: clamp(val?.gainDb, -24, 6, 0) };
      }
      this.state.systemClassSends = nextS;
    }
    const nextKey = this.state.deviceClasses.map((c) => `${c.id}:${this._getSystemSend(c.id).enabled ? 1 : 0}`).join(',');
    this._saveState();
    try { fs.writeFileSync(this.confFile, this._buildPipewireConf(), 'utf8'); this._writeStandaloneScript(); } catch { /* ignore */ }
    if (prevKey !== nextKey && await this._isMatrixRunning()) {
      await this.start();
      return { ok: true, reloaded: true, state: await this.getState() };
    }
    this.state.speakers.filter((s) => s.enabled && s.sink).forEach((_, idx) => this._schedulePush(idx));
    return { ok: true, state: await this.getState() };
  }

  async updateXoverLink(patch = {}) {
    this.state.xoverLink = sanitizeXoverLink({ ...this.state.xoverLink, ...patch });
    this.state.speakers = applyLinkedCrossovers(this.state.speakers, this.state.xoverLink);
    this._saveState();
    try { fs.writeFileSync(this.confFile, this._buildPipewireConf(), 'utf8'); this._writeStandaloneScript(); } catch { /* ignore */ }
    this.state.speakers.filter((s) => s.enabled && s.sink).forEach((_, idx) => this._schedulePush(idx));
    const st = await this.getState();
    this.onEvent({ type: 'state', state: st });
    return { ok: true, state: st };
  }

  async saveUiPrefs(patch = {}) {
    if (patch && typeof patch === 'object') {
      this.state.uiPrefs = { ...(this.state.uiPrefs || {}), ...patch };
      this._saveState();
    }
    return { ok: true, uiPrefs: this.state.uiPrefs };
  }

  async restoreIfNeeded() {
    if (process.platform !== 'linux') return;
    if (this.state.wasRunning && !(await this._isMatrixRunning())) await this.start().catch(() => {});
  }
}

module.exports = { SpeakerMatrixManager };
