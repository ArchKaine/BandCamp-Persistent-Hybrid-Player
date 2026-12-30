# OmniDeck Studio v5.0.2 — Release Notes

**OmniDeck Studio v5.0.2** is a cross-platform hardening release combining the zero-setup pure-JS media engine, hybrid auto-updater, 5 pre-bundled flagship plugins, and comprehensive **macOS (`darwin`)** and **Windows (`win32`)** stability, packaging, filesystem, and UI bugfix passes since `v5.0.0`.

---

## Windows (`win32`) Stability, Lifecycle & Filesystem Fixes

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
* **5 Pre-Bundled Flagship Plugins (`bundled-plugins/`):** Shipped `auto-dj-cockpit`, `command-palette`, `device-dsp-profiles`, `milkdrop-studio`, and `true-peak-meter` with automatic first-launch seeding and semver auto-upgrades that preserve same-version user edits and respect uninstalls.
* **Hybrid Auto-Updater & CI/Docs:** Added in-app `electron-updater` delta updates on Linux AppImage and Windows NSIS with direct GitHub Releases fallback on RPM, Windows Portable, and macOS, distinct Windows NSIS/Portable artifact names, cross-platform GitHub Actions CI (`ubuntu-latest`, `windows-latest`, `macos-latest`), updated documentation (`README.md`, `MANUAL.md`, `API.md`, `docs/index.html`), and `.agents/environment.json`.

---

## Verification

* `npm run check`: **24/24** JavaScript files syntax-checked cleanly.
* `npm test`: **24/24** unit, static-invariant, and runtime regression tests passing across Linux, macOS, and Windows paths.
