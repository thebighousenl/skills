---
name: implement
description: "Implement a ticket, the next ready ticket of a spec, a small spec without tickets, or a plain task, on its own branch, and open the MR or PR."
disable-model-invocation: true
---

# Implement

Input: a ticket key (`ABC-123`, `#42`), a spec slug (`checkout-v2`), or a task in plain words (`fix the typo in the setup docs`). If none is given, ask. An input is a slug only when `<specs>/<input>/spec.md` exists.

Call the Skill tool with "issue-tracker" before the first tracker call, and follow it.

Without a ticket there is no key: commit messages carry no key, and there is no tracker call, assignment or transition.

## 1. Pick the work

- **A ticket key:** fetch it, state its title, and find the spec its description points to. Read only what the ticket needs: list the headings with `grep -n '^#' spec.md`, then read those sections with `sed -n`.
- **A spec slug:** read `<specs>/<slug>/tickets.md`, then list the tickets that are not done and have no open blocker. Ask the user which one to take, recommending the first.
- **A spec slug without `tickets.md`:** the whole spec is the unit of work. If it looks too big for one run, say so and propose `/to-tickets <slug>` instead.
- **A task:** the task text is the scope. If it is too vague to build, or too big for one PR, ask, and propose `/to-spec` for big ones.

If the ticket still has open blockers, say which, and ask before you go on.

## 2. Start

- With a ticket: assign it to the user as the issue-tracker skill says, without asking. If someone else is already assigned, ask first.
- Jira: propose moving the ticket to `in progress`, and do it after a yes. GitHub: skip this, the assignee and the open PR show the state.
- Update the default branch and create the branch from it: for a ticket, named as the issue-tracker skill says; for a spec without tickets, `feature/<slug>`; for a task, `task/<short-slug>`.
- If `<specs>/<slug>/tickets.md` is uncommitted, commit it first on the ticket branch.

## 3. Build

- Build only what this ticket, spec or task delivers. Follow the spec's decisions. If the spec is wrong, silent or contradicts itself on something that matters, stop and ask before you write code for it. Do not pick a reading and carry on.
- Write tests at the seams the spec names.
- Work in few, large steps, because every step re-reads the whole conversation:
  - Read all the files you need in one message, with parallel calls.
  - Write a new file whole in one call.
  - Per slice, test and commit in one Bash call: `<tests> && git add -A && git commit -m "<key> …"`.
- Run the typecheck and the full test suite at the end.

## 4. Review and fix

- Call the Skill tool with `simple-review`, with the default branch as the fixed point and what you have of: the ticket key, the spec path, the task text.
- Fix every finding you agree with. Rerun the typecheck and the full test suite, and commit the fixes, with the ticket key if there is one.
- One round only: do not review again. List findings you did not fix, with the reason, under "left open".

## 5. Hand over

- Push the branch, and open the MR or PR as the issue-tracker skill says. Without a ticket, leave out the ticket link and `Closes`; without a spec, leave out the spec line and put the task text in the description.
- Jira: propose moving the ticket to `in review`, and do it after a yes.
- Report: the MR or PR link, what changed, how it was tested, and anything left open, including review findings not fixed.

One ticket, spec or task per run. For the next one, run `/implement` again.
