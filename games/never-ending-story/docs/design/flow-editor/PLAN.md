# nes-flow-editor — plan (Case 02 only for now)

Kido story: `nes-flow-editor`. Schema: [SCHEMA.md](SCHEMA.md). Sample: `src/modules/event-02/case02.yaml`.

**Decisions (owner, 2026-12-15):** the editor is hosted at **games.itio.space/never/editor on the existing `nes-game` Worker**, behind the existing GOD login. Scope is **Case 02 only** for now. The owner asked for a PR of slice 1 first, to review there.

## What is data vs code today (event-02@0.2.1, event-core@1.10.1)
- **Case 01 is already data**: `public/data/case-flow.json` + `screens.json` (scenes, spots, dialogues, questions, goals, evidence), played by the generic `event-core/FlowView.svelte`. Still code: the `ScreenId`/`FlowAction` unions and what each action does.
- **Case 02 is almost all code**: the 30-step line (`STEPS` in `event-02/code.ts`), each step's picture/speaker/line count (the `beat` switch in `Case02View.svelte`), side effects (`advance()`: grant disc, recipe book, star, tracker flags), rooms/doors/photo spot (`ROOMS`, `STUDY_PHOTO`, `ROOM_OF`), the dial/socket rule, minigame wiring and fail-back. Only **text** (141 keys, th+en) and items/kinds/collections (`*.json`) are data.
- The "Story Pack" format (`docs/design/story-pack-format-th.md`, `case.json`) is a draft; nothing loads it.
- Stays code (mechanisms): minigame engines, round RNG, item/bag, save sync, ImageScene rendering.

## Data model the editor reads/writes
`nes-case/0.1` YAML (see SCHEMA.md): case, questions, round, flags, clues, items, minigames (inputs/outputs), rooms (+hotspots), steps (nodes), edges (conditions), deduction, twist. One file per case; ids are slugs; text is {th,en}; coordinates are % of the room image.

## Relation to the runtime Story Pack
**YAML is the authoring source; it compiles to the runtime pack. Not the same file.** A later `case-flow` step validates the YAML and emits `public/data/cases/<id>.json` (uuid ids, locale split); the game loads only the compiled JSON. Human docs are **generated**: `scripts/case-flow.mjs docs` writes tables, a mermaid flow, the line-length report and the clue map into a markdown doc between `<!-- generated:case.yaml -->` markers; prose decisions (มติ) stay hand-written. Same idea for minigame GDPs (`nes-minigame/0.1` stubs in `src/modules/case-flow/minigames/`).

## Move from code to data first
1. Case 02 steps/beats/rooms/hotspots/effects/edges → `case02.yaml` (done in slice 1, derived from code; a test checks steps, rooms, doors and images against `code.ts`).
2. A generic **case-runner** in `event-core` that plays the compiled pack. `Case02View` stays the fallback behind the flag until the runner reproduces it.
3. Effects/conditions as a small declarative vocabulary (`gives`, `sets`, `requires`, `when`).

## Where it lives, auth
**Decided:** `games/never-ending-story/editor.html` (like the existing `god.html`), served by the same Worker at `/never/editor`, API under `/api/flow/*`. Own bundle, desktop-only UI, never loaded by players. Same origin, so it reuses the existing God session (`worker/kidoAuth.ts`, policy action `flow:edit` + flag `feature:flow-editor`, off for players). **kido-auth is not modified.**
Module layout per module-driven-development: `case-flow` (schema, validator, docs generator; 0.1.0) and later `flow-editor` (UI, server routes). Trunk-based: merge early behind the flag.

## Save → PR
Editor posts the YAML to `POST /api/flow/save` (policy-checked, re-validated server side, size-capped, audit entry without tokens). The Worker creates branch + commit + PR via the GitHub API. **Open question:** which GitHub write credential the Worker uses (refer to it by name only; decide before slice 5). The PR contains `case.yaml` + regenerated md + compiled JSON; CI runs the validator.

## Live preview
Editor opens the real game in an iframe: `/never/#/case-02?flowDraft=<id>&from=<nodeId>`. A God-only draft is stored in KV (TTL); the case-runner loads the draft pack instead of the committed one and starts at the node with a seeded round.

## MVP slices (sequence)
1. **GDP md → yaml (Case 02 only)** — this PR: schema, validator, `case02.yaml`, minigame io stubs for its 4 games, md generator. No gameplay change.
2. **Compile + case-runner** behind a flag; parity test with `Case02View`.
3. **Read-only editor** at `/never/editor`, God-only: graph, rooms, hotspots.
4. **Edit**: inline dialogue with length warnings, drag hotspots, add/move nodes and edges, live validation.
5. **Save → PR**.
6. **Live preview from any node.**
7. Rebuild Case 02 in the editor (investigation freedom, deduction board, twist, shorter dialogue) — a separate design discussion.
Out of MVP: Case 01 conversion, other GDPs, image generation, multi-user editing.
