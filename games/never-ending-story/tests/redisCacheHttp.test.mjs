// Redis read cache (core, story nes-redis-d1-cache) through the real Worker over SQLite, with a mocked Upstash REST API.
// Fake credentials only; never a real secret. Run by `npm test`.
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

const sha = (s) => createHash('sha256').update(s).digest('hex');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
const TOKENS = { a: 'test-only-redis-player-a', b: 'test-only-redis-player-b', super_god: 'test-only-redis-super' };
const IDS = { a: 'rds-player-a-000001', b: 'rds-player-b-000001', super_god: 'rds-super-000000001' };
for (const k of Object.keys(TOKENS)) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run(IDS[k], `nick-${k}`, sha(TOKENS[k]), 1, 1, k === 'super_god' ? 'super_god' : 'player');
}
const norm = (a) => a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
let d1Reads = 0;
const db = {
  prepare(sql) {
    let args = [];
    const s = {
      bind(...a) { args = norm(a); return s; },
      async first() { if (/^\s*SELECT/i.test(sql)) d1Reads++; return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { d1Reads++; return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
    return s;
  },
  async batch(list) {
    sqlite.exec('SAVEPOINT b');
    try { const out = []; for (const s of list) out.push(await s.run()); sqlite.exec('RELEASE b'); return out; }
    catch (e) { sqlite.exec('ROLLBACK TO b'); sqlite.exec('RELEASE b'); throw e; }
  },
};
const kv = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };
const base = { APP_BASE: '/never', ASSETS_KV: kv, DB: db, GOD_ADMIN_PASSWORD: 'test-only-password' };
const env = { ...base, UPSTASH_REDIS_REST_URL: 'https://redis.test.invalid', UPSTASH_REDIS_REST_TOKEN: 'test-only-redis-token' };

// Mock Upstash REST /pipeline.
const store = new Map();
const log = [];
let mode = 'ok';
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const u = String(input);
  if (!u.startsWith('https://redis.test.invalid')) return realFetch(input, init);
  assert.equal(init.headers.authorization, 'Bearer test-only-redis-token');
  const cmds = JSON.parse(init.body);
  log.push(cmds.map((c) => c[0] + ' ' + c[1]).join(', '));
  if (mode === 'error') throw new TypeError('network down');
  if (mode === 'http500') return new Response('nope', { status: 500 });
  if (mode === 'hang') return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
  const out = cmds.map(([op, key, val, , ttl]) => {
    if (op === 'GET') return { result: store.has(key) ? store.get(key).v : null };
    if (op === 'SET') { store.set(key, { v: val, ttl }); return { result: 'OK' }; }
    if (op === 'DEL') { let n = 0; for (const k of [key, ...cmds[0].slice(2)].slice(0, 99)) if (store.delete(k)) n++; return { result: n }; }
    return { error: 'unknown' };
  });
  return Response.json(out);
};

const url = (p) => 'https://games.itio.space/never/api' + p;
const call = async (method, path, { token, body, e = env } = {}) => {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await worker.fetch(new Request(url(path), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), e);
  return { status: r.status, cc: r.headers.get('cache-control'), body: await r.json() };
};
const redisCalls = () => log.length;

// 1. No secrets: Redis is never called, D1 answers as before.
{
  const before = redisCalls();
  const r = await call('GET', '/rules', { e: base });
  assert.equal(r.status, 200);
  assert.equal(redisCalls(), before, 'no Redis call without secrets');
}

// 2. Public rules: miss stores with TTL 300, hit skips D1, keeps cache-control.
{
  store.clear(); log.length = 0;
  const miss = await call('GET', '/rules');
  assert.equal(miss.status, 200);
  assert.equal(miss.cc, 'public, max-age=30');
  assert.ok(store.has('nes:cache:v1:public:rules'), 'rules stored');
  assert.equal(store.get('nes:cache:v1:public:rules').ttl, 300);
  d1Reads = 0;
  const hit = await call('GET', '/rules');
  assert.deepEqual(hit.body, miss.body);
  assert.equal(hit.cc, 'public, max-age=30');
  assert.equal(d1Reads, 0, 'hit does not read D1');
  for (const p of ['/settings', '/profiles']) {
    const a = await call('GET', p);
    d1Reads = 0;
    const b = await call('GET', p);
    assert.deepEqual(b.body, a.body);
    assert.equal(d1Reads, 0, p + ' hit');
  }
}

// 3. God writes rules -> public rules cache dropped.
{
  const set = { rules: [{ when: { any: [{ metric: 'a', op: '>=', value: 5 }] }, then: 'gold' }], otherwise: 'none' };
  const w = await call('PUT', '/god/rules/unlock:demo', { token: TOKENS.super_god, body: { ruleSet: set } });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  assert.ok(!store.has('nes:cache:v1:public:rules'), 'rules invalidated');
  const r = await call('GET', '/rules');
  assert.ok(r.body.rules['unlock:demo'], 'fresh rules after God save');
}

// 4. Per-player state/home: keyed per player, PUT invalidates, other players untouched.
{
  store.clear();
  assert.equal((await call('PUT', '/players/me/state', { token: TOKENS.a, body: { rev: 0, data: { n: 1 } } })).status, 200);
  assert.equal((await call('PUT', '/players/me/state', { token: TOKENS.b, body: { rev: 0, data: { n: 2 } } })).status, 200);
  const a1 = await call('GET', '/players/me/state', { token: TOKENS.a });
  const b1 = await call('GET', '/players/me/state', { token: TOKENS.b });
  assert.equal(a1.body.data.n, 1);
  assert.equal(b1.body.data.n, 2);
  assert.ok(store.has('nes:cache:v1:player:state:' + IDS.a) && store.has('nes:cache:v1:player:state:' + IDS.b), 'per-player keys');
  assert.equal(store.get('nes:cache:v1:player:state:' + IDS.a).ttl, 60);
  d1Reads = 0;
  const a2 = await call('GET', '/players/me/state', { token: TOKENS.a });
  assert.deepEqual(a2.body, a1.body);
  assert.equal(a2.cc, 'no-store');
  assert.equal((await call('GET', '/players/me/state')).status, 401, 'no token is still 401');
  assert.equal((await call('PUT', '/players/me/state', { token: TOKENS.a, body: { rev: 1, data: { n: 11 } } })).status, 200);
  assert.ok(!store.has('nes:cache:v1:player:state:' + IDS.a), 'PUT invalidates own state');
  assert.ok(store.has('nes:cache:v1:player:state:' + IDS.b), 'other player kept');
  assert.equal((await call('GET', '/players/me/state', { token: TOKENS.a })).body.data.n, 11, 'fresh after PUT');
  assert.equal((await call('PUT', '/players/me/home', { token: TOKENS.b, body: { rev: 0, data: { room: 1 } } })).status, 200);
  await call('GET', '/players/me/home', { token: TOKENS.b });
  assert.ok(store.has('nes:cache:v1:player:home:' + IDS.b));
  assert.equal((await call('PUT', '/players/me/home', { token: TOKENS.b, body: { rev: 1, data: { room: 2 } } })).status, 200);
  assert.ok(!store.has('nes:cache:v1:player:home:' + IDS.b), 'PUT home invalidates');
  assert.equal((await call('GET', '/players/me/home', { token: TOKENS.b })).body.data.room, 2);
}

// 5. Redis failures never fail a request: network error, HTTP 500, hang (timeout), and cooldown skips Redis.
for (const m of ['error', 'http500', 'hang']) {
  mode = m;
  const t0 = Date.now();
  const r = await call('GET', '/settings');
  assert.equal(r.status, 200, m + ' falls back to D1');
  assert.ok(Date.now() - t0 < 2000, m + ' returns quickly');
  const before = redisCalls();
  const s = await call('GET', '/players/me/state', { token: TOKENS.a });
  assert.equal(s.status, 200);
  assert.equal(redisCalls(), before, m + ': cooldown skips Redis');
  // let the cooldown pass
  const realNow = Date.now;
  Date.now = () => realNow() + 31_000;
  mode = 'ok';
  await call('GET', '/health');
  Date.now = realNow;
}
mode = 'ok';
assert.equal((await call('GET', '/settings')).status, 200);

console.log('redisCacheHttp: ok');
