// minigame-core LockWheel: wrap, step, snap, drag, momentum settle.
import {
  DEFAULT_DETENT_PX, DEFAULT_FRICTION, dragPosition, indexToValue, nearestIndex, settleFromFlick,
  shortestDelta, snapIndex, stepIndex, wrapIndex, wrapPosition,
} from '../src/modules/minigame-core/lockWheel.ts';

declare const process: { exitCode?: number };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }
function eq(a: unknown, b: unknown, msg: string): void { if (a !== b) throw new Error(`${msg}: ${String(a)} !== ${String(b)}`); }

test('wrap and step: 24-click wheel, 0-1 wraps to 23, 23+1 wraps to 0', () => {
  eq(wrapIndex(0, 24), 0, '0');
  eq(wrapIndex(24, 24), 0, '24');
  eq(wrapIndex(-1, 24), 23, '-1');
  eq(wrapIndex(47, 24), 23, '47');
  eq(stepIndex(23, 1, 24), 0, 'step over the join');
  eq(stepIndex(0, -1, 24), 23, 'step back over the join');
  eq(stepIndex(5, 1, 24), 6, 'step +');
  eq(stepIndex(5, -1, 24), 4, 'step -');
});

test('value <-> index on a 15° lantern grid (24 detents from 0)', () => {
  eq(nearestIndex(0, 24, 15), 0, '0°');
  eq(nearestIndex(15, 24, 15), 1, '15°');
  eq(nearestIndex(345, 24, 15), 23, '345°');
  eq(nearestIndex(-15, 24, 15), 23, '-15°');
  eq(nearestIndex(22, 24, 15), 1, '22° rounds to 15');
  eq(nearestIndex(8, 24, 15), 1, '8° rounds to 15? wait 8/15=0.533 → 1');
  eq(indexToValue(0, 24, 15), 0, 'idx 0');
  eq(indexToValue(1, 24, 15), 15, 'idx 1');
  eq(indexToValue(23, 24, 15), 345, 'idx 23');
  eq(indexToValue(24, 24, 15), 0, 'idx 24 wraps');
});

test('snap a fractional position to a detent, including the wrap', () => {
  eq(snapIndex(3.4, 24), 3, '3.4');
  eq(snapIndex(3.5, 24), 4, '3.5');
  eq(snapIndex(23.6, 24), 0, '23.6 wraps');
  eq(snapIndex(-0.4, 24), 0, '-0.4');
  eq(snapIndex(-0.6, 24), 23, '-0.6 wraps back');
  eq(wrapPosition(24.25, 24), 0.25, 'frac wrap');
  eq(Math.round(wrapPosition(-0.25, 24) * 100) / 100, 23.75, 'neg frac wrap');
});

test('drag: finger down one detent lowers the index', () => {
  eq(dragPosition(5, DEFAULT_DETENT_PX, DEFAULT_DETENT_PX), 4, 'one detent down');
  eq(dragPosition(5, -DEFAULT_DETENT_PX, DEFAULT_DETENT_PX), 6, 'one detent up');
  eq(dragPosition(0, DEFAULT_DETENT_PX / 2, DEFAULT_DETENT_PX), -0.5, 'half detent, may go negative');
  eq(snapIndex(dragPosition(0, DEFAULT_DETENT_PX / 2, DEFAULT_DETENT_PX), 24), 0, 'half snaps back');
  eq(snapIndex(dragPosition(0, DEFAULT_DETENT_PX, DEFAULT_DETENT_PX), 24), 23, 'full down wraps');
});

test('settle: reduced motion ignores velocity and snaps from the current position', () => {
  eq(settleFromFlick(3.4, 0.8, 24, { reducedMotion: true }), 3, 'no coast');
  eq(settleFromFlick(3.6, -0.8, 24, { reducedMotion: true }), 4, 'still nearest');
  eq(settleFromFlick(3.2, 0, 24), 3, 'zero velocity');
});

test('settle: a flick coasts extra detents then snaps; a small nudge does not skip', () => {
  // coast = v² / (2f). v=0.2, f=0.005 → 4 detents.
  const v = 0.2;
  const f = DEFAULT_FRICTION;
  const coast = (v * v) / (2 * f);
  ok(Math.abs(coast - 4) < 1e-9, `fixture: 4 detent coast (${coast})`);
  eq(settleFromFlick(3, v, 24, { friction: f }), 7, 'coast +4 from a rest detent');
  eq(settleFromFlick(3.2, v, 24, { friction: f }), 7, '3.2+4=7.2 → 7');
  eq(settleFromFlick(10, -v, 24, { friction: f }), 6, 'coast backward');
  eq(settleFromFlick(23, v, 24, { friction: f }), 3, 'coast wraps');
  eq(settleFromFlick(1, -v, 24, { friction: f }), 21, 'coast back wraps');
  // tiny velocity: coast 0.01² / 0.01 = 0.01, snaps to nearest
  eq(settleFromFlick(5.2, 0.01, 24, { friction: f }), 5, 'nudge does not skip');
  eq(settleFromFlick(5, 2, 24, { friction: f, maxCoastDetents: 2 }), 7, 'coast is capped');
});

test('shortestDelta picks the wrapping way', () => {
  eq(shortestDelta(0, 3, 24), 3, 'forward');
  eq(shortestDelta(0, 23, 24), -1, 'back over the join');
  eq(shortestDelta(23, 1, 24), 2, 'forward over the join');
  eq(shortestDelta(0, 12, 24), 12, 'half turn prefers + when equal? 12 is exactly half, d=12 not > 12');
});

if (failed) { console.error(`lockWheel: ${failed} failed`); process.exitCode = 1; } else console.log('lockWheel ok');
