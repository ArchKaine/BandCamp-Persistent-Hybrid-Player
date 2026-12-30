/* ============================================================================
 * OmniDeck Studio Plugin — Per-Output-Device DSP Profiles
 * Consumer of window.OmniDeckDSP & window.OmniDeckPanels
 * ============================================================================ */
(() => {
  'use strict';

  const PANEL_ID = 'device-dsp-profiles';
  const STORAGE_KEY = 'omnideck_device_dsp_profiles_v1';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function loadStore() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        autoSwitch: parsed.autoSwitch !== false,
        profiles: (parsed.profiles && typeof parsed.profiles === 'object') ? parsed.profiles : {}
      };
    } catch {
      return { autoSwitch: true, profiles: {} };
    }
  }

  function saveStore(store) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch {}
  }

  function captureCurrentProfile(label) {
    const dsp = window.OmniDeckDSP;
    if (!dsp) return null;
    const st = dsp.getState?.() || {};
    const eq = dsp.getEqState?.() || {};
    return {
      label: label || 'System Default',
      savedAt: Date.now(),
      eqPreset: eq.preset || 'Flat',
      autoEq: dsp.getAutoEqProfile?.() || null,
      crossfeed: Boolean(st.crossfeed),
      mono: Boolean(st.mono),
      balance: Number(st.balance || 0),
      deFizzMode: st.deFizzMode || 'off',
      convolverEnabled: Boolean(st.convolver?.enabled),
      convolverMix: Number(st.convolver?.mix ?? 1),
      masterBypass: Boolean(dsp.getMasterBypass?.())
    };
  }

  let applyingProfile = false;
  function applyProfile(profile) {
    const dsp = window.OmniDeckDSP;
    if (!dsp || !profile) return false;
    applyingProfile = true;
    try {
      if (profile.eqPreset) dsp.setEqPreset?.(profile.eqPreset);
      dsp.setAutoEqProfile?.(profile.autoEq || null);
      dsp.setModule?.('crossfeed', Boolean(profile.crossfeed));
      dsp.setModule?.('mono', Boolean(profile.mono));
      dsp.setModule?.('balance', Number(profile.balance || 0));
      if (['off', 'auto', 'on'].includes(profile.deFizzMode)) {
        dsp.setModule?.('deFizzMode', profile.deFizzMode);
      }
      if (typeof profile.convolverEnabled === 'boolean' && (profile.convolverEnabled === false || dsp.getState()?.convolver?.loaded)) {
        dsp.setModule?.('convolverEnabled', profile.convolverEnabled);
      }
      if (Number.isFinite(Number(profile.convolverMix))) {
        dsp.setModule?.('convolverMix', Number(profile.convolverMix));
      }
      if (typeof profile.masterBypass === 'boolean') {
        dsp.setMasterBypass?.(profile.masterBypass);
      }
      return true;
    } finally {
      setTimeout(() => { applyingProfile = false; }, 60);
    }
  }

  let lastAppliedSink = null;
  function maybeAutoApplyForCurrentSink() {
    if (applyingProfile) return;
    const store = loadStore();
    if (!store.autoSwitch) return;
    const sinkKey = window.OmniDeckDSP?.getAudioSinkId?.() || 'default';
    if (sinkKey === lastAppliedSink) return;
    lastAppliedSink = sinkKey;
    const prof = store.profiles[sinkKey];
    if (prof) applyProfile(prof);
  }

  // Global background watcher so device auto-switching works even when panel is closed
  if (window.__odDevDspSinkListener) {
    window.removeEventListener('omnideck:dsp-updated', window.__odDevDspSinkListener);
  }
  window.__odDevDspSinkListener = () => maybeAutoApplyForCurrentSink();
  window.addEventListener('omnideck:dsp-updated', window.__odDevDspSinkListener);

  function injectStyles() {
    if (document.getElementById('ddsp-styles')) return;
    const style = document.createElement('style');
    style.id = 'ddsp-styles';
    style.textContent = `
      .ddsp-wrap { padding: 10px 12px; display: flex; flex-direction: column; gap: 9px; font-size: 12px; color: var(--text, #edf0f5); height: 100%; box-sizing: border-box; overflow: auto; }
      .ddsp-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .ddsp-title { font-weight: 700; font-size: 13px; }
      .ddsp-sub { color: var(--text-muted, #939cad); font-size: 11px; }
      .ddsp-card { background: var(--bg-elevated, rgba(255,255,255,0.04)); border: 1px solid var(--border, rgba(255,255,255,0.08)); border-radius: var(--radius-md, 8px); padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
      .ddsp-card.active { border-color: var(--accent-border, rgba(29,160,195,0.5)); background: var(--accent-tint, rgba(29,160,195,0.08)); }
      .ddsp-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
      .ddsp-btn { background: var(--bg-panel, rgba(255,255,255,0.07)); color: var(--text, inherit); border: 1px solid var(--border-strong, rgba(255,255,255,0.14)); border-radius: var(--radius-sm, 6px); padding: 4px 8px; font-size: 11px; font-weight: 600; cursor: pointer; }
      .ddsp-btn:hover { background: var(--bg-hover, rgba(255,255,255,0.14)); }
      .ddsp-btn.on { background: var(--accent, #1da0c3); color: var(--accent-fg, #0b1015); border-color: var(--accent-border, transparent); }
      .ddsp-tags { display: flex; gap: 4px; flex-wrap: wrap; font-size: 10px; font-family: var(--font-mono, monospace); color: var(--text-muted, #939cad); }
      .ddsp-tag { background: var(--bg-inset, rgba(0,0,0,0.2)); border: 1px solid var(--border, rgba(255,255,255,0.08)); border-radius: 4px; padding: 1px 5px; }
    `;
    document.head.appendChild(style);
  }

  function mountPanel(container) {
    injectStyles();
    container.innerHTML = `
      <div class="ddsp-wrap">
        <div class="ddsp-head">
          <div>
            <div class="ddsp-title">Per-Device DSP Profiles</div>
            <div class="ddsp-sub" id="ddsp-status">Auto-switch EQ, AutoEQ &amp; Crossfeed per output</div>
          </div>
          <div class="ddsp-row">
            <button class="ddsp-btn" id="ddsp-auto-btn">Auto-Switch</button>
            <button class="ddsp-btn" id="ddsp-refresh-btn">↻</button>
          </div>
        </div>
        <div id="ddsp-list" style="display:flex;flex-direction:column;gap:7px;"></div>
      </div>
    `;

    const el = (sel) => container.querySelector(sel);
    let renderSeq = 0;

    async function render() {
      const seq = ++renderSeq;
      const store = loadStore();
      const autoBtn = el('#ddsp-auto-btn');
      if (autoBtn) {
        autoBtn.classList.toggle('on', store.autoSwitch);
        autoBtn.textContent = store.autoSwitch ? 'Auto-Switch: ON' : 'Auto-Switch: OFF';
      }

      const activeSink = window.OmniDeckDSP?.getAudioSinkId?.() || '';
      const devices = [{ deviceId: '', key: 'default', label: 'System Default Output' }];
      try {
        if (navigator.mediaDevices?.enumerateDevices) {
          const all = await navigator.mediaDevices.enumerateDevices();
          all.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default').forEach((d, idx) => {
            devices.push({
              deviceId: d.deviceId,
              key: d.deviceId,
              label: d.label || `Audio Output ${idx + 1}`
            });
          });
        }
      } catch {}

      if (seq !== renderSeq || !container.isConnected) return;
      const listEl = el('#ddsp-list');
      if (!listEl) return;
      listEl.innerHTML = devices.map((dev) => {
        const isActive = dev.deviceId === activeSink;
        const prof = store.profiles[dev.key] || null;
        const tags = [];
        if (prof) {
          if (prof.eqPreset) tags.push(`EQ: ${prof.eqPreset}`);
          if (prof.autoEq?.name) tags.push(`AutoEQ: ${prof.autoEq.name}`);
          if (prof.crossfeed) tags.push('Crossfeed');
          if (prof.mono) tags.push('Mono');
          if (prof.deFizzMode && prof.deFizzMode !== 'off') tags.push(`De-Fizz: ${prof.deFizzMode.toUpperCase()}`);
          if (prof.convolverEnabled) tags.push(`IR ${Math.round((prof.convolverMix ?? 1) * 100)}%`);
        }
        return `
          <div class="ddsp-card ${isActive ? 'active' : ''}">
            <div class="ddsp-row">
              <strong>${esc(dev.label)} ${isActive ? '<span style="opacity:0.7;font-size:10px;">(ACTIVE)</span>' : ''}</strong>
              <div class="ddsp-row">
                ${!isActive ? `<button class="ddsp-btn" data-use="${esc(dev.deviceId)}" data-key="${esc(dev.key)}">Use</button>` : ''}
                <button class="ddsp-btn" data-save-key="${esc(dev.key)}" data-save-label="${esc(dev.label)}">Save DSP</button>
                ${prof ? `<button class="ddsp-btn" data-apply-key="${esc(dev.key)}">Apply</button>` : ''}
                ${prof ? `<button class="ddsp-btn" data-del-key="${esc(dev.key)}">✕</button>` : ''}
              </div>
            </div>
            ${prof
              ? `<div class="ddsp-tags">${tags.map((t) => `<span class="ddsp-tag">${esc(t)}</span>`).join('')}</div>`
              : `<div class="ddsp-sub">No saved DSP profile yet — configure EQ/Crossfeed/AutoEQ and click <strong>Save DSP</strong>.</div>`}
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('[data-use]').forEach((b) => {
        b.addEventListener('click', async () => {
          const sinkId = b.dataset.use;
          const key = b.dataset.key;
          lastAppliedSink = key;
          await window.OmniDeckDSP?.setAudioSinkId?.(sinkId);
          const st = loadStore();
          if (st.profiles[key]) applyProfile(st.profiles[key]);
          el('#ddsp-status').textContent = `Switched output${st.profiles[key] ? ' & applied saved DSP profile' : ''}.`;
          render();
        });
      });

      listEl.querySelectorAll('[data-save-key]').forEach((b) => {
        b.addEventListener('click', () => {
          const key = b.dataset.saveKey;
          const label = b.dataset.saveLabel;
          const st = loadStore();
          const snap = captureCurrentProfile(label);
          if (!snap) return;
          st.profiles[key] = snap;
          saveStore(st);
          el('#ddsp-status').textContent = `Saved DSP profile for "${label}".`;
          render();
        });
      });

      listEl.querySelectorAll('[data-apply-key]').forEach((b) => {
        b.addEventListener('click', () => {
          const key = b.dataset.applyKey;
          const st = loadStore();
          if (st.profiles[key]) {
            applyProfile(st.profiles[key]);
            el('#ddsp-status').textContent = `Applied profile "${st.profiles[key].label}".`;
          }
        });
      });

      listEl.querySelectorAll('[data-del-key]').forEach((b) => {
        b.addEventListener('click', () => {
          const key = b.dataset.delKey;
          const st = loadStore();
          delete st.profiles[key];
          saveStore(st);
          el('#ddsp-status').textContent = 'Deleted saved device profile.';
          render();
        });
      });
    }

    el('#ddsp-auto-btn').addEventListener('click', () => {
      const st = loadStore();
      st.autoSwitch = !st.autoSwitch;
      saveStore(st);
      render();
    });
    el('#ddsp-refresh-btn').addEventListener('click', () => render());

    const onUpdate = () => render();
    const onDeviceChange = () => {
      maybeAutoApplyForCurrentSink();
      render();
    };
    window.addEventListener('omnideck:dsp-updated', onUpdate);
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
    render();

    container.__ddspCleanup = () => {
      window.removeEventListener('omnideck:dsp-updated', onUpdate);
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    };
  }

  function unmountPanel(container) {
    if (container && typeof container.__ddspCleanup === 'function') {
      container.__ddspCleanup();
      delete container.__ddspCleanup;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({
    id: PANEL_ID,
    label: 'Device DSP',
    pref: 'compact',
    mount: mountPanel,
    unmount: unmountPanel
  });
})();
