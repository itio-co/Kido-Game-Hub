// rhythm 1.4.0 mash beat (pure parts): the phase switch, the single input, the ring clock and the gain per tap.
import { mashPhase, ringLeft, tapAction, tapGain, type RhythmMash } from '../src/modules/rhythm/mash.ts';

declare const process: { exitCode?: number };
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

const SOON = 1200;

test('phase switches stir -> soon -> mash -> stir as the cue arrives and the ring closes', () => {
  const cueAt = 10_000;
  ok(mashPhase(5_000, cueAt, null, SOON) === 'stir', 'far from the cue is stir');
  ok(mashPhase(8_799, cueAt, null, SOON) === 'stir', 'just outside soonMs is stir');
  ok(mashPhase(8_800, cueAt, null, SOON) === 'soon', 'inside soonMs is soon');
  ok(mashPhase(9_999, cueAt, null, SOON) === 'soon', 'right before the cue is soon');
  ok(mashPhase(10_000, cueAt, 13_000, SOON) === 'mash', 'an open ring is mash');
  ok(mashPhase(12_999, cueAt, 13_000, SOON) === 'mash', 'still mash until it closes');
  ok(mashPhase(13_001, 17_500, null, SOON) === 'stir', 'after the ring the next cue is far, so stir');
});

test('no later cue (Infinity) never leaves stir', () => {
  ok(mashPhase(59_000, Infinity, null, SOON) === 'stir', 'stir');
});

test('one input: only the mash phase runs the mash action; stir and soon stir', () => {
  ok(tapAction('stir') === 'stir', 'stir');
  ok(tapAction('soon') === 'stir', 'soon is still a stir');
  ok(tapAction('mash') === 'mash', 'mash');
});

test('ring drains from 1 to 0 over the duration and clamps', () => {
  ok(ringLeft(0, 3000, 3000) === 1, 'full at the start');
  ok(Math.abs(ringLeft(1500, 3000, 3000) - 0.5) < 1e-9, 'half way');
  ok(ringLeft(3000, 3000, 3000) === 0, 'empty at the end');
  ok(ringLeft(4000, 3000, 3000) === 0, 'clamped below');
  ok(ringLeft(-500, 3000, 3000) === 1, 'clamped above');
  ok(ringLeft(0, 3000, 0) === 0, 'zero duration');
});

const curve: Pick<RhythmMash, 'score' | 'progress'> = { score: (n) => Math.round(8 * (1.2 ** Math.min(n, 24) - 1)), progress: (n) => Math.min(1, n / 15) };

test('tapGain is the step of the curve and sums back to the total', () => {
  let score = 0;
  let progress = 0;
  for (let n = 0; n < 20; n++) {
    const g = tapGain(curve, n);
    ok(g.score >= 0 && g.progress >= 0, 'never negative');
    score += g.score;
    progress += g.progress;
  }
  ok(score === curve.score(20), `score ${score} !== ${curve.score(20)}`);
  ok(Math.abs(progress - curve.progress(20)) < 1e-9, 'progress sums');
});

test('tapGain after the cap is zero (cap lives in the curve)', () => {
  ok(tapGain(curve, 24).score === 0 && tapGain(curve, 40).score === 0, 'flat past the cap');
  ok(tapGain(curve, -3).score === tapGain(curve, 0).score, 'negative taps clamp to 0');
});

if (failed) process.exitCode = 1;
console.log(`rhythmMash: ${failed ? `${failed} failed` : 'ok'}`);
