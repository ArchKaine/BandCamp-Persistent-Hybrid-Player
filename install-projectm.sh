#!/usr/bin/env bash
set -euo pipefail

MODE="build4"
HOLD=0

for arg in "$@"; do
  case "$arg" in
    --mode=*) MODE="${arg#*=}" ;;
    --rpm) MODE="rpm" ;;
    --flatpak) MODE="flatpak" ;;
    --build4) MODE="build4" ;;
    --hold) HOLD=1 ;;
    -h|--help)
      echo "Usage: $0 [--mode=build4|rpm|flatpak] [--hold]"
      echo "  --mode=build4   Build libprojectM 4.x + projectMSDL + Cream of the Crop presets (recommended)"
      echo "  --mode=rpm      Quick install Fedora/Nobara projectM-pulseaudio (3.x)"
      echo "  --mode=flatpak  Install net.sourceforge.projectM from Flathub (3.x, no root)"
      exit 0
      ;;
  esac
done

finish() {
  local code=$?
  if [ "$HOLD" -eq 1 ]; then
    echo ""
    if [ "$code" -eq 0 ]; then
      echo "Done! You can close this window or press Enter."
    else
      echo "Installer exited with code $code. Press Enter to close."
    fi
    read -r _ || true
  fi
  exit "$code"
}
trap finish EXIT

SETTINGS_FILE="${XDG_CONFIG_HOME:-$HOME/.config}/bandcamp-hybrid-desktop/desktop-settings.json"

update_desktop_setting() {
  local bin_val="$1"
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$SETTINGS_FILE" "$bin_val" <<'PY'
import json, os, sys
path, val = sys.argv[1], sys.argv[2]
os.makedirs(os.path.dirname(path), exist_ok=True)
data = {}
if os.path.exists(path):
    try:
        data = json.load(open(path, "r", encoding="utf-8"))
    except Exception:
        data = {}
data["projectmBin"] = val
tmp = path + ".tmp"
with open(tmp, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
os.replace(tmp, path)
PY
    echo "Updated $SETTINGS_FILE -> projectmBin = $bin_val"
  fi
}

run_root() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  elif [ -t 0 ] && command -v sudo >/dev/null 2>&1; then
    sudo "$@"
  elif command -v pkexec >/dev/null 2>&1; then
    pkexec "$@"
  else
    echo "Error: Neither sudo nor pkexec is available." >&2
    exit 1
  fi
}

if [ "$MODE" = "rpm" ]; then
  echo "==> Installing projectM-pulseaudio via dnf (Nobara/Fedora)..."
  run_root dnf install -y projectM-pulseaudio
  BIN_PATH="$(command -v projectM-pulseaudio || echo /usr/bin/projectM-pulseaudio)"
  update_desktop_setting "$BIN_PATH"
  echo "==> Installed: $BIN_PATH"
  exit 0
fi

if [ "$MODE" = "flatpak" ]; then
  echo "==> Installing net.sourceforge.projectM from Flathub (user scope, no root)..."
  if ! command -v flatpak >/dev/null 2>&1; then
    echo "Error: flatpak is not installed." >&2
    exit 1
  fi
  flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
  flatpak install -y --user flathub net.sourceforge.projectM
  update_desktop_setting "flatpak:net.sourceforge.projectM"
  echo "==> Installed Flatpak: net.sourceforge.projectM"
  exit 0
fi

# -----------------------------------------------------------------------------
# Mode: build4 — Compile libprojectM 4.x + frontend-sdl-cpp (projectMSDL)
# -----------------------------------------------------------------------------
echo "=================================================================="
echo "  OmniDeck Studio — Building libprojectM 4.x + projectMSDL"
echo "=================================================================="

INSTALL_PREFIX="$HOME/.local/opt/projectm"
BUILD_ROOT="${XDG_CACHE_HOME:-$HOME/.cache}/bandcamp-projectm-build"
DATA_ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/projectM"
PRESET_DIR="$DATA_ROOT/presets"
TEXTURE_DIR="$DATA_ROOT/textures"
CFG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/projectM"
WRAPPER_BIN="$HOME/.local/bin/projectMSDL"

echo "==> Step 1/5: Installing build dependencies..."
if command -v dnf >/dev/null 2>&1; then
  run_root dnf install -y \
    git cmake ninja-build gcc-c++ make pkgconf-pkg-config \
    mesa-libGL-devel SDL2-devel poco-devel freetype-devel
elif command -v apt-get >/dev/null 2>&1; then
  run_root apt-get update
  run_root apt-get install -y \
    git cmake ninja-build g++ make pkg-config \
    libgl1-mesa-dev libsdl2-dev libpoco-dev libfreetype-dev
elif command -v pacman >/dev/null 2>&1; then
  run_root pacman -S --needed --noconfirm \
    git cmake ninja gcc make pkgconf \
    mesa sdl2 poco freetype2
else
  echo "Warning: unknown package manager; ensure git, cmake, ninja, g++, pkg-config, OpenGL, SDL2, Poco, and FreeType dev headers are installed." >&2
fi

mkdir -p "$BUILD_ROOT" "$INSTALL_PREFIX" "$DATA_ROOT" "$CFG_DIR" "$HOME/.local/bin"

clone_or_update() {
  local url="$1"
  local dir="$2"
  local submodules="$3"
  if [ -d "$dir/.git" ]; then
    echo "==> Updating $(basename "$dir")..."
    git -C "$dir" fetch --depth=1 origin
    git -C "$dir" reset --hard FETCH_HEAD
    if [ "$submodules" = "1" ]; then
      git -C "$dir" submodule update --init --recursive --depth=1
    fi
  else
    echo "==> Cloning $(basename "$dir")..."
    if [ "$submodules" = "1" ]; then
      git clone --depth=1 --recurse-submodules --shallow-submodules "$url" "$dir"
    else
      git clone --depth=1 "$url" "$dir"
    fi
  fi
}

echo "==> Step 2/5: Fetching & building libprojectM 4.x..."
clone_or_update "https://github.com/projectM-visualizer/projectm.git" "$BUILD_ROOT/projectm" 1
cmake -G Ninja -S "$BUILD_ROOT/projectm" -B "$BUILD_ROOT/projectm/build" \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_INSTALL_PREFIX="$INSTALL_PREFIX" \
  -DENABLE_PLAYLIST=ON \
  -DBUILD_SHARED_LIBS=ON
cmake --build "$BUILD_ROOT/projectm/build" --parallel
cmake --install "$BUILD_ROOT/projectm/build"

echo "==> Step 3/5: Fetching & building frontend-sdl-cpp (projectMSDL)..."
clone_or_update "https://github.com/projectM-visualizer/frontend-sdl-cpp.git" "$BUILD_ROOT/frontend-sdl-cpp" 1
cmake -G Ninja -S "$BUILD_ROOT/frontend-sdl-cpp" -B "$BUILD_ROOT/frontend-sdl-cpp/build" \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_PREFIX_PATH="$INSTALL_PREFIX" \
  -DCMAKE_INSTALL_PREFIX="$INSTALL_PREFIX"
cmake --build "$BUILD_ROOT/frontend-sdl-cpp/build" --parallel
cmake --install "$BUILD_ROOT/frontend-sdl-cpp/build"

# Locate the installed binary (bin/projectMSDL or root/projectMSDL)
REAL_BIN=""
for cand in \
  "$INSTALL_PREFIX/bin/projectMSDL" \
  "$INSTALL_PREFIX/projectMSDL" \
  "$BUILD_ROOT/frontend-sdl-cpp/build/src/projectMSDL"
do
  if [ -x "$cand" ]; then
    REAL_BIN="$cand"
    break
  fi
done

if [ -z "$REAL_BIN" ]; then
  echo "Error: Could not locate compiled projectMSDL binary under $INSTALL_PREFIX" >&2
  exit 1
fi

echo "==> Step 4/5: Downloading Cream of the Crop presets + MilkDrop texture pack..."
clone_or_update "https://github.com/projectM-visualizer/presets-cream-of-the-crop.git" "$PRESET_DIR" 0
clone_or_update "https://github.com/projectM-visualizer/presets-milkdrop-texture-pack.git" "$BUILD_ROOT/texture-pack" 0
rm -rf "$TEXTURE_DIR"
if [ -d "$BUILD_ROOT/texture-pack/textures" ]; then
  cp -a "$BUILD_ROOT/texture-pack/textures" "$TEXTURE_DIR"
else
  cp -a "$BUILD_ROOT/texture-pack" "$TEXTURE_DIR"
fi

echo "==> Step 5/5: Writing config & launcher wrapper..."
cat > "$CFG_DIR/projectMSDL.properties" <<EOF
projectM.presetPath = ${PRESET_DIR}
projectM.texturePath = ${TEXTURE_DIR}
projectM.fps = 60
projectM.displayDuration = 30
projectM.transitionDuration = 3
projectM.shuffleEnabled = true
EOF

cat > "$WRAPPER_BIN" <<EOF
#!/usr/bin/env bash
export LD_LIBRARY_PATH="${INSTALL_PREFIX}/lib64:${INSTALL_PREFIX}/lib:\${LD_LIBRARY_PATH:-}"
exec "${REAL_BIN}" --presetPath "${PRESET_DIR}" --texturePath "${TEXTURE_DIR}" "\$@"
EOF
chmod +x "$WRAPPER_BIN"

update_desktop_setting "$WRAPPER_BIN"

echo ""
echo "=================================================================="
echo "  libprojectM 4.x + projectMSDL installed successfully!"
echo "  Binary:   $WRAPPER_BIN"
echo "  Presets:  $PRESET_DIR"
echo "  Textures: $TEXTURE_DIR"
echo "  Tip: Press ESC inside projectMSDL to toggle its settings UI."
echo "=================================================================="
