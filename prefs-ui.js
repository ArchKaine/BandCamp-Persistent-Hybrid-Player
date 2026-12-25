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
          <div class="prefs-section-title">Session Behavior</div>
          <label class="prefs-check">
            <input type="checkbox" id="p-remember-lib-sel" ${dPrefs.rememberLibrarySelection !== false ? 'checked' : ''} />
            <span>Remember selected view, artist, album, and search across sessions</span>
          </label>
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

      pane.querySelector('#p-remember-lib-sel').addEventListener('change', (e) => {
        const val = Boolean(e.target.checked);
        if (hooks.updatePrefs) hooks.updatePrefs({ rememberLibrarySelection: val });
        setStatus(val ? 'Library selection will be restored on launch.' : 'Library will open on All Tracks on launch.');
      });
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
      const preset = dPrefs.themePreset || 'studio-matte';
      const locked = Boolean(dPrefs.themeLocked);
      pane.innerHTML = `
        <div class="prefs-section">
          <div class="prefs-section-title">Skin &amp; Color Scheme</div>
          <div class="prefs-row">
            <span>Deck Theme / Skin</span>
            <select class="prefs-select" id="p-theme-preset">
              <option value="studio-matte" ${preset === 'studio-matte' ? 'selected' : ''}>Studio Matte (Default)</option>
              <option value="bento-dark" ${preset === 'bento-dark' ? 'selected' : ''}>Winamp Bento (Dark)</option>
              <option value="bento-silver" ${preset === 'bento-silver' ? 'selected' : ''}>Winamp Bento (Silver)</option>
              <option value="winamp-classic" ${preset === 'winamp-classic' ? 'selected' : ''}>Winamp Classic 2.x</option>
              <option value="winamp-modern" ${preset === 'winamp-modern' ? 'selected' : ''}>Winamp Modern (Cobalt)</option>
              <option value="winamp-mmd3" ${preset === 'winamp-mmd3' ? 'selected' : ''}>Winamp MMD3 (Graphite &amp; Orange)</option>
              <option value="amber-studio" ${preset === 'amber-studio' ? 'selected' : ''}>Amber Studio</option>
              <option value="matrix" ${preset === 'matrix' ? 'selected' : ''}>Matrix (Phosphor Green)</option>
              <option value="solarized-dark" ${preset === 'solarized-dark' ? 'selected' : ''}>Solarized Dark</option>
              <option value="mono-graphite" ${preset === 'mono-graphite' ? 'selected' : ''}>Mono Graphite (Neutral Charcoal)</option>
              <option value="obsidian-crimson" ${preset === 'obsidian-crimson' ? 'selected' : ''}>Obsidian &amp; Crimson</option>
              <option value="gruvbox-dark" ${preset === 'gruvbox-dark' ? 'selected' : ''}>Gruvbox Dark (Warm Retro)</option>
              <option value="espresso-gold" ${preset === 'espresso-gold' ? 'selected' : ''}>Espresso &amp; Brass</option>
              <option value="forest-moss" ${preset === 'forest-moss' ? 'selected' : ''}>Forest Moss</option>
              <option value="velvet-plum" ${preset === 'velvet-plum' ? 'selected' : ''}>Velvet Plum</option>
              <option value="rose-pine" ${preset === 'rose-pine' ? 'selected' : ''}>Rosé Pine</option>
            </select>
          </div>
          <div class="prefs-row">
            <label><input type="checkbox" id="p-theme-locked" ${locked ? 'checked' : ''} /> Lock to selected theme (ignore Bandcamp page colors)</label>
          </div>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Bandcamp Browser ↔ Studio Deck Theme Sync</div>
          <div class="prefs-row">
            <span>Theme Source</span>
            <select class="prefs-select" id="p-theme-mode" ${locked ? 'disabled' : ''}>
              <option value="sync-browser" ${mode === 'sync-browser' ? 'selected' : ''}>Sync with Bandcamp Browser (Live Palette)</option>
              <option value="accent-only" ${mode === 'accent-only' ? 'selected' : ''}>Adaptive Accent Only (Keep Selected Skin Chrome)</option>
              <option value="static" ${mode === 'static' ? 'selected' : ''}>Static (Use Selected Skin Accent)</option>
            </select>
          </div>
          <div class="prefs-hint">
            Enable <b>Lock to selected theme</b> to keep your chosen Winamp skin or color scheme fixed at all times. Uncheck it to let Bandcamp release pages tint the accent or surface live.
          </div>
        </div>
      `;

      const modeSel = pane.querySelector('#p-theme-mode');
      pane.querySelector('#p-theme-preset').addEventListener('change', (e) => {
        const nextPreset = e.target.value;
        if (hooks.updatePrefs) hooks.updatePrefs({ themePreset: nextPreset });
        setStatus(`Theme preset set to ${nextPreset}.`);
      });
      pane.querySelector('#p-theme-locked').addEventListener('change', (e) => {
        const nextLocked = e.target.checked;
        if (modeSel) modeSel.disabled = nextLocked;
        if (hooks.updatePrefs) hooks.updatePrefs({ themeLocked: nextLocked });
        setStatus(nextLocked ? 'Theme locked.' : 'Theme unlocked (Bandcamp sync enabled).');
      });
      modeSel.addEventListener('change', (e) => {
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
      const rgMode = dPrefs.replayGainMode || 'off';
      const rgPreamp = Number(dPrefs.replayGainPreamp || 0);
      const rgUntaggedPreamp = Number(dPrefs.replayGainUntaggedPreamp || 0);
      const rgClip = dPrefs.replayGainPreventClip !== false;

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
        <div class="prefs-section">
          <div class="prefs-section-title">Audio Output Device</div>
          <div class="prefs-row">
            <span>Output Device</span>
            <select class="prefs-select" id="p-audio-sink" style="flex:1;max-width:280px;">
              <option value="">System Default</option>
            </select>
            <button class="lib-btn" id="p-refresh-sinks">Refresh</button>
          </div>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">ReplayGain (Local Tracks)</div>
          <div class="prefs-row">
            <span>Mode</span>
            <select class="prefs-select" id="p-rg-mode">
              <option value="off" ${rgMode === 'off' ? 'selected' : ''}>Off</option>
              <option value="track" ${rgMode === 'track' ? 'selected' : ''}>Track Gain</option>
              <option value="album" ${rgMode === 'album' ? 'selected' : ''}>Album Gain</option>
            </select>
          </div>
          <div class="prefs-row">
            <span>Preamp (Tagged)</span>
            <input type="range" id="p-rg-preamp" min="-12" max="12" step="0.5" value="${rgPreamp}" style="flex:1;max-width:200px;" />
            <span id="p-rg-preamp-val" style="min-width:52px;text-align:right;">${rgPreamp >= 0 ? '+' : ''}${rgPreamp.toFixed(1)} dB</span>
          </div>
          <div class="prefs-row">
            <span>Preamp (Untagged)</span>
            <input type="range" id="p-rg-untagged-preamp" min="-12" max="12" step="0.5" value="${rgUntaggedPreamp}" style="flex:1;max-width:200px;" />
            <span id="p-rg-untagged-preamp-val" style="min-width:52px;text-align:right;">${rgUntaggedPreamp >= 0 ? '+' : ''}${rgUntaggedPreamp.toFixed(1)} dB</span>
          </div>
          <label class="prefs-check">
            <input type="checkbox" id="p-rg-clip" ${rgClip ? 'checked' : ''} />
            <span>Prevent clipping using ReplayGain peak tags</span>
          </label>
          <div class="prefs-row" style="margin-top:8px;gap:6px;flex-wrap:wrap;">
            <button class="lib-btn" id="p-rg-scan-missing">Analyze Missing</button>
            <button class="lib-btn" id="p-rg-scan-all">Recalculate All</button>
            <button class="lib-btn" id="p-rg-cancel" disabled>Cancel</button>
          </div>
          <div class="prefs-hint" id="p-rg-progress">
            Calculates EBU R128 Track &amp; Album gain/peak via ffmpeg and writes standard ReplayGain tags to your local files.
          </div>
        </div>
      `;

      pane.querySelector('#p-exclusive-sync').addEventListener('change', (e) => {
        const val = Boolean(e.target.checked);
        if (hooks.updatePrefs) hooks.updatePrefs({ exclusiveAudioSync: val });
        setStatus(val ? 'Exclusive audio handoff enabled.' : 'Exclusive audio handoff disabled.');
      });

      async function populateSinks() {
        const sel = pane.querySelector('#p-audio-sink');
        if (!sel || !navigator.mediaDevices?.enumerateDevices) return;
        const current = dPrefs.audioSinkId || '';
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const outputs = devices.filter((d) => d.kind === 'audiooutput');
          sel.innerHTML = '<option value="">System Default</option>' + outputs
            .filter((d) => d.deviceId && d.deviceId !== 'default')
            .map((d, i) => `<option value="${d.deviceId.replace(/"/g, '&quot;')}" ${d.deviceId === current ? 'selected' : ''}>${(d.label || `Output Device ${i + 1}`).replace(/</g, '&lt;')}</option>`)
            .join('');
          sel.value = current;
        } catch {}
      }
      populateSinks();

      pane.querySelector('#p-refresh-sinks').addEventListener('click', populateSinks);
      pane.querySelector('#p-audio-sink').addEventListener('change', (e) => {
        const val = e.target.value || '';
        if (hooks.updatePrefs) hooks.updatePrefs({ audioSinkId: val });
        if (window.__applyDeckAudioPrefs) window.__applyDeckAudioPrefs({ audioSinkId: val });
        setStatus(val ? 'Audio output device updated.' : 'Using system default audio output.');
      });

      pane.querySelector('#p-rg-mode').addEventListener('change', (e) => {
        const val = e.target.value;
        if (hooks.updatePrefs) hooks.updatePrefs({ replayGainMode: val });
        if (window.__applyDeckAudioPrefs) window.__applyDeckAudioPrefs({ replayGainMode: val });
        setStatus(`ReplayGain set to ${val}.`);
      });

      pane.querySelector('#p-rg-preamp').addEventListener('input', (e) => {
        const val = Number(e.target.value) || 0;
        const lbl = pane.querySelector('#p-rg-preamp-val');
        if (lbl) lbl.textContent = `${val >= 0 ? '+' : ''}${val.toFixed(1)} dB`;
        if (hooks.updatePrefs) hooks.updatePrefs({ replayGainPreamp: val });
        if (window.__applyDeckAudioPrefs) window.__applyDeckAudioPrefs({ replayGainPreamp: val });
      });

      pane.querySelector('#p-rg-untagged-preamp').addEventListener('input', (e) => {
        const val = Number(e.target.value) || 0;
        const lbl = pane.querySelector('#p-rg-untagged-preamp-val');
        if (lbl) lbl.textContent = `${val >= 0 ? '+' : ''}${val.toFixed(1)} dB`;
        if (hooks.updatePrefs) hooks.updatePrefs({ replayGainUntaggedPreamp: val });
        if (window.__applyDeckAudioPrefs) window.__applyDeckAudioPrefs({ replayGainUntaggedPreamp: val });
      });

      pane.querySelector('#p-rg-clip').addEventListener('change', (e) => {
        const val = Boolean(e.target.checked);
        if (hooks.updatePrefs) hooks.updatePrefs({ replayGainPreventClip: val });
        if (window.__applyDeckAudioPrefs) window.__applyDeckAudioPrefs({ replayGainPreventClip: val });
        setStatus(val ? 'ReplayGain clipping guard enabled.' : 'ReplayGain clipping guard disabled.');
      });

      const rgMissingBtn = pane.querySelector('#p-rg-scan-missing');
      const rgAllBtn = pane.querySelector('#p-rg-scan-all');
      const rgCancelBtn = pane.querySelector('#p-rg-cancel');
      const rgProgEl = pane.querySelector('#p-rg-progress');

      const startRg = async (force) => {
        if (!bridge.library?.calculateReplayGain) return;
        rgMissingBtn.disabled = true;
        rgAllBtn.disabled = true;
        rgCancelBtn.disabled = false;
        rgProgEl.textContent = 'Starting ReplayGain analysis...';
        const res = await bridge.library.calculateReplayGain({ force });
        if (res && !res.ok && res.error) {
          rgProgEl.textContent = res.error;
          rgMissingBtn.disabled = false;
          rgAllBtn.disabled = false;
          rgCancelBtn.disabled = true;
        }
      };

      rgMissingBtn.addEventListener('click', () => startRg(false));
      rgAllBtn.addEventListener('click', () => startRg(true));
      rgCancelBtn.addEventListener('click', () => {
        if (bridge.library?.cancelReplayGain) bridge.library.cancelReplayGain();
        rgProgEl.textContent = 'Cancelling...';
      });

      if (window.__unsubRgPrefs) { try { window.__unsubRgPrefs(); } catch {} }
      if (bridge.library?.onReplayGainProgress) {
        window.__unsubRgPrefs = bridge.library.onReplayGainProgress((p) => {
          const el = document.getElementById('p-rg-progress');
          if (!el) return;
          const b1 = document.getElementById('p-rg-scan-missing');
          const b2 = document.getElementById('p-rg-scan-all');
          const bc = document.getElementById('p-rg-cancel');
          if (p.running) {
            if (b1) b1.disabled = true;
            if (b2) b2.disabled = true;
            if (bc) bc.disabled = false;
            el.textContent = `Analyzing ${p.done}/${p.total}${p.file ? ' — ' + p.file : ''}...`;
          } else {
            if (b1) b1.disabled = false;
            if (b2) b2.disabled = false;
            if (bc) bc.disabled = true;
            el.textContent = p.message || `Done: ${p.updated || 0} track(s) tagged.`;
            setStatus(el.textContent);
          }
        });
      }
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
            ${bridge.platform === 'linux' ? '<button class="lib-btn" id="p-qpw">Open qpwgraph</button>' : ''}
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
      const qpwBtn = pane.querySelector('#p-qpw'); if (qpwBtn) qpwBtn.addEventListener('click', () => bridge.openQpwgraph());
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
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      if (backdrop && !backdrop.hidden) backdrop.hidden = true;
      else openPreferences();
    } else if (e.key === 'Escape' && backdrop && !backdrop.hidden) {
      backdrop.hidden = true;
    }
  });
})();
