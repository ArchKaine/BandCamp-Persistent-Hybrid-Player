(() => {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  async function sendTracks(tracks, mode) {
    const hooks = window.__deckLibHooks;
    if (!hooks || !tracks?.length) return;
    const slice = tracks.slice(0, 60);
    const paths = slice.map((t) => t.path).filter(Boolean);
    let resolved = slice;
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
    container.innerHTML = `<div class="cs-root"><div class="cs-head"><span>Collection Overview</span><button class="cs-btn" id="cs-ref">↻ Refresh</button></div><div class="cs-body" id="cs-body">Loading…</div></div>`;
    const body = container.querySelector('#cs-body');
    let __updTimer = 0;

    function renderFromTracks(tracks) {
      const list = Array.isArray(tracks) ? tracks : [];
      const played = list.filter((t) => Number(t.playCount ?? t.plays ?? 0) > 0).length;
      const totalHrs = list.reduce((a, t) => a + (Number(t.duration) || 0), 0) / 3600;

      const decades = new Map();
      const genreTracks = new Map();
      const codecs = new Map();
      let drSum = 0;
      let drCnt = 0;

      for (const t of list) {
        const y = Number(t.year) || 0;
        if (y >= 1940 && y <= 2035) {
          const dec = Math.floor(y / 10) * 10;
          if (!decades.has(dec)) decades.set(dec, []);
          decades.get(dec).push(t);
        }
        const g = String(t.genre || '').trim();
        if (g) {
          if (!genreTracks.has(g)) genreTracks.set(g, []);
          genreTracks.get(g).push(t);
        }
        const c = String(t.codec || t.format || 'OTHER').toUpperCase();
        codecs.set(c, (codecs.get(c) || 0) + 1);
        const dr = Number(t.drScore ?? t.dr);
        if (Number.isFinite(dr) && dr > 0) {
          drSum += dr;
          drCnt += 1;
        }
      }

      const avgDrText = drCnt ? `DR${(drSum / drCnt).toFixed(1)}` : '—';
      const decList = [...decades.entries()].sort((a, b) => a[0] - b[0]);
      const maxDec = Math.max(1, ...decList.map((d) => d[1].length));
      const topGenres = [...genreTracks.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 8);
      const topCodecs = [...codecs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

      body.innerHTML = `
        <div class="cs-kpis">
          <div class="cs-kpi"><div class="cs-val">${list.length.toLocaleString()}</div><div class="cs-lbl">Tracks</div></div>
          <div class="cs-kpi"><div class="cs-val">${totalHrs.toFixed(1)}h</div><div class="cs-lbl">Runtime</div></div>
          <div class="cs-kpi"><div class="cs-val">${list.length ? Math.round((played / list.length) * 100) : 0}%</div><div class="cs-lbl">Played (${played})</div></div>
          <div class="cs-kpi"><div class="cs-val">${avgDrText}</div><div class="cs-lbl">Avg DR${drCnt ? ` (${drCnt})` : ''}</div></div>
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
        <div class="cs-sec">Top Genres (click to play random 40)</div>
        <div class="cs-chips">
          ${topGenres.map(([g, arr]) => `<button class="cs-chip" data-genre="${esc(g)}" title="Play ${esc(g)} (${arr.length} tracks)">${esc(g)} <strong>${arr.length}</strong></button>`).join('') || '<span class="cs-empty">No genre tags.</span>'}
        </div>
      `;

      body.querySelectorAll('[data-dec]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const arr = decades.get(Number(btn.dataset.dec)) || [];
          sendTracks(shuffle(arr).slice(0, 40), 'play');
        });
      });
      body.querySelectorAll('[data-genre]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const arr = genreTracks.get(btn.dataset.genre) || [];
          sendTracks(shuffle(arr).slice(0, 40), 'play');
        });
      });
    }

    async function load() {
      const snap = await window.deckBridge?.library?.getSnapshot?.();
      if (!container.isConnected) return;
      renderFromTracks(snap?.tracks);
    }

    function onLiveSnapshot(snap) {
      if (Array.isArray(snap?.tracks)) renderFromTracks(snap.tracks);
      else load();
    }

    container.querySelector('#cs-ref').addEventListener('click', load);

    const __onLibUpd = (snap) => {
      if (!container.isConnected) return;
      clearTimeout(__updTimer);
      __updTimer = setTimeout(() => { if (container.isConnected) onLiveSnapshot(snap); }, 280);
    };
    const unsubLib = window.deckBridge?.library?.onUpdated?.(__onLibUpd);

    container.__csCleanup = () => {
      clearTimeout(__updTimer);
      if (typeof unsubLib === 'function') unsubLib();
    };
    load();
  }

  function unmount(container) {
    if (container && typeof container.__csCleanup === 'function') {
      container.__csCleanup();
      delete container.__csCleanup;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'collection-stats', label: 'Collection Stats', pref: 'wide', mount, unmount });
})();
