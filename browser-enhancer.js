(() => {
  'use strict';
  if (window.__bchBrowserEnhancerLoaded) return;
  window.__bchBrowserEnhancerLoaded = true;

  const bridge = window.__bcDesktopBridge;
  if (!bridge) return;

  const NAV_HEIGHT = 38;
  let darkModeEnabled = false;
  let accentHex = '#1da0c3';
  let currentMirror = null;

  // ---------------------------------------------------------------------------
  // 1. Modern UI Facelift (Fluid Utility Pages + Sleek Artist/Album Cards)
  // ---------------------------------------------------------------------------
  function isUtilityPage() {
    const host = (location.hostname || '').toLowerCase();
    const path = (location.pathname || '/').toLowerCase();
    if (host !== 'bandcamp.com' && host !== 'www.bandcamp.com') return false;
    if (path.startsWith('/album/') || path.startsWith('/track/')) return false;
    return true;
  }

  function applySmartDarkMode(enabled) {
    darkModeEnabled = Boolean(enabled);
    const existing = document.getElementById('bch-smart-dark-css');
    if (!darkModeEnabled) {
      if (existing) existing.remove();
      return;
    }
    if (existing) existing.remove();

    const utility = isUtilityPage();
    const style = document.createElement('style');
    style.id = 'bch-smart-dark-css';

    const sharedModernCss = `
      :root {
        --bch-bg: #0f1115;
        --bch-surface: #161920;
        --bch-elevated: #1d222c;
        --bch-border: rgba(255, 255, 255, 0.09);
        --bch-border-strong: rgba(255, 255, 255, 0.16);
        --bch-text: #edf0f5;
        --bch-muted: #96a0b2;
        --bch-accent: ${accentHex};
      }
      body, button, input, select, textarea {
        font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        -webkit-font-smoothing: antialiased;
      }
      /* Blend Bandcamp's native menubar seamlessly */
      #hd, #menubar-wrapper, .menubar-outer, .menubar-2018, .header-rework-2018,
      #propOpenWrapper #menubar-wrapper {
        background: #12151b !important;
        border-bottom: 1px solid var(--bch-border) !important;
        box-shadow: none !important;
        color: var(--bch-text) !important;
      }
      #menubar-wrapper a, .menubar-2018 a, .header-rework-2018 a {
        color: var(--bch-text) !important;
      }
      #menubar-wrapper input, .menubar-2018 input, .search-input, input[type="search"], input[type="text"] {
        background: #0b0d11 !important;
        color: var(--bch-text) !important;
        border: 1px solid var(--bch-border-strong) !important;
        border-radius: 8px !important;
      }
      /* Modern scrollbars */
      ::-webkit-scrollbar { width: 10px; height: 10px; }
      ::-webkit-scrollbar-track { background: #0d0f13; }
      ::-webkit-scrollbar-thumb { background: #262c38; border-radius: 999px; border: 2px solid #0d0f13; }
      ::-webkit-scrollbar-thumb:hover { background: #363f50; }
    `;

    const utilityCss = `
      html, body, #pgBd, #centerWrapper, .page-wrap, .discover-page,
      #fan-container, .fan-container, .collection-container, #stories-vm,
      .search, .results, #footer, .footer-rework-2018, .discover-results {
        background-color: var(--bch-bg) !important;
        background-image: none !important;
        color: var(--bch-text) !important;
      }
      /* Break out of cramped 975px column */
      #pgBd, #centerWrapper, #fan-container, .fan-container, .collection-container,
      .discover-page .page-wrap, .discover-results, #stories-vm {
        max-width: 1440px !important;
        width: calc(100% - 32px) !important;
        margin-left: auto !important;
        margin-right: auto !important;
      }
      /* Elevated cards & hover lift */
      .collection-item-container, .discover-item, .story, .searchresult,
      .tralbum-card, .fan-bio, .collection-stats, .discover-detail-inner {
        background: var(--bch-surface) !important;
        border: 1px solid var(--bch-border) !important;
        border-radius: 12px !important;
        color: var(--bch-text) !important;
        transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease !important;
      }
      .collection-item-container, .discover-item {
        padding: 10px !important;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28) !important;
      }
      .collection-item-container:hover, .discover-item:hover, .searchresult:hover {
        transform: translateY(-3px) !important;
        border-color: rgba(29, 160, 195, 0.45) !important;
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.48) !important;
      }
      .collection-item-art, .discover-item img, .art img, .story-innards img {
        border-radius: 8px !important;
      }
      /* Sleek filter & genre pills */
      .genres-bar, .subgenres-bar, .filters-bar, .tabs, .grid-tabs {
        background: var(--bch-surface) !important;
        border: 1px solid var(--bch-border) !important;
        border-radius: 12px !important;
        padding: 8px 12px !important;
      }
      .pill, .tag, .genre-pill, .follow-unfollow, button.follow-unfollow,
      .genres-bar a, .subgenres-bar a, .filters-bar a {
        border-radius: 999px !important;
      }
      a, .item-title, .collection-item-title, .heading a {
        color: var(--bch-text) !important;
        text-decoration: none !important;
      }
      a:hover, .item-title:hover, .collection-item-title:hover {
        color: var(--bch-accent) !important;
      }
      .collection-item-artist, .item-artist, .subhead, .itemtype, .genre,
      .released, .length, .story-date, .muted, .result-info .subhead {
        color: var(--bch-muted) !important;
      }
      hr, .divider { border-color: var(--bch-border) !important; }
    `;

    const artistAndAlbumCss = `
      /* Keep artist banner & page background, modernize the main content sheet */
      #pgBd {
        background: rgba(18, 21, 27, 0.92) !important;
        backdrop-filter: blur(16px) !important;
        -webkit-backdrop-filter: blur(16px) !important;
        border: 1px solid var(--bch-border) !important;
        border-radius: 16px !important;
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.58) !important;
        color: var(--bch-text) !important;
        margin-top: 16px !important;
        margin-bottom: 28px !important;
        padding-bottom: 24px !important;
        overflow: hidden !important;
      }
      #pgBd, #pgBd p, #pgBd h1, #pgBd h2, #pgBd h3, #pgBd h4, #pgBd td, #pgBd th,
      #name-section, .tralbumData, .tralbum-credits, #trackInfo, #bio-container {
        color: var(--bch-text) !important;
      }
      #pgBd a {
        color: var(--bch-accent) !important;
      }
      #pgBd .secondaryText, #pgBd .subhead, #pgBd .time, #pgBd .track_number,
      #pgBd .released, #pgBd .location, #pgBd .tralbum-tags .tag {
        color: var(--bch-muted) !important;
      }
      /* Cover art elevation */
      #tralbumArt img, .popupImage img, .band-photo {
        border-radius: 12px !important;
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55) !important;
      }
      /* Tracklist facelift */
      #track_table, table.track_list {
        border-collapse: separate !important;
        border-spacing: 0 3px !important;
        width: 100% !important;
      }
      tr.track_row_view {
        background: rgba(255, 255, 255, 0.025) !important;
        transition: background 0.14s ease !important;
      }
      tr.track_row_view:hover {
        background: rgba(255, 255, 255, 0.07) !important;
      }
      tr.track_row_view td {
        padding: 7px 6px !important;
        border-bottom: none !important;
        vertical-align: middle !important;
      }
      tr.track_row_view td:first-child { border-radius: 8px 0 0 8px !important; }
      tr.track_row_view td:last-child { border-radius: 0 8px 8px 0 !important; }
      tr.track_row_view .time {
        font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace !important;
        font-size: 11.5px !important;
      }
      /* Album / Artist /music grid tiles */
      ol.music-grid li.music-grid-item {
        background: rgba(255, 255, 255, 0.03) !important;
        border: 1px solid var(--bch-border) !important;
        border-radius: 12px !important;
        padding: 8px !important;
        transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease !important;
      }
      ol.music-grid li.music-grid-item:hover {
        transform: translateY(-3px) !important;
        border-color: rgba(29, 160, 195, 0.5) !important;
        box-shadow: 0 12px 26px rgba(0, 0, 0, 0.45) !important;
      }
      ol.music-grid li.music-grid-item img {
        border-radius: 8px !important;
      }
      ol.music-grid li.music-grid-item p.title {
        color: var(--bch-text) !important;
        margin-top: 8px !important;
      }
      /* Tags, nav tabs & buttons */
      #band-navbar, ol.tabs {
        background: rgba(255, 255, 255, 0.04) !important;
        border-bottom: 1px solid var(--bch-border) !important;
      }
      .tralbum-tags a.tag {
        background: rgba(255, 255, 255, 0.06) !important;
        border: 1px solid var(--bch-border) !important;
        border-radius: 999px !important;
        padding: 3px 10px !important;
        color: var(--bch-text) !important;
        display: inline-block !important;
        margin: 2px 4px 2px 0 !important;
      }
      .tralbum-tags a.tag:hover {
        border-color: var(--bch-accent) !important;
        background: rgba(29, 160, 195, 0.16) !important;
      }
      .follow-unfollow, .buy-link, .download-link, button.follow-unfollow {
        border-radius: 999px !important;
      }
      #pgFt, #footer {
        background: transparent !important;
        color: var(--bch-muted) !important;
      }
    `;

    style.textContent = sharedModernCss + (utility ? utilityCss : artistAndAlbumCss);
    document.head.appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // 2. Dedicated Electron Navigation Bar (Shadow DOM)
  // ---------------------------------------------------------------------------
  let navShadow = null;

  function findProfileUrl() {
    const a = document.querySelector('a[href*="bandcamp.com/"][data-test="profile-link"], #menubar-wrapper .user-menu a[href], .menubar-2018 a.collection-link');
    return a?.href || 'https://bandcamp.com/';
  }

  function updateNowPlayingPill(mirror) {
    currentMirror = mirror || null;
    if (!navShadow) return;
    const pill = navShadow.getElementById('bch-np-pill');
    const txt = navShadow.getElementById('bch-np-text');
    if (!pill || !txt) return;
    const tr = mirror?.track || mirror;
    if (tr && (tr.title || tr.artist)) {
      const icon = mirror?.playing ? '▶' : '⏸';
      txt.textContent = `${icon} ${tr.artist ? `${tr.artist} — ` : ''}${tr.title || 'Studio Deck'}`;
      pill.classList.toggle('playing', Boolean(mirror?.playing));
    } else {
      txt.textContent = 'Studio Deck';
      pill.classList.remove('playing');
    }
    highlightActiveTrackRow();
  }

  function mountNavBar() {
    if (window.__bchEmbeddedInDeck) return;
    if (document.getElementById('bch-nav-host')) return;
    document.documentElement.style.paddingTop = `${NAV_HEIGHT}px`;

    const host = document.createElement('div');
    host.id = 'bch-nav-host';
    host.style.cssText = `position:fixed;top:0;left:0;right:0;height:${NAV_HEIGHT}px;z-index:2147483640;`;
    navShadow = host.attachShadow({ mode: 'open' });

    navShadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .bar {
          height: ${NAV_HEIGHT}px;
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 0 10px;
          background: #12151b;
          border-bottom: 1px solid rgba(255,255,255,0.1);
          color: #edf0f5;
          font-size: 12px;
          user-select: none;
        }
        .btn {
          background: #1b2029;
          border: 1px solid rgba(255,255,255,0.1);
          color: #d6dce6;
          border-radius: 6px;
          height: 26px;
          padding: 0 8px;
          font-size: 11.5px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          white-space: nowrap;
        }
        .btn:hover { background: #262d3a; color: #fff; }
        .btn.active { background: rgba(29,160,195,0.2); border-color: rgba(29,160,195,0.55); color: #fff; }
        .btn.icon { width: 28px; justify-content: center; padding: 0; font-size: 13px; }
        .url-form { flex: 1; display: flex; min-width: 140px; }
        .url-input {
          width: 100%;
          height: 26px;
          background: #0b0d11;
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 6px;
          color: #cbd3df;
          padding: 0 10px;
          font-size: 11.5px;
          outline: none;
        }
        .url-input:focus { border-color: ${accentHex}; color: #fff; }
        .np-pill {
          max-width: 240px;
          background: #18222a;
          border: 1px solid rgba(29,160,195,0.38);
          color: #d8f3fa;
          border-radius: 999px;
          height: 26px;
          padding: 0 10px;
          font-size: 11px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          overflow: hidden;
        }
        .np-pill.playing { border-color: ${accentHex}; background: rgba(29,160,195,0.2); }
        #bch-np-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      </style>
      <div class="bar">
        <button class="btn icon" id="nav-back" title="Back">←</button>
        <button class="btn icon" id="nav-fwd" title="Forward">→</button>
        <button class="btn icon" id="nav-reload" title="Reload">↻</button>
        <button class="btn" id="go-feed">Feed</button>
        <button class="btn" id="go-discover">Discover</button>
        <button class="btn" id="go-collection">Collection</button>
        <form class="url-form" id="url-form">
          <input class="url-input" id="url-input" type="text" spellcheck="false" placeholder="Bandcamp URL or search..." />
        </form>
        <button class="btn" id="btn-dark" title="Toggle Modern UI facelift (Discover, Collection, Artist & Album pages)">✨ Modern</button>
        <button class="np-pill" id="bch-np-pill" title="Focus Studio Deck">
          <span id="bch-np-text">Studio Deck</span>
        </button>
      </div>
    `;

    document.documentElement.appendChild(host);
    // Add ↙ Pop In button to return standalone browser to OmniDeck Bandcamp tab
    if (bridge.popInToDeck && !navShadow.getElementById('bch-popin-btn')) {
      const popInBtn = document.createElement('button');
      popInBtn.id = 'bch-popin-btn';
      popInBtn.type = 'button';
      popInBtn.textContent = '↙ Pop In';
      popInBtn.title = 'Return Bandcamp to the embedded tab inside OmniDeck Studio';
      popInBtn.style.cssText = 'margin-left:6px;padding:3px 9px;border-radius:5px;border:1px solid rgba(56,189,248,0.45);background:rgba(56,189,248,0.14);color:#e2e8f0;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0;';
      popInBtn.addEventListener('click', () => bridge.popInToDeck());
      const barRoot = navShadow.querySelector('.bch-nav, .nav-bar, nav, header, div');
      if (barRoot) barRoot.appendChild(popInBtn);
    }

    const urlIn = navShadow.getElementById('url-input');
    urlIn.value = location.href;

    navShadow.getElementById('nav-back').addEventListener('click', () => bridge.navBack?.());
    navShadow.getElementById('nav-fwd').addEventListener('click', () => bridge.navForward?.());
    navShadow.getElementById('nav-reload').addEventListener('click', () => bridge.navReload?.());
    navShadow.getElementById('go-feed').addEventListener('click', () => bridge.navGo?.('https://bandcamp.com/feed'));
    navShadow.getElementById('go-discover').addEventListener('click', () => bridge.navGo?.('https://bandcamp.com/discover'));
    navShadow.getElementById('go-collection').addEventListener('click', () => bridge.navGo?.(findProfileUrl()));
    navShadow.getElementById('bch-np-pill').addEventListener('click', () => bridge.focusDeck?.());

    const darkBtn = navShadow.getElementById('btn-dark');
    const syncDarkBtn = () => {
      darkBtn.classList.toggle('active', darkModeEnabled);
      darkBtn.textContent = darkModeEnabled ? '✨ Modern' : 'Classic UI';
    };
    darkBtn.addEventListener('click', async () => {
      const next = !darkModeEnabled;
      applySmartDarkMode(next);
      syncDarkBtn();
      await bridge.setBrowserDarkMode?.(next);
    });

    navShadow.getElementById('url-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = urlIn.value.trim();
      if (!raw) return;
      if (/^https?:\/\//i.test(raw)) {
        bridge.navGo?.(raw);
      } else if (/bandcamp\.com/i.test(raw)) {
        bridge.navGo?.(`https://${raw}`);
      } else {
        bridge.navGo?.(`https://bandcamp.com/search?q=${encodeURIComponent(raw)}`);
      }
    });

    bridge.getBrowserPrefs?.().then((prefs) => {
      if (prefs?.accentHex) accentHex = prefs.accentHex;
      applySmartDarkMode(Boolean(prefs?.darkMode));
      syncDarkBtn();
    }).catch(() => {});

    bridge.getMirror?.().then(updateNowPlayingPill).catch(() => {});
    bridge.onMirror?.(updateNowPlayingPill);
  }

  // ---------------------------------------------------------------------------
  // 3. "Owned Locally" Badges (100% Local Index Lookup)
  // ---------------------------------------------------------------------------
  function injectSharedPageStyles() {
    if (document.getElementById('bch-enhancer-page-css')) return;
    const style = document.createElement('style');
    style.id = 'bch-enhancer-page-css';
    style.textContent = `
      .bch-local-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        margin: 4px 0 2px;
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 700;
        font-family: Inter, -apple-system, sans-serif;
        background: rgba(29, 160, 195, 0.18);
        border: 1px solid rgba(29, 160, 195, 0.55);
        color: #5eead4;
        cursor: pointer;
        line-height: 1.4;
        vertical-align: middle;
      }
      .bch-local-badge:hover {
        background: rgba(29, 160, 195, 0.32);
        color: #fff;
      }
      .bch-album-runtime-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin: 6px 0 8px;
        padding: 5px 9px;
        border-radius: 6px;
        background: rgba(128, 128, 128, 0.12);
        font-size: 11.5px;
        font-family: Inter, -apple-system, sans-serif;
      }
      .bch-tr-actions {
        display: inline-flex;
        gap: 3px;
        margin-left: 6px;
        vertical-align: middle;
      }
      .bch-tr-btn {
        background: rgba(128, 128, 128, 0.18);
        border: 1px solid rgba(128, 128, 128, 0.32);
        color: inherit;
        border-radius: 4px;
        padding: 1px 5px;
        font-size: 10px;
        cursor: pointer;
        opacity: 0.72;
      }
      .bch-tr-btn:hover { opacity: 1; background: rgba(29, 160, 195, 0.25); }
      tr.track_row_view.bch-now-playing {
        background: rgba(29, 160, 195, 0.16) !important;
        outline: 1px solid rgba(29, 160, 195, 0.45);
      }
      .bch-col-filter-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        margin: 0 0 12px;
        padding: 8px 10px;
        border-radius: 8px;
        background: rgba(128, 128, 128, 0.12);
        font-family: Inter, -apple-system, sans-serif;
        font-size: 12px;
      }
      .bch-col-filter-input {
        flex: 1;
        min-width: 180px;
        padding: 5px 9px;
        border-radius: 6px;
        border: 1px solid rgba(128, 128, 128, 0.35);
        background: rgba(0, 0, 0, 0.25);
        color: inherit;
        font-size: 12px;
      }
      .bch-zip-toast {
        position: fixed;
        right: 16px;
        bottom: 16px;
        z-index: 2147483645;
        max-width: 380px;
        background: #161920;
        color: #edf0f5;
        border: 1px solid rgba(29, 160, 195, 0.5);
        border-radius: 10px;
        box-shadow: 0 14px 36px rgba(0,0,0,0.55);
        padding: 12px 14px;
        font-family: Inter, -apple-system, sans-serif;
        font-size: 12.5px;
      }
      .bch-zip-toast-actions {
        display: flex;
        gap: 8px;
        margin-top: 10px;
        justify-content: flex-end;
      }
      .bch-zip-toast button {
        background: #1e222b;
        border: 1px solid rgba(255,255,255,0.14);
        color: #edf0f5;
        border-radius: 6px;
        padding: 5px 10px;
        font-size: 11.5px;
        cursor: pointer;
      }
      .bch-zip-toast button.primary {
        background: rgba(29,160,195,0.24);
        border-color: rgba(29,160,195,0.65);
      }
    `;
    document.head.appendChild(style);
  }

  function makeLocalBadge(info) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bch-local-badge';
    btn.textContent = `✓ ${info.codec} · Local (${info.count})`;
    btn.title = 'Owned in your local Media Library — click to play locally in Studio Deck';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      bridge.playLocalPaths?.(info.paths, 'play');
    });
    return btn;
  }

  let lookupTimer = null;
  function scheduleLocalLookup() {
    clearTimeout(lookupTimer);
    lookupTimer = setTimeout(runLocalLookup, 450);
  }

  async function runLocalLookup() {
    if (!bridge.lookupLocalAlbums) return;
    const queries = [];
    const targetMap = new Map();
    let seq = 0;

    // 1. Album page header
    const albumHeader = document.querySelector('#name-section');
    if (albumHeader && !albumHeader.dataset.bchChecked) {
      albumHeader.dataset.bchChecked = '1';
      const album = albumHeader.querySelector('h2.trackTitle')?.textContent?.trim() || '';
      const artist = albumHeader.querySelector('h3 a, h3 span')?.textContent?.trim() || '';
      if (album) {
        const key = `hdr_${seq++}`;
        queries.push({ key, artist, album });
        targetMap.set(key, { mount: albumHeader, container: albumHeader });
      }
    }

    // 2. Collection / Wishlist / Discover / Music grid cards
    const cardSelectors = [
      '.collection-item-container',
      'li.music-grid-item',
      '.discover-item',
      'li.searchresult.album'
    ];
    document.querySelectorAll(cardSelectors.join(',')).forEach((card) => {
      if (card.dataset.bchChecked) return;
      card.dataset.bchChecked = '1';
      const album = (
        card.querySelector('.collection-item-title, p.title, .item-title, .heading a')?.textContent || ''
      ).replace(/\s+/g, ' ').trim();
      const artist = (
        card.querySelector('.collection-item-artist, p.title span.artist-override, .item-artist, .subhead')?.textContent ||
        document.querySelector('#band-name-location .title')?.textContent || ''
      ).replace(/^by\s+/i, '').replace(/\s+/g, ' ').trim();
      if (!album) return;
      const key = `card_${seq++}`;
      queries.push({ key, artist, album });
      const mount = card.querySelector('.collection-item-details-container, .item-details, .result-info') || card;
      targetMap.set(key, { mount, container: card });
    });

    if (!queries.length) return;
    try {
      const matches = await bridge.lookupLocalAlbums(queries);
      for (const [key, info] of Object.entries(matches || {})) {
        const target = targetMap.get(key);
        if (!target || !info?.paths?.length) continue;
        target.container.dataset.bchOwnedLocal = '1';
        if (!target.mount.querySelector('.bch-local-badge')) {
          target.mount.appendChild(makeLocalBadge(info));
        }
      }
    } catch { /* ignore */ }
  }

  // ---------------------------------------------------------------------------
  // 4. Album Page Tracklist Polish (DOM-Only)
  // ---------------------------------------------------------------------------
  function fmtSec(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
      : `${m}:${String(r).padStart(2, '0')}`;
  }

  function enhanceAlbumTracklist() {
    const table = document.querySelector('#track_table, table.track_list');
    if (!table || table.dataset.bchEnhanced) return;
    table.dataset.bchEnhanced = '1';

    let tralbum = null;
    try {
      const el = document.querySelector('script[data-tralbum]');
      if (el) tralbum = JSON.parse(el.getAttribute('data-tralbum') || 'null');
    } catch { /* ignore */ }

    const trackInfo = Array.isArray(tralbum?.trackinfo) ? tralbum.trackinfo : [];
    const totalSec = trackInfo.reduce((acc, t) => acc + (Number(t?.duration) || 0), 0);
    const rows = Array.from(table.querySelectorAll('tr.track_row_view'));

    if (rows.length && (totalSec > 0 || rows.length > 1)) {
      const bar = document.createElement('div');
      bar.className = 'bch-album-runtime-bar';
      bar.innerHTML = `
        <span><b>${rows.length} tracks</b>${totalSec > 0 ? ` · Total runtime: <b>${fmtSec(totalSec)}</b>` : ''}</span>
        <span style="opacity:0.75;font-size:10.5px;">Studio Deck Tracklist</span>
      `;
      table.parentElement?.insertBefore(bar, table);
    }

    const artist = tralbum?.artist || document.querySelector('#name-section h3 a, #name-section h3 span')?.textContent?.trim() || 'Unknown Artist';
    const albumTitle = tralbum?.current?.title || document.querySelector('#name-section h2.trackTitle')?.textContent?.trim() || 'Bandcamp Release';
    const artUrl = tralbum?.art_id ? `https://f4.bcbits.com/img/a${tralbum.art_id}_16.jpg` : (document.querySelector('#tralbumArt img')?.src || '');

    rows.forEach((row, idx) => {
      const info = trackInfo[idx];
      const titleCell = row.querySelector('.title-col .title, td.title-col');
      const titleText = info?.title || row.querySelector('.track-title')?.textContent?.trim() || '';
      row.dataset.bchTrackTitle = titleText.toLowerCase();
      if (!info?.file?.['mp3-128'] || !titleCell) return;

      const trackObj = {
        id: String(info.id || `${location.href}-${idx}`),
        trackId: info.track_id || info.id || null,
        title: titleText,
        artist,
        albumTitle,
        artUrl,
        duration: Number(info.duration || 0),
        streamUrl: info.file['mp3-128'],
        releaseUrl: location.href.split('#')[0],
        isLocal: false
      };

      const wrap = document.createElement('span');
      wrap.className = 'bch-tr-actions';

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'bch-tr-btn';
      nextBtn.textContent = '⏭';
      nextBtn.title = 'Play Next in Studio Deck';
      nextBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        bridge.sendRemoteCommand?.({ type: 'queue-next-track', track: trackObj });
      });

      const qBtn = document.createElement('button');
      qBtn.type = 'button';
      qBtn.className = 'bch-tr-btn';
      qBtn.textContent = '+Q';
      qBtn.title = 'Add to Studio Deck Queue';
      qBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        bridge.sendRemoteCommand?.({ type: 'queue-append-track', track: trackObj });
      });

      wrap.appendChild(nextBtn);
      wrap.appendChild(qBtn);
      titleCell.appendChild(wrap);
    });

    highlightActiveTrackRow();
  }

  function highlightActiveTrackRow() {
    const tr = currentMirror?.track || currentMirror;
    const activeTitle = String(tr?.title || '').trim().toLowerCase();
    document.querySelectorAll('tr.track_row_view').forEach((row) => {
      const match = Boolean(activeTitle && row.dataset.bchTrackTitle && row.dataset.bchTrackTitle === activeTitle);
      row.classList.toggle('bch-now-playing', match);
    });
  }

  // ---------------------------------------------------------------------------
  // 5. Client-Side Collection & Wishlist Filter
  // ---------------------------------------------------------------------------
  function mountCollectionFilter() {
    const grid = document.querySelector('#collection-items .collection-grid, #wishlist-items .collection-grid, ol.collection-grid');
    if (!grid || document.getElementById('bch-col-filter-bar')) return;

    const bar = document.createElement('div');
    bar.id = 'bch-col-filter-bar';
    bar.className = 'bch-col-filter-bar';
    bar.innerHTML = `
      <input type="search" class="bch-col-filter-input" id="bch-col-q" placeholder="Filter loaded items by artist or album..." />
      <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
        <input type="checkbox" id="bch-col-local-only" />
        <span>Owned Locally Only</span>
      </label>
      <span id="bch-col-count" style="opacity:0.75;font-size:11px;"></span>
    `;
    grid.parentElement?.insertBefore(bar, grid);

    const qIn = bar.querySelector('#bch-col-q');
    const localChk = bar.querySelector('#bch-col-local-only');
    const cntEl = bar.querySelector('#bch-col-count');

    const applyFilter = () => {
      const q = qIn.value.trim().toLowerCase();
      const onlyLocal = localChk.checked;
      const cards = Array.from(document.querySelectorAll('.collection-item-container'));
      let shown = 0;
      for (const c of cards) {
        const txt = (c.textContent || '').toLowerCase();
        const okText = !q || txt.includes(q);
        const okLocal = !onlyLocal || c.dataset.bchOwnedLocal === '1';
        const vis = okText && okLocal;
        c.style.display = vis ? '' : 'none';
        if (vis) shown++;
      }
      cntEl.textContent = `Showing ${shown} of ${cards.length} loaded`;
    };

    qIn.addEventListener('input', applyFilter);
    localChk.addEventListener('change', applyFilter);
    applyFilter();
  }

  // ---------------------------------------------------------------------------
  // 6. Local ~/Downloads Audio .zip Toast
  // ---------------------------------------------------------------------------
  function showDownloadZipToast(info) {
    if (!info?.zipPath) return;
    document.querySelectorAll('.bch-zip-toast').forEach((el) => el.remove());

    const toast = document.createElement('div');
    toast.className = 'bch-zip-toast';
    toast.innerHTML = `
      <div style="font-weight:700;margin-bottom:4px;">📦 Music Archive Detected in Downloads</div>
      <div style="opacity:0.85;word-break:break-word;">${info.fileName} (${info.audioCount} audio file${info.audioCount === 1 ? '' : 's'})</div>
      <div id="bch-zip-status" style="margin-top:6px;font-size:11px;color:#5eead4;"></div>
      <div class="bch-zip-toast-actions">
        <button type="button" id="bch-zip-dismiss">Dismiss</button>
        <button type="button" class="primary" id="bch-zip-unzip">Unzip to Music Library</button>
      </div>
    `;
    document.body.appendChild(toast);

    toast.querySelector('#bch-zip-dismiss').addEventListener('click', () => toast.remove());
    const unzipBtn = toast.querySelector('#bch-zip-unzip');
    const stEl = toast.querySelector('#bch-zip-status');
    unzipBtn.addEventListener('click', async () => {
      unzipBtn.disabled = true;
      unzipBtn.textContent = 'Extracting…';
      const res = await bridge.unzipToMusic?.(info.zipPath);
      if (res?.ok) {
        stEl.textContent = `✓ Extracted ${res.extracted} files & rescanned Library!`;
        unzipBtn.textContent = 'Done';
        setTimeout(() => toast.remove(), 3500);
      } else {
        stEl.style.color = '#fca5a5';
        stEl.textContent = res?.error || 'Extraction failed.';
        unzipBtn.disabled = false;
        unzipBtn.textContent = 'Retry';
      }
    });
  }

  bridge.onDownloadZipDetected?.(showDownloadZipToast);

  // ---------------------------------------------------------------------------
  // Boot & Mutation Observer
  // ---------------------------------------------------------------------------
  function boot() {
    injectSharedPageStyles();
    mountNavBar();
    enhanceAlbumTracklist();
    mountCollectionFilter();
    scheduleLocalLookup();

    const mo = new MutationObserver(() => {
      enhanceAlbumTracklist();
      mountCollectionFilter();
      scheduleLocalLookup();
    });
    mo.observe(document.body || document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
