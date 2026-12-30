(() => {
  'use strict';

  const KEY = 'omnideck_rig_profiles_v1';
  const DEFAULTS = [
    { name: 'Flat Bypass',   deFizzMode: 'off',  crossfeed: false, mono: false, balance: 0, convolverEnabled: false },
    { name: 'Headphones',    deFizzMode: 'auto', crossfeed: true,  mono: false, balance: 0, convolverEnabled: true  },
    { name: 'Desk Speakers', deFizzMode: 'auto', crossfeed: false, mono: false, balance: 0, convolverEnabled: false },
    { name: 'Mono Check',    deFizzMode: 'off',  crossfeed: false, mono: true,  balance: 0, convolverEnabled: false }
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

  function mount(container) {
    let rigs = loadRigs();
    let activeName = '';

    function render() {
      container.innerHTML = `
        <div class="rp-root">
          <div class="rp-grid">
            ${rigs.map((r, i) => `
              <div class="rp-card ${activeName === r.name ? 'active' : ''}">
                <button class="rp-apply" data-idx="${i}">
                  <div class="rp-name">${esc(r.name)}</div>
                  <div class="rp-meta">De-Fizz: ${esc(String(r.deFizzMode).toUpperCase())} • CF: ${r.crossfeed ? 'ON' : 'OFF'} • Mono: ${r.mono ? 'ON' : 'OFF'}</div>
                </button>
                <button class="rp-del" data-del="${i}" title="Remove rig">✕</button>
              </div>
            `).join('')}
          </div>
          <div class="rp-foot">
            <input class="rp-inp" id="rp-new-name" type="text" placeholder="Save current DSP as…" />
            <button class="rp-btn" id="rp-save">+ Save Current</button>
          </div>
        </div>
      `;

      container.querySelectorAll('[data-idx]').forEach((b) => {
        b.addEventListener('click', () => {
          const r = rigs[Number(b.dataset.idx)];
          const dsp = window.OmniDeckDSP;
          if (!r || !dsp) return;
          dsp.setModule('deFizzMode', r.deFizzMode);
          dsp.setModule('crossfeed', Boolean(r.crossfeed));
          dsp.setModule('mono', Boolean(r.mono));
          dsp.setModule('balance', Number(r.balance || 0));
          if (dsp.getState()?.convolver?.loaded) {
            dsp.setModule('convolverEnabled', Boolean(r.convolverEnabled));
          }
          activeName = r.name;
          render();
        });
      });

      container.querySelectorAll('[data-del]').forEach((b) => {
        b.addEventListener('click', () => {
          rigs.splice(Number(b.dataset.del), 1);
          saveRigs(rigs);
          render();
        });
      });

      container.querySelector('#rp-save').addEventListener('click', () => {
        const inp = container.querySelector('#rp-new-name');
        const name = inp.value.trim();
        const st = window.OmniDeckDSP?.getState?.();
        if (!name || !st) return;
        rigs.push({
          name,
          deFizzMode: st.deFizzMode,
          crossfeed: st.crossfeed,
          mono: st.mono,
          balance: st.balance,
          convolverEnabled: Boolean(st.convolver?.enabled)
        });
        saveRigs(rigs);
        activeName = name;
        render();
      });
    }

    render();
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'rig-profiles', label: 'Rig Profiles', pref: 'compact', mount });
})();
