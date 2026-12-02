// Client: a win records a stable ledger id and reuses it as clientId when /streak/win is retried.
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
globalThis.document = { querySelector: () => null, addEventListener() {}, visibilityState: 'visible' };
const listeners = {};
globalThis.window = {
  addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
  dispatchEvent: (ev) => { for (const fn of listeners[ev.type] ?? []) fn(ev); return true; },
};
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
};

store.set('nesg.playerId.v1', JSON.stringify({ playerId: 'client-dedupe-player-01', nickname: 'T' }));
store.set('nesg.playerToken.v1', 'test-only-bearer');

const posts = [];
let lost = true;
globalThis.fetch = async (url, init = {}) => {
  const href = String(url);
  if (!href.includes('/api/players/me/streak/win')) throw new Error('unexpected fetch ' + href);
  const body = JSON.parse(init.body ?? '{}');
  posts.push(body);
  if (lost) {
    lost = false;
    throw new TypeError('network');
  }
  return new Response(JSON.stringify({
    ok: true,
    streak: { view: { count: 1, best: 1, batteries: 2, maxBatteries: 2, totalWins: 1, today: '2026-12-03', state: 'done', refillIn: 0, days: [] }, token: 'st1.test', check: 'ok', counted: true, refilled: false, batteryGranted: false },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};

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

await sync.reportStreakWin('jig', { score: 12, difficulty: 'easy' });
assert.equal(posts.length, 1, 'first attempt posted');
assert.equal(posts[0].game, 'jig');
assert.match(posts[0].clientId, /^win-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'ledger uuid is sent as clientId');
const id = posts[0].clientId;

sync.startBackgroundSync();
await new Promise((r) => setTimeout(r, 50));
assert.ok(posts.length >= 2, 'retry posted');
assert.equal(posts[1].clientId, id, 'retry reuses the same clientId');
console.log('streak/win client: ledger id is sent and reused on retry');
