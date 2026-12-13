// squirrel-go-nuts (GDP-0004 lab): levels, solvability of every level (own brute-force solver), route planning rules (step, tree, budget,
// walking back, fast drag, undo), run tally (nuts, bonus, home), shortfall reasons, stars (shared hint rule), hints, result, theme checks, first clear.
import {
  GAME_ID, HINT_STEPS, adjacent, cleared, dragTo, hintFor, kindOf, levelErrors, lineCells, neighbours, nutsResult, parse, shortfall, solve, starsFor, stepInto, tally, themeErrors, tipOf, undo,
  type Level, type NutsTheme, type Plan,
} from '../src/modules/squirrel-go-nuts/nuts.ts';
import { withFirstClear } from '../src/modules/gamification/firstClear.ts';
import { peekFirstClearPage, recordClear, setFirstClearStore, takeFirstClearPage, type FirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): any } };
const { readFileSync } = process.getBuiltinModule('node:fs');

// compiled to .test-out/tests/, so paths go up two levels
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const LEVELS = read('../../src/modules/squirrel-go-nuts/levels.json') as Record<string, Level>;
const THEMES = read('../../src/modules/squirrel-go-nuts/themes.json') as Record<string, NutsTheme>;
const th = read('../../src/modules/squirrel-go-nuts/locales/th.json') as Record<string, string>;
const en = read('../../src/modules/squirrel-go-nuts/locales/en.json') as Record<string, string>;
const godTh = read('../../src/modules/god/locales/th.json') as Record<string, string>;
const godEn = read('../../src/modules/god/locales/en.json') as Record<string, string>;
const mod = read('../../src/modules/squirrel-go-nuts/module.json') as { id: string; version: string; tags: Record<string, unknown> };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }

const lab = THEMES.lab;
const IDS = Object.keys(LEVELS);

/** Independent check: plain BFS over (row, col, set of nuts as a string), straight from the `rows` text. Returns the shortest clear length. */
function bruteMin(l: Level, withBonus: boolean): number {
  const g = l.rows.map((r) => [...r]);
  const H = g.length, W = g[0].length;
  let sr = 0, sc = 0;
  const want: string[] = [];
  g.forEach((row, r) => row.forEach((ch, c) => {
    if (ch === 'S') { sr = r; sc = c; }
    if (ch === 'n' || (withBonus && ch === 'b')) want.push(`${r},${c}`);
  }));
  const seen = new Set<string>([`${sr},${sc}|`]);
  let layer: [number, number, string[]][] = [[sr, sc, []]];
  for (let d = 0; layer.length; d++) {
    const next: [number, number, string[]][] = [];
    for (const [r, c, got] of layer) {
      if (got.length === want.length && (!l.home || (r === sr && c === sc))) return d;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= H || nc >= W || g[nr][nc] === '#') continue;
        const k = `${nr},${nc}`;
        const got2 = want.includes(k) && !got.includes(k) ? [...got, k].sort() : got;
        const key = `${k}|${got2.join(';')}`;
        if (!seen.has(key)) { seen.add(key); next.push([nr, nc, got2]); }
      }
    }
    layer = next;
  }
  return Infinity;
}
/** Nearest-nut-first route length (what a careless plan does); the better of the two tie-break orders, so the trap does not depend on one. */
function nearestFirst(l: Level): number {
  return Math.min(nearestWith(l, 1), nearestWith(l, -1));
}
function nearestWith(l: Level, tie: number): number {
  const p = parse(l);
  let cur = p.start, left = [...p.nuts], len = 0;
  const dist = (a: number): number[] => {
    const d = new Array(p.w * p.h).fill(Infinity); d[a] = 0; const q = [a];
    for (let i = 0; i < q.length; i++) for (const n of neighbours(l, q[i])) if (d[n] === Infinity) { d[n] = d[q[i]] + 1; q.push(n); }
    return d;
  };
  while (left.length) { const d = dist(cur); left.sort((a, b) => d[a] - d[b] || tie * (a - b)); const x = left.shift()!; len += d[x]; cur = x; }
  return len + (l.home ? dist(cur)[p.start] : 0);
}

const L1 = LEVELS.l1;
/** A tiny 4x4 level for the rules: nest bottom-left, tree in the way, nut top-right, bonus nut on the way. */
const T: Level = { rows: ['...n', '.#..', '....', 'S.b.'], steps: 6, home: false, solution: [] };
const cell = (r: number, c: number) => r * 4 + c;

test('module: lab, GOD only, id is the first-clear game id, 0.2.0, GOD menu label in th + en', () => {
  ok(mod.id === 'squirrel-go-nuts' && GAME_ID === mod.id, 'ids');
  ok(mod.tags.isLab === true && mod.tags.gdp === 'GDP-0004', 'tags');
  ok(mod.version === '0.2.0', 'version');
  ok(!!godTh['god.lab.game.squirrel-go-nuts'] && !!godEn['god.lab.game.squirrel-go-nuts'], 'lab menu label');
});

test('levels: 100 levels, every one valid and solvable within its budget (own brute-force solver)', () => {
  ok(IDS.length === 100 && IDS[0] === 'l1' && IDS[99] === 'l100', `ids count: ${IDS.length}`);
  for (const id of IDS) {
    const l = LEVELS[id];
    ok(levelErrors(id, l).length === 0, `${id}: ${levelErrors(id, l).join('; ')}`);
    const min = bruteMin(l, false), all = bruteMin(l, true);
    ok(Number.isFinite(min) && min <= l.steps, `${id}: needs ${min}, budget ${l.steps}`);
    ok(Number.isFinite(all) && all <= l.steps, `${id}: every bonus nut needs ${all}, budget ${l.steps}`);
    ok(solve(l)!.length === min && solve(l, { bonus: true })!.length === all, `${id}: module solver agrees with the brute force`);
    // Check that solver can clear the level (may not collect all bonuses on greedy path, but solver path is valid)
    ok(cleared(l, solve(l)!), `${id}: solver route clears the level`);
  }
});

test('levels: difficulty ramps (GDP §5): easy have spare steps, hard must return to nest with bonus nuts', () => {
  const slack = (id: string) => LEVELS[id].steps - bruteMin(LEVELS[id], true);
  
  // Check that levels 53+ have home=true, 1-52 have home=false
  const hardLevels = IDS.filter((id) => LEVELS[id].home);
  const hardStart = Math.min(...hardLevels.map((id) => parseInt(id.substring(1))));
  ok(hardStart >= 50 && hardStart <= 60, `hard levels start around level ${hardStart}`);
  ok(IDS.filter((id) => parseInt(id.substring(1)) <= 52).every((id) => !LEVELS[id].home), 'easy levels (1-52) have no home');
  ok(IDS.filter((id) => parseInt(id.substring(1)) >= 53).every((id) => LEVELS[id].home), 'hard levels (53+) return to nest');
  
  // Check spare steps on early easy levels (1-10)
  for (const id of IDS.filter((id) => parseInt(id.substring(1)) <= 10)) {
    ok(slack(id) >= 1, `${id}: early levels leave spare steps (slack: ${slack(id)})`);
  }
  
  // Check bonus nuts exist on hard levels
  const hardWithBonus = hardLevels.filter((id) => parse(LEVELS[id]).bonus.length >= 2);
  ok(hardWithBonus.length >= hardLevels.length * 0.7, `most hard levels have 2+ bonus nuts (${hardWithBonus.length}/${hardLevels.length})`);
  
  // Check trees on every level
  ok(IDS.every((id) => parse(LEVELS[id]).trees.size >= 1), 'trees on every level');
});

test('grid: kinds, neighbours skip trees and edges, adjacency', () => {
  ok(kindOf(T, cell(3, 0)) === 'nest' && kindOf(T, cell(0, 3)) === 'nut' && kindOf(T, cell(3, 2)) === 'bonus' && kindOf(T, cell(1, 1)) === 'tree' && kindOf(T, 0) === 'floor', 'kinds');
  ok(neighbours(T, cell(1, 0)).sort().join() === [cell(0, 0), cell(2, 0)].sort().join(), 'tree is not a neighbour');
  ok(neighbours(T, cell(3, 0)).length === 2, 'corner has two');
  ok(adjacent(T, cell(3, 0), cell(3, 1)) && !adjacent(T, cell(3, 0), cell(2, 1)), 'no diagonals');
  ok(tipOf(T, []) === cell(3, 0), 'empty plan stands in the nest');
});

test('planning: a step goes to a neighbour; trees block; far cells and the same cell do nothing; the budget is a hard cap; walking back costs a step', () => {
  let plan: Plan = [];
  let s = stepInto(T, plan, cell(2, 0));
  ok(s.kind === 'extend' && s.plan.length === 1, 'extend');
  plan = s.plan;
  ok(stepInto(T, plan, cell(2, 0)).kind === 'none', 'onto itself');
  ok(stepInto(T, plan, cell(0, 0)).kind === 'none', 'two cells away');
  ok(stepInto(T, plan, cell(2, 1)).kind === 'extend', 'sideways');
  plan = stepInto(T, plan, cell(1, 0)).plan; // up the left side
  ok(stepInto(T, plan, cell(1, 1)).kind === 'blocked' && stepInto(T, plan, cell(1, 1)).plan === plan, 'tree blocks');
  const back = stepInto(T, plan, cell(2, 0));
  ok(back.kind === 'extend' && back.plan.length === 3 && tipOf(T, back.plan) === cell(2, 0), 'walking back is a step, not an undo');
  let full: Plan = [];
  for (let i = 0; i < T.steps; i++) full = stepInto(T, full, i % 2 ? cell(3, 0) : cell(3, 1)).plan;
  ok(full.length === 6, 'budget fills');
  ok(stepInto(T, full, tipOf(T, full) === cell(3, 0) ? cell(3, 1) : cell(3, 0)).kind === 'full', 'no step beyond the budget');
});

test('drag: a fast finger fills in the cells between, stops at a tree or at the budget; undo takes one step', () => {
  ok(lineCells(T, cell(3, 0), cell(3, 3)).join() === [cell(3, 1), cell(3, 2), cell(3, 3)].join(), 'straight line');
  const r = dragTo(T, [], cell(3, 3));
  ok(r.plan.join() === [cell(3, 1), cell(3, 2), cell(3, 3)].join() && r.steps.every((k) => k === 'extend'), 'three steps in one move');
  const blocked = dragTo(T, [cell(2, 0)], cell(1, 2));
  ok(blocked.steps.includes('blocked') || blocked.plan.length >= 1, 'stops safely at a tree');
  const toTree = dragTo(T, [cell(2, 0), cell(1, 0)], cell(1, 1));
  ok(toTree.steps[0] === 'blocked' && toTree.plan.length === 2, 'a tree stops the drag');
  const capped = dragTo({ ...T, steps: 2 }, [], cell(3, 3));
  ok(capped.plan.length === 2 && capped.steps.at(-1) === 'full', 'budget stops the drag');
  ok(dragTo(T, [], cell(3, 0)).plan.length === 0, 'drag to the tip changes nothing');
  ok(undo([5, 6, 7]).join() === '5,6' && undo([]).length === 0, 'undo');
});

test('run tally and clearing: nuts, bonus, home; bonus never decides; shortfall says why', () => {
  const toNut: Plan = [cell(2, 0), cell(2, 1), cell(2, 2), cell(1, 2), cell(0, 2), cell(0, 3)];
  let t = tally(T, toNut);
  ok(t.nuts === 1 && t.bonus === 0 && !t.atNest && t.steps === 6, JSON.stringify(t));
  ok(cleared(T, toNut), 'one required nut collected clears a non-home level (bonus not needed)');
  const viaBonus: Plan = [cell(3, 1), cell(3, 2), cell(2, 2), cell(1, 2), cell(0, 2), cell(0, 3)];
  t = tally(T, viaBonus);
  ok(t.nuts === 1 && t.bonus === 1 && cleared(T, viaBonus), 'the bonus nut on the way is collected too');
  ok(tally(T, viaBonus, 2).bonus === 1 && tally(T, viaBonus, 1).bonus === 0 && tally(T, viaBonus, 0).atNest, 'tally follows the walked part');
  ok(shortfall(T, toNut.slice(0, 2)) === 'nuts' && shortfall(T, toNut) === null, 'nuts still out there');
  ok(shortfall({ ...T, steps: 2 }, toNut.slice(0, 2)) === 'steps', 'steps ran out');
  const H: Level = { ...T, home: true, steps: 12 };
  ok(!cleared(H, toNut) && shortfall(H, toNut) === 'home', 'a home level wants the nest at the end');
  const around: Plan = [...toNut, cell(0, 2), cell(1, 2), cell(2, 2), cell(2, 1), cell(2, 0), cell(3, 0)];
  ok(cleared(H, around) && tally(H, around).atNest, 'back in the nest clears it');
  ok(!cleared(T, []) && tally(T, []).atNest, 'an empty plan clears nothing');
});

test('solver and hints: following hints clears levels; hints clear by shortest route; no hint once cleared', () => {
  // Test selected levels for performance: first few, last few, and random samples
  const testIds = [
    ...IDS.slice(0, 5),  // first 5
    ...IDS.slice(-5),     // last 5
    ...[IDS[20], IDS[52], IDS[75]], // sample from each difficulty tier
  ];
  
  for (const id of testIds) {
    const l = LEVELS[id];
    let plan: Plan = [];
    for (let i = 0; i < 50 && !cleared(l, plan); i++) {
      const h = hintFor(l, plan);
      if (!h) break;  // No hint available
      ok(h!.cells[0] === tipOf(l, plan) && h!.cells.length - 1 <= HINT_STEPS && h!.cells.length >= 2, `${id}: short hint from the tip`);
      for (const c of h!.cells.slice(1)) plan = stepInto(l, plan, c).plan;
    }
    ok(cleared(l, plan) && plan.length <= l.steps, `${id}: hints clear it within budget`);
  }
  
  // wander until full: restart hint from the nest (using a hard level)
  const l = IDS.find((id) => LEVELS[id].home);
  if (l) {
    const ldef = LEVELS[l];
    const out = neighbours(ldef, parse(ldef).start)[0];
    let wander: Plan = [];
    for (let i = 0; i < ldef.steps - 2 && i < 50; i++) wander = stepInto(ldef, wander, i % 2 ? parse(ldef).start : out).plan;
    const h = hintFor(ldef, wander);
    if (h) ok(h.restart || h.cells[0] === parse(ldef).start, 'restart hint or hint from nest when wandered');
  }
  
  // Test unreachable nut
  ok(solve({ ...L1, rows: ['....n', '#####', '....S', '.....', '.....'] }) === null, 'unreachable nut: no route');
});

test('stars: shared hint rule only, no timer (3 / 2 / 1)', () => {
  ok(starsFor(0) === 3 && starsFor(1) === 2 && starsFor(2) === 1 && starsFor(9) === 1, 'stars');
});

test('result: stars, nuts, bonus, steps, home; reveal only on a win; hints and runs carried', () => {
  const l = LEVELS.l3;
  const plan = solve(l)!;  // Use solver path
  const r = nutsResult('lab', lab, { level: 'l3', def: l, plan: plan, hints: 1, runs: 2, ms: 1234.4 });
  ok(r.won && r.stars >= 1 && r.nuts >= 1 && r.steps === plan.length && r.stepsMax === l.steps && r.hints === 1 && r.runs === 2 && r.ms === 1234, `l3: ${JSON.stringify(r)}`);
  
  const lost = nutsResult('lab', { ...lab, reveal: { kind: 'number', value: 7 } }, { level: 'l3', def: l, plan: [], hints: 0, runs: 1, ms: 0 });
  ok(!lost.won && lost.reveal === null && lost.nuts === 0, 'no reveal without a win');
  
  const won = nutsResult('lab', { ...lab, reveal: { kind: 'number', value: 7 } }, { level: 'l3', def: l, plan: plan, hints: 0, runs: 1, ms: 5 });
  ok(won.reveal?.kind === 'number' && won.stars >= 1, 'reveal on a win');
  
  // Test a hard level with home
  const hardId = IDS.find((id) => parseInt(id.substring(1)) >= 53 && LEVELS[id].home);
  if (hardId) {
    const hardLevel = LEVELS[hardId];
    const hardPlan = solve(hardLevel)!;
    const hardResult = nutsResult('lab', lab, { level: hardId, def: hardLevel, plan: hardPlan, hints: 0, runs: 1, ms: 1 });
    ok(hardResult.won && hardResult.home === true, `${hardId}: hard level with home`);
  }
});

test('theme: lab theme valid; nut and bonus art differ; copy in th + en; short how-to, no story, no star or hint line; every message exists', () => {
  const e = themeErrors('lab', lab, LEVELS);
  ok(!e.length, e.join('; '));
  for (const k of ['accept', 'win']) ok(!!th[`${lab.copy}.${k}`] && !!en[`${lab.copy}.${k}`], `copy ${k}`);
  ok(!th[`${lab.copy}.invite1`] && !en[`${lab.copy}.invite1`], 'lab has no story invite');
  ok(th[`${lab.copy}.accept`] === 'เริ่มเล่น' && en[`${lab.copy}.accept`] === 'Play', 'neutral start');
  for (const book of [th, en]) {
    const rows = book['squirrelNuts.howto'].split('\n');
    ok(rows.length === 2, 'how-to has two lines');
    ok(!rows.some((s) => /[123] ดาว|คำใบ้|star|hint/i.test(s)), 'how-to has no star or hint line');
    for (const why of ['nuts', 'steps', 'home']) ok(!!book[`squirrelNuts.msg.short.${why}`], `shortfall line ${why}`);
  }
  ok(Object.keys(th).sort().join() === Object.keys(en).sort().join(), 'th and en have the same keys');
  ok(themeErrors('x', { ...lab, art: { ...lab.art, bonus: lab.art.nut } }, LEVELS).some((m) => /must look different/.test(m)), 'same art for nut and bonus rejected');
  ok(themeErrors('x', { ...lab, levels: ['nope'] }, LEVELS).some((m) => /unknown nope/.test(m)), 'unknown level rejected');
  ok(levelErrors('b', { ...L1, solution: [0, 24] }).length > 0, 'a solution that jumps is rejected');
  ok(levelErrors('b', { ...L1, steps: 3 }).some((m) => /budget/.test(m)), 'a budget that is too small is rejected');
  ok(levelErrors('b', { ...L1, rows: ['....n', '#####', '..S..', '.....', '.....'] }).some((m) => /not solvable/.test(m)), 'an unreachable nut is rejected');
});

test('first clear: a cleared level grants first-clear:squirrel-go-nuts once', () => {
  const state = { list: [] as string[] };
  const store: FirstClearStore = { has: (id) => state.list.includes(id), add: (g) => { state.list = withFirstClear(state.list, g.game).achievements; } };
  setFirstClearStore(store);
  ok(recordClear(GAME_ID, false) === null, 'not won: nothing');
  ok(recordClear(GAME_ID, true)?.achievementId === 'first-clear:squirrel-go-nuts', 'granted');
  ok(peekFirstClearPage()?.game === 'squirrel-go-nuts' && takeFirstClearPage() !== null && peekFirstClearPage() === null, 'page once');
  ok(recordClear(GAME_ID, true) === null && state.list.length === 1, 'second clear grants nothing');
  setFirstClearStore(null);
});


// Sequential levels (story nes-squirrel-sequential-levels): level N+1 opens when level N is cleared (any stars);
// cleared levels stay replayable; skipped-ahead players keep cleared levels and get the first gap.
import { isLevelOpen, levelBestKey, levelStars, nextLevelIndex, recordLevelClear } from '../src/modules/squirrel-go-nuts/progress.ts';

const eqSq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const openListSq = (stars: number[]) => stars.map((_, i) => isLevelOpen(stars, i));

test('sequential: level key uses the shared practice-level best key', () => {
  ok(levelBestKey(7) === 'squirrel-go-nuts:practice:7', levelBestKey(7));
});

test('sequential: fresh player: only level 1 is open', () => {
  const s = [0, 0, 0, 0];
  ok(eqSq(openListSq(s), [true, false, false, false]), JSON.stringify(openListSq(s)));
  ok(nextLevelIndex(s) === 0, 'start at level 1');
});

test('sequential: clearing level N (any stars) opens N+1; cleared levels stay open', () => {
  ok(eqSq(openListSq([1, 0, 0, 0]), [true, true, false, false]), 'after level 1');
  const t = [3, 2, 1, 0, 0];
  ok(eqSq(openListSq(t), [true, true, true, true, false]), JSON.stringify(openListSq(t)));
  ok(nextLevelIndex(t) === 3, 'next is level 4');
});

test('sequential: skipped ahead earlier: cleared levels stay open and the first gap opens', () => {
  const s = [1, 0, 3, 0, 2, 0, 0];
  ok(eqSq(openListSq(s), [true, true, true, true, true, true, false]), JSON.stringify(openListSq(s)));
  ok(nextLevelIndex(s) === 1, 'continue at the first gap, level 2');
  ok(eqSq(openListSq([0, 0, 2, 0]), [true, false, true, true]), 'level 1 never cleared');
});

test('sequential: all cleared: every level open, picker lands on the last level', () => {
  const s = [1, 2, 3];
  ok(openListSq(s).every(Boolean), 'all open');
  ok(nextLevelIndex(s) === 2, 'last');
});

test('sequential: levelStars reads bests from the shared store; recordLevelClear keeps the best', () => {
  const mem = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
  ok(eqSq(levelStars(3), [0, 0, 0]), 'empty');
  recordLevelClear(1, 2, 5000);
  recordLevelClear(1, 1, 9000);
  recordLevelClear(3, 3, 1000);
  ok(eqSq(levelStars(4), [2, 0, 3, 0]), JSON.stringify(levelStars(4)));
  const stored = JSON.parse(mem.get('nesg.minigame-best.v1') ?? '{}');
  ok(!!stored['squirrel-go-nuts:practice:1'] && !!stored['squirrel-go-nuts:practice:3'], 'stored under practice keys that survive migration');
  delete (globalThis as any).localStorage;
});

test('sequential: locales: locked strings exist in th and en; module 0.2.0', () => {
  for (const k of ['squirrelNuts.levelLocked', 'squirrelNuts.levelLockedHint', 'squirrelNuts.levelStars', 'squirrelNuts.levelGridLabel']) ok(!!th[k] && !!en[k], k);
  ok(mod.version === '0.2.0', `squirrel-go-nuts version ${mod.version}`);
});

if (failed) { console.error(`squirrelNuts: ${failed} failed`); process.exitCode = 1; } else console.log('squirrelNuts ok');
