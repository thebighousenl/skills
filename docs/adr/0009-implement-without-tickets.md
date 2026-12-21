# Implement works without a ticket

Every flow used to end in `/implement <ticket>`, so even a typo fix or a one-PR spec needed a ticket first. That ticket added bookkeeping and nothing else. [ADR 0002](./0002-specs-in-repo-tickets-in-tracker.md) still holds for work that has tickets; this ADR covers work that does not.

## Decisions

- **`/implement <slug>` without `tickets.md`** builds the whole spec as one unit on `feature/<slug>`, and reviews it against the spec. If the spec looks too big for one run, it proposes `/to-tickets` instead.
- **`/implement <task>`** takes a task in plain words. It builds on `task/<short-slug>`, and `simple-review` uses the task text as the spec. A vague or big task gets a question, and `/to-spec` for big ones.
- **An input is a slug only when `<specs>/<input>/spec.md` exists.** Anything else that is not a ticket key is a task.
- **Without a ticket there is no key**: no key in commits, no tracker call or transition, and no `Closes` line in the PR.

## Rejected

- A separate skill for ticketless work: it would repeat `/implement`'s build, review and hand-over steps.
- Only documenting "make the change, then `/ship`": that skips the review against the spec or task.
