# Concise mode

## Problem

Claude's replies in the terminal are longer than they need to be: preambles, restated questions, closing offers, and Markdown files echoed or summarised in full. That costs reading time and output tokens. The public `caveman` skill targets this, but it is a large product with hooks, telemetry and a proxy, and it overlaps with ponytail and RTK. Its own numbers show about 3% gain over a plain "be concise" prompt. See [the research](../../research/caveman-skill.md).

## Solution

A small user-invoked skill, `/concise`, that switches Claude to short, plain replies for the rest of the session. `/concise` or `/concise on` turns it on, `/concise off` turns it off. In this mode Claude points to files by their absolute path instead of pasting or summarising them, so the user opens them in Ghostty's Markdown viewer.

## User stories

1. As the user, I want to type `/concise` or `/concise on`, so that the following replies are short and plain.
2. As the user, I want to type `/concise off` (or say "normal mode"), so that replies go back to normal.
3. As the user, I want Claude to confirm the switch in one line, so that I know which mode is active.
4. As the user, I want the answer first, with no preamble, restated question or closing offer, so that I read less.
5. As the user, I want files Claude wrote, changed or found given as an absolute path (or `path:line`) with at most one line about them, so that I can click them open in Ghostty instead of reading a copy.
6. As the user, I want negations, numbers, units, paths and names always kept, so that short never means wrong.
7. As the user, I want code, commands and error messages quoted exactly, so that I can copy and trust them.
8. As the user, I want security warnings, irreversible actions, and text saved to files, commits, tickets or PRs written in full plain prose, so that nothing important or lasting is clipped.
9. As the user, I want concise mode to keep any closing line another active mode requires, such as ponytail's skipped/risk line, so that the two do not fight.

## Decisions

- Write our own skill. Do not install `caveman`: too large, hooks that add a second always-on ruleset, telemetry on by default, and little measured gain.
- Name `concise`, in `skills/in-progress/concise/`. User-invoked (`disable-model-invocation: true`): only the user turns the mode on.
- One argument: `off` ends the mode. Anything else, or nothing, turns it on, including an unknown argument such as `/concise foo`. Plain "normal mode" also ends it.
- The mode shapes only Claude's replies to the user. Prompts written for subagents stay full briefs, because a subagent starts with a fresh context.
- Plain English, not caveman-speak.
- No hooks. The mode lives in the conversation, so it can fade in a long session or after the context is summarised. The user re-runs `/concise` then.
- Paste file content only when the user asks, or when a few lines answer the question directly.
- Absolute paths, not relative ones: they are clickable in Ghostty wherever the terminal's working directory is.
- The skill stays short: a few lines of switch logic and one list of rules.
- The name `concise` is free: no installed skill, plugin skill or command uses it.
- The in-progress `README.md` lists it, labelled User-invoked.

## Testing

- `scripts/check-skills.sh` passes, and `scripts/link-skills.sh` links the new skill.
- Manual check in one session: `/concise`, then a question about a file, which gets a short answer with an absolute path; then `/concise off`, which gets normal replies back.

## Out of scope

- A SessionStart hook that keeps the mode on across context summaries or new sessions.
- Intensity levels (lite/full/ultra).
- Compressing input, thinking tokens or memory files.
- Shortening tool output (RTK already does this).
- Benchmarking the token savings.
