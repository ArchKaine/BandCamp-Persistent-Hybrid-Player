# Bandcamp Persistent Hybrid Player

A persistent Bandcamp listening experience and cross-platform desktop Studio Deck (Linux, Windows, and macOS), available as either a browser userscript or an Electron desktop application.

- **Desktop Studio Deck:** `3.5.0`
- **Bundled userscript:** `1.6.1`

The desktop app pairs the BCH Player on Bandcamp pages with a frameless Studio Deck featuring a 10-band Equalizer with genre-based Auto-EQ, Winamp `.wsz` skin and `.eqf` preset import, EQ Pack export/import, a Lyrics Drawer (embedded + synced `.lrc`), a cached Waveform Scrubber, ReplayGain support, built-in visualizers and projectM integration, local lossless/lossy playback, M3U playlists, a Winamp-style watched Media Library with single/batch tag editing, MusicBrainz auto-tagging, and file auto-organization, native system media controls (MPRIS2 / SMTC / Now Playing), tray controls, global shortcuts, sleep blocking, track notifications, and in-app script updates.

---

## Features

### Persistent playback

- Keeps one Bandcamp stream active while browsing and moving between artist subdomains.
- Identifies tracks from album, track, Discover, Collection, Fan Feed, and player pages.
- Preloads the next track as the current track approaches completion.
- Re-fetches release pages and refreshes expired Bandcamp stream URLs automatically.
- Sends Bandcamp's normal track play-stat request after 12 seconds of playback.
- Applies the same queue, shuffle, repeat, saved-mix, and playback state across compatible tabs and the desktop Studio Deck.

### Studio Deck (Desktop)

The Electron app includes a frameless desktop deck (`deck.html` / `deck.js`) designed for daily listening alongside Bandcamp:

- **Window modes:** Always-on-top pin toggle, compact double-click Windowshade mode, tray/menu-bar hiding (keeps audio playing), and dynamic window resizing when toggling the Media Library.
- **Winamp `.wsz` Skin Import:** Click **SKIN** or drag-and-drop any classic Winamp `.wsz` skin onto the deck to apply its `pledit.txt` palette to Studio Deck's CSS variables and its 24-color `viscolor.txt` gradient directly to the Spectrum, Mirror, and Oscilloscope visualizers. Right-click **SKIN** to reset back to default.
- **10-band Equalizer, Auto-EQ, `.eqf` & EQ Packs:** Toggleable 10-band EQ with a soft peak limiter, built-in and custom presets, per-album EQ pinning, **Genre-based Auto-EQ** (token-aware multi-genre matching, custom overrides, and live library lookup), **Winamp `.eqf` preset import** (button or drag-and-drop), and **Export/Import EQ Pack** (`.json` backup of custom presets, album pins, and genre rules).
- **Lyrics Drawer (`Ctrl+Y` / `Cmd+Y`):** Click **LYRICS** next to **LIBRARY** to view embedded lyrics (`USLT`, `LYRICS`, `UNSYNCEDLYRICS`, `©lyr`) or sibling `.lrc` files. Synced `.lrc` lyrics highlight and auto-scroll with playback, and clicking any line seeks directly to that timestamp.
- **Waveform Scrubber:** Local tracks automatically render a clickable/draggable 140-bar waveform scrubber (computed via `ffmpeg` when available, with automatic Chromium `decodeAudioData` fallback) and cache peaks to `waveform-cache.json` for instant redraws.
- **ReplayGain, Gapless & Crossfade:** Track and Album ReplayGain playback modes with configurable preamp and clip prevention, gapless transitions or configurable 0–10s crossfade, and audio output device selection in Deck Preferences (`Ctrl+P` / `Cmd+P`).
- **Visualizers & projectM:** Built-in Spectrum, Mirror, and Oscilloscope modes (plus optional Butterchurn), alongside native projectM (MilkDrop) support. On Linux, `install-projectm.sh` handles auto-detection/installation and automatically routes your active PipeWire output `.monitor` via `SDL_AUDIODRIVER=pulseaudio` + `PULSE_SOURCE`.
- **Local audio & playlists:** Native playback for `.mp3`, `.flac`, `.ogg`, `.oga`, `.opus`, `.wav`, `.m4a`, `.aac`, and `.webm` files via drag-and-drop, file/folder pickers, or M3U/M3U8 import and export.

### Media Library & Management (Desktop)

Click **LIBRARY** next to **QUEUE** or press `Ctrl+L` (`Cmd+L` on macOS) to open the built-in Winamp-style Media Library (`library-manager.js`, `library-ui.js`, `library-ui.css`):

- **Watched folders & incremental indexing:** Add one or more root music folders via **⚙ Settings** (`Ctrl+P`). Tracks are indexed into `library-index.json` using `mtime` and file size, with live `fs.watch` updates.
- **3-pane browser (Artists → Albums → Tracks) & Custom View:** Filter by artist and album with instant full-text search, `Click` / `Ctrl+Click` / `Shift+Click` multi-selection, and click **☷ View** to toggle **Compact / Normal / Comfortable** row density and show/hide optional columns (**Artist**, **Genre**, **Year**, **Bitrate**, **Duration**, **Format**, **Plays**, **ReplayGain dB**).
- **Single & batch tag / cover-art editor:** Powered by `python3` + `mutagen` across MP3, FLAC, Ogg/Opus, and M4A. Edit individual tracks or batch-apply shared tags and cover art across an Album, Artist, or multi-track selection with live sync back to the Queue and Auto-EQ.
- **MusicBrainz + Cover Art Archive Auto-Tagger:** Right-click any Album or track selection → **🔎 Auto-Tag via MusicBrainz...** to search releases, preview tracklists and front cover art, choose which fields to apply, and write clean tags and artwork directly to your files.
- **Auto-Organize / Batch Rename Files:** Right-click any Artist, Album, or track selection → **📁 Auto-Organize / Rename Files...** to preview and move/rename tracks using tokens like `{artist}/{album}/{track} - {title}` with conflict detection and automatic Library rescan.
- **ReplayGain scanning, Smart Playlists, M3U8 discovery & Duplicate scanner:** Calculate Track/Album ReplayGain, build custom Smart Playlists, browse discovered `.m3u8` files, prune missing entries, and resolve exact-hash or metadata duplicates.

### System integration

- **Native System Media Controls (MPRIS2 / SMTC / macOS Now Playing):** Exposes track metadata, `data:`-encoded local artwork (so KDE Plasma's Media Player widget and lock screen always show cover art), live seekbar position (`setPositionState`), and play/pause/skip/seek controls.
- Dynamic tab titles while a track is playing
- Desktop tray / menu-bar controls, notifications, global keyboard shortcuts, and sleep blocking while playback is active

---

## Desktop App

### Requirements

- **Operating System:** Linux (tested on Nobara / KDE Plasma Wayland & X11), Windows 10/11, or macOS 12+
- **Node.js (LTS) & npm**
- **Python 3 + `mutagen`** for Media Library indexing, Lyrics reading, ReplayGain writing, and tag/art editing:
  - **Linux (Nobara / Fedora):** `sudo dnf install python3-mutagen`
  - **Linux (Ubuntu / Debian):** `sudo apt install python3-mutagen`
  - **Linux (Arch):** `sudo pacman -S python-mutagen`
  - **Windows:** Install Python 3 from [python.org](https://www.python.org/downloads/) (enable **"Add python.exe to PATH"**), then run `py -m pip install mutagen`
  - **macOS:** `brew install python && pip3 install mutagen`
- **Optional:** `ffmpeg` on `PATH` for ultra-fast waveform scrubbing on large FLAC files (falls back to Chromium `decodeAudioData` automatically if absent).

### Install and run

#### Linux

```bash
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check
npm run install-launcher
npm start
```

Optional projectM installer: `npm run install-projectm`. Force X11: `npm run start:x11`.

#### Windows

```powershell
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check
npm start
```

Point `projectmBin` to a Windows projectM `.exe` (Steam or standalone) in Visualizer Settings (`Alt+V`) if desired.

#### macOS

```bash
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check
npm start
```

Grant **Accessibility** permission in **System Settings → Privacy & Security** for global shortcuts. For projectM system audio routing on macOS, use a virtual loopback device such as BlackHole in **Audio MIDI Setup**.

### Building Native Installers (`electron-builder`)

Package standalone installers into `dist/`:

```bash
npm install
npm run dist:linux   # AppImage + RPM
npm run dist:win     # NSIS installer (.exe) + Portable
npm run dist:mac     # DMG + ZIP
```

### Studio Deck & Library Shortcuts

| Shortcut / Action | Behavior |
| --- | --- |
| `Space` | Play / Pause |
| `[` / `]` | Previous / Next track |
| `S` / `R` / `M` | Shuffle / Repeat / Mute |
| `E` | Toggle 10-band Equalizer |
| `L` | Toggle Queue drawer |
| `Ctrl+L` (`Cmd+L`) | Toggle Media Library drawer |
| `Ctrl+Y` (`Cmd+Y`) | Toggle Lyrics drawer |
| `Ctrl+P` (`Cmd+P`) | Open Deck & Library Preferences |
| `J` | Jump to track |
| `V` / `Alt+V` | Cycle visualizer / Visualizer & projectM settings |
| Drop `.wsz` / `.eqf` | Import Winamp skin or EQ presets directly onto the deck |
| Right-click **SKIN** | Reset Winamp skin to default theme |
| Double-click title bar | Toggle compact Windowshade mode |

### Desktop Configuration

Stored in Electron's `userData` directory:
- **Linux:** `~/.config/bandcamp-hybrid-desktop/`
- **Windows:** `%APPDATA%\bandcamp-hybrid-desktop\`
- **macOS:** `~/Library/Application Support/bandcamp-hybrid-desktop/`

| File | Purpose |
| --- | --- |
| `gm-store.json` | Queues, preferences, saved mixes, EQ presets, Auto-EQ overrides/pins, and update metadata |
| `library-index.json` | Watched folders, indexed track metadata, play stats, M3U playlists, and smart playlists |
| `waveform-cache.json` | Cached waveform scrubber peaks for local audio files |
| `desktop-settings.json` | Desktop toggles, projectM paths, and global shortcut accelerators |
| `window-state.json` | Main browser and Studio Deck window dimensions and panel preferences |
| `BCH_Player.js` | User-downloaded script override installed from GitHub |

---

## Userscript Installation

1. Install Tampermonkey, Violentmonkey, or Greasemonkey.
2. Open `BCH_Player.js` and confirm installation.
3. Open Bandcamp and start a track (`Alt+P`, `Alt+[`, `Alt+]`, `Alt+M`, `Alt+S`, `Alt+R`).

---

## Privacy and Network

The player does not collect analytics or telemetry. Network requests are limited to Bandcamp (`bandcamp.com`, `*.bcbits.com`), GitHub update checks (`raw.githubusercontent.com`), and—only when you explicitly invoke **Auto-Tag via MusicBrainz**—`musicbrainz.org` and `coverartarchive.org`. All library indexing, lyrics reading, waveform decoding, ReplayGain analysis, and file organization run locally offline.
