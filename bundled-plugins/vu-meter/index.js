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
          <div class="vu-face"><canvas class="vu-cv" id="vu-l"></canvas><span class="vu-ch">L</span><span class="vu-led" id="vu-led-l"></span></div>
          <div class="vu-face"><canvas class="vu-cv" id="vu-r"></canvas><span class="vu-ch">R</span><span class="vu-led" id="vu-led-r"></span></div>
        </div>
      </div>
    `;

    const cvL = container.querySelector('#vu-l');
    const cvR = container.querySelector('#vu-r');
    const ledL = container.querySelector('#vu-led-l');
    const ledR = container.querySelector('#vu-led-r');

    let mode = 'vu';
    let rafId = 0;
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

    function drawMeter(cv, norm, peak) {
      const rect = cv.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(120, Math.floor(rect.width * dpr));
      const h = Math.max(70, Math.floor(rect.height * dpr));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, w, h);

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

      // Peak marker
      const pa = startA + (endA - startA) * peak;
      ctx.fillStyle = peak > 0.85 ? '#ef4444' : '#38bdf8';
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

    function tick() {
      const an = findAnalysers();
      let tL = 0, tR = 0;
      if (an) {
        if (an.L && bufL.length !== an.L.fftSize) bufL = new Float32Array(an.L.fftSize);
        if (an.R && bufR.length !== an.R.fftSize) bufR = new Float32Array(an.R.fftSize);
        tL = dbToNorm(rmsDb(an.L, bufL));
        tR = dbToNorm(rmsDb(an.R, bufR));
      }
      const atk = mode === 'ppm' ? 0.45 : 0.16;
      const rel = mode === 'ppm' ? 0.08 : 0.10;
      valL += (tL - valL) * (tL > valL ? atk : rel);
      valR += (tR - valR) * (tR > valR ? atk : rel);
      peakL = Math.max(valL, peakL - 0.004);
      peakR = Math.max(valR, peakR - 0.004);

      ledL.classList.toggle('hot', valL > 0.88);
      ledR.classList.toggle('hot', valR > 0.88);
      drawMeter(cvL, valL, peakL);
      drawMeter(cvR, valR, peakR);
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    container.__vuStop = () => cancelAnimationFrame(rafId);
  }

  function unmount(container) {
    if (typeof container.__vuStop === 'function') container.__vuStop();
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'vu-meter', label: 'Analog VU Meter', pref: 'compact', mount, unmount });
})();
