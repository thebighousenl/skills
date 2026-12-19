# Keep concise mode after /clear

**Question:** How can a user-invoked skill that sets a mode for the session (`/concise`) stay active after `/clear`, so it does not need to be re-enabled?

- Date: 2026-12-19
- Checked: Claude Code 2.1.353, ponytail plugin 5.3.3 (`~/.claude/plugins/cache/ponytail/ponytail/5.3.3/hooks/`)

## Findings

### Why the mode is lost

- An invoked skill's `SKILL.md` "enters the conversation as a single message and stays there across later turns". It lives in the conversation, so it goes when the conversation is cleared. [skills#skill-content-lifecycle](https://code.claude.com/docs/en/skills#skill-content-lifecycle)
- Compaction is different: Claude Code "re-attaches the most recent invocation of each skill after the summary, keeping the first 5,000 tokens of each". The docs say nothing like this about `/clear`. Same source.

### 1. SessionStart fires on /clear

- The matcher values are `startup`, `resume`, `clear` (fires on `/clear`), `compact` and `fork`. The hook input has `source` with the same values. [hooks#sessionstart](https://code.claude.com/docs/en/hooks#sessionstart)
- "After you … run `/clear` …, Claude Code sends your prompt once the synchronous SessionStart hooks finish, so Claude has their context." Same source.
- Injecting context: "Claude Code adds plain-text stdout as context that Claude can see and act on" for `SessionStart` and `UserPromptSubmit`. JSON `hookSpecificOutput.additionalContext` also works. Output is capped at 10,000 characters. [hooks#exit-code-0](https://code.claude.com/docs/en/hooks#exit-code-0), [hooks#json-output](https://code.claude.com/docs/en/hooks#json-output)

### 2. Skill frontmatter hooks do not survive /clear

- Skills may declare `hooks` in frontmatter. [skills#frontmatter-reference](https://code.claude.com/docs/en/skills#frontmatter-reference)
- "Skill hooks: these don't run before you or Claude invoke the skill. They're removed when you exit or leave the conversation with a command such as `/clear` or `/resume`." [hooks#hooks-in-skills-and-agents](https://code.claude.com/docs/en/hooks#hooks-in-skills-and-agents)
- So a hook declared in `concise/SKILL.md` cannot restore the mode after `/clear`.

### 3. Where a persistent hook can live without a plugin

From [hooks#hook-locations](https://code.claude.com/docs/en/hooks#hook-locations):

| Location | Scope |
| :- | :- |
| `~/.claude/settings.json` | All your projects |
| `.claude/settings.json` | Single project, can be committed |
| `.claude/settings.local.json` | Single project, gitignored |
| Plugin `hooks/hooks.json` | While the plugin is enabled |

- Only `~/.claude/settings.json` applies in every repo, like the symlinked skills in `~/.claude/skills`. `link-skills.sh` only creates symlinks, so it does not install hooks. A hook script could live in this repo and be referenced from `~/.claude/settings.json`, but that would be a manual step outside the link script.
- Edits to `hooks` in settings files apply to the running session without a restart. [settings](https://code.claude.com/docs/en/settings)

### 4. Persisting on/off state: how ponytail does it

- One hook file registers `SessionStart` with matcher `startup|resume|clear|compact`, plus `UserPromptSubmit`. [claude-codex-hooks.json:3-39](../../../.claude/plugins/cache/ponytail/ponytail/5.3.3/hooks/claude-codex-hooks.json)
- The `UserPromptSubmit` tracker reads `prompt`, matches `/ponytail <level>`, and writes the level to a flag file. On `off` or "normal mode" it deletes the file (`ponytail-mode-tracker.js:47-166`). The docs confirm the hook gets a typed skill command "as you typed it rather than the expanded skill content". [hooks#userpromptsubmit](https://code.claude.com/docs/en/hooks#userpromptsubmit)
- State is stored per project, not per session: `~/.claude/ponytail-modes/<sha256 of CLAUDE_PROJECT_DIR>`, plus a shared `~/.claude/.ponytail-active` (`ponytail-runtime.js:51-81`). The code says sessions in the same repo share one mode.
- On SessionStart, ponytail restores the live level **only when `source` is `compact`**. For `startup`, `resume` and `clear`, it uses the configured default level: env var `PONYTAIL_DEFAULT_MODE`, then a config file, then full (`ponytail-activate.js:175-193`, `ponytail-config.js:80-100`). It then prints the ruleset (from its `SKILL.md`) to stdout as context (`ponytail-activate.js:53-61`, `ponytail-runtime.js:160-167`).
- So ponytail survives `/clear` because its default level is on, not because it remembers a `/ponytail` switch. A `/ponytail off` is reset to the default by `/clear`.
- Writing state from the skill itself would mean the model runs a command. The ponytail pattern needs no model action: the hook sees the typed command. `UserPromptExpansion` also fires for typed skill commands and gives `command_name` and `command_args` directly. [hooks#userpromptexpansion](https://code.claude.com/docs/en/hooks#userpromptexpansion)

### 5. Alternatives

- **Built-in `Concise` output style.** It already exists: "the first sentence of a response states what happened … leaves out the lead-in, the step-by-step narration, and the closing recap", but keeps full error reports, security warnings and destructive-action confirmations. [output-styles#concise](https://code.claude.com/docs/en/output-styles#concise)
- **Custom output style** in `~/.claude/output-styles/` could carry this skill's own rules. [output-styles#create-a-custom-output-style](https://code.claude.com/docs/en/output-styles#create-a-custom-output-style)
- An output style is stored as a setting, not in the conversation. `/output-style` saves it to `.claude/settings.local.json` (per project). `outputStyle` in `~/.claude/settings.json` makes it the default everywhere, and a project setting overrides that. "Claude Code sends the active style's instructions with every request." A mid-session switch applies from the next message. [output-styles#change-your-output-style](https://code.claude.com/docs/en/output-styles#change-your-output-style), [output-styles#how-output-styles-work](https://code.claude.com/docs/en/output-styles#how-output-styles-work)
- Output styles do not change subagents, except forks. Same source.
- A custom style drops Claude Code's built-in software-engineering instructions unless `keep-coding-instructions: true` is set. Same source.
- **CLAUDE.md.** "Claude reads them at the start of every session." It is always on, with no on/off switch. [memory](https://code.claude.com/docs/en/memory)

## Options

| Option | Survives /clear | Cost / trade-off |
| :- | :- | :- |
| Hook in skill frontmatter | No | Removed on `/clear` (docs). Not viable. |
| `SessionStart` (matcher includes `clear`) + `UserPromptSubmit` tracker in `~/.claude/settings.json`, state in a file | Yes, by design | A script and a settings entry outside the link script. You decide the state scope (global, per project or per session). |
| Plugin with the same hooks (ponytail's route) | Yes | Goes against ADR 0001 (no plugin). |
| Built-in `Concise` output style (`/output-style concise`) | Stored in settings, not in context | No code. Uses Anthropic's wording, not this skill's rules. Per project unless set in `~/.claude/settings.json`. |
| Custom output style with this skill's rules | Same as above | One file in `~/.claude/output-styles/`, outside this repo's skill linking. Needs `keep-coding-instructions: true` to keep the coding guidance. |
| Rules in `~/.claude/CLAUDE.md` | Loaded every session | Always on, cannot be switched off with `/concise off`. |

## Open questions

- Does Claude Code re-read CLAUDE.md after `/clear`? The memory page says "start of every session" and covers `/compact`, but does not name `/clear`.
- Does `session_id` change after `/clear`? Not stated. This matters if state is keyed per session.
- The output-styles page does not say in so many words that the style stays active after `/clear`. That it does is an inference from the style being a setting sent "with every request".
- Should `/concise off` stick after `/clear`, or should `/clear` reset to a default as ponytail does? This is a design choice. The sources do not settle it.
- Would the `Concise` output style and this skill's rules conflict if both were active? Not tested.
