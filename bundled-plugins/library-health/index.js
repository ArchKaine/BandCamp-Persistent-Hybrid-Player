(() => {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  async function playOne(track) {
    const hooks = window.__deckLibHooks;
    if (!hooks || !track?.path) return;
    let resolved = [track];
    try {
      if (window.deckBridge?.library?.resolvePaths) {
        const res = await window.deckBridge.library.resolvePaths([track.path]);
        if (Array.isArray(res) && res.length) resolved = res;
      }
    } catch {}
    if (typeof hooks.playNow === 'function') hooks.playNow(resolved);
  }

  function mount(container) {
    container.innerHTML = `
      <div class="lh-root">
        <div class="lh-tabs" id="lh-tabs">
          <button class="lh-tab active" data-cat="isp">ISP Clip (&gt;0 dBTP)</button>
          <button class="lh-tab" data-cat="hot">Brickwalled (&gt;-9 LUFS)</button>
          <button class="lh-tab" data-cat="fake">Fake-FLAC (16k!)</button>
          <button class="lh-tab" data-cat="rg">Missing RG</button>
          <button class="lh-tab" data-cat="genre">Missing Genre</button>
          <button class="lh-tab" id="lh-refresh">↻</button>
        </div>
        <div class="lh-status" id="lh-status"></div>
        <div class="lh-list" id="lh-list"></div>
      </div>
    `;

    const statusEl = container.querySelector('#lh-status');
    const listEl = container.querySelector('#lh-list');
    let tracks = [];
    let activeCat = 'isp';

    async function load() {
      const snap = await window.deckBridge?.library?.getSnapshot?.();
      tracks = Array.isArray(snap?.tracks) ? snap.tracks : [];
      render();
    }

    function render() {
      container.querySelectorAll('.lh-tab[data-cat]').forEach((b) => b.classList.toggle('active', b.dataset.cat === activeCat));

      let items = [];
      if (activeCat === 'isp') items = tracks.filter((t) => Number.isFinite(Number(t.truePeak)) && Number(t.truePeak) > 0);
      else if (activeCat === 'hot') items = tracks.filter((t) => Number.isFinite(Number(t.lufs)) && Number(t.lufs) > -9);
      else if (activeCat === 'fake') items = tracks.filter((t) => /16k/i.test(String(t.spectralStatus || t.specStatus || t.spec || '')));
      else if (activeCat === 'rg') items = tracks.filter((t) => t.replaygainTrackGain == null && t.rgTrackGain == null && t.replayGain == null);
      else if (activeCat === 'genre') items = tracks.filter((t) => !String(t.genre || '').trim());

      statusEl.textContent = `${items.length} track(s) flagged out of ${tracks.length}`;
      const shown = items.slice(0, 80);

      listEl.innerHTML = shown.length
        ? shown.map((t, i) => {
            const metric = activeCat === 'isp' ? `${Number(t.truePeak).toFixed(2)} dBTP`
              : activeCat === 'hot' ? `${Number(t.lufs).toFixed(1)} LUFS`
              : activeCat === 'fake' ? esc(t.spectralStatus || t.specStatus || '16k!')
              : (t.format || t.codec || '').toUpperCase();
            return `
              <div class="lh-item">
                <span class="lh-badge">${metric}</span>
                <span class="lh-t" title="${esc(t.path)}">${esc(t.artist)} — <strong>${esc(t.title)}</strong></span>
                <button class="lh-btn" data-play="${i}">▶</button>
              </div>
            `;
          }).join('')
        : `<div class="lh-empty">All clean for this check!</div>`;

      listEl.querySelectorAll('[data-play]').forEach((b) => {
        b.addEventListener('click', () => playOne(shown[Number(b.dataset.play)]));
      });
    }

    container.querySelectorAll('.lh-tab[data-cat]').forEach((b) => {
      b.addEventListener('click', () => { activeCat = b.dataset.cat; render(); });
    });
    container.querySelector('#lh-refresh').addEventListener('click', load);
    function onLiveSnapshot(snap) {
      if (Array.isArray(snap?.tracks)) {
        tracks = snap.tracks;
        render();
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

  window.OmniDeckPanels?.registerPanel?.({ id: 'library-health', label: 'Library Health', pref: 'wide', mount });
})();
