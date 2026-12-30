/* ============================================================================
 * OmniDeck Studio Plugin — True-Peak Meter & Master A/B Bypass
 * Consumer of window.OmniDeckDSP & window.OmniDeckPanels
 * ============================================================================ */
(() => {
  'use strict';

  const PANEL_ID = 'true-peak-meter';

  function injectStyles() {
    if (document.getElementById('tpm-styles')) return;
    const style = document.createElement('style');
    style.id = 'tpm-styles';
    style.textContent = `
      .tpm-wrap { padding: 10px 12px; display: flex; flex-direction: column; gap: 9px; font-size: 12px; color: var(--text, #edf0f5); height: 100%; box-sizing: border-box; overflow: auto; }
      .tpm-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .tpm-title { font-weight: 700; font-size: 13px; }
      .tpm-card { background: var(--bg-elevated, rgba(255,255,255,0.04)); border: 1px solid var(--border, rgba(255,255,255,0.08)); border-radius: var(--radius-md, 8px); padding: 9px 10px; display: flex; flex-direction: column; gap: 7px; }
      .tpm-ab-btn { padding: 7px 12px; border-radius: var(--radius-sm, 7px); font-weight: 700; font-size: 11.5px; cursor: pointer; border: 1px solid var(--accent-border, rgba(29,160,195,0.45)); background: var(--accent-tint, rgba(29,160,195,0.16)); color: var(--text, inherit); width: 100%; text-align: center; }
      .tpm-ab-btn.dry { border-color: rgba(245,158,11,0.7); background: rgba(245,158,11,0.22); color: var(--text, inherit); }
      .tpm-meter-row { display: flex; align-items: center; gap: 8px; font-family: var(--font-mono, monospace); font-size: 11px; }
      .tpm-bar-bg { flex: 1; height: 12px; border-radius: 4px; background: var(--bg-inset, rgba(0,0,0,0.38)); overflow: hidden; position: relative; border: 1px solid var(--border, rgba(255,255,255,0.08)); }
      .tpm-bar-fill { height: 100%; width: 100%; background: linear-gradient(90deg, #22c55e 0%, #eab308 78%, #ef4444 96%); clip-path: inset(0 100% 0 0); will-change: clip-path; }
      .tpm-bar-hold { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--text, #fff); opacity: 0.85; left: 0%; }
      .tpm-gr-fill { height: 100%; width: 100%; background: #f97316; clip-path: inset(0 0 0 100%); will-change: clip-path; }
      .tpm-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; font-family: var(--font-mono, monospace); }
      .tpm-stat { background: var(--bg-elevated, rgba(0,0,0,0.24)); border: 1px solid var(--border, rgba(255,255,255,0.08)); border-radius: var(--radius-sm, 6px); padding: 6px 8px; display: flex; flex-direction: column; gap: 2px; }
      .tpm-stat-k { font-size: 9.5px; color: var(--text-muted, #939cad); text-transform: uppercase; }
      .tpm-stat-v { font-size: 13px; font-weight: 700; }
      .tpm-stat.clip { border-color: var(--danger, rgba(239,68,68,0.65)); background: var(--danger-tint, rgba(239,68,68,0.16)); color: var(--danger, #ef4444); }
      .tpm-btn { background: var(--bg-elevated, rgba(255,255,255,0.07)); color: var(--text, inherit); border: 1px solid var(--border-strong, rgba(255,255,255,0.14)); border-radius: var(--radius-sm, 6px); padding: 4px 8px; font-size: 11px; font-weight: 600; cursor: pointer; }
      .tpm-btn:hover { background: var(--bg-hover, rgba(255,255,255,0.14)); }
    `;
    document.head.appendChild(style);
  }

  // 4x Catmull-Rom cubic interpolation for inter-sample true-peak estimation (zero per-frame allocations)
  function estimateTruePeak(buf) {
    let maxAbs = 0;
    const n = buf.length;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(buf[i]);
      if (a > maxAbs) maxAbs = a;
    }
    for (let i = 1; i < n - 2; i++) {
      const y0 = buf[i - 1], y1 = buf[i], y2 = buf[i + 1], y3 = buf[i + 2];
      const a0 = 2 * y1;
      const a1 = -y0 + y2;
      const a2 = 2 * y0 - 5 * y1 + 4 * y2 - y3;
      const a3 = -y0 + 3 * y1 - 3 * y2 + y3;

      // t = 0.25 (t^2 = 0.0625, t^3 = 0.015625)
      const v1 = Math.abs(0.5 * (a0 + a1 * 0.25 + a2 * 0.0625 + a3 * 0.015625));
      if (v1 > maxAbs) maxAbs = v1;

      // t = 0.5 (t^2 = 0.25, t^3 = 0.125)
      const v2 = Math.abs(0.5 * (a0 + a1 * 0.5 + a2 * 0.25 + a3 * 0.125));
      if (v2 > maxAbs) maxAbs = v2;

      // t = 0.75 (t^2 = 0.5625, t^3 = 0.421875)
      const v3 = Math.abs(0.5 * (a0 + a1 * 0.75 + a2 * 0.5625 + a3 * 0.421875));
      if (v3 > maxAbs) maxAbs = v3;
    }
    return maxAbs;
  }

  function estimateSamplePeak(buf) {
    let maxAbs = 0;
    const n = buf.length;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(buf[i]);
      if (a > maxAbs) maxAbs = a;
    }
    return maxAbs;
  }

  const linToDb = (x) => (x > 1e-6 ? 20 * Math.log10(x) : -96);
  const dbToPct = (db) => Math.max(0, Math.min(100, ((db + 48) / 48) * 100));

  function mountPanel(container) {
    injectStyles();
    container.innerHTML = `
      <div class="tpm-wrap">
        <div class="tpm-head">
          <div class="tpm-title">True-Peak Meter &amp; Master A/B</div>
          <button class="tpm-btn" id="tpm-reset">Reset Hold / Clips</button>
        </div>

        <div class="tpm-card">
          <button class="tpm-ab-btn" id="tpm-ab-btn">WET — EQ &amp; DSP CHAIN ACTIVE (Click to A/B Bypass)</button>
        </div>

        <div class="tpm-card">
          <div class="tpm-meter-row">
            <span style="width:14px;">L</span>
            <div class="tpm-bar-bg"><div class="tpm-bar-fill" id="tpm-l-fill"></div><div class="tpm-bar-hold" id="tpm-l-hold"></div></div>
            <span id="tpm-l-val" style="min-width:58px;text-align:right;">-∞ dBTP</span>
          </div>
          <div class="tpm-meter-row">
            <span style="width:14px;">R</span>
            <div class="tpm-bar-bg"><div class="tpm-bar-fill" id="tpm-r-fill"></div><div class="tpm-bar-hold" id="tpm-r-hold"></div></div>
            <span id="tpm-r-val" style="min-width:58px;text-align:right;">-∞ dBTP</span>
          </div>
          <div class="tpm-meter-row">
            <span style="width:14px;">GR</span>
            <div class="tpm-bar-bg"><div class="tpm-gr-fill" id="tpm-gr-fill"></div></div>
            <span id="tpm-gr-val" style="min-width:58px;text-align:right;">0.0 dB</span>
          </div>
        </div>

        <div class="tpm-stats">
          <div class="tpm-stat" id="tpm-peak-card">
            <span class="tpm-stat-k">Max True Peak</span>
            <span class="tpm-stat-v" id="tpm-max-tp">-∞ dBTP</span>
          </div>
          <div class="tpm-stat" id="tpm-clip-card">
            <span class="tpm-stat-k">ISP Clips (&gt;0)</span>
            <span class="tpm-stat-v" id="tpm-clips">0</span>
          </div>
          <div class="tpm-stat">
            <span class="tpm-stat-k">Headroom</span>
            <span class="tpm-stat-v" id="tpm-headroom">—</span>
          </div>
        </div>
      </div>
    `;

    const el = (sel) => container.querySelector(sel);
    let holdL = -96;
    let holdR = -96;
    let maxTp = -96;
    let clipCount = 0;
    let lastClipAt = 0;
    let bufL = null;
    let bufR = null;
    let rafId = 0;
    let timerId = 0;
    let destroyed = false;

    function syncBypassBtn() {
      const byp = Boolean(window.OmniDeckDSP?.getMasterBypass?.());
      const btn = el('#tpm-ab-btn');
      if (!btn) return;
      btn.classList.toggle('dry', byp);
      btn.textContent = byp
        ? 'DRY — MASTER DSP BYPASSED (Click to Re-Engage)'
        : 'WET — EQ & DSP CHAIN ACTIVE (Click to A/B Bypass)';
    }

    el('#tpm-ab-btn').addEventListener('click', () => {
      const dsp = window.OmniDeckDSP;
      if (!dsp?.setMasterBypass) return;
      dsp.setMasterBypass(!dsp.getMasterBypass());
      syncBypassBtn();
    });

    el('#tpm-reset').addEventListener('click', () => {
      holdL = -96;
      holdR = -96;
      maxTp = -96;
      clipCount = 0;
      el('#tpm-clip-card')?.classList.remove('clip');
      el('#tpm-peak-card')?.classList.remove('clip');
      el('#tpm-clips').textContent = '0';
      el('#tpm-max-tp').textContent = '-∞ dBTP';
      el('#tpm-headroom').textContent = '—';
    });

    const onDspUpdate = () => syncBypassBtn();
    window.addEventListener('omnideck:dsp-updated', onDspUpdate);
    syncBypassBtn();

    const lFill = el('#tpm-l-fill');
    const lHold = el('#tpm-l-hold');
    const rFill = el('#tpm-r-fill');
    const rHold = el('#tpm-r-hold');
    const grFill = el('#tpm-gr-fill');
    const lVal = el('#tpm-l-val');
    const rVal = el('#tpm-r-val');
    const grVal = el('#tpm-gr-val');
    const maxTpEl = el('#tpm-max-tp');
    const clipsEl = el('#tpm-clips');
    const headroomEl = el('#tpm-headroom');
    const clipCard = el('#tpm-clip-card');
    const peakCard = el('#tpm-peak-card');

    let prevFrameAt = 0;
    let lastTextAt = 0;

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
      const lowSpec = Boolean(window.OmniDeckPerf?.isLowSpec?.());
      const now = nowTs || performance.now();
      const dt = prevFrameAt ? Math.min(lowSpec ? 140 : 50, Math.max(4, now - prevFrameAt)) : 16.667;
      prevFrameAt = now;
      const holdDrop = dt * 0.0072;

      const dsp = window.OmniDeckDSP;
      const ans = dsp?.getAnalysers?.();
      const aL = ans?.left;
      const aR = ans?.right || aL;

      if (aL && typeof aL.getFloatTimeDomainData === 'function') {
        if (!bufL || bufL.length !== aL.fftSize) bufL = new Float32Array(aL.fftSize);
        if (!bufR || bufR.length !== aR.fftSize) bufR = new Float32Array(aR.fftSize);
        aL.getFloatTimeDomainData(bufL);
        aR.getFloatTimeDomainData(bufR);

        const peakFn = lowSpec ? estimateSamplePeak : estimateTruePeak;
        const tpL = linToDb(peakFn(bufL));
        const tpR = linToDb(peakFn(bufR));
        const frameMax = Math.max(tpL, tpR);

        if (tpL > holdL) holdL = tpL;
        else holdL = Math.max(-96, holdL - holdDrop);
        if (tpR > holdR) holdR = tpR;
        else holdR = Math.max(-96, holdR - holdDrop);

        if (frameMax > maxTp) maxTp = frameMax;
        if (frameMax > 0.0 && now - lastClipAt > 120) {
          clipCount++;
          lastClipAt = now;
        }

        const pctL = dbToPct(tpL);
        const pctR = dbToPct(tpR);
        lFill.style.clipPath = `inset(0 ${100 - pctL}% 0 0)`;
        lHold.style.left = `${dbToPct(holdL)}%`;
        rFill.style.clipPath = `inset(0 ${100 - pctR}% 0 0)`;
        rHold.style.left = `${dbToPct(holdR)}%`;

        const gr = Math.min(0, Number(dsp?.getLimiterReduction?.() || 0));
        const grPct = Math.min(100, (Math.abs(gr) / 18) * 100);
        grFill.style.clipPath = `inset(0 0 0 ${100 - grPct}%)`;

        if (now - lastTextAt >= (lowSpec ? 200 : 100)) {
          lastTextAt = now;
          lVal.textContent = tpL <= -90 ? '-∞ dBTP' : `${tpL.toFixed(1)} dBTP`;
          rVal.textContent = tpR <= -90 ? '-∞ dBTP' : `${tpR.toFixed(1)} dBTP`;
          grVal.textContent = `${gr.toFixed(1)} dB`;
          maxTpEl.textContent = maxTp <= -90 ? '-∞ dBTP' : `${maxTp.toFixed(2)} dBTP`;
          clipsEl.textContent = String(clipCount);
          headroomEl.textContent = maxTp <= -90 ? '—' : `${(0 - maxTp).toFixed(2)} dB`;
          clipCard.classList.toggle('clip', clipCount > 0);
          peakCard.classList.toggle('clip', maxTp > -0.1);
        }
      }
      scheduleNext();
    }

    rafId = requestAnimationFrame(tick);

    container.__tpmCleanup = () => {
      destroyed = true;
      if (timerId) { clearTimeout(timerId); timerId = 0; }
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      window.removeEventListener('omnideck:dsp-updated', onDspUpdate);
    };
  }

  function unmountPanel(container) {
    if (container && typeof container.__tpmCleanup === 'function') {
      container.__tpmCleanup();
      delete container.__tpmCleanup;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({
    id: PANEL_ID,
    label: 'Peak & Bypass',
    pref: 'compact',
    mount: mountPanel,
    unmount: unmountPanel
  });
})();
