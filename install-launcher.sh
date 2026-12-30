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
  echo "Error: Run this script from inside your OmniDeck Studio project folder." >&2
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

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=OmniDeck Studio
Comment=Cross-platform media studio with EQ & DSP, local/web video, SponsorBlock, Unified Library v3, backups, MilkDrop/projectM, and Bandcamp bridge
Exec="${ELECTRON_BIN}" "${APP_DIR}" %U
Path=${APP_DIR}
${ICON_LINE}
Terminal=false
Categories=AudioVideo;Audio;Music;Video;Player;
StartupWMClass=${APP_ID}
StartupNotify=true
Keywords=bandcamp;music;video;player;audio;projectm;equalizer;omnideck;
MimeType=audio/mpeg;audio/flac;audio/ogg;audio/opus;audio/wav;audio/x-wav;audio/mp4;audio/aac;audio/x-aiff;audio/x-mpegurl;application/vnd.apple.mpegurl;video/mp4;video/webm;video/x-matroska;video/quicktime;video/x-msvideo;x-scheme-handler/omnideck;
Actions=ForceX11;LowSpec;

[Desktop Action ForceX11]
Name=Launch in X11 Mode
Exec="${ELECTRON_BIN}" "${APP_DIR}" --ozone-platform=x11 %U

[Desktop Action LowSpec]
Name=Launch in Low-Spec / No-GPU Mode
Exec="${ELECTRON_BIN}" "${APP_DIR}" --low-spec %U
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
fi
echo "You can now launch 'OmniDeck Studio' from your app menu."
