(() => {
  'use strict';

  const CTRL_BASE = 'http://127.0.0.1:47921';

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function setToggle(el, on) {
    if (el) el.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  async function ctrlFetch(path, body) {
    const res = await fetch(`${CTRL_BASE}${path}`, body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { method: 'GET' });
    return res.json();
  }

  function mount(container) {
    if (!container) return;
    if (typeof container.__smStop === 'function') { container.__smStop(); delete container.__smStop; }
    container.innerHTML = '';

    const bridge = window.deckBridge?.speakerMatrix;
    let state = {
      running: false, balance: 0, loudnessEnabled: false, activeClassId: 'speakers',
      deviceClasses: [], xoverLink: { enabled: false }, bluetoothCards: [], presets: {}, speakers: [], limiterAvailable: true
    };
    let smart = { busesActive: false, duckEnabled: false, duckingNow: false };
    let usingStandalone = false;
    let destroyed = false;
    let balTimer = null;
    const trimTimers = new Map();

    const root = document.createElement('div');
    root.className = 'sm-remote';
    root.innerHTML = `
      <div class="sm-r-row">
        <div class="sm-r-bar"><strong>Speaker Matrix</strong><span class="sm-r-badge" data-el="badge">OFFLINE</span></div>
        <div class="sm-r-bar">
          <button class="sm-r-btn primary" data-el="powerBtn">Engage</button>
          <button class="sm-r-btn" data-el="openAppBtn" title="Open full Speaker Matrix Studio (RTA, EQ Curves, Calibration)">Studio App ↗</button>
        </div>
      </div>

      <div class="sm-r-card">
        <div class="sm-r-bar" data-el="classPills"></div>
        <div class="sm-r-bar">
          <button class="sm-r-btn mini" aria-pressed="false" data-el="loudBtn" title="Dynamic Fletcher-Munson loudness contour">Loudness</button>
          <button class="sm-r-btn mini" aria-pressed="false" data-el="xoBtn" title="Linked multi-way active crossover">Link XO</button>
          <button class="sm-r-btn mini ok-on" aria-pressed="false" data-el="duckBtn" hidden title="Auto-duck Music bus on Voice activity">Auto-Duck</button>
          <button class="sm-r-btn mini ok-on" aria-pressed="false" data-el="btBtn" hidden title="Lock Bluetooth headphones to best A2DP codec">BT: Lock A2DP</button>
        </div>
      </div>

      <div class="sm-r-card">
        <div class="sm-r-row">
          <span class="sm-r-hint">Preset</span>
          <select class="sm-r-select" data-el="presetSel"><option value="">— Saved Presets —</option></select>
        </div>
        <div class="sm-r-slider">
          <span class="sm-r-hint">A ↔ B</span>
          <input type="range" min="-100" max="100" step="1" value="0" data-el="balSlider">
          <span class="sm-r-val" data-el="balVal">Center</span>
        </div>
      </div>

      <div class="sm-r-strips" data-el="stripsEl"></div>
      <div class="sm-r-hint" data-el="statusMsg">Connecting to Speaker Matrix…</div>
    `;
    container.appendChild(root);

    const q = (el) => root.querySelector(`[data-el="${el}"]`);
    const badgeEl = q('badge'), powerBtn = q('powerBtn'), openAppBtn = q('openAppBtn');
    const classPills = q('classPills'), loudBtn = q('loudBtn'), xoBtn = q('xoBtn'), duckBtn = q('duckBtn'), btBtn = q('btBtn');
    const presetSel = q('presetSel'), balSlider = q('balSlider'), balVal = q('balVal'), stripsEl = q('stripsEl'), statusMsg = q('statusMsg');

    async function patchSpeaker(spk, patch) {
      Object.assign(spk, patch);
      if (usingStandalone) {
        const res = await ctrlFetch('/api/speaker', { sink: spk.sink, patch }).catch(() => null);
        if (res?.state) state = { ...state, ...res.state };
      } else {
        await bridge?.update?.({ balance: state.balance, loudnessEnabled: state.loudnessEnabled, speakers: state.speakers }).catch(() => {});
      }
    }

    function renderStrips() {
      stripsEl.innerHTML = '';
      const spks = state.speakers || [];
      if (!spks.length) {
        stripsEl.innerHTML = '<div class="sm-r-hint">No hardware outputs detected.</div>';
        return;
      }
      const clsMap = new Map((state.deviceClasses || []).map((c) => [c.id, c.name]));

      spks.forEach((spk) => {
        const clsName = clsMap.get(spk.classId) || 'Output';
        const card = document.createElement('div');
        card.className = 'sm-r-strip';
        card.innerHTML = `
          <div class="sm-r-row">
            <div style="min-width:0;">
              <div class="sm-r-strip-title" title="${esc(spk.sink)}">${esc(spk.label)}</div>
              <div class="sm-r-cls-tag">${esc(clsName)} · ${spk.xoverOrder || 24}dB</div>
            </div>
            <div class="sm-r-bar">
              <button class="sm-r-btn mini mute-on" aria-pressed="${spk.mute ? 'true' : 'false'}" data-act="mute" title="Mute">M</button>
              <button class="sm-r-btn mini solo-on" aria-pressed="${spk.solo ? 'true' : 'false'}" data-act="solo" title="Solo">S</button>
              <button class="sm-r-btn mini" aria-pressed="${spk.phaseInvert ? 'true' : 'false'}" data-act="phase" title="Phase Invert (180°)">Ø</button>
              <button class="sm-r-btn mini" aria-pressed="${spk.bypassEq ? 'true' : 'false'}" data-act="bypass" title="Bypass EQ">BYP</button>
              ${spk.irPath ? `<button class="sm-r-btn mini ok-on" aria-pressed="${spk.irEnabled ? 'true' : 'false'}" data-act="ir" title="FIR Impulse Response">IR</button>` : ''}
              ${state.limiterAvailable !== false ? `<button class="sm-r-btn mini ok-on" aria-pressed="${spk.limiterEnabled ? 'true' : 'false'}" data-act="lim" title="Brickwall Safety Limiter">LIM</button>` : ''}
            </div>
          </div>
          <div class="sm-r-slider">
            <span class="sm-r-hint">Trim</span>
            <input type="range" min="-24" max="6" step="0.5" value="${spk.trimDb ?? 0}" data-trim="1">
            <span class="sm-r-val" data-trimv="1">${(spk.trimDb ?? 0) >= 0 ? '+' : ''}${Number(spk.trimDb ?? 0).toFixed(1)}dB</span>
          </div>
        `;

        card.addEventListener('click', async (e) => {
          const act = e.target?.dataset?.act;
          if (!act) return;
          if (act === 'mute') await patchSpeaker(spk, { mute: !spk.mute });
          else if (act === 'solo') await patchSpeaker(spk, { solo: !spk.solo });
          else if (act === 'phase') await patchSpeaker(spk, { phaseInvert: !spk.phaseInvert });
          else if (act === 'bypass') await patchSpeaker(spk, { bypassEq: !spk.bypassEq });
          else if (act === 'ir') await patchSpeaker(spk, { irEnabled: !spk.irEnabled });
          else if (act === 'lim') await patchSpeaker(spk, { limiterEnabled: !spk.limiterEnabled });
          renderStrips();
        });

        const trimSl = card.querySelector('[data-trim]');
        const trimVal = card.querySelector('[data-trimv]');
        trimSl.addEventListener('input', () => {
          const v = Number(trimSl.value);
          spk.trimDb = v;
          trimVal.textContent = `${v >= 0 ? '+' : ''}${v.toFixed(1)}dB`;
          if (trimTimers.has(spk.sink)) clearTimeout(trimTimers.get(spk.sink));
          trimTimers.set(spk.sink, setTimeout(() => {
            trimTimers.delete(spk.sink);
            patchSpeaker(spk, { trimDb: v }).catch(() => {});
          }, 50));
        });

        stripsEl.appendChild(card);
      });
    }

    function render() {
      badgeEl.textContent = state.running ? 'ACTIVE' : 'OFFLINE';
      badgeEl.classList.toggle('live', Boolean(state.running));
      powerBtn.textContent = state.running ? 'Stop' : 'Engage';
      powerBtn.classList.toggle('danger', Boolean(state.running));
      powerBtn.classList.toggle('primary', !state.running);

      setToggle(loudBtn, Boolean(state.loudnessEnabled));
      setToggle(xoBtn, Boolean(state.xoverLink?.enabled));

      duckBtn.hidden = !smart?.busesActive;
      if (!duckBtn.hidden) {
        duckBtn.textContent = smart.duckingNow ? 'Ducking…' : 'Auto-Duck';
        setToggle(duckBtn, Boolean(smart.duckEnabled));
      }

      const bt = state.bluetoothCards || [];
      btBtn.hidden = bt.length === 0;
      if (bt.length > 0) {
        const prof = bt[0].activeProfile || 'unknown';
        const isA2dp = prof.startsWith('a2dp');
        btBtn.textContent = isA2dp ? `BT: ${prof.replace('a2dp-sink-', '').toUpperCase()}` : 'BT: Lock A2DP';
        setToggle(btBtn, isA2dp);
      }

      classPills.innerHTML = '';
      (state.deviceClasses || []).forEach((c) => {
        const cnt = (state.speakers || []).filter((s) => s.classId === c.id).length;
        const btn = document.createElement('button');
        btn.className = `sm-r-pill${c.id === state.activeClassId ? ' active' : ''}`;
        btn.textContent = `${c.name} (${cnt})`;
        btn.addEventListener('click', async () => {
          const res = usingStandalone
            ? await ctrlFetch('/api/class', { classId: c.id }).catch(() => null)
            : await bridge?.setActiveClass?.(c.id).catch(() => null);
          if (res?.state) state = { ...state, ...res.state };
          statusMsg.textContent = `Switched output → ${c.name}`;
          render();
        });
        classPills.appendChild(btn);
      });

      const prev = presetSel.value;
      presetSel.innerHTML = '<option value="">— Saved Presets —</option>';
      Object.keys(state.presets || {}).sort().forEach((name) => {
        const o = document.createElement('option');
        o.value = name; o.textContent = name;
        presetSel.appendChild(o);
      });
      if (prev) presetSel.value = prev;

      const bPct = Math.round((state.balance || 0) * 100);
      balSlider.value = String(bPct);
      balVal.textContent = bPct === 0 ? 'Center' : (bPct < 0 ? `A ${Math.abs(bPct)}%` : `B ${bPct}%`);

      renderStrips();
    }

    async function refresh() {
      if (document.visibilityState === 'hidden') return;
      try {
        const r = await ctrlFetch('/api/state');
        if (destroyed) return;
        if (r?.ok && r.state) {
          usingStandalone = true;
          state = { ...state, ...r.state };
          if (r.smart) smart = { ...smart, ...r.smart };
          statusMsg.textContent = 'Synced with standalone Speaker Matrix app (zero-RTA mode).';
          render();
          return;
        }
      } catch { /* standalone app not running */ }

      usingStandalone = false;
      if (bridge?.getState) {
        const [st, sm] = await Promise.all([
          bridge.getState().catch(() => null),
          bridge.getSmartState?.().catch(() => null)
        ]);
        if (destroyed) return;
        if (st) state = { ...state, ...st };
        if (sm) smart = { ...smart, ...sm };
        statusMsg.textContent = 'Direct mode (open Studio App for RTA, EQ & Calibration).';
        render();
      } else {
        statusMsg.textContent = 'Standalone Speaker Matrix app is not running.';
      }
    }

    powerBtn.addEventListener('click', async () => {
      const action = state.running ? 'stop' : 'start';
      const res = usingStandalone
        ? await ctrlFetch('/api/power', { action }).catch(() => null)
        : (action === 'stop' ? await bridge?.stop?.() : await bridge?.start?.());
      if (res?.state) state = { ...state, ...res.state };
      render();
    });

    openAppBtn.addEventListener('click', async () => {
      try {
        await ctrlFetch('/api/focus', {});
      } catch {
        statusMsg.textContent = 'Launch "OmniDeck Speaker Matrix" from your Application Launcher or run `speaker-matrix`.';
      }
    });

    async function runToggle(target, value) {
      if (usingStandalone) {
        const res = await ctrlFetch('/api/toggle', { target, value }).catch(() => null);
        if (res?.state) state = { ...state, ...res.state };
        if (res?.smart) smart = { ...smart, ...res.smart };
      } else if (bridge) {
        if (target === 'loudness') { state.loudnessEnabled = Boolean(value); await bridge.update({ loudnessEnabled: state.loudnessEnabled, speakers: state.speakers }).catch(() => {}); }
        else if (target === 'xoverLink') { const r = await bridge.updateXoverLink?.({ enabled: Boolean(value) }).catch(() => null); if (r?.state) state = { ...state, ...r.state }; }
        else if (target === 'duck') { const r = await bridge.updateSmartConfig?.({ duckEnabled: Boolean(value) }).catch(() => null); if (r?.state) smart = { ...smart, ...r.state }; }
        else if (target === 'lockA2dp') { const r = await bridge.lockA2dp?.().catch(() => null); if (r?.state) state = { ...state, ...r.state }; }
      }
      render();
    }

    loudBtn.addEventListener('click', () => runToggle('loudness', !state.loudnessEnabled));
    xoBtn.addEventListener('click', () => runToggle('xoverLink', !state.xoverLink?.enabled));
    duckBtn.addEventListener('click', () => runToggle('duck', !smart.duckEnabled));
    btBtn.addEventListener('click', () => runToggle('lockA2dp', true));

    presetSel.addEventListener('change', async () => {
      const name = presetSel.value;
      if (!name) return;
      if (usingStandalone) {
        const res = await ctrlFetch('/api/preset', { name }).catch(() => null);
        if (res?.state) state = { ...state, ...res.state };
      } else if (bridge) {
        const up = state.presets?.[name];
        if (up) {
          const merged = (state.speakers || []).map((s, i) => (up.speakers?.[i] ? { ...s, ...up.speakers[i], sink: s.sink } : s));
          await bridge.update({ balance: up.balance || 0, loudnessEnabled: Boolean(up.loudnessEnabled), speakers: merged }).catch(() => {});
          state.speakers = merged;
        }
      }
      statusMsg.textContent = `Loaded preset "${name}".`;
      render();
    });

    balSlider.addEventListener('input', () => {
      state.balance = Number(balSlider.value) / 100;
      const bPct = Math.round(state.balance * 100);
      balVal.textContent = bPct === 0 ? 'Center' : (bPct < 0 ? `A ${Math.abs(bPct)}%` : `B ${bPct}%`);
      if (balTimer) clearTimeout(balTimer);
      balTimer = setTimeout(() => {
        if (usingStandalone) ctrlFetch('/api/balance', { balance: state.balance }).catch(() => {});
        else bridge?.update?.({ balance: state.balance, speakers: state.speakers }).catch(() => {});
      }, 50);
    });

    const onVis = () => { if (!destroyed && document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVis);
    const timer = setInterval(() => { if (!destroyed) refresh(); }, 3000);

    container.__smStop = () => {
      destroyed = true;
      clearInterval(timer);
      if (balTimer) clearTimeout(balTimer);
      trimTimers.forEach((t) => clearTimeout(t));
      trimTimers.clear();
      document.removeEventListener('visibilitychange', onVis);
    };

    refresh();
  }

  function unmount(container) {
    if (container && typeof container.__smStop === 'function') { container.__smStop(); delete container.__smStop; }
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'speaker-matrix', label: 'Speaker Matrix', pref: 'compact', mount, unmount });
})();
