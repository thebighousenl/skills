---
name: to-tickets
description: "Split a spec into tickets in Jira or GitHub, linked by 'blocked by', and list them in the spec's tickets.md."
disable-model-invocation: true
---

# To tickets

Input: a spec slug, for example `/to-tickets checkout-v2`. If none is given, ask for it.

Call the Skill tool with "issue-tracker" before the first tracker call, and follow it.

## 1. Read

- Read `<specs>/<slug>/spec.md`. If a `tickets.md` already exists, read it. If it lists tickets, ask whether to add tickets or stop.
- If `tickets.md` has a `Parent: <key>` line, every new ticket is a sub-task (Jira) or sub-issue (GitHub) of that ticket. Skip the epic question.
- Check that the spec is on the remote: `git log origin/<default branch> -- <specs>/<slug>/spec.md`. If it is not, warn the user that the ticket links will not resolve until it is merged, and ask whether to go on.
- Explore the code the spec touches, if you have not already.

## 2. Draft

Split the spec into tickets:

- Each ticket is a thin vertical slice: a narrow but complete path through every layer (data, API, UI, tests) that can be shown or verified on its own.
- Each ticket fits in one agent session.
- Put any refactoring that makes the work easier in its own ticket first.
- Give each ticket its blockers: the tickets that must be done before it can start. Most tickets should have few or none.

Show the draft as a numbered list. For each ticket: title, blocked by, what it delivers, and for Jira its epic (as `Epics:` in config says).

Ask: is the size right, are the blockers right, should any tickets be merged or split? Change the draft until the user approves it.

## 3. Create

The approved draft is the confirmation for this batch. Create the tickets in blocking order, as sub-tasks when there is a parent. Each description starts with the spec line from the issue-tracker skill, then says in two to five lines what the ticket delivers. Then add the "blocked by" links.

## 4. Write tickets.md

Write `<specs>/<slug>/tickets.md`:

```markdown
# Tickets: <slug>

Tracker: <Jira project ABC | GitHub owner/repo>. Order is set by "blocked by" links in the tracker.

- ABC-122: Basket schema
- ABC-123: Basket API (blocked by ABC-122)
```

With a parent, keep the `Parent: <key>` line under the `Tracker:` line. No status in this file: the tracker owns status. Tell the user to commit `tickets.md`.
