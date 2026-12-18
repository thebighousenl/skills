#!/usr/bin/env bash
# Self-check for link-skills.sh against a throwaway repo and destination.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
REPO="$TMP/repo"
DEST="$TMP/dest"
mkdir -p "$REPO/scripts" "$DEST"
cp "$HERE/link-skills.sh" "$REPO/scripts/"

skill() { mkdir -p "$REPO/skills/$1" && printf -- '---\nname: %s\ndescription: x\n---\n' "$(basename "$1")" >"$REPO/skills/$1/SKILL.md"; }
run() { SKILLS_DEST="$DEST" bash "$REPO/scripts/link-skills.sh" >/dev/null 2>&1; }
fail() { echo "FAIL: $1" >&2; exit 1; }

skill productivity/alpha
skill in-progress/beta
skill archive/gamma
mkdir "$DEST/synced" && touch "$DEST/synced/keep"

run || fail "first run"
[ -L "$DEST/alpha" ] || fail "alpha not linked"
[ -L "$DEST/beta" ] || fail "in-progress beta not linked"
[ -e "$DEST/gamma" ] && fail "archived gamma linked"
[ -f "$DEST/synced/keep" ] || fail "foreign dir touched"

run || fail "second run not idempotent"

mv "$REPO/skills/in-progress/beta" "$REPO/skills/archive/beta"
run || fail "run after archive"
[ -e "$DEST/beta" ] || [ -L "$DEST/beta" ] && fail "archived beta still linked"

mv "$REPO/skills/productivity/alpha" "$REPO/skills/productivity/alpha2"
run || fail "run after rename"
[ -L "$DEST/alpha" ] && fail "stale alpha link kept"
[ -L "$DEST/alpha2" ] || fail "renamed alpha2 not linked"

skill engineering/synced
run && fail "collision with foreign dir should exit non-zero"
[ -f "$DEST/synced/keep" ] || fail "foreign dir deleted on collision"
rm -rf "$REPO/skills/engineering/synced"

skill engineering/alpha2
run && fail "duplicate name should exit non-zero"

echo "link-skills.sh: all checks pass"
