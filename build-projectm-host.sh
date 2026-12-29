#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$SCRIPT_DIR/native/omnideck-projectm-host.cpp"
PM_PREFIX="${PROJECTM_PREFIX:-$HOME/.local/opt/projectm}"
OUT_BIN="$PM_PREFIX/bin/omnideck-projectm-host"
WRAPPER="$HOME/.local/bin/omnideck-projectm-host"
PRESET_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/projectM/presets"
TEXTURE_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/projectM/textures"

if [ ! -f "$PM_PREFIX/include/projectM-4/projectM.h" ]; then
  echo "Error: libprojectM 4.x headers not found under $PM_PREFIX/include/projectM-4/" >&2
  echo "Run ./install-projectm.sh --build4 first." >&2
  exit 1
fi

LIB_DIR="$PM_PREFIX/lib64"
[ -d "$LIB_DIR" ] || LIB_DIR="$PM_PREFIX/lib"

mkdir -p "$PM_PREFIX/bin" "$HOME/.local/bin"

echo "==> Compiling omnideck-projectm-host against $PM_PREFIX..."
g++ -O2 -std=c++17 "$SRC" \
  -I"$PM_PREFIX/include" \
  $(pkg-config --cflags sdl2 gl) \
  -L"$LIB_DIR" -Wl,-rpath,"$LIB_DIR" \
  -lprojectM-4 -lprojectM-4-playlist \
  $(pkg-config --libs sdl2 gl) -lpthread \
  -o "$OUT_BIN"

cat > "$WRAPPER" <<EOF
#!/usr/bin/env bash
export LD_LIBRARY_PATH="${LIB_DIR}:\${LD_LIBRARY_PATH:-}"
exec "${OUT_BIN}" --presetPath "${PRESET_DIR}" --texturePath "${TEXTURE_DIR}" "\$@"
EOF
chmod +x "$WRAPPER"

echo "==> Built: $OUT_BIN"
echo "==> Wrapper: $WRAPPER"
