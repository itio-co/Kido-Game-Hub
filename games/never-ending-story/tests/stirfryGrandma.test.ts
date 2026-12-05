// stirfry-grandma (GDP-0006 lab): themes are valid, the reveal is fixed, a loss reveals nothing.
import { STAGE_DIFFICULTIES, pickTheme, seedFor, stageResult, themeErrors, type StageTheme } from '../src/modules/stirfry-grandma/stage.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): any } };
const { readFileSync } = process.getBuiltinModule('node:fs');
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
// compiled to .test-out/tests/, so paths go up two levels
const themes = read('../../src/modules/stirfry-grandma/themes.json') as Record<string, StageTheme>;
const th = read('../../src/modules/stirfry-grandma/locales/th.json') as Record<string, string>;
const LINES = ['invite1', 'invite2', 'accept', 'lose', 'rim', 'win', 'cardTitle'];

let failed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}

test('every theme is valid and has its lines', () => {
  for (const [id, theme] of Object.entries(themes)) {
    const errors = themeErrors(id, theme);
    ok(errors.length === 0, errors.join('; '));
    for (const key of LINES) ok(!!th[`${theme.copy}.${key}`], `${id} missing ${theme.copy}.${key}`);
    if (theme.reveal.kind === 'text') ok(!!th[theme.reveal.key], `${id} missing reveal text`);
  }
});

const lab = pickTheme(themes, 'lab');
const run = (stars: 1 | 2 | 3, score: number) => ({ difficulty: 'easy' as const, seed: seedFor(lab, 'easy'), score, stars, progress: stars === 1 ? 40 : 100 });

test('reveal is fixed by the theme, not by score', () => {
  const low = stageResult('lab', lab, run(2, 300));
  const high = stageResult('lab', lab, run(3, 2400));
  ok(low.won && high.won, 'both win');
  ok(JSON.stringify(low.reveal) === JSON.stringify(high.reveal) && JSON.stringify(low.reveal) === JSON.stringify(lab.reveal), 'same reveal');
});

test('below winStars is a loss with no reveal', () => {
  const lost = stageResult('lab', lab, run(1, 200));
  ok(!lost.won && lost.reveal === null, 'loss');
});

test('seeds are fixed and distinct per difficulty', () => {
  const seeds = STAGE_DIFFICULTIES.map((d) => seedFor(lab, d));
  ok(new Set(seeds).size === 3, 'distinct');
  ok(seeds.every((s) => s === seedFor(lab, STAGE_DIFFICULTIES[seeds.indexOf(s)])), 'stable');
});

test('themeErrors rejects bad themes', () => {
  ok(themeErrors('x', { ...lab, storageKey: 'nesg.stirfry.v1' }).length === 1, 'practice store');
  ok(themeErrors('x', { ...lab, seeds: { easy: 1, normal: 1, hard: 2 } }).length > 0, 'duplicate seeds');
  ok(themeErrors('x', { ...lab, reveal: { kind: 'number', value: 1.5 } }).length > 0, 'non-integer number');
  ok(themeErrors('x', { ...lab, winStars: 4 as 3 }).length > 0, 'winStars');
});

test('unknown theme throws', () => {
  let threw = false;
  try { pickTheme(themes, 'nope'); } catch { threw = true; }
  ok(threw, 'throws');
});

if (failed) process.exitCode = 1;
console.log(`stirfryGrandma: ${failed ? `${failed} failed` : 'ok'}`);
