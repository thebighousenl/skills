---
name: domain-modeling
description: "Keep the project's domain language and decisions in the repo while we design: challenge and sharpen terms against GLOSSARY.md, test ideas against edge cases and the code, write approved glossary entries, and offer ADRs in docs/adr/. Use when the user designs a feature, names or discusses domain concepts, argues about what a term means, or makes a decision worth recording."
---

# Domain modeling

While we design, keep one language and record the decisions that matter.

## During the conversation

- **Read first.** Read `GLOSSARY.md` at the repo root and the ADRs in `docs/adr/`, if they exist.
- **Challenge conflicts.** When the user uses a term in a way that conflicts with the glossary, say so and quote the entry.
- **Sharpen vague terms.** When a term is vague, or one name covers two concepts, propose a precise term for each.
- **Test with scenarios.** Test each idea against concrete edge cases ("what happens when an order is split after payment?") until the boundaries between concepts are clear.
- **Check the code.** When what the user says contradicts the code, say so, and ask which one is wrong.

## Glossary

When a term is resolved, show the entry and wait for a yes. Then write it to `GLOSSARY.md` at the repo root. Create the file on the first approved term. Follow [GLOSSARY-FORMAT.md](GLOSSARY-FORMAT.md).

## ADRs

Offer an ADR only when the decision is all three:

1. hard to reverse,
2. surprising without context,
3. the result of a real trade-off.

Otherwise, say nothing. Show the ADR and wait for a yes before you write it. Follow [ADR-FORMAT.md](ADR-FORMAT.md).
