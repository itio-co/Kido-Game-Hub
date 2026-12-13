// lantern-shadow (GDP-0005 lab): figure data, plate deal, snap, decoy, step turns, check, hints, stars, result, first clear.
import {
  CENTER, DIFFICULTIES, GAME_ID, STEP_DEG, ambiguous, buildLantern, checkPlates, figureDots, figureErrors, hintFor, nextPlate, norm, settle, shadowResult, snapRule,
  spot, starsForHints, stepTurn, symmetric, themeErrors, turned, type Figure, type LanternTheme,
} from '../src/modules/lantern-shadow/puzzle.ts';
import { withFirstClear } from '../src/modules/gamification/firstClear.ts';
import { peekFirstClearPage, recordClear, setFirstClearStore, takeFirstClearPage, type FirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
import { starsFromHints } from '../src/modules/minigame-core/result.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): any } };
const { readFileSync } = process.getBuiltinModule('node:fs');

// compiled to .test-out/tests/, so paths go up two levels
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const FIGURES = read('../../src/modules/lantern-shadow/figures.json') as Record<string, Figure>;
const THEMES = read('../../src/modules/lantern-shadow/themes.json') as Record<string, LanternTheme>;
const th = read('../../src/modules/lantern-shadow/locales/th.json') as Record<string, string>;
const en = read('../../src/modules/lantern-shadow/locales/en.json') as Record<string, string>;
const godTh = read('../../src/modules/god/locales/th.json') as Record<string, string>;
const mod = read('../../src/modules/lantern-shadow/module.json') as { id: string; version: string; tags: Record<string, unknown> };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }

const lab = THEMES.lab;
const LINES = ['accept', 'light', 'win', 'cardTitle'];
const key = ([x, y]: [number, number]) => `${Math.round(x)},${Math.round(y)}`;
const wall = (id: string, plates: number, angles: number[]) => {
  const l = buildLantern(id, FIGURES[id], plates, lab.seed);
  return new Set(l.dots.map((_, i) => key(spot(l, i, angles[l.plateOf[i]]))));
};
const target = (id: string) => new Set(figureDots(FIGURES[id]).map(([x, y]) => key([CENTER + x, CENTER + y])));
const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((k) => b.has(k));

test('module: lab, GOD only, id is the first-clear game id, 0.1.6 (zodiac figures for Case 02)', () => {
  ok(mod.id === 'lantern-shadow' && GAME_ID === mod.id, 'ids');
  ok(mod.tags.isLab === true && mod.tags.gdp === 'GDP-0005', 'tags');
  ok(mod.version === '0.1.6', 'version');
  ok(!!godTh['god.lab.game.lantern-shadow'], 'lab menu label');
});

test('figures: digits 0-9 and 5 pictures, all valid, all named in th and en', () => {
  const ids = Object.keys(FIGURES);
  for (let d = 0; d < 10; d++) ok(FIGURES[`d${d}`]?.group === 'digit', `digit ${d}`);
  ok(ids.filter((i) => FIGURES[i].group === 'picture').length === 5, 'pictures');
  for (const id of ids) {
    const e = figureErrors(id, FIGURES[id]);
    ok(!e.length, e.join('; '));
    ok(!!th[`lanternShadow.f.${id}`] && !!en[`lanternShadow.f.${id}`], `name ${id}`);
  }
  ok(figureErrors('bad', { group: 'digit', rows: ['#.', '##'] }).length > 0, 'too small rejected');
  ok(figureErrors('bad', { group: 'digit', rows: ['###', '#x#', '###'] }).length > 0, 'bad char rejected');
});

test('lab theme: valid, every figure, copy in th and en, keys match', () => {
  const e = themeErrors('lab', lab, FIGURES);
  ok(!e.length, e.join('; '));
  ok(lab.puzzles.length === Object.keys(FIGURES).filter((id) => FIGURES[id]!.group !== 'event').length && lab.puzzles[0] === 'heart', 'order');
  ok(lab.rules.easy.plates === 2 && lab.rules.normal.plates === 3 && lab.rules.hard.plates === 4, 'GDP §6 plates 2/3/4');
  ok(lab.rules.easy.snapDeg > lab.rules.normal.snapDeg && lab.rules.normal.snapDeg > lab.rules.hard.snapDeg, 'snap narrows');
  ok(lab.rules.hard.decoy && !lab.rules.easy.decoy, 'decoy on hard only');
  ok(lab.rules.easy.hints[0] === 'ghost', 'easy shows the target first (GDP §6)');
  for (const l of LINES) ok(!!th[`${lab.copy}.${l}`] && !!en[`${lab.copy}.${l}`], `copy ${l}`);
  ok(!th[`${lab.copy}.invite1`] && !en[`${lab.copy}.invite1`] && !th[`${lab.copy}.invite2`] && !en[`${lab.copy}.invite2`], 'lab has no story invite');
  ok(th[`${lab.copy}.accept`] === 'เริ่มเล่น' && en[`${lab.copy}.accept`] === 'Play', 'neutral start');
  const howtoTh = th['lanternShadow.howto'].split('\n');
  const howtoEn = en['lanternShadow.howto'].split('\n');
  ok(howtoTh.length === 2 && howtoTh.length === howtoEn.length, 'howto lines');
  ok(howtoTh[0] === 'ปัดวงล้อขึ้นลงเพื่อหมุนแผ่น' && howtoTh[1] === 'หมุนจนเงาบนผนังเป็นรูป', 'howto is the short Thai pair');
  ok(!howtoTh.some((s) => /[123] ดาว|คำใบ้|ไม่มีแพ้/.test(s)), 'howto has no star, hint or no-lose line');
  ok(JSON.stringify(Object.keys(th).sort()) === JSON.stringify(Object.keys(en).sort()), 'th/en keys');
  ok(themeErrors('x', { ...lab, rules: { ...lab.rules, easy: { ...lab.rules.easy, plates: 1 } } }, FIGURES).some((m) => m.includes('d8')), 'one plate cannot carry 8');
  ok(themeErrors('x', { ...lab, lit: 'x' as never, maxHints: 4 }, FIGURES).length >= 2, 'bad lit / hints');
});

test('deal: same seed same lantern; every plate has dots, moves visibly, no look-alike turn; starts scrambled', () => {
  for (const id of lab.puzzles) for (const d of DIFFICULTIES) {
    const n = lab.rules[d].plates;
    const a = buildLantern(id, FIGURES[id], n, lab.seed);
    const b = buildLantern(id, FIGURES[id], n, lab.seed);
    ok(JSON.stringify(a) === JSON.stringify(b), `${id} ${d} stable`);
    for (let p = 0; p < n; p++) {
      const mine = a.dots.filter((_, i) => a.plateOf[i] === p);
      ok(mine.length > 0 && mine.some(([x, y]) => Math.hypot(x, y) >= 150), `${id} ${d} plate ${p}`);
    }
    ok(!ambiguous(a), `${id} ${d} ambiguous`);
    ok(a.start.length === n && a.start.every((s) => s % STEP_DEG === 0 && Math.abs(norm(s)) >= 45 && Math.abs(norm(s - 180)) > 30), `${id} ${d} start ${a.start}`);
    ok(same(wall(id, n, a.start.map(() => 0)), target(id)), `${id} ${d}: all plates at 0 draws the figure`);
    ok(!same(wall(id, n, a.start), target(id)), `${id} ${d}: start is not solved`);
  }
});

test('snap and step turns: click into place inside snapDeg; buttons always reach 0', () => {
  const easy = lab.rules.easy;
  const hard = lab.rules.hard;
  ok(settle(19, easy) === 0 && settle(-20, easy) === 0 && settle(21, easy) === 21, 'easy 20°');
  ok(settle(8, hard) === 8 && settle(353, hard) === 0, 'hard 7°');
  ok(settle(186, hard) === 180 && settle(186, easy) === -174, 'decoy click on hard only');
  ok(norm(540) === 180 && norm(-190) === 170, 'norm');
  let a = 135;
  for (let i = 0; i < 9 && a !== 0; i++) a = stepTurn(a, -1, hard);
  ok(a === 0, `9 steps back from 135 -> ${a}`);
  ok(stepTurn(17, 1, hard) === 30, 'step snaps to the 15° grid first');
  ok(stepTurn(30, -1, easy) === 0, 'easy: 15° is inside the snap');
});

test('check: solved, decoy (upside down 6 reads 9), open count', () => {
  const L = (id: string, n: number) => buildLantern(id, FIGURES[id], n, lab.seed);
  ok(checkPlates(L('d6', 3), FIGURES.d6, [0, 0, 0], lab.rules.normal).status === 'solved', 'solved');
  ok(checkPlates(L('d6', 4), FIGURES.d6, [180, 180, 180, 180], lab.rules.hard).status === 'decoy', 'decoy');
  ok(checkPlates(L('d6', 2), FIGURES.d6, [180, 180], lab.rules.easy).status === 'open', 'no decoy on easy');
  ok(checkPlates(L('d8', 4), FIGURES.d8, [180, 180, 180, 180], lab.rules.hard).status === 'solved', '8 upside down is still 8: solved, never a decoy');
  ok(checkPlates(L('d0', 2), FIGURES.d0, [180, 180], lab.rules.easy).status === 'solved', '0 upside down on easy: solved');
  ok(snapRule(lab.rules.easy, FIGURES.d8).decoy && !snapRule(lab.rules.easy, FIGURES.d6).decoy && snapRule(lab.rules.hard, FIGURES.d6).decoy, '180° click for symmetric or hard');
  ok(checkPlates(L('heart', 2), FIGURES.heart, [0, 45], lab.rules.easy).status === 'open', 'open');
  const c = checkPlates(L('d6', 3), FIGURES.d6, [0, 45, 0], lab.rules.normal);
  ok(c.status === 'open' && c.aligned === 2, JSON.stringify(c));
  ok(turned(FIGURES.d6).join('/') === FIGURES.d9.rows.join('/'), '6 upside down is 9');
  ok(symmetric(FIGURES.d8) && symmetric(FIGURES.d0) && !symmetric(FIGURES.d6), 'symmetric figures');
  ok(same(wall('d6', 4, [180, 180, 180, 180]), target('d9')), 'every plate at 180 shows the 9');
});

test('hints: rule order, next plate is the furthest unlocked, nothing to hint spends nothing; stars match minigame-core', () => {
  const r = lab.rules.normal;
  ok(nextPlate([30, -120, 0], [false, false, false]) === 1, 'furthest');
  ok(nextPlate([30, -120, 0], [false, true, false]) === 0, 'skip locked');
  const h1 = hintFor(r, [30, -120, 0], [false, false, false], 1, false);
  ok(h1?.kind === 'blink' && h1.plate === 1, JSON.stringify(h1));
  ok(hintFor(r, [30, -120, 0], [false, false, false], 2, false)?.kind === 'lock', 'lock second');
  ok(hintFor(r, [30, -120, 0], [false, false, false], 3, false)?.kind === 'ghost', 'ghost third');
  ok(hintFor(lab.rules.easy, [30, 45], [false, false], 1, false)?.kind === 'ghost', 'easy ghost first');
  ok(hintFor(r, [0, 0, 0], [false, false, false], 1, false) === null, 'solved: nothing');
  ok(hintFor(r, [30, 0, 0], [false, false, false], 3, true) === null, 'ghost already on');
  ok(hintFor(r, [30, 0, 0], [false, false, false], 4, false) === null, 'out of range');
  for (const n of [0, 1, 2, 3, 7]) ok(starsForHints(n) === starsFromHints(n), `stars for ${n} hints`);
});

test('result: solved wins; stars from hints; reveal from the theme only', () => {
  const r = shadowResult('lab', lab, { puzzle: 'heart', difficulty: 'easy', hints: 1, ms: 4321.6, check: { status: 'solved' } });
  ok(r.won && r.stars === 2 && r.ms === 4322 && r.reveal === null, JSON.stringify(r));
  const event: LanternTheme = { ...lab, puzzles: ['d7'], lit: 'prelit', reveal: { kind: 'number', value: 7 } };
  const fast = shadowResult('case', event, { puzzle: 'd7', difficulty: 'hard', hints: 0, ms: 1, check: { status: 'solved' } });
  const slow = shadowResult('case', event, { puzzle: 'd7', difficulty: 'easy', hints: 3, ms: 999999, check: { status: 'solved' } });
  ok(JSON.stringify(fast.reveal) === JSON.stringify(slow.reveal) && fast.reveal?.kind === 'number', 'fixed reveal');
  const lost = shadowResult('case', event, { puzzle: 'd7', difficulty: 'hard', hints: 0, ms: 1, check: { status: 'decoy' } });
  ok(!lost.won && lost.reveal === null, 'decoy is not a win');
  ok(!themeErrors('case', event, FIGURES).length, 'prelit event theme valid');
});

test('first clear: a solved lantern grants first-clear:lantern-shadow once', () => {
  const state = { list: [] as string[] };
  const store: FirstClearStore = { has: (id) => state.list.includes(id), add: (g) => { state.list = withFirstClear(state.list, g.game).achievements; } };
  setFirstClearStore(store);
  ok(recordClear(GAME_ID, false) === null, 'not solved: nothing');
  const g = recordClear(GAME_ID, true);
  ok(g?.achievementId === 'first-clear:lantern-shadow', 'granted');
  ok(peekFirstClearPage()?.game === 'lantern-shadow' && takeFirstClearPage() !== null && peekFirstClearPage() === null, 'page once');
  ok(recordClear(GAME_ID, true) === null && state.list.length === 1, 'second clear grants nothing');
  setFirstClearStore(null);
});

if (failed) { console.error(`lanternShadow: ${failed} failed`); process.exitCode = 1; } else console.log('lanternShadow ok');
