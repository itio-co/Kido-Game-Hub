// nes-wish-accepted-actions: accepted wishes count as read, cannot be rejected, and can be cancelled into the new
// status 'cancelled' (ยกเลิก). All behind flag feature:wish-accepted-actions (on for God by default).
// Worker over in-memory SQLite (node:sqlite) standing in for D1. Test-only tokens; never a real secret.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const { default: worker } = await load('worker/index.ts');
const wish = await load('src/modules/god/wish.ts');
const sha = (s) => createHash('sha256').update(s).digest('hex');

// pure rules
assert.equal(wish.nextStatus('accepted', 'reject', true), null, 'flag: accepted cannot be rejected');
assert.equal(wish.nextStatus('accepted', 'reject', false), 'rejected', 'no flag: old rule');
assert.equal(wish.nextStatus('new', 'reject', true), 'rejected');
assert.equal(wish.nextStatus('accepted', 'cancel', true), 'cancelled');
assert.equal(wish.nextStatus('accepted', 'cancel', false), null, 'cancel only with the flag');
for (const from of ['new', 'rejected', 'in_progress', 'released', 'cancelled']) assert.equal(wish.nextStatus(from, 'cancel', true), null, from);
assert.equal(wish.nextStatus('cancelled', 'accept', true), null);
assert.equal(wish.nextStatus('cancelled', 'progress', true), null);
assert.ok(wish.WISH_STATUSES.includes('cancelled'));

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE players (
  playerId TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', token_hash TEXT,
  created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'player', role_updated_at INTEGER, role_updated_by TEXT
)`);
const TOKENS = { player: 'test-only-player-token', god: 'test-only-god-token', super_god: 'test-only-super-token' };
for (const role of ['player', 'god', 'super_god']) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run('waa-' + role + '-000000001', role, sha(TOKENS[role]), 1, 1, role);
}
const db = {
  prepare(sql) {
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
  },
  async batch() { return []; },
};
const kvValues = new Map();
const kv = {
  async getWithMetadata() { return { value: null, metadata: null }; },
  async get(key, type) { const raw = kvValues.get(key); return raw == null ? null : type === 'json' ? JSON.parse(raw) : raw; },
  async put(key, value) { kvValues.set(key, value); },
  async delete(key) { kvValues.delete(key); },
};
const env = { APP_BASE: '/never', ASSETS_KV: kv, DB: db, GOD_ADMIN_PASSWORD: 'test-only-password' };
const req = (path, init) => new Request('https://games.itio.space/never' + path, init);
const j = (headers = {}) => ({ 'content-type': 'application/json', ...headers });
const bearer = (role) => ({ authorization: 'Bearer ' + TOKENS[role] });
const call = (path, { method = 'GET', headers = bearer('super_god'), body } = {}) =>
  worker.fetch(req(path, { method, headers: j(headers), body: body === undefined ? undefined : JSON.stringify(body) }), env);
const ok = async (res, status = 200) => { assert.equal(res.status, status, res.status + ' ' + (await res.clone().text())); return res.json(); };
// These cases exercise a manual accept, so the author is a player (a God wish is already accepted).
const grantPlayer = await call('/api/god/policies', { method: 'POST', body: { name: 'player may wish', effect: 'allow', subjects: [{ type: 'role', id: 'player' }], actions: ['wishes:create'] } });
assert.equal(grantPlayer.status, 201, await grantPlayer.clone().text());
const post = async (text) => (await ok(await call('/api/wishes', { method: 'POST', headers: bearer('player'), body: { text } }))).wish.id;
const move = (id, action, role = 'super_god', body = {}) => call('/api/god/wishes/' + id + '/' + action, { method: 'POST', headers: bearer(role), body });
const get = async (id) => (await ok(await call('/api/god/wishes/' + id))).wish;
const unreadTotal = async () => (await ok(await call('/api/god/wishes?unread=1'))).total;

const a = await post('accepted wish');
const b = await post('new wish');
const c = await post('to be in progress');
assert.equal(await unreadTotal(), 3);

// 1. accepting marks the wish read
let w = (await ok(await move(a, 'accept', 'god'))).wish;
assert.equal(w.status, 'accepted');
assert.ok(w.readAt, 'accepting marks the wish read');
// an older accepted wish that was never marked read still counts as read
await ok(await move(c, 'accept', 'god'));
sqlite.prepare('UPDATE god_wishes SET read_at=NULL WHERE id=?').run(c);
assert.equal(await unreadTotal(), 1, 'accepted wishes are not unread');
const unreadList = await ok(await call('/api/god/wishes?unread=1'));
assert.deepEqual(unreadList.wishes.map((x) => x.id), [b]);

// 2. accepted cannot be rejected
assert.equal((await move(a, 'reject', 'god')).status, 409);
assert.equal((await get(a)).status, 'accepted');
assert.equal((await ok(await move(b, 'reject', 'god'))).wish.status, 'rejected', 'a new wish can still be rejected');

// 3. cancel: accepted -> cancelled, audited
assert.equal((await move(a, 'cancel', 'player')).status, 403);
w = (await ok(await move(a, 'cancel', 'god'))).wish;
assert.equal(w.status, 'cancelled');
assert.equal((await move(a, 'cancel', 'god')).status, 409, 'already cancelled');
assert.equal((await move(b, 'cancel', 'god')).status, 409, 'a rejected wish cannot be cancelled');
assert.deepEqual(sqlite.prepare('SELECT action FROM god_wish_events WHERE wish_id=? ORDER BY id').all(a).map((r) => r.action), ['accept', 'cancel']);
assert.equal((await ok(await call('/api/god/wishes?status=cancelled'))).wishes.map((x) => x.id).join(), a, 'cancelled filter');
assert.equal((await call('/api/god/wishes?status=cancelled', { headers: bearer('player') })).status, 403);

// in progress cannot be cancelled
await ok(await move(c, 'progress', 'super_god', { storyId: 'nes-wish-accepted-actions' }));
assert.equal((await move(c, 'cancel')).status, 409, 'in progress cannot be cancelled');
assert.equal((await get(c)).status, 'in_progress');

// flag off (deny for god and super_god): old behaviour
const deny = await call('/api/god/policies', { method: 'POST', body: { name: 'flag off', effect: 'deny', subjects: [{ type: 'role', id: 'god' }, { type: 'role', id: 'super_god' }], actions: ['feature:wish-accepted-actions'] } });
assert.equal(deny.status, 201, await deny.clone().text());
const d = await post('flag off wish');
w = (await ok(await move(d, 'accept', 'god'))).wish;
assert.equal(w.readAt, null, 'flag off: accept does not mark read');
assert.equal((await move(d, 'cancel', 'god')).status, 404, 'flag off: no cancel endpoint');
assert.equal((await ok(await move(d, 'reject', 'god'))).wish.status, 'rejected', 'flag off: accepted can be rejected');
assert.equal((await call('/api/god/wishes?status=cancelled')).status, 200, 'listing cancelled stays readable');

console.log('wishAcceptedActions: accepted = read, no reject after accept, cancel to cancelled, flag off fallback passed');
