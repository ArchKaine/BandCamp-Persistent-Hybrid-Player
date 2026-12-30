(() => {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function compatibleKeys(code) {
    const m = /^(\d{1,2})([AB])$/i.exec(String(code || '').trim());
    if (!m) return new Set();
    const n = Number(m[1]);
    const letter = m[2].toUpperCase();
    const prev = n === 1 ? 12 : n - 1;
    const next = n === 12 ? 1 : n + 1;
    const other = letter === 'A' ? 'B' : 'A';
    return new Set([`${n}${letter}`, `${prev}${letter}`, `${next}${letter}`, `${n}${other}`]);
  }

  async function sendTracks(tracks, mode) {
    const hooks = window.__deckLibHooks;
    if (!hooks || !tracks?.length) return;
    const paths = tracks.map((t) => t.path).filter(Boolean);
    let resolved = tracks;
    try {
      if (window.deckBridge?.library?.resolvePaths && paths.length) {
        const res = await window.deckBridge.library.resolvePaths(paths);
        if (Array.isArray(res) && res.length) resolved = res;
      }
    } catch {}
    if (mode === 'play' && typeof hooks.playNow === 'function') hooks.playNow(resolved);
    else if (typeof hooks.appendTracks === 'function') hooks.appendTracks(resolved, mode === 'play');
  }

  function mount(container) {
    const keysA = Array.from({ length: 12 }, (_, i) => `${i + 1}A`);
    const keysB = Array.from({ length: 12 }, (_, i) => `${i + 1}B`);

    container.innerHTML = `
      <div class="cw-root">
        <div class="cw-keys">
          <div class="cw-row">
            <span class="cw-lbl">Minor (A)</span>
            ${keysA.map((k) => `<button class="cw-key" data-k="${k}">${k}</button>`).join('')}
          </div>
          <div class="cw-row">
            <span class="cw-lbl">Major (B)</span>
            ${keysB.map((k) => `<button class="cw-key" data-k="${k}">${k}</button>`).join('')}
          </div>
        </div>
        <div class="cw-bar">
          <span id="cw-status">Select a Camelot key to find harmonically compatible tracks.</span>
          <div style="display:flex;gap:5px;align-items:center;">
            <button class="cw-btn active" id="cw-sync-np" title="Auto-highlight currently playing track's key">Sync NP: ON</button>
            <button class="cw-btn" id="cw-queue-all" disabled>+ Queue (Top 25)</button>
          </div>
        </div>
        <div class="cw-list" id="cw-list"></div>
      </div>
    `;

    const statusEl = container.querySelector('#cw-status');
    const listEl = container.querySelector('#cw-list');
    const queueBtn = container.querySelector('#cw-queue-all');
    const syncBtn = container.querySelector('#cw-sync-np');

    let tracks = [];
    let selectedKey = '8A';
    let currentMatches = [];
    let syncNp = true;
    let npTrackKey = '';

    function findNowPlayingTrack() {
      const titleEl = document.getElementById('np-title') || document.getElementById('track-title');
      const artistEl = document.getElementById('np-artist') || document.getElementById('track-artist');
      const tTxt = (titleEl?.textContent || '').trim().toLowerCase();
      const aTxt = (artistEl?.textContent || '').trim().toLowerCase();
      if (!tTxt) return null;
      return tracks.find((t) => {
        const tt = String(t.title || '').trim().toLowerCase();
        const aa = String(t.artist || '').trim().toLowerCase();
        return tt === tTxt && (!aTxt || aa === aTxt || aTxt.includes(aa));
      }) || tracks.find((t) => String(t.title || '').trim().toLowerCase() === tTxt) || null;
    }

    function syncFromNowPlaying() {
      if (!container.isConnected || !syncNp || !tracks.length) return;
      const cur = findNowPlayingTrack();
      const k = String(cur?.camelot || cur?.key || '').trim().toUpperCase();
      npTrackKey = /^(\d{1,2})([AB])$/.test(k) ? k : '';
      if (npTrackKey && npTrackKey !== selectedKey) {
        selectKey(npTrackKey);
      }
    }

    function selectKey(k) {
      selectedKey = k;
      const compat = compatibleKeys(k);
      container.querySelectorAll('.cw-key').forEach((b) => {
        b.classList.toggle('active', b.dataset.k === k);
        b.classList.toggle('compat', b.dataset.k !== k && compat.has(b.dataset.k));
      });

      currentMatches = tracks
        .filter((t) => compat.has(String(t.camelot || t.key || '').trim().toUpperCase()))
        .sort((a, b) => {
          const aExact = String(a.camelot || a.key || '').toUpperCase() === k ? 0 : 1;
          const bExact = String(b.camelot || b.key || '').toUpperCase() === k ? 0 : 1;
          if (aExact !== bExact) return aExact - bExact;
          return (Number(a.bpm) || 0) - (Number(b.bpm) || 0);
        });

      const npTag = npTrackKey === k ? ' • Now Playing' : '';
      statusEl.textContent = `${k}${npTag} (${[...compat].join(', ')}): ${currentMatches.length} track(s)`;
      queueBtn.disabled = currentMatches.length === 0;

      const shown = currentMatches.slice(0, 60);
      listEl.innerHTML = shown.length
        ? shown.map((t, i) => `
            <div class="cw-item">
              <span class="cw-badge">${esc(t.camelot || t.key)}</span>
              <span class="cw-bpm">${t.bpm ? Math.round(t.bpm) + ' BPM' : '—'}</span>
              <span class="cw-t" title="${esc(t.artist)} — ${esc(t.title)}">${esc(t.artist)} — <strong>${esc(t.title)}</strong></span>
              <button class="cw-btn" data-p="${i}">▶</button>
              <button class="cw-btn" data-q="${i}">+</button>
            </div>
          `).join('')
        : `<div class="cw-empty">No scanned tracks match ${esc(k)} yet. Run BPM/Key analysis in Media Library first.</div>`;

      listEl.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => sendTracks([shown[Number(b.dataset.p)]], 'play')));
      listEl.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => sendTracks([shown[Number(b.dataset.q)]], 'queue')));
    }

    container.querySelectorAll('.cw-key').forEach((b) => b.addEventListener('click', () => selectKey(b.dataset.k)));
    queueBtn.addEventListener('click', () => sendTracks(currentMatches.slice(0, 25), 'queue'));
    syncBtn.addEventListener('click', () => {
      syncNp = !syncNp;
      syncBtn.textContent = `Sync NP: ${syncNp ? 'ON' : 'OFF'}`;
      syncBtn.classList.toggle('active', syncNp);
      if (syncNp) syncFromNowPlaying();
    });

    const audio = window.OmniDeckDSP?.getAudio?.();
    const onPlayEvent = () => setTimeout(syncFromNowPlaying, 150);
    if (audio) {
      audio.addEventListener('play', onPlayEvent);
      audio.addEventListener('loadedmetadata', onPlayEvent);
    }

    let updTimer = 0;
    window.deckBridge?.library?.onUpdated?.((snap) => {
      if (!container.isConnected || !Array.isArray(snap?.tracks)) return;
      clearTimeout(updTimer);
      updTimer = setTimeout(() => {
        if (!container.isConnected) return;
        tracks = snap.tracks;
        syncFromNowPlaying();
        selectKey(selectedKey);
      }, 280);
    });

    container.__cwCleanup = () => {
      if (audio) {
        audio.removeEventListener('play', onPlayEvent);
        audio.removeEventListener('loadedmetadata', onPlayEvent);
      }
    };

    (async () => {
      const snap = await window.deckBridge?.library?.getSnapshot?.();
      tracks = Array.isArray(snap?.tracks) ? snap.tracks : [];
      selectKey(selectedKey);
      syncFromNowPlaying();
    })();
  }

  function unmount(container) {
    if (typeof container.__cwCleanup === 'function') container.__cwCleanup();
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'camelot-wheel', label: 'Camelot Wheel', pref: 'wide', mount, unmount });
})();
