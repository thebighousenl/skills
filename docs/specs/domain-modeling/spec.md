# Domain modeling skill

## Problem

When I design a feature with the agent, the terms we settle on and the decisions we make stay in the conversation. Nothing writes them to the repo. `/to-spec` asks for "the project's own terms" and respect for its ADRs, and `explain` reads `GLOSSARY.md`, but no skill writes the glossary or offers ADRs while we design.

## Solution

A model-invoked `domain-modeling` skill, adapted from Matt Pocock's `domain-modeling` skill. While we design, it challenges terms that conflict with `GLOSSARY.md`, sharpens vague terms, tests ideas against concrete edge-case scenarios, and checks what I say against the code. When a term is resolved, it shows me the glossary entry and writes it after a yes. When a decision passes the ADR bar, it offers an ADR in `docs/adr/`.

## User stories

1. As a developer, I want the agent to call out a term that conflicts with `GLOSSARY.md`, so that the code and the conversation use one language.
2. As a developer, I want the agent to propose a precise term when I use a vague or overloaded one, so that two concepts do not share one name.
3. As a developer, I want the agent to test a domain idea against concrete edge-case scenarios, so that the boundaries between concepts are clear before I write a spec.
4. As a developer, I want the agent to tell me when the code contradicts what I say, so that I correct either the code or my model.
5. As a developer, I want to see each glossary entry before it is written, and approve it, so that the glossary only holds terms I agree with.
6. As a developer, I want the agent to offer an ADR only for decisions that are hard to reverse, surprising, and the result of a real trade-off, so that `docs/adr/` stays small.
7. As a developer, I want an ADR that replaces an old decision to delete the old ADR and name it under Considered Options, so that `docs/adr/` only holds live decisions.
8. As a developer, I want `/to-spec` and `explain` to use the glossary terms this skill writes, so that specs and explanations use the same language.

## Decisions

- **Model-invoked**, because it is useful during any design conversation. Its description triggers on designing, naming or discussing domain concepts and on recording a decision.
- **Draft first for the glossary.** The skill shows the entry and waits for a yes before it writes. This may change to inline writes later.
- **One glossary.** A single `GLOSSARY.md` at the repo root. No `GLOSSARY-MAP.md` and no per-context glossaries.
- **ADRs live in `docs/adr/`**, next to `docs/specs/`. This is now the convention across all my repos.
- **ADR bar:** offer an ADR only when the decision is hard to reverse, surprising without context, and the result of a real trade-off.
- **ADR format:** sequential numbering, one short paragraph by default; Considered Options and Consequences only when they add value.
- **Superseded ADRs are deleted.** The new ADR names the dropped approach under Considered Options. Git keeps the old file.
- **The glossary holds terms only:** no implementation details, no spec content. Each term has a one- or two-sentence definition and an `_Avoid_` list of rejected synonyms.
- **Files are created lazily:** `GLOSSARY.md` on the first approved term, `docs/adr/` on the first ADR.
- The glossary and ADR formats live as reference files inside the skill's own folder.
- The skill starts in `skills/in-progress/` and is listed in that bucket's `README.md`.

## Testing

Manual, in a real work repo: run one design conversation and check that the skill fires, challenges at least one term, shows each glossary entry before writing it, and offers an ADR only for a decision that passes the bar. Then run `/to-spec` and check that the spec uses the glossary terms. Run `scripts/link-skills.sh` and check the skill is linked.

## Out of scope

- Multiple bounded contexts (`GLOSSARY-MAP.md`, per-context glossaries and ADR folders).
- Inline glossary writes without confirmation.
- Moving `.agents/adr/` to `docs/adr/` in my other repos.
- Changes to `to-spec`, `to-tickets`, `implement` or `explain`.
