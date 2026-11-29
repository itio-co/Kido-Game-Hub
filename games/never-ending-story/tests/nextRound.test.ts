// Win flow: score summary → play again → streak screen (if counted) → splash/loading → fresh session.
import { runNextRound, type NextRoundDeps, type RoundStep } from '../src/modules/minigame-core/nextRound.ts';
import { beginRoundGate, dismissCelebrate, endRoundGate, offerCelebrate, playHeldCelebrate, resetStreakGate, subscribeCelebrate } from '../src/lib/streakGate.ts';

declare const process: { exitCode?: number };
let failed = 0;
let passed = 0;
async function test(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}
const flush = () => new Promise<void>((r) => setTimeout(r, 0));
function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
const view = { count: 3, best: 3, batteries: 2, today: 'x' } as never;

/** Manual clock: wait(ms) resolves only when the test advances it. */
function harness() {
  const log: string[] = [];
  const settle = deferred();
  const waits: Array<{ ms: number; done: () => void }> = [];
  let gates = 0;
  const deps: NextRoundDeps = {
    settle: () => settle.promise.then(() => void log.push('settled')),
    celebrate: () => playHeldCelebrate().then((shown) => void log.push(shown ? 'streak-dismissed' : 'no-streak')).then(() => true),
    beginGate: () => { gates++; beginRoundGate(); },
    endGate: () => { gates--; endRoundGate(); },
    wait: (ms) => new Promise<void>((r) => waits.push({ ms, done: r })),
  };
  return { log, settle, waits, deps, gates: () => gates };
}

await test('streak screen comes before the splash, and the new session starts only after the splash', async () => {
  resetStreakGate();
  let shown: unknown = null;
  subscribeCelebrate((c) => (shown = c));
  const h = harness();
  const steps: RoundStep[] = [];
  const ready = deferred();
  let started = 0;
  const done = runNextRound({ start: () => { started++; h.log.push('start'); }, ready: () => ready.promise, onStep: (s) => steps.push(s) }, h.deps);
  await flush();
  ok(steps.join() === 'settling' && started === 0, `waits for the win report first: ${steps}`);
  // The server reply lands while the gate is open: held, not shown on its own.
  offerCelebrate({ view, batteryGranted: false });
  await flush();
  ok(shown === null, 'the streak screen is not shown by itself while the gate is open');
  h.settle.resolve();
  await flush();
  ok(steps.join() === 'settling,streak' && shown !== null && started === 0, `streak screen up, game not started: ${steps}`);
  dismissCelebrate();
  await flush();
  ok(steps.at(-1) === 'splash' && started === 0, `splash after the streak screen: ${steps}`);
  ok(h.waits.length === 1 && h.waits[0].ms >= 600 && h.waits[0].ms <= 800, `minimum splash time ${h.waits[0]?.ms}`);
  h.waits[0].done();
  await flush();
  ok(started === 0, 'minimum time alone does not start the game: the splash waits for the ready signal');
  ready.resolve();
  await done;
  ok(started === 1 && steps.at(-1) === 'start', `started once, last: ${steps}`);
  ok(h.log.join() === 'settled,streak-dismissed,start', h.log.join());
  ok(h.gates() === 0, 'gate closed');
});

await test('ready first still waits for the minimum splash time', async () => {
  resetStreakGate();
  const h = harness();
  h.settle.resolve();
  let started = false;
  const done = runNextRound({ start: () => (started = true), ready: () => undefined }, h.deps);
  await flush(); await flush();
  ok(!started && h.waits.length === 1, 'splash still up before the minimum time');
  h.waits[0].done();
  await done;
  ok(started, 'then the game starts');
  ok(h.log.join() === 'settled,no-streak', `no streak screen when the win did not complete the day: ${h.log}`);
});

await test('a failing ready signal does not block the next round', async () => {
  resetStreakGate();
  const h = harness();
  h.settle.resolve();
  let started = false;
  const done = runNextRound({ start: () => (started = true), ready: () => Promise.reject(new Error('img')) }, h.deps);
  await flush(); await flush();
  h.waits[0].done();
  await done;
  ok(started, 'started');
});

await test('leaving during the gate (back/exit) cancels: no new session, no stuck gate, streak shown later', async () => {
  resetStreakGate();
  let shown: unknown = null;
  subscribeCelebrate((c) => (shown = c));
  const h = harness();
  let alive = true;
  let started = false;
  const done = runNextRound({ start: () => (started = true), alive: () => alive }, h.deps);
  await flush();
  offerCelebrate({ view, batteryGranted: true });
  alive = false;
  h.settle.resolve();
  const step = await done;
  ok(step === 'cancelled' && !started, `cancelled: ${step}`);
  ok(h.gates() === 0, 'gate closed');
  await flush();
  ok(shown !== null, 'the held streak screen shows once nothing owns the screen');
});

await test('only one streak screen: a second offer while one is up is ignored', async () => {
  resetStreakGate();
  const seen: unknown[] = [];
  subscribeCelebrate((c) => { if (c) seen.push(c); });
  offerCelebrate({ view, batteryGranted: false });
  offerCelebrate({ view, batteryGranted: true });
  await flush();
  ok(seen.length === 1, `one screen, got ${seen.length}`);
  dismissCelebrate();
  ok(!(await playHeldCelebrate()), 'nothing left to show');
});

console.log(`nextRound: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
