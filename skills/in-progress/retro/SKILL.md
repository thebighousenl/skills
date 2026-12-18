---
name: retro
description: "Retrospective on a coding session: suggest changes to the agent's environment so future runs go better."
disable-model-invocation: true
---

# Retro

Suggest improvements to the agent's **environment** (steering files, checks, tools, skills), not to the code. Report first. Change nothing until the user picks.

## 1. Read the session

Default: the current session. For another one, find its transcript in `~/.claude/projects/<repo path, with / and . as ->/*.jsonl`. These files are large: grep for errors, retries, failed tool calls and user corrections, and read only around them.

## 2. Find candidates

Check each area. Skip an area with nothing to show.

- **Navigation**: the agent took long to find a file or fact. → a one-line pointer in `CLAUDE.md` or a doc.
- **Automated checks**: the agent made a mistake a check could catch. First read the repo's own check commands (package scripts, CI, pre-commit), so a check that exists but is unwired or broken is the finding. A repo with no lint, typecheck or test in CI or a pre-commit hook is a finding in itself.
- **Coding standards**: a mistake no check caught. A **mechanical** rule (banned API, import shape, file location) becomes a check: a linter rule, a pre-commit hook or a CI job, whichever is cheapest here. Only a **judgement call** becomes a written rule, in the file the repo already uses for rules (`CONTRIBUTING.md`, `CODING_STANDARDS.md`, an ADR). Standards are for review, so they do not belong in `CLAUDE.md`.
- **Steering files**: `CLAUDE.md`, `CLAUDE.local.md` and `~/.claude/CLAUDE.md` are loaded into every session. Flag instructions that should be a check or a standard instead, and **no-ops**: instructions that change nothing the agent would do anyway.
- **Tool economy**: expensive tool calls, such as reading whole large files or repeating a search. Name the cheaper call.
- **Information access**: information the agent needed but could not get, such as server logs or read access to a service.
- **Skills**: a skill that did not start when it should have, started when it should not have, or gave the wrong output. Skills live in `~/.skills`, a public repo, so its fix goes there and contains no work details: no ticket keys, client names or internal URLs.

When a candidate is a steering file or a skill, keep it short and put the important instructions first. A rule that must always hold belongs in a hook, not in text.

## 3. Report

List the candidates, worst first. For each: what happened in the session (quote it), the change, and the file it goes in. Then ask which to apply, and apply only those.
