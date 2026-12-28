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
            ${/win/i.test(navigator.platform || navigator.userAgent) ? '<button class="lib-btn" id="p-import-win-lib" title="Import all member folders from Windows Music Library (.library-ms)">Import Windows Music Library</button>' : ''}
            <button class="lib-btn" id="p-rescan">Rescan Now</button>
            <button class="lib-btn" id="p-prune">Prune Missing Files</button>
            <button class="lib-btn" id="p-check-py" title="Re-test Python 3 and mutagen availability without restarting">Check Python / mutagen</button>
          </div>
          <div class="prefs-hint" id="p-py-status" style="margin-top:6px;">${
            (() => {
              const te = libSnap && libSnap.tagEngine;
              if (!te) return 'Tag engine: checking...';
              if (te.ok) return `✅ Tag engine ready (${te.cmd}${te.executable ? ' — ' + te.executable : ''})`;
              const isWin = te.platform === 'win32' || /win/i.test(navigator.platform || navigator.userAgent);
              const cmd = isWin ? 'py -m pip install mutagen' : 'pip3 install mutagen';
              return `⚠ ${!te.hasPython ? 'Python 3 not found' : 'mutagen not installed'} — using filename fallback. Run: ${cmd}`;
            })()
          }</div>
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
          el.textContent = `Detected: ${hw.cores} CPU threads · ${hw.ramGb} GB RAM → Active tier: ${hw.tier.toUpperCase()} (${hw.workers} ffmpeg worker${hw.workers > 1 ? 's' : ''}, ${hw.initialRows} initial rows + ${hw.chunkRows}/scroll)`;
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
        setStatus('Scanning added folder...');
        libSnap = await bridge.library.addWatchFolder();
        setStatus('Watch folder added.');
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
      pane.querySelector('#p-check-py')?.addEventListener('click', async () => {
        if (!bridge.library?.checkPythonEnv) return;
        setStatus('Checking Python 3 and mutagen...');
        const te = await bridge.library.checkPythonEnv();
        if (libSnap) libSnap.tagEngine = te;
        setStatus(te && te.ok
          ? `Python + mutagen detected (${te.cmd}).`
          : (!te?.hasPython ? 'Python 3 not found on PATH.' : 'Python found, but mutagen is not installed.'));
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
        <div class="prefs-section">
          <div class="prefs-section-title">Headphone DSP &amp; Balance</div>
          <label class="prefs-check">
            <input type="checkbox" id="p-dsp-crossfeed" />
            <span>Headphone Crossfeed (BS2B-style low-pass blend for hard-panned mixes)</span>
          </label>
          <label class="prefs-check">
            <input type="checkbox" id="p-dsp-mono" />
            <span>Mono Output (sum left &amp; right channels)</span>
          </label>
          <div class="prefs-row">
            <span>Stereo Balance</span>
            <input type="range" id="p-dsp-balance" min="-1" max="1" step="0.05" value="0" style="flex:1;max-width:200px;" />
            <span id="p-dsp-balance-val" style="min-width:48px;text-align:right;">Center</span>
            <button class="lib-btn" id="p-dsp-balance-center">Center</button>
          </div>
        </div>
        <div class="prefs-section">
          <div class="prefs-section-title">EQ Presets &amp; AutoEQ Profiles</div>
          <div class="prefs-row" style="gap:6px;flex-wrap:wrap;">
            <span style="min-width:96px;">AutoEQ (.txt)</span>
            <span id="p-autoeq-status" class="prefs-hint" style="margin:0;flex:1;">None loaded</span>
            <button class="lib-btn" id="p-autoeq-import">Load .txt…</button>
            <button class="lib-btn" id="p-autoeq-clear" disabled>Clear</button>
          </div>
          <div class="prefs-row" style="margin-top:8px;gap:6px;flex-wrap:wrap;">
            <button class="lib-btn" id="p-eq-import-eqf">Import .eqf…</button>
            <button class="lib-btn" id="p-eq-winamp-repo">Winamp Pack (GitHub)</button>
            <button class="lib-btn" id="p-eq-export-pack">Export Pack…</button>
            <button class="lib-btn" id="p-eq-import-pack">Import Pack…</button>
          </div>
          <div class="prefs-hint">
            Import EqualizerAPO / AutoEQ headphone profiles, classic Winamp .eqf / JSON packs, or back up your custom EQ presets.
          </div>
        </div>
      `;

      pane.querySelector('#p-exclusive-sync').addEventListener('change', (e) => {
        const val = Boolean(e.target.checked);
        if (hooks.updatePrefs) hooks.updatePrefs({ exclusiveAudioSync: val });
        setStatus(val ? 'Exclusive audio handoff enabled.' : 'Exclusive audio handoff disabled.');
      });

      // --- Headphone DSP & EQ Presets/Imports Wiring ---
      const getDspApi = () => window.__deckDspApi;
      const syncDspPrefsUi = () => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        const st = dspApi.getState();
        const cfEl = pane.querySelector('#p-dsp-crossfeed');
        const moEl = pane.querySelector('#p-dsp-mono');
        const balEl = pane.querySelector('#p-dsp-balance');
        const balVal = pane.querySelector('#p-dsp-balance-val');
        const aeqSt = pane.querySelector('#p-autoeq-status');
        const aeqClr = pane.querySelector('#p-autoeq-clear');
        if (cfEl) cfEl.checked = Boolean(st.crossfeed);
        if (moEl) moEl.checked = Boolean(st.mono);
        if (balEl) balEl.value = String(st.balance || 0);
        if (balVal) {
          const b = Number(st.balance) || 0;
          balVal.textContent = Math.abs(b) < 0.01 ? 'Center' : (b < 0 ? `L ${Math.round(Math.abs(b) * 100)}%` : `R ${Math.round(b * 100)}%`);
        }
        if (aeqSt) aeqSt.textContent = st.autoEq ? `${st.autoEq.name} (${st.autoEq.count} bands)` : 'None loaded';
        if (aeqClr) aeqClr.disabled = !st.autoEq;
      };
      syncDspPrefsUi();

      pane.querySelector('#p-dsp-crossfeed')?.addEventListener('change', (e) => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        dspApi.setCrossfeed(Boolean(e.target.checked));
        syncDspPrefsUi();
        setStatus(e.target.checked ? 'Headphone Crossfeed enabled.' : 'Headphone Crossfeed disabled.');
      });
      pane.querySelector('#p-dsp-mono')?.addEventListener('change', (e) => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        dspApi.setMono(Boolean(e.target.checked));
        syncDspPrefsUi();
        setStatus(e.target.checked ? 'Mono output enabled.' : 'Stereo output enabled.');
      });
      pane.querySelector('#p-dsp-balance')?.addEventListener('input', (e) => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        dspApi.setBalance(Number(e.target.value) || 0);
        syncDspPrefsUi();
      });
      pane.querySelector('#p-dsp-balance-center')?.addEventListener('click', () => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        dspApi.setBalance(0);
        syncDspPrefsUi();
        setStatus('Stereo balance centered.');
      });
      pane.querySelector('#p-autoeq-import')?.addEventListener('click', async () => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        const res = await dspApi.importAutoEq();
        if (res?.canceled) return;
        syncDspPrefsUi();
        setStatus(res?.ok ? `Loaded AutoEQ: ${res.name} (${res.count} bands).` : (res?.error || 'AutoEQ import failed.'));
      });
      pane.querySelector('#p-autoeq-clear')?.addEventListener('click', () => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        dspApi.clearAutoEq();
        syncDspPrefsUi();
        setStatus('AutoEQ profile cleared.');
      });
      pane.querySelector('#p-eq-import-eqf')?.addEventListener('click', async () => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        await dspApi.importEqf();
        setStatus('Processed .eqf preset import.');
      });
      pane.querySelector('#p-eq-winamp-repo')?.addEventListener('click', async (e) => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        const btn = e.currentTarget;
        const prev = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Fetching…';
        try {
          const res = await dspApi.importWinampRepo();
          setStatus(res?.ok ? `Imported ${res.count} classic Winamp EQ presets.` : (res?.error || 'Winamp Pack import failed.'));
        } finally {
          btn.textContent = prev;
          btn.disabled = false;
        }
      });
      pane.querySelector('#p-eq-export-pack')?.addEventListener('click', async () => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        const res = await dspApi.exportEqPack();
        if (res?.ok) setStatus('Exported EQ preset pack.');
      });
      pane.querySelector('#p-eq-import-pack')?.addEventListener('click', async () => {
        const dspApi = getDspApi(); if (!dspApi) { setStatus('Audio DSP bridge not ready.'); return; }
        const res = await dspApi.importEqPack();
        if (res?.canceled) return;
        setStatus(res?.ok ? `Imported ${res.count} EQ preset(s) from pack.` : (res?.error || 'EQ pack import failed.'));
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
