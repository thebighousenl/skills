---
name: setup-tracker
description: "Set up this repo's tracker config (Jira or GitHub, GitLab or GitHub) in CLAUDE.local.md. Run once per repo."
disable-model-invocation: true
---

# Setup tracker

Write the `## Issue tracker` section of `CLAUDE.local.md` at the repo root. `to-spec`, `to-tickets` and `implement` read it.

## 1. Explore

Find out what you can before you ask:

- `git remote -v`: GitLab or GitHub, and the project URL.
- The default branch: `git symbolic-ref --short refs/remotes/origin/HEAD`.
- An existing `CLAUDE.local.md` and its `## Issue tracker` section.
- An existing specs folder (`docs/specs/` or similar).
- For Jira: call `getAccessibleAtlassianResources` for the Cloud ID, then read the project (issue types, epics, workflow states) with read-only Atlassian MCP calls.

## 2. Ask

Ask one question at a time. Lead with the answer you found or recommend, so the user can accept it in one word. Skip what exploration already settled.

- Tracker: `jira` or `github`.
- Jira only:
  - Project key and Cloud ID.
  - Issue type for tickets, for example Story or Task.
  - Issue type for sub-tasks (default `Sub-task`).
  - Epics: `ask per ticket`, `fixed <EPIC-KEY>`, or `none`.
  - The link type for blocking (default `Blocks`).
  - The state names for `ready`, `in progress`, `in review` and `done`.
  - Required fields and their usual values, for example a component.
- Code host: `gitlab` or `github`, and the default branch.
- Specs folder (default `docs/specs`).

## 3. Write

Show the section, let the user change it, then write it. Replace an existing `## Issue tracker` section in place, and leave the rest of the file alone.

```markdown
## Issue tracker

Read by the issue-tracker skill. Change it here, or re-run /setup-tracker.

Tracker: jira
Cloud ID: <id>
Project: ABC
Ticket type: Story
Sub-task type: Sub-task
Epics: ask per ticket
Blocking link: Blocks
States: ready = "Selected for Development", in progress = "In Progress", in review = "Code Review", done = "Done"
Required fields: component = "Backend"
Code host: gitlab, <project URL>, default branch main
Specs: docs/specs
```

For GitHub, keep only `Tracker: github`, `Code host` and `Specs`.

## 4. Keep it out of git

Run `git check-ignore -q CLAUDE.local.md`. If the file is not ignored, append `CLAUDE.local.md` to `.git/info/exclude`. Never edit the team's `.gitignore` for this.

Tell the user that setup is done, and that they can edit the section by hand later.
