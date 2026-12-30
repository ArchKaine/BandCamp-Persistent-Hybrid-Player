(() => {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function parseIdx(v, fallback = 0) {
    const n = parseInt(String(v ?? ''), 10);
    return Number.isFinite(n) ? n : fallback;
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

  function groupAlbums(tracks) {
    const map = new Map();
    for (const t of tracks) {
      const artist = t.albumArtist || t.artist || 'Unknown Artist';
      const album = t.album || 'Unknown Album';
      const key = `${artist.toLowerCase()}::${album.toLowerCase()}`;
      let entry = map.get(key);
      if (!entry) {
        entry = { key, artist, album, year: Number(t.year) || 0, genre: t.genre || '', tracks: [], plays: 0, lastPlayedAt: 0, drSum: 0, drCnt: 0 };
        map.set(key, entry);
      }
      entry.tracks.push(t);
      entry.plays += Number(t.playCount ?? t.plays ?? 0);
      if ((t.lastPlayedAt || 0) > entry.lastPlayedAt) entry.lastPlayedAt = t.lastPlayedAt || 0;
      if (!entry.year && t.year) entry.year = Number(t.year) || 0;
      if (!entry.genre && t.genre) entry.genre = t.genre;
      const drVal = Number(t.drScore ?? t.dr);
      if (Number.isFinite(drVal) && drVal > 0) {
        entry.drSum += drVal;
        entry.drCnt += 1;
      }
    }
    for (const a of map.values()) {
      a.tracks.sort((x, y) =>
        (parseIdx(x.discNo ?? x.disc, 1) - parseIdx(y.discNo ?? y.disc, 1))
        || (parseIdx(x.trackNo ?? x.track, 0) - parseIdx(y.trackNo ?? y.track, 0))
        || String(x.path || '').localeCompare(String(y.path || ''))
      );
      a.avgDr = a.drCnt ? a.drSum / a.drCnt : null;
    }
    return [...map.values()];
  }

  function mount(container) {
    container.innerHTML = `
      <div class="cd-root">
        <div class="cd-bar">
          <select class="cd-sel" id="cd-mode">
            <option value="unplayed">Unplayed Albums</option>
            <option value="dusty">Dusty (6+ Months)</option>
            <option value="any">Any Album</option>
          </select>
          <input class="cd-inp" id="cd-genre" type="text" placeholder="Genre filter…" />
          <label class="cd-chk"><input type="checkbox" id="cd-highdr" /> High DR (≥10)</label>
          <button class="cd-btn primary" id="cd-roll">🎲 Dig Crate</button>
        </div>
        <div class="cd-status" id="cd-status"></div>
        <div class="cd-grid" id="cd-grid"></div>
      </div>
    `;

    const modeEl = container.querySelector('#cd-mode');
    const genreEl = container.querySelector('#cd-genre');
    const drEl = container.querySelector('#cd-highdr');
    const rollBtn = container.querySelector('#cd-roll');
    const statusEl = container.querySelector('#cd-status');
    const gridEl = container.querySelector('#cd-grid');

    let allAlbums = [];
    let __updTimer = 0;

    async function load() {
      const snap = await window.deckBridge?.library?.getSnapshot?.();
      if (!container.isConnected) return;
      allAlbums = groupAlbums(Array.isArray(snap?.tracks) ? snap.tracks : []);
      dig();
    }

    function dig() {
      const mode = modeEl.value;
      const gq = genreEl.value.trim().toLowerCase();
      const highDr = drEl.checked;
      const sixMonthsAgo = Date.now() - 180 * 86400 * 1000;

      const pool = allAlbums.filter((a) => {
        if (mode === 'unplayed' && a.plays > 0) return false;
        if (mode === 'dusty' && (!a.lastPlayedAt || a.lastPlayedAt > sixMonthsAgo)) return false;
        if (gq && !a.genre.toLowerCase().includes(gq)) return false;
        if (highDr && (a.avgDr === null || a.avgDr < 10)) return false;
        return a.tracks.length > 0;
      });

      // Shuffle and pick up to 6
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const picks = pool.slice(0, 6);
      statusEl.textContent = `${pool.length} matching album(s) in library`;

      if (!picks.length) {
        gridEl.innerHTML = `<div class="cd-empty">No albums match these filters. Try widening the genre or mode.</div>`;
        return;
      }

      gridEl.innerHTML = picks.map((a, idx) => `
        <div class="cd-card">
          <div class="cd-title" title="${esc(a.album)}">${esc(a.album)}</div>
          <div class="cd-sub" title="${esc(a.artist)}">${esc(a.artist)}${a.year ? ' • ' + a.year : ''}</div>
          <div class="cd-meta">${a.tracks.length} trk${a.avgDr ? ' • DR' + Math.round(a.avgDr) : ''}${a.genre ? ' • ' + esc(a.genre) : ''}</div>
          <div class="cd-acts">
            <button class="cd-btn primary" data-play="${idx}">▶ Play</button>
            <button class="cd-btn" data-queue="${idx}">+ Queue</button>
          </div>
        </div>
      `).join('');

      gridEl.querySelectorAll('[data-play]').forEach((b) => {
        b.addEventListener('click', () => sendTracks(picks[Number(b.dataset.play)].tracks, 'play'));
      });
      gridEl.querySelectorAll('[data-queue]').forEach((b) => {
        b.addEventListener('click', () => sendTracks(picks[Number(b.dataset.queue)].tracks, 'queue'));
      });
    }

    rollBtn.addEventListener('click', dig);
    modeEl.addEventListener('change', dig);
    drEl.addEventListener('change', dig);
    genreEl.addEventListener('input', dig);

    function onLiveSnapshot(snap) {
      if (Array.isArray(snap?.tracks)) {
        allAlbums = groupAlbums(snap.tracks);
        dig();
      }
    }

    const __onLibUpd = (snap) => {
      if (!container.isConnected) return;
      clearTimeout(__updTimer);
      __updTimer = setTimeout(() => { if (container.isConnected) onLiveSnapshot(snap); }, 280);
    };
    const unsubLib = window.deckBridge?.library?.onUpdated?.(__onLibUpd);

    container.__cdCleanup = () => {
      clearTimeout(__updTimer);
      if (typeof unsubLib === 'function') unsubLib();
    };
    load();
  }

  function unmount(container) {
    if (container && typeof container.__cdCleanup === 'function') {
      container.__cdCleanup();
      delete container.__cdCleanup;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'crate-digger', label: 'Crate Digger', pref: 'wide', mount, unmount });
})();
