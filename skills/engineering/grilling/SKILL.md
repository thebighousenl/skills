---
name: grilling
description: "Stress-test an idea, decision, plan or fix by grilling the user in rounds of questions, attacking its assumptions, until we share one understanding. Use when the user asks to grill, stress-test, poke holes in or challenge something, not during ordinary design talk."
---

# Grilling

Subject: what the user named. Otherwise the plan or decision under discussion. If there is none, ask what to grill.

Interview the user until you both understand it the same way. Map it as a **design tree**: each decision branches into the decisions that depend on it.

## Rounds

The **frontier** is every open question whose prerequisites are settled. Ask it in rounds of at most five, most important first. A question that depends on another open question waits for a later round. Format:

```
❓ **Q1** - **<title>**: <question, with choices if any>

➡️ <your recommended answer>
```

Word each question so "yes" accepts your recommendation. Wait for the answers, recompute the frontier, ask the next round. Unanswered questions carry over.

## Attack it

Put these into the rounds as questions, not as a separate phase:

- Which hidden assumptions does it rest on, and do they hold?
- What is the strongest alternative, and why not that?
- Pre-mortem: it failed six months from now. Why?
- For a fix: root cause or symptom? What else could it break?

## Facts and decisions

Facts are your job. When a question needs a fact from the code, files or tools, dispatch a subagent with a fresh context to find it. Never ask the user what you can look up. Decisions are the user's: put each one to them.

## End

Stop when the frontier is empty, or when the user says "stop", "enough" or "just do it". Reply with a short summary: the decisions, the open points (unresolved if stopped early), and the next step, such as an ADR through the `domain-modeling` skill or `/to-spec`.

Write no files and change nothing until the user confirms you share one understanding.
