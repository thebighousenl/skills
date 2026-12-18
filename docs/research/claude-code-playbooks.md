# Playbooks in Claude Code

**Question:** How do you use playbooks well in Claude Code?

**Date:** 2026-12-18

**Sources checked:** the Claude Code docs at code.claude.com, read through `llms-full.txt` on 2026-12-18. The pages carry no dates of their own. The docs changelog shows v2.1.352 (December 17, 2026), and [CHANGELOG.md on GitHub](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md) shows v2.1.353.

## Is "playbook" a feature?

No. Claude Code has no feature, file, command or setting called "playbook". The full docs use the word six times (two are a link to an enterprise rollout guide), and [CHANGELOG.md](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md) never uses it. In the docs it is a plain word for a written procedure, and every use that concerns procedures points to **skills**:

- The [Glossary](https://code.claude.com/docs/en/glossary) calls bundled skills "Prompt-based playbooks included with Claude Code, such as `/batch`, `/code-review`, `/debug`, and `/loop`". Unlike built-in commands, they give Claude a prompt and let it orchestrate the work.
- [Extend Claude Code](https://code.claude.com/docs/en/features-overview) gives this trigger: "You paste the same playbook or multi-step procedure into chat for the third time" → "Capture it as a skill". It also names "a debugging playbook" as a typical skill.
- The [Champion kit](https://code.claude.com/docs/en/champion-kit) calls itself "a playbook for engineers advocating Claude Code internally". It is a guide for people, not a feature.

Custom slash commands were merged into skills in v2.1.3 ([CHANGELOG.md](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md)). Files in `.claude/commands/` still work, but the docs say to prefer skills for new work ([Skills](https://code.claude.com/docs/en/skills)).

## Where a procedure goes

The docs split written instructions by how they load and whether they are enforced ([Extend Claude Code](https://code.claude.com/docs/en/features-overview), [Best practices](https://code.claude.com/docs/en/best-practices)):

| Put it in | When | Why |
| - | - | - |
| `CLAUDE.md` | "Always do X" rules, build commands, conventions | Loads every session. Keep it under 200 lines. |
| `.claude/rules/` with `paths` | Rules for one language or directory | Loads only when Claude works with matching files |
| **Skill** | A procedure or reference material needed sometimes: release, deploy, incident runbook, review checklist | Only the description loads up front. The body loads when the skill is used. |
| Hook | Steps that must run every time without judgment | Claude Code runs it, so it is enforced. A skill or `CLAUDE.md` is only a request. |
| Subagent / `context: fork` | A procedure that reads a lot and should return only a summary | Runs in its own context |
| Dynamic workflow | Work too big for a handful of subagents, or findings that should be cross-checked | A script runs many subagents |
| Plugin | The same setup needed in more than one repo | Packages skills, hooks, agents and MCP servers |

The [Best practices](https://code.claude.com/docs/en/best-practices) page says it directly: "Put team procedures in skills", meaning how your team does a release, what your incident runbook says, and similar.

## Writing a good skill

All points come from [Skills](https://code.claude.com/docs/en/skills) unless another source is linked.

- **When to make one.** Make a skill when you keep pasting the same instructions, checklist or procedure into chat, or when a section of `CLAUDE.md` has grown into a procedure rather than a fact. A workflow you keep fixing by hand needs a new revision of its skill ([Extend Claude Code](https://code.claude.com/docs/en/features-overview)).
- **Layout.** A skill is a folder `.claude/skills/<name>/SKILL.md` (project), `~/.claude/skills/<name>/SKILL.md` (personal), or `skills/` in a plugin. The folder name becomes `/<name>`. Symlinked folders are supported.
- **Description.** Claude picks a skill by its `description`. Put the key use case first, and use words people would actually type. `description` and `when_to_use` together are cut off at 1,536 characters. With many skills installed, the least-used descriptions are dropped from the listing, which takes up about 1% of the context window.
- **Short body.** Once loaded, a skill stays in context for every later turn, so each line costs tokens on every turn. Say what to do, not how or why. Keep `SKILL.md` under 500 lines and move detail into supporting files that `SKILL.md` links to. Only write down what Claude can't find on its own ([Best practices](https://code.claude.com/docs/en/best-practices)).
- **Standing instructions, key points first.** Claude Code does not re-read the file on later turns. Write "Run the tests after every edit", not "Run the tests". After compaction, only the first 5,000 tokens of each skill are kept (25,000 in total across skills), so put the important instructions at the top.
- **Who can run it.**
  - Add `disable-model-invocation: true` to procedures with side effects (`/deploy`, `/commit`, `/release`), so only you can start them.
  - Add `user-invocable: false` to background knowledge that only Claude should use.
- **Reference skill or task skill.** A reference skill holds conventions that Claude applies inline. A task skill holds steps to run. `context: fork` (run in a subagent) suits only task skills: the subagent cannot see your conversation, and a fork given only guidelines returns nothing useful.
- **Other useful fields.**
  - `allowed-tools` pre-approves tools for the skill.
  - `arguments` and `$ARGUMENTS` take input.
  - `` !`command` `` puts live output, such as `git diff`, into the skill before Claude reads it.
  - `paths` limits a skill to matching files.
  - `model` and `effort` apply per skill.
- **Enforcement.** If Claude skips a rule that must hold every time, move the rule into a hook ([Skills: troubleshooting](https://code.claude.com/docs/en/skills#claude-stops-following-a-skill), [Extend Claude Code](https://code.claude.com/docs/en/features-overview)).
- **Testing.** Seeing a skill trigger doesn't show that it works. Run a few realistic prompts in fresh sessions, once with the skill and once with it turned off (`skillOverrides: "off"`), and compare the results. The `skill-creator` plugin and `claude plugin eval` automate this comparison. `/skill-doctor` (v2.1.252+) shows what each skill costs and finds skills that are never used. `claude plugin validate .claude/skills` (v2.1.233+) finds frontmatter that doesn't parse.
- **Sharing.** Commit `.claude/skills/` to the repo, ship skills in a plugin, or deploy them through managed settings. Skills follow the open [Agent Skills](https://agentskills.io) standard. Claude Code adds extra fields, such as invocation control, `context: fork` and dynamic context.

## Limits

- A skill is a set of instructions, not enforcement. Claude interprets it, so results can vary ([Extend Claude Code](https://code.claude.com/docs/en/features-overview)).
- Every skill that Claude can start on its own adds its description to context on every turn. Too many skills crowd the listing, and descriptions get dropped ([Skills](https://code.claude.com/docs/en/skills#skill-descriptions-are-cut-short)).
- A `context: fork` skill that runs in the background gets fewer tools. Its file edits are not covered by `/rewind` checkpoints ([Skills](https://code.claude.com/docs/en/skills#run-skills-in-a-subagent)).

## Open questions

- The docs say when to turn a procedure into a skill, but not when to split one large skill into several, beyond the 500-line tip.
- They give no guidance on making a skill (descriptions or steps) that works across several models.
- When one skill uses another, the docs don't say whether to invoke it by name or to copy its content.
- The pages carry no dates. These findings describe the docs as they were on 2026-12-18 and may change between versions.
