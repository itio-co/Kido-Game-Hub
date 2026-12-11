// minigame-core StartCountdown clock: 3-2-1-go, pause holds, game timers stay frozen until done.
import {
  START_COUNTDOWN_STEP_MS,
  START_COUNTDOWN_STEPS,
  countdownStep,
  startCountdown,
  tickCountdown,
  tickGameClock,
} from '../src/modules/minigame-core/startCountdown.ts';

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

test('steps are 3, 2, 1, then go, about one second each', () => {
  let c = startCountdown();
  ok(START_COUNTDOWN_STEP_MS === 1000, '1 s steps');
  ok(START_COUNTDOWN_STEPS.join() === '3,2,1,go', 'order');
  ok(countdownStep(c) === 3 && !c.done, 'starts at 3');
  c = tickCountdown(c, 999);
  ok(countdownStep(c) === 3 && !c.done, 'still 3 just before the second');
  c = tickCountdown(c, 1);
  ok(countdownStep(c) === 2, 'then 2');
  c = tickCountdown(c, 1000);
  ok(countdownStep(c) === 1, 'then 1');
  c = tickCountdown(c, 1000);
  ok(countdownStep(c) === 'go', 'then go');
  c = tickCountdown(c, 1000);
  ok(c.done && countdownStep(c) === null, 'done after go');
});

test('a paused tick (dt 0) does not advance the step', () => {
  let c = startCountdown();
  c = tickCountdown(c, 400);
  const held = tickCountdown(c, 0);
  ok(held.index === c.index && held.remainingMs === c.remainingMs && !held.done, 'held');
  c = tickCountdown(held, 600);
  ok(countdownStep(c) === 2, 'resumes from the remaining time');
});

test('the game timer does not run during the countdown', () => {
  let c = startCountdown();
  let gameMs = 0;
  for (let i = 0; i < 8; i++) {
    ok(!c.done, 'still counting');
    gameMs = tickGameClock(gameMs, c, 500);
    c = tickCountdown(c, 500);
  }
  ok(c.done, 'countdown finished after 4 s');
  ok(gameMs === 0, `game clock stayed at 0 during countdown, got ${gameMs}`);
  gameMs = tickGameClock(gameMs, c, 250);
  ok(gameMs === 250, 'game clock starts only after the countdown is done');
});

if (failed) process.exitCode = 1;
console.log(`startCountdown: ${failed ? `${failed} failed` : 'ok'}`);
