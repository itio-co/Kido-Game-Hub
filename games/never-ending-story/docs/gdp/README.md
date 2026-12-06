# Game Design Proposals (GDP)

A GDP is a proposal or decision about game design (like an ADR, but for design). It is separate from each module's
`GDD.md`: the GDD describes what a module does now; a GDP proposes a change and records the decision.

- Source of truth: the D1 table `gdp_proposals` (module `gdp`, God admin `#/gdp`, migration `017_gdp.sql`).
- Files here seed D1. One proposal per id, in either layout:
  - flat: `GDP-NNNN-<slug>.md` in this directory, or
  - folder: `GDP-NNNN-<slug>/GDP-NNNN-<slug>.md`, with companion files (for example `storyboard-case-02.md`) beside it.
  The seed script reads only the `GDP-NNNN-*.md` proposal whose id matches the folder name and ignores companions. Duplicate ids are an error.
- After editing a file, run `node scripts/gdp-seeds.mjs` (writes `src/modules/gdp/seeds.generated.ts`) and bump
  `seed_rev`. A newer `seed_rev` refreshes the D1 row only while nobody has edited it or changed its status in God.

```yaml
---
id: GDP-0002
title: ชื่อข้อเสนอ
type: minigame              # minigame | event | episode | mode | system (optional)
status: proposed            # proposed | accepted | rejected | implemented | superseded
superseded_by:              # GDP-NNNN, required when status is superseded
modules: [event-core]       # related modules
gdd_modules: []             # GDDs an accepted proposal changes
source_wish_ids: []         # wish ids this came from (ids only)
target_version: 1.0.0
author: ชื่อผู้เขียน
created: 2026-12-05T14:35:00+07:00
seed_rev: 1
---
```
