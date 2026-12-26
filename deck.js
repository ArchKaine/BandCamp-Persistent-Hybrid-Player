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
    customPresets: {},
    albumPins: {}
  };
  let deckPrefs = {
    shaded: false,
    alwaysOnTop: false,
    eqOpen: false,
    gapless: true,
    crossfadeSec: 0,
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
    replayGainPreventClip: true
  };
  let desktopSettings = {
    openDeckOnStart: true,
    browserStartMode: 'minimized',
    preventSuspend: true,
    notifyOnTrackChange: true,
    globalShortcutsEnabled: true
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

  // Audio & Web Audio nodes
  const audio = new Audio();
  audio.crossOrigin = 'anonymous';
  audio.preload = 'auto';
  const prebufferAudio = new Audio();
  prebufferAudio.preload = 'auto';
  prebufferAudio.muted = true;
  let prebufferedUrl = '';

  let audioCtx = null;
  let sourceNode = null;
  let rgGain = null;
  let preampGain = null;
  let eqFilters = [];
  let limiterNode = null;
  let analyser = null;
  let analyserL = null;
  let analyserR = null;
  let masterGain = null;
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
  function ensureAudioGraph() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return;
    }

    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;

    audioCtx = new Ctx();
    sourceNode = audioCtx.createMediaElementSource(audio);

    rgGain = audioCtx.createGain();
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
    analyser.fftSize = 2048;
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

    // Wire chain (pre-masterGain analyzer keeps spectrum & VU lively at low listening volume)
    sourceNode.connect(rgGain);
    rgGain.connect(preampGain);
    let last = preampGain;
    for (const f of eqFilters) {
      last.connect(f);
      last = f;
    }
    last.connect(limiterNode);
    limiterNode.connect(analyser);
    limiterNode.connect(splitter);
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, 1);
    analyser.connect(masterGain);
    masterGain.connect(audioCtx.destination);

    // Let masterGain handle volume while keeping element at unity
    audio.volume = 1.0;
    audio.muted = false;
    applyVolumeNodes();
    applyReplayGainNode();
    applyEqNodes();
    applyAudioSink(deckPrefs.audioSinkId);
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
    try {
      if (audio && typeof audio.setSinkId === 'function') {
        await audio.setSinkId(target);
      }
    } catch {
      try { if (audio && typeof audio.setSinkId === 'function') await audio.setSinkId(''); } catch {}
    }
  }

  function applyReplayGainNode() {
    if (!audioCtx || !rgGain) return;
    const mode = deckPrefs.replayGainMode || 'off';
    const track = state?.tracks?.[state.currentIndex];
    let lin = 1.0;

    if (mode !== 'off' && track) {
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
      } else {
        const untaggedDb = Number(deckPrefs.replayGainUntaggedPreamp || 0);
        lin = Math.pow(10, untaggedDb / 20);
        lin = Math.max(0.05, Math.min(4.0, lin));
      }
    }
    rgGain.gain.setTargetAtTime(lin, audioCtx.currentTime, 0.015);
  }

  window.__applyDeckAudioPrefs = (patch) => {
    if (!patch || typeof patch !== 'object') return;
    Object.assign(deckPrefs, patch);
    if ('audioSinkId' in patch) applyAudioSink(deckPrefs.audioSinkId);
    if ('replayGainMode' in patch || 'replayGainPreamp' in patch || 'replayGainUntaggedPreamp' in patch || 'replayGainPreventClip' in patch) {
      applyReplayGainNode();
    }
  };

  function applyVolumeNodes() {
    const vol = prefs.muted ? 0 : Math.max(0, Math.min(1, Number(prefs.volume ?? 0.85)));
    if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(vol, audioCtx.currentTime, 0.012);
    } else {
      audio.volume = vol;
      audio.muted = Boolean(prefs.muted);
    }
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

  function applyAutoEqForTrack(track) {
    if (!eqState.autoEq || !track) return;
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
    const matchedPreset = pickAutoEqPreset(genreText, eqState.customGenreMap);
    const target = eqState.customPresets?.[matchedPreset] || BUILTIN_EQ_PRESETS[matchedPreset] || BUILTIN_EQ_PRESETS.Flat;
    const sameBands = Array.isArray(eqState.bands) && eqState.bands.length === 10
      && target.bands.every((v, i) => Number(eqState.bands[i]) === Number(v));
    if (eqState.preset === matchedPreset && eqState.preamp === target.preamp && sameBands) return;
    eqState.preset = matchedPreset;
    eqState.preamp = Number(target.preamp || 0);
    eqState.bands = [...target.bands];
    applyEqNodes(true);
    syncEqUI();
  }

  function applyEqNodes(smooth = false) {
    if (!audioCtx || !preampGain || !eqFilters.length || !limiterNode) return;
    const now = audioCtx.currentTime;
    const tau = smooth ? 0.08 : 0.015;
    const enabled = Boolean(eqState.enabled);

    const preDb = enabled ? Number(eqState.preamp || 0) : 0;
    const linPre = Math.pow(10, preDb / 20);
    preampGain.gain.setTargetAtTime(linPre, now, tau);

    eqFilters.forEach((f, idx) => {
      const db = enabled ? Number(eqState.bands[idx] || 0) : 0;
      f.gain.setTargetAtTime(db, now, tau);
    });

    if (eqState.limiter) {
      limiterNode.threshold.setTargetAtTime(-1.2, now, 0.02);
      limiterNode.ratio.setTargetAtTime(12, now, 0.02);
    } else {
      limiterNode.threshold.setTargetAtTime(0, now, 0.02);
      limiterNode.ratio.setTargetAtTime(1, now, 0.02);
    }
  }

  function saveEqState() {
    bridge.setStore(EQ_KEY, eqState);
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
        bridge.setStore('deckPrefs', deckPrefs);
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
    drawEqCurve();
  }

  function drawEqCurve() {
    const canvas = $('eq-curve');
    if (!canvas || $('eq-panel').hidden) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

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
    const pts = EQ_BANDS.map((_, idx) => {
      const x = startX + ((idx + 0.5) / 10) * plotW;
      const db = eqState.enabled ? Number(eqState.bands[idx] || 0) : 0;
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
  function kickVisualizer() {
    if (rafId !== null) return;
    if (document.hidden) return;
    if (!deckPrefs.shaded && deckPrefs.vizMode === 'off' && !isAudioPlaying()) return;
    rafId = requestAnimationFrame(renderVizFrame);
  }

  function renderVizFrame() {
    rafId = null;
    if (document.hidden) return;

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
      vuL = maxL > vuL ? maxL : vuL * 0.84;
      vuR = maxR > vuR ? maxR : vuR * 0.84;
      vuPeakL = maxL > vuPeakL ? maxL : vuPeakL * 0.965;
      vuPeakR = maxR > vuPeakR ? maxR : vuPeakR * 0.965;
      anyEnergy = true;
    } else {
      vuL *= 0.82;
      vuR *= 0.82;
      vuPeakL *= 0.92;
      vuPeakR *= 0.92;
      if (vuL > 0.008 || vuR > 0.008 || vuPeakL > 0.008) anyEnergy = true;
    }

    if (deckPrefs.shaded) {
      drawShadeMeter();
      if (playing || anyEnergy) rafId = requestAnimationFrame(renderVizFrame);
      return;
    }

    // Draw main stereo VU strip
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
      if (playing || anyEnergy) rafId = requestAnimationFrame(renderVizFrame);
      return;
    }

    if (mode === 'scope') {
      if (playing && analyser && timeData) {
        analyser.getByteTimeDomainData(timeData);
        anyEnergy = true;
      }
      ctx.strokeStyle = playing ? activeAccentHex : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      if (playing && timeData) {
        const step = w / (timeData.length - 1);
        for (let i = 0; i < timeData.length; i += 2) {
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
      if (playing || anyEnergy) rafId = requestAnimationFrame(renderVizFrame);
      return;
    }

    // Frequency bar modes ('spectrum' or 'mirror')
    const bars = 32;
    if (playing && analyser && freqData) {
      analyser.getByteFrequencyData(freqData);
      anyEnergy = true;
    }

    const minBin = 1;
    const maxBin = freqData ? Math.floor(freqData.length * 0.72) : 512;

    for (let i = 0; i < bars; i++) {
      let target = 0;
      if (playing && freqData) {
        const t0 = Math.pow(i / bars, 2.05);
        const t1 = Math.pow((i + 1) / bars, 2.05);
        const b0 = Math.max(minBin, Math.floor(minBin + t0 * (maxBin - minBin)));
        const b1 = Math.max(b0 + 1, Math.floor(minBin + t1 * (maxBin - minBin)));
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

      barValues[i] = target > barValues[i] ? barValues[i] * 0.35 + target * 0.65 : barValues[i] * 0.86;
      if (barValues[i] > 0.008) anyEnergy = true;

      if (barValues[i] >= peakValues[i]) {
        peakValues[i] = barValues[i];
        peakHoldFrames[i] = 18;
      } else if (peakHoldFrames[i] > 0) {
        peakHoldFrames[i] -= 1;
      } else {
        peakValues[i] = Math.max(0, peakValues[i] - 0.02);
      }
      if (peakValues[i] > 0.008) anyEnergy = true;
    }

    const gap = 3;
    const barW = (w - gap * (bars - 1)) / bars;

    for (let i = 0; i < bars; i++) {
      const val = barValues[i];
      const x = i * (barW + gap);

      if (mode === 'spectrum') {
        const bh = Math.max(2, val * (h - 6));
        const y = h - bh;
        ctx.fillStyle = val > 0.86 ? '#f59e0b' : activeAccentHex;
        ctx.fillRect(x, y, barW, bh);

        if (deckPrefs.peakHold && peakValues[i] > 0.02) {
          const py = h - Math.max(3, peakValues[i] * (h - 6)) - 2;
          ctx.fillStyle = 'rgba(255,255,255,0.8)';
          ctx.fillRect(x, py, barW, 2.5);
        }
      } else {
        // 'mirror' symmetric center mode
        const half = Math.max(1.5, val * (h * 0.46));
        ctx.fillStyle = val > 0.86 ? '#f59e0b' : activeAccentHex;
        ctx.fillRect(x, h / 2 - half, barW, half * 2);
      }
    }

    if (playing || anyEnergy) {
      rafId = requestAnimationFrame(renderVizFrame);
    }
  }

  function drawStereoVu() {
    const canvas = $('vu-canvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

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

    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.font = 'bold 8px monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText('L', 3, 5);
    ctx.fillText('R', 3, 17);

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
      state.currentTime = audio.currentTime || 0;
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
    bridge.sendMirror({
      ownerId: DECK_OWNER_ID,
      isOwner: deckOwnsPlayback,
      hasTrack: true,
      isPlaying: playing,
      currentTime: (audio && audio.src) ? (audio.currentTime || 0) : (state?.currentTime || 0),
      duration: (audio && Number.isFinite(audio.duration) && audio.duration > 0)
        ? audio.duration
        : (track.duration || 0),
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

  function resolveMediaSessionArt(artUrl, track, isPlaying) {
    if (!artUrl) return '';
    if (/^(https?|data|blob):/i.test(artUrl)) return artUrl;
    if (mediaSessionArtCache.has(artUrl)) return mediaSessionArtCache.get(artUrl);
    mediaSessionArtCache.set(artUrl, '');
    fetch(artUrl)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob) return;
        const blobUrl = URL.createObjectURL(blob);
        mediaSessionArtCache.set(artUrl, blobUrl);
        const cur = state?.tracks?.[state.currentIndex];
        if (cur && cur.artUrl === artUrl) {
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
      const safeArt = resolveMediaSessionArt(track.artUrl, track, isPlaying);
      const msKey = `${track.title || ''}|${track.artist || ''}|${track.albumTitle || ''}|${safeArt}`;
      if (msKey !== lastMediaSessionKey) {
        lastMediaSessionKey = msKey;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title || 'Track',
          artist: track.artist || 'Artist',
          album: track.albumTitle || '',
          artwork: safeArt
            ? [{ src: safeArt, sizes: '700x700', type: 'image/jpeg' }]
            : []
        });
      }
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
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
      audio.removeEventListener('loadedmetadata', pendingSeekHandler);
      pendingSeekHandler = null;
    }
  }

  function loadTrack(index, autoplay = true, startTime = 0, isRetry = false) {
    setTimeout(() => {
      applyReplayGainNode();
      if (state?.tracks?.[index]) {
        applyAutoEqForTrack(state.tracks[index]);
        syncEqUI();
      }
      if (typeof refreshLyricsForTrack === 'function') refreshLyricsForTrack(state?.tracks?.[index]);
    }, 0);
    if (!state || !state.tracks?.[index]) return;
    state.currentIndex = index;
    state.currentTime = Math.max(0, startTime || 0);
    state.isPlaying = Boolean(autoplay);
    const track = state.tracks[index];
    const targetUrl = track.streamUrl || '';
    deckOwnsPlayback = true;

    if (!autoplay) {
      renderAll();
      return;
    }

    ensureAudioGraph();
    clearPendingSeek();

    if (currentLoadedUrl !== targetUrl || isRetry) {
      currentLoadedUrl = targetUrl;
      delete audio.dataset.xfDone;
      audio.src = targetUrl;
      if (masterGain && audioCtx) applyVolumeNodes();
      if (isRetry) audio.load();
    }
    audio.playbackRate = prefs.playbackRate || 1.0;

    if (startTime > 0) {
      const applyStart = () => {
        if (currentLoadedUrl !== targetUrl) return;
        const maxPos = Number.isFinite(audio.duration) && audio.duration > 0 ? Math.max(0, audio.duration - 0.5) : startTime;
        audio.currentTime = Math.min(startTime, maxPos);
      };
      if (audio.readyState >= 1) {
        applyStart();
      } else {
        pendingSeekHandler = () => {
          clearPendingSeek();
          applyStart();
        };
        audio.addEventListener('loadedmetadata', pendingSeekHandler);
      }
    }

    renderAll();
    // Write isPlaying: true BEFORE audio.play() resolves so BCH_Player.js yields immediately
    saveState(true, false, true);

    audio.play()
      .then(() => {
        kickVisualizer();
        renderAll();
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return; // superseded by rapid track switch
        console.warn('[Deck] Play failed:', err?.name || err, err?.message || '', targetUrl);
        if (currentLoadedUrl === targetUrl) {
          saveState(true, false, false);
          showToast(`Playback failed: ${err?.name || 'Error'}`);
          renderAll();
        }
      });
  }

  function prebufferNext() {
    if (!state || !state.tracks?.length) return;
    let nextIdx = state.currentIndex + 1;
    if (nextIdx >= state.tracks.length) {
      if (state.repeatMode === 'all') nextIdx = 0;
      else return;
    }
    const next = state.tracks[nextIdx];
    if (!next?.streamUrl || next.streamUrl === prebufferedUrl) return;
    prebufferedUrl = next.streamUrl;
    prebufferAudio.src = next.streamUrl;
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
    if (!state || !state.tracks?.length) return;
    if (!audio.src) {
      loadTrack(state.currentIndex || 0, true, state.currentTime || 0);
      return;
    }
    ensureAudioGraph();
    if (audio.paused) {
      deckOwnsPlayback = true;
      audio.play().then(() => kickVisualizer()).catch(() => {});
    } else {
      audio.pause();
    }
  }

  function stopPlayback() {
    if (isMirroringRemoteOwner()) { bridge.sendRemoteCommand('stop'); return; }
    if (!state) return;
    state.isPlaying = false;
    state.currentTime = 0;
    if (audio.src) {
      audio.pause();
      audio.currentTime = 0;
    }
    saveState(true, false);
    renderAll();
  }

  function seekBy(delta) {
    if (isMirroringRemoteOwner()) { bridge.sendRemoteCommand({ type: 'seek-delta', delta }); return; }
    if (!audio.src) return;
    const dur = Number.isFinite(audio.duration) ? audio.duration : (state?.tracks?.[state.currentIndex]?.duration || 0);
    const next = Math.max(0, Math.min(dur || Infinity, (audio.currentTime || 0) + delta));
    audio.currentTime = next;
    updateTimeReadouts();
    saveState(true, false);
  }

  function playPreviousTrack() {
    if (isMirroringRemoteOwner()) { bridge.sendRemoteCommand('prev'); return; }
    if (!state || !state.tracks?.length) return;
    if (audio.src && audio.currentTime > 4) {
      audio.currentTime = 0;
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
    $('speed-btn').textContent = `${next.toFixed(2).replace(/\.00$/, '.0')}x`;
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
      if (typeof persistState === 'function') persistState();
      else if (typeof saveState === 'function') saveState();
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

  function clearUpcoming() {
    if (!state || state.currentIndex >= state.tracks.length - 1) return;
    state.tracks = state.tracks.slice(0, state.currentIndex + 1);
    prebufferedUrl = '';
    saveState(true, false);
    renderAll();
    showToast('Cleared upcoming tracks');
  }

  function clearQueue() {
    clearPendingSeek();
    currentLoadedUrl = '';
    streamRefreshTried.clear();
    state = null;
    deckOwnsPlayback = false;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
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

  // Audio events
  audio.addEventListener('play', () => {
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    kickVisualizer();
    renderTransportAndHero();
    saveState(true, false);
    reportDesktopState();
  });

  audio.addEventListener('playing', () => {
    const track = state?.tracks?.[state.currentIndex];
    if (track?.id) streamRefreshTried.delete(track.id);
  });

  audio.addEventListener('pause', () => {
    renderTransportAndHero();
    if (deckOwnsPlayback) {
      saveState(true, false);
    }
    reportDesktopState();
  });

  audio.addEventListener('timeupdate', () => {
    updateTimeReadouts();
    const track = state?.tracks?.[state.currentIndex];
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (track?.duration || 0);
    if (track && !track.isLocal && track.trackId && audio.currentTime >= 12) {
      const key = String(track.trackId);
      if (!pingedTrackIds.has(key)) {
        pingedTrackIds.add(key);
        bridge.pingPlayStat(track);
        if (bridge.library) bridge.library.recordPlay(track);
      }
    }
    if (dur > 0 && (audio.currentTime / dur >= 0.55 || dur - audio.currentTime <= 30)) {
      prebufferNext();
    }
    const xfSec = Number(deckPrefs.crossfadeSec || 0);
    if (xfSec > 0 && dur > xfSec + 1.5 && deckOwnsPlayback && state?.isPlaying) {
      const rem = dur - audio.currentTime;
      if (rem <= xfSec && !audio.dataset.xfDone) {
        audio.dataset.xfDone = '1';
        if (masterGain && audioCtx) {
          const now = audioCtx.currentTime;
          masterGain.gain.cancelScheduledValues(now);
          masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
          masterGain.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.1, rem));
        }
        setTimeout(() => {
          if (!state || !state.isPlaying) return;
          if (state.repeatMode === 'one') loadTrack(state.currentIndex, true, 0);
          else if (state.currentIndex < state.tracks.length - 1) loadTrack(state.currentIndex + 1, true, 0);
          else if (state.repeatMode === 'all') loadTrack(0, true, 0);
        }, Math.max(50, Math.round(rem * 1000)));
      }
    }
    if (deckOwnsPlayback) saveState(false, false);
  });

  audio.addEventListener('loadedmetadata', () => {
    // Capture real duration for local files that had 0 duration initially
    const track = state?.tracks?.[state.currentIndex];
    if (track && Number.isFinite(audio.duration) && audio.duration > 0 && Math.abs((track.duration || 0) - audio.duration) > 1.5) {
      track.duration = audio.duration;
      renderQueue();
    }
    updateTimeReadouts();
  });

  audio.addEventListener('ended', () => {
    if (!state) return;
    if (state.repeatMode === 'one') loadTrack(state.currentIndex, true, 0);
    else if (state.currentIndex < state.tracks.length - 1) loadTrack(state.currentIndex + 1, true, 0);
    else if (state.repeatMode === 'all') loadTrack(0, true, 0);
    else {
      state.isPlaying = false;
      state.currentTime = 0;
      saveState(true, false);
      renderAll();
    }
  });

  audio.addEventListener('error', () => {
    if (!audio.getAttribute('src')) return;
    const track = state?.tracks?.[state.currentIndex];
    const code = audio.error?.code;
    const msg = audio.error?.message || '';
    console.warn(`[Deck] Audio error (code=${code || '?'}): ${msg} — ${track?.streamUrl || ''}`);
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
  });

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function updateTimeReadouts() {
    const track = state?.tracks?.[state.currentIndex];
    const dur = (audio.src && Number.isFinite(audio.duration) && audio.duration > 0)
      ? audio.duration
      : (track?.duration || 0);
    const cur = audio.src ? (audio.currentTime || 0) : (state?.currentTime || 0);
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;

    $('cur-time').textContent = formatTime(cur);
    $('dur-time').textContent = formatTime(dur);
    $('seek').max = String(Math.max(dur, 1));
    $('seek').value = String(Math.min(cur, Math.max(dur, 1)));
    $('seek-fill').style.width = `${pct}%`;

    $('shade-time').textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
    $('shade-seek').max = String(Math.max(dur, 1));
    $('shade-seek').value = String(Math.min(cur, Math.max(dur, 1)));
  }

  function renderVolume() {
    const v = prefs.muted ? 0 : Number(prefs.volume ?? 0.85);
    $('vol').value = String(v);
    $('shade-vol').value = String(v);
    $('vol-pct').textContent = `${Math.round(v * 100)}%`;
    $('shade-mute').textContent = v === 0 ? '🔇' : v < 0.5 ? '🔉' : '🔊';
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

      if (track.artUrl) {
        if ($('hero-art').src !== track.artUrl) $('hero-art').src = track.artUrl;
        $('hero-art').hidden = false;
        $('hero-art-empty').hidden = true;
        if ($('shade-art').src !== track.artUrl) $('shade-art').src = track.artUrl;
        $('shade-art').hidden = false;
        $('shade-art-fallback').hidden = true;
      } else {
        $('hero-art').hidden = true;
        $('hero-art-empty').hidden = false;
        $('shade-art').hidden = true;
        $('shade-art-fallback').hidden = false;
      }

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
    const remSec = state.tracks.slice(curIdx).reduce((acc, t, off) => {
      const sub = off === 0 && audio.src ? (audio.currentTime || 0) : 0;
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
    $('eq-panel').hidden = !deckPrefs.eqOpen;
    $('eq-toggle-btn').classList.toggle('active', Boolean(deckPrefs.eqOpen));
    $('queue-panel').hidden = !deckPrefs.queueOpen;
    $('queue-toggle-btn').classList.toggle('active', Boolean(deckPrefs.queueOpen));
    if ($('lyrics-panel')) $('lyrics-panel').hidden = !deckPrefs.lyricsOpen;
    if ($('lyrics-toggle-btn')) $('lyrics-toggle-btn').classList.toggle('active', Boolean(deckPrefs.lyricsOpen));
    if (typeof syncSavedWszSkin === 'function') syncSavedWszSkin();
    const mainBody = $('main-body');
    if (mainBody) mainBody.classList.toggle('queue-closed', !deckPrefs.queueOpen);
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

    if (deckPrefs.eqOpen) requestAnimationFrame(drawEqCurve);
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
    $('pop-pm-toggle').textContent = running ? 'Close projectM' : 'Launch projectM';
    $('pop-pm-toggle').disabled = installing;
    $('pop-pm-presets').disabled = !projectmStatus.presetDir;
    $('pop-qpwgraph').disabled = !projectmStatus.hasQpwgraph;
    $('pop-pm-build4').disabled = installing;
    $('pop-pm-rpm').disabled = installing || projectmStatus.hasDnf === false;
    $('pop-pm-flatpak').disabled = installing || projectmStatus.hasFlatpak === false;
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

    // Seekbars + hover tooltip
    const seekEl = $('seek');
    seekEl.addEventListener('input', () => {
      if (!audio.src) return;
      audio.currentTime = Number(seekEl.value);
      updateTimeReadouts();
    });
    seekEl.addEventListener('change', () => saveState(true, false));
    seekEl.addEventListener('mousemove', (e) => {
      const track = state?.tracks?.[state.currentIndex];
      const dur = (audio.src && Number.isFinite(audio.duration) && audio.duration > 0)
        ? audio.duration
        : (track?.duration || 0);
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
      audio.currentTime = Number($('shade-seek').value);
      updateTimeReadouts();
    });
    $('shade-seek').addEventListener('change', () => saveState(true, false));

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
      else if (typeof persistEqState === 'function') persistEqState();
      showToast(`Imported ${res.presets.length} EQ preset${res.presets.length > 1 ? 's' : ''} (${lastName})`);
    }

    // --- Lyrics Drawer (Embedded + Synced .lrc) ---
    let currentLyricsKey = '';
    let currentSyncedLyrics = [];
    let activeLyricIdx = -1;

    function updateActiveLyricLine() {
      if (!deckPrefs.lyricsOpen || !currentSyncedLyrics.length) return;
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

    if (typeof audio !== 'undefined' && audio) {
      audio.addEventListener('timeupdate', updateActiveLyricLine);
    }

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
    }

    $('lyrics-toggle-btn')?.addEventListener('click', () => {
      deckPrefs.lyricsOpen = !deckPrefs.lyricsOpen;
      bridge.saveDeckPrefs({ lyricsOpen: deckPrefs.lyricsOpen });
      renderPanelsAndChrome();
      if (deckPrefs.lyricsOpen) refreshLyricsForTrack(state?.tracks?.[state.currentIndex], false);
    });
    $('lyrics-close-btn')?.addEventListener('click', () => {
      deckPrefs.lyricsOpen = false;
      bridge.saveDeckPrefs({ lyricsOpen: false });
      renderPanelsAndChrome();
    });
    $('lyrics-refresh-btn')?.addEventListener('click', () => {
      refreshLyricsForTrack(state?.tracks?.[state.currentIndex], true);
    });
    $('eq-import-eqf-btn')?.addEventListener('click', () => handleImportEqf(''));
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

    const pickLocal = async () => {
      const added = await bridge.pickAudioFiles();
      if (added?.length) appendTracks(added, true);
    };
    const pickFolder = async () => {
      const added = await bridge.pickAudioFolder();
      if (added?.length) appendTracks(added, true);
      else showToast('No audio files found in folder');
    };
    $('add-files-btn').addEventListener('click', pickLocal);
    $('add-folder-btn').addEventListener('click', pickFolder);
    $('empty-files-btn').addEventListener('click', pickLocal);
    $('empty-folder-btn').addEventListener('click', pickFolder);
    $('empty-browse-btn').addEventListener('click', () => bridge.showBrowser());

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

    // Global drag & drop for local audio files / folders / .m3u8
    document.addEventListener('dragenter', (e) => {
      if (draggedIndex !== null) return;
      if (!e.dataTransfer?.types?.includes('Files')) return;
      dragEnterDepth++;
      $('drop-overlay').hidden = false;
    });
    document.addEventListener('dragover', (e) => {
      if (draggedIndex !== null) return;
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    document.addEventListener('dragleave', () => {
      if (draggedIndex !== null) return;
      dragEnterDepth = Math.max(0, dragEnterDepth - 1);
      if (dragEnterDepth === 0) $('drop-overlay').hidden = true;
    });
    document.addEventListener('drop', async (e) => {
      if (draggedIndex !== null) return;
      dragEnterDepth = 0;
      $('drop-overlay').hidden = true;
      const files = Array.from(e.dataTransfer?.files || []);
      if (!files.length) return;
      e.preventDefault();
      const paths = files.map((f) => bridge.getPathForFile(f)).filter(Boolean);
      if (!paths.length) return;
      const wszPaths = paths.filter((p) => /\.wsz$/i.test(p));
      const eqfPaths = paths.filter((p) => /\.eqf$/i.test(p));
      const audioPaths = paths.filter((p) => !/\.(wsz|eqf)$/i.test(p));
      if (wszPaths.length) await handleImportWsz(wszPaths[0]);
      for (const ep of eqfPaths) await handleImportEqf(ep);
      if (!audioPaths.length) return;
      const tracks = await bridge.registerDroppedPaths(audioPaths);
      if (tracks?.length) appendTracks(tracks, true);
      else showToast('No supported audio files found');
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

      if (e.altKey && e.key.toLowerCase() === 'v') {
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
        }
        return;
      }
      if (cmd === 'play-pause') togglePlayPause();
      else if (cmd === 'prev') playPreviousTrack();
      else if (cmd === 'next') playNextTrack();
      else if (cmd === 'mute') toggleMute();
      else if (cmd === 'stop') stopPlayback();
      else if (cmd === 'toggle-shade') setShadeMode(!deckPrefs.shaded);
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
        bridge.saveDeckPrefs(patch);
        applyAccentColor();
        renderPanelsAndChrome();
        if (typeof kickVisualizer === 'function') kickVisualizer();
      }
    };

    if (bridge.onMirror) {
      bridge.onMirror((m) => {
        if (!m || !m.hasTrack || isAudioPlaying()) return;
        remoteMirror = m;
        if (state && state.tracks?.length) {
          state.isPlaying = Boolean(m.isPlaying);
          state.currentTime = Number(m.currentTime) || 0;
          if (typeof m.currentIndex === 'number' && m.currentIndex >= 0 && m.currentIndex < state.tracks.length) {
            state.currentIndex = m.currentIndex;
          }
          renderAll();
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
    buildEqSliders();
    wireEvents();
    wireIpcListeners();

    const initData = await bridge.getInit();
    mySenderId = initData.senderId;
    if (initData.settings) desktopSettings = Object.assign(desktopSettings, initData.settings);
    if (initData.deckPrefs) deckPrefs = Object.assign(deckPrefs, initData.deckPrefs);
    window.__deckPrefsHydrated = deckPrefs;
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
})();
