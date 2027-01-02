const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');

const MATRIX_SINK = 'omnideck_speaker_matrix';
const BUSES = [
  { id: 'music', name: 'omnideck_bus_music', desc: 'OmniDeck_Bus_Music' },
  { id: 'games', name: 'omnideck_bus_games', desc: 'OmniDeck_Bus_Games' },
  { id: 'voice', name: 'omnideck_bus_voice', desc: 'OmniDeck_Bus_Voice' }
];

function runCmd(cmd, args, timeoutMs = 4000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function clamp(v, lo, hi, fallback = lo) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
}

class SmartRoutingManager {
  constructor({ configDir, matrixManager, onEvent, getCoyoteRelay }) {
    this.workDir = path.join(configDir, 'speaker-matrix');
    this.stateFile = path.join(this.workDir, 'smart-routing.json');
    this.matrixManager = matrixManager;
    this.onEvent = typeof onEvent === 'function' ? onEvent : () => {};
    this.getCoyoteRelay = typeof getCoyoteRelay === 'function' ? getCoyoteRelay : () => null;

    this.state = {
      busesEnabled: false,
      voiceTargetSink: '',
      busClassMatrix: {
        music: { speakers: { enabled: true, gainDb: 0 } },
        games: { speakers: { enabled: true, gainDb: 0 } },
        voice: { nearfield: { enabled: true, gainDb: 0 } }
      },
      duckEnabled: false,
      duckDb: -8,
      duckThresholdDb: -34,
      hotplugRules: [],
      hapticEnabled: false,
      hapticCutoffHz: 80,
      hapticCoyoteEnabled: false,
      hapticChannel: 'both',
      hapticMaxStrength: 35
    };
    this._busModuleIds = [];
    this._duckProc = null;
    this._isDucked = false;
    this._lastVoiceMs = 0;
    this._subProc = null;
    this._hapticProc = null;
    this._lastHapticSend = 0;

    this._loadState();
    this._startHotplugWatcher();
  }

  _loadState() {
    try {
      if (fs.existsSync(this.stateFile)) {
        const p = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
        if (p && typeof p === 'object') {
          this.state.busesEnabled = Boolean(p.busesEnabled);
          this.state.voiceTargetSink = String(p.voiceTargetSink || '');
          if (p.busClassMatrix && typeof p.busClassMatrix === 'object') this.state.busClassMatrix = p.busClassMatrix;
          this.state.duckEnabled = Boolean(p.duckEnabled);
          this.state.duckDb = clamp(p.duckDb, -24, -2, -8);
          this.state.duckThresholdDb = clamp(p.duckThresholdDb, -55, -15, -34);
          if (Array.isArray(p.hotplugRules)) {
            this.state.hotplugRules = p.hotplugRules.filter((r) => r && r.pattern && r.presetName).map((r) => ({
              id: String(r.id || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
              pattern: String(r.pattern).trim().slice(0, 64),
              presetName: String(r.presetName).trim().slice(0, 48)
            }));
          }
          this.state.hapticEnabled = Boolean(p.hapticEnabled);
          this.state.hapticCutoffHz = clamp(p.hapticCutoffHz, 35, 140, 80);
          this.state.hapticCoyoteEnabled = Boolean(p.hapticCoyoteEnabled);
          this.state.hapticChannel = ['A', 'B', 'both'].includes(p.hapticChannel) ? p.hapticChannel : 'both';
          this.state.hapticMaxStrength = clamp(p.hapticMaxStrength, 0, 100, 35);
        }
      }
    } catch { /* ignore */ }
  }

  _saveState() {
    try { fs.mkdirSync(this.workDir, { recursive: true }); fs.writeFileSync(this.stateFile, JSON.stringify(this.state, null, 2) + '\n', 'utf8'); } catch { /* ignore */ }
  }

  async _areBusesActive() {
    if (process.platform !== 'linux') return false;
    const res = await runCmd('pactl', ['list', 'short', 'sinks']);
    return res.ok && res.stdout.includes('omnideck_bus_music');
  }

  async getState() {
    return { ...this.state, busesActive: await this._areBusesActive(), duckingNow: this._isDucked };
  }

  async startBuses() {
    if (process.platform !== 'linux') return { ok: false, error: 'Linux only' };
    await this.stopBuses({ silent: true });
    const voiceTarget = this.state.voiceTargetSink || MATRIX_SINK;
    const sinksRes = await runCmd('pactl', ['list', 'short', 'sinks']);
    const existingSinks = new Set((sinksRes.stdout || '').split('\n').map((l) => l.trim().split(/\s+/)[1]).filter(Boolean));
    const loaded = [];

    for (const b of BUSES) {
      const mNull = await runCmd('pactl', ['load-module', 'module-null-sink', `sink_name=${b.name}`, `sink_properties=device.description="${b.desc}"`]);
      if (mNull.ok && mNull.stdout.trim()) loaded.push(mNull.stdout.trim());

      const row = this.state.busClassMatrix?.[b.id] || {};
      const enabledTargets = [];
      for (const [cid, cell] of Object.entries(row)) {
        const classSink = `omnideck_class_${cid}`;
        if (cell?.enabled && existingSinks.has(classSink)) {
          enabledTargets.push({ sink: classSink, tag: `omnideck_xpt_${b.id}_${cid}` });
        }
      }
      if (!enabledTargets.length) {
        const fallbackSink = b.id === 'voice' ? voiceTarget : MATRIX_SINK;
        if (existingSinks.has(fallbackSink)) enabledTargets.push({ sink: fallbackSink, tag: `omnideck_xpt_${b.id}_default` });
      }
      for (const t of enabledTargets) {
        const mLoop = await runCmd('pactl', ['load-module', 'module-loopback', `source=${b.name}.monitor`, `sink=${t.sink}`, 'latency_msec=20', `sink_input_properties=media.name=${t.tag}`]);
        if (mLoop.ok && mLoop.stdout.trim()) loaded.push(mLoop.stdout.trim());
      }
    }
    this._busModuleIds = loaded;
    this.state.busesEnabled = true;
    this._saveState();
    this._syncDuckWatcher();
    setTimeout(() => this._syncAllCrosspointVolumes().catch(() => {}), 350);
    const st = await this.getState();
    this.onEvent({ type: 'smart-state', state: st });
    return { ok: true, state: st };
  }

  async stopBuses(opts = {}) {
    if (process.platform !== 'linux') return { ok: true };
    this._stopDuckWatcher();
    for (const id of this._busModuleIds) await runCmd('pactl', ['unload-module', String(id)]);
    this._busModuleIds = [];
    const mods = await runCmd('pactl', ['list', 'short', 'modules']);
    if (mods.ok) {
      for (const line of mods.stdout.split('\n')) {
        if (line.includes('omnideck_bus_')) {
          const mid = line.trim().split(/\s+/)[0];
          if (mid && /^\d+$/.test(mid)) await runCmd('pactl', ['unload-module', mid]);
        }
      }
    }
    if (!opts.silent) {
      this.state.busesEnabled = false;
      this._saveState();
      const st = await this.getState();
      this.onEvent({ type: 'smart-state', state: st });
      return { ok: true, state: st };
    }
    return { ok: true };
  }

  _stopDuckWatcher() {
    if (this._duckProc) { try { this._duckProc.kill('SIGTERM'); } catch { /* ignore */ } this._duckProc = null; }
    if (this._isDucked) { this._isDucked = false; runCmd('pactl', ['set-sink-volume', 'omnideck_bus_music', '100%']).catch(() => {}); }
  }

  _syncDuckWatcher() {
    this._stopDuckWatcher();
    if (!this.state.duckEnabled || process.platform !== 'linux') return;
    const proc = spawn('parec', ['--format=float32le', '--rate=16000', '--channels=1', '--latency-msec=40', '-d', 'omnideck_bus_voice.monitor'], { stdio: ['ignore', 'pipe', 'ignore'] });
    this._duckProc = proc;
    proc.stdout.on('data', (chunk) => {
      const n = Math.floor(chunk.length / 4);
      if (n < 16) return;
      let sumSq = 0;
      for (let i = 0; i < n; i++) { const s = chunk.readFloatLE(i * 4); sumSq += s * s; }
      const rmsDb = 20 * Math.log10(Math.max(1e-5, Math.sqrt(sumSq / n)));
      const now = Date.now();
      if (rmsDb >= this.state.duckThresholdDb) {
        this._lastVoiceMs = now;
        if (!this._isDucked) {
          this._isDucked = true;
          const pct = Math.max(10, Math.min(95, Math.round(Math.pow(10, this.state.duckDb / 20) * 100)));
          runCmd('pactl', ['set-sink-volume', 'omnideck_bus_music', `${pct}%`]).catch(() => {});
          this.onEvent({ type: 'duck-state', ducking: true });
        }
      } else if (this._isDucked && now - this._lastVoiceMs > 900) {
        this._isDucked = false;
        runCmd('pactl', ['set-sink-volume', 'omnideck_bus_music', '100%']).catch(() => {});
        this.onEvent({ type: 'duck-state', ducking: false });
      }
    });
    proc.on('exit', () => { if (this._duckProc === proc) this._duckProc = null; });
  }

  async listAppStreams() {
    if (process.platform !== 'linux') return [];
    const res = await runCmd('pactl', ['list', 'sink-inputs']);
    if (!res.ok) return [];
    const out = [];
    let cur = null;
    for (const raw of res.stdout.split('\n')) {
      const line = raw.trim();
      if (line.startsWith('Sink Input #')) { if (cur) out.push(cur); cur = { id: line.slice(12).trim(), app: '', media: '' }; }
      else if (cur) {
        if (line.startsWith('application.name =')) cur.app = line.split('=')[1].replace(/"/g, '').trim();
        else if (line.startsWith('media.name =')) cur.media = line.split('=')[1].replace(/"/g, '').trim();
      }
    }
    if (cur) out.push(cur);
    return out.filter((s) => s.app && !/loopback|omnideck_spk_|omnideck_xpt_|parec/i.test(`${s.app} ${s.media}`));
  }

  async moveAppStream(inputId, busName) {
    if (process.platform !== 'linux') return { ok: false };
    const cleanId = String(inputId || '').replace(/[^\d]/g, ''), cleanBus = String(busName || '').trim();
    if (!cleanId || !cleanBus) return { ok: false, error: 'Invalid stream or bus.' };
    const res = await runCmd('pactl', ['move-sink-input', cleanId, cleanBus]);
    return { ok: res.ok, error: res.ok ? '' : res.stderr.trim() };
  }

  _startHotplugWatcher() {
    if (process.platform !== 'linux' || this._subProc) return;
    const proc = spawn('pactl', ['subscribe'], { stdio: ['ignore', 'pipe', 'ignore'] });
    this._subProc = proc;
    let debounce = null;
    proc.stdout.on('data', (chunk) => {
      const txt = chunk.toString('utf8');
      const isNew = /Event 'new' on sink\b/.test(txt);
      const isRem = /Event 'remove' on sink\b/.test(txt);
      if (!isNew && !isRem) return;
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => this._handleSinkTopologyChange(isNew, isRem).catch(() => {}), 900);
    });
    proc.on('exit', () => { if (this._subProc === proc) this._subProc = null; });
  }

  async _handleSinkTopologyChange(isNew, isRem) {
    if (!this.matrixManager) return;
    const st = await this.matrixManager.getState();
    const hwNames = new Set((st.hardwareSinks || []).map((h) => h.name));
    const connectedSpeakers = (st.speakers || []).filter((s) => s.enabled && hwNames.has(s.sink));
    if (isNew) {
      for (const cls of (st.deviceClasses || [])) {
        if (!cls.autoSwitchOnConnect || cls.id === st.activeClassId) continue;
        const hit = connectedSpeakers.find((s) => s.classId === cls.id);
        if (hit) {
          await this.matrixManager.setActiveClass(cls.id);
          this.onEvent({ type: 'class-autoswitch', className: cls.name, sink: hit.label, reason: 'connected' });
          break;
        }
      }
    }
    if (isRem) {
      const activeHasConnected = connectedSpeakers.some((s) => s.classId === st.activeClassId);
      if (!activeHasConnected && connectedSpeakers.length > 0) {
        const fallbackCls = (st.deviceClasses || []).find((c) => c.id === connectedSpeakers[0].classId);
        if (fallbackCls && fallbackCls.id !== st.activeClassId) {
          await this.matrixManager.setActiveClass(fallbackCls.id);
          this.onEvent({ type: 'class-autoswitch', className: fallbackCls.name, sink: '', reason: 'disconnected' });
        }
      }
    }
    if (isNew) await this._evaluateHotplugRules();
  }

  async _evaluateHotplugRules() {
    if (!this.state.hotplugRules.length || !this.matrixManager) return;
    const sinks = await this.matrixManager.detectHardwareSinks();
    for (const rule of this.state.hotplugRules) {
      const pat = rule.pattern.toLowerCase();
      const matched = sinks.find((s) => s.name.toLowerCase().includes(pat) || s.description.toLowerCase().includes(pat));
      if (matched) {
        const st = await this.matrixManager.getState();
        const preset = st?.presets?.[rule.presetName];
        if (preset) {
          const merged = (st.speakers || []).map((s, i) => (preset.speakers?.[i] ? { ...s, ...preset.speakers[i], sink: s.sink } : s));
          await this.matrixManager.updateParams({ balance: preset.balance || 0, loudnessEnabled: Boolean(preset.loudnessEnabled), speakers: merged });
          this.onEvent({ type: 'hotplug-applied', sink: matched.description, presetName: rule.presetName });
          return;
        }
      }
    }
  }

  _stopHapticBridge() {
    if (this._hapticProc) { try { this._hapticProc.kill('SIGTERM'); } catch { /* ignore */ } this._hapticProc = null; }
  }

  _syncHapticBridge() {
    this._stopHapticBridge();
    if (!this.state.hapticEnabled || process.platform !== 'linux') return;
    const proc = spawn('parec', ['--format=float32le', '--rate=48000', '--channels=1', '--latency-msec=25', '-d', `${MATRIX_SINK}.monitor`], { stdio: ['ignore', 'pipe', 'ignore'] });
    this._hapticProc = proc;
    let z1 = 0, z2 = 0, env = 0;
    proc.stdout.on('data', (chunk) => {
      const n = Math.floor(chunk.length / 4);
      if (n < 16) return;
      const fc = clamp(this.state.hapticCutoffHz, 35, 140, 80);
      const w0 = (2 * Math.PI * fc) / 48000, alpha = Math.sin(w0) / Math.SQRT2, cosw = Math.cos(w0), a0 = 1 + alpha;
      const b0 = ((1 - cosw) / 2) / a0, b1 = (1 - cosw) / a0, b2 = b0, a1 = (-2 * cosw) / a0, a2 = (1 - alpha) / a0;
      let peak = 0;
      for (let i = 0; i < n; i++) {
        const x = chunk.readFloatLE(i * 4), y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y;
        const ay = Math.abs(y); if (ay > peak) peak = ay;
      }
      const target = Math.min(1, peak * 2.4);
      env = target > env ? (env * 0.45 + target * 0.55) : (env * 0.82 + target * 0.18);
      const now = Date.now();
      if (now - this._lastHapticSend < 65) return;
      this._lastHapticSend = now;
      this.onEvent({ type: 'haptic-env', level: Number(env.toFixed(3)) });
      if (this.state.hapticCoyoteEnabled) {
        const relay = this.getCoyoteRelay();
        if (relay && typeof relay.sendStrength === 'function') {
          const val = Math.round(env * clamp(this.state.hapticMaxStrength, 0, 100, 35));
          const ch = this.state.hapticChannel;
          try { if (ch === 'A' || ch === 'both') relay.sendStrength('A', val, 2); if (ch === 'B' || ch === 'both') relay.sendStrength('B', val, 2); } catch { /* ignore */ }
        }
      }
    });
    proc.on('exit', () => { if (this._hapticProc === proc) this._hapticProc = null; });
  }

  async _syncAllCrosspointVolumes() {
    if (process.platform !== 'linux') return;
    const res = await runCmd('pactl', ['list', 'sink-inputs']);
    if (!res.ok) return;
    let curId = '';
    for (const raw of res.stdout.split('\n')) {
      const line = raw.trim();
      if (line.startsWith('Sink Input #')) curId = line.slice(12).trim();
      else if (curId && line.startsWith('media.name =')) {
        const m = line.split('=')[1].replace(/"/g, '').trim().match(/^omnideck_xpt_(music|games|voice)_([a-z0-9_]+)$/);
        if (m) {
          const cell = this.state.busClassMatrix?.[m[1]]?.[m[2]];
          if (cell) {
            const pct = Math.max(0, Math.min(200, Math.round(Math.pow(10, clamp(cell.gainDb, -24, 6, 0) / 20) * 100)));
            await runCmd('pactl', ['set-sink-input-volume', curId, `${pct}%`], 1500);
          }
        }
      }
    }
  }

  async setBusCrosspoint({ busId, classId, enabled, gainDb } = {}) {
    if (!['music', 'games', 'voice'].includes(busId) || !classId) return { ok: false, error: 'Invalid bus or class.' };
    if (!this.state.busClassMatrix[busId]) this.state.busClassMatrix[busId] = {};
    const prev = this.state.busClassMatrix[busId][classId] || { enabled: false, gainDb: 0 };
    const next = { enabled: typeof enabled === 'boolean' ? enabled : prev.enabled, gainDb: typeof gainDb === 'number' ? clamp(gainDb, -24, 6, 0) : prev.gainDb };
    this.state.busClassMatrix[busId][classId] = next;
    this._saveState();
    if (await this._areBusesActive()) {
      if (prev.enabled !== next.enabled) await this.startBuses();
      else await this._syncAllCrosspointVolumes();
    }
    return { ok: true, state: await this.getState() };
  }

  async updateConfig(patch = {}) {
    const prevVoice = this.state.voiceTargetSink;
    if (typeof patch.voiceTargetSink === 'string') this.state.voiceTargetSink = patch.voiceTargetSink;
    if (typeof patch.duckEnabled === 'boolean') this.state.duckEnabled = patch.duckEnabled;
    if (typeof patch.duckDb === 'number') this.state.duckDb = clamp(patch.duckDb, -24, -2, -8);
    if (typeof patch.duckThresholdDb === 'number') this.state.duckThresholdDb = clamp(patch.duckThresholdDb, -55, -15, -34);
    if (typeof patch.hapticEnabled === 'boolean') this.state.hapticEnabled = patch.hapticEnabled;
    if (typeof patch.hapticCutoffHz === 'number') this.state.hapticCutoffHz = clamp(patch.hapticCutoffHz, 35, 140, 80);
    if (typeof patch.hapticCoyoteEnabled === 'boolean') this.state.hapticCoyoteEnabled = patch.hapticCoyoteEnabled;
    if (['A', 'B', 'both'].includes(patch.hapticChannel)) this.state.hapticChannel = patch.hapticChannel;
    if (typeof patch.hapticMaxStrength === 'number') this.state.hapticMaxStrength = clamp(patch.hapticMaxStrength, 0, 100, 35);
    this._saveState();
    this._syncDuckWatcher();
    this._syncHapticBridge();
    if (prevVoice !== this.state.voiceTargetSink && await this._areBusesActive()) await this.startBuses();
    return { ok: true, state: await this.getState() };
  }

  async addHotplugRule({ pattern, presetName }) {
    const pat = String(pattern || '').trim().slice(0, 64), pre = String(presetName || '').trim().slice(0, 48);
    if (!pat || !pre) return { ok: false, error: 'Sink pattern and preset name required.' };
    this.state.hotplugRules.push({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, pattern: pat, presetName: pre });
    this._saveState();
    return { ok: true, state: await this.getState() };
  }

  async removeHotplugRule(id) {
    this.state.hotplugRules = this.state.hotplugRules.filter((r) => r.id !== id);
    this._saveState();
    return { ok: true, state: await this.getState() };
  }

  async restoreIfNeeded() {
    if (process.platform !== 'linux') return;
    if (this.state.busesEnabled && !(await this._areBusesActive())) await this.startBuses().catch(() => {});
    else if (this.state.duckEnabled && await this._areBusesActive()) this._syncDuckWatcher();
    if (this.state.hapticEnabled) this._syncHapticBridge();
  }

  dispose() {
    this._stopDuckWatcher();
    this._stopHapticBridge();
    if (this._subProc) { try { this._subProc.kill('SIGTERM'); } catch { /* ignore */ } this._subProc = null; }
  }
}

module.exports = { SmartRoutingManager };
