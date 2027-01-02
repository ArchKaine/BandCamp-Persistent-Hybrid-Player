'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  DEFAULT_DECK_PREFS,
  sanitizeCleanExemptArtists,
  sanitizeWszSkin,
  sanitizeGenreOverrides,
  applyDeckPrefsPatch
} = require('../deck-prefs-schema');

const {
  normalizeArtistKey,
  getPrimaryArtistKey,
  isArtistCleanExempt,
  hasSpectralShelf16k,
  parseCamelot,
  camelotCompat,
  tempoCompat,
  buildEqualPowerCurves,
  computeBpmCrossfadePlan,
  computeWaveformMarkers
} = require('../autodj-core');

const { getDbManager, closeAllDbs } = require('../db-manager');
const { PluginManager } = require('../plugin-manager');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

test('deck-prefs-schema: sanitizes and clamps all prefs cleanly', () => {
  const state = { ...DEFAULT_DECK_PREFS };
  applyDeckPrefsPatch(state, {
    crossfadeSec: 4.3,
    crossfadeBpmSync: true,
    gapless: false,
    autoDjBatchSize: 99,
    autoDjSeedAnchor: 1.5,
    autoDjArtistCooldown: -5,
    circadianDjStrength: 0.55,
    lyricsOpen: true,
    wszSkin: { name: 'Classic', pledit: { normal: '#fff', bad: 123 }, visColors: ['#0f0', 42] },
    genreOverrides: { '  Metal  ': 'Rock', bad: 123 },
    cleanExemptArtists: ["  Dragon's   Forge ", "dragon's forge", '', 'Synth Artist'],
    vizMode: 'butterchurn' // removed mode should be rejected
  });

  assert.equal(state.crossfadeSec, 4.5);
  assert.equal(state.crossfadeBpmSync, true);
  assert.equal(state.gapless, false);
  assert.equal(state.autoDjBatchSize, 10);
  assert.equal(state.autoDjSeedAnchor, 1);
  assert.equal(state.autoDjArtistCooldown, 0);
  assert.equal(state.circadianDjStrength, 0.55);
  assert.equal(state.lyricsOpen, true);
  assert.deepEqual(state.wszSkin, { name: 'Classic', pledit: { normal: '#fff' }, visColors: ['#0f0'] });
  assert.deepEqual(state.genreOverrides, { Metal: 'Rock' });
  assert.deepEqual(state.cleanExemptArtists, ["dragon's forge", 'synth artist']);
  assert.equal(state.vizMode, 'spectrum');

  applyDeckPrefsPatch(state, { wszSkin: null });
  assert.equal(state.wszSkin, null);
  assert.equal(DEFAULT_DECK_PREFS.lowSpecMode, 'auto');
  applyDeckPrefsPatch(state, { lowSpecMode: 'on' });
  assert.equal(state.lowSpecMode, 'on');
  applyDeckPrefsPatch(state, { lowSpecMode: 'off' });
  assert.equal(state.lowSpecMode, 'off');
  applyDeckPrefsPatch(state, { lowSpecMode: 'turbo-invalid' });
  assert.equal(state.lowSpecMode, 'off');
  assert.deepEqual(sanitizeCleanExemptArtists('not-an-array'), []);
  assert.equal(sanitizeWszSkin(['bad']), undefined);
  assert.equal(sanitizeGenreOverrides(null), undefined);
});

test('autodj-core: artist normalization & Clean Masters exemptions', () => {
  const exempt = new Set([getPrimaryArtistKey("Dragon's Forge")]);
  assert.equal(normalizeArtistKey("  Dragon's   Forge "), "dragon's forge");
  assert.equal(getPrimaryArtistKey("Dragon's Forge feat. Guest Vocalist"), "dragon's forge");
  assert.equal(getPrimaryArtistKey("Dragon's Forge (ft. Someone)"), "dragon's forge");

  assert.equal(isArtistCleanExempt(exempt, "Dragon's Forge", ''), true);
  assert.equal(isArtistCleanExempt(exempt, "DRAGON'S   FORGE", ''), true);
  assert.equal(isArtistCleanExempt(exempt, "Dragon's Forge feat. Alice", ''), true);
  assert.equal(isArtistCleanExempt(exempt, 'Guest Solo', "Dragon's Forge"), true);
  assert.equal(isArtistCleanExempt(exempt, 'Unrelated Artist', ''), false);
});

test('autodj-core: spectral shelf detection handles all field names', () => {
  assert.equal(hasSpectralShelf16k({ spectralStatus: 'shelf-16k' }), true);
  assert.equal(hasSpectralShelf16k({ specStatus: 'fake' }), true);
  assert.equal(hasSpectralShelf16k({ spectralCutoffKhz: 16 }), true);
  assert.equal(hasSpectralShelf16k({ spectralStatus: 'clean', spectralCutoffKhz: 22 }), false);
  assert.equal(hasSpectralShelf16k({ spectralStatus: 'shelf-19k', spectralCutoffKhz: 19 }), false);
});

test('autodj-core: Camelot harmonic wheel and tempo compatibility', () => {
  assert.deepEqual(parseCamelot('8a'), { n: 8, mode: 'A' });
  assert.equal(parseCamelot('13A'), null);
  assert.equal(camelotCompat('8A', '8A'), 1.0);
  assert.equal(camelotCompat('8A', '8B'), 0.85);
  assert.equal(camelotCompat('12A', '1A'), 0.85);
  assert.equal(camelotCompat('1A', '6B'), -0.35);

  assert.equal(tempoCompat(120, 122), 1.0);
  assert.equal(tempoCompat(120, 60), 1.0);   // half-time
  assert.equal(tempoCompat(90, 180), 1.0);   // double-time
  assert.equal(tempoCompat(100, 145), -0.35);
});

test('autodj-core: equal-power crossfade curves preserve constant power', () => {
  const { outCurve, inCurve } = buildEqualPowerCurves(64);
  assert.equal(outCurve.length, 64);
  assert.equal(inCurve.length, 64);
  assert.ok(Math.abs(outCurve[0] - 1.0) < 1e-6);
  assert.ok(Math.abs(outCurve[63] - 0.0) < 1e-6);
  assert.ok(Math.abs(inCurve[0] - 0.0) < 1e-6);
  assert.ok(Math.abs(inCurve[63] - 1.0) < 1e-6);
  for (let i = 0; i < 64; i++) {
    const power = outCurve[i] * outCurve[i] + inCurve[i] * inCurve[i];
    assert.ok(Math.abs(power - 1.0) < 1e-5, `power drift at step ${i}: ${power}`);
  }
});

test('autodj-core: BPM crossfade planner matches close/half-time tempos and shortens clashes', () => {
  const close = computeBpmCrossfadePlan(126, 122, 5);
  assert.equal(close.matched, true);
  assert.equal(close.clash, false);
  assert.equal(close.fadeSec, 5);
  assert.ok(close.startRate > 1.02 && close.startRate < 1.04);

  const halfTime = computeBpmCrossfadePlan(140, 72, 4);
  assert.equal(halfTime.matched, true);
  assert.ok(halfTime.startRate < 1.0 && halfTime.startRate > 0.96);

  const clash = computeBpmCrossfadePlan(85, 138, 6);
  assert.equal(clash.matched, false);
  assert.equal(clash.clash, true);
  assert.equal(clash.fadeSec, 1.5);
  assert.equal(clash.startRate, 1.0);

  const missing = computeBpmCrossfadePlan(null, 120, 4);
  assert.equal(missing.matched, false);
  assert.equal(missing.fadeSec, 4);
});

test('autodj-core: waveform markers detect dead-air outro, crossfade trigger, A-B loop, and bookmark', () => {
  const peaks = [...Array(90).fill(0.7), ...Array(10).fill(0.01)]; // last 10% silent -> 20s on a 200s track
  const m = computeWaveformMarkers({
    peaks,
    duration: 200,
    crossfadeSec: 5,
    abA: 40,
    abB: 80,
    bookmarkTime: 100
  });
  assert.ok(m.deadAirStartPct !== null && m.deadAirStartPct < 0.95);
  assert.ok(m.xfStartPct !== null && m.xfStartPct < m.deadAirStartPct);
  assert.equal(m.abAPct, 0.2);
  assert.equal(m.abBPct, 0.4);
  assert.equal(m.bookmarkPct, 0.5);
});

test('db-manager: populates dr/spec_status/mtime columns and backfills schema v1 -> v2', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-db-test-'));
  try {
    const dbm = getDbManager(tmpDir);
    const track = {
      path: '/music/dragons-forge/track1.flac',
      artist: "Dragon's Forge",
      album: 'Embers',
      title: 'Anvil Song',
      genre: 'Metal',
      year: 2025,
      duration: 215,
      bitrate: 1024,
      format: 'flac',
      playCount: 7,
      drScore: 11,
      bpm: 128,
      camelot: '8A',
      lufs: -11.4,
      truePeak: -0.6,
      lra: 6.2,
      crestFactor: 10.8,
      spectralStatus: 'shelf-16k',
      mtimeMs: 1735000000000,
      size: 28000000
    };
    dbm.saveLibraryState({
      watchDirs: ['/music'],
      tracks: { [track.path]: track },
      playlists: [],
      smartPlaylists: [],
      lastScanAt: 1735000000123
    });

    const row = dbm.db.prepare('SELECT plays, dr, spec_status, mtime FROM tracks WHERE path = ?').get(track.path);
    assert.equal(row.plays, 7);
    assert.equal(row.dr, 11);
    assert.equal(row.spec_status, 'shelf-16k');
    assert.equal(row.mtime, 1735000000000);

    // Simulate a legacy v1 DB with NULL columns and verify v2 migration backfills them from raw_json
    dbm.db.prepare('UPDATE tracks SET plays = 0, dr = NULL, spec_status = NULL, mtime = NULL WHERE path = ?').run(track.path);
    dbm.setMeta('schema_version', '1');
    dbm._migrateSchemaColumnsIfNeeded();
    const migrated = dbm.db.prepare('SELECT plays, dr, spec_status, mtime FROM tracks WHERE path = ?').get(track.path);
    assert.equal(migrated.plays, 7);
    assert.equal(migrated.dr, 11);
    assert.equal(migrated.spec_status, 'shelf-16k');
    assert.equal(migrated.mtime, 1735000000000);
    assert.equal(dbm.getMeta('schema_version'), '2');

    // Waveform cache round-trip
    assert.equal(dbm.saveWaveform(track.path, [0.1, 0.5, 0.9, 0.02]), true);
    assert.deepEqual(dbm.getWaveform(track.path), [0.1, 0.5, 0.9, 0.02]);
  } finally {
    closeAllDbs();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('static invariants: deckPrefs parity & preload bridge coverage', () => {
  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  const prefsJs = fs.readFileSync(path.join(ROOT, 'prefs-ui.js'), 'utf8');
  const dpJs = fs.readFileSync(path.join(ROOT, 'deck-preload.js'), 'utf8');

  // Every deckPrefs default in deck.js must exist in DEFAULT_DECK_PREFS
  const block = deckJs.match(/let deckPrefs = \{([\s\S]*?)\n  \};/)?.[1] || '';
  const deckKeys = [...block.matchAll(/^\s*([A-Za-z0-9_]+)\s*:/gm)].map((m) => m[1]);
  assert.ok(deckKeys.length >= 40);
  for (const k of deckKeys) {
    assert.ok(k in DEFAULT_DECK_PREFS, `deckPrefs.${k} missing from DEFAULT_DECK_PREFS`);
  }

  // Every bridge.<method> call in deck.js and prefs-ui.js must exist on deck-preload.js
  const topMethods = new Set([...dpJs.matchAll(/^\s{2}([A-Za-z0-9_]+)\s*[:(]/gm)].map((m) => m[1]));
  for (const [name, txt] of [['deck.js', deckJs], ['prefs-ui.js', prefsJs]]) {
    for (const m of txt.matchAll(/bridge\.([A-Za-z0-9_]+)/g)) {
      assert.ok(topMethods.has(m[1]), `Missing bridge.${m[1]} in deck-preload.js (referenced in ${name})`);
    }
  }
});

test('bundled-plugins: all 15 bundled plugins have valid manifests, stylesheets, and syntax-checked entry scripts', () => {
  const expected = [
    'auto-dj-cockpit',
    'camelot-wheel',
    'collection-stats',
    'command-palette',
    'coyote-v3-ble',
    'crate-digger',
    'device-dsp-profiles',
    'library-health',
    'milkdrop-studio',
    'playback-macros',
    'rig-profiles',
    'smart-crates',
    'speaker-matrix',
    'true-peak-meter',
    'vu-meter'
  ];
  const bundledDir = path.join(ROOT, 'bundled-plugins');
  const dirs = fs.readdirSync(bundledDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  assert.deepEqual(dirs, expected);

  for (const id of expected) {
    const dir = path.join(bundledDir, id);
    const manifestPath = path.join(dir, 'manifest.json');
    assert.ok(fs.existsSync(manifestPath), `Missing manifest.json for ${id}`);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(manifest.id, id);
    assert.ok(manifest.name && manifest.version && manifest.main);

    const mainPath = path.join(dir, manifest.main);
    assert.ok(fs.existsSync(mainPath), `Missing entry script ${manifest.main} for ${id}`);
    const code = fs.readFileSync(mainPath, 'utf8');
    assert.doesNotThrow(() => new vm.Script(code, { filename: mainPath }));

    if (manifest.style) {
      const stylePath = path.join(dir, manifest.style);
      assert.ok(fs.existsSync(stylePath), `Missing stylesheet ${manifest.style} for ${id}`);
      assert.ok(fs.readFileSync(stylePath, 'utf8').trim().length > 0, `Empty stylesheet ${manifest.style} for ${id}`);
    }
  }
});

test('plugin-manager: seeds bundled plugins once, auto-upgrades on semver bump, and respects user edits & uninstalls', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-plugins-test-'));
  try {
    const dbm = getDbManager(tmpDir);
    const bundledDir = path.join(ROOT, 'bundled-plugins');

    // First launch seeds all 15 bundled plugins
    const pm1 = new PluginManager({ configDir: tmpDir, bundledDir, getDb: () => dbm });
    const list1 = pm1.listForRenderer();
    assert.equal(list1.length, 15);
    assert.ok(list1.every((p) => p.valid && p.enabled));

    // User modifies one plugin at same version — re-instantiating must NOT overwrite it
    const editedPath = path.join(tmpDir, 'plugins', 'command-palette', 'index.js');
    const marker = '// USER-EDIT-PRESERVED\n';
    fs.writeFileSync(editedPath, marker + fs.readFileSync(editedPath, 'utf8'), 'utf8');

    // Older installed bundled version — re-instantiating MUST auto-upgrade it
    const vuManifestPath = path.join(tmpDir, 'plugins', 'vu-meter', 'manifest.json');
    const vuManifest = JSON.parse(fs.readFileSync(vuManifestPath, 'utf8'));
    const bundledVuVersion = vuManifest.version;
    vuManifest.version = '1.0.0';
    fs.writeFileSync(vuManifestPath, JSON.stringify(vuManifest, null, 2), 'utf8');

    new PluginManager({ configDir: tmpDir, bundledDir, getDb: () => dbm });
    assert.ok(fs.readFileSync(editedPath, 'utf8').startsWith(marker));
    assert.equal(JSON.parse(fs.readFileSync(vuManifestPath, 'utf8')).version, bundledVuVersion);

    // User uninstalls one plugin — re-instantiating must NOT resurrect it
    const uninst = pm1.uninstall('true-peak-meter');
    assert.equal(uninst.ok, true);
    assert.equal(fs.existsSync(path.join(tmpDir, 'plugins', 'true-peak-meter')), false);
    const pm3 = new PluginManager({ configDir: tmpDir, bundledDir, getDb: () => dbm });
    const idsAfter = pm3.listForRenderer().map((p) => p.id);
    assert.equal(idsAfter.includes('true-peak-meter'), false);
    assert.equal(idsAfter.length, 14);
  } finally {
    closeAllDbs();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('bundled-plugins: v5.0.2 API, Electron safety, lifecycle & perf invariants', () => {
  const bundledDir = path.join(ROOT, 'bundled-plugins');
  const dirs = fs.readdirSync(bundledDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const readPlugin = (id) => fs.readFileSync(path.join(bundledDir, id, 'index.js'), 'utf8');

  for (const id of dirs) {
    const code = readPlugin(id);
    assert.ok(!/resolvePaths/.test(code), `${id} must use resolveTracks instead of non-existent resolvePaths`);
    assert.ok(!/\b(?:window\.)?prompt\s*\(/.test(code), `${id} must not call unsupported Electron prompt()`);
    if (/library\?\.onUpdated/.test(code)) {
      assert.ok(/\bunmount\b/.test(code), `${id} subscribes to library.onUpdated and must register unmount cleanup`);
    }
  }

  const cw = readPlugin('camelot-wheel');
  assert.ok(cw.includes('getCurrentTrack'), 'camelot-wheel must read OmniDeckDSP.getCurrentTrack()');
  assert.ok(!/#np-title|#track-title|getElementById\(['"](?:np-title|track-title)['"]\)/.test(cw), 'camelot-wheel must not rely on removed #np-title/#track-title IDs');

  const cd = readPlugin('crate-digger');
  for (const f of ['playCount', 'drScore', 'trackNo']) {
    assert.ok(cd.includes(f), `crate-digger must read real library field ${f}`);
  }

  const sc = readPlugin('smart-crates');
  for (const f of ['drScore', 'bpmMin', 'bpmMax']) {
    assert.ok(sc.includes(f), `smart-crates must support ${f}`);
  }

  const lh = readPlugin('library-health');
  assert.ok(lh.includes('hasSpectralShelf16k') && lh.includes('spectralCutoffKhz'), 'library-health must check hasSpectralShelf16k / spectralCutoffKhz');

  const vu = readPlugin('vu-meter');
  assert.ok(vu.includes('ResizeObserver'), 'vu-meter must use ResizeObserver');
  assert.ok(vu.includes('document.hidden'), 'vu-meter must pause when document.hidden');
  assert.ok(vu.includes('peakDb'), 'vu-meter must measure true peakDb in PPM mode');
  const drawBody = vu.slice(vu.indexOf('function drawMeter('));
  assert.ok(!drawBody.includes('getBoundingClientRect'), 'vu-meter drawMeter/tick must not call getBoundingClientRect per frame');

  const pm = readPlugin('playback-macros');
  assert.ok(pm.includes('dsp-stop-after-btn'), 'playback-macros must sync with #dsp-stop-after-btn');

  const rp = readPlugin('rig-profiles');
  assert.ok(rp.includes('omnideck:dsp-updated') && /\bunmount\b/.test(rp), 'rig-profiles must sync on omnideck:dsp-updated and define unmount');

  const ddsp = readPlugin('device-dsp-profiles');
  assert.ok(ddsp.includes('renderSeq') && ddsp.includes('container.isConnected'), 'device-dsp-profiles must guard async render()');

  const cmdp = readPlugin('command-palette');
  assert.ok(cmdp.includes("querySelectorAll('.od-cmdp-backdrop')"), 'command-palette must clean up stale backdrops on hot-reload');
});

test('auto-updater config: package.json publish block, version bump, and CI metadata', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '5.0.3');
  assert.ok(pkg.dependencies && pkg.dependencies['electron-updater'], 'electron-updater missing from dependencies');
  assert.ok(Array.isArray(pkg.build?.publish) && pkg.build.publish.length >= 1, 'build.publish missing');
  const ghPub = pkg.build.publish.find((p) => p.provider === 'github');
  assert.deepEqual(ghPub, {
    provider: 'github',
    owner: 'ArchKaine',
    repo: 'BandCamp-Persistent-Hybrid-Player'
  });

  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-release.yml'), 'utf8');
  assert.ok(wf.includes('dist/*.yml'), 'CI workflow missing dist/*.yml');
  assert.ok(wf.includes('dist/*.blockmap'), 'CI workflow missing dist/*.blockmap');
  assert.ok(wf.includes('--publish never'), 'CI workflow missing --publish never');
});

test('track timing invariants: library enrichment, durationchange, and unified timing helper', () => {
  const libJs = fs.readFileSync(path.join(ROOT, 'library-manager.js'), 'utf8');
  const enrichBlock = libJs.match(/const enrichTracksFromIndex = \(tracks\) => \{[\s\S]*?\n    \};/)?.[0] || '';
  assert.ok(enrichBlock.includes('hit.duration') && enrichBlock.includes('tr.duration'), 'enrichTracksFromIndex must backfill duration');
  for (const field of ['bpm', 'camelot', 'lufs', 'drScore']) {
    assert.ok(enrichBlock.includes(`'${field}'`), `enrichTracksFromIndex must backfill ${field}`);
  }

  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  assert.ok(deckJs.includes("onActiveAudio('durationchange'"), 'deck.js must listen for durationchange');
  assert.ok(deckJs.includes('function getPlaybackTiming()'), 'deck.js must define getPlaybackTiming()');
  assert.ok(deckJs.includes('const { cur, dur } = getPlaybackTiming();'), 'updateTimeReadouts and Theater syncTime must use getPlaybackTiming()');
  assert.ok(deckJs.includes('window.__syncTheaterTime'), 'Theater Mode must expose __syncTheaterTime');
});

test('windows UI/perf invariants: safe CSS containment, resilient library scan, BSP panel guard, cached EQ rect', () => {
  const wsCss = fs.readFileSync(path.join(ROOT, 'workspace-layout.css'), 'utf8');
  assert.ok(!wsCss.includes('contain: strict'), 'workspace-layout.css must not use contain: strict');
  assert.ok(!wsCss.includes('will-change: contents'), 'workspace-layout.css must not use will-change: contents');

  const libMgr = fs.readFileSync(path.join(ROOT, 'library-manager.js'), 'utf8');
  assert.ok(libMgr.includes('isSymbolicLink()'), 'walkLibraryFiles must follow symlinks/junctions safely');
  assert.ok(libMgr.includes("require('./tag-engine')"), 'library-manager.js must use built-in tag-engine.js');
  assert.ok(libMgr.includes("require('./zip-utils')"), 'library-manager.js must use built-in zip-utils.js');
  assert.ok(libMgr.includes('needsTagUpgrade'), 'scanAll must re-tag fallback-indexed tracks');
  assert.ok(!/runPythonJson|PY_SCAN_SCRIPT|PY_TAG_IO_SCRIPT|PY_WRITE_REPLAYGAIN|runZipPy/.test(libMgr), 'library-manager.js must not retain Python runners');

  const mainJs = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  assert.ok(mainJs.includes("require('./tag-engine')"), 'main.js must use built-in tag-engine.js');
  assert.ok(mainJs.includes("require('./zip-utils')"), 'main.js must use built-in zip-utils.js');
  assert.ok(!/runPyJson|import mutagen|zipfile\.ZipFile/.test(mainJs), 'main.js must not invoke Python or mutagen');
  const pmJs = fs.readFileSync(path.join(ROOT, 'plugin-manager.js'), 'utf8');
  assert.ok(pmJs.includes("require('./zip-utils')"), 'plugin-manager.js must use built-in zip-utils.js');
  assert.ok(!/zipfile\.ZipFile|python-env/.test(pmJs), 'plugin-manager.js must not invoke Python');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('tag-engine.js'), 'package.json build.files must include tag-engine.js');
  assert.ok(pkg.build.files.includes('zip-utils.js'), 'package.json build.files must include zip-utils.js');
  assert.ok(!pkg.build.files.includes('python-env.js'), 'package.json build.files must not include removed python-env.js');

  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  assert.ok(deckJs.includes("const inBsp = document.body.classList.contains('ws-bsp-active');"), 'renderPanelsAndChrome must not toggle .hidden in BSP mode');
  const deckVisualsJs = fs.readFileSync(path.join(__dirname, '..', 'deck-visuals.js'), 'utf8');
  assert.ok((deckJs + '\n' + deckVisualsJs).includes('if (!fromRtaTick || eqCurveCachedW < 10 || eqCurveCachedH < 10)'), 'drawEqCurve must cache size across RTA ticks');
  assert.ok(deckJs.includes('function isEqPanelVisible()'), 'deck.js must define isEqPanelVisible()');
  assert.ok(!/eqRtaLastAt\s*<\s*32|vizLastFrameAt\s*<\s*32|analysisLastFrameAt\s*<\s*32/.test(deckJs), 'deck.js must NOT throttle rAF with 32ms frame-skip caps');

  const tpmJs = fs.readFileSync(path.join(ROOT, 'bundled-plugins/true-peak-meter/index.js'), 'utf8');
  assert.ok(!/now\s*-\s*lastFrameAt\s*<\s*33/.test(tpmJs), 'true-peak-meter must NOT throttle rAF with 33ms frame-skip cap');
  assert.ok(!/transition:\s*width/.test(tpmJs), 'true-peak-meter must NOT apply CSS width transitions fighting rAF');
  assert.ok(tpmJs.includes('clip-path: inset('), 'true-peak-meter must use GPU-composited clip-path fills');

  const libUi = fs.readFileSync(path.join(ROOT, 'library-ui.js'), 'utf8');
  assert.ok(libUi.includes('id="lib-add-folder"') && libUi.includes('id="lib-rescan-btn"'), 'library-ui.js must expose direct Add Folder and Rescan buttons');
  assert.ok(deckJs.includes('bridge.library.addDroppedPaths'), 'deck.js drop handler must route drops onto #library-panel to addDroppedPaths');
  assert.ok(libMgr.includes("ipcMain.handle('lib:add-dropped-paths'"), 'library-manager.js must register lib:add-dropped-paths IPC');
});

test('plugin-manager: auto-upgrades bundled plugins when version bumps without resurrecting uninstalled ones', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-plug-upg-'));
  try {
    const dbm = getDbManager(tmpDir);
    const fakeBundled = path.join(tmpDir, 'bundled');
    const pDir = path.join(fakeBundled, 'demo-plug');
    fs.mkdirSync(pDir, { recursive: true });
    fs.writeFileSync(path.join(pDir, 'manifest.json'), JSON.stringify({
      id: 'demo-plug', name: 'Demo', version: '1.0.0', main: 'index.js'
    }));
    fs.writeFileSync(path.join(pDir, 'index.js'), '// v1.0.0');

    // Initial seed at 1.0.0
    new PluginManager({ configDir: tmpDir, bundledDir: fakeBundled, getDb: () => dbm });
    const instJs = path.join(tmpDir, 'plugins', 'demo-plug', 'index.js');
    assert.equal(fs.readFileSync(instJs, 'utf8'), '// v1.0.0');

    // Same version with user edit stays untouched
    fs.writeFileSync(instJs, '// user-edit');
    new PluginManager({ configDir: tmpDir, bundledDir: fakeBundled, getDb: () => dbm });
    assert.equal(fs.readFileSync(instJs, 'utf8'), '// user-edit');

    // Bump bundled version to 1.0.1 -> auto-upgrades installed copy
    fs.writeFileSync(path.join(pDir, 'manifest.json'), JSON.stringify({
      id: 'demo-plug', name: 'Demo', version: '1.0.1', main: 'index.js'
    }));
    fs.writeFileSync(path.join(pDir, 'index.js'), '// v1.0.1');
    new PluginManager({ configDir: tmpDir, bundledDir: fakeBundled, getDb: () => dbm });
    assert.equal(fs.readFileSync(instJs, 'utf8'), '// v1.0.1');

    // Uninstall -> even bumping bundled to 1.0.2 must NOT resurrect it
    fs.rmSync(path.join(tmpDir, 'plugins', 'demo-plug'), { recursive: true, force: true });
    fs.writeFileSync(path.join(pDir, 'manifest.json'), JSON.stringify({
      id: 'demo-plug', name: 'Demo', version: '1.0.2', main: 'index.js'
    }));
    new PluginManager({ configDir: tmpDir, bundledDir: fakeBundled, getDb: () => dbm });
    assert.equal(fs.existsSync(path.join(tmpDir, 'plugins', 'demo-plug')), false);
  } finally {
    closeAllDbs();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('library-manager: walkLibraryFiles handles UV_DIRENT_UNKNOWN reparse points, symlinks, and errors', () => {
  const Module = require('node:module');
  const origLoad = Module._load;
  let libMod;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') {
      return {
        app: { getPath: (k) => `/fake/${k}` },
        dialog: {},
        shell: {},
        screen: {},
        BrowserWindow: { getAllWindows: () => [] },
        ipcMain: { handle: () => {} }
      };
    }
    return origLoad.apply(this, arguments);
  };
  try {
    delete require.cache[require.resolve('../library-manager')];
    libMod = require('../library-manager');
  } finally {
    Module._load = origLoad;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-walk-test-'));
  try {
    const subDir = path.join(tmpDir, 'Album');
    fs.mkdirSync(subDir);
    const flacPath = path.join(subDir, '01 - Song.flac');
    const aiffPath = path.join(subDir, '02 - Track.aiff');
    fs.writeFileSync(flacPath, 'x');
    fs.writeFileSync(aiffPath, 'x');

    // Simulate UV_DIRENT_UNKNOWN (OneDrive Files On-Demand / NTFS reparse point)
    const origReaddir = fs.readdirSync;
    fs.readdirSync = (dir, opts) => {
      const ents = origReaddir(dir, opts);
      if (path.resolve(dir) === path.resolve(tmpDir) && opts && opts.withFileTypes) {
        return ents.map((e) => ({
          name: e.name,
          isDirectory: () => false,
          isFile: () => false,
          isSymbolicLink: () => false
        }));
      }
      return ents;
    };
    const audioOut = [];
    const plOut = [];
    const errs = [];
    try {
      libMod.walkLibraryFiles(tmpDir, audioOut, plOut, new Set(), errs);
    } finally {
      fs.readdirSync = origReaddir;
    }
    assert.ok(audioOut.includes(flacPath), 'walkLibraryFiles must discover .flac inside UV_DIRENT_UNKNOWN directory');
    assert.ok(audioOut.includes(aiffPath), 'walkLibraryFiles must discover .aiff files');
    assert.equal(errs.length, 0);

    // Non-existent dir records error instead of throwing
    const errs2 = [];
    libMod.walkLibraryFiles(path.join(tmpDir, 'nope'), [], [], new Set(), errs2);
    assert.equal(errs2.length, 1);

    // UTF-16LE .library-ms XML with entities & OneDrive KnownFolder GUID
    const prevOneDrive = process.env.OneDrive;
    process.env.OneDrive = 'C:\\Users\\Test\\OneDrive';
    try {
      const xml = [
        '<?xml version="1.0" encoding="UTF-16"?>',
        '<libraryDescription>',
        '<searchConnectorDescriptionList>',
        '<searchConnectorDescription><simpleLocation><url>knownfolder:{A0C69A99-21C8-4671-8703-7934162FCF1D}</url></simpleLocation></searchConnectorDescription>',
        '<searchConnectorDescription><simpleLocation><url>file:///D:/My%20Music/Rock%20&amp;%20Roll</url></simpleLocation></searchConnectorDescription>',
        '<searchConnectorDescription><simpleLocation><url>file://NAS/Media/FLAC</url></simpleLocation></searchConnectorDescription>',
        '</searchConnectorDescriptionList>',
        '</libraryDescription>'
      ].join('\n');
      const utf16Buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, 'utf16le')]);
      const fakeApp = { getPath: () => 'C:\\Users\\Test\\Music' };
      const urls = libMod.parseWindowsLibraryMsUrls(utf16Buf, fakeApp);
      assert.deepEqual(urls, [
        path.join('C:\\Users\\Test\\OneDrive', 'Music'),
        'D:\\My Music\\Rock & Roll',
        '\\\\NAS\\Media\\FLAC'
      ]);
    } finally {
      if (prevOneDrive === undefined) delete process.env.OneDrive;
      else process.env.OneDrive = prevOneDrive;
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('zip-utils: inspects, extracts, parses .wsz, installs plugins, and blocks zip-slip', () => {
  const AdmZip = require('adm-zip');
  const {
    inspectAudioZip,
    extractAudioZip,
    parseWszSkin,
    extractPluginArchive,
    resolveSafeEntryPath
  } = require('../zip-utils');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-zip-test-'));
  try {
    // 1. Audio zip inspect + extract
    const albumZip = path.join(tmpDir, 'album.zip');
    const az = new AdmZip();
    az.addFile('01 - Intro.flac', Buffer.from('fakeflac'));
    az.addFile('cover.jpg', Buffer.from('fakejpg'));
    az.addFile('ignored.exe', Buffer.from('nope'));
    az.addFile('escape.flac', Buffer.from('bad'));
    az.getEntry('escape.flac').entryName = '../escape.flac';
    az.writeZip(albumZip);

    const info = inspectAudioZip(albumZip);
    assert.equal(info.ok, true);
    assert.equal(info.hasAudio, true);
    assert.equal(info.audioCount, 2);

    const dest = path.join(tmpDir, 'out');
    const extRes = extractAudioZip(albumZip, dest);
    assert.equal(extRes.ok, true);
    assert.equal(extRes.extracted, 2); // flac + jpg only (exe skipped, ../escape blocked)
    assert.equal(fs.existsSync(path.join(dest, '01 - Intro.flac')), true);
    assert.equal(fs.existsSync(path.join(dest, 'cover.jpg')), true);
    assert.equal(fs.existsSync(path.join(dest, 'ignored.exe')), false);
    assert.equal(fs.existsSync(path.join(tmpDir, 'escape.flac')), false);
    assert.equal(resolveSafeEntryPath(dest, '../../etc/passwd'), null);

    // 2. Winamp .wsz parser
    const wszPath = path.join(tmpDir, 'demo.wsz');
    const wz = new AdmZip();
    wz.addFile('Skin/PLEDIT.TXT', Buffer.from('[Text]\nNormal=#00ff00\nCurrent=#ffffff\n', 'latin1'));
    wz.addFile('Skin/VISCOLOR.TXT', Buffer.from('0,0,0\n255,128,0\n', 'latin1'));
    wz.writeZip(wszPath);
    const wsz = parseWszSkin(wszPath);
    assert.equal(wsz.ok, true);
    assert.equal(wsz.pledit.normal, '#00ff00');
    assert.deepEqual(wsz.visColors, ['#000000', '#ff8000']);

    // 3. Safe plugin archive install
    const goodPlug = path.join(tmpDir, 'good.odplugin');
    const pz = new AdmZip();
    pz.addFile('my-plug/manifest.json', Buffer.from(JSON.stringify({ id: 'my-plug', name: 'My Plug', version: '1.0.0', main: 'index.js' })));
    pz.addFile('my-plug/index.js', Buffer.from('// ok'));
    pz.writeZip(goodPlug);
    const plugsDest = path.join(tmpDir, 'plugins');
    const inst = extractPluginArchive(goodPlug, plugsDest);
    assert.equal(inst.ok, true);
    assert.equal(inst.id, 'my-plug');
    assert.equal(fs.existsSync(path.join(plugsDest, 'my-plug', 'index.js')), true);

    // 4. Reject unsafe plugin archive with traversal entry
    const badPlug = path.join(tmpDir, 'bad.odplugin');
    const bz = new AdmZip();
    bz.addFile('evil.js', Buffer.from('boom'));
    bz.getEntry('evil.js').entryName = '../evil.js';
    bz.writeZip(badPlug);
    const badInst = extractPluginArchive(badPlug, plugsDest);
    assert.equal(badInst.ok, false);
    assert.match(badInst.error, /unsafe path/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('tag-engine: reads, writes tags, cover art, and ReplayGain without Python', async () => {
  const { spawnSync } = require('node:child_process');
  const {
    getTagEngineStatus,
    scanAudioFiles,
    readTrackTags,
    writeTrackTags,
    writeReplayGainTags,
    extractEmbeddedArt
  } = require('../tag-engine');

  const st = getTagEngineStatus();
  assert.equal(st.ok, true);
  assert.equal(st.engine, 'native-js');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-tag-test-'));
  try {
    // 1x1 PNG test cover
    const pngPath = path.join(tmpDir, 'cover.png');
    const pngBuf = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    fs.writeFileSync(pngPath, pngBuf);

    const targets = [];
    for (const [name, args] of [
      ['sample.flac', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.3', '-c:a', 'flac']],
      ['sample.mp3', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.3', '-c:a', 'libmp3lame', '-b:a', '128k']]
    ]) {
      const outPath = path.join(tmpDir, name);
      const r = spawnSync('ffmpeg', [...args, outPath], { stdio: 'ignore' });
      if (r.status === 0 && fs.existsSync(outPath)) targets.push(outPath);
    }

    if (!targets.length) {
      // Minimal valid 128kbps 44.1kHz mono MPEG-1 Layer III frame (fallback when ffmpeg unavailable)
      const frame = Buffer.alloc(417);
      frame[0] = 0xff; frame[1] = 0xfb; frame[2] = 0x90; frame[3] = 0xc4;
      const mp3Path = path.join(tmpDir, 'fallback.mp3');
      fs.writeFileSync(mp3Path, Buffer.concat([frame, frame, frame, frame]));
      targets.push(mp3Path);
    }

    for (const fp of targets) {
      const wRes = await writeTrackTags({
        path: fp,
        tags: { title: 'Test Anthem', artist: "Dragon's Forge", album: 'Steel', genre: 'Metal', year: '2026', trackNo: '3' },
        artAction: 'set',
        artPath: pngPath
      });
      assert.equal(wRes.ok, true, `writeTrackTags failed for ${path.basename(fp)}: ${JSON.stringify(wRes.errors)}`);

      const rgRes = await writeReplayGainTags([{
        path: fp,
        rgTrackGain: -6.25,
        rgTrackPeak: 0.912345,
        rgAlbumGain: -5.5,
        rgAlbumPeak: 0.987654
      }]);
      assert.equal(rgRes[fp]?.ok, true, `writeReplayGainTags failed for ${path.basename(fp)}: ${rgRes[fp]?.error}`);

      const scanned = await scanAudioFiles([fp]);
      const meta = scanned[fp];
      assert.equal(meta.title, 'Test Anthem');
      assert.equal(meta.artist, "Dragon's Forge");
      assert.equal(meta.album, 'Steel');
      assert.equal(meta.genre, 'Metal');
      assert.equal(meta.year, '2026');
      assert.equal(meta.trackNo, '3');
      assert.equal(meta.hasArt, true);
      assert.ok(meta.rgTrackGain !== null && Math.abs(meta.rgTrackGain - (-6.25)) < 0.02, `rgTrackGain mismatch for ${path.basename(fp)}: ${meta.rgTrackGain}`);
      assert.ok(meta.rgAlbumGain !== null && Math.abs(meta.rgAlbumGain - (-5.5)) < 0.02, `rgAlbumGain mismatch for ${path.basename(fp)}: ${meta.rgAlbumGain}`);

      const readBack = await readTrackTags(fp);
      assert.equal(readBack.ok, true);
      assert.equal(readBack.tags.title, 'Test Anthem');
      assert.ok(readBack.artDataUrl && readBack.artDataUrl.startsWith('data:image/png;base64,'));

      const art = await extractEmbeddedArt(fp);
      assert.ok(art && art.mime === 'image/png' && art.buffer.length > 0);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('macOS invariants & packaging: lyrics bundle, tray, fullscreen, ffmpeg, app menu, open-file, Option keys', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('lyrics-window.html'), 'package.json build.files must include lyrics-window.html');
  assert.ok(pkg.build.files.includes('lyrics-preload.js'), 'package.json build.files must include lyrics-preload.js');
  assert.ok(pkg.scripts.check.includes('lyrics-preload.js'), 'scripts.check must include lyrics-preload.js');
  assert.ok(pkg.scripts.check.includes('lufs-worker.js'), 'scripts.check must include lufs-worker.js');

  const mainJs = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  assert.ok(mainJs.includes('nativeImage.createEmpty()'), 'main.js must resize macOS tray icon with nativeImage');
  assert.ok(mainJs.includes("if (process.platform !== 'darwin') {\n    tray.on('click'"), 'main.js must guard tray.on(click) for darwin');
  assert.ok(mainJs.includes('function hideWindowSafely('), 'main.js must define hideWindowSafely');
  assert.ok(mainJs.includes('mainWindow.isFullScreen()'), 'recordMainWindowSize must guard isFullScreen()');
  assert.ok(mainJs.includes('deckWindow.isFullScreen()'), 'deckWindow geometry/shade must guard isFullScreen()');
  assert.ok(mainJs.includes('function resolveMacAppBundleExecutable('), 'main.js must define resolveMacAppBundleExecutable');
  assert.ok(mainJs.includes("'aiff', 'aif', 'alac'"), 'deck:pick-audio-files must include aiff/aif/alac');
  assert.ok(!/spawn\('ffmpeg',/.test(mainJs), 'main.js must not hardcode bare spawn(ffmpeg)');
  assert.ok(mainJs.includes("downloadsWatcher.on('error'"), 'main.js must attach error handler to downloadsWatcher');
  assert.ok(mainJs.includes("accelerator: 'Command+,'"), 'macOS menu must include Preferences Command+,');
  assert.ok(mainJs.includes("{ role: 'close' }"), 'macOS Window menu must include close role');
  assert.ok(mainJs.includes("app.on('open-file'"), 'main.js must handle macOS Dock open-file');
  assert.ok(mainJs.includes("if (process.platform === 'darwin' && settings.openDeckOnStart)"), 'main.js must avoid minimized Dock tile on macOS launch when openDeckOnStart is true');

  const libMgr = fs.readFileSync(path.join(ROOT, 'library-manager.js'), 'utf8');
  assert.ok(!/spawn\('ffmpeg',/.test(libMgr), 'library-manager.js must not hardcode bare spawn(ffmpeg)');
  assert.ok(libMgr.includes('ffmpegBin: _resolveAnalysisFfmpeg()'), '_runLufsWorker must pass resolved ffmpegBin');
  assert.ok(libMgr.includes("ent.name === '__MACOSX'"), 'walkLibraryFiles must skip __MACOSX directories');
  assert.ok(libMgr.includes('win.isFullScreen?.()'), 'setWindowLayout must guard isFullScreen');
  assert.ok(libMgr.includes('isCaseOnlyRename'), 'buildOrganizePlan must handle case-only renames');

  const lufsWorker = fs.readFileSync(path.join(ROOT, 'lufs-worker.js'), 'utf8');
  assert.ok(!/spawn\('ffmpeg',/.test(lufsWorker), 'lufs-worker.js must not hardcode bare spawn(ffmpeg)');
  assert.ok(lufsWorker.includes('/opt/homebrew/bin/ffmpeg') && lufsWorker.includes('/opt/local/bin/ffmpeg'), 'lufs-worker.js must check Homebrew and MacPorts ffmpeg');
  assert.ok(lufsWorker.includes('msg.ffmpegBin'), 'lufs-worker.js must accept msg.ffmpegBin');

  const wsJs = fs.readFileSync(path.join(ROOT, 'workspace-layout.js'), 'utf8');
  assert.ok(wsJs.includes('/^(?:Digit|Numpad)([1-9])$/'), 'workspace-layout.js must fall back to e.code for macOS Option+1..5');
  assert.ok(wsJs.includes("tag === 'input' || tag === 'textarea' || tag === 'select'"), 'workspace-layout.js Alt+1..5 must guard typing targets');

  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  assert.ok(deckJs.includes("e.code === 'KeyV'"), 'deck.js must fall back to KeyV for macOS Option+V');
  assert.ok(deckJs.includes("cmd === 'open-prefs'"), 'deck.js must handle open-prefs command');

  const bchJs = fs.readFileSync(path.join(ROOT, 'BCH_Player.js'), 'utf8');
  assert.ok(bchJs.includes('BracketLeft:') && bchJs.includes('KeyP:'), 'BCH_Player.js must fall back to e.code for macOS Option shortcuts');
});

test('macOS metadata filtering: zip-utils and walkLibraryFiles ignore __MACOSX, .DS_Store, and ._* files', () => {
  const AdmZip = require('adm-zip');
  const {
    isMacOsMetadataEntry,
    inspectAudioZip,
    extractAudioZip,
    parseWszSkin
  } = require('../zip-utils');

  assert.equal(isMacOsMetadataEntry('../escape.flac'), false);
  assert.equal(isMacOsMetadataEntry('__MACOSX/._01 - Song.flac'), true);
  assert.equal(isMacOsMetadataEntry('.DS_Store'), true);
  assert.equal(isMacOsMetadataEntry('Album/._cover.jpg'), true);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-macos-meta-'));
  try {
    const zipPath = path.join(tmpDir, 'mac-album.zip');
    const az = new AdmZip();
    az.addFile('01 - Song.flac', Buffer.from('realflac'));
    az.addFile('__MACOSX/._01 - Song.flac', Buffer.from('appledouble'));
    az.addFile('.DS_Store', Buffer.from('dsstore'));
    az.addFile('._hidden.flac', Buffer.from('appledouble2'));
    az.addFile('cover.jpg', Buffer.from('realjpg'));
    az.writeZip(zipPath);

    const info = inspectAudioZip(zipPath);
    assert.equal(info.ok, true);
    assert.equal(info.audioCount, 1);
    assert.equal(info.totalFiles, 2);

    const outDir = path.join(tmpDir, 'out');
    const extRes = extractAudioZip(zipPath, outDir);
    assert.equal(extRes.ok, true);
    assert.equal(extRes.extracted, 2);
    assert.equal(fs.existsSync(path.join(outDir, '01 - Song.flac')), true);
    assert.equal(fs.existsSync(path.join(outDir, 'cover.jpg')), true);
    assert.equal(fs.existsSync(path.join(outDir, '__MACOSX')), false);
    assert.equal(fs.existsSync(path.join(outDir, '.DS_Store')), false);
    assert.equal(fs.existsSync(path.join(outDir, '._hidden.flac')), false);

    const wszPath = path.join(tmpDir, 'mac-skin.wsz');
    const wz = new AdmZip();
    wz.addFile('__MACOSX/._PLEDIT.TXT', Buffer.from('[Text]\nNormal=#ff0000\n', 'latin1'));
    wz.addFile('Skin/PLEDIT.TXT', Buffer.from('[Text]\nNormal=#00ff00\n', 'latin1'));
    wz.writeZip(wszPath);
    const wsz = parseWszSkin(wszPath);
    assert.equal(wsz.ok, true);
    assert.equal(wsz.pledit.normal, '#00ff00');

    // walkLibraryFiles skips __MACOSX/ and ._* audio files
    const Module = require('node:module');
    const origLoad = Module._load;
    let libMod;
    Module._load = function (request) {
      if (request === 'electron') {
        return {
          app: { getPath: (k) => `/fake/${k}` },
          dialog: {},
          shell: {},
          screen: {},
          BrowserWindow: { getAllWindows: () => [] },
          ipcMain: { handle: () => {} }
        };
      }
      return origLoad.apply(this, arguments);
    };
    try {
      delete require.cache[require.resolve('../library-manager')];
      libMod = require('../library-manager');
    } finally {
      Module._load = origLoad;
    }

    const musicDir = path.join(tmpDir, 'music');
    fs.mkdirSync(path.join(musicDir, '__MACOSX'), { recursive: true });
    const realTrack = path.join(musicDir, '01 - Real.flac');
    fs.writeFileSync(realTrack, 'ok');
    fs.writeFileSync(path.join(musicDir, '._01 - Real.flac'), 'bad');
    fs.writeFileSync(path.join(musicDir, '__MACOSX', '02 - Ghost.flac'), 'bad');

    const audioOut = [];
    libMod.walkLibraryFiles(musicDir, audioOut, [], new Set(), []);
    assert.deepEqual(audioOut, [realTrack]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('keybinds.js: macOS Option/Dead keys map to physical codes and format as Cmd/Option', () => {
  const code = fs.readFileSync(path.join(ROOT, 'keybinds.js'), 'utf8');
  const makeSandbox = (platform) => {
    const store = new Map();
    const listeners = [];
    const windowObj = {
      deckBridge: { platform },
      addEventListener: (type, fn) => listeners.push({ type, fn }),
      dispatchEvent: () => true
    };
    const sandbox = {
      window: windowObj,
      document: { dispatchEvent: () => true },
      localStorage: {
        getItem: (k) => store.get(k) || null,
        setItem: (k, v) => store.set(k, String(v))
      },
      CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
      KeyboardEvent: class KeyboardEvent { constructor(t, o) { Object.assign(this, { type: t, ...o }); } }
    };
    vm.runInNewContext(code, sandbox, { filename: 'keybinds.js' });
    return { ctrl: windowObj.OmniDeckControls, listeners };
  };

  const { ctrl: macCtrl } = makeSandbox('darwin');
  assert.equal(macCtrl.eventToCombo({ key: '¡', code: 'Digit1', altKey: true }), 'Alt+1');
  assert.equal(macCtrl.eventToCombo({ key: '√', code: 'KeyV', altKey: true }), 'Alt+V');
  assert.equal(macCtrl.eventToCombo({ key: 'Dead', code: 'KeyE', altKey: true }), 'Alt+E');
  assert.equal(macCtrl.formatCombo('Ctrl+P'), 'Cmd+P');
  assert.equal(macCtrl.formatCombo('Alt+1'), 'Option+1');
  assert.equal(macCtrl.formatCombo('CommandOrControl+Alt+P'), 'Cmd+Option+P');

  const { ctrl: linuxCtrl } = makeSandbox('linux');
  assert.equal(linuxCtrl.eventToCombo({ key: 'v', code: 'KeyV', altKey: true }), 'Alt+V');
  assert.equal(linuxCtrl.eventToCombo({ key: '1', code: 'Digit1', altKey: true }), 'Alt+1');
  assert.equal(linuxCtrl.formatCombo('Ctrl+P'), 'Ctrl+P');
  assert.equal(linuxCtrl.formatCombo('Alt+1'), 'Alt+1');
});

test('slider-controls.js: ignores horizontal trackpad swipes, accumulates fine deltas, steps discrete wheel', () => {
  const code = fs.readFileSync(path.join(ROOT, 'slider-controls.js'), 'utf8');
  class FakeInput {
    constructor() {
      this.type = 'range';
      this.id = 'vol';
      this.min = '0';
      this.max = '100';
      this.step = '1';
      this.value = '50';
      this.disabled = false;
      this.style = {};
      this.dataset = {};
      this.events = [];
    }
    dispatchEvent(ev) {
      this.events.push(ev.type);
      return true;
    }
  }

  let wheelHandler = null;
  let fakeNow = 1000;
  const sandbox = {
    HTMLInputElement: FakeInput,
    Event: class Event { constructor(t, o) { this.type = t; this.bubbles = Boolean(o?.bubbles); } },
    performance: { now: () => fakeNow },
    setTimeout: () => 0,
    window: { OmniDeckControls: { getMouseSettings: () => ({ wheelEnabled: true, wheelInvert: false, wheelFineMod: 'shift', dblRightClickReset: true }) } },
    document: {
      addEventListener: (type, fn) => {
        if (type === 'wheel') wheelHandler = fn;
      }
    }
  };
  vm.runInNewContext(code, sandbox, { filename: 'slider-controls.js' });
  assert.ok(wheelHandler, 'wheel listener must be registered');

  const slider = new FakeInput();
  const sendWheel = (deltaX, deltaY, deltaMode = 0) => {
    let prevented = false;
    wheelHandler({
      target: slider,
      deltaX,
      deltaY,
      deltaMode,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      preventDefault: () => { prevented = true; }
    });
    return prevented;
  };

  // Horizontal trackpad swipe with deltaY=0 must be ignored
  assert.equal(sendWheel(12, 0), false);
  assert.equal(slider.value, '50');

  // Fine trackpad deltas accumulate before stepping (threshold = 24)
  for (let i = 0; i < 5; i++) {
    fakeNow += 16;
    assert.equal(sendWheel(0, -4), true);
  }
  assert.equal(slider.value, '50');
  fakeNow += 16;
  sendWheel(0, -4); // total = -24 -> step up once (totalSteps=100 > 40 -> mult=5)
  assert.equal(slider.value, '55');

  // Discrete mouse wheel notch steps immediately
  fakeNow += 300;
  sendWheel(0, -100);
  assert.equal(slider.value, '60');
});

test('windows invariants: AUMID, windowsHide, tray focus, frameless shade, atomic writes, UI/theme, and DB locking', () => {
  const mainJs = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  assert.ok(mainJs.includes("app.setAppUserModelId('io.github.archkaine.BandcampPlayer')"), 'main.js must set Windows AppUserModelId');
  const execFileBlock = mainJs.match(/function execFileAsync[\s\S]*?\n\}/)?.[0] || '';
  assert.ok(execFileBlock.includes('windowsHide: true'), 'execFileAsync must pass windowsHide: true');
  const winLoopbackBlock = mainJs.match(/async function verifyWindowsProjectMLoopback[\s\S]*?\n\}/)?.[0] || '';
  assert.ok(!winLoopbackBlock.includes('stopSystemVolumeWatcher'), 'verifyWindowsProjectMLoopback must not call stopSystemVolumeWatcher');
  assert.ok(!mainJs.includes('frameData.slice(1)'), 'parseId3v2Tags TCON must use payload instead of undefined frameData');
  assert.ok(mainJs.includes('win.removeMenu()'), 'main.js must remove hidden default menu bar on win32');
  assert.ok(mainJs.includes('deckWindow.setMaximumSize(0, 0)'), 'applyDeckShadeBounds must clear max size with (0, 0) on win32/darwin');
  assert.ok(mainJs.includes('b.x > -30000 && b.y > -30000'), 'recordDeckWindowPosition must ignore Win32 -32000 minimized sentinel coords');
  assert.ok(mainJs.includes('process.env.PORTABLE_EXECUTABLE_FILE'), 'tray Restart must handle Windows portable executable path');
  assert.ok(mainJs.includes("app.on('second-instance', (_event, commandLine, workingDirectory)"), 'second-instance must inspect commandLine for dropped/opened media paths');
  assert.ok(mainJs.includes("if (process.platform === 'win32') {\n          mainWindow.minimize();\n          return;\n        }"), 'Windows browserStartMode=minimized must minimize directly without showInactive flash');
  assert.ok(mainJs.includes('function writeTextAtomic(') && mainJs.includes("code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES'"), 'main.js must retry atomic writes on Windows lock errors');

  const libMgr = fs.readFileSync(path.join(ROOT, 'library-manager.js'), 'utf8');
  const spawnBlocks = [...libMgr.matchAll(/\bspawn\(([\s\S]*?)\);/g)];
  assert.ok(spawnBlocks.length >= 5, 'expected ffmpeg spawn calls in library-manager.js');
  for (const m of spawnBlocks) {
    assert.ok(m[1].includes('windowsHide: true'), `every spawn() in library-manager.js must set windowsHide: true: ${m[0].slice(0, 120)}`);
  }
  const specHeadlessBlock = libMgr.match(/async function analyzeTrackSpectrumHeadless[\s\S]*?\n\}/)?.[0] || '';
  assert.ok(specHeadlessBlock.includes('runFfmpegVolumedetect(ffmpegBin, filePath,'), 'analyzeTrackSpectrumHeadless must pass ffmpegBin as first arg');
  const rgBlock = libMgr.match(/async function calculateReplayGain|  async calculateReplayGain[\s\S]*?\n  \}/)?.[0] || '';
  assert.ok(rgBlock.includes('this._getTrackStore()') && !rgBlock.includes('this.index?.tracks'), 'calculateReplayGain must use _getTrackStore() instead of this.index');
  const transcodeBlock = libMgr.match(/ipcMain\.handle\('lib:transcode-files'[\s\S]*?\n    \}\);/)?.[0] || '';
  assert.ok(transcodeBlock.includes('this._getTrackStore()') && transcodeBlock.includes('resolvedOut.toLowerCase() === resolvedIn.toLowerCase()'), 'lib:transcode-files must use _getTrackStore() and case-insensitive overwrite guard');

  const dbMgr = fs.readFileSync(path.join(ROOT, 'db-manager.js'), 'utf8');
  assert.ok(dbMgr.includes('PRAGMA busy_timeout'), 'db-manager.js must set PRAGMA busy_timeout');

  const lufsWorker = fs.readFileSync(path.join(ROOT, 'lufs-worker.js'), 'utf8');
  assert.ok(lufsWorker.includes('WinGet') && lufsWorker.includes('C:\\\\ffmpeg\\\\bin'), 'lufs-worker.js must check Windows WinGet and C:\\ffmpeg\\bin fallback paths');

  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  assert.ok(deckJs.includes('const hasLoopbackUi = isLinux || isMac || isWin;'), 'renderProjectMStatus must enable loopback UI on win32');

  const deckCss = fs.readFileSync(path.join(ROOT, 'deck.css'), 'utf8');
  assert.ok(deckCss.includes('select option'), 'deck.css must explicitly style native select option elements for Windows dark themes');

  const lyricsHtml = fs.readFileSync(path.join(ROOT, 'lyrics-window.html'), 'utf8');
  assert.ok(lyricsHtml.includes('color-scheme: dark;'), 'lyrics-window.html must set color-scheme: dark');
});

test('windows runtime: drive-root/case-insensitive paths, reserved names, winSafe zip extraction, BOM M3U, headless spectrum, and AltGr', async () => {
  const AdmZip = require('adm-zip');
  const { spawnSync } = require('node:child_process');
  const { sanitizeWinPathSegment, extractAudioZip } = require('../zip-utils');

  const Module = require('node:module');
  const origLoad = Module._load;
  let libMod;
  Module._load = function (request) {
    if (request === 'electron') {
      return {
        app: { getPath: (k) => `/fake/${k}` },
        dialog: {},
        shell: {},
        screen: {},
        BrowserWindow: { getAllWindows: () => [] },
        ipcMain: { handle: () => {} }
      };
    }
    return origLoad.apply(this, arguments);
  };
  try {
    delete require.cache[require.resolve('../library-manager')];
    libMod = require('../library-manager');
  } finally {
    Module._load = origLoad;
  }

  // 1. Drive-root & case-insensitive path containment
  assert.equal(libMod.isPathInsideDir('D:\\Music\\Track.flac', 'D:\\', true), true);
  assert.equal(libMod.isPathInsideDir('C:\\music\\Album\\01.mp3', 'c:\\Music', true), true);
  assert.equal(libMod.isPathInsideDir('C:\\Music2\\a.mp3', 'C:\\Music', true), false);

  // 2. Windows reserved device names, trailing dots/spaces, illegal chars
  assert.equal(libMod.sanitizePathSegment('CON'), '_CON');
  assert.equal(libMod.sanitizePathSegment('nul'), '_nul');
  assert.equal(libMod.sanitizePathSegment('AUX.flac'), '_AUX.flac');
  assert.equal(libMod.sanitizePathSegment('COM1'), '_COM1');
  assert.equal(libMod.sanitizePathSegment('LPT9'), '_LPT9');
  assert.equal(libMod.sanitizePathSegment('R.E.M. '), 'R.E.M');
  assert.equal(libMod.sanitizePathSegment('Album...'), 'Album');
  assert.equal(libMod.sanitizePathSegment('A<B>C:D"E/F\\G|H?I*J'), 'A_B_C_D_E_F_G_H_I_J');

  assert.equal(sanitizeWinPathSegment('01 - What?.flac'), '01 - What_.flac');
  assert.equal(sanitizeWinPathSegment('CON.flac'), '_CON.flac');
  assert.equal(sanitizeWinPathSegment('R.E.M.'), 'R.E.M');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-win-test-'));
  try {
    // 3. winSafe audio zip extraction keeps blocking zip-slip while sanitizing Windows-illegal entries
    const zipPath = path.join(tmpDir, 'win-album.zip');
    const az = new AdmZip();
    az.addFile('Artist: Live?/01 - What?.flac', Buffer.from('fakeflac1'));
    az.addFile('CON.flac', Buffer.from('fakeflac2'));
    az.addFile('escape.flac', Buffer.from('bad'));
    az.getEntry('escape.flac').entryName = '../escape.flac';
    az.writeZip(zipPath);

    const outDir = path.join(tmpDir, 'extracted');
    const extRes = extractAudioZip(zipPath, outDir, undefined, { winSafe: true });
    assert.equal(extRes.ok, true);
    assert.equal(extRes.extracted, 2);
    assert.equal(fs.existsSync(path.join(outDir, 'Artist_ Live_', '01 - What_.flac')), true);
    assert.equal(fs.existsSync(path.join(outDir, '_CON.flac')), true);
    assert.equal(fs.existsSync(path.join(tmpDir, 'escape.flac')), false);

    // 4. UTF-8 BOM M3U parsing
    const trackPath = path.join(tmpDir, 'song.flac');
    fs.writeFileSync(trackPath, 'fakeflac');
    const m3uPath = path.join(tmpDir, 'bom.m3u8');
    fs.writeFileSync(m3uPath, Buffer.from('\uFEFF#EXTM3U\r\n#EXTINF:123,Artist - Song\r\nsong.flac\r\n', 'utf8'));
    assert.deepEqual(libMod.parseM3uPaths(m3uPath), [trackPath]);

    // 5. Headless spectrum analysis passes ffmpegBin properly (not filePath as executable)
    const specFlac = path.join(tmpDir, 'tone.flac');
    const gen = spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.3', '-c:a', 'flac', specFlac], { stdio: 'ignore' });
    if (gen.status === 0 && fs.existsSync(specFlac)) {
      const specRes = await libMod.analyzeTrackSpectrumHeadless(specFlac);
      assert.equal(specRes.ok, true, `analyzeTrackSpectrumHeadless failed: ${specRes.error}`);
      assert.ok(specRes.spectralStatus, 'analyzeTrackSpectrumHeadless must return spectralStatus');
    }

    // 6. Windows AltGr (Ctrl+Alt or AltGraph) inside an input must not be intercepted
    const keybindsCode = fs.readFileSync(path.join(ROOT, 'keybinds.js'), 'utf8');
    let keydownHandler = null;
    const store = new Map();
    const sandbox = {
      window: {
        deckBridge: { platform: 'win32' },
        addEventListener: (type, fn) => { if (type === 'keydown') keydownHandler = fn; },
        dispatchEvent: () => true
      },
      document: { dispatchEvent: () => true },
      localStorage: {
        getItem: (k) => store.get(k) || null,
        setItem: (k, v) => store.set(k, String(v))
      },
      CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
      KeyboardEvent: class KeyboardEvent { constructor(t, o) { Object.assign(this, { type: t, ...o }); } }
    };
    vm.runInNewContext(keybindsCode, sandbox, { filename: 'keybinds.js' });
    assert.ok(keydownHandler, 'keybinds keydown listener must be registered');
    sandbox.window.OmniDeckControls.setKeybind('panel-eq', 'Ctrl+Alt+Q');
    let prevented = false;
    keydownHandler({
      key: '@',
      code: 'KeyQ',
      ctrlKey: true,
      altKey: true,
      metaKey: false,
      shiftKey: false,
      target: { tagName: 'INPUT' },
      getModifierState: (m) => m === 'AltGraph',
      preventDefault: () => { prevented = true; },
      stopImmediatePropagation: () => { prevented = true; }
    });
    assert.equal(prevented, false, 'AltGr typing inside an input must not trigger rebound shortcut');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('low-spec / no-GPU mode: hardware profile tiering, main-process GPU detection, CSS, deck loops, prefs, and plugins', () => {
  // 1. getHardwareProfile forces low tier on software GPU even on high-core/RAM hosts
  const Module = require('node:module');
  const origLoad = Module._load;
  let libMod;
  Module._load = function (request) {
    if (request === 'electron') {
      return {
        app: { getPath: (k) => `/fake/${k}` },
        dialog: {},
        shell: {},
        screen: {},
        BrowserWindow: { getAllWindows: () => [] },
        ipcMain: { handle: () => {} }
      };
    }
    return origLoad.apply(this, arguments);
  };
  try {
    delete require.cache[require.resolve('../library-manager')];
    libMod = require('../library-manager');
  } finally {
    Module._load = origLoad;
  }

  const swProfile = libMod.getHardwareProfile('auto', { softwareRendering: true, summary: 'Software GPU (SwiftShader)' });
  assert.equal(swProfile.detectedTier, 'low');
  assert.equal(swProfile.tier, 'low');
  assert.equal(swProfile.workers, 1);
  assert.equal(swProfile.softwareGpu, true);
  assert.equal(swProfile.gpuSummary, 'Software GPU (SwiftShader)');

  // 2. main.js GPU detection, CLI flags, disableHardwareAcceleration, and IPC
  const mainJs = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  for (const token of [
    'disableHardwareAcceleration',
    'app.disableHardwareAcceleration()',
    'getGPUFeatureStatus',
    'getGPUInfo',
    "ipcMain.handle('deck:get-gpu-status'",
    '--low-spec'
  ]) {
    assert.ok(mainJs.includes(token), `main.js must include ${token}`);
  }

  // 3. deck-preload.js IPC bridge
  const dpJs = fs.readFileSync(path.join(ROOT, 'deck-preload.js'), 'utf8');
  assert.ok(dpJs.includes('getGpuStatus:') && dpJs.includes('onGpuStatusChanged:'), 'deck-preload.js must expose getGpuStatus and onGpuStatusChanged');

  // 4. deck.html & deck.css ECO button + body.low-spec GPU-effect elimination
  const deckHtml = fs.readFileSync(path.join(ROOT, 'deck.html'), 'utf8');
  assert.ok(deckHtml.includes('id="tb-eco-btn"'), 'deck.html must include #tb-eco-btn titlebar toggle');

  const deckCss = fs.readFileSync(path.join(ROOT, 'deck.css'), 'utf8');
  assert.ok(deckCss.includes('body.low-spec'), 'deck.css must define body.low-spec overrides');
  assert.ok(deckCss.includes('backdrop-filter: none !important'), 'deck.css must strip backdrop-filter in low-spec mode');
  assert.ok(deckCss.includes('body.low-spec .theater-bg'), 'deck.css must disable .theater-bg blur in low-spec mode');
  assert.ok(deckCss.includes('box-shadow: none !important'), 'deck.css must strip heavy box-shadows in low-spec mode');
  assert.ok(deckCss.includes('animation: none !important'), 'deck.css must disable animations in low-spec mode');

  // 5. deck.js OmniDeckPerf runtime, sleep scheduler, DPR clamp, and FFT size reduction
  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  for (const token of [
    'window.OmniDeckPerf',
    'function applyLowSpecMode()',
    'function schedulePerfFrame(',
    'function getCanvasDpr(',
    'lowSpecActive ? 512 : 2048'
  ]) {
    assert.ok(deckJs.includes(token), `deck.js must include ${token}`);
  }

  // 6. prefs-ui.js Desktop controls
  const prefsJs = fs.readFileSync(path.join(ROOT, 'prefs-ui.js'), 'utf8');
  assert.ok(prefsJs.includes('id="p-low-spec-mode"'), 'prefs-ui.js must expose #p-low-spec-mode');
  assert.ok(prefsJs.includes('id="p-disable-hw-accel"'), 'prefs-ui.js must expose #p-disable-hw-accel');

  // 7. Plugins integrate with window.OmniDeckPerf
  for (const id of ['milkdrop-studio', 'true-peak-meter', 'vu-meter', 'command-palette']) {
    const code = fs.readFileSync(path.join(ROOT, 'bundled-plugins', id, 'index.js'), 'utf8');
    assert.ok(code.includes('window.OmniDeckPerf'), `${id} must integrate with window.OmniDeckPerf`);
  }
});

test('video-utils: detects video/subtitle paths, converts SRT to WebVTT, shifts timestamps, and parses ffmpeg durations', () => {
  const vu = require('../video-utils');

  assert.equal(vu.isVideoPath('/media/concert.mp4'), true);
  assert.equal(vu.isVideoPath('C:\\Videos\\Live.MKV'), true);
  assert.equal(vu.isVideoPath('/media/clip.webm'), true);
  assert.equal(vu.isVideoPath('/media/clip.mov'), true);
  assert.equal(vu.isVideoPath('/media/song.flac'), false);
  assert.equal(vu.isVideoPath('/media/song.m4a'), false);
  assert.equal(vu.isStrictVideoPath('/media/concert.mkv'), true);
  assert.equal(vu.isSubtitlePath('/media/concert.en.srt'), true);
  assert.equal(vu.isSubtitlePath('/media/concert.vtt'), true);
  assert.equal(vu.isSubtitlePath('/media/concert.lrc'), false);

  const srt = '\uFEFF1\r\n00:00:01,500 --> 00:00:04,250\r\nHello world\r\n\r\n2\r\n00:01:05,000 --> 00:01:09,500\r\nSecond cue\r\n';
  const vtt = vu.convertSrtToVtt(srt);
  assert.ok(vtt.startsWith('WEBVTT\n\n'), 'SRT conversion must emit WEBVTT header');
  assert.ok(vtt.includes('00:00:01.500 --> 00:00:04.250'), 'SRT commas must convert to WebVTT dots');
  assert.ok(vtt.includes('00:01:05.000 --> 00:01:09.500'), 'Second SRT cue preserved');
  assert.ok(!vtt.includes('\uFEFF'), 'BOM must be stripped');

  // Shift back by 60 seconds (e.g., seeking to t=60s on a transcoded stream)
  const shifted = vu.shiftVttTimestamps(vtt, -60);
  assert.ok(!shifted.includes('Hello world'), 'Cue completely before seek point should be dropped');
  assert.ok(shifted.includes('00:00:05.000 --> 00:00:09.500'), 'Remaining cue shifted accurately by -60s');
  assert.ok(shifted.includes('Second cue'));

  // Parse ffmpeg stderr duration string
  const stderrSample = '  Duration: 01:23:45.67, start: 0.000000, bitrate: 3450 kb/s';
  assert.ok(Math.abs(vu.parseFfmpegDurationSec(stderrSample) - (3600 + 23 * 60 + 45.67)) < 0.01);
  assert.equal(vu.parseFfmpegDurationSec('no duration here'), 0);
});

test('video support: schema, library indexing, transcode fallback, Video Stage UI, Theater takeover, and MilkDrop auto-pause', () => {
  // 1. Schema defaults & validation
  const { DEFAULT_DECK_PREFS, applyDeckPrefsPatch } = require('../deck-prefs-schema');
  assert.equal(DEFAULT_DECK_PREFS.videoOpen, false);
  assert.equal(DEFAULT_DECK_PREFS.videoAutoPauseViz, true);
  const patched = applyDeckPrefsPatch(DEFAULT_DECK_PREFS, { videoOpen: true, videoAutoPauseViz: false });
  assert.equal(patched.videoOpen, true);
  assert.equal(patched.videoAutoPauseViz, false);

  // 2. Library walker discovers video files alongside audio
  const Module = require('node:module');
  const origLoad = Module._load;
  let libMod;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') {
      return {
        app: { getPath: (k) => `/fake/${k}` },
        dialog: {},
        shell: {},
        screen: {},
        BrowserWindow: { getAllWindows: () => [] },
        ipcMain: { handle: () => {} }
      };
    }
    return origLoad.apply(this, arguments);
  };
  try {
    delete require.cache[require.resolve('../library-manager')];
    libMod = require('../library-manager');
  } finally {
    Module._load = origLoad;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-vid-walk-'));
  try {
    const flac = path.join(tmpDir, 'song.flac');
    const mp4 = path.join(tmpDir, 'concert.mp4');
    const mkv = path.join(tmpDir, 'live.mkv');
    const srt = path.join(tmpDir, 'concert.srt');
    fs.writeFileSync(flac, 'a');
    fs.writeFileSync(mp4, 'b');
    fs.writeFileSync(mkv, 'c');
    fs.writeFileSync(srt, '1\n00:00:00,000 --> 00:00:01,000\nHi\n');
    const found = [];
    libMod.walkLibraryFiles(tmpDir, found, [], new Set(), []);
    assert.ok(found.includes(flac), 'walkLibraryFiles discovers audio');
    assert.ok(found.includes(mp4), 'walkLibraryFiles discovers .mp4');
    assert.ok(found.includes(mkv), 'walkLibraryFiles discovers .mkv');
    assert.ok(!found.includes(srt), 'walkLibraryFiles does not index .srt sidecars as tracks');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 3. Static invariants across backend, preload, workspace, UI, deck, and MilkDrop plugin
  const mainJs = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  for (const token of [
    "require('./video-utils')",
    "parsed.hostname === 'video-transcode'",
    'stopAllVideoTranscodes()',
    "ipcMain.handle('deck:find-subtitles'",
    "ipcMain.handle('deck:pick-subtitle-file'",
    "ipcMain.handle('deck:read-subtitle-file'",
    "ipcMain.handle('deck:probe-media'",
    "deckWindow.webContents.on('will-navigate'"
  ]) {
    assert.ok(mainJs.includes(token), `main.js must include ${token}`);
  }

  const libMgrJs = fs.readFileSync(path.join(ROOT, 'library-manager.js'), 'utf8');
  assert.ok(libMgrJs.includes("require('./video-utils')"), 'library-manager.js must import video-utils');
  assert.ok(libMgrJs.includes('!isVideoPath(t.path)'), 'library-manager.js must skip video files in whole-library audio-only scans');

  const libUiJs = fs.readFileSync(path.join(ROOT, 'library-ui.js'), 'utf8');
  assert.ok(libUiJs.includes("['videos'"), 'library-ui.js must expose Videos smart tab');
  assert.ok(libUiJs.includes('lib-vid-tag'), 'library-ui.js must render video row badge');

  const wsJs = fs.readFileSync(path.join(ROOT, 'workspace-layout.js'), 'utf8');
  assert.ok(wsJs.includes("id: 'video'") && wsJs.includes("elId: 'video-panel'"), 'workspace-layout.js must register built-in Video BSP view');

  const pmJs = fs.readFileSync(path.join(ROOT, 'plugin-manager.js'), 'utf8');
  assert.ok(pmJs.includes("'video'"), 'plugin-manager.js must reserve video view id');

  const deckHtml = fs.readFileSync(path.join(ROOT, 'deck.html'), 'utf8');
  for (const token of [
    'src="video-utils.js"',
    'id="video-toggle-btn"',
    'id="video-panel"',
    'id="video-stage-inner"',
    'id="th-video-slot"',
    'id="video-cc-btn"',
    'id="video-pip-btn"'
  ]) {
    assert.ok(deckHtml.includes(token), `deck.html must include ${token}`);
  }

  const deckCss = fs.readFileSync(path.join(ROOT, 'deck.css'), 'utf8');
  assert.ok(
    deckCss.includes('.deck-video-el.active-video') &&
    deckCss.includes('.theater-overlay.video-mode') &&
    deckCss.includes('.ws-leaf-body > .video-panel'),
    'deck.css must style active video stage, BSP leaf video panel, and Theater video takeover'
  );

  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  for (const token of [
    "document.createElement('video')",
    'function triggerVideoTranscodeFallback(',
    'function seekActiveDeck(',
    'function loadSubtitlesForTrack(',
    'function loadExternalSubtitleFromPath(',
    'function syncTheaterVideoMount(',
    'function shouldPauseVizForVideo(',
    'omnideck:video-state',
    'extractDroppedPaths',
    'queueAndPlayIncomingMedia',
    'res?.vtt'
  ]) {
    assert.ok(deckJs.includes(token), `deck.js must include ${token}`);
  }

  const prefsJs = fs.readFileSync(path.join(ROOT, 'prefs-ui.js'), 'utf8');
  assert.ok(prefsJs.includes('id="p-video-autopause-viz"'), 'prefs-ui.js must expose #p-video-autopause-viz');

  const mdManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'bundled-plugins/milkdrop-studio/manifest.json'), 'utf8'));
  const mdJs = fs.readFileSync(path.join(ROOT, 'bundled-plugins/milkdrop-studio/index.js'), 'utf8');
  assert.equal(mdManifest.version, '1.2.0', 'milkdrop-studio manifest should be bumped to 1.2.0');
  assert.ok(mdJs.includes('shouldPauseVizForVideo') && mdJs.includes('omnideck:video-state'), 'milkdrop-studio must auto-pause during video playback');
});

test('web-video-engine: URL classification, format selection (VP9+Opus remux / audio-only / low-spec / direct), subtitles, and platform assets', () => {
  const wve = require('../web-video-engine');

  assert.equal(wve.isHttpUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
  assert.equal(wve.isHttpUrl('file:///tmp/a.mp4'), false);
  assert.equal(wve.isDirectMediaUrl('https://cdn.example.com/clip.mp4?token=1'), true);
  assert.equal(wve.isDirectMediaUrl('https://www.youtube.com/watch?v=abc'), false);
  assert.equal(wve.isStreamManifestUrl('https://cdn.example.com/live/index.m3u8'), true);
  assert.equal(wve.isKnownWebVideoUrl('https://youtu.be/abc123'), true);
  assert.equal(wve.isKnownWebVideoUrl('https://vimeo.com/12345'), true);

  assert.equal(wve.normalizeNavInput('youtube.com'), 'https://youtube.com');
  assert.equal(wve.normalizeNavInput('https://vimeo.com/watch'), 'https://vimeo.com/watch');
  assert.ok(wve.normalizeNavInput('boards of canada live').startsWith('https://www.youtube.com/results?search_query='));

  assert.equal(wve.getYtDlpDownloadAssetName('win32', 'x64'), 'yt-dlp.exe');
  assert.equal(wve.getYtDlpDownloadAssetName('darwin', 'arm64'), 'yt-dlp_macos');
  assert.equal(wve.getYtDlpDownloadAssetName('linux', 'x64'), 'yt-dlp_linux');
  assert.equal(wve.getYtDlpDownloadAssetName('linux', 'arm64'), 'yt-dlp_linux_aarch64');

  // Subtitle preference: manual en VTT beats auto captions
  const sub = wve.pickBestSubtitleEntry({
    subtitles: { en: [{ ext: 'vtt', url: 'https://sub.example/en.vtt' }] },
    automatic_captions: { en: [{ ext: 'vtt', url: 'https://sub.example/auto.vtt' }] }
  });
  assert.equal(sub.url, 'https://sub.example/en.vtt');
  assert.equal(sub.label, 'en');

  // Format selection: YouTube VP9 1080p + Opus -> near-zero-CPU ffmpeg-remux-webm
  const fakeYtInfo = {
    formats: [
      { url: 'https://v.example/360.mp4', ext: 'mp4', vcodec: 'avc1', acodec: 'mp4a', height: 360, protocol: 'https' },
      { url: 'https://v.example/480.webm', ext: 'webm', vcodec: 'vp9', acodec: 'none', height: 480, tbr: 800, protocol: 'https' },
      { url: 'https://v.example/1080.webm', ext: 'webm', vcodec: 'vp9', acodec: 'none', height: 1080, tbr: 3200, protocol: 'https' },
      { url: 'https://a.example/es-dub.webm', ext: 'webm', vcodec: 'none', acodec: 'opus', abr: 168, language: 'es-419', format_note: 'medium, dubbed', language_preference: -1, protocol: 'https' },
      { url: 'https://a.example/en-drc.webm', ext: 'webm', vcodec: 'none', acodec: 'opus', abr: 160, language: 'en', format_id: '251-drc', format_note: 'medium, original (default), DRC', language_preference: 10, protocol: 'https' },
      { url: 'https://a.example/opus.webm', ext: 'webm', vcodec: 'none', acodec: 'opus', abr: 158, language: 'en', format_id: '251', format_note: 'medium, original (default)', language_preference: 10, protocol: 'https' }
    ]
  };
  const remux1080 = wve.selectPlayableFormats(fakeYtInfo, '1080p', false, 'en-US');
  assert.equal(remux1080.mode, 'ffmpeg-remux-webm');
  assert.equal(remux1080.height, 1080);
  assert.equal(remux1080.canRemuxWebm, true);
  assert.equal(remux1080.audioUrl, 'https://a.example/opus.webm', 'English original non-DRC audio must beat higher-bitrate Spanish dub and DRC track');

  // Auto + lowSpec caps to 480p and still picks English original
  const lowAuto = wve.selectPlayableFormats(fakeYtInfo, 'auto', true, 'en-US');
  assert.equal(lowAuto.height, 480);
  assert.equal(lowAuto.mode, 'ffmpeg-remux-webm');
  assert.equal(lowAuto.audioUrl, 'https://a.example/opus.webm');

  // Audio-Only selects direct-proxy English Opus stream over Spanish dub
  const audOnly = wve.selectPlayableFormats(fakeYtInfo, 'audio', false, 'en-US');
  assert.equal(audOnly.mode, 'direct-proxy');
  assert.equal(audOnly.audioUrl, 'https://a.example/opus.webm');

  // Direct watch URL detection (triggers auto-send only on actual video pages, not homepages/search)
  assert.equal(wve.isDirectWatchVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
  assert.equal(wve.isDirectWatchVideoUrl('https://music.youtube.com/watch?v=abc12345'), true);
  assert.equal(wve.isDirectWatchVideoUrl('https://www.youtube.com/shorts/abcdef123'), true);
  assert.equal(wve.isDirectWatchVideoUrl('https://youtu.be/dQw4w9WgXcQ'), true);
  assert.equal(wve.isDirectWatchVideoUrl('https://vimeo.com/12345678'), true);
  assert.equal(wve.isDirectWatchVideoUrl('https://www.youtube.com/'), false);
  assert.equal(wve.isDirectWatchVideoUrl('https://www.youtube.com/results?search_query=synth'), false);
  assert.equal(wve.isDirectWatchVideoUrl('https://bandcamp.com/'), false);

  // Track builders
  const tr = wve.buildWebTrackFromEntry({
    webpage_url: 'https://www.youtube.com/watch?v=test123',
    title: 'Live Studio Session',
    uploader: 'Studio Artist',
    duration: 245,
    thumbnail: 'https://img.example/thumb.jpg'
  }, { quality: '720p' });
  assert.equal(tr.isWebVideo, true);
  assert.equal(tr.isVideo, true);
  assert.equal(tr.webQuality, '720p');
  assert.ok(tr.streamUrl.startsWith('bc-local://web-stream/'));

  const directTr = wve.buildDirectUrlTrack('https://cdn.example/demo_clip.mp4');
  assert.equal(directTr.isWebVideo, true);
  assert.equal(directTr.isDirectWebUrl, true);
  assert.equal(directTr.format, 'MP4');
});

test('web video & hybrid browser invariants: schema, main proxy, preload, Video workspace, Web / BC tab, UI, and windowsHide', () => {
  const { DEFAULT_DECK_PREFS, applyDeckPrefsPatch } = require('../deck-prefs-schema');
  assert.equal(DEFAULT_DECK_PREFS.webVideoQuality, 'auto');
  assert.equal(applyDeckPrefsPatch({ ...DEFAULT_DECK_PREFS }, { webVideoQuality: 'audio' }).webVideoQuality, 'audio');
  assert.equal(applyDeckPrefsPatch({ ...DEFAULT_DECK_PREFS }, { webVideoQuality: 'invalid' }).webVideoQuality, 'auto');

  const wveCode = fs.readFileSync(path.join(ROOT, 'web-video-engine.js'), 'utf8');
  assert.ok(wveCode.includes('windowsHide: true'), 'web-video-engine.js spawn calls must include windowsHide: true');

  const mainJs = [
    fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8'),
    fs.readFileSync(path.join(ROOT, 'main', 'web-stream-protocol.js'), 'utf8'),
    fs.readFileSync(path.join(ROOT, 'main', 'bandcamp-view.js'), 'utf8'),
    fs.readFileSync(path.join(ROOT, 'main', 'adblock-extensions.js'), 'utf8')
  ].join('\n');
  for (const token of [
    "require('./web-video-engine')",
    "parsed.hostname === 'web-stream'",
    'maybeAutoInterceptWebVideo',
    "ipcMain.handle('deck:bc-view-set-autosend'",
    "ipcMain.handle('deck:bc-view-get-autosend'",
    "ipcMain.handle('deck:bc-view-pause-media'",
    "ipcMain.handle('deck:bc-view-get-url'",
    "ipcMain.handle('deck:web-ytdlp-status'",
    "ipcMain.handle('deck:web-ytdlp-install'",
    "ipcMain.handle('deck:web-resolve-url'",
    "ipcMain.handle('deck:web-search'",
    "ipcMain.handle('deck:web-fetch-subtitle'",
    'deck:web-auto-send'
  ]) {
    assert.ok(mainJs.includes(token), `main process must include ${token}`);
  }

  const wsJs = fs.readFileSync(path.join(ROOT, 'workspace-layout.js'), 'utf8');
  for (const token of [
    "id: 'video'",
    "name: 'Web / BC'",
    'activateWorkspace',
    'omnideck:send-web-url',
    'Send to Video',
    'Auto-Send: ON'
  ]) {
    assert.ok(wsJs.includes(token), `workspace-layout.js must include ${token}`);
  }

  const deckHtml = fs.readFileSync(path.join(ROOT, 'deck.html'), 'utf8');
  for (const token of [
    'id="video-quality-select"',
    'id="video-ytdlp-btn"',
    'id="video-web-input"',
    'id="video-search-drawer"',
    'id="add-web-url-btn"'
  ]) {
    assert.ok(deckHtml.includes(token), `deck.html must include ${token}`);
  }

  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  for (const token of [
    'function isWebVideoTrack(',
    'function buildWebStreamUrl(',
    'openWebUrlInDeck',
    'runYouTubeSearch',
    'omnideck:send-web-url',
    'onAutoSend',
    'video-quality-select'
  ]) {
    assert.ok(deckJs.includes(token), `deck.js must include ${token}`);
  }

  const prefsJs = fs.readFileSync(path.join(ROOT, 'prefs-ui.js'), 'utf8');
  assert.ok(prefsJs.includes('id="p-ytdlp-install-btn"'), 'prefs-ui.js must expose #p-ytdlp-install-btn');
});

test('audio sync remux, SponsorBlock, AdBlock, and chapters helpers in web-video-engine.js', () => {
  const wve = require('../web-video-engine');

  // YouTube ID extraction
  assert.equal(wve.extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(wve.extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=42'), 'dQw4w9WgXcQ');
  assert.equal(wve.extractYouTubeVideoId('https://www.youtube.com/shorts/AbCdEf12345'), 'AbCdEf12345');
  assert.equal(wve.extractYouTubeVideoId('https://bandcamp.com/album/demo'), '');

  // VP9 video + M4A/AAC audio -> fast video-copy + Opus audio transcode mode
  const hybridPlan = wve.selectPlayableFormats({
    language: 'en',
    formats: [
      { url: 'https://v.example/vp9.webm', ext: 'webm', vcodec: 'vp9', acodec: 'none', height: 1080, fps: 30, tbr: 2800 },
      { url: 'https://a.example/en.m4a', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', language: 'en', abr: 128 }
    ]
  }, 'auto', false, 'en-US');
  assert.equal(hybridPlan.mode, 'ffmpeg-remux-video-transcode-audio');
  assert.equal(hybridPlan.videoUrl, 'https://v.example/vp9.webm');
  assert.equal(hybridPlan.audioUrl, 'https://a.example/en.m4a');

  // Audio languages & chapters extraction
  const langs = wve.extractAvailableAudioLangs({
    formats: [
      { url: 'https://a.example/es.webm', vcodec: 'none', acodec: 'opus', language: 'es' },
      { url: 'https://a.example/en.webm', vcodec: 'none', acodec: 'opus', language: 'en-US', format_note: 'English (original)' },
      { url: 'https://a.example/en2.webm', vcodec: 'none', acodec: 'opus', language: 'en-US' },
      { url: 'https://a.example/fr.webm', vcodec: 'none', acodec: 'opus', language: 'fr' }
    ]
  });
  assert.equal(langs.length, 3);
  assert.equal(langs[0].code, 'en-US');
  assert.equal(langs[0].original, true);

  const chs = wve.extractChapters({
    chapters: [
      { start_time: 0, end_time: 90, title: 'Intro Jam' },
      { start_time: 90, end_time: 210, title: 'Main Groove' }
    ]
  });
  assert.equal(chs.length, 2);
  assert.equal(chs[1].title, 'Main Groove');

  // Built-in AdBlock: blocks ad/tracker URLs, NEVER blocks Bandcamp, media CDNs, or SponsorBlock
  assert.equal(wve.shouldBlockAdRequest('https://googleads.g.doubleclick.net/pagead/id'), true);
  assert.equal(wve.shouldBlockAdRequest('https://www.youtube.com/pagead/adview?ai=123'), true);
  assert.equal(wve.shouldBlockAdRequest('https://www.youtube.com/api/stats/ads?v=abc'), true);
  assert.equal(wve.shouldBlockAdRequest('https://www.youtube.com/ptracking?video_id=abc'), true);
  assert.equal(wve.shouldBlockAdRequest('https://cdn.taboola.com/libtrc/impl.js'), true);

  assert.equal(wve.shouldBlockAdRequest('https://bandcamp.com/discover'), false);
  assert.equal(wve.shouldBlockAdRequest('https://t4.bcbits.com/stream/abc/mp3-128'), false);
  assert.equal(wve.shouldBlockAdRequest('https://rr3---sn-abc.googlevideo.com/videoplayback?id=1'), false);
  assert.equal(wve.shouldBlockAdRequest('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'), false);
  assert.equal(wve.shouldBlockAdRequest('https://yt3.ggpht.com/avatar=s88'), false);
  assert.equal(wve.shouldBlockAdRequest('https://sponsor.ajay.app/api/skipSegments/abcd'), false);
  assert.equal(wve.shouldBlockAdRequest('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), false);

  const ytScript = wve.getYouTubeCosmeticAdBlockScript();
  assert.ok(ytScript.includes('ytd-ad-slot-renderer'), 'cosmetic script must hide YouTube ad slots');
  assert.ok(ytScript.includes('ytp-ad-skip-button'), 'cosmetic script must auto-click skip button');
});

test('Video OSD, A/V sync DelayNode, SponsorBlock, AdBlock & Chrome Extension Loader invariants', () => {
  const { DEFAULT_DECK_PREFS, applyDeckPrefsPatch } = require('../deck-prefs-schema');
  assert.equal(DEFAULT_DECK_PREFS.sponsorBlockEnabled, true);
  assert.equal(DEFAULT_DECK_PREFS.adBlockEnabled, true);
  assert.equal(DEFAULT_DECK_PREFS.videoAudioDelayMs, 0);
  assert.ok(DEFAULT_DECK_PREFS.sponsorBlockCategories.includes('sponsor'));

  const patched = applyDeckPrefsPatch({ ...DEFAULT_DECK_PREFS }, {
    sponsorBlockEnabled: false,
    sponsorBlockCategories: ['sponsor', 'outro', 'bogus_cat'],
    adBlockEnabled: false,
    videoAudioDelayMs: 999
  });
  assert.equal(patched.sponsorBlockEnabled, false);
  assert.deepEqual(patched.sponsorBlockCategories, ['sponsor', 'outro']);
  assert.equal(patched.adBlockEnabled, false);
  assert.equal(patched.videoAudioDelayMs, 500);

  const mainEntry = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  const mainJs = [
    mainEntry,
    fs.readFileSync(path.join(ROOT, 'main', 'web-stream-protocol.js'), 'utf8'),
    fs.readFileSync(path.join(ROOT, 'main', 'bandcamp-view.js'), 'utf8'),
    fs.readFileSync(path.join(ROOT, 'main', 'adblock-extensions.js'), 'utf8')
  ].join('\n');
  for (const token of [
    '-avoid_negative_ts',
    'ffmpeg-remux-video-transcode-audio',
    'installSessionAdBlocker',
    'onBeforeRequest',
    'getYouTubeCosmeticAdBlockScript',
    "ipcMain.handle('deck:bc-view-get-adblock'",
    "ipcMain.handle('deck:bc-view-set-adblock'",
    "ipcMain.handle('deck:web-sponsorblock'",
    "ipcMain.handle('deck:ext-list'",
    "ipcMain.handle('deck:ext-add'",
    "ipcMain.handle('deck:ext-remove'",
    'browserExtensionDirs'
  ]) {
    assert.ok(mainJs.includes(token), `main process must include ${token}`);
  }

  const preloadJs = fs.readFileSync(path.join(ROOT, 'deck-preload.js'), 'utf8');
  for (const token of [
    'setAdBlock:',
    'getAdBlock:',
    'onAdBlockStats:',
    'getSponsorSegments:',
    'browserExtensions:'
  ]) {
    assert.ok(preloadJs.includes(token), `deck-preload.js must include ${token}`);
  }

  const wsJs = fs.readFileSync(path.join(ROOT, 'workspace-layout.js'), 'utf8');
  assert.ok(wsJs.includes('ws-bc-adblock-btn'), 'workspace-layout.js must include AdBlock toolbar button');

  const deckHtml = fs.readFileSync(path.join(ROOT, 'deck.html'), 'utf8');
  for (const token of [
    'id="video-osd"',
    'id="vid-osd-seek"',
    'id="vid-sb-markers"',
    'id="seek-sb-markers"',
    'id="vid-sb-pill"',
    'id="vid-osd-lang"',
    'id="vid-osd-sync"',
    'id="vid-osd-fs"',
    'id="video-sb-btn"'
  ]) {
    assert.ok(deckHtml.includes(token), `deck.html must include ${token}`);
  }

  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  for (const token of [
    'videoAudioDelayNode = audioCtx.createDelay',
    'function applyVideoAudioDelay(',
    'function loadSponsorSegmentsForTrack(',
    'function checkSponsorBlockSkip(',
    'function renderSponsorBlockMarkers(',
    'function syncVideoOsdState(',
    'toggleVideoFullscreen',
    'pauseMedia'
  ]) {
    assert.ok(deckJs.includes(token), `deck.js must include ${token}`);
  }
  assert.ok(!/\beqEnabled\b/.test(deckJs), 'deck.js must not reference undeclared eqEnabled (use eqState.enabled)');

  // Scope regression guard: startup managers must live at top-level module scope in main.js,
  // NOT trapped inside function registerIpc()
  const regStart = mainEntry.indexOf('function registerIpc()');
  const trayStart = mainEntry.indexOf('\nfunction createTray()');
  assert.ok(regStart > 0 && trayStart > regStart, 'main.js must contain registerIpc() before createTray()');
  const regBody = mainEntry.slice(regStart, trayStart);
  for (const topLevelDecl of [
    'const adblockExtensionsManager =',
    'const bandcampViewManager =',
    'const launcherManager ='
  ]) {
    assert.ok(!regBody.includes(topLevelDecl), `${topLevelDecl} must NOT be declared inside registerIpc()`);
    assert.ok(mainEntry.includes(topLevelDecl), `main.js must declare ${topLevelDecl} at top-level module scope`);
  }

  const prefsJs = fs.readFileSync(path.join(ROOT, 'prefs-ui.js'), 'utf8');
  for (const token of [
    'id="p-sb-enabled"',
    'id="p-adblock-enabled"',
    'id="p-ext-add"',
    'id="p-ext-list"'
  ]) {
    assert.ok(prefsJs.includes(token), `prefs-ui.js must include ${token}`);
  }
});

test('Phase 1 safety net: Linux inotify guard, ESLint no-undef config, and Electron boot smoke script', () => {
  const { shouldUseRecursiveWatch } = require('../library-manager');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-inotify-test-'));
  try {
    // Small tree on Linux stays recursive
    fs.mkdirSync(path.join(tmpDir, 'ArtistA', 'Album1'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'ArtistB', 'Album2'), { recursive: true });
    const small = shouldUseRecursiveWatch(tmpDir, 'linux', 10);
    assert.equal(small.recursive, true);
    assert.equal(small.reason, 'linux-small-tree');
    assert.equal(small.subdirs, 4);

    // Large tree exceeding cap on Linux drops to safe top-level watch
    for (let i = 0; i < 12; i++) {
      fs.mkdirSync(path.join(tmpDir, `Band_${i}`), { recursive: true });
    }
    const capped = shouldUseRecursiveWatch(tmpDir, 'linux', 10);
    assert.equal(capped.recursive, false);
    assert.equal(capped.reason, 'linux-inotify-cap');

    // macOS and Windows always keep native 1-handle recursive watch
    assert.equal(shouldUseRecursiveWatch(tmpDir, 'darwin', 10).recursive, true);
    assert.equal(shouldUseRecursiveWatch(tmpDir, 'win32', 10).recursive, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // ESLint config & package scripts wiring
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.lint, 'eslint .');
  assert.ok(pkg.scripts.check.includes('npm run lint'), 'npm run check must run ESLint');
  assert.equal(pkg.scripts['test:smoke'], 'node scripts/smoke-test.js');
  assert.ok(fs.existsSync(path.join(ROOT, 'eslint.config.js')), 'eslint.config.js must exist');
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'smoke-test.js')), 'scripts/smoke-test.js must exist');

  const eslintCfg = fs.readFileSync(path.join(ROOT, 'eslint.config.js'), 'utf8');
  assert.ok(eslintCfg.includes("'no-undef': 'error'"), 'eslint.config.js must enforce no-undef');
  assert.ok(eslintCfg.includes("'no-redeclare': 'error'"), 'eslint.config.js must enforce no-redeclare');
});

test('Phase 2 modularization: main/ launcher-manager, packaging, windowsHide, preload & UI', () => {
  const lm = require('../main/launcher-manager');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-launcher-test-'));
  try {
    // 1. resolveLaunchTarget: AppImage, portable Windows, packaged, and dev modes
    const appImg = path.join(tmpDir, 'OmniDeck.AppImage');
    fs.writeFileSync(appImg, '');
    const appImgTarget = lm.resolveLaunchTarget({
      platform: 'linux',
      env: { APPIMAGE: appImg },
      execPath: '/usr/bin/electron',
      appPath: tmpDir
    });
    assert.equal(appImgTarget.mode, 'appimage');
    assert.equal(appImgTarget.target, appImg);

    const winPort = path.join(tmpDir, 'OmniDeck-portable.exe');
    fs.writeFileSync(winPort, '');
    const winTarget = lm.resolveLaunchTarget({
      platform: 'win32',
      env: { PORTABLE_EXECUTABLE_FILE: winPort },
      execPath: 'C:\\Temp\\electron.exe',
      appPath: tmpDir
    });
    assert.equal(winTarget.mode, 'portable');
    assert.equal(winTarget.target, winPort);

    const devTarget = lm.resolveLaunchTarget({
      platform: 'linux',
      env: {},
      isPackaged: false,
      execPath: '/repo/node_modules/.bin/electron',
      appPath: '/repo'
    });
    assert.equal(devTarget.mode, 'dev');
    assert.deepEqual(devTarget.args, ['/repo']);

    // 2. buildLinuxDesktopEntry includes %U, MimeType, omnideck scheme, and actions
    const desktop = lm.buildLinuxDesktopEntry({
      execLine: devTarget.execLine,
      workDir: '/repo',
      includeMimeTypes: true
    });
    assert.ok(desktop.includes('Type=Application'));
    assert.ok(desktop.includes('Name=OmniDeck Studio'));
    assert.ok(desktop.includes('%U'));
    assert.ok(desktop.includes('MimeType='));
    assert.ok(desktop.includes('x-scheme-handler/omnideck'));
    assert.ok(desktop.includes('[Desktop Action ForceX11]'));
    assert.ok(desktop.includes('[Desktop Action LowSpec]'));

    // 3. getLauncherPaths across Linux & Windows
    const lp = lm.getLauncherPaths({ platform: 'linux', homeDir: '/home/u', env: { XDG_DATA_HOME: '/data' } });
    assert.equal(lp.desktopFile, '/data/applications/io.github.archkaine.BandcampPlayer.desktop');
    const wp = lm.getLauncherPaths({ platform: 'win32', homeDir: 'C:\\Users\\u', env: { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' } });
    assert.ok(wp.startMenuShortcut.endsWith('OmniDeck Studio.lnk'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 4. Packaging & windowsHide invariants across main/ modules
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('main/**/*'), 'package.json build.files must include main/**/*');
  for (const mod of ['adblock-extensions.js', 'web-stream-protocol.js', 'bandcamp-view.js', 'launcher-manager.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'main', mod), 'utf8');
    if (/\bspawn(?:Sync)?\(/.test(src)) {
      assert.ok(src.includes('windowsHide: true'), `main/${mod} spawn calls must include windowsHide: true`);
    }
  }

  // 5. Preload, Prefs UI, and first-run prompt wiring
  const preloadJs = fs.readFileSync(path.join(ROOT, 'deck-preload.js'), 'utf8');
  assert.ok(preloadJs.includes('launcher:'), 'deck-preload.js must expose launcher bridge');
  const prefsJs = fs.readFileSync(path.join(ROOT, 'prefs-ui.js'), 'utf8');
  for (const id of ['p-launcher-install', 'p-launcher-remove', 'p-launcher-proto', 'p-login-item', 'p-inotify-status']) {
    assert.ok(prefsJs.includes(`id="${id}"`), `prefs-ui.js must include #${id}`);
  }
  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  assert.ok(deckJs.includes('initLauncherPrompt'), 'deck.js must include one-time first-run launcher prompt');
});

test('Phase 3A Unified Media Library: SQLite v3 saved_streams, media_progress, resume & UI invariants', () => {
  const { normalizeStreamKey } = require('../db-manager');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-v3-test-'));
  try {
    const dbm = getDbManager(tmpDir);
    assert.equal(dbm.getMeta('schema_version'), '3');

    // Canonical stream key normalization
    assert.deepEqual(normalizeStreamKey('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12'), { id: 'yt:dQw4w9WgXcQ', source: 'youtube' });
    assert.deepEqual(normalizeStreamKey('https://youtu.be/dQw4w9WgXcQ'), { id: 'yt:dQw4w9WgXcQ', source: 'youtube' });
    assert.deepEqual(normalizeStreamKey('https://artist.bandcamp.com/album/foo?from=discover'), { id: 'bc:https://artist.bandcamp.com/album/foo', source: 'bandcamp' });
    assert.deepEqual(normalizeStreamKey('https://vimeo.com/12345678'), { id: 'vimeo:12345678', source: 'vimeo' });

    // Saved streams CRUD + play counter preservation across upsert
    const saved = dbm.saveStream({
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'Studio Session',
      artist: 'OmniDeck Labs',
      duration: 600,
      tags: ['synth', 'live']
    });
    assert.equal(saved.id, 'yt:dQw4w9WgXcQ');
    assert.equal(saved.source, 'youtube');
    assert.deepEqual(saved.tags, ['synth', 'live']);
    assert.equal(dbm.recordStreamPlay('https://youtu.be/dQw4w9WgXcQ'), true);
    dbm.saveStream({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Studio Session (HD)', duration: 600 });
    const list = dbm.listSavedStreams();
    assert.equal(list.length, 1);
    assert.equal(list[0].title, 'Studio Session (HD)');
    assert.equal(list[0].playCount, 1);
    assert.equal(dbm.deleteSavedStream(saved.id), true);
    assert.equal(dbm.listSavedStreams().length, 0);

    // Media progress & Continue list (incomplete >= 5s only; >=95% marks completed)
    dbm.saveProgress({ mediaKey: 'yt:abc', source: 'youtube', title: 'Tutorial', url: 'https://youtu.be/abc', positionSec: 120, durationSec: 600 });
    dbm.saveProgress({ mediaKey: '/vid/movie.mkv', source: 'local', title: 'Concert Film', url: '/vid/movie.mkv', positionSec: 420, durationSec: 1800 });
    dbm.saveProgress({ mediaKey: 'yt:done', source: 'youtube', title: 'Finished', url: 'https://youtu.be/done', positionSec: 590, durationSec: 600 });
    dbm.saveProgress({ mediaKey: 'yt:tiny', source: 'youtube', title: 'Just Started', url: 'https://youtu.be/tiny', positionSec: 2, durationSec: 600 });

    const cont = dbm.listContinueItems(20);
    assert.equal(cont.length, 2);
    assert.equal(dbm.getProgress('yt:done').completed, true);
    assert.equal(dbm.getProgress('yt:abc').positionSec, 120);
    assert.equal(dbm.clearProgress('yt:abc'), true);
    assert.equal(dbm.listContinueItems(20).length, 1);
  } finally {
    closeAllDbs();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Wiring invariants across library-manager, preload, library-ui, deck.html & deck.js
  const libMgr = fs.readFileSync(path.join(ROOT, 'library-manager.js'), 'utf8');
  for (const ch of ['lib:list-saved-streams', 'lib:save-stream', 'lib:delete-saved-stream', 'lib:save-progress', 'lib:list-continue', 'lib:clear-progress']) {
    assert.ok(libMgr.includes(ch), `library-manager.js must register ${ch}`);
  }
  const preloadJs = fs.readFileSync(path.join(ROOT, 'deck-preload.js'), 'utf8');
  for (const fn of ['listSavedStreams:', 'saveStream:', 'deleteSavedStream:', 'saveProgress:', 'listContinue:', 'clearProgress:']) {
    assert.ok(preloadJs.includes(fn), `deck-preload.js must expose ${fn}`);
  }
  const libUi = fs.readFileSync(path.join(ROOT, 'library-ui.js'), 'utf8');
  assert.ok(libUi.includes("smartView === 'streams'"), 'library-ui.js must render Saved Streams view');
  assert.ok(libUi.includes("smartView === 'continue'"), 'library-ui.js must render Continue view');
  const deckHtml = fs.readFileSync(path.join(ROOT, 'deck.html'), 'utf8');
  assert.ok(deckHtml.includes('id="video-save-btn"'), 'deck.html must include #video-save-btn');
  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  assert.ok(deckJs.includes('function saveCurrentMediaProgress('), 'deck.js must save media progress');
  assert.ok(deckJs.includes('function syncVideoSaveBtn('), 'deck.js must sync #video-save-btn');
});

test('Phase 3B Universal Ctrl+K Omnibar: v1.1.0 plugin, workspaces, queue, streams, continue & YouTube search', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'bundled-plugins', 'command-palette', 'manifest.json'), 'utf8'));
  assert.equal(manifest.version, '1.1.0');

  const cmdJs = fs.readFileSync(path.join(ROOT, 'bundled-plugins', 'command-palette', 'index.js'), 'utf8');
  for (const token of [
    'listWorkspaces',
    'OmniDeckQueue',
    'continueItems',
    'savedStreams',
    'omnideck:search-youtube',
    'omnideck:send-web-url',
    'Stream URL',
    'body.low-spec .od-cmdp-backdrop'
  ]) {
    assert.ok(cmdJs.includes(token), `command-palette v1.1.0 must include ${token}`);
  }

  const wsJs = fs.readFileSync(path.join(ROOT, 'workspace-layout.js'), 'utf8');
  assert.ok(wsJs.includes('listWorkspaces()'), 'workspace-layout.js must expose listWorkspaces()');
  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  assert.ok(deckJs.includes('window.OmniDeckQueue ='), 'deck.js must expose window.OmniDeckQueue');
  assert.ok(deckJs.includes("window.addEventListener('omnideck:search-youtube'"), 'deck.js must handle omnideck:search-youtube');
});

test('Phase 3C Context-Aware DSP: schema defaults/sanitization, deck switcher & prefs UI', () => {
  const { DEFAULT_DECK_PREFS, applyDeckPrefsPatch } = require('../deck-prefs-schema');

  assert.equal(DEFAULT_DECK_PREFS.contextDspAutoSwitch, false);
  assert.equal(DEFAULT_DECK_PREFS.contextMusicEqPreset, '');
  assert.equal(DEFAULT_DECK_PREFS.contextVideoEqPreset, 'Podcast / Speech');
  assert.equal(DEFAULT_DECK_PREFS.contextVideoBypassCrossfeed, true);
  assert.equal(DEFAULT_DECK_PREFS.contextVideoDisableGlue, true);

  const target = { ...DEFAULT_DECK_PREFS };
  applyDeckPrefsPatch(target, {
    contextDspAutoSwitch: true,
    contextMusicEqPreset: '  Rock  ',
    contextVideoEqPreset: 'Vocal Clarity' + 'x'.repeat(200),
    contextVideoBypassCrossfeed: false,
    contextVideoDisableGlue: 'nope'
  });
  assert.equal(target.contextDspAutoSwitch, true);
  assert.equal(target.contextMusicEqPreset, 'Rock');
  assert.equal(target.contextVideoEqPreset.length, 120);
  assert.equal(target.contextVideoBypassCrossfeed, false);
  assert.equal(target.contextVideoDisableGlue, true);

  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  for (const token of [
    'function applyContextDspForTrack(',
    'savedMusicDspSnapshot',
    'window.OmniDeckContextDSP = {',
    'applyContextDspForTrack(track);'
  ]) {
    assert.ok(deckJs.includes(token), `deck.js must include ${token}`);
  }

  const prefsJs = fs.readFileSync(path.join(ROOT, 'prefs-ui.js'), 'utf8');
  for (const id of [
    'p-ctx-dsp-badge',
    'p-ctx-dsp-auto',
    'p-ctx-music-preset',
    'p-ctx-video-preset',
    'p-ctx-vid-nocrossfeed',
    'p-ctx-vid-noglue'
  ]) {
    assert.ok(prefsJs.includes(id), `prefs-ui.js must include #${id}`);
  }
});

test('Profile Backup & Restore: round-trip zip, SQLite snapshot, cache exclusion, zip-slip guard & rollback copy', () => {
  const AdmZip = require('adm-zip');
  const { getDbManager, closeAllDbs } = require('../db-manager');
  const {
    BACKUP_FORMAT,
    BACKUP_VERSION,
    exportProfileBackup,
    inspectProfileBackup,
    restoreProfileBackup
  } = require('../main/profile-backup');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-backup-test-'));
  const srcDir = path.join(tmpRoot, 'src');
  const dstDir = path.join(tmpRoot, 'dst');
  const zipPath = path.join(tmpRoot, 'backup.zip');
  const evilZipPath = path.join(tmpRoot, 'evil.zip');
  const noPluginZipPath = path.join(tmpRoot, 'no-plugins.zip');

  try {
    fs.mkdirSync(path.join(srcDir, 'playlists'), { recursive: true });
    fs.mkdirSync(path.join(srcDir, 'plugins', 'my-plugin'), { recursive: true });
    fs.mkdirSync(path.join(srcDir, 'cover-cache'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'gm-store.json'), JSON.stringify({ hello: 'world' }));
    fs.writeFileSync(path.join(srcDir, 'desktop-settings.json'), JSON.stringify({ theme: 'dark' }));
    fs.writeFileSync(path.join(srcDir, 'playlists', 'favs.m3u'), '#EXTM3U\n/a.flac\n');
    fs.writeFileSync(path.join(srcDir, 'plugins', 'my-plugin', 'manifest.json'), JSON.stringify({ id: 'my-plugin' }));
    fs.writeFileSync(path.join(srcDir, 'cover-cache', 'skip.jpg'), 'cache');
    fs.writeFileSync(path.join(srcDir, 'waveform-cache.json'), '{}');

    const dbMgr = getDbManager(srcDir);
    dbMgr.saveStream({ streamKey: 'yt:bak1', title: 'Backup Stream', url: 'https://youtu.be/bak1', sourceType: 'youtube' });

    const exp = exportProfileBackup({
      userDataDir: srcDir,
      outPath: zipPath,
      appVersion: '5.0.2',
      includePlugins: true,
      dbManager: dbMgr
    });
    assert.equal(exp.ok, true);
    assert.equal(exp.manifest.format, BACKUP_FORMAT);
    assert.equal(exp.manifest.version, BACKUP_VERSION);
    assert.ok(!exp.manifest.items.some((i) => i.includes('cover-cache') || i.includes('waveform-cache')));

    const expNoPl = exportProfileBackup({
      userDataDir: srcDir,
      outPath: noPluginZipPath,
      appVersion: '5.0.2',
      includePlugins: false,
      dbManager: dbMgr
    });
    assert.equal(expNoPl.ok, true);
    assert.ok(!expNoPl.manifest.items.some((i) => i.startsWith('plugins/')));

    const insp = inspectProfileBackup(zipPath);
    assert.equal(insp.ok, true);
    assert.equal(insp.hasStore, true);
    assert.equal(insp.hasDb, true);
    assert.equal(insp.hasPlaylists, true);
    assert.equal(insp.hasPlugins, true);

    // Reject zip-slip archives
    const evilZip = new AdmZip();
    evilZip.addFile('manifest.json', Buffer.from(JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION })));
    evilZip.addFile('escaped.json', Buffer.from('{}'));
    evilZip.getEntry('escaped.json').entryName = '../escaped.json';
    evilZip.writeZip(evilZipPath);
    const evilInsp = inspectProfileBackup(evilZipPath);
    assert.equal(evilInsp.ok, false);
    assert.match(evilInsp.error, /Unsafe path/i);

    // Restore into dstDir that already has a file so rollback copy is created
    fs.mkdirSync(dstDir, { recursive: true });
    fs.writeFileSync(path.join(dstDir, 'gm-store.json'), JSON.stringify({ old: true }));
    let closedCalled = false;
    const res = restoreProfileBackup({
      zipPath,
      userDataDir: dstDir,
      closeDbs: () => { closedCalled = true; closeAllDbs(); }
    });
    assert.equal(res.ok, true);
    assert.equal(closedCalled, true);
    assert.equal(fs.existsSync(res.safetyBackupDir), true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(res.safetyBackupDir, 'gm-store.json'), 'utf8')).old, true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'gm-store.json'), 'utf8')).hello, 'world');
    assert.ok(fs.existsSync(path.join(dstDir, 'playlists', 'favs.m3u')));
    assert.ok(fs.existsSync(path.join(dstDir, 'plugins', 'my-plugin', 'manifest.json')));

    const restoredDb = getDbManager(dstDir);
    assert.equal(restoredDb.listSavedStreams().some((s) => s.streamKey === 'yt:bak1'), true);
  } finally {
    closeAllDbs();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  const mainJs = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  assert.ok(mainJs.includes("require('./main/profile-backup')"));
  assert.ok(mainJs.includes('profileBackupManager.registerIpc(ipcMain)'));
  const preloadJs = fs.readFileSync(path.join(ROOT, 'deck-preload.js'), 'utf8');
  assert.ok(preloadJs.includes('exportProfile:'));
  assert.ok(preloadJs.includes('restoreProfile:'));
  const prefsJs = fs.readFileSync(path.join(ROOT, 'prefs-ui.js'), 'utf8');
  assert.ok(prefsJs.includes('p-backup-export'));
  assert.ok(prefsJs.includes('p-backup-restore'));
});

test('Phase 4: omnideck:// local control protocol & ffmpeg A-B clip exporter', () => {
  const { parseOmnideckUri, extractOmnideckUris } = require('../main/omnideck-protocol');
  const { buildFfmpegClipArgs, sanitizeBaseName } = require('../main/clip-exporter');

  assert.deepEqual(parseOmnideckUri('omnideck://play')?.action, 'play');
  assert.equal(parseOmnideckUri('omnideck://play-pause')?.action, 'toggle');
  assert.equal(parseOmnideckUri('omnideck://seek?sec=95.5')?.sec, 95.5);
  assert.equal(parseOmnideckUri('omnideck://volume?level=75')?.level, 0.75);
  assert.equal(parseOmnideckUri('omnideck://volume?level=0.4')?.level, 0.4);
  assert.equal(parseOmnideckUri('omnideck://open?url=https%3A%2F%2Fyoutu.be%2Fabc&audio=1')?.audioOnly, true);
  assert.equal(parseOmnideckUri('omnideck://search?q=live%20jazz')?.query, 'live jazz');
  assert.equal(parseOmnideckUri('omnideck://workspace?name=Video')?.name, 'Video');
  assert.equal(parseOmnideckUri('omnideck://eq?preset=Rock')?.preset, 'Rock');
  assert.equal(parseOmnideckUri('omnideck://export-clip')?.action, 'export-clip');
  assert.equal(parseOmnideckUri('omnideck://play-file?path=%2Ftmp%2Fsong.flac')?.filePath, '/tmp/song.flac');

  // Security & validation rejections
  assert.equal(parseOmnideckUri('https://example.com'), null);
  assert.equal(parseOmnideckUri('omnideck://open?url=javascript%3Aalert(1)'), null);
  assert.equal(parseOmnideckUri('omnideck://seek?sec=-5'), null);
  assert.equal(parseOmnideckUri('omnideck://volume?level=150'), null);
  assert.equal(parseOmnideckUri('omnideck://play-file?path=relative/song.flac'), null);
  assert.equal(parseOmnideckUri('omnideck://unknown-action'), null);

  assert.deepEqual(extractOmnideckUris(['electron', '.', 'omnideck://next', '--flag']), ['omnideck://next']);

  // ffmpeg clip exporter args & sanitization
  assert.equal(sanitizeBaseName('Artist: Live? / 2026'), 'Artist_ Live_ _ 2026');
  const wavArgs = buildFfmpegClipArgs({
    inputPath: '/in/song.flac',
    outputPath: '/out/clip.wav',
    startSec: 12.5,
    endSec: 42.5,
    format: 'wav'
  });
  assert.ok(wavArgs.includes('-ss') && wavArgs.includes('12.500'));
  assert.ok(wavArgs.includes('-t') && wavArgs.includes('30.000'));
  assert.ok(wavArgs.includes('pcm_s24le'));

  const mp4CopyArgs = buildFfmpegClipArgs({
    inputPath: '/in/video.mkv',
    outputPath: '/out/clip.mp4',
    startSec: 5,
    endSec: 20,
    format: 'mp4'
  });
  assert.ok(mp4CopyArgs.includes('-c') && mp4CopyArgs.includes('copy'));
  assert.throws(() => buildFfmpegClipArgs({ inputPath: '/a', outputPath: '/b', startSec: 10, endSec: 5, format: 'wav' }));

  const clipSrc = fs.readFileSync(path.join(ROOT, 'main', 'clip-exporter.js'), 'utf8');
  assert.ok(clipSrc.includes('windowsHide: true'), 'clip-exporter.js must pass windowsHide: true to spawn()');

  const mainJs = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  assert.ok(mainJs.includes("app.on('open-url'"));
  assert.ok(mainJs.includes('omnideckProtocolManager.handleArgv(commandLine)'));
  assert.ok(mainJs.includes('clipExporterManager.registerIpc(ipcMain)'));

  const preloadJs = fs.readFileSync(path.join(ROOT, 'deck-preload.js'), 'utf8');
  assert.ok(preloadJs.includes('exportClip:'));

  const deckHtml = fs.readFileSync(path.join(ROOT, 'deck.html'), 'utf8');
  for (const id of ['video-clip-a-btn', 'video-clip-b-btn', 'video-clip-export-btn']) {
    assert.ok(deckHtml.includes(`id="${id}"`), `deck.html must include #${id}`);
  }
  const deckJs = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
  assert.ok(deckJs.includes('window.OmniDeckClip = {'));
  assert.ok(deckJs.includes("cmd.type === 'omnideck-uri'"));
});

test('video-stage-ui.js: SponsorBlock markers/matching, chapters, speed labels, lang HTML & track metadata', () => {
  const vui = require('../video-stage-ui');

  const segs = [
    { uuid: 's1', category: 'sponsor', start: 10, end: 30 },
    { uuid: 's2', category: 'intro', start: 0, end: 5 }
  ];
  const html = vui.buildSponsorMarkersHtml(segs, 100, true);
  assert.ok(html.includes('left:10.00%;width:20.00%;background:#00d400'));
  assert.equal(vui.buildSponsorMarkersHtml(segs, 100, false), '');
  assert.equal(vui.buildSponsorMarkersHtml(segs, 0, true), '');

  const skipped = new Set(['s2']);
  assert.equal(vui.findMatchingSponsorSegment(segs, 15, skipped)?.uuid, 's1');
  assert.equal(vui.findMatchingSponsorSegment(segs, 2, skipped), null);
  assert.equal(vui.findMatchingSponsorSegment(segs, 29.8, new Set()), null);

  const chs = [{ start: 0, end: 60, title: 'Intro' }, { start: 60, end: 180, title: 'Solo' }];
  assert.equal(vui.resolveActiveChapter(chs, 10)?.title, 'Intro');
  assert.equal(vui.resolveActiveChapter(chs, 120)?.title, 'Solo');
  assert.equal(vui.resolveActiveChapter([], 10), null);

  assert.equal(vui.formatPlaybackSpeedLabel(1), '1.0×');
  assert.equal(vui.formatPlaybackSpeedLabel(1.25), '1.25×');
  const langHtml = vui.buildAudioLangOptionsHtml([{ code: 'en', label: 'English <US>' }]);
  assert.ok(langHtml.includes('value="auto"'));
  assert.ok(langHtml.includes('English &lt;US&gt;'));

  assert.equal(vui.getTrackBookmarkUrl({ webUrl: 'https://youtu.be/xyz' }), 'https://youtu.be/xyz');
  assert.equal(vui.getTrackBookmarkUrl({ webUrl: 'file:///a.mp4' }), '');
  assert.equal(vui.getTrackSourceKind({ webUrl: 'https://www.youtube.com/watch?v=1' }), 'youtube');
  assert.equal(vui.getTrackSourceKind({ webUrl: 'https://vimeo.com/123' }), 'vimeo');
  assert.equal(vui.getTrackSourceKind({ isLocal: false }), 'bandcamp');
  assert.equal(vui.getTrackSourceKind({ isLocal: true }), 'local');

  const deckHtml = fs.readFileSync(path.join(ROOT, 'deck.html'), 'utf8');
  assert.ok(deckHtml.indexOf('src="video-stage-ui.js"') < deckHtml.indexOf('src="deck.js"'));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('video-stage-ui.js'));
});

test('UI layout & overlap fixes: library columns min-width, header scroll sync, smart-view grids & prefs overflow', () => {
  const libCss = fs.readFileSync(path.join(ROOT, 'library-ui.css'), 'utf8');
  assert.ok(libCss.includes('minmax(105px, 165px) minmax(110px, 175px) minmax(0, 1fr)'), 'lib-panes must shrink responsively at 820px default width');
  assert.ok(libCss.includes('min-width: var(--lib-track-min-w, 0);'), 'lib-track-row must enforce --lib-track-min-w floor');
  assert.ok(libCss.includes('#lib-tracks {\n  overflow-x: auto;'), '#lib-tracks must allow horizontal scrolling instead of crushing columns');
  for (const cls of ['.lib-row-streams', '.lib-row-continue', '.lib-row-playlists', '.lib-row-duplicates']) {
    assert.ok(libCss.includes(cls), `library-ui.css must define ${cls}`);
  }

  const libJs = fs.readFileSync(path.join(ROOT, 'library-ui.js'), 'utf8');
  assert.ok(libJs.includes("const widths = ['minmax(140px, 1fr)'];"), 'Title column must enforce minimum 140px floor');
  assert.ok(libJs.includes('--lib-track-min-w'), 'applyLibViewLayout must compute --lib-track-min-w');
  assert.ok(libJs.includes('function setTrackHeaderMode('), 'library-ui.js must switch headers per smart view');
  assert.ok(libJs.includes('hw.scrollLeft = tracksEl.scrollLeft'), 'header wrapper must sync horizontal scroll with #lib-tracks');
  assert.ok(libJs.includes('tracksEl.__renderTrackRow = renderTrackRowHtml;'), 'progressive scroll must use fresh track row renderer');
  assert.ok(libJs.includes('overflow: hidden; text-overflow: ellipsis;'), '.lib-sort-col must truncate cleanly');

  const prefsCss = fs.readFileSync(path.join(ROOT, 'prefs-ui.css'), 'utf8');
  assert.ok(prefsCss.includes('minmax(145px, 180px) minmax(0, 1fr)'), 'prefs-body must allow pane shrinking');
  assert.ok(prefsCss.includes('overflow-wrap: anywhere;'), '.prefs-hint must wrap long paths');
});
test('main/musicbrainz.js — Lucene escaping, query builders & smart track matching', () => {
  const mb = require('../main/musicbrainz');
  assert.match(mb.MB_USER_AGENT, /^OmniDeckStudio\/\d+\.\d+\.\d+/);
  assert.equal(mb.escapeLucene('AC/DC: Back (In) [Black]!'), 'AC\\/DC\\: Back \\(In\\) \\[Black\\]\\!');
  assert.equal(
    mb.buildReleaseQuery({ artist: 'Sunn O)))', album: 'Black One' }),
    'release:"Black One" AND artist:"Sunn O\\)\\)\\)"'
  );
  assert.equal(
    mb.buildRecordingQuery({ artist: 'Daft Punk', title: 'Around the World' }),
    'recording:"Around the World" AND artist:"Daft Punk"'
  );
  assert.equal(
    mb.formatArtistCredit([
      { name: 'Artist A', joinphrase: ' & ' },
      { artist: { name: 'Artist B' }, joinphrase: '' }
    ]),
    'Artist A & Artist B'
  );

  const mbTracks = [
    { number: 1, title: 'Intro (Remastered)', lengthMs: 90000 },
    { number: 2, title: 'Main Theme', lengthMs: 240000 },
    { number: 3, title: 'Outro', lengthMs: 120000 }
  ];
  const used = new Set();
  // Title match ignores parentheticals
  const m1 = mb.matchTrackToRelease({ title: 'Intro', trackNo: '9', duration: 300 }, mbTracks, 2, used);
  assert.equal(m1.number, 1);
  // Duration match when title/trackNo missing
  const m2 = mb.matchTrackToRelease({ title: 'Unknown', trackNo: '', duration: 121.5 }, mbTracks, 0, used);
  assert.equal(m2.number, 3);
  // Remaining unused track
  const m3 = mb.matchTrackToRelease({ title: '', trackNo: '2', duration: 0 }, mbTracks, 0, used);
  assert.equal(m3.number, 2);
});
test('main/musicbrainz.js — fpcalc output & AcoustID response parsers', () => {
  const mb = require('../main/musicbrainz');

  const jsonParsed = mb.parseFpcalcOutput('{"duration": 214.7, "fingerprint": "AQADtMmy"}');
  assert.deepEqual(jsonParsed, { duration: 215, fingerprint: 'AQADtMmy' });

  const textParsed = mb.parseFpcalcOutput('FILE=/tmp/a.flac\nDURATION=180\nFINGERPRINT=AQAB1234\n');
  assert.deepEqual(textParsed, { duration: 180, fingerprint: 'AQAB1234' });
  assert.equal(mb.parseFpcalcOutput(''), null);

  const recs = mb.parseAcoustIdResponse({
    status: 'ok',
    results: [
      {
        score: 0.962,
        recordings: [
          {
            id: 'rec-1',
            title: 'Dragon Forge',
            duration: 242,
            artists: [{ name: 'ArchKaine' }],
            releasegroups: [
              {
                id: 'rg-1',
                title: 'Forged in Fire',
                releases: [{ id: 'rel-1', title: 'Forged in Fire', date: { year: 2025 } }]
              }
            ]
          }
        ]
      }
    ]
  });
  assert.equal(recs.length, 1);
  assert.equal(recs[0].title, 'Dragon Forge');
  assert.equal(recs[0].artist, 'ArchKaine');
  assert.equal(recs[0].album, 'Forged in Fire');
  assert.equal(recs[0].year, '2025');
  assert.equal(recs[0].score, 96);
  assert.equal(recs[0].releaseId, 'rel-1');
  assert.equal(recs[0].releaseGroupId, 'rg-1');
});
test('autodj-core.js — directional Camelot, acoustic energy fusion & beam-search batch sequencing', () => {
  const core = require('../autodj-core');

  // Directional Camelot: +2 energy boost rewarded in ramp/heavy, -1 favored in chill
  assert.equal(core.camelotCompat('8A', '10A'), 0.3);
  assert.equal(core.camelotCompat('8A', '10A', 'ramp'), 0.9);
  assert.equal(core.camelotCompat('8A', '3A', 'heavy'), 0.7);
  assert.equal(core.camelotCompat('8A', '7A', 'chill'), 0.95);
  assert.equal(core.camelotCompat('8B', '8A', 'chill'), 0.95);

  // Composite acoustic energy separates dense/loud tracks from dynamic/quiet ones at same BPM
  const heavyTrack = { bpm: 128, lufs: -6.5, drScore: 5 };
  const chillTrack = { bpm: 128, lufs: -17.5, drScore: 14 };
  const eHeavy = core.computeTrackEnergy(heavyTrack);
  const eChill = core.computeTrackEnergy(chillTrack);
  assert.ok(eHeavy > eChill + 0.35, `Expected heavy (${eHeavy}) >> chill (${eChill})`);
  assert.equal(core.computeTrackEnergy({ title: 'No Metrics' }), null);

  // Beam-search sequencer builds an ascending ramp chain instead of clashing or stalling
  const ref = { path: '/ref.flac', artist: 'Seed', album: 'S0', bpm: 100, camelot: '8A', lufs: -14, drScore: 11 };
  const candidates = [
    { score: 5.0, primary: 'synth', reason: 'synth', track: { path: '/a.flac', artist: 'A1', album: 'Alb1', bpm: 106, camelot: '9A', lufs: -12, drScore: 10 } },
    { score: 4.9, primary: 'electro', reason: 'electro', track: { path: '/b.flac', artist: 'B1', album: 'Alb2', bpm: 114, camelot: '11A', lufs: -10, drScore: 8 } },
    { score: 4.85, primary: 'techno', reason: 'techno', track: { path: '/c.flac', artist: 'C1', album: 'Alb3', bpm: 122, camelot: '1A', lufs: -8, drScore: 6 } },
    { score: 4.95, primary: 'ambient', reason: 'ambient', track: { path: '/d.flac', artist: 'D1', album: 'Alb4', bpm: 78, camelot: '2B', lufs: -19, drScore: 15 } }
  ];
  const chain = core.sequenceAutoDjBatch(candidates, {
    pickCount: 3,
    topK: 4,
    refTrack: ref,
    energyMode: 'ramp',
    diversity: 0.6,
    variety: 0,
    tempoWeight: 0.8,
    harmonicWeight: 0.8,
    rng: () => 0.5
  });
  assert.equal(chain.length, 3);
  assert.deepEqual(chain.map((c) => c.track.bpm), [106, 114, 122]);
  assert.ok(chain[1].reason.includes('energy boost (+2)') || chain[1].reason.includes('smooth ramp'));
});
test('autodj-core.js — sludge/doom mode favors low-ish BPM, heavy density & minor keys', () => {
  const core = require('../autodj-core');

  // Minor-key preference & dark B->A pivot in sludge mode
  assert.equal(core.camelotCompat('4A', '4A', 'sludge'), 1.0);
  assert.equal(core.camelotCompat('4A', '5A', 'sludge'), 0.92);
  assert.equal(core.camelotCompat('4B', '4A', 'sludge'), 0.95);
  assert.ok(core.camelotCompat('4A', '4B', 'sludge') < 0.5);

  // Density is BPM-independent: slow crushed sludge beats fast airy pop
  const sludgeTrack = { bpm: 74, camelot: '4A', lufs: -6.5, drScore: 5 };
  const airyTrack = { bpm: 132, camelot: '4B', lufs: -17.0, drScore: 14 };
  assert.ok(core.computeTrackDensity(sludgeTrack) >= 0.75);
  assert.ok(core.computeTrackDensity(airyTrack) <= 0.25);

  const goodTr = core.scoreTransition(
    { bpm: 78, camelot: '4A', lufs: -7.0, drScore: 6 },
    sludgeTrack,
    { energyMode: 'sludge', tempoWeight: 0.7, harmonicWeight: 0.7 }
  );
  const badTr = core.scoreTransition(
    { bpm: 78, camelot: '4A', lufs: -7.0, drScore: 6 },
    airyTrack,
    { energyMode: 'sludge', tempoWeight: 0.7, harmonicWeight: 0.7 }
  );
  assert.ok(goodTr.score > badTr.score + 1.0, `Expected sludge (${goodTr.score}) >> airy (${badTr.score})`);
});
