// Client daily check-in (nes-streak-daily-checkin): checks in once per Bangkok day per player, only with a player token,
// checks in when the token arrives later in the session, retries after a failure, and pending wins no longer raise the streak.
// Run by `npm test`. No real network.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.location = { origin: 'https://games.itio.space' };
const docListeners = {};
globalThis.document = { querySelector: () => null, addEventListener(type, fn) { (docListeners[type] ??= []).push(fn); }, visibilityState: 'visible' };
const listeners = {};
globalThis.window = {
  addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
  dispatchEvent: (ev) => { for (const fn of listeners[ev.type] ?? []) fn(ev); return true; },
};
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
};

const PID = 'client-checkin-player-01';
store.set('nesg.playerId.v1', JSON.stringify({ playerId: PID, nickname: 'Tester' }));

const realNow = Date.now;
let now = Date.parse('2026-12-10T03:00:00Z'); // 10:00 Bangkok
Date.now = () => now;
const dayOf = (ms) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);

const calls = [];
let failCheckin = false;
let countedDay = null;
globalThis.fetch = async (url) => {
  const path = new URL(String(url)).pathname;
  calls.push(path);
  const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  if (path.endsWith('/api/players/register')) return json({ ok: true, token: 'test-only-bearer-late' });
  if (path.endsWith('/api/players/me/streak/checkin')) {
    if (failCheckin) return json({ ok: false }, 503);
    const today = dayOf(now);
    const counted = countedDay !== today;
    countedDay = today;
    return json({ ok: true, streak: { view: { count: 3, best: 3, batteries: 2, maxBatteries: 2, totalWins: 0, today, state: 'done', refillIn: 0, days: [] }, token: 'st1.test', check: 'ok', counted, refilled: false, batteryGranted: false } });
  }
  return json({ ok: true });
};
const checkins = () => calls.filter((p) => p.endsWith('/streak/checkin')).length;

const bundle = await rolldown({
  input: 'src/lib/cloudSync.ts',
  plugins: [{
    name: 'stub-events',
    resolveId(id) {
      if (id.includes('event-01') || id.includes('event-core')) return '\0' + id;
    },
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
const tick = () => new Promise((r) => setTimeout(r, 20));

try {
  // No player token (visitor / waiting list): no check-in.
  await sync.checkInStreak();
  assert.equal(checkins(), 0, 'no token: no check-in');

  // Token arrives later in the session (passed the invite gate): check in at that point.
  let celebrated = 0;
  window.addEventListener('nes-streak', (ev) => { if (ev.detail?.counted) celebrated += 1; });
  assert.equal(await sync.ensureToken(), 'test-only-bearer-late');
  await tick();
  assert.equal(checkins(), 1, 'token stored: check-in sent');
  assert.equal(celebrated, 1, 'counted check-in offers the celebration');
  assert.equal(JSON.parse(store.get('nesg.streakCheckin.v1')).day, '2026-12-10');

  // Same Bangkok day: no more requests.
  await sync.checkInStreak();
  await sync.checkInStreak();
  assert.equal(checkins(), 1, 'once per Bangkok day');

  // Next Bangkok day, app entry: checks in again.
  now = Date.parse('2026-12-10T17:05:00Z'); // 00:05 Bangkok, 11 Dec
  sync.startBackgroundSync();
  await tick();
  assert.equal(checkins(), 2, 'app entry on a new day checks in');
  for (const fn of docListeners.visibilitychange ?? []) fn();
  await tick();
  assert.equal(checkins(), 2, 'foreground on the same day does not spam');
  now = Date.parse('2026-12-11T17:05:00Z'); // 12 Dec Bangkok
  for (const fn of docListeners.visibilitychange ?? []) fn();
  await tick();
  assert.equal(checkins(), 3, 'foreground on a new Bangkok day checks in');

  // A failed check-in is not remembered, so the next try sends again.
  now = Date.parse('2026-12-12T17:05:00Z'); // 13 Dec Bangkok
  failCheckin = true;
  await sync.checkInStreak();
  assert.equal(checkins(), 4);
  assert.equal(JSON.parse(store.get('nesg.streakCheckin.v1')).day, '2026-12-12', 'failure does not mark the day');
  failCheckin = false;
  await sync.checkInStreak();
  assert.equal(checkins(), 5, 'retried after failure');

  // The displayed streak is the last server view; nothing local is added.
  store.set('nesg.streak.v1', JSON.stringify({ token: 'st1.test', view: { count: 2, best: 2, batteries: 2, maxBatteries: 2, totalWins: 0, today: '2026-12-13', state: 'open', refillIn: 1, days: [] }, at: 0 }));
  assert.equal(sync.readStreak().view.count, 2);
  assert.equal(sync.readStreak().view.state, 'open');
  assert.ok(!sync.readStreak().pending);
} finally {
  Date.now = realNow;
}
console.log('streak check-in client: token required, late token, once per Bangkok day, foreground new day, retry after failure, no optimistic wins');
