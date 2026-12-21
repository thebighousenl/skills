# Flow mods fixes

Reviewed: 2026-12-21

## Problem

The final review of [flow-mods](../flow-mods/spec.md) left three small bugs open. Each one is independent of the others.

1. **A branch that starts with digits is taken for a ticket branch.** The flow mod reads any branch named `<digits>-<rest>` as the branch of ticket `#<digits>`. On a branch like `2024-cleanup`, the band calls `gh` for issue #2024, shows that issue's title in the status line, and may take its spec as the current spec.
2. **The run file check accepts impossible timestamps.** `check-run-file.sh` checks only the shape of `started` and `finished`, so `2026-02-30T25:61:00Z` passes. The `/implement-all` pane then fails to parse the start time and shows "run file unreadable", although every write was checked.
3. **Setup leaves dead mod paths behind.** When this repo is moved or cloned to a new folder, `setup.sh` drops only the `CLAUDE_CODE_PLUGIN_DIRS` entries under the repo's current `mods/` folder. Entries for the old location stay in `~/.claude/settings.json` and point at folders that no longer exist.

## Solution

1. A branch counts as a ticket branch only when the ticket number is listed in the `tickets.md` of a spec in this repo. `2024-cleanup` is then an ordinary branch: no `gh` call, no ticket in the status line, and the band falls back to the last slug a flow skill was called with.
2. `check-run-file.sh` rejects a `started` or `finished` value that is not a real UTC moment, so `/implement-all` never writes one the pane cannot read.
3. `setup.sh` also removes the `CLAUDE_CODE_PLUGIN_DIRS` entries that point at a folder that no longer exists and that end in `/mods/<name>` for a mod this repo ships (today `flow` and `glossary`).

## User stories

1. As the user on a branch like `2024-cleanup`, I want the band and status line to ignore the leading number, so that they do not show an unrelated issue or spec.
2. As the user on a real ticket branch like `42-price-rules`, I want the band to keep finding the ticket and its spec as it does now, so that the fix costs me nothing.
3. As the user running `/implement-all`, I want the run file check to reject impossible start and finish times, so that the pane never shows "run file unreadable" after a checked write.
4. As the user who moved or re-cloned this repo, I want `setup.sh` to remove the old mod paths from my settings, so that Claude Code does not try to load mods from folders that are gone.
5. As the user with mods from another repo or another live checkout in `CLAUDE_CODE_PLUGIN_DIRS`, I want setup to keep those entries, so that it never turns off a mod that still exists.

## Decisions

### Fix 1: ticket branches

- The flow mod's band module changes. A branch `<n>-<rest>` is a ticket branch only when `- #<n>` appears in a `tickets.md` under any spec folder in the specs folder: first in the working tree, then in the history of any branch. The same list format the band already reads for the `tickets` step.
- The check happens before any `gh` call, so a non-ticket branch never asks `gh` for that issue.
- Where the slug comes from does not change: on a ticket branch it is still the issue's `Spec:` line, as the flow-mods spec decided.
- A branch that is not a ticket branch falls through to the next rule: the last slug a flow skill was called with in this repo.
- The history matters because `/implement` commits an uncommitted `tickets.md` on the first ticket's branch, and creates each ticket branch from the default branch. A second ticket branch made while the first PR is open has no `tickets.md` on disk, but it is still a ticket branch.
- Title and slug that the mod already stored for a wrongly fetched number stay in the store. They are never read again, so no clean-up is needed.

### Fix 2: run file timestamps

- `check-run-file.sh` changes; `RUN-FILE.md` and the pane do not.
- A timestamp is valid when it has the current `YYYY-MM-DDTHH:MM:SSZ` shape and is a real date and time: a real day of that month (leap years included), hour 00–23, minute and second 00–59. The check converts the value to a moment and back, and accepts it only when it gets the same text back.
- Leap seconds (`:60`) are rejected. `/implement-all` never needs them.

### Fix 3: dead mod paths in setup

- `setup.sh` changes. Besides the entries under the repo's current `mods/` folder, it now also owns each entry that both:
  - ends in `/mods/<name>`, where `<name>` is a folder in this repo's `mods/` with a plugin manifest, and
  - points at a folder that does not exist.
- Setup drops those entries. It keeps every other entry, including a `/mods/flow` of another checkout that still exists.
- The mod names come from this repo's `mods/` folder, not from a fixed list, so a new mod is covered without a change to setup.
- ADR 0008 says setup owns "only the entries under this repo's `mods/`". Update that sentence to include the dead entries above.

## Testing

Each fix gets its test at the level its existing tests use. Each test fails without its fix.

1. **Band:** add rows to the band's table of repo states: a branch `2024-cleanup` with no `tickets.md` listing #2024 shows the last slug and makes no `gh issue view 2024` call; a branch `2024-cleanup` whose spec's `tickets.md` lists #2024 still counts as a ticket branch. A ticket branch whose `tickets.md` is only in another branch's history counts too. The existing ticket branch rows keep passing.
2. **Run file:** add `bad` cases to `scripts/test-run-file.sh`: `started` as `2026-02-30T10:00:00Z`, `2026-02-29T10:00:00Z` (not a leap year), and `2026-01-01T25:61:00Z`, and `finished` as an impossible time on a done run. The example file keeps passing, and a 29 February in a leap year passes.
3. **Setup:** extend `scripts/test-setup.sh`: settings that hold a dead `/old/place/mods/flow`, a living `/mods/flow` of another folder, and `/other/mod`. After a run, the dead entry is gone, the living ones stay, and this repo's mods are added once.

## Out of scope

- Other open findings of the flow-mods review: whole-day `Reviewed:` dates, long or renamed issue titles, needs-you toasts for bot comments, the `review` step during `/implement-all`, and the untested glossary pane cases.
- Making the pane's own start time check stricter. The fix is at the writer's check.
- Cleaning stale ticket entries out of the mod's store.
- Removing dead entries of mods this repo does not ship.
