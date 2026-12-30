(() => {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function normalizePath(p) {
    return String(p || '').replace(/\\/g, '/').toLowerCase();
  }

  function normalizeCamelot(raw) {
    const m = /^0?(\d{1,2})([AB])$/i.exec(String(raw || '').trim());
    if (!m) return '';
    const n = Number(m[1]);
    if (!Number.isInteger(n) || n < 1 || n > 12) return '';
    return `${n}${m[2].toUpperCase()}`;
  }

  function compatibleKeys(code) {
    const norm = normalizeCamelot(code);
    if (!norm) return new Set();
    const m = /^(\d{1,2})([AB])$/.exec(norm);
    const n = Number(m[1]);
    const letter = m[2];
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
      if (window.deckBridge?.library?.resolveTracks && paths.length) {
        const res = await window.deckBridge.library.resolveTracks(paths);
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
    let updTimer = 0;
    let npTimer = 0;

    function findNowPlayingTrack() {
      const cur = window.OmniDeckDSP?.getCurrentTrack?.();
      if (cur) {
        if (normalizeCamelot(cur.camelot || cur.key)) return cur;
        const curPath = normalizePath(cur.localPath || cur.filePath || cur.path);
        if (curPath) {
          const byPath = tracks.find((t) => normalizePath(t.path) === curPath);
          if (byPath) return byPath;
        }
        const tTxt = String(cur.title || '').trim().toLowerCase();
        const aTxt = String(cur.artist || '').trim().toLowerCase();
        if (tTxt) {
          const byMeta = tracks.find((t) => {
            const tt = String(t.title || '').trim().toLowerCase();
            const aa = String(t.artist || '').trim().toLowerCase();
            return tt === tTxt && (!aTxt || aa === aTxt || aTxt.includes(aa) || aa.includes(aTxt));
          }) || tracks.find((t) => String(t.title || '').trim().toLowerCase() === tTxt);
          if (byMeta) return byMeta;
        }
      }

      // Fallback to OmniDeck hero DOM when DSP track hook is unavailable
      const heroTitle = (document.getElementById('hero-title')?.textContent || '').trim();
      if (!heroTitle || heroTitle === 'OmniDeck Studio Ready') return null;
      const heroSub = (document.getElementById('hero-sub')?.textContent || '').trim().toLowerCase();
      const tTxt = heroTitle.toLowerCase();
      return tracks.find((t) => {
        const tt = String(t.title || '').trim().toLowerCase();
        const aa = String(t.artist || '').trim().toLowerCase();
        return tt === tTxt && (!heroSub || !aa || heroSub.includes(aa));
      }) || tracks.find((t) => String(t.title || '').trim().toLowerCase() === tTxt) || null;
    }

    function syncFromNowPlaying() {
      if (!container.isConnected || !syncNp || !tracks.length) return;
      const cur = findNowPlayingTrack();
      const k = normalizeCamelot(cur?.camelot || cur?.key);
      npTrackKey = k;
      if (npTrackKey && npTrackKey !== selectedKey) {
        selectKey(npTrackKey);
      }
    }

    function scheduleSyncNp() {
      clearTimeout(npTimer);
      npTimer = setTimeout(syncFromNowPlaying, 120);
    }

    function selectKey(k) {
      const norm = normalizeCamelot(k) || '8A';
      selectedKey = norm;
      const compat = compatibleKeys(norm);
      container.querySelectorAll('.cw-key').forEach((b) => {
        b.classList.toggle('active', b.dataset.k === norm);
        b.classList.toggle('compat', b.dataset.k !== norm && compat.has(b.dataset.k));
      });

      currentMatches = tracks
        .filter((t) => compat.has(normalizeCamelot(t.camelot || t.key)))
        .sort((a, b) => {
          const aExact = normalizeCamelot(a.camelot || a.key) === norm ? 0 : 1;
          const bExact = normalizeCamelot(b.camelot || b.key) === norm ? 0 : 1;
          if (aExact !== bExact) return aExact - bExact;
          return (Number(a.bpm) || 0) - (Number(b.bpm) || 0);
        });

      const npTag = npTrackKey === norm ? ' • Now Playing' : '';
      statusEl.textContent = `${norm}${npTag} (${[...compat].join(', ')}): ${currentMatches.length} track(s)`;
      queueBtn.disabled = currentMatches.length === 0;

      const shown = currentMatches.slice(0, 60);
      listEl.innerHTML = shown.length
        ? shown.map((t, i) => `
            <div class="cw-item">
              <span class="cw-badge">${esc(normalizeCamelot(t.camelot || t.key))}</span>
              <span class="cw-bpm">${t.bpm ? Math.round(t.bpm) + ' BPM' : '—'}</span>
              <span class="cw-t" title="${esc(t.artist)} — ${esc(t.title)}">${esc(t.artist)} — <strong>${esc(t.title)}</strong></span>
              <button class="cw-btn" data-p="${i}">▶</button>
              <button class="cw-btn" data-q="${i}">+</button>
            </div>
          `).join('')
        : `<div class="cw-empty">No scanned tracks match ${esc(norm)} yet. Run BPM/Key analysis in Media Library first.</div>`;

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

    const heroTitleEl = document.getElementById('hero-title');
    let mo = null;
    if (heroTitleEl && typeof MutationObserver === 'function') {
      mo = new MutationObserver(scheduleSyncNp);
      mo.observe(heroTitleEl, { childList: true, characterData: true, subtree: true });
    }
    window.addEventListener('omnideck:autodj-updated', scheduleSyncNp);
    window.addEventListener('omnideck:dsp-updated', scheduleSyncNp);

    const unsubLib = window.deckBridge?.library?.onUpdated?.((snap) => {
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
      clearTimeout(updTimer);
      clearTimeout(npTimer);
      if (mo) { try { mo.disconnect(); } catch {} mo = null; }
      window.removeEventListener('omnideck:autodj-updated', scheduleSyncNp);
      window.removeEventListener('omnideck:dsp-updated', scheduleSyncNp);
      if (typeof unsubLib === 'function') unsubLib();
    };

    (async () => {
      const snap = await window.deckBridge?.library?.getSnapshot?.();
      if (!container.isConnected) return;
      tracks = Array.isArray(snap?.tracks) ? snap.tracks : [];
      selectKey(selectedKey);
      syncFromNowPlaying();
    })();
  }

  function unmount(container) {
    if (container && typeof container.__cwCleanup === 'function') {
      container.__cwCleanup();
      delete container.__cwCleanup;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'camelot-wheel', label: 'Camelot Wheel', pref: 'wide', mount, unmount });
})();
