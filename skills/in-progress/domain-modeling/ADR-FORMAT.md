# ADR format

ADRs live in `docs/adr/`. Create the folder on the first ADR.

- **File name:** `NNNN-<kebab-case-title>.md`, numbered one higher than the highest existing number, starting at `0001`.
- **Body:** a title, then one short paragraph: the decision and why.
- Add `## Considered Options` or `## Consequences` only when they add value.

```md
# Store money as integer cents

All amounts are integers in the currency's smallest unit. Floats lost cents in rounding, and a decimal type is not available in every service we talk to.
```

## Superseding an ADR

When a new decision replaces an old ADR, delete the old file. In the new ADR, name the dropped approach under `## Considered Options` and say why it was dropped. Git keeps the old file.
