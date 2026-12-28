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
let beforeFirst = null;
let failBatch = 0;
const db = {
  prepare(sql) {
    let args = [];
    const s = {
      sql,
      bind(...a) { args = norm(a); return s; },
      async first() { if (/^\s*SELECT/i.test(sql)) d1Reads++; const row = sqlite.prepare(sql).get(...args) ?? null; if (beforeFirst) await beforeFirst(sql); return row; },
      async all() { d1Reads++; const results = sqlite.prepare(sql).all(...args); if (beforeFirst) await beforeFirst(sql); return { results }; },
      async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
    return s;
  },
  async batch(list) {
    if (failBatch > 0 && --failBatch === 0) throw new Error('test: batch failed');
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
const gens = new Map();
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
  const out = cmds.map((c) => {
    const [op] = c;
    if (op === 'MGET') return { result: c.slice(1).map((k) => (store.has(k) ? store.get(k).v : gens.has(k) ? String(gens.get(k)) : null)) };
    if (op === 'EVAL') {
      const n = Number(c[2]);
      const keys = c.slice(3, 3 + n);
      const argv = c.slice(3 + n).map(String);
      if (c[1].includes('if g ~= ARGV[1]')) {
        const g = gens.has(keys[1]) ? String(gens.get(keys[1])) : '0';
        if (g !== argv[0]) return { result: 0 };
        store.set(keys[0], { v: argv[1], ttl: Number(argv[2]) });
        return { result: 1 };
      }
      for (let i = 0; i < keys.length; i += 2) { gens.set(keys[i + 1], (gens.get(keys[i + 1]) ?? 0) + 1); store.delete(keys[i]); }
      return { result: 1 };
    }
    return { error: 'unknown ' + op };
  });
  return Response.json(out);
};

const url = (p) => 'https://games.itio.space/never/api' + p;
const call = async (method, path, { token, body, e = env } = {}) => {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await worker.fetch(new Request(url(path), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), e);
  return { status: r.status, cc: r.headers.get('cache-control'), body: await r.json(), robots: r.headers.get('x-robots-tag') };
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


// Test 5 leaves a cooldown that is still running on the real clock; move this test's clock past it for good.
{ const realNow = Date.now; Date.now = () => realNow() + 60_000; }

// 6. Headers: a cache hit keeps every header of the D1 reply (x-robots-tag, cache-control).
{
  store.clear();
  for (const p of ['/rules', '/settings', '/profiles']) {
    const miss = await call('GET', p);
    d1Reads = 0;
    const hit = await call('GET', p);
    assert.equal(d1Reads, 0, p + ' hit');
    assert.equal(miss.robots, 'noindex, nofollow', p + ' miss robots');
    assert.equal(hit.robots, miss.robots, p + ' hit keeps x-robots-tag');
    assert.equal(hit.cc, miss.cc, p + ' hit keeps cache-control');
  }
}

// 7. God settings writes rules fields (saveOverride) before the settings batch: drop both public copies,
//    also when the write fails after the rules were written, and on DELETE.
{
  const LAB = { fields: [{ id: 'maxHints', type: 'number', min: 0, max: 3, integer: true }], public: true };
  const TRIPS = [{ id: 'trips', type: 'number', better: 'lower', min: 0, max: 1000000, integer: true }];
  const STARS = { fields: [{ id: 'rule', type: 'rules', ruleSet: 'stars:river-crossing', metrics: TRIPS, outcomes: [3, 2, 1], tiers: { outcomes: [3, 2], otherwise: 1, flagsAt: 3 } }], public: true };
  const starSet = (three, two) => ({ rules: [{ when: { all: [{ metric: 'trips', op: '<=', value: three }] }, then: 3 }, { when: { all: [{ metric: 'trips', op: '<=', value: two }] }, then: 2 }], otherwise: 1 });
  const fill = async () => { await call('GET', '/rules'); await call('GET', '/settings'); };
  const cached = (n) => store.has('nes:cache:v1:public:' + n);
  const storedRule = () => { const r = sqlite.prepare("SELECT value FROM god_meta WHERE key='rules:stars:river-crossing'").get(); return r ? JSON.parse(r.value) : undefined; };

  await fill();
  assert.ok(cached('rules') && cached('settings'), 'public copies cached');
  let w = await call('PUT', '/god/settings/lab/connecting-star', { token: TOKENS.super_god, body: { schema: LAB, values: { maxHints: 2 } } });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  assert.ok(!cached('settings'), 'settings write drops settings');
  assert.equal((await call('GET', '/settings')).body.settings['lab:connecting-star'].maxHints, 2);

  await fill();
  w = await call('PUT', '/god/settings/stars/river-crossing', { token: TOKENS.super_god, body: { schema: STARS, values: { rule: starSet(5, 7) } } });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  assert.ok(!cached('rules'), 'settings write of a rules field drops rules');
  assert.deepEqual((await call('GET', '/rules')).body.rules['stars:river-crossing'], starSet(5, 7), 'fresh rules after settings save');

  // rules written, then the settings batch throws
  await fill();
  failBatch = 2; // let the rules saveOverride batch through, fail the settings batch
  let threw = false;
  try { w = await call('PUT', '/god/settings/stars/river-crossing', { token: TOKENS.super_god, body: { schema: STARS, values: { rule: starSet(4, 6) } } }); } catch { threw = true; }
  failBatch = 0;
  assert.ok(threw || w.status >= 500, 'batch failure surfaces');
  assert.deepEqual(storedRule(), starSet(4, 6), 'rules were written before the failure');
  assert.ok(!cached('rules') && !cached('settings'), 'failed settings write still drops rules and settings');
  assert.deepEqual((await call('GET', '/rules')).body.rules['stars:river-crossing'], starSet(4, 6));

  await fill();
  w = await call('DELETE', '/god/settings/stars/river-crossing', { token: TOKENS.super_god, body: { schema: STARS } });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  assert.ok(!cached('rules') && !cached('settings'), 'settings DELETE drops rules and settings');
  assert.equal(storedRule(), undefined);
  assert.equal('stars:river-crossing' in (await call('GET', '/rules')).body.rules, false);

  const SCHEMA = { fields: [{ id: 'maxHints', type: 'number', min: 0, max: 9, integer: true }], defaults: ['example-easy'] };
  await call('GET', '/profiles');
  assert.ok(cached('profiles'));
  w = await call('PUT', '/god/profiles/profile/example/example-easy', { token: TOKENS.super_god, body: { schema: SCHEMA, profile: { values: { maxHints: 2 } } } });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  assert.ok(!cached('profiles'), 'profiles write drops profiles');
}

// 8. Stale-fill race: a GET that read D1 before a write must not store the old value after the write's invalidation.
{
  store.clear();
  assert.equal((await call('PUT', '/players/me/state', { token: TOKENS.b, body: { rev: 1, data: { n: 20 } } })).status, 200);
  let release;
  const gate = new Promise((r) => { release = r; });
  let reached;
  const started = new Promise((r) => { reached = r; });
  beforeFirst = async (sql) => {
    if (/FROM player_state/.test(sql)) { beforeFirst = null; reached(); await gate; }
  };
  const slow = call('GET', '/players/me/state', { token: TOKENS.b });
  await started;
  assert.equal((await call('PUT', '/players/me/state', { token: TOKENS.b, body: { rev: 2, data: { n: 21 } } })).status, 200);
  release();
  assert.equal((await slow).body.data.n, 20, 'the slow GET itself saw the old row');
  assert.ok(!store.has('nes:cache:v1:player:state:' + IDS.b), 'old value not stored after invalidation');
  assert.equal((await call('GET', '/players/me/state', { token: TOKENS.b })).body.data.n, 21, 'next GET is fresh (e.g. pullOnStartup on a new device)');

  store.clear();
  let release2; const gate2 = new Promise((r) => { release2 = r; });
  let reached2; const started2 = new Promise((r) => { reached2 = r; });
  beforeFirst = async (sql) => { if (/god_meta/.test(sql)) { beforeFirst = null; reached2(); await gate2; } };
  const slowRules = call('GET', '/rules');
  await Promise.race([started2, slowRules.then(() => { throw new Error('rules GET did not read god_meta'); })]);
  const set = { rules: [{ when: { any: [{ metric: 'a', op: '>=', value: 9 }] }, then: 'gold' }], otherwise: 'none' };
  assert.equal((await call('PUT', '/god/rules/unlock:race', { token: TOKENS.super_god, body: { ruleSet: set } })).status, 200);
  release2();
  await slowRules;
  beforeFirst = null;
  assert.ok((await call('GET', '/rules')).body.rules['unlock:race'], 'rules fresh after raced write');
}

// 9. Invalidation still reaches Redis during the failure cooldown.
{
  store.clear();
  await call('GET', '/players/me/state', { token: TOKENS.a });
  assert.ok(store.has('nes:cache:v1:player:state:' + IDS.a));
  mode = 'error';
  assert.equal((await call('GET', '/settings')).status, 200);
  mode = 'ok';
  const before = redisCalls();
  assert.equal((await call('GET', '/players/me/state', { token: TOKENS.a })).status, 200);
  assert.equal(redisCalls(), before, 'reads skip Redis during cooldown');
  const rev = sqlite.prepare('SELECT rev FROM player_state WHERE playerId=?').get(IDS.a).rev;
  assert.equal((await call('PUT', '/players/me/state', { token: TOKENS.a, body: { rev, data: { n: 77 } } })).status, 200);
  assert.ok(redisCalls() > before, 'invalidation attempted during cooldown');
  assert.ok(!store.has('nes:cache:v1:player:state:' + IDS.a), 'cooldown did not skip invalidation');
  assert.equal((await call('GET', '/players/me/state', { token: TOKENS.a })).body.data.n, 77);
}

// 10. user-admin DELETE of a player drops that player's cached state/home.
{
  { const n = Date.now; Date.now = () => n() + 31_000; } // past the cooldown from test 9
  await call('GET', '/players/me/state', { token: TOKENS.b });
  const hrev = sqlite.prepare('SELECT rev FROM player_home WHERE playerId=?').get(IDS.b)?.rev ?? 0;
  await call('PUT', '/players/me/home', { token: TOKENS.b, body: { rev: hrev, data: { room: 3 } } });
  await call('GET', '/players/me/home', { token: TOKENS.b });
  await call('GET', '/players/me/state', { token: TOKENS.b });
  assert.ok(store.has('nes:cache:v1:player:state:' + IDS.b) && store.has('nes:cache:v1:player:home:' + IDS.b), 'cached before delete');
  const d = await call('DELETE', '/god/players/' + IDS.b, { token: TOKENS.super_god });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.ok(!store.has('nes:cache:v1:player:state:' + IDS.b) && !store.has('nes:cache:v1:player:home:' + IDS.b), 'deleted player cache dropped');
}

// 11. Unauthenticated / unauthorized God writes (401/403) to rules, star-rules, settings, profiles do not touch Redis;
//     other failures (400, 404, 405) and successful writes still drop the public copies.
{
  const fill = async () => { for (const p of ['/rules', '/settings', '/profiles']) await call('GET', p); };
  const cached = (n) => store.has('nes:cache:v1:public:' + n);
  const allCached = () => cached('rules') && cached('settings') && cached('profiles');
  const writes = [
    ['PUT', '/god/rules/unlock:demo', { ruleSet: {} }],
    ['DELETE', '/god/rules/unlock:demo'],
    ['PUT', '/god/star-rules/river-crossing', {}],
    ['PUT', '/god/settings/lab/connecting-star', {}],
    ['DELETE', '/god/settings/lab/connecting-star', {}],
    ['PUT', '/god/profiles/profile/example/example-easy', {}],
    ['POST', '/god/profiles/revert', {}],
  ];
  for (const [label, token, want] of [['no auth', undefined, 401], ['player', TOKENS.a, 403]]) {
    await fill();
    assert.ok(allCached(), 'public copies cached');
    const before = redisCalls();
    for (const [method, path, body] of writes) {
      const r = await call(method, path, { token, body });
      assert.equal(r.status, want, label + ' ' + method + ' ' + path + ' ' + JSON.stringify(r.body));
    }
    assert.equal(redisCalls(), before, label + ': 401/403 writes make no Redis call');
    assert.ok(allCached(), label + ': public copies kept');
  }
  // 400 (invalid body) still drops, as do 404/405.
  await fill();
  let r = await call('PUT', '/god/rules/unlock:demo', { token: TOKENS.super_god, body: { ruleSet: 'bad' } });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.ok(!cached('rules'), '400 on rules still drops rules');
  await fill();
  r = await call('POST', '/god/settings/lab/connecting-star', { token: TOKENS.super_god, body: {} });
  assert.ok(r.status === 405 || r.status === 404, 'got ' + r.status);
  assert.ok(!cached('settings') && !cached('rules'), 'other error on settings still drops settings and rules');
  await fill();
  r = await call('PUT', '/god/profiles/profile/example/example-easy', { token: TOKENS.super_god, body: {} });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.ok(!cached('profiles'), '400 on profiles still drops profiles');
}

// 12. Player delete moved to worker/index.ts: still drops the deleted player's cache; a refused delete leaves others alone.
{
  await call('GET', '/players/me/state', { token: TOKENS.a });
  assert.ok(store.has('nes:cache:v1:player:state:' + IDS.a));
  const d = await call('DELETE', '/god/players/' + IDS.a, { token: TOKENS.a });
  assert.equal(d.status, 403, JSON.stringify(d.body));
  assert.ok(sqlite.prepare('SELECT 1 FROM players WHERE playerId=?').get(IDS.a), 'player a still exists');
  const ok = await call('DELETE', '/god/players/' + IDS.a, { token: TOKENS.super_god });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.ok(!store.has('nes:cache:v1:player:state:' + IDS.a), 'deleted player a cache dropped from worker');
}

console.log('redisCacheHttp: ok');
