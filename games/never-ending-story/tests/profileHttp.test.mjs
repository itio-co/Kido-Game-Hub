// Profiles API (module profile) through the real Worker over SQLite (node:sqlite standing in for D1): public GET /api/profiles,
// God routes (profile:configure + feature:profile-admin), validation against the posted schema, add / copy / edit / reset / remove,
// audit. Test-only tokens; never a real secret. Run by `npm test`.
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


const pub = async (p = '/profiles') => { const r = await worker.fetch(new Request(url(p)), env); return { status: r.status, cache: r.headers.get('cache-control'), body: await r.json() }; };
const SCHEMA = { fields: [{ id: 'mistakesAllowed', type: 'enum', options: ['off', '3', '5', '10'] }, { id: 'maxHints', type: 'number', min: 0, max: 9, integer: true }, { id: 'highlight', type: 'boolean' }], defaults: ['example-easy', 'example-normal', 'example-hard'] };
const P = (mistakesAllowed, maxHints, highlight, extra = {}) => ({ schema: SCHEMA, profile: { values: { mistakesAllowed, maxHints, highlight }, ...extra } });

// ---- public read: empty, no auth, short cache
let r = await pub();
assert.equal(r.status, 200);
assert.deepEqual(r.body, { ok: true, profiles: {} });
assert.match(r.cache, /max-age=30/);

// ---- auth: anonymous 401, player 403, god 403 (profile:configure is not in the god seed)
for (const [p, init] of [['/profiles'], ['/profiles/profile/example/example-hard', { method: 'PUT', body: '{}' }], ['/profiles/profile/example/example-hard', { method: 'DELETE', body: '{}' }]]) {
  assert.equal((await call(p, null, init)).status, 401, `anonymous ${init?.method ?? 'GET'} ${p}`);
  assert.equal((await call(p, 'player', init)).status, 403, `player ${init?.method ?? 'GET'} ${p}`);
  assert.equal((await call(p, 'god', init)).status, 403, `god ${init?.method ?? 'GET'} ${p}`);
}
const godActions = (await call('/me', 'god')).body.actions;
assert.ok(godActions.includes('feature:profile-admin') && !godActions.includes('profile:configure'), 'god: flag by default, action not');
const superActions = (await call('/me', 'super_god')).body.actions;
assert.ok(superActions.includes('profile:configure') && superActions.includes('feature:profile-admin'), 'super_god has both');
const playerActions = (await call('/me', 'player')).body.actions ?? [];
assert.ok(!playerActions.includes('feature:profile-admin'), 'players never get the flag');
assert.equal(sqlite.prepare("SELECT (SELECT count(*) FROM profiles) + (SELECT count(*) FROM profile_audit) n").get().n, 0, 'denied calls wrote nothing');

// ---- edit a default profile: stored, audited, public
r = await send('/profiles/profile/example/example-hard', 'super_god', P('5', 2, true, { label: 'ยากขึ้น', when: [{ difficulty: 'hard' }, { difficulty: 'expert' }] }), 'PUT');
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.audit.action, 'set');
assert.equal(r.body.audit.actor, 'super_god:stg-supe', 'audit names the role and 8 id characters, never a token');
assert.deepEqual((await pub()).body.profiles['profile:example:example-hard'], { values: { mistakesAllowed: '5', maxHints: 2, highlight: true }, label: 'ยากขึ้น', when: [{ difficulty: 'hard' }, { difficulty: 'expert' }] });

// ---- copy / add: a new id is an added profile
r = await send('/profiles/profile/example/example-hard-copy', 'super_god', P('5', 2, true, { when: [{ level: 9 }] }), 'PUT');
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.deepEqual(Object.keys((await pub()).body.profiles).sort(), ['profile:example:example-hard', 'profile:example:example-hard-copy']);

// ---- validation against the posted schema
const bad = async (path, b, why, status = 400) => { const x = await send(path, 'super_god', b, 'PUT'); assert.equal(x.status, status, `${why}: ${JSON.stringify(x.body)}`); assert.equal(x.body.ok, false); };
await bad('/profiles/profile/example/example-easy', P('2', 1, true), 'not an option');
await bad('/profiles/profile/example/example-easy', P('3', 10, true), 'out of range');
await bad('/profiles/profile/example/example-easy', P('3', 1.5, true), 'not whole');
await bad('/profiles/profile/example/example-easy', P('3', 1, 'yes'), 'not boolean');
await bad('/profiles/profile/example/example-easy', { schema: SCHEMA, profile: { values: { mistakesAllowed: '3', maxHints: 1 } } }, 'missing value');
await bad('/profiles/profile/example/example-easy', P('3', 1, true, { when: ['bad cond'] }), 'string condition rejected');
await bad('/profiles/profile/example/example-easy', P('3', 1, true, { when: [{}] }), 'empty condition');
await bad('/profiles/profile/example/example-easy', P('3', 1, true, { when: [{ 'bad key': 1 }] }), 'bad condition key');
await bad('/profiles/profile/example/example-easy', { schema: SCHEMA }, 'no profile');
await bad('/profiles/profile/example/example-easy', { schema: { ...SCHEMA, fields: [{ id: 'note', type: 'text' }] }, profile: { values: { note: 'x' } } }, 'text is not a profile field');
await bad('/profiles/profile/example/example-easy', { schema: { fields: [] }, profile: {} }, 'empty schema');
await bad('/profiles/profile/example/example-easy', null, 'no body');
await bad('/profiles/profile/example/Bad_Id', P('3', 1, true), 'bad profile id', 404);
assert.equal('profile:example:example-easy' in (await pub()).body.profiles, false, 'rejected saves change nothing');

// ---- reset a default (back to code), remove an added one
r = await send('/profiles/profile/example/example-hard', 'super_god', { schema: SCHEMA }, 'DELETE');
assert.equal(r.status, 200);
assert.equal(r.body.audit.action, 'reset');
assert.deepEqual(r.body.audit.before.values, { mistakesAllowed: '5', maxHints: 2, highlight: true });
r = await send('/profiles/profile/example/example-hard-copy', 'super_god', { schema: SCHEMA }, 'DELETE');
assert.equal(r.body.audit.action, 'remove');
assert.deepEqual((await pub()).body.profiles, {});
const audit = (await call('/profiles', 'super_god')).body.audit;
assert.deepEqual(audit.slice(0, 2).map((a) => a.action), ['remove', 'reset'], 'newest first');
for (let i = 0; i < 55; i++) await send('/profiles/profile/example/example-easy', 'super_god', P('3', i % 9, true), 'PUT');
assert.equal(sqlite.prepare("SELECT count(*) n FROM profile_audit").get().n, 50, 'audit capped');
assert.equal(JSON.stringify(sqlite.prepare("SELECT * FROM profile_audit").all()).includes('test-only'), false, 'no token in the audit');

// ---- hide / restore a default (Q3): only the flag changes, values kept
r = await send('/profiles/profile/example/example-normal', 'super_god', P('10', 4, false, { label: 'ปกติ' }), 'PUT');
assert.equal(r.status, 200, JSON.stringify(r.body));
r = await send('/profiles/profile/example/example-normal', 'super_god', { schema: SCHEMA, action: 'hide' }, 'PUT');
assert.equal(r.body.audit.action, 'hide', JSON.stringify(r.body));
assert.deepEqual((await pub()).body.profiles['profile:example:example-normal'], { values: { mistakesAllowed: '10', maxHints: 4, highlight: false }, label: 'ปกติ', hidden: true });
assert.equal(sqlite.prepare("SELECT hidden FROM profiles WHERE profile_id='example-normal'").get().hidden, 1);
r = await send('/profiles/profile/example/example-normal', 'super_god', { schema: SCHEMA, action: 'hide' }, 'PUT');
assert.equal(r.body.audit, null, 'hide twice: no change, no audit');
r = await send('/profiles/profile/example/example-added', 'super_god', P('3', 1, true), 'PUT');
r = await send('/profiles/profile/example/example-added', 'super_god', { schema: SCHEMA, action: 'hide' }, 'PUT');
assert.equal(r.status, 400, 'only default profiles can be hidden');
r = await send('/profiles/profile/example/example-added', 'super_god', { schema: SCHEMA }, 'DELETE');
assert.equal(r.body.audit.action, 'remove');
r = await send('/profiles/profile/example/example-normal', 'super_god', { schema: SCHEMA, action: 'restore' }, 'PUT');
assert.equal(r.body.audit.action, 'restore');
assert.equal('hidden' in (await pub()).body.profiles['profile:example:example-normal'], false);

// ---- revert from history (Q4): restore the previous state of an entry as a new audited change
const log1 = (await call('/profiles', 'super_god')).body.audit;
const hideEntry = log1.find((a) => a.action === 'restore');
assert.ok(hideEntry?.id && hideEntry.before?.hidden === true, 'entry stores the previous (hidden) state');
r = await send('/profiles/revert', 'super_god', { auditId: hideEntry.id, schema: SCHEMA });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.audit.action, 'revert');
assert.equal(r.body.audit.revertOf, hideEntry.id);
assert.equal((await pub()).body.profiles['profile:example:example-normal'].hidden, true, 'revert of restore hides again');
r = await send('/profiles/revert', 'super_god', { auditId: hideEntry.id, schema: SCHEMA });
assert.equal(r.status, 409, 'already in that state');
r = await send('/profiles/revert', 'super_god', { auditId: 'nope', schema: SCHEMA });
assert.equal(r.status, 404);
r = await send('/profiles/revert', 'god', { auditId: hideEntry.id, schema: SCHEMA });
assert.equal(r.status, 403, 'flag off for god');
r = await send('/profiles/revert', null, { auditId: hideEntry.id, schema: SCHEMA });
assert.equal(r.status, 401);
// a previous state that no longer matches the schema cannot be restored (409)
const setEntry = (await call('/profiles', 'super_god')).body.audit.find((a) => a.action === 'set' && a.key === 'profile:example:example-normal');
assert.equal(setEntry.before, null, 'did not exist before');
const narrower = { ...SCHEMA, fields: SCHEMA.fields.map((f) => (f.id === 'maxHints' ? { ...f, max: 3 } : f)) };
r = await send('/profiles/revert', 'super_god', { auditId: setEntry.id, schema: narrower });
assert.equal(r.status, 200, 'previous state (did not exist) removes the row: ' + JSON.stringify(r.body));
assert.equal('profile:example:example-normal' in (await pub()).body.profiles, false);
r = await send('/profiles/profile/example/example-normal', 'super_god', P('10', 4, false, { label: 'ปกติ' }), 'PUT');
assert.equal(r.status, 200, 'restore the removed row');
r = await send('/profiles/profile/example/example-normal', 'super_god', P('3', 2, true), 'PUT');
const editEntry = (await call('/profiles', 'super_god')).body.audit[0];
assert.equal(editEntry.before.values.maxHints, 4);
r = await send('/profiles/revert', 'super_god', { auditId: editEntry.id, schema: narrower });
assert.equal(r.status, 409, 'old values out of the new range');
assert.equal((await pub()).body.profiles['profile:example:example-normal'].values.maxHints, 2, 'failed revert changes nothing');
assert.equal(r.body.error, 'cannot-revert');
r = await send('/profiles/revert', 'super_god', { auditId: editEntry.id, schema: SCHEMA });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal((await pub()).body.profiles['profile:example:example-normal'].values.maxHints, 4);
assert.equal(sqlite.prepare("SELECT is_added FROM profiles WHERE profile_id='example-normal'").get().is_added, 0);
assert.ok(sqlite.prepare('SELECT count(*) n FROM profile_audit').get().n <= 50, 'audit stays capped');
assert.equal(sqlite.prepare("SELECT count(*) n FROM god_meta WHERE key LIKE 'profile%'").get().n, 0, 'nothing in god_meta');

// ---- policy: god with profile:configure can save; flag deny closes the God routes, public read stays
const grant = (actions, name, effect = 'allow') => send('/policies', 'super_god', { name, effect, subjects: [{ type: 'role', id: 'god' }], actions });
assert.equal((await grant(['profile:configure'], 'God configures profiles')).status, 201);
assert.equal((await call('/profiles', 'god')).status, 200, 'god with the action and the default flag');
assert.equal((await send('/profiles/profile/example/example-easy', 'god', P('off', 3, true), 'PUT')).status, 200);
assert.equal((await grant(['feature:profile-admin'], 'Profile flag off for god', 'deny')).status, 201);
assert.equal((await call('/profiles', 'god')).status, 403, 'flag off: closed');
assert.equal((await call('/profiles', 'super_god')).status, 200, 'super_god cannot be denied');
assert.equal((await pub()).status, 200, 'games still receive stored profiles while the page is off');
assert.deepEqual((await pub('/settings')).body, { ok: true, settings: {} }, 'settings untouched');

console.log('profile http ok');
