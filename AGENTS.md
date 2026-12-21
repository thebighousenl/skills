This repo is my personal set of agent skills. It is a plain git checkout: `scripts/setup.sh` symlinks each skill into `~/.claude/skills`. There is no plugin and no marketplace. [ADR 0001](./docs/adr/0001-checkout-and-link-not-a-plugin.md) records why.

## Buckets

Skills live in bucket folders under `skills/`:

- `engineering/`: daily code work
- `productivity/`: daily non-code workflow tools
- `in-progress/`: drafts I am trying out. Linked, so I can use them.
- `archive/`: no longer used. Not linked.

A new skill starts in `in-progress/`. It moves to `engineering/` or `productivity/` once I reach for it regularly, and to `archive/` once I stop.

## Rules

- A skill is a folder `skills/<bucket>/<name>/` with a `SKILL.md`. The `name` in its frontmatter equals the folder name.
- Folder names are unique across all buckets, because linking flattens the buckets into one directory. `scripts/setup.sh` refuses duplicates.
- Every skill is either user-invoked or model-invoked. See [.agents/invocation.md](./.agents/invocation.md).
- A skill that needs another skill says "Call the Skill tool with `<name>`". It never links into another skill's folder. Shared reference files live inside the skill that owns them.
- Each bucket `README.md` lists every skill in that bucket, one line each, with the name linked to its `SKILL.md`. `engineering/` and `productivity/` group them under **User-invoked** and **Model-invoked**.
- After you add, rename, move or archive a skill, update the bucket `README.md`s and run `scripts/setup.sh`.
- When a change adds a skill to a flow, removes it, or changes its place in a chain, update `docs/flows.md`. `/man` reads it, so a stale flow gives wrong answers.
- A skill that needs a hook ships it in `hooks/hooks.json`, and `scripts/setup.sh` installs it into `~/.claude/settings.json`. See [ADR 0005](./docs/adr/0005-skills-ship-hooks.md).
- A mod is a folder `mods/<name>/` with `.claude-plugin/plugin.json`, `hooks/hooks.json` and its hooks module. `scripts/setup.sh` makes every mod load in every session. Check a mod with `claude plugin validate mods/<name>` and `claude plugin test mods/<name>`; `scripts/test-mods.sh` runs both for every mod, and CI runs it. See [ADR 0008](./docs/adr/0008-mods-load-through-plugin-dirs.md).
- After you change `scripts/setup.sh`, run `scripts/test-setup.sh`.
- Keep skills short. A skill that grows long makes the model's output long too.
- This repo is public. Never write work details into it: no Jira project keys, client names, internal URLs or Cloud IDs. Those belong in each work repo's `CLAUDE.local.md`.
- When a decision about this repo is settled and not obvious, record it as a short ADR in `docs/adr/`.
