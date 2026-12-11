// Settings API (module settings) through the real Worker over SQLite (node:sqlite standing in for D1): public GET /api/settings,
// God routes (settings:configure + feature:settings-admin, rules fields also rules:configure), validation, audit, reset, and that
// rules fields keep the rules:<id> storage (GET /api/rules). Test-only tokens; never a real secret. Run by `npm test`.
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
const TOKENS = { player: 'test-only-stg-player', god: 'test-only-stg-god', super_god: 'test-only-stg-super' };
const IDS = { player: 'stg-player-000001', god: 'stg-god-0000000001', super_god: 'stg-super-0000001' };
for (const k of Object.keys(TOKENS)) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run(IDS[k], `nick-${k}`, sha(TOKENS[k]), 1, 1, k);
}
const norm = (a) => a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const db = {
  prepare(sql) {
    let args = [];
    const s = {
      bind(...a) { args = norm(a); return s; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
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
const kvValues = new Map();
const kv = {
  async getWithMetadata() { return { value: null, metadata: null }; },
  async get(key, type) { const raw = kvValues.get(key); return raw == null ? null : type === 'json' ? JSON.parse(raw) : raw; },
  async put(key, value) { kvValues.set(key, value); },
  async delete(key) { kvValues.delete(key); },
};
const env = { APP_BASE: '/never', ASSETS_KV: kv, DB: db, GOD_ADMIN_PASSWORD: 'test-only-password' };
const url = (path) => 'https://games.itio.space/never/api' + path;
const cookie = "";
const as = (who, init = {}) => ({ ...init, headers: { 'content-type': 'application/json', ...(who === 'cookie' ? { cookie } : who ? { authorization: `Bearer ${TOKENS[who]}` } : {}), ...(init.headers ?? {}) } });
const call = async (path, who, init) => {
  const r = await worker.fetch(new Request(url('/god' + path), as(who, init)), env);
  return { status: r.status, body: await r.json() };
};

const send = (path, who, body, method = 'POST') => call(path, who, { method, body: JSON.stringify(body) });

const pub = async (p = '/settings') => { const r = await worker.fetch(new Request(url(p)), env); return { status: r.status, cache: r.headers.get('cache-control'), body: await r.json() }; };
const LAB = { fields: [{ id: 'maxHints', type: 'number', min: 0, max: 3, integer: true }, { id: 'startDifficulty', type: 'enum', options: ['easy', 'normal', 'hard'] }], public: true };
const TRIPS = [{ id: 'trips', type: 'number', better: 'lower', min: 0, max: 1000000, integer: true }];
const STARS = { fields: [{ id: 'rule', type: 'rules', ruleSet: 'stars:river-crossing', metrics: TRIPS, outcomes: [3, 2, 1], tiers: { outcomes: [3, 2], otherwise: 1, flagsAt: 3 } }], public: true };
const starSet = (three, two) => ({ rules: [{ when: { all: [{ metric: 'trips', op: '<=', value: three }] }, then: 3 }, { when: { all: [{ metric: 'trips', op: '<=', value: two }] }, then: 2 }], otherwise: 1 });

// ---- public read: empty, no auth, short cache
let r = await pub();
assert.equal(r.status, 200);
assert.deepEqual(r.body, { ok: true, settings: {} });
assert.match(r.cache, /max-age=30/);

// ---- auth: anonymous 401, player 403, god 403 (settings:configure is not in the god seed)
for (const [p, init] of [['/settings'], ['/settings/lab/connecting-star', { method: 'PUT', body: '{}' }], ['/settings/lab/connecting-star', { method: 'DELETE', body: '{}' }]]) {
  assert.equal((await call(p, null, init)).status, 401, `anonymous ${init?.method ?? 'GET'} ${p}`);
  assert.equal((await call(p, 'player', init)).status, 403, `player ${init?.method ?? 'GET'} ${p}`);
  assert.equal((await call(p, 'god', init)).status, 403, `god ${init?.method ?? 'GET'} ${p}`);
}
const godActions = (await call('/me', 'god')).body.actions;
assert.ok(godActions.includes('feature:settings-admin') && !godActions.includes('settings:configure'), 'god: flag by default, action not');
const superActions = (await call('/me', 'super_god')).body.actions;
assert.ok(superActions.includes('settings:configure') && superActions.includes('feature:settings-admin'), 'super_god has both');
const playerActions = (await call('/me', 'player')).body.actions ?? [];
assert.ok(!playerActions.includes('feature:settings-admin'), 'players never get the flag');
assert.equal(sqlite.prepare("SELECT count(*) n FROM god_meta WHERE key LIKE 'settings%'").get().n, 0, 'denied calls wrote nothing');

// ---- a plain setting: saved, audited, public
r = await send('/settings/lab/connecting-star', 'super_god', { schema: LAB, values: { maxHints: 1, startDifficulty: 'hard' } }, 'PUT');
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.audit.actor, 'super_god:stg-supe', 'audit names the role and 8 id characters, never a token');
assert.deepEqual(r.body.audit.after, { maxHints: 1, startDifficulty: 'hard' });
assert.deepEqual((await pub()).body.settings['lab:connecting-star'], { maxHints: 1, startDifficulty: 'hard' });
// per scope
r = await send('/settings/lab/connecting-star?scope=hard', 'super_god', { schema: LAB, values: { maxHints: 0, startDifficulty: 'hard' } }, 'PUT');
assert.equal(r.status, 200);
assert.deepEqual(Object.keys((await pub()).body.settings).sort(), ['lab:connecting-star', 'lab:connecting-star@hard']);
// God-only row never reaches the public list
r = await send('/settings/ops/secret-knob', 'super_god', { schema: { fields: [{ id: 'note', type: 'text', maxLength: 20 }], public: false }, values: { note: 'god only' } }, 'PUT');
assert.equal(r.status, 200);
assert.equal('ops:secret-knob' in (await pub()).body.settings, false, 'public: false stays off the public list');
assert.equal((await call('/settings', 'super_god')).body.settings['ops:secret-knob'].public, false, 'God list has it');

// ---- validation against the posted schema
const bad = async (path, body, why, status = 400) => { const x = await send(path, 'super_god', body, 'PUT'); assert.equal(x.status, status, `${why}: ${JSON.stringify(x.body)}`); assert.equal(x.body.ok, false); };
await bad('/settings/lab/connecting-star', { schema: LAB, values: { maxHints: 9, startDifficulty: 'hard' } }, 'out of range');
await bad('/settings/lab/connecting-star', { schema: LAB, values: { maxHints: 1.5, startDifficulty: 'hard' } }, 'not whole');
await bad('/settings/lab/connecting-star', { schema: LAB, values: { maxHints: 1, startDifficulty: 'extreme' } }, 'not an option');
await bad('/settings/lab/connecting-star', { schema: LAB, values: { maxHints: 1 } }, 'missing value');
await bad('/settings/lab/connecting-star', { schema: LAB, values: { maxHints: 1, startDifficulty: 'hard', extra: 1 } }, 'unknown field');
await bad('/settings/lab/connecting-star', { schema: { fields: [] }, values: {} }, 'empty schema');
await bad('/settings/lab/connecting-star', { schema: { fields: [{ id: 'x', type: 'colour' }] }, values: { x: 1 } }, 'unknown type');
await bad('/settings/lab/connecting-star', { schema: { fields: [{ id: 'x', type: 'text', pattern: '(a+)+'.repeat(30) }] }, values: { x: 'a' } }, 'pattern too long');
await bad('/settings/lab/connecting-star', null, 'no body');
await bad('/settings/Lab/connecting-star', { schema: LAB, values: { maxHints: 1, startDifficulty: 'hard' } }, 'bad ns', 404);
await bad('/settings/lab/connecting-star?scope=a%20b', { schema: LAB, values: { maxHints: 1, startDifficulty: 'hard' } }, 'bad scope', 404);
assert.deepEqual((await pub()).body.settings['lab:connecting-star'], { maxHints: 1, startDifficulty: 'hard' }, 'rejected saves change nothing');

// ---- a rules field: stored as rules:stars:river-crossing, so /api/rules (and computeStars) see it
r = await send('/settings/stars/river-crossing', 'super_god', { schema: STARS, values: { rule: starSet(5, 7) } }, 'PUT');
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.deepEqual((await pub('/rules')).body.rules['stars:river-crossing'], starSet(5, 7), 'rules storage kept');
assert.equal('stars:river-crossing' in (await pub()).body.settings, false, 'no empty settings row for rules-only settings');
await bad('/settings/stars/river-crossing', { schema: STARS, values: { rule: starSet(7, 5) } }, '3-star limit looser than the 2-star limit');
await bad('/settings/stars/river-crossing', { schema: STARS, values: { rule: { rules: [{ when: { any: [] }, then: 3 }, { when: { all: [] }, then: 2 }], otherwise: 1 } } }, 'not the tier shape');
await bad('/settings/stars/river-crossing', { schema: STARS, values: { rule: { rules: [], otherwise: 'gold' } } }, 'outcome not allowed');
r = await send('/settings/stars/river-crossing?scope=l2', 'super_god', { schema: STARS, values: { rule: starSet(4, 6) } }, 'PUT');
assert.equal(r.status, 200);
assert.deepEqual((await pub('/rules')).body.rules['stars:river-crossing@l2'], starSet(4, 6));
const god = await call('/settings', 'super_god');
assert.deepEqual(Object.keys(god.body.rules).sort(), ['stars:river-crossing', 'stars:river-crossing@l2'], 'God list carries the rule overrides');

// ---- reset: settings row and the rules field override, audited
r = await send('/settings/stars/river-crossing?scope=l2', 'super_god', { schema: STARS }, 'DELETE');
assert.equal(r.status, 200);
assert.equal(r.body.audit.action, 'reset');
assert.equal('stars:river-crossing@l2' in (await pub('/rules')).body.rules, false);
assert.ok('stars:river-crossing' in (await pub('/rules')).body.rules, 'the all-levels override stays');
r = await send('/settings/lab/connecting-star', 'super_god', { schema: LAB }, 'DELETE');
assert.deepEqual(r.body.audit.before, { maxHints: 1, startDifficulty: 'hard' });
assert.equal('lab:connecting-star' in (await pub()).body.settings, false);
assert.ok('lab:connecting-star@hard' in (await pub()).body.settings, 'scope row kept');
const audit = (await call('/settings', 'super_god')).body.audit;
assert.deepEqual(audit.slice(0, 2).map((a) => a.action), ['reset', 'reset'], 'newest first');
for (let i = 0; i < 55; i++) await send('/settings/lab/cap-test', 'super_god', { schema: LAB, values: { maxHints: i % 4, startDifficulty: 'easy' } }, 'PUT');
assert.equal(JSON.parse(sqlite.prepare("SELECT value FROM god_meta WHERE key='settings-audit'").get().value).length, 50, 'audit capped');
assert.equal(JSON.stringify(sqlite.prepare("SELECT value FROM god_meta WHERE key='settings-audit'").get().value).includes('test-only'), false, 'no token in the audit');

// ---- policy: god with settings:configure can save plain settings; rules fields also need rules:configure; flag deny closes it
const grant = (actions, name, effect = 'allow') => send('/policies', 'super_god', { name, effect, subjects: [{ type: 'role', id: 'god' }], actions });
assert.equal((await grant(['settings:configure'], 'God configures settings')).status, 201);
assert.equal((await call('/settings', 'god')).status, 200, 'god with the action and the default flag');
assert.equal((await send('/settings/lab/connecting-star', 'god', { schema: LAB, values: { maxHints: 2, startDifficulty: 'easy' } }, 'PUT')).status, 200);
assert.equal((await send('/settings/stars/river-crossing', 'god', { schema: STARS, values: { rule: starSet(3, 4) } }, 'PUT')).status, 403, 'rules field needs rules:configure');
assert.equal((await grant(['rules:configure'], 'God configures rules')).status, 201);
assert.equal((await send('/settings/stars/river-crossing', 'god', { schema: STARS, values: { rule: starSet(3, 4) } }, 'PUT')).status, 200);
assert.equal((await grant(['feature:settings-admin'], 'Settings flag off for god', 'deny')).status, 201);
assert.equal((await call('/settings', 'god')).status, 403, 'flag off: closed');
assert.equal((await call('/settings', 'super_god')).status, 200, 'super_god cannot be denied');
assert.equal((await pub()).status, 200, 'players still receive stored values while the page is off');

console.log('settings http ok');
