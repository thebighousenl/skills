# Mods live in mods/ and load through CLAUDE_CODE_PLUGIN_DIRS

A mod is a Claude Code hooks module that changes Claude Code's own interface: the status line, a band, a pane, toasts. It is a new kind of thing next to skills and their hooks ([ADR 0005](./0005-skills-ship-hooks.md)), so it gets its own top-level folder: `mods/<name>/`, with `.claude-plugin/plugin.json`, `hooks/hooks.json` and the module.

`scripts/setup.sh` names every folder in `mods/` that has a `plugin.json` in `env.CLAUDE_CODE_PLUGIN_DIRS` of `~/.claude/settings.json`, separated by `:`. Claude Code loads each folder there as it loads a `--plugin-dir`, in every session. Setup owns the entries under this repo's `mods/`, and the dead entries a moved or re-cloned repo leaves: an entry that ends in `/mods/<name>` for a mod this repo ships and points at a folder that no longer exists. It keeps other entries and other env vars, adds nothing twice, and drops an entry whose mod is gone.

Tested before building on it: a scratch mod that writes a file at `session.start`, named only in the `env` of the user settings file (a throwaway `CLAUDE_CONFIG_DIR`), ran under `claude -p`. Two mods separated by `:` both ran. Without the entry, it did not run.

This keeps [ADR 0001](./0001-checkout-and-link-not-a-plugin.md): no marketplace, no install step, no version bump. An edit or `git pull` takes effect at the next session, and an interactive session reloads a changed mod by itself.

## Rejected

- A local marketplace on `mods/` with `claude plugin install`: an install step and a second source of truth, and not needed since the env var works.
- `--plugin-dir` on every launch: not possible for sessions the desktop app starts.
- Mods inside a skill's folder: a mod is not a skill, and the skills folder is flattened into links.
