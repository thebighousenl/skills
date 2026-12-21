#!/usr/bin/env bash
# Validates and tests every mod in mods/ with Claude Code's own plugin tools. Needs `claude` on the PATH.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
command -v claude >/dev/null || { echo "test-mods: claude is not on the PATH" >&2; exit 1; }
found=0
for mod in "$REPO"/mods/*/; do
  [ -f "$mod/.claude-plugin/plugin.json" ] || continue
  found=1
  echo "== $(basename "$mod")"
  claude plugin validate "$mod"
  claude plugin test "$mod"
done
[ "$found" = 1 ] || { echo "test-mods: no mods found" >&2; exit 1; }
