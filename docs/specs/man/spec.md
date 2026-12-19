# /man

## Problem

I have a growing set of skills and flows, and mid-task I am often unsure which skill to reach for, what comes next in a flow, or what makes a model-invoked skill fire. Asking in chat gives an answer that depends on my wording and on whether the model thinks to read the repo. The flows themselves live in `skills/in-progress/README.md`, so they will scatter once their skills graduate to other buckets.

## Solution

A user-invoked skill, `/man`, that answers from the repo's own files every time it runs: the bucket READMEs, each skill's `SKILL.md` frontmatter, and a new `docs/flows.md`. It has three modes:

- `/man`: an overview of all skills, grouped by what they are for, with drafts tagged "draft".
- `/man <skill>`: a card for one skill.
- `/man <any other text>`: an answer to a question such as "I have a Jira ticket", drawn only from the repo files.

The flows move out of the bucket README into `docs/flows.md`, one flow per section, each opening with a "Start here when…" line.

## User stories

1. As the repo owner, I want to type `/man` and see all my skills grouped by purpose, so that I can pick one without browsing bucket folders.
2. As the repo owner, I want `/man <skill>` to show what it does, when to use it, whether I type it or what makes it fire, what comes before and after it, and what it reads and writes, so that I can use it correctly without opening its `SKILL.md`.
3. As the repo owner, I want `/man <situation>` to tell me which skill or flow to start with and why, so that I get a grounded answer instead of one from the model's memory.
4. As the repo owner, I want each model-invoked skill to show what triggers it, so that I can predict it and call it on purpose.
5. As the repo owner, I want the flows in one place that is independent of buckets, so that moving a skill between buckets does not break a flow's description.
6. As the repo owner, I want `/man` to stay correct as skills change, without maintaining a second copy of their descriptions.

## Decisions

- `man` is user-invoked (`disable-model-invocation: true`) and starts in the `in-progress/` bucket, listed in its README.
- `/man` holds no skill content of its own. Each run reads the bucket READMEs (except `archive/`), the frontmatter of each listed `SKILL.md`, and `docs/flows.md`. Card mode also reads the whole `SKILL.md` of that one skill, for what it reads and writes and what it hands off to.
- `/man` finds the repo by resolving its own base directory (the symlink under `~/.claude/skills`) with `readlink -f`, so it works from any working directory and has no hardcoded path. When that does not lead to a folder with bucket READMEs (for example, the skill was copied instead of linked), `/man` stops with one line: it cannot find the skills repo, and `/man` must be linked by `scripts/link-skills.sh`.
- The overview groups skills by purpose (the flows from `docs/flows.md`, then every skill in no flow under "Other", each with its one-line description and a user- or model-invoked tag), not by bucket. Skills in `in-progress/` are tagged "draft". It fits on about one screen.
- The skill card has exactly five parts: what it does; when to use it; user-invoked, or model-invoked with what makes it fire; what comes before and after it in a flow; what it reads and writes. Anything more belongs in the `SKILL.md` itself.
- An argument that matches a skill name gives that skill's card. Any other argument is answered as a question, using only what the repo files say. When the files do not answer it, `/man` says so instead of guessing.
- Scope is my own skills. Plugin and built-in skills are mentioned only where they overlap with mine, such as `/review` vs `/code-review` and `/implement` vs `/ship`. Those overlaps are written in an "Overlaps" section of `docs/flows.md`, not in `/man`.
- An argument that names a skill that is not mine, such as `code-review`, gets "not one of your skills", plus its overlap note if there is one, and nothing more.
- Archived skills are not shown.
- New file `docs/flows.md` holds every multi-skill flow, each opening with a "Start here when…" line. It starts with the two flows now in `skills/in-progress/README.md`: new work (no ticket yet) and an existing ticket. That README keeps its skill list and links to `docs/flows.md` instead of describing the flows.
- No new rule in `scripts/check-skills.sh` for `docs/flows.md`: not every skill belongs to a flow, and the overview gets its full skill list from the READMEs, which that script already checks.
- ADR 0004 records that flows live in `docs/flows.md` because they cross buckets.

## Testing

- `scripts/check-skills.sh` passes, and `scripts/link-skills.sh` links `man`.
- Manual check in a session started outside this repo, so that path resolution is tested:
  - `/man` shows the grouped overview with drafts tagged, and no archived skills.
  - `/man grilling` shows the five-part card, including its trigger.
  - `/man I have a Jira ticket` points to `/ticket-to-spec` and the existing-ticket flow.
  - `/man how do I deploy` says the repo files do not cover it.
  - `/man code-review` says it is not one of my skills and shows the overlap with `/review`.
  - With the `man` link pointing outside the repo, `/man` stops with the cannot-find-repo line.

## Out of scope

- A cached or generated man page, or any copy of skill descriptions inside `/man`.
- Search, tags or flags such as `--all`.
- A model-invoked variant.
- Full documentation of plugin and built-in skills.
- A lint for `docs/flows.md`.
