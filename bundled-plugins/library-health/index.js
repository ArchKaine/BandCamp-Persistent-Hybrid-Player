(() => {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function isFakeFlac(t) {
    if (typeof window.OmniDeckAutoDjCore?.hasSpectralShelf16k === 'function') {
      return window.OmniDeckAutoDjCore.hasSpectralShelf16k(t);
    }
    if (/16k|fake/i.test(String(t?.spectralStatus || t?.specStatus || t?.spec || ''))) return true;
    const khz = Number(t?.spectralCutoffKhz);
    return Number.isFinite(khz) && khz > 0 && khz <= 16.5;
  }

  function isMissingRg(t) {
    return (typeof t?.rgTrackGain !== 'number' || !Number.isFinite(t.rgTrackGain))
      && t?.replaygainTrackGain == null
      && t?.replayGain == null;
  }

  function isLowDr(t) {
    const dr = Number(t?.drScore ?? t?.dr);
    return Number.isFinite(dr) && dr > 0 && dr <= 6;
  }

  async function playOne(track) {
    const hooks = window.__deckLibHooks;
    if (!hooks || !track?.path) return;
    let resolved = [track];
    try {
      if (window.deckBridge?.library?.resolveTracks) {
        const res = await window.deckBridge.library.resolveTracks([track.path]);
        if (Array.isArray(res) && res.length) resolved = res;
      }
    } catch {}
    if (typeof hooks.playNow === 'function') hooks.playNow(resolved);
  }

  function mount(container) {
    container.innerHTML = `
      <div class="lh-root">
        <div class="lh-tabs" id="lh-tabs">
          <button class="lh-tab active" data-cat="isp" data-lbl="ISP Clip (>0 dBTP)">ISP Clip (&gt;0 dBTP)</button>
          <button class="lh-tab" data-cat="hot" data-lbl="Brickwalled (>-9 LUFS)">Brickwalled (&gt;-9 LUFS)</button>
          <button class="lh-tab" data-cat="dr" data-lbl="Low DR (≤6)">Low DR (≤6)</button>
          <button class="lh-tab" data-cat="fake" data-lbl="Fake-FLAC (16k!)">Fake-FLAC (16k!)</button>
          <button class="lh-tab" data-cat="rg" data-lbl="Missing RG">Missing RG</button>
          <button class="lh-tab" data-cat="genre" data-lbl="Missing Genre">Missing Genre</button>
          <button class="lh-tab" id="lh-refresh" title="Refresh library audit">↻</button>
        </div>
        <div class="lh-status" id="lh-status"></div>
        <div class="lh-list" id="lh-list"></div>
      </div>
    `;

    const statusEl = container.querySelector('#lh-status');
    const listEl = container.querySelector('#lh-list');
    let tracks = [];
    let activeCat = 'isp';
    let __updTimer = 0;

    async function load() {
      const snap = await window.deckBridge?.library?.getSnapshot?.();
      if (!container.isConnected) return;
      tracks = Array.isArray(snap?.tracks) ? snap.tracks : [];
      render();
    }

    function render() {
      const buckets = {
        isp: tracks
          .filter((t) => Number.isFinite(Number(t.truePeak)) && Number(t.truePeak) > 0)
          .sort((a, b) => Number(b.truePeak) - Number(a.truePeak)),
        hot: tracks
          .filter((t) => Number.isFinite(Number(t.lufs)) && Number(t.lufs) > -9)
          .sort((a, b) => Number(b.lufs) - Number(a.lufs)),
        dr: tracks
          .filter(isLowDr)
          .sort((a, b) => Number(a.drScore ?? a.dr) - Number(b.drScore ?? b.dr)),
        fake: tracks.filter(isFakeFlac),
        rg: tracks.filter(isMissingRg),
        genre: tracks.filter((t) => !String(t.genre || '').trim())
      };

      container.querySelectorAll('.lh-tab[data-cat]').forEach((b) => {
        const cat = b.dataset.cat;
        const lbl = b.dataset.lbl || b.textContent;
        b.textContent = `${lbl} (${(buckets[cat] || []).length})`;
        b.classList.toggle('active', cat === activeCat);
      });

      const items = buckets[activeCat] || [];
      statusEl.textContent = `${items.length} track(s) flagged out of ${tracks.length}`;
      const shown = items.slice(0, 80);

      listEl.innerHTML = shown.length
        ? shown.map((t, i) => {
            const metric = activeCat === 'isp' ? `${Number(t.truePeak).toFixed(2)} dBTP`
              : activeCat === 'hot' ? `${Number(t.lufs).toFixed(1)} LUFS`
              : activeCat === 'dr' ? `DR${Number(t.drScore ?? t.dr).toFixed(1)}`
              : activeCat === 'fake' ? esc(t.spectralStatus || t.specStatus || (t.spectralCutoffKhz ? `${t.spectralCutoffKhz}kHz` : '16k!'))
              : (t.format || t.codec || '').toUpperCase();
            return `
              <div class="lh-item">
                <span class="lh-badge">${metric}</span>
                <span class="lh-t" title="${esc(t.path)}">${esc(t.artist)} — <strong>${esc(t.title)}</strong></span>
                <button class="lh-btn" data-reveal="${i}" title="Reveal in folder"${t.path ? '' : ' disabled'}>📂</button>
                <button class="lh-btn" data-play="${i}" title="Play track">▶</button>
              </div>
            `;
          }).join('')
        : `<div class="lh-empty">All clean for this check!</div>`;

      listEl.querySelectorAll('[data-play]').forEach((b) => {
        b.addEventListener('click', () => playOne(shown[Number(b.dataset.play)]));
      });
      listEl.querySelectorAll('[data-reveal]').forEach((b) => {
        b.addEventListener('click', () => {
          const t = shown[Number(b.dataset.reveal)];
          if (t?.path) window.deckBridge?.library?.revealInFolder?.(t.path);
        });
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

    const __onLibUpd = (snap) => {
      if (!container.isConnected) return;
      clearTimeout(__updTimer);
      __updTimer = setTimeout(() => { if (container.isConnected) onLiveSnapshot(snap); }, 280);
    };
    const unsubLib = window.deckBridge?.library?.onUpdated?.(__onLibUpd);

    container.__lhCleanup = () => {
      clearTimeout(__updTimer);
      if (typeof unsubLib === 'function') unsubLib();
    };
    load();
  }

  function unmount(container) {
    if (container && typeof container.__lhCleanup === 'function') {
      container.__lhCleanup();
      delete container.__lhCleanup;
    }
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'library-health', label: 'Library Health', pref: 'wide', mount, unmount });
})();
