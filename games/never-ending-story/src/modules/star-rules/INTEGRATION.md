# Star rules: hooking the lab games that are not on `main` yet

Branch `cursor/nes-star-rules-admin` (from `main` b09460a). New modules: `rules` 0.1.0 (generic engine), `star-rules` 0.1.0 (stars on top).

## What was stacked, and why
- **Stacked:** `river-crossing` 0.2.0 (c0ca2ed, GDP-0003 rev 7 stars) is merged into this branch (merge 69a6515). It is the reference game: the trips rule and the God "Star rules" edit of River Crossing need it, and it ships in app 0.10.1 anyway.
- **Not stacked:** `color-paths` (/workspace/kgh-color-paths 85738fc), `squirrel-go-nuts` (/workspace/kgh-squirrel-nuts 7656b45), `stirfry-grandma` 0.3.0 (/workspace/kgh-stirfry-grandma f5e05f1). They are separate unmerged branches, each with its own 0.10.1 changelog row and version bump; stacking them would only create conflicts in `docs/modules.md`, `docs/gdd/core.md`, `package.json` and the module list. Each needs only the small hook below, applied after `star-rules` is on `main` (or in the same PR if it merges later). Merge order does not matter for behaviour: until a game is hooked it keeps its current stars.
- After `star-rules` is on `main`, `color-paths` and `squirrel-go-nuts` already follow the shared `hints` rule that God can tune, with no change at all, because they call `minigame-core` `starsFromHints` (1.12.2 delegates to `stars:hints`). The hooks below only add their own God-tunable rule.

## The one call a game makes
1. `src/modules/<game>/ruleSets.ts`: declare the metrics and defaults with `registerStarRule(gameId, { metrics, flags?, defaults, scopes?, fallback?, label })`.
2. At the point where the game builds its result: `<handle>.compute({ metric: value, flag: bool }, { level?, difficulty? })` returns 1, 2 or 3.
3. `module.json`: `dependsOn` `"star-rules": "^0.1.0"` (and `minigame-core` `^1.12.2`); add `star-rules/api.ts` use only (a public entry, already allowed). Bump the game's module version one above prod; add a GDD changelog row.
Nothing in `rules` or `star-rules` changes. The God page lists the game by itself (`rules/discover.ts` globs every `src/modules/*/ruleSets.ts`), with the preview text from the labels you give in `metrics`.

## color-paths (85738fc): hints, plus "cover every cell" on `fill` levels
`paths.ts` `starsFor(level, paths, hints)` today: `starsFromHints(hints)` capped at 2 when `level.fill` and the board is not fully covered.
```ts
// src/modules/color-paths/ruleSets.ts
import { HINT_STAR_RULE, registerStarRule } from '../star-rules/api.ts';
export const colorPathsStars = registerStarRule('color-paths', {
  ...HINT_STAR_RULE, fallback: 'hints',
  flags: [{ id: 'fullCover', label: { th: 'ปูเต็มทุกช่อง', en: 'Cover every cell' } }],
  defaults: { metrics: { hints: { three: 0, two: 1 } }, flags: ['fullCover'] }, // 3rd star needs full cover, as today
  label: { th: 'เส้นสี (แล็บ)', en: 'Color Paths (lab)' },
});
// paths.ts
export const starsFor = (level, paths, hints) => colorPathsStars.compute({ hints, fullCover: !level.fill || filled(level, paths) });
```
`fullCover` is true on levels without `fill`, so only `fill` levels need the cover. God can drop the flag or loosen the hint limits. Add `moves` as a second metric (`better: 'lower'`) only if the owner wants a move limit.

## squirrel-go-nuts (7656b45): hints only (GDP §5: no timer, no step cap)
`nuts.ts` `starsFor = (hints) => starsFromHints(hints)`.
```ts
// src/modules/squirrel-go-nuts/ruleSets.ts
import { HINT_STAR_RULE, registerStarRule } from '../star-rules/api.ts';
export const nutsStars = registerStarRule('squirrel-go-nuts', { ...HINT_STAR_RULE, fallback: 'hints', label: { th: 'กระรอกหาถั่ว (แล็บ)', en: 'Squirrel Go Nuts (lab)' } });
// nuts.ts
export const starsFor = (hints: number) => nutsStars.compute({ hints });
```
For a step limit add `{ id: 'steps', better: 'lower', integer: true, label: { th: 'จำนวนก้าว', en: 'Steps' }, unit: { th: 'ก้าว', en: 'steps' } }` to `metrics`, a `defaults` entry (`steps: { three: null, two: null }` = no limit until God sets one) and pass `steps` to `compute`.

## stirfry-grandma 0.3.0 (f5e05f1): score + progress, with an "or"
The pack's stars today (`rhythm/packBest.ts` `starsFor`): 3 = progress ≥ 100 **and** score ≥ three; 2 = progress ≥ 100 **or** score ≥ two. The "or" is not the friendly 3/2/1 shape, so this one uses the generic `rules` module directly (God edits it on the **Rules** page, not the Star rules page).
```ts
// src/modules/stirfry-grandma/ruleSets.ts
import { registerRuleSet } from '../rules';
const stars = (n: number | string | boolean, locale: 'th' | 'en') => (locale === 'th' ? `${n} ดาว` : `${n} star${n === 1 ? '' : 's'}`);
export const STIRFRY_STARS_ID = 'stars:stirfry-grandma';
registerRuleSet({
  id: STIRFRY_STARS_ID, outcomes: [1, 2, 3], outcomeLabel: stars, scopes: ['easy', 'normal', 'hard'],
  label: { th: 'ผัดผักกับยาย (แล็บ)', en: 'Stir-fry with Grandma (lab)' },
  metrics: [
    { id: 'score', better: 'higher', integer: true, min: 0, max: 100000, label: { th: 'คะแนน', en: 'Score' } },
    { id: 'progress', better: 'higher', integer: true, min: 0, max: 100, label: { th: 'ความคืบหน้า', en: 'Progress' }, unit: { th: '%', en: '%' } },
  ],
  defaults: (scope) => { const { two, three } = thresholdsFor(scope); // the pack's existing stars params per difficulty
    return { rules: [
      { when: { all: [{ metric: 'progress', op: '>=', value: 100 }, { metric: 'score', op: '>=', value: three }] }, then: 3 },
      { when: { any: [{ metric: 'progress', op: '>=', value: 100 }, { metric: 'score', op: '>=', value: two }] }, then: 2 },
    ], otherwise: 1 }; },
});
// stage.ts, stageResult(): the one seam. The rhythm engine is not touched (stirfry and rhythm keep their own stars).
const stars = evaluateRuleSet(STIRFRY_STARS_ID, { score: run.score, progress: run.progress }, run.difficulty) as 1 | 2 | 3;
```
Use `stars` for `won = stars >= theme.winStars` and for `applyPackBest`. `dependsOn`: `rules ^0.1.0`.

## A new game (no change to the modules)
Create `src/modules/<game>/ruleSets.ts` with `registerStarRule`, call `.compute(...)` in the result, add the `dependsOn`. Add no locale keys (labels travel with the registration). Add a one-line test that `compute` with the defaults matches the GDD table.

## Merge notes
- `src/lib/policies.ts`, `tests/policy.test.ts`: this branch adds the first feature flag (`feature:rules-admin`) and actions `rules:configure`, `minigame:configure`. The referral/invite flag branch also edits `FEATURE_ACTIONS` and `BUILTIN_ACTIONS.god`: keep both flags in the list; the test already ignores `feature:*` in the god seed matrix.
- `package.json` test chain, `docs/modules.md`, `docs/gdd/core.md` (0.10.1 row) and `tests/i18n.test.ts` (owners `rules`, `stars`; allowlist for `ruleSets.ts`) are the other likely conflicts: additive lines.

## Backlog (not migrated, still in code)
`rhythm`/`stirfry` (ruleset-versioned thresholds, mixed and/or), `typing` and `piano` (0 stars possible), `knot-untangle` (no stars).
