# Bandcamp Persistent Hybrid Player

**Bandcamp Persistent Hybrid Player** is a userscript that adds a persistent, page-themed player bar to Bandcamp. It keeps one music stream running while you browse Bandcamp, shows the current track on the page and in your browser or operating system, supports whole-discography and cross-artist queue building, lets you shuffle, edit, and save playlists, and can detach into a floating mini-window.

**Current script version:** 1.5.0

## Install

1. Install a userscript manager in a supported desktop or mobile browser:
   - [Tampermonkey](https://www.tampermonkey.net/)
   - [Violentmonkey](https://violentmonkey.github.io/)
   - [Greasemonkey](https://www.greasespot.net/) (Firefox)
2. Open the direct userscript link:
   [Install or update the script](https://raw.githubusercontent.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/main/BCH_Player.js)
3. Confirm the installation in your userscript manager.
4. Open any `bandcamp.com` or artist subdomain page and play a Bandcamp track.

The script includes `@updateURL` and `@downloadURL` metadata pointing to `main/BCH_Player.js`, allowing compatible userscript managers to check for and install future releases automatically. It runs on `*.bandcamp.com` and `bandcamp.com`, moving or synchronizing the player across Bandcamp artist subdomains that share a compatible userscript manager storage area.

## Features

### Persistent playback

- Takes over Bandcamp's native audio stream after a track is started with a real user gesture.
- Neutralizes Bandcamp's native `<audio>` elements at the prototype level and uses a single active audio element, so only one Bandcamp track should play at a time.
- Keeps playing while you navigate within the same artist site or open another Bandcamp page.
- Uses Bandcamp's in-page album and contextual metadata to identify tracks from album, track, Discover, Collection, Fan Feed, and player surfaces.
- Prebuffers the next track once playback passes 55% (or within 30 seconds of the end) for quicker track-to-track transitions.
- Re-fetches the release page and refreshes stream URLs when a stream token has expired.
- Sends the normal lightweight Bandcamp play-stat request once a track reaches 12 seconds.

### Persistent player bar

The bottom player includes:

- **Album artwork**
- **Now playing or paused status** (including queue position and active shuffle or loop indicators)
- **Track title**
- **Artist and album**
- **Position and duration**
- **Track scrubber**
- **Shuffle toggle** (`🔀`)
- **Previous track** (`⏮`) and **Rewind 10s** (`-10s`)
- **Play/pause** (`▶` / `❚❚`) and **Stop** (`⏹`)
- **Forward 10s** (`+10s`) and **Next track** (`⏭`)
- **Repeat mode toggle** (`🔁` Off / `🔁` All / `🔂` One)
- **Mute/unmute** (`🔊` / `🔇`) and **Volume slider**
- **Playback speed toggle** (`1.0x`, `1.25x`, `1.5x`, `0.75x`)
- **Discography control** (`💿 Discog`)
- **Update badge** (`⬆ vX.Y.Z`, shown when a newer release is available on GitHub)
- **Track queue** (`☰`)
- **Detach control** (`⧉`)
- **Collapse control** (`▼` / `▲`)
- **Close control** (`✕`)

The player bar is isolated in a Shadow DOM so Bandcamp's CSS does not normally affect or overwrite it, and keystrokes inside player controls are shielded from Bandcamp's global page hotkeys.

### Automatic updates and update badge

- **Zero-stutter background updates:** When your userscript manager installs an update via `@updateURL` / `@downloadURL`, it writes the new version to extension storage in the background without reloading already-open tabs. Any music currently playing continues uninterrupted, and the updated script activates on your next page load or cross-subdomain navigation.
- **In-player update badge (`⬆ vX.Y.Z`):** The script checks the `@version` header of `BCH_Player.js` on GitHub at most once every 6 hours (shared across tabs via `GM_setValue`). Checks are delayed after page load and deferred if a track is within 15 seconds of ending so audio buffering is unaffected.
- **One-click install or dismiss:** When a newer version is found, a subtle `⬆ vX.Y.Z` pill appears in the player bar. Clicking it opens the raw script URL in a new tab so your userscript manager prompts to update without interrupting playback in your active tab; `Shift+Click` dismisses the badge for that version.

### Queue, randomization, and playlist editing

- **Queue drawer (`☰`):** Lists every track in the current release, discography, or custom queue, along with total track count and remaining runtime.
- **Album grouping:** For multi-album queues and discographies, tracks are grouped under album headings (and show per-track artist/album subtitles when shuffled or mixed across artists).
- **Direct playback & quick jump:** Click any queue entry to start that track immediately, or click **⌖ Current** in the drawer toolbar to scroll directly to the active track.
- **Shuffle & restore order (`🔀`):** Randomizes upcoming tracks using a Fisher-Yates shuffle while keeping the currently playing track anchored at the top so playback does not interrupt; toggling shuffle off restores the original track order.
- **Repeat modes (`🔁` / `🔂`):** Cycles between Repeat Off, Repeat All (loops the full queue), and Repeat One (loops the current track).
- **Drag-and-drop & button reordering:** Drag any row by its `⋮⋮` handle or use its **▲** / **▼** buttons to rearrange the queue.
- **Track removal & pruning:** Remove individual tracks with the row **✕** button, or click **🧹 Clear Up Next** to drop everything queued after the active track.
- **Cross-artist `+ Queue` button:** Album and track pages include a **+ Queue** button next to the release title so you can append releases from different artists into one continuous queue without interrupting the current song.
- **Local saved mixes:** Enter a mix name in the drawer toolbar and click **💾 Save** to store the current queue locally in userscript storage, then **Load** or delete (**🗑**) saved mixes later.
- **Previous/next behavior:**
  - **Previous (`⏮`):** Restarts the current track if more than 4 seconds have elapsed; otherwise moves to the previous track (or wraps to the end of the queue when Repeat All is enabled).
  - **Next (`⏭`):** Advances to the next track in the queue (or wraps to track 1 when Repeat All is enabled).
  - After the final track ends with Repeat Off, the player remains open in a paused state at the beginning of that track.

### Full-discography playback

On artist subdomains, the script provides a **💿 Discog** player button and a **▶ Play Discography** button near the artist header.

When started:

1. The script scans the artist's `/music` page.
2. It collects album and track release URLs from the music grid and the page's embedded `data-client-items` release data.
3. It fetches up to three releases at a time to build the queue.
4. Playback starts with the first track as soon as the first batch produces tracks.
5. More releases are appended while the remaining discography is scanned.
6. Duplicate track IDs are removed.

Click the discography button again while it is loading to cancel the scan. The button changes to a scan/cancel progress indicator while discography loading is in progress.

Discography mode is not available on the main `bandcamp.com` host.

### Detachable mini-window

Click **⧉** on the player bar to pop the player and queue out of the main page layout:

- **Chromium browsers (Document Picture-in-Picture):** Opens a floating, always-on-top mini-window above other windows using the same live `<audio>` element without interrupting playback. Closing the floating window docks the player back into the Bandcamp tab.
- **Firefox and other browsers (Popup fallback):** Opens a compact detached player window and transfers playback ownership through userscript storage, handing playback back to an open Bandcamp tab when the popup is closed.
- Because userscripts run inside the browser process, at least one browser window or detached player window must remain open for audio to continue.

### Page navigation

While a track is playing in a docked tab, normal same-origin links are fetched and inserted into the current Bandcamp page instead of performing a full reload. This keeps the persistent audio player uninterrupted.

The script:

- Updates browser history and supports Back/Forward navigation.
- Scrolls to the top for normal page changes.
- Scrolls to an element when the destination URL contains a matching fragment.
- Falls back to a normal browser navigation when a link is a download, checkout, login, logout, signup, cart, non-HTML response, or cross-origin target.
- Refreshes the artist discography button, `+ Queue` button, and page theme after same-origin navigation.

### Adaptive colors

The player reads the visible page colors and adapts to the current Bandcamp page:

- Player background
- Drawer background
- Text and muted-text colors
- Accent and accent-foreground colors
- Borders
- Hover states
- Album artwork tint

It calculates contrast and chooses readable text and accent colors. A muted version of the page color scheme is used for the queue and controls. Theme changes are observed and reapplied automatically across both the docked bar and a detached Picture-in-Picture window.

### Browser and operating-system controls

The script integrates with the browser [Media Session API](https://developer.mozilla.org/docs/Web/API/Media_Session_API) when available.

It provides:

- Track title, artist, album, and artwork metadata
- Playing/paused status
- Play action
- Pause action
- Previous-track action
- Next-track action
- Seek backward/forward (10 seconds) and direct seek actions
- A tab title such as `▶ Track — Artist | Page Title`
- Restoration of the original tab title when playback is paused or the player is closed

Available controls depend on the browser and operating system.

### Cross-tab and cross-subdomain session

The userscript stores player state, preferences, saved mixes, and update check timestamps under permanent, unversioned `GM_*` storage keys (`bc_persistent_player_state`, `bc_persistent_player_prefs`, `bc_persistent_saved_mixes`, and `bc_persistent_update_meta`), automatically migrating any data from legacy versioned keys (`_v1`–`_v4`) so script updates preserve your session seamlessly.

State includes:

- Track queue and original track order
- Current track
- Playback position
- Playing/paused state
- Discography, shuffle, and repeat modes
- Owner tab and handoff flag
- Last update time
- Track metadata

The script synchronizes state across open Bandcamp tabs, artist subdomains, and detached popup windows. If another tab owns active playback, a second tab updates its UI with the active song without starting a duplicate stream. The new active tab becomes playback owner when it starts or resumes playback.

Session behavior:

- State is ignored after 4 hours of inactivity.
- Volume, mute state, playback speed, collapsed state, saved mixes, and update check metadata are stored separately from active playback state.
- Page-hide events hand state to the next tab, detached popup, or restored session.
- A closed/cleared player removes the stored playback state.
- Browser and userscript-manager storage limitations can prevent synchronization in private or isolated browser contexts.

## Player controls

| Control | What it does |
| --- | --- |
| Play/Pause (`▶` / `❚❚`) | Starts, pauses, or resumes the persistent stream |
| Stop (`⏹`) | Pauses playback and rewinds the current track to `0:00` while keeping the queue loaded |
| Previous (`⏮`) | Restarts the current track after 4 seconds, or goes to the previous track |
| Next (`⏭`) | Moves to the next track in the queue (or wraps around on Repeat All) |
| `-10s` / `+10s` | Seeks backward or forward by 10 seconds |
| Shuffle (`🔀`) | Randomizes upcoming tracks without interrupting the active track, or restores original order |
| Repeat (`🔁` / `🔂`) | Cycles Repeat Off, Repeat All, and Repeat One |
| Scrubber | Seeks within the current track |
| Volume | Changes player volume |
| Mute (`🔊` / `🔇`) | Mutes or unmutes the player |
| Speed (`1.0x`) | Cycles `1.0x`, `1.25x`, `1.5x`, and `0.75x` playback rates |
| Discog (`💿`) | Loads or cancels the artist discography queue |
| `+ Queue` | Appends the current album or track page to the active queue |
| Update badge (`⬆ vX.Y.Z`) | Opens the raw script URL in a new tab to install an update without interrupting playback (`Shift+Click` to dismiss) |
| Queue (`☰`) | Opens or closes the editable track queue and saved-mixes drawer |
| Detach (`⧉`) | Pops the player out into a floating mini-window or docks it back |
| Collapse (`▼` / `▲`) | Converts the full bar into a compact corner pill |
| Close (`✕`) | Stops playback, clears stored session state, and removes the persistent player |
| Track title | Opens or SPA-navigates to the current release page |

When the player bar is collapsed into a corner pill, the artwork, status badge, track title, artist/album, play/pause, next, expand, and close controls remain visible; secondary controls are hidden.

## Keyboard shortcuts

Shortcuts require a focused page element that is not a text input, textarea, select, or content-editable field.

| Shortcut | Action |
| --- | --- |
| `Alt+P` | Play or pause |
| `Alt+[` | Previous track or restart current track |
| `Alt+]` | Next track |
| `Alt+M` | Mute or unmute |
| `Alt+S` | Toggle queue shuffle |
| `Alt+R` | Cycle repeat mode (Off / All / One) |

## Browser limitations

- Modern browsers may block initial autoplay on a newly loaded subdomain. If playback is blocked, the player shows **Resume** and arms a one-click resume on the next trusted pointer-down, key-down, or wheel action.
- Document Picture-in-Picture is supported primarily in Chromium-based desktop browsers; browsers without Document Picture-in-Picture use the detached popup window fallback instead.
- Customizable browser Media Session support varies.
- Discography loading and streaming require a normal Bandcamp session and network access.
- The script cannot replace copy-protected or unavailable Bandcamp tracks.
- Cross-tab behavior depends on userscript-manager storage listeners and may not work between normally isolated browser profiles.
- The player is intended for normal Bandcamp artist pages and pages supported by Bandcamp's embedded track data.

## Privacy and network activity

The script does not send player state or analytics to any third-party service. It connects only to Bandcamp (`bandcamp.com`, `*.bandcamp.com`, `*.bcbits.com`) and GitHub raw content (`raw.githubusercontent.com`) to:

- Load Bandcamp page and release HTML
- Play signed `mp3-128` stream URLs
- Re-fetch release pages for expired stream-token recovery
- Send Bandcamp's track play-stat request
- Check the `@version` header in `BCH_Player.js` on GitHub (at most once every 6 hours) for available script updates

Saved state, preferences, update check timestamps, and custom mixes are stored locally through your userscript manager. The script does not save a separate user account or playback history.

## Troubleshooting

**The persistent bar does not appear**

- Confirm the userscript is enabled for `bandcamp.com`.
- Refresh Bandcamp after installing or updating the script.
- Check that the userscript manager allowed all declared script grants and `@connect` hosts.

**Playback does not start automatically**

- Browser autoplay policy may require a click. Use the **Resume** button or click anywhere on the page once.

**The detached window does not open**

- If your browser does not support Document Picture-in-Picture, allow popups for `bandcamp.com` so the detached popup fallback can open.

**The player is out of sync across tabs**

- Make sure both tabs use the same browser profile and userscript manager storage.
- Close and reopen the tabs after private/incognito isolation or userscript-manager updates.
- If the state is older than 4 hours, the script intentionally discards it.

**Discography scan does not find releases**

- Use an artist subdomain rather than the main `bandcamp.com` page.
- Verify that the artist has public releases in `/music`.
- If an artist changes its grid markup or uses embedded release data without the script's supported fields, reload the page and try again.

**A stream stops or skips**

- Bandcamp stream URLs can expire. The script attempts to refresh the release and retry automatically.
- If refresh still fails, reload the Bandcamp page and start the track again.
