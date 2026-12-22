#!/usr/bin/env bash
# Keeps /concise on or off across /clear and new sessions (spec concise-survives-clear).
#   prompt:        UserPromptSubmit. Records a typed /concise as on, /concise off as off.
#   session-start: SessionStart. Prints the skill's rules when the mode is on.
# Never exits 2: that would block the user's prompt.
STATE="${CONCISE_STATE:-$HOME/.claude/concise-mode}"
SKILL_MD="$(dirname "$0")/../SKILL.md"

case "${1:-}" in
  prompt)
    prompt="$(jq -r '.prompt // ""' 2>/dev/null)" || exit 0
    if [[ "$prompt" =~ ^[[:space:]]*/concise([[:space:]]+(.*))?$ ]]; then
      arg="$(printf '%s' "${BASH_REMATCH[2]}" | xargs)"
      mkdir -p "$(dirname "$STATE")"
      if [ "$arg" = off ]; then echo off >"$STATE"; else echo on >"$STATE"; fi
    fi
    ;;
  session-start)
    cat >/dev/null
    [ "$(cat "$STATE" 2>/dev/null)" = on ] || exit 0
    echo "Concise mode is on: it lasts across /clear and new sessions until the user types /concise off. Follow these rules in every reply."
    echo
    sed -n '/^## Rules$/,$p' "$SKILL_MD"
    ;;
esac
exit 0
