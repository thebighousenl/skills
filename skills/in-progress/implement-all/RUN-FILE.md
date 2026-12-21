# The run file

`/implement-all` keeps one run file per spec at `$(git rev-parse --path-format=absolute --git-common-dir)/implement-all/<slug>.json`. Git never tracks it, and worktrees share it. The `flow` mod's pane and toasts read only this file, so keep to this shape exactly. [run-file.example.json](./run-file.example.json) is a full example.

```jsonc
{
  "version": 1,                     // a reader rejects any other version
  "slug": "checkout-v2",
  "branch": "feature/checkout-v2",
  "started": "2026-12-21T10:00:00Z", // UTC, ISO 8601
  "finished": null,                 // UTC, as started; set when state becomes done, null before
  "state": "running",               // running | paused | done
  "tickets": [                      // the planned order
    {
      "key": "#12",
      "title": "Basket API",
      "blockedBy": ["#11"],         // keys; [] when none
      "state": "waiting",           // waiting | building | question | ci | fixing-ci | merged | failed | paused
      "pr": null,                   // PR number
      "ci": null,                   // null (no result yet, or no CI) | pass | fail
      "findings": [                 // simple-review's findings; the count is the length
        { "axis": "correctness", "text": "Empty basket returns 500" } // axis: standards | spec | correctness
      ],
      "worst": null,                // the worst finding, as one line
      "changed": null,              // short summary of what changed
      "open": null,                 // short summary of what is left open
      "question": null              // the question text while state is "question"
    }
  ],
  "review": { "state": "waiting", "findings": null }, // comprehensive-review: waiting | running | done; findings is a count
  "finalPr": null                   // the final PR's number
}
```

Every key is always present; use `null` for a value not known yet. No other keys.

**Writing.** Write the whole file each time, so a reader never sees half an update: write `<slug>.json.tmp`, then run `~/.claude/skills/implement-all/check-run-file.sh <slug>.json.tmp && mv <slug>.json.tmp <slug>.json`. If the check fails, fix the file and write it again.
