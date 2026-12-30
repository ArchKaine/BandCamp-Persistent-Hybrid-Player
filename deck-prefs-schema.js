'use strict';

const DEFAULT_DECK_PREFS = {
  width: 820,
  height: 560,
  shaded: false,
  alwaysOnTop: false,
  eqOpen: false,
  queueOpen: true,
  lyricsOpen: false,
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
  contextVideoDisableGlue: true,
  gapless: true,
  crossfadeSec: 0,
  crossfadeBpmSync: false,
  wszSkin: null,
  genreOverrides: {},
  analysisOpen: false,
  analysisPeakHold: true,
  analysisSmoothing: 0.72,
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
  autoDjSessionLearning: true,
  circadianDjEnabled: true,
  circadianDjStrength: 0.35,
  cleanExemptArtists: [],
  forgottenMinPlays: 3,
  forgottenMinDays: 60,
  hygieneCheckGenre: true,
  hygieneCheckRg: true,
  hygieneCheckDupArtists: true,
  performanceProfile: 'auto',
  lowSpecMode: 'auto',
  autoAnalyzeOnPlay: true,
  autoAnalyzeOnLoad: false,
  autoAnalyzeDR: true,
  autoAnalyzeBpmKey: true,
  autoAnalyzeSpectrum: true,
  autoAnalyzeDelaySec: 5,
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

function sanitizeCleanExemptArtists(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const norm = String(item || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 200);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
    if (out.length >= 500) break;
  }
  return out;
}

function sanitizeWszSkin(val) {
  if (val === null) return null;
  if (!val || typeof val !== 'object' || Array.isArray(val)) return undefined;
  const out = {};
  if (typeof val.name === 'string') out.name = val.name.slice(0, 200);
  if (val.pledit && typeof val.pledit === 'object' && !Array.isArray(val.pledit)) {
    const p = {};
    for (const [k, v] of Object.entries(val.pledit)) {
      if (typeof k === 'string' && typeof v === 'string') p[k.slice(0, 40)] = v.slice(0, 80);
    }
    out.pledit = p;
  }
  if (Array.isArray(val.visColors)) {
    out.visColors = val.visColors.filter((c) => typeof c === 'string').slice(0, 32).map((c) => c.slice(0, 40));
  }
  return out;
}

function sanitizeGenreOverrides(val) {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return undefined;
  const out = {};
  let count = 0;
  for (const [k, v] of Object.entries(val)) {
    if (typeof k === 'string' && typeof v === 'string' && k.trim() && v.trim()) {
      out[k.trim().slice(0, 120)] = v.trim().slice(0, 120);
      if (++count >= 500) break;
    }
  }
  return out;
}

function applyDeckPrefsPatch(target, patch) {
  if (!target || !patch || typeof patch !== 'object') return target;
  const clampNum = (v, lo, hi, round = false) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    const c = Math.max(lo, Math.min(hi, n));
    return round ? Math.round(c) : c;
  };
  if (typeof patch.eqOpen === 'boolean') target.eqOpen = patch.eqOpen;
  if (typeof patch.queueOpen === 'boolean') target.queueOpen = patch.queueOpen;
  if (typeof patch.lyricsOpen === 'boolean') target.lyricsOpen = patch.lyricsOpen;
  if (typeof patch.videoOpen === 'boolean') target.videoOpen = patch.videoOpen;
  if (typeof patch.videoAutoPauseViz === 'boolean') target.videoAutoPauseViz = patch.videoAutoPauseViz;
  if (typeof patch.webVideoQuality === 'string' && ['auto', '1080p', '720p', '480p', 'audio'].includes(patch.webVideoQuality)) {
    target.webVideoQuality = patch.webVideoQuality;
  }
  if (typeof patch.sponsorBlockEnabled === 'boolean') target.sponsorBlockEnabled = patch.sponsorBlockEnabled;
  if (Array.isArray(patch.sponsorBlockCategories)) {
    const allowedSb = new Set(['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'music_offtopic', 'filler']);
    target.sponsorBlockCategories = [...new Set(patch.sponsorBlockCategories.map((c) => String(c || '').trim()).filter((c) => allowedSb.has(c)))];
  }
  if (typeof patch.adBlockEnabled === 'boolean') target.adBlockEnabled = patch.adBlockEnabled;
  if (typeof patch.videoAudioDelayMs === 'number') {
    const v = clampNum(patch.videoAudioDelayMs, 0, 500, true);
    if (v !== null) target.videoAudioDelayMs = v;
  }
  if (typeof patch.contextDspAutoSwitch === 'boolean') target.contextDspAutoSwitch = patch.contextDspAutoSwitch;
  if (typeof patch.contextMusicEqPreset === 'string') target.contextMusicEqPreset = patch.contextMusicEqPreset.trim().slice(0, 120);
  if (typeof patch.contextVideoEqPreset === 'string') target.contextVideoEqPreset = patch.contextVideoEqPreset.trim().slice(0, 120);
  if (typeof patch.contextVideoBypassCrossfeed === 'boolean') target.contextVideoBypassCrossfeed = patch.contextVideoBypassCrossfeed;
  if (typeof patch.contextVideoDisableGlue === 'boolean') target.contextVideoDisableGlue = patch.contextVideoDisableGlue;
  if (typeof patch.gapless === 'boolean') target.gapless = patch.gapless;
  if (typeof patch.crossfadeSec === 'number' && Number.isFinite(patch.crossfadeSec)) {
    target.crossfadeSec = Math.round(Math.max(0, Math.min(10, patch.crossfadeSec)) * 2) / 2;
  }
  if (typeof patch.crossfadeBpmSync === 'boolean') target.crossfadeBpmSync = patch.crossfadeBpmSync;
  if ('wszSkin' in patch) {
    const cleanSkin = sanitizeWszSkin(patch.wszSkin);
    if (cleanSkin !== undefined) target.wszSkin = cleanSkin;
  }
  if ('genreOverrides' in patch) {
    const cleanOv = sanitizeGenreOverrides(patch.genreOverrides);
    if (cleanOv !== undefined) target.genreOverrides = cleanOv;
  }
  if (typeof patch.analysisOpen === 'boolean') target.analysisOpen = patch.analysisOpen;
  if (typeof patch.analysisPeakHold === 'boolean') target.analysisPeakHold = patch.analysisPeakHold;
  if (typeof patch.analysisSmoothing === 'number') {
    const v = clampNum(patch.analysisSmoothing, 0, 0.95);
    if (v !== null) target.analysisSmoothing = v;
  }
  if (typeof patch.autoDjBatchSize === 'number') {
    const v = clampNum(patch.autoDjBatchSize, 1, 10, true);
    if (v !== null) target.autoDjBatchSize = v;
  }
  if (typeof patch.autoDjSeedAnchor === 'number') {
    const v = clampNum(patch.autoDjSeedAnchor, 0, 1);
    if (v !== null) target.autoDjSeedAnchor = v;
  }
  if (typeof patch.autoDjDiversity === 'number') {
    const v = clampNum(patch.autoDjDiversity, 0, 1);
    if (v !== null) target.autoDjDiversity = v;
  }
  if (typeof patch.autoDjVariety === 'number') {
    const v = clampNum(patch.autoDjVariety, 0, 1);
    if (v !== null) target.autoDjVariety = v;
  }
  if (typeof patch.autoDjNeighborWeight === 'number') {
    const v = clampNum(patch.autoDjNeighborWeight, 0, 1);
    if (v !== null) target.autoDjNeighborWeight = v;
  }
  if (typeof patch.autoDjArtistCooldown === 'number') {
    const v = clampNum(patch.autoDjArtistCooldown, 0, 30, true);
    if (v !== null) target.autoDjArtistCooldown = v;
  }
  if (typeof patch.autoDjEraMatch === 'boolean') target.autoDjEraMatch = patch.autoDjEraMatch;
  if (typeof patch.autoDjLoudnessMatch === 'boolean') target.autoDjLoudnessMatch = patch.autoDjLoudnessMatch;
  if (typeof patch.autoDjTempoMatch === 'number') {
    const v = clampNum(patch.autoDjTempoMatch, 0, 1);
    if (v !== null) target.autoDjTempoMatch = v;
  }
  if (typeof patch.autoDjHarmonicMatch === 'number') {
    const v = clampNum(patch.autoDjHarmonicMatch, 0, 1);
    if (v !== null) target.autoDjHarmonicMatch = v;
  }
  if (typeof patch.autoDjTrackCooldownHours === 'number') {
    const v = clampNum(patch.autoDjTrackCooldownHours, 0, 720, true);
    if (v !== null) target.autoDjTrackCooldownHours = v;
  }
  if (typeof patch.autoDjSessionLearning === 'boolean') target.autoDjSessionLearning = patch.autoDjSessionLearning;
  if (typeof patch.circadianDjEnabled === 'boolean') target.circadianDjEnabled = patch.circadianDjEnabled;
  if (typeof patch.circadianDjStrength === 'number') {
    const v = clampNum(patch.circadianDjStrength, 0, 1);
    if (v !== null) target.circadianDjStrength = v;
  }
  if (typeof patch.forgottenMinPlays === 'number') {
    const v = clampNum(patch.forgottenMinPlays, 1, 50, true);
    if (v !== null) target.forgottenMinPlays = v;
  }
  if (typeof patch.forgottenMinDays === 'number') {
    const v = clampNum(patch.forgottenMinDays, 7, 730, true);
    if (v !== null) target.forgottenMinDays = v;
  }
  if (typeof patch.hygieneCheckGenre === 'boolean') target.hygieneCheckGenre = patch.hygieneCheckGenre;
  if (typeof patch.hygieneCheckRg === 'boolean') target.hygieneCheckRg = patch.hygieneCheckRg;
  if (typeof patch.hygieneCheckDupArtists === 'boolean') target.hygieneCheckDupArtists = patch.hygieneCheckDupArtists;
  if (typeof patch.autoAnalyzeOnPlay === 'boolean') target.autoAnalyzeOnPlay = patch.autoAnalyzeOnPlay;
  if (['auto', 'low', 'balanced', 'high'].includes(patch.performanceProfile)) target.performanceProfile = patch.performanceProfile;
  if (['auto', 'on', 'off'].includes(patch.lowSpecMode)) target.lowSpecMode = patch.lowSpecMode;
  if (typeof patch.autoAnalyzeOnLoad === 'boolean') target.autoAnalyzeOnLoad = patch.autoAnalyzeOnLoad;
  if (typeof patch.autoAnalyzeDR === 'boolean') target.autoAnalyzeDR = patch.autoAnalyzeDR;
  if (typeof patch.autoAnalyzeBpmKey === 'boolean') target.autoAnalyzeBpmKey = patch.autoAnalyzeBpmKey;
  if (typeof patch.autoAnalyzeSpectrum === 'boolean') target.autoAnalyzeSpectrum = patch.autoAnalyzeSpectrum;
  if (typeof patch.autoAnalyzeDelaySec === 'number') {
    const v = clampNum(patch.autoAnalyzeDelaySec, 1, 120, true);
    if (v !== null) target.autoAnalyzeDelaySec = v;
  }
  if (['spectrum', 'mirror', 'scope', 'off'].includes(patch.vizMode)) {
    target.vizMode = patch.vizMode;
  }
  if (typeof patch.peakHold === 'boolean') target.peakHold = patch.peakHold;
  if (typeof patch.adaptiveAccent === 'boolean') target.adaptiveAccent = patch.adaptiveAccent;
  if (['sync-browser', 'accent-only', 'static'].includes(patch.themeMode)) target.themeMode = patch.themeMode;
  if (typeof patch.themePreset === 'string' && patch.themePreset.trim()) target.themePreset = patch.themePreset.trim();
  if (typeof patch.themeLocked === 'boolean') target.themeLocked = patch.themeLocked;
  if (typeof patch.exclusiveAudioSync === 'boolean') target.exclusiveAudioSync = patch.exclusiveAudioSync;
  if (typeof patch.libraryOpen === 'boolean') target.libraryOpen = patch.libraryOpen;
  if (typeof patch.libraryHeight === 'number' && patch.libraryHeight >= 160 && patch.libraryHeight <= 1200) {
    target.libraryHeight = Math.round(patch.libraryHeight);
  }
  if (typeof patch.libraryView === 'string') target.libraryView = patch.libraryView;
  if (typeof patch.libraryArtist === 'string') target.libraryArtist = patch.libraryArtist;
  if (typeof patch.libraryAlbum === 'string') target.libraryAlbum = patch.libraryAlbum;
  if (typeof patch.librarySearch === 'string') target.librarySearch = patch.librarySearch;
  if (typeof patch.rememberLibrarySelection === 'boolean') target.rememberLibrarySelection = patch.rememberLibrarySelection;
  if (typeof patch.audioSinkId === 'string') target.audioSinkId = patch.audioSinkId;
  if (['off', 'track', 'album'].includes(patch.replayGainMode)) target.replayGainMode = patch.replayGainMode;
  if (typeof patch.replayGainPreamp === 'number' && patch.replayGainPreamp >= -12 && patch.replayGainPreamp <= 12) {
    target.replayGainPreamp = patch.replayGainPreamp;
  }
  if (typeof patch.replayGainUntaggedPreamp === 'number' && patch.replayGainUntaggedPreamp >= -12 && patch.replayGainUntaggedPreamp <= 12) {
    target.replayGainUntaggedPreamp = patch.replayGainUntaggedPreamp;
  }
  if (typeof patch.replayGainPreventClip === 'boolean') target.replayGainPreventClip = patch.replayGainPreventClip;
  if (Array.isArray(patch.cleanExemptArtists)) {
    target.cleanExemptArtists = sanitizeCleanExemptArtists(patch.cleanExemptArtists);
  }
  return target;
}

module.exports = {
  DEFAULT_DECK_PREFS,
  sanitizeCleanExemptArtists,
  sanitizeWszSkin,
  sanitizeGenreOverrides,
  applyDeckPrefsPatch
};
