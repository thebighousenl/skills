# Specs for tickets that already exist

Some tickets are made before any spec. `/ticket-to-spec` writes the spec afterwards, so `/implement` can use it as usual.

## Decisions

- **The ticket stays.** The skill prepends the spec line to its description and leaves the rest as written. Trimming someone else's ticket text is not my call at work.
- **One ticket per run.** An epic with children is not turned into one spec.
- **Completeness review is its own skill**, `review-spec`, model-invoked, so a spec from `/to-spec` can get the same review.
- **A ticket too big for one `/implement` run becomes a parent.** Its `tickets.md` holds `Parent: <key>`, and `/to-tickets` creates the work as sub-tasks (Jira) or sub-issues (GitHub) of it. Sub-tasks follow their parent's epic, so no epic is asked.

## Rejected

- Creating new top-level tickets beside the original: leaves two tickets describing the same work.
- Linking the new tickets to the original with "relates to": weaker than the parent link both trackers offer.
