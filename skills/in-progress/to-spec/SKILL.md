---
name: to-spec
description: "Turn the current conversation into a spec file in the repo: docs/specs/<slug>/spec.md."
disable-model-invocation: true
---

# To spec

Write down what we already discussed as a spec. Do not re-ask what the conversation settled: synthesise the conversation and the code. Mark what it leaves open as `TODO(open): <question>`.

1. Read the `Specs:` folder from `CLAUDE.local.md` (default `docs/specs`). Explore the code the spec touches, if you have not already. Use the project's own terms, and respect its existing decisions (ADRs, conventions).
2. Propose a short kebab-case slug, for example `checkout-v2`. It is the spec's ID and its folder name, so check that the folder does not exist yet.
3. Write `<specs>/<slug>/spec.md` from the template below.
4. Call the Skill tool with "review-spec" on the new spec, and follow it. It asks only about gaps.
5. Tell the user the next step: merge the spec into the default branch (through a PR if you work on a branch) before running `/to-tickets <slug>`, so the links in the tickets resolve.

Do not create tickets, and do not touch the tracker.

<template>

# <Title>

## Problem

What is wrong or missing, from the user's point of view.

## Solution

What we will build, from the user's point of view.

## User stories

A numbered list that covers the whole feature: "As a <actor>, I want <feature>, so that <benefit>."

## Decisions

The decisions we made: modules to change, interfaces, schema and API changes, behaviour in edge cases. No file paths or code snippets: they go stale.

## Testing

What we test, and at which level. Prefer one high-level seam over many small ones.

## Out of scope

What this spec deliberately does not do.

</template>
