# OmniDeck Studio

> **A cross-platform desktop media studio, audiophile mastering DSP bench, local & web video player, and persistent Bandcamp listening environment.**

**OmniDeck Studio** *(formerly Bandcamp Persistent Hybrid Player / BCH Player)* keeps your music and video playing uninterrupted while you browse Bandcamp or the web—embedded inside a workspace tab or popped out on a second monitor—while doubling as a full local media library, real-time mastering EQ/DSP rack, Audio Lab, Smart Auto-DJ workstation, and extensible plugin host.

* **OmniDeck Studio (Desktop):** `v5.0.3` (Linux, Windows, macOS)
* **Bundled Browser Userscript:** `BCH_Player.js` `v1.9.0`
* **Documentation:** **[User Manual (`MANUAL.md`)](MANUAL.md)** · **[Developer & Plugin API (`API.md`)](API.md)** · **[Release Notes (`RELEASE_NOTES.md`)](RELEASE_NOTES.md)**

---

## Quick Start

### Option 1 — Download a Pre-Built Installer

Grab the latest release for your OS from [GitHub Releases](https://github.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/releases):

* **Linux:** `.AppImage` *(in-app delta auto-updates)* or `.rpm` *(Fedora / Nobara)*
* **Windows 10/11:** `...-setup.exe` *(NSIS, in-app delta auto-updates)* or `...-portable.exe`
* **macOS 12+:** `.dmg` or `.zip`

All **14 bundled plugins** ship inside `bundled-plugins/` and auto-seed on first launch—no extra downloads required.

### Option 2 — Run from Source

Requires a current LTS **Node.js** and **npm**:

```bash
git clone https://github.com/ArchKaine/BandCamp-Persistent-Hybrid-Player.git
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check && npm test && npm run test:smoke
npm start
```

Library indexing, tag & cover editing, ReplayGain writing, embedded lyrics, Winamp `.wsz` skins, `.odplugin`/`.zip` installs, and portable Profile Backup/Restore are **built in** (pure JS via `music-metadata`, `node-taglib-sharp`, and `adm-zip` — **no Python required**).

| Optional Tool | Unlocks |
| --- | --- |
| **`ffmpeg`** | Audio Lab (LUFS/True Peak/LRA/spectrograms), TT-DR, BPM/Camelot, Fake-FLAC detection, format transcoder, video A/V sync remux, A–B clip export, fast waveforms *(auto-discovered incl. WinGet/Homebrew)* |
| **`yt-dlp`** | YouTube & 1,000+ web video site playback and search *(one-click installer built into the Video Stage)* |
| **PipeWire CLI (`wpctl`/`pactl`)** | Linux event-driven hardware volume sync for Fletcher–Munson **Contour (`AUTO`)** |

See **[Installation & Dependencies](MANUAL.md#1-getting-started--installation)** in `MANUAL.md` for per-OS install commands, macOS unsigned `.zip` launch steps, and Linux `projectM 4.x` build scripts.

---

## Highlights

* **BSP Tiling Workspaces, Hybrid Web / BC Tab & Low-Spec Mode:** Switch between **Classic**, **Studio**, **Library**, **Focus**, **Video**, and the embedded **Web / BC** browser tab (`WebContentsView`) with **↗ Pop Out / ↙ Pop In**, corner-drag splits, **Pane Locking (`🔒`)**, Windowshade, **Theater Mode (`Shift+T`)**, and **Low-Performance / No-GPU Mode** (`--low-spec` or auto-detected). → [Manual](MANUAL.md#3-workspaces-bsp-tiling-window-modes--bandcamp-integration)
* **Local & Web Video Through the Full DSP Chain:** Play local videos (`.mp4`, `.mkv`, `.webm`, `.mov`, `.avi`, etc.) or YouTube/web URLs via `yt-dlp` with English/original audio preference, `ffmpeg` A/V sync remux + `DelayNode` offset, `.srt`/`.vtt` subtitles, **Pro On-Video OSD**, **SponsorBlock** auto-skip with undo pill, built-in **AdBlock**, unpacked **Chrome Extension Loader** (e.g. uBlock Origin Lite MV3), and **`ffmpeg` A–B Clip Export** (`A`, `B`, `✂ Clip`). → [Manual](MANUAL.md#4-playback-engine-queues-video-stage-waveform--lyrics)
* **Mastering 10-Band EQ, Context-Aware DSP & Pedalboard Rack:** **Tilt** / **Scale** macros with raw-curve ghost overlay, **Band Solo** (Alt-hold), **RMS Auto-Gain**, **Band-Aligned Live RTA**, PipeWire-synced **Contour**, **4× Oversampled Analog Glue**, drag-to-reorder **Pedalboard DSP Rack** (AutoEQ, **Sensory De-Fizz**, stereo **IR Convolver**), opt-in **Context-Aware Music vs. Video/Speech DSP** auto-profiles, and click-free **Master A/B Bypass**. → [Manual](MANUAL.md#5-mastering-10-band-eq-shaper-bar-pedalboard-dsp-rack--master-ab-bypass)
* **Unified Media Library v3 (SQLite WAL), Smart Auto-DJ & Audio Lab:** Local tracks + **`Streams`** bookmarks + **`Continue`** auto-resume positions (`omnideck.db` schema v3), responsive non-overlapping column grid with synced horizontal scrolling, **Smart Search** operators, TF-IDF + Camelot Auto-DJ, **Audio Lab**, Fake-FLAC scanner, **`ffmpeg` Transcoder**, **Regex Batch Tag Cleanup**, **MusicBrainz Auto-Tagging**, and **Auto-Organize**. → [Manual](MANUAL.md#7-media-library-audio-lab--library-tools)
* **OS Integration, `omnideck://` Control Protocol & Portable Backups:** Built-in cross-platform **App Launcher** registration (first-run prompt + Prefs UI, Start at Login, `omnideck://` URI control), **Unified Profile Backup & Restore (`.zip`)** with SQLite `VACUUM INTO` snapshots and rollback safety copy, Linux `inotify` EMFILE guard, hybrid auto-updates, MPRIS2 / SMTC / Now Playing, tray controls, and global shortcuts. → [Manual](MANUAL.md#8-system-integration-omnideck-protocol-backups--browser-userscript)

---

## Pre-Bundled Plugins (14)

Shipped in `bundled-plugins/` and automatically seeded into `<userData>/plugins/` on first launch (and auto-upgraded when a newer bundled version ships, while preserving same-version user edits and respecting uninstalls):

| Plugin | Version | Trigger / Panel | What It Adds |
| --- | --- | --- | --- |
| **Auto-DJ Cockpit** | `v1.1.0` | `Auto-DJ` | Energy Arc steering, BPM sparkline, Camelot flow dots, Lock/Swap, `↻ Reroll`, High DR / Clean Masters / Deep Cuts / Era Lock & artist exemptions |
| **Universal Omnibar** | `v1.1.0` | `Ctrl+K` / `⌘K` | Fuzzy search across Continue, Saved Streams, Queue, Local Library, Direct URLs, YouTube Search, Workspaces, Panels, EQ/DSP, Auto-DJ & Prefs |
| **True-Peak Meter & Master Bypass** | `v1.1.0` | `Peak & Bypass` | 4× Catmull-Rom stereo dBTP meters, latchable ISP clip counter, limiter GR bar, headroom readout, and 1-click Master A/B Bypass |
| **Per-Device DSP Profiles** | `v1.0.1` | `Device DSP` | Save & auto-switch EQ/AutoEQ/Crossfeed/Mono/Balance/De-Fizz/Convolver profiles per audio output device |
| **MilkDrop & projectM Studio** | `v1.2.0` | `MilkDrop` | Embedded WebGL2 MilkDrop 2 (Butterchurn) tile + Winamp-style remote & searchable `.milk` browser for native `libprojectM 4.x` |
| **Analog VU Meter** | `v1.2.0` | `VU Meter` | Dual-needle ballistics VU meter with peak hold and low-spec throttling |
| **Camelot Wheel** | `v1.1.0` | `Camelot` | Interactive harmonic-mixing wheel synced to the playing track and library |
| **Collection Stats** | `v1.1.0` | `Stats` | Offline listening and format/DR/bitrate collection charts |
| **Crate Digger** | `v1.1.0` | `Crate Digger` | Focused album/artist/tag browsing and quick-queue crate discovery |
| **Library Health Audit** | `v1.1.0` | `Health` | Hygiene scanner for missing genres, ReplayGain, and duplicate artists |
| **Playback Macros & Sleep Timer** | `v1.1.0` | `Macros` | One-click playback sequences, fade-outs, and sleep timers |
| **Rig Profile Switcher** | `v1.1.0` | `Rig Profiles` | Named rig presets spanning DSP, output device, and monitoring preferences |
| **Smart Crates** | `v1.1.0` | `Smart Crates` | Dynamic rule-based crates synced against your SQLite library |
| **Coyote V3 (App Relay)** | `v1.5.0` | `Coyote V3` | Local Wi-Fi WebSocket relay (`main/coyote-ws.js`, QR pairing) for DG-LAB Coyote V3 with Music Reactive DSP (Stereo/Bass-Split, Beat Focus, Sustain Relief, Boost/Limiter), Kegel Trainer, Relax, Tease & Edge, Milking Wave & Roulette |

Learn more in **[MANUAL.md §6](MANUAL.md#6-smart-auto-dj--bundled-plugins)**, or build your own using **[API.md](API.md)**.

---

## Essential Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` / `[` / `]` | Play/Pause · Previous · Next |
| `Alt+1` – `Alt+6` | Switch Workspace (Classic / Studio / Library / Focus / Video / Web) |
| `Ctrl+K` (`Cmd+K`) | Open Universal Omnibar (`command-palette` v1.1.0) |
| `Ctrl+L` (`Cmd+L`) | Toggle Media Library |
| `Ctrl+Y` (`Cmd+Y`) | Toggle Detached Lyrics Window |
| `Shift+T` | Toggle Theater Mode (`F` fullscreen, `Esc` exit) |
| `Ctrl+P` (`Cmd+P`) | Open Preferences (Library, Theme, Audio, DSP, Visualizer, Plugins, Controls, Desktop & Updates) |
| `E` / `L` / `V` / `Alt+V` | Toggle EQ · Queue · Cycle Visualizer · projectM Settings |

Full shortcut & mouse-gesture table: **[MANUAL.md §9](MANUAL.md#9-complete-keyboard-shortcuts--mouse-gestures)**.

---

## Building & Testing

```bash
npm run check               # node --check on core/main JS + ESLint v10 (no-undef / no-redeclare)
npm test                    # 41 zero-dependency node:test unit, security & invariant tests
npm run test:smoke          # Headless Electron boot smoke test (xvfb-run on Linux)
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

Zero analytics, telemetry, or tracking. Network access is limited to Bandcamp streaming (`bandcamp.com`, `*.bcbits.com`), GitHub update checks (`api.github.com`, `github.com`, `raw.githubusercontent.com`), **SponsorBlock** segment lookups when enabled (`sponsor.ajay.app`), user-requested web video playback (`yt-dlp`), and MusicBrainz / AcoustID / Cover Art Archive / iTunes / Deezer / TheAudioDB (plus Bandcamp release pages referenced in a file's `COMMENT` tag) **only** when you explicitly click **Auto-Tag via MusicBrainz** or **Find Art**, or when resolving missing cover art. All indexing, analysis, DSP, Auto-DJ, transcoding, clip export, backups, and tagging run 100% locally. → [Full Details](MANUAL.md#10-configuration-files-privacy--troubleshooting)

---

## Documentation Map

| File | Audience | Contents |
| --- | --- | --- |
| **[README.md](README.md)** | Everyone | Quick start, highlights, 14 bundled plugins, and essential shortcuts |
| **[README.txt](README.txt)** | Plain-text readers | Compact `v5.0.3` setup, launch, and troubleshooting guide |
| **[RELEASE_NOTES.md](RELEASE_NOTES.md)** | Upgraders | Release notes for `v5.0.3` (rolling up PRs #4–#20 plus `v5.0.2` hardening) |
| **[MANUAL.md](MANUAL.md)** | Everyday & power users | Complete guide: install, workspaces, Video Stage/AdBlock/SponsorBlock, dual-deck DSP & Context-Aware profiles, 13 plugins, Unified Library v3, `omnideck://`, backups, shortcuts & troubleshooting |
| **[API.md](API.md)** | Plugin authors & contributors | Reference for `OmniDeckPanels`, `OmniDeckDSP`, `OmniDeckContextDSP`, `OmniDeckClip`, `OmniDeckQueue`, `OmniDeckVideoUI`, `OmniDeckAutoDJ`, `deckBridge`, `main/` modules, SQLite schema v3, and plugin lifecycle |
| **[docs/index.html](docs/index.html)** | Web / GitHub Pages | Landing page showcasing OmniDeck Studio & `BCH_Player.js` |
