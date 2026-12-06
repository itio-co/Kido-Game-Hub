// Star rules (module star-rules, built on rules): computeStars from code defaults (unchanged behaviour of every migrated game),
// God overrides (all levels, one level, shared fallback), thresholds <-> rule set round trip, validation, preview text, and
// the "a new game needs no change" convention: every module that has a ruleSets.ts registers through the module API.
import {
  buildStarRuleSet, computeStars, describeStarRule, effectiveSettings, HINT_STAR_RULE, parseStarRuleSet, previewStars, registerStarRule, registeredStarGames, starSettingsErrors, starsFromHintCount,
  type StarSettings,
} from '../src/modules/star-rules/api.ts';
import { setRuleOverrides } from '../src/modules/rules/registry.ts';
import { validateRuleSet } from '../src/modules/rules/engine.ts';
import { starsFromHints } from '../src/modules/minigame-core/result.ts';
import { starsForHints as csHints, starResult } from '../src/modules/connecting-star/puzzle.ts';
import { starsForHints as lsHints } from '../src/modules/lantern-shadow/puzzle.ts';
import { starsFor as riverStars, thresholds as riverThresholds, STAR_ROUNDS } from '../src/modules/river-crossing/crossing.ts';
import { RIVER_LEVELS } from '../src/modules/river-crossing/ruleSets.ts';
import { starsFor as cpStars } from '../src/modules/color-paths/paths.ts';
import { starsFor as nutsStarsFor } from '../src/modules/squirrel-go-nuts/nuts.ts';
import { stirfryStars, STIRFRY_STARS_ID, STIRFRY_PACK_STARS } from '../src/modules/stirfry-grandma/ruleSets.ts';
import { starsFor as packStars } from '../src/modules/rhythm/packBest.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL | string, enc?: 'utf8'): any; readdirSync(p: URL): string[]; existsSync(p: URL): boolean } };
const fs = process.getBuiltinModule('node:fs');

let failed = 0;
function test(name: string, fn: () => void): void {
  try { setRuleOverrides({}); fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
  finally { setRuleOverrides({}); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }
const rootOf = (rel: string) => new URL(rel, import.meta.url); // compiled to .test-out/tests/

const TRIPS = { id: 'trips', better: 'lower' as const, integer: true, label: { th: 'เที่ยว', en: 'Trips' }, unit: { th: 'เที่ยว', en: 'trips' } };
const demo = registerStarRule('demo-game', {
  metrics: [TRIPS, { id: 'score', better: 'higher', label: { th: 'คะแนน', en: 'Score' }, unit: { th: 'คะแนน', en: 'points' } }],
  flags: [{ id: 'fullCover', label: { th: 'ปูเต็มทุกช่อง', en: 'Full cover' } }],
  defaults: (scope) => ({ metrics: { trips: { three: scope === 'hard' ? 6 : 3, two: scope === 'hard' ? null : 5 }, score: { three: 1400, two: 900 } }, flags: scope === 'hard' ? ['fullCover'] : [] }),
  scopes: ['easy', 'hard'],
});

test('code defaults keep the old behaviour: hints 0 → 3, 1 → 2, 2+ → 1 (shared rule, Connecting Star, Lantern Shadow, minigame-core)', () => {
  for (const [h, want] of [[0, 3], [1, 2], [2, 1], [3, 1], [9, 1]] as const) {
    ok(starsFromHintCount(h) === want && starsFromHints(h) === want && csHints(h) === want && lsHints(h) === want, `${h} hints → ${want}`);
    ok(computeStars('connecting-star', { hints: h }, { difficulty: 'hard' }) === want && computeStars('lantern-shadow', { hints: h }) === want, `by id ${h}`);
  }
  ok(csHints(-1) === 3, 'negative counts as none');
  ok(starResult('t', { reveal: null } as never, { puzzle: 'cat', difficulty: 'easy', hints: 1, ms: 5, check: { status: 'solved', extra: 0 } as never }).stars === 2, 'Connecting Star result carries the stars');
});

test('River Crossing rev 7 default: ≤3 trips 3 stars, 4 trips 2, 5+ 1; hints do not count; same on every level', () => {
  for (const l of RIVER_LEVELS) {
    ok(riverStars(3, undefined, 5, l) === 3 && riverStars(4, undefined, 0, l) === 2 && riverStars(5, undefined, 0, l) === 1 && riverStars(99, undefined, 0, l) === 1, l);
    ok(riverThresholds(undefined, l).three === 3 && riverThresholds(undefined, l).two === 4, `${l} thresholds`);
  }
  ok(STAR_ROUNDS.three === 3 && STAR_ROUNDS.two === 4, 'STAR_ROUNDS kept');
  const levels = JSON.parse(fs.readFileSync(rootOf('../../src/modules/river-crossing/levels.json'), 'utf8'));
  ok(JSON.stringify(Object.keys(levels)) === JSON.stringify([...RIVER_LEVELS]), 'the scopes are the levels in levels.json');
});

test('a God override changes the next result: all levels, one level, and reset', () => {
  const rule = (three: number, two: number) => buildStarRuleSet([TRIPS], { metrics: { trips: { three, two } } });
  setRuleOverrides({ 'stars:river-crossing': rule(5, 7) });
  ok(riverStars(5, undefined, 0, 'l1') === 3 && riverStars(7, undefined, 0, 'l5') === 2 && riverStars(8, undefined, 0, 'l1') === 1, 'all levels');
  ok(riverThresholds(undefined, 'l2').three === 5, 'thresholds follow');
  setRuleOverrides({ 'stars:river-crossing': rule(5, 7), 'stars:river-crossing@l3': rule(9, 11) });
  ok(riverStars(9, undefined, 0, 'l3') === 3 && riverStars(9, undefined, 0, 'l4') === 1 && riverStars(7, undefined, 0, 'l4') === 2, 'level 3 only');
  setRuleOverrides({});
  ok(riverStars(5, undefined, 0, 'l1') === 1, 'back to the default');
  setRuleOverrides({ 'stars:river-crossing': { rules: [{ when: { metric: 'trips', op: '<=', value: 2 }, then: 3 }], otherwise: 1 } });
  ok(riverStars(2, undefined, 0, 'l1') === 3 && riverStars(3, undefined, 0, 'l1') === 1, 'a hand-made rule is used as it is');
  setRuleOverrides({ 'stars:river-crossing': { rules: [{ when: { metric: 'trips', op: '<=', value: 1.5 }, then: 3 }], otherwise: 1 } });
  ok(riverStars(3, undefined, 0, 'l1') === 3, 'a rule that breaks the metric (whole trips only) is ignored: the default stays');
});

test('the shared hint rule is a fallback: changing `hints` changes every hint game that has no rule of its own', () => {
  const rule = buildStarRuleSet(HINT_STAR_RULE.metrics, { metrics: { hints: { three: 1, two: 3 } } });
  setRuleOverrides({ 'stars:hints': rule });
  ok(starsFromHints(1) === 3 && starsFromHints(3) === 2 && starsFromHints(4) === 1, 'minigame-core');
  ok(csHints(1) === 3 && lsHints(3) === 2, 'labs follow the shared rule');
  setRuleOverrides({ 'stars:hints': rule, 'stars:lantern-shadow': buildStarRuleSet(HINT_STAR_RULE.metrics, { metrics: { hints: { three: 0, two: 0 } } }) });
  ok(lsHints(1) === 1 && csHints(1) === 3, 'a game rule of its own wins for that game only');
  setRuleOverrides({ 'stars:connecting-star@hard': buildStarRuleSet(HINT_STAR_RULE.metrics, { metrics: { hints: { three: 5, two: 6 } } }) });
  ok(csHints(5, 'hard') === 3 && csHints(5, 'easy') === 1 && csHints(5) === 1, 'per difficulty');
});

test('several metrics: 3 stars need all at the 3-star limit, 2 stars all at the 2-star limit; null = no limit; conditions cap at 2', () => {
  ok(demo.compute({ trips: 3, score: 1400, fullCover: false }, { difficulty: 'easy' }) === 3, 'all good');
  ok(demo.compute({ trips: 4, score: 1400 }, { difficulty: 'easy' }) === 2 && demo.compute({ trips: 3, score: 1000 }, { difficulty: 'easy' }) === 2, 'one metric misses 3 stars');
  ok(demo.compute({ trips: 6, score: 1400 }, { difficulty: 'easy' }) === 1 && demo.compute({ trips: 3, score: 100 }, { difficulty: 'easy' }) === 1, 'one metric misses 2 stars');
  ok(demo.compute({ trips: 6, score: 1400, fullCover: true }, { difficulty: 'hard' }) === 3, 'hard: 3-star limit 6 with full cover');
  ok(demo.compute({ trips: 6, score: 1400, fullCover: false }, { difficulty: 'hard' }) === 2, 'hard: without the required condition 2 stars (2-star limit is none on trips)');
  ok(demo.compute({ trips: 6, score: 1400 }, { difficulty: 'hard' }) === 2, 'hard: a condition that is not given counts as not met');
  ok(demo.compute({ trips: 1000, score: 900, fullCover: true }, { level: 'hard' }) === 2, 'level works as the scope too');
  ok(demo.compute({ score: 1400 }, { difficulty: 'easy' }) === 1, 'a metric that is not given fails its limits: never 0');
});

test('computeStars needs a registered game; ids are checked', () => {
  let t = false; try { computeStars('no-such-game', {}); } catch { t = true; }
  ok(t, 'unknown game throws');
  t = false; try { registerStarRule('Bad Id', { metrics: [TRIPS], defaults: { metrics: { trips: { three: 1, two: 2 } } } }); } catch { t = true; }
  ok(t, 'bad id throws');
  t = false; try { registerStarRule('bad-defaults', { metrics: [TRIPS], defaults: { metrics: { trips: { three: 5, two: 2 } } } }); computeStars('bad-defaults', { trips: 1 }); } catch { t = true; }
  ok(!t, 'defaults are registered as given (the editor and server do the monotonic check)');
});

test('thresholds ↔ rule set round trip, including null limits, higher-is-better and conditions', () => {
  const s: StarSettings = { metrics: { trips: { three: 3, two: null }, score: { three: 1400, two: 900 } }, flags: ['fullCover'] };
  const g = registeredStarGames().find((x) => x.gameId === 'demo-game')!;
  const set = buildStarRuleSet(g.def.metrics, s);
  ok(validateRuleSet(set).length === 0, 'valid rule set');
  ok(JSON.stringify(parseStarRuleSet(set, g.def.metrics, g.def.flags)) === JSON.stringify(s), 'round trip');
  ok(parseStarRuleSet({ rules: [{ when: { all: [] }, then: 3 }], otherwise: 1 }, g.def.metrics) === null, 'a hand-made rule set is not parsed');
  ok(parseStarRuleSet({ rules: [{ when: { any: [] }, then: 3 }, { when: { all: [] }, then: 2 }], otherwise: 1 }, g.def.metrics) === null, 'any is not the friendly shape');
  const e = effectiveSettings('demo-game', 'hard');
  ok(!e.stored && e.settings?.flags?.[0] === 'fullCover', 'effective settings = defaults for the scope');
  setRuleOverrides({ 'stars:demo-game@hard': set });
  ok(effectiveSettings('demo-game', 'hard').stored && effectiveSettings('demo-game', 'hard').settings?.metrics.trips.two === null, 'effective settings = the stored rule');
});

test('starSettingsErrors: unknown metric, range, monotonic limits, a 2-star limit without a 3-star limit', () => {
  const m = [{ id: 'trips', better: 'lower' as const }, { id: 'score', better: 'higher' as const }];
  const good: StarSettings = { metrics: { trips: { three: 3, two: 4 }, score: { three: 1400, two: 900 } } };
  ok(starSettingsErrors(m, good).length === 0, 'good');
  ok(starSettingsErrors(m, { metrics: { ...good.metrics, trips: { three: 5, two: 4 } } }).length === 1, 'lower: 3-star limit above 2-star limit');
  ok(starSettingsErrors(m, { metrics: { ...good.metrics, score: { three: 800, two: 900 } } }).length === 1, 'higher: 3-star limit below 2-star limit');
  ok(starSettingsErrors(m, { metrics: { ...good.metrics, trips: { three: null, two: 4 } } }).length === 1, 'two without three');
  ok(starSettingsErrors(m, { metrics: { ...good.metrics, trips: { three: 3, two: null } } }).length === 0, 'three without two is fine');
  ok(starSettingsErrors(m, { metrics: { ...good.metrics, trips: { three: -1, two: 4 } } }).length === 1 && starSettingsErrors(m, { metrics: { ...good.metrics, trips: { three: 1, two: 2e6 } } }).length === 1, 'range');
  ok(starSettingsErrors(m, { metrics: { trips: good.metrics.trips } }).length === 1, 'metric missing');
  ok(starSettingsErrors(m, { metrics: { ...good.metrics, ghost: { three: 1, two: 2 } } }).length === 1, 'unknown metric');
  ok(starSettingsErrors(m, { metrics: good.metrics, flags: ['x'] }, ['fullCover']).length === 1 && starSettingsErrors(m, { ...good, flags: ['fullCover'] }, ['fullCover']).length === 0, 'flags');
});

test('preview text reads like the owner wrote it (th and en)', () => {
  const river = registeredStarGames().find((x) => x.gameId === 'river-crossing')!;
  const th = previewStars(river.def, { metrics: { trips: { three: 3, two: 4 } } }, 'th');
  ok(th[0] === 'จำนวนเที่ยว ไม่เกิน 3 เที่ยว = 3 ดาว' && th[1] === 'จำนวนเที่ยว ไม่เกิน 4 เที่ยว = 2 ดาว' && th[2] === 'นอกนั้น = 1 ดาว', th.join(' | '));
  const en = previewStars(river.def, { metrics: { trips: { three: 3, two: 4 } } }, 'en');
  ok(en[0] === 'Trips at most 3 trips = 3 stars' && en[2] === 'otherwise = 1 star', en.join(' | '));
  const g = registeredStarGames().find((x) => x.gameId === 'demo-game')!;
  const hard = previewStars(g.def, { metrics: { trips: { three: 6, two: null }, score: { three: 1400, two: 900 } }, flags: ['fullCover'] }, 'en');
  ok(hard[0] === 'Trips at most 6 trips and Score at least 1400 points and Full cover = 3 stars' && hard[1] === 'Score at least 900 points = 2 stars', hard.join(' | '));
  ok(describeStarRule('river-crossing', { rules: [{ when: { metric: 'trips', op: '<=', value: 9 }, then: 3 }], otherwise: 1 }, 'en')[0] === 'Trips ≤ 9 trips → 3 stars', 'a hand-made rule falls back to the generic text');
});

test('convention: every module with a ruleSets.ts registers through the module API, and every registered game is listed', () => {
  const modules = rootOf('../../src/modules/');
  const withRuleSets = fs.readdirSync(modules).filter((d) => fs.existsSync(new URL(`${d}/ruleSets.ts`, modules)));
  ok(withRuleSets.length >= 3, `found ${withRuleSets.join(',')}`);
  for (const d of withRuleSets) {
    const text = fs.readFileSync(new URL(`${d}/ruleSets.ts`, modules), 'utf8') as string;
    ok(/registerStarRule\(|registerRuleSet\(/.test(text), `${d}/ruleSets.ts registers a rule`);
    ok(!/from '\.\.\/\.\.\/|from "\.\.\/\.\.\//.test(text), `${d}/ruleSets.ts imports other modules only through their public entry`);
  }
  const ids = registeredStarGames().map((g) => g.gameId);
  for (const id of ['hints', 'connecting-star', 'lantern-shadow', 'river-crossing']) ok(ids.includes(id), `${id} registered`);
  const code = fs.readFileSync(rootOf('../../src/modules/star-rules/api.ts'), 'utf8') as string;
  for (const game of ['river', 'connecting', 'lantern', 'knot', 'color', 'squirrel', 'stirfry']) ok(!new RegExp(`${game}`, 'i').test(code.replace(/\/\*[\s\S]*?\*\//g, '')), `no ${game} logic in star-rules`);
});

test('0.10.1 lab hooks: color-paths, squirrel-go-nuts and stirfry-grandma keep their stars by default and follow God overrides', () => {
  const lvl = { fill: true, w: 2, h: 1 };
  const full = { a: [0, 1] }; const part = { a: [0] };
  for (const h of [0, 1, 2, 5]) {
    ok(cpStars({ fill: false, w: 2, h: 1 }, part, h) === starsFromHints(h), `color-paths no-fill hints ${h}`);
    ok(cpStars(lvl, full, h) === starsFromHints(h), `color-paths fill+covered hints ${h}`);
    ok(cpStars(lvl, part, h) === Math.min(starsFromHints(h), 2), `color-paths fill not covered hints ${h}`);
    ok(nutsStarsFor(h) === starsFromHints(h), `squirrel hints ${h}`);
  }
  const sfVersion = JSON.parse(fs.readFileSync(rootOf('../../src/modules/stirfry/module.json'), 'utf8')).version as string;
  const P = JSON.parse(fs.readFileSync(rootOf('../../src/modules/stirfry/ruleset.json'), 'utf8'))[sfVersion].params.stars as { two: number; three: number };
  ok(P.two === STIRFRY_PACK_STARS.two && P.three === STIRFRY_PACK_STARS.three, 'stirfry-grandma defaults equal the stirfry pack star params');
  for (const [score, progress] of [[0, 0], [P.two, 50], [P.three, 99], [P.three, 100], [0, 100], [P.three - 1, 100]]) {
    for (const d of ['easy', 'normal', 'hard']) ok(stirfryStars(score, progress, d) === packStars(score, progress, P), `stirfry ${score}/${progress}/${d}`);
  }
  setRuleOverrides({ 'stars:squirrel-go-nuts': buildStarRuleSet(HINT_STAR_RULE.metrics, { metrics: { hints: { three: 2, two: 3 } } }) });
  ok(nutsStarsFor(2) === 3 && nutsStarsFor(3) === 2 && nutsStarsFor(4) === 1, 'squirrel follows a God override');
  setRuleOverrides({ [STIRFRY_STARS_ID]: { rules: [{ when: { metric: 'score', op: '>=', value: 10 }, then: 3 }], otherwise: 1 } });
  ok(stirfryStars(10, 0, 'easy') === 3 && stirfryStars(9, 100, 'easy') === 1, 'stirfry follows a God rule set');
});

if (failed) process.exitCode = 1;
