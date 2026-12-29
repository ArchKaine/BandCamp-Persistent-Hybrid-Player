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

test('bundled-plugins: all 5 flagship plugins have valid manifests and syntax-checked entry scripts', () => {
  const expected = [
    'auto-dj-cockpit',
    'command-palette',
    'device-dsp-profiles',
    'milkdrop-studio',
    'true-peak-meter'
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
  }
});

test('plugin-manager: seeds bundled plugins once and respects user edits & uninstalls', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnideck-plugins-test-'));
  try {
    const dbm = getDbManager(tmpDir);
    const bundledDir = path.join(ROOT, 'bundled-plugins');

    // First launch seeds all 5 bundled plugins
    const pm1 = new PluginManager({ configDir: tmpDir, bundledDir, getDb: () => dbm });
    const list1 = pm1.listForRenderer();
    assert.equal(list1.length, 5);
    assert.ok(list1.every((p) => p.valid && p.enabled));

    // User modifies one plugin — re-instantiating must NOT overwrite it
    const editedPath = path.join(tmpDir, 'plugins', 'command-palette', 'index.js');
    const marker = '// USER-EDIT-PRESERVED\n';
    fs.writeFileSync(editedPath, marker + fs.readFileSync(editedPath, 'utf8'), 'utf8');
    new PluginManager({ configDir: tmpDir, bundledDir, getDb: () => dbm });
    assert.ok(fs.readFileSync(editedPath, 'utf8').startsWith(marker));

    // User uninstalls one plugin — re-instantiating must NOT resurrect it
    const uninst = pm1.uninstall('true-peak-meter');
    assert.equal(uninst.ok, true);
    assert.equal(fs.existsSync(path.join(tmpDir, 'plugins', 'true-peak-meter')), false);
    const pm3 = new PluginManager({ configDir: tmpDir, bundledDir, getDb: () => dbm });
    const idsAfter = pm3.listForRenderer().map((p) => p.id);
    assert.equal(idsAfter.includes('true-peak-meter'), false);
    assert.equal(idsAfter.length, 4);
  } finally {
    closeAllDbs();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('auto-updater config: package.json publish block, version bump, and CI metadata', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '5.0.1');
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
