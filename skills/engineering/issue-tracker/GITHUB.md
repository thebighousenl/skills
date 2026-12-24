# GitHub

Use the `gh` CLI from inside the repo. Before the first write of a session, check the target with `gh repo view --json nameWithOwner`.

## Tickets (issues)

| Task | How |
|---|---|
| Read | `gh issue view <n> --json number,title,body,state,comments` |
| Search | `gh issue list --state open --search "<text>" --json number,title,state` |
| Create | `gh issue create --title "..." --body-file -` (body from a heredoc) |
| Create a sub-issue | `gh issue create --parent <n> ...`. A gh without `--parent`: `gh api repos/{owner}/{repo}/issues/<n>/sub_issues -F sub_issue_id=<id>`, with `<id>` from `gh api repos/{owner}/{repo}/issues/<m> --jq .id` |
| List sub-issues | `gh api repos/{owner}/{repo}/issues/<n>/sub_issues --jq '.[] | {number,title,state,assignees: [.assignees[].login]}'` |
| Edit the body | Read it with `gh issue view <n> --json body`, then `gh issue edit <n> --body-file -` |
| Assign to the user | `gh issue edit <n> --add-assignee @me` |
| Link "blocked by" | `gh issue create --blocked-by <n>` or `gh issue edit <n> --add-blocked-by <m>` (gh 2.94+). Older gh: put `Blocked by: #<m>` at the top of the body. |
| Open blockers | `gh api repos/{owner}/{repo}/issues/<n> --jq .issue_dependencies_summary.blocked_by` (0 means ready) |
| Comment | `gh issue comment <n> --body-file -` |
| Close | Comment first, then `gh issue close <n>` |

GitHub has no workflow states. "In progress" is an assignee, "in review" is an open PR that says `Closes #<n>`, and "done" is closed.

## Pull requests

- Branch: `<issue-number>-<short-slug>`.
- Open: `gh pr create --title "..." --body-file -`. The body starts with `Closes #<n>` and the spec line, then a short summary of the change and how it was tested.
