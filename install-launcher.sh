#!/usr/bin/env bash
set -euo pipefail

APP_ID="io.github.archkaine.BandcampPlayer"
LEGACY_APP_ID="bandcamp-hybrid-desktop"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ELECTRON_BIN="$APP_DIR/node_modules/.bin/electron"
ICON_SRC="$APP_DIR/icon.png"
DESKTOP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/256x256/apps"
DESKTOP_FILE="$DESKTOP_DIR/${APP_ID}.desktop"

if [ ! -f "$APP_DIR/package.json" ] || [ ! -f "$APP_DIR/main.js" ]; then
  echo "Error: Run this script from inside your bandcamp-hybrid-desktop folder." >&2
  exit 1
fi

if [ ! -x "$ELECTRON_BIN" ]; then
  echo "Error: Electron is not installed yet. Run 'npm install' in $APP_DIR first." >&2
  exit 1
fi

mkdir -p "$DESKTOP_DIR"

# Remove older non-reverse-DNS launcher so KDE doesn't show duplicate entries
rm -f "$DESKTOP_DIR/${LEGACY_APP_ID}.desktop" "$ICON_DIR/${LEGACY_APP_ID}.png"

ICON_LINE=""
if [ -f "$ICON_SRC" ]; then
  mkdir -p "$ICON_DIR"
  cp -f "$ICON_SRC" "$ICON_DIR/${APP_ID}.png"
  ICON_LINE="Icon=${APP_ID}"
fi

# Electron auto-detects Wayland on modern releases; add --ozone-platform=x11 if needed.
cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=Bandcamp Persistent Player
Comment=Bandcamp desktop wrapper with persistent hybrid player, queue, and 16:9 mini-window
Exec="${ELECTRON_BIN}" "${APP_DIR}"
Path=${APP_DIR}
${ICON_LINE}
Terminal=false
Categories=AudioVideo;Audio;Music;Player;
StartupWMClass=${APP_ID}
StartupNotify=true
Keywords=bandcamp;music;player;audio;
Actions=ForceX11;

[Desktop Action ForceX11]
Name=Launch in X11 Mode
Exec="${ELECTRON_BIN}" "${APP_DIR}" --ozone-platform=x11
EOF

chmod 644 "$DESKTOP_FILE"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1 && [ -f "$ICON_DIR/${APP_ID}.png" ]; then
  gtk-update-icon-cache -f -t "${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor" >/dev/null 2>&1 || true
fi
if command -v kbuildsycoca6 >/dev/null 2>&1; then
  kbuildsycoca6 >/dev/null 2>&1 || true
fi

echo "Installed launcher: $DESKTOP_FILE"
if [ -n "$ICON_LINE" ]; then
  echo "Installed icon:     $ICON_DIR/${APP_ID}.png"
else
  echo "Note: icon.png not found in $APP_DIR; launcher created without a custom icon."
fi
echo "You can now launch 'Bandcamp Persistent Player' from your KDE app menu."
