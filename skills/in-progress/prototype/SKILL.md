---
name: prototype
description: "Build a throwaway prototype to answer one design question: a clickable HTML demo of a state model, or switchable UI variants on a real page. Use when the user wants to feel out whether logic or a state model is right, or to see what a page or component should look like, before deciding."
---

# Prototype

A prototype is throwaway code that answers one question. Adapted from [mattpocock/skills](https://github.com/mattpocock/skills/tree/main/skills/engineering/prototype) (MIT).

## Pick a branch

- "Does this logic or state model feel right?": read [LOGIC.md](LOGIC.md).
- "What should this look like?": read [UI.md](UI.md).

If it is unclear, ask. If I am not there, pick by the code it is for (a backend module means logic, a page or component means UI), and state the assumption at the top of the prototype.

## Rules for both

1. **State the question first**, at the top of the prototype, so anyone can check it answers the right one.
2. **Throwaway, and named so.** Put it next to the code it is for, with `prototype` in the file or route name. Follow the project's conventions.
3. **One command to run**: a double-clicked HTML file, or one task-runner command.
4. **No persistence**, unless persistence is the question. Then use a scratch DB or file with a "prototype, wipe me" name.
5. **No polish**: no tests, no abstractions, error handling only where it must run.
6. **Show the state** after every action or variant switch.

## Capture it

When the question is answered:

1. Commit the prototype to a branch `prototype/<name>`, push it after a yes, and never merge it. It stays as a primary source.
2. Record the verdict and the question it settled, with a link to the branch:
   - From a wayfinder ticket: in its resolution comment. Plan, don't build: the decision reaches the code through the spec.
   - Otherwise: in the spec or ticket you are working on, and fold the validated decision into the real code.
3. Leave no prototype code on the default branch.
