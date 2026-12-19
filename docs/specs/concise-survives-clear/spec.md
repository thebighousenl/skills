# Concise mode survives /clear

## Problem

`/concise` lives only in the conversation. After `/clear`, or in a new session, concise mode is gone and the user must type `/concise` again. The [concise-mode spec](../concise-mode/spec.md) chose "no hooks" and accepted this. In daily use it is a nuisance. See [the research](../../research/keep-concise-mode-after-clear.md).

## Solution

Concise mode becomes a lasting, global switch. `/concise` turns it on and `/concise off` turns it off, and the choice holds across `/clear`, new sessions and every project until the user switches again. Two hooks make this work, shipped inside the `concise` skill. The link script is renamed `scripts/setup.sh` and, besides linking skills, installs the hooks that skills ship into `~/.claude/settings.json`.

## User stories

1. As the user, I want `/concise` to stay on after `/clear`, so that I do not re-enable it every time.
2. As the user, I want `/concise off` to stay off after `/clear`, so that `/clear` never changes the mode.
3. As the user, I want the mode to hold in new sessions and in every project, so that it is one global switch.
4. As the user, I want one command, `scripts/setup.sh`, to link the skills and install their hooks, so that a fresh machine needs one step.
5. As the user, I want `setup.sh` to leave the rest of my `~/.claude/settings.json` alone, so that my other settings and hooks survive.
6. As the user, I want `setup.sh` to be safe to re-run, so that running it after every change adds nothing twice.
7. As the user, I want hooks of an archived or removed skill to be taken out of my settings, so that no hook points at a missing script.
8. As the user, I want a clear error and no change when `jq` is missing or my settings file is not valid JSON, so that `setup.sh` never breaks my settings.

## Decisions

- **Hooks live in settings, not in skill frontmatter.** The docs say skill frontmatter hooks are removed on `/clear`. Hooks go in `~/.claude/settings.json`, the only location that applies in every project. No plugin, per ADR 0001.
- **A skill may ship hooks.** A skill folder can hold a `hooks/` folder with its scripts and a settings fragment: the `hooks` object to merge, in the shape `~/.claude/settings.json` uses. `concise` is the first skill to do so. This is a new repo rule, recorded in ADR 0005, and added to the rules in `AGENTS.md`.
- **Hook commands point through the link.** A fragment refers to its script through a placeholder for the skills folder. `setup.sh` replaces it with the real skills folder (`~/.claude/skills`, or `SKILLS_DEST`), so the command runs through the skill's link, not the repo bucket. The hook keeps working when the skill moves between buckets, and tests can use a throwaway folder.
- **State.** One global state file outside the repo, `~/.claude/concise-mode`, holding `on` or `off`. A missing file means off, the same as today. No per-project or per-session state.
- **Recording the switch.** A `UserPromptSubmit` hook reads the typed prompt. `/concise off` writes `off`. `/concise`, `/concise on` or `/concise <anything else>` writes `on`, matching the skill's own argument rule. It prints nothing: the skill itself replies "Concise mode on." or "Concise mode off.". The docs confirm this hook sees the command as typed, not the expanded skill.
- **Restoring the mode.** A `SessionStart` hook with no matcher, so it fires on `startup`, `resume`, `clear` and `compact`. If the state is `on`, it prints the `## Rules` section of the concise `SKILL.md` to stdout, with one line saying concise mode is on. The rules stay in `SKILL.md`: one copy. If the state is `off` or missing, it prints nothing.
- **No "normal mode".** The skill drops the plain "normal mode" phrase: only `/concise off` ends the mode. Ponytail uses the same phrase, so it would end both modes at once, and a hook cannot match free text reliably.
- **`scripts/setup.sh`** replaces `scripts/link-skills.sh`, which is removed. It does what the link script does today, then installs hooks:
  - It collects the fragments of all linked skills (not `archive/`) and merges them into `~/.claude/settings.json`. A hook is identified by its exact command text: one already present is not added again.
  - It owns only hooks whose command points into the skills folder. It removes such a hook when its skill is no longer linked, and then removes a matcher group left with no hooks. It never touches any other entry.
  - When a skill cannot be linked because a foreign folder holds its name, it still installs the hooks of the skills it did link, and still exits non-zero as today.
  - It needs `jq`. macOS ships it at `/usr/bin/jq`, and GitHub's Ubuntu runners have it. Without `jq` it stops with an error before any change.
  - If the settings file is not valid JSON, it stops with an error and changes nothing. If the file is missing, it creates it.
  - Only when the settings change, it first copies the file to `settings.json.bak` next to it, overwriting the previous backup. It replaces the file in one step, so a failed run leaves the old file.
  - `SETTINGS_FILE` overrides the settings path, as `SKILLS_DEST` already overrides the skills folder, so tests never touch the real files.
- **Renames.** `scripts/test-link-skills.sh` becomes `scripts/test-setup.sh`. Every reference moves to the new names: `AGENTS.md`, `README.md`, the CI workflow, ADR 0001's install command, and the `/man` skill's error message. Older specs keep the old name: they record history.
- **Concise skill text.** `SKILL.md` drops "normal mode" and notes that the mode lasts until switched, across `/clear` and new sessions. The concise-mode spec's "No hooks" decision is superseded by this spec and ADR 0005.

## Testing

- `scripts/test-setup.sh` extends the existing link test, against a throwaway repo, skills folder and settings file:
  - Hook entries are merged in, and a second run is idempotent.
  - Other keys and other hook entries in the settings file are kept.
  - Archiving or renaming a skill removes its hook entries, and an emptied matcher group.
  - A foreign folder blocking one skill: the other skills' hooks are still installed, and the script exits non-zero.
  - A run that changes nothing leaves no new backup.
  - Invalid JSON in the settings file: the script exits non-zero and the file is unchanged.
  - No `jq` on `PATH`: the script exits non-zero and nothing is written.
- A test for the concise hook script: a `/concise` prompt writes `on`, `/concise off` writes `off`, any other prompt leaves the state alone; SessionStart prints the rules only when the state is `on`. State goes to a throwaway path through an override.
- CI runs `scripts/check-skills.sh` and `scripts/test-setup.sh`.
- Manual check: run `scripts/setup.sh`, type `/concise`, then `/clear`, and see a concise reply; `/concise off`, `/clear`, and see a normal reply.

## Out of scope

- Per-project or per-session concise state.
- Intensity levels.
- Output styles, including the built-in `Concise` style.
- Hooks for any skill other than `concise`, beyond the general install mechanism.
- Shipping as a plugin.
- Supporting systems other than macOS for running `setup.sh`, apart from the Ubuntu CI runner.
