---
name: implement-all
description: "Implement every ticket of a spec in one run, on a spec branch, and open one PR into the default branch."
disable-model-invocation: true
---

# Implement all

Input: a spec slug (`checkout-v2`). If none is given, ask.

Each ticket runs `/implement` in a fresh sub-agent, so one ticket's context does not leak into the next. Ticket PRs go into a spec branch, and you merge them there once CI is green. You never merge into the default branch: the user reviews and merges the final PR. [ADR 0006](../../../docs/adr/0006-implement-all-merges-into-a-spec-branch.md) records why.

Call the Skill tool with "issue-tracker" before the first tracker call, and follow it.

Keep the run file as [RUN-FILE.md](./RUN-FILE.md) describes, and write it on every state change below: the plan, a ticket's state, PR, CI result, findings, question, a pause, the review and the final PR. The `flow` mod shows the run from it.

## 1. Plan

- Read `<specs>/<slug>/spec.md` and `tickets.md`, and fetch each ticket's state and blockers.
- Order the tickets that are not done so that every ticket comes after its blockers. A blocker counts as done when it is closed, or when its PR is merged into the spec branch. If a blocker is outside the spec and not done, or the blockers form a cycle, stop and say so.
- Show the user the plan:
  - the order, one line per ticket
  - the spec branch `feature/<slug>`
  - that each ticket is assigned to the user when it starts, naming any that is now assigned to someone else
  - for Jira: every transition you will make (`in progress` when a ticket starts, `in review` when the final PR opens)
- One yes covers the whole plan. Do not ask again per ticket.

## 2. Spec branch

- If `feature/<slug>` exists, check it out and pull. This resumes an interrupted run: skip tickets whose PR is already merged into it, and mark them `merged`. Keep their PR, findings and summaries from the run file if it is valid (`check-run-file.sh`).
- Otherwise, update the default branch, create `feature/<slug>` from it and push it.
- If `tickets.md` or `spec.md` is uncommitted, commit them on `feature/<slug>` and push.
- Write the run file: `running`, every ticket in plan order, `finished` null, and `started` kept from the old file on a resume.

## 3. Per ticket, in order

1. Mark the ticket `building`. Spawn a general-purpose sub-agent with this brief, filled in:
   > Implement ticket `<key>` of the spec at `<specs>/<slug>/spec.md`. Read `~/.claude/skills/implement/SKILL.md` and follow it, with these changes:
   > - The ticket is `<key>`. Skip choosing a ticket.
   > - Wherever it says "default branch", use `feature/<slug>`: branch from it, review against it, and open the PR into it.
   > - Assigning the ticket to the user is already approved, also when someone else is assigned.
   > - Jira transitions are already approved: move the ticket to `in progress` without asking, and do not move it to `in review`.
   > - If the spec is wrong, silent or contradicts itself on something that matters, stop before you write code for it. Do not pick a reading and carry on. Return `QUESTION:`, the question, two or three options, and the one you recommend, with why.
   > - Otherwise return: the PR number and link, what changed, how it was tested, anything left open, and every `simple-review` finding as `<axis>: <text>`, axis `standards`, `spec` or `correctness`, then the worst one.
2. If it returns a `QUESTION:`, mark the ticket `question` with the question text, and ask the user with the AskUserQuestion tool, recommendation first. Mark it `building` again, with `question` null, and send the answer to the same sub-agent with SendMessage. If the answer changes the spec, the sub-agent updates `spec.md` and commits it on its branch.
3. Fill in the ticket's PR, findings, worst, changed and open from the report. Mark it `ci` and wait for CI on the PR: `gh pr checks <n> --watch`, or on GitLab the MR's pipeline. If it fails, mark it `fixing-ci` with `ci` `fail`, send the failing output to the same sub-agent to fix and push, once, then mark it `ci` again. If it fails again, mark the ticket and the run `paused`, and ask the user. If the run goes on, mark both `running`/`ci` again.
4. When CI is green, or the repo has no CI, merge the PR into `feature/<slug>` and mark it `merged`, with `ci` `pass` if CI ran (`gh pr merge <n> --squash --delete-branch`, or the GitLab MCP server). If you cannot merge, mark the ticket `failed` and the run `paused`, stop and say why.
5. Check out `feature/<slug>` and pull, then start the next ticket.

## 4. Final PR

- Call the Skill tool with `comprehensive-review`, with the default branch as the fixed point. Do not fix its findings. Set `review` to `running` before, and to `done` with the finding count after.
- Open one PR from `feature/<slug>` into the default branch, as the issue-tracker skill says. On GitHub, the body starts with a `Closes #<n>` line per ticket. Then the spec line, a list of the ticket PRs with one line each, and the review's findings under `## Review findings`.
- Set `finalPr`, the run to `done`, and `finished` to the current UTC time.
- Jira: move every ticket to `in review`.
- Report: the final PR link, the ticket PRs, and everything left open, grouped by ticket.

Do not merge the final PR. Keep the run file: a resumed run reads it, and the pane shows the last run.
