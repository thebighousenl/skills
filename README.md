# Skills

My personal agent skills for Claude Code.

## Install

```sh
git clone https://github.com/thebighousenl/skills.git ~/.skills
~/.skills/scripts/setup.sh
```

This links every skill outside `skills/archive/` into `~/.claude/skills`. It also adds the hooks some skills ship to `~/.claude/settings.json`, and needs `jq`, which macOS ships. `git pull` keeps them current. Re-run the script after a skill is added, renamed, moved or archived.

## Skills

- [engineering](./skills/engineering/README.md): daily code work
- [productivity](./skills/productivity/README.md): daily non-code workflow tools
- [in-progress](./skills/in-progress/README.md): drafts I am trying out
- [archive](./skills/archive/README.md): no longer used, not linked

How the repo works: [AGENTS.md](./AGENTS.md).

## Credits

Structure and conventions adapted from [mattpocock/skills](https://github.com/mattpocock/skills) (MIT). `explain` is adapted from its `wait-what` skill.
