// nes-wish-running-number: every wish gets a short stable running number (#1, #2, ...) in creation order.
// Backfill of existing wishes by created time (migration 028 and the Worker's first-use ensure), max+1 for new wishes,
// numbers never change or get reused, `number` in the wish API, and lookup by `#N` / `N` as well as the id.
// Real SQLite (node:sqlite) standing in for D1. Test-only password and tokens; never a real secret.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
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

// ---- pure: references
assert.deepEqual(wish.wishRef('#15'), { column: 'wish_no', value: 15 });
assert.deepEqual(wish.wishRef('15'), { column: 'wish_no', value: 15 });
assert.deepEqual(wish.wishRef('U2n6fXeAUtQOVPPXpDb_B7os'), { column: 'id', value: 'U2n6fXeAUtQOVPPXpDb_B7os' });
for (const bad of ['', '#', '#0', '0', '#-1', '1.5', '#abc', 'short', '#15 ', '1234567890']) assert.equal(wish.wishRef(bad), null, `bad ref ${JSON.stringify(bad)}`);

// ---- migration 028 backfill on a pre-028 database (old schema, no wish_no)
const old = new DatabaseSync(':memory:');
for (const f of ['005_wishes.sql', '010_wish_status.sql', '016_wish_images.sql']) old.exec(readFileSync(`worker/migrations/${f}`, 'utf8'));
const seed = (db, id, at) => db.prepare('INSERT INTO god_wishes (id, created_at, created_iso, day_bkk, text) VALUES (?,?,?,?,?)')
  .run(id, at, new Date(at).toISOString(), '2026-12-01', `wish ${id}`);
// inserted out of time order: rowid order c,a,b,d ; created order a,b,c,d (b and c share a time -> insertion order)
seed(old, 'cccccccccccccccc', 3000);
seed(old, 'aaaaaaaaaaaaaaaa', 1000);
seed(old, 'bbbbbbbbbbbbbbbb', 3000);
seed(old, 'dddddddddddddddd', 4000);
old.exec(readFileSync('worker/migrations/028_wish_number.sql', 'utf8'));
const numbers = (db) => Object.fromEntries(db.prepare('SELECT id, wish_no FROM god_wishes ORDER BY wish_no').all().map((r) => [r.id[0], r.wish_no]));
assert.deepEqual(numbers(old), { a: 1, c: 2, b: 3, d: 4 }, 'backfill by created time, insertion order on ties');
assert.equal(old.prepare('SELECT last_no FROM god_wish_seq WHERE id=1').get().last_no, 4);
assert.throws(() => old.exec(readFileSync('worker/migrations/028_wish_number.sql', 'utf8')), /duplicate column/, 'migration is a one-time ALTER');
old.exec(readFileSync('worker/migrations/034_wish_title.sql', 'utf8'));
assert.throws(() => old.exec(readFileSync('worker/migrations/034_wish_title.sql', 'utf8')), /duplicate column/, 'title migration is a one-time ALTER');

// fresh schema.sql already has the column and the counter table
const fresh = new DatabaseSync(':memory:');
fresh.exec(readFileSync('worker/schema.sql', 'utf8'));
const cols = (db) => db.prepare('PRAGMA table_info(god_wishes)').all().map((c) => c.name).sort();
assert.deepEqual(cols(fresh), cols(old), 'schema.sql matches a migrated database');
assert.ok(fresh.prepare("SELECT name FROM sqlite_master WHERE name='god_wish_seq'").get());

// ---- Worker on a pre-028 database: first wish request adds the column and backfills
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE players (
  playerId TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', token_hash TEXT,
  created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'player', role_updated_at INTEGER, role_updated_by TEXT
)`);
const sha = (s) => createHash('sha256').update(s).digest('hex');
const TOKENS = { a: 'test-only-author-token', b: 'test-only-other-token' };
sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)').run('wish-author-00001', 'a', sha(TOKENS.a), 1, 1, 'player');
sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)').run('wish-other-000002', 'b', sha(TOKENS.b), 1, 1, 'a_god');
for (const f of ['005_wishes.sql', '010_wish_status.sql', '016_wish_images.sql']) sqlite.exec(readFileSync(`worker/migrations/${f}`, 'utf8'));
seed(sqlite, 'oooooooooooooooo1', 1000);
seed(sqlite, 'oooooooooooooooo3', 3000);
seed(sqlite, 'oooooooooooooooo2', 2000);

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
const env = { APP_BASE: '/never', DB: db, GOD_ADMIN_PASSWORD: 'test-only-password' };
const req = (path, init) => new Request('https://games.itio.space/never' + path, init);
const j = (headers = {}) => ({ 'content-type': 'application/json', ...headers });
const bearer = (k) => ({ authorization: `Bearer ${TOKENS[k]}` });
const login = await worker.fetch(req('/api/god/login', { method: 'POST', headers: j(), body: JSON.stringify({ password: 'test-only-password' }) }), env);
const cookie = login.headers.get('set-cookie').split(';')[0];
const call = (path, { method = 'GET', headers = { cookie }, body } = {}) =>
  worker.fetch(req(path, { method, headers: j(headers), body: body === undefined ? undefined : JSON.stringify(body) }), env);
const ok = async (res, status = 200) => { assert.equal(res.status, status, `${res.status} ${await res.clone().text()}`); return res.json(); };

let listed = await ok(await call('/api/god/wishes'));
assert.deepEqual(listed.wishes.map((w) => [w.id.slice(-1), w.number]), [['1', 1], ['2', 2], ['3', 3]], 'Worker backfills existing wishes by created time');

// ---- new wishes get max+1. The author is a player, so the wish stays new and can still be revised or deleted.
const grant = await call('/api/god/policies', { method: 'POST', body: { name: 'player may wish', effect: 'allow', subjects: [{ type: 'role', id: 'player' }], actions: ['wishes:create'] } });
assert.equal(grant.status, 201, await grant.clone().text());
const post = async (text) => (await ok(await call('/api/wishes', { method: 'POST', headers: bearer('a'), body: { text } }))).wish;
const w4 = await post('four');
const w5 = await post('five');
assert.equal(w4.number, 4, 'create response carries the number');
assert.equal(w5.number, 5);

// ---- lookup by id, #N and N
for (const ref of [w4.id, '4', '%234']) {
  const r = await ok(await call(`/api/god/wishes/${ref}`));
  assert.equal(r.wish.id, w4.id, `GET by ${ref}`);
  assert.equal(r.wish.number, 4);
}
assert.equal((await call('/api/god/wishes/99')).status, 404);
assert.equal((await call('/api/god/wishes/%230')).status, 400);

// ---- numbers never change: revise re-stamps created_at, number stays
const revised = (await ok(await call(`/api/god/wishes/${w4.id}`, { method: 'PUT', headers: bearer('a'), body: { text: 'four edited' } }))).wish;
assert.equal(revised.number, 4, 'revise keeps the number');

// ---- deleting the newest wish does not let its number be reused
await ok(await call(`/api/god/wishes/${w5.id}`, { method: 'DELETE', headers: bearer('a') }));
const w6 = await post('six');
assert.equal(w6.number, 6, 'deleted #5 is not reused');
listed = await ok(await call('/api/god/wishes'));
assert.deepEqual(listed.wishes.map((w) => w.number), [1, 2, 3, 4, 6]);

// ---- status moves by number
let moved = (await ok(await call('/api/god/wishes/%236/accept', { method: 'POST' }))).wish;
assert.equal(moved.id, w6.id);
assert.equal(moved.number, 6);
const made = await ok(await call('/api/god/service-accounts', { method: 'POST', body: { name: 'grant-a-wish-bot' } }));
const bot = { authorization: `Bearer ${made.token}` };
moved = (await ok(await call('/api/god/wishes/6/progress', { method: 'POST', headers: bot, body: { storyId: 'nes-wish-running-number' } }))).wish;
assert.equal(moved.status, 'in_progress');
moved = (await ok(await call(`/api/god/wishes/%236/released`, { method: 'POST', headers: bot, body: { version: '0.11.3' } }))).wish;
assert.equal(moved.status, 'released');
assert.equal(moved.number, 6);
const svc = await ok(await call('/api/god/wishes/%236', { headers: bot }));
assert.equal(svc.wish.number, 6, 'service view carries the number');
const svcList = await ok(await call('/api/god/wishes?status=released', { headers: bot }));
assert.deepEqual(svcList.wishes.map((w) => w.number), [6]);
assert.equal((await call('/api/god/wishes/4', { headers: bot })).status, 404, 'service still cannot see a new wish by number');

console.log('wishNumber: refs, migration + Worker backfill, max+1, stable after revise/delete, lookup and status moves by #N passed');
