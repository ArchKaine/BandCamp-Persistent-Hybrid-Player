(function () {
  const bridge = window.deckBridge;
  if (!bridge || !bridge.library) return;
  const lib = bridge.library;

  const panel = document.getElementById('library-panel');
  const toggleBtn = document.getElementById('library-toggle-btn');
  if (!panel || !toggleBtn) return;

  let snapshot = { watchDirs: [], tracks: [], playlists: [], smartPlaylists: [], savedStreams: [], continueItems: [], lastScanAt: 0, scanning: false };
  let smartView = 'all'; // all | recent | most | played | never | duplicates | playlists | sp:<id>
  let selectedArtist = '__ALL__';
  let selectedAlbum = '__ALL__';
  let searchQuery = '';
  let duplicateGroups = [];
  let envBannerDismissed = false;

  function renderEnvBanner() {
    const el = panel.querySelector('#lib-env-banner');
    if (!el) return;
    const te = snapshot && snapshot.tagEngine;
    if (!te || te.ok || envBannerDismissed) {
      el.hidden = true;
      el.style.display = 'none';
      return;
    }
    el.innerHTML = `
      <span>⚠ <strong>Tag engine warning:</strong> ${esc(te.error || 'Metadata engine reported an issue — using filename fallback.')}</span>
      <span style="display:inline-flex;gap:6px;flex-shrink:0;">
        <button class="lib-btn" id="lib-env-dismiss" title="Dismiss for this session" style="padding:2px 6px;font-size:11px;">✕</button>
      </span>
    `;
    el.hidden = false;
    el.style.display = 'flex';
    el.querySelector('#lib-env-dismiss')?.addEventListener('click', () => {
      envBannerDismissed = true;
      el.hidden = true;
      el.style.display = 'none';
    });
  }
  let statusText = '';
  let selectedPaths = new Set();
  let lastClickedIndex = -1;
  let visibleTracksCache = [];
  let renderedTrackCount = 0;
  let perfProfileCfg = { tier: 'balanced', initialRows: 800, chunkRows: 500, searchDebounceMs: 100, workers: 2, cores: 4, ramGb: 16 };

  async function refreshPerfProfile(reqProfile) {
    if (!lib?.getHardwareProfile) return;
    try {
      const p = reqProfile || window.__deckPrefsHydrated?.performanceProfile || 'auto';
      const hw = await lib.getHardwareProfile(p);
      if (hw && hw.initialRows) perfProfileCfg = hw;
    } catch {}
  }
  refreshPerfProfile();
  window.addEventListener('omnideck:perf-profile-changed', async (e) => {
    await refreshPerfProfile(e?.detail || 'auto');
    if (typeof render === 'function') render();
  });
  let activeCtxMenu = null;

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }

  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function closeContextMenu() {
    if (activeCtxMenu) {
      activeCtxMenu.remove();
      activeCtxMenu = null;
    }
  }
  window.addEventListener('click', closeContextMenu);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeContextMenu(); });

  function showContextMenu(x, y, items) {
    closeContextMenu();
    const menu = document.createElement('div');
    menu.className = 'lib-ctx-menu';
    for (const item of items) {
      if (item.sep) {
        const sep = document.createElement('div');
        sep.className = 'lib-ctx-sep';
        menu.appendChild(sep);
        continue;
      }
      const btn = document.createElement('button');
      btn.className = `lib-ctx-item ${item.danger ? 'danger' : ''}`;
      btn.textContent = item.label;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeContextMenu();
        item.action();
      });
      menu.appendChild(btn);
    }
    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const left = Math.min(window.innerWidth - rect.width - 8, Math.max(8, x));
    const top = Math.min(window.innerHeight - rect.height - 8, Math.max(8, y));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    activeCtxMenu = menu;
  }

  // --- Custom Columns, Row Density, Auto-Organize & MusicBrainz Auto-Tagger ---
  const LIB_VIEW_KEY = 'bch_lib_view_prefs_v1';
  const LIB_COL_DEFS = [
    { id: 'artist', label: 'Artist', width: '118px', def: true },
    { id: 'genre', label: 'Genre', width: '94px', def: true },
    { id: 'year', label: 'Year', width: '46px', def: false },
    { id: 'bitrate', label: 'Bitrate (kbps)', width: '56px', def: false },
    { id: 'duration', label: 'Duration', width: '44px', def: true },
    { id: 'codec', label: 'Format', width: '42px', def: true },
    { id: 'plays', label: 'Plays', width: '38px', def: true },
    { id: 'rg', label: 'ReplayGain dB', width: '58px', def: false },
    { id: 'dr', label: 'DR', width: '46px', def: false },
    { id: 'bpm', label: 'BPM', width: '48px', def: false },
    { id: 'key', label: 'Key', width: '56px', def: false },
    { id: 'spec', label: 'Spec', width: '56px', def: false }
  ];

  function loadLibViewPrefs() {
    const defCols = {};
    for (const c of LIB_COL_DEFS) defCols[c.id] = c.def;
    try {
      const saved = JSON.parse(localStorage.getItem(LIB_VIEW_KEY) || '{}');
      return {
        density: ['compact', 'normal', 'comfortable'].includes(saved.density) ? saved.density : 'normal',
        cols: { ...defCols, ...(saved.cols || {}) }
      };
    } catch {
      return { density: 'normal', cols: defCols };
    }
  }

  let libViewPrefs = loadLibViewPrefs();

  function saveLibViewPrefs() {
    try { localStorage.setItem(LIB_VIEW_KEY, JSON.stringify(libViewPrefs)); } catch {}
  }

  function applyLibViewLayout() {
    panel.classList.toggle('lib-density-compact', libViewPrefs.density === 'compact');
    panel.classList.toggle('lib-density-comfortable', libViewPrefs.density === 'comfortable');
    const widths = ['minmax(140px, 1fr)'];
    let minW = 140 + 16; // Title min width + horizontal row padding
    let colCount = 1;
    const head = panel.querySelector('#lib-track-head');
    for (const c of LIB_COL_DEFS) {
      const on = Boolean(libViewPrefs.cols[c.id]);
      if (on) {
        widths.push(c.width);
        minW += parseInt(c.width, 10) || 48;
        colCount++;
      }
      const hEl = head?.querySelector(`[data-col="${c.id}"]`);
      if (hEl) hEl.hidden = !on;
    }
    widths.push('96px');
    minW += 96;
    colCount++;
    minW += Math.max(0, colCount - 1) * 6; // 6px grid column gaps
    panel.style.setProperty('--lib-track-cols', widths.join(' '));
    panel.style.setProperty('--lib-track-min-w', `${minW}px`);
  }

  function fmtBitrate(t) {
    const raw = Number(t.bitrate || 0);
    if (!raw) return '—';
    const kbps = raw > 10000 ? Math.round(raw / 1000) : Math.round(raw);
    return `${kbps}k`;
  }

  function fmtRgDb(t) {
    const raw = t.replaygainTrackGain ?? t.rgTrackGain ?? t.replaygain_track_gain;
    if (raw === undefined || raw === null || raw === '') return '—';
    const num = Number(String(raw).replace(/\s*dB$/i, ''));
    if (!Number.isFinite(num)) return String(raw);
    return `${num >= 0 ? '+' : ''}${num.toFixed(1)}`;
  }

  let activeViewPop = null;
  function closeViewPopover() {
    if (activeViewPop) { activeViewPop.remove(); activeViewPop = null; }
  }

  function openViewPopover(anchorBtn) {
    if (activeViewPop) { closeViewPopover(); return; }
    const pop = document.createElement('div');
    pop.className = 'lib-view-popover';
    pop.innerHTML = `
      <h4>Row Density</h4>
      <div class="lib-density-row">
        ${['compact', 'normal', 'comfortable'].map((d) =>
          `<button data-dens="${d}" class="${libViewPrefs.density === d ? 'active' : ''}">${d[0].toUpperCase() + d.slice(1)}</button>`
        ).join('')}
      </div>
      <h4>Visible Columns</h4>
      <div>
        ${LIB_COL_DEFS.map((c) => `
          <label class="lib-col-check">
            <input type="checkbox" data-col-toggle="${c.id}" ${libViewPrefs.cols[c.id] ? 'checked' : ''} />
            <span>${c.label}</span>
          </label>
        `).join('')}
      </div>
    `;
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const densBtn = e.target.closest('[data-dens]');
      if (densBtn) {
        libViewPrefs.density = densBtn.dataset.dens;
        saveLibViewPrefs();
        applyLibViewLayout();
        pop.querySelectorAll('[data-dens]').forEach((b) => b.classList.toggle('active', b.dataset.dens === libViewPrefs.density));
      }
    });
    pop.addEventListener('change', (e) => {
      const colId = e.target?.dataset?.colToggle;
      if (!colId) return;
      libViewPrefs.cols[colId] = e.target.checked;
      saveLibViewPrefs();
      applyLibViewLayout();
      render();
    });
    document.body.appendChild(pop);
    const rect = anchorBtn.getBoundingClientRect();
    pop.style.top = `${Math.min(window.innerHeight - pop.offsetHeight - 8, rect.bottom + 6)}px`;
    pop.style.left = `${Math.min(window.innerWidth - pop.offsetWidth - 8, Math.max(8, rect.left))}px`;
    activeViewPop = pop;
    const onDocClick = (ev) => {
      if (!pop.contains(ev.target) && ev.target !== anchorBtn) {
        closeViewPopover();
        document.removeEventListener('click', onDocClick);
      }
    };
    setTimeout(() => document.addEventListener('click', onDocClick), 0);
  }

  panel.addEventListener('click', (e) => {
    const viewBtn = e.target.closest('#lib-view-btn');
    if (viewBtn) {
      e.stopPropagation();
      openViewPopover(viewBtn);
    }
  });

  function openOrganizeModal(paths, label = '') {
    if (!Array.isArray(paths) || !paths.length || !lib?.previewOrganize) return;
    const backdrop = document.createElement('div');
    backdrop.className = 'lib-tool-backdrop';
    const defaultPattern = localStorage.getItem('bch_lib_org_pattern') || '{artist}/{album}/{track} - {title}';
    backdrop.innerHTML = `
      <div class="lib-tool-modal">
        <div class="lib-tool-head">
          <h3>📁 Auto-Organize / Batch Rename (${paths.length} files${label ? ` · ${esc(label)}` : ''})</h3>
          <button class="lib-btn" data-close>✕</button>
        </div>
        <div class="lib-tool-body">
          <div class="lib-tool-row">
            <label style="font-size:11px;color:var(--text-muted);">Pattern:</label>
            <input class="lib-tool-input" id="org-pattern" value="${esc(defaultPattern)}" />
            <button class="lib-btn" id="org-preview-btn">Preview</button>
          </div>
          <div class="lib-tool-row" style="font-size:11px;color:var(--text-muted);">
            <span>Tokens: <code>{artist}</code> <code>{album}</code> <code>{track}</code> <code>{title}</code> <code>{year}</code> <code>{genre}</code></span>
          </div>
          <div class="lib-tool-row">
            <label style="font-size:11px;color:var(--text-muted);">Base folder:</label>
            <input class="lib-tool-input" id="org-base" placeholder="Defaults to your watched music folder" />
          </div>
          <div class="lib-tool-preview" id="org-preview-list"><div style="padding:12px;">Loading preview…</div></div>
          <div id="org-summary" style="font-size:11px;color:var(--text-muted);"></div>
        </div>
        <div class="lib-tool-foot">
          <button class="lib-btn" data-close>Cancel</button>
          <button class="lib-btn" id="org-apply-btn" style="background:var(--accent-tint);border-color:var(--accent-border);">Move / Rename Files</button>
        </div>
      </div>
    `;
    const close = () => backdrop.remove();
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop || e.target.closest('[data-close]')) close(); });

    const patInput = backdrop.querySelector('#org-pattern');
    const baseInput = backdrop.querySelector('#org-base');
    const listEl = backdrop.querySelector('#org-preview-list');
    const sumEl = backdrop.querySelector('#org-summary');
    const applyBtn = backdrop.querySelector('#org-apply-btn');

    const runPreview = async () => {
      const pattern = patInput.value.trim() || '{artist}/{album}/{track} - {title}';
      localStorage.setItem('bch_lib_org_pattern', pattern);
      const res = await lib.previewOrganize({ paths, pattern, baseDir: baseInput.value.trim() });
      if (!res?.ok) { listEl.innerHTML = '<div style="padding:12px;">Could not generate preview.</div>'; return; }
      if (!baseInput.value && res.baseDir) baseInput.value = res.baseDir;
      const changed = res.items.filter((i) => i.changed && !i.conflict).length;
      const conflicts = res.items.filter((i) => i.conflict).length;
      sumEl.textContent = `${changed} file(s) to move/rename · ${res.items.length - changed - conflicts} already match · ${conflicts} conflict(s) skipped`;
      applyBtn.disabled = changed === 0;
      listEl.innerHTML = res.items.map((it) => `
        <div class="lib-org-item ${it.conflict ? 'conflict' : (!it.changed ? 'unchanged' : '')}">
          <div>${esc(it.from)}</div>
          <div>→ <b>${esc(it.to)}</b> ${it.conflict ? '(CONFLICT — skipped)' : (!it.changed ? '(unchanged)' : '')}</div>
        </div>
      `).join('');
    };

    backdrop.querySelector('#org-preview-btn').addEventListener('click', runPreview);
    applyBtn.addEventListener('click', async () => {
      applyBtn.disabled = true;
      applyBtn.textContent = 'Moving…';
      const res = await lib.organizeFiles({
        paths,
        pattern: patInput.value.trim(),
        baseDir: baseInput.value.trim()
      });
      if (res?.ok) {
        statusText = `Organized ${res.moved.length} file(s)${res.errors?.length ? ` (${res.errors.length} error(s))` : ''}`;
        renderStatus();
      }
      close();
    });

    document.body.appendChild(backdrop);
    runPreview();
  }

  function openMusicBrainzModal(paths) {
    if (!Array.isArray(paths) || !paths.length || !lib?.mbSearch) return;
    const byPath = new Map((snapshot.tracks || []).map((t) => [t.path, t]));
    const tracks = paths.map((p) => byPath.get(p)).filter(Boolean);
    const seed = tracks[0] || {};

    const backdrop = document.createElement('div');
    backdrop.className = 'lib-tool-backdrop';
    backdrop.innerHTML = `
      <div class="lib-tool-modal">
        <div class="lib-tool-head">
          <h3>🔎 MusicBrainz Auto-Tagger (${paths.length} track${paths.length > 1 ? 's' : ''})</h3>
          <button class="lib-btn" data-close>✕</button>
        </div>
        <div class="lib-tool-body">
          <div class="lib-tool-row">
            <select class="lib-tool-input" id="mb-mode" style="max-width:130px;">
              <option value="release">Releases (Album)</option>
              <option value="recording"${paths.length === 1 && !seed.album ? ' selected' : ''}>Recordings (Single)</option>
            </select>
            <input class="lib-tool-input" id="mb-artist" placeholder="Artist" value="${esc(seed.artist || '')}" />
            <input class="lib-tool-input" id="mb-album" placeholder="Album / Release" value="${esc(seed.album || '')}" />
            <input class="lib-tool-input" id="mb-title" placeholder="Track Title (optional)" value="${esc(seed.title || '')}" />
            <button class="lib-btn" id="mb-search-btn">Search</button>
          </div>
          <div class="lib-tool-row" style="font-size:11px;">
            <input class="lib-tool-input" id="mb-acoustid-key" type="password" placeholder="AcoustID API Key (free @ acoustid.org/new-application)" style="flex:1;" />
            <button class="lib-btn" id="mb-fp-btn" title="Fingerprint audio with Chromaprint (fpcalc) + AcoustID">🎵 Identify Audio (fpcalc)</button>
          </div>
          <div id="mb-status" style="font-size:11px;color:var(--text-muted);">Searching MusicBrainz…</div>
          <div class="lib-mb-list" id="mb-results"></div>
          <div id="mb-detail" hidden>
            <div class="lib-tool-row" style="font-size:12px;">
              <label><input type="checkbox" id="mb-apply-artist" checked /> Artist</label>
              <label><input type="checkbox" id="mb-apply-album" checked /> Album</label>
              <label><input type="checkbox" id="mb-apply-year" checked /> Year</label>
              <label><input type="checkbox" id="mb-apply-genre" checked /> Genre</label>
              <label><input type="checkbox" id="mb-apply-tracks" checked /> Match Track # &amp; Titles</label>
              <label><input type="checkbox" id="mb-apply-cover" checked /> Cover Art</label>
            </div>
            <div class="lib-tool-preview" id="mb-detail-preview" style="margin-top:6px;padding:8px;"></div>
          </div>
        </div>
        <div class="lib-tool-foot">
          <button class="lib-btn" data-close>Cancel</button>
          <button class="lib-btn" id="mb-apply-btn" disabled style="background:var(--accent-tint);border-color:var(--accent-border);">Apply Tags</button>
        </div>
      </div>
    `;
    const close = () => backdrop.remove();
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop || e.target.closest('[data-close]')) close(); });

    const modeIn = backdrop.querySelector('#mb-mode');
    const artistIn = backdrop.querySelector('#mb-artist');
    const albumIn = backdrop.querySelector('#mb-album');
    const titleIn = backdrop.querySelector('#mb-title');
    const statusEl = backdrop.querySelector('#mb-status');
    const resEl = backdrop.querySelector('#mb-results');
    const detailWrap = backdrop.querySelector('#mb-detail');
    const detailPre = backdrop.querySelector('#mb-detail-preview');
    const applyBtn = backdrop.querySelector('#mb-apply-btn');
    let selectedRelease = null;

    const normTitle = (s) => String(s || '').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

    const doSearch = async () => {
      selectedRelease = null;
      detailWrap.hidden = true;
      applyBtn.disabled = true;
      const mode = modeIn.value || 'release';
      statusEl.textContent = mode === 'recording' ? 'Searching MusicBrainz recordings…' : 'Searching MusicBrainz releases…';
      resEl.innerHTML = '';
      const res = await lib.mbSearch({
        mode,
        artist: artistIn.value.trim(),
        album: albumIn.value.trim(),
        title: titleIn.value.trim() || seed.title || '',
        trackCount: paths.length > 1 ? paths.length : 0,
        year: seed.year || ''
      });
      if (!res?.ok) {
        statusEl.textContent = res?.error || 'Search failed.';
        return;
      }

      if (mode === 'recording') {
        const recs = res.recordings || [];
        if (!recs.length) {
          statusEl.textContent = 'No matching recordings found. Try broadening Title or Artist.';
          return;
        }
        statusEl.textContent = `Found ${recs.length} recording(s) — click one to preview tags:`;
        resEl.innerHTML = recs.map((rec, idx) => `
          <div class="lib-mb-card" data-rec-idx="${idx}">
            <img class="lib-mb-thumb" src="${esc(rec.coverUrl || '')}" onerror="this.style.opacity='0.15'" />
            <div style="min-width:0;flex:1;">
              <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rec.title)}</div>
              <div style="font-size:11px;color:var(--text-muted);">${esc(rec.artist)} · ${esc(rec.album || 'Single')} · ${esc(rec.year || '—')}</div>
            </div>
          </div>
        `).join('');
        resEl.querySelectorAll('.lib-mb-card').forEach((card) => {
          card.addEventListener('click', () => {
            resEl.querySelectorAll('.lib-mb-card').forEach((c) => c.classList.remove('active'));
            card.classList.add('active');
            const rec = recs[Number(card.dataset.recIdx)];
            selectedRelease = {
              id: rec.releaseId || '',
              releaseGroupId: rec.releaseGroupId || '',
              album: rec.album || '',
              artist: rec.artist || '',
              year: rec.year || '',
              genre: rec.genre || '',
              tracks: [{ number: 1, title: rec.title, lengthMs: rec.lengthMs || 0 }]
            };
            detailWrap.hidden = false;
            applyBtn.disabled = false;
            statusEl.textContent = `Selected Recording: ${rec.artist} — ${rec.title}`;
            detailPre.innerHTML = `
              <div><b>Title:</b> ${esc(rec.title)} | <b>Artist:</b> ${esc(rec.artist)}</div>
              <div><b>Album:</b> ${esc(rec.album || '—')} | <b>Year:</b> ${esc(rec.year || '—')} | <b>Genre:</b> ${esc(rec.genre || '—')}</div>
            `;
          });
        });
        return;
      }

      if (!res.releases?.length) {
        statusEl.textContent = 'No matching releases found. Try broadening Artist or Album.';
        return;
      }
      statusEl.textContent = `Found ${res.releases.length} release(s) — click one to preview tags:`;
      resEl.innerHTML = res.releases.map((r) => `
        <div class="lib-mb-card" data-rid="${esc(r.id)}">
          <img class="lib-mb-thumb" src="${esc(r.coverUrl)}" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;}else{this.style.opacity='0.15';}" data-fb="${esc(r.fallbackCoverUrl || '')}" />
          <div style="min-width:0;flex:1;">
            <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(r.title)}</div>
            <div style="font-size:11px;color:var(--text-muted);">${esc(r.artist)} · ${esc(r.year || '—')} · ${r.trackCount || '?'} tracks ${r.country ? `(${esc(r.country)})` : ''} ${r.format ? `· ${esc(r.format)}` : ''}</div>
          </div>
        </div>
      `).join('');

      resEl.querySelectorAll('.lib-mb-card').forEach((card) => {
        card.addEventListener('click', async () => {
          resEl.querySelectorAll('.lib-mb-card').forEach((c) => c.classList.remove('active'));
          card.classList.add('active');
          statusEl.textContent = 'Fetching release tracklist & genres…';
          const det = await lib.mbReleaseDetails(card.dataset.rid);
          if (!det?.ok) { statusEl.textContent = det?.error || 'Could not load release details.'; return; }
          selectedRelease = det.release;
          detailWrap.hidden = false;
          applyBtn.disabled = false;
          statusEl.textContent = `Selected: ${selectedRelease.artist} — ${selectedRelease.album} (${selectedRelease.year || '—'})`;
          const yrLabel = (selectedRelease.originalYear && selectedRelease.pressingYear && selectedRelease.originalYear !== selectedRelease.pressingYear)
            ? `${esc(selectedRelease.originalYear)} (pressing: ${esc(selectedRelease.pressingYear)})`
            : esc(selectedRelease.year || '—');
          detailPre.innerHTML = `
            <div><b>Artist:</b> ${esc(selectedRelease.artist)} | <b>Album:</b> ${esc(selectedRelease.album)}</div>
            <div><b>Year:</b> ${yrLabel} | <b>Genre:</b> ${esc(selectedRelease.genre || '—')}${selectedRelease.label ? ` | <b>Label:</b> ${esc(selectedRelease.label)}` : ''}</div>
            <div style="margin-top:6px;"><b>Tracks (${selectedRelease.tracks.length}):</b></div>
            ${selectedRelease.tracks.slice(0, 30).map((tr) => `<div>${String(tr.number).padStart(2, '0')}. ${esc(tr.title)}</div>`).join('')}
          `;
        });
      });
    };

    const ACOUSTID_STORAGE_KEY = 'omnideck:acoustid:key:v1';
    const acoustKeyIn = backdrop.querySelector('#mb-acoustid-key');
    const fpBtn = backdrop.querySelector('#mb-fp-btn');
    try { acoustKeyIn.value = window.localStorage?.getItem(ACOUSTID_STORAGE_KEY) || ''; } catch { /* ignore */ }
    acoustKeyIn.addEventListener('input', () => {
      try { window.localStorage?.setItem(ACOUSTID_STORAGE_KEY, acoustKeyIn.value.trim()); } catch { /* ignore */ }
    });

    const loadReleaseById = async (releaseId) => {
      if (!releaseId) return;
      statusEl.textContent = 'Fetching full release tracklist & genres…';
      const det = await lib.mbReleaseDetails(releaseId);
      if (!det?.ok) { statusEl.textContent = det?.error || 'Could not load release details.'; return; }
      selectedRelease = det.release;
      detailWrap.hidden = false;
      applyBtn.disabled = false;
      statusEl.textContent = `Loaded Album: ${selectedRelease.artist} — ${selectedRelease.album} (${selectedRelease.year || '—'})`;
      detailPre.innerHTML = `
        <div><b>Artist:</b> ${esc(selectedRelease.artist)} | <b>Album:</b> ${esc(selectedRelease.album)}</div>
        <div><b>Year:</b> ${esc(selectedRelease.year || '—')} | <b>Genre:</b> ${esc(selectedRelease.genre || '—')}${selectedRelease.label ? ` | <b>Label:</b> ${esc(selectedRelease.label)}` : ''}</div>
        <div style="margin-top:6px;"><b>Tracks (${selectedRelease.tracks.length}):</b></div>
        ${selectedRelease.tracks.slice(0, 30).map((tr) => `<div>${String(tr.number).padStart(2, '0')}. ${esc(tr.title)}</div>`).join('')}
      `;
    };

    const doFingerprint = async () => {
      if (!lib.mbFingerprint) { statusEl.textContent = 'Fingerprint bridge unavailable.'; return; }
      selectedRelease = null;
      detailWrap.hidden = true;
      applyBtn.disabled = true;
      fpBtn.disabled = true;
      const useAlbumConsensus = paths.length > 1;
      statusEl.textContent = useAlbumConsensus
        ? `Fingerprinting up to ${Math.min(4, paths.length)} of ${paths.length} tracks for AcoustID album consensus…`
        : 'Fingerprinting audio with fpcalc & querying AcoustID…';
      resEl.innerHTML = '';
      try {
        const fpPayload = useAlbumConsensus
          ? { filePaths: paths, apiKey: acoustKeyIn.value.trim() }
          : { filePath: paths[0], apiKey: acoustKeyIn.value.trim() };
        const res = await lib.mbFingerprint(fpPayload);
        if (!res?.ok) {
          statusEl.textContent = res?.error || 'Audio fingerprint lookup failed.';
          return;
        }
        if (res.mode === 'fingerprint-album' && Array.isArray(res.releases) && res.releases.length) {
          statusEl.textContent = `AcoustID consensus (${res.sampledTracks}/${res.totalTracks} tracks sampled) — click a release to load full tracklist:`;
          resEl.innerHTML = res.releases.map((r) => `
            <div class="lib-mb-card" data-rid="${esc(r.id)}">
              <img class="lib-mb-thumb" src="${esc(r.coverUrl)}" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;}else{this.style.opacity='0.15';}" data-fb="${esc(r.fallbackCoverUrl || '')}" />
              <div style="min-width:0;flex:1;">
                <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(r.title)} <span style="font-size:10px;opacity:0.8;">(${r.matchedTracks}/${r.sampledTracks} tracks · ${r.score}%)</span></div>
                <div style="font-size:11px;color:var(--text-muted);">${esc(r.artist || 'Unknown')} · ${esc(r.year || '—')}${r.trackCount ? ` · ${r.trackCount} tracks` : ''}</div>
              </div>
            </div>
          `).join('');
          resEl.querySelectorAll('.lib-mb-card').forEach((card) => {
            card.addEventListener('click', () => {
              resEl.querySelectorAll('.lib-mb-card').forEach((c) => c.classList.remove('active'));
              card.classList.add('active');
              loadReleaseById(card.dataset.rid);
            });
          });
          return;
        }
        const recs = res.recordings || [];
        if (!recs.length) {
          statusEl.textContent = 'No AcoustID fingerprint matches found for this audio file.';
          return;
        }
        statusEl.textContent = `AcoustID found ${recs.length} match(es) — click one to preview:`;
        resEl.innerHTML = recs.map((rec, idx) => `
          <div class="lib-mb-card" data-fp-idx="${idx}">
            <img class="lib-mb-thumb" src="${esc(rec.coverUrl || '')}" onerror="this.style.opacity='0.15'" />
            <div style="min-width:0;flex:1;">
              <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rec.title)} <span style="font-size:10px;opacity:0.75;">(${rec.score}% match)</span></div>
              <div style="font-size:11px;color:var(--text-muted);">${esc(rec.artist || 'Unknown')} · ${esc(rec.album || 'Single')} · ${esc(rec.year || '—')}</div>
            </div>
          </div>
        `).join('');

        resEl.querySelectorAll('.lib-mb-card').forEach((card) => {
          card.addEventListener('click', () => {
            resEl.querySelectorAll('.lib-mb-card').forEach((c) => c.classList.remove('active'));
            card.classList.add('active');
            const rec = recs[Number(card.dataset.fpIdx)];
            selectedRelease = {
              id: rec.releaseId || '',
              releaseGroupId: rec.releaseGroupId || '',
              album: rec.album || '',
              artist: rec.artist || '',
              year: rec.year || '',
              genre: rec.genre || '',
              tracks: [{ number: 1, title: rec.title, lengthMs: rec.lengthMs || 0 }]
            };
            detailWrap.hidden = false;
            applyBtn.disabled = false;
            statusEl.textContent = `Fingerprint Match (${rec.score}%): ${rec.artist} — ${rec.title}`;
            detailPre.innerHTML = `
              <div><b>Title:</b> ${esc(rec.title)} | <b>Artist:</b> ${esc(rec.artist || '—')}</div>
              <div><b>Album:</b> ${esc(rec.album || '—')} | <b>Year:</b> ${esc(rec.year || '—')}</div>
              ${rec.releaseId ? '<div style="margin-top:6px;"><button class="lib-btn" id="mb-load-full-album">Load Full Album Tracklist</button></div>' : ''}
            `;
            const loadBtn = detailPre.querySelector('#mb-load-full-album');
            if (loadBtn) loadBtn.addEventListener('click', () => loadReleaseById(rec.releaseId));
          });
        });
      } finally {
        fpBtn.disabled = false;
      }
    };

    fpBtn.addEventListener('click', doFingerprint);
    modeIn.addEventListener('change', doSearch);
    backdrop.querySelector('#mb-search-btn').addEventListener('click', doSearch);
    applyBtn.addEventListener('click', async () => {
      if (!selectedRelease) return;
      applyBtn.disabled = true;
      applyBtn.textContent = 'Applying…';
      let coverPath = '';
      if (backdrop.querySelector('#mb-apply-cover').checked && lib.mbDownloadCover && (selectedRelease.id || selectedRelease.releaseGroupId)) {
        statusEl.textContent = 'Downloading cover art (Cover Art Archive → Deezer → iTunes → TheAudioDB)…';
        const cRes = await lib.mbDownloadCover({
          releaseId: selectedRelease.id || '',
          releaseGroupId: selectedRelease.releaseGroupId || '',
          artist: selectedRelease.artist || '',
          album: selectedRelease.album || selectedRelease.title || ''
        });
        if (cRes?.ok && cRes.filePath) {
          coverPath = cRes.filePath;
          const srcLabels = {
            release: 'Cover Art Archive (Release)',
            'release-group': 'Cover Art Archive (Release Group)',
            deezer: 'Deezer fallback',
            itunes: 'iTunes fallback',
            theaudiodb: 'TheAudioDB fallback'
          };
          const srcLabel = srcLabels[cRes.source] || cRes.source || 'online source';
          statusEl.textContent = `Cover fetched via ${srcLabel} — applying tags…`;
        } else {
          statusEl.textContent = 'No cover art found across Cover Art Archive, Deezer, iTunes, or TheAudioDB — applying tags…';
        }
      }
      const basePatch = {};
      if (backdrop.querySelector('#mb-apply-artist').checked && selectedRelease.artist) {
        basePatch.artist = selectedRelease.artist;
        basePatch.albumArtist = selectedRelease.artist;
      }
      if (backdrop.querySelector('#mb-apply-album').checked && selectedRelease.album) basePatch.album = selectedRelease.album;
      if (backdrop.querySelector('#mb-apply-year').checked && selectedRelease.year) basePatch.year = selectedRelease.year;
      if (backdrop.querySelector('#mb-apply-genre').checked && selectedRelease.genre) basePatch.genre = selectedRelease.genre;
      if (selectedRelease.label) basePatch.label = selectedRelease.label;
      if (selectedRelease.id) basePatch.musicBrainzReleaseId = selectedRelease.id;
      if (selectedRelease.releaseGroupId) basePatch.musicBrainzReleaseGroupId = selectedRelease.releaseGroupId;
      if (coverPath) basePatch.coverPath = coverPath;

      const matchTracks = backdrop.querySelector('#mb-apply-tracks').checked && selectedRelease.tracks.length > 0;
      if (matchTracks) {
        const usedIdx = new Set();
        const pickTrack = (localTr, idx) => {
          const nl = normTitle(localTr?.title);
          let found = nl ? selectedRelease.tracks.findIndex((m, k) => !usedIdx.has(k) && normTitle(m.title) === nl) : -1;
          if (found === -1) {
            const tn = parseInt(String(localTr?.trackNo ?? ''), 10);
            if (Number.isFinite(tn) && tn > 0) {
              found = selectedRelease.tracks.findIndex((m, k) => !usedIdx.has(k) && Number(m.number) === tn);
            }
          }
          if (found === -1 && Number(localTr?.duration) > 5) {
            let bestDiff = 4.1;
            for (let k = 0; k < selectedRelease.tracks.length; k++) {
              if (usedIdx.has(k)) continue;
              const mbSec = Number(selectedRelease.tracks[k].lengthMs || 0) / 1000;
              if (mbSec > 0 && Math.abs(mbSec - localTr.duration) < bestDiff) {
                bestDiff = Math.abs(mbSec - localTr.duration);
                found = k;
              }
            }
          }
          if (found === -1 && idx < selectedRelease.tracks.length && !usedIdx.has(idx)) found = idx;
          if (found !== -1) { usedIdx.add(found); return selectedRelease.tracks[found]; }
          return null;
        };
        for (let i = 0; i < paths.length; i++) {
          const p = paths[i];
          const localTr = byPath.get(p);
          const mbTr = pickTrack(localTr, i);
          const payload = { filePath: p, ...basePatch };
          if (mbTr) {
            payload.title = mbTr.title;
            payload.trackNo = String(mbTr.number);
            payload.trackNumber = String(mbTr.number);
            if (mbTr.discNumber) payload.discNumber = String(mbTr.discNumber);
            if (mbTr.recordingId) payload.musicBrainzTrackId = mbTr.recordingId;
          }
          await lib.writeTags(payload);
        }
      } else {
        await lib.writeTagsBatch({ filePaths: paths, ...basePatch });
      }
      statusText = `Auto-tagged ${paths.length} track(s) from MusicBrainz`;
      renderStatus();
      close();
    });

    document.body.appendChild(backdrop);
    doSearch();
  }

  function buildShell() {
    panel.innerHTML = `
      <div class="lib-resize-handle" id="lib-resize-handle" title="Drag to resize Library panel"></div>
      <div class="lib-topbar">
        <input class="lib-search" id="lib-search" type="search" placeholder="Search... (try: unplayed, lossless, year:1995-2005, dur:>10m, rg:missing, -metal)" title="Smart Search: diacritic-insensitive | Operators: unplayed, played, lossless, year:1995-2005, format:flac, dur:>10m, plays:>5, rg:missing, genre:missing, artist:, album:, title:, -exclude" />
        <button class="lib-btn" id="lib-add-folder" title="Add a music folder to the Media Library">+ Add Folder</button>
        <button class="lib-btn" id="lib-rescan-btn" title="Rescan watched music folders">↻ Rescan</button>
        <button class="lib-btn" id="lib-view-btn" title="Customize visible columns and row density">☷ View</button>
        <button class="lib-btn" id="lib-open-prefs" title="Manage watched folders, rescan, and library settings (Ctrl+P)">⚙ Settings</button>
        <span class="lib-status" id="lib-status"></span>
      </div>
      <div id="lib-env-banner" hidden style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;margin:0 8px 6px;border-radius:6px;font-size:11px;line-height:1.35;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.45);color:var(--text-primary,#f3f4f6);"></div>
      <div class="lib-smartbar" id="lib-smartbar"></div>
      <div class="lib-panes" id="lib-panes">
        <div class="lib-pane">
          <div class="lib-pane-head"><span>Artists</span><span id="lib-artist-cnt"></span></div>
          <div class="lib-list" id="lib-artists"></div>
        </div>
        <div class="lib-pane">
          <div class="lib-pane-head"><span>Albums</span><span id="lib-album-cnt"></span></div>
          <div class="lib-list" id="lib-albums"></div>
        </div>
        <div class="lib-pane">
          <div class="lib-pane-head"><span id="lib-tracks-head">Tracks</span><span class="dim">Right-click for options · Ctrl/Shift-click to multi-select</span></div>
          <div class="lib-track-head-wrap" id="lib-track-head-wrap">
            <div class="lib-track-row lib-track-head" id="lib-track-head">
              <span class="lib-sort-col" data-sort="title" data-col="title">Title</span>
              <span class="lib-sort-col" data-sort="artist" data-col="artist">Artist</span>
              <span class="lib-sort-col" data-sort="genre" data-col="genre">Genre</span>
              <span class="lib-sort-col" data-sort="year" data-col="year">Year</span>
              <span class="lib-sort-col" data-sort="bitrate" data-col="bitrate">kbps</span>
              <span class="lib-sort-col" data-sort="duration" data-col="duration">Time</span>
              <span class="lib-sort-col" data-sort="codec" data-col="codec">Fmt</span>
              <span class="lib-sort-col" data-sort="plays" data-col="plays">Plays</span>
              <span class="lib-sort-col" data-sort="rg" data-col="rg">RG dB</span>
              <span data-col="dr" data-sort="drScore" title="Dynamic Range (TT-DR)">DR</span>
              <span data-col="bpm" data-sort="bpm" title="Tempo (BPM)">BPM</span>
              <span data-col="key" data-sort="musicalKey" title="Musical Key / Camelot">Key</span>
              <span data-col="spec" data-sort="spectralStatus" title="Spectral / Fake-FLAC Status">Spec</span>
              <span data-col="actions"></span>
            </div>
            <div class="lib-track-row lib-track-head" id="lib-track-head-alt" hidden></div>
          </div>
          <div class="lib-list" id="lib-tracks" tabindex="0"></div>
        </div>
      </div>
      <div class="lib-footer">
        <button class="lib-btn" id="lib-play-filtered">▶ Play Filtered</button>
        <button class="lib-btn" id="lib-next-filtered">⏭ Play Next</button>
        <button class="lib-btn" id="lib-enqueue-filtered">+ Enqueue</button>
        <button class="lib-btn" id="lib-batch-tags" hidden>🏷 Edit Selected (<span id="lib-sel-cnt">0</span>)</button>
        <button class="lib-btn" id="lib-export-m3u">Export M3U8</button>
        <button class="lib-btn" id="lib-stats-btn" title="Offline Listening & Library Stats">📊 Stats</button>
        <button class="lib-btn" id="lib-hygiene-btn" title="Scan library for missing genres, missing ReplayGain, and duplicate artists">🧹 Hygiene</button>
        <span class="lib-status" id="lib-counts"></span>
      </div>
    `;

    // Draggable top resize handle
    const handle = panel.querySelector('#lib-resize-handle');
    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startY = e.clientY;
      const startH = panel.getBoundingClientRect().height;
      let lastH = Math.round(startH);
      const onMove = (ev) => {
        const nextH = Math.max(160, Math.min(window.innerHeight * 0.72, startH + (startY - ev.clientY)));
        lastH = Math.round(nextH);
        panel.style.setProperty('--lib-height', `${lastH}px`);
        panel.style.height = `${lastH}px`;
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (bridge.saveDeckPrefs) bridge.saveDeckPrefs({ libraryHeight: lastH });
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    panel.querySelector('#lib-search').addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      if (bridge.saveDeckPrefs) bridge.saveDeckPrefs({ librarySearch: searchQuery });
      render();
    });

    panel.querySelector('#lib-add-folder')?.addEventListener('click', async () => {
      if (!lib?.addWatchFolder) return;
      statusText = 'Selecting folder...';
      renderStatus();
      const prevCount = (snapshot.watchDirs || []).length;
      snapshot = await lib.addWatchFolder();
      const sum = snapshot.lastScanSummary;
      if ((snapshot.watchDirs || []).length === prevCount && !snapshot.tracks.length) {
        statusText = 'No folder selected.';
      } else if (sum && sum.error) {
        statusText = `Scan error: ${sum.error}`;
      } else {
        statusText = `Indexed ${snapshot.tracks.length} track(s) from ${(snapshot.watchDirs || []).length} folder(s).`;
      }
      render();
    });

    panel.querySelector('#lib-rescan-btn')?.addEventListener('click', async () => {
      if (!lib?.rescan) return;
      statusText = 'Rescanning watched folders...';
      renderStatus();
      snapshot = await lib.rescan();
      const sum = snapshot.lastScanSummary;
      statusText = sum?.error
        ? `Scan error: ${sum.error}`
        : `Rescan complete: ${snapshot.tracks.length} track(s) indexed.`;
      render();
    });

    panel.querySelector('#lib-open-prefs').addEventListener('click', () => { if (window.openDeckPreferences) window.openDeckPreferences('library'); });

    panel.querySelector('#lib-play-filtered').addEventListener('click', () => {
      const paths = getTargetPaths();
      if (paths.length) sendToDeck(paths, 'play');
    });

    panel.querySelector('#lib-next-filtered').addEventListener('click', () => {
      const paths = getTargetPaths();
      if (paths.length) sendToDeck(paths, 'next');
    });

    panel.querySelector('#lib-enqueue-filtered').addEventListener('click', () => {
      const paths = getTargetPaths();
      if (paths.length) sendToDeck(paths, 'queue');
    });

    panel.querySelector('#lib-hygiene-btn')?.addEventListener('click', () => {
      let cfg = { hygieneCheckGenre: true, hygieneCheckRg: true, hygieneCheckDupArtists: true };
      try { Object.assign(cfg, JSON.parse(localStorage.getItem('bch_batch3_prefs_v1') || '{}')); } catch {}
      const tracks = snapshot.tracks || [];
      const missingGenre = cfg.hygieneCheckGenre !== false ? tracks.filter((t) => !String(t.genre || '').trim()) : [];
      const missingRg = cfg.hygieneCheckRg !== false ? tracks.filter((t) => t.rgTrackGain == null && t.replayGainTrack == null && t.replayGain == null) : [];

      const dupGroups = [];
      if (cfg.hygieneCheckDupArtists !== false) {
        const normMap = new Map();
        for (const t of tracks) {
          const raw = String(t.artist || '').trim();
          if (!raw) continue;
          const key = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
          if (!key) continue;
          let set = normMap.get(key);
          if (!set) { set = new Set(); normMap.set(key, set); }
          set.add(raw);
        }
        for (const set of normMap.values()) {
          if (set.size > 1) dupGroups.push([...set]);
        }
      }

      const backdrop = document.createElement('div');
      backdrop.className = 'lib-modal-backdrop';
      const applyFilter = (q) => {
        const inp = panel.querySelector('#lib-search');
        if (inp) { inp.value = q; inp.dispatchEvent(new Event('input', { bubbles: true })); }
        backdrop.remove();
      };
      backdrop.innerHTML = `
        <div class="lib-modal" style="max-width:540px;">
          <h3>🧹 Library Hygiene Advisor</h3>
          <div style="display:flex;flex-direction:column;gap:10px;margin:10px 0;">
            <div class="prefs-row" style="justify-content:space-between;">
              <span>Tracks missing Genre tags: <b>${missingGenre.length}</b></span>
              <button class="lib-btn" id="hyg-go-genre" ${missingGenre.length ? '' : 'disabled'}>Filter in Library</button>
            </div>
            <div class="prefs-row" style="justify-content:space-between;">
              <span>Tracks missing ReplayGain: <b>${missingRg.length}</b></span>
              <button class="lib-btn" id="hyg-go-rg" ${missingRg.length ? '' : 'disabled'}>Filter in Library</button>
            </div>
            <div>
              <div style="margin-bottom:6px;">Near-duplicate artist names: <b>${dupGroups.length}</b> cluster(s)</div>
              <div style="max-height:160px;overflow:auto;font-size:12px;opacity:0.9;display:flex;flex-direction:column;gap:4px;">
                ${dupGroups.length ? dupGroups.slice(0, 25).map((g) => `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;"><span>${g.join('  ↔  ')}</span><button class="lib-btn" data-dup-art="${g[0].replace(/"/g, '&quot;')}">Show</button></div>`).join('') : '<span class="dim">No duplicate artist clusters detected.</span>'}
              </div>
            </div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
            <button class="lib-btn" id="hyg-close">Close</button>
          </div>
        </div>
      `;
      backdrop.querySelector('#hyg-close').addEventListener('click', () => backdrop.remove());
      backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
      backdrop.querySelector('#hyg-go-genre')?.addEventListener('click', () => applyFilter('genre:missing'));
      backdrop.querySelector('#hyg-go-rg')?.addEventListener('click', () => applyFilter('rg:missing'));
      backdrop.querySelectorAll('[data-dup-art]').forEach((btn) => {
        btn.addEventListener('click', () => applyFilter(`artist:"${btn.dataset.dupArt.replace(/^the\s+/i, '')}"`));
      });
      document.body.appendChild(backdrop);
    });
    panel.querySelector('#lib-stats-btn')?.addEventListener('click', () => openStatsModal());
    panel.querySelector('#lib-batch-tags').addEventListener('click', () => {
      const paths = [...selectedPaths];
      if (paths.length === 1) openTagEditor(paths[0]);
      else if (paths.length > 1) openBatchTagEditor(paths, `${paths.length} selected tracks`);
    });

    panel.querySelector('#lib-export-m3u').addEventListener('click', async () => {
      const paths = getTargetPaths();
      if (!paths.length) return;
      const resolved = await lib.resolveTracks(paths);
      if (resolved.length && bridge.exportM3u) {
        await bridge.exportM3u(resolved, `library-${smartView.replace(/[^a-z0-9_-]/gi, '')}.m3u8`);
      }
    });
  }

  function getTargetPaths() {
    if (selectedPaths.size > 0) return [...selectedPaths];
    return getFilteredTracks().map((t) => t.path);
  }

  async function sendToDeck(filePaths, mode) {
    const resolved = await lib.resolveTracks(filePaths);
    if (!resolved.length) return;
    dispatchResolvedTracks(resolved, mode);
  }

  function dispatchResolvedTracks(resolved, mode) {
    const hooks = window.__deckLibHooks;
    if (!hooks) return;
    if (mode === 'play' && typeof hooks.playNow === 'function') hooks.playNow(resolved);
    else if (mode === 'next' && typeof hooks.playNext === 'function') hooks.playNext(resolved);
    else if (typeof hooks.appendTracks === 'function') hooks.appendTracks(resolved, mode === 'play');
  }

  function isVideoTrackRecord(t) {
    if (!t) return false;
    if (t.mediaType === 'video' || t.isVideo) return true;
    return /\.(?:mp4|m4v|mkv|webm|mov|avi|ogv|ts)$/i.test(String(t.path || t.localPath || ''));
  }

  function renderSmartBar() {
    const bar = panel.querySelector('#lib-smartbar');
    const videoCount = (snapshot.tracks || []).filter(isVideoTrackRecord).length;
    const streamCount = Array.isArray(snapshot.savedStreams) ? snapshot.savedStreams.length : 0;
    const continueCount = Array.isArray(snapshot.continueItems) ? snapshot.continueItems.length : 0;
    const builtIn = [
      ['all', 'All Tracks'],
      ['videos', `Videos (${videoCount})`],
      ['streams', `Streams (${streamCount})`],
      ['continue', `Continue (${continueCount})`],
      ['recent', 'Recently Added'],
      ['most', 'Most Played'],
      ['played', 'Recently Played'],
      ['never', 'Never Played'], ['forgotten', 'Forgotten'],
      ['duplicates', 'Duplicates'],
      ['playlists', `M3U Playlists (${(snapshot.playlists || []).length})`]
    ];
    const custom = (snapshot.smartPlaylists || []).map((sp) => `
      <button class="lib-tab ${smartView === 'sp:' + sp.id ? 'active' : ''}" data-view="sp:${esc(sp.id)}">
        <span>★ ${esc(sp.name)}</span>
        <span class="sp-del" data-del-sp="${esc(sp.id)}" title="Delete smart playlist">×</span>
      </button>
    `).join('');

    bar.innerHTML =
      builtIn.map(([v, label]) =>
        `<button class="lib-tab ${smartView === v ? 'active' : ''}" data-view="${v}">${label}</button>`
      ).join('') +
      custom +
      `<button class="lib-btn" id="lib-new-smart">+ Smart</button>`;

    bar.querySelectorAll('.lib-tab').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        const del = e.target.closest('.sp-del');
        if (del) {
          e.stopPropagation();
          const id = del.dataset.delSp;
          if (smartView === 'sp:' + id) smartView = 'all';
          snapshot = await lib.deleteSmartPlaylist(id);
          render();
          return;
        }
        smartView = btn.dataset.view;
        if (bridge.saveDeckPrefs) bridge.saveDeckPrefs({ libraryView: smartView });
        selectedPaths.clear();
        if (smartView === 'duplicates') {
          statusText = 'Checking duplicates...';
          renderStatus();
          duplicateGroups = await lib.findDuplicates();
          statusText = `${duplicateGroups.length} duplicate group(s)`;
        } else {
          statusText = '';
        }
        render();
      });
    });

    bar.querySelector('#lib-new-smart').addEventListener('click', openSmartPlaylistModal);
  }

  function openSmartPlaylistModal() {
    const backdrop = document.createElement('div');
    backdrop.className = 'lib-modal-backdrop';
    backdrop.innerHTML = `
      <div class="lib-modal">
        <div class="lib-modal-head">
          <span>New Smart Playlist Rule</span>
          <button class="lib-btn" id="sp-close">✕</button>
        </div>
        <div class="lib-fields">
          <div class="lib-field full"><label>Name</label><input id="sp-name" placeholder="e.g. Doom Metal FLAC" /></div>
          <div class="lib-field full"><label>Text / Artist / Album Match</label><input id="sp-query" placeholder="Optional keyword" /></div>
          <div class="lib-field"><label>Genre Contains</label><input id="sp-genre" placeholder="e.g. Metal" /></div>
          <div class="lib-field"><label>Codecs (comma-sep)</label><input id="sp-codecs" placeholder="e.g. FLAC, WAV" /></div>
          <div class="lib-field"><label>Min Plays</label><input id="sp-plays" type="number" min="0" value="0" /></div>
          <div class="lib-field"><label>Added Within (days, 0=any)</label><input id="sp-days" type="number" min="0" value="0" /></div>
        </div>
        <div class="lib-modal-foot">
          <button class="lib-btn" id="sp-cancel">Cancel</button>
          <button class="lib-tab active" id="sp-save">Save Rule</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    const close = () => backdrop.remove();
    backdrop.querySelector('#sp-close').addEventListener('click', close);
    backdrop.querySelector('#sp-cancel').addEventListener('click', close);
    backdrop.querySelector('#sp-save').addEventListener('click', async () => {
      const name = backdrop.querySelector('#sp-name').value.trim();
      if (!name) return alert('Please enter a name.');
      const codecs = backdrop.querySelector('#sp-codecs').value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
      snapshot = await lib.saveSmartPlaylist({
        name,
        query: backdrop.querySelector('#sp-query').value.trim(),
        genre: backdrop.querySelector('#sp-genre').value.trim(),
        codecs,
        minPlays: Number(backdrop.querySelector('#sp-plays').value) || 0,
        maxAgeDays: Number(backdrop.querySelector('#sp-days').value) || 0
      });
      close();
      render();
    });
  }

  function getBaseTracks() {
    let list = snapshot.tracks.slice();
    if (smartView === 'videos') {
      list = list.filter(isVideoTrackRecord);
    } else if (smartView === 'recent') {
      list.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    } else if (smartView === 'most') {
      list = list.filter((t) => (t.playCount || 0) > 0).sort((a, b) => (b.playCount || 0) - (a.playCount || 0));
    } else if (smartView === 'played') {
      list = list.filter((t) => (t.lastPlayedAt || 0) > 0).sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0));
    } else if (smartView === 'never') {
      list = list.filter((t) => !(t.playCount > 0));
    } else if (smartView === 'forgotten') {
      let minPlays = 3;
      let minDays = 60;
      try {
        const b3 = JSON.parse(localStorage.getItem('bch_batch3_prefs_v1') || '{}');
        if (b3.forgottenMinPlays) minPlays = Number(b3.forgottenMinPlays);
        if (b3.forgottenMinDays) minDays = Number(b3.forgottenMinDays);
      } catch {}
      const cutoff = Date.now() - minDays * 86400000;
      list = list
        .filter((t) => (t.playCount || 0) >= minPlays && (t.lastPlayedAt || 0) > 0 && t.lastPlayedAt < cutoff)
        .sort((a, b) => (a.lastPlayedAt || 0) - (b.lastPlayedAt || 0));
    } else if (smartView.startsWith('sp:')) {
      const id = smartView.slice(3);
      const rule = (snapshot.smartPlaylists || []).find((x) => x.id === id);
      if (rule) {
        const now = Date.now();
        list = list.filter((t) => {
          if (rule.codecs && rule.codecs.length && !rule.codecs.includes(String(t.codec || '').toUpperCase())) return false;
          if (rule.genre && !String(t.genre || '').toLowerCase().includes(rule.genre.toLowerCase())) return false;
          if (rule.minPlays > 0 && (t.playCount || 0) < rule.minPlays) return false;
          if (rule.maxAgeDays > 0 && (!t.addedAt || (now - t.addedAt) > rule.maxAgeDays * 86400000)) return false;
          if (rule.query && !`${t.title} ${t.artist} ${t.album} ${t.genre}`.toLowerCase().includes(rule.query.toLowerCase())) return false;
          return true;
        });
      }
    }
    if (searchQuery) {
      const fold = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const parseDurationSec = (val) => {
        const m = String(val || '').match(/^(\d+(?:\.\d+)?)([smh]?)$/i);
        if (!m) return NaN;
        const n = parseFloat(m[1]);
        const u = (m[2] || 's').toLowerCase();
        return u === 'h' ? n * 3600 : (u === 'm' ? n * 60 : n);
      };
      const matchRange = (num, expr, unitParser = parseFloat) => {
        if (!Number.isFinite(num)) return false;
        const range = expr.match(/^([\d.]+[smh]?)-([\d.]+[smh]?)$/i);
        if (range) {
          const lo = unitParser(range[1]);
          const hi = unitParser(range[2]);
          return Number.isFinite(lo) && Number.isFinite(hi) && num >= lo && num <= hi;
        }
        const cmp = expr.match(/^(>=|<=|>|<|=)?([\d.]+[smh]?)$/i);
        if (!cmp) return false;
        const op = cmp[1] || '=';
        const target = unitParser(cmp[2]);
        if (!Number.isFinite(target)) return false;
        if (op === '>') return num > target;
        if (op === '>=') return num >= target;
        if (op === '<') return num < target;
        if (op === '<=') return num <= target;
        return Math.abs(num - target) < 0.001;
      };

      // Tokenize respecting quoted phrases: e.g. "post metal" -artist:"aphex twin"
      const rawTokens = [];
      const tokRe = /(-?(?:[a-z]+:)?(?:"[^"]+"|\S+))/gi;
      let tm;
      while ((tm = tokRe.exec(searchQuery)) !== null) rawTokens.push(tm[1]);

      const clauses = rawTokens.map((raw) => {
        let neg = false;
        let tok = raw;
        if (tok.startsWith('-') && tok.length > 1) {
          neg = true;
          tok = tok.slice(1);
        }
        const colon = tok.indexOf(':');
        if (colon > 0) {
          const field = tok.slice(0, colon).toLowerCase();
          const val = fold(tok.slice(colon + 1).replace(/^"|"$/g, ''));
          return { neg, field, val };
        }
        return { neg, field: '', val: fold(tok.replace(/^"|"$/g, '')) };
      }).filter((c) => c.val);

      const LOSSLESS_CODECS = new Set(['flac', 'wav', 'alac', 'ape', 'wv', 'aiff', 'pcm']);

      list = list.filter((t) => {
        const hay = fold(`${t.title || ''} ${t.artist || ''} ${t.album || ''} ${t.genre || ''} ${t.codec || ''} ${t.year || ''}`);
        const plays = Number(t.playCount || 0);
        const year = parseInt(String(t.year || '').slice(0, 4), 10);
        const dur = Number(t.duration || 0);
        const codec = fold(t.codec || '');
        const hasRg = t.rgTrackGain !== undefined && t.rgTrackGain !== null && t.rgTrackGain !== ''
          || (t.replayGainTrack !== undefined && t.replayGainTrack !== null && t.replayGainTrack !== '')
          || (t.replayGain !== undefined && t.replayGain !== null && t.replayGain !== '');

        for (const c of clauses) {
          let ok = false;
          if (!c.field) {
            if (c.val === 'unplayed') ok = plays === 0;
            else if (c.val === 'played') ok = plays > 0;
            else if (c.val === 'lossless') ok = LOSSLESS_CODECS.has(codec);
            else ok = hay.includes(c.val);
          } else if (c.field === 'artist') {
            ok = fold(t.artist).includes(c.val);
          } else if (c.field === 'album') {
            ok = fold(t.album).includes(c.val);
          } else if (c.field === 'title') {
            ok = fold(t.title).includes(c.val);
          } else if (c.field === 'genre') {
            ok = (c.val === 'missing' || c.val === 'none') ? !String(t.genre || '').trim() : fold(t.genre).includes(c.val);
          } else if (c.field === 'format' || c.field === 'codec') {
            ok = codec.includes(c.val);
          } else if (c.field === 'year') {
            ok = matchRange(year, c.val, (s) => parseInt(s, 10));
          } else if (c.field === 'dur' || c.field === 'duration') {
            ok = matchRange(dur, c.val, parseDurationSec);
          } else if (c.field === 'plays') {
            ok = matchRange(plays, c.val, parseFloat);
          } else if (c.field === 'rg' || c.field === 'replaygain') {
            ok = (c.val === 'missing' || c.val === 'none' || c.val === 'no') ? !hasRg : hasRg;
          } else {
            ok = hay.includes(`${c.field}:${c.val}`);
          }
          if (c.neg ? ok : !ok) return false;
        }
        return true;
      });
    }
    return list;
  }

  let sortKey = localStorage.getItem('bc_lib_sort_key') || 'default';
  let sortDir = localStorage.getItem('bc_lib_sort_dir') || 'asc';

  function updateSortHeaders() {
    const head = panel.querySelector('#lib-track-head');
    if (!head) return;
    head.querySelectorAll('.lib-sort-col').forEach((el) => {
      const k = el.dataset.sort;
      const base = el.dataset.label || el.textContent.replace(/\s*[▲▼]$/, '');
      el.dataset.label = base;
      el.classList.toggle('active', sortKey === k);
      el.textContent = sortKey === k ? `${base} ${sortDir === 'asc' ? '▲' : '▼'}` : base;
    });
  }

  function getFilteredTracks() {
    let list = getBaseTracks();
    if (selectedArtist !== '__ALL__') list = list.filter((t) => t.artist === selectedArtist);
    if (selectedAlbum !== '__ALL__') list = list.filter((t) => t.album === selectedAlbum);

    if (sortKey !== 'default') {
      const dir = sortDir === 'desc' ? -1 : 1;
      list = list.slice().sort((a, b) => {
        let cmp = 0;
        if (sortKey === 'title') cmp = (a.title || '').localeCompare(b.title || '');
        else if (sortKey === 'artist') cmp = (a.artist || '').localeCompare(b.artist || '') || (a.album || '').localeCompare(b.album || '');
        else if (sortKey === 'duration') cmp = (Number(a.duration) || 0) - (Number(b.duration) || 0);
        else if (sortKey === 'codec') cmp = (a.codec || '').localeCompare(b.codec || '');
        else if (sortKey === 'plays') cmp = (Number(a.playCount) || 0) - (Number(b.playCount) || 0);
        return cmp * dir || (a.title || '').localeCompare(b.title || '');
      });
    } else if (smartView === 'all' || smartView.startsWith('sp:')) {
      list.sort((a, b) =>
        String(a.artist || 'Unknown Artist').localeCompare(String(b.artist || 'Unknown Artist')) ||
        String(a.album || 'Unknown Album').localeCompare(String(b.album || 'Unknown Album')) ||
        (parseInt(a.trackNo, 10) || 0) - (parseInt(b.trackNo, 10) || 0) ||
        String(a.title || '').localeCompare(String(b.title || ''))
      );
    }
    return list;
  }

  function renderStatus() {
    const el = panel.querySelector('#lib-status');
    if (el) el.textContent = statusText;
  }

  function updateSelectionUi() {
    const batchBtn = panel.querySelector('#lib-batch-tags');
    const selCnt = panel.querySelector('#lib-sel-cnt');
    if (batchBtn && selCnt) {
      batchBtn.hidden = selectedPaths.size === 0;
      selCnt.textContent = String(selectedPaths.size);
    }
    panel.querySelectorAll('.lib-track-row').forEach((row) => {
      row.classList.toggle('selected', selectedPaths.has(row.dataset.path));
    });
    const paths = [...selectedPaths];
    const activePath = paths.length ? paths[paths.length - 1] : null;
    const track = activePath && Array.isArray(snapshot?.tracks)
      ? snapshot.tracks.find((t) => t.path === activePath) || null
      : null;
    const detail = { path: activePath, paths, track };
    window.__omniDeckSelection = detail;
    window.dispatchEvent(new CustomEvent('omnideck:track-selected', { detail }));
  }

  const ALT_TRACK_HEADERS = {
    streams: {
      cls: 'lib-row-streams',
      cols: ['Title', 'Artist / Source', 'Source', 'Time', 'Type', 'Plays', '']
    },
    continue: {
      cls: 'lib-row-continue',
      cols: ['Title', 'Artist / Source', 'Source', 'Progress', '%', '']
    },
    playlists: {
      cls: 'lib-row-playlists',
      cols: ['Playlist', 'Folder', 'Type', 'Tracks', 'Fmt', '']
    },
    duplicates: {
      cls: 'lib-row-duplicates',
      cols: ['Title / File', 'Artist', 'Time', 'Fmt', 'Size', '']
    }
  };

  function setTrackHeaderMode(mode) {
    const mainHead = panel.querySelector('#lib-track-head');
    const altHead = panel.querySelector('#lib-track-head-alt');
    const headWrap = panel.querySelector('#lib-track-head-wrap');
    if (headWrap) headWrap.scrollLeft = 0;
    const spec = ALT_TRACK_HEADERS[mode];
    if (!spec) {
      if (mainHead) mainHead.hidden = false;
      if (altHead) { altHead.hidden = true; altHead.innerHTML = ''; }
      return;
    }
    if (mainHead) mainHead.hidden = true;
    if (altHead) {
      altHead.className = `lib-track-row lib-track-head ${spec.cls}`;
      altHead.innerHTML = spec.cols.map((lbl) => `<span>${esc(lbl)}</span>`).join('');
      altHead.hidden = false;
    }
  }

  function render() {
    renderEnvBanner();
    renderStatus();
    renderSmartBar();

    const artistsEl = panel.querySelector('#lib-artists');
    const albumsEl = panel.querySelector('#lib-albums');
    const tracksEl = panel.querySelector('#lib-tracks');
    const countsEl = panel.querySelector('#lib-counts');
    if (tracksEl && !tracksEl.__horizScrollWired) {
      tracksEl.__horizScrollWired = true;
      tracksEl.addEventListener('scroll', () => {
        const hw = panel.querySelector('#lib-track-head-wrap');
        if (hw && hw.scrollLeft !== tracksEl.scrollLeft) hw.scrollLeft = tracksEl.scrollLeft;
      }, { passive: true });
    }

    if (smartView === 'streams') {
      setTrackHeaderMode('streams');
      const allStreams = Array.isArray(snapshot.savedStreams) ? snapshot.savedStreams : [];
      const srcFilter = selectedArtist === '__ALL__' ? '' : selectedArtist.toLowerCase();
      const filtered = allStreams.filter((st) => {
        if (srcFilter && String(st.source || 'web').toLowerCase() !== srcFilter) return false;
        if (!searchQuery) return true;
        return `${st.title || ''} ${st.artist || ''} ${st.url || ''} ${(st.tags || []).join(' ')}`.toLowerCase().includes(searchQuery);
      });
      const sources = [...new Set(allStreams.map((s) => String(s.source || 'web').toLowerCase()))].sort();
      artistsEl.innerHTML = `<div class="lib-item ${selectedArtist === '__ALL__' ? 'active' : ''}" data-src="__ALL__">All Sources (${allStreams.length})</div>` +
        sources.map((src) => {
          const cnt = allStreams.filter((s) => String(s.source || 'web').toLowerCase() === src).length;
          return `<div class="lib-item ${selectedArtist.toLowerCase() === src ? 'active' : ''}" data-src="${esc(src)}">${esc(src.toUpperCase())} (${cnt})</div>`;
        }).join('');
      artistsEl.querySelectorAll('.lib-item[data-src]').forEach((el) => {
        el.addEventListener('click', () => { selectedArtist = el.dataset.src; render(); });
      });
      albumsEl.innerHTML = `<div class="lib-item active" id="lib-add-stream-btn" style="cursor:pointer;">+ Save Web / YT URL</div>`;
      albumsEl.querySelector('#lib-add-stream-btn')?.addEventListener('click', async () => {
        const rawUrl = prompt('Paste YouTube, Bandcamp, Vimeo, or Web video/audio URL to save:');
        if (!rawUrl || !rawUrl.trim()) return;
        const trimmed = rawUrl.trim();
        const title = prompt('Optional label/title (leave blank to use URL):', '') || trimmed;
        const res = await lib.saveStream?.({ url: trimmed, title: title.trim() || trimmed });
        if (res?.snapshot) { snapshot = res.snapshot; render(); }
      });
      tracksEl.innerHTML = filtered.length
        ? filtered.map((st) => `
            <div class="lib-track-row lib-row-streams" data-stream-id="${esc(st.id)}">
              <span class="ell" title="${esc(st.url)}">🌐 ${esc(st.title || st.url)}</span>
              <span class="ell dim">${esc(st.artist || st.source || 'Web')}</span>
              <span class="dim">${esc((st.source || 'WEB').toUpperCase())}</span>
              <span class="dim">${st.duration ? fmtTime(st.duration) : '—'}</span>
              <span class="dim">${esc((st.kind || 'video').toUpperCase())}</span>
              <span class="dim">${st.playCount || 0}</span>
              <span class="lib-row-actions">
                <button data-st-act="play" title="Play Video">▶</button>
                <button data-st-act="audio" title="Play Audio Only">♪</button>
                <button data-st-act="queue" title="Add to Queue">+</button>
                <button data-st-act="del" title="Remove Saved Stream">✕</button>
              </span>
            </div>
          `).join('')
        : `<div style="padding:14px;color:#9ca3af;">No saved streams yet. Click <b>☆ Save</b> in the Video Stage or <b>+ Save Web / YT URL</b> to bookmark videos, playlists &amp; Bandcamp releases.</div>`;
      tracksEl.querySelectorAll('.lib-track-row[data-stream-id]').forEach((row) => {
        const st = filtered.find((s) => s.id === row.dataset.streamId);
        if (!st) return;
        const playStream = (audioOnly = false, queueOnly = false) => {
          lib.recordStreamPlay?.(st.id);
          window.dispatchEvent(new CustomEvent('omnideck:send-web-url', {
            detail: { url: st.url, audioOnly, queueOnly, switchToVideoTab: !audioOnly && !queueOnly }
          }));
        };
        row.addEventListener('dblclick', () => playStream(st.kind === 'audio', false));
        row.querySelectorAll('button[data-st-act]').forEach((btn) => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const act = btn.dataset.stAct;
            if (act === 'play') playStream(false, false);
            else if (act === 'audio') playStream(true, false);
            else if (act === 'queue') playStream(st.kind === 'audio', true);
            else if (act === 'del') {
              const res = await lib.deleteSavedStream?.(st.id);
              if (res?.snapshot) { snapshot = res.snapshot; render(); }
            }
          });
        });
      });
      countsEl.textContent = `${filtered.length} saved stream(s)`;
      updateSelectionUi();
      return;
    }

    if (smartView === 'continue') {
      setTrackHeaderMode('continue');
      const allCont = Array.isArray(snapshot.continueItems) ? snapshot.continueItems : [];
      const filtered = allCont.filter((it) =>
        !searchQuery || `${it.title || ''} ${it.artist || ''} ${it.url || ''}`.toLowerCase().includes(searchQuery)
      );
      artistsEl.innerHTML = `<div class="lib-item active">In Progress (${allCont.length})</div>`;
      albumsEl.innerHTML = `<div class="lib-item active" id="lib-refresh-cont" style="cursor:pointer;">↻ Refresh</div>`;
      albumsEl.querySelector('#lib-refresh-cont')?.addEventListener('click', () => loadSnapshot());
      tracksEl.innerHTML = filtered.length
        ? filtered.map((it) => {
            const pct = it.durationSec > 0 ? Math.min(100, Math.round((it.positionSec / it.durationSec) * 100)) : 0;
            const posLabel = `${fmtTime(it.positionSec)}${it.durationSec > 0 ? ' / ' + fmtTime(it.durationSec) : ''}`;
            return `
              <div class="lib-track-row lib-row-continue" data-cont-key="${esc(it.mediaKey)}">
                <span class="ell" title="${esc(it.url || it.mediaKey)}">⏯ ${esc(it.title || it.mediaKey)}</span>
                <span class="ell dim">${esc(it.artist || it.source || '')}</span>
                <span class="dim">${esc((it.source || 'local').toUpperCase())}</span>
                <span class="dim mono">${esc(posLabel)}</span>
                <span class="dim">${pct > 0 ? pct + '%' : '—'}</span>
                <span class="lib-row-actions">
                  <button data-ct-act="resume" title="Resume playback">▶</button>
                  <button data-ct-act="clear" title="Remove from Continue">✕</button>
                </span>
              </div>`;
          }).join('')
        : `<div style="padding:14px;color:#9ca3af;">Nothing in progress yet. Videos and long tracks automatically save your position so you can resume anytime.</div>`;
      tracksEl.querySelectorAll('.lib-track-row[data-cont-key]').forEach((row) => {
        const it = filtered.find((x) => x.mediaKey === row.dataset.contKey);
        if (!it) return;
        const doResume = async () => {
          if (/^https?:\/\//i.test(it.url || '')) {
            window.dispatchEvent(new CustomEvent('omnideck:send-web-url', {
              detail: { url: it.url, startSec: it.positionSec, switchToVideoTab: it.source !== 'bandcamp' }
            }));
          } else if (it.url || it.mediaKey) {
            const resolved = await lib.resolveTracks?.([it.url || it.mediaKey]);
            if (resolved?.length) {
              resolved[0].resumeAtSec = it.positionSec;
              dispatchResolvedTracks(resolved, 'play');
            }
          }
        };
        row.addEventListener('dblclick', doResume);
        row.querySelectorAll('button[data-ct-act]').forEach((btn) => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            if (btn.dataset.ctAct === 'resume') await doResume();
            else {
              const res = await lib.clearProgress?.(it.mediaKey);
              if (res?.snapshot) { snapshot = res.snapshot; render(); }
            }
          });
        });
      });
      countsEl.textContent = `${filtered.length} item(s) in progress`;
      updateSelectionUi();
      return;
    }

    if (smartView === 'playlists') {
      setTrackHeaderMode('playlists');
      const pls = (snapshot.playlists || []).filter((pl) =>
        !searchQuery || pl.name.toLowerCase().includes(searchQuery) || pl.path.toLowerCase().includes(searchQuery)
      );
      artistsEl.innerHTML = `<div class="lib-item active">M3U / M3U8</div>`;
      albumsEl.innerHTML = `<div class="lib-item active">${pls.length} playlist(s)</div>`;
      tracksEl.innerHTML = pls.length
        ? pls.map((pl) => `
            <div class="lib-track-row lib-row-playlists" data-m3u="${esc(pl.path)}">
              <span class="ell" title="${esc(pl.path)}">🎵 ${esc(pl.name)}</span>
              <span class="ell dim">${esc(pl.path.split(/[/\\]/).slice(-2, -1)[0] || '')}</span>
              <span class="dim">Playlist</span>
              <span class="dim">${pl.trackCount} trk</span>
              <span class="dim">M3U</span>
              <span class="lib-row-actions">
                <button data-m3u-act="play" title="Play Playlist">▶</button>
                <button data-m3u-act="next" title="Play Next">⏭</button>
                <button data-m3u-act="queue" title="Add to Queue">+</button>
                <button data-m3u-act="reveal" title="Reveal in Folder">📂</button>
              </span>
            </div>
          `).join('')
        : `<div style="padding:14px;color:#9ca3af;">No .m3u / .m3u8 files found in watched folders.</div>`;

      tracksEl.querySelectorAll('.lib-track-row[data-m3u]').forEach((row) => {
        const m3uPath = row.dataset.m3u;
        row.addEventListener('dblclick', async () => {
          const tracks = await lib.loadM3uPlaylist(m3uPath);
          if (tracks.length) dispatchResolvedTracks(tracks, 'play');
        });
        row.querySelectorAll('button[data-m3u-act]').forEach((btn) => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const act = btn.dataset.m3uAct;
            if (act === 'reveal') return lib.revealInFolder(m3uPath);
            const tracks = await lib.loadM3uPlaylist(m3uPath);
            if (tracks.length) dispatchResolvedTracks(tracks, act);
          });
        });
      });
      countsEl.textContent = `${pls.length} playlist(s) found`;
      updateSelectionUi();
      return;
    }

    if (smartView === 'duplicates') {
      setTrackHeaderMode('duplicates');
      artistsEl.innerHTML = `<div class="lib-item active">Duplicate Scan</div>`;
      albumsEl.innerHTML = `<div class="lib-item active">${duplicateGroups.length} group(s)</div>`;
      tracksEl.innerHTML = duplicateGroups.length
        ? duplicateGroups.map((g) => `
            <div class="lib-dupe-group">
              <div class="lib-dupe-head">${esc(g.reason)} (${g.tracks.length} files)</div>
              ${g.tracks.map((t) => `
                <div class="lib-track-row lib-row-duplicates" data-path="${esc(t.path)}">
                  <span class="ell" title="${esc(t.path)}">${esc(t.title)} — <span class="dim">${esc(t.path)}</span></span>
                  <span class="ell dim">${esc(t.artist)}</span>
                  <span class="dim">${fmtTime(t.duration)}</span>
                  <span class="dim">${esc(t.codec)}</span>
                  <span class="dim">${Math.round((t.size || 0) / 1048576 * 10) / 10}MB</span>
                  <span class="lib-row-actions">
                    <button data-act="play" title="Play">▶</button>
                    <button data-act="reveal" title="Reveal in folder">📂</button>
                    <button class="danger" data-act="trash" title="Move file to Trash">🗑</button>
                  </span>
                </div>
              `).join('')}
            </div>
          `).join('')
        : `<div style="padding:14px;color:#9ca3af;">No duplicates detected.</div>`;
      wireTrackActions(tracksEl);
      countsEl.textContent = `${snapshot.tracks.length} total in library`;
      updateSelectionUi();
      return;
    }

    setTrackHeaderMode('tracks');

    const base = getBaseTracks();

    // Artists pane
    const artistCounts = new Map();
    for (const t of base) {
      const aName = String(t.artist || 'Unknown Artist');
      artistCounts.set(aName, (artistCounts.get(aName) || 0) + 1);
    }
    const artists = [...artistCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    if (selectedArtist !== '__ALL__' && !artistCounts.has(selectedArtist)) selectedArtist = '__ALL__';

    artistsEl.innerHTML =
      `<div class="lib-item ${selectedArtist === '__ALL__' ? 'active' : ''}" data-artist="__ALL__"><span>All Artists</span><span class="cnt">${artists.length}</span></div>` +
      artists.map(([a, c]) =>
        `<div class="lib-item ${selectedArtist === a ? 'active' : ''}" data-artist="${esc(a)}"><span class="ell">${esc(a)}</span><span class="cnt">${c}</span></div>`
      ).join('');
    artistsEl.querySelectorAll('.lib-item').forEach((el) => {
      el.addEventListener('click', () => {
        selectedArtist = el.dataset.artist;
        selectedAlbum = '__ALL__';
        if (bridge.saveDeckPrefs) bridge.saveDeckPrefs({ libraryArtist: selectedArtist, libraryAlbum: selectedAlbum });
        selectedPaths.clear();
        render();
      });
      if (el.dataset.artist !== '__ALL__') {
        el.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          const art = el.dataset.artist;
          const paths = base.filter((t) => t.artist === art).map((t) => t.path);
          showContextMenu(e.clientX, e.clientY, [
            { label: `▶ Play "${art}" (${paths.length})`, action: () => sendToDeck(paths, 'play') },
            { label: `📊 Calculate ReplayGain (${paths.length})`, action: () => runReplayGain(paths, true) },
            { label: '⏭ Play Artist Next', action: () => sendToDeck(paths, 'next') },
            { label: '+ Add Artist to Queue', action: () => sendToDeck(paths, 'queue') },
            { sep: true },
            { label: `🏷 Batch Edit Artist Tags & Art (${paths.length})`, action: () => openBatchTagEditor(paths, `Artist: ${art}`) },
            { label: `📁 Auto-Organize / Rename Files (${paths.length})`, action: () => openOrganizeModal(paths, art) },
            { label: `✨ Regex Tag Cleanup (${paths.length})`, action: () => openRegexCleanupModal(paths, `Artist: ${art}`) },
            { label: `🔄 Transcode Format (ffmpeg)… (${paths.length})`, action: () => openTranscodeModal(paths, `Artist: ${art}`) },
            { label: `📈 Scan Dynamic Range (DR) (${paths.length})`, action: () => runDRScan(paths) },
            { label: `🎵 Analyze BPM & Key (${paths.length})`, action: () => runBpmKeyScan(paths) },
            { label: `⚡ Analyze All (DR + BPM/Key + Spec) (${paths.length})`, action: () => runBatchAnalysis(paths) }
          ]);
        });
      }
    });

    // Albums pane
    const albumSource = selectedArtist === '__ALL__' ? base : base.filter((t) => String(t.artist || 'Unknown Artist') === selectedArtist);
    const albumCounts = new Map();
    for (const t of albumSource) {
      const alName = String(t.album || 'Unknown Album');
      albumCounts.set(alName, (albumCounts.get(alName) || 0) + 1);
    }
    const albums = [...albumCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    if (selectedAlbum !== '__ALL__' && !albumCounts.has(selectedAlbum)) selectedAlbum = '__ALL__';

    albumsEl.innerHTML =
      `<div class="lib-item ${selectedAlbum === '__ALL__' ? 'active' : ''}" data-album="__ALL__"><span>All Albums</span><span class="cnt">${albums.length}</span></div>` +
      albums.map(([al, c]) =>
        `<div class="lib-item ${selectedAlbum === al ? 'active' : ''}" data-album="${esc(al)}"><span class="ell">${esc(al)}</span><span class="cnt">${c}</span></div>`
      ).join('');
    albumsEl.querySelectorAll('.lib-item').forEach((el) => {
      el.addEventListener('click', () => {
        selectedAlbum = el.dataset.album;
        if (bridge.saveDeckPrefs) bridge.saveDeckPrefs({ libraryAlbum: selectedAlbum });
        selectedPaths.clear();
        render();
      });
      if (el.dataset.album !== '__ALL__') {
        el.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          const alb = el.dataset.album;
          const paths = albumSource.filter((t) => t.album === alb).map((t) => t.path);
          showContextMenu(e.clientX, e.clientY, [
            { label: `▶ Play Album (${paths.length})`, action: () => sendToDeck(paths, 'play') },
            { label: `📊 Calculate ReplayGain (${paths.length})`, action: () => runReplayGain(paths, true) },
            { label: '⏭ Play Album Next', action: () => sendToDeck(paths, 'next') },
            { label: '+ Add Album to Queue', action: () => sendToDeck(paths, 'queue') },
            { sep: true },
            { label: `🏷 Batch Edit Album Tags & Art (${paths.length})`, action: () => openBatchTagEditor(paths, `Album: ${alb}`) },
            { label: `✨ Regex Tag Cleanup (${paths.length})`, action: () => openRegexCleanupModal(paths, `Album: ${alb}`) },
            { label: `🔄 Transcode Format (ffmpeg)… (${paths.length})`, action: () => openTranscodeModal(paths, `Album: ${alb}`) },
            { label: `📈 Scan Dynamic Range (DR) (${paths.length})`, action: () => runDRScan(paths) },
            { label: `🎵 Analyze BPM & Key (${paths.length})`, action: () => runBpmKeyScan(paths) },
            { label: `⚡ Analyze All (DR + BPM/Key + Spec) (${paths.length})`, action: () => runBatchAnalysis(paths) },
            {
              label: '💾 Export Album M3U8',
              action: async () => {
                const resolved = await lib.resolveTracks(paths);
                if (resolved.length && bridge.exportM3u) await bridge.exportM3u(resolved, `${alb}.m3u8`);
              }
            }
          ]);
        });
      }
    });

    // Tracks pane (Hardware-adaptive progressive rendering — no 500 cap)
    const filtered = getFilteredTracks();
    visibleTracksCache = filtered;
    applyLibViewLayout();
    const vc = libViewPrefs.cols;
    const renderTrackRowHtml = (t, idx) => `
          <div class="lib-track-row ${selectedPaths.has(t.path) ? 'selected' : ''}" data-path="${esc(t.path)}" data-idx="${idx}">
            <span class="ell" title="${esc(t.title)} — ${esc(t.album)}">${isVideoTrackRecord(t) ? '<span class="lib-vid-tag" title="Video file">VID</span> ' : ''}${esc(t.title)}</span>
            ${vc.artist ? `<span class="ell dim">${esc(t.artist)}</span>` : ''}
            ${vc.genre ? `<span class="ell dim" title="${esc(t.genre || '')}">${esc(t.genre || '—')}</span>` : ''}
            ${vc.year ? `<span class="dim">${esc(t.year || '—')}</span>` : ''}
            ${vc.bitrate ? `<span class="dim">${fmtBitrate(t)}</span>` : ''}
            ${vc.duration ? `<span class="dim">${fmtTime(t.duration)}</span>` : ''}
            ${vc.codec ? `<span class="dim">${esc(t.codec)}</span>` : ''}
            ${vc.plays ? `<span class="dim" title="Play count">▶${t.playCount || 0}</span>` : ''}
            ${vc.rg ? `<span class="dim" title="ReplayGain Track Gain">${esc(fmtRgDb(t))}</span>` : ''}
            ${vc.dr ? `<span class="dim" style="${t.drScore != null ? (t.drScore >= 10 ? 'color:#4ade80;' : t.drScore >= 7 ? 'color:#fbbf24;' : 'color:#f87171;') : ''}" title="${t.drScore != null ? `Dynamic Range: DR${Math.round(t.drScore)} (${t.drScore})${t.clippedSamples ? ` · ${t.clippedSamples} clipped runs` : ''}` : 'Not scanned yet'}">${t.drScore != null ? `DR${Math.round(t.drScore)}${t.clippedSamples ? '!' : ''}` : '—'}</span>` : ''}
            ${vc.bpm ? `<span class="dim" title="Detected Tempo (BPM)">${t.bpm ? `${t.bpm}` : '—'}</span>` : ''}
            ${vc.key ? `<span class="dim" title="${t.musicalKey ? `${t.musicalKey} (Camelot ${t.camelot || ''})` : 'Not analyzed yet'}">${t.musicalKey ? `${esc(t.musicalKey)}` : '—'}</span>` : ''}
            ${vc.spec ? `<span class="dim" style="${t.spectralStatus === 'clean' ? 'color:#4ade80;' : t.spectralStatus === 'shelf-19k' ? 'color:#fbbf24;' : t.spectralStatus === 'shelf-16k' ? 'color:#f87171;' : ''}" title="${t.spectralStatus === 'clean' ? 'Full-spectrum lossless (20kHz+)' : t.spectralStatus === 'shelf-19k' ? 'Possible 19kHz shelf (320k / vocoder)' : t.spectralStatus === 'shelf-16k' ? 'Likely Fake-FLAC / 16kHz shelf' : 'Not scanned / lossy source'}">${t.spectralStatus === 'clean' ? 'OK' : t.spectralStatus === 'shelf-19k' ? '~19k' : t.spectralStatus === 'shelf-16k' ? '16k!' : '—'}</span>` : ''}
            <span class="lib-row-actions">
              <button data-act="play" title="Play Now">▶</button>
              <button data-act="next" title="Play Next">⏭</button>
              <button data-act="queue" title="Add to Queue">+</button>
              <button data-act="tags" title="Edit Tags & Art">🏷</button>
            </span>
          </div>
        `;
    tracksEl.__renderTrackRow = renderTrackRowHtml;

    const initCap = Math.max(200, Number(perfProfileCfg.initialRows || 800));
    renderedTrackCount = Math.min(visibleTracksCache.length, initCap);

    const updateTrackCounts = () => {
      countsEl.textContent = renderedTrackCount < visibleTracksCache.length
        ? `Showing ${renderedTrackCount} of ${visibleTracksCache.length} tracks (scroll for more · ${snapshot.tracks.length} total)`
        : `Showing ${visibleTracksCache.length} tracks (${snapshot.tracks.length} total)`;
    };

    tracksEl.scrollTop = 0;
    let emptyHtml = '';
    if (!visibleTracksCache.length) {
      if (!snapshot.watchDirs.length) {
        emptyHtml = `<div style="padding:14px;color:#9ca3af;">No watched folders configured — click <b>+ Add Folder</b> above or drag music folders here to index your library.</div>`;
      } else if (!snapshot.tracks.length) {
        const sum = snapshot.lastScanSummary;
        const notes = [];
        if (sum?.error) notes.push(`Scan error: ${esc(sum.error)}`);
        if (sum?.missingDirs?.length) notes.push(`Missing folder(s): ${sum.missingDirs.map(esc).join(', ')}`);
        if (sum?.unreadableDirs?.length) notes.push(`Unreadable folder(s): ${sum.unreadableDirs.slice(0, 3).map((e) => `${esc(e.dir)} (${esc(e.error)})`).join(', ')}`);
        if (sum && sum.filesFound === 0) notes.push('0 supported audio files were found in the watched folder(s).');
        else if (sum && sum.filesFound > 0) notes.push(`Found ${sum.filesFound} audio file(s) — click ↻ Rescan to refresh.`);
        emptyHtml = `<div style="padding:14px;color:#9ca3af;line-height:1.5;">
          <div><b>Watched folder(s):</b> ${snapshot.watchDirs.map(esc).join(' · ')}</div>
          ${notes.length ? `<div style="margin-top:4px;color:#fbbf24;">${notes.join('<br>')}</div>` : '<div style="margin-top:4px;">No tracks indexed yet — click <b>↻ Rescan</b> or check Settings.</div>'}
          <div style="margin-top:8px;display:flex;gap:6px;">
            <button class="lib-btn" id="lib-empty-add">+ Add Folder</button>
            <button class="lib-btn" id="lib-empty-rescan">↻ Rescan Now</button>
          </div>
        </div>`;
      } else {
        emptyHtml = `<div style="padding:14px;color:#9ca3af;">No matching tracks.</div>`;
      }
    }
    tracksEl.innerHTML = visibleTracksCache.length
      ? visibleTracksCache.slice(0, renderedTrackCount).map((t, idx) => renderTrackRowHtml(t, idx)).join('')
      : emptyHtml;
    tracksEl.querySelector('#lib-empty-add')?.addEventListener('click', () => panel.querySelector('#lib-add-folder')?.click());
    tracksEl.querySelector('#lib-empty-rescan')?.addEventListener('click', () => panel.querySelector('#lib-rescan-btn')?.click());

    if (!tracksEl.__progScrollWired) {
      tracksEl.__progScrollWired = true;
      tracksEl.addEventListener('scroll', () => {
        if (['streams', 'continue', 'playlists', 'duplicates'].includes(smartView)) return;
        if (renderedTrackCount >= visibleTracksCache.length) return;
        if (tracksEl.scrollTop + tracksEl.clientHeight < tracksEl.scrollHeight - 320) return;
        const step = Math.max(200, Number(perfProfileCfg.chunkRows || 500));
        const start = renderedTrackCount;
        const end = Math.min(visibleTracksCache.length, start + step);
        if (end <= start) return;
        const rowFn = tracksEl.__renderTrackRow || renderTrackRowHtml;
        const tmp = document.createElement('div');
        tmp.innerHTML = visibleTracksCache.slice(start, end).map((t, i) => rowFn(t, start + i)).join('');
        wireTrackActions(tmp);
        const frag = document.createDocumentFragment();
        while (tmp.firstChild) frag.appendChild(tmp.firstChild);
        tracksEl.appendChild(frag);
        renderedTrackCount = end;
        countsEl.textContent = renderedTrackCount < visibleTracksCache.length
          ? `Showing ${renderedTrackCount} of ${visibleTracksCache.length} tracks (scroll for more · ${snapshot.tracks.length} total)`
          : `Showing ${visibleTracksCache.length} tracks (${snapshot.tracks.length} total)`;
      });
    }

    updateSortHeaders();
    wireTrackActions(tracksEl);
    updateTrackCounts();
    updateSelectionUi();
  }

  function wireTrackActions(container) {
    container.querySelectorAll('.lib-track-row[data-path]').forEach((row) => {
      const p = row.dataset.path;
      const idx = Number(row.dataset.idx);

      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        if (e.shiftKey && lastClickedIndex >= 0 && visibleTracksCache.length) {
          const start = Math.min(lastClickedIndex, idx);
          const end = Math.max(lastClickedIndex, idx);
          if (!e.ctrlKey && !e.metaKey) selectedPaths.clear();
          for (let i = start; i <= end; i++) {
            if (visibleTracksCache[i]) selectedPaths.add(visibleTracksCache[i].path);
          }
        } else if (e.ctrlKey || e.metaKey) {
          if (selectedPaths.has(p)) selectedPaths.delete(p);
          else selectedPaths.add(p);
          lastClickedIndex = idx;
        } else {
          selectedPaths.clear();
          selectedPaths.add(p);
          lastClickedIndex = idx;
        }
        updateSelectionUi();
        container.focus({ preventScroll: true });
      });

      row.addEventListener('dblclick', () => sendToDeck([p], 'play'));

      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!selectedPaths.has(p)) {
          selectedPaths.clear();
          selectedPaths.add(p);
          updateSelectionUi();
        }
        const targets = [...selectedPaths];
        const multi = targets.length > 1;
        const items = [
          { label: multi ? `▶ Play ${targets.length} Selected` : '▶ Play Now', action: () => sendToDeck(targets, 'play') },
          { label: multi ? `⏭ Play ${targets.length} Next` : '⏭ Play Next', action: () => sendToDeck(targets, 'next') },
          { label: multi ? `+ Add ${targets.length} to Queue` : '+ Add to Queue', action: () => sendToDeck(targets, 'queue') },
          { sep: true },
          {
            label: multi ? `🏷 Batch Edit Tags & Art (${targets.length})` : '🏷 Edit Tags & Art...',
            action: () => multi ? openBatchTagEditor(targets, `${targets.length} selected tracks`) : openTagEditor(p)
          },
          {
            label: multi ? `📊 Calculate ReplayGain (${targets.length})` : '📊 Calculate ReplayGain',
            action: () => runReplayGain(targets, true)
          },
          {
            label: multi ? `🔎 Auto-Tag ${targets.length} via MusicBrainz` : '🔎 Auto-Tag via MusicBrainz...',
            action: () => openMusicBrainzModal(targets)
          },
          {
            label: multi ? `📁 Auto-Organize / Rename (${targets.length})` : '📁 Auto-Organize / Rename File...',
            action: () => openOrganizeModal(targets, multi ? `${targets.length} tracks` : '')
          },
          {
            label: multi ? `✨ Regex Tag Cleanup (${targets.length})` : '✨ Regex Tag Cleanup...',
            action: () => openRegexCleanupModal(targets, multi ? `${targets.length} selected tracks` : '')
          },
          {
            label: multi ? `🔄 Transcode Format (${targets.length})...` : '🔄 Transcode Format (ffmpeg)...',
            action: () => openTranscodeModal(targets, multi ? `${targets.length} selected tracks` : '')
          },
          {
            label: multi ? `📈 Scan Dynamic Range (DR) (${targets.length})` : '📈 Scan Dynamic Range (DR) & Clipping',
            action: () => runDRScan(targets)
          },
          {
            label: multi ? `🎵 Analyze BPM & Key (${targets.length})` : '🎵 Analyze BPM & Musical Key',
            action: () => runBpmKeyScan(targets)
          },
          {
            label: multi ? `⚡ Analyze All (DR + BPM/Key + Spec) (${targets.length})` : '⚡ Analyze All (DR + BPM/Key + Spec)',
            action: () => runBatchAnalysis(targets)
          },
          ...(multi ? [] : [{
            label: '🔬 Inspect Spectrum / Fake-FLAC...',
            action: () => openSpectrumModal(targets[0])
          }]),
          {
            label: '💾 Export to M3U8',
            action: async () => {
              const resolved = await lib.resolveTracks(targets);
              if (resolved.length && bridge.exportM3u) await bridge.exportM3u(resolved, 'selection.m3u8');
            }
          }
        ];
        if (!multi) {
          items.push({ label: '📂 Reveal in Folder', action: () => lib.revealInFolder(p) });
        }
        items.push({ sep: true });
        items.push({
          label: multi ? `🗑 Move ${targets.length} Files to Trash` : '🗑 Move to Trash',
          danger: true,
          action: async () => {
            if (confirm(`Move ${targets.length} file(s) to Trash?`)) {
              const res = await lib.trashFile(targets);
              if (res.ok) {
                selectedPaths.clear();
                snapshot = res.snapshot;
                if (smartView === 'duplicates') duplicateGroups = await lib.findDuplicates();
                render();
              }
            }
          }
        });
        showContextMenu(e.clientX, e.clientY, items);
      });

      row.querySelectorAll('button[data-act]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const act = btn.dataset.act;
          if (act === 'play') await sendToDeck([p], 'play');
          else if (act === 'next') await sendToDeck([p], 'next');
          else if (act === 'queue') await sendToDeck([p], 'queue');
          else if (act === 'reveal') await lib.revealInFolder(p);
          else if (act === 'tags') await openTagEditor(p);
          else if (act === 'trash') {
            if (confirm(`Move to Trash?\n${p}`)) {
              const res = await lib.trashFile(p);
              if (res.ok) {
                snapshot = res.snapshot;
                if (smartView === 'duplicates') duplicateGroups = await lib.findDuplicates();
                render();
              }
            }
          }
        });
      });
    });
  }

  // =========================================================================
  // Batch 4: Right-Click ffmpeg Format Transcoder & Regex Batch Tag Cleanup
  // =========================================================================
  // =========================================================================
  // Batch 5: Offline Listening & Library Stats Dashboard
  // =========================================================================
  async function openStatsModal() {
    let snap = null;
    try { snap = await lib.getSnapshot(); } catch {}
    const tracks = Array.isArray(snap?.tracks) ? snap.tracks : [];

    const fmtDurLong = (sec) => {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      const d = Math.floor(s / 86400);
      const h = Math.floor((s % 86400) / 3600);
      const m = Math.floor((s % 3600) / 60);
      if (d > 0) return `${d}d ${h}h ${m}m`;
      if (h > 0) return `${h}h ${m}m`;
      return `${m}m`;
    };
    const fmtAgo = (ts) => {
      if (!ts) return 'Never';
      const diff = Math.max(0, Date.now() - Number(ts));
      const mins = Math.floor(diff / 60000);
      if (mins < 2) return 'Just now';
      if (mins < 60) return `${mins}m ago`;
      const hrs = Math.floor(mins / 60);
      if (hrs < 48) return `${hrs}h ago`;
      const days = Math.floor(hrs / 24);
      return `${days}d ago`;
    };

    const artistsSet = new Set();
    const albumsSet = new Set();
    const codecCounts = new Map();
    const artistStats = new Map();
    const genreCounts = new Map();

    let totalDuration = 0;
    let totalPlays = 0;
    let playedTracks = 0;

    for (const t of tracks) {
      const artist = (t.artist || 'Unknown Artist').trim();
      const album = (t.album || 'Unknown Album').trim();
      const plays = Number(t.playCount) || 0;
      const dur = Number(t.duration) || 0;
      const codec = String(t.codec || (t.path ? t.path.split('.').pop() : 'AUDIO') || 'AUDIO').toUpperCase();

      artistsSet.add(artist);
      albumsSet.add(`${artist}::${album}`);
      totalDuration += dur;
      totalPlays += plays;
      if (plays > 0) playedTracks++;

      codecCounts.set(codec, (codecCounts.get(codec) || 0) + 1);
      const aRec = artistStats.get(artist) || { plays: 0, tracks: 0 };
      aRec.plays += plays;
      aRec.tracks += 1;
      artistStats.set(artist, aRec);

      if (t.genre) {
        for (const g of String(t.genre).split(/[,;/]+/).map((x) => x.trim()).filter(Boolean)) {
          genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
        }
      }
    }

    const playedPct = tracks.length ? Math.round((playedTracks / tracks.length) * 100) : 0;
    const codecs = [...codecCounts.entries()].sort((a, b) => b[1] - a[1]);
    const topTracks = [...tracks].filter((t) => (Number(t.playCount) || 0) > 0)
      .sort((a, b) => (b.playCount - a.playCount) || ((b.lastPlayedAt || 0) - (a.lastPlayedAt || 0)))
      .slice(0, 10);
    const recentTracks = [...tracks].filter((t) => (Number(t.lastPlayedAt) || 0) > 0)
      .sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))
      .slice(0, 10);
    const topArtists = [...artistStats.entries()]
      .sort((a, b) => (totalPlays > 0 ? (b[1].plays - a[1].plays) : 0) || (b[1].tracks - a[1].tracks))
      .slice(0, 10);
    const topGenres = [...genreCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

    const maxArtistMetric = Math.max(1, ...topArtists.map(([, v]) => totalPlays > 0 ? v.plays : v.tracks));
    const maxCodec = Math.max(1, ...codecs.map(([, c]) => c));

    const backdrop = document.createElement('div');
    backdrop.className = 'lib-modal-backdrop';
    backdrop.innerHTML = `
      <div class="lib-modal" style="max-width:860px;width:95vw;max-height:88vh;display:flex;flex-direction:column;">
        <div class="lib-modal-hdr" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <strong style="font-size:15px;">📊 Offline Listening &amp; Library Stats</strong>
          <button class="lib-btn" id="st-close" type="button">Close</button>
        </div>

        <div style="overflow:auto;display:grid;gap:14px;padding-right:4px;">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;">
            <div class="st-kpi"><div class="st-kpi-val mono">${tracks.length.toLocaleString()}</div><div class="st-kpi-lbl">Tracks</div></div>
            <div class="st-kpi"><div class="st-kpi-val mono">${artistsSet.size.toLocaleString()}</div><div class="st-kpi-lbl">Artists</div></div>
            <div class="st-kpi"><div class="st-kpi-val mono">${albumsSet.size.toLocaleString()}</div><div class="st-kpi-lbl">Albums</div></div>
            <div class="st-kpi"><div class="st-kpi-val mono">${fmtDurLong(totalDuration)}</div><div class="st-kpi-lbl">Total Runtime</div></div>
            <div class="st-kpi"><div class="st-kpi-val mono">${totalPlays.toLocaleString()}</div><div class="st-kpi-lbl">Total Plays</div></div>
            <div class="st-kpi"><div class="st-kpi-val mono">${playedPct}%</div><div class="st-kpi-lbl">Heard (${playedTracks}/${tracks.length})</div></div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;">
            <div class="st-card">
              <div class="st-card-title">Top Artists ${totalPlays > 0 ? '(by Plays)' : '(by Track Count)'}</div>
              ${topArtists.length ? topArtists.map(([name, v]) => {
                const metric = totalPlays > 0 ? v.plays : v.tracks;
                const pct = Math.max(4, Math.round((metric / maxArtistMetric) * 100));
                return `
                  <div class="st-bar-row">
                    <div class="st-bar-head">
                      <span class="ell" title="${esc(name)}">${esc(name)}</span>
                      <span class="mono" style="opacity:0.75;font-size:11px;">${totalPlays > 0 ? `${v.plays} plays` : `${v.tracks} trk`}</span>
                    </div>
                    <div class="st-bar-track"><div class="st-bar-fill" style="width:${pct}%;"></div></div>
                  </div>
                `;
              }).join('') : '<div style="opacity:0.6;font-size:12px;">No library tracks indexed yet.</div>'}
            </div>

            <div class="st-card">
              <div class="st-card-title">Formats &amp; Codecs</div>
              ${codecs.length ? codecs.map(([c, n]) => {
                const pct = Math.max(4, Math.round((n / maxCodec) * 100));
                const share = tracks.length ? Math.round((n / tracks.length) * 100) : 0;
                return `
                  <div class="st-bar-row">
                    <div class="st-bar-head">
                      <span class="mono">${esc(c)}</span>
                      <span class="mono" style="opacity:0.75;font-size:11px;">${n} (${share}%)</span>
                    </div>
                    <div class="st-bar-track"><div class="st-bar-fill" style="width:${pct}%;"></div></div>
                  </div>
                `;
              }).join('') : '<div style="opacity:0.6;font-size:12px;">No format data.</div>'}
              ${topGenres.length ? `
                <div class="st-card-title" style="margin-top:12px;">Top Genres</div>
                <div style="display:flex;flex-wrap:wrap;gap:5px;">
                  ${topGenres.map(([g, n]) => `<span class="st-pill">${esc(g)} <span class="mono" style="opacity:0.7;">${n}</span></span>`).join('')}
                </div>
              ` : ''}
            </div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;">
            <div class="st-card">
              <div class="st-card-title">Most-Played Tracks (click to play)</div>
              ${topTracks.length ? topTracks.map((t, i) => `
                <div class="st-track-row" data-play-path="${esc(t.path)}">
                  <span class="mono" style="opacity:0.5;width:18px;">${i + 1}.</span>
                  <div style="min-width:0;flex:1;">
                    <div class="ell" style="font-weight:600;">${esc(t.title || t.path)}</div>
                    <div class="ell" style="font-size:11px;opacity:0.7;">${esc(t.artist || 'Unknown')} — ${esc(t.album || '')}</div>
                  </div>
                  <span class="st-pill mono">${t.playCount}×</span>
                </div>
              `).join('') : '<div style="opacity:0.6;font-size:12px;">No plays recorded yet. Play tracks from your library to build stats.</div>'}
            </div>

            <div class="st-card">
              <div class="st-card-title">Recently Played</div>
              ${recentTracks.length ? recentTracks.map((t) => `
                <div class="st-track-row" data-play-path="${esc(t.path)}">
                  <div style="min-width:0;flex:1;">
                    <div class="ell" style="font-weight:600;">${esc(t.title || t.path)}</div>
                    <div class="ell" style="font-size:11px;opacity:0.7;">${esc(t.artist || 'Unknown')}</div>
                  </div>
                  <span class="mono" style="font-size:11px;opacity:0.7;white-space:nowrap;">${fmtAgo(t.lastPlayedAt)}</span>
                </div>
              `).join('') : '<div style="opacity:0.6;font-size:12px;">Nothing played recently.</div>'}
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const close = () => backdrop.remove();
    backdrop.querySelector('#st-close').addEventListener('click', close);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
    backdrop.querySelectorAll('[data-play-path]').forEach((row) => {
      row.addEventListener('click', () => {
        const p = row.dataset.playPath;
        if (p) sendToDeck([p], 'play');
      });
    });
  }

  async function openTranscodeModal(filePaths, label = '') {
    if (!filePaths || !filePaths.length) return;
    const lastDirKey = 'studio_deck_transcode_outdir_v1';
    let outDir = '';
    try { outDir = localStorage.getItem(lastDirKey) || ''; } catch {}

    const backdrop = document.createElement('div');
    backdrop.className = 'lib-modal-backdrop';
    backdrop.innerHTML = `
      <div class="lib-modal" style="max-width:540px;width:92vw;">
        <div class="lib-modal-hdr" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <strong style="font-size:14px;">🔄 Format Transcoder (ffmpeg)</strong>
          <span style="font-size:11px;opacity:0.7;">${esc(label || `${filePaths.length} track(s)`)}</span>
        </div>
        <div style="display:grid;gap:10px;">
          <div class="lib-field full">
            <label>Output Format &amp; Quality</label>
            <select id="tc-preset" style="width:100%;padding:6px 8px;border-radius:6px;background:rgba(0,0,0,0.3);color:inherit;border:1px solid var(--border,rgba(255,255,255,0.14));">
              <option value="opus-160">Opus — 160 kbps VBR (.opus • transparent, compact)</option>
              <option value="opus-128">Opus — 128 kbps VBR (.opus • portable)</option>
              <option value="mp3-v0">MP3 — V0 VBR ~245 kbps (.mp3 • LAME, keeps art)</option>
              <option value="mp3-320">MP3 — 320 kbps CBR (.mp3 • LAME, keeps art)</option>
              <option value="aac-256">AAC — 256 kbps (.m4a • keeps art)</option>
              <option value="flac">FLAC — Lossless (.flac • keeps art)</option>
            </select>
          </div>
          <div class="lib-field full">
            <label>Destination Folder</label>
            <div style="display:flex;gap:6px;">
              <input id="tc-outdir" readonly value="${esc(outDir)}" placeholder="Choose an output folder…" style="flex:1;" />
              <button class="lib-btn" id="tc-browse" type="button">Browse…</button>
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;">
            <input type="checkbox" id="tc-struct" checked />
            <span>Preserve Artist / Album subfolder structure</span>
          </label>
          <div id="tc-prog-wrap" hidden style="display:grid;gap:4px;">
            <div style="height:6px;border-radius:4px;background:rgba(255,255,255,0.08);overflow:hidden;">
              <div id="tc-bar" style="height:100%;width:0%;background:var(--accent,#1da0c3);transition:width 0.15s ease;"></div>
            </div>
            <div id="tc-status" class="mono" style="font-size:11px;opacity:0.85;">Ready</div>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
          <button class="lib-btn" id="tc-cancel" type="button">Close</button>
          <button class="lib-btn primary" id="tc-start" type="button">Transcode ${filePaths.length} File(s)</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const outInp = backdrop.querySelector('#tc-outdir');
    const progWrap = backdrop.querySelector('#tc-prog-wrap');
    const bar = backdrop.querySelector('#tc-bar');
    const statusEl = backdrop.querySelector('#tc-status');
    const startBtn = backdrop.querySelector('#tc-start');
    const cancelBtn = backdrop.querySelector('#tc-cancel');

    let running = false;
    let unsub = null;

    const closeModal = () => {
      if (running) {
        lib.cancelTranscode?.();
        return;
      }
      if (typeof unsub === 'function') unsub();
      backdrop.remove();
    };

    backdrop.addEventListener('click', (e) => { if (e.target === backdrop && !running) closeModal(); });
    cancelBtn.addEventListener('click', closeModal);

    backdrop.querySelector('#tc-browse').addEventListener('click', async () => {
      const picked = await lib.pickOutputDir?.();
      if (picked) {
        outDir = picked;
        outInp.value = picked;
        try { localStorage.setItem(lastDirKey, picked); } catch {}
      }
    });

    if (typeof lib.onTranscodeProgress === 'function') {
      unsub = lib.onTranscodeProgress((p) => {
        if (!p) return;
        progWrap.hidden = false;
        const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
        bar.style.width = `${pct}%`;
        if (p.finished) {
          statusEl.textContent = p.cancelled
            ? `Cancelled (${p.ok}/${p.total} completed)`
            : `Done: ${p.ok}/${p.total} converted${p.errors ? ` • ${p.errors} failed` : ''}`;
        } else {
          statusEl.textContent = `${p.done}/${p.total} — ${p.current || 'Working…'}`;
        }
      });
    }

    startBtn.addEventListener('click', async () => {
      const dest = outInp.value.trim();
      if (!dest) {
        progWrap.hidden = false;
        statusEl.textContent = 'Pick a destination folder first.';
        return;
      }
      running = true;
      startBtn.disabled = true;
      cancelBtn.textContent = 'Cancel';
      progWrap.hidden = false;
      bar.style.width = '2%';
      statusEl.textContent = `Starting ffmpeg on ${filePaths.length} file(s)…`;
      try {
        const res = await lib.transcodeFiles({
          paths: filePaths,
          outDir: dest,
          preset: backdrop.querySelector('#tc-preset').value,
          preserveStructure: backdrop.querySelector('#tc-struct').checked
        });
        if (res?.error) {
          statusEl.textContent = `Error: ${res.error}`;
        } else if (res?.errors?.length) {
          statusEl.textContent = `Converted ${res.okCount}/${res.total} (${res.errors.length} failed: ${res.errors[0].error})`;
        } else if (res?.cancelled) {
          statusEl.textContent = `Cancelled after ${res.okCount}/${res.total} file(s).`;
        } else {
          bar.style.width = '100%';
          statusEl.textContent = `✓ Exported ${res?.okCount ?? filePaths.length} file(s) to ${dest}`;
        }
      } catch (err) {
        statusEl.textContent = `Transcode failed: ${err.message || err}`;
      } finally {
        running = false;
        startBtn.disabled = false;
        cancelBtn.textContent = 'Close';
      }
    });
  }

  async function openRegexCleanupModal(filePaths, label = '') {
    if (!filePaths || !filePaths.length) return;
    const resolved = await lib.resolveTracks(filePaths);
    const items = (resolved && resolved.length)
      ? resolved.map((t) => ({
          path: t.filePath || t.path,
          title: t.title || '',
          artist: t.artist || '',
          album: t.albumTitle || t.album || '',
          genre: t.genre || ''
        })).filter((x) => x.path)
      : filePaths.map((p) => ({ path: p, title: '', artist: '', album: '', genre: '' }));

    const backdrop = document.createElement('div');
    backdrop.className = 'lib-modal-backdrop';
    backdrop.innerHTML = `
      <div class="lib-modal" style="max-width:760px;width:94vw;max-height:86vh;display:flex;flex-direction:column;">
        <div class="lib-modal-hdr" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <strong style="font-size:14px;">✨ Regex Batch Tag Cleanup</strong>
          <span style="font-size:11px;opacity:0.7;">${esc(label || `${items.length} track(s)`)}</span>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
          <button class="lib-btn" data-rx="strip-fmt" type="button">Strip [FLAC]/(24-bit)</button>
          <button class="lib-btn" data-rx="strip-num" type="button">Strip Leading "01 - "</button>
          <button class="lib-btn" data-rx="strip-remaster" type="button">Strip (Remastered)</button>
          <button class="lib-btn" data-rx="underscores" type="button">_ → Spaces</button>
          <button class="lib-btn" data-rx="titlecase" type="button">Smart Title Case</button>
          <button class="lib-btn" data-rx="swap" type="button">Swap Artist ↔ Title</button>
        </div>

        <div style="display:grid;grid-template-columns:130px 1fr 1fr 76px;gap:8px;margin-bottom:10px;">
          <div class="lib-field">
            <label>Field</label>
            <select id="rx-field" style="width:100%;padding:6px;border-radius:6px;background:rgba(0,0,0,0.3);color:inherit;border:1px solid var(--border,rgba(255,255,255,0.14));">
              <option value="title">Title</option>
              <option value="album">Album</option>
              <option value="artist">Artist</option>
              <option value="genre">Genre</option>
              <option value="all">All Fields</option>
            </select>
          </div>
          <div class="lib-field">
            <label>Find (Regex)</label>
            <input id="rx-find" placeholder="e.g. \s*[\[\(](?:FLAC|24[- ]?bit|320).*?[\]\)]" />
          </div>
          <div class="lib-field">
            <label>Replace With</label>
            <input id="rx-repl" placeholder="(leave blank to strip)" />
          </div>
          <div class="lib-field">
            <label>Flags</label>
            <input id="rx-flags" value="gi" />
          </div>
        </div>

        <div id="rx-summary" class="mono" style="font-size:11px;opacity:0.85;margin-bottom:6px;">Choose a preset or enter a regex to preview changes.</div>
        <div id="rx-preview" style="flex:1;min-height:150px;max-height:320px;overflow:auto;border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:6px;padding:6px;font-size:12px;"></div>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
          <button class="lib-btn" id="rx-cancel" type="button">Close</button>
          <button class="lib-btn primary" id="rx-apply" type="button" disabled>Apply Changes</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const fieldEl = backdrop.querySelector('#rx-field');
    const findEl = backdrop.querySelector('#rx-find');
    const replEl = backdrop.querySelector('#rx-repl');
    const flagsEl = backdrop.querySelector('#rx-flags');
    const summaryEl = backdrop.querySelector('#rx-summary');
    const previewEl = backdrop.querySelector('#rx-preview');
    const applyBtn = backdrop.querySelector('#rx-apply');
    const cancelBtn = backdrop.querySelector('#rx-cancel');

    let specialMode = null; // 'titlecase' | 'swap' | null
    let pendingDiffs = [];

    const toTitleCase = (str) => {
      const small = new Set(['a','an','and','as','at','but','by','for','in','nor','of','on','or','the','to','up','vs']);
      const words = String(str || '').trim().replace(/\s+/g, ' ').split(' ');
      return words.map((w, i) => {
        if (!w) return w;
        const low = w.toLowerCase();
        if (i > 0 && i < words.length - 1 && small.has(low)) return low;
        return low.charAt(0).toUpperCase() + low.slice(1);
      }).join(' ');
    };

    const computePreview = () => {
      pendingDiffs = [];
      const field = fieldEl.value;
      const fields = field === 'all' ? ['title', 'artist', 'album', 'genre'] : [field];
      let rx = null;

      if (!specialMode) {
        const pat = findEl.value;
        if (!pat) {
          summaryEl.textContent = 'Choose a preset or enter a regex to preview changes.';
          previewEl.innerHTML = '<div style="opacity:0.6;padding:8px;">No changes queued.</div>';
          applyBtn.disabled = true;
          return;
        }
        try {
          rx = new RegExp(pat, flagsEl.value || 'g');
        } catch (err) {
          summaryEl.textContent = `Invalid regex: ${err.message}`;
          previewEl.innerHTML = '';
          applyBtn.disabled = true;
          return;
        }
      }

      const repl = replEl.value;
      for (const it of items) {
        const patch = {};
        const changes = [];
        if (specialMode === 'swap') {
          if (it.artist !== it.title) {
            patch.artist = it.title;
            patch.title = it.artist;
            changes.push({ f: 'artist', before: it.artist, after: patch.artist });
            changes.push({ f: 'title', before: it.title, after: patch.title });
          }
        } else {
          for (const f of fields) {
            const before = it[f] || '';
            let after = before;
            if (specialMode === 'titlecase') {
              after = toTitleCase(before);
            } else if (rx) {
              after = before.replace(rx, repl).replace(/\s{2,}/g, ' ').trim();
            }
            if (after !== before) {
              patch[f] = after;
              changes.push({ f, before, after });
            }
          }
        }
        if (changes.length) pendingDiffs.push({ item: it, patch, changes });
      }

      summaryEl.textContent = `${pendingDiffs.length} of ${items.length} track(s) will be updated.`;
      applyBtn.disabled = pendingDiffs.length === 0;
      if (!pendingDiffs.length) {
        previewEl.innerHTML = '<div style="opacity:0.6;padding:8px;">No matching tags to change.</div>';
        return;
      }

      previewEl.innerHTML = pendingDiffs.slice(0, 150).map((d) =>
        d.changes.map((c) => `
          <div style="display:grid;grid-template-columns:56px 1fr 18px 1fr;gap:6px;padding:4px 2px;border-bottom:1px solid rgba(255,255,255,0.06);align-items:center;">
            <span class="mono" style="font-size:10px;opacity:0.65;text-transform:uppercase;">${esc(c.f)}</span>
            <span style="opacity:0.7;text-decoration:line-through;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(c.before)}">${esc(c.before)}</span>
            <span style="opacity:0.5;text-align:center;">→</span>
            <span style="color:var(--accent,#1da0c3);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(c.after)}">${esc(c.after)}</span>
          </div>
        `).join('')
      ).join('');
    };

    backdrop.querySelectorAll('[data-rx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.rx;
        specialMode = null;
        if (mode === 'strip-fmt') {
          fieldEl.value = 'all';
          findEl.value = '\\s*[\\[\\(](?:FLAC|MP3|WAV|ALAC|WEB|CD|24[- ]?bit|16[- ]?bit|320(?:kbps)?|Lossless|Vinyl|Digital)[^\\]\\)]*[\\]\\)]';
          replEl.value = '';
          flagsEl.value = 'gi';
        } else if (mode === 'strip-num') {
          fieldEl.value = 'title';
          findEl.value = '^\\s*\\d{1,3}\\s*[-._)]\\s*';
          replEl.value = '';
          flagsEl.value = '';
        } else if (mode === 'strip-remaster') {
          fieldEl.value = 'all';
          findEl.value = '\\s*[\\[\\(][^\\]\\)]*remaster(?:ed)?[^\\]\\)]*[\\]\\)]';
          replEl.value = '';
          flagsEl.value = 'gi';
        } else if (mode === 'underscores') {
          fieldEl.value = 'all';
          findEl.value = '_+';
          replEl.value = ' ';
          flagsEl.value = 'g';
        } else if (mode === 'titlecase') {
          specialMode = 'titlecase';
          findEl.value = '(Smart Title Case)';
          replEl.value = '';
        } else if (mode === 'swap') {
          specialMode = 'swap';
          findEl.value = '(Swap Artist ↔ Title)';
          replEl.value = '';
        }
        computePreview();
      });
    });

    [fieldEl, findEl, replEl, flagsEl].forEach((el) => {
      el.addEventListener('input', () => {
        if (el !== fieldEl) specialMode = null;
        computePreview();
      });
      el.addEventListener('change', computePreview);
    });

    const close = () => backdrop.remove();
    cancelBtn.addEventListener('click', close);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

    applyBtn.addEventListener('click', async () => {
      if (!pendingDiffs.length) return;
      applyBtn.disabled = true;
      cancelBtn.disabled = true;
      let ok = 0;
      let failed = 0;
      for (let i = 0; i < pendingDiffs.length; i++) {
        const d = pendingDiffs[i];
        summaryEl.textContent = `Writing tags ${i + 1}/${pendingDiffs.length}…`;
        try {
          const res = await lib.writeTags({ path: d.item.path, tags: d.patch });
          if (res && res.errors && res.errors.length) failed++;
          else ok++;
        } catch {
          failed++;
        }
      }
      summaryEl.textContent = `✓ Updated ${ok} track(s)${failed ? ` • ${failed} failed` : ''}. Refreshing library…`;
      try { await lib.rescan?.(); } catch {}
      cancelBtn.disabled = false;
      applyBtn.textContent = 'Done';
    });
  }

  async function openTagEditor(filePath) {
    let res = null;
    try {
      res = await lib.readTags(filePath);
    } catch (err) {
      const detail = `path=${String(filePath)} (typeof=${typeof filePath})\n${err?.stack || err?.message || String(err)}`;
      console.error('[TagEditor] readTags failed:', detail);
      const errBackdrop = document.createElement('div');
      errBackdrop.className = 'lib-modal-backdrop';
      errBackdrop.innerHTML = `
        <div class="lib-modal">
          <div class="lib-modal-head">
            <span>Tag Editor Error</span>
            <button class="lib-btn" id="tm-err-close">✕</button>
          </div>
          <textarea id="tm-err-text" readonly style="width:100%;height:150px;background:#0b0d11;color:#edf0f5;border:1px solid rgba(255,255,255,0.16);border-radius:6px;padding:8px;font-family:monospace;font-size:11px;resize:vertical;"></textarea>
          <div class="lib-modal-foot">
            <button class="lib-btn" id="tm-err-copy">Copy Error</button>
            <button class="lib-tab active" id="tm-err-ok">Close</button>
          </div>
        </div>
      `;
      document.body.appendChild(errBackdrop);
      const ta = errBackdrop.querySelector('#tm-err-text');
      ta.value = detail;
      const closeErr = () => errBackdrop.remove();
      errBackdrop.querySelector('#tm-err-close').addEventListener('click', closeErr);
      errBackdrop.querySelector('#tm-err-ok').addEventListener('click', closeErr);
      errBackdrop.querySelector('#tm-err-copy').addEventListener('click', () => {
        ta.select();
        navigator.clipboard?.writeText(detail).catch(() => document.execCommand('copy'));
      });
      return;
    }
    if (!res || !res.ok) {
      const detail = res?.error ? `\n\n${res.error}` : '';
      return alert(`Could not read tags for:\n${filePath}${detail}`);
    }
    const tags = res.tags || {};
    let artAction = 'keep';
    let artPath = '';

    const backdrop = document.createElement('div');
    backdrop.className = 'lib-modal-backdrop';
    backdrop.innerHTML = `
      <div class="lib-modal">
        <div class="lib-modal-head">
          <span>Edit Tags &amp; Cover Art</span>
          <button class="lib-btn" id="tm-close">✕</button>
        </div>
        <div class="dim" style="font-size:11px;word-break:break-all;">${esc(filePath)}</div>
        <div class="lib-modal-grid">
          <div style="display:flex;flex-direction:column;gap:6px;">
            <div class="lib-art-box" id="tm-art-box">
              ${res.artDataUrl ? `<img src="${res.artDataUrl}" />` : '<span>No Art</span>'}
            </div>
            <button class="lib-btn" id="tm-pick-art">Change Art</button>
            <button class="lib-btn danger" id="tm-clear-art">Remove Art</button>
          </div>
          <div class="lib-fields">
            <div class="lib-field full"><label>Title</label><input id="tm-title" value="${esc(tags.title || '')}" /></div>
            <div class="lib-field full"><label>Artist</label><input id="tm-artist" value="${esc(tags.artist || '')}" /></div>
            <div class="lib-field full"><label>Album</label><input id="tm-album" value="${esc(tags.album || '')}" /></div>
            <div class="lib-field"><label>Genre</label><input id="tm-genre" value="${esc(tags.genre || '')}" /></div>
            <div class="lib-field"><label>Year</label><input id="tm-year" value="${esc(tags.year || '')}" /></div>
            <div class="lib-field"><label>Track #</label><input id="tm-track" value="${esc(tags.trackNo || '')}" /></div>
          </div>
        </div>
        <div class="lib-modal-foot">
          <button class="lib-btn" id="tm-cancel">Cancel</button>
          <button class="lib-tab active" id="tm-save">Save Tags</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        backdrop.querySelector('#tm-save')?.click();
      }
    };
    const close = () => {
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
    };
    document.addEventListener('keydown', onKeyDown);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
    backdrop.querySelector('#tm-close').addEventListener('click', close);
    backdrop.querySelector('#tm-cancel').addEventListener('click', close);
    backdrop.querySelector('#tm-pick-art').addEventListener('click', async () => {
      const picked = await lib.pickCoverImage();
      if (picked) {
        artAction = 'set';
        artPath = picked;
        backdrop.querySelector('#tm-art-box').innerHTML = `<span style="padding:6px;text-align:center;">Selected:<br>${esc(picked.split(/[/\\]/).pop())}</span>`;
      }
    });
    backdrop.querySelector('#tm-clear-art').addEventListener('click', () => {
      artAction = 'clear';
      artPath = '';
      backdrop.querySelector('#tm-art-box').innerHTML = `<span>Will Remove</span>`;
    });
    backdrop.querySelector('#tm-save').addEventListener('click', async () => {
      const btn = backdrop.querySelector('#tm-save');
      btn.textContent = 'Saving...';
      btn.disabled = true;
      try {
        const saveRes = await lib.writeTags({
          path: filePath,
          tags: {
            title: backdrop.querySelector('#tm-title').value,
            artist: backdrop.querySelector('#tm-artist').value,
            album: backdrop.querySelector('#tm-album').value,
            genre: backdrop.querySelector('#tm-genre').value,
            year: backdrop.querySelector('#tm-year').value,
            trackNo: backdrop.querySelector('#tm-track').value
          },
          artAction,
          artPath
        });
        if (saveRes && saveRes.errors && saveRes.errors.length) {
          throw new Error(saveRes.errors.map((e) => e.error || String(e)).join('; '));
        }
        snapshot = await lib.getSnapshot();
        render();
        close();
      } catch (err) {
        alert(`Failed to save tags: ${err.message || err}`);
        btn.textContent = 'Save Tags';
        btn.disabled = false;
      }
    });
  }

  async function openBatchTagEditor(filePaths, label) {
    if (!filePaths.length) return;
    const byPath = new Map(snapshot.tracks.map((t) => [t.path, t]));
    const items = filePaths.map((p) => byPath.get(p)).filter(Boolean);
    const shared = (key) => {
      const vals = [...new Set(items.map((x) => x[key] || ''))];
      return vals.length === 1 ? vals[0] : '';
    };

    let artAction = 'keep';
    let artPath = '';

    const backdrop = document.createElement('div');
    backdrop.className = 'lib-modal-backdrop';
    backdrop.innerHTML = `
      <div class="lib-modal">
        <div class="lib-modal-head">
          <span>Batch Edit — ${esc(label)}</span>
          <button class="lib-btn" id="bm-close">✕</button>
        </div>
        <div class="dim" style="font-size:11px;">Blank fields are left unchanged on each track. Individual titles &amp; track numbers are preserved.</div>
        <div class="lib-modal-grid">
          <div style="display:flex;flex-direction:column;gap:6px;">
            <div class="lib-art-box" id="bm-art-box"><span>Keep Existing</span></div>
            <button class="lib-btn" id="bm-pick-art">Set Cover Art</button>
            <button class="lib-btn danger" id="bm-clear-art">Remove Art</button>
          </div>
          <div class="lib-fields">
            <div class="lib-field full"><label>Artist</label><input id="bm-artist" value="${esc(shared('artist'))}" placeholder="Leave blank to keep existing" /></div>
            <div class="lib-field full"><label>Album</label><input id="bm-album" value="${esc(shared('album'))}" placeholder="Leave blank to keep existing" /></div>
            <div class="lib-field"><label>Genre</label><input id="bm-genre" value="${esc(shared('genre'))}" placeholder="Keep existing" /></div>
            <div class="lib-field"><label>Year</label><input id="bm-year" value="${esc(shared('year'))}" placeholder="Keep existing" /></div>
          </div>
        </div>
        <div class="lib-modal-foot">
          <button class="lib-btn" id="bm-cancel">Cancel</button>
          <button class="lib-tab active" id="bm-save">Apply to ${filePaths.length} Tracks</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        backdrop.querySelector('#bm-save')?.click();
      }
    };
    const close = () => {
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
    };
    document.addEventListener('keydown', onKeyDown);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
    backdrop.querySelector('#bm-close').addEventListener('click', close);
    backdrop.querySelector('#bm-cancel').addEventListener('click', close);
    backdrop.querySelector('#bm-pick-art').addEventListener('click', async () => {
      const picked = await lib.pickCoverImage();
      if (picked) {
        artAction = 'set';
        artPath = picked;
        backdrop.querySelector('#bm-art-box').innerHTML = `<span style="padding:6px;text-align:center;">Set to:<br>${esc(picked.split(/[/\\]/).pop())}</span>`;
      }
    });
    backdrop.querySelector('#bm-clear-art').addEventListener('click', () => {
      artAction = 'clear';
      artPath = '';
      backdrop.querySelector('#bm-art-box').innerHTML = `<span>Will Remove</span>`;
    });
    backdrop.querySelector('#bm-save').addEventListener('click', async () => {
      const btn = backdrop.querySelector('#bm-save');
      btn.textContent = 'Applying...';
      btn.disabled = true;
      const tags = {};
      for (const [id, key] of [['#bm-artist', 'artist'], ['#bm-album', 'album'], ['#bm-genre', 'genre'], ['#bm-year', 'year']]) {
        const val = backdrop.querySelector(id).value.trim();
        if (val) tags[key] = val;
      }
      try {
        const res = await lib.writeTagsBatch({ paths: filePaths, tags, artAction, artPath });
        if (res && res.errors && res.errors.length) {
          alert(`Updated ${res.updated.length} track(s), ${res.errors.length} failed.`);
        }
        snapshot = await lib.getSnapshot();
        render();
        close();
      } catch (err) {
        alert(`Batch update failed: ${err.message || err}`);
        btn.textContent = `Apply to ${filePaths.length} Tracks`;
        btn.disabled = false;
      }
    });
  }

  function toggleLibrary() {
    const show = panel.hidden;
    panel.hidden = !show;
    toggleBtn.classList.toggle('active', show);
    if (bridge.saveDeckPrefs) bridge.saveDeckPrefs({ libraryOpen: show });
    if (show) render();
  }

  toggleBtn.addEventListener('click', toggleLibrary);
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      toggleLibrary();
    }
  });

  function isLibraryVisible() {
    return Boolean((document.body.classList.contains('ws-bsp-active') && panel.closest('.ws-leaf-body')) || !panel.hidden);
  }

  lib.onUpdated((snap) => {
    snapshot = snap;
    if (isLibraryVisible()) render();
  });
  lib.onProgress((p) => {
    statusText = p.scanning ? `Scanning ${p.scanned}/${p.total || '?'}...` : '';
    renderStatus();
  });
  window.addEventListener('omnideck:workspace-views', (ev) => {
    const views = ev?.detail?.views || [];
    if (views.includes('library') || isLibraryVisible()) render();
  });

  async function loadSnapshot() {
    if (!lib.getSnapshot) return;
    const snap = await lib.getSnapshot();
    if (snap) {
      snapshot = snap;
      render();
    }
  }

  async function openSpectrumModal(filePath) {
    if (!lib.inspectSpectrum || !filePath) return;
    const list = Array.isArray(snapshot?.tracks) ? snapshot.tracks : [];
    const trk = list.find((t) => t.path === filePath);
    const title = trk ? `${trk.artist || 'Unknown'} — ${trk.title || ''}` : filePath.split(/[\\/]/).pop();
    const backdrop = document.createElement('div');
    backdrop.className = 'lib-modal-backdrop';
    backdrop.innerHTML = `
      <div class="lib-modal" style="width:min(960px,94vw);max-height:90vh;overflow:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="font-size:14px;">🔬 Spectral / Fake-FLAC Inspector — ${esc(title)}</strong>
          <button class="lib-btn" id="spec-close" type="button">✕</button>
        </div>
        <div id="spec-body" style="min-height:220px;display:flex;align-items:center;justify-content:center;opacity:0.8;">
          Analyzing spectrogram &amp; high-frequency shelves via ffmpeg...
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    const close = () => backdrop.remove();
    backdrop.querySelector('#spec-close')?.addEventListener('click', close);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

    const res = await lib.inspectSpectrum(filePath);
    const body = backdrop.querySelector('#spec-body');
    if (!body) return;
    if (!res || !res.ok) {
      body.innerHTML = `<div style="color:#f87171;">Inspection failed: ${esc(res?.error || 'ffmpeg error')}</div>`;
      return;
    }
    const badgeColor = res.severity === 'good' ? '#4ade80' : res.severity === 'warn' ? '#fbbf24' : res.severity === 'bad' ? '#f87171' : '#60a5fa';
    body.style.display = 'block';
    body.style.opacity = '1';
    body.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:10px;padding:8px 10px;border-radius:6px;background:rgba(255,255,255,0.05);border-left:4px solid ${badgeColor};">
        <div>
          <div style="font-weight:700;color:${badgeColor};">${esc(res.verdict)}</div>
          <div style="font-size:11px;opacity:0.75;">Format: ${esc(res.ext)} · Full-band mean ${res.fullMeanDb.toFixed(1)} dB (peak ${res.fullMaxDb.toFixed(1)} dB)</div>
        </div>
        <div class="mono" style="font-size:11px;display:flex;gap:12px;">
          <span>16 kHz+ peak: <b>${res.hi16MaxDb.toFixed(1)} dB</b></span>
          <span>19 kHz+ peak: <b>${res.hi19MaxDb.toFixed(1)} dB</b></span>
        </div>
      </div>
      <img src="${res.imageDataUrl}" alt="Spectrogram" style="width:100%;height:auto;border-radius:6px;border:1px solid rgba(255,255,255,0.12);display:block;" />`;
  }

  async function runBatchAnalysis(paths = [], opts = {}) {
    if (!lib.analyzeBatch) return;
    statusText = paths.length
      ? `Starting full analysis for ${paths.length} track(s)...`
      : 'Starting batch analysis for unscanned tracks...';
    renderStatus();
    try {
      const res = await lib.analyzeBatch({ paths, ...opts });
      if (res && !res.ok && res.error) {
        statusText = `Batch analysis: ${res.error}`;
        renderStatus();
      }
      if (typeof loadSnapshot === 'function') await loadSnapshot();
    } catch (err) {
      statusText = `Batch analysis error: ${err?.message || err}`;
      renderStatus();
    }
  }

  if (lib.onBatchAnalysisProgress) {
    lib.onBatchAnalysisProgress((p) => {
      statusText = p.running
        ? `Analyzing ${p.done}/${p.total}${p.title ? ' — ' + p.title : ''}...`
        : (p.message || '');
      renderStatus();
    });
  }

  async function runBpmKeyScan(paths) {
    if (!lib.analyzeBpmKey || !paths || !paths.length) return;
    statusText = `Starting BPM & Key analysis for ${paths.length} track(s)...`;
    renderStatus();
    let unsub = null;
    if (typeof lib.onBpmKeyProgress === 'function') {
      unsub = lib.onBpmKeyProgress((p) => {
        statusText = `BPM/Key ${p.done}/${p.total}${p.title ? ' — ' + p.title : ''}...`;
        renderStatus();
      });
    }
    try {
      const res = await lib.analyzeBpmKey({ paths });
      statusText = res?.ok
        ? `BPM/Key complete: ${res.updated}/${res.total} updated${res.failed ? `, ${res.failed} failed (${res.lastError || 'err'})` : ''}.`
        : `BPM/Key failed${res?.error ? ': ' + res.error : ''}.`;
      renderStatus();
      if (typeof loadSnapshot === 'function') await loadSnapshot();
      else if (typeof render === 'function') render();
    } catch (err) {
      statusText = `BPM/Key error: ${err?.message || err}`;
      renderStatus();
    } finally {
      if (typeof unsub === 'function') unsub();
    }
  }

  async function runDRScan(paths) {
    if (!lib.analyzeDR || !paths || !paths.length) return;
    statusText = `Starting Dynamic Range (DR) scan for ${paths.length} track(s)...`;
    renderStatus();
    let unsub = null;
    if (typeof lib.onDRProgress === 'function') {
      unsub = lib.onDRProgress((p) => {
        statusText = `DR Scan ${p.done}/${p.total}${p.title ? ' — ' + p.title : ''}...`;
        renderStatus();
      });
    }
    try {
      const res = await lib.analyzeDR({ paths });
      statusText = res?.ok
        ? `DR Scan complete: ${res.updated}/${res.total} updated${res.failed ? `, ${res.failed} failed (${res.lastError || 'err'})` : ''}.`
        : `DR Scan failed${res?.error ? ': ' + res.error : ''}.`;
      renderStatus();
      if (typeof loadSnapshot === 'function') await loadSnapshot();
      else if (typeof render === 'function') render();
    } catch (err) {
      statusText = `DR Scan error: ${err?.message || err}`;
      renderStatus();
    } finally {
      if (typeof unsub === 'function') unsub();
    }
  }

  function runReplayGain(paths, force = true) {
    if (!lib.calculateReplayGain || !paths || !paths.length) return;
    statusText = `Starting ReplayGain for ${paths.length} track(s)...`;
    renderStatus();
    lib.calculateReplayGain({ paths, force });
  }

  if (lib.onReplayGainProgress) {
    lib.onReplayGainProgress((p) => {
      statusText = p.running
        ? `ReplayGain ${p.done}/${p.total}${p.file ? ' — ' + p.file : ''}...`
        : (p.message || '');
      renderStatus();
    });
  }


  let hydratedPrefs = null;
  let snapshotLoaded = false;
  let selectionRestored = false;

  function applySelectionIfReady() {
    if (!hydratedPrefs || !snapshotLoaded || selectionRestored) return;
    selectionRestored = true;
    if (hydratedPrefs.rememberLibrarySelection !== false) {
      if (typeof hydratedPrefs.libraryView === 'string' && hydratedPrefs.libraryView) {
        smartView = hydratedPrefs.libraryView;
      }
      if (typeof hydratedPrefs.libraryArtist === 'string' && hydratedPrefs.libraryArtist) {
        selectedArtist = hydratedPrefs.libraryArtist;
      }
      if (typeof hydratedPrefs.libraryAlbum === 'string' && hydratedPrefs.libraryAlbum) {
        selectedAlbum = hydratedPrefs.libraryAlbum;
      }
      if (typeof hydratedPrefs.librarySearch === 'string') {
        searchQuery = hydratedPrefs.librarySearch;
        const inp = panel.querySelector('#lib-search');
        if (inp) inp.value = searchQuery;
      }
    }
    render();
    // Scroll restored artist/album selections into view
    panel.querySelectorAll('#lib-artists .lib-item.active, #lib-albums .lib-item.active').forEach((el) => {
      try { el.scrollIntoView({ block: 'nearest' }); } catch {}
    });
  }

  function applyHydratedPrefs(p) {
    if (!p || hydratedPrefs) return;
    hydratedPrefs = p;
    if (typeof p.libraryHeight === 'number' && p.libraryHeight >= 160) {
      panel.style.setProperty('--lib-height', `${Math.round(p.libraryHeight)}px`);
      panel.style.height = `${Math.round(p.libraryHeight)}px`;
    }
    if (!document.body.classList.contains('ws-bsp-active')) {
      const wantOpen = Boolean(p.libraryOpen);
      panel.hidden = !wantOpen;
      toggleBtn.classList.toggle('active', wantOpen);
    }
    applySelectionIfReady();
  }
  window.__syncLibraryFromPrefs = applyHydratedPrefs;

  buildShell();
  (function initSortAndKeyNav() {
    if (!document.getElementById('lib-sort-nav-css')) {
      const st = document.createElement('style');
      st.id = 'lib-sort-nav-css';
      st.textContent = `
        .lib-track-head { font-size: 11px; font-weight: 600; opacity: 0.85; user-select: none; }
        .lib-track-head > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .lib-sort-col { cursor: pointer; white-space: nowrap; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .lib-sort-col:hover, .lib-sort-col.active { color: var(--accent, #6ee7b7); opacity: 1; }
        #lib-tracks:focus { outline: 1px solid rgba(110,231,183,0.35); outline-offset: -1px; }
      `;
      document.head.appendChild(st);
    }

    const head = panel.querySelector('#lib-track-head');
    if (head) {
      head.addEventListener('click', (e) => {
        const col = e.target.closest('.lib-sort-col');
        if (!col) return;
        const k = col.dataset.sort;
        if (sortKey !== k) {
          sortKey = k;
          sortDir = (k === 'plays' || k === 'duration') ? 'desc' : 'asc';
        } else if (sortDir === 'asc') {
          sortDir = 'desc';
        } else {
          sortKey = 'default';
          sortDir = 'asc';
        }
        localStorage.setItem('bc_lib_sort_key', sortKey);
        localStorage.setItem('bc_lib_sort_dir', sortDir);
        render();
      });
    }

    const tracksList = panel.querySelector('#lib-tracks');
    if (tracksList) {
      tracksList.addEventListener('keydown', (e) => {
        if (!visibleTracksCache.length) return;
        const maxIdx = visibleTracksCache.length - 1;

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          selectedPaths.clear();
          visibleTracksCache.forEach((t) => selectedPaths.add(t.path));
          updateSelectionUi();
          return;
        }

        if (e.key === 'Enter') {
          e.preventDefault();
          const targets = selectedPaths.size
            ? visibleTracksCache.filter((t) => selectedPaths.has(t.path)).map((t) => t.path)
            : [visibleTracksCache[Math.max(0, lastClickedIndex)]?.path].filter(Boolean);
          if (targets.length) sendToDeck(targets, 'play');
          return;
        }

        let nextIdx = null;
        if (e.key === 'ArrowDown') nextIdx = lastClickedIndex < 0 ? 0 : Math.min(maxIdx, lastClickedIndex + 1);
        else if (e.key === 'ArrowUp') nextIdx = lastClickedIndex < 0 ? 0 : Math.max(0, lastClickedIndex - 1);
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = maxIdx;
        if (nextIdx === null) return;

        e.preventDefault();
        const targetTrack = visibleTracksCache[nextIdx];
        if (!targetTrack) return;

        if (e.shiftKey && lastClickedIndex >= 0) {
          selectedPaths.add(targetTrack.path);
        } else {
          selectedPaths.clear();
          selectedPaths.add(targetTrack.path);
        }
        lastClickedIndex = nextIdx;
        updateSelectionUi();
        const rowEl = tracksList.querySelector(`.lib-track-row[data-idx="${nextIdx}"]`);
        if (rowEl) rowEl.scrollIntoView({ block: 'nearest' });
      });
    }
  })();
  if (window.__deckPrefsHydrated) {
    applyHydratedPrefs(window.__deckPrefsHydrated);
  }
  lib.getSnapshot().then((snap) => {
    snapshot = snap;
    snapshotLoaded = true;
    if (hydratedPrefs) applySelectionIfReady();
    else render();
  });
})();
