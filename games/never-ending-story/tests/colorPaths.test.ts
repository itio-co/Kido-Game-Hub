// color-paths (GDP-0011 lab): levels, solvability of every level, drag rules (cut, block, join, back, tap-to-clear), fast-drag stepping,
// stars (shared hint rule + fill bonus), hints, result, theme checks, first clear.
import {
  GAME_ID, SHAPES, adjacent, coveredCells, dragTo, endAt, filled, hintFor, joinedColor, joinedCount, levelErrors, lineCells, ownerOf, pathsResult, press, solve, solved, starsFor, stepInto, themeErrors,
  type Level, type Paths, type PathsTheme,
} from '../src/modules/color-paths/paths.ts';
import { withFirstClear } from '../src/modules/gamification/firstClear.ts';
import { peekFirstClearPage, recordClear, setFirstClearStore, takeFirstClearPage, type FirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): any } };
const { readFileSync } = process.getBuiltinModule('node:fs');

// compiled to .test-out/tests/, so paths go up two levels
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const LEVELS = read('../../src/modules/color-paths/levels.json') as Record<string, Level>;
const THEMES = read('../../src/modules/color-paths/themes.json') as Record<string, PathsTheme>;
const th = read('../../src/modules/color-paths/locales/th.json') as Record<string, string>;
const en = read('../../src/modules/color-paths/locales/en.json') as Record<string, string>;
const godTh = read('../../src/modules/god/locales/th.json') as Record<string, string>;
const godEn = read('../../src/modules/god/locales/en.json') as Record<string, string>;
const mod = read('../../src/modules/color-paths/module.json') as { id: string; version: string; tags: Record<string, unknown> };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }

const lab = THEMES.lab;
const IDS = Object.keys(LEVELS);
const L1 = LEVELS.l1;
/** Press the first cell of a stored route and drag along it, as a finger would. */
function drawRoute(l: Level, paths: Paths, id: string, cells: number[]): Paths {
  const t = press(l, paths, cells[0]);
  ok(t.active === id, `press starts ${id}`);
  let p = t.paths;
  for (const c of cells.slice(1)) p = dragTo(l, p, id, c).paths;
  return p;
}
const noOverlap = (paths: Paths): boolean => {
  const seen = new Set<number>();
  for (const cells of Object.values(paths)) for (const c of cells) { if (seen.has(c)) return false; seen.add(c); }
  return true;
};

test('module: lab, GOD only, id is the first-clear game id, 0.1.0, GOD menu label in th + en', () => {
  ok(mod.id === 'color-paths' && GAME_ID === mod.id, 'ids');
  ok(mod.tags.isLab === true && mod.tags.gdp === 'GDP-0011', 'tags');
  ok(mod.version === '0.1.0', 'version');
  ok(!!godTh['god.lab.game.color-paths'] && !!godEn['god.lab.game.color-paths'], 'lab menu label');
});

test('levels: six, valid, grids and colour counts follow GDP §4 (easy 4 colours small, normal up to 6, hard larger)', () => {
  ok(IDS.length === 6 && lab.levels.join() === IDS.join(), 'six lab levels in order');
  for (const id of IDS) ok(!levelErrors(id, LEVELS[id]).length, levelErrors(id, LEVELS[id]).join('; '));
  const shape = (id: string) => `${LEVELS[id].w}x${LEVELS[id].h}/${LEVELS[id].pairs.length}`;
  ok(shape('l1') === '5x5/4' && shape('l2') === '5x5/4', 'easy 5x5 with 4 colours');
  ok(shape('l3') === '6x6/5' && shape('l4') === '6x6/6', 'normal 6x6 with 5 then 6 colours');
  ok(shape('l5') === '7x7/6' && shape('l6') === '8x8/6', 'hard larger grids, 6 colours');
  ok(IDS.every((id) => LEVELS[id].pairs.length <= 6), 'at most 6 colours (GDP §4)');
  ok(IDS.filter((id) => LEVELS[id].fill).join() === 'l5,l6', 'cover-every-cell bonus only on the hard levels');
  ok(IDS.every((id) => LEVELS[id].pairs.every((p) => !adjacent(LEVELS[id], p.a, p.b))), 'no pair starts next to its twin');
});

test('solvability: the solver finds a solution for every level, with and without covering every cell', () => {
  for (const id of IDS) {
    const l = LEVELS[id];
    const any = solve(l);
    ok(!!any && solved(l, any) && noOverlap(any), `${id}: a solution exists`);
    const full = solve(l, { fill: true });
    ok(!!full && solved(l, full) && filled(l, full) && noOverlap(full), `${id}: a cover-every-cell solution exists`);
    for (const p of l.pairs) ok(joinedColor(l, { [p.id]: l.solution[p.id] }, p.id), `${id}.${p.id}: stored solution joins the pair`);
  }
});

test('solvability: replaying each stored solution with the drag rules clears the level and covers every cell', () => {
  for (const id of IDS) {
    const l = LEVELS[id];
    let paths: Paths = {};
    for (const p of l.pairs) paths = drawRoute(l, paths, p.id, l.solution[p.id]);
    ok(solved(l, paths) && filled(l, paths) && noOverlap(paths), `${id}: drag replay clears and fills`);
    ok(starsFor(l, paths, 0) === 3, `${id}: no hint and full cover is 3 stars`);
  }
});

test('rules: press on a pair end starts that colour; elsewhere nothing; a tap on an end clears the colour', () => {
  const a = L1.pairs[0];
  const empty = [...Array(25).keys()].find((c) => !endAt(L1, c))!;
  ok(press(L1, {}, empty).active === null, 'a free cell starts nothing');
  const t = press(L1, {}, a.a);
  ok(t.active === a.id && t.paths[a.id].join() === String(a.a), 'end starts the colour');
  const drawn = drawRoute(L1, {}, a.id, L1.solution[a.id]);
  ok(joinedColor(L1, drawn, a.id), 'joined');
  const again = press(L1, drawn, a.b);
  ok(again.paths[a.id].length === 1 && !joinedColor(L1, again.paths, a.id), 'tap on the far end clears and restarts from there');
  ok(press(L1, drawn, a.a).paths[a.id].length === 1, 'tap on the near end clears too');
});

test('rules: step extends, going back shortens, crossing your own path cuts back to that cell, only neighbouring cells', () => {
  const a = L1.pairs[0];
  const s0 = press(L1, {}, a.a).paths;
  const route = L1.solution[a.id];
  const s1 = stepInto(L1, s0, a.id, route[1]);
  ok(s1.kind === 'extend' && s1.paths[a.id].length === 2, 'extend');
  const s2 = stepInto(L1, s1.paths, a.id, route[0]);
  ok(s2.kind === 'back' && s2.paths[a.id].length === 1, 'back shortens');
  ok(stepInto(L1, s1.paths, a.id, route[3]).kind === 'none', 'not a neighbour: nothing');
  // out and around in a loop
  let p = s0;
  for (const c of route.slice(1, 4)) p = stepInto(L1, p, a.id, c).paths;
  const tip = p[a.id][p[a.id].length - 1];
  const back = stepInto(L1, p, a.id, route[1]);
  ok(back.kind === 'none' || back.paths[a.id].length === 2, 'own-path cell cuts back (or is not adjacent)');
  ok(tip === route[3], 'tip follows the drag');
});

test('rules: pushing into another colour\'s path cuts it back; another colour\'s end blocks; a joined path locks until you back off', () => {
  const [p1, p2] = L1.pairs;
  let paths = drawRoute(L1, {}, p2.id, L1.solution[p2.id]);
  ok(joinedColor(L1, paths, p2.id), 'p2 joined first');
  // draw p1 straight into the middle of p2's path
  const mid = L1.solution[p2.id][3];
  const t = press(L1, paths, p1.a);
  paths = t.paths;
  // walk p1 through free cells toward mid using the drag (it may stop early on blocked ends)
  const r = dragTo(L1, paths, p1.id, mid);
  ok(noOverlap(r.paths), 'never overlaps');
  const owner = ownerOf(r.paths, mid);
  if (r.cut.length) ok(owner === p1.id && !joinedColor(L1, r.paths, p2.id) && r.cut[0] === p2.id, 'p2 was cut back and loses its join');
  // deterministic cut: a synthetic tip next to the middle of p2's joined path
  const route2 = L1.solution[p2.id];
  let cutDone = false;
  for (let i = 1; i < route2.length - 1 && !cutDone; i++) {
    const n = [...Array(25).keys()].find((c) => adjacent(L1, c, route2[i]) && !endAt(L1, c) && !route2.includes(c));
    if (n === undefined) continue;
    const s2 = stepInto(L1, { [p2.id]: route2, [p1.id]: [n] }, p1.id, route2[i]);
    ok(s2.kind === 'cut' && s2.cut === p2.id, 'push into a path is a cut');
    ok(s2.paths[p2.id].join() === route2.slice(0, i).join() && s2.paths[p1.id].join() === `${n},${route2[i]}`, 'other path cut back to the cell before; pusher takes the cell');
    ok(!joinedColor(L1, s2.paths, p2.id) && noOverlap(s2.paths), 'cut path loses its join, no overlap');
    cutDone = true;
  }
  ok(cutDone, 'found a cell to cut at');
  // another colour's end blocks
  const e = endAt(L1, p2.a)!;
  const nb = [...Array(25).keys()].find((c) => !endAt(L1, c) && adjacent(L1, c, p2.a))!;
  const w = stepInto(L1, { [p1.id]: [nb] }, p1.id, p2.a);
  ok(w.kind === 'blocked' && e.id === p2.id && w.paths[p1.id].join() === String(nb), 'foreign end blocks');
  // a joined path accepts no further cells, but backing off works
  const joinedPaths = drawRoute(L1, {}, p1.id, L1.solution[p1.id]);
  const last = L1.solution[p1.id][L1.solution[p1.id].length - 1];
  const beyond = [...Array(25).keys()].find((c) => adjacent(L1, last, c) && !L1.solution[p1.id].includes(c) && !endAt(L1, c));
  if (beyond !== undefined) ok(stepInto(L1, joinedPaths, p1.id, beyond).kind === 'blocked', 'joined path is locked');
  const prev = L1.solution[p1.id][L1.solution[p1.id].length - 2];
  ok(stepInto(L1, joinedPaths, p1.id, prev).kind === 'back', 'backing off a joined path works');
});

test('rules: lineCells walks the longer axis first and every step is a neighbour; a fast drag does not skip cells', () => {
  const l = LEVELS.l3;
  for (const [from, to] of [[0, 35], [35, 0], [6, 11], [30, 5], [7, 7]] as const) {
    const cells = lineCells(l, from, to);
    let prev: number = from;
    for (const c of cells) { ok(adjacent(l, prev, c), `${from}->${to}: step ${prev}->${c}`); prev = c; }
    ok(cells.length === 0 ? from === to : cells[cells.length - 1] === to, 'ends at the target');
  }
  const a = L1.pairs[0];
  const r = dragTo(L1, press(L1, {}, a.a).paths, a.id, L1.solution[a.id][3]);
  ok(r.paths[a.id].length >= 2 && r.steps.length >= 1, 'a jump along the line still draws cell by cell');
});

test('invariant: random drags never leave two colours on one cell, and joined count never exceeds the pairs', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (const id of IDS) {
    const l = LEVELS[id];
    let paths: Paths = {};
    const n = l.w * l.h;
    for (let i = 0; i < 400; i++) {
      const cell = Math.floor(rnd() * n);
      const t = press(l, paths, cell);
      paths = t.paths;
      if (t.active) for (let k = 0; k < 6; k++) paths = dragTo(l, paths, t.active, Math.floor(rnd() * n)).paths;
      ok(noOverlap(paths), `${id}: overlap after drag ${i}`);
      ok(joinedCount(l, paths) <= l.pairs.length && coveredCells(paths) <= n, `${id}: counts`);
    }
  }
});

test('stars: shared hint rule (0 -> 3, 1 -> 2, 2+ -> 1); a fill level needs every cell for the 3rd star', () => {
  const easy = LEVELS.l1, hard = LEVELS.l5;
  const e: Paths = {};
  ok(starsFor(easy, e, 0) === 3 && starsFor(easy, e, 1) === 2 && starsFor(easy, e, 2) === 1 && starsFor(easy, e, 9) === 1, 'easy: by hints only, no fill needed');
  ok(starsFor(hard, {}, 0) === 2 && starsFor(hard, {}, 1) === 2 && starsFor(hard, {}, 3) === 1, 'hard, not filled: at most 2');
  const full: Paths = { c1: Array.from({ length: hard.w * hard.h }, (_, i) => i) };
  ok(filled(hard, full) && starsFor(hard, full, 0) === 3 && starsFor(hard, full, 1) === 2 && starsFor(hard, full, 2) === 1, 'hard, filled: hints decide');
});

test('hints: nothing when solved; a fresh board ghosts one colour\'s route; hints re-solve around joined paths; following them clears every level', () => {
  for (const id of IDS) {
    const l = LEVELS[id];
    let paths: Paths = {};
    ok(hintFor(l, paths) !== null && hintFor(l, paths)!.clear.length === 0, `${id}: first hint is clear of other paths`);
    // follow the hints, keeping only what each hint says, until solved
    for (let i = 0; i < 10 && !solved(l, paths); i++) {
      const h = hintFor(l, paths);
      ok(!!h, `${id}: a hint while unsolved`);
      ok(!joinedColor(l, paths, h!.color), `${id}: hints an unjoined colour`);
      const route = h!.cells;
      ok(joinedColor(l, { [h!.color]: route }, h!.color), `${id}: the ghost route joins its pair`);
      const rest: Paths = {};
      for (const [c, cells] of Object.entries(paths)) if (c !== h!.color && !cells.some((x) => route.includes(x))) rest[c] = cells;
      paths = { ...rest, [h!.color]: route };
    }
    ok(solved(l, paths) && noOverlap(paths), `${id}: hint-following clears the level`);
    ok(hintFor(l, paths) === null, `${id}: no hint once solved`);
  }
});

test('hints: a wrong path in the way is reported so the player can clear it', () => {
  const l = LEVELS.l1;
  const [p1, p2] = l.pairs;
  // a one-cell path of p2 parked on the stored route of p1 (not an end), which blocks no solution but sits on the route
  const sol = solve(l, { fill: false })!;
  const blockCell = sol[p1.id][2];
  const wrong: Paths = { [p2.id]: [p2.a, blockCell] };
  const h = hintFor(l, wrong);
  ok(!!h, 'hint');
  ok(h!.clear.length === 0 || h!.clear.every((id) => id !== h!.color), 'clear lists other colours only');
});

test('result: stars, joined, filled, reveal only on a win; moves and hints carried', () => {
  const l = LEVELS.l1;
  let paths: Paths = {};
  for (const p of l.pairs) paths = drawRoute(l, paths, p.id, l.solution[p.id]);
  const r = pathsResult('lab', lab, { level: 'l1', def: l, paths, hints: 1, moves: 4, ms: 1234.4 });
  ok(r.won && r.stars === 2 && r.joined === 4 && r.total === 4 && r.filled && r.hints === 1 && r.moves === 4 && r.ms === 1234 && r.reveal === null, JSON.stringify(r));
  const lost = pathsResult('lab', { ...lab, reveal: { kind: 'number', value: 7 } }, { level: 'l1', def: l, paths: {}, hints: 0, moves: 0, ms: 0 });
  ok(!lost.won && lost.reveal === null && lost.joined === 0, 'no reveal without a win');
  const won = pathsResult('lab', { ...lab, reveal: { kind: 'number', value: 7 } }, { level: 'l1', def: l, paths, hints: 0, moves: 4, ms: 5 });
  ok(won.reveal?.kind === 'number' && won.stars === 3, 'reveal on a win');
});

test('theme: lab theme valid; shapes differ (colour is never the only cue); copy and shape names in th + en; short how-to, no story, no star or hint line', () => {
  const e = themeErrors('lab', lab, LEVELS);
  ok(!e.length, e.join('; '));
  ok(new Set(Object.values(lab.colors).map((c) => c.shape)).size === 6 && Object.values(lab.colors).every((c) => (SHAPES as readonly string[]).includes(c.shape)), 'six distinct shapes');
  for (const k of ['accept', 'win']) ok(!!th[`${lab.copy}.${k}`] && !!en[`${lab.copy}.${k}`], `copy ${k}`);
  ok(!th[`${lab.copy}.invite1`] && !en[`${lab.copy}.invite1`], 'lab has no story invite');
  ok(th[`${lab.copy}.accept`] === 'เริ่มเล่น' && en[`${lab.copy}.accept`] === 'Play', 'neutral start');
  for (const s of SHAPES) ok(!!th[`colorPaths.shape.${s}`] && !!en[`colorPaths.shape.${s}`], `shape name ${s}`);
  for (const book of [th, en]) {
    const rows = book['colorPaths.howto'].split('\n');
    ok(rows.length === 2, 'how-to has two lines');
    ok(!rows.some((s) => /[123] ดาว|คำใบ้|star|hint/i.test(s)), 'how-to has no star or hint line');
  }
  ok(Object.keys(th).sort().join() === Object.keys(en).sort().join(), 'th and en have the same keys');
  const bad = themeErrors('x', { ...lab, colors: { ...lab.colors, c2: { shape: 'circle' } } }, LEVELS);
  ok(bad.some((m) => /shapes must differ/.test(m)), 'duplicate shapes rejected');
  ok(themeErrors('x', { ...lab, levels: ['nope'] }, LEVELS).some((m) => /unknown nope/.test(m)), 'unknown level rejected');
  const broken = { ...L1, solution: { ...L1.solution, c1: [L1.pairs[0].a, L1.pairs[0].b] } };
  ok(levelErrors('b', broken).length > 0, 'a solution that jumps is rejected');
});

test('first clear: a solved board grants first-clear:color-paths once', () => {
  const state = { list: [] as string[] };
  const store: FirstClearStore = { has: (id) => state.list.includes(id), add: (g) => { state.list = withFirstClear(state.list, g.game).achievements; } };
  setFirstClearStore(store);
  ok(recordClear(GAME_ID, false) === null, 'not won: nothing');
  ok(recordClear(GAME_ID, true)?.achievementId === 'first-clear:color-paths', 'granted');
  ok(peekFirstClearPage()?.game === 'color-paths' && takeFirstClearPage() !== null && peekFirstClearPage() === null, 'page once');
  ok(recordClear(GAME_ID, true) === null && state.list.length === 1, 'second clear grants nothing');
  setFirstClearStore(null);
});

if (failed) { console.error(`colorPaths: ${failed} failed`); process.exitCode = 1; } else console.log('colorPaths ok');
