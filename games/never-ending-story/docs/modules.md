# Modules (modular monolith)

The game ships as one bundle but the code is split into modules under `src/modules/<id>/`.

| id | kind | owns |
|---|---|---|
| `core` | core | app shell, hub room, save, i18n, cloudSync, prologue, `worker/`. Its version **is the app version** in `package.json`. |
| `theme` | shell | swappable design tokens (default `console`); event packs may declare a theme; the player's room picker is saved on the player |
| `dock` | shell | side-panel layout framework (expand vs collapse, player presets, YAML); independent of event-core and minigame-core |
| `ui-controls` | shell | shared UI controls shown in Storybook (`npm run storybook`, `npm run build-storybook`; local only, never deployed): `SettingsPage`, the standard master-detail settings control (Android style: category list then a detail page with a back arrow on narrow screens; persistent left rail + detail on wide screens; nested sub-pages; keyboard + screen-reader support; reduced motion; theme tokens, `snav-` classes). First consumer: the player Settings sheet behind `feature:settings-menu` (God only for now) |
| `minigame-core` | minigame-core | shared minigame framework: per-level how-to cards (rule tags, new-rule diff, seen rules on the player save, HowToCard and a ? reopen button), first-clear hook (`recordClear`), `publishResult` / `onMinigameResult` completion bus, lifecycle, play mode, ruleset key, share paths, run token, ruleset HUD shells, win dialog, LabDialog (centered lab how-to and win overlay), host, a reusable side-view combination `LockWheel`, a reusable StartCountdown (3-2-1 then a go word), and a generic compatibility profile (`orientation`, `orientationLock`, `devices`, `minViewport`, `input`) that each game declares and the host enforces. 1.13.4: the hint lightbulb sits in the shared status bar's left cluster (next to Back when Back is shown) and shifts right inside the bar if it would cover another button |
| `crossword`, `jigsaw` (1.3.1: one-shot scatter around the board, no re-layout on snap, overlap at most 30% when crowded), `slide` | minigame | puzzle rules + board state; depend on `minigame-core` |
| `rhythm` | engine | rhythm mechanism (optional story `mash` beat: single input and timed ingredient ring); depends on `minigame-core` |
| `piano` | minigame | Piano: landscape keyboard that shows as many octaves as the screen width allows, falling-note songs, free play, Musical Typing physical keyboard (home-row whites, V/N octave shift, auto-picked song octave); depends on `minigame-core` |
| `typing` | minigame | Typing: type-along prompts with per-character errors, WPM/accuracy/combo/stars, physical and soft keyboards, plus the Typist lessons sub-game reading `.typ` lesson files through a source adapter; depends on `minigame-core` |
| `books` | minigame | Library (2.0.0, was `bookmark`): opened from the room bookshelf; add books by searching Google Books through the Worker (kid filter, 24 h cache, rate limits; key from `GOOGLE_BOOKS_API_KEY` or the Secrets Store binding `GOOGLE_BOOKS_API_KEY_STORE`) or by hand; want/reading/finished with progress; player-made shelves; D1 tables from `012_books.sql` with an append-only event log; offline op queue; migrates the old Book Mark list once and keeps it; LINE merge keeps both libraries; depends on `minigame-core` |
| `stirfry` | pack | Stir-fry with Grandma; depends on `rhythm` and `minigame-core` |
| `kido-ui-bridge` | feature | NES bridge for `@itio/kido-ui` (0.1.0): registers 4 NES domain components (`nes-case-header`, `nes-stat-strip`, `nes-evidence-card`, `nes-action-bar`) extending `KidoComponentRegistry`, preconfigured `createNesKidoEngine` (`cssVarsStyleAdapter` + `nesTheme`), `NesKidoRenderer` styled with NES theme tokens, and the real Player Case Dossier screen backed by `.ui.yaml` + `.schema.yaml` behind `feature:kido-ui-screens` |
| `policy` | feature | client `can(role, action, actions?)` over the shared policy actions of `lib/policies.ts` (`admin:access`, `inspect:use`, `wishes:*`, `lab:view`, `feature:<name>` flags including `feature:leaderboard-v2`); built-in grants live in `BUILTIN_ACTIONS` (code, no D1 change); respects the acting role; the Worker still authorises from D1 policies |
| `connecting-star` | feature (lab) | GOD-only lab game from GDP-0002: lie on the porch chair and draw a constellation (7 things, 12 zodiac) in one stroke, each line once, every figure an Euler path; order-free answer edges, snap radius / decoys / extra-line rule per difficulty, undo + start over, 3 hint steps that cost stars, auto-check (no Check button), Replay restarts the level; theme-agnostic (`themes.json`, `constellations.json`), emits `StarResult` + `publishResult`; constellation stickers are awarded by `item` (`rewards.ts`); `tags.isLab` |
| `lantern-shadow` | feature (lab) | GOD-only lab game from GDP-0005: light a lantern and turn 2–4 stencil plates with side-view combination-lock wheels (`LockWheel`) until the light spots on the wall read as a digit or picture; angle snap by difficulty, 180° upside-down decoy on hard, hints (blink / lock / ghost) cost stars, shadow sticker; theme-agnostic (`themes.json`, `ShadowResult`) for a later event; first-clear via minigame-core; 0.1.6 adds 12 zodiac figures and Case 02 themes |
| `rules` | feature | generic rule engine: a rule set is an ordered list of `{ when, then }` plus `otherwise` over named metrics (structured JSON conditions, no expression strings); registry with per-scope and fallback overrides, server validation + `god_meta` storage + audit, public `GET /api/rules`, client cache, generic God editor (Rules page); knows no domain |
| `star-rules` | feature | star conditions for any minigame on top of `rules`: `registerStarRule(gameId, { metrics, defaults })` in the game's `ruleSets.ts`, `computeStars(gameId, result, { level, difficulty })`; 3/2/1 stars (never 0) from per-metric limits plus optional yes/no conditions; shared hint rule; God Star rules page lists every registered game; `minigame:configure` + `feature:rules-admin` |; also registers each game as a `stars:<gameId>` setting so the generic settings form edits it
| `settings` | feature | central settings for any game or module: `registerSettings({ ns, id, fields, defaults, scopes?, validate?, preview? })` in the module's own `settings.ts` (number, enum, boolean, text, and `rules` fields edited as a metric x tier grid or the full rule editor); reads via the handle never throw and fall back to code defaults; `god_meta` `settings:<ns>:<id>[@scope]` (rules fields keep `rules:` keys) + audit, public `GET /api/settings`, client cache; God edits from the game's admin page and a thin `#/settings` index (the play screen has no per-game gear); generic form (Star rules uses it when the flag is on); `settings:configure` + `feature:settings-admin` |
| `river-crossing` | feature (lab) | GOD-only lab game from GDP-0003 seed_rev 7 (boat only): load a boat that carries a fixed count per trip and cross until everything is on the far bank; stars follow GDP-0003 rev 7 (≤3 rounds = 3 stars, 4 = 2, ≥5 = 1), hints do not cap stars, never a fail; unlimited loading-order hint; later levels add a weight cap on top of the item count; level `mode: 'boat'` (bridge is a later mode); theme-agnostic (`themes.json`, `levels.json`, `CrossingResult`); first-clear via minigame-core |
| `knot-untangle` | feature (lab) | GOD-only lab game from GDP-0016 seed_rev 3: drag the points on a rope until no rope piece crosses another, then the free end hooks onto its target; own 2D Verlet rope physics in SVG (sags when slack, pulls only at full length); difficulty by point count (6/9/13) with pins, highlight and hints; crossing counter, no fail, no timer, no stars, rearrange is not a loss; levels scrambled from a planar layout; theme-agnostic (`themes.json`, `levels.json`, `KnotResult`); first-clear via minigame-core |
| `color-paths` | feature (lab) | GOD-only lab game from GDP-0011: drag a path on a grid from each coloured shape to its twin; paths never cross or overlap (pushing into another path cuts it back; a tap on a start clears that colour); every pair joined is a clear; 100 levels on a difficulty ladder from 4x4 with 3 colours to 9x9 with 5 (generated by `scripts/color-paths-levels.ts`), each proven 3-star achievable by the tests; stars from hints (shared minigame rule) with a cover-every-cell bonus for the 3rd star on hard levels (God-tunable star rule `color-paths` in `ruleSets.ts`); every pair has its own shape besides its colour; hint re-solves around the joined paths; sequential levels (0.3.0): level N+1 stays locked until level N is cleared, cleared levels stay replayable, best stars per level in nesg.minigame-best.v1 `color-paths:practice:<n>`; theme-agnostic (`themes.json`, `levels.json`, `PathsResult`); first-clear via minigame-core |
| `squirrel-go-nuts` | feature (lab) | GOD-only lab game from GDP-0004: plan a route for a squirrel on a small grid (four directions, one cell is one step, a step budget per level), press Run, and it walks the plan collecting nuts; cleared when every nut is in (hard levels also end back in the nest), bonus nuts are optional and cost steps; no fail, no timer; six levels from 5x5 to 7x7, each checked solvable by the tests; stars from hints (shared minigame rule; God-tunable star rule `squirrel-go-nuts` in `ruleSets.ts`); hint ghosts the next few steps of a shortest finish; theme-agnostic (`themes.json`, `levels.json`, `NutsResult`); first-clear via minigame-core; sequential levels (0.2.0): level N+1 stays locked until level N is cleared, cleared levels stay replayable, best stars per level in nesg.minigame-best.v1 `squirrel-go-nuts:practice:<n>` |
| `star-spin` | feature | Lab game (GAME-0013, `tags.isLab`): unified lucky wheel for server-authoritative Prize spins (atomic D1 quota/stock/star-wallet ledger) and Party/Custom picker wheels (remove-on-win, offline+D1 save, share link & QR), plus God Wheel Editor |
| `sudoku` | feature (lab) | GOD-only lab game from GAME-0011 (Sudoku Original): classic 9x9 with one answer; rules as variant data (size, symbols, units, regions); seeded generator + solution-counting solver; logical grader (singles, then locked candidates / pairs, then triples / X-wing / Swordfish / XY-wing) sets easy / normal / hard and explains hints (Accept fills and counts, Cancel is free); play profiles on `profile` (sudoku-easy / normal / hard), stars and a visible score on `rules` (sudoku:stars, sudoku:score); pencil, undo, highlights, mistakes and loss by profile, timer, saved run; emits sudoku.run_finished / sudoku.first_clear. |
| `stirfry-grandma` | feature (lab) | GOD-only lab game from GDP-0006 seed_rev 7: short how-to intro (Grandma's invite is an optional theme field), StartCountdown (3-2-1-go) before play, run state reset on exit, fixed-seed story chart per difficulty on rhythm story mode, wok-rim tap, recipe-card reveal with engine stars; single input with a 3 s ingredient mash ring (exponential score, WebAudio sounds); pass bar 2 stars in the lab theme with a score summary popup (below the bar = no win, retry; 0.4.2), no hints, best stars per difficulty; theme-agnostic (`themes.json`), emits `StageResult`; first-clear via minigame-core; `tags.isLab`; stars through the rule set `stars:stirfry-grandma` (`ruleSets.ts`, `rules` module, default = the pack rule) |
| `challenge` | feature | puzzle challenge mode and leaderboards (1.3.7: redesigned board behind `feature:leaderboard-v2`, one board per game combining scores across ruleset versions; old UI is the fallback). Stays its own feature and depends on `minigame-core` (see below) |
| `share` | feature | session share links (`/never/s/<code>`), OG preview, same-Challenge replay, referral tree, session Top 10 board |
| `invite` | feature | Personal invite link; waiting-list flag `feature:referral-waiting-list` (default ON) lets only `beta_player` or God roles play. Invite or challenge origin grants `beta_player`; other visitors must log in (LINE) and wait for approval. Heal of existing registered players is migration `025_beta_player.sql`. God grant/revoke in user-admin. |
| `event-core` | event-core | shared event framework: cutscenes, stage map, case notebook, event HUD, D1 progress document; the in-scene back (zoom out / previous room) is an event control at the bottom right of the scene (`event-core` 1.9.1), not the shared status bar; the practice list has no God ตั้งค่าเกม button (settings live on that game's admin page); 1.9.2 shows the practice «ใหม่» badge only on an open card the player has never played; 1.10.2 clears the in-game back stack when the player leaves during a cutscene or ending, so Back from the event list returns to the player room (Wish #17) |
| `event-01` | event | Event 01 content (`case-01`) on top of `event-core` |
| `event-02` | event | Case 02 «ลิ้นชักหมายเลข 7» (`case-02`, EVENT-0002): one linear run behind `feature:case-02` (God only), random 3-digit code + zodiac star per play, four minigames, Collect Zodiac Stars x/12; 0.2.0: locales th/en, event card + difficulty, full scene art and Z01-Z12, zodiac lantern shapes, disc and stars in the bag, recipe book in the library, telescope via house map |
| `case-flow` | feature | case design as structured data (`nes-case/0.1` YAML): YAML reader, validator, markdown generator between `<!-- generated:case.yaml -->` markers; authoring source for the flow editor (kido `nes-flow-editor`); not wired into gameplay. Plan: `docs/design/flow-editor/PLAN.md` |
| `profile` | feature | โปรไฟล์การเล่นกลาง: ชุดค่าตั้งที่มีชื่อ (number, enum, boolean แบบ `settings`) เกมลงทะเบียน schema และโปรไฟล์ตั้งต้นใน `profiles.ts` ของตัวเอง; เงื่อนไขเป็นชุด key/value เช่น `{ difficulty: 'easy', level: 3 }`; `select(ctx)` เลือกโปรไฟล์แรกที่ไม่ถูกซ่อนซึ่งเงื่อนไขตรง; God แก้ เพิ่ม คัดลอก ซ่อน/กู้คืน และย้อนกลับจากประวัติได้ที่ `#/profiles` พร้อมคำเตือนเมื่อเงื่อนไขซ้ำ หน้าแสดงสถานะว่างเมื่อยังไม่มีเกมลงทะเบียน; ตาราง D1 `profiles` + `profile_audit` (migration `029_profiles.sql` ต้อง apply ตอน release); `GET /api/profiles` สาธารณะ + แคชออฟไลน์; `profile:configure` + `feature:profile-admin`; ยังไม่มีเกมต่อเข้ามา |
| `flow-editor` | admin | read-only flow editor at `/never/editor` (God only, `feature:flow-editor`): tabs Flow / World / Map / Coverage, frames grouped by chapter, every arrow labelled, per-scene hotspots, inspector; YAML compiled at build time into the Worker bundle and served only to God by `GET /api/god/editor-data`; the client bundle has no case data (checked on every build). GDD: `src/modules/flow-editor/GDD.md` |
| `world` | feature | shared world library as YAML-LD (`nes-world/0.1`): characters, places (house > room > variant > view), props and a shared style, each with properties, visual spec, gen prompts and asset list; ids are IRIs; validator resolves cross-file ids and checks asset files; case files link to it; not wired into gameplay. GDD: `src/modules/world/GDD.md` |
| `item` | feature | item identities (UUID, kind, title, slug, icon, description) plus the icon and detail views, and a minigame reward registry (`rewards.ts` convention, `awardFromResult`, `RewardCard`) |
| `gamification` | feature | achievements, badges and the (dormant) coin ledger: tiered rules on metrics (streak first), first clear per game; 1.3.0 adds the Achievement page (`feature:achievements-page`) with an icon set (`icons.ts`, `registerAchievementIcon`) and stops paying streak coins; 1.3.1 removes the 7/14/30/60/90 milestone rows from the streak sheet unconditionally (they live only on the Achievement page; the sheet's Achievement link still follows the flag); 1.3.2 removes the Achievement bar/link from the streak sheet entirely; 1.4.0 adds the collections kind (Collect Zodiac Stars) |
| `item-box` | feature | reusable inventory grid of item icon slots; tap an icon to open the detail view; 1.3.0 `albumKind` (flag `feature:sticker-album`) folds stickers into one album slot grouped by item `collection` |
| `list-view` | shell | shared collection list: titled groups with a count and a user-chosen grid/list view remembered per list on the device (`ListView`, `groupBy`); first consumer is the sticker album |
| `god` | admin | admin page `/never/god` and `/never/api/god`; 2.25.0 a wish from a God role is stored as `accepted` (`nes-god-wish-auto-approve`, Wish #20) |
| `gdp` | admin | Game Design Proposals (GDP-0001 …): design proposals and decisions, separate from module GDDs. Status, type tags, related modules (detail only), GDDs it changes, source wish ids, discussion from the GDP's GitHub pull request (read-only, cached), legacy D1 comments. D1 `gdp_*` tables (migrations `017_gdp.sql`, `019_gdp_type.sql`) seeded from `src/modules/gdp/seeds.generated.ts` (generated from [itio-co/nes-gdp](https://github.com/itio-co/nes-gdp) by `scripts/gdp-sync.sh`); God page `#/gdp`; RBAC `gdp:read` / `gdp:comment` / `gdp:write` |
| `rooms` | feature | shared real-time live rooms (Cloudflare Durable Objects + WebSocket Hibernation, 6-char codes, reconnect, server scoring) |
| `quiz-dash` | feature | lab game (GAME-0012): timed fast quiz (Solo, Async Share, Live Rooms, Pass & Play, 16-field profile, rules, God D1 deck editor) |
| `god-mode` | feature | in-game GOD float: Settings toggle, bubble, Admin/Inspect, redacted page JSON |
| `character` | character | people already in the story: names, portraits, generation prompts |
| `cutscene` | cutscene | Cut Scene: prologue, case-01 opening/ending, and room art; people in a frame are character ids |

## Manifest

Each module has `src/modules/<id>/module.json`:

```json
{
  "id": "challenge",
  "name": "Challenge mode",
  "kind": "feature",             // core | feature | minigame | event (other kinds are shown as their own group)
  "version": "1.0.0",            // semver; core uses "app" = package.json version
  "description": "…",
  "entry": "src/modules/challenge/index.ts",
  "publicEntries": ["src/modules/challenge/index.ts", "src/modules/challenge/proto.ts"],
  "dependsOn": { "core": ">=0.6.0", "crossword": "^1.0.0" }
}
```

Optional `"tags"`: a flat map of boolean or string flags, default `{}`, e.g. `"tags": { "isLab": true, "engine": "yailang" }`. `npm run check:modules` rejects other value types. The registry (`modules.json`) carries `tags` for every module; the player bundle gets only `{ id: tags }` for modules that have tags (`virtual:nes-module-tags`). Tags are not stored in D1.

Optional event fields (kind `event` only, `nes-god-event-detail`): `"status"` is `public` (open to players) or `god-only`, and `"flags"` lists the feature flags that gate the event (`[]` when none). Every event module must declare both; `npm run check:modules` rejects other values, unknown flags, or these fields on a non-event module. The registry carries them, and the God Event Detail page (`#/events/<eventId>`) shows them.

`tags.isLab: true` marks a GOD-only lab game: players never see it (`moduleVisible` / `visibleModules` in `src/lib/moduleTags.ts`); GOD (`god_pet:use`) opens it from the GOD float «Lab» menu with a LAB badge. The view lives in `src/modules/<id>/lab.ts`, loaded lazily by `loadLab()` (`src/lib/labGames.ts`) only after the GOD check; `lab-*` chunks and `.wasm` files are left out of the service-worker precache. Never test lab-ness by module id.

Supported ranges: exact `1.2.3`, `^1.2.3`, `~1.2.3`, `>=1.2.3`, `*` (space-separated = AND).

## Rules

- Code outside a module imports it **only through a file listed in `publicEntries`** (usually `index.ts`). No deep imports such as `modules/slide/puzzle`.
- Modules may import core (`src/lib/*`) freely.
- `npm run check:modules` checks boundaries and that every `dependsOn` range is satisfied. `npm run build` runs the same boundary check and fails on a violation.

## Registry

`npm run build` writes `dist/modules.json` (id, kind, version, deps with satisfied flag, source size, file count, content hash, last git commit touching the module). It is uploaded to KV with the other files but is **not public**: the Worker serves it only through the admin API `GET /never/api/god/modules`, shown on `/never/god#/modules`.

## Bumping a version

1. Change code inside `src/modules/<id>/`.
2. Bump `version` in that module's `module.json`:
   - patch (`1.0.1`): bug fix, same behaviour/API
   - minor (`1.1.0`): new exports or features, backwards compatible
   - major (`2.0.0`): changed/removed exports or save format
3. On a major bump, update the `dependsOn` ranges of modules that use it (`npm run check:modules` tells you which).
4. Core changes bump the app version in `package.json` as before (`v0.6.x`).
5. Mention `module@version` in the commit message, e.g. `feat(nes): slide@1.1.0 add undo`.

## Mechanisms and packs

A **mechanism** (`kind: "engine"`) owns the rules: timing, judging, combo, scoring, difficulty, run store, and server submission. A **pack** (`kind: "pack"`, called `edition` before 0.6.11) reuses one mechanism and supplies theme, art, Stage component, sounds, copy and params.

- The pack's `module.json` has a `pack` block: `{ "mechanism": "rhythm", "leaderboardId": "stirfry", "storageKey": ..., "route": ..., "params": ... }` and `dependsOn` the mechanism. `check:modules` still accepts a legacy `edition` block.
- Rhythm packs implement `RhythmPack` (`src/modules/rhythm/types.ts`): `id`, `leaderboardId`, `copy` (i18n prefix), `storageKey`, `route`, `version`, `rulesets`, `theme`, `Stage` (gets `StageProps`: progress, pressure, pressureZone, combo, beat, extraDue, last judgement, pulse, packVersion) and optional hooks `onBeat` / `onJudge` / `onFinish`.
- Leaderboards are keyed by the pack's `leaderboardId` **and** the ruleset (engine version + pack version). The app version is not part of that key.
- The registry lists `pack` on packs and `packs` (ids) on mechanisms, and still emits `edition` / `editions` as aliases. `/never/god/games/<id>` shows the relationship.
- God admin is its own module (`kind: "admin"`, `src/modules/god`). The page is still `/never/god` and the API is still `/never/api/god/*`. User Management (players, LINE, roles, system accounts, role audit) is the `user-admin` module (`kind: "admin"`), mounted in the God shell at the same hash routes. The in-game float is `god-mode` (`kind: "feature"`). Since 0.7.0 the game page `/never/` allows pull-to-refresh outside gameplay: the browser gesture on Android Chrome tabs, and the built-in `PullRefresh` gesture elsewhere (installed app, iOS). It is off while an element with `data-gameplay` is mounted (MinigameHost, story minigames, the shared lab shell `.applab`, lab stages, editor). `/never/god` still sets `overscroll-behavior-y: none`. Inner lists (case board, admin tables, dialogs) use `contain` and still scroll.
- `npm run check:modules` requires every `minigame`, `engine`, and `pack`, plus the `challenge` feature, to depend on `minigame-core`. Every `event` must depend on `event-core`.

## Why challenge stays a feature

Games may declare a `compatibility` profile on `defineMinigame` (orientation, optional device class, minimum viewport, input needs, and whether to try `screen.orientation.lock`). `MinigameHost` enforces it with a full-screen overlay, a pause signal (`host.compatible` / `COMPAT_KEY`), and a best-effort orientation lock. Orientation is enforced on mobile phones only (not tablet or desktop). The overlay offers a primary "continue in this orientation" action (remembered for the session) and a secondary exit that uses the same path as back. The default is no restrictions (`orientation: any`). Piano requires landscape; other current minigames stay `any`. Story scenes (hub, events, practice menu, leaderboard) use a portrait profile at the app layer (`SCENE_PORTRAIT_PROFILE`) for the overlay only: portrait is never locked in an installed PWA, so the device can still rotate and the player can Continue. The streak sheet and the streak celebration pass `allowOrientationBypass={false}`, so those screens do not offer continue-in-landscape; a bypass remembered on the hub applies again after they close. The rotate prompt scrolls and keeps its Thai lines from overlapping when the 9:16 frame is short. The PWA manifest is `orientation: any`. Landscape-required games (piano) may lock and must unlock when leaving.

`minigame-core` is the shell every game shares. `challenge` is the crossword/jigsaw/slide product: seeded boards, its scoring `ruleset.json`, the versus banner, and the leaderboard screen. Folding that into the framework would make rhythm and stir-fry depend on puzzle boards. Challenge imports the framework's public entry for paths, phases, the run token, and the ruleset shells.

## Event content vs framework

`event-core` plays whatever story pack is loaded. `event-01` only names the case (`EVENT_ID`, ending id, image list) and the JSON in `public/data/case-flow.json`. The first unlocked event is still `case-01`, and its ending pages are still `case-01-ending`.

While a house map is locked, `event-core` shows a placeholder in the map panel and on the `house-map` scene. It does not render the plan image, room layout, or floor toggle.

## Rulesets

Gameplay params (chart generation, timing windows, scoring, pack thresholds) live in `src/modules/<id>/ruleset.json`, one entry per module version that must stay playable. `ruleset.ts` next to it is a public entry.

- A share link carries every module that affects the run, in a path segment: `rhythm@1.1.0+stirfry@1.2.0` (canonical form sorts ids). Puzzle links look like `#/challenge/cross/medium/482913/challenge@1.1.0+crossword@1.0.0`.
- A link with no segment is the **v0.6.10 ruleset** (`src/lib/ruleset-games.json` → `legacy`). Today that matches the current params, so old links and new shares land on the same board.
- Changing a gameplay param means: bump that module's version, add a `ruleset.json` entry for the new version, leave the old entry in place. `npm run check:modules` fails if the current version is missing, or if a legacy pin is missing.
- An unknown version shows a localized notice and a button to play the current ruleset instead.
- The server stores `runs.ruleset` and partitions `GET /leaderboard` by game + difficulty + ruleset. Submitted rulesets must be on the allowlist (every registered combination of that game's modules). Empty `ruleset` on an old token is stored as the v0.6.10 ruleset.
- Existing D1 databases: run `worker/migrations/002_ruleset.sql` once. Fresh installs already have the column from `worker/schema.sql`.

## GDD per module

Every module has a Thai GDD from `docs/gdd/TEMPLATE.md`, linked by `"gdd"` in `module.json` (core: `docs/gdd/core.md`). `npm run check:modules` fails if a GDD is missing. The registry embeds the markdown; god shows it in the **GDD** tab of `/never/god/modules/<id>` and `/never/god/games/<id>`.
