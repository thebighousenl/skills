# Flow mods

## Problem

The skills form flows (see `docs/flows.md`), but Claude Code shows nothing about them. To know where a spec stands, the user asks `/man` or reads the specs folder, git and the tracker. During `/implement-all` the user sees only the main conversation, while the real work happens in sub-agents. Background work, such as a `research` agent, a review or a PR's CI, finishes without a signal. Which modes are on (`concise`, `ponytail`) is invisible. And drift from the glossary is only caught when `domain-modeling` happens to run.

## Solution

Two Claude Code mods, kept in this repo:

- **`flow`** shows the state of the flow:
  - a **band** above the prompt with the steps of the current spec and the next command to run
  - a **pane** that follows an `/implement-all` run ticket by ticket
  - additions to the **status line**: the current spec, ticket, run and modes
  - **toasts** for things that finished, or that need the user, while the user was not watching
- **`glossary`** shows the glossary terms that come up in the conversation, and warns when an avoid word is used, in the conversation or in a written file.

Two skills change to feed them. `/implement-all` writes a run file with each state change. `review-spec` records in the spec that it ran.

## User stories

### Flow band

1. As the user, I want a band above the prompt with the steps of the current spec (`spec`, `reviewed`, `committed`, `tickets`, `implement`, `review`, `PR`), so that I see where the work stands without asking.
2. As the user, I want each step marked done, current or still to do, so that I can read it at a glance.
3. As the user, I want the band to show the ticket count (`2/5`) and the current ticket number, so that I know how far implementation is.
4. As the user, I want the band to show the next command, for example `next: /to-tickets checkout-v2`, so that I do not have to look up the flow.
5. As the user, I want the band to appear only in a repo whose `CLAUDE.local.md` has a `Specs:` line, and only when a current spec can be identified, so that it is silent everywhere else.
6. As the user, I want a Hide button that hides the band for the rest of the session, so that I can get it out of the way.

### Implement-all pane

7. As the user, I want a pane that opens when `/implement-all` starts, so that I can follow the run without asking.
8. As the user, I want one row per ticket, in the planned order, with its state (`waiting`, `building`, `question`, `CI`, `fixing CI`, `merged`, `failed`, `paused`), so that I see the whole run at once.
9. As the user, I want the row of the ticket being built to show the sub-agent's current activity, so that I can see it is making progress.
10. As the user, I want each row to show the ticket's PR number, CI result and number of review findings, so that I know each ticket's quality.
11. As the user, I want a waiting ticket to show what it waits on, so that I understand the order.
12. As the user, I want to press a row to see what changed, what is open, and the review findings grouped by Standards, Spec and Correctness, so that I can inspect a ticket without leaving the session.
13. As the user, I want the pane to show the spec branch, the elapsed time, the `comprehensive-review` step and the final PR, so that I see the end of the run as well.
14. As the user, I want a resumed run to show its merged tickets as merged at once, so that the pane matches reality.
15. As the user, I want `/flow panel` to open the pane by hand, so that I can bring it back after closing it.
16. As the user, I want the pane to survive a restart or `/clear` during a run, so that I do not lose track.

### Status line

17. As the user, I want my own status line to stay as it is, with the mod's segments added after it, so that nothing I rely on changes.
18. As the user, I want the status line to show the current spec and the ticket with its title, so that I know what I am working on.
19. As the user, I want it to show `implement-all 2/5` during a run, with a `?` when a question waits for me, so that I see the run from any view.
20. As the user, I want it to show `concise` and `ponytail` (with its level when not `full`) when they are on, so that I know which modes shape the replies.
21. As the user, I want it to show the current step only when the band is hidden, so that nothing is shown twice.
22. As the user, I want empty segments left out, and only the modes outside a repo with specs, so that the line stays short.

### Toasts

23. As the user, I want a toast that stays until I dismiss it, with a short sound, when something needs me: an `/implement-all` question, a run paused after CI failed twice, or a failed check or new review comment on my branch's PR, so that I do not leave work waiting.
24. As the user, I want a toast that fades, silently, when something finished: `research` saved its file, `simple-review` reported, an `/implement-all` ticket merged or the run finished, or my PR was merged or closed, so that I know without checking.
25. As the user, I want each toast to name its spec, ticket or PR, so that I know what it is about.
26. As the user, I want no toast for what happens in front of me, so that toasts stay rare.
27. As the user, I want a toast never to repeat, even after a reload or in a new session, so that I am not told twice.

### Glossary pane

28. As the user, I want a pane with the glossary terms used in the conversation, most recent first, with their definitions, so that the domain language is in view while we design.
29. As the user, I want a warning when an avoid word is used ("cart" used 2×, means Order), so that drift is caught even without `domain-modeling`.
30. As the user, I want a toast when Claude writes an avoid word into a spec or another changed file in the repo, so that wrong terms do not reach the repo unnoticed.
31. As the user, I want a new or changed glossary entry to light up, so that I see what was just agreed.
32. As the user, I want Claude to be told once per word per session when it uses an avoid word itself, so that it corrects its own language.
33. As the user, I want the pane to open by itself when `domain-modeling` starts or on the first avoid-word warning of a session, and `/glossary` to open or close it, so that it appears when it is useful.
34. As the user, I want the pane to stay closed for the session once I close it, so that it does not come back uninvited.

### Setup

35. As the user, I want the band and status line to keep working from files and git when `gh` is missing or offline, with the tracker steps (`tickets`, `implement`, `PR`) shown as unknown and no error toasts, so that a tracker problem never gets in my way.
36. As the user, I want `scripts/setup.sh` to make the mods load in every session, so that a fresh machine needs one step, as it does for skills and hooks.

## Decisions

### Shape

- **Two mods.** `flow` holds the band, the pane, the status line and the toasts, because all four read the same flow state. `glossary` is separate: it does not depend on the flow and is useful in a repo without specs.
- **Mods live in this repo**, in a top-level `mods/` folder, one folder per mod, next to `skills/`. `scripts/setup.sh` makes them load. This is a new kind of thing in the repo next to skills and their hooks, so it gets an ADR next to ADR 0001 and ADR 0005. A mod is not a plugin from a marketplace, so ADR 0001 still holds.
- **Each bucket README and `docs/flows.md`** stay about skills. The root `README.md` and `CLAUDE.md` mention `mods/` and its rules.

### Flow state

- One shared state per repo, held by the `flow` mod and cached, so that drawing never runs git or `gh`. The state is refreshed on `turn.complete` after a skill ran, on `skill.prompt`, on writes to the run file, and by the PR poll.
- **Current spec.** From the branch: `feature/<slug>` for a spec branch. Otherwise a ticket branch, whose ticket's spec line names the slug. Otherwise the last slug a flow skill was called with in this repo, kept across sessions.
- **Steps and their sources:**
  - `spec`: the spec file exists.
  - `reviewed`: the spec records that `review-spec` ran (see below).
  - `committed`: the spec file is in a commit.
  - `tickets`: `tickets.md` lists tickets. The done count comes from the tracker, because `tickets.md` has no status by design.
  - `implement`: at least one ticket has a branch or PR. Current while not all tickets are done.
  - `review`: a review ran on the current branch. When `simple-review` or `comprehensive-review` reports, the mod records that branch as reviewed, kept across sessions. During `/implement-all` the run file says it.
  - `PR`: the state of the PR for the current branch.
- **Tracker.** GitHub only, through `gh`, in this spec. Ticket states are cached and refreshed only after a flow skill ran or on the PR poll, not on every turn. `gh` also runs once at session start, and when the branch or spec changes, so that the PR poll can begin on a branch that already has an open PR.
- **Without `gh`.** When `gh` is missing, not logged in or offline, the band shows the steps it can read from files and git. The steps that need the tracker (`tickets`, `implement`, `PR`) show a dim `?` with "gh unavailable". The PR poll stops until the next flow skill runs. No error toasts. Nothing blocks.
- **Next command.** Derived from the first step not done: `/to-spec`, `review-spec`, commit, `/to-tickets <slug>`, `/implement <slug>` or `/implement-all <slug>`, then the PR.

### `review-spec` records that it ran

- When `review-spec` finishes, it writes one line under the spec's title: `Reviewed: <date>`. A later run updates the date. The band reads that line, so the step survives restarts and other machines.
- The step counts as done only while the spec has no commit later than that date. A spec changed after its review shows `reviewed` as to do again.

### The run file

- `/implement-all` writes a run file per spec with each state change, and the pane and toasts read only that file. It does not parse briefs or `gh` commands.
- The file lives in the git common directory, in an `implement-all` folder, named `<slug>.json`. Git never tracks it, and worktrees share it.
- It holds: a `version` field, the slug, the spec branch, the start time, the finish time (empty until the run is done), the planned order with each ticket's key, title and blockers, and per ticket its state, PR number, CI result, its review findings, each with its axis (`standards`, `spec` or `correctness`) so the pane can group them, and the worst finding, a short summary of what changed and what is open, and the question text when it asks one. Then the `comprehensive-review` state and finding count, and the final PR.
- States per ticket: `waiting`, `building`, `question`, `ci`, `fixing-ci`, `merged`, `failed`, `paused`. The run as a whole is `running`, `paused` or `done`.
- The skill writes the whole file each time, so a reader never sees half an update.
- When the file is not valid JSON or has an unknown version, the pane shows "run file unreadable" and raises no toasts from it. The next write by `/implement-all` replaces it. It keeps the file after the run: a resumed run reads it, and it shows the last run in the pane.
- The sub-agent's current activity is not in the file. The pane takes it from the sub-agent's tool calls, and redraws at most once per second.

### Pane behaviour

- Opens on its own when `/implement-all` starts, by hand with `/flow panel`. It stays open after the run until the user closes it.
- No actions in the pane in this spec: it shows status only. Questions still go through `AskUserQuestion`.

### Status line

- Adds to the user's own `statusLine` command output through the `StatusLine` render hook. It never replaces it, and never changes the user's script.
- Segments in order, separated from the user's part by a dim `│`: work (spec · ticket and title, then the current step while the band is hidden), run (`implement-all n/m`, `?` when a question waits), modes. Each is left out when empty.
- Modes are `concise` and `ponytail` only. `concise` reads the concise skill's state file. `ponytail` reads ponytail's flag file: its first line is the level, and a missing file means off. Both are read at session start, again when a prompt starts with `/concise`, `/ponytail` or `stop ponytail`, and on a version check at the end of each turn.

### Toasts

- Two kinds:
  - **Needs you**: stays until dismissed, with a short sound from a file shipped in the mod. Marked `?` in yellow, or `✗` in red for a failure.
  - **Done**: fades, with no sound. Marked `✓` in green.
- Sources: the run file for `/implement-all`; a background sub-agent writing a research file for `research`; the report of the sub-agent `simple-review` starts, read from its closing line (`N findings, worst …`); and the PR poll.
- **PR poll.** Every 5 minutes, only while the current branch has an open PR, through `gh`. It also feeds the band's `PR` step, so `/steward` need not run.
- **No repeats.** Each toast has a key (`pr:52:ci-failed`), stored across sessions. A key already shown is skipped.
- **Not in front of the user.** A done toast for an event of the user's own turn is skipped while the session is busy.
- No system notifications outside Claude Code.

### Glossary

- Reads `GLOSSARY.md` at the git top level, parsed as `GLOSSARY-FORMAT.md` describes: `**Term**: definition` and the `_Avoid_:` line under it. Reread when the file is written or its version changes.
- Matches whole words, ignoring case, with a simple plural, in the main conversation's user and assistant text. Tool results and sub-agent rows are skipped.
- Only terms already in the glossary. It does not find new candidate terms: that needs a model call each turn, and `domain-modeling` already proposes terms.
- **Avoid word in a file.** After an `Edit` or `Write` succeeds, the new text is scanned. Only files in the repo that git then reports as changed count, tracked or new; specs are among them. Scratch, plan and memory files, ignored files and files outside the repo stay quiet. A hit gives a toast, and never blocks the write.
- **Avoid word by Claude.** The mod adds a short note to the conversation for Claude, once per word per session. Only for Claude's own words, not the user's.
- **When the pane shows:**
  - It opens on its own when `domain-modeling` starts and the repo has a glossary, and on the first avoid-word warning of a session.
  - `/glossary` opens or closes it at any width.
  - It never shows at session start, in a repo without a glossary, or outside a git repo. `/glossary` then says why.
  - Once the user closes it, only `/glossary` brings it back that session.
  - A pane that opens on its own waits for a wide enough terminal. Until then, warnings arrive as toasts.
  - When the run pane and the glossary pane do not both fit, the run pane wins, and glossary warnings arrive as toasts.

### Loading

- `scripts/setup.sh` makes every mod in `mods/` load in every session, as it installs skill hooks today. It leaves the rest of the settings alone, can be re-run safely, and removes a mod it no longer finds.
- Setup first tries `CLAUDE_CODE_PLUGIN_DIRS` in the `env` of `~/.claude/settings.json`, which loads mod folders without a marketplace. If that does not load the mods, setup adds `mods/` as a local marketplace and installs from it, and the ADR records why that does not break ADR 0001. The first ticket settles which one works, before anything else is built.

## Testing

- Each mod has `*.test.ts` files run by `claude plugin test`, at the level of events in and drawings out, on both the terminal and the desktop surface.
- **flow**:
  - A table of repo states (no spec; spec; reviewed; reviewed then changed; committed; no `gh`; tickets with some done; ticket branch; spec branch; open PR) to the band's steps and next command.
  - A sequence of run files, from plan to final PR, to the pane's rows and to the toasts it raises, including a resumed run, an invalid file and an unknown version.
  - The status line: the user's text kept and the segments added, each left out when empty, and the step shown only while the band is hidden.
  - Toast keys: the same event twice, and once again after a reload, shows one toast.
  - The `simple-review` closing line is parsed from the line exactly as the skill writes it, so a change to the skill fails the test.
  - The ponytail flag: a test fails when ponytail's hook is active but the flag file is not where the mod reads it.
- **glossary**: parsing a glossary in the documented format; matching with case and plural; no match inside another word; the once-per-session note; the file toast only for changed repo files, not for ignored files or files outside the repo.
- **`implement-all`**: run file writes are checked by `/implement-all` writing a valid file in a dry run on a throwaway repo, checked against the documented shape.
- `scripts/test-setup.sh` covers loading the mods: added, re-run without change, removed.

## Out of scope

- Jira and GitLab. The flow state reads GitHub only. GitLab could not be reached during design either.
- Actions in the run pane, such as pausing or answering a question.
- Finding glossary terms that are not in the glossary yet.
- Blocking a write that contains an avoid word.
- System notifications outside Claude Code.
- Showing other modes in the status line, such as permission or plan mode.
- Replacing the user's own status line script.
- Sharing the mods outside this repo.
