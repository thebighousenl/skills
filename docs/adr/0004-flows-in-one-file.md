# Flows live in one file

A flow, such as spec → tickets → implement, chains skills that sit in different buckets, and its skills move between buckets as they mature. So the flows live in `docs/flows.md`, not in a bucket README. Each flow opens with a "Start here when…" line, and the file ends with the overlaps between my skills and plugin or built-in ones. `/man` reads it to say when to use what. Bucket READMEs keep only their skill lists and link to it.

## Rejected

- Flows in the bucket README of their first skill: they break apart once a skill moves to another bucket.
- Flows inside `/man`: a second copy that drifts from the skills.
- A check in `scripts/check-skills.sh` that every skill appears in a flow: not every skill belongs to one, and the READMEs already give the full list.
