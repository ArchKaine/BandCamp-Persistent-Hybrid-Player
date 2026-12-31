(() => {
  'use strict';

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

  function rmsDb(analyser, buf) {
    if (!analyser) return -60;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    return rms > 1e-6 ? 20 * Math.log10(rms) : -60;
  }

  function peakDb(analyser, buf) {
    if (!analyser) return -60;
    analyser.getFloatTimeDomainData(buf);
    let maxAbs = 0;
    for (let i = 0; i < buf.length; i++) {
      const a = Math.abs(buf[i]);
      if (a > maxAbs) maxAbs = a;
    }
    return maxAbs > 1e-6 ? 20 * Math.log10(maxAbs) : -60;
  }

  function buildDialCache(w, h, dpr) {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d');

    // Warm backlit dial
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.9, h * 0.1, w * 0.5, h * 0.6, w * 0.75);
    grad.addColorStop(0, '#3a2b14');
    grad.addColorStop(1, '#1a140b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 1.08;
    const radius = Math.min(w * 0.44, h * 0.88);
    const startA = -Math.PI * 0.78;
    const endA = -Math.PI * 0.22;

    // Scale arc
    ctx.lineWidth = Math.max(1.5, dpr * 1.5);
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(253, 224, 155, 0.45)';
    ctx.arc(cx, cy, radius, startA, startA + (endA - startA) * 0.78);
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
    ctx.arc(cx, cy, radius, startA + (endA - startA) * 0.78, endA);
    ctx.stroke();

    // Ticks
    const marks = ['-20', '-10', '-7', '-5', '-3', '0', '+3'];
    const pos = [0, 0.32, 0.48, 0.60, 0.70, 0.82, 1.0];
    ctx.font = `${Math.max(8, Math.round(9 * dpr))}px monospace`;
    ctx.textAlign = 'center';
    for (let i = 0; i < marks.length; i++) {
      const a = startA + (endA - startA) * pos[i];
      const isRed = pos[i] >= 0.82;
      ctx.strokeStyle = isRed ? '#f87171' : '#fde68a';
      ctx.fillStyle = isRed ? '#fca5a5' : '#fde68a';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (radius - 5 * dpr), cy + Math.sin(a) * (radius - 5 * dpr));
      ctx.lineTo(cx + Math.cos(a) * (radius + 2 * dpr), cy + Math.sin(a) * (radius + 2 * dpr));
      ctx.stroke();
      ctx.fillText(marks[i], cx + Math.cos(a) * (radius - 14 * dpr), cy + Math.sin(a) * (radius - 14 * dpr));
    }

    return off;
  }

  function mount(container) {
    container.innerHTML = `
      <div class="vu-root">
        <div class="vu-head">
          <span class="vu-title">ANALOG VU</span>
          <div class="vu-modes">
            <button class="vu-btn active" data-mode="vu">VU</button>
            <button class="vu-btn" data-mode="ppm">PPM</button>
          </div>
        </div>
        <div class="vu-grid">
          <div class="vu-face" id="vu-face-l"><canvas class="vu-cv" id="vu-l"></canvas><span class="vu-ch">L</span><span class="vu-led" id="vu-led-l"></span></div>
          <div class="vu-face" id="vu-face-r"><canvas class="vu-cv" id="vu-r"></canvas><span class="vu-ch">R</span><span class="vu-led" id="vu-led-r"></span></div>
        </div>
      </div>
    `;

    const cvL = container.querySelector('#vu-l');
    const cvR = container.querySelector('#vu-r');
    const faceL = container.querySelector('#vu-face-l');
    const faceR = container.querySelector('#vu-face-r');
    const ledL = container.querySelector('#vu-led-l');
    const ledR = container.querySelector('#vu-led-r');

    const meterL = { cv: cvL, ctx: cvL.getContext('2d'), face: faceL, w: 0, h: 0, dpr: 1, dialCache: null };
    const meterR = { cv: cvR, ctx: cvR.getContext('2d'), face: faceR, w: 0, h: 0, dpr: 1, dialCache: null };

    let mode = 'vu';
    let rafId = 0;
    let timerId = 0;
    let destroyed = false;
    let prevFrameAt = 0;
    let valL = 0, valR = 0;
    let peakL = 0, peakR = 0;
    let bufL = new Float32Array(1024);
    let bufR = new Float32Array(1024);

    container.querySelectorAll('[data-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        mode = b.dataset.mode;
        container.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('active', x === b));
      });
    });

    function dbToNorm(db) {
      // Map -20 dB..+3 dB (0 VU = -14 dBFS reference)
      const vu = db + 14;
      return Math.max(0, Math.min(1, (vu + 20) / 23));
    }

    function syncMeterSize(m) {
      const rect = m.face.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = window.OmniDeckPerf?.getCanvasDpr?.(2) ?? Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(120, Math.round(rect.width * dpr));
      const h = Math.max(70, Math.round(rect.height * dpr));
      if (m.w === w && m.h === h && m.dpr === dpr && m.dialCache) return;
      m.w = w;
      m.h = h;
      m.dpr = dpr;
      m.cv.width = w;
      m.cv.height = h;
      m.dialCache = buildDialCache(w, h, dpr);
    }

    function syncSizes() {
      syncMeterSize(meterL);
      syncMeterSize(meterR);
    }

    function drawMeter(m, norm, peak) {
      if (!m.w || !m.h || !m.dialCache || !m.ctx) return;
      const { ctx, w, h, dpr } = m;
      ctx.drawImage(m.dialCache, 0, 0);

      const cx = w * 0.5;
      const cy = h * 1.08;
      const radius = Math.min(w * 0.44, h * 0.88);
      const startA = -Math.PI * 0.78;
      const endA = -Math.PI * 0.22;

      // Peak marker
      const pa = startA + (endA - startA) * peak;
      const _acc = (getComputedStyle(document.body || document.documentElement).getPropertyValue('--accent') || '').trim() || '#38bdf8';
      ctx.fillStyle = peak > 0.85 ? '#ef4444' : _acc;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(pa) * (radius + 4 * dpr), cy + Math.sin(pa) * (radius + 4 * dpr), 2.5 * dpr, 0, Math.PI * 2);
      ctx.fill();

      // Needle
      const na = startA + (endA - startA) * norm;
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = Math.max(1.5, dpr * 1.8);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(na) * (radius + 3 * dpr), cy + Math.sin(na) * (radius + 3 * dpr));
      ctx.stroke();
    }

    let resizeObs = null;
    if (typeof ResizeObserver === 'function') {
      resizeObs = new ResizeObserver(() => syncSizes());
      resizeObs.observe(faceL);
      resizeObs.observe(faceR);
    }
    syncSizes();

    function scheduleNext() {
      if (destroyed) return;
      if (window.OmniDeckPerf?.isLowSpec?.()) {
        timerId = setTimeout(() => {
          timerId = 0;
          if (!destroyed) rafId = requestAnimationFrame(tick);
        }, 100);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    }

    function tick(nowTs) {
      rafId = 0;
      if (destroyed) return;
      if (document.hidden || !container.isConnected) {
        prevFrameAt = 0;
        scheduleNext();
        return;
      }
      const now = nowTs || performance.now();
      const dt = prevFrameAt ? Math.min(120, Math.max(4, now - prevFrameAt)) : 16.667;
      prevFrameAt = now;

      const an = findAnalysers();
      let tL = 0, tR = 0;
      if (an) {
        if (an.L && bufL.length !== an.L.fftSize) bufL = new Float32Array(an.L.fftSize);
        if (an.R && bufR.length !== an.R.fftSize) bufR = new Float32Array(an.R.fftSize);
        const measure = mode === 'ppm' ? peakDb : rmsDb;
        tL = dbToNorm(measure(an.L, bufL));
        tR = dbToNorm(measure(an.R, bufR));
      }

      // Frame-rate-independent exponential ballistics
      const atkTau = mode === 'ppm' ? 12 : 90;
      const relTau = mode === 'ppm' ? 320 : 180;
      const atk = 1 - Math.exp(-dt / atkTau);
      const rel = 1 - Math.exp(-dt / relTau);
      valL += (tL - valL) * (tL > valL ? atk : rel);
      valR += (tR - valR) * (tR > valR ? atk : rel);

      const peakDecay = dt * 0.00024;
      peakL = Math.max(valL, peakL - peakDecay);
      peakR = Math.max(valR, peakR - peakDecay);

      ledL.classList.toggle('hot', valL > 0.88);
      ledR.classList.toggle('hot', valR > 0.88);
      drawMeter(meterL, valL, peakL);
      drawMeter(meterR, valR, peakR);
      scheduleNext();
    }

    const onPerfChanged = () => syncSizes();
    window.addEventListener('omnideck:perf-mode-changed', onPerfChanged);

    rafId = requestAnimationFrame(tick);
    container.__vuStop = () => {
      destroyed = true;
      if (timerId) { clearTimeout(timerId); timerId = 0; }
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (resizeObs) { try { resizeObs.disconnect(); } catch {} resizeObs = null; }
      window.removeEventListener('omnideck:perf-mode-changed', onPerfChanged);
    };
  }

  function unmount(container) {
    if (container && typeof container.__vuStop === 'function') {
      container.__vuStop();
      delete container.__vuStop;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'vu-meter', label: 'Analog VU Meter', pref: 'compact', mount, unmount });
})();
