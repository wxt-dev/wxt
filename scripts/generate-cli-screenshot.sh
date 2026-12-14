#!/usr/bin/env bash
#
# Regenerates the CLI screenshot shown in the READMEs from a real `wxt build`
# of the demo extension.
#
# Usage:
#   ./scripts/generate-cli-screenshot.sh [output.png]
#
# Requires: freeze (https://github.com/charmbracelet/freeze), util-linux
# `script`, and the "Hack Nerd Font Mono" font installed on the system.
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUTPUT="$(realpath -m "${1:-$ROOT/docs/assets/cli-output.png}")"

cd "$ROOT/packages/wxt-demo"

# Build workspace dependencies and warm up, so the captured run only shows the
# demo's own build output.
bun run build > /dev/null

# - `script` gives wxt a TTY so it prints the same output as in a terminal
# - sed drops carriage-return redraws, maps dim/reset codes to colors freeze
#   renders correctly, and removes the timestamp line
freeze \
  -x "bash -o pipefail -c 'script -qefc \"stty cols 100; env -u GITHUB_ACTIONS -u NO_COLOR CI=false FORCE_COLOR=1 node_modules/.bin/wxt build 2>/dev/null\" /dev/null | sed -E \"s/\r\$//;s/.*\r//;s/\x1b\[(39|22)m/\x1b[0m/g;s/\x1b\[2m/\x1b[90m/g;/^ +\S+ [AP]M/d\"'" \
  -o "$OUTPUT" \
  --window \
  -b "#30323C" \
  -r 10 \
  --font.family "Hack Nerd Font Mono" \
  --font.size 18.3 \
  --line-height 1.53 \
  -p 8,8,0,6 \
  -m 38,56,75,56 \
  -W 1244 \
  --shadow.blur 20 \
  --shadow.y 12 </dev/null

echo "Saved CLI screenshot to $OUTPUT"
