# OmniDeck Studio v5.0.3 — Complete User Manual

> **Everything you need to install, customize, master, and get the most out of OmniDeck Studio across Linux, Windows, and macOS.**

Looking for a quick overview? See **[README.md](README.md)**. Building plugins or integrating with OmniDeck's APIs? See **[API.md](API.md)**.

---

## Table of Contents

1. [Getting Started & Installation](#1-getting-started--installation)
2. [A Typical Day with OmniDeck Studio](#2-a-typical-day-with-omnideck-studio)
3. [Workspaces, BSP Tiling, Window Modes & Bandcamp Integration](#3-workspaces-bsp-tiling-window-modes--bandcamp-integration)
4. [Playback Engine: Queues, Video Stage, Dual-Deck Crossfade, Waveform & Lyrics](#4-playback-engine-queues-video-stage-waveform--lyrics)
5. [Mastering 10-Band EQ, Shaper Bar, Pedalboard DSP Rack & Master A/B Bypass](#5-mastering-10-band-eq-shaper-bar-pedalboard-dsp-rack--master-ab-bypass)
6. [Smart Auto-DJ & Bundled Plugins (14)](#6-smart-auto-dj--bundled-plugins)
7. [Unified Media Library v3, Audio Lab & Library Tools](#7-media-library-audio-lab--library-tools)
8. [System Integration, `omnideck://` Protocol, Backups & Browser Userscript](#8-system-integration-omnideck-protocol-backups--browser-userscript)
9. [Complete Keyboard Shortcuts & Mouse Gestures](#9-complete-keyboard-shortcuts--mouse-gestures)
10. [Configuration Files, Privacy & Troubleshooting](#10-configuration-files-privacy--troubleshooting)

---

## 1. Getting Started & Installation

### Pre-Built Installers (Recommended)

Download the latest build for your operating system from the [GitHub Releases](https://github.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/releases) page:

| Platform | Available Formats | In-App Auto-Updates |
| --- | --- | --- |
| **Linux** | `.AppImage` (portable, self-updating) and `.rpm` (Fedora / Nobara) | AppImage: **Yes** · RPM: Direct link |
| **Windows 10 / 11** | `...-setup.exe` (NSIS installer) and `...-portable.exe` | NSIS: **Yes** · Portable: Direct link |
| **macOS 12+** | `.dmg` and `.zip` | Direct link *(while unsigned)* |

All 5 flagship plugins (`auto-dj-cockpit`, `command-palette`, `true-peak-meter`, `device-dsp-profiles`, `milkdrop-studio`) are bundled directly inside the app and seeded automatically on first launch—no extra downloads required.

### Running or Building from Source

Requires a current LTS release of **Node.js** and **npm**.

```bash
git clone https://github.com/ArchKaine/BandCamp-Persistent-Hybrid-Player.git
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check && npm test
npm start
```

Platform-specific optional commands:

* **Linux launcher integration:** `npm run install-launcher`
* **Linux X11 fallback (instead of Wayland):** `npm run start:x11`
* **Linux projectM helper:** `npm run install-projectm`
* **Native controlled `libprojectM 4.x` host (Linux):** `bash ./build-projectm-host.sh`
* **Build native installers (output to `dist/`):**
  ```bash
  npm run dist:all     # build-all.sh: Linux AppImage+RPM, Win Setup+Portable, macOS x64/arm64 zip
  npm run dist:linux   # AppImage + RPM
  npm run dist:win     # NSIS (-setup.exe) + Portable (-portable.exe)
  npm run dist:mac     # DMG + ZIP
  ```
  `./build-all.sh` also accepts `--clean`, `--skip-checks`, `--linux`, `--win`, `--mac`, and `--mac-arch <both|x64|arm64>`.

### Optional Dependencies & Cross-Platform Auto-Discovery

OmniDeck Studio runs and plays music right out of the box, and automatically discovers these tools to unlock library indexing, tagging, analysis, transcoding, and hardware-synced DSP:

#### Built-In Tag & Archive Engine (Zero Setup Required)

OmniDeck Studio bundles a **pure-JavaScript** metadata and archive engine directly inside the app (`tag-engine.js` and `zip-utils.js`) — **no Python, `mutagen`, or native build tools are required** on Linux, Windows, or macOS:

* **`music-metadata`:** Fast streaming reader for library scanning, duration/bitrate, embedded cover art, embedded lyrics (`SYLT`, `USLT`, `TXXX`, `©lyr`, Vorbis/WMA), and ReplayGain tags.
* **`node-taglib-sharp`:** Pure TypeScript/JS TagLib# port for safely writing tags, embedded cover art, and ReplayGain across MP3, FLAC, Ogg, Opus, M4A/MP4, WAV, and AIFF.
* **`adm-zip`:** In-process archive handling for Winamp `.wsz` skins, Bandcamp `.zip` downloads, and `.odplugin` plugin installs with strict zip-slip path traversal protection.

#### `ffmpeg` (Audio Lab, DR / BPM / Key / Fake-FLAC Analysis, Transcoder, Fast Waveforms)

Auto-discovered on `PATH`, plus common platform locations:

* **macOS:** `/opt/homebrew/bin/ffmpeg`, `/usr/local/bin/ffmpeg`
* **Windows:** WinGet Links (`%LOCALAPPDATA%\Microsoft\WinGet\Links`), `C:\ffmpeg\bin`, `%ProgramFiles%\ffmpeg\bin`, Scoop (`~/scoop/shims`), and Chocolatey (`%ProgramData%\chocolatey\bin`)
* **Linux:** `/usr/local/bin/ffmpeg`, `/usr/bin/ffmpeg`

*(If `ffmpeg` is absent, waveforms automatically fall back to Chromium's `decodeAudioData()`.)*

#### Linux-Only: PipeWire CLI (`wpctl` & `pactl`)

Included by default on modern PipeWire desktops (Nobara, Fedora, KDE Plasma, Ubuntu, Arch). Powers event-driven hardware volume tracking for **Contour (`AUTO`)** with zero polling. Gracefully falls back to OmniDeck's internal volume slider on non-PipeWire systems.

#### macOS Notes

* **Running an unsigned Linux-built `.zip` release:** Drag **`OmniDeck Studio.app`** into `/Applications`, then clear the quarantine attribute and apply a local ad-hoc signature (required on Apple Silicon):
  ```bash
  xattr -cr "/Applications/OmniDeck Studio.app"
  codesign --force --deep --sign - "/Applications/OmniDeck Studio.app"
  ```
* Grant **Accessibility** permission under **System Settings → Privacy & Security** so global keyboard shortcuts work when OmniDeck is unfocused.
* Standard macOS menu bar roles (`Edit`: Undo, Redo, Cut, Copy, Paste, Select All) and Dock click restoration are built in.
* For external native projectM visualizations with system audio, configure a virtual loopback device (such as BlackHole) in **Audio MIDI Setup**—or simply use the built-in **MilkDrop** panel (no loopback required).

---

## 2. A Typical Day with OmniDeck Studio

* **Morning — Bandcamp Discovery Without Tab Chaos:** Launch OmniDeck Studio into **Studio (`Alt+2`)**, then hit **`Alt+5`** to flip into the embedded **Bandcamp** tab. Browse your Fan Feed, Collection, or Discover in full-width dark mode and start an album. Switch back to **Studio** (or double-click the title bar for **Windowshade** mode) while you answer emails—music keeps playing seamlessly and the Bandcamp view parks itself with zero background overhead. Want Bandcamp on a second monitor? Click **↗ Pop Out**, and hit **↙ Pop In** whenever you want it back inside the deck.
* **Midday — Hands-Free Focus with Smart Auto-DJ:** Open a fresh queue tab (`+`) for work so you don't overwrite your album queue. Pick two seed tracks from your **Media Library**, open the **Auto-DJ** Cockpit panel, choose **Ramp Up** or **Lock**, and let **Smart Auto-DJ** carry the afternoon—matching BPM, Camelot harmonic keys, and time-of-day vibe while keeping recent repeats out of rotation. If a harsh, brickwalled rip sneaks into the mix, **Sensory De-Fizz (`AUTO`)** tames the upper-end fatigue automatically while staying true-bypassed on clean masters (and your own AI/vocoder catalogs like *Dragon's Forge* can be whitelisted with **Exempt Artist** so Clean Masters never buries them). Pause a 90-minute DJ set for a meeting, and **Long-Track Auto-Bookmarks** resumes right where you left off.
* **Afternoon — Quick Library Housekeeping:** Hit **`Ctrl+K`** to jump to any panel or preference instantly. Drop a fresh album folder onto the deck. If cover art is missing, click **Find Art** on the album placeholder, grab a high-res cover from iTunes or Cover Art Archive, and save `cover.jpg` straight to the album folder. Strip `[FLAC]` or `(Remastered)` clutter with **Regex Batch Tag Cleanup**, run a local **DR / BPM / Fake-FLAC** scan in the background, and right-click the album to **Transcode to Opus 160k** for your phone or car.
* **Evening — Active Listening & Late-Night Mastering:** Back in **Studio**, watch the **Band-Aligned Live RTA** trace behind your 10-band EQ curve while sweeping **Tilt** or **Scale** with **RMS Auto-Gain** keeping every bypass check strictly level-matched—or click the **Peak & Bypass** panel's **Master A/B Bypass** button to compare your entire EQ + DSP chain against the raw dry signal. Click **GLUE** to dial in 4× oversampled **Tape**, **Tube**, or **Console** harmonic warmth on sterile digital masters, and leave **CONTOUR (`AUTO`)** active so twisting your keyboard volume knob down for late-night listening automatically blooms warm bass and air in real-time sync with KDE/PipeWire. Dock **Audio Lab** to inspect LUFS, True Peak, LRA, Crest Factor, and Spectrograms, or open **MilkDrop** for full WebGL2 visuals right inside a tile. Press **`Ctrl+Y`** to open the **Detached Lyrics Window** beside the deck—or hit **`Shift+T`** for **Theater Mode** and let the album play out full-screen and gapless.

---

## 3. Workspaces, BSP Tiling, Window Modes & Bandcamp Integration

### Built-In Workspace Presets

OmniDeck Studio uses a Blender-inspired Binary Space Partitioning (BSP) workspace system with built-in presets and unlimited custom tabs:

* **Classic (`Alt+1`):** The original stacked drawer layout.
* **Studio (`Alt+2`):** Now Playing pinned at the top, **10-Band EQ** and **Queue** paired underneath, full-width **Media Library** in the middle, and full-width **Analysis & Meters** locked at the bottom.
* **Library (`Alt+3`):** Media Library front and center with Queue and EQ paired below.
* **Focus (`Alt+4`):** Streamlined listening layout with Queue, EQ, and inline Lyrics.
* **Bandcamp (`Alt+5`):** A full-width embedded Bandcamp browser (`WebContentsView`) right inside OmniDeck Studio beneath Now Playing—sharing your persistent Bandcamp login session, `BCH_Player.js`, and smart dark mode facelift with a slim navigation bar (`←`, `→`, `↻`, `⌂`, URL bar, and **↗ Pop Out**).

### Workspace Ergonomics

* **Custom Tabs & Splitting:** Duplicate or add custom workspace tabs (`+ Tab`), drag resize gutters between tiles, and drag pane corners inward (or use header split/close buttons) to build any layout.
* **Pane Locking (`🔒` / `🔓`):** Lock any pane to protect its position, size, and adjacent resize borders. Automatic splits descend into unlocked branches so locked panes (such as the bottom Analyzer in Studio) are never shrunk or displaced.
* **Container-Responsive EQ & Queue:** Both panels use CSS container queries (`@container`) to adapt to their exact tile dimensions—progressively shedding secondary badges when narrow and scaling EQ slider height and curve visibility smoothly when compact.
* **Pop-Out / Pop-In Browser:** Click **↗ Pop Out** in the Bandcamp tab to move the page to a standalone window (ideal for a second monitor), or click **↙ Pop In** to snap it straight back into the embedded tab. Switching away from the Bandcamp tab hides the embedded view with zero background compositing overhead.
* **Dockable Panels:** Open any first-party or plugin panel (`Audio Lab`, `DSP Rack`, `Auto-DJ`, `Peak & Bypass`, `Device DSP`, `MilkDrop`, or custom plugins) directly from any pane's view dropdown or **`Ctrl+K`**.

### Window Modes & Theater Mode

* **Always-on-top pinning** from the title bar.
* **Compact Windowshade mode** (double-click the title bar) showing artwork, transport, title, live clock, edge-to-edge scrubber, mini VU meter, and volume.
* **Theater Mode (`Shift+T` or click `THEATER`):** A distraction-free full-window Now Playing view with an ambient blurred album-art backdrop, oversized cover art, a live mirrored visualizer strip, synced scrubber and transport controls (including Bandcamp remote mirror support), an optional live-synced Lyrics column, and Fullscreen support (`F` to toggle, `Esc` to exit).
* **Hide to system tray / menu bar** while playback continues uninterrupted. On macOS, clicking the Dock icon restores the active window cleanly.
* **Automatic window resizing** in Classic mode as drawers open or close.

### Persistent Bandcamp Playback

Bandcamp wasn't built to keep playing while you browse—OmniDeck Studio fixes that:

* Single persistent Bandcamp stream across album, track, Discover, Collection, Fan Feed, and player pages.
* Automatic track detection and intelligent preloading of upcoming tracks.
* Automatic refresh of expired Bandcamp streaming URLs.
* Preserves Bandcamp play statistics by firing the normal play beacon after 12 seconds of playback.
* Shared queue, shuffle, repeat, saved mixes, and live playback clock (`currentTime` + `duration`) synchronized across browser tabs and the desktop app.

---

## 4. Playback Engine: Queues, Video Stage, Waveform & Lyrics

### Multi-Tab Queues, Follow Mode, A–B Loop & Bookmarks

* **Multi-Tab Queues:** Click **`+`** in the queue tab strip to create independent queues (e.g., keeping an album queue separate from a work mix). Double-click any tab title to rename it inline, and switch tabs freely without interrupting active playback. All tabs persist across restarts.
* **Queue Follow (`◎ Follow`):** Automatically keeps the currently playing track centered and visible as playback advances.
* **A–B Looping (`A–B`):** Click **`A–B`** in the metadata bar to mark Loop Point A, click again to mark Point B and loop the highlighted section on the waveform scrubber, and click a third time (or right-click) to clear.
* **Long-Track Auto-Bookmarks & Unified Resume:** Videos and long tracks automatically save your timestamp into SQLite (`media_progress`) and appear under the Media Library **`Continue`** view so you can resume anytime.

### Video Stage, Web Video (`yt-dlp`), SponsorBlock, AdBlock & A–B Clip Export

* **Local & Web Video Through the Full DSP Chain:** Drag & drop local video files (`.mp4`, `.mkv`, `.webm`, `.mov`, `.avi`, etc.) onto the UI or paste YouTube / 1,000+ supported web URLs into the **Video Stage** bar (or search YouTube right from the Video Stage or **`Ctrl+K` Omnibar**). Audio routes through the full 10-band EQ, DSP Rack, Limiter, and Analog Glue.
* **A/V Sync & Audio Track Selection:** Web videos prefer English/original audio tracks when multiple tracks exist, use `ffmpeg` `-avoid_negative_ts make_zero` remuxing when needed, and provide a live **`Sync ms`** `DelayNode` offset in the Pro On-Video OSD (`0–500 ms`, audio-only tracks stay at `0 ms`).
* **Pro On-Video OSD, Subtitles & Theater Takeover:** Auto-hiding OSD with play/pause, volume, speed, **`Sync`**, **`SB`** (SponsorBlock), **`CC`** (`.srt`/`.vtt` subtitles), **PiP**, **Fullscreen**, and **Theater Mode (`Shift+T`)**. MilkDrop/Butterchurn automatically pauses during video playback to save CPU/GPU.
* **SponsorBlock, Built-In AdBlock & Chrome Extensions:** Automatically skips sponsor/intro/outro/self-promo segments on YouTube with timeline markers and an **Undo** pill. Built-in **AdBlock** blocks ad/tracker requests inside the Hybrid Web / BC browser without touching Bandcamp, media CDNs, or SponsorBlock. Load unpacked MV3 Chrome extensions (e.g. **uBlock Origin Lite**) under **Preferences → Desktop & Updates**.
* **Bookmarking (`☆ Save`) & `ffmpeg` A–B Clip Export (`A` / `B` / `✂ Clip`):** Bookmark any web video or Bandcamp release into the Unified Library **`Streams`** view. For local audio or video files, click **`A`** (In point) and **`B`** (Out point) in the Video Stage (right-click either to clear), then click **`✂ Clip`** to export via `ffmpeg` (`WAV`, `FLAC`, `MP3`, `MP4` stream copy/re-encode, or `MKV`).

### True Dual-Deck Equal-Power Crossfade, BPM Sync & ReplayGain

* **Dual-Deck A/B Web Audio Engine:** Uses two parallel `<audio>` decks (`deckA` and `deckB`) routed through independent ReplayGain stages and 64-point constant-power cosine/sine crossfade curves.
* **Album-Aware Gapless Playback:** Automatically bypasses crossfade between consecutive tracks of the same album, promoting the prebuffered standby deck instantaneously with zero silence gap.
* **Waveform-Aware Dead-Air Outro Trimming:** Detects trailing silence (`>= 2.5 s`) from the cached waveform and triggers the crossfade right where the audio actually tails off (up to 25 s trimmed).
* **BPM-Synced Crossfade (`BPM`):** When enabled, gently nudges incoming close, half-time, or double-time tempos (within ±6%) to beat-match across the transition before easing back to normal speed, and automatically shortens fades (≤1.5 s) on harsh BPM clashes.
* **ReplayGain:** Supports Track and Album ReplayGain playback modes with configurable preamp, untagged preamp, and peak clip prevention.
* **Accurate Time & Duration Display:** Library/Auto-DJ tracks automatically inherit exact duration and audio metadata from SQLite on queue; the deck clock listens to both `loadedmetadata` and `durationchange` (including after gapless/crossfade swaps) and stays synced with Bandcamp browser mirror playback.
* **Output Device Selection:** Pick any audio output device from **Deck Preferences (`Ctrl+P` → Audio & Sync)** or automate switching via the **Per-Device DSP Profiles** plugin.

### Smart Waveform Scrubber

Local audio automatically generates a 140-bar waveform for click/drag seeking:

* Generated via `ffmpeg` when available, with automatic fallback to Chromium's `decodeAudioData()`.
* Cached in SQLite (`omnideck.db`, up to **15,000** tracks) for instant recall.
* Displays visual overlays for **trailing dead-air shading**, **crossfade trigger line**, **A–B loop brackets**, and **long-track resume bookmarks**.

### Detached Lyrics Window (`Ctrl+Y`) & Embedded Lyrics

Press `Ctrl+Y` (`Cmd+Y` on macOS) or click **LYRICS** to open the **Detached Lyrics Window** (`OmniDeck — Lyrics`)—a separate native OS window with a **📌 Pin** (always-on-top) toggle. *(In Classic mode and Focus preset, Lyrics displays inline; Theater Mode includes an optional full-height Lyrics column.)*

Detects sibling `.lrc` sidecar files automatically and reads embedded lyrics via the built-in tag engine (`music-metadata`) across:

* **ID3v2 (`MP3`, `AIFF`, `WAV`):** Native synced **`SYLT`** frames (millisecond timestamps), **`USLT`**, and custom **`TXXX`** lyric frames (`TXXX:LYRICS`, `TXXX:UNSYNCEDLYRICS`, `TXXX:SYNCEDLYRICS`).
* **Vorbis & APEv2 (`FLAC`, `Ogg`, `Opus`, `WavPack`, `APE`):** Case-insensitive `LYRICS`, `UNSYNCEDLYRICS`, `SYNCEDLYRICS`, and language-suffixed keys (`LYRICS-ENG`, `UNSYNCEDLYRICS:ENG`).
* **MP4 / M4A / ALAC:** `©lyr` and freeform `----:com.apple.iTunes:*` lyric atoms.
* **WMA (ASF):** `WM/Lyrics` and `WM/Lyrics_Synchronised`.

Synchronized lyrics highlight and auto-scroll in real time, and clicking any line—even inside the detached OS window—immediately seeks playback.

### Opt-In Missing Album Art Lookup (`Find Art`)

When a local track is missing embedded or folder art, a subtle **Find Art** button appears on the placeholder (or right-click the album art box on any track to replace existing art):

* **Multi-Source Lookup & Waterfall:** Searches **iTunes** (600×600+), **Deezer** (1000×1000), **MusicBrainz / Cover Art Archive** (HEAD-verified), and **TheAudioDB** in parallel, showing a per-engine hit breakdown and source badge on every candidate. Automatic missing-art lookups also check persisted **MusicBrainz IDs** (`musicBrainzReleaseId` / `musicBrainzReleaseGroupId`) and **Bandcamp `COMMENT` URLs** (`main/bandcamp-art.js`, upgraded to `_10.jpg`) before falling back to fuzzy search, with `image/*` content-type/size validation and a 20-minute miss-cache TTL.
* **Smart Query Normalization:** Strips tag noise (`[FLAC]`, `(Remastered)`, `(Disc 1)`) and folds Unicode ligatures/diacritics (`Æ` → `AE`, `ö` → `o`, `ø` → `o`).
* **Local Picker & Persistence:** Click any cover or **Choose File…** to save `cover.jpg` (`.png`/`.webp`) straight into the album folder, update the deck immediately, and rescan the library.

### Supported Local Formats, Playlists & Winamp Skins

* **Audio formats:** `.mp3`, `.flac`, `.ogg`, `.oga`, `.opus`, `.wav`, `.m4a`, `.aac`, `.webm`.
* **Adding music:** Drag and drop files/folders onto the deck, use **`+ Add ▾`** in the queue toolbar, or import/export **M3U / M3U8** playlists.
* **Winamp skins (`.wsz`):** Drag and drop any `.wsz` skin onto the deck (or manage in **Preferences → Appearance & Theme**) to import `pledit.txt` palette colors into CSS and apply the 24-color `viscolor.txt` gradient to the Spectrum, Mirror, and Oscilloscope visualizers.
* **Winamp EQ presets (`.eqf`) & EQ Packs (`.json`):** Import `.eqf` presets and export/import full custom EQ preset packs.

---

## 5. Mastering 10-Band EQ, Shaper Bar, Pedalboard DSP Rack & Master A/B Bypass

### Live Web Audio Signal Chain

```text
Dual-Deck A/B Sources (deckA ∥ deckB)
  → Per-Deck ReplayGain (+ Live Loudness Ride)
  → Per-Deck Equal-Power Crossfade Gain (cos / sin)
  → Pre-DSP Sum
      ├─[DRY]─→ Dry Bypass Gain ────────────────────────────────────────────────┐
      └─[WET]─→ Preamp (+ RMS Auto-Gain Trim)                                   │
                → 10-Band EQ (Tilt / Scale)                                     │
                → Band Solo Audition (24 dB/oct Dual-Bandpass on Alt-Hold)      │
                → Pedalboard DSP Rack (AutoEQ ⇄ De-Fizz ⇄ Convolver ⇄ Plugins)  │
                → Crossfeed / Mono / Balance                                    │
                → Fletcher–Munson Contour Shelves (95 Hz + 9.5 kHz)             │
                → 4× Oversampled Analog Glue (Tape / Tube / Console)            │
                → Soft Peak Limiter → Wet Bypass Gain ──────────────────────────┴→ Post-DSP Sum
  → Pre-Fader Analysers (Live EQ RTA, Spectrum, Studio Meters, True-Peak, MilkDrop)
  → Master Gain → Audio Output
```

### True Master A/B Bypass

Click **Master A/B Bypass** (from the **Peak & Bypass** panel or **`Ctrl+K`**) for a click-free **`15 ms` smooth ramp** between the full wet EQ + DSP chain and the raw, ReplayGain-matched dry signal. When bypassed, a persistent amber **`DSP BYPASSED`** badge illuminates in the title bar—click it anytime to re-engage DSP.

### Mastering Shaper Bar & Live RTA

* **TILT & SCALE Macros:**
  * **Tilt:** Sweeps a linear tonal balance slope across all 10 bands to warm bright masters or open dark recordings without modifying your preset.
  * **Scale (`0–200%`):** Proportionally scales the active EQ curve's intensity.
  * **Raw-Curve Ghost Overlay:** Displays the unmodified preset as a dashed reference line whenever Tilt or Scale is active. Double-click either slider to reset to neutral (`0` / `100%`).
* **Band Solo Audition:** Hold `Alt` on an EQ band to audition that frequency slice through a 24 dB/oct dual-bandpass filter.
* **Loudness-Matched RMS Auto-Gain (`AUTO GAIN`):** Evaluates combined biquad magnitude response across the perceptual midband (`80 Hz–8 kHz`) and applies inverse preamp compensation with a live readout (e.g., `AUTO GAIN (-2.1dB)`), keeping EQ A/B checks strictly level-matched.
* **Band-Aligned Live RTA (`RTA`):** Smooth translucent spectrum and peak-hold trace behind `#eq-curve`, piecewise log-mapped to the exact horizontal center of each fader column (linear bin interpolation in sub-bass). Tapped pre-`masterGain` so it stays readable at low volume, and suspends its animation loop when paused or collapsed.

### PipeWire-Synced Fletcher–Munson Contour (`CONTOUR`)

Compensates for equal-loudness sensitivity loss at low listening levels (ISO 226) without altering presets or fighting Auto-Gain:

* **`OFF`:** Flat.
* **`AUTO`:** Dynamically blooms a `95 Hz` low-shelf (up to `+8.5 dB`) and `9.5 kHz` high-shelf (up to `+3.5 dB`) as listening volume drops, flattening near reference level (`≥75%` system volume). Shows live boost on the pill (`CONTOUR AUTO (+3.8dB)`) and KDE + App volume percentages on hover.
* **`MILD`:** Fixed late-night curve (`+3.5 dB` bass / `+1.5 dB` air).
* **`DEEP`:** Fixed whisper-level curve (`+6.5 dB` bass / `+2.8 dB` air).

On Linux, Contour subscribes to `pactl subscribe` and reads `wpctl get-volume @DEFAULT_AUDIO_SINK@` (zero polling, `45 ms` debounce, cubic `60 * log10` scaling), so you can leave OmniDeck parked at 100% unity gain and adjust room volume from your keyboard knob or KDE mixer. Routed *ahead* of the soft peak limiter to prevent output hard-clipping. Falls back to OmniDeck's internal volume slider on non-PipeWire systems.

### 4× Oversampled Analog Glue (`GLUE`)

Parallel mastering saturation stage positioned between Contour and the Soft Peak Limiter (`0–100%` blend, double-click resets to `25%`):

* **`TAPE`:** Symmetric `tanh` odd harmonics (3rd, 5th) with a `-2.2 dB` wet silk shelf—tightens kick/bass pocket and rounds sharp transients.
* **`TUBE`:** Asymmetric biased `tanh` warm even (2nd-order) harmonic richness and depth on vocals, acoustics, and bass.
* **`CONSOLE`:** Mild asymmetric `atan` transformer sheen with a `+0.6 dB` air lift for always-on listening.

Uses Chromium `oversample = '4x'` over cached 8,192-sample `±4.0` headroom LUTs, slope-normalized unity gain (`y(0) = 0`, `y'(0) = 1`) with inverse-drive + RMS makeup compensation, and an `8 Hz` (`Q = 0.5`) wet-path DC blocker. When `OFF`, dry locks to `1.0` and wet paths drop to `0.0`.

### Pedalboard DSP Rack, Sensory De-Fizz & Auto-EQ

* **Pedalboard DSP Rack (`DSP Rack` view):** Drag-and-drop (or `▲`/`▼`) to reorder built-in modules and custom plugin DSP inserts in real time.
* **Impulse Response Convolver:** Load `.wav` / `.flac` / `.aiff` headphone or room correction IRs with live Dry/Wet mix and instant bypass.
* **Parametric AutoEQ:** Import EqualizerAPO / AutoEQ headphone correction `.txt` profiles from **Preferences → DSP & Convolver**.
* **Sensory De-Fizz (`OFF` / `AUTO` / `ON`):** 4-stage filter chain (`3.4 kHz` & `7.8 kHz` peaking cuts, `10.5 kHz` high-shelf, `14.5 kHz` 2-pole low-pass) taming sibilance, metallic vocoder shimmer, and upper-frequency fatigue. In **`AUTO`**, engages on tracks flagged with a ≤16.5 kHz spectral cutoff (`shelf-16k`) and stays true-bypassed on full-bandwidth masters.
* **Headphone Crossfeed**, **Mono sum**, **Stereo Balance**, and **Soft Peak Limiter**.
* **Presets & Auto-EQ:** Built-in presets, unlimited custom presets, per-album EQ pinning, Genre Auto-EQ, Winamp `.eqf` import, and EQ Pack (`.json`) export/import.
* **Context-Aware Music vs. Video/Speech DSP *(opt-in)*:** Enable under **Preferences → DSP & Convolver** (`contextDspAutoSwitch`, off by default) to automatically snapshot your Music DSP state (`preset`, `preamp`, `bands`, `enabled`, `crossfeed`, `glueMode`) when switching to video/speech—applying your chosen Video/Speech preset (defaults to **`Podcast / Speech`**), bypassing headphone crossfeed, and disabling Tape/Tube Glue—and restore Music settings cleanly afterward without overwriting persisted Music presets on disk. Genre Auto-EQ is paused during active video context. Shows a live **`MUSIC`** / **`VIDEO`** badge in Preferences.

---

## 6. Smart Auto-DJ & Bundled Plugins

### Smart Auto-DJ Engine

Configure defaults under **Preferences (`Ctrl+P`) → Audio & Sync**:

* **Modes:** Smart (TF-IDF + learned 1-hop Genre Graph), Genre: Any, Genre: All (Strict Multi-Genre), Discovery (low-play tracks), and Random.
* **Tempo & Harmonic Continuity:** Scores BPM compatibility (including half-time/double-time matches) and Camelot Wheel harmonic compatibility.
* **Anti-Drift & Anti-Stuck Controls:** Seed Anchor (stays rooted to tracks *you* queued), Genre Diversity, Genre Graph Neighbors, and Variety / Exploration.
* **Repeat Cooldown:** Prevents replaying the same track—or alternate remasters/live versions via normalized `artist::title` matching—within a configurable window (default 24 hours), followed by gentle recency decay.
* **Continuity & Learning:** Adaptive Era Continuity, ReplayGain Loudness Continuity, Real-Time Session Learning (downweights skipped Auto-DJ picks), and 24-hour Time-of-Day Vibe Nudging.

### The 14 Pre-Bundled Plugins

OmniDeck ships 13 modular plugins inside `bundled-plugins/` and seeds them once into `<userData>/plugins/` on startup (same-version user edits are preserved, newer bundled semver versions auto-upgrade, and uninstalled plugins are never resurrected). Manage them in **Preferences → Plugins**.

1. **Auto-DJ Cockpit (`v1.1.0`, `Auto-DJ` panel):** Live **Energy Arc** steering pills, inline **BPM sparkline** & **Camelot flow dots**, per-slot **Lock (`🔒`) & Swap (`⇄`)**, **`↻ Reroll`**, `High DR` / `Clean Masters` / `Deep Cuts` / `Era Lock`, persistent **Clean Masters Artist Exemptions**, feedback buttons, and **"Why These Picks?"** breakdown.
2. **Universal Omnibar (`v1.1.0`, `command-palette`, `Ctrl+K` / `⌘K`):** Fuzzy launcher searching **Continue**, **Saved Streams**, **Queue**, **Local Library**, **Direct URLs**, **YouTube Search**, **Workspaces**, **Panels**, EQ presets, DSP toggles, Auto-DJ steering, projectM controls, and every Preferences tab.
3. **True-Peak Meter & Master Bypass (`v1.1.0`, `Peak & Bypass` panel):** Stereo **4× Catmull-Rom oversampled True-Peak (dBTP)** meters, peak hold, latchable ISP clip counter, limiter GR bar, headroom readout, and click-free **Master A/B Bypass**.
4. **Per-Device DSP Profiles (`v1.0.1`, `Device DSP` panel):** Save and auto-switch EQ, AutoEQ, Crossfeed, Mono, Balance, De-Fizz, Convolver, and Master Bypass profiles per audio output device.
5. **MilkDrop & projectM Studio (`v1.2.0`, `MilkDrop` panel):** Embedded **WebGL2 MilkDrop 2 (Butterchurn)** tile (zero setup, auto-pauses during video) *plus* a Winamp-style remote & searchable `.milk` browser for native `libprojectM 4.x` (`build-projectm-host.sh` / `install-projectm.sh` on Linux).
6. **Coyote V3 (App Relay) (`v1.5.0`, `Coyote V3` panel):** Local LAN WebSocket relay (`main/coyote-ws.js`, TCP port `9999`) for the DG-LAB Coyote V3 via QR pairing in the DG-LAB mobile app—featuring real-time Music Reactive DSP, Kegel Trainer (NMES), Relax/Down-Train, Tease & Edge, Milking Wave, and Surprise/Roulette modes.
6. **Analog VU Meter (`v1.2.0`, `VU Meter` panel):** Dual-needle ballistics VU meter with peak hold and low-spec frame throttling.
7. **Camelot Wheel (`v1.1.0`, `Camelot` panel):** Interactive harmonic-mixing wheel synced to the active track and library.
8. **Collection Stats (`v1.1.0`, `Stats` panel):** Offline listening, format, bitrate, and Dynamic Range breakdown charts.
9. **Crate Digger (`v1.1.0`, `Crate Digger` panel):** Album/artist/tag crate exploration and quick queueing.
10. **Library Health Audit (`v1.1.0`, `Health` panel):** Hygiene scanner flagging missing genres, missing ReplayGain, and duplicate artists.
11. **Playback Macros & Sleep Timer (`v1.1.0`, `Macros` panel):** One-click playback macros, fade-outs, and sleep timers.
12. **Rig Profile Switcher (`v1.1.0`, `Rig Profiles` panel):** Named rig presets spanning DSP, output device, and monitoring preferences.
13. **Smart Crates (`v1.1.0`, `Smart Crates` panel):** Dynamic rule-based crates synced against SQLite.

### Installing & Writing Custom Plugins

* Drop plugin folders into `<userData>/plugins/` or install `.odplugin` / `.zip` archives via **Preferences → Plugins** (click **↻ Reload Plugins** to hot-reload without restarting).
* Full plugin authoring guide, `manifest.json` spec, load/unload lifecycle, and code examples: **[API.md](API.md)**.

---


### Coyote V3 (App Relay) — Setup, Calibration & Modes

The **Coyote V3** plugin (`bundled-plugins/coyote-v3-ble`, `v1.5.0`) bypasses OS/Electron Bluetooth limitations by running a local RFC 6455 WebSocket server (`main/coyote-ws.js`) speaking the **DG-LAB Socket Control V3** protocol on your local Wi-Fi network (default TCP port `9999`, zero cloud relay).

#### Pairing via QR Code
1. Connect your **Coyote V3** to the official **DG-LAB** app on your phone (on the same Wi-Fi network as your computer).
2. Open the **Coyote V3** panel in OmniDeck Studio, confirm your LAN IPv4 address in the dropdown, and click **Start Relay**. *(Virtual interfaces like `virbr0`/`docker` are deprioritized automatically; if your phone times out, allow TCP `9999` in your local firewall.)*
3. In the DG-LAB mobile app, open **Socket Control** and scan the QR code shown in OmniDeck.
4. Once the badge switches to **BOUND**, OmniDeck displays your phone's active channel limits (`App maxA/maxB`). Output remains **Disarmed** until you click **Disarmed → ARMED (Live)**.

#### Calibration & Safety Layers
* **Per-Channel Floor, Cap & Test Pulses:** While **Disarmed**, adjust **Floor** (minimum sensation threshold) and **Cap** (soft maximum) on Channel A and Channel B, then tap **Test A** / **Test B** to fire a safe 0.6 s calibration pulse until both channels feel balanced.
* **Triple-Layer Safety:** Every output frame is clamped to your local **Soft Cap**, your **Limiter Ceiling**, and the DG-LAB app's real-time hardware max. Clicking **STOP / Clear**, disarming, switching modes, closing the panel, or pausing/ending audio (in Music mode) immediately sends `clear-1`/`clear-2` and zeroes strength on both channels.
* **Saved Profiles:** Your current settings auto-save to `localStorage`. Enter a name in the inline profile box and click **Save** to store reusable presets (ships with *Chill / Smooth*, *Bass Punch*, *Kegel Endurance*, and *Plug Milking*).

#### Operating Modes
* **Music Reactive (25 ms sampling → 100 ms pulse frames):**
  * **Routing & Cutoff:** Choose **Stereo (`L → A`, `R → B`)** or **Freq Split (`Bass → A`, `Mids/Highs → B`)** with an adjustable **Bass Cutoff (`60–350 Hz`)** to isolate kick drums from vocals and guitars.
  * **Anti-Buzz Controls:** **Beat Focus (`0–100%`)** extracts rhythmic transients above the rolling 750 ms average so dense/compressed mixes stay punchy instead of buzzing flat; **Breathe / Sustain Relief (`Off` / `Gentle` / `Deep`)** gently ducks and pulses channels pinned high for >0.9 s; **Release (`40–400 ms`)** tunes decay speed; **Feel** selects pulse-period range (*Smooth Buzz*, *Balanced*, *Deep Thump*, *Full Sweep*); **Curve** shapes dynamics (*Gentle*, *Linear*, *Punchy*).
  * **Boost, Gate & Limiter:** Up to **4.0× Boost** for quiet passages, **Noise Gate (`0–25%`)** for true-zero silence, and a **Soft-Knee + Slew-Rate Limiter** with a live `LIM` indicator.
* **Standalone & Hybrid Modes** *(run even while audio is paused; route to `Ch A Only`, `Ch B Only`, `Both Sync`, or `Both 180° Alt`)*:
  * **Kegel Trainer (NMES):** 4-phase contraction envelope (*Ramp Up → Squeeze → Release → Rest*) locked to the 35–50 Hz muscle-recruitment band with *Endurance (5s/10s · 10)*, *Strength (8s/12s · 10)*, *Quick Flicks (2s/4s · 15)*, and *Pyramid (2→8→2s · 7)* programs plus automatic stop on completion.
  * **Relax / Down-Train:** Slow 4–6.5 Hz massage swells with adjustable **Pace** for warm-up or post-session cool-down.
  * **Tease & Edge:** Slow climbs, peak hovers, occasional fake-out half-ramps, and abrupt drops into randomized denied pauses.
  * **Milking Wave:** Rhythmic frequency-sweeping wave (`85 → 16`) with optional **180° A↔B alternation** and an optional **Music Bass Sync** toggle.
  * **Surprise / Roulette:** Holds silent suspense and fires brief, punchy bursts at randomized intervals up to **Max Wait (`10–90 s`)**.

## 7. Media Library, Audio Lab & Library Tools

Open the library with **LIBRARY**, **Studio (`Alt+2`)**, **Library (`Alt+3`)**, or **`Ctrl+L`** (`Cmd+L` on macOS).

### Automatic Library Management & Hardware-Adaptive Engine

* Watch one or more root music folders with incremental `mtime`/size indexing and live `fs.watch` monitoring. Click **`+ Add Folder`** or **`↻ Rescan`** right in the Library toolbar, **drag & drop** folders, audio files, or `.library-ms` files onto the Media Library panel, or use one-click **Import Windows Music Library** on Windows.
* Supports **Windows OneDrive Files On-Demand**, NTFS junctions, reparse points (`UV_DIRENT_UNKNOWN`), and UTF-16LE `Music.library-ms` manifests (including OneDrive Music & UNC shares).
* Indexes `.mp3`, `.flac`, `.ogg`, `.oga`, `.opus`, `.wav`, `.m4a`, `.aac`, `.webm`, `.mp4`, `.m4b`, `.aiff`, `.aif`, `.alac`, `.wma`, `.wv`, and `.ape`. If a watched folder is empty or unreadable, the Library view displays inline scan diagnostics directly in the empty state.
* Backed by **`omnideck.db`** (`node:sqlite`, WAL mode, **schema v3**, diff-only track writes). Stores local tracks alongside **`saved_streams`** bookmarks and **`media_progress`** resume positions. Legacy `library-index.json` and `waveform-cache.json` from v4.x are automatically backed up into `json-backup-pre-sqlite-*` and imported on first run.
* **Hardware-Adaptive Performance Profile (`Ctrl+P` → Library):** `Auto`, `Power Saver`, `Balanced`, or `High Performance` scales parallel `ffmpeg` workers and unlimited progressive tracklist rendering to your CPU cores and RAM.

### Library Browser, Unified Views & Smart Search Operators

Three-pane responsive layout (**Artists**, **Albums**, **Tracks**) with desktop multi-select (`Click`, `Ctrl+Click`, `Shift+Click`), minimum column widths with synced horizontal scrolling (preventing Title/Artist overlap at compact window sizes), and dedicated column grids for **`Streams`** (bookmarked web videos & Bandcamp releases), **`Continue`** (auto-saved resume positions), **`Playlists`**, and **`Duplicates`**. Click **☷ View** to choose row density (`Compact`, `Normal`, `Comfortable`) and toggle columns: Artist, Genre, Year, Bitrate, Duration, Format, Plays, ReplayGain dB, **DR**, **BPM**, **Key**, and **Spec**.

Diacritic-insensitive **Smart Search** supports:

| Operator | Example | Matches |
| --- | --- | --- |
| `unplayed` / `played` | `unplayed` | Play count `0` vs `>= 1` |
| `lossless` | `lossless` | FLAC, WAV, ALAC, AIFF, APE, WV |
| `year:` | `year:1995-2005` | Release year or inclusive range |
| `format:` | `format:flac` | File codec/format |
| `dur:` | `dur:>10m` | Track duration threshold |
| `plays:` | `plays:>5` | Play count threshold |
| `rg:missing` | `rg:missing` | Tracks lacking ReplayGain tags |
| `genre:missing` | `genre:missing` | Tracks lacking a genre tag |
| `spec:` | `spec:fake`, `spec:clean`, `spec:missing` | Spectral / 16 kHz shelf audit status |
| `artist:` / `album:` / `title:` | `artist:tool` | Field-specific filter |
| `-exclude` | `-live` | Excludes matching terms |

### Audio Lab & Local Audio Analysis Suite

Powered locally by `ffmpeg` with zero cloud uploads:

* **Audio Lab Panel:** Single-pass `ffmpeg` (`ebur128` + `astats`) scan for **Integrated LUFS**, **True Peak (dBTP)**, **Loudness Range (LRA)**, **Crest Factor**, **RMS**, **DC Offset**, **Noise Floor**, and inline **Spectrograms**, cached directly in SQLite.
* **Studio Meters (Analysis Mode):** Real-time RTA with configurable smoothing and Peak Hold trace, Lissajous **Vectorscope**, and **Phase Correlation** meter.
* **Dynamic Range (TT-DR) & Clipping Detection:** Color-coded DR scores and clipped run flags.
* **BPM & Musical Key (Camelot):** Estimates tempo and harmonic key for Smart Auto-DJ and BPM-synced crossfades.
* **Spectral Inspector & Headless Fake-FLAC Scanner:** Right-click any track for a full spectrogram PNG, or batch-scan lossless files (`FLAC`, `WAV`, `ALAC`, `AIFF`, `APE`, `WV`) for 16 kHz / 19 kHz frequency cutoffs (`OK`, `~19k`, `16k!`).
* **Scheduling (`Ctrl+P` → Library):** Lazy on-play analysis, optional throttled startup background scan, right-click **`⚡ Analyze All (DR + BPM/Key + Spec)`**, or **Analyze All Missing Now** with parallel workers and instant cancellation.

### Offline Listening & Library Stats (`📊 Stats`)

100% local analytics powered by `omnideck.db`: totals (tracks, artists, albums, runtime, plays, heard %), Top Artists, Formats/Codecs bars, Top Genres, clickable Most-Played Tracks, and Recently Played history.

### Right-Click `ffmpeg` Format Transcoder

Right-click any Artist, Album, or selection → **🔄 Transcode Format (ffmpeg)...**:

* Presets for **Opus** (160k / 128k VBR), **MP3** (LAME V0 / 320k CBR), **AAC** (256k M4A), and **FLAC** (Lossless).
* Preserves metadata tags and embedded cover art (MP3, M4A, FLAC), optional `Artist / Album` subfolder mirroring, live progress bar, and instant cancel.

### Tag Editing, Regex Batch Cleanup, MusicBrainz & Auto-Organize

* **Standard & Batch Tag Editor (Built-In Tag Engine — `music-metadata` + `node-taglib-sharp`):** Edit Artist, Album, Album Artist, Title, Genre, Track/Disc numbers, Year, and embedded cover art across single tracks, albums, artists, or multi-selections (`MP3`, `FLAC`, `Ogg`, `Opus`, `M4A`, `WAV`, `AIFF`) with no external tools.
* **Regex Batch Tag Cleanup (`✨ Regex Tag Cleanup...`):** Live before/after diff preview before writing a single byte. One-click presets: **Strip `[FLAC]` / `(24-bit)`**, **Strip leading `01 - ` track numbers**, **Strip `(Remastered)`**, **`_` → Spaces**, **Smart Title Case**, and **Swap Artist ↔ Title**, plus custom Regex Find/Replace across Title, Artist, Album, Genre, or All fields.
* **MusicBrainz Auto-Tagging (`🔎 Auto-Tag via MusicBrainz...`):** Search releases, preview tracklists and Cover Art Archive artwork, and choose exactly which fields to write back.
* **Auto File Organization (`📁 Auto-Organize / Rename Files...`):** Customize templates such as `{artist}/{album}/{track} - {title}` with dry-run preview, conflict detection, move/rename, and automatic library rescan.
* **ReplayGain, Smart Playlists, M3U/M3U8 & Duplicate Scanner:** Calculate/write Track or Album ReplayGain, define rule-based Smart Playlists, auto-discover/prune/import/export M3U/M3U8 files, and detect duplicates by exact hash or matching metadata.

---

### MusicBrainz Auto-Tagger & AcoustID Audio Fingerprinting
* **Album-Level Release Scoring & Rate-Limited Search:** Right-click any track or album in the Media Library and open **MusicBrainz Auto-Tagger** to search full **Releases (Album)** or single **Recordings** with automatic Lucene escaping, 1.1 s API throttling, original release year, and record label lookup. Multi-track searches rank `Official` studio albums matching your track count and year ahead of compilations, bootlegs, and live/remix pressings unless explicitly queried.
* **Multi-Track AcoustID Album Consensus (`fpcalc` + AcoustID):** For untagged or mangled files, install Chromaprint (`libchromaprint-tools` / `chromaprint`), paste a free AcoustID API key (`acoustid.org/new-application`), and click **Identify Audio (fpcalc)**. Single tracks return recording matches; multi-track selections automatically fingerprint up to 4 spaced tracks and vote on the shared release pressing (`X/Y tracks`) to avoid compilation mismatches.
* **Validated Cover Fallbacks & Full Tag Persistence:** Cover downloads validate `image/*` responses and fall back cleanly through **Cover Art Archive (Release → Release Group) → Deezer → iTunes → TheAudioDB**, reporting the winning source in the modal status. Smart track matching (normalized title → track number → duration ±4 s) writes and persists Title, Artist, Album Artist, Album, Original Year, Genre, Track #, Disc #, Label, Front Cover Art, Bandcamp `COMMENT` URLs, and MusicBrainz IDs (`musicBrainzReleaseId`, `musicBrainzReleaseGroupId`, `musicBrainzTrackId`).

## 8. System Integration, `omnideck://` Protocol, Backups & Browser Userscript

### Native Media Controls, Launcher Registration & Low-Spec Mode

* **Linux:** MPRIS2 (with `data:`-encoded artwork for local files so KDE Plasma widgets and lock screens display cover art reliably).
* **Windows:** SMTC (System Media Transport Controls) with AppUserModelID attribution.
* **macOS:** Now Playing, native `Edit` application menu (`Cmd+C`/`Cmd+V`/`Cmd+A`/`Cmd+Z`), Dock `activate` restore, and `open-url` / `open-file` dispatch.
* **Cross-Platform App Launcher & Start at Login:** Register OmniDeck Studio into your OS launcher (Linux `.desktop`, Windows Start Menu shortcut, `omnideck://` protocol handler, and Start at Login) from the one-time first-run prompt or **Preferences → Desktop & Updates**.
* **Low-Performance / No-GPU Mode:** Auto-detected on GPU-less laptops/software rendering, or forced via **`electron . --low-spec`** / **Preferences**. Reduces backdrop blur, shadows, and canvas DPR, and throttles visualizer/analysis loops.
* Dynamic tab titles, system tray / menu bar controls, track-change notifications, global shortcuts (`Ctrl+Alt+…`), sleep blocking while playing, and Linux PipeWire volume tracking.

### `omnideck://` Local Control Protocol

Trigger OmniDeck directly from scripts, launchers, or browsers (supported across macOS `open-url`, Linux/Windows `second-instance`, and cold start):

| URI | Action |
| --- | --- |
| `omnideck://play` · `pause` · `toggle` · `stop` · `next` · `prev` · `mute` | Transport controls |
| `omnideck://seek?sec=95.5` | Seek current track/video |
| `omnideck://volume?level=75` *(or `0.75`)* | Set output volume |
| `omnideck://open?url=https://...&audio=1` | Open web video/Bandcamp URL (optional audio-only) |
| `omnideck://search?q=live+jazz` | Search YouTube via `yt-dlp` |
| `omnideck://workspace?name=Video` | Activate workspace by ID or name |
| `omnideck://eq?preset=Rock` | Switch EQ preset |
| `omnideck://play-file?path=/abs/path.flac` | Play an existing absolute local file path |
| `omnideck://export-clip` · `open-prefs` · `focus` | Export A–B clip, open Preferences, or focus deck |

### Unified Profile Backup & Restore (`.zip`)

Under **Preferences → Desktop & Updates → Profile Backup & Restore (.zip)**:
* **Export:** Creates a portable `.zip` containing `gm-store.json`, `desktop-settings.json`, `window-state.json`, `local-files.json`, a safe SQLite `VACUUM INTO` snapshot of `omnideck.db`, `playlists/`, and optionally `plugins/`. Transient caches (`cover-cache/`, `waveform-cache.json`) are excluded.
* **Restore:** Validates `manifest.json` and rejects any unsafe zip-slip paths before touching disk, closes SQLite, clears stale WAL/SHM sidecars, saves a `profile-pre-restore-*` rollback copy, restores files, and relaunches.

### Hybrid App Auto-Updater (`v5.0.1+`)

OmniDeck checks GitHub Releases automatically (every 6 hours) and supports two modes depending on install format:

* **In-Place Delta Auto-Update (Linux AppImage & Windows NSIS):** Downloads changed binary chunks via `electron-updater` (`.blockmap` + `latest*.yml`) right inside the app (`autoDownload = false`, so you decide when to download and restart).
* **Direct Installer Fallback (Linux RPM, Windows Portable, unsigned macOS, dev runs):** Matches the exact OS/arch asset URL from the GitHub Releases API (`.rpm`, `-portable.exe`, `.dmg`/`.zip`) so one click downloads the right installer directly.
* **UI Controls:** Watch the top-bar update badge cycle through `⬇ vX.Y.Z` → `⬇ 42%` → `↻ Restart vX.Y.Z` (`Shift+Click` to dismiss), or open **Preferences (`Ctrl+P`) → Desktop & Updates** to view version/mode status and check manually.
* **Userscript Updates:** The bundled `BCH_Player.js` userscript can still be checked and updated separately via **Check for Script Updates**.

### Standalone Browser Userscript (`BCH_Player.js` v1.9.0)

Prefer listening purely in the browser without installing the desktop app?

1. Install **Violentmonkey**, **Tampermonkey**, or **Greasemonkey**.
2. Open `BCH_Player.js` and confirm installation.
3. Visit Bandcamp and start listening.

Default userscript shortcuts: `Alt+P` (Play/Pause), `Alt+[` (Previous), `Alt+]` (Next), `Alt+M` (Mute), `Alt+S` (Shuffle), `Alt+R` (Repeat).

---

## 9. Complete Keyboard Shortcuts & Mouse Gestures

| Shortcut / Gesture | Action |
| --- | --- |
| `Space` | Play / Pause |
| `[` / `]` | Previous / Next Track |
| `Alt+1` – `Alt+6` | Switch Workspace Tabs (Classic / Studio / Library / Focus / Video / Web) |
| `S` | Toggle Shuffle |
| `R` | Toggle Repeat |
| `M` | Mute |
| `E` | Toggle 10-band Equalizer & Mastering Shaper |
| `L` | Toggle Queue Pane / Drawer |
| `Ctrl+L` (`Cmd+L`) | Toggle Media Library |
| `Ctrl+Y` (`Cmd+Y`) | Toggle Detached Lyrics Window (or Lyrics Drawer in Classic mode) |
| `Shift+T` | Toggle Theater Mode |
| `F` / `Esc` *(in Theater Mode)* | Toggle Fullscreen / Exit Theater Mode |
| `Ctrl+K` (`Cmd+K`) | Open Universal Omnibar (`command-palette` v1.1.0; `⌘K` button in titlebar) |
| `Ctrl+P` (`Cmd+P`) | Open Deck, Skin & Library Preferences |
| `J` | Jump to Current Track |
| `V` | Cycle Visualizers |
| `Alt+V` | Open Visualizer & projectM Settings |
| `C` *(video active with subtitles)* | Toggle Subtitles (CC) |
| `Shift+Click` update badge | Dismiss current app update notice |
| `Shift+Click` preset *(MilkDrop)* | Instant hard cut to selected `.milk` / Butterchurn preset |
| Double-click Tilt / Scale / Glue Slider | Reset Shaper Control (`0` / `100%` / `25%`) |
| Hold `Alt` on EQ Band | Band Solo Audition (24 dB/oct dual-bandpass) |
| Right-click Album Art | Open Find Album Art / Cover Picker |
| Right-click `A–B` or Video `A`/`B` buttons | Clear loop or clip export markers |
| Drag & Drop `.wsz` | Import Winamp Skin |
| Drag & Drop `.eqf` | Import Winamp EQ Presets |
| Double-click Queue Tab | Rename Queue Tab |
| Double-click Title Bar | Toggle Windowshade Mode |
| `Alt+P` / `Alt+[` / `Alt+]` / `Alt+M` / `Alt+S` / `Alt+R` | Standalone `BCH_Player.js` userscript controls |

---

## 10. Configuration Files, Privacy & Troubleshooting

### Configuration Locations

*(The internal directory name `bandcamp-hybrid-desktop` is preserved so upgrades keep existing libraries, queues, and settings seamlessly.)*

* **Linux:** `~/.config/bandcamp-hybrid-desktop/`
* **Windows:** `%APPDATA%\bandcamp-hybrid-desktop\`
* **macOS:** `~/Library/Application Support/bandcamp-hybrid-desktop/`

### Configuration Files

| File / Folder | Purpose |
| --- | --- |
| `omnideck.db` | Native SQLite database (WAL mode, **schema v3**) storing the Media Library, watched folders, play statistics, audiophile analysis results (LUFS, True Peak, LRA, DR, BPM/Key, Spectral), Smart Playlists, **`saved_streams`** bookmarks, **`media_progress`** resume positions, plugin flags (`plugins_disabled_json`, `plugins_bundled_seeded_json`), and up to 15,000 cached waveforms. |
| `plugins/` | Local user & auto-seeded bundled plugins (14 pre-bundled; see [API.md](API.md#6-plugin-architecture-bundled-seeding--loadunload-lifecycle)). |
| `gm-store.json` | Playback queues, saved mixes, user preferences, EQ presets, mastering shaper state, Auto-EQ rules, album pins, and update metadata. |
| `desktop-settings.json` | Desktop settings including projectM binary path, launcher registration, global shortcuts, notification/suspend flags, and dismissed app update version. |
| `window-state.json` | Window sizes, positions, drawer state, and persisted deck preferences (`deck-prefs-schema.js`). |
| `BCH_Player.js` | User-installed userscript override downloaded from GitHub. |
| `profile-pre-restore-*/` | Automatic rollback copy created whenever you restore a Profile Backup (`.zip`). |

### Privacy & Network Access

OmniDeck Studio collects **zero** analytics, telemetry, usage statistics, or tracking data.

* **Always contacted (normal operation):**
  * `bandcamp.com` and `*.bcbits.com` (streaming & browsing)
  * `api.github.com`, `github.com`, and `raw.githubusercontent.com` (app release & userscript update checks)
* **Feature-gated / only when requested:**
  * `sponsor.ajay.app` (SponsorBlock skip-segment lookups for YouTube when SponsorBlock is enabled)
  * User-requested web video hosts via `yt-dlp` (YouTube, Vimeo, etc.)
  * `musicbrainz.org`, `api.acoustid.org`, and `coverartarchive.org` (Auto-Tag via MusicBrainz, AcoustID fingerprinting & Album Art)
  * `itunes.apple.com`, `api.deezer.com`, and `www.theaudiodb.com` (Find Album Art & Auto-Tagger cover fallbacks)
* **100% Local Processing:** Library indexing & SQLite stats, Audio Lab & all `ffmpeg` analysis, Mastering EQ & DSP Rack & IR Convolution, Context-Aware DSP profiles, Smart Auto-DJ, transcoding, A–B clip export, tag editing & regex cleanup, lyrics reading, waveform generation, ReplayGain, duplicate detection, file organization, Profile Backup/Restore, and Embedded MilkDrop.

### Troubleshooting

* **Media Library shows 0 tracks or missing folders:** No Python install is needed—check the inline scan diagnostics shown directly inside the empty Library panel (missing folders, unreadable directory errors, or supported files found), click **`↻ Rescan`**, and confirm folder permissions. On Windows, you can drag folders directly onto the Library panel or click **Import Windows Music Library** (supports OneDrive & `.library-ms` manifests).
* **Linux `inotify_init failed: Too many open files (24)`:** Large libraries can exhaust Linux `inotify` watches. OmniDeck automatically guards recursive watches (`shouldUseRecursiveWatch()`) and displays watcher health in **Preferences → Desktop & Updates** and the Library banner. Raising `fs.inotify.max_user_watches` in sysctl resolves kernel-level limits.
* **`ffmpeg` analysis, transcoder, or A–B clip export fails:** Verify `ffmpeg -version` works in your terminal (or on Windows/macOS install via WinGet / Homebrew—OmniDeck checks those default directories automatically on restart).
* **No track lengths on previously scanned MP3/M4A files:** Re-run a Library scan (`↻ Rescan`) so the built-in tag engine populates exact durations in `omnideck.db`; queued tracks backfill `duration` from the index automatically.
* **Linux projectM shows visuals without reacting to music:** Open the **Visualizer & projectM** popover (`Alt+V`) and click **Rebind Audio**, or click **PipeWire Graph** (`qpwgraph`) to route OmniDeck's output sink monitor into projectM.
* **Windows SmartScreen / macOS Gatekeeper warning on unsigned installers:** Current release builds are unsigned (`CSC_IDENTITY_AUTO_DISCOVERY: false`). On Windows choose *More info → Run anyway*; on macOS for `.zip` builds run `xattr -cr "/Applications/OmniDeck Studio.app" && codesign --force --deep --sign - "/Applications/OmniDeck Studio.app"`, or right-click → *Open* (Privacy & Security).
