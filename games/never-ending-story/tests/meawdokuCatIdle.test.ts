// meawdoku cat idle animations (nes-meawdoku-cat-idle-animation): random delay, random placed cat, random motion.
import {
  CAT_IDLE_MOTIONS, CAT_IDLE_MOTION_MS, IDLE_DELAY_MAX_MS, IDLE_DELAY_MIN_MS, IDLE_FRESH_MS,
  isFreshPlacement, pickIdleDelayMs, pickRandomIdleMotion, pickRandomPlacedCat,
} from '../src/modules/meawdoku/catIdleAnim.ts';

declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');
const stage = readFileSync(new URL('../../src/modules/meawdoku/MeawdokuStage.svelte', import.meta.url), 'utf8');

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }
function eq<T>(a: T, b: T, msg: string): void { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(msg + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
/** Deterministic rng that yields the given values in order, then repeats the last one. */
const seq = (...vals: number[]) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)] ?? 0; };

test('pickIdleDelayMs stays within 2200-5800 ms and spans the range', () => {
  eq(pickIdleDelayMs(() => 0), IDLE_DELAY_MIN_MS, 'rng 0 gives the minimum');
  eq(pickIdleDelayMs(() => 0.9999999), IDLE_DELAY_MAX_MS, 'rng ~1 gives the maximum');
  eq(pickIdleDelayMs(() => 0.5), Math.round((IDLE_DELAY_MIN_MS + IDLE_DELAY_MAX_MS) / 2), 'rng 0.5 gives the middle');
  for (let i = 0; i < 2000; i++) {
    const d = pickIdleDelayMs();
    ok(d >= IDLE_DELAY_MIN_MS && d <= IDLE_DELAY_MAX_MS, 'delay in range: ' + d);
  }
  eq(pickIdleDelayMs(() => Number.NaN), IDLE_DELAY_MIN_MS, 'bad rng falls back to the minimum');
});

test('pickRandomPlacedCat: empty, single cat, picks among placed cats', () => {
  eq(pickRandomPlacedCat([], null), null, 'no cats');
  eq(pickRandomPlacedCat([], '3'), null, 'no cats even with a last key');
  eq(pickRandomPlacedCat(['4'], null), '4', 'single cat');
  eq(pickRandomPlacedCat(['4'], '4'), '4', 'single cat may repeat (nothing else to pick)');
  const keys = ['1', '5', '9'];
  eq(pickRandomPlacedCat(keys, null, () => 0), '1', 'first');
  eq(pickRandomPlacedCat(keys, null, () => 0.5), '5', 'middle');
  eq(pickRandomPlacedCat(keys, null, () => 0.9999), '9', 'last');
  for (let i = 0; i < 500; i++) ok(keys.includes(pickRandomPlacedCat(keys, null)!), 'always a placed cat');
});

test('pickRandomPlacedCat avoids the same cat twice in a row when 2+ cats are placed', () => {
  const keys = ['2', '7', '11', '20'];
  for (const last of keys) {
    for (let i = 0; i <= 100; i++) {
      const got = pickRandomPlacedCat(keys, last, () => i / 100);
      ok(got !== last, 'did not repeat ' + last + ', got ' + got);
      ok(keys.includes(got!), 'picked a placed cat');
    }
  }
  // Two cats: always the other one.
  eq(pickRandomPlacedCat(['3', '8'], '3', () => 0), '8', 'two cats, other one');
  eq(pickRandomPlacedCat(['3', '8'], '3', () => 0.99), '8', 'two cats, other one (high rng)');
  // Last cat was removed (undo): every remaining cat is eligible.
  const seen = new Set<string>();
  for (let i = 0; i < 300; i++) seen.add(pickRandomPlacedCat(['1', '2'], '99')!);
  eq([...seen].sort(), ['1', '2'], 'removed last key does not exclude anyone');
});

test('pickRandomIdleMotion returns one of the 4 motions and varies from the last one', () => {
  eq(CAT_IDLE_MOTIONS.length, 4, 'four motions');
  const seen = new Set<string>();
  for (let i = 0; i < 1000; i++) seen.add(pickRandomIdleMotion(null));
  eq([...seen].sort(), [...CAT_IDLE_MOTIONS].sort(), 'every motion can be picked');
  for (const last of CAT_IDLE_MOTIONS) {
    for (let i = 0; i <= 50; i++) ok(pickRandomIdleMotion(last, () => i / 50) !== last, 'motion differs from ' + last);
    ok(CAT_IDLE_MOTION_MS[last] >= 650 && CAT_IDLE_MOTION_MS[last] <= 900, last + ' lasts 650-900 ms');
  }
});

test('isFreshPlacement protects the placement pop for ~800 ms', () => {
  eq(IDLE_FRESH_MS, 800, 'fresh window');
  ok(isFreshPlacement(1000, 1500), 'placed 500 ms ago is fresh');
  ok(!isFreshPlacement(1000, 1800), 'placed 800 ms ago is not fresh');
  ok(!isFreshPlacement(undefined, 1800), 'never recorded (resumed board) is not fresh');
});

test('stage wires idle motions on the inner cat icon only, keeps the pop, respects reduced motion', () => {
  for (const m of CAT_IDLE_MOTIONS) {
    ok(stage.includes('@keyframes mwd-idle-' + m), 'keyframe ' + m);
    ok(stage.includes('.mwd-cell .mwd-cat.mwd-idle-' + m), 'idle class on inner .mwd-cat for ' + m);
    ok(stage.includes('animation: mwd-idle-' + m + ' ' + CAT_IDLE_MOTION_MS[m] + 'ms'), 'duration matches ' + m);
  }
  ok(stage.includes('.mwd-cell.pop .mwd-cat.mwd-idle-wiggle'), 'placement pop wins over idle');
  ok(stage.includes('.mwd-still .mwd-cat'), 'animations-off stops cat animations');
  ok(/@media \(prefers-reduced-motion: reduce\) \{[^}]*\.mwd-cat/.test(stage), 'reduced motion stops cat animations');
  ok(stage.includes("const idleLive = $derived(playing && !still && !tabHidden && !paused && !help"), 'idle runs only while playing with motion allowed');
  ok(stage.includes('run.marks.includes(2)'), 'idle needs at least one placed cat');
  ok(stage.includes('stopIdle(); if (comboRaf)'), 'timers cleared on unmount');
  ok(/\.mwd-cat \{[^}]*pointer-events: none/.test(stage), 'cat icon never takes pointer events');
});

if (failed) { console.error(failed + ' failed'); process.exitCode = 1; }
