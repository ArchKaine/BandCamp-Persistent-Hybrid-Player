# OmniDeck Studio v5 — Developer & Plugin API Reference

OmniDeck Studio v5 exposes five modular runtime surfaces and a standardized local plugin format for extending the workstation without modifying core layout or playback internals:

1. **[BSP Workspace Panel API (`window.OmniDeckPanels`)](#1-bsp-workspace-panel-api-windowomnideckpanels)** — Register custom dockable tiles inside the Blender-style Binary Space Partitioning (BSP) workspace engine.
2. **[Pedalboard DSP, EQ & Insert API (`window.OmniDeckDSP`)](#2-pedalboard-dsp--insert-api-windowomnideckdsp)** — Inspect, reorder, and control the live Web Audio DSP rack, splice custom Web Audio plugin inserts, toggle click-free Master A/B Bypass, switch EQ/AutoEQ/output devices programmatically, and query real-time analysers and Loudness Guard telemetry.
3. **[Auto-DJ Steering & Scorer API (`window.OmniDeckAutoDJ`)](#3-auto-dj-steering--scorer-api-windowomnideckautodj)** — Control live vibe steering, persistent Clean Masters artist exemptions, per-slot queue lock/swap, and register custom candidate scoring plugins.
4. **[Renderer Bridge (`window.deckBridge`)](#4-renderer-bridge-windowdeckbridge)** — Query the library snapshot, run single-pass `ffmpeg` (`ebur128` + `astats`) analysis, generate spectrograms, and subscribe to Linux PipeWire/KDE hardware volume events.
5. **[SQLite Storage Layer (`db-manager.js`)](#5-sqlite-storage-layer-db-managerjs-main-process)** — Main-process `node:sqlite` (`DatabaseSync`) schema and persistence API.
6. **[Plugin Architecture, Runtime Host & Installation](#6-plugin-architecture-runtime-host--installation)** — Directory layout, `manifest.json` specification, `window.OmniDeckPluginHost`, install locations, loading order, and lifecycle rules.

---

## 1. BSP Workspace Panel API (`window.OmniDeckPanels`)

Defined in `workspace-layout.js`. Any script loaded in `deck.html` or via the plugin loader can register a custom panel **before or after `DOMContentLoaded`** (early registrations are automatically queued until the workspace engine initializes).

Registered panels automatically appear in every BSP pane's view dropdown, support pane swapping and pane locking (`🔒`), persist across workspace reloads, and inherit automatic thin vertical/horizontal scrollbars when a tile shrinks.

### Built-in & First-Party Panel IDs

| ID | Label | Type | Notes |
| --- | --- | --- | --- |
| `eq` | 10-Band EQ | Built-in | Cannot be overwritten or unregistered |
| `queue` | Queue | Built-in | Manages its own internal scroll list |
| `library` | Media Library | Built-in | Manages its own internal scroll list |
| `analysis` | Analysis & Meters | Built-in | Locked by default in the `Studio` workspace |
| `lyrics` | Lyrics | Built-in | Supports detached multi-monitor pop-out |
| `audio-lab` | Audio Lab | First-party plugin | Registered by `audio-lab.js` |
| `dsp-rack` | DSP Rack | First-party plugin | Registered by `dsp-rack.js` |

### Methods

#### `window.OmniDeckPanels.registerPanel(def)`

Registers a custom panel with the BSP engine. Returns an `unregister()` cleanup function.

**Parameters (`def`):**

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Unique panel identifier (e.g., `'mid-side-master'`). Built-in and reserved IDs cannot be overwritten. |
| `label` | `string` | Yes | Human-readable label shown in BSP pane view dropdowns. |
| `pref` | `'compact' \| 'wide' \| 'tall'` | No | Layout hint for auto-splitting. Defaults to `'wide'`. |
| `el` | `HTMLElement` | No | Existing DOM element to mount. If omitted, a `<div id="plugin-panel-{id}" class="panel ws-plugin-panel">` is created automatically. |
| `elId` | `string` | No | ID of an existing DOM element to look up if `el` is not provided. |
| `btnId` | `string` | No | Optional toolbar toggle button ID to keep `.active` state synced. |
| `mount(el, ctx)` | `function` | No | Called whenever the panel becomes visible in an active BSP workspace. `ctx` is `{ id, workspaceId }`. |
| `unmount(el)` | `function` | No | Called when the panel is closed, swapped out, or when switching to `Classic` / `Bandcamp` mode. Clean up timers, observers, and event listeners here. |
| `onResize(rect, el)` | `function` | No | Backed by a `ResizeObserver` active only while the panel is mounted. Receives `DOMRectReadOnly` and the panel element. |

#### `window.OmniDeckPanels.unregisterPanel(id)`

Unmounts the panel (if visible), removes its DOM container if auto-created, clears any workspace leaves pointing to `id`, and removes it from view dropdowns. Returns `boolean`.

#### `window.OmniDeckPanels.openPanel(id)`

Opens a registered panel in the active BSP workspace (auto-splitting an unlocked pane if needed). If the user is currently in `Classic` or `Bandcamp` mode, switches to `Studio` (or the first BSP workspace) first. Returns `boolean`.

#### `window.OmniDeckPanels.closePanel(id)`

Removes the panel from the active BSP workspace if currently mounted. Returns `boolean`.

#### `window.OmniDeckPanels.listPanels()`

Returns `Array<{ id: string, label: string, pref: string, builtin: boolean }>` for all built-in and registered panels.

### Workspace Events (`window`)

| Event | `event.detail` | Trigger |
| --- | --- | --- |
| `omnideck:panel-registered` | `{ id, label }` | Fired after a custom panel is registered. |
| `omnideck:workspace-views` | `{ mode, views }` | Fired whenever the active workspace or mounted views change (`mode`: `'classic' \| 'bsp' \| 'bandcamp'`, `views`: `string[]`). |

### Minimal Starter Panel

```js
(() => {
  'use strict';

  function mount(container, { workspaceId }) {
    container.innerHTML = `
      <div style="padding:12px;">
        <strong>Custom Panel</strong>
        <div id="my-dim" style="opacity:0.7;margin-top:6px;">Workspace: ${workspaceId}</div>
      </div>
    `;
    const onDsp = () => {
      const st = window.OmniDeckDSP?.getState();
      console.log('DSP order:', st?.order);
    };
    window.addEventListener('omnideck:dsp-updated', onDsp);
    container.__cleanup = () => window.removeEventListener('omnideck:dsp-updated', onDsp);
  }

  function unmount(container) {
    container.__cleanup?.();
    delete container.__cleanup;
  }

  function onResize(rect, container) {
    const el = container.querySelector('#my-dim');
    if (el) el.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)} px`;
  }

  window.OmniDeckPanels?.registerPanel({
    id: 'example-panel',
    label: 'Example Panel',
    pref: 'compact',
    mount,
    unmount,
    onResize
  });
})();
```

---

## 2. Pedalboard DSP & Insert API (`window.OmniDeckDSP`)

Defined in `deck.js`. Controls the live Web Audio insert rack, custom plugin DSP inserts, Loudness Guard telemetry, and output mastering stage.

### Signal Flow

```text
Dual-Deck A/B Sources (deckA ∥ deckB)
  → Per-Deck ReplayGain (+ Live Loudness Ride)
  → Per-Deck Equal-Power Crossfade Gain (cos / sin)
  → Pre-DSP Sum
      ├─[DRY]─→ Dry Bypass Gain ────────────────────────────────────────────┐
      └─[WET]─→ Preamp (+ RMS Auto-Gain Trim)                               │
                → 10-Band Graphic EQ (Tilt / Scale)                         │
                → Band Solo Audition (24 dB/oct Dual-Bandpass on Alt-Hold)  │
                → [Reorderable Insert Rack: autoeq | defizz | convolver | <plugin inserts>]
                → Crossfeed / Mono Matrix                                   │
                → Stereo Balance (StereoPannerNode)                         │
                → Fletcher–Munson Contour Shelves (95 Hz + 9.5 kHz)         │
                → 4x Oversampled Analog Glue (Tape / Tube / Console)        │
                → Soft Peak Limiter → Wet Bypass Gain ──────────────────────┴→ Post-DSP Sum
  → Pre-Fader Analysers (Live EQ RTA + Spectrum + L/R VU / Vectorscope / True-Peak)
  → Master Gain
  → AudioDestination
```

### Core Rack & State Methods

#### `window.OmniDeckDSP.getState()`

Returns a snapshot of the current DSP rack state, including all registered plugin inserts:

```ts
{
  order: string[], // Built-in IDs ('autoeq' | 'defizz' | 'convolver') + registered plugin insert IDs
  autoEqName: string | null,
  deFizzMode: 'off' | 'auto' | 'on',
  deFizzActive: boolean,
  crossfeed: boolean,
  mono: boolean,
  balance: number, // -1.0 (full L) to +1.0 (full R)
  convolver: {
    enabled: boolean,
    mix: number,   // 0.0 (100% dry) to 1.0 (100% wet)
    irName: string,
    loaded: boolean
  },
  inserts: Array<{
    id: string,
    name: string,
    subtitle: string,
    enabled: boolean,
    panelId: string | null
  }>
}
```

#### `window.OmniDeckDSP.setOrder(newOrder)`

Reorders the insert rack in real time (across both built-in modules and registered plugin inserts) and persists the order to `localStorage` (`bch_dsp_prefs_v1`). Missing valid slots are appended automatically so no module is dropped. Returns `boolean`.

```js
window.OmniDeckDSP.setOrder(['mid-side-master', 'convolver', 'autoeq', 'defizz']);
```

#### `window.OmniDeckDSP.setModule(key, value)`

Updates an individual built-in DSP parameter, rebuilds or ramps audio nodes as needed, persists preferences, and dispatches `omnideck:dsp-updated`.

| `key` | `value` Type | Range / Allowed Values |
| --- | --- | --- |
| `'crossfeed'` | `boolean` | `true \| false` |
| `'mono'` | `boolean` | `true \| false` |
| `'balance'` | `number` | `-1.0` to `1.0` |
| `'deFizzMode'` | `string` | `'off' \| 'auto' \| 'on'` |
| `'convolverEnabled'` | `boolean` | `true \| false` |
| `'convolverMix'` | `number` | `0.0` to `1.0` |

#### `window.OmniDeckDSP.loadImpulseResponse(arrayBuffer, fileName)`

Decodes an Impulse Response audio file (`.wav`, `.flac`, `.aiff`, etc.) into a stereo `AudioBuffer` and enables the `ConvolverNode`. If called before `AudioContext` initializes on first playback, queues the raw bytes and decodes automatically as soon as playback starts.

Returns `Promise<{ ok: boolean, pending?: boolean, irName?: string, duration?: number, sampleRate?: number, error?: string }>`.

#### `window.OmniDeckDSP.clearImpulseResponse()`

Clears the loaded Impulse Response buffer, bypasses the convolver, and reconnects the chain. Returns `boolean`.

### Plugin DSP Insert Methods

Plugins can splice custom stereo Web Audio processing graphs directly into the reorderable **Pedalboard DSP Rack**. Registered inserts automatically appear as draggable cards (with `ON / BYPASS` toggles and `▲ / ▼` reorder controls) inside the **DSP Rack** panel, persist their position in `dspOrder`, and are automatically unregistered and disconnected when a plugin is disabled, reloaded, or uninstalled via `plugin-loader.js`.

#### `window.OmniDeckDSP.registerInsert(def)`

Registers a live Web Audio DSP insert. Returns `boolean`.

**Parameters (`def`):**

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Unique insert identifier (cannot collide with `'autoeq'`, `'defizz'`, or `'convolver'`). |
| `name` | `string` | Yes | Display name shown on the DSP Rack pedal card and signal-flow bar. |
| `createNodes(audioCtx)` | `function` | Yes | Factory called lazily when `AudioContext` becomes available (or changes). Must return `{ input: AudioNode, output: AudioNode }`. |
| `subtitle` | `string` | No | Static subtitle displayed on the DSP Rack card if `getSubtitle` is not provided. |
| `getSubtitle()` | `function` | No | Dynamic subtitle callback (e.g., `'Width 115% • Bass Mono <120Hz'`). |
| `enabled` | `boolean` | No | Initial active state. Defaults to `true`. |
| `isEnabled()` | `function` | No | Dynamic active-state getter. When returning `false`, the insert is cleanly true-bypassed out of the audio graph. |
| `setEnabled(enabled)` | `function` | No | Invoked when the user clicks `ON / BYPASS` on the DSP Rack card. |
| `panelId` | `string` | No | Optional associated BSP panel ID registered via `OmniDeckPanels.registerPanel()`. |
| `dispose()` | `function` | No | Cleanup hook called during `unregisterInsert(id)` to release node references or timers. |

#### `window.OmniDeckDSP.unregisterInsert(id)`

Disconnects the insert's `input` and `output` nodes, invokes `dispose()`, removes it from the registry, rebuilds the live chain, and dispatches `omnideck:dsp-updated`. Returns `boolean`.

#### `window.OmniDeckDSP.setInsertEnabled(id, enabled)`

Toggles a registered plugin insert on or off, invokes its `setEnabled` callback, rebuilds the chain (true bypass when off), and dispatches `omnideck:dsp-updated`. Returns `boolean`.

#### `window.OmniDeckDSP.notifyInsertChanged(id, opts)`

Notifies the DSP engine and DSP Rack UI that a plugin insert's internal parameters or subtitle have changed. Pass `{ rebuild: true }` if the insert's bypass state or node graph topology changed. Returns `boolean`.

### Live Audio, Telemetry & Loudness Guard Methods

| Method | Returns / Behavior |
| --- | --- |
| `getAudioContext()` | Returns the active `AudioContext` instance (or `null` prior to first playback). |
| `getAnalysers()` | Returns `{ left: AnalyserNode \| null, right: AnalyserNode \| null, mono: AnalyserNode \| null }` tapped pre-`masterGain` for custom meters and scopes. |
| `getAudio()` | Returns the active `<audio>` playback element. |
| `getCurrentTrack()` | Returns the currently playing track metadata object (or `null`). |
| `getLimiterReduction()` | Returns the current soft peak limiter gain reduction in dB (`number`, `<= 0`). |
| `getLoudnessState()` | Returns Loudness Guard configuration + live telemetry: `{ autoLevel, liveRide, targetLufs, unscannedTrimDb, limiterEnabled, limiterThreshold, limiterRatio, limiterKnee, limiterRelease, lastTrimDb, lastSource, liveRideDb, reductionDb }`. |
| `setLoudnessGuard(patch)` | Updates Loudness Guard / limiter parameters, recalculates ReplayGain and EQ/limiter nodes, and dispatches `omnideck:dsp-updated`. |
| `applyTrackLoudness(trackPath, metrics)` | Applies newly scanned `lufs` / `truePeak` metrics to matching queue entries and immediately refreshes gain staging if `trackPath` is currently playing. |
| `setLiveRideDb(db)` | Applies a smoothed dynamic gain ride (`-14` to `0` dB) on top of the active ReplayGain stage. |
| `getMasterBypass()` / `setMasterBypass(enabled)` | Gets or toggles click-free Master A/B Bypass (`15 ms` smooth ramp between full EQ+DSP chain and raw ReplayGain-matched dry signal) and updates the titlebar `DSP BYPASSED` badge. |
| `getEqState()` / `setEqPreset(name)` | Inspects active 10-band EQ state + available presets (`presets[]`), or applies a built-in/custom EQ preset programmatically. |
| `getAutoEqProfile()` / `setAutoEqProfile(profile)` | Reads or programmatically applies/clears a parametric AutoEQ profile (`{ name, preamp, filters }` or `null`) without opening a file picker. |
| `getAudioSinkId()` / `setAudioSinkId(sinkId)` | Reads or switches the active audio output device (`AudioContext` + both `deckA` and `deckB`) and persists `audioSinkId`. |
| `getBpmCrossfadeSync()` / `setBpmCrossfadeSync(enabled)` | Reads or toggles BPM-Synced Crossfading (`crossfadeBpmSync`). |

### DSP Events (`window`)

| Event | Trigger |
| --- | --- |
| `omnideck:dsp-updated` | Fired whenever rack order, module toggles, balance, IR state, Loudness Guard settings, or plugin insert states change. Call `window.OmniDeckDSP.getState()` inside the listener to refresh UI. |

### Minimal DSP Insert Plugin Example

```js
(() => {
  'use strict';

  const INSERT_ID = 'warm-tilt-insert';
  let enabled = true;
  let tiltDb = 1.5;
  let shelf = null;
  let ctxRef = null;

  function createNodes(ctx) {
    ctxRef = ctx;
    shelf = ctx.createBiquadFilter();
    shelf.type = 'lowshelf';
    shelf.frequency.value = 180;
    shelf.gain.value = tiltDb;
    return { input: shelf, output: shelf };
  }

  window.OmniDeckDSP?.registerInsert?.({
    id: INSERT_ID,
    name: 'Warm Low Shelf',
    createNodes,
    isEnabled: () => enabled,
    setEnabled: (v) => { enabled = Boolean(v); },
    getSubtitle: () => (enabled ? `+${tiltDb.toFixed(1)} dB @ 180 Hz` : 'Bypassed'),
    dispose: () => { shelf = null; ctxRef = null; }
  });
})();
```

---

## 3. Auto-DJ Steering & Scorer API (`window.OmniDeckAutoDJ`)

Defined in `deck.js` (with shared pure helpers exposed on `window.OmniDeckAutoDjCore` via `autodj-core.js`). Lets plugins steer live Auto-DJ sessions, manage persistent Clean Masters artist exemptions, inspect/lock/swap upcoming queue picks, and inject custom candidate scoring functions.

### Methods

| Method | Description |
| --- | --- |
| `getState()` | Returns `{ mode, busy, steering: { energy, highDr, cleanOnly, deepCuts, eraLock, bannedArtists, cleanExemptArtists }, lastDecision, currentTrack }`. |
| `setMode(mode)` | Switches Auto-DJ mode (`'off' \| 'smart' \| 'genre-any' \| 'genre-all' \| 'discovery' \| 'random'`) and syncs the Queue toolbar button. |
| `setSteering(patch)` | Updates live steering (`energy`: `'neutral' \| 'chill' \| 'lock' \| 'ramp' \| 'heavy'`, `highDr`, `cleanOnly`, `deepCuts`, `eraLock`). |
| `resetSteering()` | Resets session steering & session artist bans while preserving persistent `cleanExemptArtists`. |
| `banArtist(artist)` / `unbanArtist(artist)` | Adds or removes an artist from the current session's exclusion set. |
| `exemptCleanArtist(artist, opts?)` / `unexemptCleanArtist(artist)` | Persistently exempts (or unexempts) an artist from the Clean Masters 16 kHz shelf penalty (`deckPrefs.cleanExemptArtists`). Strips `feat.` / `ft.` / `featuring` by default (`usePrimary: true`). |
| `isCleanExempt(artist, albumArtist?)` / `getCleanExemptArtists()` | Checks exemption status (matching full and primary artist/albumArtist) or lists all saved exemptions. |
| `getUpcoming(limit = 12)` | Returns upcoming queue items after `currentIndex` with `{ index, path, title, artist, album, autoDj, autoDjReason, locked, bpm, camelot, dr, lufs }`. |
| `toggleLockTrack(index)` | Locks or unlocks a queued track so `rerollUpcoming()` preserves locked picks. |
| `swapUpcomingTrack(index)` | Replaces a single upcoming Auto-DJ slot in-place with a fresh candidate. |
| `rerollUpcoming()` | Drops unlocked upcoming Auto-DJ tracks and re-queues a fresh batch with current steering while keeping locked picks. |
| `triggerNow(opts?)` | Runs `triggerLocalAutoDj(opts)` immediately. |
| `registerScorer(id, fn)` / `unregisterScorer(id)` | Registers a custom candidate scorer `fn({ track, refTrack, mode, steering, plays, year, gain }) => { delta?: number, reason?: string }`. Automatically cleaned up by `plugin-loader.js` on plugin disable/reload. |

### Auto-DJ Events (`window`)

| Event | `event.detail` | Trigger |
| --- | --- | --- |
| `omnideck:autodj-updated` | Output of `window.OmniDeckAutoDJ.getState()` | Fired on mode/steering/exemption/ban/lock/swap changes, batch decisions, and track changes. |

---

## 4. Renderer Bridge (`window.deckBridge`)

Exposed to the renderer via `deck-preload.js` (`contextBridge`).

### 3.1 System Volume / PipeWire IPC (`window.deckBridge`)

Used on Linux desktops running PipeWire/PulseAudio (such as KDE Plasma) to track hardware volume knobs and desktop mixer changes via an event-driven `pactl subscribe` + `wpctl get-volume @DEFAULT_AUDIO_SINK@` main-process watcher (debounced `45 ms`, zero polling, cleaned up on `before-quit`).

#### `window.deckBridge.getSystemVolume()`

IPC channel: `deck:get-system-volume`. Starts the event-driven system volume watcher on Linux if not already active and returns the current default sink state:

```ts
Promise<{
  supported: boolean,        // true on Linux with wpctl available; false otherwise
  volume: number,            // Linear PipeWire volume scalar (0.0 to 1.5; 1.0 = 100%)
  muted: boolean,            // true if sink is [MUTED]
  source: 'wpctl' | 'none'
}>
```

#### `window.deckBridge.onSystemVolume(cb)`

IPC channel: `deck:sys-volume-changed`. Subscribes to live default sink volume and mute changes. Returns an unsubscribe function.

```js
const off = window.deckBridge.onSystemVolume(({ supported, volume, muted }) => {
  if (supported) console.log(`System volume: ${Math.round(volume * 100)}%${muted ? ' (muted)' : ''}`);
});
```

### 3.2 Audiophile & Library Bridge (`window.deckBridge.library`)

Handled in `library-manager.js`.

#### `window.deckBridge.library.analyzeAudiophile({ path, force })`

IPC channel: `lib:analyze-audiophile`.

Runs a single-pass `ffmpeg` pipeline (`ebur128=peak=true,astats=metadata=0:reset=0`) on a local audio file, caches the extracted metrics directly into SQLite (`omnideck.db`), and broadcasts `lib:updated`.

* **`path`** (`string`, required): Absolute path to the local audio file.
* **`force`** (`boolean`, optional): Set `true` to bypass the SQLite cache and run a fresh `ffmpeg` pass.

**Returns:**

```ts
Promise<{
  ok: boolean,
  cached?: boolean,
  metrics?: {
    lufs: number | null,         // Integrated Loudness (LUFS)
    truePeak: number | null,     // ITU-R BS.1770 True Peak (dBTP)
    lra: number | null,          // Loudness Range (LU)
    crestFactor: number | null,  // Peak - RMS (dB)
    rmsDb: number | null,        // Overall RMS Level (dB)
    dcOffset: number | null,     // Overall DC Offset
    noiseFloorDb: number | null  // Overall Noise Floor (dB)
  },
  track?: TrackRecord,
  error?: string
}>
```

#### `window.deckBridge.library.inspectSpectrum(filePath)`

IPC channel: `lib:inspect-spectrum`. Generates an `ffmpeg` spectrogram PNG data URL for `filePath`.

### Core Library & Analysis Methods

| Method | IPC Channel | Purpose |
| --- | --- | --- |
| `getSnapshot()` | `lib:get-snapshot` | Returns `{ watchDirs, tracks, playlists, smartPlaylists, lastScanAt, scanning, tagEngine }`. |
| `analyzeDR(opts)` | `lib:analyze-dr` | Dynamic Range (DR) batch/single analysis. |
| `analyzeBpmKey(opts)` | `lib:analyze-bpm-key` | BPM & Camelot musical key analysis. |
| `analyzeBatch(opts)` | `lib:analyze-batch` | Hardware-aware multi-worker batch analysis. |
| `analyzeSingleIfMissing(payload)` | `lib:analyze-single-missing` | Lazy on-play analysis for unanalyzed tracks. |
| `cancelBatchAnalysis()` | `lib:cancel-batch-analysis` | Cancels an active batch analysis queue. |

---

## 5. SQLite Storage Layer (`db-manager.js`, Main Process)

Uses Electron's built-in `node:sqlite` (`DatabaseSync`) in **WAL mode** (`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;`) with zero native C++ dependencies.

* **Database file:** `<userData>/omnideck.db`
* **Schema version:** `2` (automatically backfills `dr`, `spec_status`, `mtime`, and `plays` columns from `raw_json` on upgrade from v1, with indexes on `artist`, `album`, `genre`, `plays`, `dr`, and `spec_status`).
* **Legacy migration:** Automatically backs up `library-index.json` and `waveform-cache.json` to `<userData>/json-backup-pre-sqlite-<timestamp>/` on first run and imports them inside atomic transactions.
* **Performance:** Uses an in-memory `path → raw_json` diff cache so single-track updates (play counts, lazy analysis) only write changed rows. Waveform cache holds up to **15,000** entries before LRU trimming to 14,000.

### Schema Overview

| Table | Primary Key | Indexed / Notable Columns |
| --- | --- | --- |
| `meta` | `key` | `value` (`schema_version`, `migrated_library_json`, `migrated_waveform_json`, `lastScanAt`, `plugins_disabled_json`) |
| `watch_dirs` | `dir` | Watched local music folder paths |
| `tracks` | `path` | `artist`, `album`, `title`, `genre`, `year`, `duration`, `bitrate`, `format`, `plays`, `dr`, `bpm`, `camelot`, `lufs`, `true_peak`, `lra`, `crest_factor`, `spec_status`, `mtime`, `size`, `raw_json` |
| `playlists` | `id` | `raw_json` |
| `smart_playlists` | `id` | `raw_json` |
| `waveforms` | `cache_key` | `peaks_json`, `updated_at` |

### Main-Process Exports

```js
const { getDbManager, closeAllDbs } = require('./db-manager');

const db = getDbManager(configDir); // Singleton per resolved configDir
db.getMeta('schema_version');
db.setMeta('custom_key', 'value');
db.loadLibraryState(defaultSmartPlaylists);
db.saveLibraryState(data);
db.getWaveform(cacheKey);
db.saveWaveform(cacheKey, peaksArray);
closeAllDbs(); // Invoked automatically on app 'will-quit'
```

---

## 6. Plugin Architecture, Runtime Host & Installation

OmniDeck Studio v5 plugins are **local-first, zero-build directories** (or `.zip` / `.odplugin` archives unpacked into the plugins directory). No bundler, npm registry, or cloud store is required.

### 5.1 Install Locations

Plugins are discovered automatically on startup from `<userData>/plugins/`:

| Platform | Default Plugins Directory |
| --- | --- |
| **Linux** | `~/.config/bandcamp-hybrid-desktop/plugins/` |
| **macOS** | `~/Library/Application Support/bandcamp-hybrid-desktop/plugins/` |
| **Windows** | `%APPDATA%\bandcamp-hybrid-desktop\plugins\` |

### 5.2 Directory Structure

Each plugin lives in its own subfolder named after its `id`:

```text
plugins/
└── mid-side-master/
    ├── manifest.json     # Required — plugin metadata, entry point, declared panels
    ├── index.js          # Required — renderer script (BSP panel &/or DSP insert)
    ├── styles.css        # Optional — scoped stylesheet injected before index.js
    └── assets/           # Optional — icons, impulse responses (.wav), presets
```

### 5.3 `manifest.json` Specification

```json
{
  "id": "mid-side-master",
  "name": "Mid/Side Master",
  "version": "1.0.0",
  "author": "OmniDeck Studio",
  "description": "Mid/Side stereo width matrix with 4th-order Linkwitz-Riley Bass Mono crossover and live correlation meter.",
  "main": "index.js",
  "styles": "styles.css",
  "panels": [
    { "id": "mid-side-master", "label": "Mid/Side" }
  ]
}
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Unique slug matching `/^[a-z0-9][a-z0-9_-]{1,63}$/`. Cannot collide with reserved IDs (`eq`, `queue`, `library`, `analysis`, `lyrics`, `audio-lab`, `dsp-rack`). |
| `name` | `string` | Yes | Display name shown in Preferences → Plugins. |
| `version` | `string` | Yes | SemVer string (e.g., `"1.0.0"`). |
| `description` | `string` | No | Short summary of what the plugin adds. |
| `author` | `string` | No | Author name or handle. |
| `main` | `string` | Yes | Relative path inside the plugin directory to the renderer JS entry file (e.g., `"index.js"`). |
| `styles` | `string` | No | Relative path to an optional CSS file injected as a `<style>` tag before `main` executes. |
| `panels` | `Array<{ id, label }>` | No | Optional declaration of BSP workspace panels registered by the plugin (also auto-tracked dynamically at runtime). |

### 5.4 Runtime Plugin Host (`window.OmniDeckPluginHost`)

Defined in `plugin-loader.js`. Executes enabled plugin bundles via CSP-safe `blob:` `<script>` tags (passing a frozen `plugin` metadata object `{ id, name, version, manifest }`), intercepts `OmniDeckPanels.registerPanel`, `OmniDeckDSP.registerInsert`, and `OmniDeckAutoDJ.registerScorer` during load, and automatically unregisters all owned panels, Web Audio DSP inserts, and Auto-DJ scorers when plugins are toggled, reloaded, or uninstalled.

| Method | Description |
| --- | --- |
| `reload()` | Tears down all loaded plugins (styles, scripts, panels, DSP inserts) and reloads enabled bundles from disk. Returns `Promise<{ loaded: string[], errors: Record<string, string> }>`. |
| `getLoaded()` | Returns `Array<{ id, manifest, panelIds }>` for currently active plugins. |
| `getErrors()` | Returns a map of `{ [pluginId]: errorMessage }` for plugins that failed to load. |
| `listInstalled()` | Invokes `deckBridge.plugins.list()` to inspect all installed plugins (enabled and disabled). |
| `setEnabled(id, enabled)` | Persists enabled/disabled state in SQLite (`plugins_disabled_json`) and hot-reloads plugins. |
| `installPlugin(archivePath?)` | Installs a `.zip` / `.odplugin` archive (opening a file picker if omitted) and hot-reloads. |
| `uninstallPlugin(id)` | Deletes the plugin directory and cleanly unmounts its panels and DSP inserts. |
| `openPluginsDir()` | Opens `<userData>/plugins/` in the OS file manager. |

**Host Event (`window`):**

| Event | `event.detail` | Trigger |
| --- | --- | --- |
| `omnideck:plugins-loaded` | `{ loaded: string[], errors: Record<string, string> }` | Fired after `loadAllPlugins()` finishes on startup or hot-reload. |

### 5.5 Installation Methods

1. **Manual Folder Drop (Recommended for Developers):** Copy the plugin folder (containing `manifest.json`) directly into `<userData>/plugins/` and restart OmniDeck Studio (or call `window.OmniDeckPluginHost.reload()`).
2. **Archive Install (`.zip` / `.odplugin`):** Install via **Deck Preferences → Plugins** or `window.OmniDeckPluginHost.installPlugin()`. A `.odplugin` file is a standard `.zip` archive whose root contains `manifest.json` (or a single top-level folder containing `manifest.json`).
3. **Disabling or Uninstalling:**
   * **Disable:** Toggle off in **Deck Preferences → Plugins** (persisted in SQLite `meta.plugins_disabled_json`), or prefix the folder name with a dot (e.g., `.mid-side-master`) to skip discovery.
   * **Uninstall:** Uninstall from Preferences or delete `<userData>/plugins/<id>/`. Any BSP workspace leaves pointing to removed panel IDs gracefully fall back on next launch, and any registered DSP inserts are automatically disconnected and removed from the active chain.

### 5.6 Loading Order & Isolation Rules

1. **Core Deck & Engines First:** `deck.js`, `library-ui.js`, `prefs-ui.js`, `workspace-layout.js`, and first-party panels (`audio-lab.js`, `dsp-rack.js`) initialize before user plugins execute.
2. **Alphabetical Discovery:** User plugins in `<userData>/plugins/` are scanned in alphabetical order by folder name. Folders starting with `.` or `_` are ignored.
3. **Styles Before Scripts:** If `styles` is specified, its `<style data-omnideck-plugin-style="<id>">` element is appended to `<head>` before `main` executes.
4. **Fault Isolation:** Each plugin's entry script is wrapped in a `try/catch` boundary with a virtual `//# sourceURL=omnideck-plugin://<id>/<main>` for clean DevTools stack traces; a broken plugin logs an error and never blocks OmniDeck Studio from booting.
5. **CSS Scoping Convention:** Prefix all custom CSS classes with your plugin ID (e.g., `.msm-wrap`) so styles never bleed into other BSP tiles.
6. **Cleanup Contract:** Always release `MutationObserver`, `ResizeObserver`, `setInterval`, `requestAnimationFrame`, and `window` event listeners inside `unmount(container)`, and release AudioNode references inside `dispose()` for DSP inserts.
