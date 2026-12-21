# One reviewer per ticket, the full review once per feature

`/implement` reviews each ticket with `simple-review`: one sub-agent covers standards, spec and correctness, without running the checks or looking for smells. `/implement-all` runs `comprehensive-review` once on the whole feature branch and lists its findings in the final PR, for me to judge.

Measured on one ticket of about 600 lines, three parallel reviewers each loaded 40–50k tokens of mostly the same diff and spec, and added about a quarter to the ticket's cost for 4 fixes. `/implement` has just run the tests and the typecheck, so the review running them again only adds turns.

## Rejected

- Self-review by the implementer: its conversation is over 100k tokens, so each review step costs more than a fresh reviewer, and it judges its own code.
- One review skill with a "small diff" mode: two short skills read more clearly than one with branches.
- Fix the comprehensive review's findings before the final PR: I review that PR anyway, and a fix round costs a fresh sub-agent.
