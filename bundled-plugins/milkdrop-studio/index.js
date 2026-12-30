/* ============================================================================
 * OmniDeck Studio Plugin — MilkDrop & projectM Studio
 * Tab 1: Embedded WebGL2 MilkDrop 2 (Butterchurn) inside a BSP tile
 * Tab 2: Native libprojectM 4.x Controlled Host Remote & .milk Preset Browser
 * ============================================================================ */
(() => {
  'use strict';

  const PANEL_ID = 'milkdrop-studio';
  const FAV_KEY = 'omnideck_milkdrop_favs_v1';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function loadFavs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(FAV_KEY) || '{}');
      return {
        bc: new Set(Array.isArray(parsed.bc) ? parsed.bc : []),
        pm: new Set(Array.isArray(parsed.pm) ? parsed.pm : [])
      };
    } catch {
      return { bc: new Set(), pm: new Set() };
    }
  }

  function saveFavs(favs) {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify({
        bc: [...favs.bc],
        pm: [...favs.pm]
      }));
    } catch {}
  }

  let bcLoadPromise = null;
  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-od-lazy="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === '1') return resolve();
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.dataset.odLazy = src;
      s.onload = () => { s.dataset.loaded = '1'; resolve(); };
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });
  }

  function ensureButterchurnLoaded() {
    if (bcLoadPromise) return bcLoadPromise;
    bcLoadPromise = (async () => {
      await loadScriptOnce('node_modules/butterchurn/lib/butterchurn.min.js');
      await loadScriptOnce('node_modules/butterchurn-presets/lib/butterchurnPresets.min.js');
      try {
        await loadScriptOnce('node_modules/butterchurn/lib/butterchurnExtraImages.min.js');
      } catch {}
      const bc = window.butterchurn?.default || window.butterchurn;
      const bp = window.butterchurnPresets?.default || window.butterchurnPresets;
      const bImg = window.butterchurnExtraImages?.default || window.butterchurnExtraImages || null;
      if (!bc || !bp) throw new Error('Butterchurn globals unavailable');
      return {
        bc,
        presets: bp.getPresets(),
        extraImages: typeof bImg?.getImages === 'function' ? bImg.getImages() : null
      };
    })().catch((err) => {
      bcLoadPromise = null;
      throw err;
    });
    return bcLoadPromise;
  }

  function injectStyles() {
    if (document.getElementById('mds-styles')) return;
    const style = document.createElement('style');
    style.id = 'mds-styles';
    style.textContent = `
      .mds-wrap { display: flex; flex-direction: column; height: 100%; min-height: 0; color: var(--text, #edf0f5); font-size: 12px; box-sizing: border-box; }
      .mds-topbar { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 6px 8px; background: var(--bg-elevated, #1e222b); border-bottom: 1px solid var(--border, rgba(255,255,255,0.08)); flex-wrap: wrap; }
      .mds-tabs { display: flex; gap: 4px; }
      .mds-btn { background: var(--bg-panel, #161920); color: var(--text, inherit); border: 1px solid var(--border-strong, rgba(255,255,255,0.14)); border-radius: var(--radius-sm, 5px); padding: 3px 8px; font-size: 11px; font-weight: 600; cursor: pointer; }
      .mds-btn:hover { background: var(--bg-hover, rgba(255,255,255,0.12)); }
      .mds-btn.on { background: var(--accent, #1da0c3); color: var(--accent-fg, #0b1015); border-color: var(--accent-border, transparent); }
      .mds-btn.fav { border-color: rgba(250,204,21,0.65); color: #facc15; }
      .mds-select, .mds-input { background: var(--bg-inset, #0b0d11); color: var(--text, inherit); border: 1px solid var(--border-strong, rgba(255,255,255,0.16)); border-radius: var(--radius-sm, 5px); padding: 3px 7px; font-size: 11px; outline: none; }
      .mds-select option { background: var(--bg-panel, #161920); color: var(--text, inherit); }
      .mds-body { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
      .mds-stage { position: relative; flex: 1; min-height: 140px; background: #000; overflow: hidden; }
      .mds-canvas { width: 100%; height: 100%; display: block; }
      .mds-overlay-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; padding: 14px; color: #e2e8f0; background: rgba(0,0,0,0.55); font-size: 12px; pointer-events: none; }
      .mds-overlay-msg[hidden] { display: none; }
      .mds-preset-bar { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 5px 8px; background: var(--bg-panel, #161920); border-top: 1px solid var(--border, rgba(255,255,255,0.08)); flex-wrap: wrap; }
      .mds-preset-name { font-size: 11px; font-family: var(--font-mono, monospace); color: var(--text-muted, #939cad); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 100px; }
      .mds-drawer { height: 170px; display: flex; flex-direction: column; gap: 5px; padding: 6px 8px; background: var(--bg-elevated, #1e222b); border-top: 1px solid var(--border, rgba(255,255,255,0.08)); }
      .mds-drawer[hidden] { display: none; }
      .mds-list { flex: 1; overflow: auto; display: flex; flex-direction: column; gap: 2px; }
      .mds-item { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 7px; border-radius: 4px; cursor: pointer; font-size: 11px; background: var(--bg-inset, rgba(0,0,0,0.2)); border: 1px solid transparent; }
      .mds-item:hover { background: var(--bg-hover, rgba(255,255,255,0.08)); }
      .mds-item.cur { border-color: var(--accent-border, var(--accent, #1da0c3)); background: var(--accent-tint, rgba(29,160,195,0.16)); font-weight: 600; }
      .mds-pm-wrap { flex: 1; min-height: 0; overflow: auto; padding: 8px 10px; display: flex; flex-direction: column; gap: 8px; }
      .mds-card { background: var(--bg-elevated, #1e222b); border: 1px solid var(--border, rgba(255,255,255,0.08)); border-radius: var(--radius-md, 8px); padding: 8px 10px; display: flex; flex-direction: column; gap: 7px; }
      .mds-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
      .mds-sub { font-size: 11px; color: var(--text-muted, #939cad); }
      .mds-slider { flex: 1; min-width: 90px; accent-color: var(--accent, #1da0c3); }
    `;
    document.head.appendChild(style);
  }

  function mountPanel(container) {
    injectStyles();
    const favs = loadFavs();

    container.innerHTML = `
      <div class="mds-wrap">
        <div class="mds-topbar">
          <div class="mds-tabs">
            <button class="mds-btn on" data-tab="embedded">Embedded MilkDrop</button>
            <button class="mds-btn" data-tab="projectm">Native projectM 4.x</button>
          </div>
          <div class="mds-row" id="mds-quick-ctrl"></div>
        </div>

        <!-- TAB 1: Embedded WebGL2 Butterchurn -->
        <div class="mds-body" id="mds-tab-embedded">
          <div class="mds-stage" id="mds-bc-stage">
            <canvas class="mds-canvas" id="mds-bc-canvas"></canvas>
            <div class="mds-overlay-msg" id="mds-bc-msg">Start playback to feed audio into Embedded MilkDrop…</div>
          </div>
          <div class="mds-preset-bar">
            <div class="mds-row" style="gap:4px;">
              <button class="mds-btn" id="mds-bc-prev" title="Previous preset">⏮</button>
              <button class="mds-btn" id="mds-bc-next" title="Next preset (soft blend)">⏭</button>
              <button class="mds-btn" id="mds-bc-cut" title="Instant hard cut to next preset">⚡</button>
              <button class="mds-btn" id="mds-bc-lock" title="Lock current preset">🔓</button>
              <button class="mds-btn on" id="mds-bc-shuf" title="Shuffle presets">🔀</button>
              <button class="mds-btn" id="mds-bc-fav" title="Favorite current preset">☆</button>
              <select class="mds-select" id="mds-bc-cycle" title="Auto-cycle interval">
                <option value="0">Manual</option>
                <option value="15">15s</option>
                <option value="30" selected>30s</option>
                <option value="60">60s</option>
              </select>
              <button class="mds-btn" id="mds-bc-list-btn" title="Browse &amp; search MilkDrop presets">Presets</button>
              <button class="mds-btn" id="mds-bc-fs" title="Fullscreen canvas">⛶</button>
            </div>
            <span class="mds-preset-name" id="mds-bc-name">Initializing…</span>
          </div>
          <div class="mds-drawer" id="mds-bc-drawer" hidden>
            <div class="mds-row">
              <input type="text" class="mds-input" id="mds-bc-search" placeholder="Filter MilkDrop presets…" style="flex:1;" />
              <button class="mds-btn" id="mds-bc-favonly">★ Favs</button>
            </div>
            <div class="mds-list" id="mds-bc-list"></div>
          </div>
        </div>

        <!-- TAB 2: Controlled Native libprojectM 4.x Host -->
        <div class="mds-body" id="mds-tab-projectm" hidden>
          <div class="mds-pm-wrap">
            <div class="mds-card">
              <div class="mds-row">
                <div>
                  <strong id="mds-pm-status">Checking projectM…</strong>
                  <div class="mds-sub" id="mds-pm-cur">No preset active</div>
                </div>
                <div class="mds-row" style="gap:4px;">
                  <button class="mds-btn on" id="mds-pm-toggle">Launch projectM</button>
                  <button class="mds-btn" id="mds-pm-fs" title="Toggle projectM fullscreen">⛶</button>
                </div>
              </div>
              <div class="mds-row" style="gap:4px;">
                <button class="mds-btn" id="mds-pm-prev" title="Previous preset">⏮ Prev</button>
                <button class="mds-btn" id="mds-pm-next" title="Next preset (soft blend)">⏭ Next</button>
                <button class="mds-btn" id="mds-pm-cut" title="Instant hard cut">⚡ Hard Cut</button>
                <button class="mds-btn" id="mds-pm-lock" title="Lock current preset">🔓 Lock</button>
                <button class="mds-btn" id="mds-pm-shuf" title="Toggle shuffle">🔀 Shuffle</button>
                <button class="mds-btn" id="mds-pm-hardauto" title="Toggle automatic beat-triggered hard cuts">Beat Cut</button>
                <button class="mds-btn" id="mds-pm-fav" title="Favorite current .milk preset">☆ Fav</button>
              </div>
            </div>

            <div class="mds-card">
              <div class="mds-row">
                <span class="mds-sub" style="min-width:96px;">Beat Sensitivity</span>
                <input type="range" class="mds-slider" id="mds-pm-beat" min="0.2" max="3.0" step="0.1" value="1.0" />
                <span class="mds-sub" id="mds-pm-beat-val" style="min-width:34px;text-align:right;">1.0</span>
              </div>
              <div class="mds-row">
                <span class="mds-sub" style="min-width:96px;">Preset Duration</span>
                <input type="range" class="mds-slider" id="mds-pm-dur" min="5" max="120" step="5" value="30" />
                <span class="mds-sub" id="mds-pm-dur-val" style="min-width:34px;text-align:right;">30s</span>
              </div>
              <div class="mds-row">
                <span class="mds-sub" style="min-width:96px;">Soft Blend</span>
                <input type="range" class="mds-slider" id="mds-pm-blend" min="0" max="10" step="0.5" value="3.0" />
                <span class="mds-sub" id="mds-pm-blend-val" style="min-width:34px;text-align:right;">3.0s</span>
              </div>
            </div>

            <div class="mds-card" style="flex:1;min-height:170px;">
              <div class="mds-row">
                <strong>.milk Preset Browser</strong>
                <span class="mds-sub" id="mds-pm-count">0 presets</span>
              </div>
              <div class="mds-row">
                <input type="text" class="mds-input" id="mds-pm-search" placeholder="Search Cream of the Crop .milk presets… (Shift+Click = hard cut)" style="flex:1;" />
                <button class="mds-btn" id="mds-pm-favonly">★ Favs</button>
                <button class="mds-btn" id="mds-pm-rescan" title="Rescan preset folder">↻</button>
              </div>
              <div class="mds-list" id="mds-pm-list"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    const el = (sel) => container.querySelector(sel);
    let activeTab = 'embedded';
    let destroyed = false;

    // -------------------------------------------------------------------------
    // TAB 1: Embedded WebGL2 Butterchurn State & Loop
    // -------------------------------------------------------------------------
    let bcViz = null;
    let bcAudioCtxRef = null;
    let bcPresetsMap = null;
    let bcPresetKeys = [];
    let bcHistory = [];
    let bcHistIdx = -1;
    let bcCurrentKey = '';
    let bcLocked = false;
    let bcShuffle = true;
    let bcCycleSec = 30;
    let bcFavOnly = false;
    let bcCycleTimer = null;
    let bcRafId = 0;
    let bcTimerId = 0;
    let bcAllowLowSpecOverride = false;
    let bcResizeObs = null;

    function isVideoPaused() {
      return Boolean(window.OmniDeckPerf?.shouldPauseVizForVideo?.());
    }

    function isLowSpecPaused() {
      return isVideoPaused() || Boolean(window.OmniDeckPerf?.isLowSpec?.() && !bcAllowLowSpecOverride);
    }

    function showLowSpecPauseOverlay() {
      const msgEl = el('#mds-bc-msg');
      if (!msgEl) return;
      msgEl.hidden = false;
      if (isVideoPaused()) {
        msgEl.style.pointerEvents = 'none';
        msgEl.innerHTML = `
          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;max-width:340px;">
            <div><strong>Embedded MilkDrop auto-paused</strong><br><span style="opacity:0.8;font-size:11px;">Video playback is active — MilkDrop will resume automatically when video stops.</span></div>
          </div>
        `;
        return;
      }
      msgEl.style.pointerEvents = 'auto';
      msgEl.innerHTML = `
        <div style="display:flex;flex-direction:column;align-items:center;gap:8px;max-width:340px;">
          <div><strong>Embedded WebGL2 MilkDrop paused</strong><br><span style="opacity:0.8;font-size:11px;">Low-Performance / No-GPU Mode is active to keep the UI responsive.</span></div>
          <button class="mds-btn on" id="mds-bc-force" type="button">Run Anyway (Low-Res · 15 FPS)</button>
        </div>
      `;
      msgEl.querySelector('#mds-bc-force')?.addEventListener('click', () => {
        bcAllowLowSpecOverride = true;
        msgEl.style.pointerEvents = 'none';
        msgEl.hidden = true;
        syncBcCanvasSize();
        startBcLoop();
      });
    }

    function syncBcCanvasSize() {
      const stage = el('#mds-bc-stage');
      const canvas = el('#mds-bc-canvas');
      if (!stage || !canvas) return { w: 640, h: 360 };
      const r = stage.getBoundingClientRect();
      const lowSpec = Boolean(window.OmniDeckPerf?.isLowSpec?.());
      const dpr = lowSpec ? 0.75 : Math.min(window.devicePixelRatio || 1, 1.5);
      let w = Math.max(160, Math.round(r.width * dpr));
      let h = Math.max(120, Math.round(r.height * dpr));
      if (lowSpec) {
        w = Math.min(480, w);
        h = Math.min(270, h);
      }
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (bcViz) {
        try { bcViz.setRendererSize(w, h); } catch {}
      }
      return { w, h };
    }

    function updateBcControlsUi() {
      const lockBtn = el('#mds-bc-lock');
      if (lockBtn) {
        lockBtn.classList.toggle('on', bcLocked);
        lockBtn.textContent = bcLocked ? '🔒' : '🔓';
      }
      el('#mds-bc-shuf')?.classList.toggle('on', bcShuffle);
      const favBtn = el('#mds-bc-fav');
      if (favBtn) {
        const isF = Boolean(bcCurrentKey && favs.bc.has(bcCurrentKey));
        favBtn.classList.toggle('fav', isF);
        favBtn.textContent = isF ? '★' : '☆';
      }
      const nameEl = el('#mds-bc-name');
      if (nameEl) nameEl.textContent = bcCurrentKey || 'Ready';
    }

    function loadBcPreset(key, blendSec = 2.5, pushHistory = true) {
      if (!bcPresetsMap || !bcPresetsMap[key]) return;
      bcCurrentKey = key;
      if (pushHistory) {
        bcHistory = bcHistory.slice(0, bcHistIdx + 1);
        bcHistory.push(key);
        if (bcHistory.length > 200) bcHistory.shift();
        bcHistIdx = bcHistory.length - 1;
      }
      if (bcViz) {
        const msgEl = el('#mds-bc-msg');
        try {
          bcViz.loadPreset(bcPresetsMap[key], blendSec);
          if (msgEl) { msgEl.style.pointerEvents = 'none'; msgEl.hidden = true; }
        } catch (err) {
          console.warn('[MilkDrop] loadPreset failed:', key, err);
          if (msgEl) {
            msgEl.style.pointerEvents = 'none';
            msgEl.hidden = false;
            msgEl.textContent = `Preset load error (${key}): ${err?.message || err}`;
          }
        }
      }
      resetBcCycleTimer();
      updateBcControlsUi();
      if (!el('#mds-bc-drawer').hidden) renderBcList();
    }

    function nextBcPreset(blendSec = 2.5) {
      if (!bcPresetKeys.length) return;
      const pool = bcFavOnly && favs.bc.size ? bcPresetKeys.filter((k) => favs.bc.has(k)) : bcPresetKeys;
      if (!pool.length) return;
      if (bcShuffle) {
        let key = pool[Math.floor(Math.random() * pool.length)];
        if (pool.length > 1 && key === bcCurrentKey) {
          key = pool[(pool.indexOf(bcCurrentKey) + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length];
        }
        loadBcPreset(key, blendSec, true);
      } else {
        const idx = Math.max(0, pool.indexOf(bcCurrentKey));
        loadBcPreset(pool[(idx + 1) % pool.length], blendSec, true);
      }
    }

    function prevBcPreset(blendSec = 2.0) {
      if (bcHistIdx > 0) {
        bcHistIdx--;
        loadBcPreset(bcHistory[bcHistIdx], blendSec, false);
      } else if (bcPresetKeys.length) {
        const idx = Math.max(0, bcPresetKeys.indexOf(bcCurrentKey));
        loadBcPreset(bcPresetKeys[(idx - 1 + bcPresetKeys.length) % bcPresetKeys.length], blendSec, true);
      }
    }

    function resetBcCycleTimer() {
      if (bcCycleTimer) { clearInterval(bcCycleTimer); bcCycleTimer = null; }
      if (bcCycleSec > 0 && activeTab === 'embedded' && !destroyed && !isLowSpecPaused()) {
        bcCycleTimer = setInterval(() => {
          if (!bcLocked && activeTab === 'embedded' && bcViz && !isLowSpecPaused()) nextBcPreset(2.8);
        }, bcCycleSec * 1000);
      }
    }

    function renderBcList() {
      const listEl = el('#mds-bc-list');
      if (!listEl) return;
      const q = (el('#mds-bc-search')?.value || '').trim().toLowerCase();
      const filtered = bcPresetKeys.filter((k) => {
        if (bcFavOnly && !favs.bc.has(k)) return false;
        return !q || k.toLowerCase().includes(q);
      });
      listEl.innerHTML = filtered.slice(0, 150).map((k) => `
        <div class="mds-item ${k === bcCurrentKey ? 'cur' : ''}" data-bc-key="${esc(k)}">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${favs.bc.has(k) ? '★ ' : ''}${esc(k)}</span>
        </div>
      `).join('') || '<div class="mds-sub" style="padding:8px;">No matching MilkDrop presets.</div>';
      listEl.querySelectorAll('[data-bc-key]').forEach((row) => {
        row.addEventListener('click', (e) => loadBcPreset(row.dataset.bcKey, e.shiftKey ? 0 : 2.2, true));
      });
    }

    async function ensureBcVisualizer() {
      if (destroyed || activeTab !== 'embedded') return false;
      if (isLowSpecPaused()) {
        showLowSpecPauseOverlay();
        return false;
      }
      const ctx = window.OmniDeckDSP?.getAudioContext?.();
      const srcNode = window.OmniDeckDSP?.getPostDspNode?.() || window.OmniDeckDSP?.getAnalysers?.()?.mono;
      const msgEl = el('#mds-bc-msg');
      if (!ctx || !srcNode) {
        if (msgEl) {
          msgEl.style.pointerEvents = 'none';
          msgEl.hidden = false;
          msgEl.textContent = 'Press Play to activate audio and start Embedded MilkDrop…';
        }
        return false;
      }
      if (bcViz && bcAudioCtxRef === ctx) {
        if (msgEl) { msgEl.style.pointerEvents = 'none'; msgEl.hidden = true; }
        return true;
      }
      if (msgEl) {
        msgEl.style.pointerEvents = 'none';
        msgEl.hidden = false;
        msgEl.textContent = 'Loading WebGL2 MilkDrop engine…';
      }
      try {
        const { bc, presets, extraImages } = await ensureButterchurnLoaded();
        if (destroyed || isLowSpecPaused()) return false;
        bcPresetsMap = presets;
        bcPresetKeys = Object.keys(presets).sort((a, b) => a.localeCompare(b));
        const { w, h } = syncBcCanvasSize();
        const canvas = el('#mds-bc-canvas');
        const lowSpec = Boolean(window.OmniDeckPerf?.isLowSpec?.());
        bcViz = bc.createVisualizer(ctx, canvas, {
          width: w,
          height: h,
          pixelRatio: lowSpec ? 0.75 : Math.min(window.devicePixelRatio || 1, 1.5),
          textureRatio: 1
        });
        if (extraImages && typeof bcViz.loadExtraImages === 'function') {
          try { bcViz.loadExtraImages(extraImages); } catch {}
        }
        bcViz.connectAudio(srcNode);
        bcAudioCtxRef = ctx;
        if (msgEl) { msgEl.style.pointerEvents = 'none'; msgEl.hidden = true; }
        if (!bcCurrentKey) nextBcPreset(0);
        else loadBcPreset(bcCurrentKey, 0, false);
        resetBcCycleTimer();
        return true;
      } catch (err) {
        if (msgEl) {
          msgEl.style.pointerEvents = 'none';
          msgEl.hidden = false;
          msgEl.textContent = `Embedded MilkDrop unavailable: ${err?.message || err}`;
        }
        return false;
      }
    }

    let bcInitAttemptAt = 0;
    function scheduleNextBcFrame() {
      if (destroyed || activeTab !== 'embedded' || isLowSpecPaused()) return;
      if (window.OmniDeckPerf?.isLowSpec?.()) {
        bcTimerId = setTimeout(() => {
          bcTimerId = 0;
          if (!destroyed && activeTab === 'embedded' && !isLowSpecPaused()) {
            bcRafId = requestAnimationFrame(bcRenderLoop);
          }
        }, 66);
      } else {
        bcRafId = requestAnimationFrame(bcRenderLoop);
      }
    }

    function bcRenderLoop() {
      bcRafId = 0;
      if (destroyed || activeTab !== 'embedded') return;
      if (isLowSpecPaused()) {
        showLowSpecPauseOverlay();
        return;
      }
      if (!document.hidden) {
        if (bcViz) {
          try { bcViz.render(); } catch {}
        } else {
          const now = performance.now();
          if (now - bcInitAttemptAt > 750) {
            bcInitAttemptAt = now;
            ensureBcVisualizer();
          }
        }
      }
      scheduleNextBcFrame();
    }

    function startBcLoop() {
      if (destroyed || activeTab !== 'embedded') return;
      if (isLowSpecPaused()) {
        stopBcLoop();
        showLowSpecPauseOverlay();
        return;
      }
      if (!bcRafId && !bcTimerId) {
        bcRafId = requestAnimationFrame(bcRenderLoop);
      }
      resetBcCycleTimer();
    }

    function stopBcLoop() {
      if (bcTimerId) { clearTimeout(bcTimerId); bcTimerId = 0; }
      if (bcRafId) { cancelAnimationFrame(bcRafId); bcRafId = 0; }
      if (bcCycleTimer) { clearInterval(bcCycleTimer); bcCycleTimer = null; }
    }

    // Wire Embedded MilkDrop controls
    el('#mds-bc-prev').addEventListener('click', () => prevBcPreset(2.0));
    el('#mds-bc-next').addEventListener('click', () => nextBcPreset(2.5));
    el('#mds-bc-cut').addEventListener('click', () => nextBcPreset(0));
    el('#mds-bc-lock').addEventListener('click', () => { bcLocked = !bcLocked; updateBcControlsUi(); });
    el('#mds-bc-shuf').addEventListener('click', () => { bcShuffle = !bcShuffle; updateBcControlsUi(); });
    el('#mds-bc-fav').addEventListener('click', () => {
      if (!bcCurrentKey) return;
      if (favs.bc.has(bcCurrentKey)) favs.bc.delete(bcCurrentKey);
      else favs.bc.add(bcCurrentKey);
      saveFavs(favs);
      updateBcControlsUi();
      if (!el('#mds-bc-drawer').hidden) renderBcList();
    });
    el('#mds-bc-cycle').addEventListener('change', (e) => {
      bcCycleSec = parseInt(e.target.value, 10) || 0;
      resetBcCycleTimer();
    });
    el('#mds-bc-list-btn').addEventListener('click', () => {
      const dr = el('#mds-bc-drawer');
      dr.hidden = !dr.hidden;
      el('#mds-bc-list-btn').classList.toggle('on', !dr.hidden);
      if (!dr.hidden) renderBcList();
      requestAnimationFrame(() => syncBcCanvasSize());
    });
    el('#mds-bc-search').addEventListener('input', () => renderBcList());
    el('#mds-bc-favonly').addEventListener('click', () => {
      bcFavOnly = !bcFavOnly;
      el('#mds-bc-favonly').classList.toggle('on', bcFavOnly);
      renderBcList();
    });
    const toggleBcFullscreen = () => {
      const stage = el('#mds-bc-stage');
      if (!stage) return;
      if (document.fullscreenElement === stage) document.exitFullscreen?.();
      else stage.requestFullscreen?.().catch(() => {});
    };
    el('#mds-bc-fs').addEventListener('click', toggleBcFullscreen);
    el('#mds-bc-canvas').addEventListener('dblclick', toggleBcFullscreen);

    bcResizeObs = new ResizeObserver(() => syncBcCanvasSize());
    bcResizeObs.observe(el('#mds-bc-stage'));

    // -------------------------------------------------------------------------
    // TAB 2: Controlled Native libprojectM 4.x Remote & .milk Preset Browser
    // -------------------------------------------------------------------------
    const bridge = window.deckBridge;
    let pmStatus = { running: false, controlled: false, liveState: null };
    let pmLive = null;
    let pmPresets = [];
    let pmFavOnly = false;

    function renderPmState() {
      const stEl = el('#mds-pm-status');
      const curEl = el('#mds-pm-cur');
      const togBtn = el('#mds-pm-toggle');
      if (stEl) {
        stEl.textContent = pmStatus.running
          ? (pmStatus.controlled ? 'Controlled libprojectM 4.x Running' : 'projectM Running (Legacy Uncontrolled)')
          : (pmStatus.controlled ? 'Controlled libprojectM 4.x Ready' : (pmStatus.binary ? 'projectM Ready' : 'projectM Not Installed'));
      }
      if (togBtn) {
        togBtn.textContent = pmStatus.running ? 'Close projectM' : 'Launch projectM';
        togBtn.classList.toggle('on', !pmStatus.running);
      }
      if (curEl) {
        if (pmLive?.presetName) {
          curEl.textContent = `${pmLive.presetName}${pmLive.total ? ` (${(pmLive.index || 0) + 1}/${pmLive.total})` : ''}`;
        } else {
          curEl.textContent = pmStatus.running ? 'Running — awaiting preset info' : 'Click Launch projectM for native 4K GPU visuals';
        }
      }

      const canCmd = Boolean(pmStatus.running && pmStatus.controlled);
      ['#mds-pm-prev', '#mds-pm-next', '#mds-pm-cut', '#mds-pm-lock', '#mds-pm-shuf', '#mds-pm-hardauto', '#mds-pm-fs', '#mds-pm-beat', '#mds-pm-dur', '#mds-pm-blend'].forEach((s) => {
        const node = el(s);
        if (node) node.disabled = !canCmd;
      });

      if (pmLive) {
        el('#mds-pm-lock')?.classList.toggle('on', Boolean(pmLive.locked));
        el('#mds-pm-lock').textContent = pmLive.locked ? '🔒 Locked' : '🔓 Lock';
        el('#mds-pm-shuf')?.classList.toggle('on', Boolean(pmLive.shuffle));
        el('#mds-pm-hardauto')?.classList.toggle('on', Boolean(pmLive.hardCutEnabled));
        el('#mds-pm-fs')?.classList.toggle('on', Boolean(pmLive.fullscreen));
        if (Number.isFinite(Number(pmLive.beatSensitivity))) {
          el('#mds-pm-beat').value = String(pmLive.beatSensitivity);
          el('#mds-pm-beat-val').textContent = Number(pmLive.beatSensitivity).toFixed(1);
        }
        if (Number.isFinite(Number(pmLive.presetDuration))) {
          el('#mds-pm-dur').value = String(Math.round(pmLive.presetDuration));
          el('#mds-pm-dur-val').textContent = `${Math.round(pmLive.presetDuration)}s`;
        }
        if (Number.isFinite(Number(pmLive.softCutDuration))) {
          el('#mds-pm-blend').value = String(pmLive.softCutDuration);
          el('#mds-pm-blend-val').textContent = `${Number(pmLive.softCutDuration).toFixed(1)}s`;
        }
      }

      const favBtn = el('#mds-pm-fav');
      if (favBtn) {
        const isF = Boolean(pmLive?.presetPath && favs.pm.has(pmLive.presetPath));
        favBtn.classList.toggle('fav', isF);
        favBtn.textContent = isF ? '★ Fav' : '☆ Fav';
      }
    }

    function renderPmList() {
      const listEl = el('#mds-pm-list');
      const countEl = el('#mds-pm-count');
      if (!listEl) return;
      const q = (el('#mds-pm-search')?.value || '').trim().toLowerCase();
      const terms = q.split(/\s+/).filter(Boolean);
      const filtered = pmPresets.filter((p) => {
        if (pmFavOnly && !favs.pm.has(p.path)) return false;
        if (!terms.length) return true;
        const hay = `${p.name} ${p.rel}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      });
      if (countEl) countEl.textContent = `${filtered.length} / ${pmPresets.length} presets`;
      listEl.innerHTML = filtered.slice(0, 180).map((p) => `
        <div class="mds-item ${pmLive?.presetPath === p.path ? 'cur' : ''}" data-pm-path="${esc(p.path)}" title="${esc(p.rel)}">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${favs.pm.has(p.path) ? '★ ' : ''}${esc(p.name)}</span>
        </div>
      `).join('') || '<div class="mds-sub" style="padding:8px;">No matching .milk presets found.</div>';

      listEl.querySelectorAll('[data-pm-path]').forEach((row) => {
        row.addEventListener('click', async (e) => {
          if (!pmStatus.running) {
            pmStatus = (await bridge?.toggleProjectM?.()) || pmStatus;
            renderPmState();
            setTimeout(() => bridge?.sendProjectMCommand?.({ cmd: 'load', path: row.dataset.pmPath, hardCut: Boolean(e.shiftKey) }), 500);
          } else {
            bridge?.sendProjectMCommand?.({ cmd: 'load', path: row.dataset.pmPath, hardCut: Boolean(e.shiftKey) });
          }
        });
      });
    }

    async function refreshPmData(forcePresets = false) {
      if (bridge?.getProjectMStatus) {
        pmStatus = (await bridge.getProjectMStatus()) || pmStatus;
        if (pmStatus.liveState) pmLive = pmStatus.liveState;
      }
      if (bridge?.listProjectMPresets) {
        const res = await bridge.listProjectMPresets(forcePresets);
        if (res?.ok && Array.isArray(res.presets)) pmPresets = res.presets;
      }
      renderPmState();
      renderPmList();
    }

    el('#mds-pm-toggle').addEventListener('click', async () => {
      pmStatus = (await bridge?.toggleProjectM?.()) || pmStatus;
      if (pmStatus.liveState) pmLive = pmStatus.liveState;
      renderPmState();
    });
    el('#mds-pm-prev').addEventListener('click', () => bridge?.sendProjectMCommand?.({ cmd: 'prev', hardCut: false }));
    el('#mds-pm-next').addEventListener('click', () => bridge?.sendProjectMCommand?.({ cmd: 'next', hardCut: false }));
    el('#mds-pm-cut').addEventListener('click', () => bridge?.sendProjectMCommand?.({ cmd: 'next', hardCut: true }));
    el('#mds-pm-lock').addEventListener('click', () => bridge?.sendProjectMCommand?.({ cmd: 'lock', value: !pmLive?.locked }));
    el('#mds-pm-shuf').addEventListener('click', () => bridge?.sendProjectMCommand?.({ cmd: 'shuffle', value: !pmLive?.shuffle }));
    el('#mds-pm-hardauto').addEventListener('click', () => bridge?.sendProjectMCommand?.({ cmd: 'hardCutEnabled', value: !pmLive?.hardCutEnabled }));
    el('#mds-pm-fs').addEventListener('click', () => bridge?.sendProjectMCommand?.({ cmd: 'fullscreen', value: !pmLive?.fullscreen }));
    el('#mds-pm-fav').addEventListener('click', () => {
      const p = pmLive?.presetPath;
      if (!p) return;
      if (favs.pm.has(p)) favs.pm.delete(p);
      else favs.pm.add(p);
      saveFavs(favs);
      renderPmState();
      renderPmList();
    });
    el('#mds-pm-beat').addEventListener('input', (e) => {
      const v = Number(e.target.value) || 1.0;
      el('#mds-pm-beat-val').textContent = v.toFixed(1);
      bridge?.sendProjectMCommand?.({ cmd: 'beatSensitivity', value: v });
    });
    el('#mds-pm-dur').addEventListener('input', (e) => {
      const v = Number(e.target.value) || 30;
      el('#mds-pm-dur-val').textContent = `${Math.round(v)}s`;
      bridge?.sendProjectMCommand?.({ cmd: 'duration', seconds: v });
    });
    el('#mds-pm-blend').addEventListener('input', (e) => {
      const v = Number(e.target.value) || 3;
      el('#mds-pm-blend-val').textContent = `${v.toFixed(1)}s`;
      bridge?.sendProjectMCommand?.({ cmd: 'softCut', seconds: v });
    });
    el('#mds-pm-search').addEventListener('input', () => renderPmList());
    el('#mds-pm-favonly').addEventListener('click', () => {
      pmFavOnly = !pmFavOnly;
      el('#mds-pm-favonly').classList.toggle('on', pmFavOnly);
      renderPmList();
    });
    el('#mds-pm-rescan').addEventListener('click', () => refreshPmData(true));

    const offPmStatus = bridge?.onProjectMStatus?.((st) => {
      pmStatus = st || pmStatus;
      if (!pmStatus.running) pmLive = null;
      else if (pmStatus.liveState) pmLive = pmStatus.liveState;
      renderPmState();
    });
    const offPmState = bridge?.onProjectMState?.((st) => {
      pmLive = st;
      renderPmState();
      if (activeTab === 'projectm') renderPmList();
    });

    // Tab switching
    container.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = b.dataset.tab;
        container.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x.dataset.tab === activeTab));
        el('#mds-tab-embedded').hidden = activeTab !== 'embedded';
        el('#mds-tab-projectm').hidden = activeTab !== 'projectm';
        if (activeTab === 'embedded') {
          requestAnimationFrame(() => { syncBcCanvasSize(); startBcLoop(); });
        } else {
          stopBcLoop();
          refreshPmData(false);
        }
      });
    });

    const onPerfChanged = () => {
      if (destroyed) return;
      if (!window.OmniDeckPerf?.isLowSpec?.()) {
        bcAllowLowSpecOverride = false;
        const msgEl = el('#mds-bc-msg');
        if (msgEl && bcViz) { msgEl.style.pointerEvents = 'none'; msgEl.hidden = true; }
      }
      if (activeTab === 'embedded') {
        syncBcCanvasSize();
        if (isLowSpecPaused()) {
          stopBcLoop();
          showLowSpecPauseOverlay();
        } else {
          stopBcLoop();
          startBcLoop();
        }
      }
    };
    window.addEventListener('omnideck:perf-mode-changed', onPerfChanged);

    const onVideoStateChanged = () => {
      if (destroyed || activeTab !== 'embedded') return;
      if (isLowSpecPaused()) {
        stopBcLoop();
        showLowSpecPauseOverlay();
      } else {
        const msgEl = el('#mds-bc-msg');
        if (msgEl && bcViz) { msgEl.style.pointerEvents = 'none'; msgEl.hidden = true; }
        stopBcLoop();
        startBcLoop();
      }
    };
    window.addEventListener('omnideck:video-state', onVideoStateChanged);

    // Pre-populate MilkDrop preset list even before playback initializes AudioContext
    if (!isLowSpecPaused()) {
      ensureButterchurnLoaded().then(({ presets }) => {
        if (destroyed) return;
        bcPresetsMap = presets;
        bcPresetKeys = Object.keys(presets).sort((a, b) => a.localeCompare(b));
        if (!el('#mds-bc-drawer').hidden) renderBcList();
      }).catch(() => {});
    }

    // Kick off default embedded mode
    updateBcControlsUi();
    startBcLoop();
    refreshPmData(false);

    container.__mdsCleanup = () => {
      destroyed = true;
      stopBcLoop();
      window.removeEventListener('omnideck:perf-mode-changed', onPerfChanged);
      window.removeEventListener('omnideck:video-state', onVideoStateChanged);
      if (bcResizeObs) { try { bcResizeObs.disconnect(); } catch {} }
      if (typeof offPmStatus === 'function') offPmStatus();
      if (typeof offPmState === 'function') offPmState();
    };
  }

  function unmountPanel(container) {
    if (container && typeof container.__mdsCleanup === 'function') {
      container.__mdsCleanup();
      delete container.__mdsCleanup;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({
    id: PANEL_ID,
    label: 'MilkDrop',
    pref: 'wide',
    mount: mountPanel,
    unmount: unmountPanel
  });
})();
