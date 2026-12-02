// Circuit breaker: opens after consecutive failures, half-open probes with backoff, closes on a passing probe.
import assert from 'node:assert/strict';
import { Breaker, BREAKER } from '../src/lib/breaker.ts';

function harness(probeResults) {
  const timers = [];
  const states = [];
  let id = 0;
  let probes = 0;
  const b = new Breaker({
    probe: async () => { probes++; return probeResults.length ? probeResults.shift() : true; },
    onChange: (s) => states.push(s),
    setTimer: (fn, ms) => { const t = { fn, ms, id: ++id }; timers.push(t); return t.id; },
    clearTimer: (h) => { const i = timers.findIndex((t) => t.id === h); if (i >= 0) timers.splice(i, 1); },
  });
  const fire = async () => { const t = timers.shift(); assert.ok(t, 'a timer is pending'); t.fn(); await new Promise((r) => setImmediate(r)); };
  return { b, timers, states, fire, probes: () => probes };
}

// 1. Failures below the threshold keep the breaker closed and speed up probing.
{
  const h = harness([false, false, true]);
  h.b.start();
  await new Promise((r) => setImmediate(r));
  assert.equal(h.b.consecutiveFailures, 1);
  assert.equal(h.b.current, 'online');
  assert.equal(h.timers[0].ms, BREAKER.retryFastMs, 'fast retry while failures are pending');
  await h.fire();
  assert.equal(h.b.consecutiveFailures, 2);
  assert.equal(h.b.current, 'online');
  await h.fire(); // third probe passes: counter resets, back to the idle ping
  assert.equal(h.b.consecutiveFailures, 0);
  assert.equal(h.timers[0].ms, BREAKER.onlineEveryMs);
  assert.deepEqual(h.states, []);
}

// 2. N consecutive failures open the breaker; probes back off; a passing probe closes it.
{
  const h = harness([false, false, false, false, false, false, true]);
  h.b.start();
  await new Promise((r) => setImmediate(r));
  await h.fire();
  await h.fire(); // third failure
  assert.equal(h.b.current, 'offline');
  assert.deepEqual(h.states, ['offline']);
  const waits = [];
  for (let i = 0; i < 3; i++) {
    waits.push(h.timers[0].ms);
    await h.fire();
  }
  assert.deepEqual(waits, [5000, 10_000, 20_000], 'exponential backoff while open');
  assert.equal(h.b.current, 'offline');
  await h.fire(); // 7th probe overall passes
  assert.equal(h.b.current, 'online');
  assert.deepEqual(h.states, ['offline', 'online']);
  assert.equal(h.timers[0].ms, BREAKER.onlineEveryMs);
}

// 3. Backoff is capped.
{
  const h = harness(Array(20).fill(false));
  h.b.start();
  await new Promise((r) => setImmediate(r));
  for (let i = 0; i < 12; i++) await h.fire();
  assert.equal(h.timers[0].ms, BREAKER.backoffMs.at(-1));
}

// 4. API call outcomes count like probes; one success resets the streak of failures.
{
  const h = harness([true]);
  h.b.start();
  await new Promise((r) => setImmediate(r));
  h.b.report(false); h.b.report(false);
  assert.equal(h.b.current, 'online');
  h.b.report(true);
  h.b.report(false); h.b.report(false);
  assert.equal(h.b.current, 'online', 'success reset the count');
  h.b.report(false);
  assert.equal(h.b.current, 'offline');
}

// 5. Browser hints: `offline` opens at once; `online` probes immediately and resets the backoff.
{
  const h = harness([false, true]);
  h.b.start();
  await new Promise((r) => setImmediate(r));
  h.b.hintOffline();
  assert.equal(h.b.current, 'offline');
  h.b.hintOnline();
  await new Promise((r) => setImmediate(r));
  assert.equal(h.b.current, 'online');
  assert.deepEqual(h.states, ['offline', 'online']);
}
console.log('breaker ok');
