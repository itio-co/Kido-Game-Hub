// Rules + star-rules API through the real Worker over SQLite (node:sqlite standing in for D1): public GET /api/rules, the generic
// God routes (rules:configure), the star-rules routes (minigame:configure), the feature flag, validation, audit, reset.
// Test-only password and tokens; never a real secret. Run by `npm test`.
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
const TOKENS = { player: 'test-only-rul-player', god: 'test-only-rul-god', super_god: 'test-only-rul-super' };
const IDS = { player: 'rul-player-0000001', god: 'rul-god-000000001', super_god: 'rul-super-00000001' };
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
let cookie = '';
const as = (who, init = {}) => ({ ...init, headers: { 'content-type': 'application/json', ...(who === 'cookie' ? { cookie } : who ? { authorization: `Bearer ${TOKENS[who]}` } : {}), ...(init.headers ?? {}) } });
const call = async (path, who, init) => {
  const r = await worker.fetch(new Request(url('/god' + path), as(who, init)), env);
  return { status: r.status, body: await r.json() };
};
const send = (path, who, body, method = 'POST') => call(path, who, { method, body: JSON.stringify(body) });

const login = await worker.fetch(new Request(url('/god/login'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'test-only-password' }) }), env);
assert.equal(login.status, 200);
cookie = login.headers.get('set-cookie').split(';')[0];


const pub = async () => { const r = await worker.fetch(new Request(url('/rules')), env); return { status: r.status, cache: r.headers.get('cache-control'), body: await r.json() }; };

// ---- public read: empty at first, no auth needed, short cache
let r = await pub();
assert.equal(r.status, 200);
assert.deepEqual(r.body, { ok: true, rules: {} });
assert.match(r.cache, /max-age=30/);

// ---- auth: anonymous 401, player 403, god 403 (no policy grants either action by default)
for (const [p, init] of [['/rules'], ['/rules/stars:river-crossing', { method: 'PUT', body: '{}' }], ['/rules/stars:river-crossing', { method: 'DELETE' }], ['/star-rules'], ['/star-rules/river-crossing', { method: 'PUT', body: '{}' }], ['/star-rules/river-crossing', { method: 'DELETE' }]]) {
  assert.equal((await call(p, null, init)).status, 401, `anonymous ${init?.method ?? 'GET'} ${p}`);
  assert.equal((await call(p, 'player', init)).status, 403, `player ${init?.method ?? 'GET'} ${p}`);
  assert.equal((await call(p, 'god', init)).status, 403, `god without a policy ${init?.method ?? 'GET'} ${p}`);
}
const godActions = (await call('/me', 'god')).body.actions;
assert.ok(godActions.includes('feature:rules-admin'), 'god has the flag by default');
assert.ok(!godActions.includes('rules:configure') && !godActions.includes('minigame:configure'), 'configure actions are not in the god seed');
for (const who of ['super_god', 'cookie']) {
  const a = (await call('/me', who)).body.actions;
  assert.ok(a.includes('rules:configure') && a.includes('minigame:configure') && a.includes('feature:rules-admin'), `${who} has all three`);
}
assert.equal(sqlite.prepare("SELECT count(*) n FROM god_meta WHERE key LIKE 'rules%'").get().n, 0, 'denied calls wrote nothing');

// ---- star rule: the friendly body is validated and turned into the 3 / 2 / 1 rule set
const trips = (three, two, extra = {}) => ({ metrics: { trips: { three, two, better: 'lower' } }, ...extra });
r = await send('/star-rules/river-crossing', 'super_god', trips(4, 6), 'PUT');
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.audit.actor, 'super_god:rul-supe', 'audit names the role and the first 8 characters, never a token');
assert.equal(r.body.audit.action, 'set');
r = await pub();
assert.deepEqual(r.body.rules['stars:river-crossing'], {
  rules: [{ when: { all: [{ metric: 'trips', op: '<=', value: 4 }] }, then: 3 }, { when: { all: [{ metric: 'trips', op: '<=', value: 6 }] }, then: 2 }],
  otherwise: 1,
});
// the public list serves it to players straight away
// no limit for 2 stars (null) and a required yes/no condition for 3 stars
r = await send('/star-rules/color-paths?scope=hard', 'super_god', { metrics: { moves: { three: 20, two: null, better: 'lower' } }, flags: ['fullCover'] }, 'PUT');
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.deepEqual((await pub()).body.rules['stars:color-paths@hard'], {
  rules: [{ when: { all: [{ metric: 'moves', op: '<=', value: 20 }, { metric: 'fullCover', op: '==', value: true }] }, then: 3 }, { when: { all: [] }, then: 2 }],
  otherwise: 1,
});
// higher-is-better metric (score)
r = await send('/star-rules/some-score-game', 'super_god', { metrics: { score: { three: 1400, two: 900, better: 'higher' } } }, 'PUT');
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal((await pub()).body.rules['stars:some-score-game'].rules[0].when.all[0].op, '>=');

// ---- validation: monotonic, ranges, shapes, ids
const badStar = async (path, body, why) => {
  const x = await send(path, 'super_god', body, 'PUT');
  assert.equal(x.status, x.body.error === 'no such star rule' ? 404 : 400, `${why}: ${JSON.stringify(x.body)}`);
  assert.equal(x.body.ok, false, why);
};
await badStar('/star-rules/river-crossing', trips(6, 4), 'lower metric: 3-star limit above the 2-star limit');
await badStar('/star-rules/river-crossing', { metrics: { score: { three: 900, two: 1400, better: 'higher' } } }, 'higher metric: 3-star limit below the 2-star limit');
await badStar('/star-rules/river-crossing', trips(null, 4), 'a 2-star limit without a 3-star limit');
await badStar('/star-rules/river-crossing', trips(-1, 4), 'negative');
await badStar('/star-rules/river-crossing', trips(3, 2_000_000), 'above the range');
await badStar('/star-rules/river-crossing', trips('3', 4), 'not a number');
await badStar('/star-rules/river-crossing', trips(Number.NaN, 4), 'NaN');
await badStar('/star-rules/river-crossing', { metrics: { trips: { three: 3, two: 4, better: 'sideways' } } }, 'bad direction');
await badStar('/star-rules/river-crossing', { metrics: { 'bad id!': { three: 1, two: 2, better: 'lower' } } }, 'bad metric id');
await badStar('/star-rules/river-crossing', { metrics: {} }, 'no metrics');
await badStar('/star-rules/river-crossing', trips(3, 4, { flags: ['not ok'] }), 'bad flag id');
await badStar('/star-rules/river-crossing', {}, 'empty body');
await badStar('/star-rules/Bad_Game', trips(3, 4), 'bad game id');
await badStar('/star-rules/river-crossing?scope=a%20b', trips(3, 4), 'bad scope');
assert.deepEqual((await pub()).body.rules['stars:river-crossing'].rules[0].when.all[0].value, 4, 'a rejected save changes nothing');

// ---- generic rules API: shape and limits only, key shape, round trip
const set = { rules: [{ when: { any: [{ metric: 'a', op: '>=', value: 5 }, { metric: 'b', op: '==', value: true }] }, then: 'gold' }], otherwise: 'none' };
r = await send('/rules/unlock:demo', 'super_god', { ruleSet: set }, 'PUT');
assert.equal(r.status, 200, JSON.stringify(r.body));
r = await call('/rules', 'super_god');
assert.deepEqual(Object.keys(r.body.rules).sort(), ['stars:color-paths@hard', 'stars:river-crossing', 'stars:some-score-game', 'unlock:demo']);
assert.deepEqual(r.body.rules['unlock:demo'], set);
const badRule = async (key, ruleSet, why) => { const x = await send(`/rules/${encodeURIComponent(key)}`, 'super_god', { ruleSet }, 'PUT'); assert.ok([400, 404].includes(x.status), `${why}: ${x.status}`); assert.equal(x.body.ok, false); };
await badRule('unlock:demo', { rules: [{ when: { metric: 'a', op: '~', value: 1 }, then: 1 }], otherwise: 0 }, 'bad operator');
await badRule('unlock:demo', { rules: [{ when: { metric: 'a', op: '<=', value: '3' }, then: 1 }], otherwise: 0 }, 'string compared with <=');
await badRule('unlock:demo', { rules: [{ when: { metric: 'a', op: '==', value: 1e12 }, then: 1 }], otherwise: 0 }, 'number out of range');
await badRule('unlock:demo', { rules: Array.from({ length: 21 }, () => ({ when: { all: [] }, then: 1 })), otherwise: 0 }, 'too many rules');
await badRule('unlock:demo', { rules: [{ when: { all: [{ all: [{ all: [{ all: [] }] }] }] }, then: 1 }], otherwise: 0 }, 'groups nested too deep');
await badRule('unlock:demo', { rules: [{ when: { all: [], any: [] }, then: 1 }], otherwise: 0 }, 'two group keys');
await badRule('unlock:demo', { rules: [], otherwise: { x: 1 } }, 'object outcome');
await badRule('unlock:demo', { rules: [], otherwise: 0, extra: 1 }, 'unknown field');
await badRule('Bad Key', set, 'bad key');
await badRule('unlock:demo@', set, 'empty scope');

// ---- reset (DELETE) goes back to the code default and is audited with before / after
r = await call('/star-rules/river-crossing', 'super_god', { method: 'DELETE' });
assert.equal(r.status, 200);
assert.equal(r.body.audit.action, 'reset');
assert.equal(r.body.audit.before.rules[0].when.all[0].value, 4);
assert.equal(r.body.audit.after, null);
assert.equal('stars:river-crossing' in (await pub()).body.rules, false);
r = await call('/star-rules', 'super_god');
assert.deepEqual(Object.keys(r.body.rules).sort(), ['stars:color-paths@hard', 'stars:some-score-game'], 'the star list holds star rules only');
assert.deepEqual(r.body.audit.map((a) => a.action).slice(0, 2), ['reset', 'set'], 'newest first');
assert.ok(r.body.audit.every((a) => a.key.startsWith('stars:')));
assert.ok((await call('/rules', 'super_god')).body.audit.some((a) => a.key === 'unlock:demo'), 'the generic audit has everything');

// ---- the audit is capped
for (let i = 0; i < 55; i++) await send('/star-rules/cap-test', 'super_god', trips(1 + (i % 3), 5), 'PUT');
assert.equal(JSON.parse(sqlite.prepare("SELECT value FROM god_meta WHERE key='rules-audit'").get().value).length, 50);

// ---- policy: god needs minigame:configure; the flag can be switched off with a deny policy
const grant = (actions, name, effect = 'allow') => send('/policies', 'super_god', { name, effect, subjects: [{ type: 'role', id: 'god' }], actions });
assert.equal((await grant(['minigame:configure'], 'God configures minigames')).status, 201);
assert.equal((await call('/star-rules', 'god')).status, 200, 'god with the action and the default flag');
assert.equal((await send('/star-rules/river-crossing', 'god', trips(3, 5), 'PUT')).status, 200);
assert.equal((await call('/rules', 'god')).status, 403, 'minigame:configure does not open the generic rules routes');
assert.equal((await grant(['rules:configure'], 'God configures rules')).status, 201);
assert.equal((await call('/rules', 'god')).status, 200);
assert.equal((await grant(['feature:rules-admin'], 'Flag off for god', 'deny')).status, 201);
assert.equal((await call('/star-rules', 'god')).status, 403, 'flag off: star rules closed');
assert.equal((await call('/rules', 'god')).status, 403, 'flag off: rules closed');
assert.equal((await call('/star-rules', 'super_god')).status, 200, 'super_god cannot be denied');
assert.equal((await pub()).status, 200, 'players still receive stored rules while the page is off');

console.log('rules + star-rules http ok');
