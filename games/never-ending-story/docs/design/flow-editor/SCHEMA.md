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
characters: [{id, ref: character/<id>}]                                                  # name and look live in the world library
questions: [{id, prompt, answer, playerDeduces, revealedBy|solvedBy[step], reveals}]   # what the detective must work out
round:     {rolls{page,zodiac,hour}, rng, digit, code[], star}                          # per-play randomisation
flags:     [{id, set: step, shows}]                                                     # run state
clues:     [{id, title, foundAt: step}]                                                 # E25..E33
items:     [{slug|id, prop?: prop/<id>, kind, givenAt, collection?}]
minigames: [{id, gdp, module, dependsOn, playedAtStep,
             inputs{difficulty{from,map}, theme{value}}, outputs{won:boolean},
             reads[], produces[], onResult}]
rooms:     [{id, place: place/<house>/<room>, locked?}]                                # where; no picture, no hotspots
scenes:    [{id, kind: explore, room, view: <view id>, hotspots?}]                    # one free-roam screen per room (doors, objects)
chapters:  [{id, title{th,en}, steps[]}]                                              # groups on the editor canvas; every step in exactly one, in steps[] order
steps:     [{id, title, room, kind: dialogue|comic|inspect|input|minigame|walk|card|end,
             image, hud, lines:[{who,text{th,en}}], action{label}, pages?[], gives[], sets[], requires[],
             minigame?, onFailBack?, input?, overlay?, shot?, hotspots?}]               # = graph nodes; pages[] may carry hotspots too
edges:     [{from, to, when}]                                                           # conditions/flags
deduction: {kind, unlockWhen[flags], digits[{n, from: clue, formula}], socket, onWrong, onSolve}
twist:     null | {setup: step, reveal: step, redHerring, resolution}                  # none in current Case 02
```
Conventions: ids are slugs (compiler assigns UUIDs); every cross-reference must resolve; text is always {th,en}; hotspot x/y are % of the image; hotspots = [{id, kind: door|object|clue, x, y, to?, label, action?}] belong to the frame that shows them (a scene, a step or a page), never to a room or a camera view, and ids are unique per frame; expressions (`round.zodiac`, `codeMatches`) come from a small fixed whitelist, not free code.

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

Implementation: `src/modules/case-flow/` (reader `yaml.ts`, `validate.ts`, `docs.ts`). `yaml.ts` is a thin loader on the standard `yaml` package (full YAML 1.2; duplicate keys are an error). It is kept as one small function so a script-wrapped variant could be added later as a separate unwrap step. CLI: `node --experimental-strip-types scripts/case-flow.mjs validate|docs <case.yaml>`.

## YAML-LD (linked data)

Case files are valid YAML-LD: JSON-LD written in YAML (W3C JSON-LD 1.1; the YAML-LD draft of the W3C JSON-LD CG). The goal is cross-case linking, for example one shared character (grandma) that several cases point at, and links from a case to its minigames and clues.

- One top-level `"@context"` per file, right before `schema:`. A case file lists the shared world context first and adds its own terms: `"@context": [../world/context.yaml, { room: …}]`. The `schema` version (`nes-case/0.1`) stays as it is. No `@`-keys are written in the body.
- Keys that start with `@` must be quoted in YAML (`"@context"`, `"@vocab"`, `"@base"`, `"@id"`, `"@type"`), because a plain `@` starts a reserved YAML indicator.
- The context maps the existing keys: `"@vocab"` = `https://games.itio.space/never/vocab#` (every plain key becomes a vocabulary term), `"@base"` = `https://games.itio.space/never/id/` (bare ids become absolute ids, so the same id in two cases is the same node), `id: "@id"` (the node's identity), `kind: "@type"` (the node's type), and reference fields as `{ "@type": "@id" }` so their values become links: `room`, `toRoom`, `to`, `from`, `who`, `revealedBy`, `reveals`, `solvedBy`, `foundAt`, `playedAtStep`, `onFailBack`, `minigame`, `goto`, `set`, `sets`.
- `type` is **not** mapped to `@type`: in this data it means a widget or value type (`input.type: dial`, `outputs.won.type: boolean`).
- Known limits: reference lists such as `gives`, `requires` and `produces` hold prefixed tokens (`clue:E30`, `item:case02-star-disc`) and are left as plain strings; `from` in `deduction.digits` is such a token too. `set`/`sets` name flags or a step, and a flag `set` may be `step/page`. Ids are unique per case today; sharing ids across cases needs an id convention later.
- The validator checks that `"@context"` exists and is a mapping, a context file reference or a list of those; a self-contained context must have `"@vocab"` and declare `id` as `"@id"`. Tests resolve the reference and compare it with the shared context. Later compilation ignores the context.
- Minigame stubs (`nes-minigame/0.1`) carry the same `"@context"` without the reference mappings.

## World library (`nes-world/0.1`)

Case files do not redefine people, houses, rooms or objects. They point at one shared **world library** (module `world`, folder `src/modules/world/`) so a picture can be recognised as "the same room, another state" or "the same house", and every entity keeps what is needed to **generate it again the same way**.

### Layout (module `world` 0.1.0)

```
src/modules/world/
  context.yaml                 shared YAML-LD context (@vocab, @base, id, kind, link terms)
  styles/lowpoly-storybook.yaml   shared art style (prompt + negative), prepended to every prompt
  characters/<id>.yaml         one file per character
  places/<house>.yaml          one file per house: rooms > variants > views, plans, story illustrations
  props/<id>.yaml              one file per object
```

Why a new module, not part of `case-flow`: characters, places and props are shared by every case, by the character registry, the asset showcase and later by the editor; `case-flow` (cases, flow, docs) depends on `world`, never the reverse. It follows the module rules (`module.json`, public entry `index.ts`, GDD, one boundary), starts at 0.1.0 and is not wired into gameplay. A folder `src/world/` outside `src/modules/` would not be checked by `check:modules` and would have no version.

### Ids (IRIs)

Global, lower-case, type-prefixed, slash-separated: `character/grandma-mali`, `place/grandma-house/study`, `place/grandma-house/study/library/frontal`, `prop/filing-cabinet/closed/front`. They are relative IRIs: under the shared `"@base"` they become `https://games.itio.space/never/id/character/grandma-mali`, so the same id in two files is the same node. A child id always starts with its parent id, so **same room = same room id** and **same house = same id prefix** can be read from the id alone.

### House, room, variant, view, asset

| level | id | meaning |
|---|---|---|
| house | `place/<house>` | one building; also holds `views` for its floor plans and `illustrations` (cutscenes, comics, endings that show it) |
| room | `place/<house>/<room>` | a physical room (floor, plan position, visual spec, base prompt) |
| **variant** | `…/<room>/<variant>` | a **state** of the same room: time of day, who is in it, what changed (`now`, `afternoon`, `empty`, `memory`). Same layout, different content or light. |
| **view** | `…/<variant>/<view>` | a **camera angle** on one variant (`wide`, `frontal`, `closeup`, `top-down`). Same state, different framing. |
| asset | no id | a file of a view: `file` (public/img/…, public/models/…, assets-src/…), `type` image / model / reference, `size`, `origin` (ai-image, tripo, meshy, blender, crop, composite) |

Rule of thumb: if the **content** changed it is a variant; if only the **camera** moved it is a view. Characters and props use the same shape: `variants` (young / elder, hands / no hands, z01…z12) with `views` (portrait, full-body, front, 3d) with assets. A file is listed **once**, at its home; elsewhere a view or variant lists `{ ref: <view id> }` (a link, no file). `depicts: [character/…, prop/…]` on a view says who and what is in the picture; `setting` places an illustration or portrait in a room, variant or view.

### What each entity stores

- `name` {th, en}, `aliases` (old ids such as the registry id `grandma` or the case speaker id `mek`), `properties` (free facts: age, dimensions in cm, colours), `notes`.
- `visual`: `summary` (what it looks like), `must` (things every picture must keep), `never` (things that must never appear).
- `generation` at any level (entity, room, variant, view, asset): `style` (a style id), `prompt`, `negative`, `promptSource` (`original` = the prompt that made the picture, `reconstructed` = written afterwards from the picture), `model`, `seed`, `source` (a file that keeps the original prompt). The full prompt of a picture is the style prompt followed by the prompts of every level from the entity down to the picture (`composeGeneration`); negatives are joined the same way. Variants and views therefore only say what **differs**.
- Image-to-3D and crops are derived: a `model` asset has `reference` (the input picture) and `source` (the `assets-src/<slug>` pack); a crop has `from` and `crop {x,y,w,h,unit}`.

### Case files link, they do not copy

```yaml
"@context": [../world/context.yaml, { room: { "@type": "@id" }, … }]   # shared terms first, case terms after
characters: [{ id: grandma, ref: character/grandma-mali }]              # id = speaker id used by lines
rooms:      [{ id: living, place: place/grandma-house/living }]
scenes:     [{ id: explore-living, kind: explore, room: living, view: place/grandma-house/living/empty/wide, hotspots: [...] }]
items:      [{ slug: case02-star-disc, prop: prop/star-disc, ... }]
```

A room that has `place` must not carry its own `title`, `floor`, `image` or `map`: they come from the library. Step art (`steps[].image`) stays a plain file name; the validator warns when the file is not catalogued in the library.

### Validator and commands

`validateWorld(files, { assetExists })` errors on: wrong schema or missing `@context`, malformed or duplicate ids, a child id outside its parent, a file name that does not match the id, unknown references (`depicts`, `setting`, `occupants`, `style`, `ref`, `from`), wrong kind of target, missing asset file on disk, a file listed twice, bad crop box, bad `promptSource`. It warns for each entity (character, room, prop, illustration) whose pictures have **no gen prompt** at any level (derived crops, models and references are exempt). `validateCase(doc, world)` resolves `place`, `view`, `prop` and character `ref` ids against the library (unknown id = error); a scene view must be a view of its room's place.

```
node --experimental-strip-types scripts/case-flow.mjs world [dir] [--missing]    check the library, print counts, list pictures with no prompt
node --experimental-strip-types scripts/case-flow.mjs validate src/modules/event-02/case02.yaml
```


### Canon, off-canon pictures and regeneration (owner decisions, 2026-12-15)

The owner's canon decisions are stored as data, not only as notes:

| decision | data |
|---|---|
| Grandma Mali has short loose hair, as in the original | `character/grandma-mali/elder` is canon; `elder-bun` and every picture with the bun have `canon: false` |
| The player is the Case 01 child, and that child is a girl | `character/player/case01` is canon (girl, bowl-cut hair, yellow shirt, blue pants); the Case 02 design (`case02`: shoulder-length hair, mustard top, purple skirt) is off-canon |
| The study is the Case 01 room (within one month); Case 02 only adds the camera toward the bookshelf on the right | one room `place/grandma-house/study`; variants `library*` renamed `shelf-wall*` (a camera angle, not another room) |
| Grandma's house from outside is the modern two-storey house of Case 01 | `exterior/case01` is canon; `exterior/case02` (Thai wooden stilt house) is off-canon |

Fields (on an entity, variant, view or asset; a picture also counts as off-canon or needing regeneration when a parent carries the flag):

- `canon: false`: the picture or design is not canon any more.
- `needsRegen: true`: the picture must be generated again to match canon.
- `note`: why (warning when an off-canon entry has none).
- `canonical: true`: an approved source image. Pictures from Case 01 are canonical where the owner's canon says so; off-canon pictures are never canonical.

`case-flow.mjs world --regen` lists every off-canon / needs-regen picture and every legacy composite (see Layers), with the reason and the canonical reference pictures to regenerate from.

### Reference images and coverage

Consistency comes from **reference images across camera angles and times of day**, not only from text.

- `references` on an entity (character, room, house, prop): the reference set, a list of `{ ref: <view or sprite id>, angle, time, canonical, note }`. `ref` must resolve to an existing view, illustration or sprite (error otherwise); a reference marked canonical must not be off-canon.
- `generation.references: [<view ids>]`: which reference pictures were, or should be, fed to the image model for this picture. The validator warns when a needs-regen or off-canon picture has no canonical reference to regenerate from.
- Room views are grouped by camera: a room declares `cameras: [{ id, name, facing }]` and each view names its `cameraId`, so the same angle at different times lines up. A room lists the times it is seen in `times` (day, afternoon, evening, night).

### Floor-plan camera on every room view

Every room view records where the camera stands on the floor plan, so the editor can later draw cameras on the plan:

```yaml
cameraId: east-wide
floorPlan: { floor: 2, x: 66, y: 60, facing: 90, source: "derived from plan + pictures" }
```

- `x`, `y`: percent of the plan image, the same coordinate space as the room `plan` and the house-map spots (x to the right, y down).
- `facing`: degrees clockwise from the top of the plan image: 0 = up, 90 = right, 180 = down, 270 = left.
- `floor`: must equal the room's floor.
- `source`: how the position was derived (and how sure it is).
- **Publish (kido `nes-publish-asset-cdn`):** the player map images (`planImages`, `public/img/house-map*.jpg`) stay public. An editor-only floor-plan image (a more detailed plan with camera positions, used only by the editor) is God-only: mark its asset `published: false`, so the publish step keeps it out of `dist` and uploads it to the private R2 bucket. The validator enforces this for floor-plan views (`/plan-...`) whose file is under `public/` and not in `planImages`. None exists yet. See `docs/publish-assets.md`.

Validator: missing `floorPlan` or `cameraId` on a room view is a **warning** for now; out-of-range x/y/facing, a floor mismatch, or a `cameraId` not declared in the room's `cameras` is an error.

### Layers: plates, sprites and shots

Scenes and characters are separate images:

- **Room variants and views are environment-only background plates** (no people). A variant's state is time of day / lighting and prop states. `occupants` is no longer allowed on a room variant state (error); who is in the room is said by the shot.
- **Characters are transparent cut-out sprites**, stored in `sprites` on the character and keyed by `pose`, `expression`, `angle` (front, side, back, three-quarter) and `lighting` (at least day, night). `spriteAxes { poses, expressions, angles, lighting }` on the character says which combinations are wanted. No sprite files exist yet.
- **`shot` (composition)** is a new entity type, kept in `shots/<case>.yaml` under a `shotset` (`shot/case-02`, shots `shot/case-02/<name>`). A shot references one room view (the plate) and lists character placements and optional prop overlays:

```yaml
- id: shot/case-02/grandma-ask
  kind: shot
  view: place/grandma-house/kitchen/evening/cook-closeup-2   # plate
  legacyImage: public/img/case02/s06-kitchen-grandma.webp    # the baked picture it replaces
  characters:
    - character: character/grandma-mali
      sprite: null           # sprite id once sprites exist
      x: 50                  # anchor, percent of plate width
      y: 90                  # anchor, percent of plate height
      scale: 1
      z: 1                   # z-order relative to plate and props
```

- Case steps and pages may carry `shot: <shot id>` next to `image`. `image` stays for now: **the gameplay runtime is not changed**; compositing plates and sprites at runtime comes with the Case 02 rebuild.
- Existing baked pictures that include people are marked `composite: legacy` and `needsSplit: true` (split into plate + sprites); they appear in `world --regen`.

Validator: a shot's `view` must resolve to a view; placements need a known character, x/y in 0..100 and a positive scale; sprite ids, prop overlays and `legacyImage` must be catalogued; sprite `angle`/`lighting` must be known values.

### Coverage report

`case-flow.mjs world --coverage` prints, per entity, which combinations exist as canonical pictures and which are missing:

- room: camera × time of day
- character: pose × expression × angle × lighting (sprites)
- prop: angle

Legend: `C` canonical, `p` present but not marked canonical, `L` canonical but legacy composite (people baked in), `X` off-canon / needs regen, `.` missing.

```
node --experimental-strip-types scripts/case-flow.mjs world [dir] [--missing] [--regen] [--coverage]
```
