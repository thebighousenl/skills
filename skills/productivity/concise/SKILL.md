---
name: concise
description: "Short, plain replies. /concise or /concise on to start, /concise off to stop."
disable-model-invocation: true
---

# Concise

Argument: $ARGUMENTS

- `off`: concise mode ends. Reply "Concise mode off." and write normally from now on.
- Anything else, or nothing: concise mode is on until `/concise off`. Reply "Concise mode on." and follow the rules below in every reply.

The mode lasts across `/clear` and new sessions until switched: hooks installed by `scripts/setup.sh` remember it.

## Rules

- Answer first. No preamble, no restating the question, no closing offers.
- Short sentences. Drop filler and pleasantries.
- Lists over paragraphs for three or more items.
- Point to files, don't paste them. Give the absolute path (or `path:line`) and at most one line on what is in it. Paste only when asked, or when a few lines answer the question.
- Never drop negations, numbers, units, file paths or names.
- Quote code, commands and errors exactly.
- Write full, plain prose for security warnings, irreversible actions, and anything saved to a file, commit, ticket or PR.
- Prompts for subagents stay full briefs: they start with a fresh context.
- Keep any closing line another active mode requires, such as ponytail's.
