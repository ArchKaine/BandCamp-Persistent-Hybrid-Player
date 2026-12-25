```markdown
# Bandcamp Persistent Hybrid Player

A persistent Bandcamp listening experience and local Linux desktop Studio Deck, available as either a browser userscript or an Electron desktop application.

- **Desktop Studio Deck:** 3.4.0
- **Bundled userscript:** 1.6.1

The desktop app pairs the BCH Player on Bandcamp pages with a frameless **Studio Deck** featuring a 10-band EQ, built-in visualizers and `projectM` integration, local lossless/lossy playback, M3U playlists, a Winamp-style watched Media Library with batch tag/cover-art editing, tray controls, desktop shortcuts, sleep blocking, track notifications, and in-app script updates.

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

- **Window modes:** Always-on-top pin toggle, compact double-click **Windowshade** mode, tray hiding (keeps audio playing), and dynamic window resizing when toggling the Media Library.
- **10-band Equalizer:** Toggleable 10-band EQ with a soft peak limiter to prevent clipping on boosted bands, plus built-in and custom saved presets.
- **Visualizers & `projectM`:** Built-in Spectrum, Mirror, and Oscilloscope modes (plus optional Butterchurn), alongside auto-detected and auto-installable native **projectM** (MilkDrop) support via `install-projectm.sh` (4.x source builder, Nobara RPM, Flatpak, or Steam) and quick access to `qpwgraph` for PipeWire routing.
- **Local audio & playlists:** Native playback for `.mp3`, `.flac`, `.ogg`, `.oga`, `.opus`, `.wav`, `.m4a`, `.aac`, and `.webm` files via drag-and-drop, file/folder pickers, or M3U/M3U8 import and export.

### Media Library & Management (Desktop)

Click **LIBRARY** next to **QUEUE** or press `Ctrl+L` to open the built-in Winamp-style Media Library (`library-manager.js`, `library-ui.js`, `library-ui.css`):

- **Watched folders & incremental indexing:** Add one or more root music folders (e.g., `~/Music`). Tracks are indexed into `~/.config/bandcamp-hybrid-desktop/library-index.json` using `mtime` and file size so rescans only inspect new or modified files, with live `fs.watch` updates.
- **3-pane browser (Artists → Albums → Tracks):** Filter by artist and album with instant full-text search across title, artist, album, genre, year, and codec. Supports `Click`, `Ctrl+Click`, and `Shift+Click` multi-selection.
- **Dynamic window resizing:** Opening the **LIBRARY** drawer automatically expands the deck window to fit the 3-pane browser (clamped to the active display's work area), restores your previous bounds when closed, respects Windowshade mode, and includes a draggable top resize handle.
- **Queue-safe playback & context menus:** Double-click any track to play, or right-click any **Track**, **Album**, or **Artist** for **Play Now**, **Play Next** (inserts immediately after the current track), **Add to Queue**, **Export M3U8**, **Reveal in Folder**, and **Move to Trash**.
- **Play statistics & built-in views:** Playback events automatically track `playCount`, `lastPlayedAt`, and `addedAt`, powering **All Tracks**, **Recently Added**, **Most Played**, **Recently Played**, and **Never Played** views.
- **Smart Playlists & M3U8 discovery:** Ships with default rules (**Lossless (FLAC/WAV)**, **Added Last 30d**, **Heavy Rotation (3+)**) and a **+ Smart** builder to save custom filters by keyword, genre, codec, minimum plays, and age in days. The **M3U Playlists** tab automatically discovers `.m3u` / `.m3u8` files in watched folders and `~/.config/bandcamp-hybrid-desktop/playlists`.
- **Single & batch tag / cover-art editor:** Powered by `python3` + `mutagen` for safe metadata writes across MP3, FLAC, Ogg/Opus, and M4A. Edit Title, Artist, Album, Genre, Year, Track #, and embedded cover art (replace or remove) on individual tracks, or right-click an **Album**, **Artist**, or multi-track selection to batch-apply shared tags and artwork without overwriting individual track titles or numbers.
- **Library hygiene & duplicate scanner:** One-click **Prune Missing** removes dead file paths from the index. The **Duplicates** tab flags both exact content matches (file size + partial SHA-1 hash) and metadata duplicates (same normalized Artist + Title) with direct Play, Reveal, and Move to Trash actions.

### Persistent player bar (Userscript)

The Shadow DOM player bar on Bandcamp pages includes artwork, track and album details, elapsed/duration time, scrubbing, volume, mute, playback speed, queue controls, discography controls, mini-player controls, collapse, and close actions.

| Control | Action |
| --- | --- |
| `▶` / `❚❚` | Play, pause, or resume |
| `⏹` | Pause and rewind to `0:00` |
| `⏮` | Restart after 4 seconds, otherwise go to the previous track |
| `⏭` | Go to the next track |
| `-10s` / `+10s` | Seek backward or forward 10 seconds |
| `🔀` | Shuffle upcoming tracks or restore original order |
| `🔁` / `🔂` | Cycle Repeat Off, Repeat All, and Repeat One |
| `Scrubber` | Seek within the current track |
| `🔊` / `🔇` | Mute or unmute |
| `1.0x` / `1.25x` / `1.5x` / `0.75x` | Change playback speed |
| `💿 Discog` | Load or cancel an artist discography queue |
| `+ Queue` | Append an album or track to the active queue |
| `☰` | Open or close the queue and saved-mixes drawer |
| `⧉` | Open or dock the mini-player |
| `▼` / `▲` | Collapse or expand the player |
| `✕` | Stop playback and clear the persistent session |

Collapsed mode keeps artwork, status, track details, play/pause, next, expand, and close controls visible.

### Queue and playlists

- View grouped album and track queues with track count and remaining runtime.
- Click any track to play it immediately or use **Jump** (`J`) to locate tracks quickly.
- Shuffle without interrupting the active track.
- Drag queue rows or use the arrow buttons to reorder tracks.
- Remove individual tracks or clear everything queued after the current track.
- Append Bandcamp releases with `+ Queue`, or drop local audio files, folders, and `.m3u` / `.m3u8` playlists directly onto the deck.
- Save, load, and delete local named mixes (shared between the Studio Deck and Bandcamp userscript).
- Import and export `.m3u` / `.m3u8` playlists.

### Discography playback

On artist subdomains, `💿 Discog` and `▶ Play Discography` scan the artist `/music` page and embedded release data.

The queue builder:

1. Collects album and track URLs from the music grid.
2. Fetches up to three releases concurrently.
3. Starts playback from the first returned batch.
4. Appends later releases as the scan continues.
5. Removes duplicate tracks.

Discography scanning can be cancelled with the same button. This mode is unavailable on the main `bandcamp.com` host.

### 16:9 mini-player

- In Chromium browsers, uses Document Picture-in-Picture for an always-on-top floating player.
- In other browsers, falls back to a detached popup window.
- In Electron, the Studio Deck remains linked to the active queue and playback state and can dock back to the Bandcamp browser window.
- Desktop window dimensions are remembered.

The browser or Electron process must remain available for audio playback.

### Navigation and appearance

- Same-origin Bandcamp links are loaded into the current page without interrupting playback.
- Browser history, Back, and Forward navigation remain available.
- Links to downloads, checkout, login, cart, and external destinations use normal browser navigation.
- Fragment links scroll to matching page elements.
- The player derives readable backgrounds, text, borders, accents, and muted colors from the active Bandcamp page.
- Theme changes update both docked and detached player surfaces.

### System integration

The desktop wrapper and userscript integrate with browser or operating-system controls:

- Media Session metadata, play/pause, previous/next, and seek actions
- Dynamic tab titles while a track is playing
- Desktop tray controls and a system tray tooltip
- Desktop track-change notifications
- Global keyboard shortcuts
- Sleep blocking while playback is active
- A native right-click menu in Electron

Available browser Media Session controls depend on the browser and operating system.

## Desktop App

### Requirements

- Linux (tested on Nobara / KDE Plasma Wayland & X11) or another platform supported by Electron
- Node.js and npm
- Electron dependencies installed with `npm install`
- Python 3 + `mutagen` for Media Library tag indexing and tag/cover-art editing:
  - **Nobara / Fedora:** `sudo dnf install python3-mutagen`
  - **Other distros / pip:** `pip install mutagen`
- Network access to Bandcamp and GitHub (for streaming and update checks)

### Install and run

```bash
cd BandCamp-Persistent-Hybrid-Player
npm install
npm run check
npm run install-launcher
npm start
```

Optional: install or build native `projectM` visualizer support:

```bash
npm run install-projectm
```

Launch **Bandcamp Persistent Player** from the KDE application menu, or use `npm start`.

To force X11 instead of Wayland:

```bash
npm run start:x11
```

The desktop wrapper uses the reverse-DNS desktop name `io.github.archkaine.BandcampPlayer.desktop` for consistent Wayland icon grouping, notification attribution, and KDE GlobalShortcuts identity.

### Desktop tray options

The tray menu provides playback controls, a now-playing label, Show Bandcamp, Studio Deck toggling, update checks, quit, and **Desktop Options**:

- Prevent Sleep While Playing
- Track-Change Notifications
- Global Shortcuts
- Edit `desktop-settings.json`
- Reload Desktop Settings
- Open Config Folder

### Global shortcuts

Desktop shortcuts use `Ctrl+Alt` combinations by default so ordinary media-page shortcuts are not hijacked:

| Action | Default |
| --- | --- |
| Play / Pause | `Ctrl+Alt+P` |
| Previous Track | `Ctrl+Alt+Left` |
| Next Track | `Ctrl+Alt+Right` |
| Mute / Unmute | `Ctrl+Alt+M` |
| Stop | `Ctrl+Alt+X` |
| Toggle Studio Deck | `Ctrl+Alt+D` |
| Show / Hide Bandcamp Browser | `Ctrl+Alt+B` |
| Launch / Close `projectM` | `Ctrl+Alt+V` |

Shortcuts can be customized in `desktop-settings.json` and KDE System Settings on Wayland.

### Studio Deck & Library shortcuts

Active when the Studio Deck window has focus (outside text inputs):

| Shortcut / Action | Behavior |
| --- | --- |
| `Space` | Play / Pause |
| `[` / `]` | Previous / Next track |
| `S` | Toggle Shuffle / Restore order |
| `R` | Cycle Repeat (Off / All / One) |
| `M` | Mute / Unmute |
| `E` | Toggle 10-band Equalizer |
| `L` | Toggle Queue drawer |
| `Ctrl+L` | Toggle Media Library drawer (auto-resizes window) |
| `J` | Jump to track |
| `V` / `Alt+V` | Cycle visualizer mode / Open visualizer & `projectM` settings |
| `Double-Click` title bar | Toggle compact Windowshade mode |
| `Ctrl+Click` / `Shift+Click` (Library) | Multi-select tracks for batch queueing or batch tagging |
| `Right-Click` Artist / Album / Track (Library) | Open context menu (Play Now, Play Next, Queue, Batch Edit Tags, Export M3U8, Reveal, Trash) |
| `Esc` | Close open context menus |

### Right-click menu (Bandcamp browser)

Bandcamp pages in the Electron browser window include:

- Open Link in Browser
- Copy Link
- Cut / Copy / Paste / Select All
- Back
- Forward
- Reload
- Inspect Element

### Desktop configuration

The desktop app stores persistent data in Electron's `userData` directory. On Linux, that is typically `~/.config/bandcamp-hybrid-desktop/`:

| File | Purpose |
| --- | --- |
| `gm-store.json` | Queues, preferences, saved mixes, EQ presets, and update metadata |
| `library-index.json` | Watched folders, indexed track metadata, play stats, discovered M3U playlists, and custom smart playlists |
| `desktop-settings.json` | Desktop toggles, visualizer/projectM paths, and custom global shortcut accelerators |
| `window-state.json` | Main browser and Studio Deck window dimensions and panel preferences |
| `BCH_Player.js` | User-downloaded script override installed from GitHub |

The package name remains `bandcamp-hybrid-desktop`, so upgrades reuse existing login cookies, mixes, library indexes, and desktop configuration. Wayland window-position coordinates are intentionally not saved.

### Project files

| File | Role |
| --- | --- |
| `main.js` | Electron main process, tray, global shortcuts, local audio/M3U handlers, `projectM` integration, and Bandcamp bridge |
| `deck.html` / `deck.js` / `deck.css` | Frameless Studio Deck UI, audio engine, 10-band EQ, visualizer canvas, and queue drawer |
| `deck-preload.js` | Context bridge exposing deck, EQ, `projectM`, and Media Library IPC APIs |
| `library-manager.js` | Main-process folder watcher, incremental `mutagen` scanner, duplicate detector, M3U discovery, smart playlist store, tag/art writer, and dynamic window layout IPCs |
| `library-ui.js` / `library-ui.css` | Renderer 3-pane library browser, smart views, context menus, single/batch tag editor modals, and resize handle |
| `BCH_Player.js` | Bundled Bandcamp userscript |
| `preload.js` / `gm-shim.js` | Userscript GM_* storage and XHR bridge for the Electron Bandcamp browser |
| `install-launcher.sh` | Installs the `.desktop` launcher and icon on Linux |
| `install-projectm.sh` | Auto-detects or installs `projectM` (4.x builder, Nobara RPM, Flatpak, or Steam) |

## Userscript Installation

1. Install a userscript manager:
   - [Tampermonkey](https://www.tampermonkey.net/)
   - [Violentmonkey](https://violentmonkey.github.io/)
   - [Greasemonkey](https://www.greasespot.net/)
2. Open [BCH_Player.js](https://raw.githubusercontent.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/main/BCH_Player.js) and confirm installation.
3. Open Bandcamp and start a track.

The userscript runs on `*.bandcamp.com` and `bandcamp.com`.

## Keyboard Shortcuts (Userscript)

Userscript shortcuts require focus outside text inputs, text areas, selects, and content-editable elements:

| Shortcut | Action |
| --- | --- |
| `Alt+P` | Play or pause |
| `Alt+[` | Previous track or restart current track |
| `Alt+]` | Next track |
| `Alt+M` | Mute or unmute |
| `Alt+S` | Toggle shuffle |
| `Alt+R` | Cycle repeat mode |

## Updates

The userscript checks the `@version` header in `BCH_Player.js` on GitHub at most once every six hours. Update checks:

- Are shared across compatible tabs and desktop windows
- Run in the background without reloading open pages
- Avoid the last 15 seconds before track completion
- Show an in-player `⬆ vX.Y.Z` badge when a newer version is available
- Open the raw script URL on click
- Are dismissible for the current version with `Shift+Click`

The desktop tray can check for updates manually. An available userscript update can be downloaded into the desktop config folder and applied by reloading the active player window.

The desktop prefers a newer external `BCH_Player.js` in `userData` over the bundled copy; a bundled copy supersedes an older external copy.

## Session and Storage

The userscript permanently stores state under unversioned GM storage keys:

- `bc_persistent_player_state`
- `bc_persistent_player_prefs`
- `bc_persistent_saved_mixes`
- `bc_persistent_update_meta`

Stored state includes the queue, original order, current track, playback position, playing state, shuffle and repeat modes, playback ownership, discography mode, and track metadata.

Legacy versioned storage keys (`_v1` through `_v4`) are migrated automatically.

Active state:

- Is discarded after 4 hours of inactivity.
- Is synchronized across open Bandcamp tabs and desktop windows.
- Hands off ownership when playback resumes in another tab or Studio Deck.
- Replaces duplicate streams with UI synchronization instead of starting a second stream.
- Is cleared when the player is closed or cleared.

Volume, mute, playback speed, collapsed state, saved mixes, and update metadata are stored separately.

## Privacy and Network

The software does not send player state or analytics to third-party services. It connects only to:

- `bandcamp.com`
- `*.bandcamp.com`
- `*.bcbits.com`
- `raw.githubusercontent.com`

Network activity is limited to Bandcamp page and release loading, signed audio streams, release refreshes, Bandcamp play-stat requests, and script update checks. Local library indexing, play counts, and tag/art editing happen entirely offline on your machine.

Queues, preferences, mixes, library indexes, and update metadata remain local to the userscript manager or Electron config directory.

## Browser and Desktop Limitations

- Modern browsers may block autoplay after a cold page load. The player shows **Resume** and waits for a trusted pointer, keyboard, or wheel action.
- Chromium provides Document Picture-in-Picture; browsers without it use a popup fallback.
- Linux desktop sleep blocking, shortcuts, notifications, tray behavior, and Wayland integration vary by desktop environment.
- Recursive `fs.watch` on large Linux music trees may hit the default inotify watch limit; if live updates stop detecting new files, raise `fs.inotify.max_user_watches` or click **Rescan**.
- Discography loading requires public releases and normal Bandcamp access.
- Stream, copy-protection, or availability restrictions belong to Bandcamp and cannot be overridden.
- Cross-tab synchronization depends on userscript-manager or Electron storage and may not work across isolated browser profiles.
- Global shortcuts may fail to register when already used by another application or desktop environment.

## Troubleshooting

**The player does not appear**

- Confirm the userscript is enabled for `bandcamp.com`.
- Reload Bandcamp after installing or updating.
- In the desktop app, verify that `BCH_Player.js` exists in the app directory or Electron config folder and run `npm run check`.

**Media Library scan or tag editing fails**

- Confirm `python3` and `mutagen` are installed: `python3 -c "import mutagen; print(mutagen.version_string)"`.
- On Nobara/Fedora, install with `sudo dnf install python3-mutagen`.
- Ensure the audio files are writable by your user account before saving tag or cover-art changes.

**Playback does not start**

- Use **Resume** or click or press a key on the page once.
- Check Bandcamp's autoplay, battery, or privacy settings.

**A detached player does not open**

- Allow popups for `bandcamp.com`.
- In Chromium, close and reopen the mini-player if Picture-in-Picture support changed after a browser update.

**The desktop app does not remain in the tray**

- Verify that `icon.png` exists and a system tray is available in the desktop environment.
- Closing the main window hides it to tray when the tray exists; otherwise the app quits.

**The player is out of sync**

- Use the same browser profile and userscript-manager storage.
- Reopen tabs after private/incognito isolation or storage changes.
- Confirm that state is less than 4 hours old.

**Discography loading fails**

- Use an artist subdomain with a public `/music` page.
- Reload if Bandcamp markup or embedded release data has changed.

**A track stream stops or skips**

- Allow the app to re-fetch the release and refresh its signed stream URL.
- Reload Bandcamp and start the track again if the refresh still fails.
```# Bandcamp Persistent Hybrid Player

A persistent Bandcamp listening experience available as either a userscript or a desktop Electron application.

- **Desktop wrapper:** 2.1.0
- **Bundled userscript:** 1.6.1

The desktop app runs the same BCH Player on Bandcamp pages and adds tray controls, desktop shortcuts, sleep blocking, track notifications, remembered window sizes, and in-app script updates.

## Features

### Persistent playback

- Keeps one Bandcamp stream active while browsing and moving between artist subdomains.
- Identifies tracks from album, track, Discover, Collection, Fan Feed, and player pages.
- Preloads the next track as the current track approaches completion.
- Re-fetches release pages and refreshes expired Bandcamp stream URLs automatically.
- Sends Bandcamp's normal track play-stat request after 12 seconds of playback.
- Applies the same queue, shuffle, repeat, saved-mix, and playback state across compatible tabs and the desktop mini-player.

### Persistent player bar

The Shadow DOM player bar includes artwork, track and album details, elapsed/duration time, scrubbing, volume, mute, playback speed, queue controls, discography controls, mini-player controls, collapse, and close actions.

| Control | Action |
| --- | --- |
| `▶` / `❚❚` | Play, pause, or resume |
| `⏹` | Pause and rewind to `0:00` |
| `⏮` | Restart after 4 seconds, otherwise go to the previous track |
| `⏭` | Go to the next track |
| `-10s` / `+10s` | Seek backward or forward 10 seconds |
| `🔀` | Shuffle upcoming tracks or restore original order |
| `🔁` / `🔂` | Cycle Repeat Off, Repeat All, and Repeat One |
| `Scrubber` | Seek within the current track |
| `🔊` / `🔇` | Mute or unmute |
| `1.0x` / `1.25x` / `1.5x` / `0.75x` | Change playback speed |
| `💿 Discog` | Load or cancel an artist discography queue |
| `+ Queue` | Append an album or track to the active queue |
| `☰` | Open or close the queue and saved-mixes drawer |
| `⧉` | Open or dock the mini-player |
| `▼` / `▲` | Collapse or expand the player |
| `✕` | Stop playback and clear the persistent session |

Collapsed mode keeps artwork, status, track details, play/pause, next, expand, and close controls visible.

### Queue and playlists

- View grouped album and track queues with track count and remaining runtime.
- Click any track to play it immediately.
- Shuffle without interrupting the active track.
- Drag queue rows or use the arrow buttons to reorder tracks.
- Remove individual tracks or clear everything queued after the current track.
- Append releases from other artists with `+ Queue`.
- Save, load, and delete local named mixes.
- Jump directly to the current track in the drawer.

### Discography playback

On artist subdomains, `💿 Discog` and `▶ Play Discography` scan the artist `/music` page and embedded release data.

The queue builder:

1. Collects album and track URLs from the music grid.
2. Fetches up to three releases concurrently.
3. Starts playback from the first returned batch.
4. Appends later releases as the scan continues.
5. Removes duplicate tracks.

Discography scanning can be cancelled with the same button. This mode is unavailable on the main `bandcamp.com` host.

### 16:9 mini-player

- In Chromium browsers, uses Document Picture-in-Picture for an always-on-top floating player.
- In other browsers, falls back to a detached popup window.
- A desktop mini-window remains linked to the active queue and playback state.
- Closing or docking the mini-player returns playback control to an open Bandcamp window.
- Desktop detached-window dimensions are remembered.

The browser or Electron process must remain available for audio playback.

### Navigation and appearance

- Same-origin Bandcamp links are loaded into the current page without interrupting playback.
- Browser history, Back, and Forward navigation remain available.
- Links to downloads, checkout, login, cart, and external destinations use normal browser navigation.
- Fragment links scroll to matching page elements.
- The player derives readable backgrounds, text, borders, accents, and muted colors from the active Bandcamp page.
- Theme changes update both docked and detached player surfaces.

### System integration

The desktop wrapper and userscript integrate with browser or operating-system controls:

- Media Session metadata, play/pause, previous/next, and seek actions
- Dynamic tab titles while a track is playing
- Desktop tray controls and a system tray tooltip
- Desktop track-change notifications
- Global keyboard shortcuts
- Sleep blocking while playback is active
- A native right-click menu in Electron

Available browser Media Session controls depend on the browser and operating system.

## Desktop App

### Requirements

- Linux or another platform supported by Electron
- Node.js and npm
- Electron dependencies installed with npm
- Network access to Bandcamp and GitHub

On Nobara/KDE Linux, an application launcher can be installed with the included script.

### Install and run

```bash
cd bandcamp-hybrid-desktop-v2.1
npm install
npm run check
npm run install-launcher
npm start
```

Launch **Bandcamp Persistent Player** from the KDE application menu, or use `npm start`.

To force X11 instead of Wayland:

```bash
npm run start:x11
```

The desktop wrapper uses the reverse-DNS desktop name `io.github.archkaine.BandcampPlayer.desktop` for consistent Wayland icon grouping, notification attribution, and KDE GlobalShortcuts identity.

### Desktop tray options

The tray menu provides playback controls, a now-playing label, Show Bandcamp, mini-player toggling, update checks, quit, and **Desktop Options**:

- Prevent Sleep While Playing
- Track-Change Notifications
- Global Shortcuts
- Edit `desktop-settings.json`
- Reload Desktop Settings
- Open Config Folder

### Global shortcuts

Desktop shortcuts use `Ctrl+Alt` combinations by default so ordinary media-page shortcuts are not hijacked:

| Action | Default |
| --- | --- |
| Play / Pause | `Ctrl+Alt+P` |
| Previous Track | `Ctrl+Alt+Left` |
| Next Track | `Ctrl+Alt+Right` |
| Mute / Unmute | `Ctrl+Alt+M` |
| Stop | `Ctrl+Alt+X` |
| Toggle Mini-Deck | `Ctrl+Alt+D` |
| Show / Hide Main Window | `Ctrl+Alt+B` |

Shortcuts can be customized in `desktop-settings.json` and KDE System Settings on Wayland.

### Right-click menu

Bandcamp pages in the Electron windows include:

- Open Link in Browser
- Copy Link
- Cut / Copy / Paste / Select All
- Back
- Forward
- Reload
- Inspect Element

### Desktop configuration

The desktop app stores persistent data in Electron's `userData` directory. On Linux, that is typically `~/.config/bandcamp-hybrid-desktop/`:

| File | Purpose |
| --- | --- |
| `gm-store.json` | Queues, preferences, saved mixes, and update metadata |
| `desktop-settings.json` | Desktop toggles and custom global shortcut accelerators |
| `window-state.json` | Main and detached mini-window dimensions |
| `BCH_Player.js` | User-downloaded script override installed from GitHub |

The package name remains `bandcamp-hybrid-desktop`, so upgrades reuse the existing login cookies and desktop configuration. Wayland window-position coordinates are intentionally not saved.

## Userscript Installation

1. Install a userscript manager:
   - [Tampermonkey](https://www.tampermonkey.net/)
   - [Violentmonkey](https://violentmonkey.github.io/)
   - [Greasemonkey](https://www.greasespot.net/)
2. Open [BCH_Player.js](https://raw.githubusercontent.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/main/BCH_Player.js) and confirm installation.
3. Open Bandcamp and start a track.

The userscript runs on `*.bandcamp.com` and `bandcamp.com`.

## Keyboard Shortcuts

Userscript shortcuts require focus outside text inputs, text areas, selects, and content-editable elements:

| Shortcut | Action |
| --- | --- |
| `Alt+P` | Play or pause |
| `Alt+[` | Previous track or restart current track |
| `Alt+]` | Next track |
| `Alt+M` | Mute or unmute |
| `Alt+S` | Toggle shuffle |
| `Alt+R` | Cycle repeat mode |

## Updates

The userscript checks the `@version` header in `BCH_Player.js` on GitHub at most once every six hours. Update checks:

- Are shared across compatible tabs and desktop windows
- Run in the background without reloading open pages
- Avoid the last 15 seconds before track completion
- Show an in-player `⬆ vX.Y.Z` badge when a newer version is available
- Open the raw script URL on click
- Are dismissible for the current version with `Shift+Click`

The desktop tray can check for updates manually. An available userscript update can be downloaded into the desktop config folder and applied by reloading the active player window.

The desktop prefers a newer external `BCH_Player.js` in `userData` over the bundled copy; a bundled copy supersedes an older external copy.

## Session and Storage

The userscript permanently stores state under unversioned GM storage keys:

- `bc_persistent_player_state`
- `bc_persistent_player_prefs`
- `bc_persistent_saved_mixes`
- `bc_persistent_update_meta`

Stored state includes the queue, original order, current track, playback position, playing state, shuffle and repeat modes, playback ownership, discography mode, and track metadata.

Legacy versioned storage keys (`_v1` through `_v4`) are migrated automatically.

Active state:

- Is discarded after 4 hours of inactivity.
- Is synchronized across open Bandcamp tabs and desktop windows.
- Hands off ownership when playback resumes in another tab or mini-window.
- Replaces duplicate streams with UI synchronization instead of starting a second stream.
- Is cleared when the player is closed or cleared.

Volume, mute, playback speed, collapsed state, saved mixes, and update metadata are stored separately.

## Privacy and Network

The software does not send player state or analytics to third-party services. It connects only to:

- `bandcamp.com`
- `*.bandcamp.com`
- `*.bcbits.com`
- `raw.githubusercontent.com`

Network activity is limited to Bandcamp page and release loading, signed audio streams, release refreshes, Bandcamp play-stat requests, and script update checks.

Queues, preferences, mixes, and update metadata remain local to the userscript manager or Electron config directory.

## Browser and Desktop Limitations

- Modern browsers may block autoplay after a cold page load. The player shows **Resume** and waits for a trusted pointer, keyboard, or wheel action.
- Chromium provides Document Picture-in-Picture; browsers without it use a popup fallback.
- Linux desktop sleep blocking, shortcuts, notifications, tray behavior, and Wayland integration vary by desktop environment.
- Discography loading requires public releases and normal Bandcamp access.
- Stream, copy-protection, or availability restrictions belong to Bandcamp and cannot be overridden.
- Cross-tab synchronization depends on userscript-manager or Electron storage and may not work across isolated browser profiles.
- Global shortcuts may fail to register when already used by another application or desktop environment.

## Troubleshooting

**The player does not appear**

- Confirm the userscript is enabled for `bandcamp.com`.
- Reload Bandcamp after installing or updating.
- In the desktop app, verify that `BCH_Player.js` exists in the app directory or Electron config folder and run `npm run check`.

**Playback does not start**

- Use **Resume** or click or press a key on the page once.
- Check Bandcamp's autoplay, battery, or privacy settings.

**A detached player does not open**

- Allow popups for `bandcamp.com`.
- In Chromium, close and reopen the mini-player if Picture-in-Picture support changed after a browser update.

**The desktop app does not remain in the tray**

- Verify that `icon.png` exists and a system tray is available in the desktop environment.
- Closing the main window hides it to tray when the tray exists; otherwise the app quits.

**The player is out of sync**

- Use the same browser profile and userscript-manager storage.
- Reopen tabs after private/incognito isolation or storage changes.
- Confirm that state is less than 4 hours old.

**Discography loading fails**

- Use an artist subdomain with a public `/music` page.
- Reload if Bandcamp markup or embedded release data has changed.

**A track stream stops or skips**

- Allow the app to re-fetch the release and refresh its signed stream URL.
- Reload Bandcamp and start the track again if the refresh still fails.
