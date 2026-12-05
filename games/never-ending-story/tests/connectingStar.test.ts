// connecting-star (GDP-0002 lab): puzzle data, snap, order-free check, extra-line rule, hints, stars, result, first clear.
import {
  BOARD, DIFFICULTIES, GAME_ID, addLine, buildBoard, checkLines, edgeKey, hintFor, nearestStar, puzzleErrors, removeLine, snapUnits,
  starResult, starsForHints, themeErrors, undoLine, type Puzzle, type StarTheme,
} from '../src/modules/connecting-star/puzzle.ts';
import { withFirstClear } from '../src/modules/gamification/firstClear.ts';
import { peekFirstClearPage, recordClear, setFirstClearStore, takeFirstClearPage, type FirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
import { starsFromHints } from '../src/modules/minigame-core/result.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): any } };
const { readFileSync } = process.getBuiltinModule('node:fs');

// compiled to .test-out/tests/, so paths go up two levels
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const PUZZLES = read('../../src/modules/connecting-star/constellations.json') as Record<string, Puzzle>;
const THEMES = read('../../src/modules/connecting-star/themes.json') as Record<string, StarTheme>;
const th = read('../../src/modules/connecting-star/locales/th.json') as Record<string, string>;
const en = read('../../src/modules/connecting-star/locales/en.json') as Record<string, string>;
const godTh = read('../../src/modules/god/locales/th.json') as Record<string, string>;
const mod = read('../../src/modules/connecting-star/module.json') as { id: string; version: string; tags: Record<string, unknown> };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }

const GDP_SET = ['cat', 'bird', 'fish', 'house', 'teapot', 'boat', 'ladle', 'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];
const LINES = ['invite1', 'invite2', 'accept', 'win', 'cardTitle'];
const lab = THEMES.lab;
const solve = (b: ReturnType<typeof buildBoard>) => b.edges.map(([a, c]) => edgeKey(a, c));

test('module: lab, GOD only, id is the first-clear game id, starts at 0.1.0', () => {
  ok(mod.id === 'connecting-star' && GAME_ID === mod.id, 'ids');
  ok(mod.tags.isLab === true && mod.tags.gdp === 'GDP-0002', 'tags');
  ok(mod.version === '0.1.0', 'version');
  ok(!!godTh['god.lab.game.connecting-star'], 'lab menu label');
});

test('GDP §9 first set: 7 things + 12 zodiac, all valid, all named in th and en', () => {
  ok(JSON.stringify(Object.keys(PUZZLES).sort()) === JSON.stringify([...GDP_SET].sort()), `set ${Object.keys(PUZZLES)}`);
  ok(Object.values(PUZZLES).filter((p) => p.group === 'zodiac').length === 12, '12 zodiac');
  for (const [id, p] of Object.entries(PUZZLES)) {
    const e = puzzleErrors(id, p);
    ok(e.length === 0, e.join('; '));
    ok(!!th[`connectingStar.c.${id}`] && !!en[`connectingStar.c.${id}`], `${id} name`);
    ok(!!th[`connectingStar.group.${p.group}`], `${id} group`);
  }
});

test('puzzleErrors catches bad data', () => {
  ok(puzzleErrors('x', { group: 'object', stars: [[100, 100], [150, 100], [500, 500]], edges: [[0, 2], [1, 2]] }).some((m) => m.includes('too close')), 'too close');
  ok(puzzleErrors('x', { group: 'object', stars: [[100, 100], [500, 500], [900, 900]], edges: [[0, 2], [0, 1]] }).some((m) => m.includes('sits on line')), 'star on a line');
  ok(puzzleErrors('x', { group: 'object', stars: [[100, 100], [500, 500], [900, 100]], edges: [[0, 1], [1, 0], [1, 7]] }).length >= 2, 'duplicate + bad ref');
  ok(puzzleErrors('x', { group: 'object', stars: [[100, 100], [500, 500], [900, 100]], edges: [[0, 1]] }).some((m) => m.includes('no line')), 'unused star');
  ok(puzzleErrors('x', { group: 'object', stars: [[10, 100], [500, 500], [900, 100]], edges: [[0, 1], [1, 2]] }).some((m) => m.includes('outside')), 'bounds');
});

test('themes are valid, ordered easy first, and have their lines', () => {
  for (const [id, theme] of Object.entries(THEMES)) {
    const e = themeErrors(id, theme, PUZZLES);
    ok(e.length === 0, e.join('; '));
    for (const k of LINES) ok(!!th[`${theme.copy}.${k}`] && !!en[`${theme.copy}.${k}`], `${id} ${k}`);
  }
  ok(PUZZLES[lab.puzzles[0]].group === 'object', 'lab opens on an easy thing');
  ok(lab.rules.easy.snapPx === 24 && lab.rules.normal.snapPx === 16 && lab.rules.hard.snapPx === 12, 'GDP §6 snap radii');
  ok(!lab.rules.easy.blockExtra && lab.rules.normal.blockExtra && lab.rules.hard.blockExtra, 'GDP §6 extra-line rule');
  ok(lab.rules.easy.decoys < lab.rules.normal.decoys && lab.rules.normal.decoys < lab.rules.hard.decoys, 'more decoys when harder');
  ok(lab.maxHints === 3 && lab.reveal === null, 'lab: 3 hints, no event reveal');
  ok(themeErrors('bad', { ...lab, puzzles: ['nope'], maxHints: 4, reveal: { kind: 'number', value: 1.5 } }, PUZZLES).length === 3, 'bad theme');
});

test('board: figure stars first, decoys deterministic and clear of the figure', () => {
  for (const id of Object.keys(PUZZLES)) {
    for (const d of DIFFICULTIES) {
      const n = lab.rules[d].decoys;
      const a = buildBoard(id, PUZZLES[id], n, lab.seed);
      const b = buildBoard(id, PUZZLES[id], n, lab.seed);
      ok(a.stars.length === PUZZLES[id].stars.length + n, `${id} ${d} decoys placed`);
      ok(JSON.stringify(a) === JSON.stringify(b), `${id} same sky every time`);
      ok(a.stars.slice(0, PUZZLES[id].stars.length).every((s, i) => s.figure && s.x === PUZZLES[id].stars[i][0]), 'figure first');
      for (const s of a.stars.filter((x) => !x.figure)) ok(s.x >= 60 && s.x <= BOARD - 60 && s.y >= 60 && s.y <= BOARD - 60, 'decoy in bounds');
    }
  }
});

test('snap: nearest star within the radius, px scale by board size', () => {
  const b = buildBoard('house', PUZZLES.house, 0, 1);
  ok(nearestStar(b, [510, 180], 30) === 0, 'near roof');
  ok(nearestStar(b, [560, 180], 30) === null, 'outside radius');
  ok(nearestStar(b, [255, 425], 30) === 1, 'nearest');
  ok(Math.round(snapUnits(24, 360)) === 67 && Math.round(snapUnits(12, 1000)) === 12, 'px to units');
  ok(snapUnits(2, 1000) === 10, 'finger floor 10px');
});

test('lines: order-free, no self/duplicate/unknown, undo and remove', () => {
  let l = addLine([], 2, 0, 5);
  l = addLine(l, 0, 2, 5);
  l = addLine(l, 3, 3, 5);
  l = addLine(l, 1, 9, 5);
  ok(l.length === 1 && l[0] === '0-2', `${l}`);
  l = addLine(l, 4, 1, 5);
  ok(undoLine(l).join() === '0-2' && removeLine(l, '0-2').join() === '1-4', 'undo/remove');
});

test('check: missing, extra blocks on normal/hard, passes with a note on easy; drawing order does not matter', () => {
  const b = buildBoard('fish', PUZZLES.fish, 5, lab.seed);
  const all = solve(b);
  ok(checkLines(b, all.slice(1), lab.rules.normal).status === 'missing', 'missing');
  const reversed = [...all].reverse().map((k) => k.split('-').reverse().join('-')).map((k) => { const [x, y] = k.split('-').map(Number); return edgeKey(x, y); });
  ok(checkLines(b, reversed, lab.rules.hard).status === 'solved', 'any order');
  const extra = addLine(all, 0, b.stars.length - 1, b.stars.length);
  const hard = checkLines(b, extra, lab.rules.hard);
  ok(hard.status === 'extra' && hard.extra === 1, 'hard: extra blocks');
  const easy = checkLines(b, extra, lab.rules.easy);
  ok(easy.status === 'solved' && easy.extra === 1, 'easy: extra passes, counted');
  const miss = checkLines(b, [], lab.rules.easy);
  ok(miss.status === 'missing' && miss.missing === PUZZLES.fish.edges.length, 'count missing');
});

test('hints (GDP §7): blink start star, draw one line, then outline; stars drop like other minigames', () => {
  const b = buildBoard('house', PUZZLES.house, 2, lab.seed);
  const h1 = hintFor(b, [], 1);
  ok(h1?.step === 1 && h1.star === b.edges[0][0], 'step 1');
  const h2 = hintFor(b, ['0-1'], 2);
  ok(h2?.step === 2 && h2.edge !== '0-1' && solve(b).includes(h2.edge), 'step 2 draws a missing answer line');
  ok(hintFor(b, solve(b), 3)?.step === 3, 'step 3 outline');
  ok(hintFor(b, solve(b), 1) === null && hintFor(b, [], 4) === null, 'nothing to hint / out of range');
  for (const n of [0, 1, 2, 3, 7]) ok(starsForHints(n) === starsFromHints(n), `stars for ${n} hints match minigame-core`);
});

test('result: a solved sky wins; stars from hints; reveal from the theme only', () => {
  const b = buildBoard('cat', PUZZLES.cat, 2, lab.seed);
  const solved = checkLines(b, solve(b), lab.rules.easy);
  const r = starResult('lab', lab, { puzzle: 'cat', difficulty: 'easy', hints: 1, ms: 12345.6, check: solved });
  ok(r.won && r.stars === 2 && r.ms === 12346 && r.reveal === null && r.extraLines === 0, JSON.stringify(r));
  const event: StarTheme = { ...lab, puzzles: ['leo'], reveal: { kind: 'image', src: 'case02/z08-star.webp', altKey: 'x' } };
  const fast = starResult('case', event, { puzzle: 'leo', difficulty: 'hard', hints: 0, ms: 1000, check: { status: 'solved', extra: 0 } });
  const slow = starResult('case', event, { puzzle: 'leo', difficulty: 'easy', hints: 3, ms: 900000, check: { status: 'solved', extra: 2 } });
  ok(JSON.stringify(fast.reveal) === JSON.stringify(slow.reveal) && fast.reveal?.kind === 'image', 'fixed reveal (GDP §8)');
  const lost = starResult('case', event, { puzzle: 'leo', difficulty: 'easy', hints: 0, ms: 1, check: { status: 'missing', missing: 1, extra: 0 } });
  ok(!lost.won && lost.reveal === null, 'no reveal before solving');
});

test('first clear: a solved sky grants first-clear:connecting-star once', () => {
  const state = { list: [] as string[] };
  const store: FirstClearStore = { has: (id) => state.list.includes(id), add: (g) => { state.list = withFirstClear(state.list, g.game).achievements; } };
  setFirstClearStore(store);
  ok(recordClear(GAME_ID, false) === null, 'not solved: nothing');
  const g = recordClear(GAME_ID, true);
  ok(g?.achievementId === 'first-clear:connecting-star', 'granted');
  ok(peekFirstClearPage()?.game === 'connecting-star' && takeFirstClearPage() !== null && peekFirstClearPage() === null, 'page once');
  ok(recordClear(GAME_ID, true) === null && state.list.length === 1, 'second clear grants nothing');
  setFirstClearStore(null);
});

if (failed) { console.error(`connectingStar: ${failed} failed`); process.exitCode = 1; } else console.log('connectingStar ok');
