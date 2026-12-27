// ==UserScript==
// @name         Bandcamp Persistent Hybrid Player
// @namespace    https://github.com/ArchKaine/BandCamp-Persistent-Hybrid-Player
// @version      1.9.0
// @description  Single-stream persistent Bandcamp player with shuffle, repeat, queue editing/rearrangement, saved mixes, 16:9 detachable mini-window, discography queuing, adaptive page colors, and silent update checks.
// @updateURL    https://raw.githubusercontent.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/main/BCH_Player.js
// @downloadURL  https://raw.githubusercontent.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/main/BCH_Player.js
// @match        *://*.bandcamp.com/*
// @match        *://bandcamp.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_xmlhttpRequest
// @connect      bandcamp.com
// @connect      *.bandcamp.com
// @connect      bcbits.com
// @connect      *.bcbits.com
// @connect      raw.githubusercontent.com
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  const SCRIPT_VERSION = '1.9.0';
  const RAW_SCRIPT_URL = 'https://raw.githubusercontent.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/main/BCH_Player.js';

  // Permanent storage keys so updates preserve active queues, prefs, and mixes
  const STORAGE_KEY = 'bc_persistent_player_state';
  const PREFS_KEY = 'bc_persistent_player_prefs';
  const MIXES_KEY = 'bc_persistent_saved_mixes';
  const UPDATE_META_KEY = 'bc_persistent_update_meta';

  const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const STALE_STATE_MS = 4 * 60 * 60 * 1000; // 4 hours
  const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
  const IS_DETACHED_POPUP = new URLSearchParams(location.search).get('bc_detached_player') === '1';

  // ---------------------------------------------------------------------------
  // 0. One-Time Legacy Storage Migration
  // ---------------------------------------------------------------------------
  function migrateLegacyStorage() {
    if (GM_getValue(STORAGE_KEY, null) === null) {
      for (const oldKey of [
        'bc_persistent_player_state_v4',
        'bc_persistent_player_state_v3',
        'bc_persistent_player_state_v2',
        'bc_persistent_player_state_v1'
      ]) {
        const legacyState = GM_getValue(oldKey, null);
        if (legacyState && Array.isArray(legacyState.tracks) && legacyState.tracks.length > 0) {
          GM_setValue(STORAGE_KEY, legacyState);
          break;
        }
      }
    }

    if (GM_getValue(PREFS_KEY, null) === null) {
      for (const oldPrefKey of [
        'bc_persistent_player_prefs_v4',
        'bc_persistent_player_prefs_v3',
        'bc_persistent_player_prefs_v2',
        'bc_persistent_player_prefs_v1'
      ]) {
        const legacyPrefs = GM_getValue(oldPrefKey, null);
        if (legacyPrefs && typeof legacyPrefs === 'object') {
          GM_setValue(PREFS_KEY, legacyPrefs);
          break;
        }
      }
    }

    if (GM_getValue(MIXES_KEY, null) === null) {
      const legacyMixes = GM_getValue('bc_persistent_saved_mixes_v1', null);
      if (legacyMixes && typeof legacyMixes === 'object') {
        GM_setValue(MIXES_KEY, legacyMixes);
      }
    }
  }

  migrateLegacyStorage();

  let lastUserGestureAt = 0;
  let lastClickedElement = null;
  let basePageTitle = document.title;
  let state = null;
  let prefs = Object.assign(
    { volume: 0.85, muted: false, collapsed: false, playbackRate: 1.0 },
    GM_getValue(PREFS_KEY, {})
  );
  let updateMeta = Object.assign(
    { lastCheckedAt: 0, latestVersion: SCRIPT_VERSION, dismissedVersion: '' },
    GM_getValue(UPDATE_META_KEY, {})
  );
  let ui = null;
  let pipWindow = null;
  let audio = null;
  let prebufferAudio = null;
  let prebufferedUrl = '';
  let isQueueOpen = IS_DETACHED_POPUP;
  let isRefreshingTokens = false;
  let isLoadingDiscog = false;
  let discogAbortController = null;
  let lastPersistSaveAt = 0;
  let pendingAutoplayResume = false;
  let isHandingOff = false;
  let lastThemeSig = '';
  let themeObserver = null;
  let themeApplyTimer = null;
  let draggedTrackIndex = null;
  const pingedTrackIds = new Set();

  // ---------------------------------------------------------------------------
  // 1. User Gesture & Click-Target Tracking
  // ---------------------------------------------------------------------------
  const recordGesture = (e) => {
    if (e && e.isTrusted) {
      lastUserGestureAt = Date.now();
      if (e.target instanceof Element) {
        lastClickedElement = e.target;
      }
    }
  };

  document.addEventListener('pointerdown', recordGesture, true);
  document.addEventListener('click', recordGesture, true);
  document.addEventListener('keydown', (e) => {
    if (e.isTrusted && (e.key === ' ' || e.key === 'Enter')) {
      lastUserGestureAt = Date.now();
      if (e.target instanceof Element) {
        lastClickedElement = e.target;
      }
    }
  }, true);

  function hasRecentUserGesture(windowMs = 3500) {
    return Date.now() - lastUserGestureAt <= windowMs;
  }

  function isTypingTarget(target) {
    if (!(target instanceof Element)) return false;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(target.isContentEditable || target.closest('[contenteditable="true"]'));
  }

  // ---------------------------------------------------------------------------
  // 2. Non-Intrusive Background Update Check (Zero-Stutter)
  // ---------------------------------------------------------------------------
  function isNewerVersion(remoteVer, localVer) {
    if (!remoteVer || !localVer) return false;
    const rParts = String(remoteVer).trim().replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const lParts = String(localVer).trim().replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(rParts.length, lParts.length);
    for (let i = 0; i < len; i++) {
      const r = rParts[i] || 0;
      const l = lParts[i] || 0;
      if (r > l) return true;
      if (r < l) return false;
    }
    return false;
  }

  function getAvailableUpdateVersion() {
    const latest = updateMeta?.latestVersion || '';
    if (!isNewerVersion(latest, SCRIPT_VERSION)) return null;
    if (updateMeta?.dismissedVersion === latest) return null;
    return latest;
  }

  function checkForScriptUpdate(force = false) {
    const now = Date.now();
    const storedMeta = GM_getValue(UPDATE_META_KEY, null);
    if (storedMeta && typeof storedMeta === 'object') {
      updateMeta = Object.assign(updateMeta, storedMeta);
    }

    if (!force && now - (updateMeta.lastCheckedAt || 0) < UPDATE_CHECK_INTERVAL_MS) {
      if (ui) syncUI();
      return;
    }

    if (!force && audio && !audio.paused && Number.isFinite(audio.duration) && audio.duration > 0) {
      if (audio.duration - audio.currentTime < 15) {
        setTimeout(() => checkForScriptUpdate(false), 20000);
        return;
      }
    }

    updateMeta.lastCheckedAt = now;
    GM_setValue(UPDATE_META_KEY, updateMeta);

    GM_xmlhttpRequest({
      method: 'GET',
      url: RAW_SCRIPT_URL,
      headers: {
        'Cache-Control': 'no-cache'
      },
      onload: (res) => {
        if (res.status < 200 || res.status >= 300 || !res.responseText) return;
        const match = res.responseText.match(/^\s*\/\/\s*@version\s+([^\s]+)/m);
        if (!match || !match[1]) return;

        const remoteVersion = match[1].trim();
        updateMeta = Object.assign({}, GM_getValue(UPDATE_META_KEY, updateMeta), {
          lastCheckedAt: Date.now(),
          latestVersion: remoteVersion
        });
        GM_setValue(UPDATE_META_KEY, updateMeta);
        if (ui) syncUI();
      }
    });
  }

  function scheduleUpdateCheck() {
    setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => checkForScriptUpdate(false), { timeout: 5000 });
      } else {
        checkForScriptUpdate(false);
      }
    }, 8000);
  }

  // ---------------------------------------------------------------------------
  // 3. Kill Bandcamp's Native Stream at Prototype Level (Single-Stream Lock)
  // ---------------------------------------------------------------------------
  function neutralizeNativeAudio(el) {
    if (!el || el === audio || el === prebufferAudio) return;
    try {
      el.pause();
      el.muted = true;
      el.removeAttribute('src');
      el.querySelectorAll?.('source')?.forEach((s) => s.remove());
      el.load();
    } catch (_) {}
  }

  const nativePlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    if (this instanceof HTMLAudioElement && this !== audio && this !== prebufferAudio) {
      const nativeSrc = this.currentSrc || this.src || '';
      const startOffset = this.currentTime || 0;

      neutralizeNativeAudio(this);

      if (hasRecentUserGesture()) {
        takeOverFromNativeStream(nativeSrc, startOffset);
      }
      return Promise.resolve();
    }
    return nativePlay.apply(this, args);
  };

  document.addEventListener('play', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLAudioElement)) return;
    if (target === audio || target === prebufferAudio) return;

    const nativeSrc = target.currentSrc || target.src || '';
    const startOffset = target.currentTime || 0;
    neutralizeNativeAudio(target);

    if (hasRecentUserGesture()) {
      takeOverFromNativeStream(nativeSrc, startOffset);
    }
  }, true);

  function stampOriginalIndices(tracks, startOffset = 0) {
    return tracks.map((t, i) => ({
      ...t,
      originalIndex: typeof t.originalIndex === 'number' ? t.originalIndex : startOffset + i
    }));
  }

  function takeOverFromNativeStream(nativeSrc, startOffset = 0) {
    cancelDiscographyLoad();

    const clickedEl = lastClickedElement;
    const pageRelease = extractPageReleaseData(document, location.href);
    const contextRelease = extractContextualTrackData(nativeSrc, clickedEl);

    const isAlbumOrTrackPage = Boolean(pageRelease && /^\/(album|track)\//i.test(location.pathname));
    const releaseData = isAlbumOrTrackPage
      ? pageRelease
      : (contextRelease || pageRelease);

    if (!releaseData || !releaseData.tracks.length) return;

    const stampedTracks = stampOriginalIndices(releaseData.tracks, 0);
    const trackIdx = findMatchingTrackIndex(stampedTracks, nativeSrc, clickedEl);

    if (
      state &&
      state.tracks[state.currentIndex]?.id === stampedTracks[trackIdx]?.id &&
      audio &&
      !audio.paused &&
      Math.abs((audio.currentTime || 0) - startOffset) < 1.2
    ) {
      return;
    }

    state = {
      tracks: stampedTracks,
      currentIndex: trackIdx,
      currentTime: startOffset,
      isPlaying: true,
      isDiscography: false,
      isShuffled: false,
      repeatMode: state?.repeatMode || 'off',
      updatedAt: Date.now(),
      ownerTabId: TAB_ID,
      theme: state?.theme || null
    };

    loadTrack(trackIdx, true, startOffset);

    if (!isAlbumOrTrackPage) {
      setTimeout(() => enrichActiveTrackMetadata(nativeSrc, clickedEl), 120);
      setTimeout(() => enrichActiveTrackMetadata(nativeSrc, clickedEl), 450);
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Page Color Scheme Extraction, RGBA Tinting & Contrast Math
  // ---------------------------------------------------------------------------
  function parseCssColor(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const str = raw.trim().toLowerCase();
    if (!str || str === 'transparent' || str === 'inherit' || str === 'initial') return null;

    const rgbaMatch = str.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/);
    if (rgbaMatch) {
      const a = rgbaMatch[4] !== undefined ? parseFloat(rgbaMatch[4]) : 1;
      if (a <= 0.05) return null;
      return {
        r: Math.round(Number(rgbaMatch[1])),
        g: Math.round(Number(rgbaMatch[2])),
        b: Math.round(Number(rgbaMatch[3])),
        a
      };
    }

    const hexMatch = str.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    if (hexMatch) {
      let hex = hexMatch[1];
      if (hex.length === 3) {
        hex = hex.split('').map((c) => c + c).join('');
      }
      const num = parseInt(hex.slice(0, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if (a <= 0.05) return null;
      return {
        r: (num >> 16) & 255,
        g: (num >> 8) & 255,
        b: num & 255,
        a
      };
    }

    return null;
  }

  function toRgba(c, alpha = 1) {
    if (!c) return `rgba(29, 160, 195, ${alpha})`;
    return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha})`;
  }

  function getLuminance(c) {
    if (!c) return 0;
    const channel = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
  }

  function mixColors(c1, c2, weight = 0.5) {
    const w = Math.max(0, Math.min(1, weight));
    return {
      r: Math.round(c1.r * (1 - w) + c2.r * w),
      g: Math.round(c1.g * (1 - w) + c2.g * w),
      b: Math.round(c1.b * (1 - w) + c2.b * w),
      a: 1
    };
  }

  function pickFirstOpaqueBg(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const parsed = parseCssColor(getComputedStyle(el).backgroundColor);
      if (parsed && parsed.a >= 0.85) return parsed;
    }
    return null;
  }

  function pickFirstColor(selectors, prop = 'color') {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const parsed = parseCssColor(getComputedStyle(el)[prop]);
      if (parsed) return parsed;
    }
    return null;
  }

  function extractPageTheme() {
    // In a detached popup window, Bandcamp's DOM has been cleared; reuse the theme captured before detach
    if (IS_DETACHED_POPUP && state?.theme && typeof state.theme === 'object') {
      return state.theme;
    }

    const surfaceBg =
      pickFirstOpaqueBg(['#centerWrapper', '#pgBd', '.discover-detail', 'main', 'body']) ||
      { r: 27, g: 29, b: 33, a: 1 };

    const outerBg = pickFirstOpaqueBg(['body', 'html']) || surfaceBg;
    const isDark = getLuminance(surfaceBg) < 0.42;

    const rawText =
      pickFirstColor(['#centerWrapper', '#pgBd', '#name-section h2.trackTitle', 'body'], 'color') ||
      (isDark ? { r: 241, g: 243, b: 245, a: 1 } : { r: 24, g: 26, b: 30, a: 1 });

    const textLum = getLuminance(rawText);
    const surfLum = getLuminance(surfaceBg);
    const contrastRatio = (Math.max(textLum, surfLum) + 0.05) / (Math.min(textLum, surfLum) + 0.05);
    const textColor = contrastRatio >= 3.2
      ? rawText
      : (isDark ? { r: 243, g: 244, b: 246, a: 1 } : { r: 20, g: 22, b: 26, a: 1 });

    const accent =
      pickFirstColor(['#name-section h3 a', '#pgBd a', '#centerWrapper a', '.follow-unfollow', 'a'], 'color') ||
      pickFirstColor(['.playbutton'], 'backgroundColor') ||
      { r: 29, g: 160, b: 195, a: 1 };

    const accentFg = getLuminance(accent) > 0.48
      ? { r: 15, g: 18, b: 22, a: 1 }
      : { r: 255, g: 255, b: 255, a: 1 };

    const drawerBg = mixColors(surfaceBg, outerBg, 0.45);
    const mutedText = mixColors(textColor, surfaceBg, 0.36);
    const borderColor = mixColors(textColor, surfaceBg, 0.76);
    const hoverBg = isDark
      ? mixColors(surfaceBg, { r: 255, g: 255, b: 255, a: 1 }, 0.09)
      : mixColors(surfaceBg, { r: 0, g: 0, b: 0, a: 1 }, 0.06);
    const trackBg = isDark
      ? mixColors(surfaceBg, { r: 255, g: 255, b: 255, a: 1 }, 0.18)
      : mixColors(surfaceBg, { r: 0, g: 0, b: 0, a: 1 }, 0.15);

    return {
      bg: toRgba(surfaceBg, 0.97),
      drawerBg: toRgba(drawerBg, 0.98),
      text: toRgba(textColor, 1),
      muted: toRgba(mutedText, 1),
      border: toRgba(borderColor, 0.55),
      hover: toRgba(hoverBg, 1),
      track: toRgba(trackBg, 1),
      accent: toRgba(accent, 1),
      accentFg: toRgba(accentFg, 1),
      accentTint: toRgba(accent, 0.18),
      accentBorder: toRgba(accent, 0.55),
      shadow: isDark ? '0 -4px 22px rgba(0, 0, 0, 0.52)' : '0 -4px 18px rgba(0, 0, 0, 0.15)'
    };
  }

  function applyThemeVarsToElement(el, theme) {
    if (!el) return;
    const s = el.style;
    s.setProperty('--bc-bg', theme.bg);
    s.setProperty('--bc-drawer-bg', theme.drawerBg);
    s.setProperty('--bc-text', theme.text);
    s.setProperty('--bc-muted', theme.muted);
    s.setProperty('--bc-border', theme.border);
    s.setProperty('--bc-hover', theme.hover);
    s.setProperty('--bc-track', theme.track);
    s.setProperty('--bc-accent', theme.accent);
    s.setProperty('--bc-accent-fg', theme.accentFg);
    s.setProperty('--bc-accent-tint', theme.accentTint);
    s.setProperty('--bc-accent-border', theme.accentBorder);
    s.setProperty('--bc-shadow', theme.shadow);
  }

  function applyPageTheme(force = false) {
    const theme = extractPageTheme();
    const sig = JSON.stringify(theme);
    try { if (sig !== window.__bcLastSentThemeSig) { window.__bcLastSentThemeSig = sig; window.__bcDesktopBridge?.reportTheme?.(theme); } } catch {}
    if (!force && sig === lastThemeSig) return;
    lastThemeSig = sig;

    if (ui?.host) {
      applyThemeVarsToElement(ui.host, theme);
    }
    if (pipWindow && !pipWindow.closed) {
      applyThemeVarsToElement(pipWindow.document.documentElement, theme);
      if (pipWindow.document.body) {
        pipWindow.document.body.style.background = theme.bg;
      }
    }
    if (IS_DETACHED_POPUP && document.body) {
      applyThemeVarsToElement(document.documentElement, theme);
      document.body.style.background = theme.bg;
    }

    const headerDiscogBtn = document.getElementById('bc-header-discog-btn');
    if (headerDiscogBtn) {
      headerDiscogBtn.style.background = theme.accent;
      headerDiscogBtn.style.color = theme.accentFg;
    }

    const addQueueBtn = document.getElementById('bc-add-queue-btn');
    if (addQueueBtn) {
      addQueueBtn.style.background = theme.accentTint;
      addQueueBtn.style.color = theme.accent;
      addQueueBtn.style.borderColor = theme.accentBorder;
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Observer Isolation
  // ---------------------------------------------------------------------------
  function withObserverPaused(fn) {
    if (themeObserver) themeObserver.disconnect();
    try {
      return fn();
    } finally {
      startThemeObserver();
    }
  }

  function startThemeObserver() {
    if (IS_DETACHED_POPUP) return;
    if (!themeObserver) {
      themeObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.target === ui?.host || ui?.host?.contains(m.target)) return;
          if (m.target?.id === 'bc-header-discog-btn' || m.target?.id === 'bc-add-queue-btn') return;
          if (m.target?.nodeName === 'TITLE' || m.target?.parentNode?.nodeName === 'TITLE') return;
        }
        clearTimeout(themeApplyTimer);
        themeApplyTimer = setTimeout(() => applyPageTheme(false), 140);
      });
    }
    if (document.head) {
      themeObserver.observe(document.head, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href', 'disabled']
      });
    }
    if (document.body) {
      themeObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['class', 'style']
      });
    }
  }

  function stopThemeObserver() {
    clearTimeout(themeApplyTimer);
    if (themeObserver) {
      themeObserver.disconnect();
      themeObserver = null;
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Release, Contextual Feed/Discover & Discography Extraction
  // ---------------------------------------------------------------------------
  function extractPageReleaseData(doc = document, sourceUrl = location.href) {
    try {
      const tralbumEl = doc.querySelector('script[data-tralbum]');
      if (tralbumEl) {
        const raw = tralbumEl.getAttribute('data-tralbum');
        const tralbum = JSON.parse(raw);

        let bandData = {};
        const bandEl = doc.querySelector('script[data-band]');
        if (bandEl) {
          try {
            bandData = JSON.parse(bandEl.getAttribute('data-band') || '{}');
          } catch (_) {}
        }

        const artist =
          tralbum.artist ||
          bandData.name ||
          doc.querySelector('#name-section h3 a, #name-section h3 span')?.textContent?.trim() ||
          'Unknown Artist';
        const albumTitle =
          tralbum.current?.title ||
          doc.querySelector('#name-section h2.trackTitle')?.textContent?.trim() ||
          'Bandcamp Release';
        const artUrl = tralbum.art_id
          ? `https://f4.bcbits.com/img/a${tralbum.art_id}_16.jpg`
          : (doc.querySelector('#tralbumArt img')?.src || '');
        const canonicalUrl = tralbum.url || sourceUrl.split('#')[0];
        const bandId = tralbum.current?.band_id || bandData.id || null;
        const tralbumId = tralbum.id || tralbum.current?.id || null;
        const tralbumType = tralbum.item_type === 'track' ? 't' : 'a';

        // Harvest Bandcamp page tags + release year for Smart Auto-DJ & Blended Auto-EQ
        const tagSeen = new Set();
        const tags = [];
        for (const el of doc.querySelectorAll('.tralbumData.tralbum-tags a.tag, a.tag[href*="/tag/"]')) {
          const txt = cleanMetaText(el.textContent).toLowerCase();
          if (txt && txt.length >= 2 && txt.length <= 40 && !tagSeen.has(txt)) {
            tagSeen.add(txt);
            tags.push(txt);
          }
        }
        if (!tags.length) {
          const kw = doc.querySelector('meta[name="keywords"]')?.getAttribute('content') || '';
          for (const part of kw.split(',')) {
            const txt = cleanMetaText(part).toLowerCase();
            if (txt && txt.length >= 2 && txt.length <= 40 && txt !== artist.toLowerCase() && txt !== albumTitle.toLowerCase() && !tagSeen.has(txt)) {
              tagSeen.add(txt);
              tags.push(txt);
            }
          }
        }
        const genre = tags.slice(0, 8).join('; ');
        const relDateRaw = tralbum.album_release_date || tralbum.current?.release_date || tralbum.current?.publish_date || '';
        const yearMatch = String(relDateRaw).match(/\b(19\d{2}|20\d{2})\b/);
        const year = yearMatch ? Number(yearMatch[1]) : 0;

        const tracks = (tralbum.trackinfo || [])
          .filter((t) => t && t.file && t.file['mp3-128'])
          .map((t, idx) => ({
            id: String(t.id || `${canonicalUrl}-${idx}`),
            trackId: t.track_id || t.id || null,
            bandId,
            tralbumId,
            tralbumType,
            trackNum: t.track_num || idx + 1,
            title: t.title || `Track ${idx + 1}`,
            artist: t.artist || artist,
            albumTitle,
            genre,
            tags,
            year,
            artUrl,
            streamUrl: t.file['mp3-128'],
            duration: Number(t.duration) || 0,
            pageUrl: t.title_link ? new URL(t.title_link, canonicalUrl).href : canonicalUrl,
            releaseUrl: canonicalUrl
          }));

        if (tracks.length > 0) {
          return { artist, albumTitle, genre, tags, year, artUrl, releaseUrl: canonicalUrl, tracks };
        }
      }
    } catch (err) {
      console.warn('[BC Persistent Player] Failed to parse data-tralbum:', err);
    }
    return null;
  }

  function cleanMetaText(str) {
    return (str || '').replace(/\s+/g, ' ').trim();
  }

  function extractContextualTrackData(nativeSrc, clickedEl) {
    if (!nativeSrc) return null;

    const ms = navigator.mediaSession?.metadata;
    const card = clickedEl instanceof Element
      ? clickedEl.closest(
          '.discover-item, .collection-item-container, .fan-bio-item, .story, .track_row_view, .mplayer, .carousel-player, .discover-player, #collection-player, tr, li, article'
        )
      : null;

    const cardTitle = cleanMetaText(
      card?.querySelector('.track-title, .collection-item-title, .title, .fav-track-title, a[href*="/album/"], a[href*="/track/"]')?.textContent
    );
    const cardArtist = cleanMetaText(
      card?.querySelector('.artist-name, .collection-item-artist, .artist, .subhead a, .by-artist')?.textContent
    ).replace(/^by\s+/i, '');
    const cardArt = card?.querySelector('img')?.src || '';
    const cardLinkEl = card?.querySelector('a[href*="/album/"], a[href*="/track/"]');
    const releaseUrl = cardLinkEl
      ? new URL(cardLinkEl.getAttribute('href'), location.href).href.split('#')[0]
      : location.href.split('#')[0];

    const globalTitle = cleanMetaText(
      document.querySelector(
        '.discover-player .track-title, #collection-player .track_title, .track_info .title, .playing .track-title, .current_track .track-title'
      )?.textContent
    );
    const globalArtist = cleanMetaText(
      document.querySelector(
        '.discover-player .artist-name, #collection-player .artist, .track_info .artist, #name-section h3 a'
      )?.textContent
    ).replace(/^by\s+/i, '');
    const globalAlbum = cleanMetaText(
      document.querySelector(
        '.discover-player .album-title, #collection-player .album_title, #name-section h2.trackTitle'
      )?.textContent
    );
    const globalArt =
      document.querySelector('.discover-player img, #collection-player img, #tralbumArt img')?.src || '';

    const fallbackPageTitle = cleanMetaText(
      basePageTitle.replace(/\s*\|\s*Bandcamp.*$/i, '')
    );

    const title =
      cleanMetaText(ms?.title) ||
      globalTitle ||
      cardTitle ||
      (!/^(Discover|Your Collection|Feed|Bandcamp)$/i.test(fallbackPageTitle) ? fallbackPageTitle : '') ||
      'Bandcamp Track';

    const artist =
      cleanMetaText(ms?.artist) ||
      globalArtist ||
      cardArtist ||
      'Bandcamp Artist';

    const albumTitle =
      cleanMetaText(ms?.album) ||
      globalAlbum ||
      cardTitle ||
      title;

    const artUrl =
      (ms?.artwork && ms.artwork.length ? ms.artwork[ms.artwork.length - 1].src : '') ||
      globalArt ||
      cardArt ||
      '';

    return {
      artist,
      albumTitle,
      artUrl,
      releaseUrl,
      tracks: [
        {
          id: nativeSrc.split('?')[0],
          trackId: null,
          bandId: null,
          tralbumId: null,
          tralbumType: 't',
          trackNum: 1,
          title,
          artist,
          albumTitle,
          artUrl,
          streamUrl: nativeSrc,
          duration: 0,
          pageUrl: releaseUrl,
          releaseUrl
        }
      ]
    };
  }

  function enrichActiveTrackMetadata(nativeSrc, clickedEl) {
    if (!state || !state.tracks?.[state.currentIndex]) return;
    const current = state.tracks[state.currentIndex];
    const fresh = extractContextualTrackData(nativeSrc || current.streamUrl, clickedEl)?.tracks?.[0];
    if (!fresh) return;

    let changed = false;
    if (fresh.title && fresh.title !== 'Bandcamp Track' && fresh.title !== current.title) {
      current.title = fresh.title;
      changed = true;
    }
    if (fresh.artist && fresh.artist !== 'Bandcamp Artist' && fresh.artist !== current.artist) {
      current.artist = fresh.artist;
      changed = true;
    }
    if (fresh.albumTitle && fresh.albumTitle !== 'Bandcamp Track' && fresh.albumTitle !== current.albumTitle) {
      current.albumTitle = fresh.albumTitle;
      changed = true;
    }
    if (fresh.artUrl && fresh.artUrl !== current.artUrl) {
      current.artUrl = fresh.artUrl;
      changed = true;
    }
    if (fresh.releaseUrl && fresh.releaseUrl !== current.releaseUrl) {
      current.releaseUrl = fresh.releaseUrl;
      current.pageUrl = fresh.releaseUrl;
      changed = true;
    }

    if (changed) {
      syncUI();
      saveState(true);
    }
  }

  function findMatchingTrackIndex(tracks, nativeSrc, clickedEl) {
    if (!tracks?.length) return 0;

    const clickedRow = clickedEl instanceof Element ? clickedEl.closest('.track_row_view') : null;
    if (clickedRow) {
      const clickedTitle = cleanMetaText(clickedRow.querySelector('.track-title')?.textContent);
      if (clickedTitle) {
        const byClickedTitle = tracks.findIndex((t) => cleanMetaText(t.title) === clickedTitle);
        if (byClickedTitle !== -1) return byClickedTitle;
      }
      const allRows = Array.from(document.querySelectorAll('.track_list tr.track_row_view'));
      const rowIdx = allRows.indexOf(clickedRow);
      if (rowIdx >= 0 && rowIdx < tracks.length) return rowIdx;
    }

    if (nativeSrc) {
      const cleanNativePath = nativeSrc.split('?')[0];
      const byStream = tracks.findIndex((t) => t.streamUrl && t.streamUrl.split('?')[0] === cleanNativePath);
      if (byStream !== -1) return byStream;
    }

    const activeRowTitle = cleanMetaText(
      document.querySelector('.track_list tr.current_track .track-title, .track_list tr.playing .track-title')?.textContent
    );
    if (activeRowTitle) {
      const byTitle = tracks.findIndex((t) => cleanMetaText(t.title) === activeRowTitle);
      if (byTitle !== -1) return byTitle;
    }
    return 0;
  }

  function extractDiscographyReleaseUrls(doc, baseUrl) {
    const urls = [];
    const seen = new Set();

    const addUrl = (rawHref) => {
      if (!rawHref) return;
      try {
        const full = new URL(rawHref, baseUrl);
        if (full.origin !== new URL(baseUrl).origin) return;
        if (!/^\/(album|track)\//i.test(full.pathname)) return;
        const clean = `${full.origin}${full.pathname}`;
        if (!seen.has(clean)) {
          seen.add(clean);
          urls.push(clean);
        }
      } catch (_) {}
    };

    doc.querySelectorAll('#music-grid .music-grid-item a[href], .music-grid .music-grid-item a[href]').forEach((a) => {
      addUrl(a.getAttribute('href'));
    });

    const gridEl = doc.querySelector('#music-grid[data-client-items]');
    if (gridEl) {
      try {
        const extraItems = JSON.parse(gridEl.getAttribute('data-client-items') || '[]');
        if (Array.isArray(extraItems)) {
          extraItems.forEach((item) => addUrl(item?.page_url));
        }
      } catch (_) {}
    }

    if (urls.length === 0 && /^\/(album|track)\//i.test(new URL(baseUrl).pathname)) {
      addUrl(baseUrl);
    }

    return urls;
  }

  function cancelDiscographyLoad() {
    if (discogAbortController) {
      discogAbortController.abort();
      discogAbortController = null;
    }
    isLoadingDiscog = false;
  }

  async function loadFullDiscography() {
    if (isLoadingDiscog) {
      cancelDiscographyLoad();
      syncUI();
      return;
    }

    const origin = location.origin;
    if (origin === 'https://bandcamp.com' || origin === 'http://bandcamp.com') {
      return;
    }

    isLoadingDiscog = true;
    discogAbortController = new AbortController();
    const signal = discogAbortController.signal;

    const musicUrl = `${origin}/music`;
    const els = mountUI();
    els.discogBtn.textContent = '⏳ Scanning...';
    els.discogBtn.classList.add('active');

    try {
      let musicDoc = document;
      if (location.pathname !== '/music' && location.pathname !== '/') {
        const res = await fetch(musicUrl, { credentials: 'include', signal });
        const html = await res.text();
        musicDoc = new DOMParser().parseFromString(html, 'text/html');
      }

      let releaseUrls = extractDiscographyReleaseUrls(musicDoc, musicUrl);
      if (releaseUrls.length === 0 && musicDoc === document) {
        const res = await fetch(musicUrl, { credentials: 'include', signal });
        const html = await res.text();
        const fetchedDoc = new DOMParser().parseFromString(html, 'text/html');
        releaseUrls = extractDiscographyReleaseUrls(fetchedDoc, musicUrl);
      }

      if (releaseUrls.length === 0) {
        isLoadingDiscog = false;
        syncUI();
        return;
      }

      const collectedTracks = [];
      const seenTrackIds = new Set();
      let startedPlayback = false;
      let completed = 0;
      const total = releaseUrls.length;

      const appendReleaseTracks = (releaseData) => {
        if (!releaseData?.tracks?.length) return;
        let addedAny = false;
        for (const t of releaseData.tracks) {
          if (seenTrackIds.has(t.id)) continue;
          seenTrackIds.add(t.id);
          collectedTracks.push({
            ...t,
            originalIndex: collectedTracks.length
          });
          addedAny = true;
        }
        if (!addedAny) return;

        if (!startedPlayback) {
          startedPlayback = true;
          state = {
            tracks: [...collectedTracks],
            currentIndex: 0,
            currentTime: 0,
            isPlaying: true,
            isDiscography: true,
            isShuffled: false,
            repeatMode: state?.repeatMode || 'off',
            updatedAt: Date.now(),
            ownerTabId: TAB_ID,
            theme: state?.theme || null
          };
          loadTrack(0, true, 0);
        } else if (state) {
          state.tracks = [...collectedTracks];
          state.isDiscography = true;
          saveState(true);
          syncUI();
        }
      };

      const BATCH_SIZE = 3;
      for (let i = 0; i < releaseUrls.length; i += BATCH_SIZE) {
        if (signal.aborted) break;
        const batch = releaseUrls.slice(i, i + BATCH_SIZE);

        await Promise.all(
          batch.map(async (relUrl) => {
            if (signal.aborted) return;
            try {
              if (relUrl === location.href.split('#')[0]) {
                appendReleaseTracks(extractPageReleaseData(document, relUrl));
              } else {
                const r = await fetch(relUrl, { credentials: 'include', signal });
                if (r.ok) {
                  const text = await r.text();
                  const doc = new DOMParser().parseFromString(text, 'text/html');
                  appendReleaseTracks(extractPageReleaseData(doc, relUrl));
                }
              }
            } catch (_) {
            } finally {
              completed += 1;
              if (ui?.discogBtn && isLoadingDiscog) {
                ui.discogBtn.textContent = `⏳ ${completed}/${total}`;
              }
            }
          })
        );
      }
    } catch (_) {
    } finally {
      isLoadingDiscog = false;
      discogAbortController = null;
      syncUI();
    }
  }

  function appendCurrentReleaseToQueue() {
    const releaseData = extractPageReleaseData(document, location.href);
    if (!releaseData || !releaseData.tracks.length) return;

    if (!state || !state.tracks?.length) {
      state = {
        tracks: stampOriginalIndices(releaseData.tracks, 0),
        currentIndex: 0,
        currentTime: 0,
        isPlaying: false,
        isDiscography: false,
        isShuffled: false,
        repeatMode: 'off',
        updatedAt: Date.now(),
        ownerTabId: TAB_ID,
        theme: extractPageTheme()
      };
      isQueueOpen = true;
      prefs.collapsed = false;
      savePrefs();
      saveState(true);
      syncUI();
      return;
    }

    const baseOffset = state.tracks.reduce((max, t) => Math.max(max, (t.originalIndex ?? 0) + 1), state.tracks.length);
    const additions = releaseData.tracks.map((t, idx) => ({
      ...t,
      id: `${t.id}-q-${Date.now()}-${idx}`,
      originalIndex: baseOffset + idx
    }));

    state.tracks.push(...additions);
    isQueueOpen = true;
    prefs.collapsed = false;
    savePrefs();
    saveState(true);
    syncUI();
  }

  function injectPageActionButtons() {
    if (IS_DETACHED_POPUP) return;
    const isMainHost = location.origin === 'https://bandcamp.com' || location.origin === 'http://bandcamp.com';

    withObserverPaused(() => {
      if (!isMainHost && !document.getElementById('bc-header-discog-btn')) {
        const targetBar = document.querySelector('#band-navbar ul, #name-section h3, .artists-bio-pic');
        if (targetBar) {
          const btn = document.createElement('button');
          btn.id = 'bc-header-discog-btn';
          btn.type = 'button';
          btn.textContent = '▶ Play Discography';
          btn.title = 'Queue and play this entire discography in the persistent player';
          btn.style.cssText = [
            'margin-left: 12px',
            'padding: 5px 12px',
            'border-radius: 5px',
            'border: none',
            'font-size: 12px',
            'font-weight: 700',
            'cursor: pointer',
            'vertical-align: middle',
            'box-shadow: 0 2px 6px rgba(0,0,0,0.22)'
          ].join(';');

          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            loadFullDiscography();
          });

          targetBar.appendChild(btn);
        }
      }

      if (/^\/(album|track)\//i.test(location.pathname) && !document.getElementById('bc-add-queue-btn')) {
        const titleHeading = document.querySelector('#name-section h2.trackTitle');
        if (titleHeading) {
          const qBtn = document.createElement('button');
          qBtn.id = 'bc-add-queue-btn';
          qBtn.type = 'button';
          qBtn.textContent = '+ Queue';
          qBtn.title = 'Append this release to the persistent player queue';
          qBtn.style.cssText = [
            'margin-left: 10px',
            'padding: 4px 10px',
            'border-radius: 5px',
            'border: 1px solid currentColor',
            'font-size: 12px',
            'font-weight: 700',
            'cursor: pointer',
            'vertical-align: middle'
          ].join(';');

          qBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            appendCurrentReleaseToQueue();
            qBtn.textContent = '✓ Queued';
            setTimeout(() => {
              if (qBtn.isConnected) qBtn.textContent = '+ Queue';
            }, 1400);
          });

          titleHeading.appendChild(qBtn);
        }
      }

      applyPageTheme(true);
    });
  }

  function syncPageTracklistHighlight() {
    if (IS_DETACHED_POPUP || !state || !state.tracks?.length) return;
    const track = state.tracks[state.currentIndex];
    if (!track) return;

    const rows = document.querySelectorAll('.track_list tr.track_row_view');
    if (!rows.length) return;

    withObserverPaused(() => {
      rows.forEach((row, idx) => {
        const titleText = cleanMetaText(row.querySelector('.track-title')?.textContent);
        const isCurrent =
          (titleText && titleText === cleanMetaText(track.title)) ||
          (!state.isDiscography && !state.isShuffled && idx === state.currentIndex);

        row.classList.toggle('current_track', isCurrent);
        const statusCell = row.querySelector('.play_status');
        if (statusCell) {
          statusCell.classList.toggle('playing', isCurrent && audio && !audio.paused);
        }
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 7. Queue Editing, Shuffle, Repeat & Saved Mixes
  // ---------------------------------------------------------------------------
  function toggleShuffle() {
    if (!state || state.tracks.length < 2) return;
    const activeTrack = state.tracks[state.currentIndex];

    if (!state.isShuffled) {
      const others = state.tracks.filter((_, idx) => idx !== state.currentIndex);
      for (let i = others.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [others[i], others[j]] = [others[j], others[i]];
      }
      state.tracks = [activeTrack, ...others];
      state.currentIndex = 0;
      state.isShuffled = true;
    } else {
      state.tracks.sort((a, b) => (a.originalIndex ?? 0) - (b.originalIndex ?? 0));
      const restoredIdx = state.tracks.indexOf(activeTrack);
      state.currentIndex = restoredIdx !== -1 ? restoredIdx : 0;
      state.isShuffled = false;
    }

    prebufferedUrl = '';
    saveState(true);
    syncUI();
  }

  function cycleRepeatMode() {
    if (!state) return;
    const order = ['off', 'all', 'one'];
    const next = order[(order.indexOf(state.repeatMode || 'off') + 1) % order.length];
    state.repeatMode = next;
    saveState(true);
    syncUI();
  }

  function moveQueueTrack(fromIndex, toIndex) {
    if (!state || fromIndex === toIndex) return;
    if (fromIndex < 0 || fromIndex >= state.tracks.length) return;
    if (toIndex < 0 || toIndex >= state.tracks.length) return;

    const currentTrack = state.tracks[state.currentIndex];
    const [moved] = state.tracks.splice(fromIndex, 1);
    state.tracks.splice(toIndex, 0, moved);

    const newActiveIndex = state.tracks.indexOf(currentTrack);
    state.currentIndex = newActiveIndex !== -1 ? newActiveIndex : 0;
    prebufferedUrl = '';
    saveState(true);
    syncUI();
  }

  function removeQueueTrack(index) {
    if (!state || index < 0 || index >= state.tracks.length) return;

    if (state.tracks.length === 1) {
      clearState();
      return;
    }

    const wasCurrent = index === state.currentIndex;
    const wasPlaying = audio ? !audio.paused && !audio.ended : Boolean(state.isPlaying);
    state.tracks.splice(index, 1);
    prebufferedUrl = '';

    if (index < state.currentIndex) {
      state.currentIndex -= 1;
      saveState(true);
      syncUI();
    } else if (wasCurrent) {
      const nextIdx = Math.min(index, state.tracks.length - 1);
      loadTrack(nextIdx, wasPlaying, 0);
    } else {
      saveState(true);
      syncUI();
    }
  }

  function clearUpcomingTracks() {
    if (!state || state.currentIndex >= state.tracks.length - 1) return;
    state.tracks = state.tracks.slice(0, state.currentIndex + 1);
    prebufferedUrl = '';
    saveState(true);
    syncUI();
  }

  function getSavedMixes() {
    return GM_getValue(MIXES_KEY, {});
  }

  function saveCurrentQueueAsMix(name) {
    if (!state || !state.tracks?.length) return;
    const cleanName = cleanMetaText(name);
    if (!cleanName) return;

    const mixes = getSavedMixes();
    mixes[cleanName] = {
      name: cleanName,
      savedAt: Date.now(),
      tracks: state.tracks.map((t, idx) => ({
        ...t,
        originalIndex: idx
      }))
    };
    GM_setValue(MIXES_KEY, mixes);
    syncUI();
  }

  function loadSavedMix(name) {
    const mixes = getSavedMixes();
    const mix = mixes[name];
    if (!mix || !mix.tracks?.length) return;

    cancelDiscographyLoad();
    state = {
      tracks: stampOriginalIndices(mix.tracks, 0),
      currentIndex: 0,
      currentTime: 0,
      isPlaying: true,
      isDiscography: false,
      isShuffled: false,
      repeatMode: state?.repeatMode || 'off',
      updatedAt: Date.now(),
      ownerTabId: TAB_ID,
      theme: state?.theme || null
    };
    loadTrack(0, true, 0);
  }

  function deleteSavedMix(name) {
    const mixes = getSavedMixes();
    if (!mixes[name]) return;
    delete mixes[name];
    GM_setValue(MIXES_KEY, mixes);
    syncUI();
  }

  // ---------------------------------------------------------------------------
  // 8. Browser MediaSession & Tab Title Sync
  // ---------------------------------------------------------------------------
  function syncBrowserMediaSession(track, isPlaying) {
    if (!track) return;

    if (isPlaying) {
      document.title = `▶ ${track.title} — ${track.artist} | ${basePageTitle}`;
    } else if (document.title !== basePageTitle) {
      document.title = basePageTitle;
    }

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title || 'Bandcamp Track',
          artist: track.artist || 'Bandcamp Artist',
          album: track.albumTitle || track.title || 'Bandcamp',
          artwork: track.artUrl && /^(https?|data|blob):/i.test(track.artUrl)
            ? [{ src: track.artUrl, sizes: '700x700', type: 'image/jpeg' }]
            : []
        });
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
        navigator.mediaSession.setActionHandler('play', () => {
          if (!state) return;
          if (!audio || !audio.src) {
            loadTrack(state.currentIndex || 0, true, state.currentTime || 0);
          } else if (audio.paused) {
            pendingAutoplayResume = false;
            nativePlay.call(audio).catch(() => {});
          }
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          if (audio && !audio.paused) audio.pause();
        });
        navigator.mediaSession.setActionHandler('previoustrack', playPreviousTrack);
        navigator.mediaSession.setActionHandler('nexttrack', playNextTrack);
        navigator.mediaSession.setActionHandler('seekbackward', () => seekBySeconds(-10));
        navigator.mediaSession.setActionHandler('seekforward', () => seekBySeconds(10));
        navigator.mediaSession.setActionHandler('seekto', (details) => {
          if (audio && Number.isFinite(details?.seekTime)) {
            audio.currentTime = details.seekTime;
          }
        });
      } catch (_) {}
    }
  }

  // ---------------------------------------------------------------------------
  // 9. Lightweight Play-Count Beacon (No Second Audio Stream)
  // ---------------------------------------------------------------------------
  function sendBandcampPlayStatIfNeeded(track, currentTimeSec) {
    if (!track || currentTimeSec < 12) return;
    const uniqueKey = String(track.trackId || track.id);
    if (!uniqueKey || pingedTrackIds.has(uniqueKey)) return;
    pingedTrackIds.add(uniqueKey);

    if (!track.trackId) return;

    try {
      const origin = track.releaseUrl ? new URL(track.releaseUrl).origin : location.origin;
      const params = new URLSearchParams({
        track_id: String(track.trackId),
        ...(track.bandId ? { band_id: String(track.bandId) } : {}),
        ...(track.tralbumId ? { tralbum_id: String(track.tralbumId) } : {}),
        tralbum_type: track.tralbumType || 't'
      });

      GM_xmlhttpRequest({
        method: 'POST',
        url: `${origin}/statdownload/track?${params.toString()}`,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest'
        },
        data: params.toString()
      });
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // 10. State Persistence Across Subdomains & Tabs
  // ---------------------------------------------------------------------------
  function normalizeState(raw) {
    if (!raw || !Array.isArray(raw.tracks) || raw.tracks.length === 0) return null;
    return {
      tracks: stampOriginalIndices(raw.tracks, 0),
      currentIndex: Math.min(Math.max(0, Number(raw.currentIndex) || 0), raw.tracks.length - 1),
      currentTime: Math.max(0, Number(raw.currentTime) || 0),
      isPlaying: Boolean(raw.isPlaying),
      isDiscography: Boolean(raw.isDiscography),
      isShuffled: Boolean(raw.isShuffled),
      repeatMode: raw.repeatMode || 'off',
      updatedAt: Number(raw.updatedAt) || Date.now(),
      ownerTabId: raw.ownerTabId || TAB_ID,
      handingOff: Boolean(raw.handingOff),
      theme: raw.theme && typeof raw.theme === 'object' ? raw.theme : null
    };
  }

  function saveState(force = false, handingOff = false) {
    if (!state || !state.tracks?.length) return;
    const now = Date.now();
    if (!force && now - lastPersistSaveAt < 7000) return;
    lastPersistSaveAt = now;

    state.updatedAt = now;
    state.ownerTabId = TAB_ID;
    state.handingOff = handingOff;
    if (audio && audio.src) {
      state.currentTime = audio.currentTime || 0;
      state.isPlaying = !audio.paused && !audio.ended;
    }
    GM_setValue(STORAGE_KEY, state);
  }

  function savePrefs() {
    GM_setValue(PREFS_KEY, prefs);
  }

  function clearState() {
    cancelDiscographyLoad();
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
    }
    pipWindow = null;
    state = null;
    pendingAutoplayResume = false;
    GM_deleteValue(STORAGE_KEY);
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    if (prebufferAudio) {
      prebufferAudio.removeAttribute('src');
      prebufferAudio.load();
      prebufferedUrl = '';
    }
    document.title = basePageTitle;
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'none';
      } catch (_) {}
    }
    unmountUI();
    if (IS_DETACHED_POPUP) {
      window.close();
    }
  }

  // ---------------------------------------------------------------------------
  // 11. Detach Mode (Exact 16:9 Document Picture-in-Picture + Popup Fallback)
  // ---------------------------------------------------------------------------
  function getDetachedWindowSize() {
    const availW = window.screen?.availWidth || 1280;
    const availH = window.screen?.availHeight || 720;
    // Target 960x540 (exact 16:9) so full controls + hero + queue render without crowding;
    // scale down in exact 16:9 increments on smaller displays (floor 640x360).
    const maxW = Math.min(960, Math.floor(availW * 0.85));
    const maxH = Math.min(540, Math.floor(availH * 0.85));
    const boundedW = Math.min(maxW, Math.floor((maxH * 16) / 9));
    const unit = Math.max(40, Math.floor(boundedW / 16));
    return {
      width: unit * 16,
      height: unit * 9
    };
  }

  async function toggleDetachPlayer() {
    if (!state || !ui?.host) return;

    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
      return;
    }

    if (IS_DETACHED_POPUP) {
      saveState(true, true);
      window.close();
      return;
    }

    const size = getDetachedWindowSize();
    const activeTheme = extractPageTheme();

    if ('documentPictureInPicture' in window && typeof window.documentPictureInPicture?.requestWindow === 'function') {
      try {
        const win = await window.documentPictureInPicture.requestWindow({
          width: size.width,
          height: size.height
        });
        pipWindow = win;

        applyThemeVarsToElement(win.document.documentElement, activeTheme);
        win.document.documentElement.style.cssText = 'height:100%;margin:0;padding:0;overflow:hidden;';
        win.document.body.style.cssText = `margin:0;padding:0;height:100%;overflow:hidden;background:${activeTheme.bg};`;

        ui.host.style.cssText = 'position:relative;width:100%;height:100%;pointer-events:auto;display:block;';
        isQueueOpen = true;
        prefs.collapsed = false;
        win.document.body.appendChild(ui.host);

        if (document.body) {
          document.body.style.paddingBottom = '';
        }

        win.document.addEventListener('keydown', handleGlobalKeydown);

        win.addEventListener('pagehide', () => {
          win.document.removeEventListener('keydown', handleGlobalKeydown);
          pipWindow = null;
          if (ui?.host && state) {
            ui.host.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;pointer-events:none;';
            withObserverPaused(() => {
              document.documentElement.appendChild(ui.host);
            });
            syncUI();
          }
        });

        syncUI();
        return;
      } catch (err) {
        console.warn('[BC Persistent Player] Document PiP unavailable, falling back to popup:', err);
      }
    }

    // Persist the current page theme so the detached popup inherits its color scheme
    state.theme = activeTheme;
    saveState(true, true);
    if (audio && !audio.paused) {
      isHandingOff = true;
      audio.pause();
    }
    const popupUrl = `${location.origin}/?bc_detached_player=1`;
    window.open(
      popupUrl,
      'bc_persistent_detached_player',
      `popup=yes,width=${size.width},height=${size.height},resizable=yes`
    );
    syncUI();
  }

  function initDetachedPopupShell() {
    if (!IS_DETACHED_POPUP) return;
    document.title = 'Bandcamp Persistent Player';
    const clearDom = () => {
      document.documentElement.style.cssText = 'margin:0;padding:0;height:100%;overflow:hidden;';
      document.body.innerHTML = '';
      document.body.style.cssText = 'margin:0;padding:0;height:100%;overflow:hidden;background:#1b1d21;';
    };
    if (document.body) clearDom();
    else document.addEventListener('DOMContentLoaded', clearDom);
  }

  // ---------------------------------------------------------------------------
  // 12. Shadow DOM Player UI (Docked Bar + 16:9 Detached Widescreen Deck)
  // ---------------------------------------------------------------------------
  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem < 10 ? '0' : ''}${rem}`;
  }

  function mountUI() {
    if (ui) return ui;

    const host = document.createElement('div');
    host.id = 'bc-persistent-player-host';
    host.style.cssText = IS_DETACHED_POPUP
      ? 'position:relative;width:100%;height:100%;pointer-events:auto;display:block;'
      : 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;pointer-events:none;';

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          --bc-bg: rgba(27, 29, 33, 0.97);
          --bc-drawer-bg: rgba(22, 24, 28, 0.98);
          --bc-text: #f1f3f5;
          --bc-muted: #9aa1ac;
          --bc-border: rgba(82, 88, 102, 0.55);
          --bc-hover: rgba(255, 255, 255, 0.08);
          --bc-track: rgba(255, 255, 255, 0.18);
          --bc-accent: #1da0c3;
          --bc-accent-fg: #ffffff;
          --bc-accent-tint: rgba(29, 160, 195, 0.18);
          --bc-accent-border: rgba(29, 160, 195, 0.55);
          --bc-shadow: 0 -4px 22px rgba(0, 0, 0, 0.5);
        }
        * {
          box-sizing: border-box;
        }
        .shell {
          pointer-events: auto;
          background: var(--bc-bg);
          color: var(--bc-text);
          border-top: 1px solid var(--bc-border);
          box-shadow: var(--bc-shadow);
          backdrop-filter: blur(12px);
          width: 100%;
          position: relative;
          display: flex;
          flex-direction: column;
          transition: background-color 0.25s ease, color 0.25s ease, border-color 0.25s ease;
        }
        .bar {
          max-width: 1460px;
          width: 100%;
          margin: 0 auto;
          min-height: 78px;
          padding: 6px 18px;
          display: grid;
          grid-template-columns: minmax(220px, 1.25fr) auto minmax(180px, 1.15fr) auto;
          align-items: center;
          gap: 14px;
        }
        .shell.collapsed {
          width: auto;
          max-width: 520px;
          margin: 0 18px 16px auto;
          border: 1px solid var(--bc-border);
          border-radius: 12px;
          box-shadow: 0 8px 26px rgba(0, 0, 0, 0.38);
        }
        .shell.collapsed .bar {
          min-height: 62px;
          padding: 0 14px;
          grid-template-columns: minmax(190px, 1fr) auto auto;
          gap: 10px;
        }
        .shell.collapsed .scrubber-wrap,
        .shell.collapsed .vol,
        .shell.collapsed #mute-btn,
        .shell.collapsed #discog-btn,
        .shell.collapsed #queue-btn,
        .shell.collapsed #prev-btn,
        .shell.collapsed #stop-btn,
        .shell.collapsed #shuffle-btn,
        .shell.collapsed #repeat-btn,
        .shell.collapsed #skip-back-btn,
        .shell.collapsed #skip-fwd-btn,
        .shell.collapsed #speed-btn,
        .shell.collapsed #detach-btn,
        .shell.collapsed #update-btn {
          display: none !important;
        }
        .shell.collapsed .art {
          width: 42px;
          height: 42px;
        }

        /* -------------------------------------------------------------------
         * 16:9 Detached Widescreen Studio Deck Layout
         * ------------------------------------------------------------------- */
        .shell.detached {
          display: grid;
          width: 100%;
          height: 100%;
          grid-template-columns: repeat(12, minmax(0, 1fr));
          grid-template-rows: minmax(0, 1fr) auto auto;
          column-gap: 0;
          row-gap: 0;
          border-top: none;
          box-shadow: none;
          overflow: hidden;
        }
        .shell.detached .bar {
          display: contents;
        }
        .shell.detached .meta {
          grid-column: 1 / 5;
          grid-row: 1;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          text-align: center;
          gap: 14px;
          padding: 20px 18px;
          background: var(--bc-bg);
          border-right: 1px solid var(--bc-border);
          overflow: hidden;
        }
        .shell.detached .art {
          width: clamp(96px, min(220px, 38vh), 220px);
          height: auto;
          aspect-ratio: 1 / 1;
          border-radius: 10px;
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
        }
        .shell.detached .titles {
          width: 100%;
          align-items: center;
          gap: 5px;
        }
        .shell.detached .now-badge {
          justify-content: center;
        }
        .shell.detached .track-link {
          font-size: 17px;
          line-height: 1.25;
          white-space: normal;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
          text-align: center;
        }
        .shell.detached .artist-sub {
          font-size: 13px;
          line-height: 1.3;
          white-space: normal;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          text-align: center;
        }
        .shell.detached .drawer {
          grid-column: 5 / 13;
          grid-row: 1;
          max-height: none;
          height: 100%;
          border-top: none;
          overflow-y: auto;
          min-height: 0;
        }
        .shell.detached .drawer-toolbar {
          flex-direction: column;
          align-items: stretch;
          gap: 8px;
          padding: 10px 14px;
        }
        .shell.detached .drawer-top {
          justify-content: space-between;
          width: 100%;
        }
        .shell.detached .drawer-mixes {
          width: 100%;
        }
        .shell.detached .drawer-mixes input {
          flex: 1;
          min-width: 110px;
        }
        .shell.detached .drawer-mixes select {
          flex: 1;
          min-width: 130px;
          max-width: 240px;
        }
        .shell.detached .drawer-inner {
          padding: 8px 14px 14px;
        }
        .shell.detached .scrubber-wrap {
          grid-column: 1 / 13;
          grid-row: 2;
          padding: 12px 18px 4px;
          background: var(--bc-drawer-bg);
          border-top: 1px solid var(--bc-border);
        }
        .shell.detached .controls {
          grid-column: 1 / 6;
          grid-row: 3;
          padding: 4px 8px 12px 18px;
          background: var(--bc-drawer-bg);
          min-height: 58px;
          gap: 4px;
          justify-content: flex-start;
        }
        .shell.detached .right-tools {
          grid-column: 6 / 13;
          grid-row: 3;
          padding: 4px 18px 12px 8px;
          background: var(--bc-drawer-bg);
          min-height: 58px;
          gap: 5px;
          justify-content: flex-end;
        }

        /* Detached window with Queue toggled off -> centered widescreen hero */
        .shell.detached.queue-closed .meta {
          grid-column: 1 / 13;
          flex-direction: row;
          justify-content: center;
          text-align: left;
          gap: 28px;
          padding: 24px 36px;
          border-right: none;
        }
        .shell.detached.queue-closed .art {
          width: clamp(120px, min(240px, 46vh), 240px);
        }
        .shell.detached.queue-closed .titles {
          width: auto;
          max-width: 460px;
          align-items: flex-start;
          gap: 8px;
        }
        .shell.detached.queue-closed .now-badge {
          justify-content: flex-start;
          font-size: 11.5px;
        }
        .shell.detached.queue-closed .track-link {
          font-size: 24px;
          text-align: left;
        }
        .shell.detached.queue-closed .artist-sub {
          font-size: 15px;
          text-align: left;
        }
        .shell.detached.queue-closed .drawer {
          display: none;
        }

        .meta {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
        }
        .art {
          width: 54px;
          height: 54px;
          border-radius: 6px;
          background: var(--bc-track);
          object-fit: cover;
          flex-shrink: 0;
          border: 1px solid var(--bc-border);
        }
        .titles {
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .now-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 10.5px;
          font-weight: 750;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: var(--bc-accent);
        }
        .pulse-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: var(--bc-accent);
          flex-shrink: 0;
        }
        .pulse-dot.paused {
          opacity: 0.4;
        }
        .track-link {
          color: var(--bc-text);
          font-size: 14.5px;
          font-weight: 700;
          text-decoration: none;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          cursor: pointer;
        }
        .track-link:hover {
          color: var(--bc-accent);
          text-decoration: underline;
        }
        .artist-sub {
          color: var(--bc-muted);
          font-size: 12.5px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .controls {
          display: flex;
          align-items: center;
          gap: 5px;
        }
        button {
          background: transparent;
          border: 1px solid transparent;
          color: var(--bc-text);
          cursor: pointer;
          border-radius: 7px;
          min-width: 36px;
          height: 36px;
          padding: 0 8px;
          font-size: 15px;
          line-height: 1;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          transition: background-color 0.14s, color 0.14s, border-color 0.14s, transform 0.1s;
        }
        button:hover:not(:disabled) {
          background: var(--bc-hover);
        }
        button:active:not(:disabled) {
          transform: scale(0.96);
        }
        button:disabled {
          opacity: 0.35;
          cursor: default;
        }
        button.active {
          background: var(--bc-accent-tint);
          border-color: var(--bc-accent-border);
          color: var(--bc-accent);
        }
        .play-btn {
          background: var(--bc-accent);
          color: var(--bc-accent-fg);
          font-weight: 700;
          min-width: 44px;
          height: 44px;
          padding: 0 14px;
          border-radius: 22px;
          font-size: 17px;
        }
        .shell.collapsed .play-btn {
          min-width: 36px;
          height: 36px;
          padding: 0 11px;
          font-size: 15px;
        }
        .play-btn:hover:not(:disabled) {
          filter: brightness(1.08);
          background: var(--bc-accent);
        }
        .play-btn.needs-gesture {
          background: #f59e0b;
          color: #111827;
          font-size: 13px;
          border-radius: 8px;
          padding: 0 12px;
        }
        .mini-label {
          font-size: 11.5px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .scrubber-wrap {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }
        .time {
          font-size: 12px;
          color: var(--bc-muted);
          font-variant-numeric: tabular-nums;
          min-width: 40px;
          text-align: center;
        }
        input[type="range"] {
          -webkit-appearance: none;
          appearance: none;
          background: var(--bc-track);
          height: 6px;
          border-radius: 3px;
          cursor: pointer;
          outline: none;
        }
        input[type="range"]::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 15px;
          height: 15px;
          border-radius: 50%;
          background: var(--bc-accent);
          cursor: pointer;
          transition: transform 0.12s;
        }
        input[type="range"]:hover::-webkit-slider-thumb {
          transform: scale(1.15);
        }
        input[type="range"]::-moz-range-thumb {
          width: 15px;
          height: 15px;
          border-radius: 50%;
          border: none;
          background: var(--bc-accent);
          cursor: pointer;
        }
        .seek {
          flex: 1;
          min-width: 80px;
        }
        .right-tools {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .vol {
          width: 78px;
        }
        .discog-btn {
          font-size: 12px;
          font-weight: 600;
          padding: 0 10px;
          border-color: var(--bc-border);
          white-space: nowrap;
        }
        .update-pill {
          display: none;
          height: 28px;
          min-width: auto;
          padding: 0 9px;
          border-radius: 14px;
          font-size: 11.5px;
          font-weight: 700;
          background: var(--bc-accent-tint);
          border: 1px solid var(--bc-accent-border);
          color: var(--bc-accent);
          white-space: nowrap;
        }
        .update-pill:hover {
          background: var(--bc-accent);
          color: var(--bc-accent-fg);
        }
        .close-btn {
          color: var(--bc-muted);
          font-size: 15px;
        }
        .close-btn:hover {
          color: #ef4444;
          background: rgba(239, 68, 68, 0.15);
        }
        .drawer {
          display: none;
          background: var(--bc-drawer-bg);
          border-top: 1px solid var(--bc-border);
          max-height: 360px;
          overflow-y: auto;
        }
        .drawer.open {
          display: block;
        }
        .drawer-toolbar {
          position: sticky;
          top: 0;
          z-index: 2;
          background: var(--bc-drawer-bg);
          border-bottom: 1px solid var(--bc-border);
          padding: 8px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .drawer-top,
        .drawer-mixes {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .drawer-top {
          gap: 10px;
        }
        .drawer-stats {
          font-size: 12px;
          font-weight: 650;
          color: var(--bc-muted);
          white-space: nowrap;
        }
        .drawer-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .drawer-actions button,
        .drawer-mixes button,
        .drawer-mixes select,
        .drawer-mixes input {
          height: 30px;
          min-width: auto;
          font-size: 12px;
          padding: 0 9px;
          border-radius: 5px;
          border: 1px solid var(--bc-border);
          background: var(--bc-bg);
          color: var(--bc-text);
        }
        .drawer-mixes input {
          width: 145px;
          cursor: text;
        }
        .drawer-inner {
          max-width: 1460px;
          margin: 0 auto;
          padding: 8px 18px 14px;
        }
        .q-album-hdr {
          font-size: 11.5px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--bc-accent);
          padding: 10px 10px 4px;
          margin-top: 4px;
          border-bottom: 1px solid var(--bc-border);
        }
        .q-album-hdr:first-child {
          margin-top: 0;
        }
        .q-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 6px 10px;
          border-radius: 6px;
          font-size: 13.5px;
          color: var(--bc-text);
          cursor: pointer;
          gap: 10px;
          margin-top: 3px;
          border: 1px solid transparent;
        }
        .q-row:hover {
          background: var(--bc-hover);
        }
        .q-row.dragging {
          opacity: 0.45;
          border-style: dashed;
          border-color: var(--bc-accent);
        }
        .q-row.drag-over {
          border-top: 2px solid var(--bc-accent);
        }
        .q-row.current {
          background: var(--bc-accent-tint);
          border-color: var(--bc-accent-border);
          color: var(--bc-accent);
          font-weight: 650;
        }
        .q-left {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
          flex: 1;
        }
        .q-drag {
          color: var(--bc-muted);
          cursor: grab;
          font-size: 13px;
          user-select: none;
          flex-shrink: 0;
        }
        .q-num {
          color: var(--bc-muted);
          width: 24px;
          text-align: right;
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
        }
        .q-row.current .q-num {
          color: var(--bc-accent);
        }
        .q-title-wrap {
          display: flex;
          flex-direction: column;
          min-width: 0;
          flex: 1;
        }
        .q-title {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .q-sub {
          font-size: 11px;
          color: var(--bc-muted);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .q-right {
          display: flex;
          align-items: center;
          gap: 4px;
          flex-shrink: 0;
        }
        .q-dur {
          color: var(--bc-muted);
          font-size: 12px;
          font-variant-numeric: tabular-nums;
          margin-right: 4px;
        }
        .q-act {
          min-width: 26px;
          height: 26px;
          padding: 0 5px;
          font-size: 12px;
          border-radius: 4px;
          color: var(--bc-muted);
        }
        .q-act:hover:not(:disabled) {
          color: var(--bc-text);
          background: var(--bc-hover);
        }
        .q-act.del:hover {
          color: #ef4444;
          background: rgba(239, 68, 68, 0.15);
        }

        /* Docked-bar responsive trimming (excluded when detached so full UI remains visible at 960x540) */
        @media (max-width: 960px) {
          .shell:not(.detached) .bar {
            grid-template-columns: 1fr auto auto;
            min-height: 70px;
          }
          .shell:not(.detached) .scrubber-wrap,
          .shell:not(.detached) .vol,
          .shell:not(.detached) #skip-back-btn,
          .shell:not(.detached) #skip-fwd-btn,
          .shell:not(.detached) #speed-btn {
            display: none;
          }
        }

        /* Detached window narrower than 820px: stack transport + utility rows cleanly without hiding controls */
        @media (max-width: 820px) {
          .shell.detached {
            grid-template-columns: minmax(175px, 210px) minmax(0, 1fr);
            grid-template-rows: minmax(0, 1fr) auto auto auto;
          }
          .shell.detached .meta {
            grid-column: 1 / 2;
            grid-row: 1;
            padding: 12px;
            gap: 10px;
          }
          .shell.detached .drawer {
            grid-column: 2 / 3;
            grid-row: 1;
          }
          .shell.detached .scrubber-wrap {
            grid-column: 1 / -1;
            grid-row: 2;
            padding: 8px 14px 2px;
          }
          .shell.detached .controls {
            grid-column: 1 / -1;
            grid-row: 3;
            min-height: 48px;
            justify-content: center;
            flex-wrap: wrap;
            padding: 2px 12px;
          }
          .shell.detached .right-tools {
            grid-column: 1 / -1;
            grid-row: 4;
            min-height: 44px;
            justify-content: center;
            flex-wrap: wrap;
            padding: 2px 12px 10px;
          }
          .shell.detached.queue-closed .meta {
            grid-column: 1 / -1;
          }
        }
      </style>
      <div class="shell" id="shell">
        <div class="drawer" id="drawer">
          <div class="drawer-toolbar">
            <div class="drawer-top">
              <span class="drawer-stats" id="drawer-stats">Queue</span>
              <div class="drawer-actions">
                <button type="button" id="scroll-cur-btn" title="Scroll to currently playing track">⌖ Current</button>
                <button type="button" id="drawer-shuffle-btn" title="Shuffle or restore original track order">🔀 Shuffle</button>
                <button type="button" id="clear-upcoming-btn" title="Remove all tracks after the current track">🧹 Clear Up Next</button>
              </div>
            </div>
            <div class="drawer-mixes">
              <input type="text" id="mix-name-input" placeholder="Mix name..." />
              <button type="button" id="save-mix-btn" title="Save current queue as a local mix">💾 Save</button>
              <select id="saved-mixes-select" title="Load a saved local mix">
                <option value="">Saved Mixes (0)</option>
              </select>
              <button type="button" id="load-mix-btn" title="Load selected mix">Load</button>
              <button type="button" id="del-mix-btn" title="Delete selected mix">🗑</button>
            </div>
          </div>
          <div class="drawer-inner" id="drawer-list"></div>
        </div>
        <div class="bar">
          <div class="meta">
            <img class="art" id="art" alt="" />
            <div class="titles">
              <div class="now-badge">
                <span class="pulse-dot" id="pulse-dot"></span>
                <span id="now-status">NOW PLAYING</span>
              </div>
              <a class="track-link" id="track-link" title="Go to release page"></a>
              <div class="artist-sub" id="artist-sub"></div>
            </div>
          </div>
          <div class="controls">
            <button id="shuffle-btn" title="Shuffle / Unshuffle Queue (Alt+S)">🔀</button>
            <button id="prev-btn" title="Previous track (Alt+[)">⏮</button>
            <button id="skip-back-btn" class="mini-label" title="Rewind 10 seconds">-10s</button>
            <button class="play-btn" id="play-btn" title="Play / Pause (Alt+P)">▶</button>
            <button id="stop-btn" title="Stop and reset to start of track">⏹</button>
            <button id="skip-fwd-btn" class="mini-label" title="Forward 10 seconds">+10s</button>
            <button id="next-btn" title="Next track (Alt+])">⏭</button>
            <button id="repeat-btn" title="Repeat Mode: Off / All / One (Alt+R)">🔁</button>
          </div>
          <div class="scrubber-wrap">
            <span class="time" id="cur-time">0:00</span>
            <input class="seek" id="seek" type="range" min="0" max="100" step="0.25" value="0" />
            <span class="time" id="dur-time">0:00</span>
          </div>
          <div class="right-tools">
            <button id="mute-btn" title="Mute / Unmute (Alt+M)">🔊</button>
            <input class="vol" id="vol" type="range" min="0" max="1" step="0.02" value="0.85" />
            <button id="speed-btn" class="mini-label" title="Playback Speed">1.0x</button>
            <button class="discog-btn" id="discog-btn" title="Load and play artist's entire discography">💿 Discog</button>
            <button class="update-pill" id="update-btn" title="Update available — click to install in a new tab without interrupting playback (Shift+Click to dismiss)"></button>
            <button class="queue-btn" id="queue-btn" title="Toggle editable track queue">☰</button>
            <button id="detach-btn" title="Detach into 16:9 floating mini-window">⧉</button>
            <button id="collapse-btn" title="Collapse / Expand player bar">▼</button>
            <button class="close-btn" id="close-btn" title="Stop and close persistent player">✕</button>
          </div>
        </div>
      </div>
    `;

    for (const evtName of ['keydown', 'keyup', 'keypress']) {
      shadow.addEventListener(evtName, (e) => {
        e.stopPropagation();
      });
    }

    withObserverPaused(() => {
      document.documentElement.appendChild(host);
      if (document.body && !IS_DETACHED_POPUP) {
        document.body.style.paddingBottom = prefs.collapsed ? '' : '84px';
      }
    });

    const els = {
      host,
      shadow,
      shell: shadow.getElementById('shell'),
      drawer: shadow.getElementById('drawer'),
      drawerStats: shadow.getElementById('drawer-stats'),
      scrollCurBtn: shadow.getElementById('scroll-cur-btn'),
      drawerShuffleBtn: shadow.getElementById('drawer-shuffle-btn'),
      clearUpcomingBtn: shadow.getElementById('clear-upcoming-btn'),
      mixNameInput: shadow.getElementById('mix-name-input'),
      saveMixBtn: shadow.getElementById('save-mix-btn'),
      savedMixesSelect: shadow.getElementById('saved-mixes-select'),
      loadMixBtn: shadow.getElementById('load-mix-btn'),
      delMixBtn: shadow.getElementById('del-mix-btn'),
      drawerList: shadow.getElementById('drawer-list'),
      art: shadow.getElementById('art'),
      pulseDot: shadow.getElementById('pulse-dot'),
      nowStatus: shadow.getElementById('now-status'),
      trackLink: shadow.getElementById('track-link'),
      artistSub: shadow.getElementById('artist-sub'),
      shuffleBtn: shadow.getElementById('shuffle-btn'),
      prevBtn: shadow.getElementById('prev-btn'),
      skipBackBtn: shadow.getElementById('skip-back-btn'),
      playBtn: shadow.getElementById('play-btn'),
      stopBtn: shadow.getElementById('stop-btn'),
      skipFwdBtn: shadow.getElementById('skip-fwd-btn'),
      nextBtn: shadow.getElementById('next-btn'),
      repeatBtn: shadow.getElementById('repeat-btn'),
      curTime: shadow.getElementById('cur-time'),
      seek: shadow.getElementById('seek'),
      durTime: shadow.getElementById('dur-time'),
      muteBtn: shadow.getElementById('mute-btn'),
      vol: shadow.getElementById('vol'),
      speedBtn: shadow.getElementById('speed-btn'),
      discogBtn: shadow.getElementById('discog-btn'),
      updateBtn: shadow.getElementById('update-btn'),
      queueBtn: shadow.getElementById('queue-btn'),
      detachBtn: shadow.getElementById('detach-btn'),
      collapseBtn: shadow.getElementById('collapse-btn'),
      closeBtn: shadow.getElementById('close-btn')
    };

    els.shuffleBtn.addEventListener('click', toggleShuffle);
    els.drawerShuffleBtn.addEventListener('click', toggleShuffle);
    els.prevBtn.addEventListener('click', playPreviousTrack);
    els.skipBackBtn.addEventListener('click', () => seekBySeconds(-10));
    els.playBtn.addEventListener('click', togglePlayPause);
    els.stopBtn.addEventListener('click', stopPlayback);
    els.skipFwdBtn.addEventListener('click', () => seekBySeconds(10));
    els.nextBtn.addEventListener('click', playNextTrack);
    els.repeatBtn.addEventListener('click', cycleRepeatMode);
    els.detachBtn.addEventListener('click', toggleDetachPlayer);

    els.updateBtn.addEventListener('click', (e) => {
      const avail = getAvailableUpdateVersion();
      if (!avail) return;
      if (e.shiftKey) {
        updateMeta.dismissedVersion = avail;
        GM_setValue(UPDATE_META_KEY, updateMeta);
        syncUI();
        return;
      }
      if (window.__bcDesktopBridge?.installUpdate) {
        if (els.updateBtn.disabled) return;
        els.updateBtn.disabled = true;
        els.updateBtn.textContent = '⏳ Updating...';
        Promise.resolve(window.__bcDesktopBridge.installUpdate(RAW_SCRIPT_URL))
          .then((res) => {
            if (res?.ok) {
              saveState(true, true);
              location.reload();
            } else {
              els.updateBtn.disabled = false;
              els.updateBtn.textContent = `⬆ v${avail}`;
              window.open(RAW_SCRIPT_URL, '_blank', 'noopener');
            }
          })
          .catch(() => {
            els.updateBtn.disabled = false;
            els.updateBtn.textContent = `⬆ v${avail}`;
            window.open(RAW_SCRIPT_URL, '_blank', 'noopener');
          });
        return;
      }
      window.open(RAW_SCRIPT_URL, '_blank', 'noopener');
    });

    els.scrollCurBtn.addEventListener('click', () => {
      const curRow = els.drawerList.querySelector('.q-row.current');
      if (curRow) curRow.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });

    els.clearUpcomingBtn.addEventListener('click', clearUpcomingTracks);

    els.saveMixBtn.addEventListener('click', () => {
      const defaultName = state?.tracks?.[0]?.artist
        ? `${state.tracks[0].artist} Mix (${state.tracks.length})`
        : `Mix ${new Date().toLocaleDateString()}`;
      const chosen = els.mixNameInput.value.trim() || defaultName;
      saveCurrentQueueAsMix(chosen);
      els.mixNameInput.value = '';
    });

    els.loadMixBtn.addEventListener('click', () => {
      if (els.savedMixesSelect.value) {
        loadSavedMix(els.savedMixesSelect.value);
      }
    });

    els.delMixBtn.addEventListener('click', () => {
      if (els.savedMixesSelect.value) {
        deleteSavedMix(els.savedMixesSelect.value);
      }
    });

    els.seek.addEventListener('input', () => {
      if (!audio || !Number.isFinite(audio.duration)) return;
      audio.currentTime = Number(els.seek.value);
      els.curTime.textContent = formatTime(audio.currentTime);
    });

    els.seek.addEventListener('change', () => {
      saveState(true);
    });

    els.vol.value = String(prefs.volume ?? 0.85);
    els.vol.addEventListener('input', () => {
      const v = Number(els.vol.value);
      prefs.volume = v;
      prefs.muted = v === 0;
      if (audio) {
        audio.volume = v;
        audio.muted = prefs.muted;
      }
      savePrefs();
      syncUI();
    });

    els.muteBtn.addEventListener('click', toggleMute);

    els.speedBtn.addEventListener('click', () => {
      const speeds = [1.0, 1.25, 1.5, 0.75];
      const next = speeds[(speeds.indexOf(prefs.playbackRate || 1.0) + 1) % speeds.length];
      prefs.playbackRate = next;
      if (audio) audio.playbackRate = next;
      savePrefs();
      syncUI();
    });

    els.discogBtn.addEventListener('click', loadFullDiscography);

    els.queueBtn.addEventListener('click', () => {
      if (pipWindow || IS_DETACHED_POPUP) {
        isQueueOpen = !isQueueOpen;
        syncUI();
        return;
      }
      if (prefs.collapsed) {
        prefs.collapsed = false;
        savePrefs();
      }
      isQueueOpen = !isQueueOpen;
      syncUI();
      if (isQueueOpen) {
        requestAnimationFrame(() => {
          const curRow = els.drawerList.querySelector('.q-row.current');
          if (curRow) curRow.scrollIntoView({ block: 'nearest' });
        });
      }
    });

    els.collapseBtn.addEventListener('click', () => {
      if (pipWindow || IS_DETACHED_POPUP) return;
      prefs.collapsed = !prefs.collapsed;
      if (prefs.collapsed) isQueueOpen = false;
      savePrefs();
      syncUI();
    });

    els.closeBtn.addEventListener('click', clearState);

    els.trackLink.addEventListener('click', (e) => {
      const track = state?.tracks?.[state.currentIndex];
      if (!track?.releaseUrl) return;
      if (pipWindow || IS_DETACHED_POPUP) {
        e.preventDefault();
        window.open(track.releaseUrl, '_blank');
        return;
      }
      const targetUrl = new URL(track.releaseUrl, location.href);
      if (targetUrl.origin === location.origin) {
        e.preventDefault();
        navigateSpa(targetUrl.href, true);
      }
    });

    ui = els;
    applyPageTheme(true);
    startThemeObserver();
    return ui;
  }

  function unmountUI() {
    stopThemeObserver();
    lastThemeSig = '';
    if (ui?.host) {
      ui.host.remove();
    }
    ui = null;
    isQueueOpen = false;
    if (document.body && !IS_DETACHED_POPUP) {
      document.body.style.paddingBottom = '';
    }
    reportDesktopState();
  }

  function syncUI() {
    if (!state || !state.tracks?.length) return;
    const els = mountUI();
    const safeIndex = Math.min(Math.max(0, state.currentIndex || 0), state.tracks.length - 1);
    state.currentIndex = safeIndex;
    const track = state.tracks[safeIndex];

    const isDetached = Boolean((pipWindow && !pipWindow.closed) || IS_DETACHED_POPUP);
    const isCollapsed = !isDetached && Boolean(prefs.collapsed);
    const drawerShouldOpen = isQueueOpen && !isCollapsed;

    els.shell.classList.toggle('detached', isDetached);
    els.shell.classList.toggle('queue-closed', isDetached && !drawerShouldOpen);
    els.shell.classList.toggle('collapsed', isCollapsed);
    els.collapseBtn.style.display = isDetached ? 'none' : 'inline-flex';
    els.collapseBtn.textContent = isCollapsed ? '▲' : '▼';
    els.collapseBtn.title = isCollapsed ? 'Expand player bar' : 'Collapse into corner pill';
    els.detachBtn.classList.toggle('active', isDetached);
    els.detachBtn.title = isDetached ? 'Dock player back into tab' : 'Detach into 16:9 floating mini-window';

    if (document.body && !IS_DETACHED_POPUP) {
      document.body.style.paddingBottom = (isCollapsed || isDetached) ? '' : '84px';
    }

    els.drawer.classList.toggle('open', drawerShouldOpen);
    els.queueBtn.classList.toggle('active', drawerShouldOpen);

    // Update badge pill
    const availUpdate = getAvailableUpdateVersion();
    if (availUpdate) {
      els.updateBtn.style.display = 'inline-flex';
      els.updateBtn.textContent = `⬆ v${availUpdate}`;
      els.updateBtn.title = window.__bcDesktopBridge?.installUpdate
        ? `Update available (v${SCRIPT_VERSION} → v${availUpdate}). Click to install and reload (Shift+Click to dismiss).`
        : `Update available (v${SCRIPT_VERSION} → v${availUpdate}). Click to install in a new tab without interrupting playback (Shift+Click to dismiss).`;
    } else {
      els.updateBtn.style.display = 'none';
    }

    // Shuffle & Repeat button states
    const isShuffled = Boolean(state.isShuffled);
    els.shuffleBtn.classList.toggle('active', isShuffled);
    els.drawerShuffleBtn.classList.toggle('active', isShuffled);
    els.drawerShuffleBtn.textContent = isShuffled ? '⇄ Restore Order' : '🔀 Shuffle';

    const rep = state.repeatMode || 'off';
    els.repeatBtn.classList.toggle('active', rep !== 'off');
    els.repeatBtn.textContent = rep === 'one' ? '🔂' : '🔁';
    els.repeatBtn.title = rep === 'one'
      ? 'Repeat: Current Track (Alt+R)'
      : rep === 'all'
        ? 'Repeat: All Queue (Alt+R)'
        : 'Repeat: Off (Alt+R)';

    els.speedBtn.textContent = `${(prefs.playbackRate || 1.0).toFixed(2).replace(/\.00$/, '.0')}x`;

    const isArtistSubdomain = location.origin !== 'https://bandcamp.com' && location.origin !== 'http://bandcamp.com';
    els.discogBtn.style.display = (isArtistSubdomain && !IS_DETACHED_POPUP) ? 'inline-flex' : 'none';
    if (!isLoadingDiscog) {
      els.discogBtn.textContent = state.isDiscography ? `💿 Discog (${state.tracks.length})` : '💿 Discog';
      els.discogBtn.classList.toggle('active', Boolean(state.isDiscography));
    }

    const isPlayingLocal = audio ? !audio.paused && !audio.ended : false;
    const isPlayingGlobal = isPlayingLocal || Boolean(state.isPlaying && state.ownerTabId !== TAB_ID);

    els.pulseDot.classList.toggle('paused', !isPlayingGlobal);
    const posTag = state.tracks.length > 1 ? ` · ${safeIndex + 1}/${state.tracks.length}` : '';
    const modeTag = `${isShuffled ? ' · SHUFFLE' : ''}${rep === 'one' ? ' · LOOP 1' : rep === 'all' ? ' · LOOP ALL' : ''}`;
    els.nowStatus.textContent = `${isPlayingGlobal ? 'NOW PLAYING' : 'PAUSED'}${posTag}${modeTag}`;

    els.trackLink.textContent = track.title || 'Bandcamp Track';
    els.trackLink.href = track.releaseUrl || '#';
    els.artistSub.textContent = `${track.artist || 'Bandcamp Artist'}${track.albumTitle && track.albumTitle !== track.title ? ` — ${track.albumTitle}` : ''}`;

    if (track.artUrl) {
      if (els.art.src !== track.artUrl) els.art.src = track.artUrl;
      els.art.style.visibility = 'visible';
    } else {
      els.art.style.visibility = 'hidden';
    }

    if (pendingAutoplayResume && !isPlayingLocal) {
      els.playBtn.textContent = '▶ Resume';
      els.playBtn.classList.add('needs-gesture');
    } else {
      els.playBtn.textContent = isPlayingGlobal ? '❚❚' : '▶';
      els.playBtn.classList.remove('needs-gesture');
    }

    els.prevBtn.disabled = rep !== 'all' && safeIndex <= 0 && (!audio || audio.currentTime <= 4);
    els.nextBtn.disabled = rep !== 'all' && safeIndex >= state.tracks.length - 1;

    const isRemoteOwner = Boolean(state.ownerTabId && state.ownerTabId !== TAB_ID);
    const dur = (!isRemoteOwner && audio && Number.isFinite(audio.duration) && audio.duration > 0)
      ? audio.duration
      : (track.duration || 0);
    const cur = (!isRemoteOwner && audio && audio.src) ? audio.currentTime : (state.currentTime || 0);

    els.seek.max = String(Math.max(dur, 1));
    els.seek.value = String(Math.min(cur, dur || 1));
    els.curTime.textContent = formatTime(cur);
    els.durTime.textContent = formatTime(dur);

    els.muteBtn.textContent = (prefs.muted || prefs.volume === 0) ? '🔇' : '🔊';
    els.vol.value = String(prefs.muted ? 0 : (prefs.volume ?? 0.85));

    const remainingSec = state.tracks
      .slice(safeIndex)
      .reduce((acc, t, offset) => acc + Math.max(0, (t.duration || 0) - (offset === 0 ? cur : 0)), 0);
    els.drawerStats.textContent = `${state.tracks.length} track${state.tracks.length === 1 ? '' : 's'} · ${formatTime(remainingSec)} left`;
    els.clearUpcomingBtn.disabled = safeIndex >= state.tracks.length - 1;

    const mixes = getSavedMixes();
    const mixNames = Object.keys(mixes);
    const prevSel = els.savedMixesSelect.value;
    els.savedMixesSelect.innerHTML = `<option value="">Saved Mixes (${mixNames.length})</option>`;
    mixNames.forEach((name) => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = `${name} (${mixes[name].tracks?.length || 0})`;
      if (name === prevSel) opt.selected = true;
      els.savedMixesSelect.appendChild(opt);
    });

    els.drawerList.innerHTML = '';
    let lastAlbumHeader = '';
    const distinctAlbums = new Set(state.tracks.map((t) => t.albumTitle));
    const distinctArtists = new Set(state.tracks.map((t) => t.artist));
    const showAlbumHeaders = !isShuffled && distinctAlbums.size > 1;
    const showArtistSub = isShuffled || distinctArtists.size > 1;

    state.tracks.forEach((t, idx) => {
      if (showAlbumHeaders && t.albumTitle && t.albumTitle !== lastAlbumHeader) {
        lastAlbumHeader = t.albumTitle;
        const hdr = document.createElement('div');
        hdr.className = 'q-album-hdr';
        hdr.textContent = `${t.albumTitle}${distinctArtists.size > 1 ? ` — ${t.artist}` : ''}`;
        els.drawerList.appendChild(hdr);
      }

      const row = document.createElement('div');
      row.className = `q-row${idx === safeIndex ? ' current' : ''}`;
      row.draggable = true;
      row.dataset.index = String(idx);

      row.innerHTML = `
        <div class="q-left">
          <span class="q-drag" title="Drag to reorder">⋮⋮</span>
          <span class="q-num">${idx + 1}</span>
          <div class="q-title-wrap">
            <span class="q-title">${escapeHtml(t.title)}</span>
            ${showArtistSub ? `<span class="q-sub">${escapeHtml(t.artist)}${t.albumTitle && t.albumTitle !== t.title ? ` — ${escapeHtml(t.albumTitle)}` : ''}</span>` : ''}
          </div>
        </div>
        <div class="q-right">
          <span class="q-dur">${formatTime(t.duration)}</span>
          <button type="button" class="q-act" data-action="up" title="Move up" ${idx === 0 ? 'disabled' : ''}>▲</button>
          <button type="button" class="q-act" data-action="down" title="Move down" ${idx === state.tracks.length - 1 ? 'disabled' : ''}>▼</button>
          <button type="button" class="q-act del" data-action="remove" title="Remove from queue">✕</button>
        </div>
      `;

      row.addEventListener('click', (e) => {
        const actionBtn = e.target instanceof Element ? e.target.closest('button[data-action]') : null;
        if (actionBtn) {
          e.stopPropagation();
          const act = actionBtn.dataset.action;
          if (act === 'up') moveQueueTrack(idx, idx - 1);
          else if (act === 'down') moveQueueTrack(idx, idx + 1);
          else if (act === 'remove') removeQueueTrack(idx);
          return;
        }
        loadTrack(idx, true, 0);
      });

      row.addEventListener('dragstart', (e) => {
        draggedTrackIndex = idx;
        row.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(idx));
        }
      });

      row.addEventListener('dragend', () => {
        draggedTrackIndex = null;
        row.classList.remove('dragging');
        els.drawerList.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      });

      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (draggedTrackIndex !== null && draggedTrackIndex !== idx) {
          row.classList.add('drag-over');
        }
      });

      row.addEventListener('dragleave', () => {
        row.classList.remove('drag-over');
      });

      row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('drag-over');
        if (draggedTrackIndex !== null && draggedTrackIndex !== idx) {
          moveQueueTrack(draggedTrackIndex, idx);
        }
      });

      els.drawerList.appendChild(row);
    });

    syncBrowserMediaSession(track, isPlayingLocal);
    syncPageTracklistHighlight();
    reportDesktopState();
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ---------------------------------------------------------------------------
  // 13. Single-Stream Audio Engine, Lookahead Prebuffer & Token Refresh
  // ---------------------------------------------------------------------------
  let __bcRemoteMirror = null;
  function isMirroringRemoteOwner() {
    return Boolean(
      window.__bcDesktopBridge?.sendRemoteCommand &&
      state &&
      state.ownerTabId &&
      state.ownerTabId !== TAB_ID &&
      !(audio && !audio.paused && !audio.ended)
    );
  }

  function togglePlayPause() {
    if (isMirroringRemoteOwner()) {
      window.__bcDesktopBridge.sendRemoteCommand('play-pause');
      return;
    }
    if (!state) return;
    if (!audio || !audio.src) {
      loadTrack(state.currentIndex || 0, true, state.currentTime || 0);
      return;
    }
    if (audio.paused) {
      pendingAutoplayResume = false;
      nativePlay.call(audio).catch(() => {});
    } else {
      audio.pause();
    }
  }

  function stopPlayback() {
    if (isMirroringRemoteOwner()) { window.__bcDesktopBridge.sendRemoteCommand('stop'); return; }
    if (!state) return;
    pendingAutoplayResume = false;
    state.isPlaying = false;
    state.currentTime = 0;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    saveState(true);
    syncUI();
  }

  function seekBySeconds(delta) {
    if (isMirroringRemoteOwner()) { window.__bcDesktopBridge.sendRemoteCommand({ type: 'seek-delta', delta }); return; }
    if (!audio || !audio.src) return;
    const dur = Number.isFinite(audio.duration) ? audio.duration : (state?.tracks?.[state.currentIndex]?.duration || 0);
    const nextTime = Math.max(0, Math.min(dur || Infinity, (audio.currentTime || 0) + delta));
    audio.currentTime = nextTime;
    if (ui) {
      ui.seek.value = String(nextTime);
      ui.curTime.textContent = formatTime(nextTime);
    }
    saveState(true);
  }

  function playPreviousTrack() {
    if (isMirroringRemoteOwner()) { window.__bcDesktopBridge.sendRemoteCommand('prev'); return; }
    if (!state) return;
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      return;
    }
    if (state.currentIndex > 0) {
      loadTrack(state.currentIndex - 1, true, 0);
    } else if (state.repeatMode === 'all' && state.tracks.length > 0) {
      loadTrack(state.tracks.length - 1, true, 0);
    }
  }

  function playNextTrack() {
    if (isMirroringRemoteOwner()) { window.__bcDesktopBridge.sendRemoteCommand('next'); return; }
    if (!state) return;
    if (state.currentIndex < state.tracks.length - 1) {
      loadTrack(state.currentIndex + 1, true, 0);
    } else if (state.repeatMode === 'all' && state.tracks.length > 0) {
      loadTrack(0, true, 0);
    }
  }

  function toggleMute() {
    prefs.muted = !prefs.muted;
    if (audio) audio.muted = prefs.muted;
    savePrefs();
    syncUI();
  }

  function ensureAudio() {
    if (audio) return audio;
    audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.volume = prefs.volume ?? 0.85;
    audio.muted = Boolean(prefs.muted);
    audio.playbackRate = prefs.playbackRate || 1.0;

    audio.addEventListener('play', () => {
      isHandingOff = false;
      pendingAutoplayResume = false;
      syncUI();
      saveState(true);
    });

    audio.addEventListener('pause', () => {
      syncUI();
      if (isHandingOff) {
        isHandingOff = false;
        return;
      }
      saveState(true);
    });

    audio.addEventListener('timeupdate', () => {
      if (!ui || !state) return;
      const track = state.tracks[state.currentIndex];
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (track?.duration || 0);
      ui.seek.max = String(Math.max(dur, 1));
      ui.seek.value = String(audio.currentTime);
      ui.curTime.textContent = formatTime(audio.currentTime);
      ui.durTime.textContent = formatTime(dur);

      sendBandcampPlayStatIfNeeded(track, audio.currentTime);

      if (dur > 0 && (audio.currentTime / dur >= 0.55 || dur - audio.currentTime <= 30)) {
        prebufferNextTrack();
      }

      saveState(false);
    });

    audio.addEventListener('ended', () => {
      if (!state) return;
      if (state.repeatMode === 'one') {
        loadTrack(state.currentIndex, true, 0);
      } else if (state.currentIndex < state.tracks.length - 1) {
        loadTrack(state.currentIndex + 1, true, 0);
      } else if (state.repeatMode === 'all' && state.tracks.length > 0) {
        loadTrack(0, true, 0);
      } else {
        state.isPlaying = false;
        state.currentTime = 0;
        saveState(true);
        syncUI();
      }
    });

    audio.addEventListener('error', () => {
      refreshExpiredTokensAndResume();
    });

    return audio;
  }

  function prebufferNextTrack() {
    if (!state || state.tracks.length === 0) return;
    let nextIdx = state.currentIndex + 1;
    if (nextIdx >= state.tracks.length) {
      if (state.repeatMode === 'all') nextIdx = 0;
      else return;
    }

    const nextTrack = state.tracks[nextIdx];
    if (!nextTrack?.streamUrl || nextTrack.streamUrl === prebufferedUrl) return;

    prebufferedUrl = nextTrack.streamUrl;
    if (!prebufferAudio) {
      prebufferAudio = document.createElement('audio');
      prebufferAudio.muted = true;
      prebufferAudio.volume = 0;
    }
    prebufferAudio.preload = 'auto';
    prebufferAudio.src = nextTrack.streamUrl;
  }

  function loadTrack(index, autoplay = true, startTime = 0) {
    if (!state || !state.tracks?.[index]) return;
    state.currentIndex = index;
    state.currentTime = startTime;
    state.isPlaying = autoplay;

    if (!autoplay) {
      syncUI();
      return;
    }

    const player = ensureAudio();
    const track = state.tracks[index];
    if (player.src !== track.streamUrl) {
      player.src = track.streamUrl;
    }
    player.playbackRate = prefs.playbackRate || 1.0;
    player.currentTime = startTime;
    syncUI();
    saveState(true);

    nativePlay.call(player).catch((err) => {
      if (err && err.name === 'NotAllowedError') {
        pendingAutoplayResume = true;
        syncUI();
        armOneClickResume();
      }
    });
  }

  function armOneClickResume() {
    const resumeHandler = (e) => {
      if (!e.isTrusted || !pendingAutoplayResume || !audio || !state) return;
      pendingAutoplayResume = false;
      nativePlay.call(audio).catch(() => {});
      document.removeEventListener('pointerdown', resumeHandler, true);
      document.removeEventListener('keydown', resumeHandler, true);
      window.removeEventListener('wheel', resumeHandler, true);
    };
    document.addEventListener('pointerdown', resumeHandler, true);
    document.addEventListener('keydown', resumeHandler, true);
    window.addEventListener('wheel', resumeHandler, { capture: true, passive: true });
  }

  function refreshExpiredTokensAndResume() {
    if (isRefreshingTokens || !state) return;
    const currentTrack = state.tracks[state.currentIndex];
    const targetUrl = currentTrack?.releaseUrl || currentTrack?.pageUrl;
    if (!targetUrl) return;

    isRefreshingTokens = true;
    const resumeAt = audio?.currentTime || state.currentTime || 0;
    const wasPlaying = state.isPlaying;

    GM_xmlhttpRequest({
      method: 'GET',
      url: targetUrl,
      onload: (res) => {
        isRefreshingTokens = false;
        try {
          const doc = new DOMParser().parseFromString(res.responseText, 'text/html');
          const freshRelease = extractPageReleaseData(doc, targetUrl);
          if (freshRelease && freshRelease.tracks.length > 0) {
            const byTrackNum = new Map(freshRelease.tracks.map((t) => [t.trackNum, t.streamUrl]));
            state.tracks.forEach((t) => {
              if (t.releaseUrl === targetUrl && byTrackNum.has(t.trackNum)) {
                t.streamUrl = byTrackNum.get(t.trackNum);
              }
            });
            loadTrack(state.currentIndex, wasPlaying, resumeAt);
          }
        } catch (err) {
          console.warn('[BC Persistent Player] Token refresh parse failed:', err);
        }
      },
      onerror: () => {
        isRefreshingTokens = false;
      }
    });
  }

  function handleGlobalKeydown(e) {
    if (!state || isTypingTarget(e.target)) return;
    if (!e.altKey || e.ctrlKey || e.metaKey) return;

    const key = e.key.toLowerCase();
    if (key === 'p') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.key === '[') {
      e.preventDefault();
      playPreviousTrack();
    } else if (e.key === ']') {
      e.preventDefault();
      playNextTrack();
    } else if (key === 'm') {
      e.preventDefault();
      toggleMute();
    } else if (key === 's') {
      e.preventDefault();
      toggleShuffle();
    } else if (key === 'r') {
      e.preventDefault();
      cycleRepeatMode();
    }
  }

  document.addEventListener('keydown', handleGlobalKeydown);

  // ---------------------------------------------------------------------------
  // 14. Same-Origin SPA Navigation + Theme Sync
  // ---------------------------------------------------------------------------
  function shouldInterceptLink(anchor, event) {
    if (IS_DETACHED_POPUP || (pipWindow && !pipWindow.closed)) return false;
    if (!anchor || !state || !audio || audio.paused) return false;
    if (event.defaultPrevented || event.button !== 0) return false;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    if (anchor.target && anchor.target !== '_self') return false;
    if (anchor.hasAttribute('download')) return false;

    const href = anchor.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:')) return false;

    let url;
    try {
      url = new URL(anchor.href, location.href);
    } catch (_) {
      return false;
    }

    if (url.origin !== location.origin) return false;
    if (url.pathname === location.pathname && url.search === location.search) return false;
    if (/^\/(cart|checkout|download|login|signup|logout)/i.test(url.pathname)) return false;

    return true;
  }

  async function navigateSpa(targetUrl, pushHistory = true) {
    try {
      const res = await fetch(targetUrl, { credentials: 'include' });
      if (!res.ok) {
        location.href = targetUrl;
        return;
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) {
        location.href = targetUrl;
        return;
      }

      const html = await res.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');

      withObserverPaused(() => {
        basePageTitle = doc.title;

        const existingCustomStyle = document.getElementById('custom-design-rules-style');
        const incomingCustomStyle = doc.getElementById('custom-design-rules-style');
        if (incomingCustomStyle) {
          if (existingCustomStyle) {
            existingCustomStyle.textContent = incomingCustomStyle.textContent;
          } else {
            document.head.appendChild(incomingCustomStyle.cloneNode(true));
          }
        } else if (existingCustomStyle) {
          existingCustomStyle.remove();
        }

        const existingHrefs = new Set(
          Array.from(document.head.querySelectorAll('link[rel="stylesheet"]')).map((l) => l.href)
        );
        doc.head.querySelectorAll('link[rel="stylesheet"]').forEach((linkEl) => {
          const resolvedHref = new URL(linkEl.getAttribute('href'), targetUrl).href;
          if (!existingHrefs.has(resolvedHref)) {
            const clone = document.createElement('link');
            clone.rel = 'stylesheet';
            clone.href = resolvedHref;
            document.head.appendChild(clone);
          }
        });

        const curCenter = document.getElementById('centerWrapper');
        const newCenter = doc.getElementById('centerWrapper');
        const curPgBd = document.getElementById('pgBd');
        const newPgBd = doc.getElementById('pgBd');

        if (curCenter && newCenter) {
          curCenter.replaceWith(newCenter);
        } else if (curPgBd && newPgBd) {
          curPgBd.replaceWith(newPgBd);
        } else {
          document.body.className = doc.body.className;
          document.body.innerHTML = doc.body.innerHTML;
          document.body.style.paddingBottom = prefs.collapsed ? '' : '84px';
        }
      });

      if (pushHistory) {
        history.pushState({ bcSpa: true, url: targetUrl }, '', targetUrl);
      }

      requestAnimationFrame(() => {
        injectPageActionButtons();
        applyPageTheme(true);
        syncUI();
      });

      const parsedUrl = new URL(targetUrl);
      if (parsedUrl.hash) {
        const targetEl = document.getElementById(parsedUrl.hash.slice(1));
        if (targetEl) targetEl.scrollIntoView();
      } else {
        window.scrollTo(0, 0);
      }
    } catch (_) {
      location.href = targetUrl;
    }
  }

  document.addEventListener('click', (e) => {
    const anchor = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!shouldInterceptLink(anchor, e)) return;
    e.preventDefault();
    navigateSpa(anchor.href, true);
  }, true);

  window.addEventListener('popstate', () => {
    if (state && audio && !audio.paused) {
      navigateSpa(location.href, false);
    }
  });

  window.addEventListener('pagehide', () => {
    saveState(true, true);
  });

  // ---------------------------------------------------------------------------
  // 15. Restore & Live-Sync Active Song + Update Badge Across Subdomains & Tabs
  // ---------------------------------------------------------------------------
  function restoreCrossSubdomainSession() {
    const saved = normalizeState(GM_getValue(STORAGE_KEY, null));
    if (!saved) return;
    if (Date.now() - (saved.updatedAt || 0) > STALE_STATE_MS) {
      GM_deleteValue(STORAGE_KEY);
      return;
    }

    const anotherTabActivelyPlaying =
      !IS_DETACHED_POPUP &&
      saved.ownerTabId !== TAB_ID &&
      saved.isPlaying &&
      !saved.handingOff &&
      Date.now() - (saved.updatedAt || 0) < 5000;

    state = {
      ...saved,
      ownerTabId: anotherTabActivelyPlaying ? saved.ownerTabId : TAB_ID,
      handingOff: false
    };

    const shouldPlay = Boolean(saved.isPlaying) && !anotherTabActivelyPlaying;
    loadTrack(state.currentIndex, shouldPlay, state.currentTime);
  }

  GM_addValueChangeListener(STORAGE_KEY, (_key, _oldVal, newVal, remote) => {
    if (!remote) return;
    const normalized = normalizeState(newVal);
    if (!normalized) {
      state = null;
      if (audio) audio.pause();
      document.title = basePageTitle;
      unmountUI();
      return;
    }

    if (normalized.ownerTabId !== TAB_ID && normalized.isPlaying && audio && !audio.paused) {
      isHandingOff = true;
      audio.pause();
    }

    if (!IS_DETACHED_POPUP && normalized.handingOff && normalized.isPlaying && normalized.ownerTabId !== TAB_ID) {
      state = { ...normalized, ownerTabId: TAB_ID, handingOff: false };
      loadTrack(state.currentIndex, true, state.currentTime);
      return;
    }

    state = normalized;
    syncUI();
  });

  GM_addValueChangeListener(UPDATE_META_KEY, (_key, _oldVal, newVal, remote) => {
    if (!remote || !newVal || typeof newVal !== 'object') return;
    updateMeta = Object.assign(updateMeta, newVal);
    if (ui) syncUI();
  });

  function reportDesktopState() {
    if (!window.__bcDesktopBridge?.reportState) return;
    const track = state?.tracks?.[state.currentIndex];
    const isPlayingLocal = Boolean(audio && !audio.paused && !audio.ended);
    window.__bcDesktopBridge.reportState({
      hasTrack: Boolean(track),
      isPlaying: isPlayingLocal,
      isOwner: Boolean(state && state.ownerTabId === TAB_ID),
      muted: Boolean(prefs.muted || prefs.volume === 0),
      title: track?.title || '',
      artist: track?.artist || ''
    });
    if (window.__bcDesktopBridge?.sendMirror && isPlayingLocal && track) {
      window.__bcDesktopBridge.sendMirror({
        ownerId: TAB_ID,
        isOwner: true,
        hasTrack: true,
        isPlaying: true,
        currentTime: audio.currentTime || 0,
        duration: (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (track.duration || 0),
        currentIndex: state?.currentIndex || 0,
        trackCount: state?.tracks?.length || 1,
        id: track.id || '',
        title: track.title || '',
        artist: track.artist || '',
        albumTitle: track.albumTitle || '',
        artUrl: track.artUrl || '',
        releaseUrl: track.releaseUrl || ''
      });
    }
  }

  function applyRemoteMirrorPayload(m) {
    if (!m || typeof m !== 'object' || !m.hasTrack) return;
    if (audio && !audio.paused && !audio.ended) return;
    __bcRemoteMirror = m;
    const mirrorTrack = {
      id: m.id || `mirror:${m.title || 'track'}`,
      title: m.title || 'Studio Deck',
      artist: m.artist || '',
      albumTitle: m.albumTitle || '',
      artUrl: m.artUrl || '',
      releaseUrl: m.releaseUrl || '#',
      duration: Number(m.duration) || 0,
      streamUrl: ''
    };
    if (!state || !Array.isArray(state.tracks) || !state.tracks.length) {
      state = {
        tracks: [mirrorTrack],
        currentIndex: 0,
        currentTime: Number(m.currentTime) || 0,
        isPlaying: Boolean(m.isPlaying),
        isShuffled: false,
        repeatMode: 'off',
        isDiscography: false,
        ownerTabId: m.ownerId || 'desktop-deck',
        handingOff: false,
        updatedAt: Date.now()
      };
    } else {
      state.ownerTabId = m.ownerId || 'desktop-deck';
      state.isPlaying = Boolean(m.isPlaying);
      state.currentTime = Number(m.currentTime) || 0;
      const idx = (typeof m.currentIndex === 'number' && m.currentIndex >= 0 && m.currentIndex < state.tracks.length)
        ? m.currentIndex
        : state.currentIndex;
      const cur = state.tracks[idx];
      if (!cur || (m.title && cur.title !== m.title)) {
        state.tracks[idx] = { ...(cur || {}), ...mirrorTrack };
      } else if (m.duration && !cur.duration) {
        cur.duration = Number(m.duration) || 0;
      }
      state.currentIndex = idx;
    }
    try {
      if (!ui && typeof ensureUI === 'function') ensureUI();
      else if (!ui && typeof mountUI === 'function') mountUI();
    } catch {}
    if (typeof syncUI === 'function') syncUI();
  }

  if (window.__bcDesktopBridge?.onMirror) {
    window.__bcDesktopBridge.onMirror(applyRemoteMirrorPayload);
    if (window.__bcDesktopBridge.getMirror) {
      window.__bcDesktopBridge.getMirror().then((m) => {
        if (m && m.isPlaying) applyRemoteMirrorPayload(m);
      }).catch(() => {});
    }
  }
  setInterval(() => {
    if (audio && !audio.paused && !audio.ended) reportDesktopState();
  }, 1000);

  if (window.__bcDesktopBridge?.onCommand) {
    window.__bcDesktopBridge.onCommand((cmd) => {
      if (cmd && typeof cmd === 'object') {
        if (cmd.type === 'seek-delta' && typeof cmd.delta === 'number') seekBySeconds(cmd.delta);
        else if (cmd.type === 'seek-to' && typeof cmd.time === 'number' && audio && audio.src) {
          audio.currentTime = Math.max(0, cmd.time);
          saveState(true);
          syncUI();
        }
        return;
      }
      if (cmd === 'pause-yield') {
        try {
          if (typeof audio !== 'undefined' && audio && !audio.paused) audio.pause();
          document.querySelectorAll('audio').forEach((a) => { if (!a.paused) a.pause(); });
        } catch {}
        return;
      }
      if (!state) return;
      if (cmd === 'play-pause') togglePlayPause();
      else if (cmd === 'prev') playPreviousTrack();
      else if (cmd === 'next') playNextTrack();
      else if (cmd === 'mute') toggleMute();
      else if (cmd === 'stop') stopPlayback();
      else if (cmd === 'toggle-detach') toggleDetachPlayer();
    });
  }

  initDetachedPopupShell();
  injectPageActionButtons();
  startThemeObserver();
  restoreCrossSubdomainSession();
  scheduleUpdateCheck();
})();
