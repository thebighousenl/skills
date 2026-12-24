---
name: issue-tracker
description: "How to read and write this repo's tickets (Jira or GitHub Issues) and open its merge or pull requests (GitLab or GitHub). Use when a task needs to fetch, create, link or transition a ticket, find a spec's tickets, or open an MR/PR."
---

# Issue tracker

1. Read the `## Issue tracker` section of `CLAUDE.local.md` at the repo root. If the file or the section is missing, stop and tell the user to run `/setup-tracker`.
2. For tickets, follow [JIRA.md](JIRA.md) or [GITHUB.md](GITHUB.md), as the `Tracker:` line says.
3. For merge or pull requests, follow [GITLAB-MR.md](GITLAB-MR.md) or [GITHUB.md](GITHUB.md), as the `Code host:` line says.

## Rules for every tracker

- **Draft first.** Before any write (create, edit, link, transition, comment), show the user exactly what you will write, and wait for a yes. One confirmation may cover a whole batch that you showed in full. Exception: `/implement` assigns its ticket to the user without asking.
- **Spec line.** Every ticket description starts with the spec path and a link to the file on the default branch:
  ```
  Spec: docs/specs/<slug>/spec.md
  <link>
  ```
  Keep the rest of the description short. The detail lives in the spec. On an existing ticket, prepend the spec line and leave the old description as it is.
- **No labels.** Never add labels to tickets.
- **Spec membership** is the spec's `tickets.md`. **Order** is "blocked by" links in the tracker. A ticket is ready when all its blockers are done.
- Use only the project keys, states and fields in `CLAUDE.local.md`. If one you need is missing, ask the user and offer to add it there.
