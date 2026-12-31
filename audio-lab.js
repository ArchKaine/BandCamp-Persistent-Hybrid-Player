/* ============================================================================
 * OmniDeck Studio v5 — Live Inspector Panel (Selection & Playback-Aware)
 * First-party consumer of window.OmniDeckPanels.registerPanel()
 * ============================================================================ */
(() => {
  'use strict';

  function injectStyles() {
    if (document.getElementById('audio-lab-styles')) return;
    const style = document.createElement('style');
    style.id = 'audio-lab-styles';
    style.textContent = `
      .alab-root {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        padding: 10px 12px;
        gap: 10px;
        overflow: auto;
        color: var(--text, #e2e8f0);
        font-size: 12px;
      }
      .alab-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        padding-bottom: 8px;
        border-bottom: 1px solid var(--border, rgba(255,255,255,0.08));
      }
      .alab-track-info {
        min-width: 0;
        flex: 1 1 220px;
      }
      .alab-title-row {
        display: flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
      }
      .alab-title {
        font-size: 13px;
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .alab-mode-pill {
        flex-shrink: 0;
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.05em;
        padding: 1px 6px;
        border-radius: 999px;
        text-transform: uppercase;
      }
      .alab-mode-pill.sel {
        background: rgba(168,85,247,0.22);
        color: #d8b4fe;
        border: 1px solid rgba(168,85,247,0.4);
      }
      .alab-mode-pill.play {
        background: var(--accent-tint, rgba(56,189,248,0.18));
        color: #7dd3fc;
        border: 1px solid var(--accent-border, rgba(56,189,248,0.4));
      }
      .alab-sub {
        font-size: 11px;
        color: var(--text-muted, #939cad);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        margin-top: 2px;
      }
      .alab-actions {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
        align-items: center;
      }
      .alab-btn {
        padding: 4px 10px;
        border-radius: var(--radius-sm, 5px);
        border: 1px solid var(--border-strong, rgba(255,255,255,0.16));
        background: var(--bg-elevated, rgba(255,255,255,0.06));
        color: var(--text, inherit);
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }
      .alab-btn:hover { background: var(--bg-hover, rgba(255,255,255,0.13)); }
      .alab-btn.primary {
        border-color: var(--accent-border, rgba(56,189,248,0.5));
        background: var(--accent-tint, rgba(56,189,248,0.16));
      }
      .alab-btn:disabled { opacity: 0.45; cursor: default; }
      .alab-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 8px;
      }
      .alab-card {
        background: var(--bg-elevated, rgba(0,0,0,0.24));
        border: 1px solid var(--border, rgba(255,255,255,0.08));
        border-radius: var(--radius-md, 7px);
        padding: 9px 10px;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .alab-k {
        font-size: 10px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--text-muted, #939cad);
      }
      .alab-v {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 17px;
        font-weight: 700;
      }
      .alab-meta {
        font-size: 10.5px;
        opacity: 0.78;
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .alab-badge {
        display: inline-block;
        padding: 1px 6px;
        border-radius: 4px;
        font-size: 10px;
        font-weight: 700;
      }
      .alab-badge.ok   { background: rgba(34,197,94,0.18); color: #4ade80; }
      .alab-badge.warn { background: rgba(250,204,21,0.18); color: #facc15; }
      .alab-badge.bad  { background: rgba(239,68,68,0.22); color: #f87171; }
      .alab-details {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
        gap: 6px 12px;
        padding: 8px 10px;
        border-radius: var(--radius-md, 7px);
        background: var(--bg-elevated, rgba(0,0,0,0.2));
        border: 1px solid var(--border, rgba(255,255,255,0.07));
        font-size: 11px;
      }
      .alab-detail-row {
        display: flex;
        gap: 6px;
        min-width: 0;
      }
      .alab-detail-k {
        color: var(--text-muted, #939cad);
        flex-shrink: 0;
      }
      .alab-detail-v {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .alab-spec-box {
        background: var(--bg-inset, rgba(0,0,0,0.35));
        border: 1px solid var(--border, rgba(255,255,255,0.08));
        border-radius: var(--radius-md, 7px);
        padding: 8px;
        display: none;
        flex-direction: column;
        gap: 6px;
      }
      .alab-spec-box.open { display: flex; }
      .alab-spec-box img {
        width: 100%;
        height: auto;
        border-radius: 4px;
        display: block;
      }
      .alab-status {
        font-size: 11px;
        opacity: 0.72;
        min-height: 15px;
      }
    `;
    document.head.appendChild(style);
  }

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function fmt(v, suffix = '', digits = 1) {
    if (v === null || v === undefined || !Number.isFinite(Number(v))) return '—';
    return `${Number(v).toFixed(digits)}${suffix}`;
  }

  function fmtDur(sec) {
    const n = Number(sec);
    if (!Number.isFinite(n) || n <= 0) return '—';
    const m = Math.floor(n / 60);
    const s = Math.floor(n % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function lufsBadge(lufs) {
    if (!Number.isFinite(Number(lufs))) return '';
    const n = Number(lufs);
    if (n > -9) return '<span class="alab-badge bad">Brickwalled / Hot</span>';
    if (n > -12) return '<span class="alab-badge warn">Loud Master</span>';
    if (n >= -17) return '<span class="alab-badge ok">Balanced</span>';
    return '<span class="alab-badge ok">High Dynamics</span>';
  }

  function tpBadge(tp) {
    if (!Number.isFinite(Number(tp))) return '';
    const n = Number(tp);
    if (n > 0) return '<span class="alab-badge bad">ISP Clip!</span>';
    if (n > -0.5) return '<span class="alab-badge warn">Tight Headroom</span>';
    return '<span class="alab-badge ok">Clean Headroom</span>';
  }

  function mountAudioLab(container) {
    injectStyles();
    container.innerHTML = `
      <div class="alab-root">
        <div class="alab-hdr">
          <div class="alab-track-info">
            <div class="alab-title-row">
              <div class="alab-title" id="alab-title">No local track active</div>
              <span class="alab-mode-pill play" id="alab-mode" hidden>NOW PLAYING</span>
            </div>
            <div class="alab-sub" id="alab-sub">Click any track in Media Library or play a local file to inspect live telemetry &amp; tags</div>
          </div>
          <div class="alab-actions">
            <button class="alab-btn primary" id="alab-scan-btn" type="button">⚡ Deep Scan</button>
            <button class="alab-btn" id="alab-rescan-btn" type="button" title="Force fresh ffmpeg ebur128 + astats pass">↻ Force</button>
            <button class="alab-btn" id="alab-spec-btn" type="button">📊 Spectrogram</button>
            <button class="alab-btn" id="alab-sync-btn" type="button" title="Jump back to currently playing track">◎ Playing</button>
          </div>
        </div>
        <div class="alab-status" id="alab-status"></div>
        <div class="alab-grid" id="alab-grid"></div>
        <div class="alab-details" id="alab-details" hidden></div>
        <div class="alab-spec-box" id="alab-spec-box">
          <div class="alab-k">FFmpeg Spectrogram</div>
          <img id="alab-spec-img" alt="Track Spectrogram" />
        </div>
      </div>
    `;

    const titleEl = container.querySelector('#alab-title');
    const modeEl = container.querySelector('#alab-mode');
    const subEl = container.querySelector('#alab-sub');
    const statusEl = container.querySelector('#alab-status');
    const gridEl = container.querySelector('#alab-grid');
    const detailsEl = container.querySelector('#alab-details');
    const scanBtn = container.querySelector('#alab-scan-btn');
    const rescanBtn = container.querySelector('#alab-rescan-btn');
    const specBtn = container.querySelector('#alab-spec-btn');
    const syncBtn = container.querySelector('#alab-sync-btn');
    const specBox = container.querySelector('#alab-spec-box');
    const specImg = container.querySelector('#alab-spec-img');

    let currentTrack = null;
    let sourceMode = 'playing'; // 'selected' | 'playing'
    let busy = false;

    function setBusy(flag, msg = '') {
      busy = flag;
      scanBtn.disabled = flag || !currentTrack?.path;
      rescanBtn.disabled = flag || !currentTrack?.path;
      specBtn.disabled = flag || !currentTrack?.path;
      statusEl.textContent = msg;
    }

    function setTargetTrack(t, mode) {
      if (t?.path !== currentTrack?.path) {
        specBox.classList.remove('open');
        specImg.removeAttribute('src');
      }
      currentTrack = t || null;
      sourceMode = mode;
      renderMetrics(currentTrack);
    }

    function renderMetrics(t) {
      if (!t) {
        titleEl.textContent = 'No local track active';
        modeEl.hidden = true;
        subEl.textContent = 'Click any track in Media Library or play a local file to inspect live telemetry & tags.';
        gridEl.innerHTML = '';
        detailsEl.hidden = true;
        setBusy(false, '');
        return;
      }

      titleEl.textContent = t.title || t.path?.split(/[\\/]/).pop() || 'Untitled';
      modeEl.hidden = false;
      modeEl.textContent = sourceMode === 'selected' ? 'SELECTED' : 'NOW PLAYING';
      modeEl.className = `alab-mode-pill ${sourceMode === 'selected' ? 'sel' : 'play'}`;

      const codec = t.format || t.codec || '';
      const bits = [
        t.artist,
        t.album,
        t.year ? String(t.year) : '',
        codec ? String(codec).toUpperCase() : '',
        t.bitrate ? `${t.bitrate} kbps` : '',
        fmtDur(t.duration) !== '—' ? fmtDur(t.duration) : ''
      ].filter(Boolean);
      subEl.textContent = bits.join(' • ') || t.path || '';

      gridEl.innerHTML = `
        <div class="alab-card">
          <div class="alab-k">Integrated Loudness</div>
          <div class="alab-v">${fmt(t.lufs, ' LUFS')}</div>
          <div class="alab-meta">${lufsBadge(t.lufs)}</div>
        </div>
        <div class="alab-card">
          <div class="alab-k">True Peak (ITU-R BS.1770)</div>
          <div class="alab-v">${fmt(t.truePeak, ' dBTP', 2)}</div>
          <div class="alab-meta">${tpBadge(t.truePeak)}</div>
        </div>
        <div class="alab-card">
          <div class="alab-k">Loudness Range (LRA)</div>
          <div class="alab-v">${fmt(t.lra, ' LU')}</div>
          <div class="alab-meta">Macro dynamic contrast</div>
        </div>
        <div class="alab-card">
          <div class="alab-k">Crest Factor / RMS</div>
          <div class="alab-v">${fmt(t.crestFactor, ' dB')}</div>
          <div class="alab-meta">RMS: ${fmt(t.rmsDb, ' dB')}</div>
        </div>
        <div class="alab-card">
          <div class="alab-k">Dynamic Range &amp; Tempo</div>
          <div class="alab-v">${(t.drScore ?? t.dr) ? `DR${Math.round(Number(t.drScore ?? t.dr))}` : '—'}</div>
          <div class="alab-meta">BPM: ${fmt(t.bpm, '', 0)} • Key: ${esc(t.camelot || t.key || '—')}</div>
        </div>
        <div class="alab-card">
          <div class="alab-k">DC Offset &amp; Floor</div>
          <div class="alab-v">${t.dcOffset !== undefined && t.dcOffset !== null ? Number(t.dcOffset).toFixed(4) : '—'}</div>
          <div class="alab-meta">Floor: ${fmt(t.noiseFloorDb, ' dB')} • Spec: ${esc(t.spectralStatus || t.specStatus || t.spec || '—')}</div>
        </div>
      `;

      const rgTrack = t.replaygainTrackGain ?? t.rgTrackGain ?? t.replayGain ?? null;
      const rgAlbum = t.replaygainAlbumGain ?? t.rgAlbumGain ?? null;
      const lastPlayed = t.lastPlayedAt ? new Date(t.lastPlayedAt).toLocaleDateString() : 'Never';

      detailsEl.hidden = false;
      detailsEl.innerHTML = `
        <div class="alab-detail-row"><span class="alab-detail-k">Genre:</span><span class="alab-detail-v" title="${esc(t.genre || '')}">${esc(t.genre || '—')}</span></div>
        <div class="alab-detail-row"><span class="alab-detail-k">ReplayGain:</span><span class="alab-detail-v">Trk ${rgTrack !== null ? fmt(rgTrack, ' dB', 2) : '—'} / Alb ${rgAlbum !== null ? fmt(rgAlbum, ' dB', 2) : '—'}</span></div>
        <div class="alab-detail-row"><span class="alab-detail-k">Plays:</span><span class="alab-detail-v">${Number(t.playCount ?? t.plays ?? 0)} (Last: ${esc(lastPlayed)})</span></div>
        <div class="alab-detail-row"><span class="alab-detail-k">File:</span><span class="alab-detail-v" title="${esc(t.path || '')}">${esc(t.path || '—')}</span></div>
      `;

      setBusy(
        false,
        t.lufs !== undefined && t.lufs !== null
          ? 'Live • Cached in SQLite (omnideck.db)'
          : 'Live • Click ⚡ Deep Scan to run ffmpeg ebur128 + astats'
      );
    }

    function getPlayingTrackKey() {
      const cur = window.OmniDeckAutoDJ?.getState?.()?.currentTrack || null;
      if (cur) return String(cur.localPath || cur.filePath || cur.path || `${cur.artist || ''}|${cur.title || ''}`);
      return (document.getElementById('hero-title')?.textContent || '').trim();
    }

    async function syncActiveTrack() {
      try {
        const snap = await window.deckBridge?.library?.getSnapshot?.();
        const tracks = Array.isArray(snap?.tracks) ? snap.tracks : [];
        const cur = window.OmniDeckAutoDJ?.getState?.()?.currentTrack || null;
        const curPath = String(cur?.localPath || cur?.filePath || cur?.path || '').trim();
        let match = null;
        if (curPath) {
          match = tracks.find((t) => t.path === curPath) || null;
        }
        if (!match && cur?.title) {
          const ct = String(cur.title || '').trim().toLowerCase();
          const ca = String(cur.artist || '').trim().toLowerCase();
          match = tracks.find((t) =>
            (t.title || '').toLowerCase() === ct &&
            (!ca || (t.artist || '').toLowerCase() === ca)
          ) || tracks.find((t) => (t.title || '').toLowerCase() === ct) || null;
        }
        if (!match) {
          const domTitle = (document.getElementById('hero-title')?.textContent || '').trim().toLowerCase();
          const domSub = (document.getElementById('hero-sub')?.textContent || '').trim().toLowerCase();
          const domArtist = domSub.split('•')[0].split('—')[0].trim();
          if (domTitle) {
            match = tracks.find((t) =>
              (t.title || '').toLowerCase() === domTitle &&
              (!domArtist || (t.artist || '').toLowerCase() === domArtist)
            ) || tracks.find((t) => (t.title || '').toLowerCase() === domTitle) || null;
          }
        }
        if (!match && tracks.length) {
          match = [...tracks].sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))[0];
        }
        setTargetTrack(match || null, 'playing');
      } catch (err) {
        statusEl.textContent = `Sync error: ${err?.message || err}`;
      }
    }

    async function runScan(force = false) {
      if (!currentTrack?.path || busy) return;
      setBusy(true, 'Running ffmpeg ebur128 + astats…');
      try {
        const res = await window.deckBridge.library.analyzeAudiophile({ path: currentTrack.path, force });
        if (!res?.ok) {
          setBusy(false, res?.error || 'Analysis failed.');
          return;
        }
        currentTrack = res.track ? { ...currentTrack, ...res.track } : { ...currentTrack, ...res.metrics };
        renderMetrics(currentTrack);
        statusEl.textContent = res.cached ? 'Loaded from SQLite cache.' : 'Deep scan complete — saved to SQLite.';
      } catch (err) {
        setBusy(false, `Scan failed: ${err?.message || err}`);
      }
    }

    scanBtn.addEventListener('click', () => runScan(false));
    rescanBtn.addEventListener('click', () => runScan(true));
    syncBtn.addEventListener('click', () => syncActiveTrack());
    specBtn.addEventListener('click', async () => {
      if (!currentTrack?.path || busy) return;
      if (specBox.classList.contains('open') && specImg.src) {
        specBox.classList.remove('open');
        return;
      }
      setBusy(true, 'Generating spectrogram PNG via ffmpeg…');
      try {
        const res = await window.deckBridge.library.inspectSpectrum(currentTrack.path);
        if (res?.ok && (res.dataUrl || res.image)) {
          specImg.src = res.dataUrl || res.image;
          specBox.classList.add('open');
          setBusy(false, 'Spectrogram ready.');
        } else {
          setBusy(false, res?.error || 'Could not generate spectrogram.');
        }
      } catch (err) {
        setBusy(false, `Spectrogram error: ${err?.message || err}`);
      }
    });

    // Live-follow Media Library selection while mounted
    const onTrackSelected = (ev) => {
      const t = ev?.detail?.track || null;
      if (t) setTargetTrack(t, 'selected');
      else syncActiveTrack();
    };
    window.addEventListener('omnideck:track-selected', onTrackSelected);

    // Live-follow playback changes while mounted
    let lastPlayingKey = getPlayingTrackKey();
    const onAutoDjUpdated = () => {
      const nextKey = getPlayingTrackKey();
      if (nextKey && nextKey !== lastPlayingKey) {
        lastPlayingKey = nextKey;
        syncActiveTrack();
      }
    };
    window.addEventListener('omnideck:autodj-updated', onAutoDjUpdated);

    const titleNode = document.getElementById('hero-title');
    let mo = null;
    if (titleNode) {
      mo = new MutationObserver(() => {
        const nextKey = getPlayingTrackKey();
        if (nextKey && nextKey !== lastPlayingKey) {
          lastPlayingKey = nextKey;
          syncActiveTrack();
        }
      });
      mo.observe(titleNode, { childList: true, characterData: true, subtree: true });
    }

    container.__alabCleanup = () => {
      window.removeEventListener('omnideck:track-selected', onTrackSelected);
      window.removeEventListener('omnideck:autodj-updated', onAutoDjUpdated);
      if (mo) { try { mo.disconnect(); } catch {} }
    };

    // Initial target: use active library selection if one exists, otherwise Now Playing
    if (window.__omniDeckSelection?.track) {
      setTargetTrack(window.__omniDeckSelection.track, 'selected');
    } else {
      syncActiveTrack();
    }
  }

  function unmountAudioLab(container) {
    if (container && typeof container.__alabCleanup === 'function') {
      container.__alabCleanup();
      delete container.__alabCleanup;
    }
  }

  if (window.OmniDeckPanels?.registerPanel) {
    window.OmniDeckPanels.registerPanel({
      id: 'audio-lab',
      label: 'Live Inspector',
      pref: 'wide',
      mount: mountAudioLab,
      unmount: unmountAudioLab
    });
  }
})();
