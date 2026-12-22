# Engineering

Daily code work. How the spec and ticket skills chain together: [docs/flows.md](../../docs/flows.md).

## User-invoked

Reachable only when I type them (`disable-model-invocation: true`).

- **[setup-tracker](./setup-tracker/SKILL.md)**: Set up this repo's tracker config in `CLAUDE.local.md`.
- **[retro](./retro/SKILL.md)**: Retrospective on a coding session: suggest changes to steering files, checks, tools and skills.
- **[to-spec](./to-spec/SKILL.md)**: Turn the conversation into `docs/specs/<slug>/spec.md`.
- **[ticket-to-spec](./ticket-to-spec/SKILL.md)**: Turn an existing ticket into a reviewed spec and point the ticket at it.
- **[to-tickets](./to-tickets/SKILL.md)**: Split a spec into tracker tickets with "blocked by" links, listed in `tickets.md`.
- **[grill-me](./grill-me/SKILL.md)**: `/grill-me <subject>` starts `grilling`.
- **[wayfinder](./wayfinder/SKILL.md)**: `/wayfinder <idea>` charts an idea too big for one session as a map of decision tickets; `/wayfinder <map>` resolves the next one. Ends in `/to-spec`.
- **[implement](./implement/SKILL.md)**: `/implement <ticket, slug or task>` implements one ticket, a spec without tickets, or a plain task on its own branch, runs `simple-review` once, and opens the MR or PR.

## Model-invoked

Model- or user-reachable.

- **[issue-tracker](./issue-tracker/SKILL.md)**: How to talk to Jira, GitHub and GitLab for this repo.
- **[research](./research/SKILL.md)**: Answer a question from primary sources in a background agent, saved with citations to `<specs>/<slug>/research.md` or `docs/research/`.
- **[review-spec](./review-spec/SKILL.md)**: Find the gaps in a spec, ask about them, and fill them in.
- **[grilling](./grilling/SKILL.md)**: Grill an idea, decision or fix in rounds of questions, attacking its assumptions, until we agree.
- **[prototype](./prototype/SKILL.md)**: Throwaway prototype that answers one design question: a clickable HTML demo of a state model, or switchable UI variants on a real page.
- **[simple-review](./simple-review/SKILL.md)**: One reviewer covers standards, spec and correctness of one ticket's diff. Called by `/implement`.
- **[comprehensive-review](./comprehensive-review/SKILL.md)**: Full review since a fixed point: checks, then Standards (with smells), Spec and Correctness in three parallel sub-agents. Called by `/implement-all` before the final PR.
- **[domain-modeling](./domain-modeling/SKILL.md)**: While designing, challenge terms against `GLOSSARY.md`, write approved entries, and offer ADRs in `docs/adr/`.
