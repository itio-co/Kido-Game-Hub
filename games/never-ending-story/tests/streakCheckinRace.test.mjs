// Daily check-in review fixes (nes-streak-daily-checkin, PR #222): a late streak GET must not overwrite the
// check-in result, switching players checks in only after cleanup and only while the App listens, and a reply for the
// previous player that is still in flight is dropped. Run by `npm test`. No real network.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};
globalThis.sessionStorage = globalThis.localStorage;
globalThis.location = { origin: 'https://games.itio.space', reload: () => {} };
globalThis.document = { querySelector: () => null, addEventListener() {}, visibilityState: 'visible' };
const listeners = {};
globalThis.window = {
  addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
  dispatchEvent: (ev) => { for (const fn of listeners[ev.type] ?? []) fn(ev); return true; },
};
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
};

const realNow = Date.now;
const now = Date.parse('2026-12-20T03:00:00Z');
Date.now = () => now;
const TODAY = '2026-12-20';
const view = (count, state) => ({ count, best: count, batteries: 2, maxBatteries: 2, totalWins: 0, today: TODAY, state, refillIn: 0, days: [] });
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const deferred = () => { let resolve; const promise = new Promise((r) => (resolve = r)); return { promise, resolve }; };
const tick = () => new Promise((r) => setTimeout(r, 20));

const bundle = await rolldown({
  input: 'src/lib/cloudSync.ts',
  plugins: [{
    name: 'stub-events',
    resolveId(id) { if (id.includes('event-01') || id.includes('event-core')) return '\0' + id; },
    load(id) {
      if (!id.startsWith('\0')) return;
      if (id.includes('event-01')) return 'export const EVENT_ID = "e01";';
      return 'export function eventProgressBody() { return {}; }';
    },
  }],
});
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const sync = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

const countedEvents = [];
window.addEventListener('nes-streak', (ev) => { if (ev.detail?.counted) countedEvents.push(ev.detail.view?.count); });

try {
  // --- Race: GET starts before the check-in and answers after it, with the pre-check-in view.
  store.clear();
  store.set('nesg.playerId.v1', JSON.stringify({ playerId: 'race-player-0001', nickname: 'R' }));
  store.set('nesg.playerToken.v1', 'test-only-bearer-race');
  const getGate = deferred();
  let gets = 0;
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith('/api/players/me/streak/checkin')) return json({ ok: true, streak: { view: view(5, 'done'), token: 'st1.t', check: 'ok', counted: true, batteryGranted: true } });
    if (path.endsWith('/api/players/me/streak')) { gets++; await getGate.promise; return json({ ok: true, streak: { view: view(4, 'open'), token: 'st1.t', check: 'ok', counted: false } }); }
    return json({ ok: true });
  };
  const refreshing = sync.refreshStreak(); // startup GET, held open
  await tick();
  await sync.checkInStreak(); // check-in lands while the GET is in flight
  assert.equal(sync.readStreak().view.count, 5, 'check-in stored');
  getGate.resolve();
  const result = await refreshing;
  assert.equal(gets, 1);
  assert.equal(sync.readStreak().view.count, 5, 'late GET does not overwrite the check-in result');
  assert.equal(sync.readStreak().view.state, 'done', 'late GET does not revert today to open');
  assert.equal(result.view.count, 5, 'refreshStreak returns the newer view');

  // A GET that starts after the check-in but carries a view read before it (same day, not done) is ignored too.
  globalThis.fetch = async (url) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith('/api/players/me/streak')) return json({ ok: true, streak: { view: view(4, 'open'), token: 'st1.t', check: 'ok', counted: false } });
    return json({ ok: true });
  };
  await sync.refreshStreak();
  assert.equal(sync.readStreak().view.count, 5, 'stale same-day GET after the check-in does not uncount today');
  assert.equal(sync.readStreak().view.state, 'done');

  // refreshStreak started while a check-in is in flight waits for it before asking.
  store.delete('nesg.streakCheckin.v1');
  store.delete('nesg.streak.v1');
  const postGate = deferred();
  let order = [];
  globalThis.fetch = async (url) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith('/api/players/me/streak/checkin')) { order.push('post-start'); await postGate.promise; order.push('post-end'); return json({ ok: true, streak: { view: view(6, 'done'), token: 'st1.t', check: 'ok', counted: true } }); }
    if (path.endsWith('/api/players/me/streak')) { order.push('get'); return json({ ok: true, streak: { view: view(6, 'done'), token: 'st1.t', check: 'ok', counted: false } }); }
    return json({ ok: true });
  };
  const checkin = sync.checkInStreak();
  const refresh2 = sync.refreshStreak();
  await tick();
  assert.deepEqual(order, ['post-start'], 'GET waits for the in-flight check-in');
  postGate.resolve();
  await Promise.all([checkin, refresh2]);
  assert.deepEqual(order, ['post-start', 'post-end', 'get']);

  // --- Switch player: no check-in before the App listens (LINE callback page), check-in after cleanup.
  store.clear();
  store.set('nesg.playerId.v1', JSON.stringify({ playerId: 'switch-player-A', nickname: 'A' }));
  store.set('nesg.playerToken.v1', 'test-only-bearer-A');
  const posts = [];
  let postHold = null;
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith('/api/players/me/streak/checkin')) {
      const auth = new Headers(init.headers).get('authorization');
      posts.push({ auth, streakAtSend: store.get('nesg.streak.v1') ?? null });
      if (postHold) await postHold.promise;
      const count = auth?.endsWith('-A') ? 2 : 9;
      return json({ ok: true, streak: { view: view(count, 'done'), token: 'st1.t', check: 'ok', counted: true } });
    }
    return json({ ok: true });
  };
  sync.setStreakAppListening(false);
  sync.switchPlayer('switch-player-B', 'test-only-bearer-B', 'B');
  await tick();
  assert.equal(posts.length, 0, 'switch before the App listens does not check in (next boot does)');

  // Previous player's check-in in flight when the switch happens.
  store.set('nesg.playerId.v1', JSON.stringify({ playerId: 'switch-player-A', nickname: 'A' }));
  store.set('nesg.playerToken.v1', 'test-only-bearer-A');
  store.delete('nesg.streakCheckin.v1');
  postHold = deferred();
  const oldCheckin = sync.checkInStreak();
  await tick();
  assert.equal(posts.length, 1, 'player A check-in in flight');
  sync.setStreakAppListening(true);
  sync.switchPlayer('switch-player-B', 'test-only-bearer-B', 'B');
  await tick();
  assert.equal(posts.length, 2, 'switch while listening checks in for the new player without waiting for the old request');
  assert.ok(posts[1].auth.endsWith('-B'), 'new check-in uses the new player token');
  postHold.resolve();
  await oldCheckin;
  await tick();
  assert.equal(sync.readStreak().view.count, 9, 'late reply of the previous player is dropped');
  assert.equal(JSON.parse(store.get('nesg.streakCheckin.v1')).pid, 'switch-player-B', 'check-in mark belongs to the new player');
  const pending = sync.takePendingCheckinCelebrate();
  assert.equal(pending?.view.count, 9, 'counted check-in keeps a pending celebration until dismissed');
  assert.equal(sync.takePendingCheckinCelebrate(), null, 'pending celebration handed over once per page');
  sync.clearPendingCheckinCelebrate();
} finally {
  Date.now = realNow;
}
console.log('streak check-in race/switch: late GET ignored, refresh waits for check-in, switch checks in after cleanup only while listening, stale previous-player reply dropped');
