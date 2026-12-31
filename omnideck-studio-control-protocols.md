# OmniDeck Studio — Control Protocols Reference

This document specifies the two local control protocols built into **OmniDeck Studio**:

1. **`omnideck://` Local Control Protocol (`main/omnideck-protocol.js`)** — OS-level custom URI handler for external automation, hotkeys, Stream Decks, and scripts.
2. **Coyote V3 Local WebSocket Relay (`main/coyote-ws.js`)** — Zero-dependency LAN WebSocket server implementing the **DG-LAB Socket Control V3** protocol for the `coyote-v3-ble` plugin.

---

## 1. `omnideck://` Local Control Protocol

OmniDeck registers the custom `omnideck://` URI scheme so you can control playback, switch workspaces or EQ presets, open web streams, or play local files from shell scripts, Stream Deck buttons, global OS hotkeys, or browser bookmarks.

It works across **macOS** (`open-url`), **Linux / Windows** (`second-instance`), and **cold starts** (launching OmniDeck if it is not already running).

> **OS Registration:** Enable the handler via the first-run launcher prompt or **Preferences → Desktop & Updates** (registers Linux `.desktop` MIME handler, Windows registry handler, or macOS app bundle scheme).

### Supported URIs & Parameters

| URI / Action | Parameters & Aliases | Limits / Validation | Behavior |
| --- | --- | --- | --- |
| `omnideck://play`<br>`omnideck://pause`<br>`omnideck://toggle` *(or `play-pause`)*<br>`omnideck://stop`<br>`omnideck://next`<br>`omnideck://prev`<br>`omnideck://mute` | *(none)* | Exact action match (`play-pause` normalizes to `toggle`) | Transport & mute controls |
| `omnideck://seek?sec=95.5` | `sec`, `t`, or `time` | Finite number, `0` – `604800` (7 days) | Seeks active track or video to timestamp (seconds) |
| `omnideck://volume?level=75` | `level`, `v`, or `value` | `0–1` (normalized) or `0–100` (auto-scaled to `0–1`) | Sets deck output volume |
| `omnideck://open?url=https://...` | `url` *(required)*<br>`audio=1` or `audio=true` *(optional)* | Strictly `http://` or `https://` URLs only | Opens a web video or Bandcamp URL (optionally audio-only) |
| `omnideck://search?q=live+jazz` | `q` or `query` | Non-empty, max `300` chars | Searches YouTube via `yt-dlp` |
| `omnideck://workspace?name=Video` | `name` or `id` | Non-empty, max `120` chars | Activates workspace by ID or display name |
| `omnideck://eq?preset=Rock` | `preset` | Non-empty, max `120` chars | Switches active Mastering EQ preset |
| `omnideck://play-file?path=/abs/track.flac` | `path` | Must be an **absolute** path to an existing file (no null bytes) | Plays a local audio or video file |
| `omnideck://export-clip`<br>`omnideck://open-prefs`<br>`omnideck://focus` | *(none)* | Exact action match | Exports active A–B clip, opens Preferences, or restores/focuses the deck |

### Quick Automation Examples

```bash
# Linux (KDE / GNOME shortcuts, scripts, Stream Deck)
xdg-open "omnideck://toggle"
xdg-open "omnideck://volume?level=60"
xdg-open "omnideck://open?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ&audio=1"

# macOS (Terminal, Shortcuts, Raycast, Alfred)
open "omnideck://workspace?name=Studio"
open "omnideck://eq?preset=Flat"

# Windows (PowerShell / cmd / Stream Deck "Website" or "Open" action)
start "" "omnideck://next"
start "" "omnideck://play-file?path=C%3A%5CMusic%5Ctrack.flac"
```

*(URL-encode query values containing spaces, `&`, or Windows backslashes—e.g. `%20`, `%26`, `%5C`. Any valid `omnideck://` command automatically restores a minimized deck window and brings it to focus.)*

### Module Exports (`main/omnideck-protocol.js`)

| Export | Signature | Description |
| --- | --- | --- |
| `PROTOCOL_SCHEME` | `'omnideck'` | Registered custom URI scheme. |
| `isSafeHttpUrl(raw)` | `(string) => boolean` | Validates that a URL parses cleanly and uses strictly `http:` or `https:`. |
| `parseOmnideckUri(rawUri)` | `(string) => object \| null` | Parses and validates a raw `omnideck://` URI into a normalized command object, or returns `null` if malformed/unsupported. |
| `extractOmnideckUris(argv)` | `(string[]) => string[]` | Scans a process `argv` / `second-instance` command-line array for strings starting with `omnideck://` (case-insensitive). |
| `createOmnideckProtocolManager(deps)` | `({ createDeckWindow, getDeckWindow }) => manager` | Returns `{ parseOmnideckUri, extractOmnideckUris, dispatchUri, flushPending, handleArgv }`. |

### Parsing, Normalization & Security Guards

* **Action Resolution:** Accepts either `omnideck://<action>` (hostname) or `omnideck:///<action>` (pathname), normalized to lowercase. `play-pause` normalizes to `action: 'toggle'`.
* **Simple Actions:** `play`, `pause`, `toggle`, `stop`, `next`, `prev`, `mute`, `export-clip`, `open-prefs`, `focus` → `{ ok: true, action, raw }`.
* **Parameterized Actions:**
  * `seek` (`sec` | `t` | `time`): finite number in `[0, 604800]` → `{ ok: true, action: 'seek', sec, raw }`.
  * `volume` (`level` | `v` | `value`): finite number in `[0, 100]`; values `> 1` are divided by `100` and clamped to `[0, 1]` → `{ ok: true, action: 'volume', level, raw }`.
  * `open` (`url`, optional `audio=1|true`): requires `isSafeHttpUrl(url)` → `{ ok: true, action: 'open', url, audioOnly, raw }`.
  * `search` (`q` | `query`): trimmed, non-empty, truncated to `300` chars → `{ ok: true, action: 'search', query, raw }`.
  * `workspace` (`name` | `id`): trimmed, non-empty, truncated to `120` chars → `{ ok: true, action: 'workspace', name, raw }`.
  * `eq` (`preset`): trimmed, non-empty, truncated to `120` chars → `{ ok: true, action: 'eq', preset, raw }`.
  * `play-file` (`path`): rejects null bytes (`\0`) and relative paths (`!path.isAbsolute(filePath)`); `dispatchUri()` also verifies `fs.existsSync(parsed.filePath)` before dispatching → `{ ok: true, action: 'play-file', filePath, raw }`.

### Main-Process Lifecycle & Renderer IPC Dispatch

1. **Entry Points in `main.js`:**
   * **Linux / Windows (running instance):** `app.on('second-instance', (_e, commandLine) => omnideckProtocolManager.handleArgv(commandLine))` intercepts `omnideck://` arguments before media-file path handling.
   * **macOS:** `app.on('open-url', (event, rawUrl) => ...)` prevents default handling and calls `dispatchUri(rawUrl)` (deferring briefly if `!app.isReady()`).
   * **Cold Start:** Startup `process.argv` is passed through `handleArgv()`; if the deck window does not exist yet, parsed commands are queued internally and drained once ready via `flushPending()`.
2. **Window Focus & IPC Delivery:**
   * `dispatchUri()` restores (if minimized), shows, and focuses the deck window.
   * If `win.webContents.isLoading()` is true, delivery waits for `did-finish-load`; otherwise it sends immediately on the `bc:command` channel:

     ```js
     win.webContents.send('bc:command', {
       type: 'omnideck-uri',
       ...parsed // { ok: true, action, raw, ...actionFields }
     });
     ```

---

## 2. Coyote V3 Local WebSocket Relay (`main/coyote-ws.js`)

OmniDeck includes a zero-dependency RFC 6455 WebSocket server (`main/coyote-ws.js`) implementing the **DG-LAB Socket Control V3** protocol so the `coyote-v3-ble` plugin (`v1.5.0`) can pair with the DG-LAB mobile app over local Wi-Fi via QR code (`qrcode` npm dependency) without OS Bluetooth stack issues.

### Network & Protocol Flow

* **LAN Discovery (`listLanIps()`):** Enumerates non-internal IPv4 addresses and deprioritizes virtual interfaces (`lo`, `virbr*`, `docker*`, `br-*`, `veth*`, `vmnet*`, `vboxnet*`, `tun*`, `tap*`, `tailscale*`, `wg*`, `192.168.122.*`).
* **Binding & Heartbeat:** Listens on `0.0.0.0:<port>` (default TCP `9999`), generates `https://www.dungeon-lab.com/app-download.php#DGLAB-SOCKET#ws://<host>:<port>/<clientId>`, completes the `bind` → `targetId` → `DGLAB` → `200` handshake, maintains a 25 s `heartbeat`, parses `strength-A+B+maxA+maxB` telemetry, and enforces the 1950-byte message cap.

### Preload & IPC Surface (`window.deckBridge.coyoteWs`)

| Preload Method (`window.deckBridge.coyoteWs`) | IPC Channel | Direction | Description |
| --- | --- | --- | --- |
| `start({ host, port })` | `coyote-ws:start` | `invoke` | Starts (or restarts) the local WS relay and returns state including `ips`, `qrUrl`, and `qrDataUrl`. |
| `stop()` | `coyote-ws:stop` | `invoke` | Sends `break` (`209`), closes sockets, and stops the HTTP/WS server. |
| `getState()` | `coyote-ws:get-state` | `invoke` | Returns current relay state (`running`, `bound`, `host`, `port`, `ips`, `qrDataUrl`, `strength`). |
| `sendStrength(ch, value, mode = 2)` | `coyote-ws:strength` | `send` | Sends `strength-<1\|2>+<mode>+<clampedValue>` clamped against the app's reported `maxA`/`maxB`. |
| `sendPulse(ch, frames)` | `coyote-ws:pulse` | `send` | Sends `pulse-<A\|B>:[...]` with 8-byte (16-hex-char) V3 waveform frames. |
| `clear(ch)` | `coyote-ws:clear` | `send` | Sends `clear-<1\|2>` to flush the channel pulse queue immediately. |
| `onEvent(cb)` | `coyote-ws:event` | `on` | Subscribes to relay state/bind/strength updates; returns an unsubscribe function. |