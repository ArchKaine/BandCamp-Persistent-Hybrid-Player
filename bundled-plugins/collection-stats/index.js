(() => {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  async function sendTracks(tracks, mode) {
    const hooks = window.__deckLibHooks;
    if (!hooks || !tracks?.length) return;
    const paths = tracks.slice(0, 60).map((t) => t.path).filter(Boolean);
    let resolved = tracks.slice(0, 60);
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
    container.innerHTML = `<div class="cs-root"><div class="cs-head"><span>Collection Overview</span><button class="cs-btn" id="cs-ref">↻ Refresh</button></div><div class="cs-body" id="cs-body">Loading…</div></div>`;
    const body = container.querySelector('#cs-body');

    async function load() {
      const snap = await window.deckBridge?.library?.getSnapshot?.();
      const tracks = Array.isArray(snap?.tracks) ? snap.tracks : [];
      const played = tracks.filter((t) => Number(t.plays || t.playCount || 0) > 0).length;
      const totalHrs = tracks.reduce((a, t) => a + (Number(t.duration) || 0), 0) / 3600;

      const decades = new Map();
      const genres = new Map();
      const codecs = new Map();
      for (const t of tracks) {
        const y = Number(t.year) || 0;
        if (y >= 1940 && y <= 2035) {
          const dec = Math.floor(y / 10) * 10;
          if (!decades.has(dec)) decades.set(dec, []);
          decades.get(dec).push(t);
        }
        const g = String(t.genre || '').trim();
        if (g) genres.set(g, (genres.get(g) || 0) + 1);
        const c = String(t.codec || t.format || 'OTHER').toUpperCase();
        codecs.set(c, (codecs.get(c) || 0) + 1);
      }

      const decList = [...decades.entries()].sort((a, b) => a[0] - b[0]);
      const maxDec = Math.max(1, ...decList.map((d) => d[1].length));
      const topGenres = [...genres.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
      const topCodecs = [...codecs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

      body.innerHTML = `
        <div class="cs-kpis">
          <div class="cs-kpi"><div class="cs-val">${tracks.length.toLocaleString()}</div><div class="cs-lbl">Tracks</div></div>
          <div class="cs-kpi"><div class="cs-val">${totalHrs.toFixed(1)}h</div><div class="cs-lbl">Runtime</div></div>
          <div class="cs-kpi"><div class="cs-val">${tracks.length ? Math.round((played / tracks.length) * 100) : 0}%</div><div class="cs-lbl">Played (${played})</div></div>
          <div class="cs-kpi"><div class="cs-val">${topCodecs.map(([k, v]) => `${esc(k)} ${v}`).slice(0, 2).join(' · ') || '—'}</div><div class="cs-lbl">Top Formats</div></div>
        </div>
        <div class="cs-sec">Decades (click to play random 40 from decade)</div>
        <div class="cs-bars">
          ${decList.map(([dec, arr]) => `
            <button class="cs-bar-row" data-dec="${dec}" title="Play ${dec}s (${arr.length} tracks)">
              <span class="cs-dec">${dec}s</span>
              <span class="cs-track"><span class="cs-fill" style="width:${Math.max(3, (arr.length / maxDec) * 100).toFixed(1)}%"></span></span>
              <span class="cs-cnt">${arr.length}</span>
            </button>
          `).join('') || '<div class="cs-empty">No year tags found.</div>'}
        </div>
        <div class="cs-sec">Top Genres</div>
        <div class="cs-chips">
          ${topGenres.map(([g, c]) => `<span class="cs-chip">${esc(g)} <strong>${c}</strong></span>`).join('') || '<span class="cs-empty">No genre tags.</span>'}
        </div>
      `;

      body.querySelectorAll('[data-dec]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const arr = [...(decades.get(Number(btn.dataset.dec)) || [])];
          for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
          }
          sendTracks(arr.slice(0, 40), 'play');
        });
      });
    }

    container.querySelector('#cs-ref').addEventListener('click', load);
    function onLiveSnapshot() { load(); }

    let __updTimer = 0;
    const __onLibUpd = (snap) => {
      if (!container.isConnected) return;
      clearTimeout(__updTimer);
      __updTimer = setTimeout(() => { if (container.isConnected) onLiveSnapshot(snap); }, 280);
    };
    window.deckBridge?.library?.onUpdated?.(__onLibUpd);
    load();
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'collection-stats', label: 'Collection Stats', pref: 'wide', mount });
})();
