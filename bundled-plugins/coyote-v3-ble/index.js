(() => {
  'use strict';

  const STORAGE_KEY = 'omnideck:coyote-v3:tuning:v1';
  const PROFILES_KEY = 'omnideck:coyote-v3:profiles:v1';

  const FEEL_PRESETS = {
    smooth: { label: 'Smooth Buzz (10-24)', minP: 10, maxP: 24 },
    balanced: { label: 'Balanced (14-60)', minP: 14, maxP: 60 },
    thump: { label: 'Deep Thump (35-100)', minP: 35, maxP: 100 },
    sweep: { label: 'Full Sweep (10-100)', minP: 10, maxP: 100 }
  };

  const KEGEL_PROGRAMS = {
    endurance: { label: 'Endurance (5s / 10s · 10)', rampUp: 1500, hold: 5000, rampDown: 1000, rest: 10000, reps: 10 },
    strength: { label: 'Strength (8s / 12s · 10)', rampUp: 2000, hold: 8000, rampDown: 1200, rest: 12000, reps: 10 },
    flicks: { label: 'Quick Flicks (2s / 4s · 15)', rampUp: 400, hold: 2000, rampDown: 400, rest: 4000, reps: 15 },
    pyramid: { label: 'Pyramid (2→8→2s · 7)', rampUp: 1500, holds: [2000, 4000, 6000, 8000, 6000, 4000, 2000], rampDown: 1000, rest: 8000, reps: 7 }
  };

  const DEFAULT_TUNING = {
    mode: 'music',         // music | kegel | relax | tease | milking | roulette
    targetCh: 'a',         // a | b | both | alt (for standalone modes)
    kegelProg: 'endurance',
    pace: 50,              // 10 - 100 (speed/tempo for relax, tease, milking)
    milkingAudio: false,   // optional bass sync in milking mode
    teaseAudio: true,      // music-reactive tease & chorus restraint
    teaseUpper: 0.78,      // closed-loop edge ceiling (0.40 - 0.95)
    teaseLower: 0.45,      // hysteresis cool-down floor (0.20 - 0.75)
    rouletteMaxSec: 35,    // 10 - 90s max wait for roulette
    floorA: 0,
    capA: 30,
    floorB: 0,
    capB: 30,
    boost: 1.5,
    limiterOn: true,
    ceiling: 0.85,
    gate: 0.04,
    curve: 'linear',       // gentle | linear | punchy
    routing: 'stereo',     // stereo | split
    feel: 'balanced',      // smooth | balanced | thump | sweep
    bassCutoff: 150,       // 60 - 350 Hz (split mode)
    beatFocus: 0.35,       // 0.0 - 1.0 (adaptive transient extraction)
    breathe: 'gentle',     // off | gentle | deep (sustain relief)
    releaseMs: 140         // 40 - 400 ms envelope decay
  };

  const clamp = (v, lo, hi) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : lo;
  };
  const clampF = (v, lo, hi) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
  };
  const hex2 = (n) => clamp(n, 0, 255).toString(16).padStart(2, '0').toUpperCase();
  const randRange = (lo, hi) => lo + Math.random() * (hi - lo);

  function loadJson(key, fallback) {
    try {
      const raw = window.localStorage?.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try { window.localStorage?.setItem(key, JSON.stringify(val)); } catch { /* ignore */ }
  }

  function findAnalysers() {
    const dsp = window.OmniDeckDSP;
    if (dsp?.getAnalysers) {
      const a = dsp.getAnalysers();
      if (a?.left || a?.right) return { L: a.left || a.right, R: a.right || a.left };
    }
    if (dsp?.getAnalyser) {
      const a = dsp.getAnalyser();
      if (a) return { L: a, R: a };
    }
    if (window.__deckAnalyser) return { L: window.__deckAnalyser, R: window.__deckAnalyser };
    return null;
  }

  function sampleRms(analyser, buf) {
    if (!analyser) return 0;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length) * 2.2;
  }

  function sampleBandEnergy(analyser, freqBuf, cutoffHz) {
    if (!analyser) return { bass: 0, midHigh: 0 };
    analyser.getByteFrequencyData(freqBuf);
    const sr = analyser.context?.sampleRate || 48000;
    const binHz = (sr / 2) / Math.max(1, freqBuf.length);
    const cut = clamp(cutoffHz || 150, 60, 350);
    const bassLo = Math.max(1, Math.floor(25 / binHz));
    const bassHi = Math.min(freqBuf.length - 1, Math.max(bassLo + 1, Math.ceil(cut / binHz)));
    const midLo = Math.min(freqBuf.length - 1, bassHi + 1);
    const midHi = Math.min(freqBuf.length - 1, Math.ceil(6000 / binHz));

    let bassSum = 0;
    let bassCnt = 0;
    for (let i = bassLo; i <= bassHi; i++) { bassSum += freqBuf[i]; bassCnt++; }
    let midSum = 0;
    let midCnt = 0;
    for (let i = midLo; i <= midHi; i++) { midSum += freqBuf[i]; midCnt++; }

    return {
      bass: bassCnt ? (bassSum / (bassCnt * 255)) * 1.35 : 0,
      midHigh: midCnt ? (midSum / (midCnt * 255)) * 1.55 : 0
    };
  }

  function shapeSignal(raw, tuning) {
    const gated = raw < tuning.gate ? 0 : (raw - tuning.gate) / Math.max(0.01, 1 - tuning.gate);
    let shaped = gated;
    if (tuning.curve === 'gentle') shaped = Math.pow(gated, 0.65);
    else if (tuning.curve === 'punchy') shaped = Math.pow(gated, 1.75);

    const boosted = Math.max(0, shaped * tuning.boost);
    if (!tuning.limiterOn) {
      return { value: Math.min(1, boosted), limiting: false };
    }
    const ceil = clampF(tuning.ceiling, 0.15, 1);
    const knee = ceil * 0.8;
    if (boosted <= knee) return { value: boosted, limiting: false };
    const headroom = Math.max(0.01, ceil - knee);
    const compressed = knee + headroom * Math.tanh((boosted - knee) / headroom);
    return { value: Math.min(ceil, compressed), limiting: true };
  }

  function applySustainRelief(val, hotMs, mode) {
    if (mode === 'off' || hotMs <= 900) return val;
    const depth = mode === 'deep' ? 0.65 : 0.35;
    const ramp = Math.min(1, (hotMs - 900) / 800);
    const wave = 0.5 + 0.5 * Math.cos(((hotMs - 900) / 1000) * Math.PI * 2.2);
    return val * (1 - depth * ramp * (1 - wave));
  }

  function buildPulseHex(freqs, ints) {
    return (
      hex2(clamp(freqs[0], 10, 240)) +
      hex2(clamp(freqs[1], 10, 240)) +
      hex2(clamp(freqs[2], 10, 240)) +
      hex2(clamp(freqs[3], 10, 240)) +
      hex2(clamp(ints[0], 0, 100)) +
      hex2(clamp(ints[1], 0, 100)) +
      hex2(clamp(ints[2], 0, 100)) +
      hex2(clamp(ints[3], 0, 100))
    );
  }

  function mount(container) {
    if (!container) return;
    if (typeof container.__coyoteStop === 'function') {
      container.__coyoteStop();
      delete container.__coyoteStop;
    }
    container.innerHTML = '';
    const api = window.deckBridge?.coyoteWs;

    const tuning = { ...DEFAULT_TUNING, ...loadJson(STORAGE_KEY, {}) };
    const profiles = loadJson(PROFILES_KEY, {
      'Chill / Smooth': { ...DEFAULT_TUNING, mode: 'music', feel: 'smooth', curve: 'gentle', boost: 1.3, ceiling: 0.75, beatFocus: 0.25, breathe: 'gentle', releaseMs: 220 },
      'Bass Punch': { ...DEFAULT_TUNING, mode: 'music', routing: 'split', bassCutoff: 110, feel: 'thump', curve: 'punchy', boost: 1.8, ceiling: 0.85, beatFocus: 0.65, breathe: 'deep', releaseMs: 90 },
      'Kegel Endurance': { ...DEFAULT_TUNING, mode: 'kegel', targetCh: 'a', kegelProg: 'endurance' },
      'Plug Milking': { ...DEFAULT_TUNING, mode: 'milking', targetCh: 'a', pace: 55 },
      'Sludge / Doom': { ...DEFAULT_TUNING, mode: 'music', routing: 'split', bassCutoff: 115, feel: 'thump', curve: 'gentle', boost: 1.65, ceiling: 0.85, beatFocus: 0.30, breathe: 'deep', releaseMs: 240 }
    });

    const root = document.createElement('div');
    root.className = 'coyote-panel';
    root.innerHTML = `
      <div class="coyote-row">
        <span class="coyote-status" data-el="status">Relay Stopped</span>
        <span class="coyote-badge" data-el="badge">OFFLINE</span>
      </div>
      <div class="coyote-row">
        <select class="coyote-select" data-el="ipSel" title="LAN IP for DG-LAB Phone App"></select>
        <button class="coyote-btn" data-el="toggle">Start Relay</button>
      </div>
      <div class="coyote-row">
        <button class="coyote-btn" data-el="arm" disabled>Disarmed</button>
        <button class="coyote-btn danger" data-el="stop" disabled>STOP / Clear</button>
      </div>
      <div class="coyote-qr-box" data-el="qrBox" hidden>
        <img class="coyote-qr-img" data-el="qrImg" alt="DG-LAB Socket QR">
        <div class="coyote-qr-hint" data-el="qrHint">Scan in DG-LAB App → Socket Control</div>
      </div>

      <div class="coyote-section">
        <div class="coyote-row">
          <strong>Mode &amp; Profile</strong>
          <div class="coyote-row">
            <button class="coyote-btn" data-el="saveProf" title="Save current tuning as a profile">Save</button>
            <button class="coyote-btn danger" data-el="delProf" title="Delete selected profile">Del</button>
          </div>
        </div>
        <div class="coyote-row">
          <select class="coyote-select" data-el="modeSel" title="Operating Mode">
            <option value="music">Mode: Music Reactive</option>
            <option value="kegel">Mode: Kegel Trainer (NMES)</option>
            <option value="relax">Mode: Relax / Down-Train</option>
            <option value="tease">Mode: Tease &amp; Edge</option>
            <option value="milking">Mode: Milking Wave</option>
            <option value="roulette">Mode: Surprise / Roulette</option>
          </select>
        </div>
        <div class="coyote-row">
          <select class="coyote-select" data-el="targetChSel" title="Active Output Channel(s) for All Modes">
            <option value="a">Output: Ch A Only</option>
            <option value="b">Output: Ch B Only</option>
            <option value="both">Output: Both A + B (Sync / Stereo)</option>
            <option value="alt">Output: Both A ↔ B (Alt / Split)</option>
          </select>
        </div>
        <div class="coyote-row">
          <select class="coyote-select" data-el="profSel" title="Load saved user tuning profile"></select>
          <input class="coyote-input" type="text" data-el="profName" placeholder="Profile name…" title="Name for saving current tuning">
        </div>
      </div>

      <div class="coyote-section" data-el="standaloneSec" hidden>
        <div class="coyote-hud" data-el="modeHud">Ready — Arm to begin</div>
        <div class="coyote-row" data-el="kegelRow" hidden>
          <select class="coyote-select" data-el="kegelProgSel" title="Kegel Training Program">
            <option value="endurance">Endurance (5s / 10s · 10 reps)</option>
            <option value="strength">Strength (8s / 12s · 10 reps)</option>
            <option value="flicks">Quick Flicks (2s / 4s · 15 reps)</option>
            <option value="pyramid">Pyramid (2→8→2s · 7 reps)</option>
          </select>
        </div>
        <div class="coyote-dyn-row" data-el="paceRow" hidden>
          <label>Pace</label>
          <input class="coyote-slider" type="range" min="10" max="100" step="5" data-el="pace" title="Wave / Cycle Speed">
          <span class="coyote-dyn-val" data-el="paceVal">50%</span>
        </div>
        <div class="coyote-row" data-el="milkAudioRow" hidden>
          <label class="coyote-check">
            <input type="checkbox" data-el="milkAudioChk">
            <span>Modulate wave speed &amp; depth with Music Bass</span>
          </label>
        </div>
        <div class="coyote-dyn-row" data-el="rouletteRow" hidden>
          <label>Max Wait</label>
          <input class="coyote-slider" type="range" min="10" max="90" step="5" data-el="rouletteMax" title="Maximum random seconds between surprise bursts">
          <span class="coyote-dyn-val" data-el="rouletteMaxVal">35s</span>
        </div>
        <div class="coyote-tease-sec" data-el="teaseSec" hidden>
          <div class="coyote-row">
            <label class="coyote-check">
              <input type="checkbox" data-el="teaseAudioChk">
              <span>Music-Reactive Tease &amp; Chorus Restraint</span>
            </label>
          </div>
          <div class="coyote-row">
            <button class="coyote-btn danger" data-el="teaseEdgeBtn" title="Trigger immediate Edge / Deny cool-down">⚡ Edge / Deny</button>
            <button class="coyote-btn" data-el="teaseCalBtn" title="Zero-point calibrate current pressure baseline">◎ Calibrate Zero</button>
          </div>
          <div class="coyote-dyn-row">
            <label>Edge Ceil</label>
            <input class="coyote-slider" type="range" min="40" max="95" step="5" data-el="teaseUpper" title="Pressure threshold that triggers denial cool-down">
            <span class="coyote-dyn-val" data-el="teaseUpperVal">78%</span>
          </div>
          <div class="coyote-dyn-row">
            <label>Pressure</label>
            <input class="coyote-slider" type="range" min="0" max="100" step="1" value="0" data-el="teaseSim" title="Live / Virtual Pressure Telemetry (0-100%) for closed-loop testing">
            <span class="coyote-dyn-val" data-el="teaseSimVal">0%</span>
          </div>
        </div>
      </div>

      <div class="coyote-section" data-el="musicSec">
        <div class="coyote-row">
          <strong>Music Feel &amp; Routing</strong>
        </div>
        <div class="coyote-row">
          <select class="coyote-select" data-el="routeSel" title="Audio-to-Channel Routing">
            <option value="stereo">Route: Stereo (L→A, R→B)</option>
            <option value="split">Route: Bass→A / Mids→B</option>
          </select>
          <select class="coyote-select" data-el="feelSel" title="Coyote V3 Pulse Feel / Frequency Range">
            <option value="smooth">Feel: Smooth Buzz</option>
            <option value="balanced">Feel: Balanced</option>
            <option value="thump">Feel: Deep Thump</option>
            <option value="sweep">Feel: Full Sweep</option>
          </select>
        </div>
        <div class="coyote-row">
          <select class="coyote-select" data-el="curveSel" title="Dynamic Response Curve">
            <option value="gentle">Curve: Gentle (Fuller lows)</option>
            <option value="linear">Curve: Linear (1:1)</option>
            <option value="punchy">Curve: Punchy (Beats only)</option>
          </select>
          <select class="coyote-select" data-el="breatheSel" title="Sustain Relief: automatically ducks &amp; pulses sustained loud walls">
            <option value="off">Breathe: Off</option>
            <option value="gentle">Breathe: Gentle</option>
            <option value="deep">Breathe: Deep</option>
          </select>
        </div>
        <div class="coyote-dyn-row">
          <label>Cutoff</label>
          <input class="coyote-slider" type="range" min="60" max="350" step="10" data-el="cutoff" title="Bass Split Cutoff (60-350 Hz)">
          <span class="coyote-dyn-val" data-el="cutoffVal">150Hz</span>
        </div>
        <div class="coyote-dyn-row">
          <label>Beats</label>
          <input class="coyote-slider" type="range" min="0" max="100" step="5" data-el="beatFocus" title="Beat Focus: emphasizes rhythmic hits over continuous buzz">
          <span class="coyote-dyn-val" data-el="beatFocusVal">35%</span>
        </div>
        <div class="coyote-dyn-row">
          <label>Release</label>
          <input class="coyote-slider" type="range" min="40" max="400" step="10" data-el="release" title="Release Time (ms)">
          <span class="coyote-dyn-val" data-el="releaseVal">140ms</span>
        </div>
      </div>

      <div class="coyote-section" data-el="dynSec">
        <div class="coyote-row">
          <strong>Boost, Gate &amp; Limiter</strong>
          <div class="coyote-row">
            <span class="coyote-lim-led" data-el="limLed">LIM</span>
            <button class="coyote-btn armed" data-el="limBtn" title="Toggle soft-knee &amp; slew limiter">Limiter: ON</button>
          </div>
        </div>
        <div class="coyote-dyn-row" data-el="boostRow">
          <label>Boost</label>
          <input class="coyote-slider" type="range" min="100" max="400" step="10" data-el="boost" title="Input Gain Boost (1.0x - 4.0x)">
          <span class="coyote-dyn-val" data-el="boostVal">1.5x</span>
        </div>
        <div class="coyote-dyn-row" data-el="ceilRow">
          <label>Ceiling</label>
          <input class="coyote-slider" type="range" min="20" max="100" step="5" data-el="ceil" title="Limiter Ceiling (% of Soft Cap)">
          <span class="coyote-dyn-val" data-el="ceilVal">85%</span>
        </div>
        <div class="coyote-dyn-row" data-el="gateRow">
          <label>Gate</label>
          <input class="coyote-slider" type="range" min="0" max="25" step="1" data-el="gate" title="Noise Gate (silence floor)">
          <span class="coyote-dyn-val" data-el="gateVal">4%</span>
        </div>
      </div>

      <div class="coyote-grid">
        <div class="coyote-ch">
          <div class="coyote-row">
            <strong data-el="lblA">Ch A (L)</strong>
            <button class="coyote-btn" data-el="testA" disabled title="Send 0.6s calibration test pulse on Ch A">Test A</button>
          </div>
          <div class="coyote-sub" data-el="valA">0 · Flr 0 / Cap 30</div>
          <div class="coyote-dyn-row">
            <label>Floor</label>
            <input class="coyote-slider" type="range" min="0" max="150" data-el="floorA" title="Channel A Minimum Sensation Threshold">
          </div>
          <div class="coyote-dyn-row">
            <label>Cap</label>
            <input class="coyote-slider" type="range" min="0" max="200" data-el="capA" title="Channel A Soft Cap">
          </div>
          <div class="coyote-meter"><div class="coyote-meter-fill" data-el="barA"></div></div>
        </div>
        <div class="coyote-ch">
          <div class="coyote-row">
            <strong data-el="lblB">Ch B (R)</strong>
            <button class="coyote-btn" data-el="testB" disabled title="Send 0.6s calibration test pulse on Ch B">Test B</button>
          </div>
          <div class="coyote-sub" data-el="valB">0 · Flr 0 / Cap 30</div>
          <div class="coyote-dyn-row">
            <label>Floor</label>
            <input class="coyote-slider" type="range" min="0" max="150" data-el="floorB" title="Channel B Minimum Sensation Threshold">
          </div>
          <div class="coyote-dyn-row">
            <label>Cap</label>
            <input class="coyote-slider" type="range" min="0" max="200" data-el="capB" title="Channel B Soft Cap">
          </div>
          <div class="coyote-meter"><div class="coyote-meter-fill" data-el="barB"></div></div>
        </div>
      </div>
    `;
    container.appendChild(root);

    const q = (sel) => root.querySelector(`[data-el="${sel}"]`);
    const statusEl = q('status');
    const badgeEl = q('badge');
    const ipSel = q('ipSel');
    const toggleBtn = q('toggle');
    const armBtn = q('arm');
    const stopBtn = q('stop');
    const qrBox = q('qrBox');
    const qrImg = q('qrImg');
    const qrHint = q('qrHint');
    const modeSel = q('modeSel');
    const profSel = q('profSel');
    const profNameEl = q('profName');
    const saveProfBtn = q('saveProf');
    const delProfBtn = q('delProf');

    const standaloneSec = q('standaloneSec');
    const modeHud = q('modeHud');
    const teaseSec = q('teaseSec');
    const teaseAudioChk = q('teaseAudioChk');
    const teaseEdgeBtn = q('teaseEdgeBtn');
    const teaseCalBtn = q('teaseCalBtn');
    const teaseUpperEl = q('teaseUpper');
    const teaseUpperValEl = q('teaseUpperVal');
    const teaseSimEl = q('teaseSim');
    const teaseSimValEl = q('teaseSimVal');

    // Closed-loop pressure telemetry state (Civet BLE / Virtual slider / App feedback)
    const pressureState = {
      raw: 0,
      baseline: 0,
      ema: 0,
      prevEma: 0,
      slope: 0,
      lastLiveTs: 0,
      simVal: 0
    };

    const pushPressure = (rawVal) => {
      const v = clampF(Number(rawVal) || 0, 0, 1);
      pressureState.raw = v;
      pressureState.lastLiveTs = Date.now();
    };

    const calibrateZero = () => {
      pressureState.baseline = pressureState.raw;
      pressureState.ema = 0;
      pressureState.prevEma = 0;
      pressureState.slope = 0;
    };

    const triggerManualEdge = () => {
      if (typeof teaseState !== 'undefined' && teaseState) {
        teaseState.phase = 'pause';
        teaseState.elapsed = 0;
        teaseState.dur = Math.max(4000, randRange(4500, 9000));
        teaseState.restraintLeft = 0;
      }
    };

    window.OmniDeckCoyote = {
      pushPressure,
      calibrateZero,
      triggerEdge: triggerManualEdge,
      getTelemetry: () => ({ ...pressureState })
    };

    if (teaseAudioChk) {
      teaseAudioChk.checked = Boolean(tuning.teaseAudio);
      teaseAudioChk.addEventListener('change', () => {
        tuning.teaseAudio = teaseAudioChk.checked;
        saveJson(STORAGE_KEY, tuning);
        updateUi();
      });
    }
    if (teaseUpperEl) {
      teaseUpperEl.value = String(Math.round((tuning.teaseUpper || 0.78) * 100));
      teaseUpperEl.addEventListener('input', () => {
        tuning.teaseUpper = clampF(Number(teaseUpperEl.value) / 100, 0.4, 0.95);
        tuning.teaseLower = Math.max(0.2, Number((tuning.teaseUpper - 0.30).toFixed(2)));
        if (teaseUpperValEl) teaseUpperValEl.textContent = `${Math.round(tuning.teaseUpper * 100)}%`;
        saveJson(STORAGE_KEY, tuning);
      });
    }
    if (teaseSimEl) {
      teaseSimEl.addEventListener('input', () => {
        pressureState.simVal = clampF(Number(teaseSimEl.value) / 100, 0, 1);
        if (teaseSimValEl) teaseSimValEl.textContent = `${Math.round(pressureState.simVal * 100)}%`;
      });
    }
    if (teaseEdgeBtn) {
      teaseEdgeBtn.addEventListener('click', () => triggerManualEdge());
    }
    if (teaseCalBtn) {
      teaseCalBtn.addEventListener('click', () => {
        calibrateZero();
        if (teaseSimEl) { teaseSimEl.value = '0'; pressureState.simVal = 0; }
        if (teaseSimValEl) teaseSimValEl.textContent = '0%';
      });
    }
    const targetChSel = q('targetChSel');
    const kegelRow = q('kegelRow');
    const kegelProgSel = q('kegelProgSel');
    const paceRow = q('paceRow');
    const paceEl = q('pace');
    const paceValEl = q('paceVal');
    const milkAudioRow = q('milkAudioRow');
    const milkAudioChk = q('milkAudioChk');
    const rouletteRow = q('rouletteRow');
    const rouletteMaxEl = q('rouletteMax');
    const rouletteMaxValEl = q('rouletteMaxVal');

    const musicSec = q('musicSec');
    const routeSel = q('routeSel');
    const feelSel = q('feelSel');
    const curveSel = q('curveSel');
    const breatheSel = q('breatheSel');
    const cutoffEl = q('cutoff');
    const cutoffValEl = q('cutoffVal');
    const beatFocusEl = q('beatFocus');
    const beatFocusValEl = q('beatFocusVal');
    const releaseEl = q('release');
    const releaseValEl = q('releaseVal');

    const boostRow = q('boostRow');
    const gateRow = q('gateRow');
    const limLedEl = q('limLed');
    const limBtn = q('limBtn');
    const boostEl = q('boost');
    const boostValEl = q('boostVal');
    const ceilEl = q('ceil');
    const ceilValEl = q('ceilVal');
    const gateEl = q('gate');
    const gateValEl = q('gateVal');

    const lblAEl = q('lblA');
    const lblBEl = q('lblB');
    const testABtn = q('testA');
    const testBBtn = q('testB');
    const floorAEl = q('floorA');
    const capAEl = q('capA');
    const floorBEl = q('floorB');
    const capBEl = q('capB');
    const valAEl = q('valA');
    const valBEl = q('valB');
    const barAEl = q('barA');
    const barBEl = q('barB');

    let relayState = { running: false, bound: false, host: '', port: 9999, ips: [], strength: { a: 0, b: 0, maxA: 200, maxB: 200 } };
    let armed = false;
    let destroyed = false;
    let sampleTimer = 0;
    let testTimer = 0;
    let lastSentA = 0;
    let lastSentB = 0;
    let hasSentOnce = false;

    // Music DSP state
    let avgA = 0;
    let avgB = 0;
    let envA = 0;
    let envB = 0;
    let hotMsA = 0;
    let hotMsB = 0;

    // Standalone pattern engine state
    let modeClockMs = 0;
    let phaseAngle = 0;
    let kegelState = { rep: 1, phase: 'rampUp', elapsed: 0 };
    let teaseState = { phase: 'climb', elapsed: 0, dur: 4500, targetPeak: 0.95, pattern: 'creep', hoverStyle: 'wobble', cycle: 1, ghostAt: -1 };
    let rouletteState = { phase: 'wait', elapsed: 0, dur: 12000, burstPeak: 0.85 };
    let hudText = 'Ready — Arm to begin';

    const subFreqA = [30, 30, 30, 30];
    const subIntA = [0, 0, 0, 0];
    const subFreqB = [30, 30, 30, 30];
    const subIntB = [0, 0, 0, 0];
    let subIdx = 0;
    let bufL = null;
    let bufR = null;
    let freqBuf = null;

    function resetPatternState(customHud = '') {
      modeClockMs = 0;
      phaseAngle = 0;
      kegelState = { rep: 1, phase: 'rampUp', elapsed: 0 };
      const speed = 1.4 - (tuning.pace / 100) * 0.8;
      teaseState = { phase: 'climb', elapsed: 0, dur: randRange(3500, 6500) * speed, targetPeak: 0.95, pattern: 'creep', hoverStyle: 'wobble', cycle: 1, ghostAt: -1 };
      rouletteState = { phase: 'wait', elapsed: 0, dur: randRange(5000, Math.max(10000, tuning.rouletteMaxSec * 1000)), burstPeak: randRange(0.7, 0.98) };
      hudText = customHud || 'Ready — Arm to begin';
      modeHud.textContent = hudText;
    }

    function persistTuning() {
      saveJson(STORAGE_KEY, tuning);
    }

    function populateProfiles(selectName = '') {
      profSel.innerHTML = '';
      const defOpt = document.createElement('option');
      defOpt.value = '';
      defOpt.textContent = '— Select Saved Profile —';
      profSel.appendChild(defOpt);
      Object.keys(profiles).sort().forEach((name) => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        profSel.appendChild(opt);
      });
      if (selectName && profiles[selectName]) profSel.value = selectName;
    }

    function populateIps(ips, currentHost) {
      if (!Array.isArray(ips) || ips.length === 0) return;
      const prev = ipSel.value || currentHost;
      ipSel.innerHTML = '';
      ips.forEach((item) => {
        const opt = document.createElement('option');
        opt.value = item.address;
        opt.textContent = `${item.address} (${item.name})`;
        ipSel.appendChild(opt);
      });
      if (prev && ips.some((i) => i.address === prev)) ipSel.value = prev;
    }

    function syncControlsFromTuning() {
      if (tuning.floorA > tuning.capA) tuning.floorA = tuning.capA;
      if (tuning.floorB > tuning.capB) tuning.floorB = tuning.capB;
      modeSel.value = tuning.mode || 'music';
      targetChSel.value = tuning.targetCh || 'a';
      kegelProgSel.value = tuning.kegelProg || 'endurance';
      paceEl.value = String(clamp(tuning.pace, 10, 100));
      milkAudioChk.checked = Boolean(tuning.milkingAudio);
      rouletteMaxEl.value = String(clamp(tuning.rouletteMaxSec, 10, 90));
      routeSel.value = tuning.routing;
      feelSel.value = tuning.feel;
      curveSel.value = tuning.curve;
      breatheSel.value = tuning.breathe;
      cutoffEl.value = String(clamp(tuning.bassCutoff, 60, 350));
      beatFocusEl.value = String(clamp(tuning.beatFocus * 100, 0, 100));
      releaseEl.value = String(clamp(tuning.releaseMs, 40, 400));
      boostEl.value = String(Math.round(tuning.boost * 100));
      ceilEl.value = String(Math.round(tuning.ceiling * 100));
      gateEl.value = String(Math.round(tuning.gate * 100));
      floorAEl.value = String(tuning.floorA);
      capAEl.value = String(tuning.capA);
      floorBEl.value = String(tuning.floorB);
      capBEl.value = String(tuning.capB);
    }

    function updateUi() {
      const running = Boolean(relayState.running);
      const bound = Boolean(relayState.bound);
      const st = relayState.strength || { a: 0, b: 0, maxA: 200, maxB: 200 };
      const isMusic = tuning.mode === 'music';

      if (!bound && armed) armed = false;

      toggleBtn.textContent = running ? 'Stop Relay' : 'Start Relay';
      armBtn.disabled = !bound;
      stopBtn.disabled = !bound;
      testABtn.disabled = !bound || armed;
      testBBtn.disabled = !bound || armed;
      armBtn.textContent = armed ? 'ARMED (Live)' : 'Disarmed';
      armBtn.classList.toggle('armed', armed);

      // Show/hide mode-specific sections
      musicSec.hidden = !isMusic;
      standaloneSec.hidden = isMusic;
      boostRow.hidden = false;
      gateRow.hidden = false;

      kegelRow.hidden = tuning.mode !== 'kegel';
      paceRow.hidden = !(tuning.mode === 'relax' || tuning.mode === 'tease' || tuning.mode === 'milking');
      milkAudioRow.hidden = tuning.mode !== 'milking';
      rouletteRow.hidden = tuning.mode !== 'roulette';
      if (teaseSec) teaseSec.hidden = tuning.mode !== 'tease';
      if (teaseUpperValEl) teaseUpperValEl.textContent = `${Math.round((tuning.teaseUpper || 0.78) * 100)}%`;

      paceValEl.textContent = `${tuning.pace}%`;
      rouletteMaxValEl.textContent = `${tuning.rouletteMaxSec}s`;

      limBtn.textContent = tuning.limiterOn ? 'Limiter: ON' : 'Limiter: OFF';
      limBtn.classList.toggle('armed', tuning.limiterOn);
      cutoffValEl.textContent = `${tuning.bassCutoff}Hz`;
      cutoffEl.disabled = tuning.routing !== 'split';
      beatFocusValEl.textContent = `${Math.round(tuning.beatFocus * 100)}%`;
      releaseValEl.textContent = `${tuning.releaseMs}ms`;
      boostValEl.textContent = `${tuning.boost.toFixed(1)}x`;
      ceilValEl.textContent = `${Math.round(tuning.ceiling * 100)}%`;
      gateValEl.textContent = `${Math.round(tuning.gate * 100)}%`;
      ceilEl.disabled = !tuning.limiterOn;

      if (isMusic) {
        if (tuning.targetCh === 'a') {
          lblAEl.textContent = 'Ch A (Music)';
          lblBEl.textContent = 'Ch B (Idle)';
        } else if (tuning.targetCh === 'b') {
          lblAEl.textContent = 'Ch A (Idle)';
          lblBEl.textContent = 'Ch B (Music)';
        } else {
          lblAEl.textContent = tuning.routing === 'split' ? `Ch A (<${tuning.bassCutoff}Hz)` : 'Ch A (L)';
          lblBEl.textContent = tuning.routing === 'split' ? 'Ch B (Mids)' : 'Ch B (R)';
        }
      } else {
        lblAEl.textContent = tuning.targetCh === 'b' ? 'Ch A (Idle)' : 'Ch A (Active)';
        lblBEl.textContent = tuning.targetCh === 'a' ? 'Ch B (Idle)' : 'Ch B (Active)';
      }

      if (bound) {
        statusEl.textContent = `App Bound (${relayState.host}:${relayState.port})`;
        badgeEl.textContent = 'BOUND';
      } else if (running) {
        statusEl.textContent = `Listening ${relayState.host}:${relayState.port}`;
        badgeEl.textContent = 'SCAN QR';
      } else {
        statusEl.textContent = 'Relay Stopped';
        badgeEl.textContent = 'OFFLINE';
      }

      if (running && !bound && relayState.qrDataUrl) {
        qrImg.src = relayState.qrDataUrl;
        qrHint.textContent = `Scan in DG-LAB App → Socket Control (${relayState.host}:${relayState.port})`;
        qrBox.hidden = false;
      } else {
        qrBox.hidden = true;
      }

      const effA = Math.min(tuning.capA, st.maxA || 200);
      const effB = Math.min(tuning.capB, st.maxB || 200);
      const flrA = Math.min(tuning.floorA, effA);
      const flrB = Math.min(tuning.floorB, effB);
      valAEl.textContent = `${st.a} · Flr ${flrA} / Cap ${effA}`;
      valBEl.textContent = `${st.b} · Flr ${flrB} / Cap ${effB}`;
    }

    function zeroFlush(customHud = '') {
      armed = false;
      lastSentA = 0;
      lastSentB = 0;
      hasSentOnce = false;
      avgA = 0;
      avgB = 0;
      envA = 0;
      envB = 0;
      hotMsA = 0;
      hotMsB = 0;
      resetPatternState(customHud);
      if (testTimer) { clearTimeout(testTimer); testTimer = 0; }
      barAEl.style.width = '0%';
      barBEl.style.width = '0%';
      limLedEl.classList.remove('active');
      if (api && relayState.bound) {
        api.clear(1);
        api.clear(2);
        api.sendStrength(1, 0, 2);
        api.sendStrength(2, 0, 2);
      }
      updateUi();
    }

    function fireTestPulse(chNum) {
      if (!api || !relayState.bound || armed) return;
      if (testTimer) { clearTimeout(testTimer); testTimer = 0; }
      const st = relayState.strength || { maxA: 200, maxB: 200 };
      const cap = chNum === 1 ? Math.min(tuning.capA, st.maxA || 200) : Math.min(tuning.capB, st.maxB || 200);
      const flr = chNum === 1 ? Math.min(tuning.floorA, cap) : Math.min(tuning.floorB, cap);
      const testStr = flr > 0 ? flr : Math.max(1, Math.round(cap * 0.5));
      const feel = FEEL_PRESETS[tuning.feel] || FEEL_PRESETS.balanced;
      const midP = tuning.mode === 'kegel' ? 24 : Math.round((feel.minP + feel.maxP) / 2);
      const hex = buildPulseHex([midP, midP, midP, midP], [35, 55, 55, 35]);

      api.clear(chNum);
      api.sendStrength(chNum, testStr, 2);
      api.sendPulse(chNum === 1 ? 'A' : 'B', [hex, hex, hex, hex, hex, hex]);

      const bar = chNum === 1 ? barAEl : barBEl;
      bar.style.width = '50%';
      testTimer = window.setTimeout(() => {
        testTimer = 0;
        bar.style.width = '0%';
        if (!armed && relayState.bound) {
          api.clear(chNum);
          api.sendStrength(chNum, 0, 2);
        }
      }, 650);
    }

    const unsub = api?.onEvent?.((ev) => {
      if (destroyed || !ev) return;
      if (ev.type === 'feedback') {
        if (tuning.mode === 'tease') triggerManualEdge();
        return;
      }
      if (ev.type === 'civet' && ev.civet) {
        relayState = { ...relayState, civet: ev.civet };
        const rawP = Number(ev.civet.pressure) || 0;
        // Normalize raw pressure (supports 0-1, 0-100%, or 0-1000+ sensor scales)
        const normP = rawP > 100 ? (rawP / 1000) : (rawP > 1 ? (rawP / 100) : rawP);
        pushPressure(normP);
        if (ev.civet.edgeState === 2 && tuning.mode === 'tease') {
          triggerManualEdge();
        }
        return;
      }
      relayState = { ...relayState, ...ev };
      if (ev.ips) populateIps(ev.ips, ev.host);
      updateUi();
    });

    if (api?.getState) {
      api.getState().then((st) => {
        if (destroyed || !st) return;
        relayState = st;
        if (st.ips) populateIps(st.ips, st.host);
        updateUi();
      }).catch(() => {});
    }

    toggleBtn.addEventListener('click', async () => {
      if (!api) { statusEl.textContent = 'Relay bridge unavailable'; return; }
      try {
        if (relayState.running) {
          zeroFlush();
          relayState = await api.stop();
        } else {
          relayState = await api.start({ host: ipSel.value || undefined, port: 9999 });
        }
        if (relayState.ips) populateIps(relayState.ips, relayState.host);
        updateUi();
      } catch (err) {
        statusEl.textContent = `Relay error: ${err?.message || err}`;
      }
    });

    armBtn.addEventListener('click', () => {
      if (!relayState.bound) return;
      if (armed) {
        zeroFlush();
      } else {
        resetPatternState();
        armed = true;
        updateUi();
      }
    });
    stopBtn.addEventListener('click', () => zeroFlush());
    testABtn.addEventListener('click', () => fireTestPulse(1));
    testBBtn.addEventListener('click', () => fireTestPulse(2));

    modeSel.addEventListener('change', () => {
      tuning.mode = modeSel.value;
      persistTuning();
      if (armed) zeroFlush('Mode changed — Arm to start');
      else { resetPatternState(); updateUi(); }
    });

    targetChSel.addEventListener('change', () => { tuning.targetCh = targetChSel.value; persistTuning(); updateUi(); });
    kegelProgSel.addEventListener('change', () => { tuning.kegelProg = kegelProgSel.value; persistTuning(); resetPatternState(); updateUi(); });
    paceEl.addEventListener('input', () => { tuning.pace = clamp(Number(paceEl.value), 10, 100); persistTuning(); updateUi(); });
    milkAudioChk.addEventListener('change', () => { tuning.milkingAudio = milkAudioChk.checked; persistTuning(); updateUi(); });
    rouletteMaxEl.addEventListener('input', () => { tuning.rouletteMaxSec = clamp(Number(rouletteMaxEl.value), 10, 90); persistTuning(); updateUi(); });

    profSel.addEventListener('change', () => {
      const name = profSel.value;
      if (!name || !profiles[name]) return;
      profNameEl.value = name;
      Object.assign(tuning, DEFAULT_TUNING, profiles[name]);
      syncControlsFromTuning();
      persistTuning();
      resetPatternState();
      updateUi();
    });

    saveProfBtn.addEventListener('click', () => {
      const raw = (profNameEl.value || profSel.value || 'My Tuning').trim();
      if (!raw) return;
      profiles[raw] = { ...tuning };
      saveJson(PROFILES_KEY, profiles);
      profNameEl.value = raw;
      populateProfiles(raw);
    });

    delProfBtn.addEventListener('click', () => {
      const name = profSel.value;
      if (!name || !profiles[name]) return;
      delete profiles[name];
      saveJson(PROFILES_KEY, profiles);
      populateProfiles('');
    });

    routeSel.addEventListener('change', () => { tuning.routing = routeSel.value; persistTuning(); updateUi(); });
    feelSel.addEventListener('change', () => { tuning.feel = feelSel.value; persistTuning(); updateUi(); });
    curveSel.addEventListener('change', () => { tuning.curve = curveSel.value; persistTuning(); updateUi(); });
    breatheSel.addEventListener('change', () => { tuning.breathe = breatheSel.value; persistTuning(); updateUi(); });

    cutoffEl.addEventListener('input', () => { tuning.bassCutoff = clamp(Number(cutoffEl.value), 60, 350); persistTuning(); updateUi(); });
    beatFocusEl.addEventListener('input', () => { tuning.beatFocus = clampF(Number(beatFocusEl.value) / 100, 0, 1); persistTuning(); updateUi(); });
    releaseEl.addEventListener('input', () => { tuning.releaseMs = clamp(Number(releaseEl.value), 40, 400); persistTuning(); updateUi(); });

    limBtn.addEventListener('click', () => {
      tuning.limiterOn = !tuning.limiterOn;
      if (!tuning.limiterOn) limLedEl.classList.remove('active');
      persistTuning();
      updateUi();
    });

    boostEl.addEventListener('input', () => { tuning.boost = clampF(Number(boostEl.value) / 100, 1, 4); persistTuning(); updateUi(); });
    ceilEl.addEventListener('input', () => { tuning.ceiling = clampF(Number(ceilEl.value) / 100, 0.2, 1); persistTuning(); updateUi(); });
    gateEl.addEventListener('input', () => { tuning.gate = clampF(Number(gateEl.value) / 100, 0, 0.25); persistTuning(); updateUi(); });

    floorAEl.addEventListener('input', () => {
      tuning.floorA = clamp(Number(floorAEl.value), 0, tuning.capA);
      floorAEl.value = String(tuning.floorA);
      persistTuning();
      updateUi();
    });
    capAEl.addEventListener('input', () => {
      tuning.capA = clamp(Number(capAEl.value), 0, 200);
      if (tuning.floorA > tuning.capA) { tuning.floorA = tuning.capA; floorAEl.value = String(tuning.floorA); }
      persistTuning();
      updateUi();
    });
    floorBEl.addEventListener('input', () => {
      tuning.floorB = clamp(Number(floorBEl.value), 0, tuning.capB);
      floorBEl.value = String(tuning.floorB);
      persistTuning();
      updateUi();
    });
    capBEl.addEventListener('input', () => {
      tuning.capB = clamp(Number(capBEl.value), 0, 200);
      if (tuning.floorB > tuning.capB) { tuning.floorB = tuning.capB; floorBEl.value = String(tuning.floorB); }
      persistTuning();
      updateUi();
    });

    function routeStandalone(primaryVal, altVal, primaryFreq, altFreq) {
      if (tuning.targetCh === 'a') return { valA: primaryVal, valB: 0, freqA: primaryFreq, freqB: 40 };
      if (tuning.targetCh === 'b') return { valA: 0, valB: primaryVal, freqA: 40, freqB: primaryFreq };
      if (tuning.targetCh === 'alt') return { valA: primaryVal, valB: altVal, freqA: primaryFreq, freqB: altFreq };
      return { valA: primaryVal, valB: primaryVal, freqA: primaryFreq, freqB: primaryFreq };
    }

    function stepStandaloneMode(dtMs) {
      modeClockMs += dtMs;
      const ceilScale = tuning.limiterOn ? clampF(tuning.ceiling, 0.2, 1) : 1;

      if (tuning.mode === 'kegel') {
        const prog = KEGEL_PROGRAMS[tuning.kegelProg] || KEGEL_PROGRAMS.endurance;
        const holdDur = Array.isArray(prog.holds)
          ? (prog.holds[Math.min(kegelState.rep - 1, prog.holds.length - 1)] || 4000)
          : prog.hold;
        kegelState.elapsed += dtMs;

        let val = 0;
        let phaseDur = prog.rampUp;
        if (kegelState.phase === 'rampUp') {
          phaseDur = prog.rampUp;
          val = clampF(kegelState.elapsed / Math.max(100, phaseDur), 0, 1);
          hudText = `RAMP UP · ${((phaseDur - kegelState.elapsed) / 1000).toFixed(1)}s · Rep ${kegelState.rep}/${prog.reps}`;
          if (kegelState.elapsed >= phaseDur) { kegelState.phase = 'hold'; kegelState.elapsed = 0; }
        } else if (kegelState.phase === 'hold') {
          phaseDur = holdDur;
          val = 1;
          hudText = `SQUEEZE · ${((phaseDur - kegelState.elapsed) / 1000).toFixed(1)}s · Rep ${kegelState.rep}/${prog.reps}`;
          if (kegelState.elapsed >= phaseDur) { kegelState.phase = 'rampDown'; kegelState.elapsed = 0; }
        } else if (kegelState.phase === 'rampDown') {
          phaseDur = prog.rampDown;
          val = clampF(1 - kegelState.elapsed / Math.max(100, phaseDur), 0, 1);
          hudText = `RELEASE · ${((phaseDur - kegelState.elapsed) / 1000).toFixed(1)}s · Rep ${kegelState.rep}/${prog.reps}`;
          if (kegelState.elapsed >= phaseDur) { kegelState.phase = 'rest'; kegelState.elapsed = 0; }
        } else {
          phaseDur = prog.rest;
          val = 0;
          hudText = `REST · ${((phaseDur - kegelState.elapsed) / 1000).toFixed(1)}s · Rep ${kegelState.rep}/${prog.reps}`;
          if (kegelState.elapsed >= phaseDur) {
            kegelState.rep += 1;
            kegelState.phase = 'rampUp';
            kegelState.elapsed = 0;
            if (kegelState.rep > prog.reps) {
              zeroFlush(`Set Complete (${prog.reps} reps) — Auto-Stopped`);
              return { done: true };
            }
          }
        }
        const scaled = val * ceilScale;
        const freq = clamp(28 - scaled * 8, 20, 28); // 35-50 Hz NMES sweet spot
        return { ...routeStandalone(scaled, scaled, freq, freq), limiting: false };
      }

      if (tuning.mode === 'relax') {
        const periodMs = 12000 - (tuning.pace / 100) * 8000; // 4s - 12s breath cycle
        phaseAngle = (phaseAngle + (dtMs / periodMs) * Math.PI * 2) % (Math.PI * 2);
        const waveA = (0.5 - 0.5 * Math.cos(phaseAngle)) * 0.65 * ceilScale;
        const waveB = (0.5 - 0.5 * Math.cos(phaseAngle + Math.PI)) * 0.65 * ceilScale;
        const freqA = clamp(240 - waveA * 85, 150, 240); // slow 4-6.5 Hz massage
        const freqB = clamp(240 - waveB * 85, 150, 240);
        hudText = phaseAngle < Math.PI ? 'RELAX · Inhale Swell' : 'RELAX · Exhale Release';
        return { ...routeStandalone(waveA, waveB, freqA, freqB), limiting: false };
      }

      if (tuning.mode === 'tease') {
        teaseState.elapsed += dtMs;
        const speed = 1.4 - (tuning.pace / 100) * 0.8;
        const upper = clampF(tuning.teaseUpper || 0.78, 0.4, 0.95);
        const lower = clampF(tuning.teaseLower || (upper - 0.30), 0.15, upper - 0.12);

        const TEASE_PATTERNS = ['creep', 'staircase', 'surge', 'pulse', 'fakeout', 'flutter'];
        const TEASE_PATTERN_LABELS = {
          creep: 'Slow Creep',
          staircase: 'Staircase',
          surge: 'Surge',
          pulse: 'Rhythmic Pulse',
          fakeout: 'Fake-Out',
          flutter: 'Edge Flutter'
        };
        const HOVER_STYLES = ['wobble', 'flutter', 'hold', 'snapback'];
        const pickDifferent = (list, prev) => {
          const pool = list.filter((x) => x !== prev);
          return pool[Math.floor(Math.random() * pool.length)] || list[0];
        };

        // 1. Update filtered pressure telemetry (350 ms EMA + 500 ms watchdog)
        const nowTs = Date.now();
        const liveFresh = (nowTs - pressureState.lastLiveTs) <= 500;
        const targetP = liveFresh
          ? clampF((Number(pressureState.raw) || 0) - (Number(pressureState.baseline) || 0), 0, 1)
          : clampF(Number(pressureState.simVal) || 0, 0, 1);
        const emaAlpha = 1 - Math.exp(-dtMs / 350);
        pressureState.prevEma = Number.isFinite(pressureState.ema) ? pressureState.ema : 0;
        pressureState.ema = pressureState.prevEma + (targetP - pressureState.prevEma) * emaAlpha;
        pressureState.slope = (pressureState.ema - pressureState.prevEma) / Math.max(0.01, dtMs / 1000);
        const pVal = Number.isFinite(pressureState.ema) ? pressureState.ema : 0;
        const pSlope = Number.isFinite(pressureState.slope) ? pressureState.slope : 0;
        if (liveFresh && teaseSimValEl) teaseSimValEl.textContent = `${Math.round(pVal * 100)}%`;

        // 2. Optional music coupling & chorus restraint (shapeSignal returns { value, limiting })
        let musicEnv = 0;
        let musicActive = false;
        if (tuning.teaseAudio) {
          const an = findAnalysers();
          const audioEl = document.querySelector('audio');
          if (an && (!audioEl || (!audioEl.paused && !audioEl.ended))) {
            if (!freqBuf || freqBuf.length !== an.L.frequencyBinCount) {
              freqBuf = new Uint8Array(an.L.frequencyBinCount);
            }
            const bands = sampleBandEnergy(an.L, freqBuf, tuning.bassCutoff || 140);
            const bassE = Number.isFinite(bands?.bass) ? bands.bass : 0;
            const midE = Number.isFinite(bands?.midHigh) ? bands.midHigh : 0;
            const rawEnv = clampF(bassE * 0.65 + midE * 0.35, 0, 1);
            const shaped = shapeSignal(rawEnv, tuning);
            musicEnv = clampF(Number.isFinite(shaped?.value) ? shaped.value : 0, 0, 1);
            musicActive = true;
          }
        }

        // Closed-loop edge trigger (threshold OR rapid dP/dt rise)
        const edgeTriggered = teaseState.phase !== 'pause' && (pVal >= upper || (pVal >= upper * 0.72 && pSlope >= 0.55));
        if (edgeTriggered) {
          teaseState.phase = 'pause';
          teaseState.elapsed = 0;
          teaseState.dur = randRange(3500, 8000) * speed;
          teaseState.ghostAt = -1;
        }

        const pat = teaseState.pattern || 'creep';
        const patLabel = TEASE_PATTERN_LABELS[pat] || 'Climbing';
        const cyc = teaseState.cycle || 1;
        let val = 0;
        let valAlt = 0;
        let freqOffsetA = 0;
        let freqOffsetB = 0;

        if (teaseState.phase === 'climb') {
          const p = clampF(teaseState.elapsed / Math.max(500, teaseState.dur), 0, 1);
          let shape = 0;
          let shapeAlt = 0;

          if (pat === 'staircase') {
            const steps = 5;
            const idx = Math.floor(p * steps);
            const frac = (p * steps) - idx;
            const smoothStep = idx + clampF(frac / 0.22, 0, 1);
            shape = clampF(smoothStep / steps, 0, 1);
            shapeAlt = clampF((idx + 0.5) / steps, 0, 1) * (0.78 + 0.14 * Math.sin(teaseState.elapsed * 0.01));
          } else if (pat === 'surge') {
            shape = Math.pow(p, 2.55);
            shapeAlt = Math.pow(p, 1.35) * 0.65;
            freqOffsetA = Math.round((1 - p) * 14);
          } else if (pat === 'pulse') {
            const wave = 0.5 + 0.5 * Math.sin(teaseState.elapsed * 0.0085);
            const waveB = 0.5 + 0.5 * Math.sin(teaseState.elapsed * 0.0085 + Math.PI);
            const env = 0.22 + 0.78 * Math.pow(p, 1.15);
            shape = env * (0.45 + 0.55 * wave);
            shapeAlt = env * (0.45 + 0.55 * waveB);
            freqOffsetA = Math.round((wave - 0.5) * 16);
            freqOffsetB = Math.round((waveB - 0.5) * 16);
          } else if (pat === 'fakeout') {
            if (p < 0.48) {
              shape = (p / 0.48) * 0.68;
            } else if (p < 0.68) {
              const dip = (p - 0.48) / 0.20;
              shape = 0.68 - dip * 0.36;
            } else {
              const rush = (p - 0.68) / 0.32;
              shape = 0.32 + Math.pow(rush, 0.85) * 0.68;
            }
            shapeAlt = clampF(shape * 0.82 + 0.12 * Math.sin(p * Math.PI * 3), 0, 1);
          } else if (pat === 'flutter') {
            const trem = 0.84 + 0.16 * Math.sin(teaseState.elapsed * 0.038);
            shape = Math.pow(p, 1.1) * trem;
            shapeAlt = Math.pow(p, 1.1) * (0.84 + 0.16 * Math.cos(teaseState.elapsed * 0.038));
            freqOffsetA = Math.round(Math.sin(teaseState.elapsed * 0.025) * 12);
            freqOffsetB = -freqOffsetA;
          } else {
            shape = Math.pow(p, 1.4) * (0.95 + 0.05 * Math.sin(teaseState.elapsed * 0.012));
            shapeAlt = Math.pow(p, 1.2) * (0.72 + 0.18 * Math.sin(teaseState.elapsed * 0.009 + 1.4));
          }

          const base = shape * teaseState.targetPeak;
          const baseAlt = shapeAlt * teaseState.targetPeak;
          const adaptiveBoost = 1 + (0.35 - pVal) * 0.25;
          const musicScale = musicActive ? (0.55 + 0.55 * musicEnv) : 1;
          val = clampF(base * musicScale * adaptiveBoost, 0, 1);
          valAlt = clampF(baseAlt * musicScale * adaptiveBoost, 0, 1);

          if (musicActive && musicEnv > 0.78 && val > 0.55) {
            val = Math.min(val, 0.48);
            valAlt = Math.min(valAlt, 0.42);
            hudText = `TEASE #${cyc} · Chorus Restraint (${Math.round(val * 100)}%)`;
          } else {
            hudText = `TEASE #${cyc} · ${patLabel} (${Math.round(val * 100)}%${pVal > 0.02 ? ` · P:${Math.round(pVal * 100)}%` : ''})`;
          }

          if (teaseState.elapsed >= teaseState.dur) {
            teaseState.phase = 'hover';
            teaseState.elapsed = 0;
            teaseState.dur = randRange(1100, 2900) * speed;
            teaseState.hoverStyle = pickDifferent(HOVER_STYLES, teaseState.hoverStyle);
          }
        } else if (teaseState.phase === 'hover') {
          const hp = clampF(teaseState.elapsed / Math.max(400, teaseState.dur), 0, 1);
          const hStyle = teaseState.hoverStyle || 'wobble';
          let modA = 1;
          let modB = 0.85;
          let hoverLabel = 'Edging Peak';

          if (hStyle === 'flutter') {
            modA = 0.86 + 0.14 * Math.sin(teaseState.elapsed * 0.045);
            modB = 0.82 + 0.16 * Math.cos(teaseState.elapsed * 0.045);
            freqOffsetA = Math.round(Math.sin(teaseState.elapsed * 0.03) * 10);
            freqOffsetB = -freqOffsetA;
            hoverLabel = 'Flutter Edge';
          } else if (hStyle === 'hold') {
            modA = 0.98;
            modB = 0.70 + 0.25 * Math.sin(teaseState.elapsed * 0.014);
            hoverLabel = 'Peak Lock';
          } else if (hStyle === 'snapback') {
            modA = (hp > 0.35 && hp < 0.62) ? 0.52 : 0.98;
            modB = (hp > 0.35 && hp < 0.62) ? 0.45 : 0.92;
            hoverLabel = (hp > 0.35 && hp < 0.62) ? 'False Pullback' : 'Snap-Back Peak';
          } else {
            modA = 0.92 + 0.08 * Math.sin(teaseState.elapsed * 0.024);
            modB = 0.86 + 0.12 * Math.cos(teaseState.elapsed * 0.020);
          }

          const musicScale = musicActive ? (0.7 + 0.35 * musicEnv) : 1;
          val = clampF(teaseState.targetPeak * modA * musicScale, 0, 1);
          valAlt = clampF(teaseState.targetPeak * modB * musicScale, 0, 1);
          hudText = teaseState.targetPeak < 0.7
            ? `TEASE #${cyc} · Fake-Out Hover (${Math.round(val * 100)}%)`
            : `TEASE #${cyc} · ${hoverLabel} (${Math.round(val * 100)}%)`;

          if (teaseState.elapsed >= teaseState.dur) {
            teaseState.phase = 'pause';
            teaseState.elapsed = 0;
            teaseState.dur = randRange(3000, 8500) * speed;
            teaseState.ghostAt = Math.random() < 0.35 ? teaseState.dur * randRange(0.42, 0.58) : -1;
          }
        } else {
          const rem = Math.max(0, (teaseState.dur - teaseState.elapsed) / 1000);
          const waitingCool = pVal > lower;
          const ghostActive = !waitingCool
            && teaseState.ghostAt > 0
            && teaseState.elapsed >= teaseState.ghostAt
            && teaseState.elapsed <= (teaseState.ghostAt + 1150);

          if (ghostActive) {
            const gp = (teaseState.elapsed - teaseState.ghostAt) / 1150;
            val = Math.sin(gp * Math.PI) * 0.18;
            valAlt = val * 0.8;
            freqOffsetA = 20;
            freqOffsetB = 20;
            hudText = `TEASE #${cyc} · Ghost Whisper (${rem.toFixed(1)}s)`;
          } else {
            val = 0;
            valAlt = 0;
            hudText = waitingCool
              ? `TEASE #${cyc} · Cooling (P:${Math.round(pVal * 100)}% > ${Math.round(lower * 100)}%)`
              : `TEASE #${cyc} · Denied (${rem.toFixed(1)}s)`;
          }

          if (teaseState.elapsed >= teaseState.dur && !waitingCool) {
            teaseState.phase = 'climb';
            teaseState.elapsed = 0;
            teaseState.cycle = cyc + 1;
            teaseState.pattern = pickDifferent(TEASE_PATTERNS, pat);
            teaseState.dur = randRange(3200, 7200) * speed;
            teaseState.targetPeak = Math.random() < 0.25 ? randRange(0.48, 0.65) : randRange(0.86, 1.0);
            teaseState.ghostAt = -1;
          }
        }

        const safeVal = Number.isFinite(val) ? clampF(val, 0, 1) : 0;
        const safeAlt = Number.isFinite(valAlt) ? clampF(valAlt, 0, 1) : 0;
        const scaledA = safeVal * ceilScale;
        const scaledB = safeAlt * ceilScale;
        const freqA = clamp(75 - scaledA * 58 + freqOffsetA, 14, 110);
        const freqB = clamp(78 - scaledB * 58 + freqOffsetB, 14, 110);
        return { ...routeStandalone(scaledA, scaledB, freqA, freqB), limiting: false };
      }

      if (tuning.mode === 'milking') {
        let bassMod = 0;
        if (tuning.milkingAudio) {
          const an = findAnalysers();
          const audioEl = document.querySelector('audio');
          if (an && (!audioEl || (!audioEl.paused && !audioEl.ended))) {
            if (!freqBuf || freqBuf.length !== an.L.frequencyBinCount) {
              freqBuf = new Uint8Array(an.L.frequencyBinCount);
            }
            bassMod = clampF(sampleBandEnergy(an.L, freqBuf, 140).bass, 0, 1);
          }
        }
        const basePeriodMs = 4600 - (tuning.pace / 100) * 3200; // 1.4s - 4.6s
        const effPeriodMs = Math.max(850, basePeriodMs * (1 - bassMod * 0.45));
        phaseAngle = (phaseAngle + (dtMs / effPeriodMs) * Math.PI * 2) % (Math.PI * 2);

        const shape = (ang) => {
          const s = 0.5 - 0.5 * Math.cos(ang);
          return Math.pow(s, 0.85);
        };
        const depth = tuning.milkingAudio ? (0.45 + 0.55 * bassMod) : 1;
        const wA = shape(phaseAngle) * depth * ceilScale;
        const wB = shape(phaseAngle + Math.PI) * depth * ceilScale;
        const fA = clamp(85 - wA * 69, 14, 90);
        const fB = clamp(85 - wB * 69, 14, 90);
        hudText = tuning.milkingAudio
          ? `MILKING · Bass Sync (${Math.round(bassMod * 100)}%)`
          : `MILKING · ${(effPeriodMs / 1000).toFixed(1)}s wave`;
        return { ...routeStandalone(wA, wB, fA, fB), limiting: false };
      }

      // Roulette mode
      rouletteState.elapsed += dtMs;
      let val = 0;
      if (rouletteState.phase === 'wait') {
        val = 0;
        hudText = `ROULETTE · Armed & Waiting… (max ${tuning.rouletteMaxSec}s)`;
        if (rouletteState.elapsed >= rouletteState.dur) {
          rouletteState.phase = 'burst';
          rouletteState.elapsed = 0;
          rouletteState.dur = randRange(1200, 2800);
          rouletteState.burstPeak = randRange(0.7, 1.0);
        }
      } else {
        const p = clampF(rouletteState.elapsed / Math.max(300, rouletteState.dur), 0, 1);
        const env = p < 0.15 ? (p / 0.15) : (p > 0.8 ? (1 - p) / 0.2 : 1);
        val = env * rouletteState.burstPeak * ceilScale;
        hudText = 'ROULETTE · SURPRISE BURST!';
        if (rouletteState.elapsed >= rouletteState.dur) {
          rouletteState.phase = 'wait';
          rouletteState.elapsed = 0;
          rouletteState.dur = randRange(5000, Math.max(10000, tuning.rouletteMaxSec * 1000));
        }
      }
      const freq = clamp(45 - val * 28, 14, 55);
      return { ...routeStandalone(val, val, freq, freq), limiting: false };
    }

    const avgAlpha = 1 - Math.exp(-25 / 750);

    // 25 ms sampler -> 100 ms pulse-A / pulse-B hex frames + strength updates
    sampleTimer = window.setInterval(() => {
      if (destroyed || !armed || !relayState.bound || !api) return;

      let valA = 0;
      let valB = 0;
      let freqA = 30;
      let freqB = 30;
      let limiting = false;

      if (tuning.mode === 'music') {
        const audioEl = document.querySelector('audio');
        if (audioEl && (audioEl.paused || audioEl.ended)) {
          zeroFlush();
          return;
        }
        const an = findAnalysers();
        let rawA = 0;
        let rawB = 0;
        if (an) {
          if (tuning.routing === 'split') {
            if (!freqBuf || freqBuf.length !== an.L.frequencyBinCount) {
              freqBuf = new Uint8Array(an.L.frequencyBinCount);
            }
            const bands = sampleBandEnergy(an.L, freqBuf, tuning.bassCutoff);
            rawA = bands.bass;
            rawB = bands.midHigh;
          } else {
            if (!bufL || bufL.length !== an.L.fftSize) bufL = new Float32Array(an.L.fftSize);
            if (!bufR || bufR.length !== an.R.fftSize) bufR = new Float32Array(an.R.fftSize);
            rawA = sampleRms(an.L, bufL);
            rawB = sampleRms(an.R, bufR);
          }
        }

        avgA += (rawA - avgA) * avgAlpha;
        avgB += (rawB - avgB) * avgAlpha;
        const transA = Math.max(0, (rawA - avgA * 0.85) * 2.4);
        const transB = Math.max(0, (rawB - avgB * 0.85) * 2.4);
        const bf = clampF(tuning.beatFocus, 0, 1);
        const mixedA = rawA * (1 - bf) + transA * bf;
        const mixedB = rawB * (1 - bf) + transB * bf;

        const relAlpha = 1 - Math.exp(-25 / Math.max(40, tuning.releaseMs));
        envA = mixedA >= envA ? mixedA : envA + (mixedA - envA) * relAlpha;
        envB = mixedB >= envB ? mixedB : envB + (mixedB - envB) * relAlpha;

        const procA = shapeSignal(envA, tuning);
        const procB = shapeSignal(envB, tuning);
        valA = procA.value;
        valB = procB.value;
        limiting = procA.limiting || procB.limiting;

        hotMsA = valA > 0.55 ? Math.min(6000, hotMsA + 25) : Math.max(0, hotMsA - 60);
        hotMsB = valB > 0.55 ? Math.min(6000, hotMsB + 25) : Math.max(0, hotMsB - 60);
        valA = applySustainRelief(valA, hotMsA, tuning.breathe);
        valB = applySustainRelief(valB, hotMsB, tuning.breathe);

        const feel = FEEL_PRESETS[tuning.feel] || FEEL_PRESETS.balanced;
        if (tuning.targetCh === 'a') {
          valA = Math.max(valA, valB);
          valB = 0;
          freqA = clamp(feel.maxP - valA * (feel.maxP - feel.minP), 10, 240);
          freqB = 40;
        } else if (tuning.targetCh === 'b') {
          valB = Math.max(valA, valB);
          valA = 0;
          freqA = 40;
          freqB = clamp(feel.maxP - valB * (feel.maxP - feel.minP), 10, 240);
        } else {
          freqA = clamp(feel.maxP - valA * (feel.maxP - feel.minP), 10, 240);
          freqB = clamp(feel.maxP - valB * (feel.maxP - feel.minP), 10, 240);
        }
      } else {
        const res = stepStandaloneMode(25);
        if (res.done) return;
        valA = res.valA;
        valB = res.valB;
        freqA = res.freqA;
        freqB = res.freqB;
        limiting = res.limiting;
      }

      subIntA[subIdx] = clamp(valA * 100, 0, 100);
      subIntB[subIdx] = clamp(valB * 100, 0, 100);
      subFreqA[subIdx] = freqA;
      subFreqB[subIdx] = freqB;
      subIdx++;

      if (subIdx >= 4) {
        subIdx = 0;
        if (tuning.mode !== 'music') modeHud.textContent = hudText;

        const st = relayState.strength || { maxA: 200, maxB: 200 };
        const capA = Math.min(tuning.capA, st.maxA || 200);
        const capB = Math.min(tuning.capB, st.maxB || 200);
        const flrA = Math.min(tuning.floorA, capA);
        const flrB = Math.min(tuning.floorB, capB);

        let targetA = valA <= 0.005 ? 0 : clamp(flrA + valA * Math.max(0, capA - flrA), 0, capA);
        let targetB = valB <= 0.005 ? 0 : clamp(flrB + valB * Math.max(0, capB - flrB), 0, capB);

        let slewHit = false;
        if (tuning.limiterOn) {
          const maxStepA = Math.max(4, Math.ceil(capA * 0.25));
          const maxStepB = Math.max(4, Math.ceil(capB * 0.25));
          if (targetA > lastSentA + maxStepA) { targetA = lastSentA + maxStepA; slewHit = true; }
          if (targetB > lastSentB + maxStepB) { targetB = lastSentB + maxStepB; slewHit = true; }
        }

        limLedEl.classList.toggle('active', limiting || slewHit);
        barAEl.style.width = `${Math.round(valA * 100)}%`;
        barBEl.style.width = `${Math.round(valB * 100)}%`;

        if (!hasSentOnce || targetA !== lastSentA) {
          lastSentA = targetA;
          api.sendStrength(1, targetA, 2);
        }
        if (!hasSentOnce || targetB !== lastSentB) {
          lastSentB = targetB;
          api.sendStrength(2, targetB, 2);
        }
        hasSentOnce = true;
        api.sendPulse('A', [buildPulseHex(subFreqA, subIntA)]);
        api.sendPulse('B', [buildPulseHex(subFreqB, subIntB)]);
      }
    }, 25);

    container.__coyoteStop = () => {
      destroyed = true;
      if (sampleTimer) { clearInterval(sampleTimer); sampleTimer = 0; }
      if (testTimer) { clearTimeout(testTimer); testTimer = 0; }
      if (typeof unsub === 'function') unsub();
      zeroFlush();
    };

    populateProfiles();
    syncControlsFromTuning();
    resetPatternState();
    updateUi();
  }

  function unmount(container) {
    if (container && typeof container.__coyoteStop === 'function') {
      container.__coyoteStop();
      delete container.__coyoteStop;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({
    id: 'coyote-v3-ble',
    label: 'Coyote V3',
    pref: 'compact',
    mount,
    unmount
  });
})();
