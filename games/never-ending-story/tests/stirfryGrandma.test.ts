// stirfry-grandma (GDP-0006 lab): themes are valid, every difficulty has a fixed chart that can be finished,
// the lab theme never fails (winStars 1), a theme with a higher bar can lose and then reveals nothing, the reveal is fixed.
import { MASH_BASE, MASH_COOL_PER_TAP, MASH_DURATION_MS, MASH_FACTOR, MASH_FULL_TAPS, MASH_REST_MS, MASH_SOON_MS, MASH_TAP_CAP, mashConfig, mashProgress, mashScore, tapFreq } from '../src/modules/stirfry-grandma/mash.ts';
import { HOWTO_LINES, STAGE_DIFFICULTIES, inviteKeys, pickTheme, seedFor, stageResult, themeErrors, themeKeys, type StageTheme } from '../src/modules/stirfry-grandma/stage.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): any } };
const { readFileSync } = process.getBuiltinModule('node:fs');
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
// compiled to .test-out/tests/, so paths go up two levels
const themes = read('../../src/modules/stirfry-grandma/themes.json') as Record<string, StageTheme>;
const th = read('../../src/modules/stirfry-grandma/locales/th.json') as Record<string, string>;
const en = read('../../src/modules/stirfry-grandma/locales/en.json') as Record<string, string>;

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

test('every theme is valid and has its lines in th and en', () => {
  for (const [id, theme] of Object.entries(themes)) {
    const errors = themeErrors(id, theme);
    ok(errors.length === 0, errors.join('; '));
    for (const key of themeKeys(theme)) ok(!!th[key] && !!en[key], `${id} missing ${key}`);
  }
});

test('lab intro is a how-to only: three how-to lines, no story lines', () => {
  const lab = pickTheme(themes, 'lab');
  ok(inviteKeys(lab).length === 0, 'lab theme has no invite lines');
  ok(!Object.keys(th).some((k) => k.startsWith(`${lab.copy}.invite`)), 'no stale invite strings in th');
  ok(HOWTO_LINES.length === 3, 'three lines');
  for (const k of HOWTO_LINES) ok(th[`${lab.copy}.${k}`].length <= 80, `${k} is short`);
  ok(inviteKeys({ ...lab, invite: 2 }).join() === `${lab.copy}.invite1,${lab.copy}.invite2`, 'event themes may add invite lines');
});

const lab = pickTheme(themes, 'lab');
const run = (stars: 1 | 2 | 3, score: number) => ({ difficulty: 'easy' as const, seed: seedFor(lab, 'easy'), score, stars, progress: stars === 1 ? 40 : 100 });

test('lab theme has no fail: every finished chart wins and reveals the card (GDP-0006 §4.3, pack has no lose threshold)', () => {
  ok(lab.winStars === 1, 'winStars 1');
  for (const stars of [1, 2, 3] as const) {
    const r = stageResult('lab', lab, run(stars, stars * 500));
    ok(r.won && JSON.stringify(r.reveal) === JSON.stringify(lab.reveal), `${stars} stars wins with the reveal`);
  }
});

test('reveal is fixed by the theme, not by score', () => {
  const low = stageResult('lab', lab, run(1, 0));
  const high = stageResult('lab', lab, run(3, 2400));
  ok(JSON.stringify(low.reveal) === JSON.stringify(high.reveal), 'same reveal');
});

test('a theme with a higher star bar can lose, and a loss reveals nothing', () => {
  const strict = { ...lab, winStars: 2 as const };
  const lost = stageResult('x', strict, run(1, 200));
  ok(!lost.won && lost.reveal === null, 'loss');
  ok(stageResult('x', strict, run(2, 900)).won, '2 stars wins');
});

// Every difficulty's chart can be finished: tests/stirfryGrandmaCharts.test.mjs (vitest, it needs the engine's JSON rulesets).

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
  ok(themeErrors('x', { ...lab, invite: 9 }).length > 0 && themeErrors('x', { ...lab, invite: 1.5 }).length > 0, 'invite range');
  ok(themeErrors('x', { ...lab, invite: undefined }).length === 0, 'invite is optional');
});

test('unknown theme throws', () => {
  let threw = false;
  try { pickTheme(themes, 'nope'); } catch { threw = true; }
  ok(threw, 'throws');
});

test('mash score is exponential in taps: 0 at 0, growing steps, formula base*(factor^n-1)', () => {
  ok(mashScore(0) === 0, 'zero taps score nothing');
  for (const n of [1, 5, 10, 20, 24]) ok(mashScore(n) === Math.round(MASH_BASE * (MASH_FACTOR ** n - 1)), `formula at ${n}`);
  let prevStep = 0;
  for (let n = 1; n <= 20; n++) {
    const step = mashScore(n) - mashScore(n - 1);
    ok(step >= prevStep, `step ${n} (${step}) shrank from ${prevStep}`);
    prevStep = step;
  }
  ok(mashScore(20) - mashScore(10) > 2 * (mashScore(10) - mashScore(0)), 'second ten taps pay more than twice the first ten (non-linear)');
  ok(mashScore(10) > 2 * mashScore(5), 'doubling the taps more than doubles the score');
});

test('mash score is flat past the tap cap and ignores junk input', () => {
  ok(mashScore(MASH_TAP_CAP) === mashScore(MASH_TAP_CAP + 50), 'capped');
  ok(mashScore(-4) === 0 && mashScore(Number.NaN) === 0, 'junk is zero');
  ok(mashScore(7.9) === mashScore(7), 'fractions floor');
  ok(mashScore(MASH_TAP_CAP) < 900, 'one perfect ring cannot reach the 2-star bar alone');
});

test('mash progress share is linear, full at MASH_FULL_TAPS, never above 1', () => {
  ok(mashProgress(0) === 0 && mashProgress(MASH_FULL_TAPS) === 1 && mashProgress(MASH_TAP_CAP) === 1, 'ends');
  ok(Math.abs(mashProgress(MASH_FULL_TAPS / 3) - 1 / 3) < 1e-9, 'proportional');
});

test('mash config: ring of about 3 s, rest longer than the get-ready cue, curves wired in', () => {
  const cfg = mashConfig({ stir: 'a', mash: 'b', soon: 'c', cue: 'd' });
  ok(cfg.durationMs === MASH_DURATION_MS && cfg.durationMs >= 2500 && cfg.durationMs <= 3500, 'about 3 s');
  ok(cfg.restMs === MASH_REST_MS && cfg.soonMs === MASH_SOON_MS && cfg.restMs > cfg.soonMs, 'rest > soon');
  ok(cfg.coolPerTap === MASH_COOL_PER_TAP && cfg.score === mashScore && cfg.progress === mashProgress, 'wired');
  ok(MASH_FACTOR > 1 && MASH_BASE > 0 && MASH_TAP_CAP > 0, 'sane constants');
});

test('tap pitch climbs every tap and stays in audible, gentle range', () => {
  for (let n = 2; n <= MASH_TAP_CAP; n++) ok(tapFreq(n) > tapFreq(n - 1), `pitch at ${n}`);
  ok(tapFreq(1) > 250 && tapFreq(MASH_TAP_CAP + 10) < 1400, 'range');
});

test('mash strings exist in th and en, and the old two-button strings are not required', () => {
  for (const key of ['assist.stir', 'assist.mash', 'assist.soon', 'mash.cue']) {
    ok(!!th[`stirfryGrandma.${key}`] && !!en[`stirfryGrandma.${key}`], `missing ${key}`);
  }
});

if (failed) process.exitCode = 1;
console.log(`stirfryGrandma: ${failed ? `${failed} failed` : 'ok'}`);
