---
name: wayfinder
description: "Chart an idea too big for one session as a map of decision tickets, or resolve the next one."
disable-model-invocation: true
---

# Wayfinder

For an idea too big and too foggy for one session. Chart the way to a **destination** as a **map** in the tracker, then resolve its **decision tickets** one per session until nothing is left to decide. Adapted from [mattpocock/skills](https://github.com/mattpocock/skills/tree/main/skills/engineering/wayfinder) (MIT).

Plan, don't build. The pull to start building means the map is done.

Call the Skill tool with `issue-tracker` for every tracker operation. Its rules hold, with one exception: map and tickets start with `Map: <map>` instead of the spec line, because the spec does not exist yet.

## The map

One parent ticket. It is an index: each decision lives in its ticket, and the map only gists it and links.

```markdown
Map: this ticket

## Destination
<the spec docs/specs/<slug>/spec.md, or an ADR, this map finds its way to>

## Notes
<skills to consult, standing preferences>

## Decisions so far
- [<ticket title>](<link>): <one-line gist>

## Not yet specified
<in-scope fog: questions you can see coming but cannot phrase sharply yet>

## Out of scope
- [<ticket title>](<link>): <why it is out>
```

## Tickets

A child of the map, sized to one session. Body: the `Map:` line, `Type: <type>`, then `## Question`. Order is "blocked by" links. The **frontier** is the open children with no open blockers and no one working on them.

- **grilling** (with me, the default): call the Skill tool twice, with `grilling` and `domain-modeling`. Never answer my side yourself.
- **research** (alone): a subagent calls the Skill tool with `research`, saving to `<specs>/<slug>/research.md`. It always blocks a grilling ticket that discusses the findings.
- **prototype** (with me): when the question is how it should behave or look. Call the Skill tool with `prototype`. The verdict and the link to the prototype branch go in the resolution comment.
- **task**: work that must happen before a decision, such as getting access or loading data. Do it alone where you can, else give me a checklist. The answer records the facts later tickets need.

In everything I read, name tickets by title with the link inside, never a bare number.

**Ticket or fog?** Ticket when you can phrase the question sharply now, even if it is blocked. Otherwise it goes in **Not yet specified**. Work past the destination goes in **Out of scope** and never comes back.

## Chart: `/wayfinder <idea>`

1. Call the Skill tool twice, with `grilling` and `domain-modeling`, to fix the destination.
2. Grill breadth-first for the open decisions. If there is no fog and it fits one session, stop: suggest `/to-spec`.
3. Create the map, then the tickets you can phrase now, then the blocking links in a second pass, once every ticket has its number.
4. Start a background subagent for each research ticket.
5. Stop. Charting resolves nothing.

## Work: `/wayfinder <map> [ticket]`

1. Read the map body, not every ticket.
2. Take the named ticket, or else the first on the frontier. If the frontier is empty but fog is left, ask me how to turn the fog into tickets. Claim the ticket before any work: assign it to me, or on Jira move it to in progress.
3. Resolve it as its `Type:` says. Read closed tickets and the Notes' skills when you need them.
4. Post the answer as a comment, close the ticket, and add its line to **Decisions so far**.
5. Create the tickets the answer made clear, and move them out of **Not yet specified**. Close a ticket that turns out to be out of scope, and list it there. Update or close tickets the answer made wrong.

Resolve one ticket per session; research tickets are the exception. Other sessions may edit the map at the same time, so read it again before you change it.

When the frontier and the fog are both empty, tell me to run `/to-spec` in a fresh session, pointing it at the map. The spec, not the map, keeps the decisions.
