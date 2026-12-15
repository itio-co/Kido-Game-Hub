# Schema `nes-case/0.1` and where the GDP/GDD markdown lives

## Where the markdown is today (read only, nothing changed)
| What | Where |
|---|---|
| Case 02 event GDP **EVENT-0002** (278 KB prose + frontmatter, status accepted, seed_rev 29) and storyboard-case-02.md | GitHub `itio-co/nes-gdp-event` (private) `gdp/EVENT-0002-the-seventh-drawer/`; box copy `/workspace/case02/EVENT-0002-the-seventh-drawer.md` (the local clone /workspace/nes-gdp-event-new only has EVENT-0001 on its checked-out branch) |
| Minigame GDPs GAME-0001 (connecting-star), 0004 (lantern-shadow), 0005 (stirfry-grandma), 0009 (knot-untangle) (+5 more) | GitHub `itio-co/nes-gdp-game` (public); committed seeds `games/never-ending-story/src/modules/gdp/seeds.generated.ts` (9 GAME rows) |
| Feature GDPs (FEATURE-NNNN) | `itio-co/nes-gdp-feature` (private) |
| Runtime copy | D1 `gdp_proposals` (body = markdown), God API `/api/god/gdp`; `scripts/gdp-sync.sh` → `gdp-seeds.mjs` (private kinds only as gitignored SQL) |
| Module GDD | `src/modules/event-02/GDD.md` (23 lines), `event-core/GDD.md` |
| Older Case 02 GDD | `games/never-ending-story/docs/design/never-ending-story-game-case-02-drawer-7-th.md` (54 KB) |
| Story Pack draft | `docs/design/story-pack-format-th.md`, `story-packs/case-01/case.json` |
| Kido brain | `never-ending-story/202612/20261205144400_nes-090-case02-drawer7-gdd` (points at the GDP PR) |

## Case schema (see case02.yaml for a full instance)
```yaml
schema: nes-case/0.1
case:      {id, event, title{th,en}, gdp, flag, visibility, coordinates, saveKey, assets, houseMapFloors}
characters: [{id, name{th,en}}]
questions: [{id, prompt, answer, playerDeduces, revealedBy|solvedBy[step], reveals}]   # what the detective must work out
round:     {rolls{page,zodiac,hour}, rng, digit, code[], star}                          # per-play randomisation
flags:     [{id, set: step, shows}]                                                     # run state
clues:     [{id, title, foundAt: step}]                                                 # E25..E33
items:     [{slug|id, kind, givenAt, collection?}]
minigames: [{id, gdp, module, dependsOn, playedAtStep,
             inputs{difficulty{from,map}, theme{value}}, outputs{won:boolean},
             reads[], produces[], onResult}]
rooms:     [{id, title, floor, image, map{x,y}, locked?, hotspots:[{id, kind: door|object|clue, x, y, to?, label, action?}]}]
steps:     [{id, title, room, kind: dialogue|comic|inspect|input|minigame|walk|card|end,
             image, hud, lines:[{who,text{th,en}}], action{label}, pages?[], gives[], sets[], requires[],
             minigame?, onFailBack?, input?, overlay?}]                                 # = graph nodes
edges:     [{from, to, when}]                                                           # conditions/flags
deduction: {kind, unlockWhen[flags], digits[{n, from: clue, formula}], socket, onWrong, onSolve}
twist:     null | {setup: step, reveal: step, redHerring, resolution}                  # none in current Case 02
```
Conventions: ids are slugs (compiler assigns UUIDs); every cross-reference must resolve; text is always {th,en}; hotspot x/y are % of the image; expressions (`round.zodiac`, `codeMatches`) come from a small fixed whitelist, not free code.

## Minigame GDP schema (`minigame.yaml` beside the GDP md; example: lantern-shadow)
```yaml
schema: nes-minigame/0.1
id: lantern-shadow     # = module id
gdp: GAME-0004
module: lantern-shadow@^0.1.6
lab: true              # God-only Lab module until promoted
inputs:    {difficulty: [easy, normal, hard], theme: string, seed?: number, level?: number}
outputs:   {won: boolean, stars?: 0-3, time?: seconds}
controls:  [{gesture: rotate-disc, target: stencil}]
rules:     {win: "shadow matches theme shape", hints: [{level: 1, text}, {level: 2, highlight}], fail: none}
themes:    [{id: "case02-<zodiac>", shape: ...}]     # theme-agnostic core + per-event theme
rewards:   {firstClear: unlock-in-minigame-menu}
tuning:    {easy: {...}, normal: {...}, hard: {...}}  # what the editor exposes
```
Case YAML refers to it only through `minigames[].module` + inputs/outputs, so the editor can check the wiring without knowing the game's inside.

Note: Case 01 and the other cases are not converted here (Case 01 is already JSON data in `case-flow.json`).

Implementation: `src/modules/case-flow/` (reader `yaml.ts`, `validate.ts`, `docs.ts`). The reader supports a YAML subset (block mappings/sequences, quoted and plain scalars, `[]`, `{}`); unsupported YAML is an error. CLI: `node --experimental-strip-types scripts/case-flow.mjs validate|docs <case.yaml>`.
