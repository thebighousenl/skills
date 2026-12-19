# In progress

Drafts I am trying out. Linked, so I can use them. They move to `engineering/` or `productivity/` once I reach for them regularly.

## Spec and ticket flow

How these skills chain together, and where to start: [docs/flows.md](../../docs/flows.md).

- **[research](./research/SKILL.md)**: Answer a question from primary sources in a background agent, saved with citations to `<specs>/<slug>/research.md` or `docs/research/`. Model-invoked.
- **[to-spec](./to-spec/SKILL.md)**: Turn the conversation into `docs/specs/<slug>/spec.md`. User-invoked.
- **[review-spec](./review-spec/SKILL.md)**: Find the gaps in a spec, ask about them, and fill them in. Model-invoked.
- **[ticket-to-spec](./ticket-to-spec/SKILL.md)**: Turn an existing ticket into a reviewed spec and point the ticket at it. User-invoked.
- **[to-tickets](./to-tickets/SKILL.md)**: Split a spec into tracker tickets with "blocked by" links, listed in `tickets.md`. User-invoked.
- **[implement](./implement/SKILL.md)**: Implement one ticket on its own branch and open the MR or PR. User-invoked.

## Domain language

- **[domain-modeling](./domain-modeling/SKILL.md)**: While designing, challenge terms against `GLOSSARY.md`, write approved entries, and offer ADRs in `docs/adr/`. Model-invoked.

## Stress-testing

- **[grilling](./grilling/SKILL.md)**: Grill an idea, decision or fix in rounds of questions, attacking its assumptions, until we agree. Model-invoked.
- **[grill-me](./grill-me/SKILL.md)**: `/grill-me <subject>` starts `grilling`. User-invoked.

## Skill help

- **[man](./man/SKILL.md)**: `/man` for an overview of my skills, `/man <skill>` for one skill's card, `/man <question>` for which skill to use when. User-invoked.

## Reply style

- **[concise](./concise/SKILL.md)**: Short, plain replies that point to files instead of pasting them. `/concise` on, `/concise off` off; it lasts across `/clear`. User-invoked.
