# Skills can ship hooks, and setup.sh installs them

A skill that must outlive the conversation, such as a mode that stays on after `/clear`, needs a hook. Hooks in a skill's frontmatter are removed on `/clear`, and a plugin goes against [ADR 0001](./0001-checkout-and-link-not-a-plugin.md). So a skill may ship `hooks/hooks.json`: the `hooks` object to merge into `~/.claude/settings.json`, with its scripts next to it. A command starts with `@SKILLS@/<name>/`, and `scripts/setup.sh` replaces `@SKILLS@` with the skills folder, so the command runs through the skill's link and keeps working when the skill changes bucket.

`setup.sh` owns every hook whose command points into the skills folder, except under a folder there that is not a link into this repo. On each run it removes the hooks it owns and adds those of the linked skills again, so re-runs add nothing twice and an archived skill loses its hooks. It needs `jq`, refuses a settings file that is not valid JSON, and keeps the previous file as `settings.json.bak`.

## Rejected

- Hooks in skill frontmatter: removed on `/clear`.
- A plugin: see ADR 0001.
- Adding the hooks to `settings.json` by hand: a second install step that drifts from the repo.
