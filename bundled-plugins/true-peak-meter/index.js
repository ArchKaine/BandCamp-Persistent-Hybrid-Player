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
      .tpm-bar-fill { height: 100%; width: 0%; background: linear-gradient(90deg, #22c55e 0%, #eab308 78%, #ef4444 96%); transition: width 0.04s linear; }
      .tpm-bar-hold { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--text, #fff); opacity: 0.85; left: 0%; }
      .tpm-gr-fill { height: 100%; width: 0%; margin-left: auto; background: #f97316; transition: width 0.05s linear; }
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

  // 4x Catmull-Rom cubic interpolation for inter-sample true-peak estimation
  function estimateTruePeak(buf) {
    let maxAbs = 0;
    const n = buf.length;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(buf[i]);
      if (a > maxAbs) maxAbs = a;
    }
    for (let i = 1; i < n - 2; i++) {
      const y0 = buf[i - 1], y1 = buf[i], y2 = buf[i + 1], y3 = buf[i + 2];
      for (const t of [0.25, 0.5, 0.75]) {
        const t2 = t * t;
        const t3 = t2 * t;
        const v = 0.5 * (
          (2 * y1) +
          (-y0 + y2) * t +
          (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 +
          (-y0 + 3 * y1 - 3 * y2 + y3) * t3
        );
        const av = Math.abs(v);
        if (av > maxAbs) maxAbs = av;
      }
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

    function tick() {
      const dsp = window.OmniDeckDSP;
      const ans = dsp?.getAnalysers?.();
      const aL = ans?.left;
      const aR = ans?.right || aL;

      if (aL && typeof aL.getFloatTimeDomainData === 'function') {
        if (!bufL || bufL.length !== aL.fftSize) bufL = new Float32Array(aL.fftSize);
        if (!bufR || bufR.length !== aR.fftSize) bufR = new Float32Array(aR.fftSize);
        aL.getFloatTimeDomainData(bufL);
        aR.getFloatTimeDomainData(bufR);

        const tpL = linToDb(estimateTruePeak(bufL));
        const tpR = linToDb(estimateTruePeak(bufR));
        const frameMax = Math.max(tpL, tpR);

        if (tpL > holdL) holdL = tpL;
        else holdL = Math.max(-96, holdL - 0.12);
        if (tpR > holdR) holdR = tpR;
        else holdR = Math.max(-96, holdR - 0.12);

        if (frameMax > maxTp) maxTp = frameMax;
        const now = performance.now();
        if (frameMax > 0.0 && now - lastClipAt > 120) {
          clipCount++;
          lastClipAt = now;
        }

        el('#tpm-l-fill').style.width = `${dbToPct(tpL)}%`;
        el('#tpm-l-hold').style.left = `${dbToPct(holdL)}%`;
        el('#tpm-l-val').textContent = tpL <= -90 ? '-∞ dBTP' : `${tpL.toFixed(1)} dBTP`;

        el('#tpm-r-fill').style.width = `${dbToPct(tpR)}%`;
        el('#tpm-r-hold').style.left = `${dbToPct(holdR)}%`;
        el('#tpm-r-val').textContent = tpR <= -90 ? '-∞ dBTP' : `${tpR.toFixed(1)} dBTP`;

        const gr = Math.min(0, Number(dsp?.getLimiterReduction?.() || 0));
        el('#tpm-gr-fill').style.width = `${Math.min(100, (Math.abs(gr) / 18) * 100)}%`;
        el('#tpm-gr-val').textContent = `${gr.toFixed(1)} dB`;

        el('#tpm-max-tp').textContent = maxTp <= -90 ? '-∞ dBTP' : `${maxTp.toFixed(2)} dBTP`;
        el('#tpm-clips').textContent = String(clipCount);
        el('#tpm-headroom').textContent = maxTp <= -90 ? '—' : `${(0 - maxTp).toFixed(2)} dB`;
        el('#tpm-clip-card').classList.toggle('clip', clipCount > 0);
        el('#tpm-peak-card').classList.toggle('clip', maxTp > -0.1);
      }

      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    container.__tpmCleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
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
