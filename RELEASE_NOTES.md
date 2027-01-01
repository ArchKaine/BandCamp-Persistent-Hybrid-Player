# OmniDeck Studio v5.0.3 — Release Notes

**OmniDeck Studio v5.0.3** rolls up all major upgrades on `main` since `v5.0.2` (PRs #4–#20): local & web video routed through the Web Audio DSP chain, Pro On-Video OSD, SponsorBlock, built-in AdBlock, unpacked Chrome Extension Loader, Low-Performance / No-GPU Mode, 14 upgraded bundled plugins, Phase 1 safety net (ESLint v10 + boot smoke test + Linux `inotify` guard), Phase 2 modularization & cross-platform OS launcher manager, Unified Media Library v3 (`Streams` & `Continue`), Universal `Ctrl+K` Omnibar `v1.1.0`, opt-in Context-Aware Music vs. Video/Speech DSP auto-profiles, Unified Profile Backup & Restore (`.zip`), `omnideck://` local control protocol, `ffmpeg` A–B clip export, `video-stage-ui.js` extraction, and Media Library / Preferences UI overlap fixes—alongside all prior `v5.0.2` Windows and macOS hardening.

---

## What's New in v5.0.3 (PRs #4–#20)

### Video Studio, SponsorBlock, AdBlock & Extensions (PRs #5–#10)
* **Local Video Through the Web Audio DSP Chain (PR #5, #6):** Added local video playback routed through EQ/DSP/Limiter/Analog Glue, drag-and-drop auto-play with `uri-list` fallback, `.srt`/`.vtt` subtitles, Theater Mode takeover, BSP video layout, and MilkDrop auto-pause during video playback.
* **Web Video Engine, Hybrid Web Tab & Audio Language Selection (PR #7, #8):** Added `web-video-engine.js` (`yt-dlp` integration for YouTube & 1,000+ sites), YouTube search drawer, Hybrid Web / Bandcamp tab, dedicated **Video** workspace, English/original audio track preference, and auto-send clicked videos to the Video tab.
* **A/V Sync, Pro On-Video OSD, SponsorBlock, AdBlock & Chrome Extensions (PR #10):** Added `ffmpeg` `-avoid_negative_ts make_zero` remuxing + `DelayNode` audio sync offset (`videoAudioDelayMs`), Pro On-Video OSD, **SponsorBlock** markers/auto-skip/undo pill, built-in **AdBlock** (leaving Bandcamp, media CDNs, and SponsorBlock untouched), and unpacked **Chrome Extension Loader** (e.g. uBlock Origin Lite MV3).

### Performance & Bundled Plugins (PR #4)
* **Low-Performance / No-GPU Mode:** Added hardware/GPU detection (`--low-spec`, `lowSpecMode`, `performanceProfile`) with reduced animation/blur cost, capped canvas DPR, and throttled visualizer/analysis loops for GPU-less laptops.
* **14 Upgraded Bundled Plugins (`bundled-plugins/`):** Expanded and upgraded the bundled catalog (`auto-dj-cockpit v1.1.0`, `camelot-wheel v1.1.0`, `collection-stats v1.1.0`, `command-palette v1.1.0`, `coyote-v3-ble v1.5.0`, `crate-digger v1.1.0`, `device-dsp-profiles v1.0.1`, `library-health v1.1.0`, `milkdrop-studio v1.2.0`, `playback-macros v1.1.0`, `rig-profiles v1.1.0`, `smart-crates v1.1.0`, `true-peak-meter v1.1.0`, `vu-meter v1.2.0`).

### Architecture, Safety Net & OS Integration (Phases 1–2, PRs #11–#12, #18)
* **Phase 1 Safety Net (PR #11):** Added ESLint v10 bug-guard config (`eslint.config.js` enforcing `no-undef` / `no-redeclare`), automated headless Electron boot smoke test (`scripts/smoke-test.js` / `npm run test:smoke`), fixed 10 latent bugs across `deck.js` / `library-ui.js` / `BCH_Player.js`, and added Linux `inotify` EMFILE guard (`shouldUseRecursiveWatch()` + health readout).
* **Phase 2 Modularization & Cross-Platform Launcher Manager (PR #12):** Extracted `main/adblock-extensions.js`, `main/web-stream-protocol.js`, `main/bandcamp-view.js`, and added `main/launcher-manager.js` (Linux `.desktop`, Windows Start Menu shortcut w/ AUMID, `omnideck://` registration, Start at Login, stale auto-refresh, one-time first-run prompt, and Prefs UI).
* **`video-stage-ui.js` Extraction (PR #18):** Extracted pure Video Stage / SponsorBlock / chapter / OSD / stream metadata helpers into UMD module `video-stage-ui.js` (`window.OmniDeckVideoUI` + CommonJS exports).

### Unified Media Experience, Backups & Phase 4 (PRs #13–#17)
* **Phase 3A — Unified Media Library v3 (PR #13):** Upgraded `omnideck.db` to schema **v3** (`saved_streams`, `media_progress`, `normalizeStreamKey`), added **`Streams`** and **`Continue`** views in `library-ui.js`, `#video-save-btn` bookmarking pill, and throttled auto-progress saving with resume forwarding.
* **Phase 3B — Universal `Ctrl+K` Omnibar `v1.1.0` (PR #14):** Upgraded `bundled-plugins/command-palette/` to search Continue, Saved Streams, Queue (`window.OmniDeckQueue`), Local Library, Direct URLs, YouTube Search, Workspaces (`listWorkspaces()`), Panels, EQ/DSP, Auto-DJ & Prefs.
* **Phase 3C — Context-Aware Music vs. Video/Speech DSP (PR #15):** Added opt-in (`contextDspAutoSwitch: false` by default) automatic switching between Music and Video/Speech DSP profiles with snapshot/restore (never overwriting persisted Music presets during video playback), crossfeed & Tape/Tube Glue bypass, `window.OmniDeckContextDSP`, and a live `MUSIC` / `VIDEO` card under **Preferences → DSP**.
* **Unified Profile Backup & Restore `.zip` (PR #16):** Added `main/profile-backup.js` for atomic portable `.zip` export (JSON settings + SQLite `VACUUM INTO` snapshot + `playlists/` + optional `plugins/`, excluding caches), manifest & zip-slip validation, and `profile-pre-restore-*` rollback safety copies before restore + relaunch.
* **Phase 4 — `omnideck://` Control Protocol & `ffmpeg` A–B Clip Export (PR #17):** Added `main/omnideck-protocol.js` (strict URI parser wired to `open-url`, `second-instance`, and cold-start `process.argv`) and `main/clip-exporter.js` (`wav`, `flac`, `mp3`, `mp4`, `mkv` with `windowsHide: true`), plus Video Stage `A`, `B`, `✂ Clip` buttons and `window.OmniDeckClip`.

### DG-LAB Coyote V3 App-Relay Plugin (`coyote-v3-ble v1.5.0`)
* **Zero-Dependency Local LAN WebSocket Relay (`main/coyote-ws.js`):** Implements the DG-LAB Socket Control V3 protocol with QR code pairing (`qrcode`), LAN IPv4 selection (filtering virtual bridges), 25 s heartbeats, real-time `strength-A+B+maxA+maxB` telemetry, and `deckBridge.coyoteWs` IPC bindings.
* **Music Reactive DSP Engine:** 25 ms audio sampling into 100 ms V3 pulse frames with **Stereo (`L→A`, `R→B`)** and **Bass-Split (`60–350 Hz` adjustable Cutoff)** routing, **Beat Focus** transient extraction, **Sustain Relief / Breathe**, tunable **Release (`40–400 ms`)**, **Feel** presets, **Boost (`1.0×–4.0×`)**, **Noise Gate**, and a **Soft-Knee + Slew-Rate Limiter**.
* **Standalone & Hybrid Modes:** Adds **Kegel Trainer (NMES)** (*Endurance*, *Strength*, *Quick Flicks*, *Pyramid* + auto-stop rep counter), **Relax / Down-Train**, **Tease & Edge**, **Milking Wave** (with optional 180° A↔B alternation and Music Bass Sync), and **Surprise / Roulette**, plus `Test A`/`Test B` calibration pulses and `localStorage` named user profiles.

### Hardened MusicBrainz Auto-Tagger, AcoustID Consensus & Multi-Source Album Art (`main/musicbrainz.js`, `main/bandcamp-art.js`)
* **API-Compliant Client & Album-Level Scoring:** Extracted `main/musicbrainz.js` with a shared 1.1 s rate-limiting queue, `503`/`429` retry backoff, dynamic `OmniDeckStudio/<version>` `User-Agent`, full Lucene query escaping, Release + Recording search, and `scoreReleaseCandidate()` ranking (preferring `Official` studio albums matching local track count and year while penalizing compilations/bootlegs/live pressings unless queried).
* **Chromaprint (`fpcalc`) + Multi-Track AcoustID Consensus:** Added `lib:mb-fpcalc-status` / `lib:mb-fingerprint` IPCs and an **Identify Audio (`fpcalc`)** workflow inside the MusicBrainz modal. Multi-track selections sample up to 4 spaced tracks (`lookupAcoustIdAlbum` / `buildAcoustIdConsensus`) to lock onto the shared release pressing instead of single-track compilation hits.
* **Multi-Source Album Art Waterfall & Bandcamp-Native Resolver (`main/bandcamp-art.js`):** Upgraded `Find Art`, `fetchStrictOnlineCover`, and `musicbrainz.downloadCoverArt` with validated `image/*` downloads, 20-minute miss-cache TTL, direct MBID lookups, Bandcamp `COMMENT` URL extraction (`og:image` + `/music` grid + `data-client-items` upgraded to `_10.jpg`), and **iTunes → Deezer → Cover Art Archive (HEAD-verified) → TheAudioDB** fallbacks with per-engine status reporting in `deck.js` and `library-ui.js`.
* **Full Tag & Index Round-Trip (`tag-engine.js`, `library-manager.js`):** Expanded tag reading, writing, and library scan/rescan persistence for `albumArtist`, `discNumber`, `label`/`publisher`, `bandcampUrl`, and MusicBrainz IDs (`musicBrainzReleaseId`, `musicBrainzReleaseGroupId`, `musicBrainzTrackId`), backed by unit test suites in `tests/musicbrainz.test.js` and `tests/bandcamp-art.test.js`.

### UI & Layout Fixes (PR #19)
* **Media Library Column-Overlap & Smart-View Fixes (PR #19):** Fixed Artist/Title column overlap at default `820px` width by making `.lib-panes` responsive, giving Title a `minmax(140px, 1fr)` floor with computed `--lib-track-min-w`, enabling horizontal scroll with synced headers (`#lib-track-head-wrap`), adding dedicated smart-view grids/headers (`Streams`, `Continue`, `Playlists`, `Duplicates`), fixing progressive scroll row rendering & stale closure, adding ellipsis truncation on sort headers, and preventing Preferences modal overflow (`minmax(145px, 180px) minmax(0, 1fr)`, `overflow-wrap: anywhere`).

---

## Windows (`win32`) Stability, Lifecycle & Filesystem Fixes (PR #3)

* **App Identity & Notifications (`main.js`):** Added `app.setAppUserModelId('io.github.archkaine.BandcampPlayer')` on Windows so Action Center track-change notifications and taskbar grouping attribute cleanly to OmniDeck Studio.
* **No More Console Flashing & Watchdog Fix (`main.js`, `library-manager.js`):**
  * Added `windowsHide: true` to `execFileAsync` (stopping `powershell.exe` from flashing every 15s during `projectM` playback) and to all `ffmpeg` analysis spawns (`inspectTrackSpectrum`, `analyzeTrackBpmKey`, `analyzeTrackDR`).
  * Fixed `analyzeTrackSpectrumHeadless` passing the audio file path instead of the resolved `ffmpeg` binary to `runFfmpegVolumedetect`.
  * Removed the stray `stopSystemVolumeWatcher()` call inside `verifyWindowsProjectMLoopback`.
* **Tray, Menu Bar & Frameless Window Lifecycle (`main.js`):**
  * Added recent-blur timestamp tracking (`isWindowFocusedForTrayToggle`) so clicking the Windows tray icon toggles/hides focused windows instead of always restoring them, and resized the tray icon to crisp 16×16 / 32×32 `nativeImage` representations.
  * Removed Electron's hidden default menu bar (`win.removeMenu()`) on Windows to prevent `Alt` focus stealing and `Alt+V` hijacking while preserving `F11` fullscreen and `F12` / `Ctrl+Shift+I` DevTools shortcuts.
  * Fixed frameless Windowshade & maximize handling (unmaximize before reading width, clamp shaded strip to `workArea`, clear max size with `setMaximumSize(0, 0)` on `win32`/`darwin`), ignored Win32 `-32000` minimized sentinel coordinates when saving position, and minimized directly on `ready-to-show` when `browserStartMode === 'minimized'` (eliminating the 120ms startup flash).
* **Resilient File I/O, Locking & SQLite Safety (`main.js`, `library-manager.js`, `tag-engine.js`, `db-manager.js`, `plugin-manager.js`, `zip-utils.js`):**
  * Added `writeTextAtomic` using unique temp filenames, `EPERM`/`EBUSY`/`EACCES` retries, and direct-write fallback for config files and userscript updates.
  * Added active `bc-local://` read-stream tracking and `releaseLocalFileHandles()` to destroy open file handles before tag edits, ReplayGain writes, file organization, or trashing on Windows.
  * Added lock retries (`EBUSY`/`EPERM`/`EACCES`) in `tag-engine.js` writes, `lib:organize-files` renames, `trashFiles`, `downloadsWatcher` zip inspection (without poisoning `seenZips`), and `fs.rmSync` calls in `plugin-manager.js` and `zip-utils.js`.
  * Added `PRAGMA busy_timeout = 5000;`, guarded `ROLLBACK`, and case-insensitive `getDbManager` cache keys in `db-manager.js`. Closed library file watchers cleanly on `will-quit`.
* **Paths, Sanitization, Parsing, CLI Launch & Tool Discovery (`main.js`, `library-manager.js`, `zip-utils.js`, `lufs-worker.js`):**
  * Fixed Windows drive-root (`D:\`) double-separator bugs and case-insensitive matching via `isPathInsideDir` and `normalizePathKey` across watch folders, track lookups, art caches, `resolveInside`, and `resolveSafeEntryPath`.
  * Guarded Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1–9`, `LPT1–9`), trailing dots/spaces, and illegal characters via `sanitizePathSegment` and `zip-utils` `winSafe` archive extraction (preserving zip-slip protection).
  * Fixed `calculateReplayGain` and `lib:transcode-files` to use `_getTrackStore()` instead of undefined `this.index`/`this.tracks`, and added case-insensitive overwrite protection in `lib:transcode-files`.
  * Added UTF-16LE / UTF-8 BOM handling and `file:///C:/` URI conversion for M3U playlists and `.lrc` lyric files, plus fixed the `TCON` `frameData` `ReferenceError` in `parseId3v2Tags` and `file:///C:/` fallback in `deck:save-album-art`.
  * Added startup `process.argv` and `second-instance` media path handling (`extractLaunchMediaPaths` / `dispatchOpenFiles`) and Windows Portable `Restart` support (`PORTABLE_EXECUTABLE_FILE`).
  * Expanded Windows `ffmpeg` discovery (`ProgramFiles(x86)`, WinGet package subdirectories, preferring `.exe`/`.cmd`/`.bat`) across `main.js`, `library-manager.js`, and `lufs-worker.js`, plus Windows Steam `libraryfolders.vdf` & `.exe` handling for `projectM`.
* **Renderer & Theme Fixes (`deck.js`, `keybinds.js`, `deck.css`, `lyrics-window.html`):**
  * Enabled WASAPI loopback status and the **Rebind Audio** button on Windows inside `renderProjectMStatus`.
  * Guarded Windows `AltGr` (`AltGraph` / `Ctrl+Alt` without `Meta`) so typing special characters inside inputs is never intercepted by shortcuts.
  * Styled `select option` / `select optgroup` explicitly in `deck.css` for legible dark-theme dropdowns on Windows Chromium, and added `color-scheme: dark` with matching thin scrollbars to `lyrics-window.html`.

---

## macOS (`darwin`) Packaging, Windowing & Ergonomics Fixes (PR #2)

* **Packaging & Window Lifecycle:** Bundled `lyrics-window.html` and `lyrics-preload.js` in packaged builds, resized the macOS menu-bar tray icon (`18×18`/`36×36` `nativeImage`), guarded `tray.on('click')` for standard menu-bar behavior, fixed fullscreen hide (`hideWindowSafely`) and bounds preservation, added a native macOS Application Menu (`Preferences… Cmd+,`, `Edit`, `View`, `Window`), wired Dock `open-file` dispatch, and avoided a rogue minimized Dock tile on launch when Studio Deck opens.
* **Media Discovery, Metadata & Input Ergonomics:** Added Homebrew/MacPorts `ffmpeg` auto-discovery (`main.js`, `library-manager.js`, `lufs-worker.js`), `.app` bundle executable resolution, `.aiff`/`.aif`/`.alac` support, `__MACOSX`/`.DS_Store`/`._*` filtering in `zip-utils.js` and `walkLibraryFiles`, case-only organize renames, macOS Option-key (`e.code` fallback + `Cmd`/`Option` labels) shortcuts in `keybinds.js` / `deck.js` / `workspace-layout.js` / `BCH_Player.js`, and trackpad wheel smoothing with horizontal swipe filtering in `slider-controls.js`.

---

## Core Platform, Pure-JS Engine, Plugins & Auto-Updater (since `v5.0.0`)

* **Zero-Setup Pure-JS Tag & Archive Engine (`tag-engine.js`, `zip-utils.js`):** Replaced external Python/`mutagen`/`zipfile` dependencies with built-in pure-JS metadata, embedded art, lyrics, ReplayGain, and archive handling powered by `music-metadata`, `node-taglib-sharp`, and `adm-zip`.
* **Hybrid Auto-Updater & CI/Docs:** Added in-app `electron-updater` delta updates on Linux AppImage and Windows NSIS with direct GitHub Releases fallback on RPM, Windows Portable, and macOS, distinct Windows NSIS/Portable artifact names, cross-platform GitHub Actions CI (`ubuntu-latest`, `windows-latest`, `macos-latest`), updated documentation (`README.md`, `MANUAL.md`, `API.md`, `docs/index.html`), and `.agents/environment.json`.

---

## Verification (HEAD on `main`)

* `npm run check`: **PASS** (JS syntax checks + ESLint v10 `no-undef` / `no-redeclare`, 0 errors)
* `npm test`: **41/41 PASS** (unit, static-invariant, security, SQLite v3, backup/restore, protocol, clip exporter, Video UI, and layout regression tests)
* `npm run test:smoke`: **PASS** (headless Electron boot verified cleanly for 7000ms with zero fatal errors)
