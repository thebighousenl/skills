# Grilling

## Problem

There is no way to stress-test an idea, a decision or a proposed fix before acting on it. `review-spec` asks good questions, but only about a spec file. `domain-modeling` challenges terms and edge cases, but only while designing. A plan that lives only in the conversation goes unchallenged: hidden assumptions, better alternatives and failure modes surface later, when they cost more.

Matt Pocock's public `grilling` and `grill-me` skills cover the interview part: rounds of questions until both sides agree. They clarify a plan but do not attack it.

## Solution

A model-invoked skill, `grilling`, that interviews the user in rounds until there is a shared understanding, and attacks the plan along the way. A user-invoked wrapper, `/grill-me`, starts it on demand.

Each round shows numbered questions, each with Claude's recommended answer, worded so "yes" accepts it. Claude looks up facts itself and asks the user only for decisions. Besides clarifying questions, it challenges the plan: hidden assumptions, the strongest alternative, a pre-mortem, and, for a fix, root cause versus symptom. It ends with a short summary of what was decided and what is still open, and points to the next step.

## User stories

1. As the user, I want to type `/grill-me` about an idea, decision or fix, so that Claude stress-tests it.
2. As the user, I want Claude to start grilling on its own when I ask to stress-test or grill something, so that I do not need the exact command.
3. As the user, I want questions in numbered rounds of at most five, so that I can answer them in one reply.
4. As the user, I want each question to come with Claude's recommended answer, worded so "yes" accepts it, so that I can answer quickly.
5. As the user, I want a round to hold only questions that do not depend on another open question, so that I never answer based on a guess.
6. As the user, I want Claude to look up facts in the code, files and tools itself, so that I am asked only for decisions.
7. As the user, I want Claude to name my hidden assumptions, the strongest alternative, and how the plan could fail, so that weak spots surface before I act.
8. As the user, when the subject is a fix, I want Claude to ask whether it addresses the root cause and what else it could break, so that I do not patch a symptom.
9. As the user, I want a short summary of decisions and open points at the end, so that I have the outcome in one place.
10. As the user, I want to stop the grilling early, so that I can act when I have heard enough, with what is still open listed.
11. As the user, I want `/grill-me` without a subject to grill what we are discussing, so that I do not have to restate it.
12. As the user, I want Claude to change nothing until I confirm we agree, so that grilling never turns into unasked work.

## Decisions

- Write our own skill, based on Matt Pocock's `grilling` and `grill-me`: design tree, rounds over a frontier, recommended answers, facts looked up by Claude, decisions left to the user, nothing done before the user confirms.
- Two skills, following `.agents/invocation.md`: `grilling` is model-invoked and holds all the logic; `grill-me` is user-invoked (`disable-model-invocation: true`) and only says "Call the Skill tool with `grilling`".
- Both start in `skills/in-progress/`. The in-progress `README.md` lists both, labelled Model-invoked and User-invoked.
- Additions to Matt's version: an adversarial pass (assumptions, strongest alternative, pre-mortem, root cause versus symptom for a fix), at most five questions per round, and a closing summary.
- The adversarial checks are questions inside the normal rounds, not a separate phase.
- Facts are looked up by a subagent with a fresh context, as in Matt's version, so lookups do not fill the main conversation. This holds for small lookups too.
- `/grill-me <subject>` passes the subject to `grilling`. Without a subject, it grills the plan or decision under discussion; when there is none, it asks what to grill.
- Questions the user leaves unanswered carry into the next round. "Stop", "enough" or "just do it" ends the grilling at once with the summary, and the open points are listed as unresolved.
- The closing summary appears only in the reply: a short list of decisions, open points and the suggested next step.
- Grilling writes no files. At the end it points to the next step: an ADR through `domain-modeling`, or `/to-spec`. It does not call them itself.
- The `grilling` description triggers on "grill", "stress-test", "poke holes", "challenge my plan" and similar requests, not on ordinary design talk, so it does not compete with `domain-modeling`.
- The skill stays short: about 30 lines.
- The names `grilling` and `grill-me` are free: no installed skill or command uses them.

## Testing

- `scripts/check-skills.sh` passes, and `scripts/link-skills.sh` links both skills.
- Manual check in one session: `/grill-me` on a small decision gives numbered rounds of at most five questions with recommended answers, including at least one adversarial question, and ends with a summary and no file changes.
- Manual check: "stress-test this plan" without the command starts `grilling`.

## Out of scope

- Writing ADRs, specs or glossary entries from the grilling: other skills do that.
- Changing `review-spec` or `domain-modeling` to share the round format.
- The `agents/openai.yaml` files from Matt's repo: they are for other agents, not Claude Code.
- Personas or scoring of the plan.
