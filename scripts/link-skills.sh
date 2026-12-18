#!/usr/bin/env bash
# Links every skill outside skills/archive/ into ~/.claude/skills as a symlink,
# so `git pull` keeps them current. Re-run after adding, moving, renaming or
# archiving a skill. Never deletes anything that is not a symlink into this repo.
# Written for bash 3.2 (macOS default): no associative arrays.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${SKILLS_DEST:-$HOME/.claude/skills}"

# A DEST that resolves into this repo would write links into our own tree.
if [ -L "$DEST" ]; then
  case "$(readlink -f "$DEST")" in
    "$REPO" | "$REPO"/*)
      echo "error: $DEST is a symlink into this repo. Remove it and re-run." >&2
      exit 1
      ;;
  esac
fi
mkdir -p "$DEST"

names=()
srcs=()
while IFS= read -r -d '' skill_md; do
  src="$(dirname "$skill_md")"
  names+=("$(basename "$src")")
  srcs+=("$src")
done < <(find "$REPO/skills" -name SKILL.md -not -path "$REPO/skills/archive/*" -print0)

if [ "${#names[@]}" -eq 0 ]; then
  echo "no skills found under $REPO/skills"
else
  # Linking flattens buckets, so a name may exist only once across buckets.
  dups="$(printf '%s\n' "${names[@]}" | sort | uniq -d)"
  if [ -n "$dups" ]; then
    echo "error: duplicate skill names across buckets: $dups" >&2
    exit 1
  fi
fi

is_current_src() {
  local s
  for s in ${srcs[@]+"${srcs[@]}"}; do [ "$s" = "$1" ] && return 0; done
  return 1
}

# Prune our links whose skill was renamed, moved, archived or deleted.
for link in "$DEST"/* "$DEST"/.[!.]*; do
  [ -L "$link" ] || continue
  target="$(readlink "$link")"
  case "$target" in "$REPO/skills/"*) ;; *) continue ;; esac
  if ! is_current_src "$target" || [ "$(basename "$link")" != "$(basename "$target")" ]; then
    rm "$link"
    echo "unlinked $(basename "$link")"
  fi
done

skipped=0
for i in ${names[@]+"${!names[@]}"}; do
  name="${names[$i]}"
  src="${srcs[$i]}"
  target="$DEST/$name"
  if [ -L "$target" ] && [ "$(readlink "$target")" = "$src" ]; then
    continue
  fi
  if [ -e "$target" ] || [ -L "$target" ]; then
    echo "skip $name: $target exists and is not a link into this repo" >&2
    skipped=1
    continue
  fi
  ln -s "$src" "$target"
  echo "linked $name -> $src"
done

echo "done: ${#names[@]} skill(s) in $DEST"
exit "$skipped"
