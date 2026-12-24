# Jira

Use the Atlassian MCP server. Pass the `Cloud ID` from `CLAUDE.local.md` as `cloudId`. If it is missing, call `getAccessibleAtlassianResources` once and offer to save the result.

| Task | How |
|---|---|
| Read a ticket | `getJiraIssue` |
| Search | `searchJiraIssuesUsingJql` |
| Create a ticket | `createJiraIssue` with the project key, the issue type and the required fields from config. Put the epic in the parent field when the ticket has one. |
| Create a sub-task | `createJiraIssue` with the issue type from `Sub-task type:` in config (default `Sub-task`) and the parent ticket's key in the parent field. A sub-task takes no epic: it follows its parent. |
| List sub-tasks | `searchJiraIssuesUsingJql` with `parent = <key>` |
| Edit a ticket | `editJiraIssue` |
| Assign to the user | `editJiraIssue` with the assignee set to the `accountId` from `atlassianUserInfo` |
| Move a ticket | `transitionJiraIssue`. Map the role to the state name in config (`ready`, `in progress`, `in review`, `done`). |
| Comment | `addOrEditJiraIssueComment` |
| Link "is blocked by" | Use `discover` to find the issue-link operation, then run it with `executeWrite`. Use the link type from config, default `Blocks`: the blocker is the outward issue, the blocked ticket is the inward issue. |
| Open blockers of a ticket | Read the ticket's issue links, and count the "is blocked by" issues that are not in a done status. |

- Create tickets in blocking order, so a blocker exists before the ticket that links to it.
- If a call fails, show the error and retry once with corrected input. Never retry a create without first checking that the ticket was not already made.
- The description is plain text or Markdown. Do not paste the whole spec into it.
