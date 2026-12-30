#!/usr/bin/env bash
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

export CSC_IDENTITY_AUTO_DISCOVERY=false

CLEAN=false
SKIP_CHECKS=false
BUILD_LINUX=false
BUILD_WIN=false
BUILD_MAC=false
OS_FILTERED=false
MAC_ARCH="both"

usage() {
  cat <<'EOF'
Usage: ./build-all.sh [options]

Builds OmniDeck Studio distributables for Linux, Windows, and macOS:
  Linux   : AppImage, rpm (x64)
  Windows : nsis (*-setup.exe), portable (*-portable.exe) (x64)
  macOS   : zip (x64 + arm64 by default; configurable via --mac-arch)

Options:
  --clean                  Remove dist/ before building
  --skip-checks            Skip npm run check && npm test
  --linux                  Build Linux targets only (combinable)
  --win                    Build Windows targets only (combinable)
  --mac                    Build macOS targets only (combinable)
  --mac-arch <both|x64|arm64>
                           Select macOS zip architecture(s) (default: both)
  -h, --help               Show this help message and exit

Examples:
  ./build-all.sh
  ./build-all.sh --clean
  ./build-all.sh --mac --mac-arch arm64
  ./build-all.sh --linux --win --skip-checks
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --clean)
      CLEAN=true
      shift
      ;;
    --skip-checks)
      SKIP_CHECKS=true
      shift
      ;;
    --linux)
      BUILD_LINUX=true
      OS_FILTERED=true
      shift
      ;;
    --win)
      BUILD_WIN=true
      OS_FILTERED=true
      shift
      ;;
    --mac)
      BUILD_MAC=true
      OS_FILTERED=true
      shift
      ;;
    --mac-arch)
      if [[ $# -lt 2 ]]; then
        echo "Error: --mac-arch requires a value (both, x64, or arm64)." >&2
        exit 1
      fi
      MAC_ARCH="$2"
      shift 2
      ;;
    --mac-arch=*)
      MAC_ARCH="${1#*=}"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: unknown option '$1'." >&2
      usage >&2
      exit 1
      ;;
  esac
done

case "$MAC_ARCH" in
  both)
    MAC_ARCH_FLAGS=(--x64 --arm64)
    ;;
  x64)
    MAC_ARCH_FLAGS=(--x64)
    ;;
  arm64)
    MAC_ARCH_FLAGS=(--arm64)
    ;;
  *)
    echo "Error: invalid --mac-arch '$MAC_ARCH' (expected: both, x64, or arm64)." >&2
    exit 1
    ;;
esac

if [[ "$OS_FILTERED" == false ]]; then
  BUILD_LINUX=true
  BUILD_WIN=true
  BUILD_MAC=true
fi

# Preflight checks
for tool in node npm; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Error: required tool '$tool' is not installed or not on PATH." >&2
    exit 1
  fi
done

EB="./node_modules/.bin/electron-builder"
if [[ ! -x "$EB" ]]; then
  echo "Error: electron-builder not found at $EB. Run 'npm install' first." >&2
  exit 1
fi

APP_NAME="$(node -p "require('./package.json').name")"
APP_VERSION="$(node -p "require('./package.json').version")"

echo "================================================================"
echo "  Building ${APP_NAME} v${APP_VERSION}"
echo "  Targets:"
[[ "$BUILD_LINUX" == true ]] && echo "    - Linux   : AppImage, rpm (x64)"
[[ "$BUILD_WIN" == true ]]   && echo "    - Windows : nsis setup, portable exe (x64)"
[[ "$BUILD_MAC" == true ]]   && echo "    - macOS   : zip (${MAC_ARCH})"
echo "================================================================"

if [[ "$BUILD_LINUX" == true ]] && ! command -v rpmbuild >/dev/null 2>&1; then
  echo "Warning: 'rpmbuild' not found on PATH; Linux rpm packaging may fail." >&2
  echo "  Fedora/Nobara : sudo dnf install rpm-build" >&2
  echo "  Debian/Ubuntu : sudo apt-get install -y rpm" >&2
fi

if [[ "$CLEAN" == true ]]; then
  echo ""
  echo "==> Cleaning dist/..."
  rm -rf dist
fi

if [[ "$SKIP_CHECKS" == false ]]; then
  echo ""
  echo "==> Running npm run check && npm test..."
  if ! npm run check || ! npm test; then
    echo "Error: checks or tests failed; aborting build." >&2
    exit 1
  fi
  if [[ -n "${DISPLAY:-}" ]] || command -v xvfb-run >/dev/null 2>&1; then
    echo ""
    echo "==> Running npm run test:smoke..."
    if ! npm run test:smoke; then
      echo "Error: boot smoke test failed; aborting build." >&2
      exit 1
    fi
  else
    echo "Note: skipping npm run test:smoke (no DISPLAY or xvfb-run detected)."
  fi
fi

STATUS_LINUX="SKIPPED"
STATUS_WIN="SKIPPED"
STATUS_MAC="SKIPPED"
ANY_FAILED=false

if [[ "$BUILD_LINUX" == true ]]; then
  echo ""
  echo "==> Building Linux (AppImage, rpm — x64)..."
  if "$EB" --linux AppImage rpm --x64 --publish never; then
    STATUS_LINUX="OK"
  else
    STATUS_LINUX="FAILED"
    ANY_FAILED=true
  fi
fi

if [[ "$BUILD_WIN" == true ]]; then
  echo ""
  echo "==> Building Windows (nsis setup, portable exe — x64)..."
  if "$EB" --win nsis portable --x64 --publish never; then
    STATUS_WIN="OK"
  else
    STATUS_WIN="FAILED"
    ANY_FAILED=true
  fi
fi

if [[ "$BUILD_MAC" == true ]]; then
  echo ""
  echo "==> Building macOS (zip — ${MAC_ARCH})..."
  if "$EB" --mac zip "${MAC_ARCH_FLAGS[@]}" --publish never; then
    STATUS_MAC="OK"
  else
    STATUS_MAC="FAILED"
    ANY_FAILED=true
  fi
fi

echo ""
echo "================================================================"
echo "  Build Summary (${APP_NAME} v${APP_VERSION})"
echo "    Linux   : ${STATUS_LINUX}"
echo "    Windows : ${STATUS_WIN}"
echo "    macOS   : ${STATUS_MAC}"
echo "================================================================"

if [[ -d dist ]]; then
  echo ""
  echo "Artifacts in dist/:"
  shopt -s nullglob
  artifacts=(
    dist/*"${APP_VERSION}"*.AppImage
    dist/*"${APP_VERSION}"*.rpm
    dist/*"${APP_VERSION}"*.exe
    dist/*"${APP_VERSION}"*.dmg
    dist/*"${APP_VERSION}"*.zip
    dist/*.yml
    dist/*"${APP_VERSION}"*.blockmap
  )
  shopt -u nullglob
  if [[ ${#artifacts[@]} -gt 0 ]]; then
    ls -lh "${artifacts[@]}"
  else
    echo "  (no matching v${APP_VERSION} artifacts found)"
  fi
fi

if [[ "$ANY_FAILED" == true ]]; then
  echo ""
  echo "One or more target builds failed." >&2
  exit 1
fi

echo ""
echo "All requested builds completed successfully."
