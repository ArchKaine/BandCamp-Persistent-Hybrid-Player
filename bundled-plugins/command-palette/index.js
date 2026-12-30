/* ============================================================================
 * OmniDeck Studio Plugin — Universal Omnibar (Ctrl+K) v1.1.0
 * Unified search & command hub across Local Library, Saved Streams, Continue,
 * Queue, Direct URLs, YouTube Search, Workspaces, Panels, EQ/DSP, Auto-DJ & Prefs
 * ============================================================================ */
(() => {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    return `${m}:${String(rem).padStart(2, '0')}`;
  }

  function injectStyles() {
    if (document.getElementById('od-cmdp-styles')) return;
    const style = document.createElement('style');
    style.id = 'od-cmdp-styles';
    style.textContent = `
      .od-cmdp-backdrop { position: fixed; inset: 0; z-index: 9999; background: rgba(6, 9, 14, 0.65); backdrop-filter: blur(5px); display: flex; align-items: flex-start; justify-content: center; padding-top: 10vh; }
      .od-cmdp-backdrop[hidden] { display: none !important; }
      .od-cmdp-box { width: min(640px, 94vw); max-height: 74vh; background: var(--bg-panel, #161920); color: var(--text, #edf0f5); border: 1px solid var(--border-strong, rgba(255,255,255,0.16)); border-radius: var(--radius-lg, 12px); box-shadow: 0 22px 60px rgba(0,0,0,0.55); display: flex; flex-direction: column; overflow: hidden; font-size: 12.5px; }
      .od-cmdp-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: var(--bg-elevated, #1e222b); border-bottom: 1px solid var(--border, rgba(255,255,255,0.1)); }
      .od-cmdp-input { flex: 1; background: transparent; border: none; outline: none; color: var(--text, inherit); font-size: 13.5px; }
      .od-cmdp-kbd { font-size: 10px; color: var(--text-muted, #939cad); border: 1px solid var(--border-strong, rgba(255,255,255,0.18)); border-radius: 4px; padding: 1px 5px; font-family: var(--font-mono, monospace); }
      .od-cmdp-list { overflow: auto; max-height: 56vh; padding: 6px; display: flex; flex-direction: column; gap: 2px; }
      .od-cmdp-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 10px; border-radius: var(--radius-sm, 7px); cursor: pointer; }
      .od-cmdp-item:hover, .od-cmdp-item.sel { background: var(--accent-tint, rgba(29,160,195,0.18)); }
      .od-cmdp-main { display: flex; align-items: center; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .od-cmdp-cat { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent, #38bdf8); margin-right: 8px; min-width: 68px; display: inline-block; flex-shrink: 0; font-weight: 700; }
      .od-cmdp-cat.is-media { color: #34d399; }
      .od-cmdp-cat.is-web { color: #fbbf24; }
      .od-cmdp-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .od-cmdp-sub { font-size: 10.5px; color: var(--text-muted, #939cad); font-family: var(--font-mono, monospace); flex-shrink: 0; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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
  let cachedSnap = null;

  async function refreshSnapshot() {
    if (!window.deckBridge?.library?.getSnapshot) return;
    try {
      const snap = await window.deckBridge.library.getSnapshot();
      if (snap) {
        cachedSnap = snap;
        if (backdrop && !backdrop.hidden) renderList();
      }
    } catch {}
  }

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

    // 1. Workspaces (Studio, Video, Web / BC, Custom)
    for (const ws of (panels?.listWorkspaces?.() || [])) {
      cmds.push({
        cat: 'Workspace',
        title: `Switch Workspace: ${ws.name}`,
        hint: ws.active ? 'ACTIVE' : ws.id,
        run: () => panels.activateWorkspace?.(ws.id)
      });
    }

    // 2. Panels
    for (const p of (panels?.listPanels?.() || [])) {
      cmds.push({
        cat: 'Panel',
        title: `Open ${p.label}`,
        hint: p.id,
        run: () => panels.openPanel?.(p.id)
      });
    }

    // 3. Playback & Chrome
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

    // 4. DSP Controls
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

    // 5. Auto-DJ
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

    // 6. Preferences Tabs
    if (typeof window.openDeckPreferences === 'function') {
      for (const [id, label] of [
        ['library', 'Media Library'],
        ['theme', 'Appearance & Theme'],
        ['audio', 'Audio & Sync'],
        ['dsp', 'DSP & Convolver'],
        ['visualizer', 'Visualizer & projectM'],
        ['plugins', 'Plugins & Panels'],
        ['controls', 'Controls & Keybinds'],
        ['desktop', 'Desktop, Launcher & Extensions']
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

  function buildMediaMatches(rawQuery, terms) {
    const out = [];
    const matchTerms = (hay) => terms.every((t) => hay.includes(t));

    // Direct URL actions
    if (/^https?:\/\//i.test(rawQuery)) {
      out.push(
        {
          cat: 'Stream URL',
          catClass: 'is-web',
          title: `▶ Play Video / URL: ${rawQuery}`,
          hint: 'Video Stage',
          run: () => window.dispatchEvent(new CustomEvent('omnideck:send-web-url', { detail: { url: rawQuery, audioOnly: false, switchToVideoTab: true } }))
        },
        {
          cat: 'Stream URL',
          catClass: 'is-web',
          title: `♪ Play Audio Only: ${rawQuery}`,
          hint: 'Opus DSP',
          run: () => window.dispatchEvent(new CustomEvent('omnideck:send-web-url', { detail: { url: rawQuery, audioOnly: true, switchToVideoTab: false } }))
        }
      );
      return out;
    }

    // 1. Continue Watching / Listening (always surface top items when empty or matching)
    const contList = Array.isArray(cachedSnap?.continueItems) ? cachedSnap.continueItems : [];
    const contHits = terms.length
      ? contList.filter((it) => matchTerms(`${it.title || ''} ${it.artist || ''} ${it.source || ''}`.toLowerCase()))
      : contList.slice(0, 3);
    for (const it of contHits.slice(0, 6)) {
      out.push({
        cat: 'Continue',
        catClass: 'is-media',
        title: `⏯ ${it.title || it.mediaKey}${it.artist ? ' — ' + it.artist : ''}`,
        hint: `${fmtTime(it.positionSec)}${it.durationSec > 0 ? ' / ' + fmtTime(it.durationSec) : ''}`,
        run: async () => {
          if (/^https?:\/\//i.test(it.url || '')) {
            window.dispatchEvent(new CustomEvent('omnideck:send-web-url', {
              detail: { url: it.url, startSec: it.positionSec, switchToVideoTab: it.source !== 'bandcamp' }
            }));
          } else if (window.deckBridge?.library?.resolveTracks && window.__deckLibHooks?.playNow) {
            const resolved = await window.deckBridge.library.resolveTracks([it.url || it.mediaKey]);
            if (resolved?.length) {
              resolved[0].resumeAtSec = it.positionSec;
              window.__deckLibHooks.playNow(resolved);
            }
          }
        }
      });
    }

    // 2. Saved Streams (YouTube, Bandcamp, Vimeo, Web)
    const streamList = Array.isArray(cachedSnap?.savedStreams) ? cachedSnap.savedStreams : [];
    const streamHits = terms.length
      ? streamList.filter((st) => matchTerms(`${st.title || ''} ${st.artist || ''} ${st.source || ''} ${(st.tags || []).join(' ')}`.toLowerCase()))
      : streamList.slice(0, 3);
    for (const st of streamHits.slice(0, 8)) {
      out.push({
        cat: (st.source || 'Stream').toUpperCase(),
        catClass: 'is-web',
        title: `🌐 ${st.title || st.url}${st.artist ? ' — ' + st.artist : ''}`,
        hint: st.duration ? fmtTime(st.duration) : (st.kind || 'stream'),
        run: () => {
          window.deckBridge?.library?.recordStreamPlay?.(st.id);
          window.dispatchEvent(new CustomEvent('omnideck:send-web-url', {
            detail: { url: st.url, audioOnly: st.kind === 'audio', switchToVideoTab: st.kind !== 'audio' }
          }));
        }
      });
    }

    if (terms.length) {
      // 3. Active Queue
      const queue = window.OmniDeckQueue?.list?.() || [];
      let qCount = 0;
      for (const t of queue) {
        if (qCount >= 8) break;
        if (!matchTerms(`${t.title} ${t.artist} ${t.album}`.toLowerCase())) continue;
        qCount++;
        out.push({
          cat: 'Queue',
          catClass: 'is-media',
          title: `${t.isVideo ? '🎬' : '♪'} ${t.title}${t.artist ? ' — ' + t.artist : ''}`,
          hint: t.isCurrent ? 'PLAYING' : `#${t.index + 1}`,
          run: () => window.OmniDeckQueue?.jumpTo?.(t.index)
        });
      }

      // 4. Local Library (Audio & Video)
      const tracks = Array.isArray(cachedSnap?.tracks) ? cachedSnap.tracks : [];
      let libCount = 0;
      for (const t of tracks) {
        if (libCount >= 12) break;
        if (!matchTerms(`${t.title || ''} ${t.artist || ''} ${t.album || ''} ${t.genre || ''}`.toLowerCase())) continue;
        libCount++;
        out.push({
          cat: t.mediaType === 'video' || t.isVideo ? 'Video' : 'Library',
          catClass: 'is-media',
          title: `${t.mediaType === 'video' || t.isVideo ? '🎬' : '♫'} ${t.title || t.path}${t.artist ? ' — ' + t.artist : ''}`,
          hint: t.duration ? fmtTime(t.duration) : (t.codec || t.format || ''),
          run: async () => {
            if (!window.deckBridge?.library?.resolveTracks || !window.__deckLibHooks?.playNow) return;
            const resolved = await window.deckBridge.library.resolveTracks([t.path]);
            if (resolved?.length) window.__deckLibHooks.playNow(resolved);
          }
        });
      }
    }

    return out;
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
      <div class="od-cmdp-box" role="dialog" aria-modal="true" aria-label="Universal Omnibar">
        <div class="od-cmdp-head">
          <input type="text" class="od-cmdp-input" id="od-cmdp-input" placeholder="Search library, streams, queue, YouTube, workspaces, EQ, or paste URL…" autocomplete="off" />
          <span class="od-cmdp-kbd">Esc</span>
        </div>
        <div class="od-cmdp-list" id="od-cmdp-list"></div>
        <div class="od-cmdp-foot">
          <span>↑↓ Navigate · ↵ Run · Paste any URL to stream</span>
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
    const rawQuery = (inputEl?.value || '').trim();
    const q = rawQuery.toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    const allCmds = buildCommands();
    const cmdHits = terms.length
      ? allCmds.filter((c) => {
          const hay = `${c.cat} ${c.title} ${c.hint || ''}`.toLowerCase();
          return terms.every((t) => hay.includes(t));
        })
      : allCmds;

    const mediaHits = buildMediaMatches(rawQuery, terms);
    items = terms.length
      ? [...mediaHits, ...cmdHits]
      : [...mediaHits, ...cmdHits];

    if (rawQuery.length >= 2 && !/^https?:\/\//i.test(rawQuery)) {
      items.push({
        cat: 'YouTube',
        catClass: 'is-web',
        title: `🔍 Search YouTube for "${rawQuery}"`,
        hint: 'yt-dlp',
        run: () => window.dispatchEvent(new CustomEvent('omnideck:search-youtube', { detail: { query: rawQuery } }))
      });
    }

    if (selIdx >= items.length) selIdx = Math.max(0, items.length - 1);

    if (!items.length) {
      listEl.innerHTML = '<div style="padding:14px;opacity:0.6;text-align:center;">No matching results</div>';
      return;
    }
    listEl.innerHTML = items.slice(0, 75).map((c, idx) => `
      <div class="od-cmdp-item ${idx === selIdx ? 'sel' : ''}" data-idx="${idx}">
        <div class="od-cmdp-main"><span class="od-cmdp-cat ${c.catClass || ''}">${esc(c.cat)}</span><span class="od-cmdp-title">${esc(c.title)}</span></div>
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
      try { target.run(); } catch (err) { console.warn('[Omnibar] error:', err); }
    }
  }

  function openPalette() {
    ensureModal();
    backdrop.hidden = false;
    inputEl.value = '';
    selIdx = 0;
    renderList();
    inputEl.focus();
    refreshSnapshot();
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
