// river-crossing (GDP-0003 rev 7 lab): levels, load/unload, overload, trips, stars by rounds (≤3 → 3, 4 → 2, ≥5 → 1; hints do not cap), hints, result, first clear.
import {
  GAME_ID, cargoWeight, countTrips, cross, crossingResult, hintFor, initState, itemWeight, levelErrors, load, minTrips, overload, solved, starsFor, themeErrors, thresholds, unload,
  type Level, type RiverTheme, type State,
} from '../src/modules/river-crossing/crossing.ts';
import { withFirstClear } from '../src/modules/gamification/firstClear.ts';
import { peekFirstClearPage, recordClear, setFirstClearStore, takeFirstClearPage, type FirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): any } };
const { readFileSync } = process.getBuiltinModule('node:fs');

// compiled to .test-out/tests/, so paths go up two levels
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const LEVELS = read('../../src/modules/river-crossing/levels.json') as Record<string, Level>;
const THEMES = read('../../src/modules/river-crossing/themes.json') as Record<string, RiverTheme>;
const th = read('../../src/modules/river-crossing/locales/th.json') as Record<string, string>;
const en = read('../../src/modules/river-crossing/locales/en.json') as Record<string, string>;
const godTh = read('../../src/modules/god/locales/th.json') as Record<string, string>;
const mod = read('../../src/modules/river-crossing/module.json') as { id: string; version: string; tags: Record<string, unknown> };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }

const lab = THEMES.lab;
const L1 = LEVELS.l1, L2 = LEVELS.l2;
const go = (s: State, l: Level) => { const r = cross(s, l); if (!r.ok) throw new Error('overload'); return r.state; };
/** Follow the hint until solved; returns the final state. */
function playByHints(l: Level): State {
  let s = initState(l);
  for (let i = 0; i < 100 && !solved(s, l); i++) {
    const h = hintFor(s, l);
    if (!h) break;
    if (h.kind === 'load') for (const it of h.items) s = load(s, it);
    else if (h.kind === 'unload') for (const it of h.items) s = unload(s, it);
    else s = go(s, l);
  }
  return s;
}

test('module: lab, GOD only, id is the first-clear game id, 0.2.1 (lab settings gear)', () => {
  ok(mod.id === 'river-crossing' && GAME_ID === mod.id, 'ids');
  ok(mod.tags.isLab === true && mod.tags.gdp === 'GDP-0003', 'tags');
  ok(mod.version === '0.2.1', 'version');
  ok(!!godTh['god.lab.game.river-crossing'], 'lab menu label');
});

test('GDP §4 level 1: 4 items, boat holds 2, best is 3 trips; lab theme valid; copy and items in th + en', () => {
  ok(L1.items.length === 4 && L1.capacity === 2 && L1.mode === 'boat', JSON.stringify(L1));
  ok(minTrips(L1) === 3 && countTrips(4, 2) === 3 && lab.levels[0] === 'l1', 'par 3');
  const e = themeErrors('lab', lab, LEVELS);
  ok(!e.length, e.join('; '));
  for (const k of ['accept', 'near', 'far', 'win']) ok(!!th[`${lab.copy}.${k}`] && !!en[`${lab.copy}.${k}`], `copy ${k}`);
  ok(!th[`${lab.copy}.invite1`] && !en[`${lab.copy}.invite1`] && !th[`${lab.copy}.invite2`] && !en[`${lab.copy}.invite2`], 'lab has no story invite');
  ok(th[`${lab.copy}.accept`] === 'เริ่มเล่น' && en[`${lab.copy}.accept`] === 'Play', 'neutral start');
  const howtoTh = th['riverCrossing.howto'].split('\n');
  const howtoEn = en['riverCrossing.howto'].split('\n');
  ok(howtoTh.length === 2 && howtoTh.length === howtoEn.length && howtoTh[0] === 'พาของทั้งหมดข้ามแม่น้ำด้วยเรือ' && howtoTh[1] === '{limit}', 'howto lines');
  ok(!howtoTh.some((s) => /[123] ดาว|คำใบ้|ไม่มีแพ้/.test(s)), 'howto has no star, hint or no-lose line');
  for (const id of Object.keys(lab.items)) ok(!!th[`riverCrossing.item.${id}`] && !!en[`riverCrossing.item.${id}`], `item ${id}`);
  ok(JSON.stringify(Object.keys(th).sort()) === JSON.stringify(Object.keys(en).sort()), 'th/en keys');
  ok(th['riverCrossing.howtoLimit'].includes('{cap}') && th['riverCrossing.howtoLimitWeight'].includes('{wcap}') && th['riverCrossing.howtoLimitWeight'] === 'เรือรับได้ {cap} ชิ้น น้ำหนักรวมไม่เกิน {wcap}', 'howto limit line says weight on later levels');
  ok(en['riverCrossing.howtoLimitWeight'] === 'The boat holds {cap} items, total weight at most {wcap}.', 'howto limit line (en)');
  ok(!th['riverCrossing.rule'] && !en['riverCrossing.rule'] && !th['riverCrossing.ruleWeight'], 'rule keys dropped (nothing references them)');
  ok(th['riverCrossing.theme.lab.river'] === 'แม่น้ำ' && en['riverCrossing.theme.lab.river'] === 'River', 'river label copy');
  ok(!!th['riverCrossing.msg.overWeight'] && !!th['riverCrossing.status.weight'], 'weight copy');
});

test('validators: bridge mode not built yet, bad capacity, unknown item, too easy', () => {
  const items = lab.items;
  ok(levelErrors('x', { ...L1, mode: 'bridge' as never }, items).some((m) => m.includes('mode')), 'bridge is a later mode');
  ok(levelErrors('x', { ...L1, capacity: 0 }, items).length > 0, 'capacity');
  ok(levelErrors('x', { ...L1, items: ['basket', 'ufo'] }, items).length > 0, 'unknown item');
  ok(levelErrors('x', { ...L1, capacity: 4 }, items).length > 0, 'one trip carries all');
  ok(themeErrors('x', { ...lab, hints: 'yes' as never, reveal: { kind: 'number', value: 1.5 } }, LEVELS).length >= 2, 'hints / reveal');
});

test('load, unload, overload: the boat will not leave over capacity and no trip is counted', () => {
  let s = initState(L1);
  s = load(s, 'basket'); s = load(s, 'pot'); s = load(s, 'box');
  ok(s.boat.length === 3 && s.near.length === 1, 'overloading is allowed');
  const r = cross(s, L1);
  ok(!r.ok && r.reason === 'count' && r.state.trips === 0 && r.state.side === 'near', 'blocked');
  s = unload(s, 'box');
  ok(s.boat.length === 2 && s.near.includes('box'), 'unload back to this bank');
  ok(load(s, 'ufo') === s && unload(s, 'ufo') === s, 'unknown ids are ignored');
  s = go(s, L1);
  ok(s.side === 'far' && s.trips === 1 && s.boat.length === 0 && s.far.length === 2, 'cargo lands on arrival');
  ok(load(s, 'umbrella') === s, 'cannot load from the other bank');
  s = go(s, L1);
  ok(s.side === 'near' && s.trips === 2, 'empty boat may cross back');
});

test('trips and stars: GDP-0003 rev 7 table (≤3 → 3, 4 → 2, ≥5 → 1); hints do not cap stars; never 0', () => {
  ok(thresholds(L1).three === 3 && thresholds(L1).two === 4, JSON.stringify(thresholds(L1)));
  ok(thresholds().three === 3 && thresholds(LEVELS.l5).two === 4, 'same table on every level');
  ok(starsFor(0) === 3 && starsFor(1, L1) === 3 && starsFor(2) === 3 && starsFor(3, L1, 0) === 3, '≤3 is 3 stars');
  ok(starsFor(4, L1) === 2 && starsFor(4, L1, 9) === 2, '4 rounds is 2 stars, even with hints');
  ok(starsFor(5, L1) === 1 && starsFor(7) === 1 && starsFor(99, L1, 0) === 1, '≥5 is 1 star');
  ok(starsFor(3, L1, 1) === 3 && starsFor(3, L1, 5) === 3, 'hints on a 3-round clear still 3 stars');
  ok(starsFor(5, L1, 1) === 1, 'hints on a 5-round clear still 1 star');
  // carry one at a time: 1 over, back, 1, back, 1, back, 1 = 7 trips → 1 star, still cleared
  let s = initState(L1);
  for (const it of L1.items) { s = go(load(s, it), L1); if (!solved(s, L1)) s = go(s, L1); }
  ok(solved(s, L1) && s.trips === 7 && starsFor(s.trips, L1) === 1 && starsFor(s.trips, L1, 1) === 1, `slow clear ${s.trips}`);
  for (const id of lab.levels) {
    const l = LEVELS[id];
    const par = minTrips(l);
    const expect = starsFor(par);
    ok(starsFor(par, l, 1) === expect, `${id} par ${par} with hints stays ${expect}`);
    ok(par < 4 ? expect === 3 : par === 4 ? expect === 2 : expect === 1, `${id} par ${par} → ${expect}`);
  }
  for (const n of [1, 2, 3, 4, 5, 8]) for (const c of [1, 2, 3]) ok(countTrips(n, c) === 2 * Math.ceil(n / c) - 1, `countTrips ${n}/${c}`);
});

test('hints: following them clears every lab level in the fewest trips', () => {
  for (const id of lab.levels) {
    const l = LEVELS[id];
    const s = playByHints(l);
    ok(solved(s, l) && s.trips === minTrips(l), `${id}: ${s.trips} (par ${minTrips(l)})`);
  }
  let s = initState(L1);
  for (const it of ['basket', 'pot', 'box']) s = load(s, it);
  const h = hintFor(s, L1);
  ok(h?.kind === 'unload' && h.items.length === 1, 'overloaded: unload the extra');
  s = go(unload(s, 'box'), L1);
  ok(hintFor(s, L1)?.kind === 'cross', 'far bank, empty boat: row back');
  ok(hintFor(playByHints(L1), L1) === null, 'cleared: no hint');
});

test('result: won only when everything is across; a hinted best-trip clear is still 3 stars; reveal from the theme', () => {
  const done = playByHints(L1);
  const r = crossingResult('lab', lab, { level: 'l1', def: L1, state: done, hints: 5, ms: 1234.4 });
  ok(r.won && r.stars === 3 && r.trips === 3 && r.par === 3 && r.hints === 5 && r.ms === 1234 && r.reveal === null, JSON.stringify(r));
  const clean = crossingResult('lab', lab, { level: 'l1', def: L1, state: done, hints: 0, ms: 10 });
  ok(clean.stars === 3, 'no hint at best is 3');
  const four = crossingResult('lab', lab, { level: 'l1', def: L1, state: { ...done, trips: 4 }, hints: 2, ms: 10 });
  ok(four.stars === 2 && four.hints === 2, '4 trips is 2 stars even with hints');
  const slow = crossingResult('lab', lab, { level: 'l1', def: L1, state: { ...done, trips: 5 }, hints: 0, ms: 10 });
  ok(slow.stars === 1, '5 trips is 1 star with no hint');
  const event: RiverTheme = { ...lab, levels: ['l1'], reveal: { kind: 'number', value: 3 } };
  ok(crossingResult('case', event, { level: 'l1', def: L1, state: done, hints: 0, ms: 1 }).reveal?.kind === 'number', 'fixed reveal');
  ok(!crossingResult('case', event, { level: 'l1', def: L1, state: initState(L1), hints: 0, ms: 1 }).won, 'not across: not won');
});


test('levels 1–2 are count-only; 3–5 add a weight cap that actually binds', () => {
  const L3 = LEVELS.l3, L4 = LEVELS.l4, L5 = LEVELS.l5;
  ok(L1.weightCap == null && L2.weightCap == null, 'early levels count-only');
  ok(L3.weightCap === 4 && L4.weightCap === 4 && L5.weightCap === 3, 'later weight caps');
  ok(minTrips(L1) === 3 && minTrips(L2) === 5, 'early par matches count');
  ok(minTrips(L3) === 5 && countTrips(L3.items.length, L3.capacity) === 3, 'L3 weight raises par 3→5');
  ok(minTrips(L4) === 7 && countTrips(L4.items.length, L4.capacity) === 5, 'L4 weight raises par 5→7');
  ok(minTrips(L5) === 9 && countTrips(L5.items.length, L5.capacity) === 7, 'L5 weight raises par 7→9');
  ok(itemWeight(L3, 'pot') === 3 && itemWeight(L3, 'umbrella') === 1 && cargoWeight(['pot', 'basket'], L3) === 5, 'weights');
});

test('weight cap: the boat will not leave when it is too heavy, too full, or both; messages distinguish them', () => {
  const L3 = LEVELS.l3;
  let s = initState(L3);
  s = load(s, 'pot'); s = load(s, 'basket'); // 3+2=5 > 4, count 2 <= 3
  ok(overload(s, L3).weight && !overload(s, L3).count, 'heavy only');
  const heavy = cross(s, L3);
  ok(!heavy.ok && heavy.reason === 'weight' && heavy.state.trips === 0, 'blocked by weight');
  s = load(s, 'umbrella'); s = load(s, 'doll'); // 4 items, still heavy
  ok(overload(s, L3).count && overload(s, L3).weight, 'both');
  const both = cross(s, L3);
  ok(!both.ok && both.reason === 'both', 'blocked by both');
  // count only (L5: cap 2 items, weight 3): three lights are 3 items and weight 3
  const L5 = LEVELS.l5;
  s = initState(L5);
  s = load(s, 'umbrella'); s = load(s, 'doll'); s = load(s, 'pillow');
  ok(overload(s, L5).count && !overload(s, L5).weight, 'count only');
  const full = cross(s, L5);
  ok(!full.ok && full.reason === 'count', 'blocked by count');
  // a legal load still crosses
  s = initState(L3);
  s = load(s, 'pot'); s = load(s, 'umbrella');
  const okx = cross(s, L3);
  ok(okx.ok && okx.state.trips === 1 && okx.state.far.includes('pot'), 'legal heavy+light sails');
});

test('levelErrors catches a missing weight, an item heavier than the boat, and a cap that never binds', () => {
  const L3 = LEVELS.l3, items = lab.items;
  ok(levelErrors('x', { ...L3, weights: { ...L3.weights, pot: undefined as never } }, items).some((m) => m.includes('weight for pot')), 'missing');
  ok(levelErrors('x', { ...L3, weights: { ...L3.weights, pot: 9 } }, items).some((m) => m.includes('heavier')), 'too heavy');
  ok(levelErrors('x', { ...L3, weightCap: 99 }, items).some((m) => m.includes('never binds')), 'slack cap');
  ok(levelErrors('lab.l3', L3, items).length === 0, 'l3 valid');
});

test('first clear: everything across grants first-clear:river-crossing once', () => {
  const state = { list: [] as string[] };
  const store: FirstClearStore = { has: (id) => state.list.includes(id), add: (g) => { state.list = withFirstClear(state.list, g.game).achievements; } };
  setFirstClearStore(store);
  ok(recordClear(GAME_ID, false) === null, 'not won: nothing');
  ok(recordClear(GAME_ID, true)?.achievementId === 'first-clear:river-crossing', 'granted');
  ok(peekFirstClearPage()?.game === 'river-crossing' && takeFirstClearPage() !== null && peekFirstClearPage() === null, 'page once');
  ok(recordClear(GAME_ID, true) === null && state.list.length === 1, 'second clear grants nothing');
  setFirstClearStore(null);
});

if (failed) { console.error(`riverCrossing: ${failed} failed`); process.exitCode = 1; } else console.log('riverCrossing ok');
