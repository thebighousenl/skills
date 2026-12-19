---
name: research
description: "Investigate a question against primary sources (official docs, source code, specs, first-party APIs) in a background agent, and save the cited findings as a Markdown file in the repo. Use when the user wants a topic researched, docs or API facts gathered, or reading legwork delegated."
---

# Research

Start a **background agent** with a fresh context, so the user keeps working while it reads. Give it the question and the steps below.

1. **Primary sources only:** official docs, source code, specs, first-party APIs. Trace every claim back to the source that owns it. Never cite a secondary write-up.
2. **Write one Markdown file:**
   - The question, today's date, and the version of each library or API checked.
   - The findings, each with a link to its source.
   - `## Open questions`: what the sources do not settle. Never fill a gap with a guess.
3. **Save it:**
   - Research for a spec: `<specs>/<slug>/research.md`, with `<specs>` from `CLAUDE.local.md` (default `docs/specs`).
   - Otherwise: `docs/research/<kebab-case-topic>.md`.

When it finishes, tell the user the file path and the answer in two or three lines.
