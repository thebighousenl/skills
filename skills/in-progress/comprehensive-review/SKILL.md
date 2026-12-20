---
name: comprehensive-review
description: "Review the changes since a fixed point (default: main) on three axes: Standards, Spec and Correctness, with parallel sub-agents. Report only. Use when the user explicitly asks for a full review of a branch or feature, or when another skill calls it. For one ticket's changes, use simple-review. Do not start it on your own after ordinary edits."
---

# Comprehensive review

Input: a fixed point (commit, branch, tag, `HEAD~5`). Default: the repo's default branch. A calling skill may also pass the ticket keys, the spec path, and "checks already passed".

Three axes, reported apart, because a change can pass one and fail another:

- **Standards**: does the code follow this repo's documented rules?
- **Spec**: does it build what the ticket and spec asked for?
- **Correctness**: does it work?

Report only. Do not change code.

## 1. Pin the diff

- The diff is `git diff --merge-base <fixed-point>` plus untracked files (`git ls-files --others --exclude-standard`). The commits are `git log <fixed-point>..HEAD --oneline`.
- Check that `git rev-parse <fixed-point>` resolves and the diff is not empty. Stop here if either fails.

## 2. Run the checks

Skip this if the caller said the checks already passed. Otherwise run the project's tests, typecheck and linter, as its README, CLAUDE.md or package scripts name them. Keep each failure with its output. If a check does not exist, say so.

## 3. Gather sources

- **Spec:** if the caller passed the tickets and spec, use them. Otherwise take the ticket keys from the commit messages. Call the Skill tool with `issue-tracker` and fetch each ticket. Read the spec it points to, under the `Specs:` folder from `CLAUDE.local.md` (default `docs/specs`), and that spec's `tickets.md`. If you find no ticket, ask the user for the spec. If there is none, skip the Spec axis.
- **Standards:** every file that says how code is written here: `CLAUDE.md`, `CLAUDE.local.md`, `CONTRIBUTING.md`, `CODING_STANDARDS.md`, ADRs in `docs/adr/`, linter config.

## 4. Spawn three sub-agents in parallel

Send all three in one message. Give each the diff commands, the commit list and its brief below, and only the sources its brief names. Run Standards with `model: sonnet`. Each reports per finding: file and line, what is wrong, and a concrete scenario or quote.

**Standards.** Give it the standards files and the smell list below. Brief: "Report (a) every place the diff breaks a documented rule: cite the file and the rule; (b) any smell from the list: name it and quote the hunk. Documented rules can be hard violations. Smells are always judgement calls, and a documented rule overrides them. Skip what the linter enforces."

Smells (Fowler, _Refactoring_ ch. 3):
- **Mysterious Name**: the name does not say what it does or holds.
- **Duplicated Code**: the same logic shape in more than one place.
- **Feature Envy**: a function uses another object's data more than its own.
- **Data Clumps**: the same fields or params keep travelling together.
- **Primitive Obsession**: a string or number stands in for a domain concept.
- **Repeated Switches**: the same switch or if-cascade on the same type, in several places.
- **Shotgun Surgery**: one logical change scatters edits across many files.
- **Divergent Change**: one module changes for several unrelated reasons.
- **Speculative Generality**: abstraction, params or hooks the spec does not need.
- **Message Chains**: long `a.b().c().d()` navigation.
- **Middle Man**: a function or class that only delegates.
- **Refused Bequest**: a subclass ignores most of what it inherits.

**Spec.** Give it the tickets and spec. Brief: "Report (a) requirements that are missing or partial; (b) behaviour nobody asked for; (c) requirements that look implemented but wrong; (d) required behaviour no test covers. Quote the spec or ticket line for each."

**Correctness.** Brief: "Read the code around the diff, not just the diff. Report (a) bugs: edge cases, empty or missing values, off-by-one, error paths, concurrency; (b) callers of changed code that now break: grep for them; (c) security: untrusted input, injection, missing auth, secrets in code; (d) data loss: migrations, deletes, overwrites. Flag only what you can show with a concrete input or state."

## 5. Verify

For each finding, read the code it points at yourself. Drop any you cannot confirm. Do not add new findings here.

## 6. Report

```
## Checks       (failures first, with the failing output)
## Standards
## Spec         (or "skipped: no spec")
## Correctness
```

Do not merge or rerank findings across axes. End with one line: findings per axis, and the worst issue within each axis.
