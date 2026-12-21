---
name: review-spec
description: "Review a spec in docs/specs/<slug>/spec.md for completeness before it is split or implemented: find gaps, ask the user, and fill them in. Use when a spec was just written, or the user asks whether a spec is complete, ready or missing anything."
---

# Review spec

Input: a spec slug or path. Read the spec, the code it touches, the ADRs in `docs/adr/` and `GLOSSARY.md` if they exist.

## 1. Find gaps

Check each section. A gap is a question an implementer would have to decide alone.

- **Problem:** stated from the user's side, not as a task ("add a field")?
- **Solution:** says what the user sees, not only what changes in code?
- **User stories:** cover every actor and path, including failure paths? Can each one be tested?
- **Decisions:** edge cases, errors, empty and missing values, permissions, data migration, and changes to interfaces callers rely on? No file paths or code snippets.
- **Testing:** names the levels and seams, concretely enough to write the first test?
- **Out of scope:** explicit, so nobody builds it by accident?
- **Consistency:** no conflict with the code, an ADR or a glossary term. No contradiction between sections.

Every `TODO(open)` marker is a gap too.

## 2. Ask

Show the gaps as numbered questions, at most five per batch, most important first. Lead each question with the answer you recommend, so the user can accept it in one word.

## 3. Fill in

Write each answer into the right section, and remove its `TODO(open)`. When the user defers a question, leave its marker in place.

Repeat from step 1 until no gaps are left, or the user stops.

## 4. Record

Write `Reviewed: <today as YYYY-MM-DD>` on its own line under the spec's title, or update the date if the line is there. The `flow` band reads it: a later commit that changes the spec on a later day marks the review as to do again.

Report: the questions resolved, and any `TODO(open)` left.
