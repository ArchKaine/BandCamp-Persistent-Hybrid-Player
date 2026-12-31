/* ============================================================================
 * OmniDeck Studio v5 — Canvas Visualizers & Waveform Scrubber (deck-visuals.js)
 * Loaded before deck.js; exposes window.OmniDeckVisuals
 * ============================================================================ */
(() => {
  'use strict';

  function drawStereoVu(opts = {}) {
    const {
      meterEl,
      canvas,
      timeL,
      timeR,
      lowSpecActive = false,
      playing = false,
      activeAccentHex: _rawAccent = '#1da0c3',
      vuL = 0,
      vuPeakL = 0,
      vuR = 0,
      vuPeakR = 0
    } = opts;
    const activeAccentHex = resolveThemeAccent(_rawAccent);
    let lastDspMeterAt = Number(opts.lastDspMeterAt || 0);
    let lufsSmooth = Number(opts.lufsSmooth ?? -24);
    let drSmooth = Number(opts.drSmooth ?? 8);
    let vuLabelsDrawnW = Number(opts.vuLabelsDrawnW || 0);
    let vuLabelsDrawnH = Number(opts.vuLabelsDrawnH || 0);

    if (meterEl && timeL && timeR) {
      const now = performance.now();
      if (now - lastDspMeterAt > (lowSpecActive ? 1000 : 240)) {
        lastDspMeterAt = now;
        if (playing) {
          let sumSq = 0;
          let peak = 0;
          const n = Math.min(timeL.length, timeR.length);
          for (let i = 0; i < n; i++) {
            const sL = (timeL[i] - 128) / 128;
            const sR = (timeR[i] - 128) / 128;
            sumSq += (sL * sL + sR * sR) * 0.5;
            const p = Math.max(Math.abs(sL), Math.abs(sR));
            if (p > peak) peak = p;
          }
          const rms = Math.sqrt(sumSq / Math.max(1, n));
          const rmsDb = rms > 1e-5 ? 20 * Math.log10(rms) : -60;
          const peakDb = peak > 1e-5 ? 20 * Math.log10(peak) : -60;
          const lufsEst = rmsDb - 0.7;
          const drEst = Math.max(0, Math.min(24, peakDb - rmsDb));
          lufsSmooth = lufsSmooth * 0.75 + lufsEst * 0.25;
          drSmooth = drSmooth * 0.8 + drEst * 0.2;
          meterEl.textContent = `LUFS ${lufsSmooth.toFixed(1)} · DR ${Math.round(drSmooth)}`;
        } else {
          meterEl.textContent = 'LUFS — · DR —';
        }
      }
    }

    if (canvas) {
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      if (vuLabelsDrawnW !== w || vuLabelsDrawnH !== h) {
        vuLabelsDrawnW = w;
        vuLabelsDrawnH = h;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.font = 'bold 8px monospace';
        ctx.textBaseline = 'middle';
        ctx.fillText('L', 3, 5);
        ctx.fillText('R', 3, 17);
      } else {
        ctx.clearRect(14, 0, w - 14, h);
      }

      const drawBar = (y, bh, level, peak) => {
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(14, y, w - 14, bh);

        const maxW = w - 14;
        const fillW = Math.min(maxW, Math.max(0, level * maxW));
        if (fillW > 0) {
          ctx.fillStyle = level > 0.94 ? '#ef4444' : level > 0.82 ? '#f59e0b' : activeAccentHex;
          ctx.fillRect(14, y, fillW, bh);
        }
        if (peak > 0.02) {
          const px = 14 + Math.min(maxW - 3, peak * maxW);
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.fillRect(px, y, 2.5, bh);
        }
      };

      drawBar(2, 7, vuL, vuPeakL);
      drawBar(13, 7, vuR, vuPeakR);
    }

    return { lastDspMeterAt, lufsSmooth, drSmooth, vuLabelsDrawnW, vuLabelsDrawnH };
  }

  function drawShadeMeter(opts = {}) {
    const { canvas, vuL = 0, vuR = 0 } = opts;
    const activeAccentHex = resolveThemeAccent(opts.activeAccentHex);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bar = (y, level) => {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(3, y, w - 6, 6);
      const fw = Math.min(w - 6, level * (w - 6));
      if (fw > 0) {
        ctx.fillStyle = level > 0.92 ? '#ef4444' : level > 0.8 ? '#f59e0b' : activeAccentHex;
        ctx.fillRect(3, y, fw, 6);
      }
    };
    bar(4, vuL);
    bar(12, vuR);
  }

  let wfCachedW = 0;
  let wfCachedH = 0;
  let wfResizeObs = null;

  function drawWaveform(progress = 0, opts = {}) {
    let lastWaveformPct = Math.max(0, Math.min(1, Number(progress) || 0));
    const $ = opts.$ || ((id) => document.getElementById(id));
    const currentWaveformPeaks = opts.currentWaveformPeaks;
    const getCanvasDpr = opts.getCanvasDpr || ((m = 2) => Math.min(m, window.devicePixelRatio || 1));
    const activeAccentHex = resolveThemeAccent(opts.activeAccentHex);
    const state = opts.state;
    const audio = opts.audio || {};
    const deckPrefs = opts.deckPrefs || {};
    const autoDjCore = opts.autoDjCore || {};

      lastWaveformPct = Math.max(0, Math.min(1, Number(progress) || 0));
      const canvas = $('seek-waveform');
      const wrap = canvas?.parentElement;
      if (!canvas || !wrap) return;
      if (!Array.isArray(currentWaveformPeaks) || !currentWaveformPeaks.length) {
        canvas.hidden = true;
        wrap.classList.remove('has-waveform');
        return;
      }
      canvas.hidden = false;
      wrap.classList.add('has-waveform');

      if (!wfResizeObs && typeof ResizeObserver === 'function') {
        wfResizeObs = new ResizeObserver((entries) => {
          const cr = entries[0]?.contentRect;
          if (cr && cr.width >= 10 && cr.height >= 8) {
            wfCachedW = cr.width;
            wfCachedH = cr.height;
          }
        });
        wfResizeObs.observe(canvas);
      }
      if (wfCachedW < 10 || wfCachedH < 8) {
        const rect = canvas.getBoundingClientRect();
        wfCachedW = rect.width || 360;
        wfCachedH = rect.height || 26;
      }
      const dpr = getCanvasDpr(2);
      const w = Math.max(120, Math.round(wfCachedW * dpr));
      const h = Math.max(20, Math.round(wfCachedH * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);

      const accent = activeAccentHex || '#1da0c3';
      const unplayed = 'rgba(255, 255, 255, 0.22)';

      const peaks = currentWaveformPeaks;
      const count = peaks.length;
      const gap = Math.max(1, Math.round(1 * dpr));
      const barW = Math.max(1, (w - gap * (count - 1)) / count);
      const midY = h / 2;
      const splitX = lastWaveformPct * w;

      const track = state?.tracks?.[state.currentIndex];
      const dur = (audio.src && Number.isFinite(audio.duration) && audio.duration > 0)
        ? audio.duration
        : (Number(track?.duration) || 0);
      const abInfo = typeof window.__getActiveAbLoop === 'function' ? window.__getActiveAbLoop() : {};
      const markers = typeof autoDjCore.computeWaveformMarkers === 'function'
        ? autoDjCore.computeWaveformMarkers({
            peaks,
            duration: dur,
            crossfadeSec: Number(deckPrefs.crossfadeSec || 0),
            abA: abInfo?.abA ?? null,
            abB: abInfo?.abB ?? null,
            bookmarkTime: abInfo?.bookmarkTime ?? null
          })
        : null;

      // Subtle trailing dead-air outro shading
      if (markers?.deadAirStartPct !== null && markers?.deadAirStartPct !== undefined) {
        const daX = markers.deadAirStartPct * w;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.10)';
        ctx.fillRect(daX, 0, Math.max(1, w - daX), h);
      }

      for (let i = 0; i < count; i++) {
        const x = i * (barW + gap);
        const amp = Math.max(0.08, Math.min(1, peaks[i]));
        const barH = Math.max(2 * dpr, amp * (h - 4 * dpr));
        ctx.fillStyle = (x + barW * 0.5 <= splitX) ? accent : unplayed;
        ctx.fillRect(x, midY - barH / 2, barW, barH);
      }

      // Smart overlay markers: Crossfade trigger, A-B loop brackets, and Resume bookmark
      if (markers) {
        if (markers.xfStartPct !== null) {
          const xfX = Math.round(markers.xfStartPct * w);
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.lineWidth = Math.max(1, dpr);
          ctx.setLineDash([3 * dpr, 2 * dpr]);
          ctx.beginPath();
          ctx.moveTo(xfX + 0.5, 0);
          ctx.lineTo(xfX + 0.5, h);
          ctx.stroke();
          ctx.restore();
        }
        if (markers.abAPct !== null) {
          const ax = Math.round(markers.abAPct * w);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
          ctx.fillRect(ax, 0, Math.max(1.5, 1.5 * dpr), h);
        }
        if (markers.abBPct !== null) {
          const bx = Math.round(markers.abBPct * w);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
          ctx.fillRect(bx, 0, Math.max(1.5, 1.5 * dpr), h);
        }
        if (markers.bookmarkPct !== null) {
          const bmx = Math.round(markers.bookmarkPct * w);
          ctx.fillStyle = '#4ade80';
          ctx.beginPath();
          ctx.moveTo(bmx, 0);
          ctx.lineTo(bmx - 3 * dpr, 5 * dpr);
          ctx.lineTo(bmx + 3 * dpr, 5 * dpr);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

  function resolveThemeAccent(fallbackHex = '#1da0c3') {
    try {
      const el = document.body || document.documentElement;
      const cssAccent = el ? getComputedStyle(el).getPropertyValue('--accent').trim() : '';
      if (cssAccent) return cssAccent;
    } catch { /* ignore */ }
    return fallbackHex || '#1da0c3';
  }

  let eqRtaBinKey = '';
  let eqRtaBinStart = null;
  let eqRtaBinEnd = null;

  function stepEqRtaData(dtMs = 16.667, opts = {}) {
    const { audio, analyser, freqData, audioCtx, EQ_RTA_COLS, eqNormXToFreq, eqRtaSmooth, eqRtaPeaks } = opts;
    const scale = Math.min(50, Math.max(4, dtMs)) / 16.667;
    const attackAlpha = 1 - Math.pow(1 - 0.45, scale);
    const releaseAlpha = 1 - Math.pow(1 - 0.16, scale);
    const peakDrop = 0.0055 * scale;

    const playing = Boolean(audio && !audio.paused && !audio.ended);
    const canSample = playing && analyser && freqData && audioCtx;
    if (canSample) analyser.getByteFrequencyData(freqData);

    const sr = canSample ? audioCtx.sampleRate : 0;
    const fftSize = canSample ? analyser.fftSize : 0;
    const binHz = canSample ? (sr / fftSize) : 0;
    const maxIdx = freqData ? freqData.length - 1 : 0;
    if (canSample && binHz > 0) {
      const key = `${sr}:${fftSize}`;
      if (key !== eqRtaBinKey) {
        eqRtaBinKey = key;
        eqRtaBinStart = new Float32Array(EQ_RTA_COLS);
        eqRtaBinEnd = new Float32Array(EQ_RTA_COLS);
        for (let i = 0; i < EQ_RTA_COLS; i++) {
          const f0 = eqNormXToFreq(i / EQ_RTA_COLS);
          const f1 = eqNormXToFreq((i + 1) / EQ_RTA_COLS);
          const b0 = Math.max(1, Math.min(maxIdx, f0 / binHz));
          const b1 = Math.max(b0, Math.min(maxIdx, f1 / binHz));
          eqRtaBinStart[i] = b0;
          eqRtaBinEnd[i] = b1;
        }
      }
    }
    let maxEnergy = 0;

    for (let i = 0; i < EQ_RTA_COLS; i++) {
      let target = 0;
      if (canSample && binHz > 0 && eqRtaBinStart) {
        const b0 = eqRtaBinStart[i];
        const b1 = eqRtaBinEnd[i];
        if (b1 - b0 < 1.15) {
          const mid = (b0 + b1) * 0.5;
          const lo = Math.floor(mid);
          const hi = Math.min(maxIdx, lo + 1);
          const frac = mid - lo;
          target = ((freqData[lo] * (1 - frac) + freqData[hi] * frac) / 255);
        } else {
          const i0 = Math.floor(b0);
          const i1 = Math.min(maxIdx, Math.ceil(b1));
          let sum = 0;
          let peak = 0;
          const count = Math.max(1, i1 - i0 + 1);
          for (let b = i0; b <= i1; b++) {
            const v = freqData[b];
            sum += v;
            if (v > peak) peak = v;
          }
          target = (peak * 0.65 + (sum / count) * 0.35) / 255;
        }
        target = Math.pow(Math.max(0, Math.min(1, target)), 1.15);
      }

      const prev = eqRtaSmooth[i];
      const next = target > prev
        ? prev + (target - prev) * attackAlpha
        : prev + (target - prev) * releaseAlpha;
      eqRtaSmooth[i] = next < 0.002 ? 0 : next;

      if (eqRtaSmooth[i] >= eqRtaPeaks[i]) {
        eqRtaPeaks[i] = eqRtaSmooth[i];
      } else {
        eqRtaPeaks[i] = Math.max(0, eqRtaPeaks[i] - peakDrop);
      }
      if (eqRtaSmooth[i] > maxEnergy) maxEnergy = eqRtaSmooth[i];
      if (eqRtaPeaks[i] > maxEnergy) maxEnergy = eqRtaPeaks[i];
    }
    return playing || maxEnergy > 0.004;
  }

  let eqCurveResizeObs = null;
  let eqCurveCachedW = 0;
  let eqCurveCachedH = 0;
  let eqRtaGrad = null;
  let eqRtaGradKey = '';

  function drawEqCurve(fromRtaTick = false, opts = {}) {
    const {
      $,
      isEqPanelVisible,
      getCanvasDpr,
      lowSpecActive,
      eqState,
      ensureEqRtaLoop,
      EQ_BANDS,
      EQ_RTA_COLS,
      eqRtaSmooth,
      eqRtaPeaks,
      eqSoloBandIdx,
      getEffectiveBandDb
    } = opts;
    const activeAccentHex = resolveThemeAccent(opts.activeAccentHex);
    const canvas = $('eq-curve');
    if (!canvas || !isEqPanelVisible()) return;
    if (!eqCurveResizeObs && typeof ResizeObserver === 'function') {
      eqCurveResizeObs = new ResizeObserver((entries) => {
        const cr = entries[0]?.contentRect;
        if (cr && cr.width >= 10 && cr.height >= 10) {
          eqCurveCachedW = cr.width;
          eqCurveCachedH = cr.height;
        }
      });
      eqCurveResizeObs.observe(canvas);
    }
    if (!fromRtaTick || eqCurveCachedW < 10 || eqCurveCachedH < 10) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      eqCurveCachedW = rect.width;
      eqCurveCachedH = rect.height;
    }

    const dpr = getCanvasDpr(2);
    const w = Math.round(eqCurveCachedW * dpr);
    const h = Math.round(eqCurveCachedH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // Band-aligned Live RTA background layer
    const rtaStartX = w / 11;
    const rtaPlotW = w - rtaStartX;
    if (!lowSpecActive && eqState.rta !== false) {
      if (!fromRtaTick) ensureEqRtaLoop();
      // Subtle vertical band sighting guides (batched single path)
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = dpr;
      ctx.beginPath();
      for (let idx = 0; idx < EQ_BANDS.length; idx++) {
        const bx = rtaStartX + ((idx + 0.5) / 10) * rtaPlotW;
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx, h);
      }
      ctx.stroke();

      // Check if there is any RTA energy to draw
      let hasRta = false;
      for (let i = 0; i < EQ_RTA_COLS; i++) {
        if (eqRtaSmooth[i] > 0.002 || eqRtaPeaks[i] > 0.002) {
          hasRta = true;
          break;
        }
      }
      if (hasRta) {
        const topPad = 4 * dpr;
        const usableH = h - topPad;
        const gradKey = `${h}:${topPad}:${activeAccentHex}`;
        if (!eqRtaGrad || eqRtaGradKey !== gradKey) {
          eqRtaGradKey = gradKey;
          eqRtaGrad = ctx.createLinearGradient(0, topPad, 0, h);
          eqRtaGrad.addColorStop(0, activeAccentHex);
          eqRtaGrad.addColorStop(1, 'rgba(0,0,0,0)');
        }

        // Smooth filled spectrum silhouette
        ctx.beginPath();
        ctx.moveTo(rtaStartX, h);
        for (let i = 0; i < EQ_RTA_COLS; i++) {
          const x = rtaStartX + ((i + 0.5) / EQ_RTA_COLS) * rtaPlotW;
          const y = h - eqRtaSmooth[i] * usableH;
          if (i === 0) {
            ctx.lineTo(x, y);
          } else {
            const px = rtaStartX + ((i - 0.5) / EQ_RTA_COLS) * rtaPlotW;
            const py = h - eqRtaSmooth[i - 1] * usableH;
            ctx.quadraticCurveTo(px, py, (px + x) * 0.5, (py + y) * 0.5);
          }
        }
        ctx.lineTo(w, h - eqRtaSmooth[EQ_RTA_COLS - 1] * usableH);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = eqRtaGrad;
        ctx.fill();

        // Peak-hold trace
        ctx.globalAlpha = 1;
        ctx.beginPath();
        for (let i = 0; i < EQ_RTA_COLS; i++) {
          const x = rtaStartX + ((i + 0.5) / EQ_RTA_COLS) * rtaPlotW;
          const y = h - eqRtaPeaks[i] * usableH;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = Math.max(1, dpr * 0.9);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Active Alt-Hold Band Solo spotlight
    if (eqSoloBandIdx >= 0 && EQ_BANDS[eqSoloBandIdx]) {
      const colW = rtaPlotW / EQ_BANDS.length;
      const sx = rtaStartX + eqSoloBandIdx * colW;
      ctx.save();
      ctx.fillStyle = activeAccentHex;
      ctx.globalAlpha = 0.16;
      ctx.fillRect(sx, 0, colW, h);
      ctx.globalAlpha = 0.85;
      ctx.font = `bold ${Math.round(10 * dpr)}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`SOLO ${EQ_BANDS[eqSoloBandIdx].label}`, sx + colW / 2, 13 * dpr);
      ctx.restore();
    }

    // Zero dB hairline
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = dpr;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Approximate smooth curve directly from the 10 bands + preamp (works even before AudioContext starts)
    const startX = w / 11; // skip preamp column on curve
    const plotW = w - startX;
    const isShaped = eqState.enabled && (Math.abs(Number(eqState.tilt || 0)) > 0.01 || Math.abs(Number(eqState.scale ?? 100) - 100) > 0.5);
    if (isShaped) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = dpr;
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.beginPath();
      EQ_BANDS.forEach((_, idx) => {
        const x = startX + ((idx + 0.5) / 10) * plotW;
        const rawDb = Number(eqState.bands[idx] || 0);
        const y = h / 2 - (rawDb / 14) * (h / 2);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    }
    const pts = EQ_BANDS.map((_, idx) => {
      const x = startX + ((idx + 0.5) / 10) * plotW;
      const db = getEffectiveBandDb(idx);
      const y = h / 2 - (db / 14) * (h / 2);
      return { x, y };
    });

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 0; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.strokeStyle = eqState.enabled ? activeAccentHex : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2 * dpr;
    ctx.stroke();

    ctx.lineTo(last.x, h / 2);
    ctx.lineTo(pts[0].x, h / 2);
    ctx.closePath();
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = eqState.enabled ? activeAccentHex : 'rgba(255,255,255,0.12)';
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  let vizPrevAt = 0;
  let vizBarLen = 0;
  let vizBarStart = null;
  let vizBarEnd = null;
  let cachedVizGradH = 0;
  let cachedVizGradRef = null;
  let cachedSpecGrad = null;
  let cachedMirrorGrad = null;

  function resetVizClock() {
    vizPrevAt = 0;
  }

  function resetVizBins() {
    vizBarLen = 0;
  }

  function renderVizFrame(nowTs, opts = {}) {
    const {
      $,
      lowSpecActive,
      shouldPauseVizForVideo,
      isAudioPlaying,
      analyserL,
      analyserR,
      timeL,
      timeR,
      deckPrefs,
      drawShadeMeter,
      drawStereoVu,
      analyser,
      timeData,
      freqData,
      barValues,
      peakValues,
      peakHoldFrames,
      activeAccentHex,
      syncVu,
      scheduleNext
    } = opts;
    let { vuL, vuR, vuPeakL, vuPeakR } = opts;
    if (document.hidden || shouldPauseVizForVideo()) {
      vizPrevAt = 0;
      return;
    }
    const nowFrame = nowTs || performance.now();
    const dt = vizPrevAt ? Math.min(lowSpecActive ? 140 : 50, Math.max(4, nowFrame - vizPrevAt)) : 16.667;
    vizPrevAt = nowFrame;
    const scale = dt / 16.667;
    const vuDecay = Math.pow(0.84, scale);
    const vuPeakDecay = Math.pow(0.965, scale);
    const vuIdleDecay = Math.pow(0.82, scale);
    const vuIdlePeakDecay = Math.pow(0.92, scale);
    const barRiseAlpha = 1 - Math.pow(1 - 0.65, scale);
    const barFallDecay = Math.pow(0.86, scale);
    const peakFallStep = 0.02 * scale;

    const playing = isAudioPlaying();
    let anyEnergy = false;

    // Sample L/R RMS for crisp stereo VU meter
    if (playing && analyserL && analyserR && timeL && timeR) {
      analyserL.getByteTimeDomainData(timeL);
      analyserR.getByteTimeDomainData(timeR);
      let maxL = 0;
      let maxR = 0;
      for (let i = 0; i < timeL.length; i++) {
        const aL = Math.abs(timeL[i] - 128) / 128;
        const aR = Math.abs(timeR[i] - 128) / 128;
        if (aL > maxL) maxL = aL;
        if (aR > maxR) maxR = aR;
      }
      vuL = maxL > vuL ? maxL : vuL * vuDecay;
      vuR = maxR > vuR ? maxR : vuR * vuDecay;
      vuPeakL = maxL > vuPeakL ? maxL : vuPeakL * vuPeakDecay;
      vuPeakR = maxR > vuPeakR ? maxR : vuPeakR * vuPeakDecay;
      anyEnergy = true;
    } else {
      vuL *= vuIdleDecay;
      vuR *= vuIdleDecay;
      vuPeakL *= vuIdlePeakDecay;
      vuPeakR *= vuIdlePeakDecay;
      if (vuL > 0.008 || vuR > 0.008 || vuPeakL > 0.008) anyEnergy = true;
    }

    syncVu(vuL, vuR, vuPeakL, vuPeakR);

    if (deckPrefs.shaded) {
      drawShadeMeter();
      if (playing || anyEnergy) scheduleNext();
      else vizPrevAt = 0;
      return;
    }

    // Draw main stereo VU strip (reuses timeL/timeR sampled above)
    drawStereoVu();

    const mode = deckPrefs.vizMode || 'spectrum';
    const canvas = $('viz-canvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (mode === 'off') {
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
      if (playing || anyEnergy) scheduleNext();
      else vizPrevAt = 0;
      return;
    }

    if (mode === 'scope') {
      if (playing && analyser && timeData) {
        analyser.getByteTimeDomainData(timeData);
        anyEnergy = true;
      }
      const wszVis = Array.isArray(window.__wszVisColors) && window.__wszVisColors.length >= 18 ? window.__wszVisColors : null;
      const vizAccent = window.OmniDeckVisuals.resolveThemeAccent(activeAccentHex);
      ctx.strokeStyle = playing ? (wszVis?.[18] || vizAccent) : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      if (playing && timeData) {
        const step = w / (timeData.length - 1);
        const stride = lowSpecActive ? 4 : 2;
        for (let i = 0; i < timeData.length; i += stride) {
          const v = (timeData[i] - 128) / 128;
          const x = i * step;
          const y = h / 2 + v * (h * 0.44);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      } else {
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
      }
      ctx.stroke();
      if (playing || anyEnergy) scheduleNext();
      else vizPrevAt = 0;
      return;
    }

    // Frequency bar modes ('spectrum' or 'mirror')
    const bars = 32;
    if (playing && analyser && freqData) {
      analyser.getByteFrequencyData(freqData);
      anyEnergy = true;
    }

    const freqLen = freqData ? freqData.length : 0;
    if (freqLen > 0 && freqLen !== vizBarLen) {
      vizBarLen = freqLen;
      const minBin = 1;
      const maxBin = Math.floor(freqLen * 0.72);
      vizBarStart = new Int32Array(bars);
      vizBarEnd = new Int32Array(bars);
      for (let i = 0; i < bars; i++) {
        const t0 = Math.pow(i / bars, 2.05);
        const t1 = Math.pow((i + 1) / bars, 2.05);
        const b0 = Math.max(minBin, Math.floor(minBin + t0 * (maxBin - minBin)));
        const b1 = Math.max(b0 + 1, Math.floor(minBin + t1 * (maxBin - minBin)));
        vizBarStart[i] = b0;
        vizBarEnd[i] = b1;
      }
    }

    for (let i = 0; i < bars; i++) {
      let target = 0;
      if (playing && freqData && vizBarStart) {
        const b0 = vizBarStart[i];
        const b1 = vizBarEnd[i];
        let sum = 0;
        let cnt = 0;
        for (let b = b0; b < b1 && b < freqData.length; b++) {
          sum += freqData[b];
          cnt++;
        }
        target = cnt ? (sum / cnt) / 255 : 0;
        // Subtle treble tilt so modern mixes look balanced
        target = Math.min(1, target * (0.95 + (i / bars) * 0.35));
      }

      barValues[i] = target > barValues[i]
        ? barValues[i] + (target - barValues[i]) * barRiseAlpha
        : barValues[i] * barFallDecay;
      if (barValues[i] > 0.008) anyEnergy = true;

      if (barValues[i] >= peakValues[i]) {
        peakValues[i] = barValues[i];
        peakHoldFrames[i] = 18;
      } else if (peakHoldFrames[i] > 0) {
        peakHoldFrames[i] -= scale;
      } else {
        peakValues[i] = Math.max(0, peakValues[i] - peakFallStep);
      }
      if (peakValues[i] > 0.008) anyEnergy = true;
    }

    const gap = 3;
    const barW = (w - gap * (bars - 1)) / bars;
    const wszVis = Array.isArray(window.__wszVisColors) && window.__wszVisColors.length >= 18 ? window.__wszVisColors : null;
    let specGrad = null;
    let mirrorGrad = null;
    if (wszVis) {
      if (cachedVizGradH !== h || cachedVizGradRef !== wszVis) {
        cachedVizGradH = h;
        cachedVizGradRef = wszVis;
        cachedSpecGrad = ctx.createLinearGradient(0, 0, 0, h);
        for (let s = 0; s < 16; s++) {
          cachedSpecGrad.addColorStop(s / 15, wszVis[2 + s]);
        }
        cachedMirrorGrad = ctx.createLinearGradient(0, 0, 0, h);
        cachedMirrorGrad.addColorStop(0, wszVis[2]);
        cachedMirrorGrad.addColorStop(0.25, wszVis[9]);
        cachedMirrorGrad.addColorStop(0.5, wszVis[17]);
        cachedMirrorGrad.addColorStop(0.75, wszVis[9]);
        cachedMirrorGrad.addColorStop(1, wszVis[2]);
      }
      specGrad = cachedSpecGrad;
      mirrorGrad = cachedMirrorGrad;
    }
    const peakCapColor = wszVis?.[23] || 'rgba(255,255,255,0.8)';

    for (let i = 0; i < bars; i++) {
      const val = barValues[i];
      const x = i * (barW + gap);

      if (mode === 'spectrum') {
        const bh = Math.max(2, val * (h - 6));
        const y = h - bh;
        ctx.fillStyle = specGrad || (val > 0.86 ? '#f59e0b' : window.OmniDeckVisuals.resolveThemeAccent(activeAccentHex));
        ctx.fillRect(x, y, barW, bh);

        if (!lowSpecActive && deckPrefs.peakHold && peakValues[i] > 0.02) {
          const py = h - Math.max(3, peakValues[i] * (h - 6)) - 2;
          ctx.fillStyle = peakCapColor;
          ctx.fillRect(x, py, barW, 2.5);
        }
      } else {
        // 'mirror' symmetric center mode
        const half = Math.max(1.5, val * (h * 0.46));
        ctx.fillStyle = mirrorGrad || (val > 0.86 ? '#f59e0b' : window.OmniDeckVisuals.resolveThemeAccent(activeAccentHex));
        ctx.fillRect(x, h / 2 - half, barW, half * 2);
      }
    }

    if (playing || anyEnergy) {
      scheduleNext();
    } else {
      vizPrevAt = 0;
    }
  }

  window.OmniDeckVisuals = {
    resolveThemeAccent,
    resetVizClock,
    resetVizBins,
    drawStereoVu,
    drawShadeMeter,
    drawWaveform,
    stepEqRtaData,
    drawEqCurve,
    renderVizFrame
  };
})();
