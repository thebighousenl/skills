# In progress

Drafts I am trying out. Linked, so I can use them. They move to `engineering/` or `productivity/` once I reach for them regularly.

## Spec and ticket flow

[`/setup-tracker`](../engineering/setup-tracker/SKILL.md) (once per repo) → `/research` (optional) → `/to-spec` → commit the spec → `/to-tickets <slug>` → `/implement <ticket or slug>` → [`/review`](../engineering/review/SKILL.md). See [ADR 0002](../../docs/adr/0002-specs-in-repo-tickets-in-tracker.md).

- **[research](./research/SKILL.md)**: Answer a question from primary sources in a background agent, saved with citations to `<specs>/<slug>/research.md` or `docs/research/`. Model-invoked.
- **[to-spec](./to-spec/SKILL.md)**: Turn the conversation into `docs/specs/<slug>/spec.md`. User-invoked.
- **[to-tickets](./to-tickets/SKILL.md)**: Split a spec into tracker tickets with "blocked by" links, listed in `tickets.md`. User-invoked.
- **[implement](./implement/SKILL.md)**: Implement one ticket on its own branch and open the MR or PR. User-invoked.

## Domain language

- **[domain-modeling](./domain-modeling/SKILL.md)**: While designing, challenge terms against `GLOSSARY.md`, write approved entries, and offer ADRs in `docs/adr/`. Model-invoked.
