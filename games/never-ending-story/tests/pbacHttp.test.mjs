// nes-pbac through the real Worker over SQLite (node:sqlite standing in for D1, schema.sql): per-kind GDP gating on every route and list row,
// groups (grant/revoke rules, X GOD / GOD of X, pending-link), INFRA = a_god token only, secret redaction, the GitHub account link
// (OAuth + PKCE, no token stored) and the team sync (flag OFF = no-op; mocked GitHub API). GitHub is mocked; test-only tokens, no real secret.
// Run by `npm test`.
import assert from 'node:assert/strict';
import { createHash, createPublicKey, createVerify, generateKeyPairSync } from 'node:crypto';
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
const sync = await load('src/lib/githubSync.ts');

const sha = (s) => createHash('sha256').update(s).digest('hex');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
const NAMES = ['player', 'god', 'eventMember', 'eventAdmin', 'gameX', 'gameXUnlinked', 'scoped', 'infraGod', 'super_god', 'a_god', 'otherGod'];
const ROLE = { player: 'player', god: 'god', eventMember: 'god', eventAdmin: 'god', gameX: 'god', gameXUnlinked: 'god', scoped: 'god', infraGod: 'god', super_god: 'super_god', a_god: 'god', otherGod: 'god' };
const TOKENS = Object.fromEntries(NAMES.map((n) => [n, `test-only-pbac-${n}`]));
const IDS = Object.fromEntries(NAMES.map((n, i) => [n, `pbac-${n.toLowerCase().replaceAll('_', '')}-${i}`.padEnd(36, '0')])); // full ids: NES_A_GOD_IDS needs >= 32 chars
for (const n of NAMES) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)').run(IDS[n], `nick-${n}`, sha(TOKENS[n]), 1, 1, ROLE[n]);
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
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
};
const kvValues = new Map();
const kv = {
  async getWithMetadata() { return { value: null, metadata: null }; },
  async get(key, type) { const raw = kvValues.get(key); return raw == null ? null : type === 'json' ? JSON.parse(raw) : raw; },
  async put(key, value) { kvValues.set(key, value); },
  async delete(key) { kvValues.delete(key); },
};
const env = { APP_BASE: '/never', ASSETS_KV: kv, DB: db, GOD_ADMIN_PASSWORD: 'test-only-password', NES_A_GOD_IDS: IDS.a_god };
const req = (path, init) => new Request('https://games.itio.space/never/api/god' + path, init);
const as = (who, init = {}) => ({ ...init, headers: { 'content-type': 'application/json', ...(who === 'cookie' ? { cookie } : { authorization: `Bearer ${TOKENS[who]}` }), ...(init.headers ?? {}) } });
const call = async (path, who, init) => {
  const r = await worker.fetch(req(path, as(who, init)), env);
  return { status: r.status, body: await r.json(), headers: r.headers };
};
const post = (path, who, body, method = 'POST') => call(path, who, { method, body: JSON.stringify(body) });
const login = await worker.fetch(req('/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'test-only-password' }) }), env);
assert.equal(login.status, 200);
const cookie = login.headers.get('set-cookie').split(';')[0];
/** Step past the 15 s policy/group caches after changing rows directly. */
let clock = Date.now();
const realNow = Date.now;
const tick = () => { clock += 60_000; Date.now = () => clock; };
process.on('exit', () => { Date.now = realNow; });
const link = (who, id, login) => sqlite.prepare('INSERT OR REPLACE INTO player_github_links (player_id, github_user_id, login, linked_at) VALUES (?,?,?,?)').run(IDS[who], id, login, 1);

// ---- seed one GDP per kind (explicit ids = the PR numbers), a secret block in the event one
const SECRET = 'API-KEY-test-only-do-not-print';
let r = await post('/gdp', 'super_god', { id: 'EVENT-0001', title: 'Event one', type: 'event', modules: 'case-02', body: `Public intro\n<!-- secret:start -->\n${SECRET}\n<!-- secret:end -->\nPublic outro` });
assert.equal(r.status, 201, JSON.stringify(r.body));
assert.equal(r.body.gdp.kind, 'event');
assert.ok(r.body.gdp.body.includes(SECRET), 'super_god passes every check, secrets included');

r = await post('/gdp', 'super_god', { id: 'FEATURE-0001', title: 'Feature one', type: 'system', modules: 'god' });
assert.equal(r.status, 201);
r = await post('/gdp', 'super_god', { id: 'GAME-0010', title: 'Game ten', type: 'minigame', modules: 'lantern' });
assert.equal(r.status, 201);
r = await post('/gdp', 'super_god', { id: 'GAME-0011', title: 'Game eleven', type: 'minigame', modules: 'river' });
assert.equal(r.status, 201);
assert.equal((await post('/gdp', 'super_god', { id: 'GAME-0010', title: 'dup' })).status, 409);
assert.equal((await post('/gdp', 'super_god', { id: 'EVENT-0002', kind: 'game', title: 'kind mismatch' })).body.error, 'bad-kind');
assert.equal((await post('/gdp', 'super_god', { kind: 'nope', title: 'x' })).body.error, 'bad-kind');
assert.equal(sqlite.prepare("SELECT kind FROM gdp_proposals WHERE id='EVENT-0001'").get().kind, 'event');

assert.equal((await call('/me', 'a_god')).body.role, 'a_god');
// ---- INFRA: only an a_god token creates, reads or edits it
for (const who of ['super_god', 'cookie', 'god']) assert.equal((await post('/gdp', who, { id: 'INFRA-0001', title: 'infra' })).status, 403, `${who} cannot create infra`);
r = await post('/gdp', 'a_god', { id: 'INFRA-0001', title: 'Infra one', body: 'cluster notes' });
assert.equal(r.status, 201, JSON.stringify(r.body));
assert.equal(r.body.gdp.kind, 'infra');
for (const who of ['super_god', 'cookie', 'god', 'infraGod']) {
  assert.equal((await call('/gdp/INFRA-0001', who)).status, 404, `${who}: infra detail is a 404`);
  assert.equal((await post('/gdp/INFRA-0001', who, { title: 'x' }, 'PUT')).status, 404, `${who}: infra edit is a 404`);
  assert.equal((await post('/gdp/INFRA-0001/status', who, { status: 'accepted' })).status, 404);
  assert.equal((await call('/gdp/INFRA-0001/comments', who)).status, 404);
  assert.equal((await post('/gdp/INFRA-0001/comments', who, { body: 'x' })).status, 404);
  assert.ok(!(await call('/gdp', who)).body.gdps.some((g) => g.kind === 'infra'), `${who}: infra is not in the list`);
}
assert.equal((await call('/gdp/INFRA-0001', 'a_god')).status, 200);
assert.ok((await call('/gdp', 'a_god')).body.gdps.some((g) => g.id === 'INFRA-0001'), 'a_god lists infra');
assert.equal((await post('/gdp/INFRA-0001/comments', 'a_god', { body: 'ack' })).status, 201);
assert.equal((await post('/gdp/INFRA-0001/status', 'a_god', { status: 'accepted' })).status, 200);
// a stray infra grant row (inserted behind the API) opens nothing for a non-a_god
sqlite.prepare("INSERT INTO player_groups (player_id, group_id, scope, granted_by, granted_at) VALUES (?,?,?,?,?)").run(IDS.infraGod, 'infra:admin', '', 'test', 1);
sqlite.prepare("INSERT INTO player_groups (player_id, group_id, scope, granted_by, granted_at) VALUES (?,?,?,?,?)").run(IDS.super_god, 'infra:admin', '', 'test', 1);
link('infraGod', 9001, 'infra-god'); link('super_god', 9002, 'super-god');
tick();
assert.equal((await call('/gdp/INFRA-0001', 'infraGod')).status, 404, 'a stray infra:admin row of a god is ignored');
assert.equal((await call('/gdp/INFRA-0001', 'super_god')).status, 404, 'so is the one of a super_god');
sqlite.prepare("DELETE FROM player_groups WHERE group_id='infra:admin'").run();

// ---- a plain god: game + feature yes, event and infra never
tick();
r = await call('/gdp', 'god');
assert.equal(r.status, 200);
assert.deepEqual(r.body.gdps.map((g) => g.kind).filter((k, i, a) => a.indexOf(k) === i).sort(), ['feature', 'game']);
assert.ok(!r.body.gdps.some((g) => g.kind === 'event' || g.kind === 'infra'), 'no event or infra row for a plain god');
assert.equal(r.body.kinds.event, 0, 'counts only cover rows the caller can see');
assert.equal(r.body.access.event.read, false); assert.equal(r.body.access.game.read, true); assert.equal(r.body.access.game.edit, false);
assert.equal(r.body.access.infra.read, false);
assert.ok(r.body.gdps.every((g) => g.access.edit === false && g.access.status === false && g.access.secret === false), 'rows carry per-row access flags');
assert.equal((await call('/gdp?kind=event', 'god')).body.gdps.length, 0);
assert.equal((await call('/gdp?kind=bogus', 'god')).status, 400);
assert.equal((await call('/gdp/EVENT-0001', 'god')).status, 404, 'event detail: 404, no existence leak');
assert.equal((await call('/gdp/GDP-0001', 'god')).status, 404, 'the legacy id of an event GDP is hidden too');
assert.equal((await post('/gdp/EVENT-0001', 'god', { title: 'x' }, 'PUT')).status, 404);
assert.equal((await post('/gdp/EVENT-0001/status', 'god', { status: 'accepted' })).status, 404);
assert.equal((await call('/gdp/EVENT-0001/comments', 'god')).status, 404);
assert.equal((await post('/gdp/EVENT-0001/comments', 'god', { body: 'x' })).status, 404);
assert.equal((await call('/gdp/EVENT-0001/comments/1', 'god', { method: 'DELETE' })).status, 404);
assert.equal((await call('/gdp/EVENT-0001/pr-comments', 'god')).status, 404);
assert.equal((await call('/gdp/EVENT-0099', 'god')).status, 404, 'missing and hidden look the same');
assert.deepEqual((await call('/gdp/pr-links?ids=EVENT-0001,GAME-0010', 'god')).body.links, {}, 'pr-links only for readable ids (GitHub is not reached here)');
assert.equal((await call('/gdp/FEATURE-0001', 'god')).status, 200, 'feature stays readable for a plain god');
assert.equal((await post('/gdp/FEATURE-0001/comments', 'god', { body: 'ok' })).status, 201);
assert.equal((await post('/gdp', 'god', { title: 'x' })).status, 403);
assert.equal((await call('/gdp', 'player')).status, 403);
assert.equal((await call('/gdp/EVENT-0001', 'player')).status, 403, 'a player has no gdp:read at all: 403, not 404');

// ---- groups: super_god grants event:read -> a member reads event, without secrets
assert.equal((await call('/groups', 'player')).status, 403);
assert.equal((await post('/groups/grant', 'god', { playerId: IDS.otherGod, group: 'event:read' })).status, 403, 'a plain god cannot grant');
r = await post('/groups/grant', 'super_god', { playerId: IDS.eventMember, group: 'event:read', reason: 'review' });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.deepEqual([r.body.changed, r.body.state], [true, 'active']);
assert.equal((await post('/groups/grant', 'super_god', { playerId: IDS.eventMember, group: 'event:read' })).body.changed, false, 'idempotent');
tick();
r = await call('/gdp/EVENT-0001', 'eventMember');
assert.equal(r.status, 200);
assert.equal(r.body.redacted, true);
assert.deepEqual([r.body.access.edit, r.body.access.status, r.body.access.secret], [false, false, false], 'detail carries the per-GDP access the UI mirrors (event:read = read only)');
assert.ok(r.body.gdp.body.includes('[secret redacted]') && !r.body.gdp.body.includes(SECRET), 'the secret block is redacted without gdp:secret_read');
assert.ok(r.body.gdp.body.includes('Public intro') && r.body.gdp.body.includes('Public outro'));
assert.equal((await call('/gdp/GDP-0001', 'eventMember')).body.gdp.id, 'EVENT-0001', 'legacy id works for a member');
r = await call('/gdp', 'eventMember');
assert.ok(r.body.gdps.some((g) => g.id === 'EVENT-0001') && !r.body.gdps.some((g) => g.kind === 'infra'));
assert.equal(r.body.access.event.read, true); assert.equal(r.body.access.event.edit, false);
assert.equal((await post('/gdp/EVENT-0001', 'eventMember', { title: 'x' }, 'PUT')).status, 403, 'read-only member: 403 (readable, not editable)');
assert.equal((await post('/gdp/EVENT-0001/comments', 'eventMember', { body: 'member note' })).status, 201);
assert.equal((await call('/gdp/FEATURE-0001', 'eventMember')).status, 200);
assert.equal((await post('/gdp', 'eventMember', { id: 'EVENT-0002', title: 'x' })).status, 403);
assert.ok(!JSON.stringify((await call('/gdp/EVENT-0001/comments', 'eventMember')).body).includes(SECRET));
const me = await call('/me', 'eventMember');
assert.deepEqual(me.body.groups, [{ id: 'event:read', scope: '' }]);
assert.deepEqual(me.body.titles, []); assert.equal(me.body.githubLinked, false);
assert.ok(me.body.actions.includes('feature:groups') && me.body.actions.includes('feature:github-link'));
assert.ok(!(await call('/me', 'player')).body.actions.includes('feature:groups'), 'the group UI is off for players');

// ---- write/admin wait for a linked GitHub account (pending-link), then work
r = await post('/groups/grant', 'super_god', { playerId: IDS.eventAdmin, group: 'event:admin' });
assert.equal(r.body.state, 'pending-link');
tick();
assert.equal((await post('/gdp/EVENT-0001', 'eventAdmin', { title: 'x' }, 'PUT')).status, 403, 'pending-link: no write');
r = await call('/gdp/EVENT-0001', 'eventAdmin');
assert.equal(r.status, 200, 'pending-link: unlinked means read-only, not no access');
assert.equal(r.body.redacted, true, '... and no secrets');
assert.equal((await post('/gdp/EVENT-0001/status', 'eventAdmin', { status: 'accepted' })).status, 403);
assert.deepEqual((await call('/me', 'eventAdmin')).body.titles, [], 'no X GOD title until linked');
link('eventAdmin', 1001, 'event-admin');
tick();
r = await call('/gdp/EVENT-0001', 'eventAdmin');
assert.equal(r.status, 200);
assert.ok(r.body.gdp.body.includes(SECRET) && r.body.redacted === false, 'event admin reads secrets once linked');
assert.deepEqual([r.body.access.edit, r.body.access.status, r.body.access.secret], [true, true, true]);
assert.deepEqual((await call('/me', 'eventAdmin')).body.titles, [{ kind: 'x-god', domain: 'event' }]);
assert.equal((await post('/gdp/EVENT-0001', 'eventAdmin', { title: 'Event one (edited)' }, 'PUT')).status, 200);
assert.equal((await post('/gdp/EVENT-0001/status', 'eventAdmin', { status: 'accepted' })).status, 200);
assert.equal((await post('/gdp/EVENT-0001', 'eventAdmin', { title: 'x' }, 'PUT')).body.gdp.body.includes(SECRET), true);
assert.equal((await post('/gdp', 'eventAdmin', { id: 'EVENT-0002', title: 'Event two' })).status, 201, 'X GOD of event creates event GDPs');
assert.equal((await post('/gdp', 'eventAdmin', { id: 'GAME-0012', title: 'x' })).status, 403, '... but not game GDPs');
assert.equal((await post('/gdp/GAME-0010', 'eventAdmin', { title: 'x' }, 'PUT')).status, 403, '... nor edits them');
// an event writer without secret_read can edit around a secret, never touch it
r = await post('/groups/grant', 'super_god', { playerId: IDS.scoped, group: 'event:write' });
link('scoped', 1002, 'scoped-god');
tick();
const redactedBody = (await call('/gdp/EVENT-0001', 'scoped')).body.gdp.body;
assert.ok(redactedBody.includes('[secret redacted]') && !redactedBody.includes(SECRET));
assert.equal((await post('/gdp/EVENT-0001', 'scoped', { title: 'Retitled by writer' }, 'PUT')).status, 200, 'title only: the secret stays');
assert.ok(sqlite.prepare("SELECT body FROM gdp_proposals WHERE id='EVENT-0001'").get().body.includes(SECRET));
assert.equal((await post('/gdp/EVENT-0001', 'scoped', { body: 'overwrite everything' }, 'PUT')).body.error, 'secret-protected');
assert.equal((await post('/gdp/EVENT-0001', 'scoped', { body: redactedBody + '\nmore' }, 'PUT')).body.error, 'secret-protected', 'edited around the placeholder is refused too');
r = await post('/gdp/EVENT-0001', 'scoped', { body: redactedBody }, 'PUT');
assert.equal(r.status, 200, 'sending the redacted body back unchanged is fine');
assert.ok(sqlite.prepare("SELECT body FROM gdp_proposals WHERE id='EVENT-0001'").get().body.includes(SECRET), 'and the secret is still stored');
assert.ok(!JSON.stringify(r.body).includes(SECRET));
assert.equal((await post('/gdp/EVENT-0001/status', 'scoped', { status: 'implemented' })).status, 200);
assert.equal((await call(`/gdp/EVENT-0001/comments/${(await post('/gdp/EVENT-0001/comments', 'eventMember', { body: 'x' })).body.comment.id}`, 'scoped', { method: 'DELETE' })).status, 403, 'event:write cannot moderate comments');

// ---- X GOD of game: grants read/write in its own domain only
await post('/groups/grant', 'super_god', { playerId: IDS.gameX, group: 'game:admin' });
await post('/groups/grant', 'super_god', { playerId: IDS.gameXUnlinked, group: 'game:admin' });
link('gameX', 1003, 'game-x');
tick();
assert.deepEqual((await call('/me', 'gameX')).body.titles, [{ kind: 'x-god', domain: 'game' }]);
assert.equal((await post('/groups/grant', 'gameXUnlinked', { playerId: IDS.otherGod, group: 'game:read' })).status, 403, 'an unlinked X GOD is not effective yet');
r = await post('/groups/grant', 'gameX', { playerId: IDS.otherGod, group: 'game:write', scope: 'tag:river' });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.state, 'pending-link');
assert.equal((await post('/groups/grant', 'gameX', { playerId: IDS.otherGod, group: 'game:admin' })).body.error, 'admin-needs-super', 'X GOD cannot mint X GODs');
assert.equal((await post('/groups/grant', 'gameX', { playerId: IDS.otherGod, group: 'event:read' })).body.error, 'forbidden', 'nor grant in another domain');
assert.equal((await post('/groups/grant', 'gameX', { playerId: IDS.otherGod, group: 'infra:read' })).body.error, 'forbidden');
assert.equal((await post('/groups/grant', 'super_god', { playerId: IDS.super_god, group: 'game:admin' })).body.error, 'self-admin', 'nobody mints their own X GOD');
assert.equal((await post('/groups/grant', 'gameX', { playerId: IDS.player, group: 'game:read' })).body.error, 'target-not-god', 'a player cannot hold a group');
assert.equal((await post('/groups/grant', 'gameX', { playerId: 'nobody-registered-1', group: 'game:read' })).body.error, 'not-registered');
assert.equal((await post('/groups/grant', 'gameX', { playerId: IDS.otherGod, group: 'game:read', scope: 'tag:x' })).body.error, 'scope-write-only');
assert.equal((await post('/groups/grant', 'gameX', { playerId: IDS.otherGod, group: 'nope:read' })).body.error, 'bad-group');
// GOD of X (scoped write) after linking
link('otherGod', 1004, 'other-god');
tick();
assert.deepEqual((await call('/me', 'otherGod')).body.titles, [{ kind: 'god-of', domain: 'game', scope: 'tag:river' }]);
assert.equal((await post('/gdp/GAME-0011', 'otherGod', { title: 'River tweaked' }, 'PUT')).status, 200, 'GOD of river edits a river GDP');
assert.equal((await post('/gdp/GAME-0011/status', 'otherGod', { status: 'accepted' })).status, 200);
assert.equal((await post('/gdp/GAME-0010', 'otherGod', { title: 'x' }, 'PUT')).status, 403, 'not a lantern one');
assert.equal((await call('/gdp/GAME-0010', 'otherGod')).status, 200, 'but reads it');
assert.equal((await post('/gdp', 'otherGod', { title: 'x' })).status, 403, 'creating needs an unscoped write');
assert.equal((await call('/gdp/EVENT-0001', 'otherGod')).status, 404, 'still no event');
assert.equal((await post('/groups/grant', 'otherGod', { playerId: IDS.god, group: 'game:read' })).status, 403, 'GOD of X cannot grant');
assert.equal((await post('/groups/revoke', 'gameX', { playerId: IDS.otherGod, group: 'game:write', scope: 'tag:river' })).status, 200);
tick();
assert.equal((await post('/gdp/GAME-0011', 'otherGod', { title: 'again' }, 'PUT')).status, 403, 'revoked');
assert.equal(sqlite.prepare('SELECT count(*) n FROM rbac_group_audit').get().n >= 5, true, 'every grant and revoke is audited');
assert.ok(sqlite.prepare("SELECT 1 FROM rbac_group_audit WHERE action='revoke' AND group_id='game:write'").get());

// ---- INFRA groups: a_god only
for (const who of ['super_god', 'cookie', 'gameX']) {
  assert.equal((await post('/groups/grant', who, { playerId: IDS.a_god, group: 'infra:read' })).status, 403, `${who} cannot grant infra`);
  assert.equal((await post('/groups/revoke', who, { playerId: IDS.a_god, group: 'infra:read' })).status, 403, `${who} cannot revoke infra`);
}
assert.equal((await post('/groups/grant', 'a_god', { playerId: IDS.infraGod, group: 'infra:read' })).body.error, 'target-not-a-god', 'only an a_god can hold infra');
assert.equal((await post('/groups/grant', 'a_god', { playerId: IDS.a_god, group: 'infra:write' })).status, 200);
const cat = (who) => call('/groups', who);
assert.equal((await cat('super_god')).body.catalog.length, 9, 'infra groups are hidden from a super_god');
assert.equal((await cat('cookie')).body.catalog.length, 9);
assert.equal((await cat('a_god')).body.catalog.length, 12);
assert.ok((await cat('a_god')).body.members.some((m) => m.group === 'infra:write'));
assert.ok(!(await cat('super_god')).body.members.some((m) => m.group.startsWith('infra')), 'infra members are hidden from a super_god');
assert.ok(!(await cat('super_god')).body.audit.some((a) => String(a.group).startsWith('infra')), 'and so is their audit');
assert.equal((await cat('a_god')).body.catalog.find((c) => c.id === 'infra:read').aGodOnly, true);
assert.equal((await cat('super_god')).body.catalog.find((c) => c.id === 'game:admin').canManage, true);
assert.equal((await cat('gameX')).body.catalog.find((c) => c.id === 'game:admin').canManage, false);
assert.equal((await cat('gameX')).body.catalog.find((c) => c.id === 'game:write').canManage, true);
assert.equal((await post('/groups/revoke', 'a_god', { playerId: IDS.a_god, group: 'infra:write' })).status, 200);

// ---- the GitHub account link: OAuth + PKCE, only id + login stored, no token
const realFetch = globalThis.fetch;
const TOKEN = 'gho_test_only_token_value';
const seen = [];
globalThis.fetch = async (url, init) => {
  const u = new URL(String(url));
  seen.push({ host: u.host, path: u.pathname, method: init?.method ?? 'GET', auth: init?.headers?.authorization, body: init?.body ? JSON.parse(String(init.body)) : null });
  if (u.host === 'github.com' && u.pathname === '/login/oauth/access_token') return new Response(JSON.stringify({ access_token: TOKEN, token_type: 'bearer', scope: 'read:user' }), { status: 200 });
  if (u.host === 'api.github.com' && u.pathname === '/user') return new Response(JSON.stringify({ id: 424242, login: 'octo-test', name: 'x' }), { status: 200 });
  throw new Error(`unexpected fetch ${u.host}${u.pathname}`);
};
try {
  assert.equal((await call('/github/me', 'player')).status, 403);
  r = await call('/github/me', 'god');
  assert.deepEqual([r.body.configured, r.body.linked, r.body.login, r.body.sync], [false, false, null, 'off']);
  assert.equal((await post('/github/start', 'god', {})).body.error, 'github-not-configured');
  assert.equal((await post('/github/link', 'god', { code: 'abcdefgh1234', state: 'x' })).status, 503);
  env.GITHUB_OAUTH_CLIENT_ID = 'test-client-id';
  env.GITHUB_OAUTH_CLIENT_SECRET = 'test-client-secret-value';
  assert.equal((await post('/github/start', 'cookie', {})).body.error, 'no-player', 'the password session has no player to link');
  r = await post('/github/start', 'god', {});
  assert.equal(r.status, 200);
  const au = new URL(r.body.url);
  assert.equal(au.origin + au.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(au.searchParams.get('client_id'), 'test-client-id');
  assert.equal(au.searchParams.get('scope'), 'read:user');
  assert.equal(au.searchParams.get('redirect_uri'), 'https://games.itio.space/never/god/github');
  assert.equal(au.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(au.searchParams.get('code_challenge').length >= 40);
  assert.ok(!r.body.url.includes('test-client-secret-value'), 'the client secret is never in the authorize URL');
  const state = au.searchParams.get('state');
  assert.equal(sqlite.prepare('SELECT count(*) n FROM github_link_pending').get().n, 1);
  assert.ok(!JSON.stringify(sqlite.prepare('SELECT * FROM github_link_pending').all()).includes(state), 'only the hash of the state is stored');
  assert.equal((await post('/github/link', 'god', { code: 'abcdefgh1234', state: 'f'.repeat(48) })).body.error, 'bad-state', 'unknown state');
  assert.equal((await post('/github/link', 'otherGod', { code: 'abcdefgh1234', state })).body.error, 'bad-state', 'another player cannot use my state');
  r = await post('/github/start', 'god', {});
  const state2 = new URL(r.body.url).searchParams.get('state');
  assert.equal(sqlite.prepare('SELECT count(*) n FROM github_link_pending').get().n, 1, 'a new start replaces the pending one (and the failed try consumed the other)');
  r = await post('/github/link', 'god', { code: 'abcdefgh1234', state: state2 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.login, 'octo-test');
  const exch = seen.find((x) => x.path === '/login/oauth/access_token');
  assert.equal(exch.body.client_secret, 'test-client-secret-value');
  assert.ok(exch.body.code_verifier.length >= 40 && exch.body.redirect_uri === 'https://games.itio.space/never/god/github');
  assert.equal(seen.find((x) => x.path === '/user').auth, `Bearer ${TOKEN}`, 'the token is used once for GET /user');
  const row = sqlite.prepare('SELECT * FROM player_github_links WHERE player_id=?').get(IDS.god);
  assert.deepEqual([row.github_user_id, row.login], [424242, 'octo-test']);
  for (const t of sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((x) => x.name)) {
    assert.ok(!JSON.stringify(sqlite.prepare(`SELECT * FROM "${t}"`).all()).includes(TOKEN), `the GitHub token is not stored in ${t}`);
  }
  assert.equal((await post('/github/link', 'god', { code: 'abcdefgh1234', state: state2 })).body.error, 'bad-state', 'a state works once');
  r = await call('/github/me', 'god');
  assert.deepEqual([r.body.configured, r.body.linked, r.body.login], [true, true, 'octo-test']);
  assert.ok(!JSON.stringify(r.body).includes('424242'), 'the numeric id is not returned');
  // the same GitHub account cannot be linked to a second player
  const st3 = new URL((await post('/github/start', 'otherGod', {})).body.url).searchParams.get('state');
  assert.equal((await post('/github/link', 'otherGod', { code: 'abcdefgh1234', state: st3 })).body.error, 'github-taken');
  assert.equal((await post('/github/unlink', 'god', {})).body.changed, true);
  assert.equal((await call('/github/me', 'god')).body.linked, false);
  assert.equal((await post('/github/unlink', 'god', {})).body.changed, false);
  // GitHub failing is a clean 502
  globalThis.fetch = async () => new Response('{}', { status: 500 });
  const st4 = new URL((await post('/github/start', 'god', {})).body.url).searchParams.get('state');
  assert.equal((await post('/github/link', 'god', { code: 'abcdefgh1234', state: st4 })).status, 502);
} finally { globalThis.fetch = realFetch; }

// ---- team sync: OFF by default, no-op when unset, mocked GitHub when on
tick();
{
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('GitHub must not be called'); };
  try {
    assert.equal((await call('/github/sync', 'god')).status, 403, 'sync status is for super_god only');
    r = await post('/github/sync', 'super_god', {});
    assert.deepEqual([r.status, r.body.state, r.body.applied], [200, 'off', 0]);
    assert.equal((await post('/groups/grant', 'super_god', { playerId: IDS.god, group: 'game:read' })).status, 200);
    env.GITHUB_TEAM_SYNC = '1';
    r = await post('/github/sync', 'cookie', {});
    assert.equal(r.body.state, 'not-configured', 'flag on, no App secrets: still a no-op');
    assert.equal((await post('/groups/revoke', 'super_god', { playerId: IDS.god, group: 'game:read' })).status, 200, 'grants never fail because GitHub is unconfigured');
    assert.equal(calls, 0, 'no GitHub call while off or unconfigured');
    assert.equal(sqlite.prepare('SELECT count(*) n FROM github_sync_log').get().n, 0);
  } finally { globalThis.fetch = realFetch; }
}
{
  const pkcs1 = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const pkcs8 = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  // the JWT is a real RS256 token the App's public key verifies, from either PEM flavour (and from a one-line \n-escaped secret)
  for (const [kp, label] of [[pkcs1, 'pkcs1'], [pkcs8, 'pkcs8']]) {
    const jwt = await sync.appJwt('123456', kp.privateKey.replaceAll('\n', '\\n'), 1_800_000_000_000);
    assert.ok(jwt, `${label} key accepted`);
    const [h, p, sig] = jwt.split('.');
    assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'RS256', typ: 'JWT' });
    const claims = JSON.parse(Buffer.from(p, 'base64url'));
    assert.deepEqual([claims.iss, claims.exp - claims.iat], ['123456', 600]);
    assert.ok(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey(kp.publicKey), Buffer.from(sig, 'base64url')), `${label}: signature verifies`);
  }
  assert.equal(await sync.appJwt('1', 'not a key'), null);

  // desired membership from D1: highest level per domain, linked + god-or-higher only, infra a_god only
  sqlite.exec('DELETE FROM player_groups; DELETE FROM player_github_links; DELETE FROM rbac_group_audit');
  const grant = (who, group, scope = '') => sqlite.prepare('INSERT INTO player_groups (player_id, group_id, scope, granted_by, granted_at) VALUES (?,?,?,?,?)').run(IDS[who], group, scope, 'test', 1);
  grant('eventAdmin', 'event:admin'); grant('eventAdmin', 'event:write'); grant('eventAdmin', 'event:read'); link('eventAdmin', 1001, 'Event-Admin');
  grant('eventMember', 'event:read'); link('eventMember', 1005, 'event-member');
  grant('gameX', 'game:write', 'tag:river'); // not linked: not synced
  grant('scoped', 'feature:write'); link('scoped', 1002, 'scoped-god');
  grant('a_god', 'infra:write'); link('a_god', 1006, 'a-god');
  grant('infraGod', 'infra:read'); link('infraGod', 9001, 'infra-god'); // stray: a plain god
  grant('player', 'game:read'); link('player', 1007, 'a-player'); // stray: a player
  const { desired } = await sync.desiredTeams({ ...env, DB: db });
  const d = Object.fromEntries([...desired].map(([k, v]) => [k, [...v].sort()]));
  assert.deepEqual(d, { 'event-admin': ['event-admin'], 'event-read': ['event-member'], 'feature-write': ['scoped-god'], 'infra-write': ['a-god'] });

  // plan: add missing, remove NES-known leftovers, keep unknown members unless enforcing, report a missing team
  const cur = new Map([['event-admin', new Set(['event-admin', 'old-linked'])], ['event-read', new Set()], ['feature-write', new Set(['stranger'])], ['infra-write', null]]);
  const known = new Set(['event-admin', 'event-member', 'old-linked', 'scoped-god', 'a-god']);
  let plan = sync.planTeamSync(new Map(Object.entries(d).map(([k, v]) => [k, new Set(v)])), cur, known, false);
  assert.deepEqual(plan.add, [{ team: 'event-read', login: 'event-member' }, { team: 'feature-write', login: 'scoped-god' }]);
  assert.deepEqual(plan.remove, [{ team: 'event-admin', login: 'old-linked' }], 'unknown "stranger" stays without GITHUB_SYNC_ENFORCE');
  assert.deepEqual(plan.missingTeams, ['infra-write']);
  plan = sync.planTeamSync(new Map(Object.entries(d).map(([k, v]) => [k, new Set(v)])), cur, known, true);
  assert.ok(plan.remove.some((x) => x.login === 'stranger'), 'enforce removes unknown members');

  // end to end with a mocked GitHub API and a real App key
  Object.assign(env, { GITHUB_TEAM_SYNC: '1', GITHUB_APP_ID: '123456', GITHUB_APP_PRIVATE_KEY: pkcs1.privateKey });
  const members = { 'event-admin': ['event-admin', 'old-linked'], 'event-read': [], 'feature-write': ['stranger'] };
  const gh = [];
  const jwtOk = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const method = init.method ?? 'GET';
    gh.push(`${method} ${u.pathname}`);
    assert.equal(u.host, 'api.github.com');
    const auth = init.headers?.authorization ?? '';
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
    if (u.pathname === '/orgs/itio-co/installation') {
      const [h, p, sig] = auth.replace('Bearer ', '').split('.');
      jwtOk.push(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey(pkcs1.publicKey), Buffer.from(sig, 'base64url')));
      return json({ id: 77 });
    }
    if (u.pathname === '/app/installations/77/access_tokens') return json({ token: 'ghs_test_installation' }, 201);
    assert.equal(auth, 'Bearer ghs_test_installation', 'team calls use the installation token');
    const t = /^\/orgs\/itio-co\/teams\/([a-z-]+)\/members$/.exec(u.pathname);
    if (t) return t[1] in members ? json(members[t[1]].map((login) => ({ login }))) : json({}, 404);
    if (/^\/orgs\/itio-co\/teams\/[a-z-]+\/memberships\/[^/]+$/.test(u.pathname)) return json({ state: 'active' });
    throw new Error(`unexpected ${method} ${u.pathname}`);
  };
  try {
    r = await call('/github/sync', 'super_god');
    assert.equal(r.status, 200);
    assert.equal(r.body.state, 'ready');
    assert.deepEqual(r.body.plan.add, [{ team: 'event-read', login: 'event-member' }, { team: 'feature-write', login: 'scoped-god' }], 'dry run: plan only');
    assert.ok(!gh.some((x) => x.startsWith('PUT') || x.startsWith('DELETE')), 'GET /github/sync changes nothing');
    assert.ok(r.body.plan.missingTeams.includes('game-read') && r.body.plan.missingTeams.length === 9, 'teams that do not exist are reported (9 of 12 in this mock)');
    r = await post('/github/sync', 'super_god', {});
    assert.deepEqual([r.body.state, r.body.applied, r.body.failed], ['ready', 2, 0]);
    assert.ok(gh.includes('PUT /orgs/itio-co/teams/event-read/memberships/event-member'));
    assert.ok(gh.includes('PUT /orgs/itio-co/teams/feature-write/memberships/scoped-god'));
    assert.ok(gh.includes('DELETE /orgs/itio-co/teams/event-admin/memberships/old-linked') === false, 'old-linked is not a NES-linked account here, so it is left alone');
    assert.ok(jwtOk.length >= 1 && jwtOk.every(Boolean), 'the installation lookup carried a valid App JWT');
    const log = sqlite.prepare('SELECT team, login, action, ok FROM github_sync_log ORDER BY id').all();
    assert.ok(log.some((l) => l.action === 'add' && l.login === 'event-member' && l.ok === 1));
    assert.ok(log.some((l) => l.action === 'team-missing' && l.team === 'game-read'));
    assert.ok(!JSON.stringify(log).includes('ghs_test_installation') && !JSON.stringify(log).includes('BEGIN'), 'the log carries no tokens or keys');
    // a grant change triggers the sync on its own
    gh.length = 0;
    tick();
    assert.equal((await post('/groups/grant', 'super_god', { playerId: IDS.otherGod, group: 'game:read' })).status, 200);
    link('otherGod', 1004, 'other-god');
    assert.ok(gh.some((x) => x === 'GET /orgs/itio-co/installation'), 'a grant change runs the sync (no member to add yet: the player is not linked)');
    // GitHub down: a grant still succeeds
    globalThis.fetch = async () => new Response('{}', { status: 500 });
    assert.equal((await post('/groups/revoke', 'super_god', { playerId: IDS.otherGod, group: 'game:read' })).status, 200);
    assert.equal((await post('/github/sync', 'super_god', {})).status, 502);
  } finally { globalThis.fetch = realFetch; }
  delete env.GITHUB_TEAM_SYNC; delete env.GITHUB_APP_ID; delete env.GITHUB_APP_PRIVATE_KEY;
}

// ---- policies can target a group subject
tick();
r = await post('/policies', 'super_god', { name: 'event writers may status', effect: 'allow', subjects: [{ type: 'group', id: 'event:read' }], actions: ['gdp:status'], conditions: { all: [{ attr: 'resource.kind', op: 'eq', value: 'event' }] } });
assert.equal(r.status, 201, JSON.stringify(r.body));
assert.deepEqual(r.body.policy.subjects, [{ type: 'group', id: 'event:read' }]);
assert.equal((await post('/policies', 'super_god', { name: 'x', effect: 'allow', subjects: [{ type: 'group', id: 'nope:read' }], actions: ['gdp:read'] })).status, 400);

// ---- the password session and super_god keep every non-infra GDP, secrets included
for (const who of ['super_god', 'cookie']) {
  const g = await call('/gdp/EVENT-0001', who);
  assert.equal(g.status, 200); assert.ok(g.body.gdp.body.includes(SECRET));
  assert.ok((await call('/gdp', who)).body.gdps.some((x) => x.kind === 'event'));
}
console.log('ok pbacHttp');
