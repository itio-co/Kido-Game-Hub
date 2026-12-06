// knot-untangle (GDP-0016 seed_rev 3 lab): levels, planar scramble, Verlet rope (sag, taut only at full length, never self-tightening),
// drag limits, crossings on the simulated rope, hook, hints, result, first clear, frame cost.
import {
  BOARD, GAME_ID, RopeSim, hangingCrossings, hintFor, hintsLeft, knotResult, levelErrors, polylineCrossings, ropeLengths, scramble, segmentsCross, solvedHangsClear, straightCrossings, themeErrors,
  type KnotTheme, type Level, type Pt,
} from '../src/modules/knot-untangle/knot.ts';
import { withFirstClear } from '../src/modules/gamification/firstClear.ts';
import { peekFirstClearPage, recordClear, setFirstClearStore, takeFirstClearPage, type FirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): any } };
declare const performance: { now(): number };
const { readFileSync } = process.getBuiltinModule('node:fs');

// compiled to .test-out/tests/, so paths go up two levels
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const LEVELS = read('../../src/modules/knot-untangle/levels.json') as Record<string, Level>;
const THEMES = read('../../src/modules/knot-untangle/themes.json') as Record<string, KnotTheme>;
const th = read('../../src/modules/knot-untangle/locales/th.json') as Record<string, string>;
const en = read('../../src/modules/knot-untangle/locales/en.json') as Record<string, string>;
const godTh = read('../../src/modules/god/locales/th.json') as Record<string, string>;
const mod = read('../../src/modules/knot-untangle/module.json') as { id: string; version: string; tags: Record<string, unknown> };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const settle = (s: RopeSim, n = 180) => { for (let i = 0; i < n; i++) s.step(); };
const lab = THEMES.lab;
const EASY = LEVELS.easy6, NORMAL = LEVELS.normal9, HARD = LEVELS.hard13;
/** Two free points joined by one rope (for physics checks). */
const pair = (slack: number): Level => ({ difficulty: 'easy', nodes: [[300, 300], [700, 300]], edges: [[0, 1]], pins: [], hook: null, crossings: [1, 1], highlight: true, hints: -1, slack });
/** Drag every free point onto its solved spot (twice: a later drag may tug an earlier point along). */
function solveByDrag(s: RopeSim, l: Level): void {
  for (let round = 0; round < 4; round++) l.nodes.forEach((p, i) => {
    if (!s.free(i)) return;
    for (let k = 1; k <= 12; k++) { const a = s.pos[i]; s.moveNode(i, a[0] + (p[0] - a[0]) * (k / 12), a[1] + (p[1] - a[1]) * (k / 12)); s.step(); }
  });
}

test('module: lab, GOD only, id is the first-clear game id, 0.1.3 (LabHeader + gameplay mark)', () => {
  ok(mod.id === 'knot-untangle' && GAME_ID === mod.id, 'ids');
  ok(mod.tags.isLab === true && mod.tags.gdp === 'GDP-0016', 'tags');
  ok(mod.version === '0.1.3', 'version');
  ok(!!godTh['god.lab.game.knot-untangle'], 'lab menu label');
  ok(/data-gameplay="minigame"/.test(readFileSync(new URL('../../src/modules/knot-untangle/KnotUntangleStage.svelte', import.meta.url), 'utf8')), 'stage marks gameplay');
});

test('themes and levels are valid; copy keys exist; th/en match', () => {
  for (const [id, t] of Object.entries(THEMES)) ok(themeErrors(id, t, LEVELS).length === 0, themeErrors(id, t, LEVELS).join('; '));
  for (const [id, l] of Object.entries(LEVELS)) ok(levelErrors(id, l).length === 0, levelErrors(id, l).join('; '));
  for (const k of ['accept', 'win', 'hook']) ok(!!th[`${lab.copy}.${k}`] && !!en[`${lab.copy}.${k}`], `copy ${k}`);
  ok(!th[`${lab.copy}.invite1`] && !en[`${lab.copy}.invite1`] && !th[`${lab.copy}.invite2`] && !en[`${lab.copy}.invite2`], 'lab has no story invite');
  ok(th[`${lab.copy}.accept`] === 'เริ่มเล่น' && en[`${lab.copy}.accept`] === 'Play', 'neutral start');
  const howtoTh = th['knotUntangle.howto'].split('\n');
  const howtoEn = en['knotUntangle.howto'].split('\n');
  ok(howtoTh.length === 1 && howtoTh.length === howtoEn.length, 'howto lines');
  ok(howtoTh[0] === 'ลากจุดจนไม่มีเส้นไหนทับกัน', 'howto is the short Thai line');
  ok(!howtoTh.some((s) => /[123] ดาว|คำใบ้|ไม่มีแพ้/.test(s)), 'howto has no star, hint or no-lose line');
  for (const d of ['easy', 'normal', 'hard']) ok(!!th[`knotUntangle.diff.${d}`] && !!th[`knotUntangle.rule.${d}`], `diff ${d}`);
  ok(JSON.stringify(Object.keys(th).sort()) === JSON.stringify(Object.keys(en).sort()), 'th/en keys');
});

test('difficulty table (GDP §6 defaults): points, pins, highlight, hints, start crossings', () => {
  ok(EASY.difficulty === 'easy' && EASY.nodes.length === 6 && EASY.pins.length === 1 && EASY.hook !== null && EASY.highlight && EASY.hints === -1, 'easy');
  ok(NORMAL.difficulty === 'normal' && NORMAL.nodes.length === 9 && NORMAL.pins.length === 2 && NORMAL.highlight && NORMAL.hints === 2, 'normal');
  ok(HARD.difficulty === 'hard' && HARD.nodes.length === 13 && HARD.pins.length === 4 && !HARD.highlight && HARD.hints === 0, 'hard');
  ok(HARD.edges.length === 12 && HARD.edges.some(([a, b]) => a === 6 && b === 0), 'hard has a loop and a second rope');
  ok(EASY.crossings[0] === 2 && EASY.crossings[1] === 3 && NORMAL.crossings[0] === 5 && NORMAL.crossings[1] === 7 && HARD.crossings[0] >= 10, 'start crossing ranges');
});

test('levelErrors catches a crossing solved layout, a branching point and a mid-rope hook', () => {
  ok(levelErrors('x', { ...pair(0.1), nodes: [[100, 100], [900, 900], [900, 100], [100, 900]], edges: [[0, 1], [2, 3]] }).some((e) => e.includes('no crossings')), 'crossing');
  ok(levelErrors('x', { ...pair(0.1), nodes: [[100, 100], [500, 100], [900, 100], [500, 600]], edges: [[0, 1], [1, 2], [1, 3]] }).some((e) => e.includes('at most 2')), 'branch');
  ok(levelErrors('x', { ...EASY, hook: 2 }).some((e) => e.includes('rope end')), 'hook');
});

test('segment crossing ignores touching ends', () => {
  ok(segmentsCross([0, 0], [10, 10], [0, 10], [10, 0]), 'X crosses');
  ok(!segmentsCross([0, 0], [10, 0], [10, 0], [20, 5]), 'shared end');
  ok(!segmentsCross([0, 0], [10, 0], [0, 5], [10, 5]), 'parallel');
});

test('scramble: deterministic, pins stay, inside the start crossing range (straight and hanging) for 25 seeds', () => {
  for (const [id, l] of Object.entries(LEVELS)) {
    ok(JSON.stringify(scramble(l, 42)) === JSON.stringify(scramble(l, 42)), `${id} deterministic`);
    for (let seed = 1; seed <= 25; seed++) {
      const s = scramble(l, seed);
      for (const p of l.pins) ok(dist(s[p], l.nodes[p]) < 1e-6, `${id} pin ${p} moved`);
      for (const p of s) ok(p[0] >= 0 && p[0] <= BOARD.w && p[1] >= 0 && p[1] <= BOARD.h, `${id} on board`);
      const c = straightCrossings(s, l.edges);
      ok(c >= l.crossings[0] && c <= l.crossings[1], `${id} seed ${seed}: ${c} crossings`);
      const h = hangingCrossings(l, s);
      ok(h >= l.crossings[0] && h <= l.crossings[1], `${id} seed ${seed}: ${h} crossings on the hanging rope`);
    }
  }
});

test('fold scramble keeps every rope length; shuffle only lengthens what the start needs', () => {
  for (const l of [EASY, NORMAL]) {
    const s = scramble(l, 7);
    l.edges.forEach(([a, b]) => ok(Math.abs(dist(s[a], s[b]) - dist(l.nodes[a], l.nodes[b])) < 1e-6, 'length kept'));
  }
  const s = scramble(HARD, 7), L = ropeLengths(HARD, s);
  HARD.edges.forEach(([a, b], i) => ok(L[i] >= dist(s[a], s[b]) && L[i] >= dist(HARD.nodes[a], HARD.nodes[b]) * (1 + HARD.slack) - 1e-6, 'fits start and solved'));
});

test('solvable: every solved layout hangs with zero crossings on the simulated rope', () => {
  for (const [id, l] of Object.entries(LEVELS)) for (const seed of [1, 2, 3, 9]) ok(solvedHangsClear(l, scramble(l, seed)), `${id} seed ${seed}`);
});

test('rope sags when slack and is straight only at full length', () => {
  const s = new RopeSim(pair(0.2), [[300, 300], [700, 300]]);
  settle(s);
  const mid = s.ropes[0].ys[Math.floor(s.ropes[0].ys.length / 2)];
  ok(mid > 300 + 60, `slack rope sags (mid y ${mid.toFixed(1)})`);
  // 98 % of full length: still a visible sag (no early tightening)
  s.moveNode(1, 300 + s.lengths[0] * 0.98, 300);
  settle(s, 120);
  const mid98 = s.ropes[0].ys[Math.floor(s.ropes[0].ys.length / 2)];
  ok(mid98 > 300 + 15, `98 % rope still sags (mid y ${mid98.toFixed(1)})`);
  // pull to full length: the rope goes straight
  s.moveNode(1, 300 + s.lengths[0], 300);
  settle(s, 60);
  const mid2 = s.ropes[0].ys[Math.floor(s.ropes[0].ys.length / 2)];
  ok(Math.abs(mid2 - 300) < 6, `taut rope is straight (mid y ${mid2.toFixed(1)})`);
  ok(Math.abs(s.tension(0) - 1) < 0.01, 'tension 1 at full length');
});

test('rope never tightens by itself: still points keep their distance and slack', () => {
  const l = pair(0.25);
  const s = new RopeSim(l, [[300, 300], [700, 300]]);
  const before = s.tension(0);
  settle(s, 600);
  ok(Math.abs(s.tension(0) - before) < 1e-9 && dist(s.pos[0], [300, 300]) < 1e-9 && dist(s.pos[1], [700, 300]) < 1e-9, 'points did not creep');
  const ys = Array.from(s.ropes[0].ys);
  ok(Math.max(...ys) > 380, 'still hanging after 10 s');
  // moving one point closer adds slack instead of tightening
  s.moveNode(1, 600, 320); settle(s, 120);
  ok(s.tension(0) < before && Math.max(...Array.from(s.ropes[0].ys)) > 380, 'closer = slacker');
});

test('a taut rope drags a free neighbour; a pinned neighbour stops the point at full length', () => {
  const free = new RopeSim(pair(0.1), [[300, 300], [700, 300]]);
  free.moveNode(1, 900, 300);
  ok(free.pos[1][0] > 899 && free.pos[0][0] > 300 + 50, 'neighbour pulled along');
  ok(dist(free.pos[0], free.pos[1]) <= free.lengths[0] + 1, 'never stretched');
  const pinned = new RopeSim({ ...pair(0.1), pins: [0] }, [[300, 300], [700, 300]]);
  pinned.moveNode(1, 950, 300);
  ok(dist(pinned.pos[0], [300, 300]) < 1e-9, 'pin stays');
  ok(Math.abs(dist(pinned.pos[0], pinned.pos[1]) - pinned.lengths[0]) < 1.5, 'stopped at full length');
  pinned.moveNode(0, 100, 100);
  ok(dist(pinned.pos[0], [300, 300]) < 1e-9, 'pinned point cannot be dragged');
});

test('random drags never stretch a rope past its length and never leave the board', () => {
  for (const l of [EASY, NORMAL, HARD]) {
    const s = new RopeSim(l, scramble(l, 3));
    let r = 12345;
    const rand = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let k = 0; k < 300; k++) {
      const i = Math.floor(rand() * l.nodes.length);
      s.moveNode(i, rand() * BOARD.w * 1.2 - 100, rand() * BOARD.h * 1.2 - 100);
      s.step();
      l.edges.forEach(([a, b], e) => ok(dist(s.pos[a], s.pos[b]) <= s.lengths[e] + 1, `${l.difficulty} rope ${e} overstretched`));
      for (const p of l.pins) ok(dist(s.pos[p], l.nodes[p]) < 1e-9, 'pin moved');
      for (const p of s.pos) ok(p[0] >= 0 && p[0] <= BOARD.w && p[1] >= 0 && p[1] <= BOARD.h, 'off board');
    }
  }
});

test('crossings are counted on the simulated rope; dragging to the solved spots clears every level', () => {
  for (const l of [EASY, NORMAL, HARD]) {
    const s = new RopeSim(l, scramble(l, 5));
    settle(s, 90);
    ok(s.crossings().count > 0, `${l.difficulty} starts tangled`);
    solveByDrag(s, l);
    settle(s);
    ok(s.crossings().count === 0, `${l.difficulty} cleared (${s.crossings().count} left)`);
    ok(s.hookReached(), `${l.difficulty} hook`);
  }
  const lines: Pt[][] = [[[0, 0], [4, 4], [10, 10]], [[0, 10], [10, 0]], [[20, 0], [30, 0]]];
  const c = polylineCrossings(lines, [[0, 1], [2, 3], [4, 5]]);
  ok(c.count === 1 && c.edges.has(0) && c.edges.has(1) && !c.edges.has(2) && Math.abs(c.points[0][0] - 5) < 1e-6, 'polyline pair');
});

test('hook: near the target counts as near, only the exact spot hooks; levels without a hook are always hooked', () => {
  const s = new RopeSim(EASY, EASY.nodes);
  ok(s.hookReached(), 'solved layout is hooked');
  const h = EASY.hook!;
  s.moveNode(h, EASY.nodes[h][0] + 80, EASY.nodes[h][1]);
  ok(!s.hookReached() && s.hookNear(), 'near, not hooked');
  ok(new RopeSim(NORMAL, scramble(NORMAL, 1)).hookReached(), 'normal has no free hook');
});

test('hints: the crossing free point and its solved spot; none when solved; budgets', () => {
  const s = new RopeSim(NORMAL, scramble(NORMAL, 2));
  settle(s, 60);
  const c = s.crossings();
  const h = hintFor(NORMAL, s.pos, c.edges);
  ok(!!h && !NORMAL.pins.includes(h.node) && dist(h.to, NORMAL.nodes[h.node]) === 0, 'hint picks a free point');
  ok(NORMAL.edges.some(([a, b], i) => (a === h!.node || b === h!.node) && c.edges.has(i)), 'hinted point is on a crossing rope');
  ok(hintFor(NORMAL, NORMAL.nodes, new Set()) === null, 'no hint when solved');
  ok(hintsLeft(EASY, 50) === Infinity && hintsLeft(NORMAL, 1) === 1 && hintsLeft(NORMAL, 3) === 0 && hintsLeft(HARD, 0) === 0, 'budgets');
});

test('result: no stars, counts and fixed reveal only on a win', () => {
  const r = knotResult('lab', { ...lab, reveal: { kind: 'number', value: 26 } }, { level: 'easy6', def: EASY, won: true, startCrossings: 3, moves: 5, hints: 1, rearranged: 2, ms: 1234.4 });
  ok(r.won && r.points === 6 && r.difficulty === 'easy' && r.moves === 5 && r.rearranged === 2 && r.ms === 1234, 'fields');
  ok(!('stars' in r), 'no stars (GDP §8)');
  ok(r.reveal?.kind === 'number', 'reveal on win');
  ok(knotResult('lab', { ...lab, reveal: { kind: 'number', value: 26 } }, { level: 'easy6', def: EASY, won: false, startCrossings: 3, moves: 0, hints: 0, rearranged: 0, ms: 0 }).reveal === null, 'no reveal otherwise');
});

test('frame cost: hard level physics + crossings stay far under a 60 fps frame', () => {
  const s = new RopeSim(HARD, scramble(HARD, 4));
  const t0 = performance.now();
  for (let i = 0; i < 600; i++) { if (i % 2) s.moveNode(5, 300 + (i % 200), 500); s.step(); s.crossings(); }
  const per = (performance.now() - t0) / 600;
  console.log(`  hard frame cost ${per.toFixed(3)} ms`);
  ok(per < 2, `per frame ${per.toFixed(3)} ms`);
});

test('first clear: an untangled, hooked rope grants first-clear:knot-untangle once', () => {
  const state = { list: [] as string[] };
  const store: FirstClearStore = { has: (id) => state.list.includes(id), add: (g) => { state.list = withFirstClear(state.list, g.game).achievements; } };
  setFirstClearStore(store);
  ok(recordClear(GAME_ID, false) === null, 'no win, no grant');
  ok(recordClear(GAME_ID, true)?.achievementId === 'first-clear:knot-untangle', 'granted');
  ok(peekFirstClearPage()?.game === 'knot-untangle' && takeFirstClearPage() !== null && peekFirstClearPage() === null, 'page once');
  ok(recordClear(GAME_ID, true) === null && state.list.length === 1, 'second clear grants nothing');
  setFirstClearStore(null);
});

if (failed) { console.error(`knotUntangle: ${failed} failed`); process.exitCode = 1; } else console.log('knotUntangle ok');
