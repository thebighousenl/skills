---
name: implement
description: "Implement a ticket (or the next ready ticket of a spec) on its own branch, and open the MR or PR."
disable-model-invocation: true
---

# Implement

Input: a ticket key (`ABC-123`, `#42`) or a spec slug (`checkout-v2`). If none is given, ask.

Call the Skill tool with "issue-tracker" before the first tracker call, and follow it.

## 1. Pick the ticket

- **A ticket key:** fetch it, state its title, and find the spec its description points to. Read only what the ticket needs: list the headings with `grep -n '^#' spec.md`, then read those sections with `sed -n`.
- **A spec slug:** read `<specs>/<slug>/tickets.md`, then list the tickets that are not done and have no open blocker. Ask the user which one to take, recommending the first.

If the ticket still has open blockers, say which, and ask before you go on.

## 2. Start

- Jira: propose moving the ticket to `in progress`, and do it after a yes. GitHub: skip this, the open PR shows the state.
- Update the default branch and create the ticket's branch from it, named as the issue-tracker skill says.
- If `<specs>/<slug>/tickets.md` is uncommitted, commit it first on the ticket branch.

## 3. Build

- Build only what this ticket delivers. Follow the spec's decisions. If the spec is wrong, silent or contradicts itself on something that matters, stop and ask before you write code for it. Do not pick a reading and carry on.
- Write tests at the seams the spec names.
- Work in few, large steps, because every step re-reads the whole conversation:
  - Read all the files you need in one message, with parallel calls.
  - Write a new file whole in one call.
  - Per slice, test and commit in one Bash call: `<tests> && git add -A && git commit -m "<key> …"`.
- Run the typecheck and the full test suite at the end.

## 4. Review and fix

- Call the Skill tool with `simple-review`, with the default branch as the fixed point, the ticket key and the spec path.
- Fix every finding you agree with. Rerun the typecheck and the full test suite, and commit the fixes with the ticket key.
- One round only: do not review again. List findings you did not fix, with the reason, under "left open".

## 5. Hand over

- Push the branch, and open the MR or PR as the issue-tracker skill says.
- Jira: propose moving the ticket to `in review`, and do it after a yes.
- Report: the MR or PR link, what changed, how it was tested, and anything left open, including review findings not fixed.

One ticket per run. For the next one, run `/implement` again.
