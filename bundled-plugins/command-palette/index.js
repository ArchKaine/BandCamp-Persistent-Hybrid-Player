/* ============================================================================
 * OmniDeck Studio Plugin — Command Palette (Ctrl+K)
 * Consumer of OmniDeckPanels, OmniDeckDSP, OmniDeckAutoDJ & Preferences
 * ============================================================================ */
(() => {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function injectStyles() {
    if (document.getElementById('od-cmdp-styles')) return;
    const style = document.createElement('style');
    style.id = 'od-cmdp-styles';
    style.textContent = `
      .od-cmdp-backdrop { position: fixed; inset: 0; z-index: 9999; background: rgba(6, 9, 14, 0.65); backdrop-filter: blur(5px); display: flex; align-items: flex-start; justify-content: center; padding-top: 11vh; }
      .od-cmdp-backdrop[hidden] { display: none !important; }
      .od-cmdp-box { width: min(560px, 92vw); max-height: 70vh; background: var(--bg-panel, #161920); color: var(--text, #edf0f5); border: 1px solid var(--border-strong, rgba(255,255,255,0.16)); border-radius: var(--radius-lg, 12px); box-shadow: 0 22px 60px rgba(0,0,0,0.55); display: flex; flex-direction: column; overflow: hidden; font-size: 12.5px; }
      .od-cmdp-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: var(--bg-elevated, #1e222b); border-bottom: 1px solid var(--border, rgba(255,255,255,0.1)); }
      .od-cmdp-input { flex: 1; background: transparent; border: none; outline: none; color: var(--text, inherit); font-size: 13.5px; }
      .od-cmdp-kbd { font-size: 10px; color: var(--text-muted, #939cad); border: 1px solid var(--border-strong, rgba(255,255,255,0.18)); border-radius: 4px; padding: 1px 5px; font-family: var(--font-mono, monospace); }
      .od-cmdp-list { overflow: auto; max-height: 52vh; padding: 6px; display: flex; flex-direction: column; gap: 2px; }
      .od-cmdp-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 10px; border-radius: var(--radius-sm, 7px); cursor: pointer; }
      .od-cmdp-item:hover, .od-cmdp-item.sel { background: var(--accent-tint, rgba(29,160,195,0.18)); }
      .od-cmdp-cat { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted, #939cad); margin-right: 8px; min-width: 68px; display: inline-block; }
      .od-cmdp-sub { font-size: 10.5px; color: var(--text-muted, #939cad); font-family: var(--font-mono, monospace); }
      .od-cmdp-foot { display: flex; justify-content: space-between; padding: 6px 12px; font-size: 10.5px; color: var(--text-muted, #939cad); background: var(--bg-elevated, #1e222b); border-top: 1px solid var(--border, rgba(255,255,255,0.08)); }
      body.low-spec .od-cmdp-backdrop { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: rgba(6, 9, 14, 0.86); }
      body.low-spec .od-cmdp-box { box-shadow: none !important; }
    `;
    document.head.appendChild(style);
  }

  let backdrop = null;
  let inputEl = null;
  let listEl = null;
  let items = [];
  let selIdx = 0;

  function buildCommands() {
    const isMac = window.deckBridge?.platform === 'darwin';
    const cmds = [];
    const dsp = window.OmniDeckDSP;
    const dj = window.OmniDeckAutoDJ;
    const panels = window.OmniDeckPanels;
    const perf = window.OmniDeckPerf;

    if (perf) {
      const lowOn = Boolean(perf.isLowSpec?.());
      const perfMode = perf.getMode?.() || 'auto';
      const hint = lowOn ? (perfMode === 'auto' ? 'ON (AUTO)' : 'ON') : 'OFF';
      cmds.push({
        cat: 'Performance',
        title: 'Toggle Low-Performance / No-GPU Mode',
        hint,
        run: () => perf.toggle?.()
      });
    }

    // 1. Panels
    for (const p of (panels?.listPanels?.() || [])) {
      cmds.push({
        cat: 'Panel',
        title: `Open ${p.label}`,
        hint: p.id,
        run: () => panels.openPanel?.(p.id)
      });
    }

    // 2. Playback & Chrome
    cmds.push(
      { cat: 'Playback', title: 'Play / Pause', hint: 'Space', run: () => document.getElementById('play-btn')?.click() },
      { cat: 'Playback', title: 'Next Track', hint: ']', run: () => document.getElementById('next-btn')?.click() },
      { cat: 'Playback', title: 'Previous Track', hint: '[', run: () => document.getElementById('prev-btn')?.click() },
      { cat: 'Playback', title: 'Toggle Shuffle', hint: 'S', run: () => document.getElementById('shuffle-btn')?.click() },
      { cat: 'Playback', title: 'Cycle Repeat Mode', hint: 'R', run: () => document.getElementById('repeat-btn')?.click() },
      { cat: 'Playback', title: 'Toggle Theater Mode', hint: 'Shift+T', run: () => document.getElementById('theater-toggle-btn')?.click() },
      { cat: 'Playback', title: 'Toggle Lyrics', hint: isMac ? 'Cmd+Y' : 'Ctrl+Y', run: () => document.getElementById('lyrics-toggle-btn')?.click() },
      { cat: 'Playback', title: 'Toggle Analysis Mode', hint: 'Shift+A', run: () => document.getElementById('analysis-toggle-btn')?.click() },
      { cat: 'Playback', title: 'Stop After Current Track', hint: '⏹1', run: () => document.getElementById('dsp-stop-after-btn')?.click() },
      { cat: 'Playback', title: 'Cycle Sleep Timer', hint: '🌙', run: () => document.getElementById('dsp-sleep-btn')?.click() },
      { cat: 'projectM', title: 'projectM: Launch / Close', hint: isMac ? 'Option+V' : 'Alt+V', run: () => window.deckBridge?.toggleProjectM?.() },
      { cat: 'projectM', title: 'projectM: Next Preset (Soft Blend)', hint: 'N', run: () => window.deckBridge?.sendProjectMCommand?.({ cmd: 'next', hardCut: false }) },
      { cat: 'projectM', title: 'projectM: Hard Cut to Next Preset', hint: 'H', run: () => window.deckBridge?.sendProjectMCommand?.({ cmd: 'next', hardCut: true }) },
      { cat: 'projectM', title: 'projectM: Previous Preset', hint: 'P', run: () => window.deckBridge?.sendProjectMCommand?.({ cmd: 'prev', hardCut: false }) },
      { cat: 'projectM', title: 'projectM: Toggle Preset Lock', hint: 'L', run: () => window.deckBridge?.sendProjectMCommand?.({ cmd: 'lock' }) },
      { cat: 'projectM', title: 'projectM: Toggle Fullscreen', hint: 'F', run: () => window.deckBridge?.sendProjectMCommand?.({ cmd: 'fullscreen' }) }
    );

    // 3. DSP Controls
    if (dsp) {
      const st = dsp.getState?.() || {};
      const byp = Boolean(dsp.getMasterBypass?.());
      const bpmSync = Boolean(dsp.getBpmCrossfadeSync?.());
      cmds.push(
        { cat: 'DSP', title: byp ? 'Disable Master A/B Bypass (Engage DSP)' : 'Enable Master A/B Bypass (Raw Dry Signal)', hint: byp ? 'DRY' : 'WET', run: () => dsp.setMasterBypass?.(!byp) },
        { cat: 'DSP', title: st.crossfeed ? 'Disable Headphone Crossfeed' : 'Enable Headphone Crossfeed', hint: st.crossfeed ? 'ON' : 'OFF', run: () => dsp.setModule?.('crossfeed', !st.crossfeed) },
        { cat: 'DSP', title: st.mono ? 'Disable Mono Output' : 'Enable Mono Output', hint: st.mono ? 'ON' : 'OFF', run: () => dsp.setModule?.('mono', !st.mono) },
        { cat: 'DSP', title: bpmSync ? 'Disable BPM-Synced Crossfade' : 'Enable BPM-Synced Crossfade', hint: bpmSync ? 'ON' : 'OFF', run: () => dsp.setBpmCrossfadeSync?.(!bpmSync) },
        { cat: 'DSP', title: 'Sensory De-Fizz: OFF', hint: st.deFizzMode, run: () => dsp.setModule?.('deFizzMode', 'off') },
        { cat: 'DSP', title: 'Sensory De-Fizz: AUTO (16.5 kHz)', hint: st.deFizzMode, run: () => dsp.setModule?.('deFizzMode', 'auto') },
        { cat: 'DSP', title: 'Sensory De-Fizz: ON', hint: st.deFizzMode, run: () => dsp.setModule?.('deFizzMode', 'on') }
      );
      const eqSt = dsp.getEqState?.();
      for (const preset of (eqSt?.presets || [])) {
        cmds.push({
          cat: 'EQ Preset',
          title: `Load EQ Preset: ${preset}`,
          hint: eqSt.preset === preset ? 'ACTIVE' : '',
          run: () => dsp.setEqPreset?.(preset)
        });
      }
    }

    // 4. Auto-DJ
    if (dj) {
      const djSt = dj.getState?.() || {};
      const curArt = djSt.currentTrack?.artist || '';
      cmds.push(
        { cat: 'Auto-DJ', title: 'Reroll Upcoming Auto-DJ Picks', hint: 'keeps locked', run: () => dj.rerollUpcoming?.() },
        { cat: 'Auto-DJ', title: 'Reset Auto-DJ Session Steering', hint: 'neutral', run: () => dj.resetSteering?.() }
      );
      for (const m of ['off', 'smart', 'discovery', 'genre-any', 'genre-all', 'random']) {
        cmds.push({
          cat: 'Auto-DJ',
          title: `Auto-DJ Mode: ${m.toUpperCase()}`,
          hint: djSt.mode === m ? 'ACTIVE' : '',
          run: () => dj.setMode?.(m)
        });
      }
      for (const en of ['neutral', 'chill', 'lock', 'ramp', 'heavy']) {
        cmds.push({
          cat: 'Auto-DJ',
          title: `Energy Arc: ${en.toUpperCase()}`,
          hint: djSt.steering?.energy === en ? 'ACTIVE' : '',
          run: () => dj.setSteering?.({ energy: en })
        });
      }
      if (curArt) {
        const isEx = Boolean(dj.isCleanExempt?.(curArt, djSt.currentTrack?.albumArtist));
        cmds.push(
          {
            cat: 'Auto-DJ',
            title: isEx ? `Unexempt "${curArt}" from Clean Masters` : `Exempt "${curArt}" from Clean Masters`,
            hint: isEx ? 'EXEMPT' : 'SAVE',
            run: () => isEx ? dj.unexemptCleanArtist?.(curArt) : dj.exemptCleanArtist?.(curArt)
          },
          {
            cat: 'Auto-DJ',
            title: `Ban "${curArt}" for This Session & Reroll`,
            hint: 'BAN',
            run: () => { dj.banArtist?.(curArt); dj.rerollUpcoming?.(); }
          }
        );
      }
    }

    // 5. Preferences Tabs
    if (typeof window.openDeckPreferences === 'function') {
      for (const [id, label] of [
        ['library', 'Media Library'],
        ['theme', 'Appearance & Theme'],
        ['audio', 'Audio & Sync'],
        ['dsp', 'DSP & Convolver'],
        ['visualizer', 'Visualizer & projectM'],
        ['plugins', 'Plugins & Panels'],
        ['controls', 'Controls & Keybinds'],
        ['desktop', 'Desktop & Updates']
      ]) {
        cmds.push({
          cat: 'Prefs',
          title: `Preferences: ${label}`,
          hint: isMac ? 'Cmd+P' : 'Ctrl+P',
          run: () => window.openDeckPreferences(id)
        });
      }
    }

    return cmds;
  }

  function ensureModal() {
    if (backdrop) return;
    document.querySelectorAll('.od-cmdp-backdrop').forEach((n) => n.remove());
    injectStyles();
    const isMac = window.deckBridge?.platform === 'darwin';
    backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop od-cmdp-backdrop';
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <div class="od-cmdp-box" role="dialog" aria-modal="true" aria-label="Command Palette">
        <div class="od-cmdp-head">
          <input type="text" class="od-cmdp-input" id="od-cmdp-input" placeholder="Type a command, EQ preset, panel, or Auto-DJ action…" autocomplete="off" />
          <span class="od-cmdp-kbd">Esc</span>
        </div>
        <div class="od-cmdp-list" id="od-cmdp-list"></div>
        <div class="od-cmdp-foot">
          <span>↑↓ Navigate · ↵ Run</span>
          <span>${isMac ? 'Cmd+K' : 'Ctrl+K'}</span>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    inputEl = backdrop.querySelector('#od-cmdp-input');
    listEl = backdrop.querySelector('#od-cmdp-list');

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closePalette();
    });
    inputEl.addEventListener('input', () => {
      selIdx = 0;
      renderList();
    });
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePalette();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (items.length) { selIdx = (selIdx + 1) % items.length; renderList(); }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (items.length) { selIdx = (selIdx - 1 + items.length) % items.length; renderList(); }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        runSelected();
      }
    });
  }

  function renderList() {
    const q = (inputEl?.value || '').trim().toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    const all = buildCommands();
    items = terms.length
      ? all.filter((c) => {
          const hay = `${c.cat} ${c.title} ${c.hint || ''}`.toLowerCase();
          return terms.every((t) => hay.includes(t));
        })
      : all;
    if (selIdx >= items.length) selIdx = Math.max(0, items.length - 1);

    if (!items.length) {
      listEl.innerHTML = '<div style="padding:14px;opacity:0.6;text-align:center;">No matching commands</div>';
      return;
    }
    listEl.innerHTML = items.slice(0, 60).map((c, idx) => `
      <div class="od-cmdp-item ${idx === selIdx ? 'sel' : ''}" data-idx="${idx}">
        <div><span class="od-cmdp-cat">${esc(c.cat)}</span><span>${esc(c.title)}</span></div>
        ${c.hint ? `<span class="od-cmdp-sub">${esc(c.hint)}</span>` : ''}
      </div>
    `).join('');
    listEl.querySelectorAll('.od-cmdp-item').forEach((row) => {
      row.addEventListener('click', () => {
        selIdx = Number(row.dataset.idx);
        runSelected();
      });
    });
    const active = listEl.querySelector('.od-cmdp-item.sel');
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  function runSelected() {
    const target = items[selIdx];
    closePalette();
    if (target && typeof target.run === 'function') {
      try { target.run(); } catch (err) { console.warn('[CommandPalette] error:', err); }
    }
  }

  function openPalette() {
    ensureModal();
    backdrop.hidden = false;
    inputEl.value = '';
    selIdx = 0;
    renderList();
    inputEl.focus();
  }

  function closePalette() {
    if (backdrop) backdrop.hidden = true;
  }

  function onKeydown(e) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (backdrop && !backdrop.hidden) closePalette();
      else openPalette();
    }
  }

  if (window.__odCmdPaletteKeyHandler) {
    window.removeEventListener('keydown', window.__odCmdPaletteKeyHandler, true);
  }
  document.querySelectorAll('.od-cmdp-backdrop').forEach((n) => n.remove());
  window.__odCmdPaletteKeyHandler = onKeydown;
  window.addEventListener('keydown', onKeydown, true);
  window.OmniDeckCommandPalette = { open: openPalette, close: closePalette };
})();
