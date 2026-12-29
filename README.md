# OmniDeck Studio

> **A cross-platform desktop music player, audiophile mastering DSP bench, and persistent Bandcamp listening environment.**

**OmniDeck Studio** *(formerly Bandcamp Persistent Hybrid Player / BCH Player)* keeps your music playing uninterrupted while you browse Bandcamp—either embedded right inside a workspace tab or popped out on a second monitor—while doubling as a full local music player, real-time mastering EQ/DSP rack, Audio Lab, Smart Auto-DJ workstation, and extensible plugin host.

* **OmniDeck Studio (Desktop):** `v5.0.1` (Linux, Windows, macOS)
* **Bundled Browser Userscript:** `BCH_Player.js` `v1.9.0`
* **Documentation:** **[User Manual (`MANUAL.md`)](MANUAL.md)** · **[Developer & Plugin API (`API.md`)](API.md)**

---

## Quick Start

### Option 1 — Download a Pre-Built Installer

Grab the latest release for your OS from [GitHub Releases](https://github.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/releases):

* **Linux:** `.AppImage` *(in-app delta auto-updates)* or `.rpm` *(Fedora / Nobara)*
* **Windows 10/11:** `...-setup.exe` *(NSIS, in-app delta auto-updates)* or `...-portable.exe`
* **macOS 12+:** `.dmg` or `.zip`

All **5 flagship plugins** ship pre-bundled and auto-seed on first launch—no extra downloads required.

### Option 2 — Run from Source

Requires a current LTS **Node.js** and **npm**:

```bash
git clone https://github.com/ArchKaine/BandCamp-Persistent-Hybrid-Player.git
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check && npm test
npm start
```

Library indexing, tag & cover editing, ReplayGain writing, embedded lyrics, Winamp `.wsz` skins, and `.odplugin`/`.zip` installs are **built in** (pure JS via `music-metadata`, `node-taglib-sharp`, and `adm-zip` — **no Python required**).

| Optional Tool | Unlocks |
| --- | --- |
| **`ffmpeg`** | Audio Lab (LUFS/True Peak/LRA/spectrograms), TT-DR, BPM/Camelot, Fake-FLAC detection, format transcoder, fast waveforms *(auto-discovered incl. WinGet/Homebrew)* |
| **PipeWire CLI (`wpctl`/`pactl`)** | Linux event-driven hardware volume sync for Fletcher–Munson **Contour (`AUTO`)** |

See **[Installation & Dependencies](MANUAL.md#1-getting-started--installation)** in `MANUAL.md` for per-OS install commands, macOS unsigned `.zip` launch steps & Accessibility setup, and Linux `projectM 4.x` build scripts.

---

## Highlights

* **BSP Tiling Workspaces & Embedded Bandcamp (`Alt+1`–`Alt+5`):** Switch between **Classic**, **Studio**, **Library**, **Focus**, and the full-width **Bandcamp** browser tab (`WebContentsView`) with **↗ Pop Out / ↙ Pop In**, corner-drag splits, **Pane Locking (`🔒`)**, container-responsive panels, Windowshade, and **Theater Mode (`Shift+T`)**. → [Manual](MANUAL.md#3-workspaces-bsp-tiling-window-modes--bandcamp-integration)
* **True Dual-Deck Playback, Queues & Lyrics:** Equal-power A/B crossfade with **BPM-Synced Crossfade**, album-aware gapless bypass, waveform-aware dead-air outro trimming, multi-tab queues, **A–B looping**, long-track auto-bookmarks (≥15 min), ReplayGain, **Detached Lyrics Window (`Ctrl+Y`)**, and opt-in **Find Art** cover lookup. → [Manual](MANUAL.md#4-playback-engine-queues-dual-deck-crossfade-waveform--lyrics)
* **Mastering 10-Band EQ, Shaper Bar & DSP Rack:** **Tilt** / **Scale** macros with raw-curve ghost overlay, **Band Solo** (Alt-hold), **RMS Auto-Gain**, **Band-Aligned Live RTA**, PipeWire-synced **Fletcher–Munson Contour**, **4× Oversampled Analog Glue** (`TAPE`/`TUBE`/`CONSOLE`), drag-to-reorder **Pedalboard DSP Rack** (Parametric AutoEQ, **Sensory De-Fizz**, stereo **IR Convolver**), and click-free **Master A/B Bypass**. → [Manual](MANUAL.md#5-mastering-10-band-eq-shaper-bar-pedalboard-dsp-rack--master-ab-bypass)
* **Smart Auto-DJ & Local Library:** TF-IDF + 1-hop Genre Graph, BPM & Camelot matching, repeat cooldowns, circadian vibe nudging, SQLite (`omnideck.db`, WAL mode, 15,000-waveform cache), **Smart Search** operators, **Audio Lab**, Fake-FLAC scanner, offline **Stats**, right-click **`ffmpeg` Transcoder**, **Regex Batch Tag Cleanup**, **MusicBrainz Auto-Tagging**, and **Auto-Organize**. → [Manual](MANUAL.md#7-media-library-audio-lab--library-tools)
* **Hybrid Auto-Updater & Native OS Integration:** In-place `electron-updater` delta updates on Linux AppImage & Windows NSIS, direct asset fallback on RPM / Portable / unsigned macOS, MPRIS2 (`data:` artwork for KDE Plasma) / SMTC / Now Playing, macOS native `Edit` menu & Dock restore, tray controls, and global shortcuts. → [Manual](MANUAL.md#8-system-integration-hybrid-auto-updates--browser-userscript)

---

## Pre-Bundled Flagship Plugins

Shipped in `bundled-plugins/` and automatically seeded into `<userData>/plugins/` on first launch (and auto-upgraded when a newer bundled version ships, while preserving same-version user edits and respecting uninstalls):

| Plugin | Panel / Trigger | What It Adds |
| --- | --- | --- |
| **Auto-DJ Cockpit** | `Auto-DJ` | Energy Arc steering, BPM sparkline, Camelot flow dots, per-slot **Lock / Swap**, `↻ Reroll`, **High DR / Clean Masters / Deep Cuts / Era Lock**, persistent **Clean Masters artist exemptions**, and factor breakdowns |
| **Command Palette** | `Ctrl+K` / `⌘K` | Fuzzy launcher for panels, playback, EQ presets, DSP toggles, Auto-DJ steering, projectM controls, and Preferences |
| **True-Peak Meter & Master Bypass** | `Peak & Bypass` | 4× Catmull-Rom stereo dBTP meters, latchable ISP clip counter, limiter GR bar, headroom readout, and 1-click Master A/B Bypass |
| **Per-Device DSP Profiles** | `Device DSP` | Save & auto-switch EQ/AutoEQ/Crossfeed/Mono/Balance/De-Fizz/Convolver profiles per audio output device |
| **MilkDrop & projectM Studio** | `MilkDrop` | **Embedded WebGL2 MilkDrop 2 (Butterchurn)** inside a BSP tile *plus* a Winamp-style remote & searchable `.milk` browser for OmniDeck's native `libprojectM 4.x` host |

Learn more in **[MANUAL.md §6](MANUAL.md#6-smart-auto-dj--bundled-flagship-plugins)**, or build your own using **[API.md](API.md)**.

---

## Essential Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` / `[` / `]` | Play/Pause · Previous · Next |
| `Alt+1` – `Alt+5` | Switch Workspace (Classic / Studio / Library / Focus / Bandcamp) |
| `Ctrl+K` (`Cmd+K`) | Open Command Palette |
| `Ctrl+L` (`Cmd+L`) | Toggle Media Library |
| `Ctrl+Y` (`Cmd+Y`) | Toggle Detached Lyrics Window |
| `Shift+T` | Toggle Theater Mode (`F` fullscreen, `Esc` exit) |
| `Ctrl+P` (`Cmd+P`) | Open Preferences (Library, Theme, Audio, DSP, Visualizer, Plugins, Controls, Desktop & Updates) |
| `E` / `L` / `V` / `Alt+V` | Toggle EQ · Queue · Cycle Visualizer · projectM Settings |

Full shortcut & mouse-gesture table: **[MANUAL.md §9](MANUAL.md#9-complete-keyboard-shortcuts--mouse-gestures)**.

---

## Building & Testing

```bash
npm run check && npm test   # 22 JS syntax checks + 18 zero-dependency node:test tests
npm run dist:all            # build-all.sh: Linux AppImage+RPM, Win Setup+Portable, macOS x64/arm64 zip
npm run dist:linux          # dist/*.AppImage + dist/*.rpm
npm run dist:win            # dist/*-setup.exe + dist/*-portable.exe
npm run dist:mac            # dist/*.dmg + dist/*.zip
```

GitHub Actions (`.github/workflows/build-release.yml` / `main.yml`) tests on `ubuntu-latest`, builds all 3 OS matrices, uploads `.yml`/`.blockmap` updater metadata, and publishes GitHub Releases automatically on `v*` tag pushes.

---

## Standalone Browser Userscript

Don't need the desktop app? Install **`BCH_Player.js`** (`v1.9.0`) in Violentmonkey, Tampermonkey, or Greasemonkey for persistent Bandcamp playback directly in your browser (`Alt+P`, `Alt+[`, `Alt+]`, `Alt+M`, `Alt+S`, `Alt+R`).

---

## Privacy

Zero analytics, telemetry, or tracking. Network access is limited strictly to Bandcamp streaming (`bandcamp.com`, `*.bcbits.com`) and GitHub update checks (`api.github.com`, `github.com`, `raw.githubusercontent.com`)—plus MusicBrainz, Cover Art Archive, and iTunes **only** when you explicitly click **Auto-Tag via MusicBrainz** or **Find Art**. All indexing, analysis, DSP, Auto-DJ, transcoding, and tagging run 100% locally. → [Full Details](MANUAL.md#10-configuration-files-privacy--troubleshooting)

---

## Documentation Map

| File | Audience | Contents |
| --- | --- | --- |
| **[README.md](README.md)** | Everyone | Quick start, highlights, bundled plugins, and essential shortcuts |
| **[MANUAL.md](MANUAL.md)** | Everyday & power users | Full task-based guide: setup, workspaces, dual-deck DSP, Auto-DJ Cockpit, MilkDrop/projectM, Media Library & Smart Search, auto-updates, full shortcuts, config, privacy & troubleshooting |
| **[API.md](API.md)** | Plugin authors & contributors | Complete reference for `OmniDeckPanels`, `OmniDeckDSP`, `OmniDeckAutoDJ`, `OmniDeckAutoDjCore`, `deckBridge`, `db-manager.js`, `manifest.json` (`style`), examples, and plugin load/unload/hot-reload lifecycle |
