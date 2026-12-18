# User-invoked vs model-invoked

Every `SKILL.md` is one of two kinds. The difference is who can start it.

- **User-invoked**: only I can start it, by typing `/<name>`. Set `disable-model-invocation: true` in the frontmatter. The `description` is for me, browsing slash commands: one short line, no "Use when..." trigger list.
- **Model-invoked** (the default): the model or I can start it. Leave out `disable-model-invocation`. The `description` is for the model: say what it does and when to use it ("Use when the user wants..., mentions..., asks for..."), so it fires automatically.

The test for model-invoked: could the model usefully reach for this on its own?

## Dependencies

- A skill starts another skill by saying "Call the Skill tool with `<name>`". The Skill tool takes one skill per call, so two skills means two calls: say so.
- Only model-invoked skills can be called this way. Nothing but me can start a user-invoked skill. When a step needs one, the skill tells me to run `/<name>`.
