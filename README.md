# Bandcamp Persistent Hybrid Player

> **A persistent Bandcamp listening experience with a full-featured
> cross-platform Studio Deck.**

Bandcamp Persistent Hybrid Player (BCH Player) started life as a
userscript to keep music playing while browsing Bandcamp. It has since
grown into a complete desktop listening environment for Linux, Windows,
and macOS that pairs seamlessly with Bandcamp while also supporting
local music libraries.

Use it as:

-   **A browser userscript** for persistent Bandcamp playback.
-   **A desktop application** with Studio Deck, Media Library, EQ,
    ReplayGain, visualizers, local playback, tagging, and more.

**Current versions**

-   **Desktop Studio Deck:** `3.5.0`
-   **Bundled userscript:** `1.6.1`

## What it does

BCH Player keeps your music playing while you browse Bandcamp, maintains
a shared playback state across tabs and the desktop app, and adds the
kind of features normally found in dedicated desktop music players.

Highlights include:

-   Persistent Bandcamp playback
-   Frameless Studio Deck
-   10-band Equalizer with Genre Auto-EQ
-   Winamp skin (`.wsz`) and preset (`.eqf`) support
-   ReplayGain, gapless playback, and crossfade
-   Embedded and synced lyrics
-   Cached waveform scrubber
-   Built-in visualizers and native projectM support
-   Local music playback
-   M3U playlists
-   Winamp-style Media Library
-   MusicBrainz auto-tagging
-   Automatic file organization
-   Native system media controls
-   Tray integration, notifications, global shortcuts
-   In-app userscript updates

------------------------------------------------------------------------

## Features

Whether you're listening through Bandcamp, your own music library, or both, BCH Player is designed to keep playback uninterrupted while adding the kinds of features normally found in dedicated desktop music players.

---

## Persistent Playback

Bandcamp was never designed to keep playing while you browse. BCH Player fixes that.

It maintains a single playback session while you move between artists, albums, tracks, Discover, Collection, Fan Feed, and player pages, allowing you to keep exploring music without constantly restarting playback.

Features include:

- A single persistent Bandcamp stream across supported pages.
- Automatic track detection on album, track, Discover, Collection, Fan Feed, and player pages.
- Intelligent preloading of upcoming tracks before the current track finishes.
- Automatic refresh of expired Bandcamp streaming URLs.
- Standard Bandcamp play statistics are preserved by sending the normal play request after 12 seconds of playback.
- Queue, shuffle, repeat, saved mixes, and playback state remain synchronized across compatible browser tabs and the desktop Studio Deck.

---

# Studio Deck (Desktop)

The desktop application includes a frameless Studio Deck designed for everyday listening. While Bandcamp remains the source for discovery and streaming, Studio Deck provides the controls, playback features, and desktop integration expected from a modern music player.

## Window Modes

Studio Deck adapts to however you like to work.

Available window modes include:

- Always-on-top pinning.
- Compact Windowshade mode (double-click the title bar).
- Hide to the system tray or menu bar while playback continues uninterrupted.
- Automatic window resizing as drawers such as the Media Library are opened or closed.

---

## Winamp Skin Support

Studio Deck supports classic Winamp skins.

Click **SKIN**, or simply drag and drop any compatible `.wsz` skin onto the deck. BCH Player imports the skin's `pledit.txt` color palette into Studio Deck's CSS theme and applies its 24-color `viscolor.txt` gradient directly to the built-in Spectrum, Mirror, and Oscilloscope visualizers.

Right-click **SKIN** at any time to restore the default appearance.

---

## 10-Band Equalizer & Auto-EQ

Studio Deck includes a full 10-band equalizer with a built-in soft peak limiter.

Features include:

- Enable or disable the equalizer instantly.
- Built-in presets.
- Unlimited custom presets.
- Per-album EQ pinning.
- Genre-based Auto-EQ with token-aware multi-genre matching.
- Custom Auto-EQ overrides.
- Live Media Library genre lookup.
- Import classic Winamp `.eqf` presets using either the import button or drag-and-drop.
- Export or import complete EQ Packs (`.json`) containing custom presets, album pins, and genre rules.

---

## Lyrics

Press `Ctrl+Y` (`Cmd+Y` on macOS) or click **LYRICS** beside **LIBRARY** to open the Lyrics Drawer.

Studio Deck reads lyrics from embedded tags including:

- `USLT`
- `LYRICS`
- `UNSYNCEDLYRICS`
- `©lyr`

It also detects sibling `.lrc` files automatically.

When synchronized lyrics are available:

- The current line is highlighted during playback.
- Lyrics automatically scroll as the song progresses.
- Clicking any lyric line immediately seeks to that point in the track.

---

## Waveform Scrubber

Local audio automatically generates a 140-bar waveform that can be clicked or dragged for precise seeking.

Waveforms are generated using `ffmpeg` when available, with automatic fallback to Chromium's `decodeAudioData()` when it is not.

Generated peak data is cached in `waveform-cache.json` so future playback appears instantly without rebuilding the waveform.

---

## ReplayGain, Gapless Playback & Crossfade

Studio Deck supports both Track and Album ReplayGain playback modes, allowing your music to play at a consistent perceived loudness without modifying the source files.

Additional playback features include:

- Configurable ReplayGain preamp.
- Clip prevention.
- Gapless playback.
- Optional crossfade from 0–10 seconds.
- Audio output device selection through Deck Preferences (`Ctrl+P` / `Cmd+P`).

---

## Visualizers & projectM

Choose between several built-in visualizers, including:

- Spectrum
- Mirror
- Oscilloscope
- Optional Butterchurn

For users who prefer the classic MilkDrop experience, Studio Deck also supports native projectM integration.

On Linux, `install-projectm.sh` automatically detects and installs projectM when available, then routes the active PipeWire output monitor using `SDL_AUDIODRIVER=pulseaudio` together with `PULSE_SOURCE`.

---

## Local Audio & Playlists

Studio Deck is not limited to Bandcamp.

In addition to streaming from Bandcamp, it provides native playback for local music files, including:

- `.mp3`
- `.flac`
- `.ogg`
- `.oga`
- `.opus`
- `.wav`
- `.m4a`
- `.aac`
- `.webm`

Tracks can be added by dragging and dropping files or folders directly onto the deck, selecting them through the file picker, or importing existing M3U and M3U8 playlists.

Playlists can also be exported for use with other players.

# Media Library & Management

Studio Deck includes a built-in Winamp-inspired Media Library for managing local music alongside Bandcamp playback.

Open the library by clicking **LIBRARY** beside **QUEUE**, or press `Ctrl+L` (`Cmd+L` on macOS).

---

## Automatic Library Management

Point BCH Player at one or more music folders and it keeps the library up to date automatically.

Features include:

- Watch one or more root music folders.
- Incremental indexing using modification time (`mtime`) and file size.
- Live filesystem monitoring through `fs.watch`.
- Metadata stored in `library-index.json` for fast startup and efficient rescanning.

Instead of rebuilding the entire library every launch, BCH Player updates only what has changed.

---

## Library Browser

Browse your collection using a familiar three-pane layout:

- **Artists**
- **Albums**
- **Tracks**

A built-in full-text search filters the library instantly, while standard desktop selection behavior makes working with large collections feel natural.

Supported selection methods include:

- Single click
- `Ctrl+Click`
- `Shift+Click`

Click **☷ View** to customize the display.

Available options include:

- Compact
- Normal
- Comfortable

Optional columns can be shown or hidden individually:

- Artist
- Genre
- Year
- Bitrate
- Duration
- Format
- Plays
- ReplayGain dB

---

## Tag Editing & Cover Art

Studio Deck includes both individual and batch editing for supported audio formats using **Python 3** and **mutagen**.

Supported formats include:

- MP3
- FLAC
- Ogg
- Opus
- M4A

Edit a single track or apply changes across an entire album, artist, or custom multi-track selection.

Supported operations include:

- Artist
- Album
- Album Artist
- Title
- Genre
- Track numbers
- Disc numbers
- Year
- Embedded artwork

Changes are written directly back to the source files while remaining synchronized with the Queue and Auto-EQ system.

---

## MusicBrainz Auto-Tagging

Need to clean up an album?

Right-click any album or track selection and choose:

**🔎 Auto-Tag via MusicBrainz...**

Studio Deck searches MusicBrainz, displays matching releases, previews tracklists and cover art, then lets you choose exactly which information should be written back to your files.

Artwork is retrieved through the Cover Art Archive when available.

---

## Automatic File Organization

Keeping a music library organized shouldn't require dozens of manual renames.

Choose:

**📁 Auto-Organize / Rename Files...**

from any Artist, Album, or track selection to preview a complete reorganization before making changes.

File and folder names are generated using customizable tokens such as:

```text
{artist}/{album}/{track} - {title}
```

Features include:

- Preview before committing changes.
- Automatic conflict detection.
- Move and rename operations.
- Automatic Media Library rescan after completion.

---

## ReplayGain Analysis

Calculate Track or Album ReplayGain directly from Studio Deck.

ReplayGain values are written back to supported files, allowing consistent playback both inside BCH Player and in other compatible music players.

---

## Smart Playlists

Create dynamic playlists based on your own rules instead of maintaining them by hand.

Smart Playlists update automatically as your library changes, making them ideal for large collections.

---

## M3U & M3U8 Playlist Management

Studio Deck automatically discovers playlists stored inside your watched folders.

From within the Media Library you can:

- Browse discovered playlists.
- Remove missing entries.
- Import existing playlists.
- Export playlists for use in other players.

---

## Duplicate Scanner

Large music collections inevitably accumulate duplicates.

The built-in Duplicate Scanner helps identify them using either:

- Exact file hashes.
- Matching metadata.

This makes it easy to locate redundant copies while preserving the version you actually want to keep.

# System Integration

Studio Deck integrates directly with your operating system so playback behaves like a native media player instead of just another browser window.

## Native Media Controls

BCH Player exposes playback controls and metadata through your platform's native media APIs:

- **Linux:** MPRIS2
- **Windows:** SMTC (System Media Transport Controls)
- **macOS:** Now Playing

This includes:

- Track title, artist, and album information.
- Album artwork, including `data:`-encoded artwork for local files so KDE Plasma's Media Player widget and lock screen always display cover art correctly.
- Live playback position through `setPositionState`.
- Native play, pause, previous, next, and seek controls.

---

## Desktop Integration

Studio Deck also provides:

- Dynamic browser tab titles while music is playing.
- System tray (or menu bar) integration.
- Desktop notifications.
- Global keyboard shortcuts.
- Automatic sleep blocking while playback is active.

The goal is simple: once playback starts, BCH Player should behave like a desktop music player regardless of whether your music is coming from Bandcamp or your local library.

---

# Desktop Application

Studio Deck is available for Linux, Windows, and macOS.

## Requirements

### Operating System

Supported platforms:

- Linux (tested on Nobara with KDE Plasma under both Wayland and X11)
- Windows 10 / 11
- macOS 12+

### Node.js

A current LTS release of **Node.js** and **npm** is required to run or build the application.

### Python & mutagen

Several Media Library features rely on **Python 3** together with the **mutagen** library, including:

- Media Library indexing
- Lyrics reading
- ReplayGain writing
- Tag editing
- Cover art editing

Install `mutagen` using your platform's package manager or Python package installer.

#### Linux (Nobara / Fedora)

```bash
sudo dnf install python3-mutagen
```

#### Linux (Ubuntu / Debian)

```bash
sudo apt install python3-mutagen
```

#### Linux (Arch)

```bash
sudo pacman -S python-mutagen
```

#### Windows

Install Python from **python.org**, making sure **Add python.exe to PATH** is enabled during installation, then run:

```bash
py -m pip install mutagen
```

#### macOS

```bash
brew install python
pip3 install mutagen
```

---

### Optional: FFmpeg

`ffmpeg` is recommended for extremely fast waveform generation, particularly when working with large lossless files.

If `ffmpeg` is unavailable, BCH Player automatically falls back to Chromium's built-in `decodeAudioData()` implementation.

No additional configuration is required.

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

```bash
npm run install-projectm
```

Automatically installs and configures projectM where supported.

```bash
npm run start:x11
```

Forces X11 instead of Wayland.

---

## Windows

```bash
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check
npm start
```

If you want to use native projectM visualizations, point **projectmBin** to your projectM executable (Steam or standalone) from the Visualizer Settings dialog (`Alt+V`).

---

## macOS

```bash
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check
npm start
```

Additional setup:

- Grant **Accessibility** permission under **System Settings → Privacy & Security** so global keyboard shortcuts can function correctly.
- To use projectM with system audio, configure a virtual loopback device (such as BlackHole) through **Audio MIDI Setup**.

---

# Building Native Installers

Standalone installers can be generated using **electron-builder**.

Artifacts are written to the `dist/` directory.

```bash
npm install
npm run dist:linux
npm run dist:win
npm run dist:mac
```

Generated packages include:

- **Linux:** AppImage and RPM
- **Windows:** NSIS installer and Portable build
- **macOS:** DMG and ZIP

# Keyboard Shortcuts

Studio Deck is designed to be driven from the keyboard just as easily as the mouse.

| Shortcut | Action |
|-----------|--------|
| `Space` | Play / Pause |
| `[` / `]` | Previous / Next Track |
| `S` | Toggle Shuffle |
| `R` | Toggle Repeat |
| `M` | Mute |
| `E` | Toggle 10-band Equalizer |
| `L` | Toggle Queue Drawer |
| `Ctrl+L` (`Cmd+L`) | Toggle Media Library |
| `Ctrl+Y` (`Cmd+Y`) | Toggle Lyrics Drawer |
| `Ctrl+P` (`Cmd+P`) | Open Deck & Library Preferences |
| `J` | Jump to Current Track |
| `V` | Cycle Visualizers |
| `Alt+V` | Open Visualizer & projectM Settings |
| Drag & Drop `.wsz` | Import Winamp Skin |
| Drag & Drop `.eqf` | Import Winamp EQ Presets |
| Right-click **SKIN** | Restore Default Theme |
| Double-click Title Bar | Toggle Windowshade Mode |

---

# Configuration

Studio Deck stores its configuration inside Electron's standard `userData` directory.

## Configuration Locations

**Linux**

```text
~/.config/bandcamp-hybrid-desktop/
```

**Windows**

```text
%APPDATA%\bandcamp-hybrid-desktop\
```

**macOS**

```text
~/Library/Application Support/bandcamp-hybrid-desktop/
```

---

## Configuration Files

The following files are maintained automatically by BCH Player.

| File | Purpose |
|------|---------|
| `gm-store.json` | Playback queues, saved mixes, user preferences, EQ presets, Auto-EQ rules, album pins, and update metadata. |
| `library-index.json` | Media Library database, watched folders, indexed metadata, play statistics, Smart Playlists, and discovered playlists. |
| `waveform-cache.json` | Cached waveform peak data used by the Waveform Scrubber for instant redraws. |
| `desktop-settings.json` | Desktop-specific settings including projectM paths and global shortcut assignments. |
| `window-state.json` | Window sizes, positions, drawer state, and panel preferences. |
| `BCH_Player.js` | User-installed userscript override downloaded from GitHub. |

Most users will never need to edit these files manually, but they're stored in plain formats for backup and troubleshooting.

---

# Browser Userscript

Don't need the desktop application?

BCH Player is also available as a standalone userscript that provides persistent playback directly inside your browser.

## Installation

1. Install **Violentmonkey**, **Tampermonkey**, or **Greasemonkey**.
2. Open `BCH_Player.js`.
3. Confirm installation.
4. Visit Bandcamp and start listening.

Default playback shortcuts include:

- `Alt+P` — Play / Pause
- `Alt+[` — Previous Track
- `Alt+]` — Next Track
- `Alt+M` — Mute
- `Alt+S` — Shuffle
- `Alt+R` — Repeat

---

# Privacy

BCH Player is designed to work locally.

It does **not** collect analytics, telemetry, usage statistics, or any other tracking data.

## Network Access

Network requests are limited to the services required for normal operation.

### Always

- Bandcamp (`bandcamp.com`)
- Bandcamp media servers (`*.bcbits.com`)
- GitHub (`raw.githubusercontent.com`) for update checks

### Only When You Request It

When using **Auto-Tag via MusicBrainz**, BCH Player also communicates with:

- `musicbrainz.org`
- `coverartarchive.org`

No MusicBrainz requests are made unless you explicitly invoke Auto-Tag.

## Local Processing

Everything else happens entirely on your own machine, including:

- Media Library indexing
- Lyrics reading
- Waveform generation
- ReplayGain analysis
- Tag editing
- Cover art editing
- Duplicate detection
- File organization
- Smart Playlist generation

Your music library stays exactly where it belongs: on your computer.
