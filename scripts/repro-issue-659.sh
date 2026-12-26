#!/usr/bin/env bash
set -euo pipefail

# Keep the result visible when the script is launched in a terminal.
finish() {
  local status=$?
  trap - EXIT
  echo
  echo "Finished. Exit code: $status"
  if [[ -t 0 ]]; then
    read -r -p "Press Enter to close..." || true
  fi
}
trap finish EXIT

# Choose the config location and browser from arguments or the prompt.
mode="${1:-}"
browser="${2:-chrome}"
binary="${3:-}"

if [[ -z "$mode" && -t 0 ]]; then
  echo "Choose a configuration: local, global, or rc"
  read -r -p "> " mode
fi

case "$mode" in
  local|global|rc) ;;
  *)
    echo "Usage: bash scripts/repro-issue-659.sh {local|global|rc} [browser] [path to executable]"
    exit 1
    ;;
esac

if [[ ! "$browser" =~ ^[a-zA-Z0-9_-]+$ ]]; then
  echo "Invalid browser name: $browser"
  exit 1
fi
if [[ -z "$binary" ]]; then
  case "$browser" in
    opera) binary="/c/Program Files/Opera/launcher.exe" ;;
    opera-gx) binary="${LOCALAPPDATA:-$HOME/AppData/Local}/Programs/Opera GX/launcher.exe" ;;
    chrome) binary="/c/Program Files/Google/Chrome/Application/chrome.exe" ;;
    firefox) binary="/c/Program Files/Mozilla Firefox/firefox.exe" ;;
    *) echo "Provide the browser path as the third argument."; exit 1 ;;
  esac
fi
if [[ ! -f "$binary" ]]; then
  echo "Browser not found: $binary"
  echo "Provide a valid path as the third argument."
  exit 1
fi
if ! command -v bun >/dev/null 2>&1; then
  echo "Bun is not available in PATH."
  exit 1
fi

# Isolate the test project and home directory from the user's files.
temp_dir="$(mktemp -d "${TMPDIR:-/tmp}/wxt-659-XXXXXXXX")"
project="$temp_dir/project"
fake_home="$temp_dir/home"
mkdir -p "$project/entrypoints" "$fake_home"

# Convert Git Bash paths for Windows processes and escape the JavaScript string.
if command -v cygpath >/dev/null 2>&1; then
  binary="$(cygpath -m "$binary")"
  native_home="$(cygpath -w "$fake_home")"
else
  native_home="$fake_home"
fi
binary_js="${binary//\\/\\\\}"
binary_js="${binary_js//\'/\\\'}"

# Create a minimal WXT project with browser startup enabled.
cat > "$project/package.json" <<'EOF'
{"name":"wxt-issue-659-repro","version":"1.0.0","private":true,"type":"module","scripts":{"dev":"wxt"},"devDependencies":{"wxt":"0.21.5","web-ext":"10.5.0"}}
EOF
cat > "$project/entrypoints/background.ts" <<'EOF'
export default defineBackground(() => {});
EOF

# Write the same browser setting to the selected config location.
case "$mode" in
  local) config="$project/web-ext.config.ts" ;;
  global) config="$fake_home/web-ext.config.ts" ;;
  rc) config="$fake_home/.webextrc" ;;
esac
if [[ "$mode" == rc ]]; then
  printf 'binaries.%s=%s\n' "$browser" "$binary" > "$config"
else
  printf "export default { binaries: { '%s': '%s' } };\n" "$browser" "$binary_js" > "$config"
fi

echo "Test project: $project"
echo "Configuration: $config"
echo "Installing WXT 0.21.5..."
cd "$project"
bun install

echo
echo "Starting WXT ($mode). Press Ctrl+C when finished."
echo "The home directory is isolated; your files are not changed."
# Point WXT at the temporary home and show the resolved browser configuration.
export HOME="$native_home" USERPROFILE="$native_home" XDG_CONFIG_HOME="$native_home"
bun run --bun dev -b "$browser" --debug
