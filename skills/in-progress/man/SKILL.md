---
name: man
description: "My skills: an overview, one skill's card, or which skill to use when."
disable-model-invocation: true
---

# Man

Answer only from the skills repo's files. Hold no skill list of your own, and never answer from memory.

## Find the repo

The repo is three folders above this skill's resolved base directory: `readlink -f <base directory>/../../..`. It must contain `skills/*/README.md`. If it does not, reply only: "Can't find the skills repo: `/man` must be linked by `scripts/link-skills.sh`." and stop.

## Read

- The `README.md` of every bucket except `archive/`, and the frontmatter of every skill they list.
- `docs/flows.md`.

## Answer

Argument `$ARGUMENTS`:

- **None:** the overview, on about one screen. First each flow from `docs/flows.md`: its "Start here when…" line and its chain. Then every skill in no flow, under **Other**: name, one-line description, "user-invoked" or "model-invoked". Tag skills in `in-progress/` as "draft". No archived skills.
- **One of my skill names:** also read that skill's whole `SKILL.md`, then give its card, these five parts and nothing more:
  1. What it does.
  2. When to use it.
  3. User-invoked, or model-invoked and what makes it fire (from its description).
  4. What comes before and after it in a flow, or "in no flow".
  5. What it reads and writes.
- **Another skill's name**, such as a plugin or built-in one: "Not one of your skills.", plus its note from the Overlaps section of `docs/flows.md` if there is one. Stop.
- **Anything else:** a question. Answer which skill or flow to start with, and why, citing the file you got it from. If the files do not answer it, say so. Do not guess.
