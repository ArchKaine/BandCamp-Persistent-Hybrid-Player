# OmniDeck Studio v5 — Developer & Plugin API Reference

OmniDeck Studio v5 exposes four modular runtime surfaces and a standardized local plugin format for extending the workstation without modifying core layout or playback internals:

1. **[BSP Workspace Panel API (`window.OmniDeckPanels`)](#1-bsp-workspace-panel-api-windowomnideckpanels)** — Register custom dockable tiles inside the Blender-style Binary Space Partitioning (BSP) workspace engine.
2. **[Pedalboard DSP API (`window.OmniDeckDSP`)](#2-pedalboard-dsp-api-windowomnideckdsp)** — Inspect, reorder, and control the live Web Audio DSP insert chain and Impulse Response Convolver.
3. **[Audiophile & Library Bridge (`window.deckBridge.library`)](#3-audiophile--library-bridge-windowdeckbridgelibrary)** — Query the library snapshot, run single-pass `ffmpeg` (`ebur128` + `astats`) analysis, and generate spectrograms.
4. **[SQLite Storage Layer (`db-manager.js`)](#4-sqlite-storage-layer-db-managerjs-main-process)** — Main-process `node:sqlite` (`DatabaseSync`) schema and persistence API.
5. **[Plugin Architecture, Structure & Installation](#5-plugin-architecture-structure--installation)** — Directory layout, `manifest.json` specification, install locations, loading order, and lifecycle rules.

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
| `id` | `string` | Yes | Unique panel identifier (e.g., `'my-meter'`). Built-in IDs cannot be overwritten. |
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

## 2. Pedalboard DSP API (`window.OmniDeckDSP`)

Defined in `deck.js`. Controls the live Web Audio insert rack and output stage.

### Signal Flow

```text
MediaElementSource
  → ReplayGain
  → Preamp
  → 10-Band Graphic EQ
  → [Reorderable Insert Rack: autoeq | defizz | convolver]
  → Crossfeed / Mono Matrix
  → Stereo Balance (StereoPannerNode)
  → Soft Limiter
  → Pre-Fader Analysers (Spectrum + L/R VU)
  → Master Gain
  → AudioDestination
```

### Methods

#### `window.OmniDeckDSP.getState()`

Returns a snapshot of the current DSP rack state:

```ts
{
  order: Array<'autoeq' | 'defizz' | 'convolver'>,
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
  }
}
```

#### `window.OmniDeckDSP.setOrder(newOrder)`

Reorders the insert rack in real time and persists the order to `localStorage` (`bch_dsp_prefs_v1`). Missing valid slots are appended automatically so no module is dropped. Returns `boolean`.

```js
window.OmniDeckDSP.setOrder(['convolver', 'autoeq', 'defizz']);
```

#### `window.OmniDeckDSP.setModule(key, value)`

Updates an individual DSP parameter, rebuilds or ramps audio nodes as needed, persists preferences, and dispatches `omnideck:dsp-updated`.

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

### DSP Events (`window`)

| Event | Trigger |
| --- | --- |
| `omnideck:dsp-updated` | Fired whenever rack order, module toggles, balance, or IR state changes. Call `window.OmniDeckDSP.getState()` inside the listener to refresh UI. |

---

## 3. Audiophile & Library Bridge (`window.deckBridge.library`)

Exposed to the renderer via `deck-preload.js` (`contextBridge`) and handled in `library-manager.js`.

### Audiophile Metrics & Spectral Inspection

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

## 4. SQLite Storage Layer (`db-manager.js`, Main Process)

Uses Electron's built-in `node:sqlite` (`DatabaseSync`) in **WAL mode** (`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;`) with zero native C++ dependencies.

* **Database file:** `<userData>/omnideck.db`
* **Legacy migration:** Automatically backs up `library-index.json` and `waveform-cache.json` to `<userData>/json-backup-pre-sqlite-<timestamp>/` on first run and imports them inside atomic transactions.
* **Performance:** Uses an in-memory `path → raw_json` diff cache so single-track updates (play counts, lazy analysis) only write changed rows. Waveform cache holds up to **15,000** entries before LRU trimming to 14,000.

### Schema Overview

| Table | Primary Key | Indexed / Notable Columns |
| --- | --- | --- |
| `meta` | `key` | `value` (`schema_version`, `migrated_library_json`, `migrated_waveform_json`, `lastScanAt`) |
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

## 5. Plugin Architecture, Structure & Installation

OmniDeck Studio v5 plugins are **local-first, zero-build directories** (or `.odplugin` zip archives unpacked into the plugins directory). No bundler, npm registry, or cloud store is required.

### 5.1 Install Locations

Plugins are discovered automatically on startup from `<userData>/plugins/`:

| Platform | Default Plugins Directory |
| --- | --- |
| **Linux** | `~/.config/bandcamp-hybrid-desktop/plugins/` |
| **macOS** | `~/Library/Application Support/bandcamp-hybrid-desktop/plugins/` |
| **Windows** | `%APPDATA%\bandcamp-hybrid-desktop\plugins\` |

> **Development / Portable Override:** Set the `OMNIDECK_PLUGINS_DIR` environment variable to point to an alternate folder when testing local plugins.

### 5.2 Directory Structure

Each plugin lives in its own subfolder named after its `id` (lowercase alphanumeric + hyphens):

```text
plugins/
└── my-meter/
    ├── manifest.json     # Required — plugin metadata, entry points, API version
    ├── renderer.js       # Optional — UI / BSP panel / DSP client script
    ├── styles.css        # Optional — scoped stylesheet injected into deck.html
    ├── main.js           # Optional — Node.js main-process module (privileged)
    └── assets/           # Optional — icons, impulse responses (.wav), presets
```

### 5.3 `manifest.json` Specification

```json
{
  "id": "my-meter",
  "name": "Phase & Correlation Meter",
  "version": "1.0.0",
  "apiVersion": "5",
  "description": "Real-time stereo phase correlation scope for OmniDeck Studio.",
  "author": "Your Name",
  "renderer": "renderer.js",
  "styles": "styles.css",
  "main": null,
  "permissions": ["panels", "dsp"],
  "enabled": true
}
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Unique lowercase slug (`^[a-z0-9-]+$`). Must match the folder name and cannot collide with built-in panel IDs (`eq`, `queue`, `library`, `analysis`, `lyrics`). |
| `name` | `string` | Yes | Display name shown in Preferences → Plugins. |
| `version` | `string` | Yes | SemVer string (e.g., `"1.0.0"`). |
| `apiVersion` | `string` | Yes | Target OmniDeck API major version (`"5"`). Incompatible versions are skipped with a warning. |
| `description` | `string` | No | Short summary of what the plugin adds. |
| `author` | `string` | No | Author name or handle. |
| `renderer` | `string` | No | Relative path to the renderer JS entry file (e.g., `"renderer.js"`). |
| `styles` | `string` | No | Relative path to a CSS file loaded before `renderer` executes. |
| `main` | `string \| null` | No | Relative path to an optional Node.js main-process script. Only loaded if explicitly enabled by the user. |
| `permissions` | `string[]` | No | Declared capabilities: `"panels"`, `"dsp"`, `"library"`, `"filesystem"`. |
| `enabled` | `boolean` | No | Defaults to `true`. Set `false` to keep a plugin installed without loading it. |

### 5.4 Installation Methods

1. **Manual Folder Drop (Recommended for Developers):** Copy the plugin folder (containing `manifest.json`) directly into `<userData>/plugins/` and restart OmniDeck Studio.
2. **Archive Install (`.zip` / `.odplugin`):** A `.odplugin` file is a standard `.zip` archive whose root contains `manifest.json` (or a single top-level folder containing `manifest.json`). Extracting it into `<userData>/plugins/<id>/` completes installation.
3. **Disabling or Uninstalling:**
   * **Disable:** Set `"enabled": false` in `manifest.json`, or prefix the folder name with a dot (e.g., `.my-meter`) to skip discovery.
   * **Uninstall:** Delete `<userData>/plugins/<id>/`. Any BSP workspace leaves previously pointing to that plugin's panel ID will gracefully fall back to an empty `— Pick View —` pane on next launch.

### 5.5 Loading Order & Isolation Rules

1. **Core Deck & Engines First:** `deck.js`, `library-ui.js`, `prefs-ui.js`, `workspace-layout.js`, and first-party panels (`audio-lab.js`, `dsp-rack.js`) initialize first.
2. **Alphabetical Discovery:** User plugins in `<userData>/plugins/` are scanned in alphabetical order by folder name. Folders starting with `.` or `_` are ignored.
3. **Styles Before Scripts:** If `styles` is specified, its `<link>` / `<style>` tag is injected before `renderer` executes.
4. **Fault Isolation:** Each plugin's renderer entry is wrapped in a `try/catch` boundary; a broken plugin logs an error (`[Plugins] Failed to load <id>: ...`) and never blocks OmniDeck Studio from booting.
5. **CSS Scoping Convention:** Prefix all custom CSS classes with your plugin ID (e.g., `.my-meter-root`) so styles never bleed into other BSP tiles.
6. **Cleanup Contract:** Always release `MutationObserver`, `ResizeObserver`, `setInterval`, `requestAnimationFrame`, and `window` event listeners inside `unmount(container)`.
