# /implement-all merges into a spec branch, never the default branch

`/implement-all` builds every ticket of a spec in one run. Ticket 2 usually needs ticket 1, so ticket 1 must be merged somewhere before ticket 2 starts. The run creates `feature/<slug>`, opens each ticket PR into it, and merges that PR itself once CI is green. At the end it opens one PR from `feature/<slug>` into the default branch, which I review and merge.

The agent's review and CI check its own work: the same model wrote the code, the tests and the review. So the agent may merge only into the spec branch. The human gate stays at the default branch.

Each ticket runs in a fresh sub-agent that reads `~/.claude/skills/implement/SKILL.md` and follows it with overrides. `/implement` is user-invoked, so the Skill tool cannot start it, and a copy of its steps would drift. This is the one place a skill reads another skill's file.

## Rejected

- Merge each ticket into the default branch when CI is green: no human review before the default branch, and branch protection often forbids it.
- Stacked PRs, each on the previous ticket's branch: a review change low in the stack means rebasing everything above it.
- One branch and one PR for the whole spec: loses the per-ticket PR and review.
- Make `/implement` model-invoked: the model could then start it on its own.
