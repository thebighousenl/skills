#!/usr/bin/env bash
# Checks that a run file matches the shape in RUN-FILE.md. Exit 0 when it does.
set -euo pipefail
[ $# -eq 1 ] || { echo "usage: $0 <run-file.json>" >&2; exit 2; }

jq -e '
  def keys_are($k): type == "object" and (keys == ($k | sort));
  def str: type == "string";
  def str_or_null: . == null or str;
  # A real UTC moment in YYYY-MM-DDTHH:MM:SSZ: todate gives that shape, and normalises an impossible date or time to other text.
  # shortcut: jq cannot convert a moment before 1970, so those are rejected; fine while run files hold only times of a run.
  def utc: str and (. as $t | try (fromdate | todate == $t) catch false);
  def int_or_null: . == null or (type == "number" and . == floor and . >= 0);
  def finding: keys_are(["axis","text"]) and (.axis | IN("standards","spec","correctness")) and (.text | str);
  def ticket:
    keys_are(["key","title","blockedBy","state","pr","ci","findings","worst","changed","open","question"])
    and (.key | str) and (.title | str)
    and (.blockedBy | type == "array" and all(str))
    and (.state | IN("waiting","building","question","ci","fixing-ci","merged","failed","paused"))
    and (.pr | int_or_null)
    and (.ci | IN(null,"pass","fail"))
    and (.findings | type == "array" and all(finding))
    and all(.worst, .changed, .open, .question; str_or_null);
  keys_are(["version","slug","branch","started","finished","state","tickets","review","finalPr"])
  and .version == 1
  and (.slug | str) and (.branch | str)
  and (.started | utc)
  and (.finished | . == null or utc)
  and ((.state == "done") == (.finished != null))
  and (.state | IN("running","paused","done"))
  and (.tickets | type == "array" and all(ticket))
  and (.review | keys_are(["state","findings"]) and (.state | IN("waiting","running","done")) and (.findings | int_or_null))
  and (.finalPr | int_or_null)
' "$1" >/dev/null 2>&1 || { echo "error: $1 does not match the run file shape in RUN-FILE.md" >&2; exit 1; }
