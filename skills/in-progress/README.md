# In progress

Drafts I am trying out. Linked, so I can use them. They move to `engineering/` or `productivity/` once I reach for them regularly.

## Planning

- **[wayfinder](./wayfinder/SKILL.md)**: `/wayfinder <idea>` charts an idea too big for one session as a map of decision tickets; `/wayfinder <map>` resolves the next one. Ends in `/to-spec`. User-invoked.

## Building

- **[implement](./implement/SKILL.md)**: `/implement <ticket, slug or task>` implements one ticket, a spec without tickets, or a plain task on its own branch, runs `simple-review` once, and opens the MR or PR. User-invoked.
- **[simple-review](./simple-review/SKILL.md)**: One reviewer covers standards, spec and correctness of one ticket's diff. Called by `/implement`. Model-invoked.
- **[comprehensive-review](./comprehensive-review/SKILL.md)**: Full review since a fixed point: checks, then Standards (with smells), Spec and Correctness in three parallel sub-agents. Called by `/implement-all` before the final PR. Model-invoked.
- **[implement-all](./implement-all/SKILL.md)**: `/implement-all <slug>` builds every ticket of a spec in order, each in a fresh sub-agent, merges each ticket PR into `feature/<slug>` once CI is green, and opens one PR into the default branch. User-invoked.

## Debugging

- **[diagnosing-bugs](./diagnosing-bugs/SKILL.md)**: Diagnosis loop for hard bugs and performance regressions: build a tight red-capable feedback loop first, then reproduce, hypothesise, instrument, fix with a regression test, and clean up. Standalone. Model-invoked.

## Domain language

- **[domain-modeling](./domain-modeling/SKILL.md)**: While designing, challenge terms against `GLOSSARY.md`, write approved entries, and offer ADRs in `docs/adr/`. Model-invoked.

## Reply style

- **[concise](./concise/SKILL.md)**: Short, plain replies that point to files instead of pasting them. `/concise` on, `/concise off` off; it lasts across `/clear`. User-invoked.
