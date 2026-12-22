#!/usr/bin/env bash
# Self-check for the concise skill's hook script, with state in a throwaway file.
set -euo pipefail

HOOK="$(cd "$(dirname "$0")/.." && pwd)/skills/productivity/concise/hooks/concise.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
export CONCISE_STATE="$TMP/state/concise-mode"
fail() { echo "FAIL: $1" >&2; exit 1; }
prompt() { jq -n --arg p "$1" '{prompt: $p}' | "$HOOK" prompt; }
state() { cat "$CONCISE_STATE" 2>/dev/null || echo missing; }
start() { echo '{"source":"clear"}' | "$HOOK" session-start; }

[ -z "$(start)" ] || fail "missing state should print nothing"
prompt "hello" && [ "$(state)" = missing ] || fail "other prompt wrote state"
prompt "/concise" && [ "$(state)" = on ] || fail "/concise not on"
start | grep -q '^## Rules$' || fail "rules not printed when on"
start | grep -q 'Answer first' || fail "rule text missing"
prompt "/concise off" && [ "$(state)" = off ] || fail "/concise off not off"
[ -z "$(start)" ] || fail "rules printed when off"
prompt "what does /concise do?" && [ "$(state)" = off ] || fail "mention of /concise changed state"
prompt "/concisely" && [ "$(state)" = off ] || fail "/concisely matched"
prompt "/concise on" && [ "$(state)" = on ] || fail "/concise on not on"
prompt "/concise off" && prompt "/concise foo" && [ "$(state)" = on ] || fail "/concise foo not on"
echo '{oops' | "$HOOK" prompt || fail "bad input should exit 0"

echo "concise hooks: all checks pass"
