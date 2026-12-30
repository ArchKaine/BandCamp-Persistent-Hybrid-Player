(() => {
  'use strict';

  const bridge = window.deckBridge;
  if (!bridge) return;

  const STORAGE_KEY = 'bc_persistent_player_state';
  const PREFS_KEY = 'bc_persistent_player_prefs';
  const MIXES_KEY = 'bc_persistent_saved_mixes';
  const EQ_KEY = 'bc_desktop_eq_state';
  const DECK_OWNER_ID = 'desktop-deck';
  const DEFAULT_ACCENT = '#1da0c3';

  const EQ_BANDS = [
    { freq: 60, label: '60' },
    { freq: 170, label: '170' },
    { freq: 310, label: '310' },
    { freq: 600, label: '600' },
    { freq: 1000, label: '1k' },
    { freq: 3000, label: '3k' },
    { freq: 6000, label: '6k' },
    { freq: 12000, label: '12k' },
    { freq: 14000, label: '14k' },
    { freq: 16000, label: '16k' }
  ];

  const BUILTIN_EQ_PRESETS = {
    Flat:                    { preamp: 0,    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    // Genre & Winamp Classics
    Rock:                    { preamp: -2,   bands: [4.5, 3, -1.5, -2.5, -1, 1.5, 3.5, 4.5, 4.5, 4] },
    'Classic Rock':          { preamp: -1.5, bands: [3.5, 2.5, 1, 0, -0.5, 1, 2.5, 3, 2.5, 2] },
    'Metal / Sludge':        { preamp: -2,   bands: [4, 2.5, 0, -2, -1.5, 1.5, 3, 2.5, 1.5, 1] },
    'Death / Black Metal':   { preamp: -2.5, bands: [3.5, 2, 1.5, -1, 0.5, 2.5, 3.5, 2, 1, 0.5] },
    'Punk / Hardcore':       { preamp: -2,   bands: [3, 2.5, 1.5, 0.5, 1, 2.5, 3.5, 2.5, 1.5, 1] },
    Pop:                     { preamp: -1.5, bands: [-1, 2, 3.5, 3.5, 2, -0.5, -1, -1, 1, 1.5] },
    Classical:               { preamp: -1,   bands: [0, 0, 0, 0, 0, 0, -1.5, -2, -2, -3] },
    Jazz:                    { preamp: -1.5, bands: [2.5, 2, 1, 1.5, -1, -1, 0, 1.5, 2.5, 3] },
    Blues:                   { preamp: -1.5, bands: [2, 2.5, 1.5, 0, -1, 0.5, 2, 2.5, 2, 1.5] },
    'Acoustic / Folk':       { preamp: -1,   bands: [2, 1.5, 0.5, 0.5, 1.5, 2, 2.5, 3, 2.5, 1.5] },
    'Reggae / Dub':          { preamp: -2.5, bands: [5, 4, 1.5, -1.5, 0, 2, 3, 2, 1, 0] },
    'Hip-Hop / Rap':         { preamp: -2.5, bands: [5, 4, 1.5, 0, -1.5, -1, 1.5, 2.5, 3, 2] },
    Electronic:              { preamp: -2,   bands: [4.5, 3.5, 1, -1, -1.5, 0.5, 2, 3.5, 3, 2.5] },
    'Techno / Club':         { preamp: -2.5, bands: [5, 4, 1.5, -1.5, -2, 0, 2.5, 4, 4, 3.5] },
    'Ambient / Drone':       { preamp: -1,   bands: [2.5, 2, 1, 0, -0.5, 0, 1, 2, 2.5, 2] },
    'Synthwave':             { preamp: -2,   bands: [4, 3, 0.5, -1, 0, 1.5, 3, 3.5, 3, 2] },
    'Post-Rock / Shoegaze':  { preamp: -1.5, bands: [2.5, 2, 1, 0.5, 0, 1, 2, 2.5, 2.5, 2] },
    'Industrial / Noise':    { preamp: -2,   bands: [4, 3, 1, -1, 1, 2.5, 3.5, 2.5, 1.5, 1] },
    'Lo-Fi / Chill':         { preamp: -1,   bands: [3, 2.5, 1.5, 0.5, -0.5, -1.5, -2.5, -3.5, -4, -4.5] },
    'Funk / Soul':           { preamp: -2,   bands: [3.5, 3, 1, -1, 0.5, 2, 3, 2.5, 2, 1.5] },
    'R&B':                   { preamp: -2,   bands: [4.5, 3.5, 1.5, -0.5, -1, 0.5, 2, 2.5, 2, 1.5] },
    // Audiophile, Hardware & Utility Curves
    'Warm Bass':             { preamp: -1.5, bands: [4.5, 3.5, 1.5, 0, -0.5, 0, 1, 1.5, 1, 0.5] },
    'Full Bass':             { preamp: -3,   bands: [6, 5.5, 4, 2, 0.5, -1, -2, -2.5, -2.5, -2.5] },
    'Full Treble':           { preamp: -2.5, bands: [-3, -3, -2, -1, 1, 3, 5, 6, 6, 6] },
    'Full Bass & Treble':    { preamp: -2.5, bands: [4.5, 3.5, 0, -3, -2, 0.5, 3.5, 5, 5.5, 5.5] },
    'V-Shape (Smiley)':      { preamp: -2,   bands: [4, 2.5, 0.5, -1.5, -2, -1, 1, 2.5, 3.5, 4] },
    'Vocal Clarity':         { preamp: -1,   bands: [-2, -1, 0, 1.5, 3.5, 3, 1.5, 0.5, 0, -0.5] },
    'Podcast / Speech':      { preamp: -1,   bands: [-4, -2.5, 0, 2, 3.5, 3.5, 2, 0, -1.5, -2.5] },
    'Late Night':            { preamp: -1,   bands: [3, 2, 0.5, 0, -1, -1, -2, -2.5, -3, -3.5] },
    'Treble Air':            { preamp: -1.5, bands: [0, 0, 0, 0, 0.5, 1, 2, 3, 3.5, 4] },
    'Headphones (Harman)':   { preamp: -1.5, bands: [3, 2, 0.5, -0.5, 0, 1.5, 2, 1, 0.5, 0] },
    'Small Speakers':        { preamp: -1.5, bands: [-2, 1.5, 3, 2.5, 1.5, 1, 1.5, 2, 1.5, 1] },
    'Laptop Speakers':       { preamp: -2,   bands: [-4, -1, 2.5, 3, 2, 1.5, 2, 2.5, 1.5, 0] },
    'Loudness Contour':      { preamp: -2,   bands: [4, 2.5, 1, 0, -0.5, -0.5, 0.5, 2, 3, 3.5] },
    'Live / Hall':           { preamp: -1.5, bands: [-1.5, 0, 1.5, 2.5, 2.5, 2.5, 1.5, 1, 1, 0.5] }
  };

  const AUTO_EQ_GENRE_RULES = [
    { re: /death|black\s*metal|grind|thrash|brutal/i, preset: 'Death / Black Metal' },
    { re: /metal|sludge|doom|stoner|djent|prog\s*metal/i, preset: 'Metal / Sludge' },
    { re: /punk|hardcore|crust|emo|ska/i, preset: 'Punk / Hardcore' },
    { re: /post-?rock|shoegaze|dream\s*pop/i, preset: 'Post-Rock / Shoegaze' },
    { re: /classic\s*rock|70s|80s\s*rock|southern\s*rock/i, preset: 'Classic Rock' },
    { re: /rock|grunge|alt|indie|garage|psychedelic/i, preset: 'Rock' },
    { re: /industrial|noise|ebm|power\s*electronics/i, preset: 'Industrial / Noise' },
    { re: /synthwave|retrowave|vaporwave|outrun|darksynth/i, preset: 'Synthwave' },
    { re: /techno|house|trance|club|rave|dnb|drum\s*&?\s*bass|jungle|hardstyle/i, preset: 'Techno / Club' },
    { re: /ambient|drone|new\s*age|soundscape|minimal|dark\s*ambient/i, preset: 'Ambient / Drone' },
    { re: /lo-?fi|chillhop|chillout|downtempo|trip-?hop/i, preset: 'Lo-Fi / Chill' },
    { re: /electronic|edm|electro|idm|breakbeat|dubstep|synth/i, preset: 'Electronic' },
    { re: /reggae|dub|dancehall/i, preset: 'Reggae / Dub' },
    { re: /hip-?hop|rap|trap|boom\s*bap/i, preset: 'Hip-Hop / Rap' },
    { re: /r&b|rnb|neo-?soul/i, preset: 'R&B' },
    { re: /funk|soul|motown|disco/i, preset: 'Funk / Soul' },
    { re: /jazz|bebop|fusion|swing|bossa/i, preset: 'Jazz' },
    { re: /blues/i, preset: 'Blues' },
    { re: /classical|orchestra|symphon|chamber|opera|baroque|piano|cello|violin/i, preset: 'Classical' },
    { re: /acoustic|folk|country|bluegrass|singer-?songwriter|americana/i, preset: 'Acoustic / Folk' },
    { re: /podcast|spoken|audiobook|comedy|talk|interview/i, preset: 'Podcast / Speech' },
    { re: /pop|k-?pop|j-?pop|electropop/i, preset: 'Pop' }
  ];

  const VIZ_MODES = ['spectrum', 'mirror', 'scope', 'off'];
  const SPEEDS = [0.75, 1.0, 1.25, 1.5];

  // Runtime state
  let mySenderId = -1;
  let state = null;
  let prefs = { volume: 0.85, muted: false, playbackRate: 1.0 };
  let eqState = {
    enabled: true,
    limiter: true,
    autoEq: false,
    preset: 'Flat',
    preamp: 0,
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    tilt: 0,
    scale: 100,
    autoGain: false,
    contourMode: 'off',
    rta: true,
    glueMode: 'off',
    glueAmount: 25,
    activeSlot: 'A',
    slots: { A: null, B: null },
    customPresets: {},
    albumPins: {}
  };
  let deckPrefs = {
    shaded: false,
    alwaysOnTop: false,
    eqOpen: false,
    gapless: true,
    crossfadeSec: 0,
    crossfadeBpmSync: false,
    queueOpen: true,
    vizMode: 'spectrum',
    peakHold: true,
    adaptiveAccent: true,
    themeMode: 'sync-browser',
    themePreset: 'studio-matte',
    themeLocked: false,
    exclusiveAudioSync: true,
    libraryOpen: false,
    libraryHeight: 320,
    libraryView: 'all',
    libraryArtist: '__ALL__',
    libraryAlbum: '__ALL__',
    librarySearch: '',
    rememberLibrarySelection: true,
    audioSinkId: '',
    replayGainMode: 'off',
    replayGainPreamp: 0,
    replayGainUntaggedPreamp: 0,
    replayGainPreventClip: true,
    autoDjBatchSize: 3,
    autoDjSeedAnchor: 0.75,
    autoDjDiversity: 0.6,
    autoDjVariety: 0.45,
    autoDjNeighborWeight: 0.5,
    autoDjArtistCooldown: 6,
    autoDjEraMatch: true,
    autoDjLoudnessMatch: true,
    autoDjTempoMatch: 0.35,
    autoDjHarmonicMatch: 0.35,
    autoDjTrackCooldownHours: 24,
    cleanExemptArtists: [],
    performanceProfile: 'auto',
    lowSpecMode: 'auto',
    autoAnalyzeOnPlay: true,
    autoAnalyzeOnLoad: false,
    autoAnalyzeDR: true,
    autoAnalyzeBpmKey: true,
    autoAnalyzeSpectrum: true,
    autoAnalyzeDelaySec: 5,
    autoDjSessionLearning: true,
    circadianDjEnabled: true,
    circadianDjStrength: 0.35,
    forgottenMinPlays: 3,
    forgottenMinDays: 60,
    hygieneCheckGenre: true,
    hygieneCheckRg: true,
    hygieneCheckDupArtists: true,
    analysisOpen: false,
    analysisPeakHold: true,
    analysisSmoothing: 0.72,
    videoOpen: false,
    videoAutoPauseViz: true,
    webVideoQuality: 'auto',
    sponsorBlockEnabled: true,
    sponsorBlockCategories: ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'music_offtopic'],
    adBlockEnabled: true,
    videoAudioDelayMs: 0,
    contextDspAutoSwitch: false,
    contextMusicEqPreset: '',
    contextVideoEqPreset: 'Podcast / Speech',
    contextVideoBypassCrossfeed: true,
    contextVideoDisableGlue: true
  };
  let activeMediaDspContext = 'music';
  let savedMusicDspSnapshot = null;
  let desktopSettings = {
    openDeckOnStart: true,
    browserStartMode: 'minimized',
    preventSuspend: true,
    notifyOnTrackChange: true,
    globalShortcutsEnabled: true,
    disableHardwareAcceleration: false
  };
  let gpuStatus = {
    hardwareAccelerated: true,
    softwareRendering: false,
    summary: 'Checking GPU…',
    reason: '',
    disableHardwareAcceleration: false,
    forcedCliLowSpec: false
  };
  let lowSpecActive = false;

  function getCanvasDpr(maxNormal = 2) {
    return lowSpecActive ? 1 : Math.min(window.devicePixelRatio || 1, maxNormal);
  }

  function schedulePerfFrame(fn, kind = 'viz') {
    if (!lowSpecActive) {
      return { type: 'raf', id: requestAnimationFrame(fn), tid: 0 };
    }
    const delay = kind === 'analysis' ? 125 : 100;
    const handle = { type: 'timeout', id: 0, tid: 0 };
    handle.tid = setTimeout(() => {
      handle.tid = 0;
      handle.type = 'raf';
      handle.id = requestAnimationFrame(fn);
    }, delay);
    return handle;
  }

  function cancelPerfFrame(handle) {
    if (!handle) return;
    if (typeof handle === 'number') {
      cancelAnimationFrame(handle);
      return;
    }
    if (handle.tid) {
      clearTimeout(handle.tid);
      handle.tid = 0;
    }
    if (handle.id) {
      cancelAnimationFrame(handle.id);
      handle.id = 0;
    }
  }

  function applyLowSpecMode() {
    const mode = ['auto', 'on', 'off'].includes(deckPrefs.lowSpecMode) ? deckPrefs.lowSpecMode : 'auto';
    const nextActive = mode === 'on'
      ? true
      : mode === 'off'
        ? false
        : Boolean(gpuStatus.softwareRendering || gpuStatus.forcedCliLowSpec || deckPrefs.performanceProfile === 'low');
    const changed = nextActive !== lowSpecActive;
    lowSpecActive = nextActive;

    document.body?.classList.toggle('low-spec', lowSpecActive);
    document.documentElement?.classList.toggle('low-spec', lowSpecActive);

    const ecoBtn = $('tb-eco-btn');
    if (ecoBtn) {
      ecoBtn.classList.toggle('active', lowSpecActive);
      ecoBtn.setAttribute('aria-pressed', lowSpecActive ? 'true' : 'false');
      const autoNote = mode === 'auto'
        ? (gpuStatus.softwareRendering ? 'Auto — Software/No GPU' : (gpuStatus.forcedCliLowSpec ? 'Auto — CLI --low-spec' : 'Auto'))
        : mode.toUpperCase();
      ecoBtn.title = lowSpecActive
        ? `Low-Performance Mode: ON (${autoNote}) · ${gpuStatus.summary || 'Software'} — Click to switch to Full Graphics`
        : `Low-Performance Mode: OFF (${autoNote}) · ${gpuStatus.summary || 'Hardware GPU'} — Click to reduce CPU/GPU load`;
    }

    if (typeof analyser !== 'undefined' && analyser) {
      const targetFft = lowSpecActive ? 512 : 2048;
      if (analyser.fftSize !== targetFft) {
        try {
          analyser.fftSize = targetFft;
          freqData = new Uint8Array(analyser.frequencyBinCount);
          timeData = new Uint8Array(analyser.fftSize);
          if (typeof vizBarLen !== 'undefined') vizBarLen = 0;
        } catch {}
      }
    }

    if (lowSpecActive) {
      if (typeof eqRtaRaf !== 'undefined' && eqRtaRaf) {
        cancelAnimationFrame(eqRtaRaf);
        eqRtaRaf = 0;
        eqRtaPrevAt = 0;
      }
      if (typeof eqRtaSmooth !== 'undefined' && eqRtaSmooth) eqRtaSmooth.fill(0);
      if (typeof eqRtaPeaks !== 'undefined' && eqRtaPeaks) eqRtaPeaks.fill(0);
    }

    if (changed) {
      if (typeof drawEqCurve === 'function') drawEqCurve(false);
      if (!lowSpecActive && typeof ensureEqRtaLoop === 'function') ensureEqRtaLoop();
      if (typeof rafId !== 'undefined' && rafId) {
        cancelPerfFrame(rafId);
        rafId = null;
      }
      if (typeof kickVisualizer === 'function') kickVisualizer();
      if (typeof window.__syncAnalysisLoop === 'function') window.__syncAnalysisLoop();
    }

    window.dispatchEvent(new CustomEvent('omnideck:perf-mode-changed', {
      detail: {
        lowSpec: lowSpecActive,
        mode,
        gpuStatus: { ...gpuStatus }
      }
    }));
  }

  window.OmniDeckPerf = {
    isLowSpec: () => lowSpecActive,
    isVideoPlaying: () => (typeof isActiveVideoPlaying === 'function' ? isActiveVideoPlaying() : false),
    shouldPauseVizForVideo: () => (typeof shouldPauseVizForVideo === 'function' ? shouldPauseVizForVideo() : false),
    getMode: () => (['auto', 'on', 'off'].includes(deckPrefs.lowSpecMode) ? deckPrefs.lowSpecMode : 'auto'),
    getGpuStatus: () => ({ ...gpuStatus }),
    getCanvasDpr,
    getMinFrameMs: (kind = 'viz') => {
      if (!lowSpecActive) return 0;
      if (kind === 'analysis') return 125;
      if (kind === 'webgl') return 66;
      return 100;
    },
    setMode(mode) {
      if (!['auto', 'on', 'off'].includes(mode)) return false;
      deckPrefs.lowSpecMode = mode;
      bridge?.saveDeckPrefs?.({ lowSpecMode: mode });
      applyLowSpecMode();
      window.dispatchEvent(new CustomEvent('omnideck:perf-profile-changed', {
        detail: deckPrefs.performanceProfile || 'auto'
      }));
      return true;
    },
    toggle() {
      const next = lowSpecActive ? 'off' : 'on';
      this.setMode(next);
      if (typeof showToast === 'function') {
        showToast(next === 'on'
          ? 'Low-Performance Mode: ON (Reduced CPU/GPU load)'
          : 'Low-Performance Mode: OFF (Full Graphics)');
      }
      return lowSpecActive;
    }
  };
  let projectmStatus = {
    running: false,
    binary: '',
    presetDir: '',
    hasQpwgraph: false
  };
  let savedMixes = {};
  let deckOwnsPlayback = false;
  let isRefreshingTokens = false;
  let lastPersistAt = 0;
  let filterQuery = '';
  let draggedIndex = null;
  let jumpSelectedIdx = 0;
  let jumpMatches = [];
  let toastTimer = null;
  let dragEnterDepth = 0;
  const pingedTrackIds = new Set();
  const streamRefreshTried = new Set();
  let currentLoadedUrl = '';
  let pendingSeekHandler = null;
  let pendingSeekAudio = null;

  // Dual-Deck Media Elements (<video> plays both audio & video natively through the same Web Audio DSP chain)
  const deckA = document.createElement('video');
  const deckB = document.createElement('video');
  for (const el of [deckA, deckB]) {
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    el.playsInline = true;
    el.className = 'deck-video-el';
  }
  let audio = deckA;
  let standbyAudio = deckB;
  let prebufferedUrl = '';

  function onActiveAudio(event, handler) {
    const wrapped = (e) => {
      if (e.currentTarget !== audio) return;
      handler(e);
    };
    deckA.addEventListener(event, wrapped);
    deckB.addEventListener(event, wrapped);
    return () => {
      deckA.removeEventListener(event, wrapped);
      deckB.removeEventListener(event, wrapped);
    };
  }

  // Video Stage, ffmpeg Fallback Transcode, Subtitles & Theater Reparenting
  const videoUtils = window.OmniDeckVideoUtils || {};
  const deckTranscodeMap = new WeakMap();
  const videoTranscodeTried = new Set();
  let videoFitMode = 'contain';
  let theaterModeOpen = false;
  let activeSubRawVtt = '';
  let activeSubLabel = '';
  let subtitlesEnabled = true;
  let activeSubBlobUrl = '';
  let activeSubTrackKey = '';
  let lastVideoStateKey = '';
  let isScrubbingTranscode = false;

  function isWebVideoTrack(t) {
    if (!t) return false;
    return Boolean(t.isWebVideo || /^bc-local:\/\/web-stream\//i.test(String(t.streamUrl || '')));
  }

  function buildWebStreamUrl(track, opts = {}) {
    const webId = track?.webId || extractLocalTrackId(track?.streamUrl) || '';
    if (!webId) return track?.streamUrl || '';
    const q = opts.quality || track?.webQuality || deckPrefs.webVideoQuality || 'auto';
    const low = lowSpecActive ? '1' : '0';
    const startSec = Math.max(0, Number(opts.startSec) || 0);
    const lang = opts.lang || track?.webAudioLang || '';
    const webUrl = track?.webUrl || track?.pageUrl || track?.releaseUrl || '';
    let url = `bc-local://web-stream/${encodeURIComponent(webId)}?q=${encodeURIComponent(q)}&low=${low}`;
    if (lang && lang !== 'auto') url += `&lang=${encodeURIComponent(lang)}`;
    if (startSec > 0.05) url += `&t=${startSec.toFixed(2)}`;
    if (webUrl) url += `&u=${encodeURIComponent(webUrl)}`;
    return url;
  }

  function isTrackVideoCandidate(t) {
    if (!t) return false;
    if (t.isVideo || t.mediaType === 'video') return true;
    if (isWebVideoTrack(t)) return (t.webQuality || 'auto') !== 'audio';
    const fp = t.localPath || t.filePath || t.path || '';
    return Boolean(fp && typeof videoUtils.isVideoPath === 'function' && videoUtils.isVideoPath(fp));
  }

  function getDeckTranscode(el = audio) {
    return (el && deckTranscodeMap.get(el)) || null;
  }

  function clearDeckTranscode(el) {
    if (el) deckTranscodeMap.delete(el);
  }

  function extractLocalTrackId(url) {
    const s = String(url || '');
    const m = /^bc-local:\/\/(?:track|video-transcode|web-stream)\/([^/?#]+)/i.exec(s);
    return m ? decodeURIComponent(m[1]) : '';
  }

  function isActiveVideoElement() {
    if (!audio) return false;
    if (audio.videoWidth > 0) return true;
    const tc = getDeckTranscode(audio);
    if (tc && tc.active && tc.quality !== 'audio') return true;
    const track = state?.tracks?.[state.currentIndex];
    return Boolean(audio.src && isTrackVideoCandidate(track) && audio.readyState >= 1 && !audio.error);
  }

  function isActiveVideoPlaying() {
    return Boolean(isActiveVideoElement() && audio && !audio.paused && !audio.ended);
  }

  function shouldPauseVizForVideo() {
    return Boolean(deckPrefs.videoAutoPauseViz !== false && isActiveVideoPlaying());
  }

  function mountVideoDecks() {
    const inner = $('video-stage-inner');
    if (!inner) return;
    const osd = $('video-osd');
    if (deckA.parentElement !== inner) {
      if (osd && osd.parentElement === inner) inner.insertBefore(deckA, osd);
      else inner.appendChild(deckA);
    }
    if (deckB.parentElement !== inner) {
      if (osd && osd.parentElement === inner) inner.insertBefore(deckB, osd);
      else inner.appendChild(deckB);
    }
  }

  function syncTheaterVideoMount() {
    const inner = $('video-stage-inner');
    const panelSlot = $('video-stage-slot');
    const thSlot = $('th-video-slot');
    const thOverlay = $('theater-overlay');
    if (!inner || !panelSlot) return;

    const showInTheater = Boolean(theaterModeOpen && isActiveVideoElement() && thSlot);
    if (showInTheater) {
      if (inner.parentElement !== thSlot) thSlot.appendChild(inner);
      thSlot.hidden = false;
      if (thOverlay) thOverlay.classList.add('video-mode');
    } else {
      if (inner.parentElement !== panelSlot) {
        panelSlot.insertBefore(inner, panelSlot.firstChild);
      }
      if (thSlot) thSlot.hidden = true;
      if (thOverlay) thOverlay.classList.remove('video-mode');
    }
  }

  function openVideoStageIfNeeded() {
    if (theaterModeOpen) return;
    const panel = $('video-panel');
    if (!panel) return;
    const inBsp = document.body.classList.contains('ws-bsp-active');
    if (inBsp) {
      const mounted = Boolean(panel.closest('.ws-leaf-body'));
      if (!mounted) {
        if (window.OmniDeckPanels?.openPanel) {
          window.OmniDeckPanels.openPanel('video');
        } else {
          $('video-toggle-btn')?.click();
        }
      }
    } else if (!deckPrefs.videoOpen) {
      deckPrefs.videoOpen = true;
      bridge?.saveDeckPrefs?.({ videoOpen: true });
      renderPanelsAndChrome();
    }
  }

  function syncVideoStageUi() {
    mountVideoDecks();
    const hasVideo = isActiveVideoElement();
    const playing = isActiveVideoPlaying();
    const tc = getDeckTranscode(audio);
    const curTrack = state?.tracks?.[state.currentIndex] || null;
    const isWeb = isWebVideoTrack(curTrack);
    const pauseViz = shouldPauseVizForVideo();

    deckA.classList.toggle('active-video', audio === deckA && hasVideo);
    deckB.classList.toggle('active-video', audio === deckB && hasVideo);

    const emptyEl = $('video-empty');
    if (emptyEl) emptyEl.hidden = hasVideo;

    const metaBadge = $('video-meta-badge');
    if (metaBadge) {
      if (audio && audio.videoWidth > 0 && audio.videoHeight > 0) {
        metaBadge.textContent = `${audio.videoWidth}×${audio.videoHeight}`;
      } else if (hasVideo) {
        metaBadge.textContent = isWeb ? 'WEB VIDEO' : (tc?.active ? 'STREAMING' : 'VIDEO');
      } else if (isWeb && (curTrack?.webQuality === 'audio' || deckPrefs.webVideoQuality === 'audio')) {
        metaBadge.textContent = 'WEB AUDIO';
      } else {
        metaBadge.textContent = 'IDLE';
      }
    }

    const tcBadge = $('video-transcode-badge');
    if (tcBadge) {
      const showTc = Boolean((tc && tc.active) || isWeb);
      tcBadge.hidden = !showTc;
      if (showTc) {
        tcBadge.textContent = isWeb ? `WEB · ${(curTrack?.webQuality || deckPrefs.webVideoQuality || 'auto').toUpperCase()}` : 'FFMPEG STREAM';
      }
    }

    const qSel = $('video-quality-select');
    if (qSel && deckPrefs.webVideoQuality && qSel.value !== deckPrefs.webVideoQuality) {
      qSel.value = deckPrefs.webVideoQuality;
    }

    const hasSub = Boolean(activeSubRawVtt);
    const subBadge = $('video-sub-badge');
    if (subBadge) {
      subBadge.hidden = !(hasSub && subtitlesEnabled);
      if (hasSub) subBadge.textContent = activeSubLabel || 'CC';
    }

    const ccBtn = $('video-cc-btn');
    if (ccBtn) {
      ccBtn.disabled = !hasSub;
      ccBtn.classList.toggle('active', hasSub && subtitlesEnabled);
      ccBtn.title = hasSub
        ? `Toggle subtitles (${activeSubLabel || 'Loaded'})`
        : 'No subtitles loaded — click + Sub to load .srt / .vtt';
    }

    const thCcBtn = $('th-cc-btn');
    if (thCcBtn) {
      thCcBtn.hidden = !hasVideo || !hasSub;
      thCcBtn.classList.toggle('active', hasSub && subtitlesEnabled);
    }

    const canPip = Boolean(hasVideo && document.pictureInPictureEnabled);
    const pipBtn = $('video-pip-btn');
    if (pipBtn) {
      pipBtn.disabled = !canPip;
      pipBtn.classList.toggle('active', Boolean(document.pictureInPictureElement === audio));
    }
    const thPipBtn = $('th-pip-btn');
    if (thPipBtn) {
      thPipBtn.hidden = !canPip;
      thPipBtn.classList.toggle('active', Boolean(document.pictureInPictureElement === audio));
    }

    const inner = $('video-stage-inner');
    if (inner) inner.classList.toggle('fit-cover', videoFitMode === 'cover');
    const aspectBtn = $('video-aspect-btn');
    if (aspectBtn) {
      aspectBtn.textContent = videoFitMode === 'cover' ? 'Fill' : 'Fit';
      aspectBtn.classList.toggle('active', videoFitMode === 'cover');
    }

    syncTheaterVideoMount();

    const stateKey = `${hasVideo ? 1 : 0}:${playing ? 1 : 0}:${pauseViz ? 1 : 0}:${tc?.active ? 1 : 0}:${audio?.videoWidth || 0}x${audio?.videoHeight || 0}`;
    if (stateKey !== lastVideoStateKey) {
      lastVideoStateKey = stateKey;
      window.dispatchEvent(new CustomEvent('omnideck:video-state', {
        detail: {
          hasVideo,
          playing,
          pauseViz,
          transcoding: Boolean(tc && tc.active),
          width: audio?.videoWidth || 0,
          height: audio?.videoHeight || 0
        }
      }));
    }

    if (pauseViz) {
      if (typeof eqRtaRaf !== 'undefined' && eqRtaRaf) {
        cancelAnimationFrame(eqRtaRaf);
        eqRtaRaf = 0;
        eqRtaPrevAt = 0;
      }
      if (typeof rafId !== 'undefined' && rafId) {
        cancelPerfFrame(rafId);
        rafId = null;
      }
    } else if (!audio?.paused && audio?.src) {
      if (typeof kickVisualizer === 'function') kickVisualizer();
      if (typeof ensureEqRtaLoop === 'function') ensureEqRtaLoop();
    }
    applyVideoAudioDelay();
    syncVideoOsdState();
  }

  // === SponsorBlock, Chapters, A/V Sync Delay & Pro Video OSD Helpers ===
  const SB_CAT_META = {
    sponsor: { label: 'Sponsor', color: '#00d400' },
    selfpromo: { label: 'Self-Promo', color: '#ffff00' },
    interaction: { label: 'Interaction', color: '#cc00ff' },
    intro: { label: 'Intro', color: '#00ffff' },
    outro: { label: 'Outro', color: '#0202ed' },
    preview: { label: 'Preview', color: '#008fd6' },
    music_offtopic: { label: 'Non-Music', color: '#ff9900' },
    filler: { label: 'Filler', color: '#7300ff' }
  };
  const VIDEO_SYNC_STEPS_MS = [0, 50, 100, 150, 200, 300, 400];
  let activeSponsorSegments = [];
  let activeSponsorTrackKey = '';
  let sbSkippedUuids = new Set();
  let sbUndoSegment = null;
  let sbPillTimer = null;
  let vidOsdHideTimer = null;
  let vidOsdFlashTimer = null;
  let vidOsdHoveringBar = false;
  let vidOsdScrubbing = false;

  function applyVideoAudioDelay() {
    if (!videoAudioDelayNode || !audioCtx) return;
    const ms = isActiveVideoElement()
      ? Math.max(0, Math.min(500, Number(deckPrefs.videoAudioDelayMs) || 0))
      : 0;
    try {
      videoAudioDelayNode.delayTime.setTargetAtTime(ms / 1000, audioCtx.currentTime, 0.015);
    } catch {
      videoAudioDelayNode.delayTime.value = ms / 1000;
    }
  }

  function flashVideoOsd(text) {
    const el = $('vid-osd-flash');
    if (!el || !isActiveVideoElement()) return;
    el.textContent = String(text || '');
    el.hidden = false;
    if (vidOsdFlashTimer) clearTimeout(vidOsdFlashTimer);
    vidOsdFlashTimer = setTimeout(() => {
      vidOsdFlashTimer = null;
      el.hidden = true;
    }, 750);
  }

  function revealVideoOsd() {
    const inner = $('video-stage-inner');
    if (!inner) return;
    inner.classList.remove('osd-hidden');
    if (vidOsdHideTimer) {
      clearTimeout(vidOsdHideTimer);
      vidOsdHideTimer = null;
    }
    if (isActiveVideoPlaying() && !vidOsdHoveringBar && !vidOsdScrubbing) {
      vidOsdHideTimer = setTimeout(() => {
        vidOsdHideTimer = null;
        if (isActiveVideoPlaying() && !vidOsdHoveringBar && !vidOsdScrubbing) {
          inner.classList.add('osd-hidden');
        }
      }, 2500);
    }
  }

  function hideSponsorPill() {
    const pill = $('vid-sb-pill');
    if (pill) pill.hidden = true;
    sbUndoSegment = null;
    if (sbPillTimer) {
      clearTimeout(sbPillTimer);
      sbPillTimer = null;
    }
  }

  function showSponsorUndoPill(seg) {
    const pill = $('vid-sb-pill');
    const txt = $('vid-sb-pill-text');
    const btn = $('vid-sb-pill-btn');
    if (!pill || !txt || !btn || !seg) return;
    const meta = SB_CAT_META[seg.category] || { label: seg.category || 'Segment', color: '#00d400' };
    sbUndoSegment = seg;
    pill.style.borderColor = meta.color;
    txt.textContent = `⏭ Skipped ${meta.label}`;
    btn.textContent = 'Undo';
    pill.hidden = false;
    if (sbPillTimer) clearTimeout(sbPillTimer);
    sbPillTimer = setTimeout(() => {
      sbPillTimer = null;
      pill.hidden = true;
      sbUndoSegment = null;
    }, 6500);
  }

  function renderSponsorBlockMarkers() {
    const targets = [$('vid-sb-markers'), $('seek-sb-markers')].filter(Boolean);
    if (!targets.length) return;
    const { dur } = getPlaybackTiming();
    const enabled = deckPrefs.sponsorBlockEnabled !== false;
    if (!enabled || !activeSponsorSegments.length || !(dur > 0)) {
      for (const el of targets) el.innerHTML = '';
      return;
    }
    const html = activeSponsorSegments.map((seg) => {
      const startPct = Math.max(0, Math.min(100, (seg.start / dur) * 100));
      const endPct = Math.max(startPct, Math.min(100, (seg.end / dur) * 100));
      const widthPct = Math.max(0.4, endPct - startPct);
      const meta = SB_CAT_META[seg.category] || { color: '#00d400' };
      return `<div class="sb-seg" style="left:${startPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%;background:${meta.color}"></div>`;
    }).join('');
    for (const el of targets) el.innerHTML = html;
  }

  async function loadSponsorSegmentsForTrack(track) {
    const trackKey = track ? `${track.id || ''}|${track.webUrl || ''}` : '';
    activeSponsorTrackKey = trackKey;
    activeSponsorSegments = [];
    sbSkippedUuids.clear();
    hideSponsorPill();
    renderSponsorBlockMarkers();
    if (!track || !isWebVideoTrack(track) || !bridge?.webVideo?.getSponsorSegments) {
      syncVideoOsdState();
      return;
    }
    const url = track.webUrl || track.pageUrl || track.releaseUrl || '';
    if (!url) {
      syncVideoOsdState();
      return;
    }
    try {
      const res = await bridge.webVideo.getSponsorSegments({
        url,
        categories: Array.isArray(deckPrefs.sponsorBlockCategories) ? deckPrefs.sponsorBlockCategories : undefined
      });
      if (activeSponsorTrackKey !== trackKey) return;
      if (res?.ok && Array.isArray(res.segments)) {
        activeSponsorSegments = res.segments;
      }
    } catch {}
    renderSponsorBlockMarkers();
    syncVideoOsdState();
  }

  function checkSponsorBlockSkip(curTime) {
    if (deckPrefs.sponsorBlockEnabled === false) return;
    if (!activeSponsorSegments.length || !audio || audio.paused) return;
    for (const seg of activeSponsorSegments) {
      if (!seg || sbSkippedUuids.has(seg.uuid)) continue;
      if (curTime >= seg.start && curTime < seg.end - 0.5) {
        sbSkippedUuids.add(seg.uuid);
        seekActiveDeck(seg.end);
        showSponsorUndoPill(seg);
        return;
      }
    }
  }

  function updateVideoChapterReadout(curTime) {
    const el = $('vid-osd-chapter');
    if (!el) return;
    const track = state?.tracks?.[state.currentIndex];
    const chapters = Array.isArray(track?.chapters) ? track.chapters : [];
    if (!chapters.length) {
      if (el.textContent) el.textContent = '';
      return;
    }
    const active = chapters.find((ch) => curTime >= ch.start && (ch.end <= ch.start || curTime < ch.end))
      || chapters[chapters.length - 1];
    const nextText = active?.title ? `📑 ${active.title}` : '';
    if (el.textContent !== nextText) el.textContent = nextText;
  }

  function syncVideoOsdState() {
    const hasVideo = isActiveVideoElement();
    const playing = isPlayingGlobal();
    const curTrack = state?.tracks?.[state.currentIndex] || null;
    const osd = $('video-osd');
    if (osd) osd.hidden = !hasVideo;

    const playBtn = $('vid-osd-play');
    if (playBtn) playBtn.textContent = playing ? '⏸' : '▶';

    const v = prefs.muted ? 0 : Number(prefs.volume ?? 0.85);
    const muteBtn = $('vid-osd-mute');
    if (muteBtn) muteBtn.textContent = v === 0 ? '🔇' : v < 0.5 ? '🔉' : '🔊';
    const volEl = $('vid-osd-vol');
    if (volEl && document.activeElement !== volEl) volEl.value = String(v);

    const speedBtn = $('vid-osd-speed');
    if (speedBtn) {
      const r = Number(prefs.playbackRate || 1.0);
      speedBtn.textContent = `${r.toFixed(2).replace(/\.00$/, '.0')}×`;
      speedBtn.classList.toggle('active', Math.abs(r - 1.0) > 0.01);
    }

    const syncMs = Math.max(0, Math.min(500, Number(deckPrefs.videoAudioDelayMs) || 0));
    const syncBtn = $('vid-osd-sync');
    if (syncBtn) {
      syncBtn.textContent = `Sync ${syncMs}ms`;
      syncBtn.classList.toggle('active', syncMs > 0);
    }

    const eqBtn = $('vid-osd-eq');
    if (eqBtn) eqBtn.classList.toggle('active', Boolean(deckPrefs.eqOpen || eqState?.enabled));

    const sbOn = deckPrefs.sponsorBlockEnabled !== false;
    const sbCount = activeSponsorSegments.length;
    const sbLabel = sbOn ? (sbCount > 0 ? `SB (${sbCount})` : 'SB') : 'SB OFF';
    for (const id of ['vid-osd-sb', 'video-sb-btn']) {
      const b = $(id);
      if (!b) continue;
      b.textContent = sbLabel;
      b.classList.toggle('active', sbOn);
      b.title = sbOn
        ? `SponsorBlock ON${sbCount ? ` · ${sbCount} segment${sbCount === 1 ? '' : 's'} detected` : ''} (click to toggle)`
        : 'SponsorBlock OFF (click to enable)';
    }

    const hasSub = Boolean(activeSubRawVtt);
    const osdCc = $('vid-osd-cc');
    if (osdCc) {
      osdCc.disabled = !hasSub;
      osdCc.classList.toggle('active', hasSub && subtitlesEnabled);
    }

    const osdPip = $('vid-osd-pip');
    if (osdPip) {
      const canPip = Boolean(hasVideo && document.pictureInPictureEnabled);
      osdPip.disabled = !canPip;
      osdPip.classList.toggle('active', Boolean(document.pictureInPictureElement === audio));
    }

    const osdFs = $('vid-osd-fs');
    if (osdFs) {
      const isFs = Boolean(document.fullscreenElement && document.fullscreenElement === $('video-stage-inner'));
      osdFs.classList.toggle('active', isFs);
      osdFs.textContent = isFs ? '🗗' : '⛶';
    }

    const langSel = $('vid-osd-lang');
    if (langSel) {
      const langs = Array.isArray(curTrack?.webAudioLangs) ? curTrack.webAudioLangs : [];
      if (isWebVideoTrack(curTrack) && langs.length > 1) {
        const sig = langs.map((l) => l.code).join(',');
        if (langSel.dataset.langsSig !== sig) {
          langSel.dataset.langsSig = sig;
          langSel.innerHTML = `<option value="auto">🌐 Auto</option>` +
            langs.map((l) => `<option value="${escapeHtml(l.code)}">🌐 ${escapeHtml(l.label || l.code.toUpperCase())}</option>`).join('');
        }
        langSel.value = curTrack.webAudioLang || 'auto';
        langSel.hidden = false;
      } else {
        langSel.hidden = true;
      }
    }

    if (!playing || !hasVideo) {
      const inner = $('video-stage-inner');
      if (inner) inner.classList.remove('osd-hidden');
      if (vidOsdHideTimer) { clearTimeout(vidOsdHideTimer); vidOsdHideTimer = null; }
    }
  }

  window.__onSponsorBlockPrefsChanged = () => {
    renderSponsorBlockMarkers();
    syncVideoOsdState();
    const curTrack = state?.tracks?.[state.currentIndex];
    if (curTrack && isWebVideoTrack(curTrack)) {
      loadSponsorSegmentsForTrack(curTrack);
    }
  };

  // === Unified Media Library: Saved Streams Bookmarking & Resume Progress ===
  const savedStreamUrls = new Set();
  let lastProgressSaveAt = 0;

  function getTrackBookmarkUrl(track) {
    if (!track) return '';
    const u = String(track.webUrl || track.pageUrl || track.releaseUrl || '').trim();
    return /^https?:\/\//i.test(u) ? u : '';
  }

  function getTrackMediaKey(track) {
    if (!track) return '';
    const web = String(track.webUrl || '').trim();
    if (/^https?:\/\//i.test(web)) return web;
    const fp = String(track.localPath || track.filePath || track.path || '').trim();
    if (fp) return fp;
    const rel = String(track.pageUrl || track.releaseUrl || '').trim();
    if (/^https?:\/\//i.test(rel)) return rel;
    return track.id ? String(track.id) : '';
  }

  function getTrackSourceKind(track) {
    if (!track) return 'local';
    if (isWebVideoTrack(track)) {
      const u = String(track.webUrl || '').toLowerCase();
      if (u.includes('youtube.com') || u.includes('youtu.be')) return 'youtube';
      if (u.includes('vimeo.com')) return 'vimeo';
      return 'web';
    }
    if (!track.isLocal) return 'bandcamp';
    return 'local';
  }

  async function refreshSavedStreamUrls() {
    if (!bridge?.library?.listSavedStreams) return;
    try {
      const list = await bridge.library.listSavedStreams();
      savedStreamUrls.clear();
      if (Array.isArray(list)) {
        for (const s of list) {
          if (s?.url) savedStreamUrls.add(String(s.url));
        }
      }
      syncVideoSaveBtn(state?.tracks?.[state.currentIndex] || null);
    } catch {}
  }

  function syncVideoSaveBtn(track) {
    const btn = $('video-save-btn');
    if (!btn) return;
    const url = getTrackBookmarkUrl(track);
    if (!url) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    const isSaved = savedStreamUrls.has(url);
    btn.textContent = isSaved ? '★ Saved' : '☆ Save';
    btn.classList.toggle('active', isSaved);
    btn.title = isSaved
      ? 'Bookmarked in Unified Library (Streams tab) — click to remove'
      : 'Bookmark this stream/video into your Unified Library (Streams tab)';
  }

  let clipMarkerA = null;
  let clipMarkerB = null;
  let clipExportBusy = false;

  function syncVideoClipUi() {
    const btnA = $('video-clip-a-btn');
    const btnB = $('video-clip-b-btn');
    const btnExp = $('video-clip-export-btn');
    const hasA = clipMarkerA !== null && Number.isFinite(clipMarkerA);
    const hasB = clipMarkerB !== null && Number.isFinite(clipMarkerB);
    const validRange = hasA && hasB && clipMarkerB > clipMarkerA;
    if (btnA) {
      btnA.textContent = hasA ? `A ${formatTime(clipMarkerA)}` : 'A';
      btnA.classList.toggle('active', hasA);
    }
    if (btnB) {
      btnB.textContent = hasB ? `B ${formatTime(clipMarkerB)}` : 'B';
      btnB.classList.toggle('active', hasB);
    }
    if (btnExp) {
      btnExp.hidden = !validRange;
      btnExp.disabled = clipExportBusy || !validRange;
      btnExp.textContent = clipExportBusy ? '✂ …' : '✂ Clip';
      if (validRange) {
        btnExp.title = `Export A–B clip (${formatTime(clipMarkerA)} → ${formatTime(clipMarkerB)}) via ffmpeg`;
      }
    }
  }

  function clearClipMarkers() {
    clipMarkerA = null;
    clipMarkerB = null;
    syncVideoClipUi();
  }

  function setClipIn(sec) {
    const { cur } = getPlaybackTiming();
    const next = sec !== undefined ? Number(sec) : Number(cur || 0);
    if (!Number.isFinite(next) || next < 0) return false;
    clipMarkerA = next;
    if (clipMarkerB !== null && clipMarkerB <= clipMarkerA) clipMarkerB = null;
    syncVideoClipUi();
    showToast(`Clip In (A): ${formatTime(clipMarkerA)}`);
    return true;
  }

  function setClipOut(sec) {
    const { cur } = getPlaybackTiming();
    const next = sec !== undefined ? Number(sec) : Number(cur || 0);
    if (!Number.isFinite(next) || next < 0) return false;
    if (clipMarkerA === null) clipMarkerA = 0;
    if (next <= clipMarkerA) {
      showToast('Clip Out (B) must be after In (A)');
      return false;
    }
    clipMarkerB = next;
    syncVideoClipUi();
    showToast(`Clip Out (B): ${formatTime(clipMarkerB)}`);
    return true;
  }

  async function exportCurrentClip(opts = {}) {
    const track = state?.tracks?.[state.currentIndex];
    const inputPath = String(track?.localPath || track?.filePath || track?.path || '').trim();
    if (!inputPath || !track?.isLocal) {
      showToast('A–B clip export currently supports local files');
      return { ok: false, error: 'Local file required.' };
    }
    if (clipMarkerA === null || clipMarkerB === null || clipMarkerB <= clipMarkerA) {
      showToast('Set A and B clip markers first');
      return { ok: false, error: 'Invalid A-B markers.' };
    }
    if (!bridge?.clip?.exportClip) {
      showToast('Clip exporter unavailable');
      return { ok: false, error: 'Bridge unavailable.' };
    }
    clipExportBusy = true;
    syncVideoClipUi();
    try {
      const isVid = isTrackVideoCandidate(track);
      const res = await bridge.clip.exportClip({
        inputPath,
        startSec: clipMarkerA,
        endSec: clipMarkerB,
        title: track.title || '',
        isVideo: isVid,
        format: opts.format || (isVid ? 'mp4' : 'wav'),
        reencodeVideo: Boolean(opts.reencodeVideo),
        reveal: opts.reveal !== false
      });
      if (res?.canceled) return res;
      if (res?.ok) {
        showToast(`Exported clip (${formatTime(res.durationSec)})`);
      } else {
        showToast(`Clip export failed: ${res?.error || 'error'}`);
      }
      return res;
    } finally {
      clipExportBusy = false;
      syncVideoClipUi();
    }
  }

  window.OmniDeckClip = {
    getState: () => ({ a: clipMarkerA, b: clipMarkerB, busy: clipExportBusy }),
    setIn: setClipIn,
    setOut: setClipOut,
    clear: clearClipMarkers,
    exportClip: exportCurrentClip
  };

  function saveCurrentMediaProgress(force = false) {
    if (!bridge?.library?.saveProgress) return;
    const track = state?.tracks?.[state.currentIndex];
    if (!track) return;
    const { cur, dur } = getPlaybackTiming();
    const isVid = isTrackVideoCandidate(track) || isActiveVideoElement();
    const isLong = dur >= 180;
    if (!isVid && !isLong) return;
    if (!(cur >= 5)) return;
    const now = Date.now();
    if (!force && now - lastProgressSaveAt < 10000) return;
    lastProgressSaveAt = now;
    const mediaKey = getTrackMediaKey(track);
    if (!mediaKey) return;
    const source = getTrackSourceKind(track);
    bridge.library.saveProgress({
      mediaKey,
      source,
      title: track.title || 'Untitled',
      artist: track.artist || '',
      thumbnail: track.artUrl || track.thumbnail || '',
      url: getTrackBookmarkUrl(track) || track.localPath || track.filePath || track.path || '',
      positionSec: cur,
      durationSec: dur
    }).catch(() => {});
  }

  function applySubtitlesToDeck(targetEl = audio) {
    for (const el of [deckA, deckB]) {
      el.querySelectorAll('track[data-omnideck-sub="1"]').forEach((n) => n.remove());
    }
    if (activeSubBlobUrl) {
      try { URL.revokeObjectURL(activeSubBlobUrl); } catch {}
      activeSubBlobUrl = '';
    }
    if (!activeSubRawVtt || !targetEl) {
      syncVideoStageUi();
      return;
    }

    const tc = getDeckTranscode(targetEl);
    const offsetSec = (tc && tc.active && Number.isFinite(tc.offsetSec)) ? tc.offsetSec : 0;
    const vttText = (offsetSec > 0 && typeof videoUtils.shiftVttTimestamps === 'function')
      ? videoUtils.shiftVttTimestamps(activeSubRawVtt, -offsetSec)
      : activeSubRawVtt;

    try {
      const blob = new Blob([vttText], { type: 'text/vtt;charset=utf-8' });
      activeSubBlobUrl = URL.createObjectURL(blob);
      const trackEl = document.createElement('track');
      trackEl.kind = 'subtitles';
      trackEl.label = activeSubLabel || 'Subtitles';
      trackEl.srclang = 'en';
      trackEl.src = activeSubBlobUrl;
      trackEl.default = true;
      trackEl.dataset.omnideckSub = '1';
      trackEl.addEventListener('load', () => {
        try {
          if (trackEl.track) trackEl.track.mode = subtitlesEnabled ? 'showing' : 'hidden';
        } catch {}
      });
      targetEl.appendChild(trackEl);
      setTimeout(() => {
        try {
          if (trackEl.track) trackEl.track.mode = subtitlesEnabled ? 'showing' : 'hidden';
        } catch {}
      }, 30);
    } catch (err) {
      console.warn('[Video] Failed to attach subtitle track:', err?.message || err);
    }
    syncVideoStageUi();
  }

  function clearActiveSubtitles() {
    activeSubRawVtt = '';
    activeSubLabel = '';
    activeSubTrackKey = '';
    applySubtitlesToDeck(audio);
  }

  function setSubtitleMode(enabled) {
    subtitlesEnabled = Boolean(enabled);
    if (audio && audio.textTracks) {
      for (let i = 0; i < audio.textTracks.length; i++) {
        try {
          audio.textTracks[i].mode = subtitlesEnabled ? 'showing' : 'hidden';
        } catch {}
      }
    }
    syncVideoStageUi();
  }

  async function loadSubtitlesForTrack(track) {
    const isWeb = isWebVideoTrack(track);
    const fp = track?.localPath || track?.filePath || track?.path || '';
    const key = track?.id || fp || track?.webUrl || '';
    if ((!fp && !isWeb) || !isTrackVideoCandidate(track)) {
      if (activeSubTrackKey) clearActiveSubtitles();
      return;
    }
    if (key && key === activeSubTrackKey && activeSubRawVtt) {
      applySubtitlesToDeck(audio);
      return;
    }
    activeSubTrackKey = key;
    activeSubRawVtt = '';
    activeSubLabel = '';
    try {
      let res = null;
      if (isWeb && bridge?.webVideo?.fetchSubtitle) {
        res = await bridge.webVideo.fetchSubtitle({
          webId: track.webId || extractLocalTrackId(track.streamUrl),
          webUrl: track.webUrl || track.pageUrl || '',
          subtitle: track.webSubtitle || null,
          quality: track.webQuality || deckPrefs.webVideoQuality || 'auto',
          lowSpec: lowSpecActive
        });
      } else if (fp && bridge?.findSubtitles) {
        res = await bridge.findSubtitles(fp);
      }
      if (activeSubTrackKey !== key) return;
      const vttBody = res?.vtt || res?.content || '';
      if (res?.ok && vttBody) {
        activeSubRawVtt = typeof videoUtils.convertSrtToVtt === 'function'
          ? videoUtils.convertSrtToVtt(vttBody)
          : String(vttBody);
        activeSubLabel = res.label || 'CC';
        applySubtitlesToDeck(audio);
      } else {
        applySubtitlesToDeck(audio);
      }
    } catch {
      applySubtitlesToDeck(audio);
    }
  }

  async function pickExternalSubtitleFile() {
    if (!bridge?.pickSubtitleFile) return;
    try {
      const res = await bridge.pickSubtitleFile();
      const vttBody = res?.vtt || res?.content || '';
      if (!res?.ok || res.canceled || !vttBody) return;
      activeSubRawVtt = typeof videoUtils.convertSrtToVtt === 'function'
        ? videoUtils.convertSrtToVtt(vttBody)
        : String(vttBody);
      activeSubLabel = res.label || 'CC';
      subtitlesEnabled = true;
      applySubtitlesToDeck(audio);
      showToast(`Loaded subtitles: ${activeSubLabel}`);
    } catch (err) {
      showToast(`Subtitle load failed: ${err?.message || 'Error'}`);
    }
  }

  async function loadExternalSubtitleFromPath(filePath) {
    if (!filePath || !bridge?.readSubtitleFile) return false;
    try {
      const res = await bridge.readSubtitleFile(filePath);
      const vttBody = res?.vtt || res?.content || '';
      if (!res?.ok || !vttBody) return false;
      activeSubRawVtt = typeof videoUtils.convertSrtToVtt === 'function'
        ? videoUtils.convertSrtToVtt(vttBody)
        : String(vttBody);
      activeSubLabel = res.label || 'CC';
      subtitlesEnabled = true;
      applySubtitlesToDeck(audio);
      showToast(`Loaded subtitles: ${activeSubLabel}`);
      return true;
    } catch {
      return false;
    }
  }

  async function toggleVideoPiP() {
    if (!isActiveVideoElement() || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await audio.requestPictureInPicture();
      }
    } catch (err) {
      showToast(`PiP unavailable: ${err?.message || 'Error'}`);
    }
    syncVideoStageUi();
  }

  function buildTranscodeUrl(localId, startSec = 0) {
    const t = Math.max(0, Number(startSec) || 0).toFixed(2);
    const low = lowSpecActive ? '1' : '0';
    return `bc-local://video-transcode/${encodeURIComponent(localId)}?t=${t}&low=${low}`;
  }

  function triggerVideoTranscodeFallback(track, startSec = 0) {
    if (!track || !track.isLocal) return false;
    const localId = extractLocalTrackId(track.streamUrl);
    if (!localId) return false;
    const tryKey = track.id || track.streamUrl || localId;
    if (videoTranscodeTried.has(tryKey)) return false;
    videoTranscodeTried.add(tryKey);

    const safeStart = Math.max(0, Number(startSec) || 0);
    const tcUrl = buildTranscodeUrl(localId, safeStart);
    const tcState = {
      active: true,
      trackId: tryKey,
      localId,
      offsetSec: safeStart,
      probedDuration: Number(track.duration) > 0 ? Number(track.duration) : 0
    };
    deckTranscodeMap.set(audio, tcState);
    clearPendingSeek();
    currentLoadedUrl = tcUrl;
    delete audio.dataset.xfDone;
    audio.src = tcUrl;
    audio.playbackRate = prefs.playbackRate || 1.0;

    if (track.localPath && bridge?.probeMedia) {
      bridge.probeMedia(track.localPath).then((info) => {
        if (!info?.ok) return;
        const curTc = getDeckTranscode(audio);
        if (curTc && curTc.trackId === tryKey && Number(info.duration) > 0) {
          curTc.probedDuration = Number(info.duration);
          if (!(Number(track.duration) > 0) || Math.abs(Number(track.duration) - Number(info.duration)) > 1.5) {
            track.duration = Number(info.duration);
            renderQueue();
          }
          updateTimeReadouts();
        }
      }).catch(() => {});
    }

    applySubtitlesToDeck(audio);
    openVideoStageIfNeeded();
    syncVideoStageUi();
    showToast('Transcoding video stream via ffmpeg (full EQ & DSP)');

    audio.play().then(() => {
      syncVideoStageUi();
      renderAll();
    }).catch((err) => {
      if (err?.name === 'AbortError') return;
      console.warn('[Video] ffmpeg transcode playback failed:', err?.message || err);
    });
    return true;
  }

  function seekActiveDeck(targetSec) {
    if (!audio || !audio.src) return;
    const { dur } = getPlaybackTiming();
    const clamped = Math.max(0, Math.min(dur > 0 ? dur : Infinity, Number(targetSec) || 0));
    const tc = getDeckTranscode(audio);
    if (tc && tc.active && tc.isWeb && tc.track) {
      const wasPlaying = !audio.paused;
      tc.offsetSec = clamped;
      const nextUrl = buildWebStreamUrl(tc.track, { quality: tc.quality, startSec: clamped });
      currentLoadedUrl = nextUrl;
      audio.src = nextUrl;
      audio.playbackRate = prefs.playbackRate || 1.0;
      applySubtitlesToDeck(audio);
      if (wasPlaying) {
        audio.play().catch(() => {});
      }
      updateTimeReadouts();
      return;
    }
    if (tc && tc.active && tc.localId) {
      const wasPlaying = !audio.paused;
      tc.offsetSec = clamped;
      const nextUrl = buildTranscodeUrl(tc.localId, clamped);
      currentLoadedUrl = nextUrl;
      audio.src = nextUrl;
      audio.playbackRate = prefs.playbackRate || 1.0;
      applySubtitlesToDeck(audio);
      if (wasPlaying) {
        audio.play().catch(() => {});
      }
      updateTimeReadouts();
      return;
    }
    audio.currentTime = clamped;
    updateTimeReadouts();
  }

  const autoDjCore = window.OmniDeckAutoDjCore || {};
  const { outCurve: XFADE_OUT_CURVE, inCurve: XFADE_IN_CURVE } = typeof autoDjCore.buildEqualPowerCurves === 'function'
    ? autoDjCore.buildEqualPowerCurves(64)
    : (() => {
        const outCurve = new Float32Array(64);
        const inCurve = new Float32Array(64);
        for (let i = 0; i < 64; i++) {
          const t = i / 63;
          outCurve[i] = Math.cos(t * Math.PI * 0.5);
          inCurve[i] = Math.sin(t * Math.PI * 0.5);
        }
        return { outCurve, inCurve };
      })();
  let xfadeInProgress = false;
  let xfadeCleanupTimer = null;
  let xfadeRateTimer = null;
  let xfadeToken = 0;

  let audioCtx = null;
  let sourceNodeA = null;
  let sourceNodeB = null;
  let rgGainA = null;
  let rgGainB = null;
  let xfadeGainA = null;
  let xfadeGainB = null;
  let preDspSumNode = null;
  let postDspSumNode = null;
  let wetBypassGain = null;
  let dryBypassGain = null;
  let masterBypass = false;
  let rgGain = null;
  let preampGain = null;
  let eqFilters = [];
  let limiterNode = null;
  let loudnessLowNode = null;
  let loudnessHighNode = null;
  let glueDryGain = null;
  let glueDriveGain = null;
  let glueShaperNode = null;
  let glueDcBlockNode = null;
  let glueSilkNode = null;
  let glueWetGain = null;
  let glueSumGain = null;
  let analyser = null;
  let analyserL = null;
  let analyserR = null;
  let masterGain = null;
  let videoAudioDelayNode = null;
  let freqData = null;
  let timeData = null;
  let timeL = null;
  let timeR = null;

  // Visualizer smoothing
  let rafId = null;
  let barValues = new Float32Array(32);
  let peakValues = new Float32Array(32);
  let peakHoldFrames = new Uint16Array(32);
  let vuL = 0;
  let vuR = 0;
  let vuPeakL = 0;
  let vuPeakR = 0;
  let activeAccentHex = DEFAULT_ACCENT;

  // DOM helper
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------
  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}:${m < 10 ? '0' : ''}${m}:${r < 10 ? '0' : ''}${r}`;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg, ms = 2200) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  function stampOriginalIndices(tracks, offset = 0) {
    return tracks.map((t, i) => ({
      ...t,
      originalIndex: typeof t.originalIndex === 'number' ? t.originalIndex : offset + i
    }));
  }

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
      ownerTabId: raw.ownerTabId || '',
      handingOff: Boolean(raw.handingOff),
      theme: raw.theme && typeof raw.theme === 'object' ? raw.theme : null
    };
  }

  function parseRgb(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const m = raw.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (m) return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
    const h = raw.trim().match(/^#([0-9a-f]{6})$/i);
    if (h) {
      const n = parseInt(h[1], 16);
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }
    return null;
  }

  function luminance(c) {
    const ch = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  let liveBrowserTheme = null;

  const THEME_PRESET_ACCENTS = {
    'studio-matte':   { r: 29,  g: 160, b: 195 },
    'bento-dark':     { r: 74,  g: 163, b: 255 },
    'bento-silver':   { r: 30,  g: 112, b: 214 },
    'winamp-classic': { r: 0,   g: 230, b: 118 },
    'winamp-modern':  { r: 64,  g: 196, b: 255 },
    'winamp-mmd3':    { r: 255, g: 122, b: 24  },
    'amber-studio':   { r: 245, g: 158, b: 11  },
    'matrix':         { r: 34,  g: 197, b: 94  },
    'solarized-dark': { r: 38,  g: 139, b: 210 },
    'mono-graphite':    { r: 212, g: 212, b: 216 },
    'obsidian-crimson': { r: 220, g: 38,  b: 38  },
    'gruvbox-dark':     { r: 254, g: 128, b: 25  },
    'espresso-gold':    { r: 212, g: 163, b: 89  },
    'forest-moss':      { r: 74,  g: 222, b: 128 },
    'velvet-plum':      { r: 192, g: 132, b: 252 },
    'rose-pine':        { r: 235, g: 188, b: 186 }
  };

  function applyAccentColor() {
    const preset = deckPrefs.themePreset || 'studio-matte';
    const locked = Boolean(deckPrefs.themeLocked);
    document.documentElement.dataset.theme = preset;

    const rawMode = deckPrefs.themeMode || (deckPrefs.adaptiveAccent === false ? 'static' : 'sync-browser');
    const mode = locked ? 'static' : rawMode;
    const sourceTheme = liveBrowserTheme || state?.theme || null;
    let color = THEME_PRESET_ACCENTS[preset] || { r: 29, g: 160, b: 195 };
    if (mode !== 'static' && sourceTheme?.accent) {
      const parsed = parseRgb(sourceTheme.accent);
      if (parsed) {
        // Keep accent readable against dark #0f1115 surface
        const lum = luminance(parsed);
        if (lum >= 0.09) {
          color = parsed;
        } else {
          // Gently brighten ultra-dark artist link accents
          color = {
            r: Math.min(255, Math.round(parsed.r * 0.55 + 115)),
            g: Math.min(255, Math.round(parsed.g * 0.55 + 115)),
            b: Math.min(255, Math.round(parsed.b * 0.55 + 115))
          };
        }
      }
    }
    const fg = luminance(color) > 0.45 ? '#0b1015' : '#f8fafc';
    const root = document.documentElement.style;
    const rgbStr = `${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)}`;
    root.setProperty('--accent', `rgb(${rgbStr})`);
    root.setProperty('--accent-fg', fg);
    root.setProperty('--accent-tint', `rgba(${rgbStr}, 0.16)`);
    root.setProperty('--accent-border', `rgba(${rgbStr}, 0.48)`);
    activeAccentHex = `rgb(${rgbStr})`;

    const syncSurface = mode === 'sync-browser' && sourceTheme && sourceTheme.bg;
    document.body.classList.toggle('theme-sync-browser', Boolean(syncSurface));
    if (syncSurface) {
      const bgParsed = parseRgb(sourceTheme.bg);
      if (bgParsed) {
        // Keep Studio Deck legible even on bright white Bandcamp pages by blending toward dark studio base
        const isLight = luminance(bgParsed) > 0.35;
        const mix = (c, base, w) => Math.round(c * w + base * (1 - w));
        const r = isLight ? mix(bgParsed.r, 15, 0.14) : mix(bgParsed.r, 15, 0.72);
        const g = isLight ? mix(bgParsed.g, 17, 0.14) : mix(bgParsed.g, 17, 0.72);
        const b = isLight ? mix(bgParsed.b, 21, 0.14) : mix(bgParsed.b, 21, 0.72);
        root.setProperty('--bc-sync-bg', `rgb(${r}, ${g}, ${b})`);
        root.setProperty('--bc-sync-surface', `rgba(${Math.max(8, r - 3)}, ${Math.max(10, g - 3)}, ${Math.max(14, b - 3)}, 0.94)`);
        root.setProperty('--bc-sync-border', `rgba(${rgbStr}, 0.24)`);
      }
    }
    const gBadge = $('eq-genre-badge');
    if (gBadge) {
      const curTrack = state?.tracks?.[state.currentIndex];
      const gTxt = (curTrack?.genre || '').trim();
      gBadge.textContent = gTxt ? `Genre: ${gTxt}` : 'Genre: none';
    }
    drawEqCurve();
  }

  function isAudioPlaying() {
    return Boolean(audio && audio.src && !audio.paused && !audio.ended);
  }

  function getTrackSourceTag(track) {
    if (!track) return '';
    if (track.isLocal) return track.format || 'LOCAL';
    if (track.releaseUrl && /bandcamp\.com/i.test(track.releaseUrl)) return 'MP3-128';
    return track.format || 'STREAM';
  }

  // ---------------------------------------------------------------------------
  // Web Audio Graph: Preamp -> 10-Band Peaking EQ -> Limiter -> Analyser -> Gain
  // ---------------------------------------------------------------------------
  // --- Audio DSP Suite State (AutoEQ, Crossfeed, Mono, Balance, Stop-After, Sleep, LUFS/DR) ---
  const DSP_PREFS_KEY = 'bch_dsp_prefs_v1';
  let dspPrefs = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DSP_PREFS_KEY) || '{}');
      return {
        crossfeed: Boolean(saved.crossfeed),
        mono: Boolean(saved.mono),
        balance: Number.isFinite(Number(saved.balance)) ? Math.max(-1, Math.min(1, Number(saved.balance))) : 0,
        autoEq: saved.autoEq && Array.isArray(saved.autoEq.filters) ? saved.autoEq : null,
        deFizzMode: ['off', 'auto', 'on'].includes(saved.deFizzMode) ? saved.deFizzMode : 'off'
      };
    } catch {
      return { crossfeed: false, mono: false, balance: 0, autoEq: null, deFizzMode: 'off' };
    }
  })();

  let stopAfterCurrent = false;
  let sleepMinutes = 0;
  let sleepEndsAt = 0;
  let sleepIntervalId = null;
  let sleepFading = false;

  let dspInputNode = null;
  let autoEqPreampNode = null;
  let autoEqFilterNodes = [];
  let deFizzFilterNodes = [];
  let deFizzActive = false;
  let convolverInputNode = null;
  let convolverOutputNode = null;
  let convolverNode = null;
  let convolverDryGain = null;
  let convolverWetGain = null;
  let convolverBuffer = null;
  let convolverPendingBytes = null;
  let convolverIrName = '';
  const pluginDspInserts = new Map();
  let bandSoloDryGain = null;
  let bandSoloWetGain = null;
  let bandSoloFilter1 = null;
  let bandSoloFilter2 = null;
  let bandSoloOutNode = null;
  let eqSoloBandIdx = -1;

  const DEFAULT_DSP_ORDER = ['autoeq', 'defizz', 'convolver'];
  if (!Array.isArray(dspPrefs.dspOrder) || !dspPrefs.dspOrder.length) {
    dspPrefs.dspOrder = [...DEFAULT_DSP_ORDER];
  }
  if (typeof dspPrefs.convolverEnabled !== 'boolean') dspPrefs.convolverEnabled = false;
  if (!Number.isFinite(Number(dspPrefs.convolverMix))) dspPrefs.convolverMix = 1.0;

  function saveDspPrefs() {
    try { localStorage.setItem(DSP_PREFS_KEY, JSON.stringify(dspPrefs)); } catch {}
  }

  function emitDspUpdated() {
    window.dispatchEvent(new CustomEvent('omnideck:dsp-updated'));
  }

  function ensureConvolverNodes() {
    if (!audioCtx) return null;
    if (!convolverInputNode) {
      convolverInputNode = audioCtx.createGain();
      convolverOutputNode = audioCtx.createGain();
      convolverNode = audioCtx.createConvolver();
      convolverNode.normalize = true;
      convolverDryGain = audioCtx.createGain();
      convolverWetGain = audioCtx.createGain();

      convolverInputNode.connect(convolverDryGain);
      convolverDryGain.connect(convolverOutputNode);

      convolverInputNode.connect(convolverNode);
      convolverNode.connect(convolverWetGain);
      convolverWetGain.connect(convolverOutputNode);
    }
    const mix = Math.max(0, Math.min(1, Number(dspPrefs.convolverMix ?? 1)));
    const active = Boolean(dspPrefs.convolverEnabled && convolverBuffer);
    convolverDryGain.gain.value = active ? (1 - mix) : 1;
    convolverWetGain.gain.value = active ? mix : 0;
    if (convolverBuffer && convolverNode.buffer !== convolverBuffer) {
      convolverNode.buffer = convolverBuffer;
    }
    return { input: convolverInputNode, output: convolverOutputNode };
  }

  const DEFIZZ_FILTERS = [
    { type: 'peaking', freq: 3400, q: 1.8, gain: -2.5 },
    { type: 'peaking', freq: 7800, q: 1.6, gain: -4.0 },
    { type: 'highshelf', freq: 10500, q: 0.7, gain: -3.5 },
    { type: 'lowpass', freq: 14500, q: 0.707, gain: 0 }
  ];

  function trackHasCutoffArtifact(track) {
    if (!track) return false;
    if (track.spectralStatus === 'shelf-16k') return true;
    const khz = Number(track.spectralCutoffKhz);
    return Number.isFinite(khz) && khz > 0 && khz <= 16.5;
  }

  function isDeFizzEngagedForTrack(track) {
    const mode = dspPrefs.deFizzMode || 'off';
    if (mode === 'on') return true;
    if (mode === 'auto') return trackHasCutoffArtifact(track);
    return false;
  }

  function updateDeFizzUI() {
    const btn = $('eq-defizz-btn');
    if (!btn) return;
    const mode = dspPrefs.deFizzMode || 'off';
    if (mode === 'on') {
      btn.textContent = 'DE-FIZZ: ON';
      btn.classList.add('active');
    } else if (mode === 'auto') {
      btn.textContent = deFizzActive ? 'DE-FIZZ: AUTO ●' : 'DE-FIZZ: AUTO';
      btn.classList.toggle('active', deFizzActive);
    } else {
      btn.textContent = 'DE-FIZZ: OFF';
      btn.classList.remove('active');
    }
  }

  function applyDeFizzForTrack(track) {
    const nextActive = isDeFizzEngagedForTrack(track);
    const changed = nextActive !== deFizzActive;
    if (changed) {
      deFizzActive = nextActive;
      rebuildAutoEqChain();
    }
    updateDeFizzUI();
    if (changed) emitDspUpdated();
  }

  function cycleDeFizzMode() {
    const order = ['off', 'auto', 'on'];
    const cur = dspPrefs.deFizzMode || 'off';
    dspPrefs.deFizzMode = order[(order.indexOf(cur) + 1) % order.length];
    saveDspPrefs();
    const curTrack = state?.tracks?.[state.currentIndex] || null;
    applyDeFizzForTrack(curTrack);
    emitDspUpdated();
  }
  let dspSplitNode = null;
  let dspMergeNode = null;
  let cfDirectL = null, cfDirectR = null;
  let cfCrossLtoR = null, cfCrossRtoL = null;
  let cfFilterL = null, cfFilterR = null;
  let balanceNode = null;

  let lufsSmooth = -60;
  let drSmooth = 0;
  let lastDspMeterAt = 0;


  (function initDeFizzButton() {
    const bind = () => {
      const btn = $('eq-defizz-btn');
      if (!btn || btn.__deFizzWired) return;
      btn.__deFizzWired = true;
      btn.addEventListener('click', cycleDeFizzMode);
      applyDeFizzForTrack(state?.tracks?.[state?.currentIndex] || null);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
    else bind();
  })();

  function getValidDspSlotIds() {
    return [...DEFAULT_DSP_ORDER, ...pluginDspInserts.keys()];
  }

  function getActiveDspOrder() {
    const allowed = getValidDspSlotIds();
    const raw = Array.isArray(dspPrefs.dspOrder) && dspPrefs.dspOrder.length
      ? dspPrefs.dspOrder
      : DEFAULT_DSP_ORDER;
    const seen = new Set();
    const out = [];
    for (const id of raw) {
      if (allowed.includes(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    for (const id of allowed) {
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function ensureBandSoloNodes() {
    if (!audioCtx) return null;
    if (!bandSoloDryGain) {
      bandSoloDryGain = audioCtx.createGain();
      bandSoloDryGain.gain.value = 1;
      bandSoloWetGain = audioCtx.createGain();
      bandSoloWetGain.gain.value = 0;

      bandSoloFilter1 = audioCtx.createBiquadFilter();
      bandSoloFilter1.type = 'bandpass';
      bandSoloFilter1.frequency.value = 1000;
      bandSoloFilter1.Q.value = 1.5;

      bandSoloFilter2 = audioCtx.createBiquadFilter();
      bandSoloFilter2.type = 'bandpass';
      bandSoloFilter2.frequency.value = 1000;
      bandSoloFilter2.Q.value = 1.5;

      bandSoloOutNode = audioCtx.createGain();
      bandSoloOutNode.gain.value = 1;

      bandSoloDryGain.connect(bandSoloOutNode);
      bandSoloFilter1.connect(bandSoloFilter2);
      bandSoloFilter2.connect(bandSoloWetGain);
      bandSoloWetGain.connect(bandSoloOutNode);
    }
    return { dry: bandSoloDryGain, f1: bandSoloFilter1, out: bandSoloOutNode };
  }

  function startBandSolo(idx) {
    if (!EQ_BANDS[idx]) return;
    eqSoloBandIdx = idx;
    if (audioCtx && bandSoloDryGain && bandSoloWetGain && bandSoloFilter1 && bandSoloFilter2) {
      const now = audioCtx.currentTime;
      const freq = EQ_BANDS[idx].freq;
      bandSoloFilter1.frequency.setTargetAtTime(freq, now, 0.008);
      bandSoloFilter2.frequency.setTargetAtTime(freq, now, 0.008);
      bandSoloDryGain.gain.setTargetAtTime(0, now, 0.012);
      bandSoloWetGain.gain.setTargetAtTime(1, now, 0.012);
    }
    document.querySelectorAll('.eq-col').forEach((c) => {
      c.style.outline = c.dataset.bandIdx === String(idx) ? `1px solid ${activeAccentHex}` : '';
      c.style.borderRadius = c.dataset.bandIdx === String(idx) ? '4px' : '';
    });
    drawEqCurve();
  }

  function stopBandSolo() {
    if (eqSoloBandIdx < 0) return;
    eqSoloBandIdx = -1;
    if (audioCtx && bandSoloDryGain && bandSoloWetGain) {
      const now = audioCtx.currentTime;
      bandSoloDryGain.gain.setTargetAtTime(1, now, 0.015);
      bandSoloWetGain.gain.setTargetAtTime(0, now, 0.015);
    }
    document.querySelectorAll('.eq-col').forEach((c) => {
      c.style.outline = '';
    });
    drawEqCurve();
  }

  function rebuildAutoEqChain() {
    if (!audioCtx || !dspInputNode || !dspSplitNode) return;
    try { dspInputNode.disconnect(); } catch {}
    try { bandSoloOutNode?.disconnect(); } catch {}
    try { autoEqPreampNode?.disconnect(); } catch {}
    for (const n of autoEqFilterNodes) { try { n.disconnect(); } catch {} }
    autoEqFilterNodes = [];
    for (const n of deFizzFilterNodes) { try { n.disconnect(); } catch {} }
    deFizzFilterNodes = [];
    try { convolverOutputNode?.disconnect(); } catch {}
    for (const entry of pluginDspInserts.values()) {
      try { entry.nodes?.output?.disconnect(); } catch {}
    }

    const solo = ensureBandSoloNodes();
    let prev = dspInputNode;
    if (solo) {
      dspInputNode.connect(solo.dry);
      dspInputNode.connect(solo.f1);
      prev = solo.out;
    }

    const order = getActiveDspOrder();

    for (const slot of order) {
      if (slot === 'autoeq') {
        const prof = dspPrefs.autoEq;
        if (prof && Array.isArray(prof.filters) && prof.filters.length) {
          if (!autoEqPreampNode) autoEqPreampNode = audioCtx.createGain();
          autoEqPreampNode.gain.value = Math.pow(10, (Number(prof.preamp) || 0) / 20);
          prev.connect(autoEqPreampNode);
          prev = autoEqPreampNode;
          for (const spec of prof.filters) {
            const f = audioCtx.createBiquadFilter();
            f.type = spec.type || 'peaking';
            f.frequency.value = Math.max(20, Math.min(20000, Number(spec.freq) || 1000));
            f.Q.value = Math.max(0.1, Math.min(18, Number(spec.q) || 1.41));
            if (f.gain) f.gain.value = Math.max(-24, Math.min(24, Number(spec.gain) || 0));
            prev.connect(f);
            autoEqFilterNodes.push(f);
            prev = f;
          }
        }
      } else if (slot === 'defizz') {
        if (deFizzActive) {
          for (const spec of DEFIZZ_FILTERS) {
            const f = audioCtx.createBiquadFilter();
            f.type = spec.type;
            f.frequency.value = spec.freq;
            f.Q.value = spec.q;
            if (f.gain && spec.type !== 'lowpass') f.gain.value = spec.gain;
            prev.connect(f);
            deFizzFilterNodes.push(f);
            prev = f;
          }
        }
      } else if (slot === 'convolver') {
        if (dspPrefs.convolverEnabled && convolverBuffer) {
          const conv = ensureConvolverNodes();
          if (conv) {
            prev.connect(conv.input);
            prev = conv.output;
          }
        }
      } else if (pluginDspInserts.has(slot)) {
        const entry = pluginDspInserts.get(slot);
        try {
          if ((!entry.nodes || entry.ctx !== audioCtx) && typeof entry.createNodes === 'function') {
            entry.nodes = entry.createNodes(audioCtx);
            entry.ctx = audioCtx;
          }
          const isOn = typeof entry.isEnabled === 'function' ? Boolean(entry.isEnabled()) : entry.enabled !== false;
          if (isOn && entry.nodes?.input && entry.nodes?.output) {
            prev.connect(entry.nodes.input);
            prev = entry.nodes.output;
          }
        } catch (err) {
          console.warn(`[OmniDeckDSP] Plugin insert "${slot}" error:`, err);
        }
      }
    }

    prev.connect(dspSplitNode);
  }

  window.OmniDeckDSP = {
    getAnalysers: () => ({ left: analyserL || analyser || null, right: analyserR || analyser || null, mono: analyser || null }),
    getPostDspNode: () => postDspSumNode || analyser || null,
    getAudio: () => audio,
    getLimiterReduction: () => (limiterNode ? Number(limiterNode.reduction || 0) : 0),
    getCurrentTrack: () => state?.tracks?.[state.currentIndex] || null,
    applyTrackLoudness(trackPath, metrics) {
      if (!trackPath || !metrics) return false;
      const m = metrics.metrics || metrics.data || metrics;
      const lufs = Number(m.lufs);
      const tp = m.truePeak ?? m.true_peak;
      let matched = false;
      if (Array.isArray(state?.tracks)) {
        for (const t of state.tracks) {
          if (t && t.path === trackPath) {
            if (Number.isFinite(lufs) && lufs < 0) t.lufs = lufs;
            if (tp !== undefined && tp !== null && Number.isFinite(Number(tp))) {
              t.truePeak = Number(tp);
              t.true_peak = Number(tp);
            }
            matched = true;
          }
        }
      }
      if (matched && state?.tracks?.[state.currentIndex]?.path === trackPath) {
        liveRideDb = 0;
        applyReplayGainNode();
        emitDspUpdated();
      }
      return matched;
    },
    setLiveRideDb(db) {
      liveRideDb = Math.max(-14, Math.min(0, Number(db) || 0));
      if (audioCtx && rgGain) {
        const lin = Math.max(0.04, Math.min(2.5, lastBaseRgLin * Math.pow(10, liveRideDb / 20)));
        rgGain.gain.setTargetAtTime(lin, audioCtx.currentTime, 0.22);
      }
      return liveRideDb;
    },
    getLoudnessState() {
      const lg = getLoudnessGuardPrefs();
      return {
        ...lg,
        lastTrimDb: lastLoudnessTrimDb,
        lastSource: lastLoudnessSource,
        liveRideDb,
        reductionDb: limiterNode ? Number(limiterNode.reduction || 0) : 0
      };
    },
    setLoudnessGuard(patch) {
      if (!patch || typeof patch !== 'object') return this.getLoudnessState();
      const cur = getLoudnessGuardPrefs();
      dspPrefs.loudnessGuard = {
        ...cur,
        ...(typeof patch.autoLevel === 'boolean' ? { autoLevel: patch.autoLevel } : {}),
        ...(typeof patch.liveRide === 'boolean' ? { liveRide: patch.liveRide } : {}),
        ...(patch.targetLufs !== undefined ? { targetLufs: Math.max(-24, Math.min(-6, Number(patch.targetLufs) || -14)) } : {}),
        ...(patch.unscannedTrimDb !== undefined ? { unscannedTrimDb: Math.max(-12, Math.min(0, Number(patch.unscannedTrimDb) || 0)) } : {}),
        ...(typeof patch.limiterEnabled === 'boolean' ? { limiterEnabled: patch.limiterEnabled } : {}),
        ...(patch.limiterThreshold !== undefined ? { limiterThreshold: Math.max(-24, Math.min(0, Number(patch.limiterThreshold))) } : {}),
        ...(patch.limiterRatio !== undefined ? { limiterRatio: Math.max(1, Math.min(20, Number(patch.limiterRatio) || 12)) } : {}),
        ...(patch.limiterKnee !== undefined ? { limiterKnee: Math.max(0, Math.min(30, Number(patch.limiterKnee))) } : {}),
        ...(patch.limiterRelease !== undefined ? { limiterRelease: Math.max(0.03, Math.min(0.6, Number(patch.limiterRelease) || 0.15)) } : {})
      };
      saveDspPrefs();
      applyReplayGainNode();
      applyEqNodes(true);
      emitDspUpdated();
      return this.getLoudnessState();
    },
    getAudioContext: () => audioCtx,
    getState() {
      return {
        order: getActiveDspOrder(),
        autoEqName: dspPrefs.autoEq?.name || (dspPrefs.autoEq?.filters?.length ? `${dspPrefs.autoEq.filters.length} bands` : null),
        deFizzMode: dspPrefs.deFizzMode || 'off',
        deFizzActive: Boolean(deFizzActive),
        crossfeed: Boolean(dspPrefs.crossfeed),
        mono: Boolean(dspPrefs.mono),
        balance: Number(dspPrefs.balance || 0),
        convolver: {
          enabled: Boolean(dspPrefs.convolverEnabled),
          mix: Number(dspPrefs.convolverMix ?? 1),
          irName: convolverIrName || '',
          loaded: Boolean(convolverBuffer || convolverPendingBytes)
        },
        inserts: [...pluginDspInserts.values()].map((e) => ({
          id: e.id,
          name: e.name,
          subtitle: typeof e.getSubtitle === 'function' ? String(e.getSubtitle() || '') : String(e.subtitle || ''),
          enabled: typeof e.isEnabled === 'function' ? Boolean(e.isEnabled()) : e.enabled !== false,
          panelId: e.panelId || null
        }))
      };
    },
    registerInsert(def) {
      if (!def || !def.id || typeof def.createNodes !== 'function') return false;
      const id = String(def.id).trim();
      if (!id || DEFAULT_DSP_ORDER.includes(id)) return false;
      if (pluginDspInserts.has(id)) this.unregisterInsert(id);
      const entry = {
        id,
        name: String(def.name || id),
        subtitle: String(def.subtitle || ''),
        panelId: def.panelId ? String(def.panelId) : null,
        enabled: def.enabled !== false,
        createNodes: def.createNodes,
        isEnabled: typeof def.isEnabled === 'function' ? def.isEnabled : null,
        setEnabled: typeof def.setEnabled === 'function' ? def.setEnabled : null,
        getSubtitle: typeof def.getSubtitle === 'function' ? def.getSubtitle : null,
        dispose: typeof def.dispose === 'function' ? def.dispose : null,
        nodes: null,
        ctx: null
      };
      pluginDspInserts.set(id, entry);
      if (!Array.isArray(dspPrefs.dspOrder)) dspPrefs.dspOrder = [...DEFAULT_DSP_ORDER];
      if (!dspPrefs.dspOrder.includes(id)) dspPrefs.dspOrder.push(id);
      rebuildAutoEqChain();
      emitDspUpdated();
      return true;
    },
    unregisterInsert(id) {
      const entry = pluginDspInserts.get(id);
      if (!entry) return false;
      try { entry.nodes?.input?.disconnect(); } catch {}
      try { entry.nodes?.output?.disconnect(); } catch {}
      try { entry.dispose?.(); } catch {}
      pluginDspInserts.delete(id);
      rebuildAutoEqChain();
      emitDspUpdated();
      return true;
    },
    setInsertEnabled(id, enabled) {
      const entry = pluginDspInserts.get(id);
      if (!entry) return false;
      const next = Boolean(enabled);
      entry.enabled = next;
      if (typeof entry.setEnabled === 'function') {
        try { entry.setEnabled(next); } catch {}
      }
      rebuildAutoEqChain();
      emitDspUpdated();
      return true;
    },
    notifyInsertChanged(id, opts = {}) {
      if (!pluginDspInserts.has(id)) return false;
      if (opts?.rebuild) rebuildAutoEqChain();
      emitDspUpdated();
      return true;
    },
    setOrder(newOrder) {
      if (!Array.isArray(newOrder)) return false;
      const allowed = getValidDspSlotIds();
      const valid = newOrder.filter((id) => allowed.includes(id));
      for (const id of allowed) {
        if (!valid.includes(id)) valid.push(id);
      }
      dspPrefs.dspOrder = valid;
      saveDspPrefs();
      rebuildAutoEqChain();
      emitDspUpdated();
      return true;
    },
    setModule(key, value) {
      if (key === 'crossfeed') {
        dspPrefs.crossfeed = Boolean(value);
        applyDspNodes();
      } else if (key === 'mono') {
        dspPrefs.mono = Boolean(value);
        applyDspNodes();
      } else if (key === 'balance') {
        dspPrefs.balance = Math.max(-1, Math.min(1, Number(value) || 0));
        applyDspNodes();
      } else if (key === 'deFizzMode' && ['off', 'auto', 'on'].includes(value)) {
        dspPrefs.deFizzMode = value;
        deFizzActive = isDeFizzEngagedForTrack(state?.tracks?.[state.currentIndex]);
        updateDeFizzUI();
        rebuildAutoEqChain();
      } else if (key === 'convolverEnabled') {
        dspPrefs.convolverEnabled = Boolean(value);
        ensureConvolverNodes();
        rebuildAutoEqChain();
      } else if (key === 'convolverMix') {
        dspPrefs.convolverMix = Math.max(0, Math.min(1, Number(value) || 0));
        ensureConvolverNodes();
      }
      saveDspPrefs();
      emitDspUpdated();
      return true;
    },
    async loadImpulseResponse(arrayBuffer, fileName) {
      if (!arrayBuffer) return { ok: false, error: 'Empty impulse response.' };
      convolverIrName = String(fileName || 'Custom IR');
      if (!audioCtx) {
        convolverPendingBytes = arrayBuffer.slice(0);
        dspPrefs.convolverEnabled = true;
        saveDspPrefs();
        emitDspUpdated();
        return { ok: true, pending: true, irName: convolverIrName };
      }
      try {
        convolverBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
        convolverPendingBytes = null;
        dspPrefs.convolverEnabled = true;
        ensureConvolverNodes();
        rebuildAutoEqChain();
        saveDspPrefs();
        emitDspUpdated();
        return { ok: true, irName: convolverIrName, duration: convolverBuffer.duration, sampleRate: convolverBuffer.sampleRate };
      } catch (err) {
        return { ok: false, error: `Could not decode IR: ${err?.message || err}` };
      }
    },
    clearImpulseResponse() {
      convolverBuffer = null;
      convolverPendingBytes = null;
      convolverIrName = '';
      dspPrefs.convolverEnabled = false;
      if (convolverNode) { try { convolverNode.buffer = null; } catch {} }
      rebuildAutoEqChain();
      saveDspPrefs();
      emitDspUpdated();
      return true;
    },
    getMasterBypass: () => Boolean(masterBypass),
    setMasterBypass(enabled) {
      masterBypass = Boolean(enabled);
      applyMasterBypassNode();
      const b = $('dsp-bypass-badge');
      if (b) b.hidden = !masterBypass;
      emitDspUpdated();
      return masterBypass;
    },
    getEqState() {
      const builtIns = Object.keys(BUILTIN_EQ_PRESETS);
      const customs = Object.keys(eqState.customPresets || {});
      return {
        enabled: Boolean(eqState.enabled),
        preset: eqState.preset || 'Flat',
        presets: [...builtIns, ...customs.filter((k) => !builtIns.includes(k))],
        preamp: Number(eqState.preamp || 0),
        bands: [...(eqState.bands || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0])],
        tilt: Number(eqState.tilt || 0),
        scale: Number(eqState.scale ?? 100),
        glueMode: eqState.glueMode || 'off',
        glueAmount: Number(eqState.glueAmount ?? 25),
        contourMode: eqState.contourMode || 'off'
      };
    },
    setEqPreset(name) {
      const p = BUILTIN_EQ_PRESETS[name] || eqState.customPresets?.[name];
      if (!p) return false;
      eqState.preset = name;
      eqState.preamp = Number(p.preamp || 0);
      eqState.bands = [...p.bands];
      eqState.enabled = true;
      applyEqNodes();
      syncEqUI();
      saveEqState();
      emitDspUpdated();
      return true;
    },
    getAutoEqProfile() {
      if (!dspPrefs.autoEq) return null;
      return {
        name: String(dspPrefs.autoEq.name || 'AutoEQ'),
        preamp: Number(dspPrefs.autoEq.preamp || 0),
        filters: Array.isArray(dspPrefs.autoEq.filters) ? dspPrefs.autoEq.filters.map((f) => ({ ...f })) : []
      };
    },
    setAutoEqProfile(profile) {
      if (!profile) {
        dspPrefs.autoEq = null;
      } else if (typeof profile === 'object' && Array.isArray(profile.filters)) {
        dspPrefs.autoEq = {
          name: String(profile.name || 'AutoEQ'),
          preamp: Number(profile.preamp || 0),
          filters: profile.filters.map((f) => ({ ...f }))
        };
      } else {
        return false;
      }
      saveDspPrefs();
      ensureAudioGraph();
      rebuildAutoEqChain();
      syncDspUi();
      emitDspUpdated();
      return true;
    },
    getAudioSinkId: () => String(deckPrefs.audioSinkId || ''),
    async setAudioSinkId(sinkId) {
      const next = String(sinkId || '');
      deckPrefs.audioSinkId = next;
      bridge.saveDeckPrefs({ audioSinkId: next });
      await applyAudioSink(next);
      emitDspUpdated();
      return next;
    },
    getBpmCrossfadeSync: () => Boolean(deckPrefs.crossfadeBpmSync),
    setBpmCrossfadeSync(enabled) {
      deckPrefs.crossfadeBpmSync = Boolean(enabled);
      bridge.saveDeckPrefs({ crossfadeBpmSync: deckPrefs.crossfadeBpmSync });
      const btn = $('eq-xfade-bpm-btn');
      if (btn) btn.classList.toggle('active', deckPrefs.crossfadeBpmSync);
      emitDspUpdated();
      return deckPrefs.crossfadeBpmSync;
    }
  };

  function applyDspNodes() {
    if (cfDirectL && cfDirectR && cfCrossLtoR && cfCrossRtoL && audioCtx) {
      const now = audioCtx.currentTime;
      if (dspPrefs.mono) {
        cfDirectL.gain.setTargetAtTime(0.5, now, 0.02);
        cfDirectR.gain.setTargetAtTime(0.5, now, 0.02);
        cfCrossLtoR.gain.setTargetAtTime(0.5, now, 0.02);
        cfCrossRtoL.gain.setTargetAtTime(0.5, now, 0.02);
        cfFilterL.frequency.setTargetAtTime(20000, now, 0.02);
        cfFilterR.frequency.setTargetAtTime(20000, now, 0.02);
      } else if (dspPrefs.crossfeed) {
        // BS2B-inspired headphone crossfeed (~700 Hz low-pass opposite-ear blend)
        cfDirectL.gain.setTargetAtTime(0.84, now, 0.02);
        cfDirectR.gain.setTargetAtTime(0.84, now, 0.02);
        cfCrossLtoR.gain.setTargetAtTime(0.28, now, 0.02);
        cfCrossRtoL.gain.setTargetAtTime(0.28, now, 0.02);
        cfFilterL.frequency.setTargetAtTime(700, now, 0.02);
        cfFilterR.frequency.setTargetAtTime(700, now, 0.02);
      } else {
        cfDirectL.gain.setTargetAtTime(1.0, now, 0.02);
        cfDirectR.gain.setTargetAtTime(1.0, now, 0.02);
        cfCrossLtoR.gain.setTargetAtTime(0.0, now, 0.02);
        cfCrossRtoL.gain.setTargetAtTime(0.0, now, 0.02);
      }
    }
    if (balanceNode && audioCtx) {
      balanceNode.pan.setTargetAtTime(dspPrefs.balance || 0, audioCtx.currentTime, 0.02);
    }
  }

  function syncDspUi() {
    const sa = $('dsp-stop-after-btn');
    if (sa) sa.classList.toggle('active', stopAfterCurrent);
    const sl = $('dsp-sleep-btn');
    if (sl) {
      if (sleepEndsAt > Date.now()) {
        const remMin = Math.max(1, Math.ceil((sleepEndsAt - Date.now()) / 60000));
        sl.classList.add('active');
        sl.textContent = `🌙 ${remMin}m`;
      } else {
        sl.classList.remove('active');
        sl.textContent = '🌙';
      }
    }
  }

  function clearSleepTimer() {
    if (sleepIntervalId) { clearInterval(sleepIntervalId); sleepIntervalId = null; }
    sleepMinutes = 0;
    sleepEndsAt = 0;
    sleepFading = false;
    syncDspUi();
  }

  function cycleSleepTimer() {
    const steps = [0, 15, 30, 60];
    const nextMin = steps[(steps.indexOf(sleepMinutes) + 1) % steps.length];
    clearSleepTimer();
    if (!nextMin) {
      showToast('Sleep Timer: Off');
      return;
    }
    sleepMinutes = nextMin;
    sleepEndsAt = Date.now() + nextMin * 60000;
    syncDspUi();
    showToast(`Sleep Timer: Fade out in ${nextMin} min`);
    sleepIntervalId = setInterval(() => {
      const rem = sleepEndsAt - Date.now();
      syncDspUi();
      if (rem <= 10000 && !sleepFading) {
        sleepFading = true;
        if (masterGain && audioCtx) {
          masterGain.gain.cancelScheduledValues(audioCtx.currentTime);
          masterGain.gain.setValueAtTime(masterGain.gain.value, audioCtx.currentTime);
          masterGain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + Math.max(0.5, rem / 1000));
        }
      }
      if (rem <= 0) {
        clearSleepTimer();
        if (audio && !audio.paused) audio.pause();
        if (state) {
          state.isPlaying = false;
          saveState(true, false);
          renderAll();
        }
        setTimeout(() => { if (typeof applyVolumeNodes === 'function') applyVolumeNodes(); }, 250);
        showToast('Sleep Timer finished — playback paused');
      }
    }, 1000);
  }

  function getDeckRgGain(el) {
    return el === deckB ? rgGainB : rgGainA;
  }

  function getDeckXfadeGain(el) {
    return el === deckB ? xfadeGainB : xfadeGainA;
  }

  function applyMasterBypassNode() {
    if (!audioCtx || !wetBypassGain || !dryBypassGain) return;
    const now = audioCtx.currentTime;
    wetBypassGain.gain.setTargetAtTime(masterBypass ? 0.0 : 1.0, now, 0.015);
    dryBypassGain.gain.setTargetAtTime(masterBypass ? 1.0 : 0.0, now, 0.015);
  }

  function cancelActiveCrossfade(immediate = false) {
    xfadeToken++;
    if (xfadeCleanupTimer) {
      clearTimeout(xfadeCleanupTimer);
      xfadeCleanupTimer = null;
    }
    if (xfadeRateTimer) {
      clearInterval(xfadeRateTimer);
      xfadeRateTimer = null;
      try { audio.playbackRate = prefs.playbackRate || 1.0; } catch {}
    }
    const wasActive = xfadeInProgress;
    xfadeInProgress = false;
    if (audioCtx && xfadeGainA && xfadeGainB) {
      const now = audioCtx.currentTime;
      const actG = getDeckXfadeGain(audio);
      const stG = getDeckXfadeGain(standbyAudio);
      try {
        actG.gain.cancelScheduledValues(now);
        actG.gain.setValueAtTime(1.0, now);
      } catch {}
      try {
        stG.gain.cancelScheduledValues(now);
        if (immediate || !wasActive || standbyAudio.paused) {
          stG.gain.setValueAtTime(0.0, now);
        } else {
          stG.gain.setValueAtTime(Math.max(0, stG.gain.value), now);
          stG.gain.linearRampToValueAtTime(0.0, now + 0.025);
        }
      } catch {}
    }
    if (wasActive || !standbyAudio.paused) {
      const outEl = standbyAudio;
      if (immediate || !wasActive) {
        try { outEl.pause(); outEl.currentTime = 0; } catch {}
      } else {
        setTimeout(() => {
          if (outEl === standbyAudio && !xfadeInProgress) {
            try { outEl.pause(); outEl.currentTime = 0; } catch {}
          }
        }, 30);
      }
    }
  }

  function ensureAudioGraph() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return;
    }

    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;

    audioCtx = new Ctx();
    sourceNodeA = audioCtx.createMediaElementSource(deckA);
    sourceNodeB = audioCtx.createMediaElementSource(deckB);

    rgGainA = audioCtx.createGain();
    rgGainB = audioCtx.createGain();
    xfadeGainA = audioCtx.createGain();
    xfadeGainB = audioCtx.createGain();
    xfadeGainA.gain.value = (audio === deckA) ? 1.0 : 0.0;
    xfadeGainB.gain.value = (audio === deckB) ? 1.0 : 0.0;
    rgGain = getDeckRgGain(audio);
    preampGain = audioCtx.createGain();
    eqFilters = EQ_BANDS.map((band) => {
      const f = audioCtx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = band.freq;
      f.Q.value = 1.4;
      f.gain.value = 0;
      return f;
    });

    limiterNode = audioCtx.createDynamicsCompressor();
    limiterNode.knee.value = 6;
    limiterNode.attack.value = 0.003;
    limiterNode.release.value = 0.12;

    analyser = audioCtx.createAnalyser();
    analyser.fftSize = lowSpecActive ? 512 : 2048;
    analyser.smoothingTimeConstant = 0.72;
    freqData = new Uint8Array(analyser.frequencyBinCount);
    timeData = new Uint8Array(analyser.fftSize);

    const splitter = audioCtx.createChannelSplitter(2);
    analyserL = audioCtx.createAnalyser();
    analyserR = audioCtx.createAnalyser();
    analyserL.fftSize = 256;
    analyserR.fftSize = 256;
    timeL = new Uint8Array(analyserL.fftSize);
    timeR = new Uint8Array(analyserR.fftSize);

    masterGain = audioCtx.createGain();

    // Wire dual-deck chain with true click-free Master A/B Bypass split
    preDspSumNode = audioCtx.createGain();
    postDspSumNode = audioCtx.createGain();
    wetBypassGain = audioCtx.createGain();
    dryBypassGain = audioCtx.createGain();
    wetBypassGain.gain.value = masterBypass ? 0.0 : 1.0;
    dryBypassGain.gain.value = masterBypass ? 1.0 : 0.0;

    sourceNodeA.connect(rgGainA);
    rgGainA.connect(xfadeGainA);
    xfadeGainA.connect(preDspSumNode);

    sourceNodeB.connect(rgGainB);
    rgGainB.connect(xfadeGainB);
    xfadeGainB.connect(preDspSumNode);

    preDspSumNode.connect(preampGain);
    preDspSumNode.connect(dryBypassGain);
    dryBypassGain.connect(postDspSumNode);
    let last = preampGain;
    for (const f of eqFilters) {
      last.connect(f);
      last = f;
    }
    dspInputNode = audioCtx.createGain();
    dspSplitNode = audioCtx.createChannelSplitter(2);
    dspMergeNode = audioCtx.createChannelMerger(2);
    cfDirectL = audioCtx.createGain();
    cfDirectR = audioCtx.createGain();
    cfCrossLtoR = audioCtx.createGain();
    cfCrossRtoL = audioCtx.createGain();
    cfFilterL = audioCtx.createBiquadFilter();
    cfFilterR = audioCtx.createBiquadFilter();
    cfFilterL.type = 'lowpass';
    cfFilterR.type = 'lowpass';
    cfFilterL.frequency.value = 700;
    cfFilterR.frequency.value = 700;
    balanceNode = audioCtx.createStereoPanner ? audioCtx.createStereoPanner() : null;

    last.connect(dspInputNode);
    dspSplitNode.connect(cfDirectL, 0);
    dspSplitNode.connect(cfDirectR, 1);
    cfDirectL.connect(dspMergeNode, 0, 0);
    cfDirectR.connect(dspMergeNode, 0, 1);

    dspSplitNode.connect(cfFilterL, 0);
    cfFilterL.connect(cfCrossLtoR);
    cfCrossLtoR.connect(dspMergeNode, 0, 1);

    dspSplitNode.connect(cfFilterR, 1);
    cfFilterR.connect(cfCrossRtoL);
    cfCrossRtoL.connect(dspMergeNode, 0, 0);

    loudnessLowNode = audioCtx.createBiquadFilter();
    loudnessLowNode.type = 'lowshelf';
    loudnessLowNode.frequency.value = 95;
    loudnessLowNode.gain.value = 0;

    loudnessHighNode = audioCtx.createBiquadFilter();
    loudnessHighNode.type = 'highshelf';
    loudnessHighNode.frequency.value = 9500;
    loudnessHighNode.gain.value = 0;

    if (balanceNode) {
      dspMergeNode.connect(balanceNode);
      balanceNode.connect(loudnessLowNode);
    } else {
      dspMergeNode.connect(loudnessLowNode);
    }
    glueDryGain = audioCtx.createGain();
    glueDryGain.gain.value = 1;

    glueDriveGain = audioCtx.createGain();
    glueDriveGain.gain.value = 0;

    glueShaperNode = audioCtx.createWaveShaper();
    glueShaperNode.oversample = '4x';
    glueShaperNode.curve = getGlueCurve('tape');

    glueDcBlockNode = audioCtx.createBiquadFilter();
    glueDcBlockNode.type = 'highpass';
    glueDcBlockNode.frequency.value = 8;
    glueDcBlockNode.Q.value = 0.5;

    glueSilkNode = audioCtx.createBiquadFilter();
    glueSilkNode.type = 'highshelf';
    glueSilkNode.frequency.value = 12000;
    glueSilkNode.gain.value = 0;

    glueWetGain = audioCtx.createGain();
    glueWetGain.gain.value = 0;

    glueSumGain = audioCtx.createGain();
    glueSumGain.gain.value = 1;

    loudnessLowNode.connect(loudnessHighNode);
    loudnessHighNode.connect(glueDryGain);
    glueDryGain.connect(glueSumGain);

    loudnessHighNode.connect(glueDriveGain);
    glueDriveGain.connect(glueShaperNode);
    glueShaperNode.connect(glueDcBlockNode);
    glueDcBlockNode.connect(glueSilkNode);
    glueSilkNode.connect(glueWetGain);
    glueWetGain.connect(glueSumGain);

    glueSumGain.connect(limiterNode);
    rebuildAutoEqChain();
    applyDspNodes();

    limiterNode.connect(wetBypassGain);
    wetBypassGain.connect(postDspSumNode);
    postDspSumNode.connect(analyser);
    postDspSumNode.connect(splitter);
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, 1);
    videoAudioDelayNode = audioCtx.createDelay(0.6);
    analyser.connect(videoAudioDelayNode);
    videoAudioDelayNode.connect(masterGain);
    masterGain.connect(audioCtx.destination);

    // Let masterGain handle volume while keeping both deck elements at unity
    deckA.volume = 1.0;
    deckA.muted = false;
    deckB.volume = 1.0;
    deckB.muted = false;
    applyVolumeNodes();
    applyVideoAudioDelay();
    applyReplayGainNode();
    applyEqNodes();
    applyGlueNodes();
    ensureEqRtaLoop();
    applyAudioSink(deckPrefs.audioSinkId);
    if (convolverPendingBytes && audioCtx) {
      audioCtx.decodeAudioData(convolverPendingBytes.slice(0)).then((buf) => {
        convolverBuffer = buf;
        convolverPendingBytes = null;
        ensureConvolverNodes();
        rebuildAutoEqChain();
        emitDspUpdated();
      }).catch(() => {});
    }
  }

  async function applyAudioSink(sinkId) {
    const target = typeof sinkId === 'string' ? sinkId : '';
    try {
      if (audioCtx && typeof audioCtx.setSinkId === 'function') {
        await audioCtx.setSinkId(target);
      }
    } catch {
      try { if (audioCtx && typeof audioCtx.setSinkId === 'function') await audioCtx.setSinkId(''); } catch {}
    }
    for (const el of [deckA, deckB]) {
      try {
        if (el && typeof el.setSinkId === 'function') {
          await el.setSinkId(target);
        }
      } catch {
        try { if (el && typeof el.setSinkId === 'function') await el.setSinkId(''); } catch {}
      }
    }
  }

  let lastLoudnessTrimDb = 0;
  let lastLoudnessSource = 'off';
  let lastBaseRgLin = 1.0;
  let liveRideDb = 0;

  function getLoudnessGuardPrefs() {
    const def = {
      autoLevel: true,
      liveRide: true,
      targetLufs: -14,
      unscannedTrimDb: 0,
      limiterEnabled: true,
      limiterThreshold: -2.0,
      limiterRatio: 12,
      limiterKnee: 6,
      limiterRelease: 0.15
    };
    const saved = (dspPrefs && typeof dspPrefs.loudnessGuard === 'object' && dspPrefs.loudnessGuard) ? dspPrefs.loudnessGuard : {};
    return { ...def, ...saved };
  }

  function computeReplayGainForTrack(track) {
    const mode = deckPrefs.replayGainMode || 'off';
    const lg = getLoudnessGuardPrefs();
    let lin = 1.0;
    let trimDb = 0;
    let source = 'off';

    if (lg.autoLevel && track) {
      const target = Number(lg.targetLufs ?? -14);
      const trackLufs = Number.isFinite(Number(track.lufs)) && Number(track.lufs) < 0 ? Number(track.lufs) : null;
      const rgDb = typeof track.rgTrackGain === 'number' ? track.rgTrackGain : (typeof track.rgAlbumGain === 'number' ? track.rgAlbumGain : null);
      let gainDb = null;
      if (trackLufs !== null) {
        gainDb = Math.max(-18, Math.min(6, target - trackLufs));
        source = `LUFS (${trackLufs.toFixed(1)})`;
      } else if (rgDb !== null) {
        gainDb = Math.max(-18, Math.min(6, rgDb + (target + 18)));
        source = 'ReplayGain';
      } else {
        gainDb = Number(lg.unscannedTrimDb || 0);
        source = 'Unscanned';
      }
      lin = Math.pow(10, gainDb / 20);
      const tpDb = Number.isFinite(Number(track.truePeak ?? track.true_peak)) ? Number(track.truePeak ?? track.true_peak) : null;
      if (tpDb !== null) {
        const tpLin = Math.pow(10, tpDb / 20);
        if (tpLin > 0 && lin * tpLin > 0.98) lin = 0.98 / tpLin;
      }
      lin = Math.max(0.05, Math.min(2.5, lin));
      trimDb = 20 * Math.log10(lin);
    } else if (mode !== 'off' && track) {
      let gainDb = null;
      let peak = null;
      if (mode === 'album') {
        gainDb = typeof track.rgAlbumGain === 'number' ? track.rgAlbumGain : (typeof track.rgTrackGain === 'number' ? track.rgTrackGain : null);
        peak = typeof track.rgAlbumPeak === 'number' ? track.rgAlbumPeak : (typeof track.rgTrackPeak === 'number' ? track.rgTrackPeak : null);
      } else {
        gainDb = typeof track.rgTrackGain === 'number' ? track.rgTrackGain : (typeof track.rgAlbumGain === 'number' ? track.rgAlbumGain : null);
        peak = typeof track.rgTrackPeak === 'number' ? track.rgTrackPeak : (typeof track.rgAlbumPeak === 'number' ? track.rgAlbumPeak : null);
      }
      if (gainDb !== null) {
        const preampDb = Number(deckPrefs.replayGainPreamp || 0);
        lin = Math.pow(10, (gainDb + preampDb) / 20);
        if (deckPrefs.replayGainPreventClip !== false && peak && peak > 0 && lin * peak > 1.0) {
          lin = 1.0 / peak;
        }
        lin = Math.max(0.05, Math.min(4.0, lin));
        trimDb = 20 * Math.log10(lin);
        source = 'RG';
      } else {
        const untaggedDb = Number(deckPrefs.replayGainUntaggedPreamp || 0);
        lin = Math.pow(10, untaggedDb / 20);
        lin = Math.max(0.05, Math.min(4.0, lin));
        trimDb = 20 * Math.log10(lin);
        source = 'RG-untagged';
      }
    }
    return { lin, trimDb, source };
  }

  function applyReplayGainNode() {
    rgGain = getDeckRgGain(audio);
    if (!audioCtx || !rgGain) return;
    const track = state?.tracks?.[state.currentIndex];
    const { lin, trimDb, source } = computeReplayGainForTrack(track);
    lastLoudnessTrimDb = trimDb;
    lastLoudnessSource = source;
    lastBaseRgLin = lin;
    liveRideDb = 0;
    rgGain.gain.setTargetAtTime(lin, audioCtx.currentTime, 0.03);
  }

  window.__applyDeckAudioPrefs = (patch) => {
    if (!patch || typeof patch !== 'object') return;
    Object.assign(deckPrefs, patch);
    if ('audioSinkId' in patch) applyAudioSink(deckPrefs.audioSinkId);
    if ('replayGainMode' in patch || 'replayGainPreamp' in patch || 'replayGainUntaggedPreamp' in patch || 'replayGainPreventClip' in patch) {
      applyReplayGainNode();
    }
  };

  const CONTOUR_MODES = ['off', 'auto', 'mild', 'deep'];
  let sysVolumeInfo = { supported: false, volume: 1.0, muted: false, source: 'none' };
  let sysVolumeWired = false;

  function getContourMode() {
    if (CONTOUR_MODES.includes(eqState.contourMode)) return eqState.contourMode;
    if (eqState.loudness) return 'auto';
    return 'off';
  }

  function computeLoudnessContourDb() {
    const mode = getContourMode();
    if (mode === 'off' || prefs.muted || (mode === 'auto' && sysVolumeInfo.supported && sysVolumeInfo.muted)) {
      return { lowDb: 0, highDb: 0 };
    }
    if (mode === 'mild') return { lowDb: 3.5, highDb: 1.5 };
    if (mode === 'deep') return { lowDb: 6.5, highDb: 2.8 };

    // AUTO: combine KDE/PipeWire cubic volume (60*log10) + OmniDeck app slider (20*log10)
    let attenDb = 0;
    const appVol = Math.max(0, Math.min(1, Number(prefs.volume ?? 0.85)));
    if (sysVolumeInfo.supported) {
      const sysVol = Math.max(0.01, Math.min(1.5, Number(sysVolumeInfo.volume ?? 1.0)));
      const sysRef = 0.75; // 75% KDE volume = reference flat; turning down blooms contour
      if (sysVol < sysRef) {
        attenDb += 60 * Math.log10(sysRef / sysVol);
      }
      if (appVol < 0.85 && appVol > 0.001) {
        attenDb += 20 * Math.log10(0.85 / appVol);
      }
    } else {
      const appRef = 0.80;
      if (appVol < appRef && appVol > 0.001) {
        attenDb += 20 * Math.log10(appRef / appVol);
      }
    }
    if (attenDb <= 0.1) return { lowDb: 0, highDb: 0 };
    return {
      lowDb: Math.min(8.5, attenDb * 0.30),
      highDb: Math.min(3.5, attenDb * 0.125)
    };
  }

  function syncLoudnessBtn() {
    const btn = $('eq-contour-btn');
    if (!btn) return;
    const mode = getContourMode();
    const on = mode !== 'off';
    btn.classList.toggle('active', on);
    const { lowDb, highDb } = computeLoudnessContourDb();
    const appPct = Math.round(Math.max(0, Math.min(1, Number(prefs.volume ?? 0.85))) * 100);
    const sysText = sysVolumeInfo.supported
      ? `KDE: ${sysVolumeInfo.muted ? 'MUTED' : Math.round(sysVolumeInfo.volume * 100) + '%'} • App: ${appPct}%`
      : `App: ${appPct}%`;
    btn.title = `Fletcher–Munson Contour (${mode.toUpperCase()} • ${sysText} • +${lowDb.toFixed(1)} dB low / +${highDb.toFixed(1)} dB high) — Click to cycle: OFF → AUTO → MILD → DEEP`;
    if (!on) {
      btn.textContent = 'CONTOUR';
      return;
    }
    const tag = mode.toUpperCase();
    btn.textContent = lowDb >= 0.05 ? `CONTOUR ${tag} (+${lowDb.toFixed(1)}dB)` : `CONTOUR ${tag} (FLAT)`;
  }

  function applyLoudnessContour(smooth = false) {
    const { lowDb, highDb } = computeLoudnessContourDb();
    if (audioCtx && loudnessLowNode && loudnessHighNode) {
      const now = audioCtx.currentTime;
      const tau = smooth ? 0.05 : 0.025;
      loudnessLowNode.gain.setTargetAtTime(lowDb, now, tau);
      loudnessHighNode.gain.setTargetAtTime(highDb, now, tau);
    }
    syncLoudnessBtn();
  }

  function initSystemVolumeSync() {
    if (sysVolumeWired) return;
    sysVolumeWired = true;
    const onUpdate = (info) => {
      if (!info || typeof info !== 'object') return;
      sysVolumeInfo = {
        supported: Boolean(info.supported),
        volume: Number(info.volume ?? 1.0),
        muted: Boolean(info.muted),
        source: info.source || 'none'
      };
      applyLoudnessContour(true);
    };
    if (typeof bridge.onSystemVolume === 'function') {
      bridge.onSystemVolume(onUpdate);
    }
    if (typeof bridge.getSystemVolume === 'function') {
      bridge.getSystemVolume().then(onUpdate).catch(() => {});
    }
  }

  const GLUE_MODES = ['off', 'tape', 'tube', 'console'];
  const GLUE_DOMAIN = 4.0;
  const GLUE_CURVE_CACHE = {};

  function getGlueCurve(mode) {
    const key = (mode === 'tube' || mode === 'console') ? mode : 'tape';
    if (GLUE_CURVE_CACHE[key]) return GLUE_CURVE_CACHE[key];
    const n = 8192;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = (i * 2) / (n - 1) - 1;
      const s = u * GLUE_DOMAIN;
      let y = 0;
      if (key === 'tape') {
        // Symmetric odd-harmonic soft saturation: y(0)=0, dy/ds(0)=1
        y = Math.tanh(s);
      } else if (key === 'tube') {
        // Asymmetric biased tanh (warm 2nd + soft 3rd): y(0)=0, dy/ds(0)=1
        const bias = 0.24;
        const y0 = Math.tanh(bias);
        const slope0 = 1 - y0 * y0;
        y = (Math.tanh(s + bias) - y0) / slope0;
      } else {
        // Console transformer sheen (gentle asymmetric atan): y(0)=0, dy/ds(0)=1
        const c = 0.75;
        const bias = 0.12;
        const y0 = Math.atan(c * bias);
        const slope0 = c / (1 + (c * bias) * (c * bias));
        y = (Math.atan(c * (s + bias)) - y0) / slope0;
      }
      curve[i] = y;
    }
    GLUE_CURVE_CACHE[key] = curve;
    return curve;
  }

  function getGlueMode() {
    return GLUE_MODES.includes(eqState.glueMode) ? eqState.glueMode : 'off';
  }

  function syncGlueUI() {
    const btn = $('eq-glue-btn');
    const wrap = $('eq-glue-wrap');
    const range = $('eq-glue-range');
    const lbl = $('eq-glue-val');
    const mode = getGlueMode();
    const amt = Math.max(0, Math.min(100, Math.round(Number(eqState.glueAmount ?? 25))));
    const on = mode !== 'off';
    if (btn) {
      btn.classList.toggle('active', on);
      btn.textContent = on ? `GLUE ${mode.toUpperCase()}` : 'GLUE';
      const desc = mode === 'tape'
        ? 'Tape: symmetric odd harmonics, tight lows & soft transient rounding'
        : mode === 'tube'
          ? 'Tube: asymmetric even 2nd harmonics, warm vocal/bass depth'
          : mode === 'console'
            ? 'Console: ultra-subtle low-order preamp sheen + air'
            : 'Bypassed (bit-transparent dry path)';
      btn.title = `4x Oversampled Analog Glue (${mode.toUpperCase()}${on ? ` • ${amt}%` : ''}) — ${desc}. Click to cycle: OFF → TAPE → TUBE → CONSOLE`;
    }
    if (wrap) wrap.style.display = on ? '' : 'none';
    if (range) range.value = String(amt);
    if (lbl) lbl.textContent = `${amt}%`;
  }

  function applyGlueNodes(smooth = false) {
    const mode = getGlueMode();
    const amt = Math.max(0, Math.min(100, Number(eqState.glueAmount ?? 25))) / 100;
    const active = mode !== 'off' && amt > 0.001;

    if (audioCtx && glueDryGain && glueDriveGain && glueShaperNode && glueSilkNode && glueWetGain) {
      const now = audioCtx.currentTime;
      const tau = smooth ? 0.04 : 0.015;
      if (!active) {
        glueDryGain.gain.setTargetAtTime(1, now, tau);
        glueDriveGain.gain.setTargetAtTime(0, now, tau);
        glueWetGain.gain.setTargetAtTime(0, now, tau);
        glueSilkNode.gain.setTargetAtTime(0, now, tau);
      } else {
        const nextCurve = getGlueCurve(mode);
        if (glueShaperNode.curve !== nextCurve) {
          glueShaperNode.curve = nextCurve;
        }
        let drive = 1;
        let wetMix = 0;
        let silkFreq = 12000;
        let silkDb = 0;
        let makeupSlope = 0.08;

        if (mode === 'tape') {
          drive = 0.8 + 2.0 * amt;
          wetMix = 0.25 + 0.65 * amt;
          silkFreq = 11500;
          silkDb = -2.2 * amt;
          makeupSlope = 0.085;
        } else if (mode === 'tube') {
          drive = 0.7 + 1.9 * amt;
          wetMix = 0.25 + 0.65 * amt;
          silkFreq = 13000;
          silkDb = -1.0 * amt;
          makeupSlope = 0.075;
        } else {
          drive = 0.6 + 1.5 * amt;
          wetMix = 0.30 + 0.60 * amt;
          silkFreq = 14000;
          silkDb = 0.6 * amt;
          makeupSlope = 0.05;
        }

        const makeup = 1 + makeupSlope * Math.max(0, drive - 1);
        const wetGain = (wetMix / drive) * makeup;
        const dryGain = 1 - wetMix;

        glueDriveGain.gain.setTargetAtTime(drive / GLUE_DOMAIN, now, tau);
        glueWetGain.gain.setTargetAtTime(wetGain, now, tau);
        glueDryGain.gain.setTargetAtTime(dryGain, now, tau);
        glueSilkNode.frequency.setTargetAtTime(silkFreq, now, tau);
        glueSilkNode.gain.setTargetAtTime(silkDb, now, tau);
      }
    }
    syncGlueUI();
  }

  function applyVolumeNodes() {
    const vol = prefs.muted ? 0 : Math.max(0, Math.min(1, Number(prefs.volume ?? 0.85)));
    if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(vol, audioCtx.currentTime, 0.012);
    } else {
      audio.volume = vol;
      audio.muted = Boolean(prefs.muted);
    }
    applyLoudnessContour();
  }

  function getAlbumPinKey(track) {
    if (!track) return '';
    const artist = String(track.artist || '').trim().toLowerCase();
    const album = String(track.albumTitle || track.album || '').trim().toLowerCase();
    if (!album && !artist) return '';
    return `${artist}::${album || String(track.title || '').trim().toLowerCase()}`;
  }

  function pickAutoEqPreset(genreText, customMap = {}) {
    const raw = String(genreText || '').trim();
    if (!raw) return 'Flat';
    const lower = raw.toLowerCase();

    // 1. User-defined plain-text/substring overrides (safe, no raw regex footguns)
    if (customMap && typeof customMap === 'object') {
      for (const [needle, presetName] of Object.entries(customMap)) {
        const key = String(needle || '').trim().toLowerCase();
        if (!key) continue;
        if (lower.includes(key) && (BUILTIN_EQ_PRESETS[presetName] || eqState.customPresets?.[presetName])) {
          return presetName;
        }
      }
    }

    // 3. Token-aware scoring across comma / slash / pipe / semicolon genre lists
    const tokens = lower.split(/[,/|;]+/).map((t) => t.trim()).filter(Boolean);
    const scores = new Map();
    for (const tok of tokens) {
      const rule = AUTO_EQ_GENRE_RULES.find((r) => r.re.test(tok));
      if (rule) scores.set(rule.preset, (scores.get(rule.preset) || 0) + 2);
    }
    if (scores.size) {
      return [...scores.entries()].sort((a, b) => b[1] - a[1])[0][0];
    }

    const fallbackRule = AUTO_EQ_GENRE_RULES.find((r) => r.re.test(lower));
    return fallbackRule ? fallbackRule.preset : 'Flat';
  }

  const libGenreByPath = new Map();
  const libGenreByKey = new Map();

  function ingestLibraryGenres(snap) {
    if (!snap || !Array.isArray(snap.tracks)) return;
    libGenreByPath.clear();
    libGenreByKey.clear();
    for (const t of snap.tracks) {
      const g = String(t.genre || '').trim();
      if (!g) continue;
      if (t.path) libGenreByPath.set(t.path, g);
      const k = `${String(t.artist || '').trim().toLowerCase()}::${String(t.title || '').trim().toLowerCase()}`;
      if (k !== '::') libGenreByKey.set(k, g);
    }
    // Warm PMI Genre Graph on library load so Auto-EQ can use 1-hop neighbors immediately
    try {
      if (typeof buildLibraryGenreGraph === 'function') buildLibraryGenreGraph(snap.tracks);
    } catch { /* ignore */ }
    if (typeof renderQueue === 'function') renderQueue();
    if (state?.tracks?.[state.currentIndex]) {
      applyAutoEqForTrack(state.tracks[state.currentIndex]);
    }
  }

  function resolveTrackGenre(track) {
    if (!track) return '';
    const direct = String(track.genre || (Array.isArray(track.genres) ? track.genres.join(', ') : '') || '').trim();
    if (direct) return direct;
    const p = track.localPath || track.filePath || track.path;
    if (p && libGenreByPath.has(p)) return libGenreByPath.get(p);
    const k = `${String(track.artist || '').trim().toLowerCase()}::${String(track.title || '').trim().toLowerCase()}`;
    if (k !== '::' && libGenreByKey.has(k)) return libGenreByKey.get(k);
    return '';
  }

  if (bridge?.library?.getSnapshot) {
    Promise.resolve(bridge.library.getSnapshot()).then(ingestLibraryGenres).catch(() => {});
  }
  if (bridge?.library?.onUpdated) {
    bridge.library.onUpdated(ingestLibraryGenres);
  }

  function resolveSmartAutoEqTarget(genreText, customMap = {}) {
    const raw = String(genreText || '').trim();
    const flat = BUILTIN_EQ_PRESETS.Flat || { preamp: 0, bands: [0,0,0,0,0,0,0,0,0,0] };
    const getCurve = (name) => eqState.customPresets?.[name] || BUILTIN_EQ_PRESETS[name] || null;
    if (!raw) return { preset: 'Flat', preamp: Number(flat.preamp || 0), bands: [...flat.bands], detail: 'Flat' };

    const lower = raw.toLowerCase();

    // 1. User-defined overrides always win cleanly
    if (customMap && typeof customMap === 'object') {
      for (const [needle, presetName] of Object.entries(customMap)) {
        const key = String(needle || '').trim().toLowerCase();
        const curve = key && lower.includes(key) ? getCurve(presetName) : null;
        if (curve) {
          return { preset: presetName, preamp: Number(curve.preamp || 0), bands: [...curve.bands], detail: `${presetName} (custom rule)` };
        }
      }
    }

    const tokens = lower.split(/[,/|;]+/).map((t) => t.trim().replace(/\s+/g, ' ')).filter(Boolean);
    const weights = new Map(); // presetName -> weight
    let viaGraph = false;
    let graphHint = '';

    for (const tok of tokens) {
      const rule = AUTO_EQ_GENRE_RULES.find((r) => r.re.test(tok));
      if (rule && getCurve(rule.preset)) {
        weights.set(rule.preset, (weights.get(rule.preset) || 0) + 1.0);
      }
    }

    // 2. If no direct rule matched, fall back to 1-hop neighbors in the library PMI Genre Graph
    if (!weights.size) {
      try {
        const graphNeighbors = (typeof djGraphCache !== 'undefined' && djGraphCache?.neighbors) ? djGraphCache.neighbors : null;
        if (graphNeighbors && graphNeighbors.size) {
          for (const tok of tokens) {
            const nbrs = graphNeighbors.get(tok);
            if (!nbrs) continue;
            for (const [nTok, pmiW] of nbrs.entries()) {
              const rule = AUTO_EQ_GENRE_RULES.find((r) => r.re.test(nTok));
              if (rule && getCurve(rule.preset)) {
                weights.set(rule.preset, (weights.get(rule.preset) || 0) + pmiW);
                if (!graphHint) graphHint = `${nTok} -> ${rule.preset}`;
                viaGraph = true;
              }
            }
          }
        }
      } catch { /* ignore */ }
    }

    // 3. Whole-string fallback
    if (!weights.size) {
      const fallbackRule = AUTO_EQ_GENRE_RULES.find((r) => r.re.test(lower));
      if (fallbackRule && getCurve(fallbackRule.preset)) {
        weights.set(fallbackRule.preset, 1.0);
      }
    }

    if (!weights.size) {
      return { preset: 'Flat', preamp: Number(flat.preamp || 0), bands: [...flat.bands], detail: 'Flat' };
    }

    const ranked = [...weights.entries()].sort((a, b) => b[1] - a[1]);
    const applyHeadroom = (bands, basePreamp) => {
      const maxBoost = Math.max(0, ...bands);
      if (maxBoost <= 1.5) return Math.round(basePreamp * 10) / 10;
      const autoCut = -Math.min(6, Math.round(maxBoost * 0.55 * 10) / 10);
      return Math.round(Math.min(basePreamp, autoCut) * 10) / 10;
    };

    if (ranked.length === 1) {
      const [name] = ranked[0];
      const c = getCurve(name) || flat;
      const bands = [...c.bands];
      return {
        preset: name,
        preamp: applyHeadroom(bands, Number(c.preamp || 0)),
        bands,
        detail: viaGraph ? `${name} (via graph: ${graphHint})` : name
      };
    }

    // Multi-genre weighted blend across top 3 matched curves
    const top = ranked.slice(0, 3);
    const totalW = top.reduce((sum, [, w]) => sum + w, 0) || 1;
    const blendedBands = new Array(10).fill(0);
    let blendedPre = 0;

    for (const [name, w] of top) {
      const c = getCurve(name) || flat;
      const share = w / totalW;
      blendedPre += Number(c.preamp || 0) * share;
      for (let i = 0; i < 10; i++) {
        blendedBands[i] += Number(c.bands[i] || 0) * share;
      }
    }
    const roundedBands = blendedBands.map((v) => Math.round(v * 10) / 10);
    const namesLabel = top.map(([n]) => n).join(' + ');
    return {
      preset: 'Custom',
      preamp: applyHeadroom(roundedBands, blendedPre),
      bands: roundedBands,
      detail: viaGraph ? `Graph Blend: ${namesLabel}` : `Blend: ${namesLabel}`
    };
  }

  function applyAutoEqForTrack(track) {
    if (!eqState.autoEq || !track) return;
    if (deckPrefs.contextDspAutoSwitch && (isTrackVideoCandidate(track) || isActiveVideoElement())) return;
    const pins = eqState.albumPins || {};
    const key = getAlbumPinKey(track);
    if (key && pins[key]) {
      const pin = pins[key];
      eqState.preset = pin.preset || 'Custom';
      eqState.preamp = Number(pin.preamp || 0);
      eqState.bands = Array.isArray(pin.bands) && pin.bands.length === 10 ? [...pin.bands] : [0,0,0,0,0,0,0,0,0,0];
      applyEqNodes(true);
      syncEqUI();
      return;
    }

    const genreText = resolveTrackGenre(track);
    if (genreText && !track.genre) track.genre = genreText;
    const target = resolveSmartAutoEqTarget(genreText, eqState.customGenreMap);
    const sameBands = Array.isArray(eqState.bands) && eqState.bands.length === 10
      && target.bands.every((v, i) => Math.abs(Number(eqState.bands[i]) - Number(v)) < 0.05);
    const autoBtn = $('eq-auto-btn');
    if (autoBtn && target.detail) {
      autoBtn.title = `Genre Auto-EQ active: ${target.detail}`;
    }
    if (eqState.preset === target.preset && Math.abs(Number(eqState.preamp || 0) - target.preamp) < 0.05 && sameBands) return;
    eqState.preset = target.preset;
    eqState.preamp = Number(target.preamp || 0);
    eqState.bands = [...target.bands];
    applyEqNodes(true);
    syncEqUI();
  }

  function resolveEqPresetByName(name) {
    const key = String(name || '').trim();
    if (!key) return null;
    const p = BUILTIN_EQ_PRESETS[key] || eqState.customPresets?.[key];
    if (!p || !Array.isArray(p.bands) || p.bands.length !== 10) return null;
    return {
      name: key,
      preamp: Number(p.preamp || 0),
      bands: p.bands.map((v) => Number(v || 0))
    };
  }

  function applyContextDspForTrack(track, forceReapply = false) {
    const applyAll = () => {
      applyEqNodes(true);
      applyDspNodes();
      applyGlueNodes(true);
      syncEqUI();
      emitDspUpdated();
    };

    if (!deckPrefs.contextDspAutoSwitch) {
      if (savedMusicDspSnapshot) {
        const snap = savedMusicDspSnapshot;
        savedMusicDspSnapshot = null;
        eqState.preset = snap.preset;
        eqState.preamp = snap.preamp;
        eqState.bands = [...snap.bands];
        eqState.enabled = snap.enabled;
        eqState.glueMode = snap.glueMode;
        dspPrefs.crossfeed = snap.crossfeed;
        activeMediaDspContext = 'music';
        applyAll();
      } else {
        activeMediaDspContext = 'music';
      }
      return activeMediaDspContext;
    }

    const nextCtx = (isTrackVideoCandidate(track) || isActiveVideoElement()) ? 'video' : 'music';
    const prevCtx = activeMediaDspContext;
    if (!forceReapply && nextCtx === prevCtx) {
      return activeMediaDspContext;
    }

    if (nextCtx === 'video') {
      if (!savedMusicDspSnapshot) {
        savedMusicDspSnapshot = {
          preset: eqState.preset || 'Flat',
          preamp: Number(eqState.preamp || 0),
          bands: Array.isArray(eqState.bands) && eqState.bands.length === 10
            ? [...eqState.bands]
            : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          enabled: Boolean(eqState.enabled),
          crossfeed: Boolean(dspPrefs.crossfeed),
          glueMode: eqState.glueMode || 'off'
        };
      }
      const vidPreset = resolveEqPresetByName(deckPrefs.contextVideoEqPreset);
      if (vidPreset) {
        eqState.preset = vidPreset.name;
        eqState.preamp = vidPreset.preamp;
        eqState.bands = [...vidPreset.bands];
        eqState.enabled = true;
      } else {
        eqState.preset = savedMusicDspSnapshot.preset;
        eqState.preamp = savedMusicDspSnapshot.preamp;
        eqState.bands = [...savedMusicDspSnapshot.bands];
        eqState.enabled = savedMusicDspSnapshot.enabled;
      }
      dspPrefs.crossfeed = deckPrefs.contextVideoBypassCrossfeed !== false
        ? false
        : savedMusicDspSnapshot.crossfeed;
      eqState.glueMode = deckPrefs.contextVideoDisableGlue !== false
        ? 'off'
        : savedMusicDspSnapshot.glueMode;
      activeMediaDspContext = 'video';
      applyAll();
      if (prevCtx !== 'video') {
        showToast('Video DSP profile active');
      }
      return activeMediaDspContext;
    }

    // Transitioning to or reapplying music context
    if (savedMusicDspSnapshot) {
      const snap = savedMusicDspSnapshot;
      savedMusicDspSnapshot = null;
      eqState.preset = snap.preset;
      eqState.preamp = snap.preamp;
      eqState.bands = [...snap.bands];
      eqState.enabled = snap.enabled;
      dspPrefs.crossfeed = snap.crossfeed;
      eqState.glueMode = snap.glueMode;
    }
    const musicPreset = resolveEqPresetByName(deckPrefs.contextMusicEqPreset);
    if (musicPreset && (prevCtx === 'video' || forceReapply)) {
      eqState.preset = musicPreset.name;
      eqState.preamp = musicPreset.preamp;
      eqState.bands = [...musicPreset.bands];
      eqState.enabled = true;
    }
    activeMediaDspContext = 'music';
    applyAll();
    if (prevCtx === 'video') {
      showToast('Music DSP profile restored');
    }
    return activeMediaDspContext;
  }

  window.OmniDeckContextDSP = {
    getContext: () => activeMediaDspContext,
    getPrefs: () => ({
      contextDspAutoSwitch: Boolean(deckPrefs.contextDspAutoSwitch),
      contextMusicEqPreset: String(deckPrefs.contextMusicEqPreset || ''),
      contextVideoEqPreset: String(deckPrefs.contextVideoEqPreset || 'Podcast / Speech'),
      contextVideoBypassCrossfeed: deckPrefs.contextVideoBypassCrossfeed !== false,
      contextVideoDisableGlue: deckPrefs.contextVideoDisableGlue !== false
    }),
    reapply: () => applyContextDspForTrack(state?.tracks?.[state.currentIndex] || null, true)
  };

  const EQ_RMS_FREQS = (() => {
    const arr = new Float32Array(64);
    const fMin = 80;
    const fMax = 8000;
    const ratio = fMax / fMin;
    for (let i = 0; i < arr.length; i++) {
      arr[i] = fMin * Math.pow(ratio, i / (arr.length - 1));
    }
    return arr;
  })();

  function getEffectiveBandDb(idx) {
    if (!eqState.enabled) return 0;
    const raw = Number(eqState.bands[idx] || 0);
    const scale = Math.max(0, Math.min(2, Number(eqState.scale ?? 100) / 100));
    const tilt = Math.max(-6, Math.min(6, Number(eqState.tilt || 0)));
    const freq = EQ_BANDS[idx]?.freq || 1000;
    const tiltOffset = tilt * (Math.log2(freq / 1000) / 4.0);
    return Math.max(-18, Math.min(18, raw * scale + tiltOffset));
  }

  function computeEqAutoGainDb() {
    if (!eqState.enabled || !eqState.autoGain) return 0;
    const fs = audioCtx?.sampleRate || 48000;
    const Q = 1.4;
    const coeffs = [];
    for (let idx = 0; idx < EQ_BANDS.length; idx++) {
      const db = getEffectiveBandDb(idx);
      if (Math.abs(db) < 0.05) continue;
      const A = Math.pow(10, db / 40);
      const w0 = (2 * Math.PI * EQ_BANDS[idx].freq) / fs;
      if (w0 <= 0 || w0 >= Math.PI) continue;
      const alpha = Math.sin(w0) / (2 * Q);
      const cosW0 = Math.cos(w0);
      coeffs.push({
        b0: 1 + alpha * A,
        b1: -2 * cosW0,
        b2: 1 - alpha * A,
        a0: 1 + alpha / A,
        a1: -2 * cosW0,
        a2: 1 - alpha / A
      });
    }
    if (!coeffs.length) return 0;

    let energySum = 0;
    const n = EQ_RMS_FREQS.length;
    for (let k = 0; k < n; k++) {
      const w = (2 * Math.PI * EQ_RMS_FREQS[k]) / fs;
      const c1 = Math.cos(w);
      const s1 = Math.sin(w);
      const c2 = 2 * c1 * c1 - 1;
      const s2 = 2 * s1 * c1;
      let magSq = 1;
      for (let j = 0; j < coeffs.length; j++) {
        const c = coeffs[j];
        const nr = c.b0 + c.b1 * c1 + c.b2 * c2;
        const ni = -c.b1 * s1 - c.b2 * s2;
        const dr = c.a0 + c.a1 * c1 + c.a2 * c2;
        const di = -c.a1 * s1 - c.a2 * s2;
        const denom = dr * dr + di * di;
        if (denom > 1e-12) magSq *= (nr * nr + ni * ni) / denom;
      }
      energySum += magSq;
    }
    const avgEnergy = energySum / n;
    if (!(avgEnergy > 0)) return 0;
    return Math.max(-12, Math.min(6, -10 * Math.log10(avgEnergy)));
  }

  function applyEqNodes(smooth = false) {
    if (!audioCtx || !preampGain || !eqFilters.length || !limiterNode) return;
    const now = audioCtx.currentTime;
    const tau = smooth ? 0.08 : 0.015;
    const enabled = Boolean(eqState.enabled);

    const autoGainDb = computeEqAutoGainDb();
    const preDb = enabled ? (Number(eqState.preamp || 0) + autoGainDb) : 0;
    const linPre = Math.pow(10, preDb / 20);
    preampGain.gain.setTargetAtTime(linPre, now, tau);

    eqFilters.forEach((f, idx) => {
      const db = getEffectiveBandDb(idx);
      f.gain.setTargetAtTime(db, now, tau);
    });

    const lg = getLoudnessGuardPrefs();
    if (lg.limiterEnabled || eqState.limiter) {
      const thr = lg.limiterEnabled ? Number(lg.limiterThreshold ?? -2.0) : -1.2;
      const rat = lg.limiterEnabled ? Number(lg.limiterRatio ?? 12) : 12;
      const kn = lg.limiterEnabled ? Number(lg.limiterKnee ?? 6) : 6;
      const rel = lg.limiterEnabled ? Number(lg.limiterRelease ?? 0.15) : 0.12;
      limiterNode.threshold.setTargetAtTime(thr, now, 0.02);
      limiterNode.ratio.setTargetAtTime(rat, now, 0.02);
      limiterNode.knee.setTargetAtTime(kn, now, 0.02);
      limiterNode.release.setTargetAtTime(rel, now, 0.02);
    } else {
      limiterNode.threshold.setTargetAtTime(0, now, 0.02);
      limiterNode.ratio.setTargetAtTime(1, now, 0.02);
    }
  }

  function saveEqState() {
    bridge.setStore(EQ_KEY, eqState);
  }

  function getActiveEqSlot() {
    return eqState.activeSlot === 'B' ? 'B' : 'A';
  }

  function captureEqSlotSnapshot() {
    return {
      preset: eqState.preset || 'Custom',
      preamp: Number(eqState.preamp || 0),
      bands: EQ_BANDS.map((_, i) => Number(eqState.bands[i] || 0)),
      tilt: Number(eqState.tilt || 0),
      scale: Number(eqState.scale ?? 100)
    };
  }

  function syncEqSlotUI() {
    const slot = getActiveEqSlot();
    const btnA = $('eq-slot-a-btn');
    const btnB = $('eq-slot-b-btn');
    const copyBtn = $('eq-slot-copy-btn');
    if (btnA) btnA.classList.toggle('active', slot === 'A');
    if (btnB) btnB.classList.toggle('active', slot === 'B');
    if (copyBtn && !copyBtn.dataset.flash) {
      copyBtn.textContent = slot === 'A' ? 'A→B' : 'B→A';
      copyBtn.title = slot === 'A'
        ? 'Copy current A curve/Tilt/Scale into Slot B'
        : 'Copy current B curve/Tilt/Scale into Slot A';
    }
  }

  function switchEqSlot(target) {
    const cur = getActiveEqSlot();
    const next = target === 'B' ? 'B' : 'A';
    if (cur === next) return;
    eqState.slots = eqState.slots && typeof eqState.slots === 'object' ? eqState.slots : { A: null, B: null };
    eqState.slots[cur] = captureEqSlotSnapshot();
    const loaded = eqState.slots[next] || captureEqSlotSnapshot();
    eqState.slots[next] = {
      preset: loaded.preset || 'Custom',
      preamp: Number(loaded.preamp || 0),
      bands: EQ_BANDS.map((_, i) => Number(loaded.bands?.[i] || 0)),
      tilt: Number(loaded.tilt || 0),
      scale: Number(loaded.scale ?? 100)
    };
    eqState.activeSlot = next;
    eqState.preset = eqState.slots[next].preset;
    eqState.preamp = eqState.slots[next].preamp;
    eqState.bands = [...eqState.slots[next].bands];
    eqState.tilt = eqState.slots[next].tilt;
    eqState.scale = eqState.slots[next].scale;
    applyEqNodes(true);
    syncEqUI();
    saveEqState();
  }

  function copyEqSlotToOther() {
    const cur = getActiveEqSlot();
    const other = cur === 'A' ? 'B' : 'A';
    eqState.slots = eqState.slots && typeof eqState.slots === 'object' ? eqState.slots : { A: null, B: null };
    const snap = captureEqSlotSnapshot();
    eqState.slots[cur] = snap;
    eqState.slots[other] = { ...snap, bands: [...snap.bands] };
    saveEqState();
    const copyBtn = $('eq-slot-copy-btn');
    if (copyBtn) {
      copyBtn.dataset.flash = '1';
      copyBtn.textContent = `Copied→${other}`;
      setTimeout(() => {
        delete copyBtn.dataset.flash;
        syncEqSlotUI();
      }, 650);
    }
  }

  function buildEqSliders() {
    const autoBtn = $('eq-auto-btn');
    if (autoBtn && !autoBtn.dataset.wired) {
      autoBtn.dataset.wired = '1';
      autoBtn.addEventListener('click', () => {
        eqState.autoEq = !eqState.autoEq;
        saveEqState();
        if (eqState.autoEq && state?.tracks?.[state.currentIndex]) {
          applyAutoEqForTrack(state.tracks[state.currentIndex]);
        }
        syncEqUI();
      });
    }
    const pinBtn = $('eq-pin-album-btn');
    if (pinBtn && !pinBtn.dataset.wired) {
      pinBtn.dataset.wired = '1';
      pinBtn.addEventListener('click', () => {
        const cur = state?.tracks?.[state.currentIndex];
        const key = getAlbumPinKey(cur);
        if (!key) return;
        eqState.albumPins = eqState.albumPins || {};
        if (eqState.albumPins[key]) {
          delete eqState.albumPins[key];
          if (eqState.autoEq) applyAutoEqForTrack(cur);
        } else {
          eqState.albumPins[key] = {
            preset: eqState.preset,
            preamp: eqState.preamp,
            bands: [...eqState.bands]
          };
          eqState.autoEq = true;
        }
        saveEqState();
        syncEqUI();
      });
    }

    const tiltRange = $('eq-tilt-range');
    if (tiltRange && !tiltRange.dataset.wired) {
      tiltRange.dataset.wired = '1';
      tiltRange.addEventListener('input', () => {
        eqState.tilt = Math.max(-6, Math.min(6, Number(tiltRange.value) || 0));
        applyEqNodes();
        syncEqUI();
      });
      tiltRange.addEventListener('change', () => saveEqState());
      tiltRange.addEventListener('dblclick', () => {
        eqState.tilt = 0;
        applyEqNodes(true);
        syncEqUI();
        saveEqState();
      });
    }
    const scaleRange = $('eq-scale-range');
    if (scaleRange && !scaleRange.dataset.wired) {
      scaleRange.dataset.wired = '1';
      scaleRange.addEventListener('input', () => {
        eqState.scale = Math.max(0, Math.min(200, Number(scaleRange.value) ?? 100));
        applyEqNodes();
        syncEqUI();
      });
      scaleRange.addEventListener('change', () => saveEqState());
      scaleRange.addEventListener('dblclick', () => {
        eqState.scale = 100;
        applyEqNodes(true);
        syncEqUI();
        saveEqState();
      });
    }
    const autoGainBtn = $('eq-autogain-btn');
    if (autoGainBtn && !autoGainBtn.dataset.wired) {
      autoGainBtn.dataset.wired = '1';
      autoGainBtn.addEventListener('click', () => {
        eqState.autoGain = !eqState.autoGain;
        applyEqNodes(true);
        syncEqUI();
        saveEqState();
      });
    }
    const contourBtn = $('eq-contour-btn');
    if (contourBtn && !contourBtn.dataset.wired) {
      contourBtn.dataset.wired = '1';
      contourBtn.addEventListener('click', () => {
        const cur = getContourMode();
        const next = CONTOUR_MODES[(CONTOUR_MODES.indexOf(cur) + 1) % CONTOUR_MODES.length];
        eqState.contourMode = next;
        delete eqState.loudness;
        applyLoudnessContour(true);
        saveEqState();
      });
    }
    initSystemVolumeSync();
    const rtaBtn = $('eq-rta-btn');
    if (rtaBtn && !rtaBtn.dataset.wired) {
      rtaBtn.dataset.wired = '1';
      rtaBtn.addEventListener('click', () => {
        eqState.rta = eqState.rta === false;
        if (!eqState.rta) {
          eqRtaSmooth.fill(0);
          eqRtaPeaks.fill(0);
        }
        syncEqUI();
        saveEqState();
        if (eqState.rta) ensureEqRtaLoop();
      });
    }
    if (audio && !audio.dataset.eqRtaWired) {
      audio.dataset.eqRtaWired = '1';
      onActiveAudio('play', () => ensureEqRtaLoop());
    }
    const glueBtn = $('eq-glue-btn');
    if (glueBtn && !glueBtn.dataset.wired) {
      glueBtn.dataset.wired = '1';
      glueBtn.addEventListener('click', () => {
        const cur = getGlueMode();
        const next = GLUE_MODES[(GLUE_MODES.indexOf(cur) + 1) % GLUE_MODES.length];
        eqState.glueMode = next;
        applyGlueNodes(true);
        saveEqState();
      });
    }
    const glueRange = $('eq-glue-range');
    if (glueRange && !glueRange.dataset.wired) {
      glueRange.dataset.wired = '1';
      glueRange.addEventListener('input', () => {
        eqState.glueAmount = Math.max(0, Math.min(100, Number(glueRange.value) || 0));
        applyGlueNodes();
      });
      glueRange.addEventListener('change', () => saveEqState());
      glueRange.addEventListener('dblclick', () => {
        eqState.glueAmount = 25;
        applyGlueNodes(true);
        saveEqState();
      });
    }
    const slotABtn = $('eq-slot-a-btn');
    if (slotABtn && !slotABtn.dataset.wired) {
      slotABtn.dataset.wired = '1';
      slotABtn.addEventListener('click', () => switchEqSlot('A'));
    }
    const slotBBtn = $('eq-slot-b-btn');
    if (slotBBtn && !slotBBtn.dataset.wired) {
      slotBBtn.dataset.wired = '1';
      slotBBtn.addEventListener('click', () => switchEqSlot('B'));
    }
    const slotCopyBtn = $('eq-slot-copy-btn');
    if (slotCopyBtn && !slotCopyBtn.dataset.wired) {
      slotCopyBtn.dataset.wired = '1';
      slotCopyBtn.addEventListener('click', () => copyEqSlotToOther());
    }
    if (!window.__eqBandSoloListenersWired) {
      window.__eqBandSoloListenersWired = true;
      window.addEventListener('pointerup', stopBandSolo);
      window.addEventListener('pointercancel', stopBandSolo);
      window.addEventListener('blur', stopBandSolo);
      window.addEventListener('keyup', (e) => { if (e.key === 'Alt') stopBandSolo(); });
    }
    const shaperResetBtn = $('eq-shaper-reset-btn');
    if (shaperResetBtn && !shaperResetBtn.dataset.wired) {
      shaperResetBtn.dataset.wired = '1';
      shaperResetBtn.addEventListener('click', () => {
        eqState.tilt = 0;
        eqState.scale = 100;
        applyEqNodes(true);
        syncEqUI();
        saveEqState();
      });
    }

    const xfRange = $('eq-xfade-range');
    const xfVal = $('eq-xfade-val');
    if (xfRange && !xfRange.dataset.wired) {
      xfRange.dataset.wired = '1';
      const initXf = Number(deckPrefs.crossfadeSec || 0);
      xfRange.value = String(initXf);
      if (xfVal) xfVal.textContent = `${initXf}s`;
      xfRange.addEventListener('input', () => {
        const sec = Math.max(0, Math.min(10, Number(xfRange.value) || 0));
        deckPrefs.crossfadeSec = sec;
        deckPrefs.gapless = sec === 0;
        if (xfVal) xfVal.textContent = `${sec}s`;
        bridge.saveDeckPrefs({ crossfadeSec: sec, gapless: sec === 0 });
        if (typeof window.__drawWaveform === 'function') window.__drawWaveform();
      });
    }
    const xfBpmBtn = $('eq-xfade-bpm-btn');
    if (xfBpmBtn && !xfBpmBtn.dataset.wired) {
      xfBpmBtn.dataset.wired = '1';
      xfBpmBtn.classList.toggle('active', Boolean(deckPrefs.crossfadeBpmSync));
      xfBpmBtn.addEventListener('click', () => {
        deckPrefs.crossfadeBpmSync = !deckPrefs.crossfadeBpmSync;
        xfBpmBtn.classList.toggle('active', deckPrefs.crossfadeBpmSync);
        bridge.saveDeckPrefs({ crossfadeBpmSync: deckPrefs.crossfadeBpmSync });
        emitDspUpdated();
        showToast(deckPrefs.crossfadeBpmSync ? 'BPM-Synced Crossfade: ON' : 'BPM-Synced Crossfade: OFF');
      });
    }
    const container = $('eq-sliders');
    container.innerHTML = '';

    // Preamp column
    const preCol = document.createElement('div');
    preCol.className = 'eq-col preamp-col';
    preCol.innerHTML = `
      <span class="eq-val" id="eq-val-pre">0.0</span>
      <div class="eq-slider-slot">
        <input type="range" class="eq-slider" id="eq-sl-pre" min="-12" max="12" step="0.5" value="0" title="Preamp gain (double-click to reset)" />
      </div>
      <span class="eq-freq">PRE</span>
    `;
    container.appendChild(preCol);

    const preSl = $('eq-sl-pre');
    preSl.addEventListener('input', () => {
      eqState.preamp = Number(preSl.value);
      eqState.preset = 'Custom';
      applyEqNodes();
      syncEqUI();
      saveEqState();
    });
    preSl.addEventListener('dblclick', () => {
      eqState.preamp = 0;
      eqState.preset = 'Custom';
      applyEqNodes();
      syncEqUI();
      saveEqState();
    });

    // 10 frequency bands
    EQ_BANDS.forEach((band, idx) => {
      const col = document.createElement('div');
      col.className = 'eq-col';
      col.innerHTML = `
        <span class="eq-val" id="eq-val-${idx}">0.0</span>
        <div class="eq-slider-slot">
          <input type="range" class="eq-slider" id="eq-sl-${idx}" min="-12" max="12" step="0.5" value="0" title="${band.freq} Hz (double-click to reset)" />
        </div>
        <span class="eq-freq">${band.label}</span>
      `;
      container.appendChild(col);

      const sl = $(`eq-sl-${idx}`);
      sl.addEventListener('input', () => {
        eqState.bands[idx] = Number(sl.value);
        eqState.preset = 'Custom';
        applyEqNodes();
        syncEqUI();
        saveEqState();
      });
      sl.addEventListener('dblclick', () => {
        eqState.bands[idx] = 0;
        eqState.preset = 'Custom';
        applyEqNodes();
        syncEqUI();
        saveEqState();
      });
    });
  }

  function formatDb(v) {
    const n = Number(v) || 0;
    return `${n > 0 ? '+' : ''}${n.toFixed(1)}`;
  }

  function syncEqUI() {
    $('eq-enabled-btn').classList.toggle('active', Boolean(eqState.enabled));
    $('eq-enabled-btn').textContent = eqState.enabled ? 'EQ ON' : 'EQ BYPASS';
    $('eq-limiter-btn').classList.toggle('active', Boolean(eqState.limiter));

    const preSl = $('eq-sl-pre');
    if (preSl) {
      preSl.value = String(eqState.preamp || 0);
      preSl.classList.toggle('disabled', !eqState.enabled);
      $('eq-val-pre').textContent = formatDb(eqState.preamp || 0);
    }

    EQ_BANDS.forEach((_, idx) => {
      const sl = $(`eq-sl-${idx}`);
      if (!sl) return;
      const val = Number(eqState.bands[idx] || 0);
      sl.value = String(val);
      sl.classList.toggle('disabled', !eqState.enabled);
      $(`eq-val-${idx}`).textContent = formatDb(val);
    });

    const select = $('eq-preset-select');
    const allNames = [
      ...Object.keys(BUILTIN_EQ_PRESETS),
      ...Object.keys(eqState.customPresets || {})
    ];
    select.innerHTML = '';
    for (const name of allNames) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = eqState.customPresets?.[name] ? `${name} ★` : name;
      if (name === eqState.preset) opt.selected = true;
      select.appendChild(opt);
    }
    if (!allNames.includes(eqState.preset)) {
      const cust = document.createElement('option');
      cust.value = 'Custom';
      cust.textContent = 'Custom';
      cust.selected = true;
      select.appendChild(cust);
    }

    $('eq-del-preset-btn').hidden = !Boolean(eqState.customPresets?.[eqState.preset]);
    const autoBtn = $('eq-auto-btn');
    if (autoBtn) autoBtn.classList.toggle('active', Boolean(eqState.autoEq));
    const pinBtn = $('eq-pin-album-btn');
    if (pinBtn) {
      const cur = state?.tracks?.[state.currentIndex];
      const key = getAlbumPinKey(cur);
      const isPinned = Boolean(key && eqState.albumPins?.[key]);
      pinBtn.classList.toggle('active', isPinned);
      pinBtn.textContent = isPinned ? 'Pinned ★' : 'Pin Album';
    }
    const tiltVal = Number(eqState.tilt || 0);
    const scaleVal = Number(eqState.scale ?? 100);
    const tiltRange = $('eq-tilt-range');
    if (tiltRange) tiltRange.value = String(tiltVal);
    const tiltLbl = $('eq-tilt-val');
    if (tiltLbl) tiltLbl.textContent = `${formatDb(tiltVal)}dB`;
    const scaleRange = $('eq-scale-range');
    if (scaleRange) scaleRange.value = String(scaleVal);
    const scaleLbl = $('eq-scale-val');
    if (scaleLbl) scaleLbl.textContent = `${Math.round(scaleVal)}%`;
    const autoGainBtn = $('eq-autogain-btn');
    if (autoGainBtn) {
      const agOn = Boolean(eqState.autoGain);
      autoGainBtn.classList.toggle('active', agOn);
      const agDb = agOn ? computeEqAutoGainDb() : 0;
      autoGainBtn.textContent = agOn ? `AUTO GAIN (${formatDb(agDb)}dB)` : 'AUTO GAIN';
    }
    syncLoudnessBtn();
    syncGlueUI();
    syncEqSlotUI();
    const rtaBtn = $('eq-rta-btn');
    if (rtaBtn) rtaBtn.classList.toggle('active', eqState.rta !== false);
    drawEqCurve();
    if (eqState.rta !== false) ensureEqRtaLoop();
  }

  const EQ_RTA_COLS = 64;
  const eqRtaSmooth = new Float32Array(EQ_RTA_COLS);
  const eqRtaPeaks = new Float32Array(EQ_RTA_COLS);
  let eqRtaRaf = 0;
  let eqRtaPrevAt = 0;
  let eqRtaBinKey = '';
  let eqRtaBinStart = null;
  let eqRtaBinEnd = null;
  let eqRtaGrad = null;
  let eqRtaGradKey = '';
  let eqCurveCachedW = 0;
  let eqCurveCachedH = 0;
  let eqCurveResizeObs = null;

  const EQ_BAND_LOG2 = EQ_BANDS.map((b) => Math.log2(b.freq));

  function isEqPanelVisible() {
    if (document.hidden) return false;
    const panel = $('eq-panel');
    if (!panel) return false;
    if (document.body.classList.contains('ws-bsp-active')) {
      return Boolean(panel.closest('.ws-leaf-body'));
    }
    return !panel.hidden;
  }

  function eqNormXToFreq(u) {
    const n = EQ_BAND_LOG2.length;
    const idxF = u * n - 0.5;
    if (idxF <= 0) {
      const slope = EQ_BAND_LOG2[1] - EQ_BAND_LOG2[0];
      return Math.pow(2, EQ_BAND_LOG2[0] + idxF * slope);
    }
    if (idxF >= n - 1) {
      const slope = EQ_BAND_LOG2[n - 1] - EQ_BAND_LOG2[n - 2];
      return Math.pow(2, EQ_BAND_LOG2[n - 1] + (idxF - (n - 1)) * slope);
    }
    const i0 = Math.floor(idxF);
    const frac = idxF - i0;
    return Math.pow(2, EQ_BAND_LOG2[i0] + frac * (EQ_BAND_LOG2[i0 + 1] - EQ_BAND_LOG2[i0]));
  }

  function stepEqRtaData(dtMs = 16.667) {
    const scale = Math.min(50, Math.max(4, dtMs)) / 16.667;
    const attackAlpha = 1 - Math.pow(1 - 0.45, scale);
    const releaseAlpha = 1 - Math.pow(1 - 0.16, scale);
    const peakDrop = 0.0055 * scale;

    const playing = Boolean(audio && !audio.paused && !audio.ended);
    const canSample = playing && analyser && freqData && audioCtx;
    if (canSample) analyser.getByteFrequencyData(freqData);

    const sr = canSample ? audioCtx.sampleRate : 0;
    const fftSize = canSample ? analyser.fftSize : 0;
    const binHz = canSample ? (sr / fftSize) : 0;
    const maxIdx = freqData ? freqData.length - 1 : 0;
    if (canSample && binHz > 0) {
      const key = `${sr}:${fftSize}`;
      if (key !== eqRtaBinKey) {
        eqRtaBinKey = key;
        eqRtaBinStart = new Float32Array(EQ_RTA_COLS);
        eqRtaBinEnd = new Float32Array(EQ_RTA_COLS);
        for (let i = 0; i < EQ_RTA_COLS; i++) {
          const f0 = eqNormXToFreq(i / EQ_RTA_COLS);
          const f1 = eqNormXToFreq((i + 1) / EQ_RTA_COLS);
          const b0 = Math.max(1, Math.min(maxIdx, f0 / binHz));
          const b1 = Math.max(b0, Math.min(maxIdx, f1 / binHz));
          eqRtaBinStart[i] = b0;
          eqRtaBinEnd[i] = b1;
        }
      }
    }
    let maxEnergy = 0;

    for (let i = 0; i < EQ_RTA_COLS; i++) {
      let target = 0;
      if (canSample && binHz > 0 && eqRtaBinStart) {
        const b0 = eqRtaBinStart[i];
        const b1 = eqRtaBinEnd[i];
        if (b1 - b0 < 1.15) {
          const mid = (b0 + b1) * 0.5;
          const lo = Math.floor(mid);
          const hi = Math.min(maxIdx, lo + 1);
          const frac = mid - lo;
          target = ((freqData[lo] * (1 - frac) + freqData[hi] * frac) / 255);
        } else {
          const i0 = Math.floor(b0);
          const i1 = Math.min(maxIdx, Math.ceil(b1));
          let sum = 0;
          let peak = 0;
          const count = Math.max(1, i1 - i0 + 1);
          for (let b = i0; b <= i1; b++) {
            const v = freqData[b];
            sum += v;
            if (v > peak) peak = v;
          }
          target = (peak * 0.65 + (sum / count) * 0.35) / 255;
        }
        target = Math.pow(Math.max(0, Math.min(1, target)), 1.15);
      }

      const prev = eqRtaSmooth[i];
      const next = target > prev
        ? prev + (target - prev) * attackAlpha
        : prev + (target - prev) * releaseAlpha;
      eqRtaSmooth[i] = next < 0.002 ? 0 : next;

      if (eqRtaSmooth[i] >= eqRtaPeaks[i]) {
        eqRtaPeaks[i] = eqRtaSmooth[i];
      } else {
        eqRtaPeaks[i] = Math.max(0, eqRtaPeaks[i] - peakDrop);
      }
      if (eqRtaSmooth[i] > maxEnergy) maxEnergy = eqRtaSmooth[i];
      if (eqRtaPeaks[i] > maxEnergy) maxEnergy = eqRtaPeaks[i];
    }
    return playing || maxEnergy > 0.004;
  }

  function eqRtaTick(nowTs) {
    eqRtaRaf = 0;
    if (lowSpecActive || shouldPauseVizForVideo() || !isEqPanelVisible() || eqState.rta === false) {
      eqRtaPrevAt = 0;
      return;
    }
    const now = nowTs || performance.now();
    const dt = eqRtaPrevAt ? Math.min(50, Math.max(4, now - eqRtaPrevAt)) : 16.667;
    eqRtaPrevAt = now;
    const keepGoing = stepEqRtaData(dt);
    drawEqCurve(true);
    if (keepGoing) {
      eqRtaRaf = requestAnimationFrame(eqRtaTick);
    } else {
      eqRtaPrevAt = 0;
    }
  }

  function ensureEqRtaLoop() {
    if (lowSpecActive || shouldPauseVizForVideo() || eqRtaRaf || !isEqPanelVisible() || eqState.rta === false) return;
    const playing = Boolean(audio && !audio.paused && !audio.ended);
    if (!playing) return;
    eqRtaPrevAt = 0;
    eqRtaRaf = requestAnimationFrame(eqRtaTick);
  }

  function drawEqCurve(fromRtaTick = false) {
    const canvas = $('eq-curve');
    if (!canvas || !isEqPanelVisible()) return;
    if (!eqCurveResizeObs && typeof ResizeObserver === 'function') {
      eqCurveResizeObs = new ResizeObserver((entries) => {
        const cr = entries[0]?.contentRect;
        if (cr && cr.width >= 10 && cr.height >= 10) {
          eqCurveCachedW = cr.width;
          eqCurveCachedH = cr.height;
        }
      });
      eqCurveResizeObs.observe(canvas);
    }
    if (!fromRtaTick || eqCurveCachedW < 10 || eqCurveCachedH < 10) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      eqCurveCachedW = rect.width;
      eqCurveCachedH = rect.height;
    }

    const dpr = getCanvasDpr(2);
    const w = Math.round(eqCurveCachedW * dpr);
    const h = Math.round(eqCurveCachedH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // Band-aligned Live RTA background layer
    const rtaStartX = w / 11;
    const rtaPlotW = w - rtaStartX;
    if (!lowSpecActive && eqState.rta !== false) {
      if (!fromRtaTick) ensureEqRtaLoop();
      // Subtle vertical band sighting guides (batched single path)
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = dpr;
      ctx.beginPath();
      for (let idx = 0; idx < EQ_BANDS.length; idx++) {
        const bx = rtaStartX + ((idx + 0.5) / 10) * rtaPlotW;
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx, h);
      }
      ctx.stroke();

      // Check if there is any RTA energy to draw
      let hasRta = false;
      for (let i = 0; i < EQ_RTA_COLS; i++) {
        if (eqRtaSmooth[i] > 0.002 || eqRtaPeaks[i] > 0.002) {
          hasRta = true;
          break;
        }
      }
      if (hasRta) {
        const topPad = 4 * dpr;
        const usableH = h - topPad;
        const gradKey = `${h}:${topPad}:${activeAccentHex}`;
        if (!eqRtaGrad || eqRtaGradKey !== gradKey) {
          eqRtaGradKey = gradKey;
          eqRtaGrad = ctx.createLinearGradient(0, topPad, 0, h);
          eqRtaGrad.addColorStop(0, activeAccentHex);
          eqRtaGrad.addColorStop(1, 'rgba(0,0,0,0)');
        }

        // Smooth filled spectrum silhouette
        ctx.beginPath();
        ctx.moveTo(rtaStartX, h);
        for (let i = 0; i < EQ_RTA_COLS; i++) {
          const x = rtaStartX + ((i + 0.5) / EQ_RTA_COLS) * rtaPlotW;
          const y = h - eqRtaSmooth[i] * usableH;
          if (i === 0) {
            ctx.lineTo(x, y);
          } else {
            const px = rtaStartX + ((i - 0.5) / EQ_RTA_COLS) * rtaPlotW;
            const py = h - eqRtaSmooth[i - 1] * usableH;
            ctx.quadraticCurveTo(px, py, (px + x) * 0.5, (py + y) * 0.5);
          }
        }
        ctx.lineTo(w, h - eqRtaSmooth[EQ_RTA_COLS - 1] * usableH);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = eqRtaGrad;
        ctx.fill();

        // Peak-hold trace
        ctx.globalAlpha = 1;
        ctx.beginPath();
        for (let i = 0; i < EQ_RTA_COLS; i++) {
          const x = rtaStartX + ((i + 0.5) / EQ_RTA_COLS) * rtaPlotW;
          const y = h - eqRtaPeaks[i] * usableH;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = Math.max(1, dpr * 0.9);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Active Alt-Hold Band Solo spotlight
    if (eqSoloBandIdx >= 0 && EQ_BANDS[eqSoloBandIdx]) {
      const colW = rtaPlotW / EQ_BANDS.length;
      const sx = rtaStartX + eqSoloBandIdx * colW;
      ctx.save();
      ctx.fillStyle = activeAccentHex;
      ctx.globalAlpha = 0.16;
      ctx.fillRect(sx, 0, colW, h);
      ctx.globalAlpha = 0.85;
      ctx.font = `bold ${Math.round(10 * dpr)}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`SOLO ${EQ_BANDS[eqSoloBandIdx].label}`, sx + colW / 2, 13 * dpr);
      ctx.restore();
    }

    // Zero dB hairline
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = dpr;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Approximate smooth curve directly from the 10 bands + preamp (works even before AudioContext starts)
    const startX = w / 11; // skip preamp column on curve
    const plotW = w - startX;
    const isShaped = eqState.enabled && (Math.abs(Number(eqState.tilt || 0)) > 0.01 || Math.abs(Number(eqState.scale ?? 100) - 100) > 0.5);
    if (isShaped) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = dpr;
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.beginPath();
      EQ_BANDS.forEach((_, idx) => {
        const x = startX + ((idx + 0.5) / 10) * plotW;
        const rawDb = Number(eqState.bands[idx] || 0);
        const y = h / 2 - (rawDb / 14) * (h / 2);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    }
    const pts = EQ_BANDS.map((_, idx) => {
      const x = startX + ((idx + 0.5) / 10) * plotW;
      const db = getEffectiveBandDb(idx);
      const y = h / 2 - (db / 14) * (h / 2);
      return { x, y };
    });

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 0; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.strokeStyle = eqState.enabled ? activeAccentHex : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2 * dpr;
    ctx.stroke();

    ctx.lineTo(last.x, h / 2);
    ctx.lineTo(pts[0].x, h / 2);
    ctx.closePath();
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = eqState.enabled ? activeAccentHex : 'rgba(255,255,255,0.12)';
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------------------
  // Built-in Canvas2D Visualizer + Stereo L/R Peak Meter
  // ---------------------------------------------------------------------------
  let vizPrevAt = 0;
  let vizBarLen = 0;
  let vizBarStart = null;
  let vizBarEnd = null;
  let cachedVizGradH = 0;
  let cachedVizGradRef = null;
  let cachedSpecGrad = null;
  let cachedMirrorGrad = null;
  let vuLabelsDrawnW = 0;
  let vuLabelsDrawnH = 0;

  function kickVisualizer() {
    if (rafId !== null) return;
    if (document.hidden) return;
    if (shouldPauseVizForVideo()) return;
    if (!deckPrefs.shaded && deckPrefs.vizMode === 'off' && !isAudioPlaying()) return;
    vizPrevAt = 0;
    rafId = schedulePerfFrame(renderVizFrame, 'viz');
  }

  function renderVizFrame(nowTs) {
    rafId = null;
    if (document.hidden || shouldPauseVizForVideo()) {
      vizPrevAt = 0;
      return;
    }
    const nowFrame = nowTs || performance.now();
    const dt = vizPrevAt ? Math.min(lowSpecActive ? 140 : 50, Math.max(4, nowFrame - vizPrevAt)) : 16.667;
    vizPrevAt = nowFrame;
    const scale = dt / 16.667;
    const vuDecay = Math.pow(0.84, scale);
    const vuPeakDecay = Math.pow(0.965, scale);
    const vuIdleDecay = Math.pow(0.82, scale);
    const vuIdlePeakDecay = Math.pow(0.92, scale);
    const barRiseAlpha = 1 - Math.pow(1 - 0.65, scale);
    const barFallDecay = Math.pow(0.86, scale);
    const peakFallStep = 0.02 * scale;

    const playing = isAudioPlaying();
    let anyEnergy = false;

    // Sample L/R RMS for crisp stereo VU meter
    if (playing && analyserL && analyserR && timeL && timeR) {
      analyserL.getByteTimeDomainData(timeL);
      analyserR.getByteTimeDomainData(timeR);
      let maxL = 0;
      let maxR = 0;
      for (let i = 0; i < timeL.length; i++) {
        const aL = Math.abs(timeL[i] - 128) / 128;
        const aR = Math.abs(timeR[i] - 128) / 128;
        if (aL > maxL) maxL = aL;
        if (aR > maxR) maxR = aR;
      }
      vuL = maxL > vuL ? maxL : vuL * vuDecay;
      vuR = maxR > vuR ? maxR : vuR * vuDecay;
      vuPeakL = maxL > vuPeakL ? maxL : vuPeakL * vuPeakDecay;
      vuPeakR = maxR > vuPeakR ? maxR : vuPeakR * vuPeakDecay;
      anyEnergy = true;
    } else {
      vuL *= vuIdleDecay;
      vuR *= vuIdleDecay;
      vuPeakL *= vuIdlePeakDecay;
      vuPeakR *= vuIdlePeakDecay;
      if (vuL > 0.008 || vuR > 0.008 || vuPeakL > 0.008) anyEnergy = true;
    }

    if (deckPrefs.shaded) {
      drawShadeMeter();
      if (playing || anyEnergy) rafId = schedulePerfFrame(renderVizFrame, 'viz');
      else vizPrevAt = 0;
      return;
    }

    // Draw main stereo VU strip (reuses timeL/timeR sampled above)
    drawStereoVu();

    const mode = deckPrefs.vizMode || 'spectrum';
    const canvas = $('viz-canvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (mode === 'off') {
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
      if (playing || anyEnergy) rafId = schedulePerfFrame(renderVizFrame, 'viz');
      else vizPrevAt = 0;
      return;
    }

    if (mode === 'scope') {
      if (playing && analyser && timeData) {
        analyser.getByteTimeDomainData(timeData);
        anyEnergy = true;
      }
      const wszVis = Array.isArray(window.__wszVisColors) && window.__wszVisColors.length >= 18 ? window.__wszVisColors : null;
      ctx.strokeStyle = playing ? (wszVis?.[18] || activeAccentHex) : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      if (playing && timeData) {
        const step = w / (timeData.length - 1);
        const stride = lowSpecActive ? 4 : 2;
        for (let i = 0; i < timeData.length; i += stride) {
          const v = (timeData[i] - 128) / 128;
          const x = i * step;
          const y = h / 2 + v * (h * 0.44);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      } else {
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
      }
      ctx.stroke();
      if (playing || anyEnergy) rafId = schedulePerfFrame(renderVizFrame, 'viz');
      else vizPrevAt = 0;
      return;
    }

    // Frequency bar modes ('spectrum' or 'mirror')
    const bars = 32;
    if (playing && analyser && freqData) {
      analyser.getByteFrequencyData(freqData);
      anyEnergy = true;
    }

    const freqLen = freqData ? freqData.length : 0;
    if (freqLen > 0 && freqLen !== vizBarLen) {
      vizBarLen = freqLen;
      const minBin = 1;
      const maxBin = Math.floor(freqLen * 0.72);
      vizBarStart = new Int32Array(bars);
      vizBarEnd = new Int32Array(bars);
      for (let i = 0; i < bars; i++) {
        const t0 = Math.pow(i / bars, 2.05);
        const t1 = Math.pow((i + 1) / bars, 2.05);
        const b0 = Math.max(minBin, Math.floor(minBin + t0 * (maxBin - minBin)));
        const b1 = Math.max(b0 + 1, Math.floor(minBin + t1 * (maxBin - minBin)));
        vizBarStart[i] = b0;
        vizBarEnd[i] = b1;
      }
    }

    for (let i = 0; i < bars; i++) {
      let target = 0;
      if (playing && freqData && vizBarStart) {
        const b0 = vizBarStart[i];
        const b1 = vizBarEnd[i];
        let sum = 0;
        let cnt = 0;
        for (let b = b0; b < b1 && b < freqData.length; b++) {
          sum += freqData[b];
          cnt++;
        }
        target = cnt ? (sum / cnt) / 255 : 0;
        // Subtle treble tilt so modern mixes look balanced
        target = Math.min(1, target * (0.95 + (i / bars) * 0.35));
      }

      barValues[i] = target > barValues[i]
        ? barValues[i] + (target - barValues[i]) * barRiseAlpha
        : barValues[i] * barFallDecay;
      if (barValues[i] > 0.008) anyEnergy = true;

      if (barValues[i] >= peakValues[i]) {
        peakValues[i] = barValues[i];
        peakHoldFrames[i] = 18;
      } else if (peakHoldFrames[i] > 0) {
        peakHoldFrames[i] -= scale;
      } else {
        peakValues[i] = Math.max(0, peakValues[i] - peakFallStep);
      }
      if (peakValues[i] > 0.008) anyEnergy = true;
    }

    const gap = 3;
    const barW = (w - gap * (bars - 1)) / bars;
    const wszVis = Array.isArray(window.__wszVisColors) && window.__wszVisColors.length >= 18 ? window.__wszVisColors : null;
    let specGrad = null;
    let mirrorGrad = null;
    if (wszVis) {
      if (cachedVizGradH !== h || cachedVizGradRef !== wszVis) {
        cachedVizGradH = h;
        cachedVizGradRef = wszVis;
        cachedSpecGrad = ctx.createLinearGradient(0, 0, 0, h);
        for (let s = 0; s < 16; s++) {
          cachedSpecGrad.addColorStop(s / 15, wszVis[2 + s]);
        }
        cachedMirrorGrad = ctx.createLinearGradient(0, 0, 0, h);
        cachedMirrorGrad.addColorStop(0, wszVis[2]);
        cachedMirrorGrad.addColorStop(0.25, wszVis[9]);
        cachedMirrorGrad.addColorStop(0.5, wszVis[17]);
        cachedMirrorGrad.addColorStop(0.75, wszVis[9]);
        cachedMirrorGrad.addColorStop(1, wszVis[2]);
      }
      specGrad = cachedSpecGrad;
      mirrorGrad = cachedMirrorGrad;
    }
    const peakCapColor = wszVis?.[23] || 'rgba(255,255,255,0.8)';

    for (let i = 0; i < bars; i++) {
      const val = barValues[i];
      const x = i * (barW + gap);

      if (mode === 'spectrum') {
        const bh = Math.max(2, val * (h - 6));
        const y = h - bh;
        ctx.fillStyle = specGrad || (val > 0.86 ? '#f59e0b' : activeAccentHex);
        ctx.fillRect(x, y, barW, bh);

        if (!lowSpecActive && deckPrefs.peakHold && peakValues[i] > 0.02) {
          const py = h - Math.max(3, peakValues[i] * (h - 6)) - 2;
          ctx.fillStyle = peakCapColor;
          ctx.fillRect(x, py, barW, 2.5);
        }
      } else {
        // 'mirror' symmetric center mode
        const half = Math.max(1.5, val * (h * 0.46));
        ctx.fillStyle = mirrorGrad || (val > 0.86 ? '#f59e0b' : activeAccentHex);
        ctx.fillRect(x, h / 2 - half, barW, half * 2);
      }
    }

    if (playing || anyEnergy) {
      rafId = schedulePerfFrame(renderVizFrame, 'viz');
    } else {
      vizPrevAt = 0;
    }
  }

  function drawStereoVu() {
    const meterEl = $('dsp-meter-strip');
    if (meterEl && timeL && timeR) {
      const now = performance.now();
      if (now - lastDspMeterAt > (lowSpecActive ? 1000 : 240)) {
        lastDspMeterAt = now;
        if (isAudioPlaying()) {
          let sumSq = 0;
          let peak = 0;
          const n = Math.min(timeL.length, timeR.length);
          for (let i = 0; i < n; i++) {
            const sL = (timeL[i] - 128) / 128;
            const sR = (timeR[i] - 128) / 128;
            sumSq += (sL * sL + sR * sR) * 0.5;
            const p = Math.max(Math.abs(sL), Math.abs(sR));
            if (p > peak) peak = p;
          }
          const rms = Math.sqrt(sumSq / Math.max(1, n));
          const rmsDb = rms > 1e-5 ? 20 * Math.log10(rms) : -60;
          const peakDb = peak > 1e-5 ? 20 * Math.log10(peak) : -60;
          const lufsEst = rmsDb - 0.7;
          const drEst = Math.max(0, Math.min(24, peakDb - rmsDb));
          lufsSmooth = lufsSmooth * 0.75 + lufsEst * 0.25;
          drSmooth = drSmooth * 0.8 + drEst * 0.2;
          meterEl.textContent = `LUFS ${lufsSmooth.toFixed(1)} · DR ${Math.round(drSmooth)}`;
        } else {
          meterEl.textContent = 'LUFS — · DR —';
        }
      }
    }
    const canvas = $('vu-canvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    if (vuLabelsDrawnW !== w || vuLabelsDrawnH !== h) {
      vuLabelsDrawnW = w;
      vuLabelsDrawnH = h;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.font = 'bold 8px monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText('L', 3, 5);
      ctx.fillText('R', 3, 17);
    } else {
      ctx.clearRect(14, 0, w - 14, h);
    }

    const drawBar = (y, bh, level, peak) => {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(14, y, w - 14, bh);

      const maxW = w - 14;
      const fillW = Math.min(maxW, Math.max(0, level * maxW));
      if (fillW > 0) {
        ctx.fillStyle = level > 0.94 ? '#ef4444' : level > 0.82 ? '#f59e0b' : activeAccentHex;
        ctx.fillRect(14, y, fillW, bh);
      }
      if (peak > 0.02) {
        const px = 14 + Math.min(maxW - 3, peak * maxW);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(px, y, 2.5, bh);
      }
    };

    drawBar(2, 7, vuL, vuPeakL);
    drawBar(13, 7, vuR, vuPeakR);
  }

  function drawShadeMeter() {
    const canvas = $('shade-meter');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bar = (y, level) => {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(3, y, w - 6, 6);
      const fw = Math.min(w - 6, level * (w - 6));
      if (fw > 0) {
        ctx.fillStyle = level > 0.92 ? '#ef4444' : level > 0.8 ? '#f59e0b' : activeAccentHex;
        ctx.fillRect(3, y, fw, 6);
      }
    };
    bar(4, vuL);
    bar(12, vuR);
  }

  // ---------------------------------------------------------------------------
  // State Persistence & Bandcamp Sync
  // ---------------------------------------------------------------------------
  function saveState(force = false, handingOff = false, overridePlaying = null) {
    if (!state || !state.tracks?.length) return;
    const now = Date.now();
    if (!force && now - lastPersistAt < 6000) return;
    lastPersistAt = now;

    state.updatedAt = now;
    state.ownerTabId = DECK_OWNER_ID;
    state.handingOff = Boolean(handingOff);
    if (audio.src) {
      const timing = getPlaybackTiming();
      state.currentTime = timing.cur || 0;
      state.isPlaying = typeof overridePlaying === 'boolean' ? overridePlaying : isAudioPlaying();
    } else if (typeof overridePlaying === 'boolean') {
      state.isPlaying = overridePlaying;
    }

    if (handingOff) bridge.setStoreSync(STORAGE_KEY, state);
    else bridge.setStore(STORAGE_KEY, state);
  }

  function savePrefs() {
    bridge.setStore(PREFS_KEY, prefs);
  }

  function emitPlaybackMirror() {
    if (!bridge.sendMirror) return;
    const track = state?.tracks?.[state.currentIndex];
    const playing = isAudioPlaying();
    if (playing) remoteMirror = null;
    if (!track || (!playing && !deckOwnsPlayback)) return;
    const timing = getPlaybackTiming();
    bridge.sendMirror({
      ownerId: DECK_OWNER_ID,
      isOwner: deckOwnsPlayback,
      hasTrack: true,
      isPlaying: playing,
      currentTime: (audio && audio.src) ? (timing.cur || 0) : (state?.currentTime || 0),
      duration: timing.dur || track.duration || 0,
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

  function reportDesktopState() {
    const track = state?.tracks?.[state.currentIndex];
    bridge.reportState({
      hasTrack: Boolean(track),
      isPlaying: isAudioPlaying(),
      isOwner: deckOwnsPlayback,
      muted: Boolean(prefs.muted || prefs.volume === 0),
      title: track?.title || '',
      artist: track?.artist || ''
    });
    emitPlaybackMirror();
  }

  setInterval(() => {
    if (isAudioPlaying()) emitPlaybackMirror();
  }, 1000);

  const mediaSessionArtCache = new Map();
  let lastMediaSessionKey = '';

  let lastMediaPosSyncAt = 0;

  function updateMediaSessionPosition(force = false) {
    if (!('mediaSession' in navigator) || typeof navigator.mediaSession.setPositionState !== 'function') return;
    const now = Date.now();
    if (!force && now - lastMediaPosSyncAt < 900) return;
    const track = state?.tracks?.[state.currentIndex];
    const dur = (audio?.src && Number.isFinite(audio.duration) && audio.duration > 0)
      ? audio.duration
      : Number(track?.duration || 0);
    if (!Number.isFinite(dur) || dur <= 0) return;
    const pos = Math.max(0, Math.min(dur, Number(audio?.currentTime || 0)));
    const rate = Number(audio?.playbackRate || prefs?.playbackRate || 1) || 1;
    try {
      navigator.mediaSession.setPositionState({ duration: dur, playbackRate: rate, position: pos });
      lastMediaPosSyncAt = now;
    } catch { /* ignore invalid state */ }
  }

  function resolveTrackFallbackArtUrl(track) {
    const s = String(track?.streamUrl || '');
    if (s.startsWith('bc-local://track/')) {
      return `bc-local://track-art/${s.slice('bc-local://track/'.length)}`;
    }
    return '';
  }

  function getArtOverrideKey(track) {
    if (!track) return '';
    const artist = String(track.artist || '').trim().toLowerCase();
    const album = String(track.albumTitle || track.album || '').trim().toLowerCase();
    if (artist || album) return `aa:${artist}::${album}`;
    const p = String(track.localPath || track.filePath || track.path || track.fsPath || track.src || track.url || '').trim();
    return p ? `p:${p}` : '';
  }

  function resolveEffectiveArtUrl(track) {
    if (!track) return '';
    const map = window.__artOverrideMap;
    if (map) {
      const k = getArtOverrideKey(track);
      if (k && map.has(k)) return map.get(k);
    }
    return track.artUrl || track.artwork || track.coverUrl || track.cover || resolveTrackFallbackArtUrl(track);
  }

  function downscaleBlobToDataUrl(blob, maxDim = 512) {
    return new Promise((resolve) => {
      if (!blob || blob.size === 0) return resolve('');
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || maxDim;
          const h = img.naturalHeight || img.height || maxDim;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const tw = Math.max(1, Math.round(w * scale));
          const th = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement('canvas');
          canvas.width = tw;
          canvas.height = th;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, tw, th);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          resolve(dataUrl.length <= 262144 ? dataUrl : '');
        } catch {
          resolve('');
        } finally {
          URL.revokeObjectURL(objUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve('');
      };
      img.src = objUrl;
    });
  }

  function resolveMediaSessionArt(artUrl, track, isPlaying) {
    if (!artUrl) return '';
    if (/^https?:/i.test(artUrl)) return artUrl;
    if (/^data:/i.test(artUrl)) return artUrl.length <= 262144 ? artUrl : '';
    if (mediaSessionArtCache.has(artUrl)) return mediaSessionArtCache.get(artUrl);
    mediaSessionArtCache.set(artUrl, '');
    fetch(artUrl)
      .then((r) => (r.status === 200 ? r.blob() : null))
      .then((blob) => (blob && blob.size > 0 ? downscaleBlobToDataUrl(blob, 512) : ''))
      .then((dataUrl) => {
        if (!dataUrl) return;
        mediaSessionArtCache.set(artUrl, dataUrl);
        const cur = state?.tracks?.[state.currentIndex];
        if (cur && resolveEffectiveArtUrl(cur) === artUrl) {
          lastMediaSessionKey = '';
          syncMediaSession(cur, isPlaying);
        }
      })
      .catch(() => {});
    return '';
  }

  function syncMediaSession(track, isPlaying) {
    if (!('mediaSession' in navigator) || !track) return;
    try {
      const safeArt = resolveMediaSessionArt(resolveEffectiveArtUrl(track), track, isPlaying);
      const msKey = `${track.title || ''}|${track.artist || ''}|${track.albumTitle || ''}|${safeArt}`;
      if (msKey !== lastMediaSessionKey) {
        lastMediaSessionKey = msKey;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title || 'Track',
          artist: track.artist || 'Artist',
          album: track.albumTitle || '',
          artwork: safeArt
            ? [{ src: safeArt, sizes: '512x512', type: 'image/jpeg' }]
            : []
        });
      }
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      updateMediaSessionPosition(true);
      try {
        navigator.mediaSession.setActionHandler('seekto', (details) => {
          if (!audio || !Number.isFinite(details?.seekTime)) return;
          audio.currentTime = Math.max(0, details.seekTime);
          updateMediaSessionPosition(true);
        });
        navigator.mediaSession.setActionHandler('seekbackward', (details) => {
          if (!audio) return;
          audio.currentTime = Math.max(0, (audio.currentTime || 0) - (details?.seekOffset || 10));
          updateMediaSessionPosition(true);
        });
        navigator.mediaSession.setActionHandler('seekforward', (details) => {
          if (!audio) return;
          const dur = Number.isFinite(audio.duration) ? audio.duration : Infinity;
          audio.currentTime = Math.min(dur, (audio.currentTime || 0) + (details?.seekOffset || 10));
          updateMediaSessionPosition(true);
        });
      } catch { /* unsupported action */ }
      navigator.mediaSession.setActionHandler('play', () => {
        if (!state) return;
        if (!audio.src) loadTrack(state.currentIndex || 0, true, state.currentTime || 0);
        else if (audio.paused) {
          ensureAudioGraph();
          audio.play().catch(() => {});
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (!audio.paused) audio.pause();
      });
      navigator.mediaSession.setActionHandler('previoustrack', playPreviousTrack);
      navigator.mediaSession.setActionHandler('nexttrack', playNextTrack);
      navigator.mediaSession.setActionHandler('seekbackward', () => seekBy(-10));
      navigator.mediaSession.setActionHandler('seekforward', () => seekBy(10));
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (audio.src && Number.isFinite(details?.seekTime)) {
          audio.currentTime = details.seekTime;
        }
      });
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // Playback Engine
  // ---------------------------------------------------------------------------
  function clearPendingSeek() {
    if (pendingSeekHandler) {
      const targetEl = pendingSeekAudio || audio;
      targetEl.removeEventListener('loadedmetadata', pendingSeekHandler);
      pendingSeekHandler = null;
      pendingSeekAudio = null;
    }
  }

  function applyTrackPostLoadEffects(track) {
    setTimeout(() => {
      applyReplayGainNode();
      if (track) {
        applyAutoEqForTrack(track);
        applyContextDspForTrack(track);
        applyDeFizzForTrack(track);
        syncEqUI();
      }
      if (typeof emitAutoDjUpdated === 'function') emitAutoDjUpdated();
      if (typeof window.__refreshLyricsForTrack === 'function') window.__refreshLyricsForTrack(track);
      if (typeof window.__loadWaveformForTrack === 'function') window.__loadWaveformForTrack(track);
      loadSubtitlesForTrack(track);
      loadSponsorSegmentsForTrack(track);
      syncVideoSaveBtn(track);
      clearClipMarkers();
      syncVideoStageUi();
      if (deckPrefs.autoAnalyzeOnPlay !== false && !isTrackVideoCandidate(track) && bridge?.library?.analyzeSingleIfMissing) {
        const _fp = track?.localPath || track?.filePath || track?.path || '';
        if (_fp) {
          bridge.library.analyzeSingleIfMissing({
            path: _fp,
            runDR: deckPrefs.autoAnalyzeDR !== false,
            runBpmKey: deckPrefs.autoAnalyzeBpmKey !== false,
            runSpectrum: deckPrefs.autoAnalyzeSpectrum !== false
          }).catch(() => {});
        }
      }
    }, 0);
  }

  function startDualDeckCrossfade(nextIdx, fadeDur) {
    if (xfadeInProgress || !state?.tracks?.[nextIdx]) return false;
    const outTrackCheck = state?.tracks?.[state.currentIndex] || null;
    const nextTrack = state.tracks[nextIdx];
    if (isActiveVideoElement() || isTrackVideoCandidate(outTrackCheck) || isTrackVideoCandidate(nextTrack)) {
      return false;
    }
    const targetUrl = nextTrack?.streamUrl || '';
    if (!targetUrl) return false;

    ensureAudioGraph();
    if (!audioCtx || !xfadeGainA || !xfadeGainB) return false;

    const outgoing = audio;
    const incoming = standbyAudio;
    const outXfade = getDeckXfadeGain(outgoing);
    const inXfade = getDeckXfadeGain(incoming);
    const inRg = getDeckRgGain(incoming);
    const myToken = ++xfadeToken;
    xfadeInProgress = true;

    try {
      const now0 = audioCtx.currentTime;
      inXfade.gain.cancelScheduledValues(now0);
      inXfade.gain.setValueAtTime(0.0, now0);
      const { lin } = computeReplayGainForTrack(nextTrack);
      inRg.gain.cancelScheduledValues(now0);
      inRg.gain.setValueAtTime(lin, now0);
    } catch {}

    const outTrack = state?.tracks?.[state.currentIndex] || null;
    const baseRate = prefs.playbackRate || 1.0;
    let effectiveFadeDur = Math.max(0.15, Number(fadeDur) || 1.0);
    let startIncomingRate = baseRate;
    if (deckPrefs.crossfadeBpmSync && typeof autoDjCore.computeBpmCrossfadePlan === 'function') {
      const plan = autoDjCore.computeBpmCrossfadePlan(outTrack?.bpm, nextTrack?.bpm, effectiveFadeDur);
      effectiveFadeDur = plan.fadeSec;
      if (plan.matched && Math.abs(plan.startRate - 1.0) > 0.002) {
        startIncomingRate = Math.max(0.85, Math.min(1.18, baseRate * plan.startRate));
      }
    }

    if (prebufferedUrl !== targetUrl || incoming.getAttribute('src') !== targetUrl) {
      incoming.src = targetUrl;
      prebufferedUrl = targetUrl;
    }
    try { incoming.currentTime = 0; } catch {}
    incoming.playbackRate = startIncomingRate;
    delete incoming.dataset.xfDone;

    incoming.play()
      .then(() => {
        if (myToken !== xfadeToken || !state || !state.isPlaying || stopAfterCurrent) {
          try { incoming.pause(); incoming.currentTime = 0; } catch {}
          if (myToken === xfadeToken) xfadeInProgress = false;
          return;
        }
        const now = audioCtx.currentTime;
        const durSec = effectiveFadeDur;
        try {
          outXfade.gain.cancelScheduledValues(now);
          outXfade.gain.setValueCurveAtTime(XFADE_OUT_CURVE, now, durSec);
          inXfade.gain.cancelScheduledValues(now);
          inXfade.gain.setValueCurveAtTime(XFADE_IN_CURVE, now, durSec);
        } catch {
          outXfade.gain.setValueAtTime(0.0, now);
          inXfade.gain.setValueAtTime(1.0, now);
        }

        // Smoothly ease tempo-matched playbackRate back to target rate over the fade window
        if (Math.abs(startIncomingRate - baseRate) > 0.002) {
          const startedAt = performance.now();
          const rampMs = Math.max(400, durSec * 1000);
          xfadeRateTimer = setInterval(() => {
            if (myToken !== xfadeToken || incoming !== audio) {
              clearInterval(xfadeRateTimer);
              xfadeRateTimer = null;
              return;
            }
            const progress = Math.min(1, (performance.now() - startedAt) / rampMs);
            const targetNow = prefs.playbackRate || 1.0;
            const ease = progress <= 0.35 ? 0 : (progress - 0.35) / 0.65;
            try {
              incoming.playbackRate = startIncomingRate + (targetNow - startIncomingRate) * ease;
            } catch {}
            if (progress >= 1) {
              clearInterval(xfadeRateTimer);
              xfadeRateTimer = null;
            }
          }, 50);
        }

        // Mark outgoing Auto-DJ pick as completed for session learning before swapping
        const activePick = djSessionFeedback?.activePick;
        if (activePick && !activePick.completed) {
          activePick.completed = true;
          recordDjFeedback(activePick, true);
          djSessionFeedback.activePick = null;
        }

        // Promote incoming deck to active immediately so UI, waveform, lyrics & Auto-EQ switch smoothly
        audio = incoming;
        standbyAudio = outgoing;
        rgGain = getDeckRgGain(audio);
        currentLoadedUrl = targetUrl;
        prebufferedUrl = '';
        state.currentIndex = nextIdx;
        state.currentTime = 0;
        state.isPlaying = true;
        deckOwnsPlayback = true;
        remoteMirror = null;

        const { lin, trimDb, source } = computeReplayGainForTrack(nextTrack);
        lastLoudnessTrimDb = trimDb;
        lastLoudnessSource = source;
        lastBaseRgLin = lin;
        liveRideDb = 0;

        applyTrackPostLoadEffects(nextTrack);
        syncActiveTrackDuration();
        kickVisualizer();
        renderAll();
        saveState(true, false, true);
        reportDesktopState();

        xfadeCleanupTimer = setTimeout(() => {
          xfadeCleanupTimer = null;
          if (myToken !== xfadeToken) return;
          xfadeInProgress = false;
          try {
            outgoing.pause();
            outgoing.currentTime = 0;
            delete outgoing.dataset.xfDone;
          } catch {}
          if (audioCtx) {
            const tEnd = audioCtx.currentTime;
            try {
              outXfade.gain.cancelScheduledValues(tEnd);
              outXfade.gain.setValueAtTime(0.0, tEnd);
              inXfade.gain.cancelScheduledValues(tEnd);
              inXfade.gain.setValueAtTime(1.0, tEnd);
            } catch {}
          }
        }, Math.round(durSec * 1000) + 90);
      })
      .catch((err) => {
        if (myToken === xfadeToken) {
          xfadeInProgress = false;
          delete outgoing.dataset.xfDone;
        }
        console.warn('[Deck] Dual-deck crossfade start failed, falling back to normal end:', err?.message || err);
      });

    return true;
  }

  function loadTrack(index, autoplay = true, startTime = 0, isRetry = false) {
    cancelActiveCrossfade(false);
    applyTrackPostLoadEffects(state?.tracks?.[index]);
    if (!state || !state.tracks?.[index]) return;
    state.currentIndex = index;
    state.currentTime = Math.max(0, startTime || 0);
    state.isPlaying = Boolean(autoplay);
    const track = state.tracks[index];
    const isWeb = isWebVideoTrack(track);
    const webQ = isWeb ? (track.webQuality || deckPrefs.webVideoQuality || 'auto') : '';
    const targetUrl = isWeb
      ? buildWebStreamUrl(track, { quality: webQ, startSec: startTime })
      : (track.streamUrl || '');
    const isVid = isTrackVideoCandidate(track);
    if (!isRetry) {
      videoTranscodeTried.delete(track.id || targetUrl);
    }
    deckOwnsPlayback = true;
    remoteMirror = null;

    if (!autoplay) {
      renderAll();
      return;
    }

    ensureAudioGraph();
    clearPendingSeek();

    // Gapless fast-path: if standby deck already prebuffered this exact URL at startTime=0, swap decks instantaneously
    const canPromoteStandby = Boolean(
      !isRetry &&
      !isVid &&
      !isWeb &&
      startTime === 0 &&
      targetUrl &&
      prebufferedUrl === targetUrl &&
      standbyAudio.getAttribute('src') === targetUrl &&
      standbyAudio.readyState >= 2 &&
      audioCtx && xfadeGainA && xfadeGainB
    );

    if (canPromoteStandby) {
      const oldActive = audio;
      const promoted = standbyAudio;
      try { oldActive.pause(); oldActive.currentTime = 0; } catch {}
      clearDeckTranscode(oldActive);
      clearDeckTranscode(promoted);
      audio = promoted;
      standbyAudio = oldActive;
      rgGain = getDeckRgGain(audio);
      currentLoadedUrl = targetUrl;
      prebufferedUrl = '';
      delete audio.dataset.xfDone;
      const now = audioCtx.currentTime;
      getDeckXfadeGain(oldActive).gain.cancelScheduledValues(now);
      getDeckXfadeGain(oldActive).gain.setValueAtTime(0.0, now);
      getDeckXfadeGain(audio).gain.cancelScheduledValues(now);
      getDeckXfadeGain(audio).gain.setValueAtTime(1.0, now);
      if (masterGain && audioCtx) applyVolumeNodes();
      applyReplayGainNode();
      syncActiveTrackDuration();
    } else if (currentLoadedUrl !== targetUrl || isRetry || getDeckTranscode(audio)?.active) {
      clearDeckTranscode(audio);
      if (isWeb) {
        deckTranscodeMap.set(audio, {
          active: true,
          isWeb: true,
          track,
          quality: webQ,
          offsetSec: Math.max(0, Number(startTime) || 0),
          probedDuration: Number(track.duration) > 0 ? Number(track.duration) : 0
        });
      }
      currentLoadedUrl = targetUrl;
      delete audio.dataset.xfDone;
      audio.src = targetUrl;
      if (masterGain && audioCtx) applyVolumeNodes();
      if (isRetry) audio.load();
    }
    audio.playbackRate = prefs.playbackRate || 1.0;

    if (startTime > 0 && !isWeb) {
      const applyStart = () => {
        if (currentLoadedUrl !== targetUrl) return;
        const maxPos = Number.isFinite(audio.duration) && audio.duration > 0 ? Math.max(0, audio.duration - 0.5) : startTime;
        audio.currentTime = Math.min(startTime, maxPos);
      };
      if (audio.readyState >= 1) {
        applyStart();
      } else {
        pendingSeekAudio = audio;
        pendingSeekHandler = () => {
          clearPendingSeek();
          applyStart();
        };
        pendingSeekAudio.addEventListener('loadedmetadata', pendingSeekHandler);
      }
    }

    syncVideoStageUi();
    renderAll();
    // Write isPlaying: true BEFORE audio.play() resolves so BCH_Player.js yields immediately
    saveState(true, false, true);

    audio.play()
      .then(() => {
        syncVideoStageUi();
        kickVisualizer();
        renderAll();
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return; // superseded by rapid track switch
        if (isVid && track.isLocal && !getDeckTranscode(audio)?.active && triggerVideoTranscodeFallback(track, startTime)) {
          return;
        }
        console.warn('[Deck] Play failed:', err?.name || err, err?.message || '', targetUrl);
        if (currentLoadedUrl === targetUrl) {
          saveState(true, false, false);
          showToast(`Playback failed: ${err?.name || 'Error'}`);
          renderAll();
        }
      });
  }

  function prebufferNext() {
    if (xfadeInProgress || !state || !state.tracks?.length) return;
    let nextIdx = state.currentIndex + 1;
    if (nextIdx >= state.tracks.length) {
      if (state.repeatMode === 'all') nextIdx = 0;
      else return;
    }
    const next = state.tracks[nextIdx];
    if (!next?.streamUrl || next.streamUrl === prebufferedUrl || isTrackVideoCandidate(next)) return;
    prebufferedUrl = next.streamUrl;
    standbyAudio.src = next.streamUrl;
  }

  let remoteMirror = null;

  function isMirroringRemoteOwner() {
    return Boolean(
      bridge.sendRemoteCommand &&
      remoteMirror &&
      remoteMirror.isPlaying &&
      !isAudioPlaying()
    );
  }

  function isPlayingGlobal() {
    return isAudioPlaying() || Boolean(remoteMirror && remoteMirror.isPlaying);
  }

  function togglePlayPause() {
    if (isMirroringRemoteOwner()) {
      bridge.sendRemoteCommand('play-pause');
      return;
    }
    if (!state || !state.tracks?.length) {
      if (audio.src) {
        ensureAudioGraph();
        if (audio.paused) {
          deckOwnsPlayback = true;
          remoteMirror = null;
          audio.play().then(() => kickVisualizer()).catch(() => {});
        } else {
          audio.pause();
        }
      }
      return;
    }
    const idx = (Number.isInteger(state.currentIndex) && state.currentIndex >= 0 && state.currentIndex < state.tracks.length)
      ? state.currentIndex
      : 0;
    const curTrackUrl = state.tracks[idx]?.streamUrl || '';
    const tcActive = Boolean(getDeckTranscode(audio)?.active);
    if (!audio.src || (!tcActive && curTrackUrl && currentLoadedUrl !== curTrackUrl)) {
      loadTrack(idx, true, state.currentTime || 0);
      return;
    }
    ensureAudioGraph();
    if (audio.paused) {
      deckOwnsPlayback = true;
      audio.play().then(() => kickVisualizer()).catch(() => {});
    } else {
      cancelActiveCrossfade(false);
      audio.pause();
    }
  }

  function stopPlayback() {
    if (isMirroringRemoteOwner()) { bridge.sendRemoteCommand('stop'); return; }
    if (!state) return;
    cancelActiveCrossfade(true);
    clearDeckTranscode(audio);
    state.isPlaying = false;
    state.currentTime = 0;
    if (audio.src) {
      audio.pause();
      try { audio.currentTime = 0; } catch {}
    }
    syncVideoStageUi();
    saveState(true, false);
    renderAll();
  }

  function seekBy(delta) {
    if (isMirroringRemoteOwner()) { bridge.sendRemoteCommand({ type: 'seek-delta', delta }); return; }
    if (!audio.src) return;
    const { cur, dur } = getPlaybackTiming();
    const next = Math.max(0, Math.min(dur || Infinity, (cur || 0) + delta));
    seekActiveDeck(next);
    saveState(true, false);
  }

  function playPreviousTrack() {
    if (isMirroringRemoteOwner()) { bridge.sendRemoteCommand('prev'); return; }
    if (!state || !state.tracks?.length) return;
    if (audio.src && getPlaybackTiming().cur > 4) {
      seekActiveDeck(0);
      return;
    }
    if (state.currentIndex > 0) {
      loadTrack(state.currentIndex - 1, true, 0);
    } else if (state.repeatMode === 'all') {
      loadTrack(state.tracks.length - 1, true, 0);
    }
  }

  function playNextTrack() {
    if (isMirroringRemoteOwner()) { bridge.sendRemoteCommand('next'); return; }
    if (!state || !state.tracks?.length) return;
    if (state.currentIndex < state.tracks.length - 1) {
      loadTrack(state.currentIndex + 1, true, 0);
    } else if (state.repeatMode === 'all') {
      loadTrack(0, true, 0);
    }
  }

  function setVolume(val) {
    const v = Math.max(0, Math.min(1, Number(val)));
    prefs.volume = v;
    prefs.muted = v === 0;
    applyVolumeNodes();
    savePrefs();
    renderVolume();
    reportDesktopState();
  }

  function toggleMute() {
    prefs.muted = !prefs.muted;
    applyVolumeNodes();
    savePrefs();
    renderVolume();
    reportDesktopState();
  }

  function cycleSpeed() {
    const cur = prefs.playbackRate || 1.0;
    const idx = SPEEDS.indexOf(cur);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    prefs.playbackRate = next;
    audio.playbackRate = next;
    savePrefs();
    const label = `${next.toFixed(2).replace(/\.00$/, '.0')}x`;
    $('speed-btn').textContent = label;
    syncVideoOsdState();
    flashVideoOsd(`Speed ${label}`);
  }

  function toggleShuffle() {
    if (!state || state.tracks.length < 2) return;
    const active = state.tracks[state.currentIndex];
    if (!state.isShuffled) {
      const rest = state.tracks.filter((_, i) => i !== state.currentIndex);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      state.tracks = [active, ...rest];
      state.currentIndex = 0;
      state.isShuffled = true;
    } else {
      state.tracks.sort((a, b) => (a.originalIndex ?? 0) - (b.originalIndex ?? 0));
      const pos = state.tracks.indexOf(active);
      state.currentIndex = pos !== -1 ? pos : 0;
      state.isShuffled = false;
    }
    prebufferedUrl = '';
    saveState(true, false);
    renderAll();
  }

  function cycleRepeat() {
    if (!state) return;
    const order = ['off', 'all', 'one'];
    state.repeatMode = order[(order.indexOf(state.repeatMode || 'off') + 1) % order.length];
    saveState(true, false);
    renderAll();
  }

  function moveTrack(from, to) {
    if (!state || from === to || from < 0 || to < 0 || from >= state.tracks.length || to >= state.tracks.length) return;
    const current = state.tracks[state.currentIndex];
    const [moved] = state.tracks.splice(from, 1);
    state.tracks.splice(to, 0, moved);
    const nextIdx = state.tracks.indexOf(current);
    state.currentIndex = nextIdx !== -1 ? nextIdx : 0;
    prebufferedUrl = '';
    saveState(true, false);
    renderQueue();
    renderTransportAndHero();
  }

  function removeTrack(idx) {
    if (!state || idx < 0 || idx >= state.tracks.length) return;
    if (state.tracks.length === 1) {
      clearQueue();
      return;
    }
    const wasCurrent = idx === state.currentIndex;
    const wasPlaying = isAudioPlaying();
    state.tracks.splice(idx, 1);
    prebufferedUrl = '';
    if (idx < state.currentIndex) {
      state.currentIndex -= 1;
      saveState(true, false);
      renderAll();
    } else if (wasCurrent) {
      loadTrack(Math.min(idx, state.tracks.length - 1), wasPlaying, 0);
    } else {
      saveState(true, false);
      renderAll();
    }
  }

  window.__deckLibHooks = {
    appendTracks: (tracks, autoplay = false) => appendTracks(tracks, autoplay),
    playNow: (tracks) => {
      const before = (typeof state !== 'undefined' && state && Array.isArray(state.tracks)) ? state.tracks.length : -1;
      appendTracks(tracks, true);
      if (before >= 0 && state.tracks.length > before) {
        loadTrack(before, true, 0);
      }
    },
    playNext: (tracks) => {
      if (!Array.isArray(tracks) || !tracks.length) return;
      if (!state || !Array.isArray(state.tracks) || !state.tracks.length) {
        appendTracks(tracks, true);
        return;
      }
      const insertAt = Math.min(state.tracks.length, Math.max(0, (state.currentIndex || 0) + 1));
      const stamped = typeof stampOriginalIndices === 'function'
        ? stampOriginalIndices(tracks, state.tracks.length)
        : tracks;
      state.tracks.splice(insertAt, 0, ...stamped);
      if (typeof renderQueue === 'function') renderQueue();
      if (typeof saveState === 'function') saveState();
    }
  };

  function appendTracks(newTracks, autoplayIfEmpty = true) {
    if (!Array.isArray(newTracks) || !newTracks.length) return;
    if (!state || !state.tracks?.length) {
      state = {
        tracks: stampOriginalIndices(newTracks, 0),
        currentIndex: 0,
        currentTime: 0,
        isPlaying: false,
        isDiscography: false,
        isShuffled: false,
        repeatMode: 'off',
        updatedAt: Date.now(),
        ownerTabId: DECK_OWNER_ID,
        handingOff: false,
        theme: null
      };
      if (autoplayIfEmpty) loadTrack(0, true, 0);
      else {
        saveState(true, false);
        renderAll();
      }
    } else {
      const base = state.tracks.reduce((m, t) => Math.max(m, (t.originalIndex ?? 0) + 1), state.tracks.length);
      state.tracks.push(...stampOriginalIndices(newTracks, base));
      saveState(true, false);
      renderAll();
    }
    showToast(`Queued ${newTracks.length} track${newTracks.length === 1 ? '' : 's'}`);
  }

  // --- Queue Clobber Protection (Lock + Undo Snapshots) & Local Auto-DJ ---
  const QUEUE_LOCK_KEY = 'bch_queue_locked_v1';
  const AUTODJ_MODE_KEY = 'bch_autodj_mode_v1';
  const AUTODJ_MODES = ['off', 'smart', 'genre-any', 'genre-all', 'discovery', 'random'];
  const AUTODJ_LABELS = {
    off: 'Off',
    smart: 'Smart',
    'genre-any': 'Genre: Any',
    'genre-all': 'Genre: All',
    discovery: 'Discovery',
    random: 'Random'
  };
  let queueLocked = localStorage.getItem(QUEUE_LOCK_KEY) === '1';
  const _savedDjMode = localStorage.getItem(AUTODJ_MODE_KEY);
  let autoDjMode = _savedDjMode === 'genre'
    ? 'smart'
    : (AUTODJ_MODES.includes(_savedDjMode) ? _savedDjMode : 'off');
  const queueUndoStack = [];

  function syncQueueGuardUi() {
    const lockBtn = $('queue-lock-btn');
    if (lockBtn) {
      lockBtn.textContent = queueLocked ? '🔒 Locked' : '🔓 Lock';
      lockBtn.classList.toggle('active', queueLocked);
    }
    const undoBtn = $('queue-undo-btn');
    if (undoBtn) {
      undoBtn.disabled = queueUndoStack.length === 0;
      undoBtn.title = queueUndoStack.length
        ? `Undo last queue change (${queueUndoStack.length} snapshot${queueUndoStack.length === 1 ? '' : 's'})`
        : 'Undo last queue replace or clear';
    }
    const djBtn = $('autodj-btn');
    if (djBtn) {
      djBtn.textContent = `Auto-DJ: ${AUTODJ_LABELS[autoDjMode] || 'Off'}`;
      djBtn.classList.toggle('active', autoDjMode !== 'off');
    }
  }

  function pushQueueSnapshot(reason = 'change') {
    if (!state || !Array.isArray(state.tracks) || !state.tracks.length) return;
    try {
      const snap = {
        reason,
        tracks: state.tracks.map((t) => ({ ...t })),
        currentIndex: state.currentIndex || 0,
        currentTime: audio?.currentTime || state.currentTime || 0,
        isShuffled: Boolean(state.isShuffled)
      };
      queueUndoStack.push(snap);
      if (queueUndoStack.length > 10) queueUndoStack.shift();
      syncQueueGuardUi();
    } catch { /* ignore */ }
  }

  function undoQueueClobber() {
    const snap = queueUndoStack.pop();
    if (!snap) return;
    if (!state) state = { tracks: [], currentIndex: 0, currentTime: 0, isPlaying: false, isShuffled: false, repeatMode: 'off' };
    state.tracks = snap.tracks;
    state.currentIndex = Math.max(0, Math.min(snap.tracks.length - 1, snap.currentIndex || 0));
    state.currentTime = snap.currentTime || 0;
    state.isShuffled = Boolean(snap.isShuffled);
    saveState(true, false);
    renderAll();
    syncQueueGuardUi();
    showToast(`Restored queue (${snap.tracks.length} tracks)`);
  }

  function insertTracksAsPlayNext(newTracks, label = 'tracks') {
    if (!Array.isArray(newTracks) || !newTracks.length) return;
    if (!state || !Array.isArray(state.tracks) || !state.tracks.length) {
      appendTracks(newTracks, false);
      return;
    }
    const insertAt = Math.min(state.tracks.length, Math.max(0, (state.currentIndex ?? 0) + 1));
    const stamped = stampOriginalIndices(newTracks, state.tracks.length);
    state.tracks.splice(insertAt, 0, ...stamped);
    saveState(true, false);
    renderAll();
    showToast(`🔒 Queue locked — inserted ${newTracks.length} ${label} as Play Next`);
  }

  // --- Local 24-Hour Circadian Genre Histogram (Time-of-Day Vibe Nudging) ---
  const CIRCADIAN_KEY = 'bch_circadian_genres_v1';
  let circadianLastLoggedKey = '';

  function loadCircadianHist() {
    try {
      const raw = JSON.parse(localStorage.getItem(CIRCADIAN_KEY) || '{}');
      return (raw && typeof raw === 'object') ? raw : {};
    } catch { return {}; }
  }

  function recordCircadianPlay(track) {
    if (!track || track.autoDj || deckPrefs.circadianDjEnabled === false) return;
    const genreText = resolveTrackGenre(track);
    const toks = tokenizeGenres(genreText);
    if (!toks.length) return;
    const h = String(new Date().getHours());
    const hist = loadCircadianHist();
    if (!hist[h] || typeof hist[h] !== 'object') hist[h] = {};
    for (const tok of toks.slice(0, 4)) {
      hist[h][tok] = (Number(hist[h][tok]) || 0) + 1;
    }
    try { localStorage.setItem(CIRCADIAN_KEY, JSON.stringify(hist)); } catch { /* ignore */ }
  }

  function getCircadianGenreWeights(hour = new Date().getHours()) {
    const hist = loadCircadianHist();
    const hours = [(hour + 23) % 24, hour, (hour + 1) % 24];
    const hourW = [0.5, 1.0, 0.5];
    const sums = new Map();
    let maxVal = 0;
    hours.forEach((h, idx) => {
      const bucket = hist[String(h)];
      if (!bucket || typeof bucket !== 'object') return;
      for (const [tok, cnt] of Object.entries(bucket)) {
        const v = (sums.get(tok) || 0) + (Number(cnt) || 0) * hourW[idx];
        sums.set(tok, v);
        if (v > maxVal) maxVal = v;
      }
    });
    if (maxVal < 2) return new Map(); // wait until at least a couple plays exist for this time window
    const norm = new Map();
    for (const [tok, v] of sums.entries()) norm.set(tok, v / maxVal);
    return norm;
  }

    // --- Smart Self-Hosted Auto-DJ Engine (TF-IDF + PMI Genre Graph + Session Learning) ---
  const djSessionFeedback = {
    genreBias: new Map(),  // token -> [-1.5 .. +1.0]
    artistBias: new Map(), // artistLower -> [-2.0 .. +1.0]
    activePick: null       // { path, artist, tokens, lastTime, duration, completed }
  };
  let djGraphCache = { sig: '', idf: new Map(), neighbors: new Map() };

  function tokenizeGenres(raw) {
    if (!raw) return [];
    const seen = new Set();
    const out = [];
    for (const part of String(raw).split(/[,/|;]+/)) {
      const tok = part.trim().toLowerCase().replace(/\s+/g, ' ');
      if (tok.length >= 2 && !seen.has(tok)) {
        seen.add(tok);
        out.push(tok);
      }
    }
    return out;
  }

  function parseTrackYear(t) {
    const y = parseInt(String(t?.year || t?.date || '').slice(0, 4), 10);
    return (Number.isFinite(y) && y >= 1900 && y <= 2100) ? y : 0;
  }

  function parseTrackGain(t) {
    const raw = t?.rgTrackGain ?? t?.replayGainTrack ?? t?.replayGain ?? t?.rg_track_gain;
    if (raw === undefined || raw === null || raw === '') return null;
    const n = parseFloat(String(raw));
    return Number.isFinite(n) ? n : null;
  }

  function buildLibraryGenreGraph(allTracks) {
    const sig = `${allTracks.length}:${allTracks[0]?.path || ''}:${allTracks[allTracks.length - 1]?.path || ''}`;
    if (djGraphCache.sig === sig) return djGraphCache;

    const docFreq = new Map();
    const coOccur = new Map(); // "a\0b" -> count
    const artistGenres = new Map(); // artistLower -> Set(tokens)
    let taggedDocs = 0;

    const addPair = (a, b, w = 1) => {
      if (a === b) return;
      const key = a < b ? `${a}\0${b}` : `${b}\0${a}`;
      coOccur.set(key, (coOccur.get(key) || 0) + w);
    };

    for (const t of allTracks) {
      const toks = tokenizeGenres(t?.genre);
      if (!toks.length) continue;
      taggedDocs++;
      for (const tok of toks) docFreq.set(tok, (docFreq.get(tok) || 0) + 1);
      for (let i = 0; i < toks.length; i++) {
        for (let j = i + 1; j < toks.length; j++) addPair(toks[i], toks[j], 1.0);
      }
      const art = String(t?.artist || '').trim().toLowerCase();
      if (art) {
        let s = artistGenres.get(art);
        if (!s) { s = new Set(); artistGenres.set(art, s); }
        for (const tok of toks) s.add(tok);
      }
    }

    // Artist-level genre co-occurrence (teaches graph that an artist's albums are neighbors)
    for (const s of artistGenres.values()) {
      const arr = [...s];
      if (arr.length < 2 || arr.length > 10) continue;
      for (let i = 0; i < arr.length; i++) {
        for (let j = i + 1; j < arr.length; j++) addPair(arr[i], arr[j], 0.6);
      }
    }

    const total = Math.max(1, taggedDocs);
    const idf = new Map();
    for (const [tok, df] of docFreq.entries()) {
      idf.set(tok, Math.log((total + 1) / (df + 1)) + 1.0);
    }

    // Positive Pointwise Mutual Information (PPMI) normalized neighbors
    const neighbors = new Map();
    const pushNbr = (a, b, score) => {
      let m = neighbors.get(a);
      if (!m) { m = new Map(); neighbors.set(a, m); }
      m.set(b, score);
    };

    for (const [key, count] of coOccur.entries()) {
      if (count < 1.2) continue;
      const [a, b] = key.split('\0');
      const pA = (docFreq.get(a) || 1) / total;
      const pB = (docFreq.get(b) || 1) / total;
      const pAB = count / total;
      const pmi = Math.log2(pAB / Math.max(1e-9, pA * pB));
      if (pmi > 0.25) {
        const weight = Math.min(1.0, (pmi / 4.5) * Math.min(1, count / 4));
        pushNbr(a, b, weight);
        pushNbr(b, a, weight);
      }
    }

    djGraphCache = { sig, idf, neighbors };
    return djGraphCache;
  }

  function recordDjFeedback(pick, positive) {
    if (!pick || deckPrefs.autoDjSessionLearning === false) return;
    // Gently decay existing positive biases so no single genre snowballs
    for (const [k, v] of djSessionFeedback.genreBias.entries()) {
      if (v > 0) djSessionFeedback.genreBias.set(k, v * 0.88);
    }
    const artDelta = positive ? 0.12 : -0.65;
    const tokDelta = positive ? 0.08 : -0.35;
    if (pick.artist) {
      const prev = djSessionFeedback.artistBias.get(pick.artist) || 0;
      djSessionFeedback.artistBias.set(pick.artist, Math.max(-2.0, Math.min(0.6, prev + artDelta)));
    }
    for (const tok of pick.tokens || []) {
      const prev = djSessionFeedback.genreBias.get(tok) || 0;
      djSessionFeedback.genreBias.set(tok, Math.max(-1.5, Math.min(0.5, prev + tokDelta)));
    }
  }

  window.addEventListener('bch:reset-dj-session', () => {
    djSessionFeedback.genreBias.clear();
    djSessionFeedback.artistBias.clear();
    djSessionFeedback.activePick = null;
  });
  window.addEventListener('bch:autodj-mode-changed', (e) => {
    const m = e?.detail;
    if (AUTODJ_MODES.includes(m)) {
      autoDjMode = m;
      localStorage.setItem(AUTODJ_MODE_KEY, autoDjMode);
      syncQueueGuardUi();
      emitAutoDjUpdated();
    }
  });

  // Passive session learning hooks (catches manual skips, next button, shortcuts, and MPRIS)
  onActiveAudio('timeupdate', () => {
    const p = djSessionFeedback.activePick;
    if (p && !p.completed && Number.isFinite(audio.currentTime)) {
      p.lastTime = Math.max(p.lastTime, audio.currentTime);
      if (Number.isFinite(audio.duration) && audio.duration > 0) p.duration = audio.duration;
    }
    if (Number.isFinite(audio.currentTime) && audio.currentTime >= 20) {
      const cur = state?.tracks?.[state?.currentIndex];
      const k = cur ? `${state.currentIndex}:${cur.localPath || cur.path || cur.id || cur.title}` : '';
      if (k && k !== circadianLastLoggedKey) {
        circadianLastLoggedKey = k;
        recordCircadianPlay(cur);
      }
    }
  });
  onActiveAudio('ended', () => {
    const p = djSessionFeedback.activePick;
    if (p && !p.completed) {
      p.completed = true;
      recordDjFeedback(p, true);
      djSessionFeedback.activePick = null;
    }
  });
  onActiveAudio('play', () => {
    const cur = state?.tracks?.[state?.currentIndex];
    const curPath = cur?.localPath || cur?.path || '';
    const prev = djSessionFeedback.activePick;
    if (prev && prev.path !== curPath && !prev.completed) {
      const ratio = prev.duration > 0 ? prev.lastTime / prev.duration : 0;
      if (prev.lastTime > 1 && prev.lastTime < 20 && ratio < 0.2) {
        recordDjFeedback(prev, false);
      } else if (ratio >= 0.75) {
        recordDjFeedback(prev, true);
      }
      djSessionFeedback.activePick = null;
    }
    if (cur?.autoDj && curPath) {
      djSessionFeedback.activePick = {
        path: curPath,
        artist: String(cur.artist || '').trim().toLowerCase(),
        tokens: tokenizeGenres(cur.genre),
        lastTime: audio.currentTime || 0,
        duration: Number(cur.duration) || 0,
        completed: false
      };
    }
  });

  function getPrimaryGenre(tokens, idf) {
    if (!tokens || !tokens.length) return '';
    let best = tokens[0];
    let bestIdf = idf.get(best) || 1.0;
    for (let i = 1; i < tokens.length; i++) {
      const w = idf.get(tokens[i]) || 1.0;
      if (w > bestIdf) {
        best = tokens[i];
        bestIdf = w;
      }
    }
    return best;
  }

  function buildDiverseTopK(scored, topK, diversity, mode) {
    if (mode === 'genre-all' || mode === 'random' || diversity <= 0.1) {
      return scored.slice(0, topK);
    }
    const maxPerGenre = diversity >= 0.7 ? 1 : (diversity >= 0.35 ? 2 : 3);
    const picked = [];
    const overflow = [];
    const perGenre = new Map();

    for (const item of scored) {
      const key = item.primary || '__untagged__';
      const cnt = perGenre.get(key) || 0;
      if (cnt < maxPerGenre) {
        picked.push(item);
        perGenre.set(key, cnt + 1);
        if (picked.length >= topK) break;
      } else if (overflow.length < topK) {
        overflow.push(item);
      }
    }
    while (picked.length < topK && overflow.length) {
      picked.push(overflow.shift());
    }
    return picked;
  }

  function weightedSampleWithoutReplacement(scored, count, topK = 14, diversity = 0.6, mode = 'smart') {
    const picked = [];
    const usedArtists = new Set();
    const usedPrimary = new Set();
    const usedGenres = new Map();
    const candidates = buildDiverseTopK(scored, Math.max(count * 4, topK), diversity, mode);
    const pool = [...candidates];

    while (picked.length < count && pool.length) {
      const weights = pool.map((item) => {
        const art = String(item.track.artist || '').trim().toLowerCase();
        const dupArt = (art && usedArtists.has(art)) ? 0.1 : 1.0;
        let dupGenre = 1.0;
        if (diversity > 0 && mode !== 'genre-all') {
          if (item.primary && usedPrimary.has(item.primary)) {
            dupGenre *= Math.max(0.03, 1 - diversity * 0.92);
          } else if (item.tokens?.length) {
            const hits = item.tokens.reduce((m, tok) => Math.max(m, usedGenres.get(tok) || 0), 0);
            if (hits > 0) dupGenre *= Math.max(0.15, 1 - diversity * 0.55 * hits);
          }
        }
        return Math.max(0.002, item.weight) * dupArt * dupGenre;
      });
      const sum = weights.reduce((a, b) => a + b, 0);
      let r = Math.random() * sum;
      let chosenIdx = pool.length - 1;
      for (let i = 0; i < weights.length; i++) {
        r -= weights[i];
        if (r <= 0) { chosenIdx = i; break; }
      }
      const [chosen] = pool.splice(chosenIdx, 1);
      picked.push(chosen);
      const art = String(chosen.track.artist || '').trim().toLowerCase();
      if (art) usedArtists.add(art);
      if (chosen.primary) usedPrimary.add(chosen.primary);
      for (const tok of (chosen.tokens || []).slice(0, 3)) {
        usedGenres.set(tok, (usedGenres.get(tok) || 0) + 1);
      }
    }
    return picked;
  }

  let currentWaveformKey = '';
  let currentWaveformPeaks = null;
  let autoDjBusy = false;

  const autoDjSteering = {
    energy: 'neutral', // 'neutral' | 'chill' | 'lock' | 'ramp' | 'heavy'
    highDr: false,
    cleanOnly: false,
    deepCuts: false,
    eraLock: false,
    bannedArtists: new Set()
  };
  const cleanExemptArtistsSet = new Set();
  const customAutoDjScorers = new Map();
  let lastAutoDjDecision = null;

  const normalizeArtistKey = autoDjCore.normalizeArtistKey || ((raw) => String(raw || '').trim().toLowerCase().replace(/\s+/g, ' '));
  const getPrimaryArtistKey = autoDjCore.getPrimaryArtistKey || ((raw) => {
    const norm = normalizeArtistKey(raw);
    return norm ? norm.replace(/\s*[\(\[]?\s*(?:feat\.?|ft\.?|featuring)\b.*$/i, '').trim() : '';
  });

  function syncCleanExemptFromPrefs() {
    cleanExemptArtistsSet.clear();
    const list = Array.isArray(deckPrefs.cleanExemptArtists) ? deckPrefs.cleanExemptArtists : [];
    for (const item of list) {
      const k = normalizeArtistKey(item);
      if (k) cleanExemptArtistsSet.add(k);
    }
    deckPrefs.cleanExemptArtists = [...cleanExemptArtistsSet];
  }

  function persistCleanExemptArtists() {
    const next = [...cleanExemptArtistsSet];
    deckPrefs.cleanExemptArtists = next;
    try {
      if (bridge?.saveDeckPrefs) bridge.saveDeckPrefs({ cleanExemptArtists: next });
    } catch {}
  }

  function isArtistCleanExempt(artist, albumArtist) {
    if (typeof autoDjCore.isArtistCleanExempt === 'function') {
      return autoDjCore.isArtistCleanExempt(cleanExemptArtistsSet, artist, albumArtist);
    }
    if (!cleanExemptArtistsSet.size) return false;
    const candidates = [
      normalizeArtistKey(artist),
      getPrimaryArtistKey(artist),
      normalizeArtistKey(albumArtist),
      getPrimaryArtistKey(albumArtist)
    ].filter(Boolean);
    for (const c of candidates) {
      if (cleanExemptArtistsSet.has(c)) return true;
    }
    return false;
  }

  function emitAutoDjUpdated() {
    window.dispatchEvent(new CustomEvent('omnideck:autodj-updated', {
      detail: window.OmniDeckAutoDJ?.getState?.() || null
    }));
  }
  async function triggerLocalAutoDj(options = {}) {
    const mode = options.forceMode || autoDjMode;
    const autoPlay = options.autoPlay !== false;
    const pickCount = options.count || Math.max(1, Math.min(10, parseInt(deckPrefs.autoDjBatchSize ?? 3, 10) || 3));
    if (mode === 'off' || autoDjBusy || !bridge?.library?.getSnapshot || !bridge?.library?.resolveTracks) {
      return false;
    }
    autoDjBusy = true;
    try {
      const snap = await bridge.library.getSnapshot();
      const all = Array.isArray(snap?.tracks) ? snap.tracks : [];
      if (!all.length) return false;

      const seedAnchor = Math.max(0, Math.min(1, Number(deckPrefs.autoDjSeedAnchor ?? 0.75)));
      const diversity = Math.max(0, Math.min(1, Number(deckPrefs.autoDjDiversity ?? 0.6)));
      const variety = Math.max(0, Math.min(1, Number(deckPrefs.autoDjVariety ?? 0.45)));
      const neighborWeight = Math.max(0, Math.min(1, Number(deckPrefs.autoDjNeighborWeight ?? 0.5)));
      const artistCooldown = Math.max(0, Math.min(30, parseInt(deckPrefs.autoDjArtistCooldown ?? 6, 10) || 0));
      const eraEnabled = deckPrefs.autoDjEraMatch !== false;
      const loudnessEnabled = deckPrefs.autoDjLoudnessMatch !== false;
      const tempoWeight = Math.max(0, Math.min(1, Number(deckPrefs.autoDjTempoMatch ?? 0.35)));
      const harmonicWeight = Math.max(0, Math.min(1, Number(deckPrefs.autoDjHarmonicMatch ?? 0.35)));
      const camelotCompat = autoDjCore.camelotCompat || (() => 0);
      const tempoCompat = autoDjCore.tempoCompat || (() => 0);
      const sessionLearningOn = deckPrefs.autoDjSessionLearning !== false;

      const byPath = new Map();
      for (const t of all) {
        if (t?.path) byPath.set(t.path, t);
      }

      const queueTracks = Array.isArray(state?.tracks) ? state.tracks : [];
      const existingPaths = new Set(queueTracks.map((t) => t.localPath || t.path).filter(Boolean));
      let pool = all.filter((t) => t && t.path && !existingPaths.has(t.path));
      if (!pool.length) pool = all.filter((t) => t && t.path);

      const curIdx = Math.max(0, Math.min(queueTracks.length - 1, state?.currentIndex ?? 0));
      const tailIdx = queueTracks.length - 1;
      const curRaw = queueTracks[curIdx] || null;
      const enrich = (qt) => {
        const lib = qt ? byPath.get(qt.localPath || qt.path) : null;
        return {
          genre: qt?.genre || lib?.genre || '',
          artist: qt?.artist || lib?.artist || '',
          album: qt?.album || lib?.album || '',
          year: parseTrackYear(qt) || parseTrackYear(lib),
          gain: parseTrackGain(qt) ?? parseTrackGain(lib),
          autoDj: Boolean(qt?.autoDj)
        };
      };

      const cur = curRaw ? enrich(curRaw) : null;
      const curTokens = cur ? tokenizeGenres(cur.genre) : [];

      const { idf, neighbors } = buildLibraryGenreGraph(all);
      const queueGenreWeights = new Map();
      const queueGenreSet = new Set();
      const recentArtists = new Map();
      const recentAlbums = new Map();
      const recentGenreCounts = new Map();
      const recentPrimaryCounts = new Map();
      const queueYears = [];
      const queueGains = [];

      // Anchor on user-added tracks so Auto-DJ picks never erase your original seed
      const userIndices = [];
      for (let i = 0; i < queueTracks.length; i++) {
        if (!queueTracks[i]?.autoDj) userIndices.push(i);
      }
      const anchoredUserSet = new Set(userIndices.slice(-16));
      const windowStart = Math.max(0, queueTracks.length - 30);

      for (let i = 0; i < queueTracks.length; i++) {
        const isSeed = anchoredUserSet.has(i);
        if (i < windowStart && !isSeed) continue;
        const info = enrich(queueTracks[i]);
        const distFromTail = Math.max(0, tailIdx - i);

        const contrib = isSeed
          ? Math.exp(-distFromTail / 18) * (0.45 + 0.55 * seedAnchor)
          : Math.exp(-distFromTail / 5.5) * Math.max(0.05, 1 - seedAnchor);

        const toks = tokenizeGenres(info.genre);
        for (const tok of toks) {
          queueGenreSet.add(tok);
          const idfW = idf.get(tok) || 1.0;
          const bias = sessionLearningOn ? (djSessionFeedback.genreBias.get(tok) || 0) : 0;
          const eff = Math.max(0.05, contrib * idfW * (1 + bias * 0.35));
          queueGenreWeights.set(tok, (queueGenreWeights.get(tok) || 0) + eff);
        }

        if (i >= windowStart) {
          const art = String(info.artist || '').trim().toLowerCase();
          if (art) {
            const prev = recentArtists.get(art);
            if (prev === undefined || distFromTail < prev) recentArtists.set(art, distFromTail);
          }
          const alb = String(info.album || '').trim().toLowerCase();
          if (alb) {
            const prev = recentAlbums.get(alb);
            if (prev === undefined || distFromTail < prev) recentAlbums.set(alb, distFromTail);
          }
          if (info.year && (isSeed || !userIndices.length)) queueYears.push(info.year);
          if (info.gain !== null) queueGains.push(info.gain);
        }
      }

      // Compute recent genre saturation from the TAIL of the queue (last 8 tracks, including Auto-DJ picks)
      let tailPrimary = '';
      let primaryStreak = 0;
      if (tailIdx >= 0) {
        const recentStart = Math.max(0, tailIdx - 7);
        for (let i = recentStart; i <= tailIdx; i++) {
          const toks = tokenizeGenres(enrich(queueTracks[i]).genre);
          const prim = getPrimaryGenre(toks, idf);
          if (prim) recentPrimaryCounts.set(prim, (recentPrimaryCounts.get(prim) || 0) + 1);
          for (const tok of toks) recentGenreCounts.set(tok, (recentGenreCounts.get(tok) || 0) + 1);
        }
        tailPrimary = getPrimaryGenre(tokenizeGenres(enrich(queueTracks[tailIdx]).genre), idf);
        if (tailPrimary) {
          for (let i = tailIdx; i >= Math.max(0, tailIdx - 7); i--) {
            const p = getPrimaryGenre(tokenizeGenres(enrich(queueTracks[i]).genre), idf);
            if (p === tailPrimary) primaryStreak++;
            else break;
          }
        }
      }

      // Expand 1-hop learned neighbors (normalized so strong neighbors can genuinely compete when direct genres cool down)
      const neighborTarget = new Map();
      let maxNeighborW = 0;
      if (neighborWeight > 0) {
        for (const [qTok, qW] of queueGenreWeights.entries()) {
          const nbrs = neighbors.get(qTok);
          if (!nbrs) continue;
          for (const [nTok, pmiW] of nbrs.entries()) {
            if (queueGenreSet.has(nTok)) continue;
            const contrib = qW * pmiW;
            const prev = neighborTarget.get(nTok);
            if (!prev || contrib > prev.weight) {
              neighborTarget.set(nTok, { weight: contrib, via: qTok });
              if (contrib > maxNeighborW) maxNeighborW = contrib;
            }
          }
        }
      }

      let eraMean = 0;
      let eraSpread = 999;
      if (eraEnabled && queueYears.length) {
        eraMean = queueYears.reduce((a, b) => a + b, 0) / queueYears.length;
        const variance = queueYears.reduce((a, y) => a + (y - eraMean) ** 2, 0) / queueYears.length;
        eraSpread = Math.sqrt(variance);
      }
      const tailInfo = tailIdx >= 0 ? enrich(queueTracks[tailIdx]) : cur;
      const targetGain = loudnessEnabled ? (tailInfo?.gain ?? (queueGains.length ? queueGains[queueGains.length - 1] : null)) : null;
      const maxQueueW = Math.max(1e-6, ...queueGenreWeights.values());

      // Mode-specific candidate pre-filtering
      let workingPool = pool;
      let strictFallbackUsed = false;

      if (mode === 'genre-any' && queueGenreSet.size) {
        const exact = pool.filter((t) => tokenizeGenres(t.genre).some((tok) => queueGenreSet.has(tok)));
        if (exact.length) workingPool = exact;
        else strictFallbackUsed = true;
      } else if (mode === 'genre-all') {
        const required = curTokens.length ? curTokens : [...queueGenreWeights.entries()]
          .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
        if (required.length) {
          const allMatch = pool.filter((t) => {
            const set = new Set(tokenizeGenres(t.genre));
            return required.every((tok) => set.has(tok));
          });
          if (allMatch.length >= pickCount) {
            workingPool = allMatch;
          } else {
            const partial = pool
              .map((t) => {
                const set = new Set(tokenizeGenres(t.genre));
                const hits = required.filter((tok) => set.has(tok)).length;
                return { t, hits };
              })
              .filter((x) => x.hits > 0)
              .sort((a, b) => b.hits - a.hits);
            if (partial.length) {
              workingPool = partial.map((x) => x.t);
              strictFallbackUsed = allMatch.length === 0;
            }
          }
        }
      }

      const circadianOn = deckPrefs.circadianDjEnabled !== false;
      const circadianStrength = Math.max(0, Math.min(1, Number(deckPrefs.circadianDjStrength ?? 0.35)));
      const circadianWeights = (circadianOn && circadianStrength > 0) ? getCircadianGenreWeights() : new Map();

      const _normTrackKey = (tr) => {
        const a = String(tr?.artist || '').toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
        const ti = String(tr?.title || '').toLowerCase()
          .replace(/\s*[\(\[][^\)\]]*(remaster|live|deluxe|edit|version|mix|mono|stereo|bonus|explicit|clean)[^\)\]]*[\)\]]/g, '')
          .replace(/[^a-z0-9]+/g, ' ').trim();
        return (a && ti) ? `${a}::${ti}` : '';
      };
      const trackCooldownHrs = Math.max(0, Math.min(720, Number(deckPrefs.autoDjTrackCooldownHours ?? 24)));
      const trackCooldownMs = trackCooldownHrs * 3600 * 1000;
      const nowMs = Date.now();
      const lastPlayedByKey = new Map();
      for (const tr of byPath.values()) {
        const lp = Number(tr?.lastPlayedAt || 0);
        if (lp <= 0) continue;
        const k = _normTrackKey(tr);
        if (k && lp > (lastPlayedByKey.get(k) || 0)) lastPlayedByKey.set(k, lp);
      }
      if (trackCooldownMs > 0) {
        const freshPool = workingPool.filter((tr) => {
          const lp = Math.max(Number(tr.lastPlayedAt || 0), lastPlayedByKey.get(_normTrackKey(tr)) || 0);
          return !lp || (nowMs - lp) >= trackCooldownMs;
        });
        if (freshPool.length >= pickCount) workingPool = freshPool;
      }
      if (autoDjSteering.bannedArtists.size) {
        const unbanned = workingPool.filter((tr) => !autoDjSteering.bannedArtists.has(String(tr.artist || '').trim().toLowerCase()));
        if (unbanned.length >= pickCount) workingPool = unbanned;
      }

      const scored = workingPool.map((t) => {
        const toks = tokenizeGenres(t.genre);
        const primary = getPrimaryGenre(toks, idf);
        const art = String(t.artist || '').trim().toLowerCase();
        const alb = String(t.album || '').trim().toLowerCase();
        const year = parseTrackYear(t);
        const gain = parseTrackGain(t);
        const plays = Number(t.playCount || 0);

        let directScore = 0;
        let neighborScore = 0;
        const directHits = [];
        let bestNeighbor = null;

        for (const tok of toks) {
          const qW = queueGenreWeights.get(tok);
          if (qW) {
            directScore += qW / maxQueueW;
            directHits.push(tok);
          } else if ((mode === 'smart' || mode === 'discovery') && maxNeighborW > 0) {
            const nbr = neighborTarget.get(tok);
            if (nbr) {
              const normNbr = (nbr.weight / maxNeighborW) * (0.95 * neighborWeight);
              neighborScore += normNbr;
              if (!bestNeighbor || nbr.weight > bestNeighbor.weight) {
                bestNeighbor = { tok, via: nbr.via, weight: nbr.weight };
              }
            }
          }
        }
        const denom = Math.sqrt(Math.max(1, toks.length));
        const genreAffinity = (directScore + neighborScore) / denom;

        // Strong tail-aware genre saturation penalty + fresh-genre rotation bonus
        let diversityAdj = 0;
        if (diversity > 0 && toks.length && mode !== 'genre-all') {
          const primRecent = recentPrimaryCounts.get(primary) || 0;
          const tokRecent = toks.reduce((m, tok) => Math.max(m, recentGenreCounts.get(tok) || 0), 0);
          if (primRecent > 0) diversityAdj -= diversity * primRecent * 1.15;
          else if (tokRecent >= 2) diversityAdj -= diversity * (tokRecent - 1) * 0.65;

          if (primary && primary === tailPrimary) {
            diversityAdj -= diversity * (0.85 + primaryStreak * 0.75);
          }

          const hasFreshQueueGenre = toks.some((tok) => queueGenreSet.has(tok) && (recentGenreCounts.get(tok) || 0) === 0);
          if (hasFreshQueueGenre) diversityAdj += diversity * 1.15;
          else if (bestNeighbor && primRecent === 0 && primaryStreak >= 2) {
            diversityAdj += diversity * 0.65;
          }
        }

        let allBonus = 0;
        if (mode === 'genre-all' && curTokens.length) {
          const set = new Set(toks);
          const hits = curTokens.filter((k) => set.has(k)).length;
          allBonus = (hits / curTokens.length) * 3.0;
        }

        let eraScore = 0;
        let eraNote = '';
        if (eraEnabled && eraMean && year && eraSpread <= 14) {
          const diff = Math.abs(year - eraMean);
          eraScore = Math.max(-0.4, 0.75 * Math.exp(-diff / 9));
          if (diff <= 4) eraNote = `${year}`;
        }

        let loudnessScore = 0;
        if (loudnessEnabled && targetGain !== null && gain !== null) {
          const dbDiff = Math.abs(gain - targetGain);
          loudnessScore = Math.max(-0.5, 0.55 * Math.exp(-dbDiff / 4.5));
        }
        const _refTrack = byPath.get(queueTracks[tailIdx]?.localPath || queueTracks[tailIdx]?.path || '') || byPath.get(curRaw?.localPath || curRaw?.path || '');
        if (tempoWeight > 0 && _refTrack?.bpm && t?.bpm) {
          loudnessScore += tempoCompat(_refTrack.bpm, t.bpm) * 0.65 * tempoWeight;
        }
        if (harmonicWeight > 0 && _refTrack?.camelot && t?.camelot) {
          loudnessScore += camelotCompat(_refTrack.camelot, t.camelot) * 0.65 * harmonicWeight;
        }

        let cooldownPenalty = 0;
        if (trackCooldownMs > 0) {
          const _lp = Math.max(Number(t.lastPlayedAt || 0), lastPlayedByKey.get(_normTrackKey(t)) || 0);
          if (_lp > 0) {
            const _age = nowMs - _lp;
            if (_age < trackCooldownMs) {
              cooldownPenalty -= 4.5;
            } else if (_age < trackCooldownMs * 3) {
              const _decay = 1 - ((_age - trackCooldownMs) / (trackCooldownMs * 2));
              cooldownPenalty -= 1.2 * _decay;
            }
          }
        }
        const artDist = recentArtists.get(art);
        if (artistCooldown > 0 && artDist !== undefined && artDist <= artistCooldown) {
          const ratio = 1 - (artDist / (artistCooldown + 1));
          cooldownPenalty -= 0.9 + ratio * 2.6;
        }
        const albDist = recentAlbums.get(alb);
        if (albDist !== undefined) {
          cooldownPenalty -= albDist <= 4 ? 1.5 : 0.6;
        }

        let feedbackScore = 0;
        if (sessionLearningOn) {
          feedbackScore = djSessionFeedback.artistBias.get(art) || 0;
          for (const tok of toks) feedbackScore += (djSessionFeedback.genreBias.get(tok) || 0) * 0.4;
        }

        let discoveryScore = 0;
        if (mode === 'discovery') {
          discoveryScore = 2.4 / (1 + plays * 0.75);
        } else if (mode === 'smart') {
          discoveryScore = plays === 0 ? 0.35 : (0.2 / (1 + plays * 0.15));
        }

        let circadianScore = 0;
        if (circadianWeights.size && toks.length) {
          let bestC = 0;
          for (const tok of toks) bestC = Math.max(bestC, circadianWeights.get(tok) || 0);
          circadianScore = bestC * circadianStrength * 0.85;
        }

        let steeringScore = 0;
        const steeringReasons = [];
        const refBpm = Number(_refTrack?.bpm || 0);
        const candBpm = Number(t?.bpm || 0);
        const candDr = Number(t?.drScore ?? t?.dr ?? 0);
        const hasShelf16k = typeof autoDjCore.hasSpectralShelf16k === 'function'
          ? autoDjCore.hasSpectralShelf16k(t)
          : (() => {
              const s = String(t?.spectralStatus || t?.specStatus || t?.spec_status || '').toLowerCase();
              const khz = Number(t?.spectralCutoffKhz);
              return s === 'shelf-16k' || s === 'fake' || s === '16k!' || (Number.isFinite(khz) && khz > 0 && khz <= 16.5);
            })();

        if (autoDjSteering.energy === 'chill') {
          if (refBpm > 0 && candBpm > 0) {
            const ratio = candBpm / refBpm;
            if (ratio <= 0.96 && ratio >= 0.65) { steeringScore += 0.95; steeringReasons.push('chill tempo'); }
            else if (ratio > 1.08) steeringScore -= 0.85;
          } else if (candBpm > 0 && candBpm <= 102) {
            steeringScore += 0.65;
            steeringReasons.push(`${Math.round(candBpm)} BPM`);
          }
          if (candDr >= 9) steeringScore += 0.35;
        } else if (autoDjSteering.energy === 'lock') {
          if (refBpm > 0 && candBpm > 0) {
            const pctDiff = Math.abs(candBpm - refBpm) / refBpm;
            if (pctDiff <= 0.06) { steeringScore += 1.05; steeringReasons.push('tempo lock'); }
            else if (pctDiff > 0.16) steeringScore -= 0.7;
          }
          if (_refTrack?.camelot && t?.camelot && camelotCompat(_refTrack.camelot, t.camelot) >= 0.75) {
            steeringScore += 0.55;
            steeringReasons.push(`key ${t.camelot}`);
          }
        } else if (autoDjSteering.energy === 'ramp') {
          if (refBpm > 0 && candBpm > 0) {
            const ratio = candBpm / refBpm;
            if (ratio >= 1.02 && ratio <= 1.15) { steeringScore += 1.05; steeringReasons.push('energy ramp'); }
            else if (ratio < 0.95) steeringScore -= 0.75;
          }
        } else if (autoDjSteering.energy === 'heavy') {
          if (candBpm >= 118) { steeringScore += 0.85; steeringReasons.push(`${Math.round(candBpm)} BPM`); }
          else if (candBpm > 0 && candBpm < 95) steeringScore -= 0.65;
          if (gain !== null && gain <= -5.5) steeringScore += 0.45;
        }

        if (autoDjSteering.highDr && candDr > 0) {
          if (candDr >= 10) { steeringScore += 0.95; steeringReasons.push(`DR${candDr}`); }
          else if (candDr <= 6) steeringScore -= 0.85;
        }
        if (autoDjSteering.cleanOnly && hasShelf16k) {
          if (isArtistCleanExempt(t?.artist, t?.albumArtist)) {
            steeringReasons.push('clean-exempt');
          } else {
            steeringScore -= 3.5;
          }
        }
        if (autoDjSteering.deepCuts) {
          if (plays === 0) { steeringScore += 1.15; steeringReasons.push('deep cut'); }
          else steeringScore += 0.45 / (1 + plays * 0.65);
        }
        if (autoDjSteering.eraLock && eraMean && year) {
          const diff = Math.abs(year - eraMean);
          if (diff <= 4) { steeringScore += 0.9; if (!eraNote) steeringReasons.push(`${year}`); }
          else if (diff > 10) steeringScore -= 0.75;
        }

        for (const scorer of customAutoDjScorers.values()) {
          try {
            const res = scorer({ track: t, refTrack: _refTrack, mode, steering: autoDjSteering, plays, year, gain });
            if (res && Number.isFinite(res.delta)) steeringScore += res.delta;
            if (res?.reason) steeringReasons.push(String(res.reason));
          } catch {}
        }

        let total = 0;
        if (mode === 'random') {
          total = 1.0 + cooldownPenalty * 0.5 + feedbackScore * 0.4 + steeringScore * 0.6 + Math.random() * 0.8;
        } else if (mode === 'discovery') {
          total = discoveryScore + genreAffinity * 1.35 + diversityAdj + circadianScore * 0.7 + eraScore * 0.5 + loudnessScore * 0.5 + cooldownPenalty + feedbackScore + steeringScore;
        } else {
          total = genreAffinity * 2.0 + allBonus + diversityAdj + circadianScore + eraScore + loudnessScore + discoveryScore + cooldownPenalty + feedbackScore + steeringScore;
        }

        const reasons = [];
        if (directHits.length) reasons.push(directHits.slice(0, 2).join(' + '));
        else if (bestNeighbor) reasons.push(`neighbor: ${bestNeighbor.tok} (via ${bestNeighbor.via})`);
        if (diversityAdj >= 0.4) reasons.push('genre rotation');
        if (circadianScore >= 0.25) reasons.push('time-of-day vibe');
        if (eraNote) reasons.push(eraNote);
        if (mode === 'discovery' && plays === 0) reasons.push('unplayed');
        for (const sr of steeringReasons) {
          if (!reasons.includes(sr)) reasons.push(sr);
        }

        return {
          track: t,
          tokens: toks,
          primary,
          score: total,
          weight: 1,
          reason: reasons.join(' · ') || mode,
          factors: {
            genre: Number((genreAffinity * 2.0).toFixed(2)),
            diversity: Number(diversityAdj.toFixed(2)),
            era: Number(eraScore.toFixed(2)),
            flow: Number(loudnessScore.toFixed(2)),
            steering: Number(steeringScore.toFixed(2)),
            feedback: Number(feedbackScore.toFixed(2))
          }
        };
      });

      scored.sort((a, b) => b.score - a.score);
      const maxScore = scored.length ? scored[0].score : 0;
      const temperature = 0.75 + variety * 2.0;
      for (const item of scored) {
        item.weight = Math.exp(Math.max(-8, Math.min(0, (item.score - maxScore) / temperature)));
      }

      const topK = mode === 'random'
        ? Math.min(60, scored.length)
        : Math.round((mode === 'discovery' ? 20 : 14) + variety * 28);
      const chosen = weightedSampleWithoutReplacement(scored, pickCount, topK, diversity, mode);
      if (!chosen.length) return false;

      const replaceIdx = Number.isInteger(options.replaceIndex) ? options.replaceIndex : -1;
      const resolved = await bridge.library.resolveTracks(chosen.map((c) => c.track.path));
      if (!resolved || !resolved.length) return false;

      const reasonByPath = new Map(chosen.map((c) => [c.track.path, c.reason]));
      const metaByPath = new Map(chosen.map((c) => [c.track.path, c.track]));
      for (const rt of resolved) {
        const meta = metaByPath.get(rt.localPath || rt.path);
        rt.autoDj = true;
        rt.autoDjReason = reasonByPath.get(rt.localPath || rt.path) || mode;
        if (meta) {
          if (meta.bpm && !rt.bpm) rt.bpm = meta.bpm;
          if (meta.camelot && !rt.camelot) rt.camelot = meta.camelot;
          if ((meta.drScore ?? meta.dr) != null && rt.drScore == null) rt.drScore = meta.drScore ?? meta.dr;
          if (meta.lufs != null && rt.lufs == null) rt.lufs = meta.lufs;
        }
      }

      if (replaceIdx >= 0 && replaceIdx < state.tracks.length && resolved[0]) {
        const origIdx = state.tracks[replaceIdx]?.originalIndex ?? replaceIdx;
        resolved[0].originalIndex = origIdx;
        resolved[0].autoDjLocked = false;
        state.tracks[replaceIdx] = resolved[0];
        saveState(true, false);
        renderAll();
      } else {
        const nextIdx = state.tracks.length;
        const base = state.tracks.reduce((m, t) => Math.max(m, (t.originalIndex ?? 0) + 1), state.tracks.length);
        state.tracks.push(...stampOriginalIndices(resolved, base));
        if (autoPlay) loadTrack(nextIdx, true, 0);
        saveState(true, false);
        renderAll();
      }

      lastAutoDjDecision = {
        timestamp: Date.now(),
        mode,
        steering: {
          ...autoDjSteering,
          bannedArtists: [...autoDjSteering.bannedArtists],
          cleanExemptArtists: [...cleanExemptArtistsSet]
        },
        picks: chosen.map((c) => ({
          path: c.track.path,
          title: c.track.title || '',
          artist: c.track.artist || '',
          album: c.track.album || '',
          bpm: c.track.bpm || null,
          camelot: c.track.camelot || null,
          dr: c.track.drScore ?? c.track.dr ?? null,
          lufs: c.track.lufs ?? null,
          specStatus: c.track.spectralStatus || c.track.specStatus || c.track.spec_status || null,
          score: Number((c.score || 0).toFixed(2)),
          reason: c.reason || mode,
          factors: c.factors || null
        }))
      };
      emitAutoDjUpdated();

      const topReason = chosen[0]?.reason ? ` — ${chosen[0].reason}` : '';
      const fbNote = strictFallbackUsed ? ' (relaxed)' : '';
      showToast(replaceIdx >= 0
        ? `Auto-DJ swapped slot #${replaceIdx + 1}${topReason}`
        : `Auto-DJ (${AUTODJ_LABELS[mode] || mode}${fbNote}): queued ${resolved.length}${topReason}`);
      return true;
    } catch {
      return false;
    } finally {
      autoDjBusy = false;
    }
  }

  window.OmniDeckAutoDJ = {
    getState() {
      return {
        mode: autoDjMode,
        busy: Boolean(autoDjBusy),
        steering: {
          energy: autoDjSteering.energy,
          highDr: Boolean(autoDjSteering.highDr),
          cleanOnly: Boolean(autoDjSteering.cleanOnly),
          deepCuts: Boolean(autoDjSteering.deepCuts),
          eraLock: Boolean(autoDjSteering.eraLock),
          bannedArtists: [...autoDjSteering.bannedArtists],
          cleanExemptArtists: [...cleanExemptArtistsSet]
        },
        lastDecision: lastAutoDjDecision,
        currentTrack: state?.tracks?.[state.currentIndex] || null
      };
    },
    setMode(nextMode) {
      if (!AUTODJ_MODES.includes(nextMode)) return false;
      autoDjMode = nextMode;
      try { localStorage.setItem(AUTODJ_MODE_KEY, autoDjMode); } catch {}
      syncQueueGuardUi();
      emitAutoDjUpdated();
      return true;
    },
    setSteering(patch) {
      if (!patch || typeof patch !== 'object') return this.getState();
      if (['neutral', 'chill', 'lock', 'ramp', 'heavy'].includes(patch.energy)) autoDjSteering.energy = patch.energy;
      if (typeof patch.highDr === 'boolean') autoDjSteering.highDr = patch.highDr;
      if (typeof patch.cleanOnly === 'boolean') autoDjSteering.cleanOnly = patch.cleanOnly;
      if (typeof patch.deepCuts === 'boolean') autoDjSteering.deepCuts = patch.deepCuts;
      if (typeof patch.eraLock === 'boolean') autoDjSteering.eraLock = patch.eraLock;
      emitAutoDjUpdated();
      return this.getState();
    },
    resetSteering() {
      autoDjSteering.energy = 'neutral';
      autoDjSteering.highDr = false;
      autoDjSteering.cleanOnly = false;
      autoDjSteering.deepCuts = false;
      autoDjSteering.eraLock = false;
      autoDjSteering.bannedArtists.clear();
      emitAutoDjUpdated();
      return this.getState();
    },
    banArtist(artist) {
      const k = String(artist || '').trim().toLowerCase();
      if (!k) return false;
      autoDjSteering.bannedArtists.add(k);
      emitAutoDjUpdated();
      return true;
    },
    unbanArtist(artist) {
      const k = String(artist || '').trim().toLowerCase();
      const ok = autoDjSteering.bannedArtists.delete(k);
      if (ok) emitAutoDjUpdated();
      return ok;
    },
    exemptCleanArtist(artist, opts = {}) {
      const usePrimary = opts?.usePrimary !== false;
      const k = usePrimary ? (getPrimaryArtistKey(artist) || normalizeArtistKey(artist)) : normalizeArtistKey(artist);
      if (!k) return false;
      cleanExemptArtistsSet.add(k);
      persistCleanExemptArtists();
      emitAutoDjUpdated();
      return true;
    },
    unexemptCleanArtist(artist) {
      const norm = normalizeArtistKey(artist);
      const prim = getPrimaryArtistKey(artist);
      let ok = false;
      if (norm && cleanExemptArtistsSet.delete(norm)) ok = true;
      if (prim && cleanExemptArtistsSet.delete(prim)) ok = true;
      if (ok) {
        persistCleanExemptArtists();
        emitAutoDjUpdated();
      }
      return ok;
    },
    isCleanExempt(artist, albumArtist) {
      return isArtistCleanExempt(artist, albumArtist);
    },
    getCleanExemptArtists() {
      return [...cleanExemptArtistsSet];
    },
    getUpcoming(limit = 12) {
      if (!state || !Array.isArray(state.tracks)) return [];
      const curIdx = Number(state.currentIndex ?? -1);
      const start = Math.max(0, curIdx + 1);
      const out = [];
      for (let i = start; i < Math.min(state.tracks.length, start + Math.max(1, limit)); i++) {
        const t = state.tracks[i];
        if (!t) continue;
        out.push({
          index: i,
          path: t.localPath || t.filePath || t.path || '',
          title: t.title || 'Unknown',
          artist: t.artist || '',
          album: t.albumTitle || t.album || '',
          autoDj: Boolean(t.autoDj),
          autoDjReason: t.autoDjReason || '',
          locked: Boolean(t.autoDjLocked),
          bpm: t.bpm || null,
          camelot: t.camelot || null,
          dr: t.drScore ?? t.dr ?? null,
          lufs: t.lufs ?? null
        });
      }
      return out;
    },
    toggleLockTrack(index) {
      if (!state || !Array.isArray(state.tracks) || index < 0 || index >= state.tracks.length) return false;
      const tr = state.tracks[index];
      if (!tr) return false;
      tr.autoDjLocked = !tr.autoDjLocked;
      saveState(true, false);
      renderAll();
      emitAutoDjUpdated();
      return Boolean(tr.autoDjLocked);
    },
    async swapUpcomingTrack(index) {
      if (!state || !Array.isArray(state.tracks)) return false;
      const curIdx = Number(state.currentIndex ?? -1);
      if (index <= curIdx || index >= state.tracks.length) return false;
      if (autoDjMode === 'off') this.setMode('smart');
      return triggerLocalAutoDj({ autoPlay: false, count: 1, replaceIndex: index });
    },
    async rerollUpcoming() {
      if (autoDjMode === 'off') this.setMode('smart');
      const curIdx = Number(state?.currentIndex ?? -1);
      let dropped = 0;
      if (Array.isArray(state?.tracks) && curIdx >= 0) {
        const head = state.tracks.slice(0, curIdx + 1);
        const tail = [];
        for (const t of state.tracks.slice(curIdx + 1)) {
          if (!t?.autoDj || t.autoDjLocked) tail.push(t);
          else dropped++;
        }
        state.tracks = [...head, ...tail];
        saveState(true, false);
        renderAll();
      }
      const targetCount = dropped > 0 ? dropped : undefined;
      return triggerLocalAutoDj({ autoPlay: false, count: targetCount });
    },
    async triggerNow(opts = {}) {
      return triggerLocalAutoDj(opts);
    },
    registerScorer(id, fn) {
      if (!id || typeof fn !== 'function') return false;
      customAutoDjScorers.set(String(id), fn);
      return true;
    },
    unregisterScorer(id) {
      return customAutoDjScorers.delete(String(id));
    }
  };

  function clearUpcoming() {
    if (!state || state.currentIndex >= state.tracks.length - 1) return;
    pushQueueSnapshot('clear-upcoming');
    state.tracks = state.tracks.slice(0, state.currentIndex + 1);
    prebufferedUrl = '';
    saveState(true, false);
    renderAll();
    showToast('Cleared upcoming tracks');
  }

  function clearQueue() {
    pushQueueSnapshot('clear-queue');
    cancelActiveCrossfade(true);
    clearPendingSeek();
    currentLoadedUrl = '';
    streamRefreshTried.clear();
    state = null;
    deckOwnsPlayback = false;
    for (const el of [deckA, deckB]) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    prebufferedUrl = '';
    bridge.deleteStore(STORAGE_KEY);
    if ('mediaSession' in navigator) {
      try { navigator.mediaSession.playbackState = 'none'; } catch (_) {}
    }
    renderAll();
    reportDesktopState();
  }

  async function refreshExpiredStream() {
    if (isRefreshingTokens || !state) return;
    const track = state.tracks[state.currentIndex];
    if (!track || track.isLocal || !track.releaseUrl) return;
    isRefreshingTokens = true;
    const resumeAt = audio.currentTime || state.currentTime || 0;
    const wasPlaying = Boolean(state.isPlaying);
    try {
      const res = await bridge.refreshStreamUrl(track.releaseUrl);
      if (res?.ok && Array.isArray(res.tracks) && res.tracks.length) {
        const byNum = new Map(res.tracks.map((t) => [t.trackNum, t.streamUrl]));
        let updatedAny = false;
        state.tracks.forEach((t) => {
          if (t.releaseUrl === track.releaseUrl && byNum.has(t.trackNum)) {
            t.streamUrl = byNum.get(t.trackNum);
            updatedAny = true;
          }
        });
        if (updatedAny) {
          showToast('Refreshed Bandcamp stream URL');
          loadTrack(state.currentIndex, wasPlaying, resumeAt, true);
          return;
        }
      }
      showToast(`Stream unavailable: ${track.title}`);
      saveState(true, false, false);
    } catch (err) {
      console.warn('[Deck] Stream refresh failed:', err);
      showToast(`Stream refresh failed: ${track.title}`);
      saveState(true, false, false);
    } finally {
      isRefreshingTokens = false;
    }
  }

  // Media events (bound via onActiveAudio so fading-out standby deck never fires UI/ended/timeupdate events)
  onActiveAudio('play', () => {
    ensureAudioGraph();
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    if (audio) {
      audio.volume = 1.0;
      audio.muted = false;
    }
    applyVideoAudioDelay();
    bridge?.bandcampView?.pauseMedia?.().catch(() => {});
    syncVideoStageUi();
    revealVideoOsd();
    kickVisualizer();
    if (typeof ensureEqRtaLoop === 'function') ensureEqRtaLoop();
    if (typeof window.__syncAnalysisLoop === 'function') window.__syncAnalysisLoop();
    renderTransportAndHero();
    saveState(true, false);
    reportDesktopState();
  });

  onActiveAudio('playing', () => {
    ensureAudioGraph();
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    if (audio) {
      audio.volume = 1.0;
      audio.muted = false;
    }
    applyVideoAudioDelay();
    const track = state?.tracks?.[state.currentIndex];
    if (track?.id) streamRefreshTried.delete(track.id);
    syncVideoStageUi();
    revealVideoOsd();
  });

  onActiveAudio('pause', () => {
    saveCurrentMediaProgress(true);
    syncVideoStageUi();
    renderTransportAndHero();
    if (deckOwnsPlayback) {
      saveState(true, false);
    }
    reportDesktopState();
  });

  onActiveAudio('emptied', () => {
    syncVideoStageUi();
  });

  onActiveAudio('enterpictureinpicture', () => syncVideoStageUi());
  onActiveAudio('leavepictureinpicture', () => syncVideoStageUi());

  onActiveAudio('timeupdate', () => {
    updateTimeReadouts();
    updateMediaSessionPosition(false);
    const track = state?.tracks?.[state.currentIndex];
    const { cur: curTime, dur } = getPlaybackTiming();
    checkSponsorBlockSkip(curTime);
    saveCurrentMediaProgress(false);
    if (track && !track.isLocal && track.trackId && curTime >= 12) {
      const key = String(track.trackId);
      if (!pingedTrackIds.has(key)) {
        pingedTrackIds.add(key);
        bridge.pingPlayStat(track);
        if (bridge.library) bridge.library.recordPlay(track);
      }
    }
    if (dur > 0 && (curTime / dur >= 0.55 || dur - curTime <= 30)) {
      prebufferNext();
    }
    const xfSec = Number(deckPrefs.crossfadeSec || 0);
    if (xfSec > 0 && dur > xfSec + 1.5 && deckOwnsPlayback && state?.isPlaying && !stopAfterCurrent) {
      const nextIdx = state.repeatMode === 'one'
        ? state.currentIndex
        : (state.currentIndex < state.tracks.length - 1
            ? state.currentIndex + 1
            : (state.repeatMode === 'all' ? 0 : -1));
      const nextTrack = nextIdx >= 0 ? state.tracks[nextIdx] : null;

      // Album-aware gapless: bypass crossfade between consecutive tracks of the same album
      let sameAlbumGapless = false;
      if (track && nextTrack && nextIdx !== state.currentIndex) {
        const curAlb = String(track.albumTitle || track.album || '').trim().toLowerCase();
        const nxtAlb = String(nextTrack.albumTitle || nextTrack.album || '').trim().toLowerCase();
        if (curAlb && curAlb === nxtAlb) {
          const curArt = String(track.albumArtist || track.artist || '').trim().toLowerCase();
          const nxtArt = String(nextTrack.albumArtist || nextTrack.artist || '').trim().toLowerCase();
          const curNum = Number(track.trackNum || track.trackNumber || track.track || 0);
          const nxtNum = Number(nextTrack.trackNum || nextTrack.trackNumber || nextTrack.track || 0);
          const sequentialNums = (curNum > 0 && nxtNum > 0) ? (nxtNum === curNum + 1) : !state.isShuffled;
          if ((!curArt || !nxtArt || curArt === nxtArt) && sequentialNums) {
            sameAlbumGapless = true;
          }
        }
      }

      if (nextTrack && !sameAlbumGapless) {
        // Waveform-aware dead-air outro detection: start crossfade where audio actually tails off
        let effectiveEnd = dur;
        try {
          const trackPath = track?.localPath || track?.filePath || track?.path || '';
          const peaks = (typeof currentWaveformPeaks !== 'undefined') ? currentWaveformPeaks : null;
          const wfKey = (typeof currentWaveformKey !== 'undefined') ? currentWaveformKey : '';
          if (trackPath && wfKey === trackPath && Array.isArray(peaks) && peaks.length >= 20 && dur >= 20) {
            let silentBars = 0;
            for (let i = peaks.length - 1; i >= 0; i--) {
              if (Number(peaks[i] || 0) < 0.045) silentBars++;
              else break;
            }
            const trailingSilenceSec = (silentBars / peaks.length) * dur;
            if (trailingSilenceSec >= 2.5) {
              const trimSec = Math.min(trailingSilenceSec - 0.8, 25);
              if (dur - trimSec > xfSec + 3) effectiveEnd = dur - trimSec;
            }
          }
        } catch { /* ignore */ }

        const rem = effectiveEnd - curTime;
        if (rem <= xfSec && !audio.dataset.xfDone && !xfadeInProgress) {
          audio.dataset.xfDone = '1';
          const fadeDur = Math.max(0.25, Math.min(xfSec, Math.max(0.25, rem)));
          const started = startDualDeckCrossfade(nextIdx, fadeDur);
          if (!started) {
            // Fallback if Web Audio context is unavailable
            delete audio.dataset.xfDone;
          }
        }
      }
    }
    if (deckOwnsPlayback) saveState(false, false);
  });

  const onMetaOrDuration = (ev) => {
    const track = state?.tracks?.[state.currentIndex];
    if (ev?.type === 'loadedmetadata') {
      const tc = getDeckTranscode(audio);
      if (tc && tc.isWeb && tc.active && tc.offsetSec < 0.05 && Number.isFinite(audio.duration) && audio.duration > 0) {
        // Direct HTTP Range proxy succeeded — allow instant native browser seeking!
        tc.active = false;
      }
      if (audio.videoWidth > 0) {
        openVideoStageIfNeeded();
      } else if (track?.isLocal && isTrackVideoCandidate(track) && !getDeckTranscode(audio)?.active) {
        if (triggerVideoTranscodeFallback(track, getPlaybackTiming().cur)) {
          return;
        }
      }
      if (activeSubRawVtt) applySubtitlesToDeck(audio);
      syncVideoStageUi();
    }
    syncActiveTrackDuration();
    updateTimeReadouts();
  };
  onActiveAudio('loadedmetadata', onMetaOrDuration);
  onActiveAudio('durationchange', onMetaOrDuration);

  onActiveAudio('ended', () => {
    clearDeckTranscode(audio);
    syncVideoStageUi();
    if (!state) return;
    if (stopAfterCurrent) {
      stopAfterCurrent = false;
      syncDspUi();
      state.isPlaying = false;
      state.currentTime = 0;
      saveState(true, false);
      renderAll();
      showToast('Stopped after current track');
      return;
    }
    if (state.repeatMode === 'one') loadTrack(state.currentIndex, true, 0);
    else if (state.currentIndex < state.tracks.length - 1) loadTrack(state.currentIndex + 1, true, 0);
    else if (state.repeatMode === 'all') loadTrack(0, true, 0);
    else {
      if (autoDjMode !== 'off') {
        triggerLocalAutoDj().then((added) => {
          if (!added) {
            state.isPlaying = false;
            state.currentTime = 0;
            saveState(true, false);
            renderAll();
          }
        });
        return;
      }
      state.isPlaying = false;
      state.currentTime = 0;
      saveState(true, false);
      renderAll();
    }
  });

  onActiveAudio('error', () => {
    if (!audio.getAttribute('src')) return;
    const track = state?.tracks?.[state.currentIndex];
    const code = audio.error?.code;
    const msg = audio.error?.message || '';
    console.warn(`[Deck] Media error (code=${code || '?'}): ${msg} — ${track?.streamUrl || ''}`);
    if (track?.isLocal && isTrackVideoCandidate(track) && !getDeckTranscode(audio)?.active) {
      if (triggerVideoTranscodeFallback(track, state?.currentTime || 0)) {
        return;
      }
    }
    if (isWebVideoTrack(track)) {
      showToast(`Web stream failed (code ${code || '?'}): ${track.title || 'Check yt-dlp / URL'}`);
      saveState(true, false, false);
      renderTransportAndHero();
      syncVideoStageUi();
      return;
    }
    if (track && !track.isLocal && track.releaseUrl && !streamRefreshTried.has(track.id)) {
      streamRefreshTried.add(track.id);
      refreshExpiredStream();
    } else if (track?.isLocal) {
      showToast(`Could not play local file (code ${code || '?'}): ${track.title}`);
      saveState(true, false, false);
      renderTransportAndHero();
    } else if (track) {
      showToast(`Audio error (code ${code || '?'}): ${track.title}`);
      saveState(true, false, false);
      renderTransportAndHero();
    }
    syncVideoStageUi();
  });

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function isUsingRemoteMirror() {
    return Boolean(remoteMirror && remoteMirror.hasTrack && (isMirroringRemoteOwner() || !deckOwnsPlayback));
  }

  function getPlaybackTiming() {
    const track = state?.tracks?.[state.currentIndex] || null;
    const useRemote = isUsingRemoteMirror();
    if (useRemote) {
      const rCur = Number(remoteMirror.currentTime);
      const rDur = Number(remoteMirror.duration);
      const cur = (Number.isFinite(rCur) && rCur >= 0) ? rCur : 0;
      const dur = (Number.isFinite(rDur) && rDur > 0)
        ? rDur
        : (Number(track?.duration) > 0 ? Number(track.duration) : 0);
      return { cur, dur, track, useRemote: true };
    }
    const tc = getDeckTranscode(audio);
    const tcOffset = (tc && tc.active && Number.isFinite(tc.offsetSec)) ? tc.offsetSec : 0;
    const rawCur = audio.src
      ? ((Number.isFinite(audio.currentTime) && audio.currentTime >= 0) ? audio.currentTime : 0)
      : (Number(state?.currentTime) || 0);
    const cur = audio.src ? (tcOffset + rawCur) : rawCur;
    const nativeDur = (audio.src && Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : 0;
    const tcDur = (tc && tc.active && Number.isFinite(tc.probedDuration) && tc.probedDuration > 0) ? tc.probedDuration : 0;
    const dur = (!tc?.active && nativeDur > 0)
      ? nativeDur
      : (tcDur > 0 ? tcDur : (Number(track?.duration) > 0 ? Number(track.duration) : nativeDur));
    return { cur, dur, track, useRemote: false };
  }

  function syncActiveTrackDuration() {
    const { track, useRemote } = getPlaybackTiming();
    const tc = getDeckTranscode(audio);
    const liveDur = useRemote
      ? Number(remoteMirror?.duration)
      : (tc?.active ? Number(tc.probedDuration || 0) : (audio.src ? audio.duration : 0));
    if (track && Number.isFinite(liveDur) && liveDur > 0 && (!(Number(track.duration) > 0) || Math.abs((Number(track.duration) || 0) - liveDur) > 1.5)) {
      track.duration = liveDur;
      renderQueue();
      return true;
    }
    return false;
  }

  function updateTimeReadouts() {
    if (isScrubbingTranscode) return;
    const { cur, dur } = getPlaybackTiming();
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;

    $('cur-time').textContent = formatTime(cur);
    $('dur-time').textContent = formatTime(dur);
    $('seek').max = String(Math.max(dur, 1));
    $('seek').value = String(Math.min(cur, Math.max(dur, 1)));
    $('seek-fill').style.width = `${pct}%`;
    if (typeof window.__drawWaveform === 'function') window.__drawWaveform(pct / 100);

    $('shade-time').textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
    $('shade-seek').max = String(Math.max(dur, 1));
    $('shade-seek').value = String(Math.min(cur, Math.max(dur, 1)));

    if (!vidOsdScrubbing) {
      const osdSeek = $('vid-osd-seek');
      const osdFill = $('vid-osd-fill');
      const osdTime = $('vid-osd-time');
      if (osdSeek) {
        osdSeek.max = String(Math.max(dur, 1));
        osdSeek.value = String(Math.min(cur, Math.max(dur, 1)));
      }
      if (osdFill) osdFill.style.width = `${pct}%`;
      if (osdTime) osdTime.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
    }
    updateVideoChapterReadout(cur);
    if (dur > 0 && activeSponsorSegments.length && deckPrefs.sponsorBlockEnabled !== false) {
      const mEl = $('vid-sb-markers');
      if (mEl && !mEl.childElementCount) renderSponsorBlockMarkers();
    }
    if (typeof window.__syncTheaterTime === 'function') window.__syncTheaterTime();
  }

  function renderVolume() {
    const v = prefs.muted ? 0 : Number(prefs.volume ?? 0.85);
    $('vol').value = String(v);
    $('shade-vol').value = String(v);
    $('vol-pct').textContent = `${Math.round(v * 100)}%`;
    $('shade-mute').textContent = v === 0 ? '🔇' : v < 0.5 ? '🔉' : '🔊';
    const osdMute = $('vid-osd-mute');
    if (osdMute) osdMute.textContent = v === 0 ? '🔇' : v < 0.5 ? '🔉' : '🔊';
    const osdVol = $('vid-osd-vol');
    if (osdVol && document.activeElement !== osdVol) osdVol.value = String(v);
    $('vol-icon').innerHTML = v === 0
      ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>'
      : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>';
  }

  function renderTransportAndHero() {
    const track = state?.tracks?.[state.currentIndex] || null;
    const playing = isPlayingGlobal();

    // Source badge
    const srcBadge = $('source-badge');
    const fmtBadge = $('fmt-badge');
    if (!state || !state.tracks?.length) {
      srcBadge.textContent = 'IDLE';
      srcBadge.className = 'badge source-badge';
      fmtBadge.hidden = true;
    } else {
      const hasLocal = state.tracks.some((t) => t.isLocal);
      const hasBc = state.tracks.some((t) => !t.isLocal);
      if (hasLocal && hasBc) {
        srcBadge.textContent = 'HYBRID';
        srcBadge.className = 'badge source-badge is-bc';
      } else if (hasLocal) {
        srcBadge.textContent = 'LOCAL';
        srcBadge.className = 'badge source-badge is-local';
      } else {
        srcBadge.textContent = 'BANDCAMP';
        srcBadge.className = 'badge source-badge is-bc';
      }
      fmtBadge.textContent = getTrackSourceTag(track);
      fmtBadge.hidden = !track;
    }

    // Hero info
    if (!track) {
      $('hero-title').textContent = 'Studio Deck Ready';
      $('hero-sub').textContent = 'Play any release from Bandcamp, or drop audio files & M3U playlists here';
      $('hero-art').hidden = true;
      $('hero-art-empty').hidden = false;
      $('shade-art').hidden = true;
      $('shade-art-fallback').hidden = false;
      $('shade-title').textContent = 'Ready — drop files or play from Bandcamp';
      $('status-line').textContent = 'STOPPED';
      $('status-line').classList.remove('playing');
      $('queue-pos').textContent = '';
    } else {
      $('hero-title').textContent = track.title || 'Untitled Track';
      $('hero-sub').textContent = `${track.artist || 'Artist'}${track.albumTitle && track.albumTitle !== track.title ? ` — ${track.albumTitle}` : ''}`;
      $('shade-title').textContent = `${track.title} — ${track.artist || 'Artist'}`;

      const _heroImg = $('hero-art');
      const _shadeImg = $('shade-art');
      const _wireArtErr = (imgEl, emptyEl) => {
        if (!imgEl || imgEl.__artErrWired) return;
        imgEl.__artErrWired = true;
        imgEl.addEventListener('error', () => {
          const fb = imgEl.dataset.fallbackArt || '';
          if (fb && imgEl.dataset.triedFb !== '1' && imgEl.getAttribute('src') !== fb) {
            imgEl.dataset.triedFb = '1';
            imgEl.src = fb;
            return;
          }
          imgEl.dataset.artFailed = '1';
          imgEl.hidden = true;
          if (emptyEl) emptyEl.hidden = false;
        });
        imgEl.addEventListener('load', () => {
          imgEl.dataset.artFailed = '0';
          imgEl.hidden = false;
          if (emptyEl) emptyEl.hidden = true;
        });
      };
      if (!window.__findArtWired) {
        window.__findArtWired = true;
        const emptyBox = $('hero-art-empty');
        if (emptyBox && !emptyBox.querySelector('.find-art-btn')) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'find-art-btn';
          btn.textContent = 'Find Art';
          btn.title = 'Search online or pick a local cover image';
          btn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (typeof window.__openFindArtModal === 'function') window.__openFindArtModal();
          });
          emptyBox.appendChild(btn);
        }
        const artWrap = $('art-wrap');
        if (artWrap) {
          artWrap.addEventListener('contextmenu', (ev) => {
            if (!window.__lastRenderedTrack) return;
            ev.preventDefault();
            if (typeof window.__openFindArtModal === 'function') window.__openFindArtModal();
          });
        }

        window.__openFindArtModal = () => {
          const tr = window.__lastRenderedTrack;
          if (!tr || !window.deckBridge || !window.deckBridge.searchAlbumArt) return;
          const existing = document.getElementById('find-art-backdrop');
          if (existing) existing.remove();

          const defaultQuery = [tr.artist || '', tr.albumTitle || tr.title || ''].filter(Boolean).join(' ').trim();
          const trackPath = tr.localPath || tr.filePath || tr.path || tr.fsPath || tr.file || tr.url || tr.src || '';

          const backdrop = document.createElement('div');
          backdrop.id = 'find-art-backdrop';
          backdrop.className = 'art-modal-backdrop';
          backdrop.innerHTML = `
            <div class="art-modal">
              <div class="art-modal-hdr">
                <span>Find Album Art</span>
                <button type="button" class="art-modal-close" id="art-m-close">✕</button>
              </div>
              <div class="art-modal-bar">
                <input type="text" id="art-m-query" value="${defaultQuery.replace(/"/g, '&quot;')}" placeholder="Artist &amp; Album..." />
                <button type="button" class="lib-btn" id="art-m-search">Search</button>
                <button type="button" class="lib-btn" id="art-m-local">Choose File…</button>
              </div>
              <div class="art-modal-status" id="art-m-status">Click Search to look up covers on iTunes &amp; MusicBrainz, or pick a local image.</div>
              <div class="art-modal-grid" id="art-m-grid"></div>
            </div>
          `;
          document.body.appendChild(backdrop);

          const close = () => backdrop.remove();
          backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
          backdrop.querySelector('#art-m-close').addEventListener('click', close);

          const statusEl = backdrop.querySelector('#art-m-status');
          const gridEl = backdrop.querySelector('#art-m-grid');
          const queryInput = backdrop.querySelector('#art-m-query');

          const applySaved = (res) => {
            if (!res || !res.ok || !res.dataUrl) return;
            if (!window.__artOverrideMap) window.__artOverrideMap = new Map();
            const key = getArtOverrideKey(tr);
            if (key) window.__artOverrideMap.set(key, res.dataUrl);
            tr.artUrl = res.dataUrl;

            const hImg = $('hero-art');
            const sImg = $('shade-art');
            for (const img of [hImg, sImg]) {
              if (!img) continue;
              img.dataset.artFailed = '0';
              img.dataset.triedFb = '0';
              img.src = res.dataUrl;
              img.hidden = false;
            }
            if ($('hero-art-empty')) $('hero-art-empty').hidden = true;
            if ($('shade-art-fallback')) $('shade-art-fallback').hidden = true;
            if (res.savedPath && window.deckBridge.library?.rescan) {
              window.deckBridge.library.rescan().catch(() => {});
            }
            close();
          };

          const runSearch = async () => {
            const q = queryInput.value.trim();
            if (!q) return;
            statusEl.textContent = 'Searching iTunes & MusicBrainz…';
            gridEl.innerHTML = '';
            const res = await window.deckBridge.searchAlbumArt({
              artist: tr.artist || '',
              album: tr.albumTitle || '',
              query: q
            });
            const items = (res && res.results) || [];
            if (!items.length) {
              statusEl.textContent = 'No covers found. Try simplifying the search terms or choose a local file.';
              return;
            }
            statusEl.textContent = `Found ${items.length} candidates — click one to save${trackPath ? ' as cover.jpg in album folder' : ''}.`;
            for (const item of items) {
              const card = document.createElement('button');
              card.type = 'button';
              card.className = 'art-card';
              card.innerHTML = `
                <img src="${item.thumb}" alt="" loading="lazy" />
                <div class="art-card-meta">
                  <div class="art-card-title">${(item.title || '').replace(/</g, '&lt;')}</div>
                  <div class="art-card-sub">${(item.artist || '').replace(/</g, '&lt;')} · ${item.source}</div>
                </div>
              `;
              const img = card.querySelector('img');
              img.addEventListener('error', () => card.remove());
              card.addEventListener('click', async () => {
                statusEl.textContent = 'Downloading & saving cover…';
                const saved = await window.deckBridge.saveAlbumArt({ trackPath, imageUrl: item.url });
                if (saved && saved.ok) applySaved(saved);
                else statusEl.textContent = `Failed to save cover: ${saved?.error || 'unknown error'}`;
              });
              gridEl.appendChild(card);
            }
          };

          backdrop.querySelector('#art-m-search').addEventListener('click', runSearch);
          queryInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(); });
          backdrop.querySelector('#art-m-local').addEventListener('click', async () => {
            const saved = await window.deckBridge.saveAlbumArt({ trackPath, pickLocal: true });
            if (saved && saved.ok) applySaved(saved);
          });

          runSearch();
        };
      }
      window.__lastRenderedTrack = track;

      _wireArtErr(_heroImg, $('hero-art-empty'));
      _wireArtErr(_shadeImg, $('shade-art-fallback'));

      if (!window.__omniImgErrGuard) {
        window.__omniImgErrGuard = true;
        document.addEventListener('error', (e) => {
          const el = e.target;
          if (!el || el.tagName !== 'IMG') return;
          if (el.id === 'hero-art' || el.id === 'shade-art') return;
          const src = el.getAttribute('src') || '';
          if (src.startsWith('bc-local://')) {
            el.style.display = 'none';
          }
        }, true);
      }

      const _effArt = resolveEffectiveArtUrl(track);
      const _fbArt = resolveTrackFallbackArtUrl(track);
      const _applyArt = (imgEl, emptyEl) => {
        if (!imgEl) return;
        if (!_effArt) {
          imgEl.dataset.artFailed = '1';
          imgEl.hidden = true;
          if (emptyEl) emptyEl.hidden = false;
          return;
        }
        if (imgEl.getAttribute('src') !== _effArt) {
          imgEl.dataset.triedFb = '0';
          imgEl.dataset.artFailed = '0';
          imgEl.dataset.fallbackArt = _fbArt;
          imgEl.hidden = true;
          if (emptyEl) emptyEl.hidden = false;
          imgEl.src = _effArt;
        } else {
          const failed = imgEl.dataset.artFailed === '1' || (imgEl.complete && imgEl.naturalWidth === 0);
          imgEl.hidden = failed;
          if (emptyEl) emptyEl.hidden = !failed;
        }
      };
      _applyArt(_heroImg, $('hero-art-empty'));
      _applyArt(_shadeImg, $('shade-art-fallback'));

      const modeBits = [];
      if (state.isShuffled) modeBits.push('SHUFFLE');
      if (state.repeatMode === 'one') modeBits.push('LOOP 1');
      else if (state.repeatMode === 'all') modeBits.push('LOOP ALL');
      if (state.isDiscography) modeBits.push('DISCOG');
      const statusTxt = `${playing ? 'PLAYING' : 'PAUSED'}${modeBits.length ? ' · ' + modeBits.join(' · ') : ''}`;
      $('status-line').textContent = statusTxt;
      $('status-line').classList.toggle('playing', playing);
      $('queue-pos').textContent = `${state.currentIndex + 1} / ${state.tracks.length}`;
    }

    // Play/pause & nav states
    $('play-btn').textContent = playing ? '❚❚' : '▶';
    $('shade-play').textContent = playing ? '❚❚' : '▶';
    const rep = state?.repeatMode || 'off';
    $('shuffle-btn').classList.toggle('active', Boolean(state?.isShuffled));
    $('repeat-btn').classList.toggle('active', rep !== 'off');
    $('rep-one').hidden = rep !== 'one';
    $('prev-btn').disabled = !track;
    $('next-btn').disabled = !track || (rep !== 'all' && state.currentIndex >= state.tracks.length - 1);
    $('shade-prev').disabled = $('prev-btn').disabled;
    $('shade-next').disabled = $('next-btn').disabled;
    $('speed-btn').textContent = `${(prefs.playbackRate || 1.0).toFixed(2).replace(/\.00$/, '.0')}x`;

    updateTimeReadouts();
    renderVolume();
    applyAccentColor();
    syncMediaSession(track, playing);
  }

  function renderQueue() {
    const list = $('queue-list');
    const empty = $('queue-empty');
    const hasTracks = Boolean(state && state.tracks?.length);
    list.hidden = !hasTracks;
    empty.hidden = hasTracks;

    if (!hasTracks) {
      $('q-stats').textContent = '0 tracks';
      list.innerHTML = '';
      return;
    }

    const curIdx = state.currentIndex;
    const { cur: activeCur } = getPlaybackTiming();
    const remSec = state.tracks.slice(curIdx).reduce((acc, t, off) => {
      const sub = off === 0 ? activeCur : 0;
      return acc + Math.max(0, (t.duration || 0) - sub);
    }, 0);
    $('q-stats').textContent = `${state.tracks.length} track${state.tracks.length === 1 ? '' : 's'} · ${formatTime(remSec)}`;

    const q = filterQuery.trim().toLowerCase();
    list.innerHTML = '';
    const frag = document.createDocumentFragment();

    state.tracks.forEach((t, idx) => {
      const genreText = resolveTrackGenre(t);
      if (q) {
        const hay = `${t.title || ''} ${t.artist || ''} ${t.albumTitle || ''} ${genreText} ${t.format || ''}`.toLowerCase();
        if (!hay.includes(q)) return;
      }

      const row = document.createElement('div');
      row.className = `q-row${idx === curIdx ? ' current' : ''}`;
      row.draggable = !q;
      row.dataset.index = String(idx);

      const badgeText = t.isLocal ? (t.format || 'LOC') : 'BC';
      const eqPreset = typeof pickAutoEqPreset === 'function'
        ? pickAutoEqPreset(genreText, eqState?.customGenreMap)
        : 'Flat';
      const genreTitle = genreText
        ? `${genreText}\nAuto-EQ: ${eqPreset}`
        : `No genre tag\nAuto-EQ: ${eqPreset}`;
      row.innerHTML = `
        <span class="q-drag" title="Drag to reorder">⋮⋮</span>
        <span class="q-idx mono">${idx + 1}</span>
        <div class="q-meta">
          <span class="q-title">${escapeHtml(t.title || 'Untitled')}</span>
          <span class="q-sub">${escapeHtml(t.artist || 'Artist')}${t.albumTitle && t.albumTitle !== t.title ? ` — ${escapeHtml(t.albumTitle)}` : ''}</span>
        </div>
        <span class="q-genre${genreText ? '' : ' empty'}" title="${escapeHtml(genreTitle)}">${escapeHtml(genreText || '—')}</span>
        <span class="q-fmt mono${t.isLocal ? ' local' : ''}">${escapeHtml(badgeText)}</span>
        <span class="q-dur mono">${t.duration > 0 ? formatTime(t.duration) : '—'}</span>
        <div class="q-acts">
          <button class="q-act" data-act="up" title="Move up" ${idx === 0 ? 'disabled' : ''}>▲</button>
          <button class="q-act" data-act="down" title="Move down" ${idx === state.tracks.length - 1 ? 'disabled' : ''}>▼</button>
          <button class="q-act del" data-act="del" title="Remove">✕</button>
        </div>
      `;

      row.addEventListener('click', (e) => {
        const actBtn = e.target.closest('button[data-act]');
        if (actBtn) {
          e.stopPropagation();
          const act = actBtn.dataset.act;
          if (act === 'up') moveTrack(idx, idx - 1);
          else if (act === 'down') moveTrack(idx, idx + 1);
          else if (act === 'del') removeTrack(idx);
          return;
        }
        loadTrack(idx, true, 0);
      });

      if (!q) {
        row.addEventListener('dragstart', (e) => {
          draggedIndex = idx;
          row.classList.add('dragging');
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', String(idx));
          }
        });
        row.addEventListener('dragend', () => {
          draggedIndex = null;
          row.classList.remove('dragging');
          list.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
        });
        row.addEventListener('dragover', (e) => {
          e.preventDefault();
          if (draggedIndex !== null && draggedIndex !== idx) row.classList.add('drag-over');
        });
        row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          row.classList.remove('drag-over');
          if (draggedIndex !== null && draggedIndex !== idx) moveTrack(draggedIndex, idx);
        });
      }

      frag.appendChild(row);
    });

    list.appendChild(frag);
  }

  function renderPanelsAndChrome() {
    document.body.classList.toggle('shaded', Boolean(deckPrefs.shaded));
    const inBsp = document.body.classList.contains('ws-bsp-active');
    if (!inBsp) {
      $('eq-panel').hidden = !deckPrefs.eqOpen;
      $('eq-toggle-btn').classList.toggle('active', Boolean(deckPrefs.eqOpen));
      $('queue-panel').hidden = !deckPrefs.queueOpen;
      $('queue-toggle-btn').classList.toggle('active', Boolean(deckPrefs.queueOpen));
      if ($('lyrics-panel')) $('lyrics-panel').hidden = !deckPrefs.lyricsOpen;
      if ($('lyrics-toggle-btn')) $('lyrics-toggle-btn').classList.toggle('active', Boolean(deckPrefs.lyricsOpen));
      if ($('video-panel')) $('video-panel').hidden = !deckPrefs.videoOpen;
      if ($('video-toggle-btn')) $('video-toggle-btn').classList.toggle('active', Boolean(deckPrefs.videoOpen));
      if ($('analysis-panel')) $('analysis-panel').hidden = !deckPrefs.analysisOpen;
      if ($('analysis-toggle-btn')) $('analysis-toggle-btn').classList.toggle('active', Boolean(deckPrefs.analysisOpen));
      const mainBody = $('main-body');
      if (mainBody) mainBody.classList.toggle('queue-closed', !deckPrefs.queueOpen);
    }
    syncVideoStageUi();
    if (typeof window.__syncAnalysisLoop === 'function') window.__syncAnalysisLoop();
    if (typeof ensureEqRtaLoop === 'function') ensureEqRtaLoop();
    if (typeof window.__syncSavedWszSkin === 'function') window.__syncSavedWszSkin();
    if (window.__deckPrefsHydrated && typeof window.__syncLibraryFromPrefs === 'function') {
      window.__syncLibraryFromPrefs(deckPrefs);
    }
    $('tb-pin-btn').classList.toggle('active', Boolean(deckPrefs.alwaysOnTop));
    $('shade-pin').classList.toggle('active', Boolean(deckPrefs.alwaysOnTop));

    const labelMap = { spectrum: 'SPECTRUM', mirror: 'MIRROR', scope: 'SCOPE', off: 'OFF' };
    $('viz-label').textContent = labelMap[deckPrefs.vizMode] || 'SPECTRUM';
    document.querySelectorAll('#viz-mode-chips .chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.viz === deckPrefs.vizMode);
    });

    $('opt-peak-hold').checked = Boolean(deckPrefs.peakHold);
    $('opt-adaptive-accent').checked = Boolean(deckPrefs.adaptiveAccent);
    $('opt-open-on-start').checked = Boolean(desktopSettings.openDeckOnStart);
    $('opt-browser-start').value = desktopSettings.browserStartMode || 'minimized';
    $('opt-prevent-suspend').checked = Boolean(desktopSettings.preventSuspend);
    $('opt-notify').checked = Boolean(desktopSettings.notifyOnTrackChange);
    $('opt-shortcuts').checked = Boolean(desktopSettings.globalShortcutsEnabled);

    const _eqPanelEl = $('eq-panel');
    if (isEqPanelVisible() || (_eqPanelEl && !_eqPanelEl.hidden && !inBsp)) {
      requestAnimationFrame(drawEqCurve);
    }
    if (!window.__wsEqSyncWired) {
      window.__wsEqSyncWired = true;
      window.addEventListener('omnideck:workspace-views', () => {
        if (isEqPanelVisible()) {
          requestAnimationFrame(drawEqCurve);
          ensureEqRtaLoop();
        } else if (eqRtaRaf) {
          cancelAnimationFrame(eqRtaRaf);
          eqRtaRaf = 0;
          eqRtaPrevAt = 0;
        }
      });
    }
  }

  function renderProjectMStatus() {
    const running = Boolean(projectmStatus.running);
    const installing = Boolean(projectmStatus.installing);
    $('tb-pm-dot').classList.toggle('running', running);
    $('pm-dot').classList.toggle('running', running);
    $('shade-pm-dot').classList.toggle('running', running);
    $('pm-toggle-btn').classList.toggle('running', running);
    $('tb-viz-btn').classList.toggle('active', running || installing);

    const badge = $('pm-status-badge');
    if (installing) {
      badge.textContent = `Installing (${projectmStatus.installMode || '…'})`;
      badge.className = 'pop-badge installing';
    } else if (running) {
      badge.textContent = 'Running';
      badge.className = 'pop-badge running';
    } else if (projectmStatus.binary) {
      badge.textContent = projectmStatus.source ? `Ready · ${projectmStatus.source}` : 'Ready';
      badge.className = 'pop-badge';
    } else {
      badge.textContent = 'Not Found';
      badge.className = 'pop-badge';
    }

    $('pm-bin-label').textContent = projectmStatus.binary || 'None detected';
    $('pm-bin-label').title = projectmStatus.binary || '';
    $('pm-preset-label').textContent = projectmStatus.presetDir || 'Default / built-in';
    $('pm-preset-label').title = projectmStatus.presetDir || '';
    const isLinux = (bridge?.platform || 'linux') === 'linux';
    const isMac = bridge?.platform === 'darwin';
    const isWin = bridge?.platform === 'win32';
    const hasLoopbackUi = isLinux || isMac || isWin;
    $('pop-pm-toggle').textContent = running ? 'Close projectM' : 'Launch projectM';
    $('pop-pm-toggle').disabled = installing;
    $('pop-pm-presets').disabled = !projectmStatus.presetDir;
    const qpwBtn = $('pop-qpwgraph');
    if (qpwBtn) {
      qpwBtn.hidden = !isLinux;
      qpwBtn.disabled = !isLinux || !projectmStatus.hasQpwgraph;
    }
    const linuxInst = $('pop-pm-linux-install');
    if (linuxInst) linuxInst.hidden = !isLinux;
    const xplatNote = $('pop-pm-crossplat-note');
    if (xplatNote) xplatNote.hidden = isLinux;
    const lbEl = $('pm-loopback-label');
    if (lbEl) {
      const lb = projectmStatus.loopback || {};
      lbEl.textContent = hasLoopbackUi ? (running ? (lb.message || 'Checking…') : 'Idle') : 'N/A (OS default)';
      lbEl.title = hasLoopbackUi && lb.target ? `Target: ${lb.target}${lb.actual ? ` | Actual: ${lb.actual}` : ''}` : '';
      lbEl.style.color = (!hasLoopbackUi || !running) ? '' : (lb.state === 'warn' ? '#f59e0b' : (lb.state === 'ok' || lb.state === 'rebound' ? '#22c55e' : ''));
    }
    const rebindBtn = $('pop-pm-rebind');
    if (rebindBtn) {
      rebindBtn.hidden = !hasLoopbackUi;
      rebindBtn.disabled = !hasLoopbackUi || !running;
      if (!rebindBtn.dataset.wired) {
        rebindBtn.dataset.wired = '1';
        rebindBtn.addEventListener('click', async () => {
          if (!bridge?.verifyProjectMAudio) return;
          rebindBtn.disabled = true;
          rebindBtn.textContent = 'Checking…';
          try {
            const next = await bridge.verifyProjectMAudio();
            if (next) {
              projectmStatus = next;
              renderProjectMStatus();
            }
            if (next?.loopback?.message) showToast(`projectM: ${next.loopback.message}`);
          } finally {
            rebindBtn.textContent = 'Rebind Audio';
            rebindBtn.disabled = !projectmStatus.running;
          }
        });
      }
    }
    if ($('pop-pm-build4')) $('pop-pm-build4').disabled = installing;
    if ($('pop-pm-rpm')) $('pop-pm-rpm').disabled = installing || projectmStatus.hasDnf === false;
    if ($('pop-pm-flatpak')) $('pop-pm-flatpak').disabled = installing || projectmStatus.hasFlatpak === false;
  }

  function renderMixesList() {
    const list = $('mix-list');
    const names = Object.keys(savedMixes || {});
    if (!names.length) {
      list.innerHTML = '<div class="mix-empty">No saved mixes yet</div>';
      return;
    }
    list.innerHTML = '';
    for (const name of names) {
      const mix = savedMixes[name];
      const item = document.createElement('div');
      item.className = 'mix-item';
      const count = mix?.tracks?.length || 0;
      item.innerHTML = `
        <button class="mix-load" title="Load ${escapeHtml(name)}">${escapeHtml(name)} <span class="mono" style="color:var(--text-dim);">(${count})</span></button>
        <button class="q-act del" title="Delete mix">✕</button>
      `;
      item.querySelector('.mix-load').addEventListener('click', () => {
        if (!mix?.tracks?.length) return;
        state = {
          tracks: stampOriginalIndices(mix.tracks, 0),
          currentIndex: 0,
          currentTime: 0,
          isPlaying: true,
          isDiscography: false,
          isShuffled: false,
          repeatMode: state?.repeatMode || 'off',
          updatedAt: Date.now(),
          ownerTabId: DECK_OWNER_ID,
          handingOff: false,
          theme: state?.theme || null
        };
        closeAllPopovers();
        loadTrack(0, true, 0);
        showToast(`Loaded "${name}"`);
      });
      item.querySelector('.del').addEventListener('click', () => {
        delete savedMixes[name];
        bridge.setStore(MIXES_KEY, savedMixes);
        renderMixesList();
      });
      list.appendChild(item);
    }
  }

  function renderAll() {
    renderPanelsAndChrome();
    renderTransportAndHero();
    renderQueue();
    renderProjectMStatus();
  }

  // ---------------------------------------------------------------------------
  // Popovers & Modals
  // ---------------------------------------------------------------------------
  function closeAllPopovers() {
    for (const id of ['viz-popover', 'm3u-popover', 'mixes-popover', 'clear-popover']) {
      $(id).hidden = true;
    }
  }

  function togglePopover(popId, anchorEl, alignRight = true) {
    const pop = $(popId);
    const wasOpen = !pop.hidden;
    closeAllPopovers();
    if (wasOpen) return;

    pop.hidden = false;
    const ar = anchorEl.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    let left = alignRight ? ar.right - pr.width : ar.left;
    let top = ar.bottom + 6;
    if (left + pr.width > window.innerWidth - 8) left = window.innerWidth - pr.width - 8;
    if (left < 8) left = 8;
    if (top + pr.height > window.innerHeight - 8) top = Math.max(8, ar.top - pr.height - 6);
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  // Jump-to-Track (J) modal
  function openJumpModal() {
    if (!state || !state.tracks?.length) {
      showToast('Queue is empty');
      return;
    }
    if (deckPrefs.shaded) setShadeMode(false);
    closeAllPopovers();
    $('jump-modal').hidden = false;
    $('jump-input').value = '';
    jumpSelectedIdx = 0;
    renderJumpResults();
    $('jump-input').focus();
  }

  function closeJumpModal() {
    $('jump-modal').hidden = true;
  }

  function renderJumpResults() {
    const q = $('jump-input').value.trim().toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    jumpMatches = state.tracks
      .map((t, idx) => ({ t, idx }))
      .filter(({ t }) => {
        if (!terms.length) return true;
        const hay = `${t.title || ''} ${t.artist || ''} ${t.albumTitle || ''} ${t.format || ''}`.toLowerCase();
        return terms.every((term) => hay.includes(term));
      });

    if (jumpSelectedIdx >= jumpMatches.length) jumpSelectedIdx = Math.max(0, jumpMatches.length - 1);
    const box = $('jump-results');
    box.innerHTML = '';
    if (!jumpMatches.length) {
      box.innerHTML = '<div class="mix-empty">No matching tracks</div>';
      return;
    }

    jumpMatches.forEach(({ t, idx }, i) => {
      const row = document.createElement('div');
      row.className = `jump-row${i === jumpSelectedIdx ? ' selected' : ''}`;
      row.innerHTML = `
        <span class="q-idx mono">${idx + 1}</span>
        <div class="jump-row-meta">
          <div class="jump-row-title">${escapeHtml(t.title || 'Untitled')}</div>
          <div class="jump-row-sub">${escapeHtml(t.artist || 'Artist')}${t.albumTitle ? ` — ${escapeHtml(t.albumTitle)}` : ''}</div>
        </div>
        <span class="q-dur mono">${t.duration > 0 ? formatTime(t.duration) : '—'}</span>
      `;
      row.addEventListener('click', (e) => {
        executeJumpSelection(idx, e.shiftKey);
      });
      box.appendChild(row);
    });

    const sel = box.querySelector('.jump-row.selected');
    if (sel) sel.scrollIntoView({ block: 'nearest' });
  }

  function executeJumpSelection(trackIdx, playNext = false) {
    closeJumpModal();
    if (playNext && state && trackIdx !== state.currentIndex) {
      const insertAt = trackIdx < state.currentIndex ? state.currentIndex : state.currentIndex + 1;
      moveTrack(trackIdx, insertAt);
      showToast(`Queued next: ${state.tracks[state.currentIndex + 1]?.title || 'Track'}`);
    } else {
      loadTrack(trackIdx, true, 0);
    }
  }

  async function setShadeMode(shaded) {
    deckPrefs.shaded = await bridge.setShadeMode(shaded);
    renderPanelsAndChrome();
    kickVisualizer();
  }

  function cycleVizMode() {
    const idx = VIZ_MODES.indexOf(deckPrefs.vizMode || 'spectrum');
    deckPrefs.vizMode = VIZ_MODES[(idx + 1) % VIZ_MODES.length];
    bridge.saveDeckPrefs({ vizMode: deckPrefs.vizMode });
    renderPanelsAndChrome();
    kickVisualizer();
  }

  // ---------------------------------------------------------------------------
  // Event Wiring
  // ---------------------------------------------------------------------------
  function wireEvents() {
    // Titlebar & Shade controls
    $('titlebar').addEventListener('dblclick', (e) => {
      if (e.target.closest('.no-drag')) return;
      setShadeMode(!deckPrefs.shaded);
    });
    $('tb-shade-btn').addEventListener('click', () => setShadeMode(true));
    $('shade-expand').addEventListener('click', () => setShadeMode(false));
    $('tb-min-btn').addEventListener('click', () => bridge.minimizeWindow());
    $('tb-close-btn').addEventListener('click', () => bridge.hideWindow());
    $('dsp-bypass-badge')?.addEventListener('click', () => {
      window.OmniDeckDSP?.setMasterBypass?.(false);
      showToast('Master DSP re-engaged');
    });
    $('tb-eco-btn')?.addEventListener('click', () => {
      window.OmniDeckPerf?.toggle?.();
    });
    $('tb-cmd-btn')?.addEventListener('click', () => {
      if (window.OmniDeckCommandPalette?.open) window.OmniDeckCommandPalette.open();
      else openJumpModal();
    });
    $('shade-close').addEventListener('click', () => bridge.hideWindow());
    $('tb-browser-btn').addEventListener('click', () => bridge.showBrowser());
    $('tb-viz-btn').addEventListener('click', () => togglePopover('viz-popover', $('tb-viz-btn')));

    const onPin = async () => {
      deckPrefs.alwaysOnTop = await bridge.togglePin();
      renderPanelsAndChrome();
      showToast(deckPrefs.alwaysOnTop ? 'Pinned on top' : 'Unpinned');
    };
    $('tb-pin-btn').addEventListener('click', onPin);
    $('shade-pin').addEventListener('click', onPin);

    // Clicking artwork or title opens release page in Bandcamp browser
    const openCurrentRelease = () => {
      const url = state?.tracks?.[state.currentIndex]?.releaseUrl;
      if (url && /^https?:\/\//i.test(url)) bridge.showBrowser(url);
    };
    $('art-wrap').addEventListener('click', openCurrentRelease);
    $('hero-title').addEventListener('click', openCurrentRelease);

    // Transport buttons
    $('shuffle-btn').addEventListener('click', toggleShuffle);
    $('prev-btn').addEventListener('click', playPreviousTrack);
    $('shade-prev').addEventListener('click', playPreviousTrack);
    $('skip-back-btn').addEventListener('click', () => seekBy(-10));
    $('play-btn').addEventListener('click', togglePlayPause);
    $('shade-play').addEventListener('click', togglePlayPause);
    $('stop-btn').addEventListener('click', stopPlayback);
    $('shade-stop').addEventListener('click', stopPlayback);
    $('skip-fwd-btn').addEventListener('click', () => seekBy(10));
    $('next-btn').addEventListener('click', playNextTrack);
    $('shade-next').addEventListener('click', playNextTrack);
    $('repeat-btn').addEventListener('click', cycleRepeat);
    $('speed-btn').addEventListener('click', cycleSpeed);

    // Seekbars + hover tooltip (commit ffmpeg transcode seeks on change to prevent spawn storms while dragging)
    const seekEl = $('seek');
    seekEl.addEventListener('input', () => {
      if (!audio.src) return;
      const val = Number(seekEl.value) || 0;
      if (getDeckTranscode(audio)?.active) {
        isScrubbingTranscode = true;
        const { dur } = getPlaybackTiming();
        const pct = dur > 0 ? Math.min(100, (val / dur) * 100) : 0;
        $('cur-time').textContent = formatTime(val);
        $('seek-fill').style.width = `${pct}%`;
        return;
      }
      seekActiveDeck(val);
    });
    seekEl.addEventListener('change', () => {
      if (isScrubbingTranscode) {
        isScrubbingTranscode = false;
        seekActiveDeck(Number(seekEl.value) || 0);
      }
      saveState(true, false);
    });
    seekEl.addEventListener('mousemove', (e) => {
      const { dur } = getPlaybackTiming();
      if (dur <= 0) { $('seek-tooltip').hidden = true; return; }
      const rect = seekEl.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const tt = $('seek-tooltip');
      tt.textContent = formatTime(frac * dur);
      tt.style.left = `${Math.max(18, Math.min(rect.width - 18, frac * rect.width))}px`;
      tt.hidden = false;
    });
    seekEl.addEventListener('mouseleave', () => { $('seek-tooltip').hidden = true; });

    $('shade-seek').addEventListener('input', () => {
      if (!audio.src) return;
      const val = Number($('shade-seek').value) || 0;
      if (getDeckTranscode(audio)?.active) {
        isScrubbingTranscode = true;
        const { dur } = getPlaybackTiming();
        $('shade-time').textContent = `${formatTime(val)} / ${formatTime(dur)}`;
        return;
      }
      seekActiveDeck(val);
    });
    $('shade-seek').addEventListener('change', () => {
      if (isScrubbingTranscode) {
        isScrubbingTranscode = false;
        seekActiveDeck(Number($('shade-seek').value) || 0);
      }
      saveState(true, false);
    });

    // Volume
    $('vol').addEventListener('input', (e) => setVolume(e.target.value));
    $('shade-vol').addEventListener('input', (e) => setVolume(e.target.value));
    $('mute-btn').addEventListener('click', toggleMute);
    $('shade-mute').addEventListener('click', toggleMute);

    // Visualizer & panel toggles
    $('viz-box').addEventListener('click', cycleVizMode);
    $('viz-box').addEventListener('contextmenu', (e) => {
      e.preventDefault();
      togglePopover('viz-popover', $('viz-box'));
    });

    $('eq-toggle-btn').addEventListener('click', () => {
      deckPrefs.eqOpen = !deckPrefs.eqOpen;
      bridge.saveDeckPrefs({ eqOpen: deckPrefs.eqOpen });
      renderPanelsAndChrome();
    });
    $('queue-toggle-btn').addEventListener('click', () => {
      deckPrefs.queueOpen = !deckPrefs.queueOpen;
      bridge.saveDeckPrefs({ queueOpen: deckPrefs.queueOpen });
      renderPanelsAndChrome();
    });

    // Video Stage panel controls & shortcuts
    $('video-toggle-btn')?.addEventListener('click', () => {
      deckPrefs.videoOpen = !deckPrefs.videoOpen;
      bridge.saveDeckPrefs({ videoOpen: deckPrefs.videoOpen });
      renderPanelsAndChrome();
    });
    $('video-close-btn')?.addEventListener('click', () => {
      if (document.body.classList.contains('ws-bsp-active')) {
        $('video-toggle-btn')?.click();
      } else {
        deckPrefs.videoOpen = false;
        bridge.saveDeckPrefs({ videoOpen: false });
        renderPanelsAndChrome();
      }
    });
    $('video-aspect-btn')?.addEventListener('click', () => {
      videoFitMode = videoFitMode === 'cover' ? 'contain' : 'cover';
      syncVideoStageUi();
    });
    $('video-cc-btn')?.addEventListener('click', () => {
      if (!activeSubRawVtt) return;
      setSubtitleMode(!subtitlesEnabled);
    });
    $('video-sub-load-btn')?.addEventListener('click', () => {
      pickExternalSubtitleFile();
    });
    $('video-pip-btn')?.addEventListener('click', () => {
      toggleVideoPiP();
    });
    $('video-theater-btn')?.addEventListener('click', () => {
      $('theater-toggle-btn')?.click();
    });

    const toggleVideoFullscreen = () => {
      const inner = $('video-stage-inner');
      if (!inner || !isActiveVideoElement()) return;
      if (document.fullscreenElement === inner) {
        document.exitFullscreen?.().catch(() => {});
      } else {
        inner.requestFullscreen?.().catch(() => {
          $('theater-toggle-btn')?.click();
        });
      }
    };
    document.addEventListener('fullscreenchange', () => {
      syncVideoOsdState();
      revealVideoOsd();
    });

    const toggleSponsorBlock = () => {
      deckPrefs.sponsorBlockEnabled = deckPrefs.sponsorBlockEnabled === false;
      bridge.saveDeckPrefs({ sponsorBlockEnabled: deckPrefs.sponsorBlockEnabled });
      renderSponsorBlockMarkers();
      syncVideoOsdState();
      flashVideoOsd(deckPrefs.sponsorBlockEnabled ? 'SponsorBlock ON' : 'SponsorBlock OFF');
      showToast(deckPrefs.sponsorBlockEnabled ? 'SponsorBlock auto-skip enabled' : 'SponsorBlock auto-skip disabled');
    };
    $('video-sb-btn')?.addEventListener('click', toggleSponsorBlock);
    $('vid-osd-sb')?.addEventListener('click', toggleSponsorBlock);

    $('video-save-btn')?.addEventListener('click', async () => {
      const curTrack = state?.tracks?.[state.currentIndex];
      const url = getTrackBookmarkUrl(curTrack);
      if (!url || !bridge?.library) return;
      if (savedStreamUrls.has(url)) {
        const res = await bridge.library.deleteSavedStream?.(url);
        if (res?.ok) {
          savedStreamUrls.delete(url);
          syncVideoSaveBtn(curTrack);
          showToast('Removed from Saved Streams');
        }
      } else {
        const res = await bridge.library.saveStream?.({
          url,
          source: getTrackSourceKind(curTrack),
          kind: isTrackVideoCandidate(curTrack) ? 'video' : 'audio',
          title: curTrack.title || url,
          artist: curTrack.artist || '',
          album: curTrack.albumTitle || curTrack.album || '',
          thumbnail: curTrack.artUrl || curTrack.thumbnail || '',
          duration: Number(curTrack.duration) || 0
        });
        if (res?.ok) {
          savedStreamUrls.add(url);
          syncVideoSaveBtn(curTrack);
          showToast('★ Saved to Unified Library (Streams tab)');
        }
      }
    });

    $('video-clip-a-btn')?.addEventListener('click', () => setClipIn());
    $('video-clip-b-btn')?.addEventListener('click', () => setClipOut());
    $('video-clip-a-btn')?.addEventListener('contextmenu', (e) => { e.preventDefault(); clearClipMarkers(); });
    $('video-clip-b-btn')?.addEventListener('contextmenu', (e) => { e.preventDefault(); clearClipMarkers(); });
    $('video-clip-export-btn')?.addEventListener('click', () => { exportCurrentClip(); });

    $('vid-sb-pill-btn')?.addEventListener('click', () => {
      if (!sbUndoSegment) return;
      const target = Math.max(0, Number(sbUndoSegment.start) || 0);
      hideSponsorPill();
      seekActiveDeck(target);
      flashVideoOsd('↩ Rewound segment');
    });

    $('vid-osd-play')?.addEventListener('click', () => {
      togglePlayPause();
      flashVideoOsd(audio.paused ? '⏸ Paused' : '▶ Playing');
    });
    $('vid-osd-prev')?.addEventListener('click', () => playPreviousTrack());
    $('vid-osd-next')?.addEventListener('click', () => playNextTrack());
    $('vid-osd-back10')?.addEventListener('click', () => {
      seekBy(-10);
      flashVideoOsd('⏪ -10s');
      revealVideoOsd();
    });
    $('vid-osd-fwd10')?.addEventListener('click', () => {
      seekBy(10);
      flashVideoOsd('⏩ +10s');
      revealVideoOsd();
    });
    $('vid-osd-mute')?.addEventListener('click', () => {
      toggleMute();
      flashVideoOsd(prefs.muted ? '🔇 Muted' : `🔊 ${Math.round((prefs.volume ?? 0.85) * 100)}%`);
    });
    $('vid-osd-vol')?.addEventListener('input', (e) => {
      setVolume(Number(e.target.value));
      revealVideoOsd();
    });
    $('vid-osd-speed')?.addEventListener('click', () => {
      cycleSpeed();
      revealVideoOsd();
    });
    $('vid-osd-sync')?.addEventListener('click', () => {
      const curMs = Math.max(0, Math.min(500, Number(deckPrefs.videoAudioDelayMs) || 0));
      const idx = VIDEO_SYNC_STEPS_MS.findIndex((s) => s > curMs);
      const nextMs = idx >= 0 ? VIDEO_SYNC_STEPS_MS[idx] : VIDEO_SYNC_STEPS_MS[0];
      deckPrefs.videoAudioDelayMs = nextMs;
      bridge.saveDeckPrefs({ videoAudioDelayMs: nextMs });
      applyVideoAudioDelay();
      syncVideoOsdState();
      flashVideoOsd(`Audio Sync +${nextMs}ms`);
    });
    $('vid-osd-eq')?.addEventListener('click', () => {
      if (document.fullscreenElement === $('video-stage-inner')) {
        document.exitFullscreen?.().catch(() => {});
      }
      $('eq-toggle-btn')?.click();
      syncVideoOsdState();
    });
    $('vid-osd-cc')?.addEventListener('click', () => {
      if (!activeSubRawVtt) return;
      setSubtitleMode(!subtitlesEnabled);
      flashVideoOsd(subtitlesEnabled ? 'CC ON' : 'CC OFF');
    });
    $('vid-osd-pip')?.addEventListener('click', () => toggleVideoPiP());
    $('vid-osd-fs')?.addEventListener('click', () => toggleVideoFullscreen());

    $('vid-osd-lang')?.addEventListener('change', (e) => {
      const nextLang = String(e.target.value || 'auto');
      const curTrack = state?.tracks?.[state.currentIndex];
      if (!curTrack || !isWebVideoTrack(curTrack)) return;
      const pos = getPlaybackTiming().cur || 0;
      const wasPlaying = !audio.paused;
      curTrack.webAudioLang = nextLang;
      curTrack.streamUrl = buildWebStreamUrl(curTrack, {
        quality: curTrack.webQuality || deckPrefs.webVideoQuality || 'auto',
        startSec: pos,
        lang: nextLang
      });
      loadTrack(state.currentIndex, wasPlaying, pos, true);
      flashVideoOsd(`Audio: ${nextLang.toUpperCase()}`);
      showToast(`Switched audio track to ${nextLang === 'auto' ? 'Auto (Preferred)' : nextLang.toUpperCase()}`);
    });

    const osdSeekEl = $('vid-osd-seek');
    const osdTooltip = $('vid-osd-tooltip');
    if (osdSeekEl) {
      osdSeekEl.addEventListener('pointerdown', () => { vidOsdScrubbing = true; });
      osdSeekEl.addEventListener('input', () => {
        const val = Number(osdSeekEl.value) || 0;
        const { dur } = getPlaybackTiming();
        const pct = dur > 0 ? Math.min(100, (val / dur) * 100) : 0;
        const osdFill = $('vid-osd-fill');
        const osdTime = $('vid-osd-time');
        if (osdFill) osdFill.style.width = `${pct}%`;
        if (osdTime) osdTime.textContent = `${formatTime(val)} / ${formatTime(dur)}`;
        const tc = getDeckTranscode(audio);
        if (!tc || !tc.active) {
          seekActiveDeck(val);
        }
        revealVideoOsd();
      });
      osdSeekEl.addEventListener('change', () => {
        const val = Number(osdSeekEl.value) || 0;
        vidOsdScrubbing = false;
        seekActiveDeck(val);
        revealVideoOsd();
      });
      osdSeekEl.addEventListener('pointerup', () => { vidOsdScrubbing = false; });
      osdSeekEl.addEventListener('mousemove', (e) => {
        if (!osdTooltip) return;
        const rect = osdSeekEl.getBoundingClientRect();
        const { dur } = getPlaybackTiming();
        if (!(dur > 0) || !(rect.width > 0)) { osdTooltip.hidden = true; return; }
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const sec = ratio * dur;
        const seg = deckPrefs.sponsorBlockEnabled !== false
          ? activeSponsorSegments.find((s) => sec >= s.start && sec <= s.end)
          : null;
        const segLabel = seg ? ` · ${(SB_CAT_META[seg.category]?.label || seg.category)}` : '';
        osdTooltip.textContent = `${formatTime(sec)}${segLabel}`;
        osdTooltip.style.left = `${(ratio * 100).toFixed(2)}%`;
        osdTooltip.hidden = false;
      });
      osdSeekEl.addEventListener('mouseleave', () => {
        if (osdTooltip) osdTooltip.hidden = true;
      });
    }

    const osdBarEl = $('vid-osd-bar');
    if (osdBarEl) {
      osdBarEl.addEventListener('mouseenter', () => { vidOsdHoveringBar = true; revealVideoOsd(); });
      osdBarEl.addEventListener('mouseleave', () => { vidOsdHoveringBar = false; revealVideoOsd(); });
    }

    const vidStageInner = $('video-stage-inner');
    if (vidStageInner) {
      vidStageInner.addEventListener('mousemove', () => revealVideoOsd());
      vidStageInner.addEventListener('mouseleave', () => {
        if (isActiveVideoPlaying() && !vidOsdScrubbing) {
          vidOsdHoveringBar = false;
          vidStageInner.classList.add('osd-hidden');
        }
      });
      vidStageInner.addEventListener('click', (e) => {
        if (e.target && (e.target === deckA || e.target === deckB || e.target === vidStageInner)) {
          if (isActiveVideoElement()) {
            togglePlayPause();
            flashVideoOsd(audio.paused ? '⏸ Paused' : '▶ Playing');
            revealVideoOsd();
          }
        }
      });
      vidStageInner.addEventListener('dblclick', (e) => {
        if (!isActiveVideoElement()) return;
        if (e.target && e.target.closest && e.target.closest('.vid-osd-bar, .vid-sb-pill')) return;
        toggleVideoFullscreen();
      });
    }

    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (e.shiftKey && k === 'v') {
        e.preventDefault();
        $('video-toggle-btn')?.click();
        return;
      }
      if (e.shiftKey) return;
      if (k === 'k') {
        e.preventDefault();
        togglePlayPause();
        flashVideoOsd(audio.paused ? '⏸ Paused' : '▶ Playing');
      } else if (k === 'c' && isActiveVideoElement() && activeSubRawVtt) {
        e.preventDefault();
        setSubtitleMode(!subtitlesEnabled);
        flashVideoOsd(subtitlesEnabled ? 'CC ON' : 'CC OFF');
      } else if (k === 'f' && isActiveVideoElement()) {
        e.preventDefault();
        toggleVideoFullscreen();
      } else if (isActiveVideoElement() && /^[0-9]$/.test(e.key)) {
        const { dur } = getPlaybackTiming();
        if (dur > 0) {
          e.preventDefault();
          const pct = Number(e.key) * 10;
          seekActiveDeck((dur * pct) / 100);
          flashVideoOsd(`${pct}%`);
        }
      } else if (isActiveVideoElement() && audio.paused && (e.key === ',' || e.key === '.')) {
        e.preventDefault();
        seekBy(e.key === '.' ? 0.042 : -0.042);
      }
    });

    // --- Waveform Scrubber ---
    currentWaveformKey = '';
    currentWaveformPeaks = null;
    let lastWaveformPct = 0;
    let wfCachedW = 0;
    let wfCachedH = 0;
    let wfResizeObs = null;

    function drawWaveform(progress = lastWaveformPct) {
      lastWaveformPct = Math.max(0, Math.min(1, Number(progress) || 0));
      const canvas = $('seek-waveform');
      const wrap = canvas?.parentElement;
      if (!canvas || !wrap) return;
      if (!Array.isArray(currentWaveformPeaks) || !currentWaveformPeaks.length) {
        canvas.hidden = true;
        wrap.classList.remove('has-waveform');
        return;
      }
      canvas.hidden = false;
      wrap.classList.add('has-waveform');

      if (!wfResizeObs && typeof ResizeObserver === 'function') {
        wfResizeObs = new ResizeObserver((entries) => {
          const cr = entries[0]?.contentRect;
          if (cr && cr.width >= 10 && cr.height >= 8) {
            wfCachedW = cr.width;
            wfCachedH = cr.height;
          }
        });
        wfResizeObs.observe(canvas);
      }
      if (wfCachedW < 10 || wfCachedH < 8) {
        const rect = canvas.getBoundingClientRect();
        wfCachedW = rect.width || 360;
        wfCachedH = rect.height || 26;
      }
      const dpr = getCanvasDpr(2);
      const w = Math.max(120, Math.round(wfCachedW * dpr));
      const h = Math.max(20, Math.round(wfCachedH * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);

      const accent = activeAccentHex || '#1da0c3';
      const unplayed = 'rgba(255, 255, 255, 0.22)';

      const peaks = currentWaveformPeaks;
      const count = peaks.length;
      const gap = Math.max(1, Math.round(1 * dpr));
      const barW = Math.max(1, (w - gap * (count - 1)) / count);
      const midY = h / 2;
      const splitX = lastWaveformPct * w;

      const track = state?.tracks?.[state.currentIndex];
      const dur = (audio.src && Number.isFinite(audio.duration) && audio.duration > 0)
        ? audio.duration
        : (Number(track?.duration) || 0);
      const abInfo = typeof window.__getActiveAbLoop === 'function' ? window.__getActiveAbLoop() : {};
      const markers = typeof autoDjCore.computeWaveformMarkers === 'function'
        ? autoDjCore.computeWaveformMarkers({
            peaks,
            duration: dur,
            crossfadeSec: Number(deckPrefs.crossfadeSec || 0),
            abA: abInfo?.abA ?? null,
            abB: abInfo?.abB ?? null,
            bookmarkTime: abInfo?.bookmarkTime ?? null
          })
        : null;

      // Subtle trailing dead-air outro shading
      if (markers?.deadAirStartPct !== null && markers?.deadAirStartPct !== undefined) {
        const daX = markers.deadAirStartPct * w;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.10)';
        ctx.fillRect(daX, 0, Math.max(1, w - daX), h);
      }

      for (let i = 0; i < count; i++) {
        const x = i * (barW + gap);
        const amp = Math.max(0.08, Math.min(1, peaks[i]));
        const barH = Math.max(2 * dpr, amp * (h - 4 * dpr));
        ctx.fillStyle = (x + barW * 0.5 <= splitX) ? accent : unplayed;
        ctx.fillRect(x, midY - barH / 2, barW, barH);
      }

      // Smart overlay markers: Crossfade trigger, A-B loop brackets, and Resume bookmark
      if (markers) {
        if (markers.xfStartPct !== null) {
          const xfX = Math.round(markers.xfStartPct * w);
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.lineWidth = Math.max(1, dpr);
          ctx.setLineDash([3 * dpr, 2 * dpr]);
          ctx.beginPath();
          ctx.moveTo(xfX + 0.5, 0);
          ctx.lineTo(xfX + 0.5, h);
          ctx.stroke();
          ctx.restore();
        }
        if (markers.abAPct !== null) {
          const ax = Math.round(markers.abAPct * w);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
          ctx.fillRect(ax, 0, Math.max(1.5, 1.5 * dpr), h);
        }
        if (markers.abBPct !== null) {
          const bx = Math.round(markers.abBPct * w);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
          ctx.fillRect(bx, 0, Math.max(1.5, 1.5 * dpr), h);
        }
        if (markers.bookmarkPct !== null) {
          const bmx = Math.round(markers.bookmarkPct * w);
          ctx.fillStyle = '#4ade80';
          ctx.beginPath();
          ctx.moveTo(bmx, 0);
          ctx.lineTo(bmx - 3 * dpr, 5 * dpr);
          ctx.lineTo(bmx + 3 * dpr, 5 * dpr);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    async function decodeWaveformClient(streamUrl, numBars = 140) {
      try {
        const resp = await fetch(streamUrl);
        if (!resp.ok) return null;
        const cl = Number(resp.headers.get('content-length') || 0);
        if (cl > 90 * 1024 * 1024) return null;
        const arrBuf = await resp.arrayBuffer();
        const TmpCtx = window.OfflineAudioContext || window.AudioContext || window.webkitAudioContext;
        const decCtx = new (window.AudioContext || window.webkitAudioContext)();
        const decoded = await decCtx.decodeAudioData(arrBuf);
        try { decCtx.close(); } catch {}
        const ch = decoded.getChannelData(0);
        const step = ch.length / numBars;
        const raw = new Array(numBars);
        let maxVal = 0.001;
        for (let i = 0; i < numBars; i++) {
          const s = Math.floor(i * step);
          const e = Math.min(ch.length, Math.floor((i + 1) * step));
          let p = 0;
          const stride = Math.max(1, Math.floor((e - s) / 128));
          for (let j = s; j < e; j += stride) {
            const v = Math.abs(ch[j]);
            if (v > p) p = v;
          }
          raw[i] = p;
          if (p > maxVal) maxVal = p;
        }
        return raw.map((v) => Math.round(Math.max(0.06, Math.min(1, v / maxVal)) * 1000) / 1000);
      } catch {
        return null;
      }
    }

    async function loadWaveformForTrack(track) {
      const filePath = track?.localPath || track?.filePath || track?.path || '';
      if (!filePath || !bridge?.getWaveform) {
        currentWaveformKey = '';
        currentWaveformPeaks = null;
        drawWaveform(0);
        return;
      }
      if (filePath === currentWaveformKey && currentWaveformPeaks) {
        drawWaveform(lastWaveformPct);
        return;
      }
      currentWaveformKey = filePath;
      currentWaveformPeaks = null;
      drawWaveform(0);

      const res = await bridge.getWaveform(filePath);
      if (filePath !== currentWaveformKey) return;
      if (res?.ok && Array.isArray(res.peaks)) {
        currentWaveformPeaks = res.peaks;
        drawWaveform(lastWaveformPct);
        return;
      }
      if (!lowSpecActive && res?.needsClientDecode && track.streamUrl) {
        const peaks = await decodeWaveformClient(track.streamUrl, 140);
        if (filePath !== currentWaveformKey || !peaks) return;
        currentWaveformPeaks = peaks;
        drawWaveform(lastWaveformPct);
        bridge.saveWaveform(filePath, peaks);
      }
    }

    window.__drawWaveform = drawWaveform;
    window.__loadWaveformForTrack = loadWaveformForTrack;
    window.addEventListener('resize', () => {
      if (currentWaveformPeaks) drawWaveform(lastWaveformPct);
    });

    // --- Winamp .wsz Skin Importer ---
    let appliedWszKey = '__unset__';
    const WSZ_VAR_KEYS = [
      '--bg-root', '--bg-panel', '--bg-elevated', '--bg-inset',
      '--text', '--text-muted', '--accent', '--accent-tint', '--accent-border'
    ];

    function parseHexRgb(hex) {
      const clean = String(hex || '').trim().replace(/^#/, '');
      if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
      return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16)
      ];
    }

    function mixHex(hex, targetHex, ratio) {
      const a = parseHexRgb(hex);
      const b = parseHexRgb(targetHex);
      if (!a || !b) return hex;
      const m = a.map((v, i) => Math.round(v + (b[i] - v) * ratio));
      return '#' + m.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
    }

    function applyWszSkin(skin) {
      const root = document.documentElement;
      const btn = $('wsz-skin-btn');
      if (!skin || typeof skin !== 'object') {
        for (const k of WSZ_VAR_KEYS) root.style.removeProperty(k);
        window.__wszVisColors = null;
        if (btn) {
          btn.classList.remove('skin-loaded');
          btn.textContent = 'SKIN';
          btn.title = 'Import Winamp .wsz Skin (Right-click to reset)';
        }
        appliedWszKey = '';
        return;
      }
      const pledit = skin.pledit || {};
      const vis = Array.isArray(skin.visColors) ? skin.visColors : [];
      const bg = parseHexRgb(pledit.normalbg) ? pledit.normalbg : (vis[0] || '#12141a');
      const txt = parseHexRgb(pledit.normal) ? pledit.normal : '#edf0f5';
      const acc = (parseHexRgb(pledit.current) && pledit.current.toLowerCase() !== bg.toLowerCase())
        ? pledit.current
        : (vis[10] || vis[2] || pledit.selectedbg || '#1da0c3');
      const rgbBg = parseHexRgb(bg) || [18, 20, 26];
      const lum = (0.299 * rgbBg[0] + 0.587 * rgbBg[1] + 0.114 * rgbBg[2]) / 255;
      const liftTarget = lum < 0.5 ? '#ffffff' : '#000000';
      const accRgb = parseHexRgb(acc) || [29, 160, 195];

      root.style.setProperty('--bg-root', bg);
      root.style.setProperty('--bg-panel', mixHex(bg, liftTarget, 0.06));
      root.style.setProperty('--bg-elevated', mixHex(bg, liftTarget, 0.12));
      root.style.setProperty('--bg-inset', mixHex(bg, '#000000', 0.28));
      root.style.setProperty('--text', txt);
      root.style.setProperty('--text-muted', mixHex(txt, bg, 0.35));
      root.style.setProperty('--accent', acc);
      root.style.setProperty('--accent-tint', `rgba(${accRgb[0]}, ${accRgb[1]}, ${accRgb[2]}, 0.18)`);
      root.style.setProperty('--accent-border', `rgba(${accRgb[0]}, ${accRgb[1]}, ${accRgb[2]}, 0.48)`);
      if (typeof activeAccentHex !== 'undefined') activeAccentHex = acc;
      window.__wszVisColors = vis.length ? vis : null;
      if (typeof drawEqCurve === 'function') drawEqCurve();
      if (btn) {
        btn.classList.add('skin-loaded');
        btn.textContent = 'SKIN ✓';
        btn.title = `Winamp Skin: ${skin.name || 'Custom'} (Click to change, Right-click to reset)`;
      }
      appliedWszKey = skin.name || 'custom';
    }

    function syncSavedWszSkin() {
      const targetKey = deckPrefs.wszSkin ? (deckPrefs.wszSkin.name || 'custom') : '';
      if (appliedWszKey !== targetKey) applyWszSkin(deckPrefs.wszSkin || null);
    }

    async function handleImportWsz(filePath = '') {
      if (!bridge?.importWsz) return;
      const res = await bridge.importWsz(filePath);
      if (res?.canceled) return;
      if (!res?.ok) {
        showToast(res?.error || 'Could not import .wsz skin');
        return;
      }
      deckPrefs.wszSkin = { name: res.name, pledit: res.pledit, visColors: res.visColors };
      bridge.saveDeckPrefs({ wszSkin: deckPrefs.wszSkin });
      applyWszSkin(deckPrefs.wszSkin);
      showToast(`Applied Winamp skin: ${res.name}`);
    }

    // --- Winamp .eqf Preset Importer ---
    async function handleImportEqf(filePath = '') {
      if (!bridge?.importEqf) return;
      const res = await bridge.importEqf(filePath);
      if (res?.canceled) return;
      if (!res?.ok || !Array.isArray(res.presets) || !res.presets.length) {
        showToast(res?.error || 'Could not import .eqf preset');
        return;
      }
      eqState.customPresets = eqState.customPresets || {};
      let lastName = '';
      for (const p of res.presets) {
        eqState.customPresets[p.name] = { preamp: Number(p.preamp || 0), bands: [...p.bands] };
        lastName = p.name;
      }
      const chosen = eqState.customPresets[lastName];
      eqState.preset = lastName;
      eqState.preamp = chosen.preamp;
      eqState.bands = [...chosen.bands];
      eqState.enabled = true;
      if (typeof applyEqNodes === 'function') applyEqNodes(true);
      if (typeof syncEqUI === 'function') syncEqUI();
      if (typeof saveEqState === 'function') saveEqState();
      showToast(`Imported ${res.presets.length} EQ preset${res.presets.length > 1 ? 's' : ''} (${lastName})`);
    }

    // --- Lyrics Drawer (Embedded + Synced .lrc) ---
    let currentLyricsKey = '';
    let currentSyncedLyrics = [];
    let activeLyricIdx = -1;

    function updateActiveLyricLine() {
      if (!isLyricsVisible() || !currentSyncedLyrics.length) return;
      const now = Number(audio?.currentTime || 0);
      let idx = -1;
      for (let i = 0; i < currentSyncedLyrics.length; i++) {
        if (currentSyncedLyrics[i].time <= now + 0.15) idx = i;
        else break;
      }
      if (idx === activeLyricIdx) return;
      activeLyricIdx = idx;
      const body = $('lyrics-body');
      if (!body) return;
      body.querySelectorAll('.lyric-line.active').forEach((el) => el.classList.remove('active'));
      if (idx >= 0) {
        const el = body.querySelector(`.lyric-line[data-idx="${idx}"]`);
        if (el) {
          el.classList.add('active');
          el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }
    }

    onActiveAudio('timeupdate', updateActiveLyricLine);

    async function refreshLyricsForTrack(track, force = false) {
      const body = $('lyrics-body');
      const titleEl = $('lyrics-track-title');
      const badgeEl = $('lyrics-source-badge');
      if (!body || !titleEl) return;

      if (!track) {
        currentLyricsKey = '';
        currentSyncedLyrics = [];
        activeLyricIdx = -1;
        titleEl.textContent = 'No track loaded';
        if (badgeEl) badgeEl.textContent = '';
        body.innerHTML = '<div class="lyrics-empty">Play a local track to view embedded lyrics or sibling .lrc files.</div>';
        return;
      }

      const filePath = track.localPath || track.filePath || track.path || '';
      const key = `${filePath}::${track.artist || ''}::${track.title || ''}`;
      if (!force && key === currentLyricsKey) return;
      currentLyricsKey = key;
      currentSyncedLyrics = [];
      activeLyricIdx = -1;
      titleEl.textContent = track.artist ? `${track.artist} — ${track.title || ''}` : (track.title || 'Unknown Track');

      if (!filePath || !bridge?.readLyrics) {
        if (badgeEl) badgeEl.textContent = '';
        body.innerHTML = '<div class="lyrics-empty">Lyrics are available for local audio files with embedded tags or sibling .lrc files.</div>';
        return;
      }

      body.innerHTML = '<div class="lyrics-empty">Loading lyrics…</div>';
      const res = await bridge.readLyrics(filePath);
      if (key !== currentLyricsKey) return;

      if (!res?.ok || !res.text) {
        if (badgeEl) badgeEl.textContent = '';
        body.innerHTML = '<div class="lyrics-empty">No embedded lyrics or .lrc file found for this track.</div>';
        pushLyricsToDetachedWindow();
        return;
      }

      if (badgeEl) {
        badgeEl.textContent = res.source === 'lrc' ? 'SYNCED .LRC' : (res.source === 'embedded-lrc' ? 'EMBEDDED LRC' : 'EMBEDDED');
      }

      if (Array.isArray(res.synced) && res.synced.length) {
        currentSyncedLyrics = res.synced;
        body.innerHTML = '';
        res.synced.forEach((line, i) => {
          const div = document.createElement('div');
          div.className = 'lyric-line';
          div.dataset.idx = String(i);
          div.textContent = line.text || '♪';
          div.title = 'Click to seek to this line';
          div.addEventListener('click', () => {
            if (audio && Number.isFinite(line.time)) audio.currentTime = line.time;
          });
          body.appendChild(div);
        });
        updateActiveLyricLine();
      } else {
        const pre = document.createElement('pre');
        pre.className = 'lyrics-plain';
        pre.textContent = res.text;
        body.innerHTML = '';
        body.appendChild(pre);
      }
      pushLyricsToDetachedWindow();
    }

    function pushLyricsToDetachedWindow() {
      if (!window.__lyricsDetachedOpen || !window.deckBridge?.syncLyricsWindow) return;
      const titleEl = $('lyrics-track-title');
      const badgeEl = $('lyrics-source-badge');
      const bodyEl = $('lyrics-body');
      const preEl = bodyEl ? bodyEl.querySelector('.lyrics-plain') : null;
      const emptyEl = bodyEl ? bodyEl.querySelector('.lyrics-empty') : null;
      window.deckBridge.syncLyricsWindow({
        title: titleEl ? titleEl.textContent : 'No track loaded',
        badge: badgeEl ? badgeEl.textContent : '',
        text: preEl ? preEl.textContent : '',
        synced: Array.isArray(currentSyncedLyrics) ? currentSyncedLyrics : [],
        activeIdx: typeof activeLyricIdx === 'number' ? activeLyricIdx : -1,
        emptyMessage: emptyEl ? emptyEl.textContent : ''
      });
    }

    function isLyricsVisible() {
      if (window.__lyricsDetachedOpen) return true;
      const el = $('lyrics-panel');
      return el ? !el.hidden : Boolean(deckPrefs.lyricsOpen);
    }

    if (!window.__detachedLyricsBridgeWired && window.deckBridge) {
      window.__detachedLyricsBridgeWired = true;
      window.deckBridge.onLyricsRequestSync?.(() => {
        refreshLyricsForTrack(state?.tracks?.[state.currentIndex], false).finally(() => {
          pushLyricsToDetachedWindow();
        });
      });
      window.deckBridge.onLyricsSeek?.((time) => {
        if (audio && Number.isFinite(time)) seekActiveDeck(time);
      });
    }

    $('lyrics-toggle-btn')?.addEventListener('click', () => {
      deckPrefs.lyricsOpen = !deckPrefs.lyricsOpen;
      bridge.saveDeckPrefs({ lyricsOpen: deckPrefs.lyricsOpen });
      renderPanelsAndChrome();
      if (isLyricsVisible()) refreshLyricsForTrack(state?.tracks?.[state.currentIndex], false);
    });

    if (!window.__wsLyricsSyncWired) {
      window.__wsLyricsSyncWired = true;
      window.addEventListener('omnideck:workspace-views', (ev) => {
        const views = ev?.detail?.views || [];
        if (views.includes('lyrics') || isLyricsVisible()) {
          refreshLyricsForTrack(state?.tracks?.[state.currentIndex], false);
        }
      });
    }

    // =========================================================================
    // Analysis Mode — Phase 1: Real-Time Studio Meters (RTA, Vectorscope, LUFS)
    // =========================================================================
    const analysisState = {
      rafId: 0,
      floatFreq: null,
      peakBins: null,
      floatL: null,
      floatR: null,
      peakHoldDb: -Infinity,
      shortTermBuf: [], // { t, ms }
      momentaryBuf: [],
      hoverX: -1
    };

    const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    function freqToNote(hz) {
      if (!hz || hz < 16) return '--';
      const midi = Math.round(69 + 12 * Math.log2(hz / 440));
      const name = NOTE_NAMES[((midi % 12) + 12) % 12];
      const oct = Math.floor(midi / 12) - 1;
      return `${name}${oct}`;
    }

    function resetAnalysisHolds() {
      analysisState.peakHoldDb = -Infinity;
      if (analysisState.peakBins) analysisState.peakBins.fill(-120);
      analysisState.shortTermBuf.length = 0;
      analysisState.momentaryBuf.length = 0;
    }

    function toggleAnalysisMode(force) {
      deckPrefs.analysisOpen = typeof force === 'boolean' ? force : !deckPrefs.analysisOpen;
      bridge.saveDeckPrefs({ analysisOpen: deckPrefs.analysisOpen });
      renderPanelsAndChrome();
    }

    $('analysis-toggle-btn')?.addEventListener('click', () => toggleAnalysisMode());
    $('analysis-close-btn')?.addEventListener('click', () => toggleAnalysisMode(false));
    $('analysis-reset-btn')?.addEventListener('click', () => resetAnalysisHolds());
    $('analysis-peak-btn')?.addEventListener('click', () => {
      deckPrefs.analysisPeakHold = deckPrefs.analysisPeakHold === false ? true : false;
      bridge.saveDeckPrefs({ analysisPeakHold: deckPrefs.analysisPeakHold });
      $('analysis-peak-btn')?.classList.toggle('active', deckPrefs.analysisPeakHold !== false);
      if (deckPrefs.analysisPeakHold === false && analysisState.peakBins) analysisState.peakBins.fill(-120);
    });

    $('analysis-rta-canvas')?.addEventListener('mousemove', (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      analysisState.hoverX = rect.width > 0 ? Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) : -1;
    });
    $('analysis-rta-canvas')?.addEventListener('mouseleave', () => {
      analysisState.hoverX = -1;
      const ro = $('analysis-cursor-readout');
      if (ro) ro.textContent = 'Hover RTA for Hz / Note / dB';
    });

    window.addEventListener('keydown', (e) => {
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'A' || e.key === 'a')) {
        const tag = (document.activeElement?.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        toggleAnalysisMode();
      }
    });

    function isAnalysisVisible() {
      if (document.hidden) return false;
      const el = $('analysis-panel');
      if (!el) return false;
      if (document.body.classList.contains('ws-bsp-active')) {
        return Boolean(el.closest('.ws-leaf-body'));
      }
      return !el.hidden;
    }

    if (!window.__wsAnalysisSyncWired) {
      window.__wsAnalysisSyncWired = true;
      window.addEventListener('omnideck:workspace-views', () => {
        if (isAnalysisVisible()) {
          if (!analysisState.rafId) drawAnalysisFrame();
        } else if (analysisState.rafId) {
          cancelPerfFrame(analysisState.rafId);
          analysisState.rafId = 0;
        }
      });
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          kickVisualizer();
          if (typeof ensureEqRtaLoop === 'function') ensureEqRtaLoop();
          if (typeof window.__syncAnalysisLoop === 'function') window.__syncAnalysisLoop();
        }
      });
    }

    let analysisPrevAt = 0;
    let analysisLastDomAt = 0;
    let analysisPausedAt = 0;
    let analysisLastSr = 0;
    let analysisBinLut = null;
    let analysisBinLutKey = '';
    let analysisRtaGrad = null;
    let analysisRtaGradH = 0;
    let analysisGridCanvas = null;
    let analysisGridKey = '';

    function getAnalysisGridCanvas(rw, rh, sr, logMin, logMax, maxHz, minDb, maxDb) {
      const key = `${rw}:${rh}:${sr}`;
      if (analysisGridCanvas && analysisGridKey === key) return analysisGridCanvas;
      analysisGridKey = key;
      const off = document.createElement('canvas');
      off.width = rw;
      off.height = rh;
      const gCtx = off.getContext('2d');
      gCtx.strokeStyle = 'rgba(255,255,255,0.08)';
      gCtx.fillStyle = 'rgba(255,255,255,0.45)';
      gCtx.font = '9px monospace';
      gCtx.lineWidth = 1;
      gCtx.beginPath();
      [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach((hz) => {
        if (hz > maxHz) return;
        const x = Math.round(((Math.log10(hz) - logMin) / (logMax - logMin)) * rw) + 0.5;
        gCtx.moveTo(x, 0);
        gCtx.lineTo(x, rh);
        gCtx.fillText(hz >= 1000 ? `${hz / 1000}k` : `${hz}`, x + 2, rh - 3);
      });
      [-72, -48, -24, -12].forEach((db) => {
        const y = Math.round(((maxDb - db) / (maxDb - minDb)) * rh) + 0.5;
        gCtx.moveTo(0, y);
        gCtx.lineTo(rw, y);
        gCtx.fillText(`${db}`, 3, y - 2);
      });
      gCtx.stroke();
      analysisGridCanvas = off;
      return off;
    }

    function drawAnalysisFrame(nowTs) {
      analysisState.rafId = 0;
      if (!isAnalysisVisible()) {
        analysisPrevAt = 0;
        return;
      }
      const nowFrame = nowTs || performance.now();
      const dt = analysisPrevAt ? Math.min(lowSpecActive ? 160 : 50, Math.max(4, nowFrame - analysisPrevAt)) : 16.667;
      analysisPrevAt = nowFrame;
      const peakDropDb = 0.18 * (dt / 16.667);

      const playing = isAudioPlaying();
      if (playing) {
        analysisPausedAt = 0;
      } else if (!analysisPausedAt) {
        analysisPausedAt = nowFrame;
      } else if (nowFrame - analysisPausedAt > 1500) {
        analysisPrevAt = 0;
        return; // stop idle redraws once meters settle
      }
      analysisState.rafId = schedulePerfFrame(drawAnalysisFrame, 'analysis');

      const rtaCanvas = $('analysis-rta-canvas');
      const scopeCanvas = $('analysis-scope-canvas');
      if (!rtaCanvas || !scopeCanvas) return;

      const sr = audioCtx?.sampleRate || 48000;
      if (sr !== analysisLastSr) {
        analysisLastSr = sr;
        const srLbl = $('analysis-sr-label');
        if (srLbl) srLbl.textContent = `${(sr / 1000).toFixed(1)} kHz · dBFS`;
      }

      // Apply user smoothing preference when active
      if (analyser) {
        const sm = Math.max(0, Math.min(0.95, Number(deckPrefs.analysisSmoothing ?? 0.72)));
        if (Math.abs(analyser.smoothingTimeConstant - sm) > 0.01) analyser.smoothingTimeConstant = sm;
      }

      // 1. Calibrated Logarithmic RTA (20 Hz - 20 kHz)
      const rCtx = rtaCanvas.getContext('2d');
      const rw = rtaCanvas.width;
      const rh = rtaCanvas.height;
      rCtx.clearRect(0, 0, rw, rh);

      const minHz = 20;
      const maxHz = Math.min(20000, sr / 2);
      const logMin = Math.log10(minHz);
      const logMax = Math.log10(maxHz);
      const minDb = -96;
      const maxDb = 0;

      // Blit cached Hz/dB grid & labels (zero per-frame fillText)
      rCtx.drawImage(getAnalysisGridCanvas(rw, rh, sr, logMin, logMax, maxHz, minDb, maxDb), 0, 0);

      if (analyser) {
        const bins = analyser.frequencyBinCount;
        if (!analysisState.floatFreq || analysisState.floatFreq.length !== bins) {
          analysisState.floatFreq = new Float32Array(bins);
          analysisState.peakBins = new Float32Array(bins).fill(-120);
        }
        analyser.getFloatFrequencyData(analysisState.floatFreq);
        const nyq = sr / 2;
        const peakOn = !lowSpecActive && deckPrefs.analysisPeakHold !== false;
        const lutKey = `${rw}:${bins}:${sr}`;
        if (lutKey !== analysisBinLutKey) {
          analysisBinLutKey = lutKey;
          analysisBinLut = new Int32Array(rw);
          for (let px = 0; px < rw; px++) {
            const frac = px / Math.max(1, rw - 1);
            const hz = Math.pow(10, logMin + frac * (logMax - logMin));
            analysisBinLut[px] = Math.max(1, Math.min(bins - 1, Math.round((hz / nyq) * (bins - 1))));
          }
        }

        const pxStep = lowSpecActive ? 2 : 1;
        rCtx.beginPath();
        rCtx.moveTo(0, rh);
        for (let px = 0; px < rw; px += pxStep) {
          const bin = analysisBinLut[px];
          const db = Math.max(minDb, Math.min(maxDb, analysisState.floatFreq[bin]));
          if (peakOn) {
            analysisState.peakBins[bin] = Math.max(db, analysisState.peakBins[bin] - peakDropDb);
          }
          const y = ((maxDb - db) / (maxDb - minDb)) * rh;
          rCtx.lineTo(px, y);
        }
        rCtx.lineTo(rw, rh);
        rCtx.closePath();
        if (!analysisRtaGrad || analysisRtaGradH !== rh) {
          analysisRtaGradH = rh;
          analysisRtaGrad = rCtx.createLinearGradient(0, 0, 0, rh);
          analysisRtaGrad.addColorStop(0, 'rgba(90, 209, 255, 0.55)');
          analysisRtaGrad.addColorStop(1, 'rgba(90, 209, 255, 0.05)');
        }
        rCtx.fillStyle = analysisRtaGrad;
        rCtx.fill();
        rCtx.strokeStyle = '#5ad1ff';
        rCtx.lineWidth = 1.4;
        rCtx.stroke();

        if (peakOn) {
          rCtx.beginPath();
          for (let px = 0; px < rw; px++) {
            const bin = analysisBinLut[px];
            const pdb = Math.max(minDb, Math.min(maxDb, analysisState.peakBins[bin]));
            const y = ((maxDb - pdb) / (maxDb - minDb)) * rh;
            if (px === 0) rCtx.moveTo(px, y);
            else rCtx.lineTo(px, y);
          }
          rCtx.strokeStyle = 'rgba(255, 196, 86, 0.75)';
          rCtx.lineWidth = 1;
          rCtx.stroke();
        }

        if (analysisState.hoverX >= 0) {
          const hx = analysisState.hoverX * rw;
          const hz = Math.pow(10, logMin + analysisState.hoverX * (logMax - logMin));
          const bin = Math.max(1, Math.min(bins - 1, Math.round((hz / nyq) * (bins - 1))));
          const db = analysisState.floatFreq[bin];
          rCtx.strokeStyle = 'rgba(255,255,255,0.45)';
          rCtx.beginPath(); rCtx.moveTo(hx, 0); rCtx.lineTo(hx, rh); rCtx.stroke();
          const ro = $('analysis-cursor-readout');
          if (ro) ro.textContent = `${hz >= 1000 ? (hz / 1000).toFixed(2) + ' kHz' : Math.round(hz) + ' Hz'} (${freqToNote(hz)}) · ${Number.isFinite(db) ? db.toFixed(1) : '--'} dBFS`;
        }
      }

      // 2. Stereo Vectorscope + Phase Correlation + Live Loudness / Dynamics
      const sCtx = scopeCanvas.getContext('2d');
      const sw = scopeCanvas.width;
      const sh = scopeCanvas.height;
      if (lowSpecActive) {
        sCtx.clearRect(0, 0, sw, sh);
      } else {
        sCtx.fillStyle = 'rgba(6, 8, 12, 0.35)';
        sCtx.fillRect(0, 0, sw, sh);
      }

      // Crosshairs (M = vertical, S = horizontal)
      sCtx.strokeStyle = 'rgba(255,255,255,0.09)';
      sCtx.lineWidth = 1;
      sCtx.beginPath();
      sCtx.moveTo(sw / 2, 0); sCtx.lineTo(sw / 2, sh);
      sCtx.moveTo(0, sh / 2); sCtx.lineTo(sw, sh / 2);
      sCtx.stroke();

      if (analyserL && analyserR) {
        const n = analyserL.fftSize;
        if (!analysisState.floatL || analysisState.floatL.length !== n) {
          analysisState.floatL = new Float32Array(n);
          analysisState.floatR = new Float32Array(n);
        }
        analyserL.getFloatTimeDomainData(analysisState.floatL);
        analyserR.getFloatTimeDomainData(analysisState.floatR);

        let sumLR = 0, sumL2 = 0, sumR2 = 0, peak = 0;
        const cx = sw / 2;
        const cy = sh / 2;
        const scale = Math.min(sw, sh) * 0.44;
        const iStep = lowSpecActive ? 2 : 1;
        let sampleCount = 0;

        // Batch all vectorscope points into a single Direct2D/ANGLE fill call
        sCtx.fillStyle = 'rgba(90, 224, 168, 0.78)';
        sCtx.beginPath();
        for (let i = 0; i < n; i += iStep) {
          const l = analysisState.floatL[i];
          const r = analysisState.floatR[i];
          sumLR += l * r;
          sumL2 += l * l;
          sumR2 += r * r;
          sampleCount++;
          const a = Math.max(Math.abs(l), Math.abs(r));
          if (a > peak) peak = a;

          // Rotate 45 deg: X = (L - R) / sqrt(2), Y = (L + R) / sqrt(2)
          const x = cx + (l - r) * 0.7071 * scale;
          const y = cy - (l + r) * 0.7071 * scale;
          sCtx.rect(x, y, 1.5, 1.5);
        }
        sCtx.fill();

        const denom = Math.sqrt(sumL2 * sumR2);
        const corr = denom > 1e-9 ? Math.max(-1, Math.min(1, sumLR / denom)) : 0;

        const now = nowFrame;
        const meanSq = (sumL2 + sumR2) / (2 * Math.max(1, sampleCount));
        analysisState.momentaryBuf.push({ t: now, ms: meanSq });
        analysisState.shortTermBuf.push({ t: now, ms: meanSq });
        while (analysisState.momentaryBuf.length && now - analysisState.momentaryBuf[0].t > 400) analysisState.momentaryBuf.shift();
        while (analysisState.shortTermBuf.length && now - analysisState.shortTermBuf[0].t > 3000) analysisState.shortTermBuf.shift();

        const avgMs = (buf) => buf.length ? buf.reduce((a, b) => a + b.ms, 0) / buf.length : 0;
        const msM = avgMs(analysisState.momentaryBuf);
        const msS = avgMs(analysisState.shortTermBuf);
        const lufsM = msM > 1e-10 ? (-0.691 + 10 * Math.log10(msM)) : -Infinity;
        const lufsS = msS > 1e-10 ? (-0.691 + 10 * Math.log10(msS)) : -Infinity;
        const peakDb = peak > 1e-10 ? 20 * Math.log10(peak) : -Infinity;
        const rmsDb = meanSq > 1e-10 ? 10 * Math.log10(meanSq) : -Infinity;
        if (peakDb > analysisState.peakHoldDb) analysisState.peakHoldDb = peakDb;
        const crest = (Number.isFinite(peakDb) && Number.isFinite(rmsDb)) ? Math.max(0, peakDb - rmsDb) : null;

        if (now - analysisLastDomAt >= (lowSpecActive ? 350 : 100)) {
          analysisLastDomAt = now;
          const corrVal = $('analysis-corr-val');
          if (corrVal) corrVal.textContent = `Corr ${corr >= 0 ? '+' : ''}${corr.toFixed(2)}`;
          const corrFill = $('analysis-corr-fill');
          if (corrFill) {
            if (corr >= 0) {
              corrFill.style.left = '50%';
              corrFill.style.width = `${corr * 50}%`;
              corrFill.style.background = '#4ade80';
            } else {
              corrFill.style.left = `${(1 + corr) * 50}%`;
              corrFill.style.width = `${Math.abs(corr) * 50}%`;
              corrFill.style.background = '#ff5566';
            }
          }
          const fmtDb = (v, u) => Number.isFinite(v) ? `${v.toFixed(1)} ${u}` : `--.- ${u}`;
          const elM = $('am-lufs-m'); if (elM) elM.textContent = fmtDb(lufsM, 'LUFS');
          const elS = $('am-lufs-s'); if (elS) elS.textContent = fmtDb(lufsS, 'LUFS');
          const elP = $('am-peak');
          if (elP) { elP.textContent = fmtDb(peakDb, 'dBFS'); elP.classList.toggle('clip', peakDb >= -0.3); }
          const elPH = $('am-peak-hold');
          if (elPH) { elPH.textContent = fmtDb(analysisState.peakHoldDb, 'dBFS'); elPH.classList.toggle('clip', analysisState.peakHoldDb >= -0.3); }
          const elC = $('am-crest'); if (elC) elC.textContent = crest !== null ? `${crest.toFixed(1)} dB` : '--.- dB';
        }
      }
    }

    window.__syncAnalysisLoop = () => {
      analysisPausedAt = 0;
      if (analysisState.rafId) {
        cancelPerfFrame(analysisState.rafId);
        analysisState.rafId = 0;
      }
      if (isAnalysisVisible()) {
        drawAnalysisFrame();
      }
    };
    if (isAnalysisVisible()) window.__syncAnalysisLoop();
    $('lyrics-close-btn')?.addEventListener('click', () => {
      deckPrefs.lyricsOpen = false;
      bridge.saveDeckPrefs({ lyricsOpen: false });
      renderPanelsAndChrome();
    });
    window.__syncSavedWszSkin = syncSavedWszSkin;
    window.__refreshLyricsForTrack = refreshLyricsForTrack;
    setTimeout(() => {
      syncSavedWszSkin();
      const curTr = state?.tracks?.[state.currentIndex];
      if (curTr) {
        loadWaveformForTrack(curTr);
        if (isLyricsVisible()) refreshLyricsForTrack(curTr, false);
      }
    }, 400);
    $('lyrics-refresh-btn')?.addEventListener('click', () => {
      refreshLyricsForTrack(state?.tracks?.[state.currentIndex], true);
    });
    $('dsp-stop-after-btn')?.addEventListener('click', () => {
      stopAfterCurrent = !stopAfterCurrent;
      syncDspUi();
      showToast(stopAfterCurrent ? 'Will stop after current track' : 'Stop after current: Off');
    });
    $('dsp-sleep-btn')?.addEventListener('click', cycleSleepTimer);
    syncDspUi();
    $('eq-open-dsp-prefs-btn')?.addEventListener('click', () => {
      if (typeof window.openDeckPreferences === 'function') window.openDeckPreferences('dsp');
    });

    window.__deckDspApi = {
      getState: () => ({
        crossfeed: Boolean(dspPrefs.crossfeed),
        mono: Boolean(dspPrefs.mono),
        balance: Number(dspPrefs.balance) || 0,
        autoEq: dspPrefs.autoEq ? { name: dspPrefs.autoEq.name, count: dspPrefs.autoEq.filters?.length || 0 } : null
      }),
      setCrossfeed: (enabled) => {
        dspPrefs.crossfeed = Boolean(enabled);
        if (dspPrefs.crossfeed) dspPrefs.mono = false;
        saveDspPrefs();
        applyDspNodes();
        syncDspUi();
        emitDspUpdated();
        return window.__deckDspApi.getState();
      },
      setMono: (enabled) => {
        dspPrefs.mono = Boolean(enabled);
        if (dspPrefs.mono) dspPrefs.crossfeed = false;
        saveDspPrefs();
        applyDspNodes();
        syncDspUi();
        emitDspUpdated();
        return window.__deckDspApi.getState();
      },
      setBalance: (val) => {
        dspPrefs.balance = Math.max(-1, Math.min(1, Number(val) || 0));
        saveDspPrefs();
        applyDspNodes();
        syncDspUi();
        emitDspUpdated();
        return window.__deckDspApi.getState();
      },
      importAutoEq: async () => {
        if (!bridge?.importAutoEq) return { ok: false, error: 'Unavailable' };
        const res = await bridge.importAutoEq();
        if (res?.canceled) return res;
        if (!res?.ok) return res;
        dspPrefs.autoEq = { name: res.name, preamp: res.preamp, filters: res.filters };
        saveDspPrefs();
        ensureAudioGraph();
        rebuildAutoEqChain();
        syncDspUi();
        emitDspUpdated();
        showToast(`AutoEQ loaded: ${res.name} (${res.filters.length} bands)`);
        return { ok: true, name: res.name, count: res.filters.length };
      },
      clearAutoEq: () => {
        dspPrefs.autoEq = null;
        saveDspPrefs();
        rebuildAutoEqChain();
        syncDspUi();
        emitDspUpdated();
        showToast('AutoEQ profile cleared');
        return window.__deckDspApi.getState();
      },
      importEqf: () => handleImportEqf(''),
      exportEqPack: async () => {
        if (!bridge?.exportEqPack) return { ok: false, error: 'Unavailable' };
        const res = await bridge.exportEqPack({
          customPresets: eqState.customPresets || {},
          albumPins: eqState.albumPins || {},
          genreOverrides: deckPrefs.genreOverrides || eqState.genreOverrides || {}
        });
        if (res?.ok) showToast('Exported EQ preset pack');
        return res;
      },
      importEqPack: async () => {
        if (!bridge?.importEqPack) return { ok: false, error: 'Unavailable' };
        const res = await bridge.importEqPack();
        if (res?.canceled) return res;
        if (!res?.ok) return res;
        eqState.customPresets = { ...(eqState.customPresets || {}), ...(res.customPresets || {}) };
        eqState.albumPins = { ...(eqState.albumPins || {}), ...(res.albumPins || {}) };
        if (res.genreOverrides && Object.keys(res.genreOverrides).length) {
          deckPrefs.genreOverrides = { ...(deckPrefs.genreOverrides || {}), ...res.genreOverrides };
          bridge.saveDeckPrefs({ genreOverrides: deckPrefs.genreOverrides });
        }
        if (typeof syncEqUI === 'function') syncEqUI();
        if (typeof saveEqState === 'function') saveEqState();
        const count = Object.keys(res.customPresets || {}).length;
        showToast(`Imported EQ pack (${count} preset${count === 1 ? '' : 's'})`);
        return { ok: true, count };
      }
    };

    // =========================================================================
    // Batch 3: Multi-Tab Queues, A-B Loop & Long-Track Auto-Bookmarks
    // =========================================================================
    (function initBatch3PlaybackFeatures() {
      const fmtShort = (sec) => {
        const s = Math.max(0, Math.floor(Number(sec) || 0));
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const r = s % 60;
        return h > 0
          ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
          : `${m}:${String(r).padStart(2, '0')}`;
      };

      // --- 1. A-B Loop ---
      let abA = null;
      let abB = null;
      let abTrackKey = '';
      const abBtn = $('ab-loop-btn');
      const abRange = $('seek-ab-range');

      const getCurrentTrackKey = () => {
        const t = state?.tracks?.[state.currentIndex];
        if (!t) return '';
        return t.filePath || t.url || `${t.artist || ''}::${t.title || ''}`;
      };

      const syncAbUi = () => {
        if (abBtn) {
          abBtn.classList.toggle('arming', abA !== null && abB === null);
          abBtn.classList.toggle('active', abA !== null && abB !== null);
          if (abA === null) abBtn.textContent = 'A–B';
          else if (abB === null) abBtn.textContent = `A ${fmtShort(abA)} → …`;
          else abBtn.textContent = `A–B ${fmtShort(abA)}–${fmtShort(abB)}`;
        }
        if (abRange) {
          const dur = Number(audio.duration) || 0;
          if (abA !== null && dur > 0) {
            const leftPct = Math.max(0, Math.min(100, (abA / dur) * 100));
            const rightTime = abB !== null ? abB : Math.min(dur, abA + 0.5);
            const widthPct = Math.max(0.6, Math.min(100 - leftPct, ((rightTime - abA) / dur) * 100));
            abRange.style.left = `${leftPct}%`;
            abRange.style.width = `${widthPct}%`;
            abRange.hidden = false;
          } else {
            abRange.hidden = true;
          }
        }
      };

      const clearAbLoop = (silent = true) => {
        if (abA === null && abB === null) return;
        abA = null;
        abB = null;
        syncAbUi();
        if (!silent) showToast('A–B Loop cleared');
      };

      abBtn?.addEventListener('click', () => {
        const dur = Number(audio.duration) || 0;
        if (!dur) { showToast('Play a track first to set an A–B loop'); return; }
        const now = Number(audio.currentTime) || 0;
        abTrackKey = getCurrentTrackKey();
        if (abA === null) {
          abA = now;
          abB = null;
          showToast(`Loop Point A set at ${fmtShort(abA)}`);
        } else if (abB === null) {
          if (now <= abA + 0.3) {
            abB = Math.min(dur, abA + 2);
          } else {
            abB = now;
          }
          audio.currentTime = abA;
          showToast(`A–B Loop active: ${fmtShort(abA)} – ${fmtShort(abB)}`);
        } else {
          clearAbLoop(false);
          return;
        }
        syncAbUi();
      });

      abBtn?.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        clearAbLoop(false);
      });

      // --- 2. Long-Track Auto-Bookmarks (>= 15 min) ---
      const BM_KEY = 'studio_deck_long_bookmarks_v1';
      const LONG_TRACK_MIN_SEC = 900; // 15 minutes
      let lastBmSave = 0;
      let lastResumedKey = '';

      const readBookmarks = () => {
        try { return JSON.parse(localStorage.getItem(BM_KEY) || '{}') || {}; }
        catch { return {}; }
      };
      const writeBookmarks = (map) => {
        try {
          const entries = Object.entries(map);
          if (entries.length > 120) {
            entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0));
            map = Object.fromEntries(entries.slice(0, 120));
          }
          localStorage.setItem(BM_KEY, JSON.stringify(map));
        } catch {}
      };

      window.__getActiveAbLoop = () => {
        const key = getCurrentTrackKey();
        const sameTrack = Boolean(key && key === abTrackKey);
        const bmMap = readBookmarks();
        const bm = key && bmMap[key] ? Number(bmMap[key].time) : null;
        return {
          abA: sameTrack ? abA : null,
          abB: sameTrack ? abB : null,
          bookmarkTime: Number.isFinite(bm) ? bm : null
        };
      };

      onActiveAudio('loadedmetadata', () => {
        const key = getCurrentTrackKey();
        if (key && key !== abTrackKey) clearAbLoop(true);
        syncAbUi();

        const dur = Number(audio.duration) || 0;
        if (!key || dur < LONG_TRACK_MIN_SEC) return;
        if (key === lastResumedKey) return;
        lastResumedKey = key;

        const map = readBookmarks();
        const saved = map[key];
        if (saved && saved.time > 15 && saved.time < dur - 20 && (Number(audio.currentTime) || 0) < 5) {
          audio.currentTime = saved.time;
          showToast(`Resumed long track at ${fmtShort(saved.time)}`);
        }
      });

      onActiveAudio('timeupdate', () => {
        // A-B Loop enforcement
        if (abA !== null && abB !== null) {
          const curKey = getCurrentTrackKey();
          if (curKey !== abTrackKey) {
            clearAbLoop(true);
          } else if (audio.currentTime >= abB) {
            audio.currentTime = abA;
          }
        }
        // Long-track bookmark save (every 5s)
        const dur = Number(audio.duration) || 0;
        if (dur >= LONG_TRACK_MIN_SEC && !audio.paused) {
          const nowMs = Date.now();
          if (nowMs - lastBmSave >= 5000) {
            lastBmSave = nowMs;
            const key = getCurrentTrackKey();
            if (key) {
              const map = readBookmarks();
              if (audio.currentTime >= dur - 20) {
                delete map[key];
              } else if (audio.currentTime > 15) {
                map[key] = { time: Math.floor(audio.currentTime), duration: Math.floor(dur), updatedAt: nowMs };
              }
              writeBookmarks(map);
            }
          }
        }
      });

      onActiveAudio('ended', () => {
        const key = getCurrentTrackKey();
        if (!key) return;
        const map = readBookmarks();
        if (map[key]) {
          delete map[key];
          writeBookmarks(map);
        }
      });

      // --- 3. Multi-Tab Queues ---
      const TABS_KEY = 'studio_deck_queue_tabs_v1';
      const tabsBar = $('queue-tabs-bar');
      let tabStore = { activeId: 'main', tabs: [] };

      const cloneTracks = (arr) => Array.isArray(arr) ? arr.map((t) => ({ ...t })) : [];

      const loadTabStore = () => {
        try {
          const raw = JSON.parse(localStorage.getItem(TABS_KEY) || 'null');
          if (raw && Array.isArray(raw.tabs) && raw.tabs.length) {
            tabStore = raw;
            if (!tabStore.tabs.some((t) => t.id === tabStore.activeId)) {
              tabStore.activeId = tabStore.tabs[0].id;
            }
            return;
          }
        } catch {}
        tabStore = {
          activeId: 'main',
          tabs: [{
            id: 'main',
            name: 'Active',
            tracks: cloneTracks(state?.tracks),
            currentIndex: state?.currentIndex ?? -1,
            albumTitle: state?.albumTitle || '',
            albumUrl: state?.albumUrl || '',
            source: state?.source || 'local',
            currentTime: 0
          }]
        };
      };

      const saveTabStore = () => {
        try { localStorage.setItem(TABS_KEY, JSON.stringify(tabStore)); } catch {}
      };

      const snapshotActiveTab = () => {
        const cur = tabStore.tabs.find((t) => t.id === tabStore.activeId);
        if (!cur || !state) return;
        if (state.tracks?.length && !(Number.isInteger(state.currentIndex) && state.currentIndex >= 0 && state.currentIndex < state.tracks.length)) {
          state.currentIndex = 0;
        }
        cur.tracks = cloneTracks(state.tracks);
        cur.currentIndex = Number.isInteger(state.currentIndex) ? state.currentIndex : -1;
        cur.albumTitle = state.albumTitle || '';
        cur.albumUrl = state.albumUrl || '';
        cur.source = state.source || 'local';
        const activeUrl = cur.tracks[cur.currentIndex]?.streamUrl || '';
        if (activeUrl && currentLoadedUrl === activeUrl) {
          cur.currentTime = Number(audio.currentTime) || 0;
        }
        saveTabStore();
      };

      const switchToTab = (id) => {
        if (id === tabStore.activeId) return;
        snapshotActiveTab();
        const target = tabStore.tabs.find((t) => t.id === id);
        if (!target) return;
        tabStore.activeId = target.id;
        saveTabStore();

        const wasPlaying = Boolean(audio.src && !audio.paused);
        if (!state) state = { tracks: [], currentIndex: -1 };
        state.tracks = cloneTracks(target.tracks);
        state.currentIndex = (target.currentIndex >= 0 && target.currentIndex < state.tracks.length)
          ? target.currentIndex
          : (state.tracks.length ? 0 : -1);
        state.albumTitle = target.albumTitle || '';
        state.albumUrl = target.albumUrl || '';
        state.source = target.source || 'local';
        state.currentTime = target.currentTime || 0;

        if (!wasPlaying) {
          clearAbLoop(true);
          if (state.tracks.length && state.currentIndex >= 0) {
            lastResumedKey = '';
            loadTrack(state.currentIndex, false, target.currentTime || 0);
          } else {
            renderAll();
          }
        } else {
          // Keep current audio playing uninterrupted while viewing/editing another tab
          renderQueue();
        }
        saveState(true);
        renderTabs();
        showToast(`Switched to queue: ${target.name}`);
      };

      const renderTabs = () => {
        if (!tabsBar) return;
        const activeTab = tabStore.tabs.find((t) => t.id === tabStore.activeId);
        if (activeTab && state) {
          activeTab.tracks = cloneTracks(state.tracks);
          activeTab.currentIndex = state.currentIndex ?? -1;
        }
        tabsBar.innerHTML = '';

        tabStore.tabs.forEach((tab) => {
          const isActive = tab.id === tabStore.activeId;
          const el = document.createElement('div');
          el.className = 'q-tab' + (isActive ? ' active' : '');
          el.setAttribute('role', 'tab');
          el.setAttribute('aria-selected', String(isActive));
          el.title = 'Click to switch queue • Double-click to rename';

          const label = document.createElement('span');
          label.className = 'q-tab-name';
          label.textContent = tab.name;
          el.appendChild(label);

          const cnt = document.createElement('span');
          cnt.className = 'q-tab-count mono';
          cnt.textContent = String(isActive ? (state?.tracks?.length || 0) : (tab.tracks?.length || 0));
          el.appendChild(cnt);

          if (tabStore.tabs.length > 1) {
            const x = document.createElement('button');
            x.className = 'q-tab-close';
            x.type = 'button';
            x.title = `Close ${tab.name}`;
            x.textContent = '×';
            x.addEventListener('click', (e) => {
              e.stopPropagation();
              const idx = tabStore.tabs.findIndex((t) => t.id === tab.id);
              if (idx === -1 || tabStore.tabs.length <= 1) return;
              const wasActive = tab.id === tabStore.activeId;
              tabStore.tabs.splice(idx, 1);
              if (wasActive) {
                const next = tabStore.tabs[Math.max(0, idx - 1)];
                tabStore.activeId = '';
                switchToTab(next.id);
              } else {
                saveTabStore();
                renderTabs();
              }
            });
            el.appendChild(x);
          }

          el.addEventListener('click', () => switchToTab(tab.id));
          label.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.className = 'q-tab-rename';
            inp.value = tab.name;
            label.replaceWith(inp);
            inp.focus();
            inp.select();
            const commit = () => {
              const v = inp.value.trim();
              if (v) tab.name = v.slice(0, 24);
              saveTabStore();
              renderTabs();
            };
            inp.addEventListener('blur', commit);
            inp.addEventListener('keydown', (ke) => {
              if (ke.key === 'Enter') { ke.preventDefault(); inp.blur(); }
              else if (ke.key === 'Escape') { inp.value = tab.name; inp.blur(); }
            });
          });

          tabsBar.appendChild(el);
        });

        const addBtn = document.createElement('button');
        addBtn.className = 'q-tab-add';
        addBtn.type = 'button';
        addBtn.title = 'New queue tab';
        addBtn.textContent = '+';
        addBtn.addEventListener('click', () => {
          snapshotActiveTab();
          const num = tabStore.tabs.length + 1;
          const id = `tab_${Date.now()}`;
          tabStore.tabs.push({
            id,
            name: `Queue ${num}`,
            tracks: [],
            currentIndex: -1,
            albumTitle: '',
            albumUrl: '',
            source: 'local',
            currentTime: 0
          });
          saveTabStore();
          switchToTab(id);
        });
        tabsBar.appendChild(addBtn);
      };

      loadTabStore();
      renderTabs();

      // Keep active tab count & snapshot synced on queue changes
      const qStatsEl = $('q-stats');
      if (qStatsEl) {
        new MutationObserver(() => {
          if (state?.tracks?.length && !(Number.isInteger(state.currentIndex) && state.currentIndex >= 0 && state.currentIndex < state.tracks.length)) {
            state.currentIndex = 0;
          }
          const activeCnt = tabsBar?.querySelector('.q-tab.active .q-tab-count');
          if (activeCnt && state) activeCnt.textContent = String(state.tracks?.length || 0);
        }).observe(qStatsEl, { childList: true, characterData: true, subtree: true });
      }
      window.addEventListener('beforeunload', snapshotActiveTab);
    })();


    // =========================================================================
    // Batch 5: Theater Mode Controller
    // =========================================================================
    (function initTheaterMode() {
      const overlay = $('theater-overlay');
      const toggleBtn = $('theater-toggle-btn');
      if (!overlay || !toggleBtn) return;

      const bgEl = $('theater-bg');
      const mainEl = $('theater-main');
      const artImg = $('th-art');
      const artFallback = $('th-art-fallback');
      const titleEl = $('th-title');
      const artistEl = $('th-artist');
      const albumEl = $('th-album');
      const curEl = $('th-cur');
      const durEl = $('th-dur');
      const seekEl = $('th-seek');
      const playBtn = $('th-play');
      const lyricsBody = $('th-lyrics-body');
      const srcLyrics = $('lyrics-body');
      const vizCanvas = $('th-viz');
      const vizCtx = vizCanvas ? vizCanvas.getContext('2d') : null;

      let isOpen = false;
      let seeking = false;
      let rafId = 0;

      const fmtT = (sec) => {
        const s = Math.max(0, Math.floor(Number(sec) || 0));
        const m = Math.floor(s / 60);
        const r = s % 60;
        return `${m}:${String(r).padStart(2, '0')}`;
      };

      const syncMeta = () => {
        const t = state?.tracks?.[state.currentIndex];
        const title = t?.title || 'No track loaded';
        const artist = t?.artist || '';
        const album = t?.albumTitle || t?.album || state?.albumTitle || '';
        const art = t?.artUrl || t?.coverUrl || t?.art || '';

        if (titleEl) titleEl.textContent = title;
        if (artistEl) artistEl.textContent = artist;
        if (albumEl) albumEl.textContent = album;

        if (art) {
          if (artImg) { artImg.src = art; artImg.style.display = 'block'; }
          if (artFallback) artFallback.style.display = 'none';
          if (bgEl) bgEl.style.backgroundImage = `url("${art.replace(/"/g, '\"')}")`;
        } else {
          if (artImg) { artImg.removeAttribute('src'); artImg.style.display = 'none'; }
          if (artFallback) artFallback.style.display = 'flex';
          if (bgEl) bgEl.style.backgroundImage = 'none';
        }
        if (playBtn) playBtn.textContent = (!audio.paused && audio.src) ? '⏸' : '▶';
      };

      const syncTime = () => {
        const { cur, dur } = getPlaybackTiming();
        if (curEl) curEl.textContent = fmtT(cur);
        if (durEl) durEl.textContent = fmtT(dur);
        if (seekEl && !seeking) {
          seekEl.max = String(dur || 1);
          seekEl.value = String(Math.min(cur, dur || 1));
        }
      };
      window.__syncTheaterTime = () => { if (isOpen) syncTime(); };

      const syncLyrics = () => {
        if (!lyricsBody || !srcLyrics) return;
        lyricsBody.innerHTML = srcLyrics.innerHTML || '<div style="opacity:0.55;">No lyrics loaded for this track.</div>';
        const activeLine = lyricsBody.querySelector('.active, .lyric-line.active');
        if (activeLine) {
          activeLine.scrollIntoView({ block: 'center', behavior: lowSpecActive ? 'auto' : 'smooth' });
        }
      };

      const drawViz = () => {
        if (!isOpen || overlay.classList.contains('video-mode')) {
          rafId = 0;
          return;
        }
        if (!lowSpecActive) {
          rafId = requestAnimationFrame(drawViz);
        } else {
          rafId = 0;
        }
        if (!vizCtx || !vizCanvas) return;
        const w = vizCanvas.width;
        const h = vizCanvas.height;
        vizCtx.clearRect(0, 0, w, h);

        // Mirror main deck visualizer canvas if available; otherwise draw a subtle reactive pulse
        if (!lowSpecActive) {
          const srcViz = document.getElementById('viz') || document.getElementById('viz-canvas');
          if (srcViz && srcViz.width > 0 && srcViz.height > 0 && !audio.paused) {
            try {
              vizCtx.drawImage(srcViz, 0, 0, w, h);
              return;
            } catch {}
          }
        }
        const bars = 36;
        const gap = 3;
        const bw = (w - gap * (bars - 1)) / bars;
        const t = performance.now() * 0.004;
        const playing = !lowSpecActive && !audio.paused && Boolean(audio.src);
        vizCtx.fillStyle = activeAccentHex || '#1da0c3';
        for (let i = 0; i < bars; i++) {
          const amp = playing
            ? (0.22 + 0.58 * Math.abs(Math.sin(t + i * 0.37) * Math.cos(t * 0.63 + i * 0.19)))
            : 0.08;
          const bh = Math.max(3, Math.round(amp * (h - 6)));
          const x = i * (bw + gap);
          vizCtx.fillRect(x, h - bh, bw, bh);
        }
      };

      const openTheater = () => {
        isOpen = true;
        theaterModeOpen = true;
        overlay.hidden = false;
        toggleBtn.classList.add('active');
        syncVideoStageUi();
        syncMeta();
        syncTime();
        syncLyrics();
        cancelAnimationFrame(rafId);
        if (!overlay.classList.contains('video-mode')) {
          rafId = requestAnimationFrame(drawViz);
        }
      };

      const closeTheater = () => {
        isOpen = false;
        theaterModeOpen = false;
        overlay.hidden = true;
        toggleBtn.classList.remove('active');
        cancelAnimationFrame(rafId);
        syncVideoStageUi();
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      };

      toggleBtn.addEventListener('click', () => (isOpen ? closeTheater() : openTheater()));
      $('th-close-btn')?.addEventListener('click', closeTheater);
      $('th-cc-btn')?.addEventListener('click', () => {
        if (activeSubRawVtt) setSubtitleMode(!subtitlesEnabled);
      });
      $('th-pip-btn')?.addEventListener('click', () => toggleVideoPiP());
      $('th-lyrics-btn')?.addEventListener('click', () => {
        mainEl?.classList.toggle('no-lyrics');
      });
      $('th-fs-btn')?.addEventListener('click', () => {
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        else document.documentElement.requestFullscreen?.().catch(() => {});
      });

      $('th-prev')?.addEventListener('click', () => $('prev-btn')?.click());
      $('th-play')?.addEventListener('click', () => $('play-btn')?.click());
      $('th-next')?.addEventListener('click', () => $('next-btn')?.click());

      seekEl?.addEventListener('input', () => {
        seeking = true;
        if (curEl) curEl.textContent = fmtT(seekEl.value);
      });
      seekEl?.addEventListener('change', () => {
        const val = Number(seekEl.value) || 0;
        seekActiveDeck(val);
        seeking = false;
        saveState(true, false);
      });

      ['play', 'pause', 'loadedmetadata', 'durationchange', 'emptied'].forEach((ev) => {
        onActiveAudio(ev, () => {
          if (isOpen) {
            syncVideoStageUi();
            syncMeta();
            syncTime();
          }
        });
      });
      onActiveAudio('timeupdate', () => {
        if (isOpen) syncTime();
      });

      if (srcLyrics) {
        new MutationObserver(() => {
          if (isOpen) syncLyrics();
        }).observe(srcLyrics, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      }

      document.addEventListener('keydown', (e) => {
        const tag = (e.target && e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
        if (e.key === 'Escape' && isOpen) {
          e.preventDefault();
          closeTheater();
        } else if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 't') {
          e.preventDefault();
          isOpen ? closeTheater() : openTheater();
        } else if (isOpen && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          $('th-fs-btn')?.click();
        }
      });
    })();


    // =========================================================================
    // Queue Follow Current Track Toggle
    // =========================================================================
    (function initQueueFollow() {
      const btn = $('queue-follow-btn');
      const list = $('queue-list');
      if (!btn || !list) return;

      const FOLLOW_KEY = 'studio_deck_queue_follow_v1';
      let followEnabled = true;
      try {
        const saved = localStorage.getItem(FOLLOW_KEY);
        if (saved !== null) followEnabled = saved === '1';
      } catch {}

      let lastTrackKey = '';
      let scrollTimer = 0;

      const getActiveKey = () => {
        const idx = state?.currentIndex;
        const t = state?.tracks?.[idx];
        if (!t) return '';
        return `${idx}::${t.streamUrl || t.filePath || t.url || t.title || ''}`;
      };

      const syncBtn = () => {
        btn.classList.toggle('active', followEnabled);
        btn.setAttribute('aria-pressed', String(followEnabled));
        btn.textContent = followEnabled ? '◎ Follow' : 'Follow';
      };

      const scrollCurrentIntoView = (smooth = true, force = false) => {
        if (!followEnabled && !force) return;
        if (list.hidden) return;
        const row = list.querySelector('.q-row.current');
        if (!row) return;
        const listRect = list.getBoundingClientRect();
        if (listRect.height <= 0) return;
        const rowRect = row.getBoundingClientRect();
        const isAlreadyVisible =
          rowRect.top >= listRect.top + 8 &&
          rowRect.bottom <= listRect.bottom - 8;
        if (isAlreadyVisible && !force) return;

        const offsetTop = (rowRect.top - listRect.top) + list.scrollTop;
        const targetTop = Math.max(0, offsetTop - (list.clientHeight / 2) + (row.offsetHeight / 2));
        list.scrollTo({ top: targetTop, behavior: smooth ? 'smooth' : 'auto' });
      };

      const checkAndFollow = (smooth = true) => {
        if (!followEnabled) return;
        const filterEl = $('q-filter');
        if (filterEl && document.activeElement === filterEl && filterEl.value.trim()) return;
        const key = getActiveKey();
        if (!key || key === lastTrackKey) return;
        lastTrackKey = key;
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          requestAnimationFrame(() => scrollCurrentIntoView(smooth, false));
        }, 30);
      };

      btn.addEventListener('click', () => {
        followEnabled = !followEnabled;
        try { localStorage.setItem(FOLLOW_KEY, followEnabled ? '1' : '0'); } catch {}
        syncBtn();
        if (followEnabled) {
          lastTrackKey = getActiveKey();
          scrollCurrentIntoView(true, true);
          showToast('Queue Follow: ON');
        } else {
          showToast('Queue Follow: OFF');
        }
      });

      new MutationObserver(() => checkAndFollow(true)).observe(list, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class']
      });

      ['loadedmetadata', 'play'].forEach((ev) => {
        onActiveAudio(ev, () => checkAndFollow(true));
      });

      syncBtn();
      setTimeout(() => {
        if (followEnabled) {
          lastTrackKey = getActiveKey();
          scrollCurrentIntoView(false, true);
        }
      }, 250);
    })();

    $('wsz-skin-btn')?.addEventListener('click', () => handleImportWsz(''));
    $('wsz-skin-btn')?.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!deckPrefs.wszSkin) return;
      deckPrefs.wszSkin = null;
      bridge.saveDeckPrefs({ wszSkin: null });
      applyWszSkin(null);
      showToast('Reset to default Studio Deck theme');
    });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        $('lyrics-toggle-btn')?.click();
      }
    });


    const onPmToggle = async () => {
      projectmStatus = await bridge.toggleProjectM();
      renderProjectMStatus();
    };
    $('pm-toggle-btn').addEventListener('click', onPmToggle);
    $('shade-pm').addEventListener('click', onPmToggle);
    $('pop-pm-toggle').addEventListener('click', onPmToggle);
    $('empty-pm-btn').addEventListener('click', onPmToggle);

    $('pop-pm-pick').addEventListener('click', async () => {
      projectmStatus = await bridge.pickProjectMBinary();
      renderProjectMStatus();
    });
    $('pop-pm-presets').addEventListener('click', () => bridge.openPresetFolder());
    $('pop-qpwgraph').addEventListener('click', () => bridge.openQpwgraph());

    const runPmInstall = async (mode, label) => {
      showToast(`Starting projectM ${label}…`, 3200);
      const res = await bridge.installProjectM(mode);
      if (res?.status) {
        projectmStatus = res.status;
        renderProjectMStatus();
      }
      if (res?.ok && mode !== 'build4') {
        showToast(`projectM installed (${label}) — ready to launch!`, 3500);
      } else if (res?.ok && mode === 'build4') {
        showToast('Opened terminal to build libprojectM 4.x + presets', 3500);
      } else if (res && !res.canceled) {
        showToast(`Install failed: ${res.reason || 'Error'}`, 4000);
      }
    };
    $('pop-pm-build4').addEventListener('click', () => runPmInstall('build4', '4.x build'));
    $('pop-pm-rpm').addEventListener('click', () => runPmInstall('rpm', 'RPM'));
    $('pop-pm-flatpak').addEventListener('click', () => runPmInstall('flatpak', 'Flatpak'));

    // Visualizer popover chips & options
    document.querySelectorAll('#viz-mode-chips .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        deckPrefs.vizMode = chip.dataset.viz;
        bridge.saveDeckPrefs({ vizMode: deckPrefs.vizMode });
        renderPanelsAndChrome();
        kickVisualizer();
      });
    });

    $('opt-peak-hold').addEventListener('change', (e) => {
      deckPrefs.peakHold = Boolean(e.target.checked);
      bridge.saveDeckPrefs({ peakHold: deckPrefs.peakHold });
    });
    $('opt-adaptive-accent').addEventListener('change', (e) => {
      deckPrefs.adaptiveAccent = Boolean(e.target.checked);
      bridge.saveDeckPrefs({ adaptiveAccent: deckPrefs.adaptiveAccent });
      applyAccentColor();
    });

    const bindSettingCheck = (id, key) => {
      $(id).addEventListener('change', async (e) => {
        desktopSettings = await bridge.updateSettings({ [key]: Boolean(e.target.checked) });
      });
    };
    bindSettingCheck('opt-open-on-start', 'openDeckOnStart');
    $('opt-browser-start').addEventListener('change', async (e) => {
      desktopSettings = await bridge.updateSettings({ browserStartMode: e.target.value });
      const labels = { minimized: 'minimized', open: 'open', hidden: 'hidden in tray' };
      showToast(`Browser on launch: ${labels[e.target.value] || e.target.value}`);
    });
    bindSettingCheck('opt-prevent-suspend', 'preventSuspend');
    bindSettingCheck('opt-notify', 'notifyOnTrackChange');
    bindSettingCheck('opt-shortcuts', 'globalShortcutsEnabled');

    $('pop-dock-browser').addEventListener('click', () => {
      closeAllPopovers();
      const handoff = state ? {
        ...state,
        ownerTabId: DECK_OWNER_ID,
        handingOff: true,
        currentTime: audio.src ? audio.currentTime : state.currentTime,
        isPlaying: isAudioPlaying(),
        updatedAt: Date.now()
      } : null;
      if (isAudioPlaying()) audio.pause();
      deckOwnsPlayback = false;
      bridge.dockToBrowser(handoff);
    });
    $('pop-check-updates').addEventListener('click', () => {
      closeAllPopovers();
      bridge.checkUpdates();
    });

    // EQ controls
    $('eq-enabled-btn').addEventListener('click', () => {
      eqState.enabled = !eqState.enabled;
      applyEqNodes();
      syncEqUI();
      saveEqState();
    });
    $('eq-limiter-btn').addEventListener('click', () => {
      eqState.limiter = !eqState.limiter;
      applyEqNodes();
      syncEqUI();
      saveEqState();
    });
    $('eq-preset-select').addEventListener('change', (e) => {
      const name = e.target.value;
      const p = BUILTIN_EQ_PRESETS[name] || eqState.customPresets?.[name];
      if (!p) return;
      eqState.preset = name;
      eqState.preamp = Number(p.preamp || 0);
      eqState.bands = [...p.bands];
      eqState.enabled = true;
      applyEqNodes();
      syncEqUI();
      saveEqState();
    });
    $('eq-flat-btn').addEventListener('click', () => {
      eqState.preset = 'Flat';
      eqState.preamp = 0;
      eqState.bands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      eqState.tilt = 0;
      eqState.scale = 100;
      applyEqNodes();
      syncEqUI();
      saveEqState();
    });
    $('eq-save-preset-btn').addEventListener('click', () => {
      $('preset-modal').hidden = false;
      $('preset-name-input').value = '';
      $('preset-name-input').focus();
    });
    $('eq-del-preset-btn').addEventListener('click', () => {
      const name = eqState.preset;
      if (eqState.customPresets?.[name]) {
        delete eqState.customPresets[name];
        eqState.preset = 'Custom';
        syncEqUI();
        saveEqState();
        showToast(`Deleted preset "${name}"`);
      }
    });
    $('preset-cancel-btn').addEventListener('click', () => { $('preset-modal').hidden = true; });
    const confirmSavePreset = () => {
      const name = $('preset-name-input').value.trim();
      if (!name) return;
      eqState.customPresets = eqState.customPresets || {};
      eqState.customPresets[name] = { preamp: eqState.preamp, bands: [...eqState.bands] };
      eqState.preset = name;
      $('preset-modal').hidden = true;
      syncEqUI();
      saveEqState();
      showToast(`Saved preset "${name}"`);
    };
    $('preset-confirm-btn').addEventListener('click', confirmSavePreset);
    $('preset-name-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') confirmSavePreset();
      else if (e.key === 'Escape') $('preset-modal').hidden = true;
    });

    // Queue toolbar & actions
    $('q-filter').addEventListener('input', (e) => {
      filterQuery = e.target.value;
      renderQueue();
    });
    $('jump-btn').addEventListener('click', openJumpModal);

    const queueAndPlayIncomingMedia = (added, opts = {}) => {
      if (!Array.isArray(added) || !added.length) return;
      const hasVideo = added.some(isTrackVideoCandidate);
      const forcePlay = Boolean(opts.forcePlay);
      const wasEmpty = !state || !state.tracks?.length;
      if (wasEmpty) {
        appendTracks(added, true);
        if (hasVideo) openVideoStageIfNeeded();
        return;
      }
      const shouldPlayNow = forcePlay || (hasVideo && !queueLocked) || (!isAudioPlaying() && !queueLocked);
      if (shouldPlayNow) {
        const startIdx = state.tracks.length;
        appendTracks(added, false);
        const vidOffset = added.findIndex(isTrackVideoCandidate);
        const targetIdx = startIdx + (vidOffset >= 0 ? vidOffset : 0);
        const resumeAt = Math.max(0, Number(opts.startSec) || Number(added[vidOffset >= 0 ? vidOffset : 0]?.resumeAtSec) || 0);
        if (hasVideo) openVideoStageIfNeeded();
        loadTrack(targetIdx, true, resumeAt);
        return;
      }
      if (queueLocked && hasVideo) {
        const insertAt = Math.min(state.tracks.length, Math.max(0, (state.currentIndex ?? -1) + 1));
        const base = state.tracks.reduce((m, t) => Math.max(m, (t.originalIndex ?? 0) + 1), state.tracks.length);
        state.tracks.splice(insertAt, 0, ...stampOriginalIndices(added, base));
        saveState(true, false);
        renderAll();
        showToast(`🔒 Queue locked — inserted ${added.length} item${added.length === 1 ? '' : 's'} as Play Next`);
        return;
      }
      appendTracks(added, true);
    };

    const pickLocal = async () => {
      const added = await bridge.pickAudioFiles();
      if (added?.length) queueAndPlayIncomingMedia(added);
    };
    const pickFolder = async () => {
      const added = await bridge.pickAudioFolder();
      if (added?.length) queueAndPlayIncomingMedia(added);
      else showToast('No supported audio or video files found in folder');
    };

    // Web Video & YouTube Studio Controller (URL resolver, playlists, YouTube search, quality, yt-dlp installer)
    let ytDlpInstalled = false;
    let ytDlpBusy = false;

    const refreshYtDlpBadge = async () => {
      const btn = $('video-ytdlp-btn');
      if (!btn || !bridge?.webVideo?.getStatus) return;
      try {
        const st = await bridge.webVideo.getStatus();
        ytDlpInstalled = Boolean(st?.installed);
        btn.classList.toggle('ready', ytDlpInstalled);
        btn.classList.toggle('missing', !ytDlpInstalled);
        btn.textContent = ytDlpInstalled ? 'yt-dlp ✓' : 'Install yt-dlp';
        btn.title = ytDlpInstalled
          ? `yt-dlp ready (v${st.version || 'installed'}${st.managed ? ', managed' : ', system'}) — Click to update`
          : 'yt-dlp not found — Click for one-click install (enables YouTube, playlists & 1,000+ sites)';
      } catch {
        btn.textContent = 'yt-dlp';
      }
    };

    const installYtDlpFromToolbar = async () => {
      if (ytDlpBusy || !bridge?.webVideo?.installYtDlp) return;
      const btn = $('video-ytdlp-btn');
      ytDlpBusy = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Installing…'; }
      showToast('Downloading official yt-dlp binary…', 3500);
      try {
        const res = await bridge.webVideo.installYtDlp();
        if (res?.ok) {
          showToast(`yt-dlp installed (v${res.version || 'latest'}) — ready for YouTube & web video!`, 3500);
        } else {
          showToast(`yt-dlp install failed: ${res?.error || 'Error'}`, 4500);
        }
      } finally {
        ytDlpBusy = false;
        if (btn) btn.disabled = false;
        await refreshYtDlpBadge();
      }
    };

    bridge?.webVideo?.onInstallProgress?.((info) => {
      const btn = $('video-ytdlp-btn');
      if (btn && ytDlpBusy && info?.stage === 'downloading') {
        btn.textContent = info.percent ? `yt-dlp ${info.percent}%` : 'Installing…';
      }
    });
    window.addEventListener('omnideck:ytdlp-updated', () => refreshYtDlpBadge());

    const focusDedicatedVideoWorkspace = () => {
      if (window.OmniDeckPanels?.activateWorkspace) {
        if (!window.OmniDeckPanels.activateWorkspace('video')) {
          openVideoStageIfNeeded();
        }
      } else {
        openVideoStageIfNeeded();
      }
    };

    const openWebUrlInDeck = async (rawUrl, opts = {}) => {
      const url = String(rawUrl || '').trim();
      if (!url || !bridge?.webVideo?.resolveUrl) return false;
      const audioOnly = Boolean(opts.audioOnly) || (deckPrefs.webVideoQuality === 'audio' && !opts.forceVideo);
      const quality = audioOnly ? 'audio' : (opts.quality || deckPrefs.webVideoQuality || 'auto');
      if (opts.switchToVideoTab !== false) {
        focusDedicatedVideoWorkspace();
      }
      const inp = $('video-web-input');
      if (inp && document.activeElement !== inp) inp.value = url;
      showToast(audioOnly ? 'Resolving web audio stream…' : 'Resolving web video stream…', 3200);
      const res = await bridge.webVideo.resolveUrl({
        url,
        quality,
        audioOnly,
        singleOnly: Boolean(opts.singleOnly),
        lowSpec: lowSpecActive
      });
      if (!res?.ok) {
        if (res?.needsYtDlp) {
          showToast('yt-dlp not installed — click "Install yt-dlp" in the Video Stage toolbar', 4500);
          refreshYtDlpBadge();
        } else {
          showToast(`Web video failed: ${res?.error || 'Could not resolve URL'}`, 4500);
        }
        return false;
      }
      const tracks = Array.isArray(res.tracks) ? res.tracks : [];
      if (!tracks.length) {
        showToast('No playable video or audio found at that URL');
        return false;
      }
      if (opts.queueOnly) {
        appendTracks(tracks, false);
      } else {
        queueAndPlayIncomingMedia(tracks, { forcePlay: true, startSec: Number(opts.startSec) || 0 });
      }
      if (res.isPlaylist) {
        showToast(`Loaded playlist "${res.playlistTitle || 'Web Playlist'}" (${tracks.length} items)`);
      } else {
        showToast(`${opts.queueOnly ? 'Queued' : (audioOnly ? 'Streaming audio' : 'Streaming video')}: ${tracks[0].title}`);
      }
      return true;
    };

    const runYouTubeSearch = async (rawQuery) => {
      const q = String(rawQuery || '').trim();
      if (!q || !bridge?.webVideo?.search) return;
      const drawer = $('video-search-drawer');
      const statusEl = $('video-search-status');
      const listEl = $('video-search-results');
      if (drawer) drawer.hidden = false;
      if (statusEl) statusEl.textContent = `Searching YouTube for "${q}"…`;
      if (listEl) listEl.innerHTML = '<div style="padding:10px;opacity:0.7;font-size:11px;">Searching…</div>';

      const res = await bridge.webVideo.search({ query: q, limit: 12 });
      if (!res?.ok) {
        if (statusEl) statusEl.textContent = res?.needsYtDlp ? 'yt-dlp required for Search' : 'Search error';
        if (listEl) {
          listEl.innerHTML = `<div style="padding:8px;font-size:11px;color:#fbbf24;">${escapeHtml(res?.error || 'YouTube search failed.')}</div>`;
        }
        if (res?.needsYtDlp) refreshYtDlpBadge();
        return;
      }
      const items = Array.isArray(res.items) ? res.items : [];
      if (statusEl) statusEl.textContent = `YouTube Search: ${items.length} result${items.length === 1 ? '' : 's'} for "${q}"`;
      if (!listEl) return;
      if (!items.length) {
        listEl.innerHTML = '<div style="padding:8px;opacity:0.7;font-size:11px;">No videos found.</div>';
        return;
      }
      listEl.innerHTML = items.map((item, idx) => `
        <div class="vsearch-row" data-vs-idx="${idx}">
          <img class="vsearch-thumb" src="${escapeHtml(item.thumbnail || '')}" alt="" loading="lazy" />
          <div class="vsearch-meta">
            <div class="vsearch-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
            <div class="vsearch-sub">${escapeHtml(item.artist || 'YouTube')}${item.duration ? ` · ${formatTime(item.duration)}` : ''}</div>
          </div>
          <div class="vsearch-acts">
            <button class="mini-pill active" data-vs-act="play" type="button" title="Play video through full EQ &amp; DSP">▶</button>
            <button class="mini-pill" data-vs-act="audio" type="button" title="Stream audio-only (Opus)">♪</button>
            <button class="mini-pill" data-vs-act="queue" type="button" title="Add to Queue">+</button>
          </div>
        </div>
      `).join('');
      listEl.querySelectorAll('.vsearch-row').forEach((row) => {
        const idx = Number(row.dataset.vsIdx);
        const item = items[idx];
        if (!item) return;
        row.querySelector('[data-vs-act="play"]')?.addEventListener('click', () => {
          if (drawer) drawer.hidden = true;
          openWebUrlInDeck(item.webpageUrl, { forceVideo: true, singleOnly: true });
        });
        row.querySelector('[data-vs-act="audio"]')?.addEventListener('click', () => {
          if (drawer) drawer.hidden = true;
          openWebUrlInDeck(item.webpageUrl, { audioOnly: true, singleOnly: true, switchToVideoTab: false });
        });
        row.querySelector('[data-vs-act="queue"]')?.addEventListener('click', () => {
          openWebUrlInDeck(item.webpageUrl, { queueOnly: true, singleOnly: true, switchToVideoTab: false });
        });
      });
    };

    const submitWebBarInput = (opts = {}) => {
      const val = String($('video-web-input')?.value || '').trim();
      if (!val) {
        $('video-web-input')?.focus();
        return;
      }
      const looksLikeUrl = /^https?:\/\//i.test(val) || (/^[a-z0-9-]+(\.[a-z0-9-]+)+\//i.test(val) && !/\s/.test(val));
      if (opts.forceSearch || !looksLikeUrl) {
        runYouTubeSearch(val);
      } else {
        const fullUrl = /^https?:\/\//i.test(val) ? val : `https://${val}`;
        openWebUrlInDeck(fullUrl, { audioOnly: Boolean(opts.audioOnly), switchToVideoTab: true });
      }
    };

    $('video-ytdlp-btn')?.addEventListener('click', installYtDlpFromToolbar);
    $('video-web-play-btn')?.addEventListener('click', () => submitWebBarInput({}));
    $('video-web-audio-btn')?.addEventListener('click', () => submitWebBarInput({ audioOnly: true }));
    $('video-web-search-btn')?.addEventListener('click', () => submitWebBarInput({ forceSearch: true }));
    $('video-web-browse-btn')?.addEventListener('click', () => {
      window.OmniDeckPanels?.activateWorkspace?.('bandcamp');
    });
    $('video-search-close-btn')?.addEventListener('click', () => {
      const d = $('video-search-drawer');
      if (d) d.hidden = true;
    });
    $('video-web-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitWebBarInput({});
      } else if (e.key === 'Escape') {
        const d = $('video-search-drawer');
        if (d) d.hidden = true;
        e.currentTarget.blur();
      }
    });

    $('video-quality-select')?.addEventListener('change', (e) => {
      const nextQ = String(e.target.value || 'auto');
      deckPrefs.webVideoQuality = nextQ;
      bridge.saveDeckPrefs({ webVideoQuality: nextQ });
      const curTrack = state?.tracks?.[state.currentIndex];
      if (isWebVideoTrack(curTrack)) {
        const pos = getPlaybackTiming().cur || 0;
        const wasPlaying = !audio.paused;
        curTrack.webQuality = nextQ;
        curTrack.isVideo = nextQ !== 'audio';
        curTrack.mediaType = nextQ === 'audio' ? 'audio' : 'video';
        curTrack.format = nextQ === 'audio' ? 'OPUS' : 'WEB';
        curTrack.streamUrl = buildWebStreamUrl(curTrack, { quality: nextQ, startSec: pos });
        loadTrack(state.currentIndex, wasPlaying, pos, true);
        showToast(`Switched web stream quality to ${nextQ.toUpperCase()}`);
      } else {
        showToast(`Default web video quality: ${nextQ.toUpperCase()}`);
      }
    });

    window.addEventListener('omnideck:send-web-url', (ev) => {
      const detail = ev?.detail || {};
      if (!detail.url) return;
      openWebUrlInDeck(detail.url, {
        audioOnly: Boolean(detail.audioOnly),
        queueOnly: Boolean(detail.queueOnly),
        startSec: Number(detail.startSec) || 0,
        switchToVideoTab: detail.switchToVideoTab !== false
      });
    });

    window.addEventListener('omnideck:search-youtube', (ev) => {
      const q = String(ev?.detail?.query || '').trim();
      if (!q) return;
      focusDedicatedVideoWorkspace();
      const inp = $('video-web-input');
      if (inp) inp.value = q;
      runYouTubeSearch(q);
    });

    window.OmniDeckQueue = {
      list: () => (state?.tracks || []).map((t, idx) => ({
        index: idx,
        title: t?.title || 'Untitled',
        artist: t?.artist || '',
        album: t?.albumTitle || t?.album || '',
        duration: Number(t?.duration) || 0,
        isVideo: isTrackVideoCandidate(t),
        isCurrent: idx === state?.currentIndex
      })),
      jumpTo: (idx) => {
        if (!state?.tracks?.length) return false;
        const i = Number(idx);
        if (!Number.isInteger(i) || i < 0 || i >= state.tracks.length) return false;
        loadTrack(i, true, 0);
        return true;
      }
    };

    bridge?.webVideo?.onAutoSend?.((payload) => {
      if (!payload?.url) return;
      openWebUrlInDeck(payload.url, {
        audioOnly: Boolean(payload.audioOnly),
        switchToVideoTab: payload.switchToVideoTab !== false,
        singleOnly: true
      });
    });

    refreshYtDlpBadge();
    refreshSavedStreamUrls();
    bridge?.library?.onUpdated?.((snap) => {
      if (Array.isArray(snap?.savedStreams)) {
        savedStreamUrls.clear();
        for (const s of snap.savedStreams) {
          if (s?.url) savedStreamUrls.add(String(s.url));
        }
        syncVideoSaveBtn(state?.tracks?.[state.currentIndex] || null);
      }
    });

    $('queue-lock-btn')?.addEventListener('click', () => {
      queueLocked = !queueLocked;
      localStorage.setItem(QUEUE_LOCK_KEY, queueLocked ? '1' : '0');
      syncQueueGuardUi();
      showToast(queueLocked ? '🔒 Queue locked (Play actions will Play Next)' : '🔓 Queue unlocked');
    });
    $('queue-undo-btn')?.addEventListener('click', undoQueueClobber);
    $('autodj-btn')?.addEventListener('click', () => {
      const idx = AUTODJ_MODES.indexOf(autoDjMode);
      autoDjMode = AUTODJ_MODES[(idx + 1) % AUTODJ_MODES.length];
      localStorage.setItem(AUTODJ_MODE_KEY, autoDjMode);
      syncQueueGuardUi();
      emitAutoDjUpdated();
      showToast(`Local Auto-DJ: ${AUTODJ_LABELS[autoDjMode] || autoDjMode}`);
    });
    $('autodj-btn')?.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (autoDjMode === 'off') {
        autoDjMode = 'smart';
        localStorage.setItem(AUTODJ_MODE_KEY, autoDjMode);
        syncQueueGuardUi();
        emitAutoDjUpdated();
      }
      triggerLocalAutoDj({ autoPlay: false, count: 3 });
    });
    syncQueueGuardUi();
    $('add-files-btn').addEventListener('click', pickLocal);
    $('add-folder-btn').addEventListener('click', pickFolder);
    $('add-web-url-btn')?.addEventListener('click', () => {
      focusDedicatedVideoWorkspace();
      setTimeout(() => { $('video-web-input')?.focus(); $('video-web-input')?.select?.(); }, 80);
    });
    $('empty-files-btn').addEventListener('click', pickLocal);
    $('empty-folder-btn').addEventListener('click', pickFolder);
    $('empty-browse-btn').addEventListener('click', () => bridge.showBrowser());

    $('add-menu-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = $('add-popover');
      if (!pop) return;
      const wasHidden = pop.hidden;
      document.querySelectorAll('.popover').forEach((p) => { p.hidden = true; });
      if (wasHidden) {
        const r = e.currentTarget.getBoundingClientRect();
        pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 190, r.left))}px`;
        pop.style.top = `${r.bottom + 6}px`;
        pop.hidden = false;
      }
    });
    $('add-popover')?.addEventListener('click', () => {
      const pop = $('add-popover');
      if (pop) pop.hidden = true;
    });
    $('m3u-menu-btn').addEventListener('click', () => togglePopover('m3u-popover', $('m3u-menu-btn')));
    $('m3u-import-btn').addEventListener('click', async () => {
      closeAllPopovers();
      const tracks = await bridge.importM3u();
      if (tracks?.length) appendTracks(tracks, true);
    });
    $('m3u-export-btn').addEventListener('click', async () => {
      closeAllPopovers();
      if (!state?.tracks?.length) { showToast('Queue is empty'); return; }
      const name = state.tracks[0]?.albumTitle || 'bandcamp-queue';
      const res = await bridge.exportM3u(state.tracks, name);
      if (res?.ok) showToast('Exported M3U8 playlist');
    });

    $('mixes-menu-btn').addEventListener('click', () => {
      renderMixesList();
      togglePopover('mixes-popover', $('mixes-menu-btn'));
    });
    $('mix-save-btn').addEventListener('click', () => {
      if (!state?.tracks?.length) { showToast('Queue is empty'); return; }
      const fallback = state.tracks[0]?.artist
        ? `${state.tracks[0].artist} (${state.tracks.length})`
        : `Mix ${new Date().toLocaleDateString()}`;
      const name = $('mix-name-input').value.trim() || fallback;
      savedMixes[name] = {
        name,
        savedAt: Date.now(),
        tracks: state.tracks.map((t, i) => ({ ...t, originalIndex: i }))
      };
      bridge.setStore(MIXES_KEY, savedMixes);
      $('mix-name-input').value = '';
      renderMixesList();
      showToast(`Saved mix "${name}"`);
    });

    $('clear-menu-btn').addEventListener('click', () => togglePopover('clear-popover', $('clear-menu-btn')));
    $('clear-upcoming-btn').addEventListener('click', () => { closeAllPopovers(); clearUpcoming(); });
    $('clear-all-btn').addEventListener('click', () => { closeAllPopovers(); clearQueue(); showToast('Queue cleared'); });

    // Jump modal events
    $('jump-input').addEventListener('input', () => {
      jumpSelectedIdx = 0;
      renderJumpResults();
    });
    $('jump-input').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        jumpSelectedIdx = Math.min(jumpMatches.length - 1, jumpSelectedIdx + 1);
        renderJumpResults();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        jumpSelectedIdx = Math.max(0, jumpSelectedIdx - 1);
        renderJumpResults();
      } else if (e.key === 'Enter' && jumpMatches[jumpSelectedIdx]) {
        e.preventDefault();
        executeJumpSelection(jumpMatches[jumpSelectedIdx].idx, e.shiftKey);
      } else if (e.key === 'Escape') {
        closeJumpModal();
      }
    });
    $('jump-modal').addEventListener('click', (e) => {
      if (e.target === $('jump-modal')) closeJumpModal();
    });
    $('preset-modal').addEventListener('click', (e) => {
      if (e.target === $('preset-modal')) $('preset-modal').hidden = true;
    });

    // Dismiss popovers on outside click
    document.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.popover, #tb-viz-btn, #viz-box, #m3u-menu-btn, #mixes-menu-btn, #clear-menu-btn')) return;
      closeAllPopovers();
    });

    // Global drag & drop for local audio/video files, subtitles, folders, .m3u8, .wsz, .eqf
    const isExternalFileDrag = (e) => {
      const types = Array.from(e.dataTransfer?.types || []);
      return types.includes('Files') || types.includes('text/uri-list') || types.includes('application/x-moz-file');
    };
    const parseFileUriToPath = (rawUri) => {
      const s = String(rawUri || '').trim();
      if (!s || s.startsWith('#') || !/^file:\/\//i.test(s)) return '';
      try {
        const u = new URL(s);
        let p = decodeURIComponent(u.pathname || '');
        if (/^\/[A-Za-z]:\//.test(p)) p = p.slice(1);
        if (u.hostname && u.hostname !== 'localhost') {
          p = `//${u.hostname}${p}`;
        }
        return p;
      } catch {
        return '';
      }
    };
    const extractDroppedPaths = (dt) => {
      if (!dt) return [];
      const out = [];
      const seen = new Set();
      const pushPath = (p) => {
        const clean = String(p || '').trim();
        if (!clean || seen.has(clean)) return;
        seen.add(clean);
        out.push(clean);
      };
      for (const f of Array.from(dt.files || [])) {
        pushPath(bridge.getPathForFile(f) || f?.path || '');
      }
      for (const mime of ['text/uri-list', 'text/plain']) {
        let raw = '';
        try { raw = dt.getData(mime) || ''; } catch {}
        if (!raw) continue;
        for (const line of raw.split(/\r?\n/)) {
          const parsed = parseFileUriToPath(line);
          if (parsed) pushPath(parsed);
        }
      }
      return out;
    };

    window.addEventListener('dragenter', (e) => {
      if (draggedIndex !== null) return;
      if (!isExternalFileDrag(e)) return;
      dragEnterDepth++;
      $('drop-overlay').hidden = false;
    });
    window.addEventListener('dragover', (e) => {
      if (draggedIndex !== null) return;
      if (!isExternalFileDrag(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    window.addEventListener('dragleave', (e) => {
      if (draggedIndex !== null) return;
      if (e.relatedTarget === null) {
        dragEnterDepth = 0;
      } else {
        dragEnterDepth = Math.max(0, dragEnterDepth - 1);
      }
      if (dragEnterDepth === 0) $('drop-overlay').hidden = true;
    });
    window.addEventListener('drop', async (e) => {
      if (draggedIndex !== null) return;
      dragEnterDepth = 0;
      $('drop-overlay').hidden = true;
      const hasFiles = Boolean(e.dataTransfer?.files?.length) || isExternalFileDrag(e);
      if (!hasFiles) return;
      e.preventDefault();
      const paths = extractDroppedPaths(e.dataTransfer);
      if (!paths.length) {
        let webLink = '';
        for (const mime of ['text/uri-list', 'text/plain']) {
          let raw = '';
          try { raw = e.dataTransfer?.getData?.(mime) || ''; } catch {}
          const line = raw.split(/\r?\n/).map((l) => l.trim()).find((l) => /^https?:\/\//i.test(l));
          if (line) { webLink = line; break; }
        }
        if (webLink) {
          openWebUrlInDeck(webLink, { switchToVideoTab: true });
          return;
        }
        showToast('Could not read dropped file path — try + Add Media Files…');
        return;
      }
      const wszPaths = paths.filter((p) => /\.wsz$/i.test(p));
      const eqfPaths = paths.filter((p) => /\.eqf$/i.test(p));
      const subPaths = paths.filter((p) => /\.(srt|vtt)$/i.test(p));
      const mediaPaths = paths.filter((p) => !/\.(wsz|eqf|srt|vtt)$/i.test(p));
      if (wszPaths.length) await handleImportWsz(wszPaths[0]);
      for (const ep of eqfPaths) await handleImportEqf(ep);
      if (!mediaPaths.length) {
        if (subPaths.length) await loadExternalSubtitleFromPath(subPaths[0]);
        return;
      }
      if (e.target?.closest?.('#library-panel') && bridge.library?.addDroppedPaths) {
        showToast('Indexing dropped folder(s) into Media Library…');
        const res = await bridge.library.addDroppedPaths(mediaPaths);
        if (res?.ok) {
          showToast(`Media Library: ${res.totalTracks} track(s) indexed${res.addedDirs?.length ? ` (+${res.addedDirs.length} folder${res.addedDirs.length > 1 ? 's' : ''})` : ''}`);
        } else {
          showToast('No supported media folders or files found for Media Library');
        }
        return;
      }
      const tracks = await bridge.registerDroppedPaths(mediaPaths);
      if (tracks?.length) {
        const droppedOnVideo = Boolean(e.target?.closest?.('#video-panel, #theater-overlay'));
        queueAndPlayIncomingMedia(tracks, { forcePlay: droppedOnVideo });
        if (subPaths.length) {
          setTimeout(() => { loadExternalSubtitleFromPath(subPaths[0]); }, 150);
        }
      } else {
        showToast('No supported audio or video files found');
      }
    });

    // Keyboard shortcuts (when Studio Deck window is focused)
    document.addEventListener('keydown', (e) => {
      const tag = e.target?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        if (!$('jump-modal').hidden) { closeJumpModal(); return; }
        if (!$('preset-modal').hidden) { $('preset-modal').hidden = true; return; }
        closeAllPopovers();
        if (typing && e.target === $('q-filter') && filterQuery) {
          filterQuery = '';
          e.target.value = '';
          e.target.blur();
          renderQueue();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openJumpModal();
        return;
      }

      const isMacAltChar = e.key === 'Dead' || (e.key && e.key.length === 1 && e.key.charCodeAt(0) > 127);
      if (!typing && e.altKey && !e.ctrlKey && !e.metaKey && (e.key.toLowerCase() === 'v' || (isMacAltChar && e.code === 'KeyV'))) {
        e.preventDefault();
        onPmToggle();
        return;
      }

      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (e.code === 'Space') { e.preventDefault(); togglePlayPause(); }
      else if (k === 'j') { e.preventDefault(); openJumpModal(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); seekBy(e.shiftKey ? -15 : -5); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); seekBy(e.shiftKey ? 15 : 5); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setVolume((prefs.volume ?? 0.85) + 0.05); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setVolume((prefs.volume ?? 0.85) - 0.05); }
      else if (e.key === '[' || k === 'p') playPreviousTrack();
      else if (e.key === ']' || k === 'n') playNextTrack();
      else if (k === 'm') toggleMute();
      else if (k === 's') toggleShuffle();
      else if (k === 'r') cycleRepeat();
      else if (k === 'e') {
        deckPrefs.eqOpen = !deckPrefs.eqOpen;
        bridge.saveDeckPrefs({ eqOpen: deckPrefs.eqOpen });
        renderPanelsAndChrome();
      } else if (k === 'l') {
        deckPrefs.queueOpen = !deckPrefs.queueOpen;
        bridge.saveDeckPrefs({ queueOpen: deckPrefs.queueOpen });
        renderPanelsAndChrome();
      } else if (k === 'v') {
        cycleVizMode();
      }
    });

    window.addEventListener('resize', () => {
      if (deckPrefs.eqOpen) drawEqCurve();
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) kickVisualizer();
    });
  }

  // ---------------------------------------------------------------------------
  // IPC Listeners (Sync with BCH_Player.js, Tray, Global Shortcuts & projectM)
  // ---------------------------------------------------------------------------
  function wireIpcListeners() {
    bridge.onStoreChanged(({ key, newValue, originSenderId }) => {
      if (originSenderId === mySenderId) return;

      if (key === MIXES_KEY) {
        savedMixes = (newValue && typeof newValue === 'object') ? newValue : {};
        if (!$('mixes-popover').hidden) renderMixesList();
        return;
      }

      if (key === PREFS_KEY && newValue && typeof newValue === 'object') {
        prefs = Object.assign(prefs, newValue);
        applyVolumeNodes();
        renderVolume();
        return;
      }

      if (key !== STORAGE_KEY) return;

      const incoming = normalizeState(newValue);
      if (!incoming) {
        clearPendingSeek();
        currentLoadedUrl = '';
        streamRefreshTried.clear();
        state = null;
        deckOwnsPlayback = false;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        renderAll();
        reportDesktopState();
        return;
      }

      if (incoming.ownerTabId === DECK_OWNER_ID) return;

      const currentTrack = state?.tracks?.[state.currentIndex];
      const incomingTrack = incoming.tracks[incoming.currentIndex];
      const sameTrackId = currentTrack && incomingTrack && currentTrack.id === incomingTrack.id;
      const trackPresentInIncoming = currentTrack && incoming.tracks.some((t) => t.id === currentTrack.id);

      // Case A: User clicked Play on Bandcamp, detached (⧉), or started a brand-new release/mix/discog
      if (incoming.isPlaying && (incoming.handingOff || (!deckOwnsPlayback && (!sameTrackId || !isAudioPlaying())))) {
        if (queueLocked && state?.tracks?.length && Array.isArray(incoming.tracks) && incoming.tracks.length) {
          insertTracksAsPlayNext(incoming.tracks, 'Bandcamp track(s)');
          return;
        }
        pushQueueSnapshot('bandcamp-play');
        state = {
          ...incoming,
          ownerTabId: DECK_OWNER_ID,
          handingOff: false
        };
        loadTrack(state.currentIndex, true, incoming.currentTime || 0);
        return;
      }

      // Case B: Queue mutation (e.g., discography batch append or + Queue) while Deck owns playback
      if (deckOwnsPlayback && !incoming.isPlaying && !incoming.handingOff && trackPresentInIncoming) {
        const remappedIdx = incoming.tracks.findIndex((t) => t.id === currentTrack.id);
        state.tracks = incoming.tracks;
        state.currentIndex = remappedIdx >= 0 ? remappedIdx : state.currentIndex;
        state.isShuffled = incoming.isShuffled;
        state.repeatMode = incoming.repeatMode;
        state.isDiscography = incoming.isDiscography;
        if (incoming.theme) state.theme = incoming.theme;
        prebufferedUrl = '';
        renderAll();
        if (isAudioPlaying()) {
          saveState(true, false);
        }
        return;
      }

      // Case C: Idle queue loaded from browser (e.g. + Queue when Deck was empty)
      if (!isAudioPlaying()) {
        state = { ...incoming, ownerTabId: DECK_OWNER_ID, handingOff: false };
        renderAll();
      }
    });

    bridge.onCommand((cmd) => {
      if (cmd && typeof cmd === 'object') {
        if (cmd.type === 'seek-delta' && typeof cmd.delta === 'number' && audio && audio.src) {
          const dur = Number.isFinite(audio.duration) ? audio.duration : (state?.tracks?.[state.currentIndex]?.duration || Infinity);
          audio.currentTime = Math.max(0, Math.min(dur, (audio.currentTime || 0) + cmd.delta));
          emitPlaybackMirror();
        } else if (cmd.type === 'seek-to' && typeof cmd.time === 'number' && audio && audio.src) {
          audio.currentTime = Math.max(0, cmd.time);
          emitPlaybackMirror();
        } else if (cmd.type === 'queue-append-track' && cmd.track) {
          appendTracks([cmd.track], false);
          showToast(`Added to queue: ${cmd.track.title || 'Track'}`);
        } else if (cmd.type === 'queue-next-track' && cmd.track) {
          if (!state || !Array.isArray(state.tracks) || !state.tracks.length) {
            appendTracks([cmd.track], false);
          } else {
            const insertAt = Math.min(state.tracks.length, Math.max(0, (state.currentIndex ?? 0) + 1));
            state.tracks.splice(insertAt, 0, cmd.track);
            saveState(true, false);
            renderAll();
          }
          showToast(`Playing next: ${cmd.track.title || 'Track'}`);
        } else if (cmd.type === 'play-local-paths' && Array.isArray(cmd.paths) && cmd.paths.length) {
          (async () => {
            let resolved = [];
            if (bridge?.library?.resolveTracks) {
              try { resolved = await bridge.library.resolveTracks(cmd.paths); } catch {}
            }
            if ((!resolved || !resolved.length) && bridge?.registerDroppedPaths) {
              try { resolved = await bridge.registerDroppedPaths(cmd.paths); } catch {}
            }
            if (!resolved || !resolved.length) {
              showToast('Could not locate local tracks');
              return;
            }
            if (cmd.mode === 'queue') {
              appendTracks(resolved, false);
              showToast(`Queued ${resolved.length} local track${resolved.length === 1 ? '' : 's'}`);
            } else if (queueLocked && state?.tracks?.length) {
              insertTracksAsPlayNext(resolved, 'local track(s)');
            } else {
              pushQueueSnapshot('local-play');
              if (!state) state = { tracks: [], currentIndex: 0, currentTime: 0, playing: false, shuffle: false, repeat: 'off' };
              state.tracks = resolved;
              state.currentIndex = 0;
              state.currentTime = 0;
              loadTrack(0, true, 0);
              saveState(true, false);
              renderAll();
              showToast(`Playing ${resolved.length} local track${resolved.length === 1 ? '' : 's'} from Library`);
            }
          })();
        } else if (cmd.type === 'omnideck-uri') {
          const act = String(cmd.action || '').toLowerCase();
          if (act === 'toggle') togglePlayPause();
          else if (act === 'play') { if (audio && audio.paused) togglePlayPause(); }
          else if (act === 'pause') { if (audio && !audio.paused) togglePlayPause(); }
          else if (act === 'stop') stopPlayback();
          else if (act === 'next') playNextTrack();
          else if (act === 'prev') playPreviousTrack();
          else if (act === 'mute') toggleMute();
          else if (act === 'open-prefs') window.openDeckPreferences?.();
          else if (act === 'export-clip') exportCurrentClip();
          else if (act === 'seek' && typeof cmd.sec === 'number' && audio && audio.src) {
            const dur = Number.isFinite(audio.duration) ? audio.duration : (state?.tracks?.[state.currentIndex]?.duration || Infinity);
            audio.currentTime = Math.max(0, Math.min(dur, cmd.sec));
            emitPlaybackMirror();
          } else if (act === 'volume' && typeof cmd.level === 'number') {
            setVolume(cmd.level);
          } else if (act === 'open' && cmd.url) {
            window.dispatchEvent(new CustomEvent('omnideck:send-web-url', {
              detail: { url: cmd.url, audioOnly: Boolean(cmd.audioOnly) }
            }));
          } else if (act === 'search' && cmd.query) {
            window.dispatchEvent(new CustomEvent('omnideck:search-youtube', {
              detail: { query: cmd.query }
            }));
          } else if (act === 'workspace' && cmd.name) {
            const list = window.OmniDeckPanels?.listWorkspaces?.() || [];
            const q = String(cmd.name).toLowerCase();
            const match = list.find((w) => String(w.id).toLowerCase() === q || String(w.name).toLowerCase() === q);
            if (match && window.OmniDeckPanels?.activateWorkspace?.(match.id)) {
              showToast(`Workspace: ${match.name}`);
            } else {
              showToast(`Workspace not found: ${cmd.name}`);
            }
          } else if (act === 'eq' && cmd.preset) {
            const ok = window.OmniDeckDSP?.setEqPreset?.(cmd.preset);
            showToast(ok ? `EQ Preset: ${cmd.preset}` : `EQ preset not found: ${cmd.preset}`);
          } else if (act === 'play-file' && cmd.filePath) {
            (async () => {
              let resolved = [];
              if (bridge?.library?.resolveTracks) {
                try { resolved = await bridge.library.resolveTracks([cmd.filePath]); } catch {}
              }
              if ((!resolved || !resolved.length) && bridge?.registerDroppedPaths) {
                try { resolved = await bridge.registerDroppedPaths([cmd.filePath]); } catch {}
              }
              if (resolved?.length) {
                if (!state) state = { tracks: [], currentIndex: 0, currentTime: 0, playing: false, shuffle: false, repeat: 'off' };
                state.tracks = resolved;
                state.currentIndex = 0;
                state.currentTime = 0;
                loadTrack(0, true, 0);
                saveState(true, false);
                renderAll();
                showToast(`Playing: ${resolved[0].title || cmd.filePath}`);
              } else {
                showToast('Could not open file from omnideck:// URI');
              }
            })();
          }
        }
        return;
      }
      if (cmd === 'play-pause') togglePlayPause();
      else if (cmd === 'prev') playPreviousTrack();
      else if (cmd === 'next') playNextTrack();
      else if (cmd === 'mute') toggleMute();
      else if (cmd === 'stop') stopPlayback();
      else if (cmd === 'toggle-shade') setShadeMode(!deckPrefs.shaded);
      else if (cmd === 'open-prefs') window.openDeckPreferences?.();
      else if (cmd === 'pause-yield') {
        if (isAudioPlaying()) {
          audio.pause();
          deckOwnsPlayback = false;
          renderAll();
          reportDesktopState();
        }
      }
    });

    if (bridge.getBrowserTheme) {
      bridge.getBrowserTheme().then((t) => {
        if (t) {
          liveBrowserTheme = t;
          applyAccentColor();
        }
      });
    }
    if (bridge.onBrowserTheme) {
      bridge.onBrowserTheme((t) => {
        if (t) {
          liveBrowserTheme = t;
          applyAccentColor();
        }
      });
    }
    window.__deckPrefsHooks = {
      getPrefs: () => ({ ...deckPrefs }),
      updatePrefs: (patch) => {
        Object.assign(deckPrefs, patch);
        if (patch && 'cleanExemptArtists' in patch) {
          syncCleanExemptFromPrefs();
          emitAutoDjUpdated();
        }
        bridge.saveDeckPrefs(patch);
        if (patch && ('lowSpecMode' in patch || 'performanceProfile' in patch)) {
          applyLowSpecMode();
        }
        if (patch && 'videoAutoPauseViz' in patch) {
          syncVideoStageUi();
        }
        if (patch && (
          'contextDspAutoSwitch' in patch
          || 'contextMusicEqPreset' in patch
          || 'contextVideoEqPreset' in patch
          || 'contextVideoBypassCrossfeed' in patch
          || 'contextVideoDisableGlue' in patch
        )) {
          window.OmniDeckContextDSP?.reapply?.();
        }
        applyAccentColor();
        renderPanelsAndChrome();
        if (typeof kickVisualizer === 'function') kickVisualizer();
      }
    };

    if (bridge.onGpuStatusChanged) {
      bridge.onGpuStatusChanged((st) => {
        if (st && typeof st === 'object') {
          gpuStatus = Object.assign(gpuStatus, st);
          applyLowSpecMode();
        }
      });
    }

    if (bridge.onMirror) {
      bridge.onMirror((m) => {
        if (!m || !m.hasTrack || isAudioPlaying()) return;
        remoteMirror = m;
        if (m.isPlaying) deckOwnsPlayback = false;
        if (state && state.tracks?.length) {
          state.isPlaying = Boolean(m.isPlaying);
          state.currentTime = Number(m.currentTime) || 0;
          if (typeof m.currentIndex === 'number' && m.currentIndex >= 0 && m.currentIndex < state.tracks.length) {
            state.currentIndex = m.currentIndex;
          }
          syncActiveTrackDuration();
          renderAll();
        } else {
          updateTimeReadouts();
        }
      });
    }

    bridge.onProjectMStatus((status) => {
      projectmStatus = status;
      renderProjectMStatus();
    });

    bridge.onSettingsChanged((next) => {
      if (next && typeof next === 'object') {
        desktopSettings = Object.assign(desktopSettings, next);
        renderPanelsAndChrome();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Bootstrap
  // ---------------------------------------------------------------------------
  async function init() {
    mountVideoDecks();
    syncVideoStageUi();
    buildEqSliders();
    wireEvents();
    wireIpcListeners();
    if (bridge?.platform === 'darwin') {
      for (const id of ['tb-cmd-btn', 'tb-prefs-btn', 'tb-viz-btn', 'tb-browser-btn', 'library-toggle-btn', 'lyrics-toggle-btn', 'pm-toggle-btn']) {
        const el = $(id);
        if (el && el.title) {
          el.title = el.title.replace(/Ctrl\+/g, 'Cmd+').replace(/Alt\+/g, 'Option+');
        }
      }
      if ($('tb-close-btn')) $('tb-close-btn').title = 'Hide OmniDeck Studio to Dock / menu bar (keeps audio playing)';
      if ($('shade-close')) $('shade-close').title = 'Hide OmniDeck Studio to Dock / menu bar';
    }

    const initData = await bridge.getInit();
    mySenderId = initData.senderId;
    if (initData.settings) desktopSettings = Object.assign(desktopSettings, initData.settings);
    if (initData.deckPrefs) deckPrefs = Object.assign(deckPrefs, initData.deckPrefs);
    if (initData.gpuStatus) gpuStatus = Object.assign(gpuStatus, initData.gpuStatus);
    applyLowSpecMode();
    const hydratedXf = Math.max(0, Math.min(10, Number(deckPrefs.crossfadeSec || 0)));
    if ($('eq-xfade-range')) $('eq-xfade-range').value = String(hydratedXf);
    if ($('eq-xfade-val')) $('eq-xfade-val').textContent = `${hydratedXf}s`;
    if ($('eq-xfade-bpm-btn')) $('eq-xfade-bpm-btn').classList.toggle('active', Boolean(deckPrefs.crossfadeBpmSync));
    syncCleanExemptFromPrefs();
    emitAutoDjUpdated();
    window.__deckPrefsHydrated = deckPrefs;
    if (!window.__startupAutoAnalyzeScheduled && deckPrefs.autoAnalyzeOnLoad && bridge?.library?.analyzeBatch) {
      window.__startupAutoAnalyzeScheduled = true;
      const delayMs = Math.max(1000, Number(deckPrefs.autoAnalyzeDelaySec ?? 5) * 1000);
      setTimeout(() => {
        if (!deckPrefs.autoAnalyzeOnLoad) return;
        bridge.library.analyzeBatch({
          runDR: deckPrefs.autoAnalyzeDR !== false,
          runBpmKey: deckPrefs.autoAnalyzeBpmKey !== false,
          runSpectrum: deckPrefs.autoAnalyzeSpectrum !== false,
          performanceProfile: deckPrefs.performanceProfile || 'auto'
        }).catch(() => {});
      }, delayMs);
    }
    if (deckPrefs.audioSinkId) applyAudioSink(deckPrefs.audioSinkId);
    if (typeof window.__syncLibraryFromPrefs === 'function') window.__syncLibraryFromPrefs(deckPrefs);
    if (initData.projectm) projectmStatus = initData.projectm;

    const st = initData.store || {};
    if (st[PREFS_KEY] && typeof st[PREFS_KEY] === 'object') {
      prefs = Object.assign(prefs, st[PREFS_KEY]);
    }
    if (st[MIXES_KEY] && typeof st[MIXES_KEY] === 'object') {
      savedMixes = st[MIXES_KEY];
    }
    if (st[EQ_KEY] && typeof st[EQ_KEY] === 'object') {
      eqState = Object.assign(eqState, st[EQ_KEY]);
      if (!Array.isArray(eqState.bands) || eqState.bands.length !== 10) {
        eqState.bands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      }
    }

    const saved = normalizeState(st[STORAGE_KEY]);
    if (saved) {
      const recentlyActive = saved.isPlaying && (Date.now() - saved.updatedAt < 30000);
      state = {
        ...saved,
        ownerTabId: DECK_OWNER_ID,
        handingOff: false,
        isPlaying: false
      };
      if (recentlyActive) {
        loadTrack(state.currentIndex, true, saved.currentTime || 0);
      } else {
        renderAll();
      }
    } else {
      renderAll();
    }

    syncEqUI();
    reportDesktopState();
  }

  init();

  // --- Hybrid App Update Badge (electron-updater + GitHub Release fallback) ---
  (function initAppUpdateBadge() {
    const btn = $('tb-update-btn');
    if (!btn || !bridge?.getAppUpdate) return;
    let latestInfo = null;

    const renderUpdateBadge = (info) => {
      latestInfo = info || null;
      if (!info) {
        btn.hidden = true;
        return;
      }
      if (info.status === 'downloading') {
        const pct = Math.max(0, Math.min(100, Math.round(Number(info.progress || 0))));
        btn.textContent = `⬇ ${pct}%`;
        btn.title = `Downloading OmniDeck Studio v${info.latestVersion} (${pct}%)…`;
        btn.hidden = false;
      } else if (info.status === 'downloaded') {
        btn.textContent = `↻ Restart v${info.latestVersion}`;
        btn.title = `OmniDeck Studio v${info.latestVersion} downloaded — Click to restart and install`;
        btn.hidden = false;
      } else if (info.available && info.latestVersion) {
        btn.textContent = info.canAutoUpdate ? `⬇ v${info.latestVersion}` : `⬆ v${info.latestVersion}`;
        btn.title = info.canAutoUpdate
          ? `OmniDeck Studio v${info.latestVersion} available (current v${info.currentVersion}) — Click to download in-app · Shift+Click to dismiss`
          : `OmniDeck Studio v${info.latestVersion} available (current v${info.currentVersion}) — Click to download${info.assetName ? ' ' + info.assetName : ''} · Shift+Click to dismiss`;
        btn.hidden = false;
      } else {
        btn.hidden = true;
      }
    };

    btn.addEventListener('click', (e) => {
      if (e.shiftKey && latestInfo?.status !== 'downloading' && latestInfo?.status !== 'downloaded') {
        bridge.dismissAppUpdate?.(latestInfo?.latestVersion);
        btn.hidden = true;
        return;
      }
      if (latestInfo?.status === 'downloaded') {
        bridge.installAppUpdate?.();
      } else if (latestInfo?.status === 'downloading') {
        return;
      } else {
        bridge.downloadAppUpdate?.();
      }
    });

    bridge.onAppUpdate?.(renderUpdateBadge);
    bridge.getAppUpdate().then(renderUpdateBadge).catch(() => {});
  })();

  // --- One-time Dismissible First-Run OS Launcher Prompt ---
  (function initLauncherPrompt() {
    if (!bridge?.launcher?.getStatus) return;
    setTimeout(async () => {
      try {
        const st = await bridge.launcher.getStatus();
        if (!st?.ok || !st.canInstall || st.installed || st.promptDismissed) return;
        if (document.getElementById('omnideck-launcher-prompt')) return;
        const bar = document.createElement('div');
        bar.id = 'omnideck-launcher-prompt';
        bar.style.cssText = [
          'position:fixed', 'right:16px', 'bottom:16px', 'z-index:9990',
          'display:flex', 'align-items:center', 'gap:10px', 'flex-wrap:wrap',
          'max-width:440px', 'padding:10px 12px', 'border-radius:10px',
          'background:rgba(16,20,28,0.96)', 'border:1px solid rgba(29,160,195,0.45)',
          'color:#e8edf4', 'font-size:12px', 'box-shadow:0 12px 30px rgba(0,0,0,0.5)'
        ].join(';');
        const msg = document.createElement('span');
        msg.style.cssText = 'flex:1 1 200px;line-height:1.35;';
        msg.textContent = 'Add OmniDeck Studio to your app menu with audio/video Open With support?';
        const btnReg = document.createElement('button');
        btnReg.type = 'button';
        btnReg.className = 'lib-tab active';
        btnReg.textContent = 'Register';
        const btnLater = document.createElement('button');
        btnLater.type = 'button';
        btnLater.className = 'lib-btn';
        btnLater.textContent = 'Later';
        const close = () => { try { bar.remove(); } catch {} };
        btnReg.addEventListener('click', async () => {
          btnReg.disabled = true;
          btnReg.textContent = 'Registering…';
          const res = await bridge.launcher.install({ includeMimeTypes: true });
          close();
          showToast(res?.ok ? 'App launcher & Open With registered!' : `Launcher failed: ${res?.error || 'error'}`);
        });
        btnLater.addEventListener('click', async () => {
          try { await bridge.launcher.dismissPrompt(); } catch {}
          close();
        });
        bar.append(msg, btnReg, btnLater);
        document.body.appendChild(bar);
      } catch {}
    }, 2500);
  })();

})();
