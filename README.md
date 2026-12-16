# Bandcamp Persistent Hybrid Player

**Bandcamp Persistent Hybrid Player** is a userscript that adds a persistent player bar to Bandcamp. It keeps one music stream running while you browse Bandcamp, shows the current track on the page and in your browser or operating system, and can queue an entire artist discography.

**Current script version:** 1.3.0

## Install

1. Install a userscript manager in a supported desktop or mobile browser:
   - [Tampermonkey](https://www.tampermonkey.net/)
   - [Violentmonkey](https://violentmonkey.github.io/)
   - [Greasemonkey](https://www.greasespot.net/) (Firefox)
2. Open the direct userscript link:
   [Install or update the script](https://raw.githubusercontent.com/ArchKaine/BandCamp-Persistent-Hybrid-Player/main/BCH_Player.js)
3. Confirm the installation in your userscript manager.
4. Open any `bandcamp.com` or artist subdomain page and play a Bandcamp track.

The script runs on `*.bandcamp.com` and `bandcamp.com`, but can move the player across Bandcamp artist subdomains that use a compatible userscript manager storage area.

## Features

### Persistent playback

- Takes over Bandcamp's native audio stream after a track is started with a real user gesture.
- Uses a single audio element, so only one Bandcamp track should play at a time.
- Keeps playing while you navigate within the same artist site or open another Bandcamp page.
- Uses Bandcamp's in-page album and contextual metadata to identify tracks from album, track, Discover, Collection, Fan Feed, and player surfaces.
- Pauses or stops duplicate native Bandcamp audio elements that the script encounters.
- Preloads the next track before it ends for quicker track-to-track transitions.
- Re-fetches the release page and refreshes stream URLs when a stream token has expired.
- Sends the normal lightweight Bandcamp play-stat request once a track reaches 12 seconds.

### Persistent player bar

The bottom player includes:

- **Album artwork**
- **Now playing or paused status**
- **Track title**
- **Artist and album**
- **Position and duration**
- **Track scrubber**
- **Play/pause**
- **Previous track**
- **Next track**
- **Mute/unmute**
- **Volume slider**
- **Discography control**
- **Track queue**
- **Collapse control**
- **Close control**

The player bar is isolated in a Shadow DOM so Bandcamp's CSS does not normally affect or overwrite it.

### Queue and track navigation

- The queue drawer lists every track in the current album or discography.
- For a multi-album discography, tracks are grouped under album headings.
- Click any queue entry to start that track immediately.
- Previous-track behavior:
  - Restart the current track if more than 4 seconds have elapsed.
  - Otherwise, move to the previous track.
- The next button advances through the queue.
- Playback automatically advances to the next track when one is available.
- After the final track ends, the player shows paused state at the beginning of the track.

### Full-discography playback

On artist subdomains, the script provides a **💿 Discog** player button and a **▶ Play Discography** button near the artist header.

When started:

1. The script scans the artist's `/music` page.
2. It collects album and track release URLs from the music grid and the page's embedded release data.
3. It fetches up to three releases at a time to build the queue.
4. Playback starts with the first track as soon as the first batch produces tracks.
5. More releases are appended while the remaining discography is scanned.
6. Duplicate track IDs are removed.

Click the discography button again while it is loading to cancel the scan. The button changes to a scan/cancel progress indicator while discography loading is in progress.

Discography mode is not available on the main `bandcamp.com` host.

### Page navigation

While a track is playing, normal same-origin links are fetched and inserted into the current Bandcamp page instead of performing a full reload. This keeps the persistent audio player uninterrupted.

The script:

- Updates browser history and supports Back/Forward navigation.
- Scrolls to the top for normal page changes.
- Scrolls to an element when the destination URL contains a matching fragment.
- Falls back to a normal browser navigation when a link is a download, checkout, login, logout, signup, cart, non-HTML response, or cross-origin target.
- Refreshes the artist discography button and page theme after same-origin navigation.

### Adaptive colors

The player reads the visible page colors and adapts to the current Bandcamp page:

- Player background
- Drawer background
- Text and muted-text colors
- Accent and accent-foreground colors
- Borders
- Hover states
- Album artwork tint

It calculates contrast and chooses readable text and accent colors. A muted version of the page color scheme is used for the queue and controls. Theme changes are observed and reapplied automatically.

### Browser and operating-system controls

The script integrates with the browser [Media Session API](https://developer.mozilla.org/docs/Web/API/Media_Session_API) when available.

It provides:

- Track title, artist, album, and artwork metadata
- Playing/paused status
- Play action
- Pause action
- Previous-track action
- Next-track action
- Seek action
- A tab title such as `▶ Track — Artist | Page Title`
- Restoration of the original tab title when playback is paused or the player is closed

Available controls depend on the browser and operating system.

### Cross-tab and cross-subdomain session

The userscript stores player state and preferences using the userscript manager's `GM_*` storage functions.

State includes:

- Track queue
- Current track
- Playback position
- Playing/paused state
- Discography mode
- Owner tab
- Last update time
- Track metadata

The script synchronizes state across open Bandcamp tabs and artist subdomains. If another tab owns active playback, a second tab updates its UI without starting a duplicate stream. The new active tab becomes playback owner when it starts or resumes playback.

Session behavior:

- State is ignored after 4 hours of inactivity.
- Volume and collapsed state are saved separately as preferences.
- Page-hide events hand state to the next tab or to a restored session.
- A closed/cleared player removes the stored playback state.
- Browser and userscript-manager storage limitations can prevent synchronization in private or isolated browser contexts.

## Player controls

| Control | What it does |
| --- | --- |
| Play/Pause | Starts, pauses, or resumes the persistent stream |
| Previous | Restarts the current track after 4 seconds, or goes to the previous track |
| Next | Moves to the next track in the queue |
| Scrubber | Seeks within the current track |
| Volume | Changes player volume |
| Mute | Mutes or unmutes the player |
| Discog | Loads/cancels the artist discography queue |
| Queue | Opens or closes the track drawer |
| Collapse | Converts the full bar into a compact corner pill |
| Close | Stops playback and removes the persistent player |
| Track title | Opens or SPA-navigates to the current release page |

When the player bar is collapsed, the artwork, track information, play/next controls, queue/close controls, and compact collapse control remain visible; less-used controls are hidden.

## Keyboard shortcuts

Shortcuts require a focused page element that is not a text input, textarea, select, or content-editable field.

| Shortcut | Action |
| --- | --- |
| `Alt+P` | Play or pause |
| `Alt+[` | Previous track or restart current track |
| `Alt+]` | Next track |
| `Alt+M` | Mute or unmute |

## Browser limitations

- Modern browsers may block initial autoplay. If playback is blocked, the player shows **Resume** and arms a one-click resume on the next trusted pointer-down, key-down, or wheel action.
- Customizable browser Media Session support varies.
- Discography loading and streaming require a normal Bandcamp session and network access.
- The script cannot replace copy-protected or unavailable Bandcamp tracks.
- Cross-tab behavior depends on userscript-manager storage listeners and may not work between normally isolated browser profiles.
- The player is intended for normal Bandcamp artist pages and pages supported by Bandcamp's embedded track data.

## Privacy and network activity

The script does not send player state to a third-party service. It uses Bandcamp/Bandcamp CDN endpoints to:

- Load the page and release HTML
- Play signed `mp3-128` stream URLs
- Re-fetch release pages for expired stream-token recovery
- Send Bandcamp's track play-stat request

Saved state is stored locally through your userscript manager. The script does not save a separate user account or player history.

## Troubleshooting

**The persistent bar does not appear**

- Confirm the userscript is enabled for `bandcamp.com`.
- Refresh Bandcamp after installing or updating the script.
- Check that the userscript manager allowed all declared script grants.

**Playback does not start automatically**

- Browser autoplay policy may require a click. Use the **Resume** button or click anywhere on the page once.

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
