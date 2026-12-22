# Flows

Chains of skills that hand work to each other. A flow crosses buckets, so it lives here and not in a bucket README. See [ADR 0004](./adr/0004-flows-in-one-file.md).

## New work

Start here when: there is an idea or a problem, but no ticket yet.

[`/setup-tracker`](../skills/engineering/setup-tracker/SKILL.md) (once per repo) → [`research`](../skills/engineering/research/SKILL.md) (optional) → [`/to-spec`](../skills/engineering/to-spec/SKILL.md) → [`review-spec`](../skills/engineering/review-spec/SKILL.md) → commit the spec → [`/to-tickets <slug>`](../skills/engineering/to-tickets/SKILL.md) → [`/implement <ticket or slug>`](../skills/engineering/implement/SKILL.md), which runs [`simple-review`](../skills/engineering/simple-review/SKILL.md) once and fixes its findings before opening the PR. See [ADR 0002](./adr/0002-specs-in-repo-tickets-in-tracker.md). To build the whole spec in one run, use [`/implement-all <slug>`](../skills/in-progress/implement-all/SKILL.md) instead: it runs `/implement` per ticket on `feature/<slug>`, then [`comprehensive-review`](../skills/engineering/comprehensive-review/SKILL.md) on the whole feature, and opens one PR with its findings for you to merge. See [ADR 0006](./adr/0006-implement-all-merges-into-a-spec-branch.md).

When customers or client staff will use the feature, optionally finish with [`/user-guide <feature>`](../skills/in-progress/user-guide/SKILL.md) for the end-user documentation. It also works on its own, for a feature that already exists.

## Small spec

Start here when: the spec is small enough for one PR, so tickets add nothing.

[`/to-spec`](../skills/engineering/to-spec/SKILL.md) → [`review-spec`](../skills/engineering/review-spec/SKILL.md) → commit the spec → [`/implement <slug>`](../skills/engineering/implement/SKILL.md) with no `tickets.md`: it builds the whole spec on `feature/<slug>` and reviews it against the spec.

## Small task

Start here when: the change is small and clear enough that it needs neither a spec nor a ticket.

[`/implement <task>`](../skills/engineering/implement/SKILL.md) on `task/<short-slug>`: `simple-review` checks the diff against the task text. If you already made the change, use `/ship` instead.

## Big idea

Start here when: the idea is too big or too foggy to grill into a spec in one session.

[`/wayfinder <idea>`](../skills/engineering/wayfinder/SKILL.md) charts a map of decision tickets → `/wayfinder <map>`, one ticket per session, until no decisions are left → [`/to-spec`](../skills/engineering/to-spec/SKILL.md), then continue with **New work**.

## Existing ticket

Start here when: a ticket already exists, but has no spec.

[`/ticket-to-spec <key>`](../skills/engineering/ticket-to-spec/SKILL.md) → commit the spec → [`/implement <key>`](../skills/engineering/implement/SKILL.md), or [`/to-tickets <slug>`](../skills/engineering/to-tickets/SKILL.md) when it is too big for one run. See [ADR 0003](./adr/0003-specs-for-existing-tickets.md).

## Overlaps

Plugin and built-in skills that do a similar job to mine.

- **`comprehensive-review` vs `simple-review`**: `comprehensive-review` runs the checks and three parallel reviewers, smells included, for a whole feature. `simple-review` runs one reviewer, without checks or smells, for one ticket.
- **`comprehensive-review` vs `/code-review`**: `comprehensive-review` checks a change against this repo's standards and its spec. `/code-review` hunts for correctness bugs only, without the spec.
- **`/implement` vs `/ship`**: `/implement` builds one ticket from its spec and opens the PR. `/ship` starts from work already done: it commits, opens the PR and watches it until it is merged.
- **`/implement` vs `/implement-all`**: `/implement` builds one ticket and opens its PR into the default branch. `/implement-all` builds every ticket of a spec, merges each into `feature/<slug>`, and opens one PR into the default branch.
