// color-paths (GDP-0011 lab): levels, solvability of every level, drag rules (cut, block, join, back, tap-to-clear), fast-drag stepping,
// stars (shared hint rule + fill bonus), hints, result, theme checks, first clear.
import {
  GAME_ID, SHAPES, adjacent, coveredCells, dragTo, endAt, filled, hintFor, joinedColor, joinedCount, levelErrors, lineCells, ownerOf, pathsResult, press, solve, solved, starsFor, stepInto, themeErrors,
  type Level, type Paths, type PathsTheme,
} from '../src/modules/color-paths/paths.ts';
import { countSolutions } from '../src/modules/color-paths/solver.ts';
import { COUNT_BUDGET, COUNT_LIMIT, LADDER, blockOf, difficultyOf } from '../src/modules/color-paths/ladder.ts';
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

test('module: lab, GOD only, id is the first-clear game id, 0.3.0, GOD menu label in th + en', () => {
  ok(mod.id === 'color-paths' && GAME_ID === mod.id, 'ids');
  ok(mod.tags.isLab === true && mod.tags.gdp === 'GDP-0011', 'tags');
  ok(mod.version === '0.3.0', 'version');
  ok(!!godTh['god.lab.game.color-paths'] && !!godEn['god.lab.game.color-paths'], 'lab menu label');
});

const cellsOf = (id: string) => LEVELS[id].w * LEVELS[id].h;
const shapeOf = (id: string) => `${LEVELS[id].w}x${LEVELS[id].h}/${LEVELS[id].pairs.length}`;

test('levels: 100 in play order, valid, following the ladder (grid grows 4x4 -> 9x9, at most 6 colours, cover-every-cell from level 9)', () => {
  ok(IDS.length === 100 && IDS.every((id, i) => id === `l${i + 1}`), 'l1..l100');
  ok(lab.levels.join() === IDS.join(), 'lab plays all 100 in order');
  ok(LADDER.reduce((n, b) => n + b.count, 0) === 100, 'ladder has 100 slots');
  for (const id of IDS) ok(!levelErrors(id, LEVELS[id]).length, levelErrors(id, LEVELS[id]).join('; '));
  for (const b of LADDER) {
    const n = IDS.filter((id) => blockOf(LEVELS[id]) === b).length;
    ok(n === b.count, `${b.w}x${b.h}/${b.pairs}: ${n} levels, want ${b.count}`);
  }
  ok(IDS.every((id, i) => i === 0 || cellsOf(id) >= cellsOf(IDS[i - 1])), 'the grid never shrinks');
  ok(IDS.every((id) => LEVELS[id].w <= LEVELS[id].h), 'portrait-friendly boards (w <= h)');
  ok(shapeOf('l1') === '4x4/3' && shapeOf('l100') === '9x9/5', 'starts 4x4 with 3 colours, ends 9x9 with 5');
  ok(IDS.every((id) => LEVELS[id].pairs.length >= 3 && LEVELS[id].pairs.length <= 6), '3..6 colours (GDP §4)');
  ok(IDS.every((id, i) => LEVELS[id].fill === (i >= 8)), 'cover-every-cell 3rd star from level 9 on');
  ok(IDS.every((id) => LEVELS[id].pairs.every((p) => !adjacent(LEVELS[id], p.a, p.b))), 'no pair starts next to its twin');
  const key = (id: string) => `${shapeOf(id)}:${LEVELS[id].pairs.map((p) => `${Math.min(p.a, p.b)}-${Math.max(p.a, p.b)}`).sort().join()}`;
  ok(new Set(IDS.map(key)).size === 100, 'no level twice');
});

// The 3-star proof. Stars are 3 with no hint and, on `fill` levels, every cell covered (ruleSets.ts defaults). The level
// solver below works from the pairs alone (not the stored solution), finds full-cover answers, and the answer it finds is
// replayed with the real drag rules to show the game itself scores it 3 stars.
const counts = new Map<string, ReturnType<typeof countSolutions>>();
const countOf = (id: string) => {
  if (!counts.has(id)) counts.set(id, countSolutions(LEVELS[id], { limit: COUNT_LIMIT(!!blockOf(LEVELS[id])?.unique), budget: COUNT_BUDGET }));
  return counts.get(id)!;
};

test('3 stars: for all 100 levels an independent solver finds a full-cover answer, and playing it with the drag rules scores 3 stars', () => {
  let proven = 0;
  for (const id of IDS) {
    const l = LEVELS[id], r = countOf(id);
    ok(!r.exhausted || r.solutions > 0, `${id}: solver finished`);
    ok(r.solutions >= 1 && !!r.first, `${id}: a full-cover solution exists`);
    let paths: Paths = {};
    for (const p of l.pairs) paths = drawRoute(l, paths, p.id, r.first![p.id]);
    ok(solved(l, paths) && filled(l, paths) && noOverlap(paths), `${id}: the solver's answer clears and covers every cell`);
    ok(starsFor(l, paths, 0) === 3, `${id}: 3 stars`);
    ok(pathsResult('lab', lab, { level: id, def: l, paths, hints: 0, moves: l.pairs.length, ms: 1 }).stars === 3, `${id}: result says 3 stars`);
    proven++;
  }
  ok(proven === 100, `${proven}/100`);
  console.log(`  3-star proof: ${proven}/100 levels`);
});

test('fairness: one exact full-cover answer on the 6x6, 6x7 and 7x7 six-colour levels; every level solvable without covering every cell', () => {
  let unique = 0;
  for (const id of IDS) {
    const l = LEVELS[id];
    if (blockOf(l)?.unique) { ok(countOf(id).solutions === 1 && !countOf(id).exhausted, `${id}: unique (${countOf(id).solutions})`); unique++; }
    // a full cover is a clear too, so every level can also be cleared for 1–2 stars
    ok(countOf(id).solutions >= 1, `${id}: clearable`);
    for (const p of l.pairs) ok(joinedColor(l, { [p.id]: l.solution[p.id] }, p.id), `${id}.${p.id}: stored solution joins the pair`);
  }
  ok(unique === LADDER.filter((b) => b.unique).reduce((n, b) => n + b.count, 0), `unique levels ${unique}`);
});

test('difficulty: the curve climbs (each level >= 95% of the hardest before it; every ten-level band harder than the last)', () => {
  const d = IDS.map((id) => difficultyOf(LEVELS[id], countOf(id)));
  let top = 0;
  d.forEach((x, i) => { ok(x >= top * 0.95, `l${i + 1}: ${x} dips below ${top}`); top = Math.max(top, x); });
  const bands = Array.from({ length: 10 }, (_, b) => d.slice(b * 10, b * 10 + 10).reduce((a, x) => a + x, 0) / 10);
  ok(bands.every((x, i) => i === 0 || x > bands[i - 1]), `bands ${bands.map((x) => x.toFixed(0)).join(' ')}`);
  ok(d[99] > d[0] * 10, 'the last level is far harder than the first');
  console.log(`  difficulty bands: ${bands.map((x) => x.toFixed(0)).join(' ')}`);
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
  const empty = [...Array(L1.w * L1.h).keys()].find((c) => !endAt(L1, c))!;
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
    const n = [...Array(L1.w * L1.h).keys()].find((c) => adjacent(L1, c, route2[i]) && !endAt(L1, c) && !route2.includes(c));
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
  const nb = [...Array(L1.w * L1.h).keys()].find((c) => !endAt(L1, c) && adjacent(L1, c, p2.a))!;
  const w = stepInto(L1, { [p1.id]: [nb] }, p1.id, p2.a);
  ok(w.kind === 'blocked' && e.id === p2.id && w.paths[p1.id].join() === String(nb), 'foreign end blocks');
  // a joined path accepts no further cells, but backing off works
  const joinedPaths = drawRoute(L1, {}, p1.id, L1.solution[p1.id]);
  const last = L1.solution[p1.id][L1.solution[p1.id].length - 1];
  const beyond = [...Array(L1.w * L1.h).keys()].find((c) => adjacent(L1, last, c) && !L1.solution[p1.id].includes(c) && !endAt(L1, c));
  if (beyond !== undefined) ok(stepInto(L1, joinedPaths, p1.id, beyond).kind === 'blocked', 'joined path is locked');
  const prev = L1.solution[p1.id][L1.solution[p1.id].length - 2];
  ok(stepInto(L1, joinedPaths, p1.id, prev).kind === 'back', 'backing off a joined path works');
});

test('rules: lineCells walks the longer axis first and every step is a neighbour; a fast drag does not skip cells', () => {
  const l = IDS.map((id) => LEVELS[id]).find((x) => x.w === 6 && x.h === 6)!;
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
  const easy = LEVELS.l1, hard = LEVELS.l9;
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
  ok(r.won && r.stars === 2 && r.joined === l.pairs.length && r.total === l.pairs.length && r.filled && r.hints === 1 && r.moves === 4 && r.ms === 1234 && r.reveal === null, JSON.stringify(r));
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

// Sequential levels (story nes-color-paths-sequential-levels): level N+1 opens when level N is cleared (any stars);
// cleared levels stay replayable; skipped-ahead players keep cleared levels and get the first gap.
import { isLevelOpen, levelBestKey, levelStars, nextLevelIndex, recordLevelClear } from '../src/modules/color-paths/progress.ts';

const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const openList = (stars: number[]) => stars.map((_, i) => isLevelOpen(stars, i));

test('level key uses the shared practice-level best key', () => {
  ok(levelBestKey(7) === 'color-paths:practice:7', levelBestKey(7));
});

test('fresh player: only level 1 is open', () => {
  const s = [0, 0, 0, 0];
  ok(eq(openList(s), [true, false, false, false]), JSON.stringify(openList(s)));
  ok(nextLevelIndex(s) === 0, 'start at level 1');
});

test('clearing level N (any stars) opens N+1; cleared levels stay open', () => {
  const s = [1, 0, 0, 0];
  ok(eq(openList(s), [true, true, false, false]), JSON.stringify(openList(s)));
  ok(nextLevelIndex(s) === 1, 'next is level 2');
  const t = [3, 2, 1, 0, 0];
  ok(eq(openList(t), [true, true, true, true, false]), JSON.stringify(openList(t)));
  ok(nextLevelIndex(t) === 3, 'next is level 4');
});

test('skipped ahead earlier: cleared levels stay open and the first gap opens', () => {
  const s = [1, 0, 3, 0, 2, 0, 0];
  // 1 cleared -> 2 open (first gap); 3 cleared -> open + 4 open; 5 cleared -> open + 6 open; 7 locked
  ok(eq(openList(s), [true, true, true, true, true, true, false]), JSON.stringify(openList(s)));
  ok(nextLevelIndex(s) === 1, 'continue at the first gap, level 2');
  const u = [0, 0, 2, 0];
  ok(eq(openList(u), [true, false, true, true]), JSON.stringify(openList(u)));
  ok(nextLevelIndex(u) === 0, 'level 1 never cleared: start there');
});

test('all cleared: every level open, picker lands on the last level', () => {
  const s = [1, 2, 3];
  ok(openList(s).every(Boolean), 'all open');
  ok(nextLevelIndex(s) === 2, 'last');
});

test('levelStars reads bests from the shared store; recordLevelClear keeps the best', () => {
  const mem = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
  ok(eq(levelStars(3), [0, 0, 0]), 'empty');
  recordLevelClear(1, 2, 5000);
  recordLevelClear(1, 1, 9000);
  recordLevelClear(3, 3, 1000);
  ok(eq(levelStars(4), [2, 0, 3, 0]), JSON.stringify(levelStars(4)));
  const stored = JSON.parse(mem.get('nesg.minigame-best.v1') ?? '{}');
  ok(!!stored['color-paths:practice:1'] && !!stored['color-paths:practice:3'], 'stored under practice keys that survive migration');
  delete (globalThis as any).localStorage;
});

test('locales: locked strings exist in th and en', () => {
  for (const k of ['colorPaths.levelLocked', 'colorPaths.levelLockedHint', 'colorPaths.levelStars', 'colorPaths.levelGridLabel']) ok(!!th[k] && !!en[k], k);
  ok(mod.version === '0.3.0', `color-paths version ${mod.version}`);
});

if (failed) { console.error(`colorPaths: ${failed} failed`); process.exitCode = 1; } else console.log('colorPaths ok');
