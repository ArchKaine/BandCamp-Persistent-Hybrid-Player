# OmniDeck Studio

> **A full-featured cross-platform desktop music player with an integrated, persistent Bandcamp listening experience.**

**OmniDeck Studio** *(formerly Bandcamp Persistent Hybrid Player / BCH Player)* started life as a userscript to keep music playing while browsing Bandcamp. It has since grown into a complete desktop listening environment for Linux, Windows, and macOS that pairs seamlessly with Bandcamp—either embedded directly as a workspace tab or popped out in its own window—while also serving as a full local music player, audiophile analysis bench, and library manager.

Use it as:

* **A browser userscript** (`BCH_Player.js`) for persistent Bandcamp playback.
* **A desktop application** with BSP Tiling Workspaces, an Embedded Bandcamp Tab, Detached Lyrics Window, SQLite-backed Media Library, Audio Lab & Studio Meters, Pedalboard DSP Rack + IR Convolver, Smart Auto-DJ, 10-band EQ, Multi-Tab Queues, Opt-In Album Art Lookup, ReplayGain, Theater Mode, local playback, transcoding, tagging, and an extensible local Plugin API.

**Current versions**

* **OmniDeck Studio (Desktop):** `5.0.0`
* **Bundled userscript:** `1.9.0`

## What it does

OmniDeck Studio keeps your music playing while you browse Bandcamp, maintains a shared playback state across tabs and the desktop app, and adds the kind of features normally found in dedicated desktop music players and audio analysis suites.

Highlights include:

* **BSP Tiling Workspaces & Extensible Panel API:** Switch between **Classic (`Alt+1`)**, **Studio (`Alt+2`)**, **Library (`Alt+3`)**, **Focus (`Alt+4`)**, and **Bandcamp (`Alt+5`)**—or build custom tabbed layouts with corner-drag splits, resize gutters, **Pane Locking (`🔒`)**, automatic scrollbars on overflow, and dockable plugin panels (see **[API.md](API.md)**)
* **Audio Lab (Audiophile Inspection Bench):** Single-pass `ffmpeg` (`ebur128` + `astats`) analysis for **Integrated LUFS**, **True Peak (dBTP)**, **Loudness Range (LRA)**, **Crest Factor**, **RMS**, **DC Offset**, **Noise Floor**, and inline **Spectrograms**, cached directly in SQLite
* **Pedalboard Web Audio DSP Rack + IR Convolver:** Drag-to-reorder insert chain (**Parametric AutoEQ**, **Sensory De-Fizz**, and a stereo **Impulse Response Convolver** with Dry/Wet mix for headphone & room correction) alongside Crossfeed, Mono, Balance, and Soft Limiter
* **Native SQLite Backbone (`omnideck.db`):** Powered by Electron's built-in `node:sqlite` in WAL mode with diff-only track writes and a 15,000-track waveform cache, featuring automatic non-destructive migration from legacy JSON files
* **Embedded Bandcamp Browser Tab (`Alt+5`):** Browse Bandcamp full-width right inside OmniDeck Studio with your persistent login session, smart dark mode, and one-click **↗ Pop Out / ↙ Pop In** for multi-monitor setups
* Persistent Bandcamp playback across browser tabs and the desktop app
* Frameless desktop deck with Windowshade & Theater Mode
* **Detached Lyrics Window (`Ctrl+Y`):** Standalone, pin-able OS window with real-time synced highlighting, click-to-seek, and broad embedded tag support (`SYLT`, `USLT`, `TXXX`, Vorbis/APE, MP4 atoms, WMA, `.lrc`)
* **Opt-In Missing Album Art Lookup:** One-click **Find Art** search across iTunes & MusicBrainz/Cover Art Archive (with Unicode ligature folding and local file picker) that saves `cover.jpg` directly to album folders
* Multi-Tab Queues with auto-follow, A–B looping, and long-track bookmarks
* **Smart Auto-DJ** with TF-IDF genre graph, BPM & Camelot harmonic matching, time-based repeat cooldowns, session learning, and 24-hour circadian vibe nudging
* **Local Audio Analysis Suite** (`ffmpeg`): Dynamic Range (TT-DR), BPM & Musical Key (Camelot), and Spectral / Fake-FLAC shelf detection with on-play lazy scanning and parallel batch queues
* **Studio Meters (Analysis Mode):** Real-time RTA with Peak Hold, Lissajous Vectorscope, and Phase Correlation meter
* **Hardware-Adaptive Performance Engine:** Automatically scales parallel `ffmpeg` workers and unlimited progressive tracklist rendering to your CPU and RAM
* 10-band Equalizer with Genre Auto-EQ, **Sensory De-Fizz DSP** (`OFF` / `AUTO` / `ON`), Crossfeed, Mono, and Balance
* Winamp skin (`.wsz`) and preset (`.eqf`) support
* ReplayGain, gapless playback, and crossfade
* Cached waveform scrubber
* Built-in visualizers and native projectM support
* Local music playback and M3U/M3U8 playlists
* Winamp-style Media Library with Smart Search operators and Offline Listening Stats
* Right-click `ffmpeg` Format Transcoder (Opus, MP3, AAC, FLAC)
* Regex Batch Tag Cleanup, MusicBrainz auto-tagging, and auto file organization
* Native system media controls, tray integration, notifications, and global shortcuts
* In-app userscript updates

---

## A Typical Day with OmniDeck Studio

* **Morning — Bandcamp Discovery Without Tab Chaos:** Launch OmniDeck Studio into **Studio (`Alt+2`)**, then hit **`Alt+5`** to flip into the embedded **Bandcamp** tab. Browse your Fan Feed, Collection, or Discover in full-width dark mode and start an album. Switch back to **Studio** (or double-click the title bar for **Windowshade** mode) while you answer emails—music keeps playing seamlessly and the Bandcamp view parks itself with zero background overhead. Want Bandcamp on a second monitor? Click **↗ Pop Out**, and hit **↙ Pop In** whenever you want it back inside the deck.
* **Midday — Hands-Free Focus with Smart Auto-DJ:** Open a fresh queue tab (`+`) for work so you don't overwrite your album queue. Pick two seed tracks from your **Media Library** and let **Smart Auto-DJ** carry the afternoon—matching BPM, Camelot harmonic keys, and time-of-day vibe while keeping recent repeats out of rotation. If a harsh, brickwalled rip sneaks into the mix, **Sensory De-Fizz (`AUTO`)** tames the upper-end fatigue automatically while staying true-bypassed on clean masters. Pause a 90-minute DJ set for a meeting, and **Long-Track Auto-Bookmarks** resumes right where you left off.
* **Afternoon — Quick Library Housekeeping:** Drop a fresh album folder onto the deck. If cover art is missing, click **Find Art** on the album placeholder, grab a high-res cover from iTunes or Cover Art Archive, and save `cover.jpg` straight to the album folder. Strip `[FLAC]` or `(Remastered)` clutter with **Regex Batch Tag Cleanup**, run a local **DR / BPM / Fake-FLAC** scan in the background, and right-click the album to **Transcode to Opus 160k** for your phone or car.
* **Evening — Active Listening:** Back in **Studio**, dock **Audio Lab** to inspect LUFS, True Peak, LRA, Crest Factor, and Spectrograms, or open the **DSP Rack** to load a headphone Impulse Response (`.wav`) and reorder your insert chain. Press **`Ctrl+Y`** to open the **Detached Lyrics Window** and park it beside the deck—or on a second monitor—without shifting a single pixel of your Media Library, clicking any synced line to jump straight to a verse. Or hit **`Shift+T`** for **Theater Mode** and let the album play out full-screen and gapless.

---

## Features

Whether you're listening through Bandcamp, your own music library, or both, OmniDeck Studio is designed to keep playback uninterrupted while adding the kinds of features normally found in dedicated desktop music players.

---

## Persistent Playback

Bandcamp was never designed to keep playing while you browse. OmniDeck Studio fixes that.

It maintains a single playback session while you move between artists, albums, tracks, Discover, Collection, Fan Feed, and player pages, allowing you to keep exploring music without constantly restarting playback.

Features include:

* A single persistent Bandcamp stream across supported pages.
* Automatic track detection on album, track, Discover, Collection, Fan Feed, and player pages.
* Intelligent preloading of upcoming tracks before the current track finishes.
* Automatic refresh of expired Bandcamp streaming URLs.
* Standard Bandcamp play statistics are preserved by sending the normal play request after 12 seconds of playback.
* Queue, shuffle, repeat, saved mixes, and playback state remain synchronized across compatible browser tabs and the desktop application.

---

# OmniDeck Studio (Desktop)

The desktop application includes a frameless Studio Deck designed for everyday listening. While Bandcamp remains a source for discovery and streaming, OmniDeck Studio provides the controls, playback features, and desktop integration expected from a modern music player.

## Workspaces, BSP Tiling & Embedded Bandcamp Tab

OmniDeck Studio features a Blender-inspired Binary Space Partitioning (BSP) workspace system with built-in presets and custom tabs:

* **Classic (`Alt+1`):** The original stacked drawer layout.
* **Studio (`Alt+2`):** Now Playing pinned at the top, **10-Band EQ** and **Queue** paired snugly underneath, full-width **Media Library** in the middle, and full-width **Analysis & Meters** locked at the bottom.
* **Library (`Alt+3`):** Media Library front and center with Queue and EQ paired below.
* **Focus (`Alt+4`):** Streamlined listening layout with Queue, EQ, and inline Lyrics.
* **Bandcamp (`Alt+5`):** A full-width embedded Bandcamp browser (`WebContentsView`) right inside OmniDeck Studio beneath Now Playing—sharing your persistent Bandcamp login session, `BCH_Player.js`, and smart dark mode facelift with a single slim navigation bar (`←`, `→`, `↻`, `⌂`, URL bar, and **↗ Pop Out**).

Workspace ergonomics include:

* **Pane Locking (`🔒` / `🔓`):** Lock any pane in place to protect its position, size, and adjacent resize borders. Automatic splits descend into unlocked branches so locked panes (such as the bottom Analyzer in Studio) are never shrunk or displaced.
* **Container-Responsive EQ & Queue:** Both panels use CSS container queries (`@container`) to adapt to their exact tile dimensions—progressively shedding secondary badges when narrow and scaling EQ slider height and curve visibility smoothly when compact.
* **Pop-Out / Pop-In Browser:** Click **↗ Pop Out** in the Bandcamp tab to hand the current page to a standalone Bandcamp window (ideal for a second monitor), or click **↙ Pop In** in the standalone window's bar to snap it straight back into the embedded tab. Switching away from the Bandcamp tab hides the embedded view with zero background compositing overhead.
* **Custom Tabs, Splits & Plugin Panels:** Create custom workspace tabs, drag gutters to resize, drag pane corners inward (or use header buttons) to split, and dock first-party panels (**Audio Lab**, **DSP Rack**) or third-party plugins cleanly into any tile.

---

## Window Modes & Theater Mode

OmniDeck Studio adapts to however you like to work.

Available window modes include:

* **Always-on-top pinning.**
* **Compact Windowshade mode** (double-click the title bar).
* **Theater Mode** (`Shift+T` or click **THEATER** beside **LYRICS**): a distraction-free full-window Now Playing view featuring an ambient blurred album-art backdrop, oversized cover art, a live mirrored visualizer strip, synced interactive scrubber and transport controls, an optional live-synced Lyrics column, and Fullscreen support (`F` to toggle, `Esc` to exit).
* **Hide to the system tray or menu bar** while playback continues uninterrupted.
* **Automatic window resizing** in Classic mode as drawers such as the Media Library are opened or closed.

---

## Multi-Tab Queues, Follow Mode, A–B Loop & Bookmarks

OmniDeck Studio goes beyond a single linear playlist:

* **Multi-Tab Queues:** Click **`+`** in the queue tab strip to create independent queues (for example, keeping an album queue separate from a work mix). Double-click any tab title to rename it inline, and switch tabs freely without interrupting active playback. All tabs persist automatically across restarts.
* **Queue Follow (`◎ Follow`):** Toggle **Follow** in the queue toolbar to automatically keep the currently playing track centered and visible as playback advances.
* **A–B Looping (`A–B`):** Click **`A–B`** in the metadata bar to mark Loop Point A, click again to mark Point B and loop the highlighted section on the waveform scrubber, and click a third time (or right-click) to clear.
* **Long-Track Auto-Bookmarks:** Any track 15 minutes or longer (DJ sets, podcasts, live concerts, doom epics) automatically saves your timestamp every 5 seconds and resumes right where you left off the next time you load it, clearing the bookmark once the track finishes.

---

## Smart Auto-DJ

Keep the music flowing with an adaptive local recommendation engine tuned right from **Deck Preferences (`Ctrl+P`)**:

* **Multiple Modes:** Smart (TF-IDF + learned 1-hop Genre Graph), Genre: Any, Genre: All (Strict Multi-Genre), Discovery (low-play tracks), and Random.
* **Tempo & Harmonic Continuity:** Scores candidates by BPM compatibility (including half-time and double-time matches) and Camelot Wheel harmonic compatibility.
* **Anti-Drift & Anti-Stuck Controls:** Adjust **Seed Anchor** (stays rooted to tracks *you* queued), **Genre Diversity**, **Genre Graph Neighbors**, and **Variety / Exploration**.
* **Time-Based Track Repeat Cooldown:** Prevents replaying the same track—or alternate remasters/live versions via normalized `artist::title` matching—within a configurable cooldown window (default 24 hours), followed by a gentle recency decay.
* **Continuity & Learning:** Optional Adaptive Era Continuity, ReplayGain Loudness Continuity, Real-Time Session Learning (downweights skipped Auto-DJ picks), and 24-hour Time-of-Day Vibe Nudging.

---

## Winamp Skin Support

OmniDeck Studio supports classic Winamp skins.

Drag and drop any compatible `.wsz` skin directly onto the deck, or manage and restore skins from **Deck Preferences** (`Ctrl+P` / `Cmd+P`). OmniDeck Studio imports the skin's `pledit.txt` color palette into its CSS theme and applies its 24-color `viscolor.txt` gradient directly to the built-in Spectrum, Mirror, and Oscilloscope visualizers.

---

## 10-Band Equalizer, Auto-EQ & Pedalboard DSP Rack

OmniDeck Studio includes a full 10-band equalizer with a built-in soft peak limiter, stereo DSP controls, and a dockable **DSP Rack** panel.

Features include:

* Enable or disable the equalizer instantly.
* **Pedalboard DSP Rack (`DSP Rack` view):** Drag-and-drop (or `▲`/`▼`) to reorder the live Web Audio insert chain (**Parametric AutoEQ**, **Sensory De-Fizz**, and **IR Convolver**) in real time.
* **Impulse Response Convolver:** Load `.wav` / `.flac` / `.aiff` headphone or room correction Impulse Responses with a live Dry/Wet mix slider and instant bypass.
* **Headphone Crossfeed**, **Mono sum**, and **Stereo Balance** controls.
* **Sensory De-Fizz DSP (`OFF` / `AUTO` / `ON`):** A 4-stage Web Audio filter chain (`3.4 kHz` & `7.8 kHz` peaking cuts, `10.5 kHz` high-shelf, and `14.5 kHz` 2-pole low-pass) designed to tame harsh sibilance, metallic vocoder shimmer, and fatiguing upper-frequency fizz. In **`AUTO`** mode, it engages automatically on tracks flagged with a ≤16.5 kHz spectral cutoff (`shelf-16k`) while staying true-bypassed on clean full-bandwidth tracks.
* Built-in presets and unlimited custom presets, per-album EQ pinning, Genre Auto-EQ, Winamp `.eqf` import, and EQ Pack (`.json`) export/import.

---

## Detached Lyrics Window & Embedded Lyrics

Press `Ctrl+Y` (`Cmd+Y` on macOS) or click **LYRICS** to open the **Detached Lyrics Window** (`OmniDeck — Lyrics`)—a separate, native OS window with a **📌 Pin** (always-on-top) toggle so you can park lyrics beside the deck or on a second monitor without obstructing or shifting your Studio layout. *(In Classic mode or the Focus preset, Lyrics displays inline, and Theater Mode includes an optional full-height Lyrics column.)*

OmniDeck Studio detects sibling `.lrc` sidecar files automatically and reads embedded lyrics across standard container specifications via `mutagen`:

* **ID3v2 (`MP3`, `AIFF`, `WAV`):** Native synced **`SYLT`** frames (millisecond timestamps), **`USLT`**, and custom **`TXXX`** lyric frames (`TXXX:LYRICS`, `TXXX:UNSYNCEDLYRICS`, `TXXX:SYNCEDLYRICS`)
* **Vorbis & APEv2 (`FLAC`, `Ogg`, `Opus`, `WavPack`, `APE`):** Case-insensitive `LYRICS`, `UNSYNCEDLYRICS`, `SYNCEDLYRICS`, and language-suffixed keys (`LYRICS-ENG`, `UNSYNCEDLYRICS:ENG`)
* **MP4 / M4A / ALAC:** `©lyr` and freeform `----:com.apple.iTunes:*` lyric atoms
* **WMA (ASF):** `WM/Lyrics` and `WM/Lyrics_Synchronised`

When synchronized lyrics (`.lrc`, embedded LRC, or ID3v2 `SYLT`) are available:

* The current line highlights and auto-scrolls in real time during playback.
* Clicking any lyric line—even from the detached OS window—immediately seeks the player to that timestamp.

---

## Opt-In Missing Album Art Lookup

When a local track is missing embedded or folder artwork, a subtle **Find Art** button appears on the album-art placeholder (or right-click the album art box on any track to replace existing art):

* **On-Demand Dual Lookup:** Searches **iTunes** (high-res 600×600+) and **MusicBrainz Release Groups / Cover Art Archive** in parallel only when you click **Find Art**—zero background network calls.
* **Smart Query Normalization:** Automatically strips tag noise (`[FLAC]`, `(Remastered)`, `(Disc 1)`) and folds Unicode ligatures and diacritics (`Æ` → `AE`, `ö` → `o`, `ø` → `o`, etc.) so releases like *Tool — Ænima* match reliably.
* **Local Picker & Folder Persistence:** Click any candidate cover—or click **Choose File…** to pick a local image—to save `cover.jpg` (or `.png`/`.webp`) straight into the album's folder, update the deck immediately across all tracks on the album, and rescan the library.

---

## Waveform Scrubber

Local audio automatically generates a 140-bar waveform that can be clicked or dragged for precise seeking, with visual overlays for active A–B loops.

Waveforms are generated using `ffmpeg` when available, with automatic fallback to Chromium's `decodeAudioData()` when it is not.

Generated peak data is cached in SQLite (`omnideck.db`, up to 15,000 tracks) so future playback appears instantly without rebuilding the waveform.

---

## ReplayGain, Gapless Playback & Crossfade

OmniDeck Studio supports both Track and Album ReplayGain playback modes, allowing your music to play at a consistent perceived loudness without modifying the source files.

Additional playback features include:

* Configurable ReplayGain preamp and clip prevention.
* Gapless playback.
* Optional crossfade from 0–10 seconds.
* Audio output device selection through Deck Preferences (`Ctrl+P` / `Cmd+P`).

---

## Visualizers, Studio Meters & projectM

Choose between several built-in visualizers and real-time analysis meters, including:

* **Spectrum**, **Mirror**, **Oscilloscope**, and optional **Butterchurn**
* **Analysis Mode (Studio Meters):** Real-time RTA with configurable smoothing and Peak Hold trace, Lissajous **Vectorscope**, and **Phase Correlation** meter

For users who prefer the classic MilkDrop experience, OmniDeck Studio also supports native projectM integration.

On Linux, `install-projectm.sh` automatically detects and installs projectM when available, then routes the active PipeWire output monitor using `SDL_AUDIODRIVER=pulseaudio` together with `PULSE_SOURCE`.

---

## Local Audio & Playlists

OmniDeck Studio is not limited to Bandcamp.

In addition to streaming from Bandcamp, it provides native playback for local music files, including:

* `.mp3`
* `.flac`
* `.ogg`
* `.oga`
* `.opus`
* `.wav`
* `.m4a`
* `.aac`
* `.webm`

Tracks can be added by dragging and dropping files or folders directly onto the deck, using the **`+ Add ▾`** popover menu in the queue toolbar, or importing existing M3U and M3U8 playlists.

Playlists can also be exported for use with other players.

---

# Media Library & Management

OmniDeck Studio includes a built-in Winamp-inspired Media Library for managing local music alongside Bandcamp playback.

Open the library by clicking **LIBRARY** beside **QUEUE**, switching to **Studio (`Alt+2`)** or **Library (`Alt+3`)**, or pressing `Ctrl+L` (`Cmd+L` on macOS).

---

## Automatic Library Management & Hardware-Adaptive Performance

Point OmniDeck Studio at one or more music folders and it keeps the library up to date automatically.

Features include:

* Watch one or more root music folders with incremental `mtime`/size indexing and live `fs.watch` monitoring.
* Metadata, play counts, and audio analysis results persisted in **`omnideck.db`** (SQLite WAL mode with diff-only track writes, automatically migrating legacy `library-index.json` and `waveform-cache.json` on first launch with a timestamped backup).
* **Hardware-Adaptive Performance Profile (`Ctrl+P` → Library):** Automatically detects CPU thread count and system RAM (`Auto`, `Power Saver`, `Balanced`, or `High Performance`) to scale parallel `ffmpeg` batch workers and progressive tracklist rendering—browsing thousands of tracks smoothly with no artificial 500-track cap.

---

## Library Browser & Smart Search

Browse your collection using a familiar three-pane layout (**Artists**, **Albums**, **Tracks**) with desktop selection (`Click`, `Ctrl+Click`, `Shift+Click`).

The built-in diacritic-insensitive **Smart Search** supports power-user operators, including:

* `unplayed`, `played`, `lossless`
* `year:1995-2005`, `format:flac`, `dur:>10m`, `plays:>5`
* `rg:missing`, `genre:missing`, `spec:fake`, `spec:clean`, `spec:missing`
* `artist:`, `album:`, `title:`, and `-exclude` terms

Click **☷ View** to customize row density (`Compact`, `Normal`, or `Comfortable`) and toggle individual columns:

* Artist, Genre, Year, Bitrate, Duration, Format, Plays, ReplayGain dB, **DR**, **BPM**, **Key**, and **Spec**

---

## Local Audio Analysis Suite & Audio Lab

Powered locally by `ffmpeg` with zero cloud uploads:

* **Audio Lab Panel:** Dock **Audio Lab** into any BSP workspace tile to run single-pass `ffmpeg` (`ebur128` + `astats`) scans for **Integrated LUFS**, **True Peak (dBTP)**, **LRA**, **Crest Factor**, **RMS**, **DC Offset**, **Noise Floor**, and inline **Spectrograms**.
* **Dynamic Range (TT-DR) & Clipping Detection:** Computes per-track DR scores (color-coded in the library) and flags clipped runs.
* **BPM & Musical Key (Camelot) Detection:** Estimates tempo and musical key with Camelot notation for harmonic mixing and Smart Auto-DJ.
* **Spectral Inspector & Headless Fake-FLAC Scanner:** Right-click any track to inspect a full spectrogram PNG, or run the fast headless batch scanner across lossless files (`FLAC`, `WAV`, `ALAC`, `AIFF`, `APE`, `WV`) to flag 16 kHz / 19 kHz frequency cutoffs (`OK`, `~19k`, `16k!`). Tracks flagged at ≤16.5 kHz can also automatically trigger **Sensory De-Fizz** when set to `AUTO`.
* **Flexible Scheduling (`Ctrl+P` → Library):** Enable **Lazy On-Play Analysis** (analyzes unscanned tracks quietly the first time you play them), optional **Throttled Startup Background Scanning**, right-click **`⚡ Analyze All (DR + BPM/Key + Spec)`**, or **Analyze All Missing Now** with parallel workers and instant cancellation.

---

## Offline Listening & Library Stats

Click **📊 Stats** in the Media Library footer to open a 100% local analytics dashboard powered directly by `omnideck.db`—no external accounts or scrobbling required.

Includes:

* Library totals (tracks, artists, albums, total runtime, total plays, and heard percentage).
* Top Artists and Formats/Codecs distribution bars.
* Top Genres breakdown.
* Most-Played Tracks (click any track to play immediately) and Recently Played history.

---

## Right-Click Format Transcoder (`ffmpeg`)

Need portable copies of a FLAC album for your phone or car?

Right-click any Artist, Album, or track selection and choose:

**🔄 Transcode Format (ffmpeg)...**

Features include:

* Built-in presets for **Opus** (160k / 128k VBR), **MP3** (LAME V0 / 320k CBR), **AAC** (256k M4A), and **FLAC** (Lossless).
* Preserves metadata tags and embedded cover art (MP3, M4A, FLAC).
* Optional `Artist / Album` subfolder preservation in your chosen output directory.
* Live progress bar with instant cancellation.

---

## Tag Editing, Cover Art & Regex Batch Tag Cleanup

OmniDeck Studio includes individual editing, batch editing, and regex-powered cleanup for supported audio formats using **Python 3** and **mutagen** (`MP3`, `FLAC`, `Ogg`, `Opus`, `M4A`).

* **Standard & Batch Tag Editor:** Edit Artist, Album, Album Artist, Title, Genre, Track/Disc numbers, Year, and embedded cover art on a single track, an album, an artist, or any multi-track selection.
* **Regex Batch Tag Cleanup (`✨ Regex Tag Cleanup...`):** Right-click any Artist, Album, or track selection to bulk-clean messy tags with a live before/after diff preview before writing a single byte. Includes one-click presets (**Strip `[FLAC]` / `(24-bit)`**, **Strip leading `01 - ` track numbers**, **Strip `(Remastered)`**, **`_` → Spaces**, **Smart Title Case**, and **Swap Artist ↔ Title**) alongside custom Regex Find/Replace across Title, Artist, Album, Genre, or All fields.

Changes are written directly back to the source files while remaining synchronized with the Queue and Auto-EQ system.

---

## MusicBrainz Auto-Tagging

Need to clean up an album?

Right-click any album or track selection and choose:

**🔎 Auto-Tag via MusicBrainz...**

OmniDeck Studio searches MusicBrainz, displays matching releases, previews tracklists and cover art, then lets you choose exactly which information should be written back to your files. Artwork is retrieved through the Cover Art Archive when available.

---

## Automatic File Organization

Choose **📁 Auto-Organize / Rename Files...** from any Artist, Album, or track selection to preview a complete reorganization before making changes.

File and folder names are generated using customizable tokens such as:

```text
{artist}/{album}/{track} - {title}
```

Features include preview before committing, automatic conflict detection, move/rename operations, and automatic Media Library rescan after completion.

---

## ReplayGain Analysis, Smart Playlists, M3U & Duplicate Scanner

* **ReplayGain Analysis:** Calculate Track or Album ReplayGain directly from OmniDeck Studio and write values back to supported files.
* **Smart Playlists:** Create rule-based dynamic playlists that update automatically as your library grows.
* **M3U & M3U8 Management:** Automatically discover playlists inside watched folders, prune missing entries, and import or export playlists.
* **Duplicate Scanner:** Find redundant copies using either exact file hashes or matching metadata.

---

# Plugins & Developer API

OmniDeck Studio v5 is built to be extended locally with zero build step or cloud store. Developers can register custom dockable BSP workspace panels (`window.OmniDeckPanels`), control the live Web Audio DSP rack and IR Convolver (`window.OmniDeckDSP`), query audiophile `ffmpeg` analysis (`window.deckBridge.library`), and drop local plugins directly into `<userData>/plugins/`.

For the complete API specification, `manifest.json` format, installation paths, and starter templates, see **[API.md](API.md)**.

---

# System Integration

OmniDeck Studio integrates directly with your operating system so playback behaves like a native media player instead of just another browser window.

## Native Media Controls

OmniDeck Studio exposes playback controls and metadata through your platform's native media APIs:

* **Linux:** MPRIS2
* **Windows:** SMTC (System Media Transport Controls)
* **macOS:** Now Playing

This includes track metadata, album artwork (including `data:`-encoded artwork for local files so KDE Plasma's Media Player widget and lock screen display cover art reliably), live playback position through `setPositionState`, and native transport/seek controls.

---

## Desktop Integration

OmniDeck Studio also provides:

* Dynamic browser tab titles while music is playing.
* System tray (or menu bar) integration.
* Desktop notifications and global keyboard shortcuts.
* Automatic sleep blocking while playback is active.

---

# Desktop Application

OmniDeck Studio is available for Linux, Windows, and macOS.

## Requirements

### Operating System

* Linux (tested on Nobara with KDE Plasma under both Wayland and X11; Wayland recommended for fractional scaling)
* Windows 10 / 11
* macOS 12+

### Node.js

A current LTS release of **Node.js** and **npm** is required to run or build the application.

### Python & mutagen

Several Media Library features rely on **Python 3** together with the **mutagen** library, including Media Library indexing, embedded lyrics reading, ReplayGain writing, tag editing, regex tag cleanup, and cover art editing.

Install `mutagen` using your platform's package manager or Python package installer:

* **Linux (Nobara / Fedora):** `sudo dnf install python3-mutagen`
* **Linux (Ubuntu / Debian):** `sudo apt install python3-mutagen`
* **Linux (Arch):** `sudo pacman -S python-mutagen`
* **Windows:** Install Python from **python.org** (enable **Add python.exe to PATH**), then run `py -m pip install mutagen`
* **macOS:** `brew install python && pip3 install mutagen`

### Recommended: FFmpeg

`ffmpeg` powers:

* **Local Audio Analysis & Audio Lab:** Integrated LUFS, True Peak (dBTP), LRA, Crest Factor, Dynamic Range (TT-DR), BPM & Musical Key (Camelot), Spectral Inspector, and Batch Fake-FLAC detection.
* **Right-click Format Transcoding** (Opus, MP3, AAC, FLAC).
* **Fast waveform generation**, particularly for large lossless files (automatically falls back to Chromium's `decodeAudioData()` if `ffmpeg` is unavailable).

---

# Installation

## Linux

```bash
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check
npm run install-launcher
npm start
```

Optional commands:

* `npm run install-projectm` — Automatically installs and configures projectM where supported.
* `npm run start:x11` — Forces X11 instead of Wayland.

## Windows

```bash
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check
npm start
```

If you want to use native projectM visualizations, point **projectmBin** to your projectM executable (Steam or standalone) from the Visualizer Settings dialog (`Alt+V`).

## macOS

```bash
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check
npm start
```

Additional setup:

* Grant **Accessibility** permission under **System Settings → Privacy & Security** so global keyboard shortcuts can function correctly.
* To use projectM with system audio, configure a virtual loopback device (such as BlackHole) through **Audio MIDI Setup**.

---

# Building Native Installers

Standalone installers can be generated using **electron-builder**. Artifacts are written to the `dist/` directory.

```bash
npm install
npm run dist:linux
npm run dist:win
npm run dist:mac
```

Generated packages include:

* **Linux:** AppImage and RPM
* **Windows:** NSIS installer and Portable build
* **macOS:** DMG and ZIP

---

# Keyboard Shortcuts

OmniDeck Studio is designed to be driven from the keyboard just as easily as the mouse.

| Shortcut | Action |
| --- | --- |
| `Space` | Play / Pause |
| `[` / `]` | Previous / Next Track |
| `Alt+1` – `Alt+5` | Switch Workspace Tabs (Classic / Studio / Library / Focus / Bandcamp) |
| `S` | Toggle Shuffle |
| `R` | Toggle Repeat |
| `M` | Mute |
| `E` | Toggle 10-band Equalizer & DSP |
| `L` | Toggle Queue Pane / Drawer |
| `Ctrl+L` (`Cmd+L`) | Toggle Media Library |
| `Ctrl+Y` (`Cmd+Y`) | Toggle Detached Lyrics Window (or Lyrics Drawer in Classic mode) |
| `Shift+T` | Toggle Theater Mode |
| `F` / `Esc` *(in Theater Mode)* | Toggle Fullscreen / Exit Theater Mode |
| `Ctrl+P` (`Cmd+P`) | Open Deck, Skin & Library Preferences |
| `J` | Jump to Current Track |
| `V` | Cycle Visualizers |
| `Alt+V` | Open Visualizer & projectM Settings |
| Right-click Album Art | Open Find Album Art / Cover Picker |
| Drag & Drop `.wsz` | Import Winamp Skin |
| Drag & Drop `.eqf` | Import Winamp EQ Presets |
| Double-click Queue Tab | Rename Queue Tab |
| Double-click Title Bar | Toggle Windowshade Mode |

---

# Configuration

OmniDeck Studio stores its configuration inside Electron's standard `userData` directory. *(The internal directory name `bandcamp-hybrid-desktop` is preserved so existing installs keep their library, queues, and settings seamlessly.)*

## Configuration Locations

* **Linux:** `~/.config/bandcamp-hybrid-desktop/`
* **Windows:** `%APPDATA%\bandcamp-hybrid-desktop\`
* **macOS:** `~/Library/Application Support/bandcamp-hybrid-desktop/`

## Configuration Files

| File / Folder | Purpose |
| --- | --- |
| `omnideck.db` | Native SQLite database (WAL mode) storing the Media Library, watched folders, play statistics, audiophile analysis results (LUFS, True Peak, LRA, DR, BPM/Key, Spectral), Smart Playlists, and up to 15,000 cached waveforms. |
| `plugins/` | Local user plugins discovered on startup (see [API.md](API.md#5-plugin-architecture-structure--installation)). |
| `gm-store.json` | Playback queues, saved mixes, user preferences, EQ presets, Auto-EQ rules, album pins, and update metadata. |
| `desktop-settings.json` | Desktop-specific settings including projectM paths and global shortcut assignments. |
| `window-state.json` | Window sizes, positions, drawer state, and panel preferences. |
| `BCH_Player.js` | User-installed userscript override downloaded from GitHub. |

*(Legacy `library-index.json` and `waveform-cache.json` files from v4.x are automatically backed up into a timestamped `json-backup-pre-sqlite-*` folder and imported into `omnideck.db` on first launch.)*

---

# Browser Userscript

Don't need the desktop application? The bundled `BCH_Player.js` userscript is also available standalone to provide persistent Bandcamp playback directly inside your browser.

## Installation

1. Install **Violentmonkey**, **Tampermonkey**, or **Greasemonkey**.
2. Open `BCH_Player.js`.
3. Confirm installation.
4. Visit Bandcamp and start listening.

Default playback shortcuts include:

* `Alt+P` — Play / Pause
* `Alt+[` — Previous Track
* `Alt+]` — Next Track
* `Alt+M` — Mute
* `Alt+S` — Shuffle
* `Alt+R` — Repeat

---

# Privacy

OmniDeck Studio is designed to work locally. It does **not** collect analytics, telemetry, usage statistics, or any other tracking data.

## Network Access

Network requests are limited to the services required for normal operation.

### Always

* Bandcamp (`bandcamp.com`)
* Bandcamp media servers (`*.bcbits.com`)
* GitHub (`raw.githubusercontent.com`) for update checks

### Only When You Request It

When using **Auto-Tag via MusicBrainz** or **Find Album Art**, OmniDeck Studio also communicates with:

* `musicbrainz.org`
* `coverartarchive.org`
* `itunes.apple.com` *(Find Album Art only)*

No external metadata or artwork requests are made unless you explicitly invoke them.

## Local Processing

Everything else happens entirely on your own machine, including:

* Media Library indexing (SQLite) & Offline Listening Stats
* Audio Analysis & Audio Lab (LUFS, True Peak, LRA, Crest Factor, Dynamic Range, BPM/Key, Spectral Inspector & Fake-FLAC detection)
* Pedalboard DSP Rack & Impulse Response Convolution
* Smart Auto-DJ scoring, harmonic matching & session learning
* Format transcoding (`ffmpeg`)
* Tag editing, Regex batch tag cleanup & cover art editing
* Embedded lyrics reading & waveform generation
* ReplayGain analysis
* Duplicate detection, file organization & Smart Playlist generation
