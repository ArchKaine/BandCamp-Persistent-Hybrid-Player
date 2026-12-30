(() => {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
      entry.plays += Number(t.plays || 0);
      if ((t.lastPlayedAt || 0) > entry.lastPlayedAt) entry.lastPlayedAt = t.lastPlayedAt || 0;
      if (!entry.year && t.year) entry.year = Number(t.year) || 0;
      if (!entry.genre && t.genre) entry.genre = t.genre;
      if (Number.isFinite(Number(t.dr)) && Number(t.dr) > 0) {
        entry.drSum += Number(t.dr);
        entry.drCnt += 1;
      }
    }
    for (const a of map.values()) {
      a.tracks.sort((x, y) => (Number(x.disc || 1) - Number(y.disc || 1)) || (Number(x.track || 0) - Number(y.track || 0)));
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

    async function load() {
      const snap = await window.deckBridge?.library?.getSnapshot?.();
      allAlbums = groupAlbums(Array.isArray(snap?.tracks) ? snap.tracks : []);
      dig();
    }

    function dig() {
      const mode = modeEl.value;
      const gq = genreEl.value.trim().toLowerCase();
      const highDr = drEl.checked;
      const sixMonthsAgo = Date.now() - 180 * 86400 * 1000;

      let pool = allAlbums.filter((a) => {
        if (mode === 'unplayed' && a.plays > 0) return false;
        if (mode === 'dusty' && a.lastPlayedAt > sixMonthsAgo) return false;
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

    let __updTimer = 0;
    const __onLibUpd = (snap) => {
      if (!container.isConnected) return;
      clearTimeout(__updTimer);
      __updTimer = setTimeout(() => { if (container.isConnected) onLiveSnapshot(snap); }, 280);
    };
    window.deckBridge?.library?.onUpdated?.(__onLibUpd);
    load();
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'crate-digger', label: 'Crate Digger', pref: 'wide', mount });
})();
