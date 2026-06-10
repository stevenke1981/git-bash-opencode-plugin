#!/usr/bin/env bash
# Install git-bash-opencode-plugin (global OpenCode plugin)
# Usage:
#   bash install.sh

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"

run_node_script() {
  local script="$1"
  if command -v node >/dev/null 2>&1; then
    node "$script"
  elif command -v bun >/dev/null 2>&1; then
    bun run "$script"
  else
    echo "Node.js or Bun is required." >&2
    exit 1
  fi
}

echo "git-bash-opencode-plugin installer"
echo "==================================="
echo ""
echo "Installing global OpenCode plugin..."
run_node_script "$ROOT/scripts/install-global.mjs"

echo ""
echo "Done! Restart OpenCode to activate the plugin."
echo 'Verify: opencode run "call bashInfo and show the result"'