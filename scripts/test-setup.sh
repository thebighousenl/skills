#!/usr/bin/env bash
# Self-check for setup.sh against a throwaway repo and destination.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
REPO="$TMP/repo"
DEST="$TMP/dest"
SET="$TMP/settings.json"
mkdir -p "$REPO/scripts" "$DEST"
cp "$HERE/setup.sh" "$REPO/scripts/"

skill() { mkdir -p "$REPO/skills/$1" && printf -- '---\nname: %s\ndescription: x\n---\n' "$(basename "$1")" >"$REPO/skills/$1/SKILL.md"; }
run() { SETTINGS_FILE="$SET" SKILLS_DEST="$DEST" bash "$REPO/scripts/setup.sh" >/dev/null 2>&1; }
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

rm -rf "$REPO/skills/engineering/alpha2"

# Hooks.
hooks() { mkdir -p "$REPO/skills/$1/hooks" && printf '{"SessionStart":[{"hooks":[{"type":"command","command":"@SKILLS@/%s/hooks/h.sh"}]}]}' "$(basename "$1")" >"$REPO/skills/$1/hooks/hooks.json"; }
count() { jq --arg c "$DEST/$1/hooks/h.sh" '[.hooks[]?[].hooks[] | select(.command == $c)] | length' "$SET"; }
skill in-progress/delta
hooks in-progress/delta
hooks productivity/alpha2
foreign='{"type":"command","command":"/usr/local/bin/mine"}'
printf '{"model":"x","hooks":{"SessionStart":[{"hooks":[%s]}],"Stop":[{"hooks":[{"type":"command","command":"%s/synced/h.sh"}]}]}}' "$foreign" "$DEST" >"$SET"

run || fail "run with hooks"
[ "$(count delta)" = 1 ] || fail "delta hook not installed"
[ "$(count alpha2)" = 1 ] || fail "alpha2 hook not installed"
[ "$(jq -r .model "$SET")" = x ] || fail "other settings key lost"
jq -e '.hooks.SessionStart[].hooks[] | select(.command == "/usr/local/bin/mine")' "$SET" >/dev/null || fail "foreign hook lost"
jq -e '.hooks.Stop' "$SET" >/dev/null || fail "hook of a foreign skills folder lost"
[ -f "$SET.bak" ] || fail "no backup on change"

rm "$SET.bak"
run || fail "second hooks run"
[ "$(count delta)" = 1 ] || fail "delta hook added twice"
[ -e "$SET.bak" ] && fail "backup written without a change"

mv "$REPO/skills/in-progress/delta" "$REPO/skills/archive/delta"
run || fail "run after archiving delta"
[ "$(count delta)" = 0 ] || fail "archived delta hook kept"
[ "$(count alpha2)" = 1 ] || fail "alpha2 hook lost"

mv "$REPO/skills/productivity/alpha2" "$REPO/skills/productivity/alpha3"
hooks productivity/alpha3
run || fail "run after renaming alpha2"
[ "$(count alpha2)" = 0 ] || fail "renamed alpha2 hook kept"
[ "$(count alpha3)" = 1 ] || fail "alpha3 hook not installed"

mv "$REPO/skills/productivity/alpha3" "$REPO/skills/archive/alpha3"
run || fail "run after archiving alpha3"
[ "$(jq '.hooks.SessionStart | length' "$SET")" = 1 ] || fail "emptied matcher group kept"

mv "$REPO/skills/archive/alpha3" "$REPO/skills/productivity/alpha3"
skill engineering/synced
hooks engineering/synced
run && fail "blocked skill should exit non-zero"
[ "$(count alpha3)" = 1 ] || fail "hooks not installed when a skill is blocked"
[ "$(count synced)" = 0 ] || fail "blocked skill's hook installed"
rm -rf "$REPO/skills/engineering/synced"

cp "$SET" "$TMP/before"
printf '{oops' >"$SET"
run && fail "invalid settings should exit non-zero"
[ "$(cat "$SET")" = '{oops' ] || fail "invalid settings changed"
cp "$TMP/before" "$SET"

# Mods.
mod() { mkdir -p "$REPO/mods/$1/.claude-plugin" && echo '{}' >"$REPO/mods/$1/.claude-plugin/plugin.json"; }
dirs() { jq -r '.env.CLAUDE_CODE_PLUGIN_DIRS // ""' "$SET"; }
jq '.env = {"FOO":"1","CLAUDE_CODE_PLUGIN_DIRS":"/other/mod"}' "$TMP/before" >"$SET"
mod flow
mkdir -p "$REPO/mods/notes"
run || fail "run with a mod"
[ "$(dirs)" = "/other/mod:$REPO/mods/flow" ] || fail "mod not added after a foreign dir: $(dirs)"
[ "$(jq -r .env.FOO "$SET")" = 1 ] || fail "other env var lost"
[ "$(count alpha3)" = 1 ] || fail "hooks lost when adding a mod"

rm -f "$SET.bak"
run || fail "second mods run"
[ "$(dirs)" = "/other/mod:$REPO/mods/flow" ] || fail "mod added twice: $(dirs)"
[ -e "$SET.bak" ] && fail "backup written without a mods change"

rm -rf "$REPO/mods/flow"
run || fail "run after removing a mod"
[ "$(dirs)" = /other/mod ] || fail "removed mod kept: $(dirs)"

jq '.env = {"CLAUDE_CODE_PLUGIN_DIRS":"'"$REPO"'/mods/gone"}' "$TMP/before" >"$SET"
run || fail "run with only a stale mod"
jq -e 'has("env")' "$SET" >/dev/null && fail "empty env kept after removing the last mod"

# A moved or re-cloned repo leaves dead entries; living ones of other checkouts, and dead ones of mods we do not ship, stay.
mod flow
mkdir -p "$TMP/live/mods/flow"
jq --arg d "$TMP/old/place/mods/flow:$TMP/old/place/mods/unshipped:$TMP/live/mods/flow:/other/mod:$REPO/mods/flow" '.env = {"CLAUDE_CODE_PLUGIN_DIRS":$d}' "$TMP/before" >"$SET"
run || fail "run with a dead mod path"
[ "$(dirs)" = "$TMP/old/place/mods/unshipped:$TMP/live/mods/flow:/other/mod:$REPO/mods/flow" ] || fail "dead mod path kept or living one lost: $(dirs)"
rm -rf "$REPO/mods/flow"
cp "$TMP/before" "$SET"

# No jq on PATH: every tool but jq.
mkdir "$TMP/bin"
for t in /bin/* /usr/bin/*; do [ "$(basename "$t")" = jq ] || ln -sf "$t" "$TMP/bin/"; done
skill in-progress/epsilon
PATH="$TMP/bin" run && fail "missing jq should exit non-zero"
[ -e "$DEST/epsilon" ] && fail "linked a skill without jq"
cmp -s "$SET" "$TMP/before" || fail "settings changed without jq"

echo "setup.sh: all checks pass"
