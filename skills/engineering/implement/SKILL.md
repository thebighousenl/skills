---
name: implement
description: "Implement a ticket (or the next ready ticket of a spec) on its own branch, and open the MR or PR."
disable-model-invocation: true
---

# Implement

Input: a ticket key (`ABC-123`, `#42`) or a spec slug (`checkout-v2`). If none is given, ask.

Call the Skill tool with "issue-tracker" before the first tracker call, and follow it.

## 1. Pick the ticket

- **A ticket key:** fetch it, state its title, and read the spec its description points to.
- **A spec slug:** read `<specs>/<slug>/tickets.md`, then list the tickets that are not done and have no open blocker. Ask the user which one to take, recommending the first.

If the ticket still has open blockers, say which, and ask before you go on.

## 2. Start

- Jira: propose moving the ticket to `in progress`, and do it after a yes. GitHub: skip this, the open PR shows the state.
- Update the default branch and create the ticket's branch from it, named as the issue-tracker skill says.
- If `<specs>/<slug>/tickets.md` is uncommitted, commit it first on the ticket branch.

## 3. Build

- Build only what this ticket delivers. Follow the spec's decisions. If the spec is wrong or silent on something that matters, stop and ask: do not quietly decide.
- Write tests at the seams the spec names. Run single test files often, and the typecheck and the full test suite at the end.
- Commit in small steps. Each commit message starts with the ticket key.

## 4. Review and fix

- Call the Skill tool with `review`, with the default branch as the fixed point.
- Fix every finding you agree with. Rerun the typecheck and the full test suite, and commit the fixes with the ticket key.
- One round only: do not review again. List findings you did not fix, with the reason, under "left open".

## 5. Hand over

- Push the branch, and open the MR or PR as the issue-tracker skill says.
- Jira: propose moving the ticket to `in review`, and do it after a yes.
- Report: the MR or PR link, what changed, how it was tested, and anything left open, including review findings not fixed.

One ticket per run. For the next one, run `/implement` again.
