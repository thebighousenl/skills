#!/usr/bin/env bash
# Self-check for /implement-all's run file: the example passes, broken files fail.
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)/skills/in-progress/implement-all"
CHECK="$DIR/check-run-file.sh"
EXAMPLE="$DIR/run-file.example.json"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }
bad() { jq "$1" "$EXAMPLE" > "$TMP/f.json"; ! "$CHECK" "$TMP/f.json" 2>/dev/null || fail "accepted: $1"; }

"$CHECK" "$EXAMPLE" || fail "example rejected"
echo '{oops' > "$TMP/f.json"; ! "$CHECK" "$TMP/f.json" 2>/dev/null || fail "accepted invalid JSON"
bad '.version = 2'
bad 'del(.finalPr)'
bad '.extra = 1'
bad '.state = "stopped"'
bad '.started = "yesterday"'
bad 'del(.finished)'
bad '.finished = "later"'
bad '.finished = "2026-12-21T12:05:00Z"'
bad '.state = "done"'
jq '.state = "done" | .finished = "2026-12-21T12:05:00Z"' "$EXAMPLE" > "$TMP/f.json"
"$CHECK" "$TMP/f.json" || fail "finished run rejected"
bad '.started = "2026-02-30T10:00:00Z"'
bad '.started = "2026-02-29T10:00:00Z"'
bad '.started = "2026-01-01T25:61:00Z"'
bad '.started = "2026-01-01T10:00:60Z"'
bad '.state = "done" | .finished = "2026-04-31T12:00:00Z"'
jq '.started = "2028-02-29T10:00:00Z"' "$EXAMPLE" > "$TMP/f.json"
"$CHECK" "$TMP/f.json" || fail "leap day rejected"
bad '.tickets[0].state = "ci-failed"'
bad '.tickets[0].ci = "green"'
bad '.tickets[0].pr = "51"'
bad '.tickets[0].findings[0].axis = "style"'
bad 'del(.tickets[1].question)'
bad '.review.state = "skipped"'
bad '.review.findings = 1.5'

# A write in a throwaway repo lands in the git common dir, whole.
git init -q "$TMP/repo"
RUN="$(git -C "$TMP/repo" rev-parse --path-format=absolute --git-common-dir)/implement-all"
mkdir -p "$RUN" && cp "$EXAMPLE" "$RUN/checkout-v2.json.tmp"
"$CHECK" "$RUN/checkout-v2.json.tmp" && mv "$RUN/checkout-v2.json.tmp" "$RUN/checkout-v2.json"
[ -f "$RUN/checkout-v2.json" ] && [ ! -e "$RUN/checkout-v2.json.tmp" ] || fail "write did not land"
[ -z "$(git -C "$TMP/repo" status --porcelain)" ] || fail "git sees the run file"

echo "run file: all checks pass"
