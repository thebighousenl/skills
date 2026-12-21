---
name: implement-all
description: "Implement every ticket of a spec in one run, on a spec branch, and open one PR into the default branch."
disable-model-invocation: true
---

# Implement all

Input: a spec slug (`checkout-v2`). If none is given, ask.

Each ticket runs `/implement` in a fresh sub-agent, so one ticket's context does not leak into the next. Ticket PRs go into a spec branch, and you merge them there once CI is green. You never merge into the default branch: the user reviews and merges the final PR. [ADR 0006](../../../docs/adr/0006-implement-all-merges-into-a-spec-branch.md) records why.

Call the Skill tool with "issue-tracker" before the first tracker call, and follow it.

## 1. Plan

- Read `<specs>/<slug>/spec.md` and `tickets.md`, and fetch each ticket's state and blockers.
- Order the tickets that are not done so that every ticket comes after its blockers. A blocker counts as done when it is closed, or when its PR is merged into the spec branch. If a blocker is outside the spec and not done, or the blockers form a cycle, stop and say so.
- Show the user the plan:
  - the order, one line per ticket
  - the spec branch `feature/<slug>`
  - for Jira: every transition you will make (`in progress` when a ticket starts, `in review` when the final PR opens)
- One yes covers the whole plan. Do not ask again per ticket.

## 2. Spec branch

- If `feature/<slug>` exists, check it out and pull. This resumes an interrupted run: skip tickets whose PR is already merged into it.
- Otherwise, update the default branch, create `feature/<slug>` from it and push it.
- If `tickets.md` or `spec.md` is uncommitted, commit them on `feature/<slug>` and push.

## 3. Per ticket, in order

1. Spawn a general-purpose sub-agent with this brief, filled in:
   > Implement ticket `<key>` of the spec at `<specs>/<slug>/spec.md`. Read `~/.claude/skills/implement/SKILL.md` and follow it, with these changes:
   > - The ticket is `<key>`. Skip choosing a ticket.
   > - Wherever it says "default branch", use `feature/<slug>`: branch from it, review against it, and open the PR into it.
   > - Jira transitions are already approved: move the ticket to `in progress` without asking, and do not move it to `in review`.
   > - If the spec is wrong, silent or contradicts itself on something that matters, stop before you write code for it. Do not pick a reading and carry on. Return `QUESTION:`, the question, two or three options, and the one you recommend, with why.
   > - Otherwise return: the PR number and link, what changed, how it was tested, and anything left open.
2. If it returns a `QUESTION:`, ask the user with the AskUserQuestion tool, recommendation first. Send the answer to the same sub-agent with SendMessage. If the answer changes the spec, the sub-agent updates `spec.md` and commits it on its branch.
3. Wait for CI on the PR: `gh pr checks <n> --watch`, or on GitLab the MR's pipeline. If it fails, send the failing output to the same sub-agent to fix and push, once. If it fails again, pause and ask the user.
4. When CI is green, or the repo has no CI, merge the PR into `feature/<slug>` (`gh pr merge <n> --squash --delete-branch`, or the GitLab MCP server). If you cannot merge, stop and say why.
5. Check out `feature/<slug>` and pull, then start the next ticket.

## 4. Final PR

- Call the Skill tool with `comprehensive-review`, with the default branch as the fixed point. Do not fix its findings.
- Open one PR from `feature/<slug>` into the default branch, as the issue-tracker skill says. On GitHub, the body starts with a `Closes #<n>` line per ticket. Then the spec line, a list of the ticket PRs with one line each, and the review's findings under `## Review findings`.
- Jira: move every ticket to `in review`.
- Report: the final PR link, the ticket PRs, and everything left open, grouped by ticket.

Do not merge the final PR.
