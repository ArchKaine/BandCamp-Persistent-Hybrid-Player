/* ============================================================================
 * OmniDeck Studio v5 — Core DSP Helpers & Pure Math Module (deck-dsp.js)
 * Loaded before deck.js; exposes window.OmniDeckDspCore
 * ============================================================================ */
(() => {
  'use strict';

  const GLUE_MODES = ['off', 'tape', 'tube', 'console'];
  const GLUE_DOMAIN = 4.0;
  const GLUE_CURVE_CACHE = {};

  function getGlueCurve(mode) {
    const key = (mode === 'tube' || mode === 'console') ? mode : 'tape';
    if (GLUE_CURVE_CACHE[key]) return GLUE_CURVE_CACHE[key];
    const n = 8192;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = (i * 2) / (n - 1) - 1;
      const s = u * GLUE_DOMAIN;
      let y = 0;
      if (key === 'tape') {
        // Symmetric odd-harmonic soft saturation: y(0)=0, dy/ds(0)=1
        y = Math.tanh(s);
      } else if (key === 'tube') {
        // Asymmetric biased tanh (warm 2nd + soft 3rd): y(0)=0, dy/ds(0)=1
        const bias = 0.24;
        const y0 = Math.tanh(bias);
        const slope0 = 1 - y0 * y0;
        y = (Math.tanh(s + bias) - y0) / slope0;
      } else {
        // Console transformer sheen (gentle asymmetric atan): y(0)=0, dy/ds(0)=1
        const c = 0.75;
        const bias = 0.12;
        const y0 = Math.atan(c * bias);
        const slope0 = c / (1 + (c * bias) * (c * bias));
        y = (Math.atan(c * (s + bias)) - y0) / slope0;
      }
      curve[i] = y;
    }
    GLUE_CURVE_CACHE[key] = curve;
    return curve;
  }

  function getAlbumPinKey(track) {
    if (!track) return '';
    const artist = String(track.artist || '').trim().toLowerCase();
    const album = String(track.albumTitle || track.album || '').trim().toLowerCase();
    if (!album && !artist) return '';
    return `${artist}::${album || String(track.title || '').trim().toLowerCase()}`;
  }

  function pickAutoEqPreset(genreText, customMap = {}, ctx = {}) {
    const raw = String(genreText || '').trim();
    if (!raw) return 'Flat';
    const lower = raw.toLowerCase();
    const builtinPresets = ctx.builtinPresets || {};
    const customPresets = ctx.customPresets || {};
    const genreRules = Array.isArray(ctx.genreRules) ? ctx.genreRules : [];

    // 1. User-defined plain-text/substring overrides (safe, no raw regex footguns)
    if (customMap && typeof customMap === 'object') {
      for (const [needle, presetName] of Object.entries(customMap)) {
        const key = String(needle || '').trim().toLowerCase();
        if (!key) continue;
        if (lower.includes(key) && (builtinPresets[presetName] || customPresets[presetName])) {
          return presetName;
        }
      }
    }

    // 2. Token-aware scoring across comma / slash / pipe / semicolon genre lists
    const tokens = lower.split(/[,/|;]+/).map((t) => t.trim()).filter(Boolean);
    const scores = new Map();
    for (const tok of tokens) {
      const rule = genreRules.find((r) => r.re.test(tok));
      if (rule) scores.set(rule.preset, (scores.get(rule.preset) || 0) + 2);
    }
    if (scores.size) {
      return [...scores.entries()].sort((a, b) => b[1] - a[1])[0][0];
    }

    const fallbackRule = genreRules.find((r) => r.re.test(lower));
    return fallbackRule ? fallbackRule.preset : 'Flat';
  }

  const CONTOUR_MODES = ['off', 'auto', 'mild', 'deep'];

  function getLoudnessGuardPrefs(dspPrefs) {
    const def = {
      autoLevel: true,
      liveRide: true,
      targetLufs: -14,
      unscannedTrimDb: 0,
      limiterEnabled: true,
      limiterThreshold: -2.0,
      limiterRatio: 12,
      limiterKnee: 6,
      limiterRelease: 0.15
    };
    const saved = (dspPrefs && typeof dspPrefs.loudnessGuard === 'object' && dspPrefs.loudnessGuard) ? dspPrefs.loudnessGuard : {};
    return { ...def, ...saved };
  }

  function computeReplayGainForTrack(track, ctx = {}) {
    const deckPrefs = ctx.deckPrefs || {};
    const dspPrefs = ctx.dspPrefs || {};
    const mode = deckPrefs.replayGainMode || 'off';
    const lg = getLoudnessGuardPrefs(dspPrefs);
    let lin = 1.0;
    let trimDb = 0;
    let source = 'off';

    if (lg.autoLevel && track) {
      const target = Number(lg.targetLufs ?? -14);
      const trackLufs = Number.isFinite(Number(track.lufs)) && Number(track.lufs) < 0 ? Number(track.lufs) : null;
      const rgDb = typeof track.rgTrackGain === 'number' ? track.rgTrackGain : (typeof track.rgAlbumGain === 'number' ? track.rgAlbumGain : null);
      let gainDb = null;
      if (trackLufs !== null) {
        gainDb = Math.max(-18, Math.min(6, target - trackLufs));
        source = `LUFS (${trackLufs.toFixed(1)})`;
      } else if (rgDb !== null) {
        gainDb = Math.max(-18, Math.min(6, rgDb + (target + 18)));
        source = 'ReplayGain';
      } else {
        gainDb = Number(lg.unscannedTrimDb || 0);
        source = 'Unscanned';
      }
      lin = Math.pow(10, gainDb / 20);
      const tpDb = Number.isFinite(Number(track.truePeak ?? track.true_peak)) ? Number(track.truePeak ?? track.true_peak) : null;
      if (tpDb !== null) {
        const tpLin = Math.pow(10, tpDb / 20);
        if (tpLin > 0 && lin * tpLin > 0.98) lin = 0.98 / tpLin;
      }
      lin = Math.max(0.05, Math.min(2.5, lin));
      trimDb = 20 * Math.log10(lin);
    } else if (mode !== 'off' && track) {
      let gainDb = null;
      let peak = null;
      if (mode === 'album') {
        gainDb = typeof track.rgAlbumGain === 'number' ? track.rgAlbumGain : (typeof track.rgTrackGain === 'number' ? track.rgTrackGain : null);
        peak = typeof track.rgAlbumPeak === 'number' ? track.rgAlbumPeak : (typeof track.rgTrackPeak === 'number' ? track.rgTrackPeak : null);
      } else {
        gainDb = typeof track.rgTrackGain === 'number' ? track.rgTrackGain : (typeof track.rgAlbumGain === 'number' ? track.rgAlbumGain : null);
        peak = typeof track.rgTrackPeak === 'number' ? track.rgTrackPeak : (typeof track.rgAlbumPeak === 'number' ? track.rgAlbumPeak : null);
      }
      if (gainDb !== null) {
        const preampDb = Number(deckPrefs.replayGainPreamp || 0);
        lin = Math.pow(10, (gainDb + preampDb) / 20);
        if (deckPrefs.replayGainPreventClip !== false && peak && peak > 0 && lin * peak > 1.0) {
          lin = 1.0 / peak;
        }
        lin = Math.max(0.05, Math.min(4.0, lin));
        trimDb = 20 * Math.log10(lin);
        source = 'RG';
      } else {
        const untaggedDb = Number(deckPrefs.replayGainUntaggedPreamp || 0);
        lin = Math.pow(10, untaggedDb / 20);
        lin = Math.max(0.05, Math.min(4.0, lin));
        trimDb = 20 * Math.log10(lin);
        source = 'RG-untagged';
      }
    }
    return { lin, trimDb, source };
  }

  function getContourMode(eqState = {}) {
    if (CONTOUR_MODES.includes(eqState.contourMode)) return eqState.contourMode;
    if (eqState.loudness) return 'auto';
    return 'off';
  }

  function computeLoudnessContourDb(ctx = {}) {
    const eqState = ctx.eqState || {};
    const prefs = ctx.prefs || {};
    const sysVolumeInfo = ctx.sysVolumeInfo || { supported: false, volume: 1.0, muted: false };
    const mode = getContourMode(eqState);
    if (mode === 'off' || prefs.muted || (mode === 'auto' && sysVolumeInfo.supported && sysVolumeInfo.muted)) {
      return { lowDb: 0, highDb: 0 };
    }
    if (mode === 'mild') return { lowDb: 3.5, highDb: 1.5 };
    if (mode === 'deep') return { lowDb: 6.5, highDb: 2.8 };

    // AUTO: combine KDE/PipeWire cubic volume (60*log10) + OmniDeck app slider (20*log10)
    let attenDb = 0;
    const appVol = Math.max(0, Math.min(1, Number(prefs.volume ?? 0.85)));
    if (sysVolumeInfo.supported) {
      const sysVol = Math.max(0.01, Math.min(1.5, Number(sysVolumeInfo.volume ?? 1.0)));
      const sysRef = 0.75; // 75% KDE volume = reference flat; turning down blooms contour
      if (sysVol < sysRef) {
        attenDb += 60 * Math.log10(sysRef / sysVol);
      }
      if (appVol < 0.85 && appVol > 0.001) {
        attenDb += 20 * Math.log10(0.85 / appVol);
      }
    } else {
      const appRef = 0.80;
      if (appVol < appRef && appVol > 0.001) {
        attenDb += 20 * Math.log10(appRef / appVol);
      }
    }
    if (attenDb <= 0.1) return { lowDb: 0, highDb: 0 };
    return {
      lowDb: Math.min(8.5, attenDb * 0.30),
      highDb: Math.min(3.5, attenDb * 0.125)
    };
  }

  function resolveSmartAutoEqTarget(genreText, customMap = {}, ctx = {}) {
    const BUILTIN_EQ_PRESETS = ctx.builtinPresets || {};
    const eqState = { customPresets: ctx.customPresets || {} };
    const AUTO_EQ_GENRE_RULES = Array.isArray(ctx.genreRules) ? ctx.genreRules : [];
    const djGraphCache = ctx.djGraphCache || null;
    const raw = String(genreText || '').trim();
    const flat = BUILTIN_EQ_PRESETS.Flat || { preamp: 0, bands: [0,0,0,0,0,0,0,0,0,0] };
    const getCurve = (name) => eqState.customPresets?.[name] || BUILTIN_EQ_PRESETS[name] || null;
    if (!raw) return { preset: 'Flat', preamp: Number(flat.preamp || 0), bands: [...flat.bands], detail: 'Flat' };

    const lower = raw.toLowerCase();

    // 1. User-defined overrides always win cleanly
    if (customMap && typeof customMap === 'object') {
      for (const [needle, presetName] of Object.entries(customMap)) {
        const key = String(needle || '').trim().toLowerCase();
        const curve = key && lower.includes(key) ? getCurve(presetName) : null;
        if (curve) {
          return { preset: presetName, preamp: Number(curve.preamp || 0), bands: [...curve.bands], detail: `${presetName} (custom rule)` };
        }
      }
    }

    const tokens = lower.split(/[,/|;]+/).map((t) => t.trim().replace(/\s+/g, ' ')).filter(Boolean);
    const weights = new Map(); // presetName -> weight
    let viaGraph = false;
    let graphHint = '';

    for (const tok of tokens) {
      const rule = AUTO_EQ_GENRE_RULES.find((r) => r.re.test(tok));
      if (rule && getCurve(rule.preset)) {
        weights.set(rule.preset, (weights.get(rule.preset) || 0) + 1.0);
      }
    }

    // 2. If no direct rule matched, fall back to 1-hop neighbors in the library PMI Genre Graph
    if (!weights.size) {
      try {
        const graphNeighbors = (typeof djGraphCache !== 'undefined' && djGraphCache?.neighbors) ? djGraphCache.neighbors : null;
        if (graphNeighbors && graphNeighbors.size) {
          for (const tok of tokens) {
            const nbrs = graphNeighbors.get(tok);
            if (!nbrs) continue;
            for (const [nTok, pmiW] of nbrs.entries()) {
              const rule = AUTO_EQ_GENRE_RULES.find((r) => r.re.test(nTok));
              if (rule && getCurve(rule.preset)) {
                weights.set(rule.preset, (weights.get(rule.preset) || 0) + pmiW);
                if (!graphHint) graphHint = `${nTok} -> ${rule.preset}`;
                viaGraph = true;
              }
            }
          }
        }
      } catch { /* ignore */ }
    }

    // 3. Whole-string fallback
    if (!weights.size) {
      const fallbackRule = AUTO_EQ_GENRE_RULES.find((r) => r.re.test(lower));
      if (fallbackRule && getCurve(fallbackRule.preset)) {
        weights.set(fallbackRule.preset, 1.0);
      }
    }

    if (!weights.size) {
      return { preset: 'Flat', preamp: Number(flat.preamp || 0), bands: [...flat.bands], detail: 'Flat' };
    }

    const ranked = [...weights.entries()].sort((a, b) => b[1] - a[1]);
    const applyHeadroom = (bands, basePreamp) => {
      const maxBoost = Math.max(0, ...bands);
      if (maxBoost <= 1.5) return Math.round(basePreamp * 10) / 10;
      const autoCut = -Math.min(6, Math.round(maxBoost * 0.55 * 10) / 10);
      return Math.round(Math.min(basePreamp, autoCut) * 10) / 10;
    };

    if (ranked.length === 1) {
      const [name] = ranked[0];
      const c = getCurve(name) || flat;
      const bands = [...c.bands];
      return {
        preset: name,
        preamp: applyHeadroom(bands, Number(c.preamp || 0)),
        bands,
        detail: viaGraph ? `${name} (via graph: ${graphHint})` : name
      };
    }

    // Multi-genre weighted blend across top 3 matched curves
    const top = ranked.slice(0, 3);
    const totalW = top.reduce((sum, [, w]) => sum + w, 0) || 1;
    const blendedBands = new Array(10).fill(0);
    let blendedPre = 0;

    for (const [name, w] of top) {
      const c = getCurve(name) || flat;
      const share = w / totalW;
      blendedPre += Number(c.preamp || 0) * share;
      for (let i = 0; i < 10; i++) {
        blendedBands[i] += Number(c.bands[i] || 0) * share;
      }
    }
    const roundedBands = blendedBands.map((v) => Math.round(v * 10) / 10);
    const namesLabel = top.map(([n]) => n).join(' + ');
    return {
      preset: 'Custom',
      preamp: applyHeadroom(roundedBands, blendedPre),
      bands: roundedBands,
      detail: viaGraph ? `Graph Blend: ${namesLabel}` : `Blend: ${namesLabel}`
    };
  }

  function resolveEqPresetByName(name, ctx = {}) {
    const key = String(name || '').trim();
    if (!key) return null;
    const builtinPresets = ctx.builtinPresets || {};
    const customPresets = ctx.customPresets || {};
    const p = builtinPresets[key] || customPresets[key];
    if (!p || !Array.isArray(p.bands) || p.bands.length !== 10) return null;
    return {
      name: key,
      preamp: Number(p.preamp || 0),
      bands: p.bands.map((v) => Number(v || 0))
    };
  }

  function computeEqAutoGainDb(ctx = {}) {
    const eqState = ctx.eqState || {};
    if (!eqState.enabled || !eqState.autoGain) return 0;
    const fs = ctx.sampleRate || 48000;
    const eqBands = Array.isArray(ctx.eqBands) ? ctx.eqBands : [];
    const eqRmsFreqs = Array.isArray(ctx.eqRmsFreqs) ? ctx.eqRmsFreqs : [];
    const getEffectiveBandDb = ctx.getEffectiveBandDb;
    if (!eqBands.length || !eqRmsFreqs.length || typeof getEffectiveBandDb !== 'function') return 0;

    const Q = 1.4;
    const coeffs = [];
    for (let idx = 0; idx < eqBands.length; idx++) {
      const db = getEffectiveBandDb(idx);
      if (Math.abs(db) < 0.05) continue;
      const A = Math.pow(10, db / 40);
      const w0 = (2 * Math.PI * eqBands[idx].freq) / fs;
      if (w0 <= 0 || w0 >= Math.PI) continue;
      const alpha = Math.sin(w0) / (2 * Q);
      const cosW0 = Math.cos(w0);
      coeffs.push({
        b0: 1 + alpha * A,
        b1: -2 * cosW0,
        b2: 1 - alpha * A,
        a0: 1 + alpha / A,
        a1: -2 * cosW0,
        a2: 1 - alpha / A
      });
    }
    if (!coeffs.length) return 0;

    let energySum = 0;
    const n = eqRmsFreqs.length;
    for (let k = 0; k < n; k++) {
      const w = (2 * Math.PI * eqRmsFreqs[k]) / fs;
      const c1 = Math.cos(w);
      const s1 = Math.sin(w);
      const c2 = 2 * c1 * c1 - 1;
      const s2 = 2 * s1 * c1;
      let magSq = 1;
      for (let j = 0; j < coeffs.length; j++) {
        const c = coeffs[j];
        const nr = c.b0 + c.b1 * c1 + c.b2 * c2;
        const ni = -c.b1 * s1 - c.b2 * s2;
        const dr = c.a0 + c.a1 * c1 + c.a2 * c2;
        const di = -c.a1 * s1 - c.a2 * s2;
        const denom = dr * dr + di * di;
        if (denom > 1e-12) magSq *= (nr * nr + ni * ni) / denom;
      }
      energySum += magSq;
    }
    const avgEnergy = energySum / n;
    if (!(avgEnergy > 0)) return 0;
    return Math.max(-12, Math.min(6, -10 * Math.log10(avgEnergy)));
  }

  window.OmniDeckDspCore = {
    GLUE_MODES,
    GLUE_DOMAIN,
    CONTOUR_MODES,
    getGlueCurve,
    getAlbumPinKey,
    pickAutoEqPreset,
    getLoudnessGuardPrefs,
    computeReplayGainForTrack,
    getContourMode,
    computeLoudnessContourDb,
    resolveSmartAutoEqTarget,
    resolveEqPresetByName,
    computeEqAutoGainDb
  };
})();
