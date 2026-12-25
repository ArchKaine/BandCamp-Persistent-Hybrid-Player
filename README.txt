Bandcamp Studio Deck — Desktop Player v3.2.0 (with unmodified BCH_Player.js v1.6.1)

What's new in v3.2.0:
- Full projectM Auto-Detection (zero setup if you already have one):
  1. Custom path or flatpak:<appId> in desktop-settings.json
  2. Local libprojectM 4.x build (~/.local/bin/projectMSDL)
  3. System PATH binaries (projectMSDL, projectM-qt, frontend-qt, projectM-SDL, projectM-pulseaudio)
  4. Steam Linux projectM (~/.local/share/Steam/steamapps/common/projectM* + Flatpak Steam)
  5. Flathub Flatpak (net.sourceforge.projectM)
- Built-in projectM Auto-Installers (Studio Deck projectM popover, Tray -> Desktop Options,
  "projectM Not Found" prompt, or CLI via npm run install-projectm):
  * Build 4.x (Recommended): installs Fedora/Nobara build deps via dnf, compiles libprojectM 4.x
    + frontend-sdl-cpp (projectMSDL) into ~/.local/opt/projectm, pulls Cream of the Crop (~10k
    presets) + MilkDrop Texture Pack, writes ~/.config/projectM/projectMSDL.properties, and
    auto-configures desktop-settings.json (runs in Konsole so you can watch progress).
  * Quick RPM (3.x): installs projectM-pulseaudio via KDE Polkit (pkexec dnf) in ~20 seconds.
  * Flatpak (3.x, No Root): installs net.sourceforge.projectM from Flathub into user scope.
- Includes all v3.1 fixes: shared persist:bandcamp session + CORS bypass on Studio Deck,
  dual-session bc-local:// protocol, selectable minimized Bandcamp browser startup, capped
  stream refresh retries, and terminal diagnostic logging.

Upgrade / Launch on Nobara:
1. Close any older running copy first (Tray -> Quit, or pkill -f "bandcamp-hybrid-desktop").
2. Extract bandcamp-hybrid-desktop-v3.2.zip into ~/Apps/bandcamp-hybrid-desktop-v3.2/.
   Your cookies, queue, mixes, prefs, EQ presets, and settings under
   ~/.config/bandcamp-hybrid-desktop/ carry over automatically.
3. Run:
     cd ~/Apps/bandcamp-hybrid-desktop-v3.2
     npm install
     npm run check
     npm run install-launcher
     npm start
   Optional CLI projectM install:
     npm run install-projectm                    # Build libprojectM 4.x + presets
     bash ./install-projectm.sh --mode=rpm       # Quick Nobara RPM (3.x)
     bash ./install-projectm.sh --mode=flatpak   # Flathub Flatpak (3.x, no root)
