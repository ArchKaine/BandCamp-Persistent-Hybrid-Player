(function () {
  const bridge = window.deckBridge;
  if (!bridge) return;

  let activeTab = 'library';
  let backdrop = null;
  let libSnap = { watchDirs: [], tracks: [], playlists: [], lastScanAt: 0 };
  let desktopSettings = {};
  let pmStatus = {};
  let statusMsg = '';

  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function ensureModal() {
    if (backdrop) return backdrop;
    backdrop = document.createElement('div');
    backdrop.className = 'prefs-backdrop';
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <div class="prefs-modal" role="dialog" aria-modal="true" aria-label="Studio Deck Preferences">
        <div class="prefs-head">
          <span>Studio Deck Preferences</span>
          <button class="lib-btn" id="prefs-close-x">✕</button>
        </div>
        <div class="prefs-body">
          <nav class="prefs-sidebar" id="prefs-sidebar">
            <button class="prefs-nav-btn" data-tab="library">Media Library</button>
            <button class="prefs-nav-btn" data-tab="theme">Appearance &amp; Theme</button>
            <button class="prefs-nav-btn" data-tab="audio">Audio &amp; Sync</button>
            <button class="prefs-nav-btn" data-tab="visualizer">Visualizer &amp; projectM</button>
            <button class="prefs-nav-btn" data-tab="desktop">Desktop &amp; Updates</button>
          </nav>
          <div class="prefs-pane" id="prefs-pane"></div>
        </div>
        <div class="prefs-foot">
          <span class="prefs-hint" id="prefs-status"></span>
          <button class="lib-tab active" id="prefs-done">Close (Esc)</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const close = () => { backdrop.hidden = true; };
    backdrop.querySelector('#prefs-close-x').addEventListener('click', close);
    backdrop.querySelector('#prefs-done').addEventListener('click', close);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

    backdrop.querySelector('#prefs-sidebar').addEventListener('click', (e) => {
      const btn = e.target.closest('.prefs-nav-btn');
      if (!btn) return;
      activeTab = btn.dataset.tab;
      renderPane();
    });

    return backdrop;
  }

  async function refreshData() {
    try {
      if (bridge.library) libSnap = await bridge.library.getSnapshot();
    } catch {}
    try {
      if (bridge.getSettings) desktopSettings = (await bridge.getSettings()) || {};
    } catch {}
    try {
      if (bridge.getProjectMStatus) pmStatus = (await bridge.getProjectMStatus()) || {};
    } catch {}
  }

  function setStatus(msg) {
    statusMsg = msg || '';
    if (backdrop) {
      const el = backdrop.querySelector('#prefs-status');
      if (el) el.textContent = statusMsg;
    }
  }

  function renderPane() {
    if (!backdrop) return;
    backdrop.querySelectorAll('.prefs-nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === activeTab);
    });
    const pane = backdrop.querySelector('#prefs-pane');
    const hooks = window.__deckPrefsHooks || {};
    const dPrefs = hooks.getPrefs ? hooks.getPrefs() : {};

    if (activeTab === 'library') {
      const lastScan = libSnap.lastScanAt ? new Date(libSnap.lastScanAt).toLocaleString() : 'Never';
      pane.innerHTML = `
        <div class="prefs-section">
          <div class="prefs-section-title">Watched Music Folders</div>
          <div class="prefs-hint">Folders listed here are indexed incrementally via mutagen and watched automatically for changes.</div>
          <div class="prefs-folder-list" id="prefs-folders">
            ${(libSnap.watchDirs || []).length
              ? libSnap.watchDirs.map((d) => `
                  <div class="prefs-folder-row">
                    <span title="${esc(d)}">${esc(d)}</span>
                    <button class="lib-btn danger" data-rm-dir="${esc(d)}">Remove</button>
                  </div>
                `).join('')
              : `<div class="prefs-hint">No watched folders configured yet.</div>`}
          </div>
          <div class="prefs-row">
            <button class="lib-tab active" id="p-add-folder">+ Add Watch Folder</button>
            <button class="lib-btn" id="p-rescan">Rescan Now</button>
            <button class="lib-btn" id="p-prune">Prune Missing Files</button>
          </div>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Library Index</div>
          <div class="prefs-hint">
            <b>${(libSnap.tracks || []).length}</b> indexed tracks ·
            <b>${(libSnap.playlists || []).length}</b> discovered M3U playlists<br>
            Last scan: ${esc(lastScan)}
          </div>
        </div>
      `;

      pane.querySelector('#p-add-folder').addEventListener('click', async () => {
        if (!bridge.library) return;
        setStatus('Scanning added folder...');
        libSnap = await bridge.library.addWatchFolder();
        setStatus('Watch folder added.');
        renderPane();
      });
      pane.querySelector('#p-rescan').addEventListener('click', async () => {
        if (!bridge.library) return;
        setStatus('Rescanning library...');
        libSnap = await bridge.library.rescan();
        setStatus('Library rescan complete.');
        renderPane();
      });
      pane.querySelector('#p-prune').addEventListener('click', async () => {
        if (!bridge.library) return;
        const res = await bridge.library.pruneMissing();
        libSnap = res.snapshot;
        setStatus(res.removed ? `Pruned ${res.removed} missing file(s).` : 'No missing files found.');
        renderPane();
      });
      pane.querySelectorAll('button[data-rm-dir]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          libSnap = await bridge.library.removeWatchFolder(btn.dataset.rmDir);
          setStatus('Folder removed from watch list.');
          renderPane();
        });
      });
      return;
    }

    if (activeTab === 'theme') {
      const mode = dPrefs.themeMode || (dPrefs.adaptiveAccent === false ? 'static' : 'sync-browser');
      pane.innerHTML = `
        <div class="prefs-section">
          <div class="prefs-section-title">Bandcamp Browser ↔ Studio Deck Theme Sync</div>
          <div class="prefs-row">
            <span>Theme Source</span>
            <select class="prefs-select" id="p-theme-mode">
              <option value="sync-browser" ${mode === 'sync-browser' ? 'selected' : ''}>Sync with Bandcamp Browser (Live Palette)</option>
              <option value="accent-only" ${mode === 'accent-only' ? 'selected' : ''}>Adaptive Accent Only (Dark Studio Chrome)</option>
              <option value="static" ${mode === 'static' ? 'selected' : ''}>Static Studio Dark</option>
            </select>
          </div>
          <div class="prefs-hint">
            <b>Sync with Bandcamp Browser</b> updates the Studio Deck's accent and surface tinting live whenever you navigate to a new artist or release page in the Electron Bandcamp browser—even before starting playback.
          </div>
        </div>
      `;
      pane.querySelector('#p-theme-mode').addEventListener('change', (e) => {
        const next = e.target.value;
        if (hooks.updatePrefs) {
          hooks.updatePrefs({
            themeMode: next,
            adaptiveAccent: next !== 'static'
          });
        }
        setStatus(`Theme mode set to ${next}.`);
      });
      return;
    }

    if (activeTab === 'audio') {
      const exclusive = dPrefs.exclusiveAudioSync !== false;
      pane.innerHTML = `
        <div class="prefs-section">
          <div class="prefs-section-title">Browser ↔ Studio Deck Audio Handoff</div>
          <label class="prefs-check">
            <input type="checkbox" id="p-exclusive-sync" ${exclusive ? 'checked' : ''} />
            <span>Exclusive playback ownership (auto-pause the other window immediately)</span>
          </label>
          <div class="prefs-hint">
            Prevents overlapping audio when switching between Bandcamp browser streams and local Media Library playback in the Studio Deck.
          </div>
        </div>
      `;
      pane.querySelector('#p-exclusive-sync').addEventListener('change', (e) => {
        const val = Boolean(e.target.checked);
        if (hooks.updatePrefs) hooks.updatePrefs({ exclusiveAudioSync: val });
        setStatus(val ? 'Exclusive audio handoff enabled.' : 'Exclusive audio handoff disabled.');
      });
      return;
    }

    if (activeTab === 'visualizer') {
      const vizMode = dPrefs.vizMode || 'spectrum';
      const peakHold = Boolean(dPrefs.peakHold);
      pane.innerHTML = `
        <div class="prefs-section">
          <div class="prefs-section-title">Built-In Visualizer</div>
          <div class="prefs-row">
            <span>Mode</span>
            <select class="prefs-select" id="p-viz-mode">
              <option value="spectrum" ${vizMode === 'spectrum' ? 'selected' : ''}>Spectrum</option>
              <option value="mirror" ${vizMode === 'mirror' ? 'selected' : ''}>Mirror</option>
              <option value="scope" ${vizMode === 'scope' ? 'selected' : ''}>Oscilloscope</option>
              <option value="off" ${vizMode === 'off' ? 'selected' : ''}>Off</option>
            </select>
          </div>
          <label class="prefs-check">
            <input type="checkbox" id="p-peak-hold" ${peakHold ? 'checked' : ''} />
            <span>Show spectrum peak-hold bars</span>
          </label>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">projectM &amp; PipeWire</div>
          <div class="prefs-hint">Status: <b>${esc(pmStatus.running ? 'Running' : (pmStatus.available ? 'Detected' : 'Not detected'))}</b>${pmStatus.binaryPath ? ` (${esc(pmStatus.binaryPath)})` : ''}</div>
          <div class="prefs-row">
            <button class="lib-tab active" id="p-pm-toggle">${pmStatus.running ? 'Close projectM' : 'Launch projectM'}</button>
            <button class="lib-btn" id="p-pm-rescan">Rescan</button>
            <button class="lib-btn" id="p-pm-bin">Pick Binary</button>
            <button class="lib-btn" id="p-pm-presets">Preset Folder</button>
            <button class="lib-btn" id="p-qpw">Open qpwgraph</button>
          </div>
        </div>
      `;
      pane.querySelector('#p-viz-mode').addEventListener('change', (e) => {
        if (hooks.updatePrefs) hooks.updatePrefs({ vizMode: e.target.value });
      });
      pane.querySelector('#p-peak-hold').addEventListener('change', (e) => {
        if (hooks.updatePrefs) hooks.updatePrefs({ peakHold: Boolean(e.target.checked) });
      });
      pane.querySelector('#p-pm-toggle').addEventListener('click', async () => {
        pmStatus = await bridge.toggleProjectM();
        renderPane();
      });
      pane.querySelector('#p-pm-rescan').addEventListener('click', async () => {
        pmStatus = await bridge.rescanProjectM();
        renderPane();
      });
      pane.querySelector('#p-pm-bin').addEventListener('click', async () => {
        await bridge.pickProjectMBinary();
        pmStatus = await bridge.getProjectMStatus();
        renderPane();
      });
      pane.querySelector('#p-pm-presets').addEventListener('click', () => bridge.openPresetFolder());
      pane.querySelector('#p-qpw').addEventListener('click', () => bridge.openQpwgraph());
      return;
    }

    if (activeTab === 'desktop') {
      const sleepKey = 'preventSleep' in desktopSettings ? 'preventSleep' : 'preventSleepWhilePlaying';
      const notifKey = 'notifications' in desktopSettings ? 'notifications' : 'trackNotifications';
      const scKey = 'globalShortcuts' in desktopSettings ? 'globalShortcuts' : 'enableGlobalShortcuts';
      pane.innerHTML = `
        <div class="prefs-section">
          <div class="prefs-section-title">Desktop Integration</div>
          <label class="prefs-check">
            <input type="checkbox" id="p-sleep" ${desktopSettings[sleepKey] ? 'checked' : ''} />
            <span>Prevent system sleep while playing</span>
          </label>
          <label class="prefs-check">
            <input type="checkbox" id="p-notif" ${desktopSettings[notifKey] ? 'checked' : ''} />
            <span>Show desktop track-change notifications</span>
          </label>
          <label class="prefs-check">
            <input type="checkbox" id="p-shortcuts" ${desktopSettings[scKey] !== false ? 'checked' : ''} />
            <span>Enable global keyboard shortcuts</span>
          </label>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Bandcamp &amp; Updates</div>
          <div class="prefs-row">
            <button class="lib-btn" id="p-show-bc">Show Bandcamp Browser</button>
            <button class="lib-btn" id="p-check-upd">Check for Script Updates</button>
          </div>
        </div>
      `;
      const bindToggle = (id, key) => {
        pane.querySelector(id).addEventListener('change', async (e) => {
          const next = await bridge.updateSettings({ [key]: Boolean(e.target.checked) });
          if (next) desktopSettings = next;
          setStatus('Desktop setting saved.');
        });
      };
      bindToggle('#p-sleep', sleepKey);
      bindToggle('#p-notif', notifKey);
      bindToggle('#p-shortcuts', scKey);
      pane.querySelector('#p-show-bc').addEventListener('click', () => bridge.showBrowser());
      pane.querySelector('#p-check-upd').addEventListener('click', () => {
        bridge.checkUpdates();
        setStatus('Checking GitHub for updates...');
      });
    }
  }

  async function openPreferences(tab) {
    if (tab) activeTab = tab;
    ensureModal();
    setStatus('');
    await refreshData();
    backdrop.hidden = false;
    renderPane();
  }

  window.openDeckPreferences = openPreferences;

  const tbBtn = document.getElementById('tb-prefs-btn');
  if (tbBtn) tbBtn.addEventListener('click', () => openPreferences());

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      if (backdrop && !backdrop.hidden) backdrop.hidden = true;
      else openPreferences();
    } else if (e.key === 'Escape' && backdrop && !backdrop.hidden) {
      backdrop.hidden = true;
    }
  });
})();
