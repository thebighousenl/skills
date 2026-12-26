# In progress

Drafts I am trying out. Linked, so I can use them. They move to `engineering/` or `productivity/` once I reach for them regularly.

## Building

- **[implement-all](./implement-all/SKILL.md)**: `/implement-all <slug>` builds every ticket of a spec in order, each in a fresh sub-agent, merges each ticket PR into `feature/<slug>` once CI is green, and opens one PR into the default branch. User-invoked.

## Documentation

- **[user-guide](./user-guide/SKILL.md)**: `/user-guide <feature>` writes easy to read end-user documentation, one short page per task, checks it against the code and with a fresh reader, and refines it with me before saving. User-invoked.

## Debugging

- **[diagnosing-bugs](./diagnosing-bugs/SKILL.md)**: Diagnosis loop for hard bugs and performance regressions: build a tight red-capable feedback loop first, then reproduce, hypothesise, instrument, fix with a regression test, and clean up. Standalone. Model-invoked.

## Security

- **[opencve](./opencve/SKILL.md)**: `/opencve <template>` makes a PDF report, in the style `thebighouse`, `trimm` or `blank`, of the CVEs in my OpenCVE instance that affect the versions in this codebase. Add `clean` to judge every CVE again without the previous report. It changes nothing in OpenCVE or the code, and keeps the report out of Git. User-invoked.
