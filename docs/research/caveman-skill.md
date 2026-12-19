# The caveman skill

**Question:** How does the public Claude Code "caveman" skill work, and should we install it as-is or write our own short version?

**Date:** 2026-12-19

**Sources checked:** [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) at commit `c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97` (main, pushed 2026-12-16), latest release [v5.1.0](https://github.com/JuliusBrussee/caveman/releases/tag/v5.1.0) (2026-11-30). Ponytail 5.3.3 from the local plugin cache (`~/.claude/plugins/cache/ponytail/ponytail/5.3.3`). Links below point at that commit (`S` = `c5fea1e`).

## Which repo

- **Canonical:** `JuliusBrussee/caveman`, about 127,500 stars, Apache-2.0. Two older repos by the same author, `cavekit` and `cavemem`, are marked "Frozen" and point back to it (from `gh search repos caveman claude`).
- **Others:** `JayPokale/Chisle` (MIT, ~1,400 stars, terse prose plus YAGNI code plus tool-output compression), `kuba-guzik/caveman-micro` (MIT, a 6-line prompt that claims to beat the original), `InterfaceX-co-jp/genshijin` (Japanese port), `amanattar/caveman-claude-skill` (no license). Not read in depth.

## What it is now

The repo is no longer just a skill. The README calls it "six rocks": the voice skill, a local proxy that compresses tool output ("Read less"), model routing ("Auto", needs a free Caveman Cloud account), "Blocks" (reusable scripts), waste fixes, and a compressed browser. The repo holds about 2,244 files, including a Go engine, a 3.6 MB local model and deploy manifests ([README](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/README.md)). The user only asked about the voice, so the rest is out of scope here.

**License:** Apache-2.0 for the whole repo from 3.0.0. Releases before 3.0.0 were split MIT and BSL. "Caveman" and the logo are trademarks of Julius Brussee ([LICENSING.md](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/LICENSING.md), [README § License](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/README.md#license)).

## How it installs

From the [README § Install](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/README.md#install):

- `npx @caveman-ai/cli@latest` installs everything: proxy, skills and hooks for 30+ agents. The CLI sends usage telemetry by default (commands, token counts, install ID, OS, IP). Turn it off with `caveman telemetry off` or `DO_NOT_TRACK=1` ([README § Privacy](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/README.md#privacy)).
- `npx skills add JuliusBrussee/caveman -g` installs the skill alone, with no proxy.
- `claude plugin marketplace add JuliusBrussee/caveman && claude plugin install caveman@caveman` installs the Claude Code plugin. Its marketplace `source` is `./`, so the plugin is the whole repo ([marketplace.json](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/.claude-plugin/marketplace.json)).

The plugin registers four Node hooks ([plugin.json](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/.claude-plugin/plugin.json)):

- `SessionStart` and `SubagentStart` run `caveman-activate.js`, which injects the ruleset ("CAVEMAN MODE ACTIVE — mode: …") into every session and every subagent. This is the same pattern ponytail uses.
- `UserPromptSubmit` runs `caveman-mode-tracker.js`, which watches for `/caveman …` commands and writes the mode to a flag file under `~/.claude` (`.caveman-active`, per-session state).
- `SessionEnd` runs `caveman-stats.js --record`.
- The default mode can come from `CAVEMAN_DEFAULT_MODE`, `.caveman/config.json` or `.caveman.json` ([caveman-activate.js](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/src/hooks/caveman-activate.js)). Together the two hooks are about 1,100 lines of JS.

## What the voice skill says

[skills/caveman/SKILL.md](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/skills/caveman/SKILL.md) is 89 lines, about 740 words:

- **Trigger:** `/caveman`, "caveman mode", "talk like caveman", "be brief", "less tokens". It is model-invoked; with the plugin, the hooks turn it on at startup.
- **On and off:** it stays on for the whole session until the user says "stop caveman" or "normal mode". `/caveman status` reports the mode.
- **Nine rules:**
  1. Answer first.
  2. Cut ceremony: no greeting, hedging, recap or closer.
  3. Use short words, but no invented abbreviations.
  4. Articles are optional, but never drop not/never/no/only/except, and keep numbers exact.
  5. One idea per sentence, on the ASD-STE100 floor: 20 words max, active voice.
  6. Payload verbatim.
  7. Only one-line status during tool runs.
  8. Reply in the user's language.
  9. Never perform caveman: no "me think", no emoji, and plain wording wins if caveman wording is not shorter.
- **Never compressed:** code blocks, commands, paths, API names, and error strings (quoted exactly). It also keeps existing comments in edited files.
- **Plain prose instead:** security warnings, irreversible actions, step order, a confused user, questions to the user, and anything persisted outside chat (code, comments, commits, docs, PRs, tickets, memory files).
- **Levels:** there are no lite/full/ultra levels inside the skill anymore. `/ultracave` (fragments, each fact once, [SKILL.md](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/skills/ultracave/SKILL.md), `disable-model-invocation: true`) and `/megacave` (Classical Chinese) are separate skills. `/caveman ultra` and `/caveman wenyan` are aliases for them.

Companion skills ([README § Commands](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/README.md#commands)):

- `/caveman-commit`: one-line Conventional Commit.
- `/caveman-review`: one finding per line.
- `/caveman-stats` and `/caveman-help`.
- `cavecrew` subagents.
- Work-pattern skills: `investigate-first`, `lean-build`, `surgical-patch` and others.
- `/caveman-compress <file>` rewrites a memory file such as CLAUDE.md into caveman style and overwrites it, keeping a backup outside the tree. It **sends the file's text to a model provider** ([caveman-compress/SKILL.md](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/skills/caveman-compress/SKILL.md)).

## Token-savings evidence

From the repo's own [docs/HONEST-NUMBERS.md](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/docs/HONEST-NUMBERS.md):

- **Output only.** "Skill itself does not compress input, context, files, or model thinking tokens." Input reduction from the skill: 0%.
- **Measured gain over a plain `Answer concisely.` control:**
  - caveman: 3% at the median.
  - ultracave: 35%.
  - megacave: 9%.

  The setup was n=10 prompts, one run, claude-opus-5-5, tiktoken o200k approximation. It was measured on the 3.1.0 skill text and has not been re-run since ([evals/snapshots/results.json](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/evals/snapshots/results.json)).
- **Against no instruction at all:** 6,983 to 4,119 output tokens. That is the README's single example run, "not a claim" ([README § Say less](https://github.com/JuliusBrussee/caveman/blob/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/README.md#say-less-the-caveman-voice)). There is no reviewed reduction against verbose default replies.
- **Input cost of the rules:**
  - HONEST-NUMBERS says "Not measured yet".
  - The README says the rules cost "about 1,160 tokens of input". The two docs disagree.
  - The cited outside A/B (issue #727) measured +1,532 cached context tokens per run.
- **Quality:** no reviewed fidelity snapshot is committed, "so no quality claim is published".
- **When it loses:**
  - Terse Q&A, where the fixed overhead is larger than the savings (#145).
  - Per-request billing such as Copilot (#506).
  - A Cursor run with 4.3M tokens against 1M (#550, not reproducible).
- **Repo's own summary of outside A/Bs:** output shrinks, but "an agent run's bill is mostly input and cache re-reads, which an output-style rule cannot touch". One outside run: output −44.1%, total cost +0.06% (#727). Another: across 662 sessions, output was 0.3% of all tokens and the net effect on the bill was ±0.2% (#733).
- **Outside claims:** the README cites Adobe, JetBrains and Elastic results. These are secondary sources and were not checked here.

## Caveats for this setup

- **Overlap with ponytail.** Ponytail's [SKILL.md](~/.claude/plugins/cache/ponytail/ponytail/5.3.3/skills/ponytail/SKILL.md) (52 lines, MIT) is mostly about code scope. It says little about prose beyond "a reply a busy human understands in one read" and a closing line on what was skipped and what is risky. Caveman's pre-send check says "Last sentence recaps or offers help? Delete." That can fight ponytail's required closing line. Both plugins inject a ruleset through SessionStart and SubagentStart hooks, so every session and subagent would carry both.
- **Overlap with RTK.** RTK already condenses command output (`~/.claude/RTK.md`). That is the same job as caveman's "Read less" proxy, which is not needed here.
- **Readability.** The skill guards against misreading: plain prose for risky cases, negations kept, no invented abbreviations. Only the repo's regex fidelity eval checks this, and its results are unpublished.

## Recommendation (judgment, not a finding)

**Do not install it. If terse replies are wanted, write a short `skills/in-progress/terse/SKILL.md` of about 15 lines.** Reasons:

- The measured gain over one line of "answer concisely" is 3%. On top of ponytail, which already asks for replies read in one pass, the gain is likely smaller, and the rules add input tokens on every turn. The repo's own data says output is a tiny share of the bill.
- The plugin installs the whole 2,244-file repo, Node hooks that write state into `~/.claude`, and a second always-on ruleset next to ponytail. That is heavy to maintain for a style rule.
- The useful core fits in a few lines:
  - Answer first.
  - No ceremony.
  - Never drop negations or numbers.
  - Code, paths and errors verbatim.
  - Plain prose for security warnings, irreversible actions and questions.
  - Plain prose in anything persisted (commits, docs, tickets).

  Write it in our own words. Apache-2.0 would allow copying with attribution, but writing it ourselves avoids the attribution and NOTICE duties and the "caveman" trademark. Make it user-invoked so it costs nothing until called, and keep ponytail's closing line.
- Skip `/caveman-compress`. It sends files to a provider, and our skills are already short by rule.

## Open questions

- What input tokens does the skill add per turn under Claude Code's prompt caching? The repo's two docs disagree (not measured vs ~1,160), and the snapshot predates usage capture.
- Does caveman beat "answer concisely" on the current skill text (5.1.0)? The 3% figure is from 3.1.0.
- Does it lose accuracy? No reviewed fidelity results are published.
- Does caveman plus ponytail work together in practice? It is untested, and neither repo mentions the other.
