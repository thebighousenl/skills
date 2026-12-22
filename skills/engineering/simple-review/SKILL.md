---
name: simple-review
description: "Quick review of one ticket's changes since a fixed point: standards, spec and correctness in one sub-agent. Report only. Use when another skill calls it at the end of a ticket, or the user asks for a quick review. For a whole feature, use comprehensive-review."
---

# Simple review

Input: a fixed point (default: the repo's default branch), and, from a calling skill, what it has of: the ticket key, the spec path, the task text.

Report only. Do not change code. Do not run tests, typecheck or linter: the caller has just run them. If the user started this review and no caller ran them, say so in the report.

## 1. Pin the diff

- The diff is `git diff --merge-base <fixed-point>` plus untracked files (`git ls-files --others --exclude-standard`). Stop if `git rev-parse <fixed-point>` fails or the diff is empty.
- Spec: use the ticket, spec path or task text you were given; the task text then stands in for the spec. With none of them, take the ticket key from the commit messages, and call the Skill tool with `issue-tracker` to fetch it. With no key either, review without a spec and say so.
- Standards: the paths of `CLAUDE.md`, `CONTRIBUTING.md`, `CODING_STANDARDS.md` and `docs/adr/` that exist.

## 2. One reviewer

Spawn one sub-agent. Give it the diff commands, the ticket key, spec path or task text you have, and the standards paths, and this brief:

> Review this diff. Read the ticket's spec sections (`grep -n '^#'`, then `sed -n`), not the whole spec. Without a spec, the task text is the spec. Read the code around the diff where needed. Batch independent reads into one message. Report per finding: file and line, what is wrong, and a concrete input, state or quote. Only:
> - **Standards**: places the diff breaks a documented rule. Cite the file and the rule. Skip style the linter enforces and smells no rule names.
> - **Spec**: requirements missing, partial or wrong, behaviour nobody asked for, and required behaviour no test covers. Quote the spec line.
> - **Correctness**: bugs (edge cases, empty values, error paths), callers that now break, security, and data loss. Only what you can show.
> Group the findings under these three headings. Say "none" for an empty one. End with one line: `<N> findings, worst: <the worst one>`, or `0 findings`.

## 3. Verify and report

Read the code behind each finding yourself and drop any you cannot confirm. Report under `## Standards`, `## Spec` and `## Correctness`, and end with that closing line, counting only the findings you kept. The `flow` mod reads it, so keep its form.
