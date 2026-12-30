(() => {
  'use strict';

  const KEY = 'omnideck_rig_profiles_v1';
  const DEFAULTS = [
    { name: 'Flat Bypass',   deFizzMode: 'off',  crossfeed: false, mono: false, balance: 0, convolverEnabled: false, masterBypass: true },
    { name: 'Headphones',    deFizzMode: 'auto', crossfeed: true,  mono: false, balance: 0, convolverEnabled: true,  masterBypass: false },
    { name: 'Desk Speakers', deFizzMode: 'auto', crossfeed: false, mono: false, balance: 0, convolverEnabled: false, masterBypass: false },
    { name: 'Mono Check',    deFizzMode: 'off',  crossfeed: false, mono: true,  balance: 0, convolverEnabled: false, masterBypass: false }
  ];

  function loadRigs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (Array.isArray(parsed) && parsed.length) return parsed;
    } catch {}
    return DEFAULTS.map((r) => ({ ...r }));
  }

  function saveRigs(rigs) {
    try { localStorage.setItem(KEY, JSON.stringify(rigs)); } catch {}
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function matchesLiveState(rig, dsp) {
    const st = dsp?.getState?.();
    if (!st) return false;
    if (String(rig.deFizzMode || 'off') !== String(st.deFizzMode || 'off')) return false;
    if (Boolean(rig.crossfeed) !== Boolean(st.crossfeed)) return false;
    if (Boolean(rig.mono) !== Boolean(st.mono)) return false;
    if (Math.abs((Number(rig.balance) || 0) - (Number(st.balance) || 0)) > 0.01) return false;
    if (typeof rig.masterBypass === 'boolean' && rig.masterBypass !== Boolean(dsp.getMasterBypass?.())) return false;
    if (rig.eqPreset) {
      const eq = dsp.getEqState?.();
      if (eq?.preset && rig.eqPreset !== eq.preset) return false;
    }
    if (st.convolver?.loaded && Boolean(rig.convolverEnabled) !== Boolean(st.convolver?.enabled)) return false;
    return true;
  }

  function applyRig(r) {
    const dsp = window.OmniDeckDSP;
    if (!r || !dsp) return;
    if (r.deFizzMode) dsp.setModule('deFizzMode', r.deFizzMode);
    dsp.setModule('crossfeed', Boolean(r.crossfeed));
    dsp.setModule('mono', Boolean(r.mono));
    dsp.setModule('balance', Number(r.balance || 0));
    if (r.convolverEnabled === false || dsp.getState()?.convolver?.loaded) {
      dsp.setModule('convolverEnabled', Boolean(r.convolverEnabled));
    }
    if (Number.isFinite(Number(r.convolverMix))) {
      dsp.setModule('convolverMix', Number(r.convolverMix));
    }
    if (r.eqPreset) {
      dsp.setEqPreset?.(r.eqPreset);
    }
    if (typeof r.masterBypass === 'boolean') {
      dsp.setMasterBypass?.(r.masterBypass);
    }
  }

  function mount(container) {
    let rigs = loadRigs();
    let activeName = '';

    container.innerHTML = `
      <div class="rp-root">
        <div class="rp-grid" id="rp-grid"></div>
        <div class="rp-foot">
          <input class="rp-inp" id="rp-new-name" type="text" placeholder="Save current DSP as…" />
          <button class="rp-btn primary" id="rp-save">+ Save</button>
          <button class="rp-btn" id="rp-reset" title="Restore default rig presets">Reset</button>
        </div>
      </div>
    `;

    const gridEl = container.querySelector('#rp-grid');
    const nameInp = container.querySelector('#rp-new-name');
    const saveBtn = container.querySelector('#rp-save');
    const resetBtn = container.querySelector('#rp-reset');

    function renderGrid() {
      const dsp = window.OmniDeckDSP;
      const liveMatch = dsp ? rigs.find((r) => matchesLiveState(r, dsp)) : null;
      const highlighted = liveMatch ? liveMatch.name : activeName;

      gridEl.innerHTML = rigs.map((r, i) => {
        const meta = [
          `De-Fizz: ${String(r.deFizzMode || 'off').toUpperCase()}`,
          `CF: ${r.crossfeed ? 'ON' : 'OFF'}`,
          `Mono: ${r.mono ? 'ON' : 'OFF'}`
        ];
        if (r.eqPreset) meta.push(`EQ: ${r.eqPreset}`);
        if (r.masterBypass) meta.push('DRY');
        return `
          <div class="rp-card ${highlighted === r.name ? 'active' : ''}">
            <button class="rp-apply" data-idx="${i}">
              <div class="rp-name">${esc(r.name)}</div>
              <div class="rp-meta">${esc(meta.join(' • '))}</div>
            </button>
            <button class="rp-del" data-del="${i}" title="Remove rig">✕</button>
          </div>
        `;
      }).join('');

      gridEl.querySelectorAll('[data-idx]').forEach((b) => {
        b.addEventListener('click', () => {
          const r = rigs[Number(b.dataset.idx)];
          if (!r) return;
          activeName = r.name;
          applyRig(r);
          renderGrid();
        });
      });

      gridEl.querySelectorAll('[data-del]').forEach((b) => {
        b.addEventListener('click', () => {
          const removed = rigs.splice(Number(b.dataset.del), 1)[0];
          if (removed && removed.name === activeName) activeName = '';
          saveRigs(rigs);
          renderGrid();
        });
      });
    }

    function saveCurrent() {
      const name = nameInp.value.trim();
      const dsp = window.OmniDeckDSP;
      const st = dsp?.getState?.();
      if (!name || !st) return;
      const snapshot = {
        name,
        deFizzMode: st.deFizzMode,
        crossfeed: Boolean(st.crossfeed),
        mono: Boolean(st.mono),
        balance: Number(st.balance || 0),
        convolverEnabled: Boolean(st.convolver?.enabled),
        convolverMix: Number(st.convolver?.mix ?? 1),
        eqPreset: dsp.getEqState?.()?.preset || null,
        masterBypass: Boolean(dsp.getMasterBypass?.())
      };
      const existingIdx = rigs.findIndex((r) => String(r.name || '').toLowerCase() === name.toLowerCase());
      if (existingIdx >= 0) rigs[existingIdx] = snapshot;
      else rigs.push(snapshot);
      saveRigs(rigs);
      activeName = name;
      nameInp.value = '';
      renderGrid();
    }

    saveBtn.addEventListener('click', saveCurrent);
    nameInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveCurrent();
      }
    });
    resetBtn.addEventListener('click', () => {
      rigs = DEFAULTS.map((r) => ({ ...r }));
      activeName = '';
      saveRigs(rigs);
      renderGrid();
    });

    const onDspUpdate = () => renderGrid();
    window.addEventListener('omnideck:dsp-updated', onDspUpdate);
    renderGrid();

    container.__rpCleanup = () => {
      window.removeEventListener('omnideck:dsp-updated', onDspUpdate);
    };
  }

  function unmount(container) {
    if (container && typeof container.__rpCleanup === 'function') {
      container.__rpCleanup();
      delete container.__rpCleanup;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'rig-profiles', label: 'Rig Profiles', pref: 'compact', mount, unmount });
})();
