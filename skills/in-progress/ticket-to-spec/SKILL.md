---
name: ticket-to-spec
description: "Turn an existing ticket into a reviewed spec in docs/specs/<slug>/, and point the ticket at it."
disable-model-invocation: true
---

# Ticket to spec

Input: one ticket key (`ABC-123`, `#42`). If none is given, ask.

Call the Skill tool with "issue-tracker" before the first tracker call, and follow it.

## 1. Read

- Fetch the ticket: description, comments, linked tickets and parent. If the description already starts with a spec line, stop: the spec exists.
- Read the `Specs:` folder from `CLAUDE.local.md` (default `docs/specs`). Explore the code the ticket touches. Use the project's own terms, and respect its ADRs and conventions.

## 2. Draft

- Propose a short kebab-case slug. Check that `<specs>/<slug>/` does not exist yet.
- Write `<specs>/<slug>/spec.md` with the same sections as `/to-spec`: Problem, Solution, User stories, Decisions, Testing, Out of scope. Take what the ticket and the code settle. Mark everything else `TODO(open): <question>`. Never guess quietly.

## 3. Review

Call the Skill tool with "review-spec" on the new spec, and follow it until it reports the spec complete or the user accepts what is left open.

## 4. Size

Does the spec fit one `/implement` session?

- **Yes:** write `<specs>/<slug>/tickets.md` as `/to-tickets` does, listing only this ticket.
- **No:** write `tickets.md` with a `Parent: <key>` line and no tickets. Tell the user to run `/to-tickets <slug>` after step 5: it creates the work as sub-tasks of this ticket.

## 5. Link

Tell the user to commit and push the spec. Then check that it is on the remote, as `/to-tickets` does. If it is not, warn that the link will not resolve yet, and ask whether to go on.

Draft the edit: the spec line from the issue-tracker skill, prepended to the ticket's description. Keep the old description exactly as it is. Write it after a yes.

End with the next step: `/implement <key>`, or `/to-tickets <slug>` for a parent ticket.
