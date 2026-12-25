(function () {
  const bridge = window.deckBridge;
  if (!bridge || !bridge.library) return;
  const lib = bridge.library;

  const panel = document.getElementById('library-panel');
  const toggleBtn = document.getElementById('library-toggle-btn');
  if (!panel || !toggleBtn) return;

  let snapshot = { watchDirs: [], tracks: [], playlists: [], smartPlaylists: [], lastScanAt: 0, scanning: false };
  let smartView = 'all'; // all | recent | most | played | never | duplicates | playlists | sp:<id>
  let selectedArtist = '__ALL__';
  let selectedAlbum = '__ALL__';
  let searchQuery = '';
  let duplicateGroups = [];
  let statusText = '';
  let selectedPaths = new Set();
  let lastClickedIndex = -1;
  let visibleTracksCache = [];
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

  function buildShell() {
    panel.innerHTML = `
      <div class="lib-resize-handle" id="lib-resize-handle" title="Drag to resize Library panel"></div>
      <div class="lib-topbar">
        <input class="lib-search" id="lib-search" type="search" placeholder="Search title, artist, album, genre, codec..." />
        <button class="lib-btn" id="lib-open-prefs" title="Manage watched folders, rescan, and library settings (Ctrl+P)">⚙ Settings</button>
        <span class="lib-status" id="lib-status"></span>
      </div>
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
          <div class="lib-track-row lib-track-head" id="lib-track-head">
            <span class="lib-sort-col" data-sort="title">Title</span>
            <span class="lib-sort-col" data-sort="artist">Artist</span>
            <span class="lib-sort-col" data-sort="genre">Genre</span>
            <span class="lib-sort-col" data-sort="duration">Time</span>
            <span class="lib-sort-col" data-sort="codec">Fmt</span>
            <span class="lib-sort-col" data-sort="plays">Plays</span>
            <span></span>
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

  function renderSmartBar() {
    const bar = panel.querySelector('#lib-smartbar');
    const builtIn = [
      ['all', 'All Tracks'],
      ['recent', 'Recently Added'],
      ['most', 'Most Played'],
      ['played', 'Recently Played'],
      ['never', 'Never Played'],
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
    if (smartView === 'recent') {
      list.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    } else if (smartView === 'most') {
      list = list.filter((t) => (t.playCount || 0) > 0).sort((a, b) => (b.playCount || 0) - (a.playCount || 0));
    } else if (smartView === 'played') {
      list = list.filter((t) => (t.lastPlayedAt || 0) > 0).sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0));
    } else if (smartView === 'never') {
      list = list.filter((t) => !(t.playCount > 0));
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
      list = list.filter((t) =>
        `${t.title} ${t.artist} ${t.album} ${t.genre} ${t.codec} ${t.year}`.toLowerCase().includes(searchQuery)
      );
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
        a.artist.localeCompare(b.artist) ||
        a.album.localeCompare(b.album) ||
        (parseInt(a.trackNo, 10) || 0) - (parseInt(b.trackNo, 10) || 0) ||
        a.title.localeCompare(b.title)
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
  }

  function render() {
    renderStatus();
    renderSmartBar();

    const artistsEl = panel.querySelector('#lib-artists');
    const albumsEl = panel.querySelector('#lib-albums');
    const tracksEl = panel.querySelector('#lib-tracks');
    const countsEl = panel.querySelector('#lib-counts');

    if (smartView === 'playlists') {
      const pls = (snapshot.playlists || []).filter((pl) =>
        !searchQuery || pl.name.toLowerCase().includes(searchQuery) || pl.path.toLowerCase().includes(searchQuery)
      );
      artistsEl.innerHTML = `<div class="lib-item active">M3U / M3U8</div>`;
      albumsEl.innerHTML = `<div class="lib-item active">${pls.length} playlist(s)</div>`;
      tracksEl.innerHTML = pls.length
        ? pls.map((pl) => `
            <div class="lib-track-row" data-m3u="${esc(pl.path)}">
              <span class="ell" title="${esc(pl.path)}">🎵 ${esc(pl.name)}</span>
              <span class="ell dim">${esc(pl.path.split(/[/\\]/).slice(-2, -1)[0] || '')}</span>
              <span class="dim">Playlist</span>
              <span class="dim">${pl.trackCount} trk</span>
              <span class="dim">M3U</span>
              <span></span>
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
      artistsEl.innerHTML = `<div class="lib-item active">Duplicate Scan</div>`;
      albumsEl.innerHTML = `<div class="lib-item active">${duplicateGroups.length} group(s)</div>`;
      tracksEl.innerHTML = duplicateGroups.length
        ? duplicateGroups.map((g) => `
            <div class="lib-dupe-group">
              <div class="lib-dupe-head">${esc(g.reason)} (${g.tracks.length} files)</div>
              ${g.tracks.map((t) => `
                <div class="lib-track-row" data-path="${esc(t.path)}">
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

    const base = getBaseTracks();

    // Artists pane
    const artistCounts = new Map();
    for (const t of base) artistCounts.set(t.artist, (artistCounts.get(t.artist) || 0) + 1);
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
            { label: `🏷 Batch Edit Artist Tags & Art (${paths.length})`, action: () => openBatchTagEditor(paths, `Artist: ${art}`) }
          ]);
        });
      }
    });

    // Albums pane
    const albumSource = selectedArtist === '__ALL__' ? base : base.filter((t) => t.artist === selectedArtist);
    const albumCounts = new Map();
    for (const t of albumSource) albumCounts.set(t.album, (albumCounts.get(t.album) || 0) + 1);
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

    // Tracks pane
    const filtered = getFilteredTracks();
    visibleTracksCache = filtered.slice(0, 500);
    tracksEl.innerHTML = visibleTracksCache.length
      ? visibleTracksCache.map((t, idx) => `
          <div class="lib-track-row ${selectedPaths.has(t.path) ? 'selected' : ''}" data-path="${esc(t.path)}" data-idx="${idx}">
            <span class="ell" title="${esc(t.title)} — ${esc(t.album)}">${esc(t.title)}</span>
            <span class="ell dim">${esc(t.artist)}</span>
            <span class="ell dim" title="${esc(t.genre || '')}">${esc(t.genre || '—')}</span>
            <span class="dim">${fmtTime(t.duration)}</span>
            <span class="dim">${esc(t.codec)}</span>
            <span class="dim" title="Play count">▶${t.playCount || 0}</span>
            <span class="lib-row-actions">
              <button data-act="play" title="Play Now">▶</button>
              <button data-act="next" title="Play Next">⏭</button>
              <button data-act="queue" title="Add to Queue">+</button>
              <button data-act="tags" title="Edit Tags & Art">🏷</button>
            </span>
          </div>
        `).join('')
      : `<div style="padding:14px;color:#9ca3af;">${!snapshot.watchDirs.length ? 'No watched folders configured — open <b>⚙ Settings (Ctrl+P)</b> to add your music folder.' : 'No matching tracks.'}</div>`;

    updateSortHeaders();
    wireTrackActions(tracksEl);
    countsEl.textContent = `Showing ${visibleTracksCache.length}${filtered.length > visibleTracksCache.length ? ` of ${filtered.length}` : ''} tracks (${snapshot.tracks.length} total)`;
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

  lib.onUpdated((snap) => {
    snapshot = snap;
    if (!panel.hidden) render();
  });
  lib.onProgress((p) => {
    statusText = p.scanning ? `Scanning ${p.scanned}/${p.total || '?'}...` : '';
    renderStatus();
  });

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
    const wantOpen = Boolean(p.libraryOpen);
    panel.hidden = !wantOpen;
    toggleBtn.classList.toggle('active', wantOpen);
    applySelectionIfReady();
  }
  window.__syncLibraryFromPrefs = applyHydratedPrefs;

  buildShell();
  (function initSortAndKeyNav() {
    if (!document.getElementById('lib-sort-nav-css')) {
      const st = document.createElement('style');
      st.id = 'lib-sort-nav-css';
      st.textContent = `
        .lib-track-head { font-size: 11px; font-weight: 600; opacity: 0.85; border-bottom: 1px solid rgba(255,255,255,0.12); background: rgba(0,0,0,0.22); user-select: none; }
        .lib-sort-col { cursor: pointer; white-space: nowrap; }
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
