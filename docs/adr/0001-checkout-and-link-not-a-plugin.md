# Install by git checkout and symlinks, not as a plugin

The repo layout follows [mattpocock/skills](https://github.com/mattpocock/skills), which is released as a Claude Code plugin through marketplaces. This repo is only for me, so it is installed differently:

```sh
git clone https://github.com/thebighousenl/skills.git ~/.skills && ~/.skills/scripts/link-skills.sh
```

- An edit or a `git pull` takes effect immediately. There is no version bump and no reinstall.
- Skills keep their plain names (`/explain`), not a plugin prefix (`/<plugin>:explain`).
- There are no plugin manifests, changesets or release workflow to maintain.

Cost: after a skill is added, renamed or moved, I must re-run the link script. It prunes stale links and never deletes anything that is not a symlink into this repo, because `~/.claude/skills` also holds folders that other tools manage (`synced/`, `.trash/`).

Revisit if I want to share the set with others: then a `.claude-plugin/` manifest is the route.
