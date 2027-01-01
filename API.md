# OmniDeck Studio v5.0.3 — Developer & Plugin API Reference

OmniDeck Studio v5 exposes six modular runtime surfaces and a zero-build local plugin format for extending the workstation without modifying core layout or playback internals:

1. **[BSP Workspace Panel API (`window.OmniDeckPanels`)](#1-bsp-workspace-panel-api-windowomnideckpanels)** — Register custom dockable tiles inside the Binary Space Partitioning (BSP) workspace engine.
2. **[Pedalboard DSP, EQ & Insert API (`window.OmniDeckDSP`)](#2-pedalboard-dsp-eq--insert-api-windowomnideckdsp)** — Inspect, reorder, and control the live Web Audio DSP rack, splice custom Web Audio plugin inserts, tap post-DSP audio for visualizers/meters, toggle click-free Master A/B Bypass, switch EQ/AutoEQ/output devices programmatically, and query Loudness Guard telemetry.
3. **[Auto-DJ Steering, Scorer & Core Helpers (`window.OmniDeckAutoDJ` / `window.OmniDeckAutoDjCore`)](#3-auto-dj-steering-scorer--core-helpers-windowomnideckautodj)** — Steer live vibe/energy arcs, manage persistent Clean Masters artist exemptions, lock/swap upcoming picks, inject custom candidate scoring plugins, and reuse shared Camelot/tempo/waveform helpers.
4. **[Renderer Bridge (`window.deckBridge`)](#4-renderer-bridge-windowdeckbridge)** — Platform/store/mirror helpers, controlled native `libprojectM 4.x` NDJSON remote, Linux PipeWire system volume, hybrid `electron-updater` auto-updater, Media Library / `ffmpeg` / MusicBrainz / transcoder IPC, embedded Bandcamp tab, detached lyrics, album art lookup, and importers.
5. **[SQLite Storage Layer (`db-manager.js`)](#5-sqlite-storage-layer-db-managerjs-main-process)** — Main-process `node:sqlite` (`DatabaseSync`) schema and persistence API.
6. **[Plugin Architecture, Bundled Seeding & Load/Unload Lifecycle](#6-plugin-architecture-bundled-seeding--loadunload-lifecycle)** — `manifest.json` spec (`style`, singular), how plugins are discovered/loaded/unloaded/hot-reloaded, automatic vs manual cleanup, `window.OmniDeckPluginHost`, and bundled flagship plugins.

---

## 1. BSP Workspace Panel API (`window.OmniDeckPanels`)

Defined in `workspace-layout.js`. Any script loaded in `deck.html` or via the plugin loader can register a custom panel **before or after `DOMContentLoaded`** (early registrations are queued until the workspace engine initializes).

Registered panels automatically appear in every BSP pane's view dropdown, support pane swapping and pane locking (`🔒`), persist across workspace reloads, and inherit thin scrollbars when a tile shrinks.

### Built-in, First-Party & Bundled Panel IDs

| ID | Label | Type | Notes |
| --- | --- | --- | --- |
| `eq` | 10-Band EQ | Built-in | Reserved; cannot be overwritten or unregistered |
| `queue` | Queue | Built-in | Reserved; manages its own internal scroll list |
| `library` | Media Library | Built-in | Reserved; manages its own internal scroll list |
| `analysis` | Analysis & Meters | Built-in | Reserved; locked by default in the `Studio` workspace |
| `lyrics` | Lyrics | Built-in | Reserved; supports detached multi-monitor pop-out |
| `audio-lab` | Audio Lab | First-party | Reserved; registered by `audio-lab.js` |
| `dsp-rack` | DSP Rack | First-party | Reserved; registered by `dsp-rack.js` |
| `auto-dj-cockpit` | Auto-DJ | Bundled plugin | Live Energy Arc, Lock/Swap, Clean Masters exemptions, factor breakdown |
| `true-peak-meter` | Peak & Bypass | Bundled plugin | 4× oversampled dBTP meter, ISP clip counter, limiter GR, Master A/B Bypass |
| `device-dsp-profiles` | Device DSP | Bundled plugin | Per-output-device EQ/AutoEQ/Crossfeed/Convolver profiles with auto-switch |
| `milkdrop-studio` | MilkDrop | Bundled plugin | Embedded WebGL2 Butterchurn + native `libprojectM 4.x` remote & `.milk` browser |
| `coyote-v3-ble` | Coyote V3 | Bundled plugin | Local Wi-Fi WebSocket relay for DG-LAB Coyote V3 (Music Reactive DSP + 5 standalone/hybrid modes) |
| *(headless)* | Command Palette | Bundled plugin | `command-palette` registers no BSP panel; exposes `window.OmniDeckCommandPalette` (`Ctrl+K` / `Cmd+K`) |

### Methods

#### `window.OmniDeckPanels.registerPanel(def)`

Registers a custom panel with the BSP engine. Returns an `unregister()` cleanup function.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Unique panel identifier (e.g., `'mid-side-master'`). Built-in and reserved IDs cannot be overwritten. |
| `label` | `string` | Yes | Human-readable label shown in BSP pane view dropdowns. |
| `pref` | `'compact' \| 'wide' \| 'tall'` | No | Layout hint for auto-splitting. Defaults to `'wide'`. |
| `el` | `HTMLElement` | No | Existing DOM element to mount. If omitted, a `<div id="plugin-panel-{id}" class="panel ws-plugin-panel">` is created automatically. |
| `elId` | `string` | No | ID of an existing DOM element to look up if `el` is not provided. |
| `btnId` | `string` | No | Optional toolbar toggle button ID to keep `.active` state synced. |
| `mount(el, ctx)` | `function` | No | Called whenever the panel becomes visible in an active BSP workspace. `ctx` is `{ id, workspaceId }`. |
| `unmount(el)` | `function` | No | Called when the panel is closed, swapped out, or when switching to `Classic` / `Bandcamp` mode. Clean up timers, observers, `requestAnimationFrame` loops, and event listeners here. |
| `onResize(rect, el)` | `function` | No | Backed by a `ResizeObserver` active only while the panel is mounted. Receives `DOMRectReadOnly` and the panel element. |

#### Other Methods

| Method | Returns / Behavior |
| --- | --- |
| `unregisterPanel(id)` | Unmounts the panel (if visible), removes its auto-created container, clears workspace leaves pointing to `id`, and removes it from dropdowns. Returns `boolean`. |
| `openPanel(id)` | Opens a registered panel in the active BSP workspace (auto-splitting an unlocked pane if needed). Switches out of `Classic` / `Bandcamp` mode if needed. Returns `boolean`. |
| `closePanel(id)` | Removes the panel from the active BSP workspace if currently mounted. Returns `boolean`. |
| `listPanels()` | Returns `Array<{ id, label, pref, builtin }>`. |

### Workspace Events (`window`)

| Event | `event.detail` | Trigger |
| --- | --- | --- |
| `omnideck:panel-registered` | `{ id, label }` | Fired after a custom panel is registered. |
| `omnideck:workspace-views` | `{ mode, views }` | Fired when the active workspace or mounted views change (`mode`: `'classic' \| 'bsp' \| 'bandcamp'`, `views`: `string[]`). |

### Example: Theme-Aware BSP Panel

**Context:** BSP panels are mounted and unmounted dynamically whenever a user switches workspace tabs, swaps a pane's dropdown, or reloads plugins. Always bind listeners inside `mount()`, store cleanup on the container (or module state), tear everything down in `unmount()`, and use OmniDeck's CSS variables (`--bg-elevated`, `--text`, `--text-muted`, `--border`, `--accent`) so your panel stays readable across light, dark, and custom Winamp-derived themes.

```js
(() => {
  'use strict';

  function mount(container, { workspaceId }) {
    container.innerHTML = `
      <div class="ex-wrap" style="padding:12px;color:var(--text,#edf0f5);font-size:12px;">
        <div style="background:var(--bg-elevated,rgba(255,255,255,0.04));border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:8px;padding:10px;">
          <strong>Now Playing &amp; DSP Order</strong>
          <div id="ex-track" style="margin-top:6px;">—</div>
          <div id="ex-dsp" style="color:var(--text-muted,#939cad);margin-top:4px;"></div>
          <div id="ex-dim" style="color:var(--text-muted,#939cad);margin-top:4px;font-family:var(--font-mono,monospace);">Workspace: ${workspaceId}</div>
        </div>
      </div>
    `;

    const refresh = () => {
      const tr = window.OmniDeckDSP?.getCurrentTrack?.();
      const st = window.OmniDeckDSP?.getState?.();
      container.querySelector('#ex-track').textContent = tr ? `${tr.artist || 'Unknown'} — ${tr.title}` : 'Nothing playing';
      container.querySelector('#ex-dsp').textContent = `Chain: ${(st?.order || []).join(' → ')}`;
    };

    window.addEventListener('omnideck:dsp-updated', refresh);
    window.addEventListener('omnideck:autodj-updated', refresh);
    refresh();

    container.__exCleanup = () => {
      window.removeEventListener('omnideck:dsp-updated', refresh);
      window.removeEventListener('omnideck:autodj-updated', refresh);
    };
  }

  function unmount(container) {
    container?.__exCleanup?.();
    delete container.__exCleanup;
  }

  function onResize(rect, container) {
    const el = container.querySelector('#ex-dim');
    if (el) el.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)} px`;
  }

  window.OmniDeckPanels?.registerPanel?.({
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

## 2. Pedalboard DSP, EQ & Insert API (`window.OmniDeckDSP`)

Defined in `deck.js`. Controls the live Web Audio insert rack, custom plugin DSP inserts, Loudness Guard telemetry, Master A/B Bypass, and output mastering stage.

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
  → Pre-Fader Analysers (Live EQ RTA + Spectrum + L/R VU / Vectorscope / True-Peak / MilkDrop)
  → Master Gain
  → AudioDestination
```

### Core Rack & State Methods

#### `window.OmniDeckDSP.getState()`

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
    mix: number,   // 0.0 (dry) to 1.0 (wet)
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

#### `window.OmniDeckDSP.setOrder(newOrder)` / `setModule(key, value)`

- `setOrder(newOrder)` reorders built-in and plugin inserts in real time, persists to `localStorage` (`bch_dsp_prefs_v1`), and appends any missing valid slots automatically.
- `setModule(key, value)` updates built-in parameters (`'crossfeed'`, `'mono'`, `'balance'`, `'deFizzMode'`, `'convolverEnabled'`, `'convolverMix'`) and dispatches `omnideck:dsp-updated`.
- `loadImpulseResponse(arrayBuffer, fileName)` decodes `.wav`/`.flac`/`.aiff` IR bytes (queuing if `AudioContext` hasn't initialized yet) and enables the convolver.
- `clearImpulseResponse()` clears the loaded IR and reconnects the chain.

### Plugin DSP Insert Methods

| Method | Behavior |
| --- | --- |
| `registerInsert(def)` | Splices a custom stereo Web Audio node pair (`createNodes(audioCtx) => { input, output }`) into the reorderable DSP Rack. Supports `id`, `name`, `subtitle`, `getSubtitle()`, `enabled`, `isEnabled()`, `setEnabled(v)`, `panelId`, `dispose()`. |
| `unregisterInsert(id)` | Disconnects `input`/`output`, calls `dispose()`, removes from registry, rebuilds the live chain, and dispatches `omnideck:dsp-updated`. |
| `setInsertEnabled(id, enabled)` | Toggles true bypass on a registered plugin insert and rebuilds the chain. |
| `notifyInsertChanged(id, opts)` | Refreshes DSP Rack UI subtitle; pass `{ rebuild: true }` if node topology or bypass state changed. |

### Live Audio, Telemetry & Loudness Guard Methods

| Method | Returns / Behavior |
| --- | --- |
| `getAudioContext()` | Returns the active `AudioContext` (or `null` before first playback). |
| `getPostDspNode()` | Returns the post-DSP sum `AudioNode` (`postDspSumNode \|\| analyser \|\| null`) for full-bandwidth stereo visualizers (e.g., Embedded MilkDrop / Butterchurn). |
| `getAnalysers()` | Returns `{ left: AnalyserNode \| null, right: AnalyserNode \| null, mono: AnalyserNode \| null }` tapped pre-`masterGain` for VU meters, scopes, and True-Peak (dBTP) meters. |
| `getAudio()` | Returns the currently active `<audio>` element (`deckA` or `deckB`). |
| `getCurrentTrack()` | Returns the active track metadata object (or `null`). |
| `getLimiterReduction()` | Returns soft peak limiter gain reduction in dB (`<= 0`). |
| `getLoudnessState()` | Returns Loudness Guard config + live telemetry (`autoLevel`, `liveRide`, `targetLufs`, `unscannedTrimDb`, `limiterEnabled`, `limiterThreshold`, `limiterRatio`, `limiterKnee`, `limiterRelease`, `lastTrimDb`, `lastSource`, `liveRideDb`, `reductionDb`). |
| `setLoudnessGuard(patch)` | Updates Loudness Guard / limiter settings and refreshes gain staging. |
| `applyTrackLoudness(trackPath, metrics)` | Applies newly scanned `lufs` / `truePeak` values to matching queue items and immediately updates live gain if currently playing. |
| `setLiveRideDb(db)` | Applies a smoothed dynamic ride (`-14` to `0` dB) on top of ReplayGain. |
| `getMasterBypass()` / `setMasterBypass(enabled)` | Smooth `15 ms` click-free A/B bypass between wet EQ+DSP chain and raw ReplayGain-matched dry signal. |
| `getEqState()` / `setEqPreset(name)` | Inspects 10-band EQ state + `presets[]` or applies a preset programmatically. |
| `getAutoEqProfile()` / `setAutoEqProfile(profile)` | Reads or applies/clears a parametric AutoEQ profile (`{ name, preamp, filters }` or `null`). |
| `getAudioSinkId()` / `setAudioSinkId(sinkId)` | Reads or switches the output device on `AudioContext`, `deckA`, and `deckB`, persisting `audioSinkId`. |
| `getBpmCrossfadeSync()` / `setBpmCrossfadeSync(enabled)` | Reads or toggles BPM-Synced Crossfading (`crossfadeBpmSync`). |

### DSP Event (`window`)

| Event | Trigger |
| --- | --- |
| `omnideck:dsp-updated` | Fired when rack order, module toggles, balance, IR state, output sink, Master Bypass, Loudness Guard, or plugin inserts change. |

### Example: Custom DSP Insert (True-Bypass Low Shelf)

**Context:** OmniDeck creates its `AudioContext` lazily on the first play gesture, so `createNodes(ctx)` is NOT called during `registerInsert()` if audio hasn't started yet. Always guard parameter updates against `shelf === null`, and call `notifyInsertChanged()` after updating parameters so the DSP Rack card subtitle updates in real time.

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

  function setTilt(db) {
    tiltDb = Math.max(-6, Math.min(6, Number(db) || 0));
    if (shelf && ctxRef) shelf.gain.setTargetAtTime(tiltDb, ctxRef.currentTime, 0.02);
    window.OmniDeckDSP?.notifyInsertChanged?.(INSERT_ID);
  }

  window.OmniDeckDSP?.registerInsert?.({
    id: INSERT_ID,
    name: 'Warm Low Shelf',
    createNodes,
    isEnabled: () => enabled,
    setEnabled: (v) => { enabled = Boolean(v); },
    getSubtitle: () => (enabled ? `${tiltDb >= 0 ? '+' : ''}${tiltDb.toFixed(1)} dB @ 180 Hz` : 'Bypassed'),
    dispose: () => { shelf = null; ctxRef = null; }
  });

  // Optional API for a paired BSP panel
  window.__warmTiltSetDb = setTilt;
})();
```

### Example: Audio Tap for Visualizers vs Meters

**Context:** Use `getPostDspNode()` when your plugin attaches its own analyser/visualizer library (like `milkdrop-studio` connecting Butterchurn to the stereo post-DSP signal). Use `getAnalysers()` when you only need FFT or time-domain samples (like `true-peak-meter` reading stereo buffers for 4× oversampled dBTP metering) without adding nodes to the graph.

```js
// Stereo visualizer tap (e.g., Butterchurn / custom AudioWorklet analyser)
function connectStereoVisualizer(viz) {
  const ctx = window.OmniDeckDSP?.getAudioContext?.();
  const srcNode = window.OmniDeckDSP?.getPostDspNode?.() || window.OmniDeckDSP?.getAnalysers?.()?.mono;
  if (!ctx || !srcNode) return false; // retry once user hits Play
  viz.connectAudio(srcNode);
  return true;
}

// Lightweight L/R meter tap (no extra AudioNodes created)
function readStereoPeakDb() {
  const ans = window.OmniDeckDSP?.getAnalysers?.();
  if (!ans?.left || !ans?.right) return { l: -96, r: -96 };
  const bufL = new Float32Array(ans.left.fftSize);
  const bufR = new Float32Array(ans.right.fftSize);
  ans.left.getFloatTimeDomainData(bufL);
  ans.right.getFloatTimeDomainData(bufR);
  const peakDb = (b) => {
    let m = 0;
    for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i]));
    return m > 1e-6 ? 20 * Math.log10(m) : -96;
  };
  return { l: peakDb(bufL), r: peakDb(bufR) };
}
```

---

## 3. Auto-DJ Steering, Scorer & Core Helpers (`window.OmniDeckAutoDJ`)

Defined in `deck.js`, with shared pure math/normalization helpers exposed on `window.OmniDeckAutoDjCore` (`autodj-core.js`, also `require('./autodj-core')`-able in Node tests).

### `window.OmniDeckAutoDJ` Methods

| Method | Description |
| --- | --- |
| `getState()` | Returns `{ mode, busy, steering: { energy, highDr, cleanOnly, deepCuts, eraLock, bannedArtists, cleanExemptArtists }, lastDecision, currentTrack }`. |
| `setMode(mode)` | Switches Auto-DJ mode (`'off' \| 'smart' \| 'genre-any' \| 'genre-all' \| 'discovery' \| 'random'`). |
| `setSteering(patch)` | Updates live steering (`energy`: `'neutral' \| 'chill' \| 'lock' \| 'ramp' \| 'heavy'`, `highDr`, `cleanOnly`, `deepCuts`, `eraLock`). |
| `resetSteering()` | Resets session steering & session bans while preserving persistent `cleanExemptArtists`. |
| `banArtist(artist)` / `unbanArtist(artist)` | Adds or removes an artist from the current session's exclusion set. |
| `exemptCleanArtist(artist, opts?)` / `unexemptCleanArtist(artist)` | Persistently exempts (or unexempts) an artist from the Clean Masters 16 kHz shelf penalty (`deckPrefs.cleanExemptArtists`). Strips `feat.` / `ft.` / `featuring` by default (`opts = { usePrimary: true }`). |
| `isCleanExempt(artist, albumArtist?)` / `getCleanExemptArtists()` | Checks exemption status or lists all saved exemptions. |
| `getUpcoming(limit = 12)` | Returns upcoming queue items with `{ index, path, title, artist, album, autoDj, autoDjReason, locked, bpm, camelot, dr, lufs }`. |
| `toggleLockTrack(index)` | Locks/unlocks an upcoming pick so `rerollUpcoming()` preserves it. |
| `swapUpcomingTrack(index)` | Replaces a single upcoming Auto-DJ slot in-place with a fresh candidate. |
| `rerollUpcoming()` | Drops unlocked upcoming Auto-DJ picks and re-queues a fresh batch with current steering. |
| `triggerNow(opts?)` | Runs `triggerLocalAutoDj(opts)` immediately. |
| `registerScorer(id, fn)` / `unregisterScorer(id)` | Registers a custom candidate scorer `fn({ track, refTrack, mode, steering, plays, year, gain }) => { delta?: number, reason?: string }`. Automatically unregistered by `plugin-loader.js` on disable/reload. |

### `window.OmniDeckAutoDjCore` Pure Helpers (`autodj-core.js`)

| Helper | Purpose |
| --- | --- |
| `normalizeArtistKey(raw)` | Lowercase, trimmed, single-spaced artist key. |
| `getPrimaryArtistKey(raw)` | Strips trailing `feat.` / `ft.` / `featuring` suffixes from `normalizeArtistKey`. |
| `isArtistCleanExempt(exemptSet, artist, albumArtist)` | Matches full and primary keys for both `artist` and `albumArtist`. |
| `hasSpectralShelf16k(track)` | Checks `spectralStatus`/`specStatus`/`spec_status` and `spectralCutoffKhz <= 16.5`. |
| `parseCamelot(str)` | Parses `'8A'`/`'12B'` → `{ n, mode }` (or `null`). |
| `camelotCompat(a, b)` | Harmonic compatibility score (`1.0` same, `0.85` relative/adjacent, `0.3` energy shift, `-0.35` clash). |
| `tempoCompat(a, b)` | Tempo compatibility accounting for half-time & double-time (`1.0`, `0.45`, `0`, `-0.35`). |
| `buildEqualPowerCurves(steps = 64)` | Constant-power `cos` / `sin` crossfade curves (`{ outCurve, inCurve }`). |
| `computeBpmCrossfadePlan(outBpm, inBpm, baseFadeSec)` | Returns `{ matched, clash, startRate, fadeSec, ratioDiff }` (shortens clashes to `<= 1.5s`). |
| `computeWaveformMarkers({ peaks, duration, crossfadeSec, abA, abB, bookmarkTime })` | Computes dead-air outro start, crossfade trigger, A–B loop, and bookmark percentages. |

### Auto-DJ Event (`window`)

| Event | `event.detail` | Trigger |
| --- | --- | --- |
| `omnideck:autodj-updated` | Output of `window.OmniDeckAutoDJ.getState()` | Fired on mode/steering/exemption/ban/lock/swap changes, batch decisions, and track changes. |

### Example: Custom Auto-DJ Scorer Plugin

**Context:** Auto-DJ scores every eligible library candidate during `triggerLocalAutoDj()`. Positive `delta` boosts a candidate; negative `delta` demotes it; `reason` appears inside the toast and Auto-DJ Cockpit's "Why These Picks?" readout. If loaded as a plugin, `plugin-loader.js` automatically intercepts `registerScorer` and calls `unregisterScorer` when the plugin is disabled or reloaded.

```js
(() => {
  'use strict';

  const core = window.OmniDeckAutoDjCore;

  // Prefer harmonically compatible tracks with high Dynamic Range (DR >= 10)
  // while respecting the user's persistent Clean Masters exemptions.
  window.OmniDeckAutoDJ?.registerScorer?.('late-night-hi-fi', ({ track, refTrack, steering }) => {
    let delta = 0;
    const reasons = [];

    if (refTrack?.camelot && track?.camelot && core?.camelotCompat) {
      const h = core.camelotCompat(refTrack.camelot, track.camelot);
      if (h >= 0.85) { delta += 0.6; reasons.push(`key ${track.camelot}`); }
    }

    const dr = Number(track?.drScore ?? track?.dr ?? 0);
    if (dr >= 10) {
      delta += 0.45;
      reasons.push(`DR${Math.round(dr)}`);
    }

    if (steering?.energy === 'chill' && track?.bpm > 135) {
      delta -= 0.7;
    }

    if (core?.hasSpectralShelf16k?.(track) && !window.OmniDeckAutoDJ.isCleanExempt?.(track.artist, track.albumArtist)) {
      delta -= 0.35;
    }

    return { delta, reason: reasons.join(' · ') };
  });
})();
```

---

## 4. Renderer Bridge (`window.deckBridge`)

Exposed to the renderer via `deck-preload.js` (`contextBridge`).

### 4.1 Platform, Store, Mirror & Preferences

| Property / Method | IPC Channel | Purpose |
| --- | --- | --- |
| `platform` | *(static)* | `process.platform` (`'linux'`, `'win32'`, `'darwin'`). Use to gate OS-specific UI (e.g., `qpwgraph` / PipeWire on Linux). |
| `getInit()` | `deck:get-init` | Initial store, window state, settings, and projectM status snapshot. |
| `setStore(key, val)` / `setStoreSync(key, val)` / `deleteStore(key)` / `onStoreChanged(cb)` | `gm:*` | Shared key-value persistence synced with the Bandcamp browser window. |
| `sendMirror(payload)` / `getMirror()` / `onMirror(cb)` | `bc:playback-mirror` | Cross-window playback state mirror (`isPlaying`, `currentTime`, `duration`, `currentIndex`, track metadata). |
| `sendRemoteCommand(cmd)` / `onCommand(cb)` | `bc:remote-command` / `bc:command` | Sends/receives playback commands (`'play-pause'`, `'prev'`, `'next'`, `{ type: 'seek-delta', delta }`). |
| `saveDeckPrefs(patch)` | `deck:save-prefs` | Persists validated deck preferences via `deck-prefs-schema.js`. |
| `getSettings()` / `updateSettings(patch)` / `onSettingsChanged(cb)` | `deck:*-settings` | Reads/updates desktop settings (global shortcuts, notifications, suspend blocker, start mode). |
| `getBrowserTheme()` / `onBrowserTheme(cb)` | `deck:get-browser-theme` / `bc:theme-changed` | Adaptive accent color extracted from the active Bandcamp page. |
| `minimizeWindow()` / `hideWindow()` / `togglePin()` / `setShadeMode(bool)` / `showBrowser(url)` / `dockToBrowser(payload)` / `openExternal(url)` | `deck:*` | Window chrome controls. |

### 4.2 Controlled Native `libprojectM 4.x` Visualizer & NDJSON Protocol

OmniDeck ships a native C++ SDL2 + `libprojectM 4.x` host (`native/omnideck-projectm-host.cpp`, compiled with `build-projectm-host.sh`). When launched, `main.js` communicates with it over line-delimited JSON (`stdin`/`stdout`), enabling Winamp-style remote control from the **MilkDrop** plugin or Command Palette.

| Method | IPC Channel | Purpose |
| --- | --- | --- |
| `getProjectMStatus()` | `deck:projectm-status` | Returns `{ running, controlled, binary, source, presetDir, liveState, installing, hasQpwgraph, hasFlatpak, hasDnf, loopback }`. |
| `toggleProjectM()` | `deck:projectm-toggle` | Launches or closes projectM (shows a cross-platform MilkDrop tip dialog on Windows/macOS if no external binary is found). |
| `pickProjectMBinary()` | `deck:projectm-pick-bin` | Opens a platform-aware file picker (`.exe` filter on Windows). |
| `installProjectM(mode)` | `deck:projectm-install` | Linux-only auto-installer (`'build4' \| 'rpm' \| 'flatpak'`). |
| `rescanProjectM()` | `deck:projectm-rescan` | Re-runs binary & preset directory detection. |
| `verifyProjectMAudio()` | `deck:projectm-verify-audio` | Linux-only PipeWire/PulseAudio loopback check & rebind. |
| `openPresetFolder()` / `openQpwgraph()` | `deck:projectm-open-presets` / `deck:open-qpwgraph` | Opens preset folder in OS file manager or launches `qpwgraph` (Linux). |
| `sendProjectMCommand(payload)` | `deck:projectm-command` | Sends an NDJSON command to the controlled host's `stdin`. |
| `listProjectMPresets(force)` | `deck:projectm-list-presets` | Lists `.milk` files in the detected preset folder (`{ ok, presets: [{ name, path, rel }] }`). |
| `onProjectMStatus(cb)` | `deck:projectm-changed` | Subscribe to launch/exit/loopback status updates. Returns unsubscribe function. |
| `onProjectMState(cb)` | `deck:projectm-state` | Subscribe to live preset/parameter state emitted by the native host. Returns unsubscribe function. |

**Supported `sendProjectMCommand(payload)` commands:**

| `cmd` | Optional / Required Fields | Effect |
| --- | --- | --- |
| `'next'` | `hardCut?: boolean` | Next preset (soft blend by default, or instant cut). |
| `'prev'` | `hardCut?: boolean` | Previous preset. |
| `'last'` | `hardCut?: boolean` | Jump back to last preset. |
| `'load'` | `path: string, hardCut?: boolean` | Load a specific `.milk` preset file. |
| `'lock'` | `value?: boolean` | Lock/unlock current preset (toggles if omitted). |
| `'shuffle'` | `value?: boolean` | Enable/disable playlist shuffle (toggles if omitted). |
| `'duration'` | `seconds: number` (`3–600`) | Auto-advance preset duration. |
| `'softCut'` | `seconds: number` (`0–20`) | Soft transition blend length. |
| `'hardCutEnabled'` | `value: boolean` | Enable/disable beat-triggered hard cuts. |
| `'beatSensitivity'` | `value: number` (`0.1–5.0`) | Audio reactivity / beat detector sensitivity. |
| `'fullscreen'` | `value?: boolean` | Toggle or set fullscreen (toggles if omitted). |
| `'title'` | `text: string` | Update window title with active track metadata. |
| `'state'` | — | Request an immediate `deck:projectm-state` emission. |
| `'quit'` | — | Gracefully exit the native host process. |

**`onProjectMState` payload shape:**

```ts
{
  event: 'state',
  presetPath: string,
  presetName: string,
  index: number,
  total: number,
  locked: boolean,
  shuffle: boolean,
  fullscreen: boolean,
  beatSensitivity: number,
  presetDuration: number,
  softCutDuration: number,
  hardCutEnabled: boolean
}
```

**Example: Remote-Controlling projectM on a Track Change**

**Context:** Useful for VJ/hotkey plugins that want to hard-cut to a matching preset whenever Auto-DJ switches energy levels or tracks, without spawning a duplicate process.

```js
async function cutProjectMToPreset(query) {
  const bridge = window.deckBridge;
  if (!bridge?.getProjectMStatus) return;

  const status = await bridge.getProjectMStatus();
  if (!status.running || !status.controlled) return;

  const res = await bridge.listProjectMPresets(false);
  const hit = res?.presets?.find((p) => p.name.toLowerCase().includes(query.toLowerCase()));
  if (hit) {
    await bridge.sendProjectMCommand({ cmd: 'load', path: hit.path, hardCut: true });
    await bridge.sendProjectMCommand({ cmd: 'lock', value: true });
  }
}

const offState = window.deckBridge?.onProjectMState?.((st) => {
  console.log(`[projectM] ${st.presetName} (${st.index + 1}/${st.total}) locked=${st.locked}`);
});
// Later in unmount(): offState?.();
```

### 4.3 System Volume / PipeWire IPC

Used on Linux desktops running PipeWire/PulseAudio to track hardware volume knobs via an event-driven `pactl subscribe` + `wpctl get-volume @DEFAULT_AUDIO_SINK@` watcher (`45 ms` debounce, zero polling).

| Method | IPC Channel | Returns / Behavior |
| --- | --- | --- |
| `getSystemVolume()` | `deck:get-system-volume` | `Promise<{ supported: boolean, volume: number, muted: boolean, source: 'wpctl' \| 'none' }>` |
| `onSystemVolume(cb)` | `deck:sys-volume-changed` | Subscribes to live default sink volume/mute changes. Returns unsubscribe function. |

### 4.4 Hybrid App Auto-Updater (`electron-updater` + GitHub Releases)

Uses `electron-updater` for real in-place delta updates where supported, and cleanly falls back to direct asset downloads from GitHub Releases on unsupported/unsigned targets.

| Target | Mode | Behavior |
| --- | --- | --- |
| **Linux AppImage** | `canAutoUpdate: true` | Downloads delta via `.blockmap` + `latest-linux.yml`, installs on restart. |
| **Windows NSIS (`-setup.exe`)** | `canAutoUpdate: true` | Downloads delta via `.blockmap` + `latest.yml`, installs on restart. |
| **Linux RPM / Windows Portable** | `canAutoUpdate: false` | Checks GitHub Releases API and opens direct download URL for the matching `.rpm` / `-portable.exe`. |
| **macOS (unsigned)** | `canAutoUpdate: false` | Checks GitHub Releases API and opens direct download URL for arch-matched `.dmg`/`.zip` (set `OMNIDECK_ENABLE_MAC_AUTOUPDATE=1` when signed). |
| **Unpacked dev (`npm start`)** | `canAutoUpdate: false` | GitHub Releases notifier only; never overwrites source checkout. |

| Method | IPC Channel | Behavior |
| --- | --- | --- |
| `getAppUpdate()` | `deck:get-app-update` | Returns current `appUpdateState`. |
| `checkAppUpdate()` | `deck:check-app-update` | Triggers `autoUpdater.checkForUpdates()` (if supported) with GitHub Releases API fallback. |
| `downloadAppUpdate()` | `deck:download-app-update` | Starts in-app download (`{ ok, mode: 'auto' }`) or opens direct asset URL (`{ ok, mode: 'external', url }`). |
| `installAppUpdate()` | `deck:install-app-update` | Calls `autoUpdater.quitAndInstall(false, true)` when `status === 'downloaded'`. |
| `dismissAppUpdate(ver)` | `deck:dismiss-app-update` | Persists `settings.dismissedAppUpdateVersion` and clears `available`. |
| `openAppUpdate()` | `deck:open-app-update` | Opens the matched asset URL (or release page) externally. |
| `onAppUpdate(cb)` | `deck:app-update` | Streams live `appUpdateState` updates. Returns unsubscribe function. |
| `checkUpdates()` / `installUpdate(url)` | `deck:check-updates` / `bc:install-update` | Legacy Bandcamp userscript (`BCH_Player.js`) updater. |

**`appUpdateState` shape:**

```ts
{
  available: boolean,
  currentVersion: string,
  latestVersion: string,
  releaseUrl: string,
  assetUrl: string,       // direct asset URL on GitHub matching OS/arch/format
  assetName: string,
  canAutoUpdate: boolean,
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error',
  progress: number,       // 0–100 during download
  bytesPerSecond: number,
  error: string,
  checkedAt: number,
  dismissedVersion: string
}
```

**Example: Custom Update Status Widget**

**Context:** Both the top-bar update badge (`deck.js`) and Preferences → Desktop (`prefs-ui.js`) consume the same `deck:app-update` stream. Calling `downloadAppUpdate()` is safe on every platform because the main process automatically picks between in-app download and opening the matching installer URL.

```js
const off = window.deckBridge.onAppUpdate((info) => {
  if (info.status === 'downloading') {
    console.log(`Downloading v${info.latestVersion}: ${info.progress}%`);
  } else if (info.status === 'downloaded') {
    // Show "Restart & Install" button that calls window.deckBridge.installAppUpdate()
    console.log(`Ready to install v${info.latestVersion}`);
  } else if (info.available) {
    console.log(`Update v${info.latestVersion} (${info.canAutoUpdate ? 'auto' : info.assetName})`);
  }
});
window.deckBridge.checkAppUpdate();
```

### 4.5 Media Library, Audiophile Analysis, Transcoder & Tagging (`window.deckBridge.library`)

Handled in `library-manager.js`.

| Method | IPC Channel | Purpose |
| --- | --- | --- |
| `getSnapshot()` | `lib:get-snapshot` | `{ watchDirs, tracks, playlists, smartPlaylists, lastScanAt, scanning, lastScanSummary, tagEngine }`. `lastScanSummary` reports `{ dirsChecked, missingDirs, unreadableDirs, filesFound, scannedCount, totalIndexed, error }`; `tagEngine` reports `{ ok: true, engine: 'native-js', reader: 'music-metadata', writer: 'node-taglib-sharp', ... }`. |
| `resolveTracks(filePaths)` | `lib:resolve-tracks` | Builds playable track objects and backfills missing `duration`, `genre`, `year`, `albumArtist`, `bitrate`, ReplayGain, `lufs`, `truePeak`, `drScore`, `bpm`, `musicalKey`, `camelot`, `spectralStatus`, `spectralCutoffKhz`, `playCount`, and `lastPlayedAt` from SQLite. |
| `recordPlay(track)` | `lib:record-play` | Increments play count and updates `lastPlayedAt`. |
| `addWatchFolder()` / `addWatchPath(dir)` / `addDroppedPaths(paths)` / `removeWatchFolder(dir)` / `importWindowsMusicLibrary()` | `lib:*-watch-*` / `lib:add-dropped-paths` | Manage watched music folders (supports directories, audio file parent dirs, OneDrive/reparse points, and UTF-16LE `.library-ms` manifests). |
| `rescan(opts?)` / `pruneMissing()` / `findDuplicates()` | `lib:rescan` / `lib:prune-missing` / `lib:find-duplicates` | Library scanning (`{ forceRescan?: boolean }`) and hygiene. |
| `loadM3uPlaylist(m3uPath)` / `saveSmartPlaylist(rule)` / `deleteSmartPlaylist(id)` | `lib:load-m3u-playlist` / `lib:*-smart-playlist` | M3U and smart playlist management. |
| `readTags(filePath)` / `writeTags(payload)` / `writeTagsBatch(payload)` / `pickCoverImage()` | `lib:*-tags*` / `lib:pick-cover-image` | Built-in pure-JS tag & cover art I/O (`tag-engine.js`: `music-metadata` + `node-taglib-sharp` — no Python required). |
| `analyzeAudiophile({ path, force })` | `lib:analyze-audiophile` | Single-pass `ffmpeg` (`ebur128=peak=true,astats`) returning `{ lufs, truePeak, lra, crestFactor, rmsDb, dcOffset, noiseFloorDb }`. |
| `inspectSpectrum(filePath)` | `lib:inspect-spectrum` | Generates an `ffmpeg` spectrogram PNG data URL. |
| `analyzeDR(opts)` / `analyzeBpmKey(opts)` / `analyzeBatch(opts)` / `analyzeSingleIfMissing(payload)` / `cancelBatchAnalysis()` / `getHardwareProfile(profile)` | `lib:analyze-*` / `lib:get-hw-profile` | Dynamic Range, BPM/Camelot, hardware-aware multi-worker batch analysis, and lazy on-play analysis. |
| `calculateReplayGain(opts)` / `cancelReplayGain()` | `lib:calc-replaygain` / `lib:cancel-replaygain` | ReplayGain scanning. |
| `previewOrganize(opts)` / `organizeFiles(opts)` | `lib:*-organize*` | Pattern-based file organizer. |
| `mbSearch(opts)` / `mbReleaseDetails(releaseId)` / `mbDownloadCover(opts)` / `mbFpcalcStatus()` / `mbFingerprint(opts)` | `lib:mb-*` | MusicBrainz release/recording search (with `trackCount`/`year` ranking), multi-track AcoustID album consensus (`filePaths`), and validated cover fetch (CAA → Deezer → iTunes → TheAudioDB). |
| `pickOutputDir()` / `transcodeFiles(opts)` / `cancelTranscode()` | `lib:pick-output-dir` / `lib:*-transcode` | Batch `ffmpeg` transcoder. |
| `revealInFolder(path)` / `trashFile(path)` / `checkPythonEnv()` / `setWindowLayout(opts)` | `lib:*` | OS/UI utilities (`checkPythonEnv()` is retained as a backwards-compatible alias returning `getTagEngineStatus()`). |
| `onUpdated(cb)` / `onProgress(cb)` / `onBatchAnalysisProgress(cb)` / `onBpmKeyProgress(cb)` / `onDRProgress(cb)` / `onReplayGainProgress(cb)` / `onTranscodeProgress(cb)` | `lib:*` | Live progress and snapshot events (each returns an unsubscribe function). |

### 4.6 Embedded Bandcamp Tab, Detached Lyrics, Album Art & Importers

| Surface | Methods |
| --- | --- |
| `bandcampView` | `setBounds(opts)`, `nav(opts)`, `popOut()`, `onActivate(cb)`, `onState(cb)` — controls the embedded `WebContentsView` Bandcamp browser tab. |
| Detached Lyrics | `openLyricsWindow()`, `closeLyricsWindow()`, `syncLyricsWindow(payload)`, `onLyricsWindowClosed(cb)`, `onLyricsRequestSync(cb)`, `onLyricsSeek(cb)`. |
| Album Art | `searchAlbumArt(opts)`, `saveAlbumArt(opts)` (parallel iTunes, Deezer, Cover Art Archive & TheAudioDB cover lookup or local file). |
| Local Audio & Importers | `pickAudioFiles()`, `pickAudioFolder()`, `registerDroppedPaths(paths)`, `getPathForFile(file)`, `importM3u()`, `exportM3u(tracks, name)`, `readLyrics(filePath)`, `importWsz(filePath)`, `importEqf(filePath)`, `importAutoEq()`, `exportEqPack(pack)`, `importEqPack()`, `getWaveform(filePath)`, `saveWaveform(filePath, peaks)`. |
| Bandcamp Stream | `pingPlayStat(track)`, `refreshStreamUrl(releaseUrl)`. |

### 4.7 Unified Streams, Web Video, Extensions, Launcher, Backups & Clip Export

| Surface / Namespace | IPC Channels / Methods |
| --- | --- |
| `library` (v3 Streams & Resume) | `listSavedStreams()` (`lib:list-saved-streams`), `saveStream(item)` (`lib:save-stream`), `deleteSavedStream(idOrUrl)` (`lib:delete-saved-stream`), `saveProgress(item)` (`lib:save-progress`), `listContinue(limit)` (`lib:list-continue`), `clearProgress(mediaKey)` (`lib:clear-progress`). |
| `webVideo` | `getStatus()` (`deck:web-ytdlp-status`), `installYtDlp()` (`deck:web-ytdlp-install`), `resolveUrl(opts)` (`deck:web-resolve-url`), `search(opts)` (`deck:web-search`), `fetchSubtitle(opts)` (`deck:web-fetch-subtitle`), `getSponsorSegments(opts)` (`deck:web-sponsorblock`), `onAutoSend(cb)`, `onInstallProgress(cb)`. |
| `browserExtensions` | `list()` (`deck:ext-list`), `add()` (`deck:ext-add`), `remove(opts)` (`deck:ext-remove`) — unpacked MV3 Chrome extension loader (e.g. uBlock Origin Lite). |
| `launcher` | `getStatus()` (`deck:launcher-status`), `install(opts)` (`deck:launcher-install`), `remove()` (`deck:launcher-remove`), `setLoginItem(enabled)` (`deck:launcher-set-login`), `registerProtocol()` (`deck:launcher-register-protocol`), `dismissPrompt()` (`deck:launcher-dismiss-prompt`). |
| `backup` | `exportProfile(opts)` (`deck:backup-export`), `inspectProfile(opts)` (`deck:backup-inspect`), `restoreProfile(opts)` (`deck:backup-restore`). |
| `clip` | `exportClip(opts)` (`deck:clip-export`) — `ffmpeg` A–B clip exporter (`wav`, `flac`, `mp3`, `mp4`, `mkv`; `windowsHide: true`). |

### 4.8 New Renderer Globals & Modular `main/` Subsystems

| Global / Module | Role |
| --- | --- |
| `window.OmniDeckContextDSP` | `{ getContext(), getPrefs(), reapply() }` — opt-in Music vs. Video/Speech DSP auto-switching with snapshot/restore. |
| `window.OmniDeckClip` | `{ getState(), setIn(sec?), setOut(sec?), clear(), exportClip(opts?) }` — Video Stage A–B clip markers & export. |
| `window.OmniDeckQueue` | Exposes active queue state & jump/enqueue helpers used by the Universal `Ctrl+K` Omnibar (`command-palette` v1.1.0). |
| `window.OmniDeckPanels.listWorkspaces()` | Returns workspace descriptors (`{ id, name, ... }`) for Omnibar & `omnideck://workspace?name=`. |
| `window.OmniDeckVideoUI` (`video-stage-ui.js`) | UMD module (`window.OmniDeckVideoUI` + CommonJS) exporting `SB_CAT_META`, `VIDEO_SYNC_STEPS_MS`, `buildSponsorMarkersHtml`, `findMatchingSponsorSegment`, `resolveActiveChapter`, `formatPlaybackSpeedLabel`, `buildAudioLangOptionsHtml`, `getTrackBookmarkUrl`, `getTrackMediaKey`, `getTrackSourceKind`. |
| `main/adblock-extensions.js` | Built-in session AdBlock + unpacked Chrome extension loader. |
| `main/web-stream-protocol.js` | `yt-dlp` / `ffmpeg` remux proxy & web stream protocol manager. |
| `main/bandcamp-view.js` | Embedded `WebContentsView` Hybrid Web / Bandcamp browser manager. |
| `main/launcher-manager.js` | Cross-platform `.desktop` / Start Menu shortcut / `omnideck://` / Login Item manager. |
| `main/profile-backup.js` | Atomic `.zip` profile export (`VACUUM INTO` SQLite snapshot), zip-slip guard, and rollback-protected restore. |
| `main/omnideck-protocol.js` | Strict `omnideck://` URI parser (`play`, `pause`, `toggle`, `stop`, `next`, `prev`, `mute`, `seek`, `volume`, `open`, `search`, `workspace`, `eq`, `play-file`, `export-clip`, `open-prefs`, `focus`) wired to `open-url`, `second-instance`, and cold start. |
| `main/clip-exporter.js` | `buildFfmpegClipArgs`, `exportMediaClip`, `createClipExporterManager` (`windowsHide: true`). |
| `main/musicbrainz.js` | Shared 1.1 s rate-limited MusicBrainz & Cover Art Archive client (`503`/`429` backoff, Lucene escaping, Release + Recording search, Release-Group cover/original-year fallback) plus Chromaprint (`fpcalc`) & AcoustID audio fingerprinting (`lib:mb-search`, `lib:mb-release-details`, `lib:mb-download-cover`, `lib:mb-fpcalc-status`, `lib:mb-fingerprint`). |

---

## 5. SQLite Storage Layer (`db-manager.js`, Main Process)

Uses Electron's built-in `node:sqlite` (`DatabaseSync`) in **WAL mode** (`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;`) with zero native C++ dependencies.

- **Database file:** `<userData>/omnideck.db`
- **Schema version:** `3` (v1→v2 auto-backfills `dr`, `spec_status`, `mtime`, and `plays` from `raw_json`; v2→v3 adds `saved_streams` and `media_progress` tables with indexes for Unified Media Library bookmarking & resume).
- **Legacy migration:** Backs up `library-index.json` and `waveform-cache.json` to `<userData>/json-backup-pre-sqlite-<timestamp>/` on first run and imports transactionally.
- **Performance:** In-memory `path → raw_json` diff cache writes only changed rows. Waveform cache holds up to **15,000** entries before LRU trimming to 14,000.

| Table | Primary Key | Key Columns / Stored Data |
| --- | --- | --- |
| `meta` | `key` | `schema_version`, `migrated_library_json`, `migrated_waveform_json`, `lastScanAt`, `plugins_disabled_json`, `plugins_bundled_seeded_json` |
| `watch_dirs` | `dir` | Watched local music folder paths |
| `tracks` | `path` | `artist`, `album`, `title`, `genre`, `year`, `duration`, `bitrate`, `format`, `plays`, `dr`, `bpm`, `camelot`, `lufs`, `true_peak`, `lra`, `crest_factor`, `spec_status`, `mtime`, `size`, `raw_json` |
| `playlists` | `id` | `raw_json` |
| `smart_playlists` | `id` | `raw_json` |
| `waveforms` | `cache_key` | `peaks_json`, `updated_at` |
| `saved_streams` *(v3)* | `id` | `stream_key`, `url`, `source_type`, `kind`, `title`, `artist`, `album`, `thumbnail`, `duration`, `play_count`, `tags_json`, `created_at`, `last_played_at` |
| `media_progress` *(v3)* | `media_key` | `url`, `source_type`, `title`, `artist`, `position_sec`, `duration_sec`, `completed`, `updated_at` |

```js
const { getDbManager, closeAllDbs, normalizeStreamKey } = require('./db-manager');
const db = getDbManager(configDir); // Singleton per resolved configDir
db.getMeta('schema_version'); // '3'
db.setMeta('custom_key', 'value');
db.loadLibraryState(defaultSmartPlaylists);
db.saveLibraryState(data);
db.saveStream({ streamKey: normalizeStreamKey(url), url, title, sourceType: 'youtube' });
db.listSavedStreams();
db.saveProgress({ mediaKey, url, title, positionSec, durationSec });
db.listContinueItems(20);
db.getWaveform(cacheKey);
db.saveWaveform(cacheKey, peaksArray);
closeAllDbs(); // Called automatically on app 'will-quit'
```

> **Built-In Pure-JS Helper Modules:** Alongside `db-manager.js`, OmniDeck bundles **`tag-engine.js`** (`music-metadata` + `node-taglib-sharp` for concurrent metadata scanning, cover art, lyrics, tag editing, and ReplayGain writing) and **`zip-utils.js`** (`adm-zip` for audio zip inspection/extraction, Winamp `.wsz` skin parsing, and `.odplugin` installation with strict zip-slip path traversal rejection). No external Python runtime is required.

---

## 6. Plugin Architecture, Bundled Seeding & Load/Unload Lifecycle

OmniDeck Studio plugins are **local-first, zero-build directories** (or `.zip` / `.odplugin` archives unpacked into `<userData>/plugins/`).

### Coyote V3 Local WebSocket Relay (`main/coyote-ws.js` & `deckBridge.coyoteWs`)

OmniDeck includes a zero-dependency RFC 6455 WebSocket server (`main/coyote-ws.js`) implementing the **DG-LAB Socket Control V3** protocol so the `coyote-v3-ble` plugin can pair with the DG-LAB mobile app over local Wi-Fi via QR code (`qrcode` npm dependency) without OS BLE stack issues.

* **LAN Discovery (`listLanIps()`):** Enumerates non-internal IPv4 addresses and deprioritizes virtual interfaces (`lo`, `virbr*`, `docker*`, `br-*`, `veth*`, `vmnet*`, `vboxnet*`, `tun*`, `tap*`, `tailscale*`, `wg*`, `192.168.122.*`).
* **Protocol Flow:** Listens on `0.0.0.0:<port>` (default `9999`), generates `https://www.dungeon-lab.com/app-download.php#DGLAB-SOCKET#ws://<host>:<port>/<clientId>`, completes the `bind` → `targetId` → `DGLAB` → `200` handshake, maintains a 25 s `heartbeat`, parses `strength-A+B+maxA+maxB` telemetry, and enforces the 1950-byte message cap.

| Preload Method (`window.deckBridge.coyoteWs`) | IPC Channel | Direction | Description |
|---|---|---|---|
| `start({ host, port })` | `coyote-ws:start` | `invoke` | Starts (or restarts) the local WS relay and returns state including `ips`, `qrUrl`, and `qrDataUrl`. |
| `stop()` | `coyote-ws:stop` | `invoke` | Sends `break` (`209`), closes sockets, and stops the HTTP/WS server. |
| `getState()` | `coyote-ws:get-state` | `invoke` | Returns current relay state (`running`, `bound`, `host`, `port`, `ips`, `qrDataUrl`, `strength`). |
| `sendStrength(ch, value, mode = 2)` | `coyote-ws:strength` | `send` | Sends `strength-<1\|2>+<mode>+<clampedValue>` clamped against the app's reported `maxA`/`maxB`. |
| `sendPulse(ch, frames)` | `coyote-ws:pulse` | `send` | Sends `pulse-<A\|B>:[...]` with 8-byte (16-hex-char) V3 waveform frames. |
| `clear(ch)` | `coyote-ws:clear` | `send` | Sends `clear-<1\|2>` to flush the channel pulse queue immediately. |
| `onEvent(cb)` | `coyote-ws:event` | `on` | Subscribes to relay state/bind/strength updates; returns an unsubscribe function. |

### 6.1 Install Locations & Bundled Plugin Seeding

| Platform | Default Plugins Directory |
| --- | --- |
| **Linux** | `~/.config/bandcamp-hybrid-desktop/plugins/` |
| **macOS** | `~/Library/Application Support/bandcamp-hybrid-desktop/plugins/` |
| **Windows** | `%APPDATA%\bandcamp-hybrid-desktop\plugins\` |

OmniDeck ships **14 bundled plugins** inside `bundled-plugins/` in the repo (packaged into `app.asar` via `package.json` `build.files`):
`auto-dj-cockpit` (`v1.1.0`), `camelot-wheel` (`v1.1.0`), `collection-stats` (`v1.1.0`), `command-palette` (`v1.1.0`), `coyote-v3-ble` (`v1.5.0`), `crate-digger` (`v1.1.0`), `device-dsp-profiles` (`v1.0.1`), `library-health` (`v1.1.0`), `milkdrop-studio` (`v1.2.0`), `playback-macros` (`v1.1.0`), `rig-profiles` (`v1.1.0`), `smart-crates` (`v1.1.0`), `true-peak-meter` (`v1.1.0`), and `vu-meter` (`v1.2.0`).

On startup, `PluginManager.seedBundledPlugins()` copies each bundled plugin into `<userData>/plugins/<id>/` using recursive `fs.readFileSync`/`fs.writeFileSync` (safe inside `app.asar`) and records its ID in SQLite `meta.plugins_bundled_seeded_json`:
- **Preserves same-version user edits:** If `<userData>/plugins/<id>/` already exists at the same or newer version, it is left untouched and marked as seeded.
- **Auto-upgrades newer bundled versions:** Using `compareSemver()`, if the bundled `manifest.json` version is strictly higher than the installed copy, the installed copy is updated automatically on startup.
- **Never resurrects uninstalls:** If an ID is already in `plugins_bundled_seeded_json` and the folder is gone, OmniDeck leaves it uninstalled even when a newer bundled version ships.

### 6.2 Directory Structure

```text
plugins/
└── mid-side-master/
    ├── manifest.json     # Required — metadata, entry point, optional style & panels
    ├── index.js          # Required — renderer script (panel, DSP insert, Auto-DJ scorer, or headless)
    ├── styles.css        # Optional — referenced by manifest.style (singular!)
    └── assets/           # Optional — icons, impulse responses (.wav), presets
```

### 6.3 `manifest.json` Specification

```json
{
  "id": "mid-side-master",
  "name": "Mid/Side Master",
  "version": "1.0.0",
  "author": "OmniDeck Studio",
  "description": "Mid/Side stereo width matrix with Linkwitz-Riley Bass Mono crossover.",
  "main": "index.js",
  "style": "styles.css",
  "panels": [
    { "id": "mid-side-master", "label": "Mid/Side" }
  ]
}
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Slug matching `/^[a-z0-9][a-z0-9_-]{1,63}$/`. Cannot collide with reserved IDs (`eq`, `queue`, `library`, `analysis`, `lyrics`, `audio-lab`, `dsp-rack`). |
| `name` | `string` | Yes | Display name shown in Preferences → Plugins. |
| `version` | `string` | Yes | SemVer string (e.g., `"1.0.0"`). |
| `main` | `string` | Yes | Relative path inside plugin folder to entry JS file. Guarded by `resolveInside()` against path traversal. |
| `style` | `string` | No | **Singular** (`style`, not `styles`). Relative path to an optional CSS file injected before `main` executes. |
| `description` | `string` | No | Short summary shown in Preferences → Plugins. |
| `author` | `string` | No | Author name or handle. |
| `minAppVersion` | `string` | No | Informational minimum OmniDeck version string. |
| `panels` | `Array<{ id, label }>` | No | Optional declaration of BSP panels registered by the plugin (also auto-tracked dynamically at runtime). |

### 6.4 How Plugins Are Loaded (Step-by-Step)

1. **Main-Process Discovery (`plugin-manager.js`):**
   - `new PluginManager(...)` calls `ensurePluginsDir()` and `seedBundledPlugins()`.
   - When the renderer requests `plugins:get-enabled-bundles`, `scanPlugins()` reads `<userData>/plugins/`, skips dot-prefixed folders (e.g., `.my-plugin`), validates each `manifest.json` (`id`, `RESERVED_IDS`, uniqueness, `resolveInside()` path containment for `main` and `style`), checks SQLite `meta.plugins_disabled_json`, and sorts plugins alphabetically by `name`.
   - `getEnabledBundles()` reads each enabled plugin's JS (`main`) and optional CSS (`style`) as UTF-8 strings and sends them over IPC.
2. **Renderer Injection (`plugin-loader.js`):**
   - `loadAllPlugins()` runs automatically on `DOMContentLoaded` (after `deck.js`, `library-ui.js`, `prefs-ui.js`, `workspace-layout.js`, `audio-lab.js`, and `dsp-rack.js` have initialized).
   - Calls `clearInjectedPlugins()` first so reloads never stack duplicate registrations.
   - For each enabled bundle, sequentially runs `runPluginBundle(bundle)`:
     1. Appends `<style data-omnideck-plugin-style="<id>">` to `<head>` if `bundle.css` is present.
     2. Temporarily wraps `OmniDeckPanels.registerPanel`, `OmniDeckDSP.registerInsert`, and `OmniDeckAutoDJ.registerScorer` to record every panel ID, DSP insert ID, and Auto-DJ scorer ID registered synchronously during startup.
     3. Passes a frozen `plugin` metadata object (`{ id, name, version, manifest }`) into the script inside a `try/catch` boundary with `//# sourceURL=omnideck-plugin://<id>/<main>` for clean DevTools stack traces.
     4. Executes the wrapped code via a CSP-safe `blob:` `<script data-omnideck-plugin-script="<id>">` tag (no `eval()` required) and immediately revokes the blob URL after load.
     5. Restores the original `register*` functions.
     6. If a load or runtime error occurred, removes its `<style>` and `<script>` tags and records the error in `loadErrors` without stopping other plugins or the app from booting.
   - Dispatches `window` event `omnideck:plugins-loaded` with `{ loaded: string[], errors: Record<string, string> }`.

### 6.5 How Plugins Are Unloaded & Hot-Reloaded

When the user toggles, installs, uninstalls, or clicks **↻ Reload Plugins** (or calls `window.OmniDeckPluginHost.reload()`), `clearInjectedPlugins()` runs:

**Automatically torn down by the host:**
- Removes `<style data-omnideck-plugin-style="<id>">` and `<script data-omnideck-plugin-script="<id>">`.
- Calls `OmniDeckPanels.unregisterPanel(pid)` for every owned panel (invoking your panel's `unmount(container)` hook and removing its DOM container).
- Calls `OmniDeckDSP.unregisterInsert(iid)` for every owned DSP insert (disconnecting `input`/`output` nodes, calling `dispose()`, and rebuilding the Web Audio chain).
- Calls `OmniDeckAutoDJ.unregisterScorer(sid)` for every owned Auto-DJ scorer.

**Must be cleaned up by the plugin itself:**
- **Inside panel `unmount(container)`:** Stop `requestAnimationFrame` loops, `clearInterval`/`clearTimeout`, disconnect `ResizeObserver`/`MutationObserver`, and remove `window`/`document`/`navigator.mediaDevices` event listeners or `deckBridge.on*()` unsubscribe functions.
- **For headless / background plugins (no panel, or global shortcut/watcher):** Because re-running a plugin script on reload cannot automatically remove anonymous `window.addEventListener` listeners registered at top level, store your handler on a unique `window.__<id>Handler` property and remove the previous one before adding the new one (this is the exact pattern used by `command-palette` and `device-dsp-profiles`).

**Example: Idempotent Hot-Reload Pattern (Headless Plugin)**

**Context:** On **↻ Reload Plugins**, the host removes your old `<script>` element and runs your updated script, but any global `keydown` or `omnideck:*` listeners attached directly to `window` stay alive unless you replace or remove them explicitly.

```js
(() => {
  'use strict';

  function onKeydown(e) {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      window.OmniDeckDSP?.setMasterBypass?.(!window.OmniDeckDSP.getMasterBypass());
    }
  }

  // Clean up previous listener on hot-reload before re-attaching
  if (window.__myBypassKeyHandler) {
    window.removeEventListener('keydown', window.__myBypassKeyHandler, true);
  }
  window.__myBypassKeyHandler = onKeydown;
  window.addEventListener('keydown', onKeydown, true);

  // Same pattern for deckBridge subscriptions:
  if (typeof window.__myUpdateUnsub === 'function') {
    window.__myUpdateUnsub();
  }
  window.__myUpdateUnsub = window.deckBridge?.onAppUpdate?.((info) => {
    if (info?.status === 'downloaded') {
      console.log('Update ready:', info.latestVersion);
    }
  });
})();
```

> **Tip:** `plugin-loader.js` tracks `registerPanel`, `registerInsert`, and `registerScorer` calls made **synchronously** during initial script execution. Register your panels, inserts, and scorers at top level (or inside an immediate function), not inside a deferred `setTimeout` or `fetch().then(...)`, so the host always owns and unloads them cleanly.

### 6.6 Runtime Plugin Host (`window.OmniDeckPluginHost`)

| Method | Description |
| --- | --- |
| `reload()` | Tears down and reloads all enabled plugins from disk. Returns `Promise<{ loaded, errors }>`. |
| `getLoaded()` | Returns `Array<{ id, manifest, panelIds }>`. |
| `getErrors()` | Returns `{ [pluginId]: errorMessage }` for plugins that failed to load. |
| `listInstalled()` | Calls `deckBridge.plugins.list()` to inspect all installed plugins (enabled and disabled). |
| `setEnabled(id, enabled)` | Persists enabled/disabled state in SQLite (`plugins_disabled_json`) and hot-reloads. |
| `installPlugin(archivePath?)` | Installs a `.zip` / `.odplugin` archive (via built-in `zip-utils.js` / `adm-zip`, with strict zip-slip path traversal protection) and hot-reloads. |
| `uninstallPlugin(id)` | Deletes `<userData>/plugins/<id>/`, clears its disabled flag, and hot-reloads. |
| `openPluginsDir()` | Opens `<userData>/plugins/` in the OS file manager. |

### 6.7 Installation Methods

1. **Manual Folder Drop (Developers):** Copy your plugin folder (containing `manifest.json`) into `<userData>/plugins/` and restart OmniDeck Studio or call `window.OmniDeckPluginHost.reload()`.
2. **Archive Install (`.zip` / `.odplugin`):** Install via **Deck Preferences → Plugins** or `window.OmniDeckPluginHost.installPlugin()`. A `.odplugin` file is a standard `.zip` archive containing `manifest.json` (at root or inside a single top-level folder).
3. **Disable / Uninstall:** Toggle off in **Deck Preferences → Plugins** (or prefix folder name with `.` to skip discovery). Uninstalling removes `<userData>/plugins/<id>/`; workspace leaves referencing removed panel IDs gracefully fall back, and owned DSP inserts and Auto-DJ scorers are automatically removed.

### 6.8 Loading Order & Isolation Rules

1. **Core First:** `deck.js`, `library-ui.js`, `prefs-ui.js`, `workspace-layout.js`, `audio-lab.js`, and `dsp-rack.js` initialize before user plugins execute.
2. **Styles Before Scripts:** If `manifest.style` is set, its `<style>` element is appended before `manifest.main` executes.
3. **Fault Isolation:** Each plugin runs in its own `try/catch` boundary with a virtual `//# sourceURL=omnideck-plugin://<id>/<main>`.
4. **CSS Scoping:** Prefix custom CSS classes with your plugin ID (e.g., `.msm-wrap`) and use OmniDeck CSS custom properties so themes apply consistently.
5. **Lifecycle Registration:** Call `registerPanel`, `registerInsert`, and `registerScorer` synchronously during load so hot-reload/disable always tracks and unloads them cleanly.
