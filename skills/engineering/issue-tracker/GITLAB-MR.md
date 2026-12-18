# GitLab merge requests

Use the GitLab MCP server (tools named `mcp__gitlab__*`).

- Branch: `<JIRA-KEY>-<short-slug>`, for example `ABC-123-basket-api`. Start every commit message with the Jira key too. Jira then links the branch, commits and MR to the ticket.
- MR title: `<JIRA-KEY> <ticket title>`.
- MR description: the Jira ticket link, the spec line, a short summary of the change, and how it was tested.
- Target the default branch from config, unless the user names another one.

## When the GitLab MCP server is unreachable

Do not try other ways to call GitLab. Push the branch, then give the user this link to open the MR themselves:

```
<project URL>/-/merge_requests/new?merge_request[source_branch]=<branch>
```

Also give them the title and description to paste in.
