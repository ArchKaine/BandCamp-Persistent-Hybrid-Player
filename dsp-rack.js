/* ============================================================================
 * OmniDeck Studio v5 — Pedalboard DSP Rack + IR Convolver Panel
 * Consumer of window.OmniDeckPanels.registerPanel() & window.OmniDeckDSP
 * ============================================================================ */
(() => {
  'use strict';

  function injectStyles() {
    if (document.getElementById('dsp-rack-styles')) return;
    const style = document.createElement('style');
    style.id = 'dsp-rack-styles';
    style.textContent = `
      .dspr-root {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        padding: 10px 12px;
        gap: 10px;
        overflow: auto;
        color: var(--text, #e2e8f0);
        font-size: 12px;
      }
      .dspr-flow {
        font-size: 10.5px;
        color: var(--text-muted, #939cad);
        padding: 6px 9px;
        border-radius: var(--radius-sm, 6px);
        background: var(--bg-inset, rgba(0,0,0,0.22));
        border: 1px solid var(--border, rgba(255,255,255,0.07));
        white-space: nowrap;
        overflow-x: auto;
      }
      .dspr-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .dspr-card {
        background: var(--bg-elevated, rgba(0,0,0,0.28));
        border: 1px solid var(--border, rgba(255,255,255,0.1));
        border-radius: var(--radius-md, 8px);
        padding: 9px 11px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        transition: border-color 0.15s ease, opacity 0.15s ease;
      }
      .dspr-card.active {
        border-color: var(--accent-border, rgba(56,189,248,0.45));
      }
      .dspr-card.dragging {
        opacity: 0.45;
      }
      .dspr-card-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .dspr-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .dspr-handle {
        cursor: grab;
        color: var(--text-muted, #939cad);
        font-size: 14px;
        user-select: none;
      }
      .dspr-name {
        font-weight: 700;
        font-size: 12.5px;
      }
      .dspr-sub {
        font-size: 11px;
        color: var(--text-muted, #939cad);
      }
      .dspr-controls {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .dspr-btn {
        padding: 3px 8px;
        border-radius: var(--radius-sm, 5px);
        border: 1px solid var(--border-strong, rgba(255,255,255,0.16));
        background: var(--bg-panel, rgba(255,255,255,0.06));
        color: var(--text, inherit);
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }
      .dspr-btn:hover { background: var(--bg-hover, rgba(255,255,255,0.13)); }
      .dspr-btn.on {
        border-color: var(--accent-border, rgba(56,189,248,0.55));
        background: var(--accent, #1da0c3);
        color: var(--accent-fg, #0b1015);
      }
      .dspr-row {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .dspr-slider {
        flex: 1 1 110px;
        accent-color: var(--accent, #38bdf8);
      }
      .dspr-out {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        padding: 8px 10px;
        border-radius: var(--radius-md, 7px);
        background: var(--bg-elevated, rgba(0,0,0,0.22));
        border: 1px solid var(--border, rgba(255,255,255,0.08));
      }
      .dspr-status {
        font-size: 11px;
        color: var(--text-muted, #939cad);
        min-height: 14px;
      }
    `;
    document.head.appendChild(style);
  }

  function mountDspRack(container) {
    injectStyles();
    container.innerHTML = `
      <div class="dspr-root">
        <div class="dspr-flow" id="dspr-flow">Input → ReplayGain → 10-Band EQ → [Rack] → Output &amp; Limiter</div>
        <div class="dspr-list" id="dspr-list"></div>
        <div class="dspr-out" id="dspr-out"></div>
        <div class="dspr-status" id="dspr-status"></div>
        <input type="file" id="dspr-ir-input" accept=".wav,.flac,.ogg,.mp3,.m4a,.aiff" hidden />
      </div>
    `;

    const flowEl = container.querySelector('#dspr-flow');
    const listEl = container.querySelector('#dspr-list');
    const outEl = container.querySelector('#dspr-out');
    const statusEl = container.querySelector('#dspr-status');
    const irInput = container.querySelector('#dspr-ir-input');

    let dragId = null;

    function moveSlot(id, delta) {
      const api = window.OmniDeckDSP;
      if (!api) return;
      const order = [...api.getState().order];
      const idx = order.indexOf(id);
      const next = idx + delta;
      if (idx < 0 || next < 0 || next >= order.length) return;
      [order[idx], order[next]] = [order[next], order[idx]];
      api.setOrder(order);
    }

    function render() {
      const api = window.OmniDeckDSP;
      if (!api) {
        listEl.innerHTML = '<div class="dspr-sub">DSP engine not ready yet.</div>';
        return;
      }
      const st = api.getState();
      const labels = { autoeq: 'AutoEQ', defizz: 'De-Fizz', convolver: 'IR Convolver' };
      for (const ins of (st.inserts || [])) labels[ins.id] = ins.name || ins.id;
      flowEl.textContent = `Input → ReplayGain → 10-Band EQ → ${st.order.map((k) => labels[k] || k).join(' → ')} → Crossfeed/Balance → Contour → Glue → Soft Limiter`;

      listEl.innerHTML = '';
      st.order.forEach((id, idx) => {
        const card = document.createElement('div');
        card.className = 'dspr-card';
        card.draggable = true;
        card.dataset.slotId = id;

        card.addEventListener('dragstart', () => {
          dragId = id;
          card.classList.add('dragging');
        });
        card.addEventListener('dragend', () => {
          dragId = null;
          card.classList.remove('dragging');
        });
        card.addEventListener('dragover', (e) => e.preventDefault());
        card.addEventListener('drop', (e) => {
          e.preventDefault();
          if (!dragId || dragId === id) return;
          const order = [...api.getState().order];
          const from = order.indexOf(dragId);
          const to = order.indexOf(id);
          if (from >= 0 && to >= 0) {
            const [item] = order.splice(from, 1);
            order.splice(to, 0, item);
            api.setOrder(order);
          }
        });

        const moveBtns = `
          <button class="dspr-btn" data-act="up" ${idx === 0 ? 'disabled' : ''} title="Move earlier in chain">▲</button>
          <button class="dspr-btn" data-act="down" ${idx === st.order.length - 1 ? 'disabled' : ''} title="Move later in chain">▼</button>
        `;

        if (id === 'autoeq') {
          if (st.autoEqName) card.classList.add('active');
          card.innerHTML = `
            <div class="dspr-card-top">
              <div class="dspr-left">
                <span class="dspr-handle" title="Drag to reorder">⠿</span>
                <div>
                  <div class="dspr-name">Parametric AutoEQ</div>
                  <div class="dspr-sub">${st.autoEqName ? `Active: ${st.autoEqName}` : 'No headphone AutoEQ profile loaded'}</div>
                </div>
              </div>
              <div class="dspr-controls">${moveBtns}</div>
            </div>
          `;
        } else if (id === 'defizz') {
          if (st.deFizzActive || st.deFizzMode === 'on') card.classList.add('active');
          card.innerHTML = `
            <div class="dspr-card-top">
              <div class="dspr-left">
                <span class="dspr-handle" title="Drag to reorder">⠿</span>
                <div>
                  <div class="dspr-name">Sensory De-Fizz</div>
                  <div class="dspr-sub">${st.deFizzMode === 'auto' ? (st.deFizzActive ? 'Auto (Engaged on 16k shelf)' : 'Auto (True Bypass)') : st.deFizzMode === 'on' ? 'Always Engaged' : 'Bypassed'}</div>
                </div>
              </div>
              <div class="dspr-controls">
                <button class="dspr-btn ${st.deFizzMode === 'off' ? 'on' : ''}" data-defizz="off">OFF</button>
                <button class="dspr-btn ${st.deFizzMode === 'auto' ? 'on' : ''}" data-defizz="auto">AUTO</button>
                <button class="dspr-btn ${st.deFizzMode === 'on' ? 'on' : ''}" data-defizz="on">ON</button>
                ${moveBtns}
              </div>
            </div>
          `;
        } else if (id === 'convolver') {
          const conv = st.convolver;
          if (conv.enabled && conv.loaded) card.classList.add('active');
          card.innerHTML = `
            <div class="dspr-card-top">
              <div class="dspr-left">
                <span class="dspr-handle" title="Drag to reorder">⠿</span>
                <div>
                  <div class="dspr-name">IR Convolver (Headphone / Room)</div>
                  <div class="dspr-sub">${conv.irName ? conv.irName : 'No Impulse Response (.wav) loaded'}</div>
                </div>
              </div>
              <div class="dspr-controls">
                <button class="dspr-btn ${conv.enabled ? 'on' : ''}" data-act="conv-toggle" ${!conv.loaded ? 'disabled' : ''}>${conv.enabled ? 'ON' : 'BYPASS'}</button>
                <button class="dspr-btn" data-act="conv-load">Load IR…</button>
                ${conv.loaded ? '<button class="dspr-btn" data-act="conv-clear">Clear</button>' : ''}
                ${moveBtns}
              </div>
            </div>
            <div class="dspr-row">
              <span class="dspr-sub">Dry/Wet Mix</span>
              <input class="dspr-slider" type="range" min="0" max="100" step="1" value="${Math.round(conv.mix * 100)}" data-act="conv-mix" ${!conv.loaded ? 'disabled' : ''} />
              <span class="dspr-sub" id="dspr-mix-val">${Math.round(conv.mix * 100)}%</span>
            </div>
          `;
        } else {
          const ins = (st.inserts || []).find((x) => x.id === id);
          if (ins) {
            if (ins.enabled) card.classList.add('active');
            card.innerHTML = `
              <div class="dspr-card-top">
                <div class="dspr-left">
                  <span class="dspr-handle" title="Drag to reorder">⠿</span>
                  <div>
                    <div class="dspr-name">${ins.name} <span style="opacity:0.55;font-size:10px;font-weight:500;">PLUGIN</span></div>
                    <div class="dspr-sub">${ins.subtitle || (ins.enabled ? 'Active' : 'Bypassed')}</div>
                  </div>
                </div>
                <div class="dspr-controls">
                  <button class="dspr-btn ${ins.enabled ? 'on' : ''}" data-ins-toggle="${ins.id}">${ins.enabled ? 'ON' : 'BYPASS'}</button>
                  ${moveBtns}
                </div>
              </div>
            `;
            card.querySelector('[data-ins-toggle]')?.addEventListener('click', () => {
              api.setInsertEnabled?.(ins.id, !ins.enabled);
            });
          }
        }

        card.addEventListener('click', (e) => {
          const btn = e.target.closest('button');
          if (!btn) return;
          if (btn.dataset.act === 'up') moveSlot(id, -1);
          else if (btn.dataset.act === 'down') moveSlot(id, 1);
          else if (btn.dataset.defizz) api.setModule('deFizzMode', btn.dataset.defizz);
          else if (btn.dataset.act === 'conv-toggle') api.setModule('convolverEnabled', !st.convolver.enabled);
          else if (btn.dataset.act === 'conv-load') irInput.click();
          else if (btn.dataset.act === 'conv-clear') {
            api.clearImpulseResponse();
            statusEl.textContent = 'Impulse Response cleared.';
          }
        });

        const mixSlider = card.querySelector('[data-act="conv-mix"]');
        if (mixSlider) {
          mixSlider.addEventListener('input', () => {
            const pct = Number(mixSlider.value) || 0;
            const valEl = card.querySelector('#dspr-mix-val');
            if (valEl) valEl.textContent = `${pct}%`;
            api.setModule('convolverMix', pct / 100);
          });
        }

        listEl.appendChild(card);
      });

      outEl.innerHTML = `
        <div class="dspr-controls">
          <span class="dspr-sub">Output Stage:</span>
          <button class="dspr-btn ${st.crossfeed ? 'on' : ''}" id="dspr-cf-btn">Crossfeed</button>
          <button class="dspr-btn ${st.mono ? 'on' : ''}" id="dspr-mono-btn">Mono</button>
        </div>
        <div class="dspr-row" style="min-width:170px;">
          <span class="dspr-sub">Bal</span>
          <input class="dspr-slider" id="dspr-bal" type="range" min="-100" max="100" step="1" value="${Math.round(st.balance * 100)}" />
          <span class="dspr-sub">${st.balance === 0 ? 'C' : st.balance < 0 ? `L${Math.abs(Math.round(st.balance * 100))}` : `R${Math.round(st.balance * 100)}`}</span>
        </div>
      `;

      outEl.querySelector('#dspr-cf-btn')?.addEventListener('click', () => api.setModule('crossfeed', !st.crossfeed));
      outEl.querySelector('#dspr-mono-btn')?.addEventListener('click', () => api.setModule('mono', !st.mono));
      outEl.querySelector('#dspr-bal')?.addEventListener('input', (e) => api.setModule('balance', Number(e.target.value) / 100));
    }

    irInput.addEventListener('change', async () => {
      const file = irInput.files?.[0];
      irInput.value = '';
      if (!file || !window.OmniDeckDSP) return;
      statusEl.textContent = `Loading IR: ${file.name}…`;
      try {
        const buf = await file.arrayBuffer();
        const res = await window.OmniDeckDSP.loadImpulseResponse(buf, file.name);
        if (res?.ok) {
          statusEl.textContent = res.pending
            ? `Queued IR "${file.name}" (will activate on playback).`
            : `Loaded IR "${file.name}" (${res.duration.toFixed(2)}s @ ${res.sampleRate} Hz).`;
        } else {
          statusEl.textContent = res?.error || 'Failed to load IR.';
        }
      } catch (err) {
        statusEl.textContent = `IR load error: ${err?.message || err}`;
      }
    });

    const onUpdate = () => render();
    window.addEventListener('omnideck:dsp-updated', onUpdate);
    container.__dsprCleanup = () => window.removeEventListener('omnideck:dsp-updated', onUpdate);
    render();
  }

  function unmountDspRack(container) {
    if (container && typeof container.__dsprCleanup === 'function') {
      container.__dsprCleanup();
      delete container.__dsprCleanup;
    }
  }

  if (window.OmniDeckPanels?.registerPanel) {
    window.OmniDeckPanels.registerPanel({
      id: 'dsp-rack',
      label: 'DSP Rack',
      pref: 'wide',
      mount: mountDspRack,
      unmount: unmountDspRack
    });
  }
})();
