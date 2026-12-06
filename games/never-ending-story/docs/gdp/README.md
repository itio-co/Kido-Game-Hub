# Game Design Proposals (GDP)

A GDP is a proposal or decision about game design (like an ADR, but for design). It is separate from each module's
`GDD.md`: the GDD describes what a module does now; a GDP proposes a change and records the decision.

- Source of truth: the D1 table `gdp_proposals` (module `gdp`, God admin `#/gdp`, migration `017_gdp.sql`).
- Files here seed D1. One file per proposal: `GDP-NNNN-<slug>.md` with frontmatter, then the Thai markdown body.
- GDP-0010 (this PR) is a folder pilot: `GDP-0010-the-seventh-drawer/`, with the proposal as `GDP-0010-the-seventh-drawer.md` and companions such as `storyboard-case-02.md` beside it. Other GDPs are still one file in this directory. The seed script still reads only `docs/gdp/GDP-NNNN-*.md` at the top level, so it will not pick up a folder until that script is updated.
- After editing a file, run `node scripts/gdp-seeds.mjs` (writes `src/modules/gdp/seeds.generated.ts`) and bump
  `seed_rev`. A newer `seed_rev` refreshes the D1 row only while nobody has edited it or changed its status in God.

```yaml
---
id: GDP-0002
title: ชื่อข้อเสนอ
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
