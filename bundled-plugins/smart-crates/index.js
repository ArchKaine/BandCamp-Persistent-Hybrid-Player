(() => {
  'use strict';

  const KEY = 'omnideck_smart_crates_v1';
  const DEFAULTS = [
    { name: '90s High-DR Gems', yearMin: 1990, yearMax: 1999, minDr: 10, maxPlays: '', genre: '', format: '' },
    { name: 'Unplayed Lossless', yearMin: '', yearMax: '', minDr: '', maxPlays: 0, genre: '', format: 'FLAC' }
  ];

  function loadPresets() {
    try {
      const p = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (Array.isArray(p) && p.length) return p;
    } catch {}
    return DEFAULTS.map((x) => ({ ...x }));
  }

  function savePresets(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {}
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  async function sendTracks(tracks, mode) {
    const hooks = window.__deckLibHooks;
    if (!hooks || !tracks?.length) return;
    const slice = tracks.slice(0, 80);
    const paths = slice.map((t) => t.path).filter(Boolean);
    let resolved = slice;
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
    let tracks = [];
    let presets = loadPresets();
    let matches = [];

    container.innerHTML = `
      <div class="sc-root">
        <div class="sc-presets" id="sc-presets"></div>
        <div class="sc-form">
          <input class="sc-inp" id="sc-ymin" type="number" placeholder="Year ≥" />
          <input class="sc-inp" id="sc-ymax" type="number" placeholder="Year ≤" />
          <input class="sc-inp" id="sc-dr" type="number" placeholder="Min DR" />
          <input class="sc-inp" id="sc-plays" type="number" placeholder="Max Plays" />
          <input class="sc-inp" id="sc-genre" type="text" placeholder="Genre…" />
          <input class="sc-inp" id="sc-fmt" type="text" placeholder="Format (FLAC/MP3)" />
        </div>
        <div class="sc-bar">
          <span id="sc-cnt">0 matches</span>
          <div style="display:flex;gap:5px;">
            <button class="sc-btn primary" id="sc-play">▶ Play (Shuffled)</button>
            <button class="sc-btn" id="sc-queue">+ Queue</button>
            <button class="sc-btn" id="sc-save">💾 Save Crate</button>
          </div>
        </div>
        <div class="sc-list" id="sc-list"></div>
      </div>
    `;

    const els = {
      ymin: container.querySelector('#sc-ymin'),
      ymax: container.querySelector('#sc-ymax'),
      dr: container.querySelector('#sc-dr'),
      plays: container.querySelector('#sc-plays'),
      genre: container.querySelector('#sc-genre'),
      fmt: container.querySelector('#sc-fmt'),
      cnt: container.querySelector('#sc-cnt'),
      list: container.querySelector('#sc-list'),
      presets: container.querySelector('#sc-presets')
    };

    function getRule() {
      return {
        yearMin: els.ymin.value.trim(),
        yearMax: els.ymax.value.trim(),
        minDr: els.dr.value.trim(),
        maxPlays: els.plays.value.trim(),
        genre: els.genre.value.trim(),
        format: els.fmt.value.trim()
      };
    }

    function applyRule(r) {
      els.ymin.value = r.yearMin ?? '';
      els.ymax.value = r.yearMax ?? '';
      els.dr.value = r.minDr ?? '';
      els.plays.value = r.maxPlays ?? '';
      els.genre.value = r.genre ?? '';
      els.fmt.value = r.format ?? '';
      evaluate();
    }

    function renderPresets() {
      els.presets.innerHTML = presets.map((p, i) => `
        <span class="sc-chip">
          <button class="sc-chip-btn" data-p="${i}">${esc(p.name)}</button>
          <button class="sc-chip-x" data-x="${i}">✕</button>
        </span>
      `).join('');
      els.presets.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => applyRule(presets[Number(b.dataset.p)])));
      els.presets.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', () => {
        presets.splice(Number(b.dataset.x), 1);
        savePresets(presets);
        renderPresets();
      }));
    }

    function evaluate() {
      const r = getRule();
      const ymin = r.yearMin !== '' ? Number(r.yearMin) : null;
      const ymax = r.yearMax !== '' ? Number(r.yearMax) : null;
      const minDr = r.minDr !== '' ? Number(r.minDr) : null;
      const maxPlays = r.maxPlays !== '' ? Number(r.maxPlays) : null;
      const gq = r.genre.toLowerCase();
      const fq = r.format.toLowerCase();

      matches = tracks.filter((t) => {
        const y = Number(t.year) || 0;
        const dr = Number(t.dr || t.drScore || 0);
        const pl = Number(t.plays || t.playCount || 0);
        if (ymin !== null && (!y || y < ymin)) return false;
        if (ymax !== null && (!y || y > ymax)) return false;
        if (minDr !== null && (!dr || dr < minDr)) return false;
        if (maxPlays !== null && pl > maxPlays) return false;
        if (gq && !String(t.genre || '').toLowerCase().includes(gq)) return false;
        if (fq && !String(t.codec || t.format || '').toLowerCase().includes(fq)) return false;
        return true;
      });

      els.cnt.textContent = `${matches.length} matching track(s)`;
      els.list.innerHTML = matches.slice(0, 60).map((t) => `
        <div class="sc-item">
          <span class="sc-t">${esc(t.artist)} — <strong>${esc(t.title)}</strong></span>
          <span class="sc-m">${t.year || ''} ${t.dr ? 'DR' + Math.round(t.dr) : ''}</span>
        </div>
      `).join('') || '<div class="sc-empty">No tracks match these rules.</div>';
    }

    Object.values(els).slice(0, 6).forEach((inp) => inp.addEventListener('input', evaluate));
    container.querySelector('#sc-play').addEventListener('click', () => {
      const copy = [...matches];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      sendTracks(copy, 'play');
    });
    container.querySelector('#sc-queue').addEventListener('click', () => sendTracks(matches, 'queue'));
    container.querySelector('#sc-save').addEventListener('click', () => {
      const name = prompt('Smart Crate name:');
      if (!name || !name.trim()) return;
      presets.push({ name: name.trim(), ...getRule() });
      savePresets(presets);
      renderPresets();
    });

    function onLiveSnapshot(snap) {
      if (Array.isArray(snap?.tracks)) {
        tracks = snap.tracks;
        evaluate();
      }
    }

    let __updTimer = 0;
    const __onLibUpd = (snap) => {
      if (!container.isConnected) return;
      clearTimeout(__updTimer);
      __updTimer = setTimeout(() => { if (container.isConnected) onLiveSnapshot(snap); }, 280);
    };
    window.deckBridge?.library?.onUpdated?.(__onLibUpd);
    (async () => {
      const snap = await window.deckBridge?.library?.getSnapshot?.();
      tracks = Array.isArray(snap?.tracks) ? snap.tracks : [];
      renderPresets();
      evaluate();
    })();
  }

  window.OmniDeckPanels?.registerPanel?.({ id: 'smart-crates', label: 'Smart Crates', pref: 'wide', mount });
})();
