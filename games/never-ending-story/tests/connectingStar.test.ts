// connecting-star (GDP-0002 lab): puzzle data, snap, order-free check, extra-line rule, hints, stars, result, first clear.
import {
  BOARD, DIFFICULTIES, GAME_ID, buildBoard, checkLines, drawLine, edgeKey, eulerTrail, hasEulerPath, hintFor, isConnected, nearestStar, oddVertices, onTrackLength,
  puzzleErrors, snapUnits, starResult, starsForHints, startStroke, strokeLines, themeErrors, undoStroke, wrongLines, type Puzzle, type StarTheme,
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
const LINES = ['accept', 'win', 'cardTitle'];
const lab = THEMES.lab;
const solve = (b: ReturnType<typeof buildBoard>) => b.edges.map(([a, c]) => edgeKey(a, c));
/** Draw a stroke star by star with the rule; throws if a line is refused. */
function draw(b: ReturnType<typeof buildBoard>, stars: number[]): number[] {
  let s: number[] = [];
  for (let i = 1; i < stars.length; i++) {
    const m = drawLine(s, stars[i - 1], stars[i], b.stars.length);
    if (!m.ok) throw new Error(`refused ${stars[i - 1]}-${stars[i]}: ${m.reason}`);
    s = m.stroke;
  }
  return s;
}

test('module: lab, GOD only, id is the first-clear game id, 0.3.2 (one-stroke rule; short how-to; God settings; sticker collections)', () => {
  ok(mod.id === 'connecting-star' && GAME_ID === mod.id, 'ids');
  ok(mod.tags.isLab === true && mod.tags.gdp === 'GDP-0002', 'tags');
  ok(mod.version === '0.3.2', 'version');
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
  ok(!th[`${lab.copy}.invite1`] && !en[`${lab.copy}.invite1`] && !th[`${lab.copy}.invite2`] && !en[`${lab.copy}.invite2`], 'lab has no story invite');
  ok(th[`${lab.copy}.accept`] === 'เริ่มเล่น' && en[`${lab.copy}.accept`] === 'Play', 'neutral start');
  const howtoTh = th['connectingStar.howto'].split('\n');
  const howtoEn = en['connectingStar.howto'].split('\n');
  ok(howtoTh.length === 2 && howtoTh.length === howtoEn.length, 'howto lines');
  ok(howtoTh[0] === 'ลากเส้นผ่านดาวทุกดวงในครั้งเดียว' && howtoTh[1] === 'ห้ามยกนิ้ว ห้ามลากทับเส้นเดิม', 'howto is the short Thai pair');
  ok(!howtoTh.some((s) => /[123] ดาว|คำใบ้|ไม่มีแพ้/.test(s)), 'howto has no star, hint or no-lose line');
  ok(JSON.stringify(Object.keys(th).sort()) === JSON.stringify(Object.keys(en).sort()), 'th/en keys');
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

test('one stroke: start anywhere, then every line starts at the end star', () => {
  ok(startStroke([], 3, 5).join() === '3' && startStroke([2], 3, 5).join() === '2' && startStroke([], 9, 5).length === 0, 'start once, known star only');
  const first = drawLine([], 2, 0, 5);
  ok(first.ok && first.stroke.join() === '2,0', 'any star starts');
  const second = drawLine([2, 0], 0, 4, 5);
  ok(second.ok && second.stroke.join() === '2,0,4' && strokeLines(second.stroke).join() === '0-2,0-4', 'continues from the end star');
  const wrong = drawLine([2, 0], 2, 4, 5);
  ok(!wrong.ok && wrong.reason === 'notEnd', 'a line from a star that is not the end is refused');
  ok(!drawLine([2, 0], 0, 0, 5).ok && !drawLine([2, 0], 0, 9, 5).ok && !drawLine([], 1, 9, 5).ok, 'same / unknown star refused');
});

test('one stroke: a line already drawn cannot be passed again, either direction', () => {
  const s = [0, 1, 2, 0];
  const again = drawLine(s, 0, 1, 5);
  ok(!again.ok && again.reason === 'reuse', 'a-b again');
  const back = drawLine([0, 1], 1, 0, 5);
  ok(!back.ok && back.reason === 'reuse', 'b-a is the same line');
  ok(drawLine([0, 1, 2], 2, 0, 5).ok, 'a different line to a star already visited is fine');
  ok(strokeLines(s).length === 3 && new Set(strokeLines(s)).size === 3, 'lines are unique');
});

test('one stroke: lifting keeps the stroke; undo moves the end back; undo of a lone start clears it', () => {
  let s = [4, 1, 3];
  const next = drawLine(s, 3, 0, 5);
  ok(next.ok && next.stroke.join() === '4,1,3,0', 'goes on after a lift (state is just the stroke)');
  s = undoStroke(s);
  ok(s.join() === '4,1' && drawLine(s, 1, 3, 5).ok, 'undo: end is back at 1 and 1-3 can be drawn again');
  ok(undoStroke([4]).length === 0 && undoStroke([]).length === 0, 'lone start and empty');
  const re = drawLine([], 3, 0, 5);
  ok(re.ok, 'start over: any star again');
});

test('Euler property: every puzzle is one piece with 0 or 2 odd stars, and has a one-stroke path', () => {
  for (const [id, p] of Object.entries(PUZZLES)) {
    ok(isConnected(p.edges), `${id} one piece`);
    const odd = oddVertices(p.edges);
    ok(odd.length === 0 || odd.length === 2, `${id} has ${odd.length} odd stars`);
    ok(hasEulerPath(p.edges), `${id} Euler path`);
    const trail = eulerTrail(p.edges, null);
    ok(!!trail && trail.length === p.edges.length + 1, `${id} trail covers every line`);
    ok(odd.length === 0 || odd.includes(trail![0]), `${id} starts at an odd star when there is one`);
    const b = buildBoard(id, p, 0, lab.seed);
    const s = draw(b, trail!);
    ok(checkLines(b, strokeLines(s), lab.rules.hard).status === 'solved', `${id} the trail wins on hard`);
    ok(puzzleErrors(id, p).length === 0, `${id} valid`);
  }
  ok(!hasEulerPath([[0, 1], [1, 2], [1, 3], [1, 4]]), 'a star with four leaves (4 odd) has none');
  ok(!hasEulerPath([[0, 1], [2, 3]]), 'two pieces have none');
  ok(puzzleErrors('x', { group: 'object', stars: [[100, 100], [500, 300], [900, 100], [500, 900]], edges: [[0, 1], [1, 2], [1, 3]] }).some((m) => m.includes('odd')), 'puzzleErrors reports it');
  ok(puzzleErrors('x', { group: 'object', stars: [[100, 100], [500, 100], [100, 500], [500, 500]], edges: [[0, 1], [2, 3]] }).some((m) => m.includes('more than one piece')), 'and two pieces');
});

test('one stroke: each puzzle can be drawn from either valid start; an odd-star figure cannot start elsewhere', () => {
  const b = buildBoard('house', PUZZLES.house, 0, lab.seed);
  ok(oddVertices(PUZZLES.house.edges).join() === '1,2', 'house odd stars');
  ok(eulerTrail(PUZZLES.house.edges, 1) !== null && eulerTrail(PUZZLES.house.edges, 2) !== null, 'from either odd star');
  ok(eulerTrail(PUZZLES.house.edges, 0) === null, 'not from the roof');
  ok(eulerTrail(PUZZLES.fish.edges, 0) !== null && eulerTrail(PUZZLES.fish.edges, 3) !== null, 'even figure: any star on it');
  ok(onTrackLength(b, [0, 1, 3]) === 0 && onTrackLength(b, [1, 0]) === 2, 'on-track length');
});

test('check: missing, extra blocks on normal/hard, passes with a note on easy; drawing order does not matter', () => {
  const b = buildBoard('fish', PUZZLES.fish, 5, lab.seed);
  const all = solve(b);
  ok(checkLines(b, all.slice(1), lab.rules.normal).status === 'missing', 'missing');
  const reversed = [...all].reverse().map((k) => k.split('-').reverse().join('-')).map((k) => { const [x, y] = k.split('-').map(Number); return edgeKey(x, y); });
  ok(checkLines(b, reversed, lab.rules.hard).status === 'solved', 'any order');
  const extra = [...all, edgeKey(0, b.stars.length - 1)];
  const hard = checkLines(b, extra, lab.rules.hard);
  ok(hard.status === 'extra' && hard.extra === 1, 'hard: extra blocks');
  const easy = checkLines(b, extra, lab.rules.easy);
  ok(easy.status === 'solved' && easy.extra === 1, 'easy: extra passes, counted');
  const miss = checkLines(b, [], lab.rules.easy);
  ok(miss.status === 'missing' && miss.missing === PUZZLES.fish.edges.length, 'count missing');
});

test('wrongLines lists only extra keys, including when answer lines are still missing', () => {
  const b = buildBoard('fish', PUZZLES.fish, 5, lab.seed);
  const all = solve(b);
  const decoy = edgeKey(0, b.stars.length - 1);
  const extra = [...all, decoy];
  ok(JSON.stringify(wrongLines(b, extra)) === JSON.stringify([decoy]), 'solved-plus-extra');
  ok(wrongLines(b, all).length === 0, 'perfect path has no wrong lines');
  const missAndExtra = [all[0], decoy];
  ok(JSON.stringify(wrongLines(b, missAndExtra)) === JSON.stringify([decoy]), 'missing+extra still marks the extra');
  ok(checkLines(b, extra, lab.rules.easy).status === 'solved', 'easy still passes with extras (UI must not highlight)');
  ok(checkLines(b, extra, lab.rules.hard).status === 'extra', 'hard fails on extras (UI highlights)');
  ok(checkLines(b, missAndExtra, lab.rules.hard).status === 'missing', 'missing is reported first; extras are still in wrongLines');
});

test('hints (GDP §7, one-stroke): valid start star, next line from the end, outline; stars drop like other minigames', () => {
  const b = buildBoard('house', PUZZLES.house, 2, lab.seed);
  const h1 = hintFor(b, [], 1);
  ok(h1?.step === 1 && !h1.undo && oddVertices(PUZZLES.house.edges).includes(h1.star), 'step 1 blinks an odd star to start');
  const fish = buildBoard('fish', PUZZLES.fish, 2, lab.seed);
  const f1 = hintFor(fish, [], 1);
  ok(f1?.step === 1 && PUZZLES.fish.edges.flat().includes(f1.star), 'step 1 on an even figure: a star of the figure');
  const h2 = hintFor(b, [], 2);
  ok(h2?.step === 2 && h2.from === (h1 as { star: number }).star && solve(b).includes(h2.edge), 'step 2 on an empty sky: the first line from the start');
  const mid = draw(b, [1, 0]);
  const h2b = hintFor(b, mid, 2);
  ok(h2b?.step === 2 && h2b.from === 0 && !h2b.undo && !strokeLines(mid).includes(h2b.edge), 'step 2 starts at the end star with a line not yet drawn');
  const h1b = hintFor(b, mid, 1);
  ok(h1b?.step === 1 && h1b.star === 0 && !h1b.undo, 'step 1 mid-way: the end star');
  // a wrong turn: 1-0 is right, then 0 to a decoy
  const bad = [...mid, 5];
  const hb = hintFor(b, bad, 1);
  ok(hb?.step === 1 && hb.undo && hb.star === 0, 'off track: blink where the stroke is still right, say undo');
  ok(hintFor(b, [0, 1, 3], 1)?.step === 1 && (hintFor(b, [0, 1, 3], 1) as { star: number }).star !== 3, 'a start the figure cannot be finished from (roof): back to a valid start');
  const full = eulerTrail(PUZZLES.house.edges, null)!;
  ok(hintFor(b, full, 3)?.step === 3, 'step 3 outline');
  ok(hintFor(b, full, 1) === null && hintFor(b, full, 2) === null && hintFor(b, [], 4) === null, 'nothing to hint / out of range');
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
