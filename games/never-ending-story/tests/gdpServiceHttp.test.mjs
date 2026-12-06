// System-account (nessa_) GDP access through RBAC (role/policy) over the real Worker and SQLite.
// A never-gdp role token can use every /gdp* route. Wish-grant tokens and comment-only policies
// stay 403 on writes. Non-GDP God routes stay 403. Run by `npm test`. Test-only password and tokens.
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

const sha = (s) => createHash('sha256').update(s).digest('hex');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE players (
  playerId TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', token_hash TEXT,
  created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'player', role_updated_at INTEGER, role_updated_by TEXT
)`);
sqlite.exec(`CREATE TABLE service_accounts (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'system',
  scopes_json TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL, rotated_at INTEGER, last_used_at INTEGER, revoked_at INTEGER
)`);
const GOD = 'test-only-gdp-svc-god';
sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
  .run('gdp-svc-god-0000001', 'nick-god', sha(GOD), 1, 1, 'god');
const legacyWish = 'nessa_legacywishgranttoken00000000001';
const legacyGdp = 'nessa_legacygdpwritetoken00000000001';
sqlite.prepare('INSERT INTO service_accounts (id, name, role, scopes_json, token_hash, created_by, created_at) VALUES (?,?,?,?,?,?,?)')
  .run('sa_legacywish01', 'legacy-wish', 'system', JSON.stringify(['wishes:read_accepted','wishes:set_progress','wishes:set_released']), sha(legacyWish), 'test', 1);
sqlite.prepare('INSERT INTO service_accounts (id, name, role, scopes_json, token_hash, created_by, created_at) VALUES (?,?,?,?,?,?,?)')
  .run('sa_legacygdp01', 'legacy-gdp', 'system', JSON.stringify(['gdp:read','gdp:comment','gdp:write']), sha(legacyGdp), 'test', 1);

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
const req = (path, init) => new Request('https://games.itio.space/never/api/god' + path, init);
const jsonH = { 'content-type': 'application/json' };
const call = async (path, headers, init = {}) => {
  const r = await worker.fetch(req(path, { ...init, headers: { ...jsonH, ...headers, ...(init.headers ?? {}) } }), env);
  const text = await r.text();
  let body = {};
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { status: r.status, body };
};
const bearer = (token) => ({ authorization: `Bearer ${token}` });

const login = await worker.fetch(req('/login', { method: 'POST', headers: jsonH, body: JSON.stringify({ password: 'test-only-password' }) }), env);
assert.equal(login.status, 200);
const cookie = { cookie: login.headers.get('set-cookie').split(';')[0] };

const makeAccount = async (name, body) => {
  const r = await call('/service-accounts', cookie, { method: 'POST', body: JSON.stringify({ name, ...body }) });
  assert.equal(r.status, 200, `create ${name}: ${r.body.error || r.status}`);
  assert.ok(typeof r.body.token === 'string' && r.body.token.startsWith('nessa_'));
  return r.body;
};

const fullBody = await makeAccount('never-gdp', { role: 'never_gdp' });
assert.equal(fullBody.account.role, 'never_gdp');
const full = fullBody.token;
const commentsOnly = (await makeAccount('gdp-comments', { scopes: ['gdp:read', 'gdp:comment'] })).token;
const wishOnlyBody = await makeAccount('wish-bot', { scopes: ['wishes:read_accepted', 'wishes:set_progress', 'wishes:set_released'] });
assert.equal(wishOnlyBody.account.role, 'wish_grant');
const wishOnly = wishOnlyBody.token;

// default (omitted role/scopes) stays the wish-grant role
const def = await call('/service-accounts', cookie, { method: 'POST', body: JSON.stringify({ name: 'default-bot' }) });
assert.equal(def.status, 200);
assert.equal(def.body.account.role, 'wish_grant');
assert.deepEqual(def.body.account.scopes, ['wishes:read_accepted', 'wishes:set_progress', 'wishes:set_released']);
assert.equal((await call('/service-accounts', cookie, { method: 'POST', body: JSON.stringify({ name: 'no-god', role: 'god' }) })).status, 400);

// ---- /me
const me = await call('/me', bearer(full));
assert.equal(me.status, 200);
assert.equal(me.body.via, 'service');
assert.equal(me.body.name, 'never-gdp');
assert.equal(me.body.role, 'never_gdp');
assert.deepEqual(me.body.scopes, ['gdp:read', 'gdp:comment', 'gdp:write']);
assert.ok(me.body.actions.includes('gdp:write') && me.body.actions.includes('gdp:read'));
assert.ok(!me.body.actions.includes('wishes:set_progress'), 'never_gdp does not get wish grant');
assert.ok(!JSON.stringify(me.body).includes(full), 'me never echoes the token');

// ---- full token: read
let r = await call('/gdp', bearer(full));
assert.equal(r.status, 200);
assert.ok(r.body.total >= 4);
r = await call('/gdp/GAME-0001', bearer(full));
assert.equal(r.status, 200);
assert.equal(r.body.gdp.id, 'GAME-0001');
assert.equal((await call('/gdp/GAME-0001/comments', bearer(full))).status, 200);

// ---- full token: create, comment, edit, status, delete any comment
r = await call('/gdp', bearer(full), { method: 'POST', body: JSON.stringify({ title: 'จากบอต', body: '## ร่าง' }) });
assert.equal(r.status, 201);
const id = r.body.gdp.id;
assert.equal(r.body.gdp.updatedBy, 'service');
assert.ok(!JSON.stringify(r.body).includes(full));

r = await call(`/gdp/${id}/comments`, bearer(full), { method: 'POST', body: JSON.stringify({ body: 'คอมเมนต์จากบอต' }) });
assert.equal(r.status, 201);
assert.equal(r.body.comment.authorName, 'never-gdp');
assert.equal(r.body.comment.authorRole, 'service');
assert.equal(r.body.comment.mine, true);
const botCid = r.body.comment.id;

r = await call(`/gdp/${id}/comments`, bearer(GOD), { method: 'POST', body: JSON.stringify({ body: 'ความเห็นจาก god' }) });
assert.equal(r.status, 201);
const godCid = r.body.comment.id;

const stamp = (await call(`/gdp/${id}`, bearer(full))).body.gdp.updatedAt;
r = await call(`/gdp/${id}`, bearer(full), { method: 'PUT', body: JSON.stringify({ title: 'จากบอต แก้แล้ว', updatedAt: stamp }) });
assert.equal(r.status, 200);
assert.equal(r.body.gdp.title, 'จากบอต แก้แล้ว');

r = await call(`/gdp/${id}/status`, bearer(full), { method: 'POST', body: JSON.stringify({ status: 'accepted', note: 'local test' }) });
assert.equal(r.status, 200);
assert.equal(r.body.gdp.status, 'accepted');
const ev = (await call(`/gdp/${id}`, bearer(full))).body.events;
assert.ok(ev.some((e) => e.action === 'status' && e.actor === 'service' && e.to === 'accepted'));

assert.equal((await call(`/gdp/${id}/comments/${godCid}`, bearer(full), { method: 'DELETE' })).status, 200, 'gdp:write deletes anyone’s comment');
assert.equal((await call(`/gdp/${id}/comments/${botCid}`, bearer(full), { method: 'DELETE' })).status, 200);

// ---- comments-only: read + comment, no write
assert.equal((await call('/gdp', bearer(commentsOnly))).status, 200);
assert.equal((await call('/gdp', bearer(commentsOnly), { method: 'POST', body: JSON.stringify({ title: 'x' }) })).status, 403);
assert.equal((await call(`/gdp/${id}`, bearer(commentsOnly), { method: 'PUT', body: JSON.stringify({ title: 'x', updatedAt: 1 }) })).status, 403);
assert.equal((await call(`/gdp/${id}/status`, bearer(commentsOnly), { method: 'POST', body: JSON.stringify({ status: 'rejected' }) })).status, 403);
r = await call(`/gdp/${id}/comments`, bearer(commentsOnly), { method: 'POST', body: JSON.stringify({ body: 'อ่านอย่างเดียวก็คอมเมนต์ได้' }) });
assert.equal(r.status, 201);
const roCid = r.body.comment.id;
assert.equal(r.body.comment.authorName, 'gdp-comments');
// cannot delete someone else's; can delete own
const leftover = (await call(`/gdp/${id}/comments`, bearer(full), { method: 'POST', body: JSON.stringify({ body: 'ของ never-gdp' }) })).body.comment.id;
assert.equal((await call(`/gdp/${id}/comments/${leftover}`, bearer(commentsOnly), { method: 'DELETE' })).status, 403);
assert.equal((await call(`/gdp/${id}/comments/${roCid}`, bearer(commentsOnly), { method: 'DELETE' })).status, 200);

// ---- wish-only and forged
assert.equal((await call('/gdp', bearer(wishOnly))).status, 403);
assert.equal((await call('/gdp/GAME-0001', bearer(wishOnly))).status, 403);
assert.equal((await call('/gdp/GAME-0001/comments', bearer(wishOnly), { method: 'POST', body: JSON.stringify({ body: 'x' }) })).status, 403);
assert.equal((await call('/gdp', bearer('nessa_forgedtoken00000000000000000000'))).status, 401);

// ---- GDP token cannot call other God routes
assert.equal((await call('/wishes', bearer(full))).status, 403);
assert.equal((await call('/players', bearer(full))).status, 403);
assert.equal((await call('/service-accounts', bearer(full))).status, 403);
assert.equal((await call('/dashboard', bearer(full))).status, 403);

// Legacy pre-RBAC rows (role=system, scopes_json only) were present before seed and must keep working.
assert.equal(sqlite.prepare('SELECT role FROM service_accounts WHERE id=?').get('sa_legacywish01').role, 'wish_grant');
assert.equal(sqlite.prepare('SELECT role FROM service_accounts WHERE id=?').get('sa_legacygdp01').role, 'never_gdp');
assert.equal((await call('/wishes', bearer(legacyWish))).status, 200);
assert.equal((await call('/gdp', bearer(legacyWish))).status, 403);
assert.equal((await call('/gdp', bearer(legacyGdp))).status, 200);
assert.equal((await call('/wishes', bearer(legacyGdp))).status, 403);

console.log('ok gdpServiceHttp');
