(function () {
  const bridge = window.deckBridge;
  if (!bridge) return;

  let activeTab = 'library';
  let backdrop = null;
  let libSnap = { watchDirs: [], tracks: [], playlists: [], lastScanAt: 0 };
  let desktopSettings = {};
  let pmStatus = {};
  let appUpdateInfo = { available: false, currentVersion: '—', latestVersion: '—', status: 'idle', progress: 0, canAutoUpdate: false, error: '' };
  let appUpdateUnsub = null;
  let pluginList = [];
  let pluginDir = '';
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
            <button class="prefs-nav-btn" data-tab="dsp">DSP &amp; Convolver</button>
            <button class="prefs-nav-btn" data-tab="visualizer">Visualizer &amp; projectM</button>
            <button class="prefs-nav-btn" data-tab="plugins">Plugins &amp; Panels</button>
            <button class="prefs-nav-btn" data-tab="controls">Controls &amp; Keybinds</button>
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

    if (!appUpdateUnsub && bridge.onAppUpdate) {
      appUpdateUnsub = bridge.onAppUpdate((info) => {
        if (!info) return;
        appUpdateInfo = info;
        if (backdrop && !backdrop.hidden && activeTab === 'desktop') {
          renderPane();
        }
      });
    }

    return backdrop;
  }

  async function refreshData() {
    try {
      if (bridge.library) libSnap = await bridge.library.getSnapshot();
      if (bridge.plugins?.list) {
        const pr = await bridge.plugins.list();
        if (pr?.ok) {
          pluginList = Array.isArray(pr.plugins) ? pr.plugins : [];
          pluginDir = pr.dir || '';
        }
      }
    } catch {}
    try {
      if (bridge.getSettings) desktopSettings = (await bridge.getSettings()) || {};
    } catch {}
    try {
      if (bridge.getProjectMStatus) pmStatus = (await bridge.getProjectMStatus()) || {};
    } catch {}
    try {
      if (bridge.getAppUpdate) appUpdateInfo = (await bridge.getAppUpdate()) || appUpdateInfo;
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
          <div class="prefs-hint">Folders listed here are indexed incrementally via the built-in tag engine and watched automatically for changes.</div>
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
            ${bridge.platform === 'win32' ? '<button class="lib-btn" id="p-import-win-lib" title="Import all member folders from Windows Music Library (.library-ms)">Import Windows Music Library</button>' : ''}
            <button class="lib-btn" id="p-rescan">Rescan Now</button>
            <button class="lib-btn" id="p-prune">Prune Missing Files</button>
          </div>
          <div class="prefs-hint" id="p-py-status" style="margin-top:6px;">✅ Built-in Tag Engine ready (<code>music-metadata</code> + <code>node-taglib-sharp</code> — no Python required)</div>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Session Behavior</div>
          <label class="prefs-check">
            <input type="checkbox" id="p-remember-lib-sel" ${dPrefs.rememberLibrarySelection !== false ? 'checked' : ''} />
            <span>Remember selected view, artist, album, and search across sessions</span>
          </label>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Forgotten Favorites &amp; Library Hygiene</div>
          <div class="prefs-row">
            <span>Forgotten Favorites: min plays</span>
            <input type="number" id="p-ff-plays" min="1" max="50" value="${Number(dPrefs.forgottenMinPlays ?? 3)}" style="width:68px;" />
            <span style="margin-left:10px;">not played in (days)</span>
            <input type="number" id="p-ff-days" min="7" max="730" value="${Number(dPrefs.forgottenMinDays ?? 60)}" style="width:74px;" />
          </div>
          <label class="prefs-check">
            <input type="checkbox" id="p-hyg-genre" ${dPrefs.hygieneCheckGenre !== false ? 'checked' : ''} />
            <span>Hygiene scan: flag tracks missing Genre tags</span>
          </label>
          <label class="prefs-check">
            <input type="checkbox" id="p-hyg-rg" ${dPrefs.hygieneCheckRg !== false ? 'checked' : ''} />
            <span>Hygiene scan: flag tracks missing ReplayGain</span>
          </label>
          <label class="prefs-check">
            <input type="checkbox" id="p-hyg-dups" ${dPrefs.hygieneCheckDupArtists !== false ? 'checked' : ''} />
            <span>Hygiene scan: detect near-duplicate artist names (casing / "The " / accents)</span>
          </label>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Hardware &amp; Performance Profile</div>
          <div class="prefs-row">
            <span>Adaptive Mode</span>
            <select class="prefs-select" id="p-perf-profile">
              <option value="auto" ${(dPrefs.performanceProfile || 'auto') === 'auto' ? 'selected' : ''}>Auto (Detect Hardware)</option>
              <option value="low" ${dPrefs.performanceProfile === 'low' ? 'selected' : ''}>Power Saver (1 worker · 300 rows)</option>
              <option value="balanced" ${dPrefs.performanceProfile === 'balanced' ? 'selected' : ''}>Balanced (2 workers · 800 rows)</option>
              <option value="high" ${dPrefs.performanceProfile === 'high' ? 'selected' : ''}>High Performance (Parallel · 2000+ rows)</option>
            </select>
          </div>
          <div class="prefs-hint" id="p-perf-hw-info">Detecting system hardware...</div>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Audio Analysis &amp; Batch Queue</div>
          <div class="prefs-hint">Runs locally via ffmpeg. Spectral Fake-FLAC checks only scan lossless files (FLAC/WAV/ALAC/AIFF).</div>
          <label class="prefs-check">
            <input type="checkbox" id="p-an-onplay" ${dPrefs.autoAnalyzeOnPlay !== false ? 'checked' : ''} />
            <span>Auto-analyze unscanned tracks when played (lazy on-play)</span>
          </label>
          <div class="prefs-row">
            <label class="prefs-check" style="margin:0;">
              <input type="checkbox" id="p-an-onload" ${dPrefs.autoAnalyzeOnLoad ? 'checked' : ''} />
              <span>Run throttled background batch scan on startup</span>
            </label>
            <span style="margin-left:10px;">Delay (sec)</span>
            <input type="number" id="p-an-delay" min="1" max="120" value="${Number(dPrefs.autoAnalyzeDelaySec ?? 5)}" style="width:62px;" />
          </div>
          <div class="prefs-row" style="gap:14px;flex-wrap:wrap;margin-top:4px;">
            <label class="prefs-check" style="margin:0;"><input type="checkbox" id="p-an-dr" ${dPrefs.autoAnalyzeDR !== false ? 'checked' : ''} /><span>Dynamic Range (DR)</span></label>
            <label class="prefs-check" style="margin:0;"><input type="checkbox" id="p-an-bpm" ${dPrefs.autoAnalyzeBpmKey !== false ? 'checked' : ''} /><span>BPM &amp; Key</span></label>
            <label class="prefs-check" style="margin:0;"><input type="checkbox" id="p-an-spec" ${dPrefs.autoAnalyzeSpectrum !== false ? 'checked' : ''} /><span>Fake-FLAC Spectral</span></label>
          </div>
          <div class="prefs-row" style="margin-top:8px;gap:8px;">
            <button class="lib-tab active" id="p-an-run" type="button">⚡ Analyze All Missing Now</button>
            <button class="lib-btn" id="p-an-stop" type="button">Stop Batch</button>
            <span id="p-an-status" style="font-size:11px;opacity:0.78;"></span>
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

      pane.querySelector('#p-remember-lib-sel').addEventListener('change', (e) => {
        const val = Boolean(e.target.checked);
        if (hooks.updatePrefs) hooks.updatePrefs({ rememberLibrarySelection: val });
        setStatus(val ? 'Library selection will be restored on launch.' : 'Library will open on All Tracks on launch.');
      });
      const saveBatch3LibPrefs = () => {
        const patch = {
          forgottenMinPlays: Math.max(1, parseInt(pane.querySelector('#p-ff-plays')?.value, 10) || 3),
          forgottenMinDays: Math.max(7, parseInt(pane.querySelector('#p-ff-days')?.value, 10) || 60),
          hygieneCheckGenre: Boolean(pane.querySelector('#p-hyg-genre')?.checked),
          hygieneCheckRg: Boolean(pane.querySelector('#p-hyg-rg')?.checked),
          hygieneCheckDupArtists: Boolean(pane.querySelector('#p-hyg-dups')?.checked)
        };
        try { localStorage.setItem('bch_batch3_prefs_v1', JSON.stringify(patch)); } catch {}
        if (hooks.updatePrefs) hooks.updatePrefs(patch);
        setStatus('Saved Forgotten Favorites & Hygiene preferences.');
      };
      ['#p-ff-plays', '#p-ff-days', '#p-hyg-genre', '#p-hyg-rg', '#p-hyg-dups'].forEach((sel) => {
        pane.querySelector(sel)?.addEventListener('change', saveBatch3LibPrefs);
      });
      const updateHwInfo = async (prof) => {
        const el = pane.querySelector('#p-perf-hw-info');
        if (!el || !bridge?.library?.getHardwareProfile) return;
        try {
          const hw = await bridge.library.getHardwareProfile(prof || 'auto');
          const gpuLabel = hw.gpuSummary
            ? ` · ${hw.gpuSummary}`
            : (hw.softwareGpu ? ' · Software / No GPU' : '');
          el.textContent = `Detected: ${hw.cores} CPU threads · ${hw.ramGb} GB RAM${gpuLabel} → Active tier: ${hw.tier.toUpperCase()} (${hw.workers} ffmpeg worker${hw.workers > 1 ? 's' : ''}, ${hw.initialRows} initial rows + ${hw.chunkRows}/scroll)`;
        } catch {}
      };
      updateHwInfo(dPrefs.performanceProfile || 'auto');
      pane.querySelector('#p-perf-profile')?.addEventListener('change', (e) => {
        const val = e.target.value || 'auto';
        if (hooks.updatePrefs) hooks.updatePrefs({ performanceProfile: val });
        window.dispatchEvent(new CustomEvent('omnideck:perf-profile-changed', { detail: val }));
        updateHwInfo(val);
      });
      pane.querySelector('#p-an-onplay')?.addEventListener('change', (e) => {
        if (hooks.updatePrefs) hooks.updatePrefs({ autoAnalyzeOnPlay: e.target.checked });
      });
      pane.querySelector('#p-an-onload')?.addEventListener('change', (e) => {
        if (hooks.updatePrefs) hooks.updatePrefs({ autoAnalyzeOnLoad: e.target.checked });
      });
      pane.querySelector('#p-an-delay')?.addEventListener('change', (e) => {
        const v = Math.max(1, Math.min(120, parseInt(e.target.value, 10) || 5));
        e.target.value = String(v);
        if (hooks.updatePrefs) hooks.updatePrefs({ autoAnalyzeDelaySec: v });
      });
      pane.querySelector('#p-an-dr')?.addEventListener('change', (e) => {
        if (hooks.updatePrefs) hooks.updatePrefs({ autoAnalyzeDR: e.target.checked });
      });
      pane.querySelector('#p-an-bpm')?.addEventListener('change', (e) => {
        if (hooks.updatePrefs) hooks.updatePrefs({ autoAnalyzeBpmKey: e.target.checked });
      });
      pane.querySelector('#p-an-spec')?.addEventListener('change', (e) => {
        if (hooks.updatePrefs) hooks.updatePrefs({ autoAnalyzeSpectrum: e.target.checked });
      });
      pane.querySelector('#p-an-run')?.addEventListener('click', async () => {
        const st = pane.querySelector('#p-an-status');
        if (!bridge?.library?.analyzeBatch) return;
        if (st) st.textContent = 'Running batch analysis...';
        const p = hooks.getPrefs ? hooks.getPrefs() : {};
        const res = await bridge.library.analyzeBatch({
          runDR: p.autoAnalyzeDR !== false,
          runBpmKey: p.autoAnalyzeBpmKey !== false,
          runSpectrum: p.autoAnalyzeSpectrum !== false,
          performanceProfile: p.performanceProfile || 'auto'
        });
        if (st) st.textContent = res?.ok ? `Done: ${res.updated}/${res.total} updated${res.cancelled ? ' (stopped)' : ''}.` : (res?.error || 'Failed');
      });
      pane.querySelector('#p-an-stop')?.addEventListener('click', async () => {
        if (bridge?.library?.cancelBatchAnalysis) await bridge.library.cancelBatchAnalysis();
        const st = pane.querySelector('#p-an-status');
        if (st) st.textContent = 'Stopping...';
      });
      pane.querySelector('#p-add-folder').addEventListener('click', async () => {
        if (!bridge.library) return;
        const prevDirs = (libSnap?.watchDirs || []).length;
        setStatus('Selecting & scanning folder...');
        libSnap = await bridge.library.addWatchFolder();
        const dirs = (libSnap?.watchDirs || []).length;
        const count = (libSnap?.tracks || []).length;
        const sum = libSnap?.lastScanSummary;
        if (dirs === prevDirs && count === 0) {
          setStatus('No folder selected.');
        } else if (sum?.error) {
          setStatus(`Scan error: ${sum.error}`);
        } else if (sum?.unreadableDirs?.length) {
          setStatus(`Indexed ${count} track(s) (${sum.unreadableDirs.length} folder(s) unreadable).`);
        } else {
          setStatus(`Indexed ${count} track(s) from ${dirs} watched folder(s).`);
        }
        renderPane();
      });
      const winLibBtn = pane.querySelector('#p-import-win-lib');
      if (winLibBtn) {
        winLibBtn.addEventListener('click', async () => {
          if (!bridge.library?.importWindowsMusicLibrary) return;
          setStatus('Importing Windows Music Library...');
          const res = await bridge.library.importWindowsMusicLibrary();
          if (res?.snapshot) libSnap = res.snapshot;
          setStatus(res?.message || 'Windows Music Library imported.');
          renderPane();
        });
      }
      pane.querySelector('#p-rescan').addEventListener('click', async () => {
        if (!bridge.library) return;
        setStatus('Rescanning library...');
        libSnap = await bridge.library.rescan();
        const count = (libSnap?.tracks || []).length;
        const sum = libSnap?.lastScanSummary;
        setStatus(sum?.error
          ? `Scan error: ${sum.error}`
          : `Library rescan complete: ${count} track(s) indexed.`);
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
          <div class="prefs-row" style="margin-top:8px;gap:6px;flex-wrap:wrap;">
            <span>Winamp Skin (.wsz)</span>
            <button class="lib-btn" id="p-wsz-load">Load .wsz Skin…</button>
            <button class="lib-btn" id="p-wsz-reset">Reset Skin</button>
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
      pane.querySelector('#p-wsz-load')?.addEventListener('click', () => {
        document.getElementById('wsz-skin-btn')?.click();
      });
      pane.querySelector('#p-wsz-reset')?.addEventListener('click', () => {
        document.getElementById('wsz-skin-btn')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        setStatus('Reset Winamp skin to default.');
      });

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
        <div class="prefs-section">
          <div class="prefs-section-title">Smart Auto-DJ</div>
          <div class="prefs-row">
            <span>Active Mode</span>
            <select class="prefs-select" id="p-dj-mode">
              <option value="off" ${(localStorage.getItem('bch_autodj_mode_v1') || 'off') === 'off' ? 'selected' : ''}>Off</option>
              <option value="smart" ${['smart','genre'].includes(localStorage.getItem('bch_autodj_mode_v1')) ? 'selected' : ''}>Smart (TF-IDF + Genre Graph)</option>
              <option value="genre-any" ${localStorage.getItem('bch_autodj_mode_v1') === 'genre-any' ? 'selected' : ''}>Genre: Any in Queue</option>
              <option value="genre-all" ${localStorage.getItem('bch_autodj_mode_v1') === 'genre-all' ? 'selected' : ''}>Genre: All (Strict Multi-Genre)</option>
              <option value="discovery" ${localStorage.getItem('bch_autodj_mode_v1') === 'discovery' ? 'selected' : ''}>Discovery (Low Plays)</option>
              <option value="random" ${localStorage.getItem('bch_autodj_mode_v1') === 'random' ? 'selected' : ''}>Random</option>
            </select>
            <span style="margin-left:10px;">Tracks / Trigger</span>
            <input type="number" id="p-dj-batch" min="1" max="10" value="${Number(dPrefs.autoDjBatchSize ?? 3)}" style="width:58px;" />
          </div>
          <div class="prefs-row" title="Higher values anchor Auto-DJ to tracks YOU queued so it won't drift into its own picks">
            <span>Seed Anchor (Anti-Drift)</span>
            <input type="range" id="p-dj-anchor" min="0" max="1" step="0.05" value="${Number(dPrefs.autoDjSeedAnchor ?? 0.75)}" style="flex:1;max-width:190px;" />
            <span id="p-dj-anchor-val" style="min-width:44px;text-align:right;">${Math.round(Number(dPrefs.autoDjSeedAnchor ?? 0.75) * 100)}%</span>
          </div>
          <div class="prefs-row" title="Penalizes repeating the same genre consecutively and rotates through other genres in your queue">
            <span>Genre Diversity (Anti-Stuck)</span>
            <input type="range" id="p-dj-diversity" min="0" max="1" step="0.05" value="${Number(dPrefs.autoDjDiversity ?? 0.6)}" style="flex:1;max-width:190px;" />
            <span id="p-dj-diversity-val" style="min-width:44px;text-align:right;">${Math.round(Number(dPrefs.autoDjDiversity ?? 0.6) * 100)}%</span>
          </div>
          <div class="prefs-row" title="Controls sampling temperature and Top-K pool size (0% = tightest matches, 100% = adventurous)">
            <span>Variety / Exploration</span>
            <input type="range" id="p-dj-variety" min="0" max="1" step="0.05" value="${Number(dPrefs.autoDjVariety ?? 0.45)}" style="flex:1;max-width:190px;" />
            <span id="p-dj-variety-val" style="min-width:44px;text-align:right;">${Math.round(Number(dPrefs.autoDjVariety ?? 0.45) * 100)}%</span>
          </div>
          <div class="prefs-row" title="How strongly learned 1-hop co-occurring genres from your library can bridge into adjacent styles">
            <span>Genre Graph Neighbors</span>
            <input type="range" id="p-dj-neighbors" min="0" max="1" step="0.05" value="${Number(dPrefs.autoDjNeighborWeight ?? 0.5)}" style="flex:1;max-width:190px;" />
            <span id="p-dj-neighbors-val" style="min-width:44px;text-align:right;">${Math.round(Number(dPrefs.autoDjNeighborWeight ?? 0.5) * 100)}%</span>
          </div>
          <div class="prefs-row" title="Prefer tracks with matching BPM (including half-time / double-time)">
            <span>Tempo Continuity (BPM)</span>
            <input type="range" id="p-dj-tempo" min="0" max="1" step="0.05" value="${Number(dPrefs.autoDjTempoMatch ?? 0.35)}" style="flex:1;max-width:190px;" />
            <span id="p-dj-tempo-val" style="min-width:44px;text-align:right;">${Math.round(Number(dPrefs.autoDjTempoMatch ?? 0.35) * 100)}%</span>
          </div>
          <div class="prefs-row" title="Prefer harmonically compatible keys on the Camelot Wheel">
            <span>Harmonic Matching (Camelot Key)</span>
            <input type="range" id="p-dj-harmonic" min="0" max="1" step="0.05" value="${Number(dPrefs.autoDjHarmonicMatch ?? 0.35)}" style="flex:1;max-width:190px;" />
            <span id="p-dj-harmonic-val" style="min-width:44px;text-align:right;">${Math.round(Number(dPrefs.autoDjHarmonicMatch ?? 0.35) * 100)}%</span>
          </div>
          <div class="prefs-row">
            <span>Artist Cooldown (tracks)</span>
            <input type="number" id="p-dj-cooldown" min="0" max="30" value="${Number(dPrefs.autoDjArtistCooldown ?? 6)}" style="width:64px;" />
            <span style="margin-left:12px;" title="Prevent Auto-DJ from replaying the same track (or alternate remasters) within this many hours. 0 = off.">Track Repeat Cooldown (hrs)</span>
            <input type="number" id="p-dj-track-cooldown" min="0" max="720" value="${Number(dPrefs.autoDjTrackCooldownHours ?? 24)}" style="width:68px;" />
          </div>
          <label class="prefs-check">
            <input type="checkbox" id="p-dj-era" ${dPrefs.autoDjEraMatch !== false ? 'checked' : ''} />
            <span>Adaptive Era Continuity (match release decade when queue is era-focused)</span>
          </label>
          <label class="prefs-check">
            <input type="checkbox" id="p-dj-loudness" ${dPrefs.autoDjLoudnessMatch !== false ? 'checked' : ''} />
            <span>ReplayGain Loudness Continuity (avoid abrupt volume jumps)</span>
          </label>
          <label class="prefs-check">
            <input type="checkbox" id="p-dj-session" ${dPrefs.autoDjSessionLearning !== false ? 'checked' : ''} />
            <span>Real-Time Session Learning (downweight skipped Auto-DJ picks)</span>
          </label>
          <label class="prefs-check">
            <input type="checkbox" id="p-circadian-on" ${dPrefs.circadianDjEnabled !== false ? 'checked' : ''} />
            <span>Time-of-Day Vibe Nudging (learn 24-hour genre patterns from your manual plays)</span>
          </label>
          <div class="prefs-row">
            <span>Time-of-Day Strength</span>
            <input type="range" id="p-circadian-str" min="0" max="1" step="0.05" value="${Number(dPrefs.circadianDjStrength ?? 0.35)}" style="flex:1;max-width:190px;" />
            <span id="p-circadian-str-val" style="min-width:44px;text-align:right;">${Math.round(Number(dPrefs.circadianDjStrength ?? 0.35) * 100)}%</span>
          </div>
          <div class="prefs-row" style="margin-top:8px;gap:6px;flex-wrap:wrap;">
            <button class="lib-btn" id="p-dj-reset-session">Reset Session Bias</button>
            <button class="lib-btn" id="p-circadian-reset">Reset 24h Profile</button>
          </div>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Analysis Mode (Studio Meters)</div>
          <label class="prefs-check">
            <input type="checkbox" id="p-an-peak" ${dPrefs.analysisPeakHold !== false ? 'checked' : ''} />
            <span>Show RTA Peak Hold trace</span>
          </label>
          <div class="prefs-row">
            <span>RTA Smoothing</span>
            <input type="range" id="p-an-smooth" min="0" max="0.92" step="0.02" value="${Number(dPrefs.analysisSmoothing ?? 0.72)}" style="flex:1;max-width:190px;" />
            <span id="p-an-smooth-val" style="min-width:44px;text-align:right;">${Math.round(Number(dPrefs.analysisSmoothing ?? 0.72) * 100)}%</span>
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

      pane.querySelector('#p-dj-mode')?.addEventListener('change', (e) => {
        const mode = e.target.value;
        window.dispatchEvent(new CustomEvent('bch:autodj-mode-changed', { detail: mode }));
        setStatus(`Auto-DJ mode set to ${mode}.`);
      });
      pane.querySelector('#p-dj-batch')?.addEventListener('change', (e) => {
        const val = Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 3));
        e.target.value = val;
        if (hooks.updatePrefs) hooks.updatePrefs({ autoDjBatchSize: val });
        setStatus(`Auto-DJ will queue ${val} track(s) per trigger.`);
      });
      const bindDjSlider = (sel, valSel, prefKey) => {
        pane.querySelector(sel)?.addEventListener('input', (e) => {
          const val = parseFloat(e.target.value) || 0;
          const lbl = pane.querySelector(valSel);
          if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
          if (hooks.updatePrefs) hooks.updatePrefs({ [prefKey]: val });
        });
      };
      bindDjSlider('#p-dj-anchor', '#p-dj-anchor-val', 'autoDjSeedAnchor');
      bindDjSlider('#p-dj-diversity', '#p-dj-diversity-val', 'autoDjDiversity');
      bindDjSlider('#p-dj-variety', '#p-dj-variety-val', 'autoDjVariety');
      bindDjSlider('#p-dj-neighbors', '#p-dj-neighbors-val', 'autoDjNeighborWeight');
      bindDjSlider('#p-circadian-str', '#p-circadian-str-val', 'circadianDjStrength');

      pane.querySelector('#p-dj-cooldown')?.addEventListener('change', (e) => {
        const val = Math.max(0, Math.min(30, parseInt(e.target.value, 10) || 0));
        e.target.value = val;
        if (hooks.updatePrefs) hooks.updatePrefs({ autoDjArtistCooldown: val });
        setStatus(`Auto-DJ artist cooldown set to ${val} track(s).`);
      });
      pane.querySelector('#p-dj-track-cooldown')?.addEventListener('change', (e) => {
        const v = Math.max(0, Math.min(720, parseInt(e.target.value, 10) || 0));
        e.target.value = String(v);
        if (hooks.updatePrefs) hooks.updatePrefs({ autoDjTrackCooldownHours: v });
      });
      const bindDjCheck = (sel, prefKey, msg) => {
        pane.querySelector(sel)?.addEventListener('change', (e) => {
          const val = Boolean(e.target.checked);
          if (hooks.updatePrefs) hooks.updatePrefs({ [prefKey]: val });
          setStatus(`${msg} ${val ? 'enabled' : 'disabled'}.`);
        });
      };
      bindDjCheck('#p-dj-era', 'autoDjEraMatch', 'Adaptive Era Continuity');
      bindDjCheck('#p-dj-loudness', 'autoDjLoudnessMatch', 'ReplayGain Loudness Continuity');
      bindDjCheck('#p-dj-session', 'autoDjSessionLearning', 'Real-Time Session Learning');
      bindDjCheck('#p-circadian-on', 'circadianDjEnabled', 'Time-of-Day Vibe Nudging');

      pane.querySelector('#p-an-peak')?.addEventListener('change', (e) => {
        const val = Boolean(e.target.checked);
        if (hooks.updatePrefs) hooks.updatePrefs({ analysisPeakHold: val });
        setStatus(val ? 'RTA peak hold enabled.' : 'RTA peak hold disabled.');
      });
      pane.querySelector('#p-an-smooth')?.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value) || 0;
        const lbl = pane.querySelector('#p-an-smooth-val');
        if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
        if (hooks.updatePrefs) hooks.updatePrefs({ analysisSmoothing: val });
      });
      pane.querySelector('#p-dj-tempo')?.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value) || 0;
        const lbl = pane.querySelector('#p-dj-tempo-val');
        if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
        if (hooks.updatePrefs) hooks.updatePrefs({ autoDjTempoMatch: val });
      });
      pane.querySelector('#p-dj-harmonic')?.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value) || 0;
        const lbl = pane.querySelector('#p-dj-harmonic-val');
        if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
        if (hooks.updatePrefs) hooks.updatePrefs({ autoDjHarmonicMatch: val });
      });
      pane.querySelector('#p-dj-reset-session')?.addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('bch:reset-dj-session'));
        setStatus('Cleared Auto-DJ session skip/completion bias.');
      });
      pane.querySelector('#p-circadian-reset')?.addEventListener('click', () => {
        try { localStorage.removeItem('bch_circadian_genres_v1'); } catch {}
        setStatus('Cleared learned 24-hour genre profile.');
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
          <div class="prefs-section-title">${bridge.platform === 'linux' ? 'projectM &amp; PipeWire' : 'projectM Visualizer'}</div>
          <div class="prefs-hint">Status: <b>${esc(pmStatus.running ? 'Running' : ((pmStatus.binary || pmStatus.activeBinary || pmStatus.available) ? 'Detected' : 'Not detected'))}</b>${(pmStatus.activeBinary || pmStatus.binary || pmStatus.binaryPath) ? ` (${esc(pmStatus.activeBinary || pmStatus.binary || pmStatus.binaryPath)})` : ''}</div>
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
      const sleepKey = 'preventSuspend';
      const notifKey = 'notifyOnTrackChange';
      const scKey = 'globalShortcutsEnabled';
      const hwAccelOffKey = 'disableHardwareAcceleration';
      const lowSpecVal = dPrefs.lowSpecMode || 'auto';
      pane.innerHTML = `
        <div class="prefs-section">
          <div class="prefs-section-title">Performance &amp; Low-Spec Mode</div>
          <div class="prefs-row">
            <span>Low-Performance / No-GPU Mode</span>
            <select class="prefs-select" id="p-low-spec-mode">
              <option value="auto" ${lowSpecVal === 'auto' ? 'selected' : ''}>Auto (Enable automatically when no GPU detected)</option>
              <option value="on" ${lowSpecVal === 'on' ? 'selected' : ''}>On — Low-Performance Mode (No blur/shadows, paused RTA, 10 FPS meters)</option>
              <option value="off" ${lowSpecVal === 'off' ? 'selected' : ''}>Off — Full Graphics (Native 60+ FPS, full effects)</option>
            </select>
          </div>
          <div class="prefs-hint" id="p-gpu-hw-info">Detecting graphics &amp; hardware…</div>
          <label class="prefs-check">
            <input type="checkbox" id="p-video-autopause-viz" ${dPrefs.videoAutoPauseViz !== false ? 'checked' : ''} />
            <span>Auto-pause Hero Visualizer, EQ RTA &amp; MilkDrop while video is playing</span>
          </label>
          <div class="prefs-row" style="margin-top:4px;gap:6px;flex-wrap:wrap;">
            <span id="p-ytdlp-status" class="prefs-hint" style="margin:0;">Web Video Engine (yt-dlp): checking…</span>
            <button class="lib-btn" id="p-ytdlp-install-btn">Install / Update yt-dlp</button>
          </div>
          <label class="prefs-check">
            <input type="checkbox" id="p-disable-hw-accel" ${desktopSettings[hwAccelOffKey] ? 'checked' : ''} />
            <span>Disable Hardware Acceleration (forces software rendering · requires restart)</span>
          </label>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Web Video, SponsorBlock, AdBlock &amp; Browser Extensions</div>
          <label class="prefs-check">
            <input type="checkbox" id="p-sb-enabled" ${dPrefs.sponsorBlockEnabled !== false ? 'checked' : ''} />
            <span>Enable SponsorBlock (auto-skip sponsor segments on YouTube with 1-click Undo)</span>
          </label>
          <div class="prefs-row" id="p-sb-cats" style="flex-wrap:wrap;gap:6px 12px;margin:4px 0 8px 20px;">
            ${[
              ['sponsor', 'Sponsor'],
              ['selfpromo', 'Self-Promo'],
              ['interaction', 'Interaction'],
              ['intro', 'Intro'],
              ['outro', 'Outro'],
              ['preview', 'Preview'],
              ['music_offtopic', 'Non-Music'],
              ['filler', 'Filler']
            ].map(([key, label]) => {
              const cats = Array.isArray(dPrefs.sponsorBlockCategories)
                ? dPrefs.sponsorBlockCategories
                : ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'music_offtopic'];
              return `<label class="prefs-check" style="margin:0;font-size:11.5px;">
                <input type="checkbox" class="p-sb-cat" data-cat="${key}" ${cats.includes(key) ? 'checked' : ''} />
                <span>${label}</span>
              </label>`;
            }).join('')}
          </div>
          <label class="prefs-check">
            <input type="checkbox" id="p-adblock-enabled" ${dPrefs.adBlockEnabled !== false ? 'checked' : ''} />
            <span>Built-in Network &amp; Cosmetic Ad / Tracker Blocker (Web / BC tab)</span>
          </label>
          <div class="prefs-hint" id="p-adblock-stats" style="margin-top:2px;">Checking built-in AdBlock stats…</div>
          <div style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);">
            <div class="prefs-row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-weight:600;font-size:12px;">Chrome Extensions (uBlock Origin Lite / Unpacked)</span>
              <button class="lib-btn" id="p-ext-add">+ Load Unpacked Extension…</button>
            </div>
            <div class="prefs-hint" style="margin:4px 0 6px;">
              Point to any unpacked Chrome extension folder containing <code>manifest.json</code> (e.g. unzipped <b>uBlock Origin Lite</b> MV3). Network rules (DNR) and content scripts run automatically in the Web / BC browser; Chrome toolbar popups aren't rendered in Electron, so built-in AdBlock + SponsorBlock stay available above.
            </div>
            <div id="p-ext-list" style="display:flex;flex-direction:column;gap:5px;"></div>
          </div>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Desktop Integration &amp; Launcher</div>
          <div class="prefs-hint" id="p-launcher-status" style="margin-bottom:6px;">Checking app launcher &amp; protocol status…</div>
          <div class="prefs-row" style="gap:6px;flex-wrap:wrap;margin-bottom:6px;">
            <button class="lib-btn" id="p-launcher-install">Register App Launcher</button>
            <button class="lib-btn" id="p-launcher-remove" hidden>Remove Launcher</button>
            <button class="lib-btn" id="p-launcher-proto">Register omnideck://</button>
          </div>
          <div class="prefs-hint" id="p-inotify-status" hidden style="margin-bottom:6px;"></div>
          <label class="prefs-check">
            <input type="checkbox" id="p-login-item" />
            <span>Start OmniDeck Studio automatically at login</span>
          </label>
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
          <div class="prefs-section-title">Profile Backup &amp; Restore (.zip)</div>
          <div class="prefs-hint" style="margin-bottom:6px;">
            Exports your settings, EQ presets, workspaces, SQLite library/streams/resume database, playlists, and optionally installed plugins into one portable archive. Caches are excluded.
          </div>
          <label class="prefs-check" style="margin-bottom:6px;">
            <input type="checkbox" id="p-backup-plugins" checked />
            <span>Include installed plugins in backup</span>
          </label>
          <div class="prefs-row" style="gap:6px;flex-wrap:wrap;">
            <button class="lib-btn" id="p-backup-export">Export Profile (.zip)…</button>
            <button class="lib-btn" id="p-backup-restore">Restore Profile (.zip)…</button>
          </div>
          <div class="prefs-hint" id="p-backup-status" style="margin-top:6px;"></div>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Application Updates</div>
          <div class="prefs-hint" id="p-app-upd-meta">
            Current version: <b>v${esc(appUpdateInfo.currentVersion || '—')}</b> · Mode: <b>${appUpdateInfo.canAutoUpdate ? 'Auto-update ready' : 'Direct download'}</b>
          </div>
          <div class="prefs-hint" id="p-app-upd-status">
            ${appUpdateInfo.status === 'checking'
              ? 'Checking for updates…'
              : appUpdateInfo.status === 'downloading'
                ? `Downloading v${esc(appUpdateInfo.latestVersion)} (${Math.round(Number(appUpdateInfo.progress || 0))}%)…`
                : appUpdateInfo.status === 'downloaded'
                  ? `Ready — v${esc(appUpdateInfo.latestVersion)} downloaded. Restart to install.`
                  : appUpdateInfo.status === 'error'
                    ? `Error: ${esc(appUpdateInfo.error || 'Update failed')}`
                    : appUpdateInfo.available
                      ? `Update available: v${esc(appUpdateInfo.latestVersion)}${appUpdateInfo.assetName ? ` (${esc(appUpdateInfo.assetName)})` : ''}`
                      : appUpdateInfo.status === 'up-to-date'
                        ? 'You are up to date.'
                        : 'Click Check for App Updates to query GitHub Releases.'}
          </div>
          <div class="prefs-row" style="gap:6px;flex-wrap:wrap;">
            <button class="lib-btn" id="p-check-app-upd" ${appUpdateInfo.status === 'checking' || appUpdateInfo.status === 'downloading' ? 'disabled' : ''}>Check for App Updates</button>
            ${appUpdateInfo.status === 'downloaded'
              ? `<button class="lib-tab active" id="p-inst-app-upd">Restart &amp; Install v${esc(appUpdateInfo.latestVersion)}</button>`
              : (appUpdateInfo.available && appUpdateInfo.status !== 'downloading'
                ? `<button class="lib-tab active" id="p-dl-app-upd">${appUpdateInfo.canAutoUpdate ? 'Download' : 'Get'} v${esc(appUpdateInfo.latestVersion)}</button>`
                : '')}
          </div>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">Bandcamp &amp; Updates</div>
          <div class="prefs-row">
            <button class="lib-btn" id="p-show-bc">Show Bandcamp Browser</button>
            <button class="lib-btn" id="p-check-upd">Check for Script Updates</button>
          </div>
        </div>
      `;
      const updateGpuHwReadout = async () => {
        const el = pane.querySelector('#p-gpu-hw-info');
        if (!el) return;
        try {
          const gpu = window.OmniDeckPerf?.getGpuStatus?.() || (await bridge.getGpuStatus?.()) || null;
          const hw = bridge?.library?.getHardwareProfile
            ? await bridge.library.getHardwareProfile(dPrefs.performanceProfile || 'auto')
            : null;
          const activeNow = Boolean(window.OmniDeckPerf?.isLowSpec?.());
          const parts = [];
          if (gpu?.summary) parts.push(`GPU: ${gpu.summary}`);
          if (hw) parts.push(`${hw.cores} threads · ${hw.ramGb} GB RAM`);
          parts.push(`Low-Spec active: ${activeNow ? 'YES' : 'NO'}`);
          el.textContent = parts.join(' · ');
        } catch {
          el.textContent = 'Hardware info unavailable.';
        }
      };
      updateGpuHwReadout();
      const updateYtDlpReadout = async () => {
        const el = pane.querySelector('#p-ytdlp-status');
        const btn = pane.querySelector('#p-ytdlp-install-btn');
        if (!el || !bridge?.webVideo?.getStatus) return;
        try {
          const st = await bridge.webVideo.getStatus();
          if (st?.installed) {
            el.textContent = `Web Video Engine (yt-dlp): Ready · v${st.version || 'installed'}${st.managed ? ' (managed)' : ' (system)'}`;
            if (btn) btn.textContent = 'Update yt-dlp';
          } else {
            el.textContent = 'Web Video Engine (yt-dlp): Not installed (required for YouTube / web sites)';
            if (btn) btn.textContent = 'Install yt-dlp';
          }
        } catch {
          el.textContent = 'Web Video Engine (yt-dlp): unavailable';
        }
      };
      updateYtDlpReadout();
      pane.querySelector('#p-ytdlp-install-btn')?.addEventListener('click', async () => {
        const btn = pane.querySelector('#p-ytdlp-install-btn');
        if (!bridge?.webVideo?.installYtDlp) return;
        if (btn) { btn.disabled = true; btn.textContent = 'Installing…'; }
        setStatus('Downloading official yt-dlp binary…');
        const res = await bridge.webVideo.installYtDlp();
        if (btn) btn.disabled = false;
        await updateYtDlpReadout();
        window.dispatchEvent(new CustomEvent('omnideck:ytdlp-updated', { detail: res }));
        setStatus(res?.ok ? `yt-dlp ready (v${res.version || 'latest'}).` : `yt-dlp install failed: ${res?.error || 'Error'}`);
      });
      pane.querySelector('#p-low-spec-mode')?.addEventListener('change', (e) => {
        const val = e.target.value || 'auto';
        if (window.OmniDeckPerf?.setMode) window.OmniDeckPerf.setMode(val);
        else if (hooks.updatePrefs) hooks.updatePrefs({ lowSpecMode: val });
        updateGpuHwReadout();
        setStatus(`Low-Performance Mode set to ${val.toUpperCase()}.`);
      });
      pane.querySelector('#p-video-autopause-viz')?.addEventListener('change', (e) => {
        const checked = Boolean(e.target.checked);
        if (hooks.updatePrefs) hooks.updatePrefs({ videoAutoPauseViz: checked });
        setStatus(checked ? 'Visualizers will auto-pause during video playback.' : 'Visualizers will stay active during video playback.');
      });
      pane.querySelector('#p-sb-enabled')?.addEventListener('change', (e) => {
        const checked = Boolean(e.target.checked);
        if (hooks.updatePrefs) hooks.updatePrefs({ sponsorBlockEnabled: checked });
        if (typeof window.__onSponsorBlockPrefsChanged === 'function') window.__onSponsorBlockPrefsChanged();
        setStatus(checked ? 'SponsorBlock enabled.' : 'SponsorBlock disabled.');
      });
      pane.querySelectorAll('.p-sb-cat').forEach((cb) => {
        cb.addEventListener('change', () => {
          const nextCats = [...pane.querySelectorAll('.p-sb-cat:checked')].map((n) => n.dataset.cat).filter(Boolean);
          if (hooks.updatePrefs) hooks.updatePrefs({ sponsorBlockCategories: nextCats });
          if (typeof window.__onSponsorBlockPrefsChanged === 'function') window.__onSponsorBlockPrefsChanged();
          setStatus(`SponsorBlock categories updated (${nextCats.length} active).`);
        });
      });
      const refreshAdBlockStats = async () => {
        const el = pane.querySelector('#p-adblock-stats');
        const cb = pane.querySelector('#p-adblock-enabled');
        if (!el || !bridge?.bandcampView?.getAdBlock) return;
        try {
          const st = await bridge.bandcampView.getAdBlock();
          if (cb && typeof st?.enabled === 'boolean') cb.checked = st.enabled;
          el.textContent = st?.enabled
            ? `Active · ${Number(st.blockedCount || 0)} ad/tracker requests blocked this session (Bandcamp & media CDNs always allowlisted).`
            : 'Paused · Built-in Ad & Tracker Blocker is turned off.';
        } catch {
          el.textContent = 'Built-in AdBlock status unavailable.';
        }
      };
      refreshAdBlockStats();
      pane.querySelector('#p-adblock-enabled')?.addEventListener('change', async (e) => {
        const checked = Boolean(e.target.checked);
        if (hooks.updatePrefs) hooks.updatePrefs({ adBlockEnabled: checked });
        try { await bridge?.bandcampView?.setAdBlock?.(checked); } catch {}
        await refreshAdBlockStats();
        setStatus(checked ? 'Built-in AdBlock enabled.' : 'Built-in AdBlock disabled.');
      });
      const renderExtList = async () => {
        const listEl = pane.querySelector('#p-ext-list');
        if (!listEl) return;
        if (!bridge?.browserExtensions?.list) {
          listEl.innerHTML = '<div class="prefs-hint">Extension loader unavailable.</div>';
          return;
        }
        try {
          const res = await bridge.browserExtensions.list();
          const exts = Array.isArray(res?.extensions) ? res.extensions : [];
          if (!exts.length) {
            listEl.innerHTML = '<div class="prefs-hint">No unpacked Chrome extensions loaded yet.</div>';
            return;
          }
          listEl.innerHTML = exts.map((ext, i) => `
            <div class="prefs-row" style="justify-content:space-between;align-items:center;padding:6px 8px;border-radius:6px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);gap:8px;">
              <div style="min-width:0;flex:1;">
                <div style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                  ${esc(ext.name || 'Extension')} ${ext.version ? `<span class="prefs-hint" style="margin-left:4px;">v${esc(ext.version)}</span>` : ''}
                  <span style="margin-left:6px;font-size:10px;padding:1px 5px;border-radius:4px;background:${ext.loaded ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.2)'};color:${ext.loaded ? '#4ade80' : '#f87171'};">${ext.loaded ? 'Loaded' : 'Error'}</span>
                </div>
                <div class="prefs-hint" style="margin:2px 0 0;font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${esc(ext.error || ext.path || '')}">
                  ${esc(ext.error || ext.path || '')}
                </div>
              </div>
              <button class="lib-btn p-ext-rem" data-idx="${i}" style="flex-shrink:0;">Remove</button>
            </div>
          `).join('');
          listEl.querySelectorAll('.p-ext-rem').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const ext = exts[Number(btn.dataset.idx)];
              if (!ext) return;
              await bridge.browserExtensions.remove({ id: ext.id, path: ext.path });
              await renderExtList();
              setStatus(`Removed extension: ${ext.name || ext.path}`);
            });
          });
        } catch {
          listEl.innerHTML = '<div class="prefs-hint">Could not list loaded extensions.</div>';
        }
      };
      renderExtList();
      pane.querySelector('#p-ext-add')?.addEventListener('click', async () => {
        if (!bridge?.browserExtensions?.add) return;
        const res = await bridge.browserExtensions.add();
        await renderExtList();
        if (res?.canceled) return;
        setStatus(res?.ok
          ? `Loaded Chrome extension: ${res.extension?.name || 'Ready'}`
          : `Extension load failed: ${res?.error || 'Could not load folder'}`);
      });
      pane.querySelector('#p-disable-hw-accel')?.addEventListener('change', async (e) => {
        const checked = Boolean(e.target.checked);
        const next = await bridge.updateSettings({ [hwAccelOffKey]: checked });
        if (next) desktopSettings = next;
        setStatus('Saved — restart OmniDeck Studio to apply hardware acceleration change.');
      });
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

      const refreshLauncherStatus = async () => {
        const stEl = pane.querySelector('#p-launcher-status');
        const btnInst = pane.querySelector('#p-launcher-install');
        const btnRem = pane.querySelector('#p-launcher-remove');
        const btnProto = pane.querySelector('#p-launcher-proto');
        const cbLogin = pane.querySelector('#p-login-item');
        const inotifyEl = pane.querySelector('#p-inotify-status');
        if (!stEl || !bridge?.launcher?.getStatus) return;
        try {
          const st = await bridge.launcher.getStatus();
          if (!st?.ok) {
            stEl.textContent = 'Launcher status unavailable.';
            return;
          }
          const parts = [];
          parts.push(`Mode: ${st.mode || st.platform}`);
          parts.push(st.installed ? (st.stale ? 'Launcher: Outdated path (click Update)' : 'Launcher: Installed') : 'Launcher: Not registered');
          if (st.hasMimeTypes) parts.push('Open With: Enabled');
          parts.push(`${st.protocolScheme || 'omnideck'}://: ${st.protocolRegistered ? 'Registered' : 'Not registered'}`);
          stEl.textContent = parts.join(' · ');
          if (btnInst) {
            btnInst.textContent = st.installed ? 'Update App Launcher' : 'Register App Launcher';
            btnInst.disabled = false;
          }
          if (btnRem) btnRem.hidden = !st.installed || !st.canInstall;
          if (btnProto) btnProto.textContent = st.protocolRegistered ? `Re-register ${st.protocolScheme}://` : `Register ${st.protocolScheme}://`;
          if (cbLogin) cbLogin.checked = Boolean(st.openAtLogin);
          if (inotifyEl && st.inotify) {
            inotifyEl.hidden = false;
            const n = st.inotify;
            if (n.lowInstances) {
              inotifyEl.innerHTML = `⚠️ Linux inotify instances: <b>${n.maxUserInstances}</b> (low — large music libraries may hit EMFILE). Raise via: <code>${esc(n.tip)}</code>`;
            } else {
              inotifyEl.textContent = `Linux inotify: ${n.maxUserInstances ?? '?'} instances · ${n.maxUserWatches ?? '?'} watches (healthy)`;
            }
          }
        } catch {
          stEl.textContent = 'Could not read launcher status.';
        }
      };
      refreshLauncherStatus();
      pane.querySelector('#p-launcher-install')?.addEventListener('click', async () => {
        const res = await bridge.launcher?.install?.({ includeMimeTypes: true });
        await refreshLauncherStatus();
        setStatus(res?.ok ? (res.message || 'App launcher registered.') : `Launcher failed: ${res?.error || 'error'}`);
      });
      pane.querySelector('#p-launcher-remove')?.addEventListener('click', async () => {
        const res = await bridge.launcher?.remove?.();
        await refreshLauncherStatus();
        setStatus(res?.ok ? (res.message || 'App launcher removed.') : `Remove failed: ${res?.error || 'error'}`);
      });
      pane.querySelector('#p-launcher-proto')?.addEventListener('click', async () => {
        const res = await bridge.launcher?.registerProtocol?.();
        await refreshLauncherStatus();
        setStatus(res?.ok ? 'omnideck:// protocol registered.' : 'Could not register protocol handler.');
      });
      pane.querySelector('#p-login-item')?.addEventListener('change', async (e) => {
        const res = await bridge.launcher?.setLoginItem?.(Boolean(e.target.checked));
        await refreshLauncherStatus();
        setStatus(res?.ok
          ? (res.openAtLogin ? 'OmniDeck Studio will launch at login.' : 'Launch at login disabled.')
          : `Login item failed: ${res?.error || 'unsupported'}`);
      });
      const bStatus = pane.querySelector('#p-backup-status');
      const setBStatus = (txt) => { if (bStatus) bStatus.textContent = txt; };
      pane.querySelector('#p-backup-export')?.addEventListener('click', async () => {
        const includePlugins = Boolean(pane.querySelector('#p-backup-plugins')?.checked ?? true);
        setBStatus('Creating backup archive…');
        const res = await bridge.backup?.exportProfile?.({ includePlugins });
        if (res?.canceled) { setBStatus('Export canceled.'); return; }
        if (!res?.ok) {
          const msg = `Backup export failed: ${res?.error || 'unknown error'}`;
          setBStatus(msg);
          setStatus(msg);
          return;
        }
        const kb = Math.max(1, Math.round(Number(res.sizeBytes || 0) / 1024));
        const msg = `Exported ${res.manifest?.itemCount || 0} item(s) (${kb} KB) to ${res.outPath}`;
        setBStatus(msg);
        setStatus('Profile backup exported.');
      });
      pane.querySelector('#p-backup-restore')?.addEventListener('click', async () => {
        const insp = await bridge.backup?.inspectProfile?.({});
        if (insp?.canceled) return;
        if (!insp?.ok) {
          const msg = `Invalid backup: ${insp?.error || 'unknown error'}`;
          setBStatus(msg);
          setStatus(msg);
          return;
        }
        const parts = [];
        if (insp.hasStore) parts.push('settings/EQ/workspaces');
        if (insp.hasDb) parts.push('SQLite library');
        if (insp.hasPlaylists) parts.push('playlists');
        if (insp.hasPlugins) parts.push('plugins');
        const when = insp.manifest?.createdAt ? new Date(insp.manifest.createdAt).toLocaleString() : 'unknown date';
        const ok = confirm(
          `Restore OmniDeck profile backup from ${when} (v${insp.manifest?.appVersion || '?'})?\n\n` +
          `Contents: ${parts.join(', ') || `${insp.entryCount} file(s)`}\n\n` +
          `A safety rollback copy of your current profile will be saved first, then the app will relaunch.`
        );
        if (!ok) { setBStatus('Restore canceled.'); return; }
        setBStatus('Restoring backup and preparing relaunch…');
        const res = await bridge.backup?.restoreProfile?.({ zipPath: insp.zipPath, relaunch: true });
        if (!res?.ok) {
          const msg = `Restore failed: ${res?.error || 'unknown error'}`;
          setBStatus(msg);
          setStatus(msg);
          return;
        }
        setBStatus(`Restored ${res.restoredCount} file(s). Safety backup saved at ${res.safetyBackupDir}. Relaunching…`);
        setStatus('Profile restored — relaunching…');
      });
      pane.querySelector('#p-check-app-upd')?.addEventListener('click', async () => {
        setStatus('Checking GitHub Releases for app updates…');
        if (bridge.checkAppUpdate) {
          appUpdateInfo = (await bridge.checkAppUpdate()) || appUpdateInfo;
          renderPane();
          setStatus(appUpdateInfo.available
            ? `OmniDeck Studio v${appUpdateInfo.latestVersion} available.`
            : (appUpdateInfo.status === 'error' ? `Update check failed: ${appUpdateInfo.error}` : 'App is up to date.'));
        }
      });
      pane.querySelector('#p-dl-app-upd')?.addEventListener('click', async () => {
        const res = await bridge.downloadAppUpdate?.();
        if (res?.mode === 'auto') setStatus(`Downloading OmniDeck Studio v${appUpdateInfo.latestVersion}…`);
        else if (res?.mode === 'external') setStatus('Opened direct installer download in browser.');
      });
      pane.querySelector('#p-inst-app-upd')?.addEventListener('click', () => {
        bridge.installAppUpdate?.();
      });
      pane.querySelector('#p-show-bc').addEventListener('click', () => bridge.showBrowser());
      pane.querySelector('#p-check-upd').addEventListener('click', () => {
        bridge.checkUpdates();
        setStatus('Checking GitHub for updates...');
      });
    } else if (activeTab === 'dsp') {
      const dspApi = window.OmniDeckDSP;
      if (!dspApi) {
        pane.innerHTML = `<div class="prefs-section"><h4>DSP &amp; Convolver</h4><p class="prefs-hint">DSP engine is not initialized yet.</p></div>`;
      } else {
        const st = dspApi.getState();
        const labels = { autoeq: 'AutoEQ', defizz: 'Sensory De-Fizz', convolver: 'IR Convolver' };
        const chainStr = st.order.map((k) => labels[k] || k).join(' → ');
        const conv = st.convolver;
        const ctxApi = window.OmniDeckContextDSP;
        const activeCtx = (ctxApi?.getContext?.() || 'music').toUpperCase();
        const presetListRaw = dspApi.getEqState?.()?.presets;
        const presetList = Array.isArray(presetListRaw) && presetListRaw.length
          ? presetListRaw
          : ['Flat', 'Podcast / Speech', 'Vocal Clarity', 'Late Night', 'Headphones (Harman)'];
        const musicPresetVal = String(dPrefs.contextMusicEqPreset || '');
        const videoPresetVal = String(dPrefs.contextVideoEqPreset ?? 'Podcast / Speech');
        const buildPresetOpts = (selectedVal, includeKeepCurrent) => {
          const items = includeKeepCurrent
            ? [`<option value="" ${selectedVal === '' ? 'selected' : ''}>Keep current / restored</option>`]
            : [`<option value="" ${selectedVal === '' ? 'selected' : ''}>Keep current EQ curve</option>`];
          for (const name of presetList) {
            items.push(`<option value="${esc(name)}" ${selectedVal === name ? 'selected' : ''}>${esc(name)}</option>`);
          }
          if (selectedVal && !presetList.includes(selectedVal)) {
            items.push(`<option value="${esc(selectedVal)}" selected>${esc(selectedVal)}</option>`);
          }
          return items.join('');
        };

        pane.innerHTML = `
          <div class="prefs-section">
            <h4>Pedalboard Insert Chain</h4>
            <p class="prefs-hint" style="margin-bottom:8px;">Current order: <strong>${esc(chainStr)}</strong></p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="lib-btn" id="p-open-dsprack">Open DSP Rack Tile</button>
              <button class="lib-btn" id="p-open-audiolab">Open Live Inspector</button>
              <button class="lib-btn" id="p-reset-dsp-order">Reset Insert Order</button>
            </div>
          </div>

          <div class="prefs-section">
            <h4>Sensory De-Fizz &amp; Output Stage</h4>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
              <span>De-Fizz Mode:</span>
              <select id="p-defizz-mode" class="lib-select">
                <option value="off" ${st.deFizzMode === 'off' ? 'selected' : ''}>OFF (Bypassed)</option>
                <option value="auto" ${st.deFizzMode === 'auto' ? 'selected' : ''}>AUTO (Engage on ≤16.5 kHz shelf)</option>
                <option value="on" ${st.deFizzMode === 'on' ? 'selected' : ''}>ON (Always Engaged)</option>
              </select>
            </div>
            <label class="prefs-check"><input type="checkbox" id="p-dsp-cf" ${st.crossfeed ? 'checked' : ''} /> Headphone Crossfeed</label>
            <label class="prefs-check"><input type="checkbox" id="p-dsp-mono" ${st.mono ? 'checked' : ''} /> Mono Sum</label>
            <div style="display:flex;align-items:center;gap:10px;margin-top:8px;">
              <span>Stereo Balance:</span>
              <input type="range" id="p-dsp-bal" min="-100" max="100" step="1" value="${Math.round(st.balance * 100)}" style="flex:1;max-width:220px;" />
              <span id="p-dsp-bal-val" style="min-width:36px;">${st.balance === 0 ? 'C' : st.balance < 0 ? 'L' + Math.abs(Math.round(st.balance * 100)) : 'R' + Math.round(st.balance * 100)}</span>
              <button class="lib-btn" id="p-dsp-bal-reset">Center</button>
            </div>
          </div>

          <div class="prefs-section">
            <h4 style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <span>Context-Aware Media DSP (Music vs. Video / Speech)</span>
              <span id="p-ctx-dsp-badge" style="font-size:10px;font-weight:700;letter-spacing:0.06em;padding:2px 7px;border-radius:999px;border:1px solid var(--border);background:${activeCtx === 'VIDEO' ? 'rgba(255,176,32,0.18)' : 'rgba(64,200,140,0.15)'};color:${activeCtx === 'VIDEO' ? '#ffbe4a' : '#58d69a'};">${esc(activeCtx)}</span>
            </h4>
            <p class="prefs-hint" style="margin-bottom:8px;">Automatically switch EQ and output processing when moving between music tracks and video/speech streams. Off by default.</p>
            <label class="prefs-check"><input type="checkbox" id="p-ctx-dsp-auto" ${dPrefs.contextDspAutoSwitch ? 'checked' : ''} /> Enable automatic Music / Video DSP profile switching</label>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:8px 0;">
              <span style="min-width:150px;">Music EQ Preset:</span>
              <select id="p-ctx-music-preset" class="lib-select">${buildPresetOpts(musicPresetVal, true)}</select>
            </div>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:8px 0;">
              <span style="min-width:150px;">Video / Speech EQ Preset:</span>
              <select id="p-ctx-video-preset" class="lib-select">${buildPresetOpts(videoPresetVal, false)}</select>
            </div>
            <label class="prefs-check"><input type="checkbox" id="p-ctx-vid-nocrossfeed" ${dPrefs.contextVideoBypassCrossfeed !== false ? 'checked' : ''} /> Bypass headphone crossfeed during video</label>
            <label class="prefs-check"><input type="checkbox" id="p-ctx-vid-noglue" ${dPrefs.contextVideoDisableGlue !== false ? 'checked' : ''} /> Disable Tape/Tube Glue saturation during video</label>
          </div>

          <div class="prefs-section">
            <h4>Impulse Response (IR) Convolver</h4>
            <p class="prefs-hint" style="margin-bottom:8px;">Loaded IR: <strong>${esc(conv.irName || 'None')}</strong></p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
              <button class="lib-btn" id="p-conv-load">Load IR (.wav / .flac)…</button>
              <button class="lib-btn" id="p-conv-clear" ${conv.loaded ? '' : 'disabled'}>Clear IR</button>
              <label class="prefs-check" style="margin:0 0 0 6px;">
                <input type="checkbox" id="p-conv-en" ${conv.enabled ? 'checked' : ''} ${conv.loaded ? '' : 'disabled'} /> Enabled
              </label>
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <span>Dry / Wet Mix:</span>
              <input type="range" id="p-conv-mix" min="0" max="100" step="1" value="${Math.round(conv.mix * 100)}" ${conv.loaded ? '' : 'disabled'} style="flex:1;max-width:220px;" />
              <span id="p-conv-mix-val">${Math.round(conv.mix * 100)}%</span>
            </div>
            <input type="file" id="p-conv-file" accept=".wav,.flac,.ogg,.mp3,.m4a,.aiff" hidden />
          </div>

          <div class="prefs-section">
            <h4>EQ Presets &amp; AutoEQ Profiles</h4>
            <div class="prefs-row" style="gap:6px;flex-wrap:wrap;">
              <span style="min-width:96px;">AutoEQ (.txt)</span>
              <span id="p-autoeq-status" class="prefs-hint" style="margin:0;flex:1;">${st.autoEqName ? esc(st.autoEqName) : 'None loaded'}</span>
              <button class="lib-btn" id="p-autoeq-import">Load .txt…</button>
              <button class="lib-btn" id="p-autoeq-clear" ${st.autoEqName ? '' : 'disabled'}>Clear</button>
            </div>
            <div class="prefs-row" style="margin-top:8px;gap:6px;flex-wrap:wrap;">
              <button class="lib-btn" id="p-eq-import-eqf">Import .eqf…</button>
              <button class="lib-btn" id="p-eq-export-pack">Export Pack…</button>
              <button class="lib-btn" id="p-eq-import-pack">Import Pack…</button>
            </div>
            <div class="prefs-hint">
              Import EqualizerAPO / AutoEQ headphone profiles, classic Winamp .eqf presets, or back up your custom EQ preset pack.
            </div>
          </div>
        `;

        pane.querySelector('#p-open-dsprack').addEventListener('click', () => {
          window.OmniDeckPanels?.openPanel('dsp-rack');
          backdrop.hidden = true;
        });
        pane.querySelector('#p-open-audiolab').addEventListener('click', () => {
          window.OmniDeckPanels?.openPanel('audio-lab');
          backdrop.hidden = true;
        });
        pane.querySelector('#p-reset-dsp-order').addEventListener('click', () => {
          dspApi.setOrder(['autoeq', 'defizz', 'convolver']);
          setStatus('DSP insert order reset to default.');
          renderPane();
        });
        pane.querySelector('#p-defizz-mode').addEventListener('change', (e) => {
          dspApi.setModule('deFizzMode', e.target.value);
          setStatus(`Sensory De-Fizz set to ${e.target.value.toUpperCase()}.`);
        });
        pane.querySelector('#p-dsp-cf').addEventListener('change', (e) => {
          dspApi.setModule('crossfeed', e.target.checked);
          if (e.target.checked) {
            const mo = pane.querySelector('#p-dsp-mono');
            if (mo) mo.checked = false;
          }
          setStatus(e.target.checked ? 'Headphone Crossfeed enabled.' : 'Headphone Crossfeed disabled.');
        });
        pane.querySelector('#p-dsp-mono').addEventListener('change', (e) => {
          dspApi.setModule('mono', e.target.checked);
          if (e.target.checked) {
            const cf = pane.querySelector('#p-dsp-cf');
            if (cf) cf.checked = false;
          }
          setStatus(e.target.checked ? 'Mono output enabled.' : 'Stereo output enabled.');
        });
        const balSlider = pane.querySelector('#p-dsp-bal');
        const balVal = pane.querySelector('#p-dsp-bal-val');
        balSlider.addEventListener('input', () => {
          const v = Number(balSlider.value) / 100;
          balVal.textContent = v === 0 ? 'C' : v < 0 ? 'L' + Math.abs(Math.round(v * 100)) : 'R' + Math.round(v * 100);
          dspApi.setModule('balance', v);
        });
        pane.querySelector('#p-dsp-bal-reset').addEventListener('click', () => {
          balSlider.value = '0';
          balVal.textContent = 'C';
          dspApi.setModule('balance', 0);
          setStatus('Balance centered.');
        });
        const syncCtxBadge = () => {
          const badge = pane.querySelector('#p-ctx-dsp-badge');
          if (badge) {
            const ctx = (window.OmniDeckContextDSP?.getContext?.() || 'music').toUpperCase();
            badge.textContent = ctx;
            badge.style.background = ctx === 'VIDEO' ? 'rgba(255,176,32,0.18)' : 'rgba(64,200,140,0.15)';
            badge.style.color = ctx === 'VIDEO' ? '#ffbe4a' : '#58d69a';
          }
          const cf = pane.querySelector('#p-dsp-cf');
          if (cf) cf.checked = Boolean(dspApi.getState?.()?.crossfeed);
        };
        pane.querySelector('#p-ctx-dsp-auto')?.addEventListener('change', (e) => {
          if (hooks.updatePrefs) hooks.updatePrefs({ contextDspAutoSwitch: e.target.checked });
          syncCtxBadge();
          setStatus(e.target.checked ? 'Context-aware Music/Video DSP enabled.' : 'Context-aware DSP disabled (restored Music profile).');
        });
        pane.querySelector('#p-ctx-music-preset')?.addEventListener('change', (e) => {
          if (hooks.updatePrefs) hooks.updatePrefs({ contextMusicEqPreset: e.target.value });
          syncCtxBadge();
          setStatus(e.target.value ? `Music EQ preset set to "${e.target.value}".` : 'Music EQ will keep/restore your active preset.');
        });
        pane.querySelector('#p-ctx-video-preset')?.addEventListener('change', (e) => {
          if (hooks.updatePrefs) hooks.updatePrefs({ contextVideoEqPreset: e.target.value });
          syncCtxBadge();
          setStatus(e.target.value ? `Video/Speech EQ preset set to "${e.target.value}".` : 'Video playback will keep your current EQ curve.');
        });
        pane.querySelector('#p-ctx-vid-nocrossfeed')?.addEventListener('change', (e) => {
          if (hooks.updatePrefs) hooks.updatePrefs({ contextVideoBypassCrossfeed: e.target.checked });
          syncCtxBadge();
          setStatus(e.target.checked ? 'Headphone crossfeed will bypass during video.' : 'Headphone crossfeed will remain active during video.');
        });
        pane.querySelector('#p-ctx-vid-noglue')?.addEventListener('change', (e) => {
          if (hooks.updatePrefs) hooks.updatePrefs({ contextVideoDisableGlue: e.target.checked });
          setStatus(e.target.checked ? 'Tape/Tube Glue will disable during video.' : 'Tape/Tube Glue will remain active during video.');
        });
        const fileIn = pane.querySelector('#p-conv-file');
        pane.querySelector('#p-conv-load').addEventListener('click', () => fileIn.click());
        fileIn.addEventListener('change', async () => {
          const f = fileIn.files?.[0];
          fileIn.value = '';
          if (!f) return;
          setStatus(`Loading IR "${f.name}"…`);
          const res = await dspApi.loadImpulseResponse(await f.arrayBuffer(), f.name);
          setStatus(res?.ok ? `Loaded IR "${f.name}".` : (res?.error || 'Failed to load IR.'));
          renderPane();
        });
        pane.querySelector('#p-conv-clear').addEventListener('click', () => {
          dspApi.clearImpulseResponse();
          setStatus('Impulse Response cleared.');
          renderPane();
        });
        pane.querySelector('#p-conv-en').addEventListener('change', (e) => {
          dspApi.setModule('convolverEnabled', e.target.checked);
          setStatus(e.target.checked ? 'IR Convolver enabled.' : 'IR Convolver bypassed.');
        });
        const mixSlider = pane.querySelector('#p-conv-mix');
        const mixVal = pane.querySelector('#p-conv-mix-val');
        mixSlider.addEventListener('input', () => {
          mixVal.textContent = `${mixSlider.value}%`;
          dspApi.setModule('convolverMix', Number(mixSlider.value) / 100);
        });

        const eqApi = window.__deckDspApi;
        const syncAutoEqRow = () => {
          const est = eqApi?.getState?.();
          const aeqSt = pane.querySelector('#p-autoeq-status');
          const aeqClr = pane.querySelector('#p-autoeq-clear');
          if (aeqSt) aeqSt.textContent = est?.autoEq ? `${est.autoEq.name} (${est.autoEq.count} bands)` : 'None loaded';
          if (aeqClr) aeqClr.disabled = !est?.autoEq;
        };
        syncAutoEqRow();
        pane.querySelector('#p-autoeq-import')?.addEventListener('click', async () => {
          if (!eqApi) return;
          const res = await eqApi.importAutoEq();
          if (res?.canceled) return;
          syncAutoEqRow();
          setStatus(res?.ok ? `Loaded AutoEQ: ${res.name} (${res.count} bands).` : (res?.error || 'AutoEQ import failed.'));
        });
        pane.querySelector('#p-autoeq-clear')?.addEventListener('click', () => {
          if (!eqApi) return;
          eqApi.clearAutoEq();
          syncAutoEqRow();
          setStatus('AutoEQ profile cleared.');
        });
        pane.querySelector('#p-eq-import-eqf')?.addEventListener('click', async () => {
          if (!eqApi) return;
          await eqApi.importEqf();
          setStatus('Processed .eqf preset import.');
        });
        pane.querySelector('#p-eq-export-pack')?.addEventListener('click', async () => {
          if (!eqApi) return;
          const res = await eqApi.exportEqPack();
          if (res?.ok) setStatus('Exported EQ preset pack.');
        });
        pane.querySelector('#p-eq-import-pack')?.addEventListener('click', async () => {
          if (!eqApi) return;
          const res = await eqApi.importEqPack();
          if (res?.canceled) return;
          setStatus(res?.ok ? `Imported ${res.count} EQ preset(s) from pack.` : (res?.error || 'EQ pack import failed.'));
        });
      }
    } else if (activeTab === 'plugins') {
      const host = window.OmniDeckPluginHost;
      const runtimeErrors = host?.getErrors?.() || {};
      const panels = window.OmniDeckPanels?.listPanels?.() || [];

      const pluginRows = pluginList.length
        ? pluginList.map((pl) => {
            const errText = pl.error || runtimeErrors[pl.id] || '';
            return `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid rgba(255,255,255,0.1);border-radius:6px;margin-bottom:6px;background:rgba(0,0,0,0.2);">
                <div style="min-width:0;flex:1;">
                  <div style="font-weight:700;">${esc(pl.name)} <span style="opacity:0.6;font-weight:400;">v${esc(pl.version)}</span></div>
                  <div style="font-size:11px;opacity:0.75;">${esc(pl.description || pl.id)}${pl.author ? ' • by ' + esc(pl.author) : ''}</div>
                  ${errText ? `<div style="font-size:11px;color:#f87171;margin-top:3px;">⚠ ${esc(errText)}</div>` : ''}
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                  <label class="prefs-check" style="margin:0;">
                    <input type="checkbox" data-pl-toggle="${esc(pl.id)}" ${pl.enabled ? 'checked' : ''} ${pl.valid ? '' : 'disabled'} /> Enabled
                  </label>
                  <button class="lib-btn" data-pl-del="${esc(pl.id)}" title="Delete plugin folder">Uninstall</button>
                </div>
              </div>
            `;
          }).join('')
        : `<p class="prefs-hint">No external plugins installed yet. Drop plugin folders into <code>${esc(pluginDir || 'plugins/')}</code> or install a <code>.odplugin</code> / <code>.zip</code> archive.</p>`;

      const panelBtns = panels.map((pn) =>
        `<button class="lib-btn" data-open-panel="${esc(pn.id)}">${esc(pn.label)}${pn.builtin ? '' : ' ★'}</button>`
      ).join('');

      pane.innerHTML = `
        <div class="prefs-section">
          <h4>Installed Plugins</h4>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <button class="lib-btn" id="p-pl-install">Install Plugin (.odplugin / .zip)…</button>
            <button class="lib-btn" id="p-pl-open-dir">Open Plugins Folder</button>
            <button class="lib-btn" id="p-pl-reload">↻ Reload Plugins</button>
          </div>
          ${pluginRows}
        </div>

        <div class="prefs-section">
          <h4>Registered Workspace Panels</h4>
          <p class="prefs-hint" style="margin-bottom:8px;">Click any panel to open it in the active BSP workspace (★ = modular/plugin panel):</p>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">${panelBtns}</div>
        </div>
      `;

      pane.querySelector('#p-pl-install').addEventListener('click', async () => {
        if (!host?.installPlugin) return;
        setStatus('Installing plugin…');
        const res = await host.installPlugin();
        if (res?.canceled) { setStatus(''); return; }
        if (res?.ok) {
          await refreshData();
          setStatus(`Installed plugin "${res.id || 'archive'}".`);
          renderPane();
        } else {
          setStatus(res?.error || 'Plugin install failed.');
        }
      });

      pane.querySelector('#p-pl-open-dir').addEventListener('click', async () => {
        await host?.openPluginsDir?.();
        setStatus('Opened plugins folder.');
      });

      pane.querySelector('#p-pl-reload').addEventListener('click', async () => {
        await host?.reload?.();
        await refreshData();
        setStatus('Plugins reloaded.');
        renderPane();
      });

      pane.querySelectorAll('[data-pl-toggle]').forEach((cb) => {
        cb.addEventListener('change', async () => {
          const id = cb.dataset.plToggle;
          await host?.setEnabled?.(id, cb.checked);
          await refreshData();
          setStatus(`Plugin "${id}" ${cb.checked ? 'enabled' : 'disabled'}.`);
          renderPane();
        });
      });

      pane.querySelectorAll('[data-pl-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.plDel;
          if (!confirm(`Uninstall plugin "${id}" and remove its folder?`)) return;
          const res = await host?.uninstallPlugin?.(id);
          await refreshData();
          setStatus(res?.ok ? `Uninstalled "${id}".` : (res?.error || 'Uninstall failed.'));
          renderPane();
        });
      });

      pane.querySelectorAll('[data-open-panel]').forEach((btn) => {
        btn.addEventListener('click', () => {
          window.OmniDeckPanels?.openPanel?.(btn.dataset.openPanel);
          backdrop.hidden = true;
        });
      });
    } else if (activeTab === 'controls') {
      const ctrl = window.OmniDeckControls;
      const mcfg = ctrl?.getMouseSettings?.() || { wheelEnabled: true, wheelInvert: false, wheelFineMod: 'shift', dblRightClickReset: true };
      const actions = ctrl?.getActions?.() || [];
      const globalShorts = desktopSettings?.shortcuts || {};
      const globalLabels = {
        'play-pause': 'Global Play / Pause',
        prev: 'Global Previous Track',
        next: 'Global Next Track',
        mute: 'Global Mute',
        stop: 'Global Stop',
        'toggle-detach': 'Global Detach / Dock',
        'show-hide': 'Global Show / Hide Deck',
        'toggle-projectm': 'Global Toggle projectM'
      };

      const fmtKey = (c) => (c ? (ctrl?.formatCombo ? ctrl.formatCombo(c) : c) : 'Unbound');

      const appRows = actions.map((a) => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
          <div><span style="opacity:0.55;font-size:10px;text-transform:uppercase;margin-right:6px;">${esc(a.group)}</span>${esc(a.label)}</div>
          <div style="display:flex;gap:5px;align-items:center;">
            <button class="lib-btn" data-bind-app="${esc(a.id)}" style="min-width:110px;font-family:monospace;">${esc(fmtKey(a.current))}</button>
            <button class="lib-btn" data-clear-app="${esc(a.id)}" title="Unbind">✕</button>
          </div>
        </div>
      `).join('');

      const globalRows = Object.keys(globalLabels).map((k) => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
          <div>${esc(globalLabels[k])}</div>
          <div style="display:flex;gap:5px;align-items:center;">
            <button class="lib-btn" data-bind-global="${esc(k)}" style="min-width:170px;font-family:monospace;">${esc(fmtKey(globalShorts[k]))}</button>
            <button class="lib-btn" data-clear-global="${esc(k)}" title="Unbind">✕</button>
          </div>
        </div>
      `).join('');

      pane.innerHTML = `
        <div class="prefs-section">
          <h4>Mouse &amp; Slider Ergonomics</h4>
          <label class="prefs-check"><input type="checkbox" id="p-m-wheel" ${mcfg.wheelEnabled ? 'checked' : ''} /> Enable mouse wheel control on all sliders</label>
          <label class="prefs-check"><input type="checkbox" id="p-m-inv" ${mcfg.wheelInvert ? 'checked' : ''} /> Invert mouse wheel direction on sliders</label>
          <label class="prefs-check"><input type="checkbox" id="p-m-dbl" ${mcfg.dblRightClickReset ? 'checked' : ''} /> Double-right-click any slider to center / reset</label>
          <div style="display:flex;align-items:center;gap:10px;margin-top:6px;">
            <span>Fine-precision wheel modifier:</span>
            <select id="p-m-mod" class="lib-select">
              <option value="shift" ${mcfg.wheelFineMod === 'shift' ? 'selected' : ''}>Shift</option>
              <option value="ctrl" ${mcfg.wheelFineMod === 'ctrl' ? 'selected' : ''}>Ctrl / Cmd</option>
              <option value="alt" ${mcfg.wheelFineMod === 'alt' ? 'selected' : ''}>${bridge.platform === 'darwin' ? 'Option' : 'Alt'}</option>
            </select>
          </div>
        </div>

        <div class="prefs-section">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
            <h4 style="margin:0;">In-App Keyboard Shortcuts</h4>
            <button class="lib-btn" id="p-kb-reset">Reset In-App Defaults</button>
          </div>
          <p class="prefs-hint" style="margin-bottom:8px;">Click any binding and press a new key combination (Esc to cancel).</p>
          ${appRows}
        </div>

        <div class="prefs-section">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
            <h4 style="margin:0;">Global OS Shortcuts</h4>
            <button class="lib-btn" id="p-gkb-reset">Reset Global Defaults</button>
          </div>
          <p class="prefs-hint" style="margin-bottom:8px;">Active system-wide when Global Shortcuts are enabled in Desktop &amp; Updates.</p>
          ${globalRows}
        </div>
      `;

      pane.querySelector('#p-m-wheel').addEventListener('change', (e) => {
        ctrl?.updateMouseSettings({ wheelEnabled: e.target.checked });
        setStatus('Slider wheel setting saved.');
      });
      pane.querySelector('#p-m-inv').addEventListener('change', (e) => {
        ctrl?.updateMouseSettings({ wheelInvert: e.target.checked });
        setStatus('Wheel direction saved.');
      });
      pane.querySelector('#p-m-dbl').addEventListener('change', (e) => {
        ctrl?.updateMouseSettings({ dblRightClickReset: e.target.checked });
        setStatus('Double-right-click setting saved.');
      });
      pane.querySelector('#p-m-mod').addEventListener('change', (e) => {
        ctrl?.updateMouseSettings({ wheelFineMod: e.target.value });
        setStatus('Fine-precision modifier saved.');
      });

      function startCapture(btn, onCaptured) {
        if (!ctrl) return;
        ctrl.setRecording(true);
        const orig = btn.textContent;
        btn.textContent = 'Press keys…';
        const handler = (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (e.key === 'Escape') {
            cleanup();
            btn.textContent = orig;
            return;
          }
          const combo = ctrl.eventToCombo(e);
          if (!combo) return;
          cleanup();
          onCaptured(combo);
        };
        const cleanup = () => {
          window.removeEventListener('keydown', handler, true);
          ctrl.setRecording(false);
        };
        window.addEventListener('keydown', handler, true);
      }

      pane.querySelectorAll('[data-bind-app]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.bindApp;
          startCapture(btn, (combo) => {
            ctrl.setKeybind(id, combo);
            setStatus(`Bound "${id}" to ${combo}.`);
            renderPane();
          });
        });
      });

      pane.querySelectorAll('[data-clear-app]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.clearApp;
          ctrl.setKeybind(id, '');
          setStatus(`Unbound "${id}".`);
          renderPane();
        });
      });

      pane.querySelector('#p-kb-reset').addEventListener('click', () => {
        ctrl?.resetKeybinds();
        setStatus('In-app keybinds reset to defaults.');
        renderPane();
      });

      pane.querySelectorAll('[data-bind-global]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.bindGlobal;
          startCapture(btn, async (combo) => {
            const acc = ctrl.comboToAccelerator(combo);
            const next = await bridge.updateSettings({ shortcuts: { [key]: acc } });
            if (next) desktopSettings = next;
            setStatus(`Global shortcut "${key}" set to ${acc}.`);
            renderPane();
          });
        });
      });

      pane.querySelectorAll('[data-clear-global]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const key = btn.dataset.clearGlobal;
          const next = await bridge.updateSettings({ shortcuts: { [key]: '' } });
          if (next) desktopSettings = next;
          setStatus(`Global shortcut "${key}" cleared.`);
          renderPane();
        });
      });

      pane.querySelector('#p-gkb-reset').addEventListener('click', async () => {
        const defaults = {
          'play-pause': 'CommandOrControl+Alt+P',
          prev: 'CommandOrControl+Alt+Left',
          next: 'CommandOrControl+Alt+Right',
          mute: 'CommandOrControl+Alt+M',
          stop: 'CommandOrControl+Alt+X',
          'toggle-detach': 'CommandOrControl+Alt+D',
          'show-hide': 'CommandOrControl+Alt+B',
          'toggle-projectm': 'CommandOrControl+Alt+V'
        };
        const next = await bridge.updateSettings({ shortcuts: defaults });
        if (next) desktopSettings = next;
        setStatus('Global OS shortcuts reset to defaults.');
        renderPane();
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
