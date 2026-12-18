# Specs live in the repo, tickets live in the tracker

I work in two setups: Jira with GitLab at work, and GitHub (issues and code) privately. The skills `setup-tracker`, `to-spec`, `to-tickets` and `implement` must work in both. `issue-tracker` holds the per-tracker instructions.

## Decisions

- **A spec is a folder in the repo**: `docs/specs/<slug>/spec.md`. The folder name is the spec's ID. Specs are part of the codebase and are reviewed in merge requests like code. A spec is not an epic: its tickets can sit under different epics.
- **`tickets.md` beside the spec** lists the tickets that realise it (key, title, blockers). `to-tickets` writes it. It holds no status, because the tracker owns status. The spec itself does not list tickets.
- **Tickets live in the tracker**: Jira at work, GitHub Issues privately. Every ticket description starts with the spec path and a link to the file. "Blocked by" links in the tracker set the order.
- **No labels.** My organisation would not accept them. Membership of a spec is `tickets.md`; order is links.
- **Epics are chosen per ticket**, because Jira projects differ.
- **Per-repo config lives in `CLAUDE.local.md`** (git-ignored through `.git/info/exclude`), in every repo. Nothing AI-specific goes into the team's committed config. The skills read the file explicitly, and do not rely on it being auto-loaded.
- **Every write to a tracker is drafted first**: create, link, transition. It runs only after the user confirms.
- **GitLab merge requests go through the GitLab MCP server.** When it is unreachable, push the branch and give the user the "new merge request" URL.
- **Work details never enter this repo.** It is public. Jira project keys, client names and URLs belong only in each work repo's `CLAUDE.local.md`.

## Rejected

- Spec as a Jira epic: a spec can span epics.
- Spec text in Confluence or in a Jira issue: specs are part of the codebase.
- Jira labels to group a spec's tickets: not accepted in my organisation.
- Ticket list inside `spec.md`: mixes bookkeeping into the spec.
- Deriving a spec's tickets from blocking links: a ticket without blockers has no links, and links can cross specs.
