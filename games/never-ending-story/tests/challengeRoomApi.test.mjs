// nes-challenge-room-code-6char: 6-character Crockford Base32 Challenge Room codes through the real Worker
// over SQLite (node:sqlite standing in for D1). POST /never/api/challenges, GET /never/api/challenges/:code
// (lowercase + lookalike normalization, 404), and the short page route /never/c/:code.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const { default: worker } = await load('worker/index.ts');
const codes = await load('src/modules/share/codes.ts');
const rooms = codes;

function d1(db) {
  const norm = (a) => a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
  const prepare = (sql) => {
    let args = [];
    const s = {
      bind(...a) { args = norm(a); return s; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
    return s;
  };
  return { prepare, async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; } };
}

const INDEX = new TextEncoder().encode('<!doctype html><html><head></head><body><div id="app"></div></body></html>');
const KV = {
  async getWithMetadata(key) {
    if (key === '/index.html') return { value: INDEX, metadata: { ct: 'text/html; charset=utf-8', h: 'test' } };
    return { value: null, metadata: null };
  },
  async get() { return null; }, async put() {}, async delete() {},
};
const envOf = (sqlite) => ({ DB: d1(sqlite), ASSETS_KV: KV, APP_BASE: '/never', INVITE_MODE: 'public' });
const call = (env, path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const page = (env, path, init = {}) => worker.fetch(new Request('https://games.itio.space/never' + path, init), env);
const JSON_H = { 'content-type': 'application/json' };
const post = (env, body) => call(env, '/challenges', { method: 'POST', headers: JSON_H, body: JSON.stringify(body) });

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); };

// --- code generation + normalization (pure)
{
  const A = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  assert.equal(codes.CHALLENGE_ALPHABET, A, 'Crockford alphabet');
  for (let i = 0; i < 500; i++) {
    const c = codes.newChallengeCode();
    assert.match(c, /^[0-9A-HJKMNP-TV-Z]{6}$/, 'generated code is 6 Crockford chars: ' + c);
  }
  assert.equal(codes.normalizeChallengeCode('k7m3p9'), 'K7M3P9', 'lowercase');
  assert.equal(codes.normalizeChallengeCode(' k7m-3p9 '), 'K7M3P9', 'spaces and hyphens');
  assert.equal(codes.normalizeChallengeCode('oIl3p9'), '0113P9', 'lookalikes O->0, I/L->1');
  assert.equal(codes.normalizeChallengeCode('K7M3PU'), null, 'U is not Crockford');
  assert.equal(codes.normalizeChallengeCode('K7M3P'), null, 'too short');
  assert.equal(codes.normalizeChallengeCode('K7M3P99'), null, 'too long');
  assert.equal(codes.challengeCodeFromPath('/never/c/k7m3p9'), 'K7M3P9');
  assert.equal(codes.challengeCodeFromPath('/never/c/k7m3p9/'), 'K7M3P9');
  assert.equal(codes.challengeCodeFromPath('/never/r/k7m3p9'), null);
  assert.equal(codes.challengeRoomUrl('https://games.itio.space', '/never', 'K7M3P9'), 'https://games.itio.space/never/c/K7M3P9');
  assert.equal(rooms.meawdokuHashForRoom({ targetType: 'stage', gameId: 'meawdoku', payload: { difficulty: 'easy', board: 21, score: 1200, time: 80, stars: 3 } }), '#/challenge/meawdoku/easy/21?score=1200&time=80&stars=3');
  assert.equal(rooms.meawdokuHashForRoom({ targetType: 'stage', gameId: 'meawdoku', payload: { difficulty: 'hard', board: 3 } }), '#/challenge/meawdoku/hard/3');
  assert.equal(rooms.meawdokuHashForRoom({ targetType: 'game', gameId: 'sudoku', payload: {} }), null);
  passed++;
}

// --- API on a fresh database WITHOUT the table in schema (Worker creates it on first use)
{
  const sqlite = new DatabaseSync(':memory:');
  const schema = readFileSync('worker/schema.sql', 'utf8').replace(/CREATE TABLE IF NOT EXISTS challenge_rooms[\s\S]*?\);/, '').replace(/CREATE UNIQUE INDEX IF NOT EXISTS challenge_rooms_fingerprint[^;]*;/, '');
  sqlite.exec(schema);
  sqlite.exec(readFileSync('worker/migrations/035_challenge_rooms.sql', 'utf8'));
  const env = envOf(sqlite);

  const body = { targetType: 'stage', gameId: 'meawdoku', payload: { difficulty: 'easy', board: 21, score: 1200, time: 80, stars: 3, invite: 'U382V5C9' } };
  const res = await post(env, body);
  assert.equal(res.status, 200, await res.clone().text());
  const created = await res.json();
  assert.equal(created.ok, true);
  assert.match(created.code, /^[0-9A-HJKMNP-TV-Z]{6}$/);
  assert.equal(created.url, 'https://games.itio.space/never/c/' + created.code);

  // Idempotent: the same challenge gets the same code.
  const again = await (await post(env, { payload: { invite: 'U382V5C9', stars: 3, time: 80, score: 1200, board: 21, difficulty: 'easy' }, gameId: 'meawdoku' })).json();
  assert.equal(again.code, created.code, 'same challenge reuses its code');
  const other = await (await post(env, { ...body, payload: { ...body.payload, board: 22 } })).json();
  assert.notEqual(other.code, created.code, 'different board gets its own code');

  const row = sqlite.prepare('SELECT * FROM challenge_rooms WHERE code=?').get(created.code);
  assert.equal(row.target_type, 'stage');
  assert.equal(row.game_id, 'meawdoku');
  assert.ok(row.created_at > 0);

  for (const variant of [created.code, created.code.toLowerCase(), created.code.split('').join('-')]) {
    const g = await call(env, '/challenges/' + variant);
    assert.equal(g.status, 200, 'GET ' + variant);
    const got = await g.json();
    assert.equal(got.code, created.code);
    assert.equal(got.targetType, 'stage');
    assert.equal(got.gameId, 'meawdoku');
    assert.deepEqual(got.payload, body.payload);
  }
  // Lookalikes: a stored code containing 0 / 1 typed as O / I / L still resolves.
  const look = sqlite.prepare('SELECT code FROM challenge_rooms').all().map((r) => r.code);
  const typed = created.code.replace(/0/g, 'O').replace(/1/g, 'l').toLowerCase();
  const g2 = await call(env, '/challenges/' + typed);
  assert.equal(g2.status, 200, 'lookalike typed code resolves: ' + typed);
  assert.equal((await g2.json()).code, created.code);
  ok(look.length === 2, 'two rooms stored');

  const missing = await call(env, '/challenges/ZZZZZZ');
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { ok: false, error: 'not_found' });
  const bad = await call(env, '/challenges/UUUUUU');
  assert.equal(bad.status, 404);

  const badBody = await post(env, { gameId: 'meawdoku', payload: { difficulty: 'insane', board: 1 } });
  assert.equal(badBody.status, 400);
  const badTarget = await post(env, { targetType: 'planet', gameId: 'meawdoku', payload: {} });
  assert.equal(badTarget.status, 400);
  const getList = await call(env, '/challenges');
  assert.equal(getList.status, 405);

  // Short page route, case-insensitive, serves the app shell with <base href="/never/">.
  for (const p of ['/c/' + created.code, '/c/' + created.code.toLowerCase(), '/c/' + created.code + '/']) {
    const pg = await page(env, p);
    assert.equal(pg.status, 200, 'page ' + p);
    const html = await pg.text();
    assert.match(html, /<base href="\/never\/">/, 'base href injected for ' + p);
    assert.match(html, /id="app"/, 'app shell for ' + p);
    assert.equal(pg.headers.get('cache-control'), 'no-store');
  }
  const head = await page(env, '/c/' + created.code, { method: 'HEAD' });
  assert.equal(head.status, 200);
  passed++;
}

// --- schema.sql fresh install already has the table
{
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
  assert.ok(sqlite.prepare("SELECT name FROM sqlite_master WHERE name='challenge_rooms'").get(), 'schema.sql has challenge_rooms');
  const env = envOf(sqlite);
  const r = await post(env, { targetType: 'event', gameId: 'event-01', worldId: 'world-1', payload: { a: 1 } });
  assert.equal(r.status, 200, await r.clone().text());
  passed++;
}

// wrangler routes /never/c/* through the Worker first.
{
  const w = readFileSync('wrangler.jsonc', 'utf8');
  assert.match(w, /"\/never\/c\/\*"/, 'run_worker_first includes /never/c/*');
  passed++;
}

console.log('challengeRoomApi.test.mjs ok (' + passed + ' groups)');
