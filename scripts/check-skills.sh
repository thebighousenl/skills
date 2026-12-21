#!/usr/bin/env bash
# Checks the mechanical rules in CLAUDE.md for every skill:
# frontmatter name equals the folder name, the bucket README lists the skill,
# and the README's User-/Model-invoked label matches disable-model-invocation.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
errors=0
err() { echo "error: $1" >&2; errors=$((errors + 1)); }

for skill_md in "$REPO"/skills/*/*/SKILL.md; do
  dir="$(dirname "$skill_md")"
  name="$(basename "$dir")"
  bucket="$(basename "$(dirname "$dir")")"
  readme="$REPO/skills/$bucket/README.md"
  where="skills/$bucket/$name"

  fm_name="$(awk '/^---$/{n++; next} n==1 && /^name:/{sub(/^name:[ ]*/, ""); gsub(/["'\'']/, ""); print; exit}' "$skill_md")"
  [ "$fm_name" = "$name" ] || err "$where: frontmatter name '$fm_name' is not the folder name"

  # Label: "User-invoked"/"Model-invoked" on the skill's own line, else the ## heading above it.
  label="$(awk -v link="](./$name/SKILL.md)" '
    /^## User-invoked/ {h="user"} /^## Model-invoked/ {h="model"} /^## / && !/-invoked/ {h=""}
    index($0, link) { if (/User-invoked/) print "user"; else if (/Model-invoked/) print "model"; else print (h == "" ? "none" : h); exit }
  ' "$readme" 2>/dev/null || true)"
  [ -n "$label" ] || { err "$where: not listed in skills/$bucket/README.md"; continue; }
  [ "$bucket" = archive ] && continue

  if grep -q '^disable-model-invocation:[ ]*true' "$skill_md"; then flag=user; else flag=model; fi
  [ "$label" = none ] && { err "$where: README does not say User-invoked or Model-invoked"; continue; }
  [ "$label" = "$flag" ] || err "$where: README says $label-invoked, frontmatter says $flag-invoked"
done

# A skill may only call a linked, model-invoked skill.
while IFS=: read -r file ref; do
  callee="$(echo "$ref" | sed -E 's/.*with .//')"
  target=""
  for b in engineering productivity in-progress; do [ -f "$REPO/skills/$b/$callee/SKILL.md" ] && target="$REPO/skills/$b/$callee/SKILL.md"; done
  if [ -z "$target" ]; then err "${file#$REPO/}: calls '$callee', which is not a linked skill"
  elif grep -q '^disable-model-invocation:[ ]*true' "$target"; then err "${file#$REPO/}: calls '$callee', which is user-invoked"; fi
done < <(grep -roE 'Call the Skill tool with .[a-z0-9-]+' "$REPO"/skills/engineering "$REPO"/skills/productivity "$REPO"/skills/in-progress || true)

# Relative Markdown links resolve.
while IFS=: read -r file ref; do
  path="${ref#](}"; path="${path%%#*}"
  [ -e "$(dirname "$file")/$path" ] || err "${file#$REPO/}: broken link $path"
done < <(grep -roE '\]\(\.\.?/[^)]+' --include='*.md' "$REPO"/skills "$REPO"/docs "$REPO"/README.md "$REPO"/AGENTS.md "$REPO"/CLAUDE.md 2>/dev/null || true)

# The flow mod parses simple-review's closing line: the rule its test quotes must stand in the skill word for word.
rule="$(sed -n "s/^const CLOSING_RULE = '\(.*\)'$/\1/p" "$REPO/mods/flow/hooks/band.test.tsx")"
[ -n "$rule" ] && grep -qF -- "$rule" "$REPO"/skills/*/simple-review/SKILL.md ||
  err "simple-review: its closing line is not the one mods/flow/hooks/band.test.tsx parses"

[ "$errors" -eq 0 ] && echo "ok: all skills pass" || exit 1
