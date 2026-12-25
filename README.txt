Bandcamp Persistent Hybrid Player — Desktop Wrapper v2.1.0 (with BCH_Player.js v1.6.1)

Everything in v2.1.0 upgrades the Electron shell only — BCH_Player.js stays at v1.6.1
(untouched, so the same script still works on Bandcamp in Violentmonkey and Tampermonkey).

What's new in v2.1.0:
- Reverse-DNS desktopName (io.github.archkaine.BandcampPlayer.desktop) aligned between
  package.json, main.js, and install-launcher.sh for Wayland icon grouping, notification
  attribution, and KDE Plasma GlobalShortcuts portal identity.
- Prevent Sleep While Playing (powerSaveBlocker 'prevent-app-suspension'): keeps audio
  alive while letting your display turn off; stops automatically on pause, stop, or quit.
- Track-Change Desktop Notifications: silent, low-urgency notification when a new track
  starts while the player window is hidden/unfocused; clicking it focuses the player.
- Global Keyboard Shortcuts (Ctrl+Alt+... defaults so bare Alt+... keys in other apps
  aren't hijacked; also editable in KDE System Settings -> Shortcuts on Wayland):
    Play / Pause:      Ctrl+Alt+P
    Previous Track:    Ctrl+Alt+Left
    Next Track:        Ctrl+Alt+Right
    Mute / Unmute:     Ctrl+Alt+M
    Stop:              Ctrl+Alt+X
    Toggle Mini-Deck:  Ctrl+Alt+D
    Show / Hide Main:  Ctrl+Alt+B
- Remembered Window Sizes (window-state.json): saves main window size + maximized state
  and detached mini-window content size (skips x,y coordinates since Wayland blocks them).
- Right-Click Context Menu: Open Link in Browser, Copy Link, Cut/Copy/Paste/Select All,
  Back, Forward, Reload, and Inspect Element.
- Tray -> Desktop Options submenu: toggle sleep blocking, notifications, and global
  shortcuts live, open desktop-settings.json, reload settings, or open the config folder.
- Bundled install-launcher.sh: installs the reverse-DNS KDE launcher and removes any older
  bandcamp-hybrid-desktop.desktop entry to prevent duplicates.

Upgrade / Setup on Nobara:
1. Unzip into a clean folder (e.g., ~/Apps/bandcamp-hybrid-desktop-v2.1/).
   Because package.json keeps "name": "bandcamp-hybrid-desktop", Electron automatically
   reuses ~/.config/bandcamp-hybrid-desktop/ (login cookies, queue, mixes, prefs).
2. Install dependencies, verify syntax, and install the KDE launcher:
     cd bandcamp-hybrid-desktop-v2.1
     npm install
     npm run check
     npm run install-launcher
3. Launch "Bandcamp Persistent Player" from the KDE app menu (or run npm start).
   If you ever need X11 instead of Wayland: npm run start:x11 (or right-click the launcher).

Config files live in ~/.config/bandcamp-hybrid-desktop/:
- gm-store.json         (queue, prefs, saved mixes, update metadata)
- desktop-settings.json (toggles + custom global shortcut accelerators)
- window-state.json     (remembered main and detached window dimensions)
- BCH_Player.js         (created automatically when you install an update from GitHub)
