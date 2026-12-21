#!/usr/bin/env bash
# Links every skill outside skills/archive/ into ~/.claude/skills as a symlink,
# so `git pull` keeps them current. Re-run after adding, moving, renaming or
# archiving a skill. Never deletes anything that is not a symlink into this repo.
# Then merges each linked skill's hooks/hooks.json into ~/.claude/settings.json
# (ADR 0005). It owns only hooks whose command points into the skills folder.
# Then names each mod in mods/ in env.CLAUDE_CODE_PLUGIN_DIRS of that file
# (ADR 0008). It owns the entries under this repo's mods/ folder, and dead
# entries ending in /mods/<name> of a mod this repo ships (a moved or re-cloned repo).
# Written for bash 3.2 (macOS default): no associative arrays.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${SKILLS_DEST:-$HOME/.claude/skills}"
SETTINGS="${SETTINGS_FILE:-$HOME/.claude/settings.json}"

command -v jq >/dev/null || { echo "error: jq not found; it ships with macOS 15+ at /usr/bin/jq" >&2; exit 1; }
if [ -e "$SETTINGS" ] && ! jq -e 'type == "object"' "$SETTINGS" >/dev/null 2>&1; then
  echo "error: $SETTINGS is not a valid JSON object; nothing changed" >&2
  exit 1
fi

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

for src in ${srcs[@]+"${srcs[@]}"}; do
  frag="$src/hooks/hooks.json"
  if [ -e "$frag" ] && ! jq -e 'type == "object"' "$frag" >/dev/null 2>&1; then
    echo "error: $frag is not a valid JSON object; nothing changed" >&2
    exit 1
  fi
done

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

# Hooks: fragments of linked skills, and names in DEST we do not own.
frags=()
foreign=()
for entry in "$DEST"/* "$DEST"/.[!.]*; do
  [ -e "$entry" ] || [ -L "$entry" ] || continue
  target="$(readlink "$entry" || true)"
  case "$target" in
    "$REPO/skills/"*) [ -f "$target/hooks/hooks.json" ] && frags+=("$target/hooks/hooks.json") ;;
    *) foreign+=("$(basename "$entry")") ;;
  esac
done

# Mods: every folder in mods/ with a plugin manifest.
mods=""
for manifest in "$REPO"/mods/*/.claude-plugin/plugin.json; do
  [ -f "$manifest" ] && mods="$mods${mods:+:}$(dirname "$(dirname "$manifest")")"
done

old="$( [ -e "$SETTINGS" ] && jq . "$SETTINGS" || echo '{}')"

# Dead entries: /mods/<name> of a mod we ship, whose folder is gone. jq cannot test folders.
dead=()
while IFS= read -r dir; do
  [ -n "$dir" ] && [ ! -d "$dir" ] || continue
  for manifest in "$REPO"/mods/*/.claude-plugin/plugin.json; do
    [ -f "$manifest" ] || continue
    case "$dir" in */mods/"$(basename "$(dirname "$(dirname "$manifest")")")") dead+=("$dir") ;; esac
  done
done < <(jq -r '.env.CLAUDE_CODE_PLUGIN_DIRS // "" | split(":")[]' <<<"$old")
new="$(jq -n --arg p "$DEST/" --arg m "$REPO/mods/" --arg mods "$mods" --argjson old "$old" \
  --argjson foreign "$(printf '%s\n' ${foreign[@]+"${foreign[@]}"} | jq -R . | jq -s 'map(select(. != ""))')" \
  --argjson dead "$(printf '%s\n' ${dead[@]+"${dead[@]}"} | jq -R . | jq -s 'map(select(. != ""))')" '
  def owned: (.command // "") as $c
    | ($c | startswith($p)) and ($foreign | index($c | ltrimstr($p) | split("/")[0])) == null;
  [inputs | walk(if type == "string" then gsub("@SKILLS@/"; $p) else . end)] as $frags
  | $old
  | .hooks = ((.hooks // {})
      | map_values(map(.hooks = ((.hooks // []) | map(select(owned | not)))) | map(select(.hooks != [])))
      | with_entries(select(.value != [])))
  | reduce ($frags[] | to_entries[]) as $e (.; .hooks[$e.key] += $e.value)
  | if .hooks == {} then del(.hooks) else . end
  | ([(.env.CLAUDE_CODE_PLUGIN_DIRS // "") | split(":")[] | select(. != "" and (startswith($m) | not) and (IN($dead[]) | not))]
      + ($mods | split(":") | map(select(. != "")))) as $dirs
  | if $dirs != [] then .env.CLAUDE_CODE_PLUGIN_DIRS = ($dirs | join(":"))
    elif .env.CLAUDE_CODE_PLUGIN_DIRS then del(.env.CLAUDE_CODE_PLUGIN_DIRS) | if .env == {} then del(.env) else . end
    else . end
' ${frags[@]+"${frags[@]}"} </dev/null)"

if [ "$new" = "$old" ]; then
  echo "hooks and mods: $SETTINGS unchanged"
else
  [ -L "$SETTINGS" ] && SETTINGS="$(readlink -f "$SETTINGS")"
  mkdir -p "$(dirname "$SETTINGS")"
  [ -e "$SETTINGS" ] && cp "$SETTINGS" "$SETTINGS.bak" && echo "previous settings in $SETTINGS.bak"
  tmp="$(mktemp "$SETTINGS.XXXXXX")"
  printf '%s\n' "$new" >"$tmp"
  mv "$tmp" "$SETTINGS"
  echo "hooks and mods: updated $SETTINGS"
fi
exit "$skipped"
