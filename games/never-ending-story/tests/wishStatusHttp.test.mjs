// Wish status + NES system accounts (0.8.1). Built on the wishHttp harness.
// God Mode Wish: validation helpers plus the Worker endpoints against a real SQLite (node:sqlite) standing in for D1.
// Role gate: a player is 403; a god can post, list and read, but not mark-read; a super god (or the admin password session) can also mark-read.
// Run by `npm test`. Uses a test-only password and tokens; never a real secret.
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
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const jpegOf = (n) => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n - 4, 1)]).toString('base64');

// ---- pure helpers
assert.equal(wish.parseSince(null), 0);
assert.equal(wish.parseSince(''), 0);
assert.equal(wish.parseSince('2026-11-28T00:00:00Z'), Date.parse('2026-11-28T00:00:00Z'));
assert.equal(wish.parseSince('2026-11-28'), Date.parse('2026-11-27T17:00:00Z'), 'a bare date is Bangkok midnight');
assert.equal(wish.parseSince('2026-11-28T08:00:00+07:00'), Date.parse('2026-11-28T01:00:00Z'));
assert.equal(wish.parseSince('yesterday'), null);
assert.equal(wish.parseSince('2026-13-45'), null);
assert.equal(wish.wishDay(Date.parse('2026-11-28T17:30:00Z')), '2026-11-29', 'Bangkok day rolls at 17:00 UTC');
assert.equal(wish.readShot(null), null);
assert.equal(wish.readShot(PNG).mime, 'image/png');
assert.equal(wish.readShot('data:image/gif;base64,R0lGODlh'), 'bad');
assert.equal(wish.readShot('data:image/jpeg;base64,' + Buffer.from('not a jpeg at all....').toString('base64')), 'bad', 'magic bytes must match');
assert.equal(wish.readShot(jpegOf(wish.WISH_MAX_SHOT_BYTES + 100)), 'too-large');
assert.equal(wish.readShot(jpegOf(wish.WISH_MAX_SHOT_BYTES)).bytes, wish.WISH_MAX_SHOT_BYTES);
assert.equal(wish.parseWish({ text: '   ' }, 'ua', 1).status, 400);
assert.equal(wish.parseWish({ text: 'x'.repeat(wish.WISH_MAX_TEXT + 1) }, 'ua', 1).status, 413);

// ---- Worker over SQLite
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE players (
  playerId TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', token_hash TEXT,
  created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'player', role_updated_at INTEGER, role_updated_by TEXT
)`);
const TOKENS = { player: 'test-only-player-token', god: 'test-only-god-token', super_god: 'test-only-super-token' };
const IDS = { player: 'wish-player-0001', god: 'wish-god-00000001', super_god: 'wish-super-000001' };
for (const role of ['player', 'god', 'super_god']) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run(IDS[role], role, sha(TOKENS[role]), 1, 1, role);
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
const bearer = (role) => ({ authorization: `Bearer ${TOKENS[role]}` });


const sa = await load('src/modules/user-admin/serviceAccount.ts');
const login = await worker.fetch(req('/api/god/login', { method: 'POST', headers: j(), body: JSON.stringify({ password: 'test-only-password' }) }), env);
const cookie = login.headers.get('set-cookie').split(';')[0];
const call = (path, { method = 'GET', headers = { cookie }, body } = {}) =>
  worker.fetch(req(path, { method, headers: j(headers), body: body === undefined ? undefined : JSON.stringify(body) }), env);
const ok = async (res, status = 200) => { assert.equal(res.status, status, `${res.status} ${await res.clone().text()}`); return res.json(); };

// ---- pure rules
assert.equal(wish.nextStatus('new', 'accept'), 'accepted');
assert.equal(wish.nextStatus('accepted', 'reject'), 'rejected', 'can change mind before work starts');
assert.equal(wish.nextStatus('rejected', 'accept'), 'accepted');
assert.equal(wish.nextStatus('in_progress', 'reject'), null, 'no change once in progress');
assert.equal(wish.nextStatus('in_progress', 'accept'), null);
assert.equal(wish.nextStatus('new', 'progress'), null);
assert.equal(wish.nextStatus('accepted', 'released'), null);
assert.equal(wish.nextStatus('released', 'reject'), null);
assert.equal(sa.cleanScopes(['wishes:read_accepted', 'players:read']), null, 'unknown scope is refused');
const tok = sa.newServiceToken(new Uint8Array(32));
assert.ok(tok.startsWith('nessa_'));
assert.equal(await sa.tokenHash(tok), sha(tok), 'stored hash is SHA-256 hex');

// ---- seed: three wishes from a player who may create wishes. A God submitter would already be accepted.
const grant = await call('/api/god/policies', { method: 'POST', body: { name: 'player may wish', effect: 'allow', subjects: [{ type: 'role', id: 'player' }], actions: ['wishes:create'] } });
assert.equal(grant.status, 201, await grant.clone().text());
const ids = [];
for (const text of ['one', 'two', 'three']) ids.push((await ok(await call('/api/wishes', { method: 'POST', headers: bearer('player'), body: { text } }))).wish.id);
let listed = await ok(await call('/api/god/wishes'));
assert.ok(listed.wishes.every((w) => w.status === 'new'), 'existing/new rows are new');

// ---- god decides; player cannot
assert.equal((await call(`/api/god/wishes/${ids[0]}/accept`, { method: 'POST', headers: bearer('player') })).status, 403);
let w = (await ok(await call(`/api/god/wishes/${ids[0]}/accept`, { method: 'POST', headers: bearer('god') }))).wish;
assert.equal(w.status, 'accepted');
assert.match(w.decidedBy, /^god:/);
// nes-wish-accepted-actions: with the flag (on for God by default) an accepted wish can no longer be rejected.
assert.equal((await call(`/api/god/wishes/${ids[0]}/reject`, { method: 'POST' })).status, 409, 'accepted wish cannot be rejected');
await ok(await call(`/api/god/wishes/${ids[1]}/reject`, { method: 'POST' }));
assert.equal((await call(`/api/god/wishes/${ids[2]}/progress`, { method: 'POST', headers: bearer('god'), body: { storyId: 'x-story' } })).status, 403, 'a god cannot set progress');

// ---- system accounts: super god only
assert.equal((await call('/api/god/service-accounts', { headers: bearer('god') })).status, 403);
assert.equal((await call('/api/god/service-accounts', { method: 'POST', headers: bearer('god'), body: { name: 'grant-a-wish-bot' } })).status, 403);
assert.equal((await call('/api/god/service-accounts', { method: 'POST', body: { name: 'bot', scopes: ['players:read'] } })).status, 400);
const made = await ok(await call('/api/god/service-accounts', { method: 'POST', body: { name: 'grant-a-wish-bot' } }));
const BOT = made.token;
assert.ok(BOT.startsWith('nessa_'));
assert.deepEqual(made.account.scopes, ['wishes:read_accepted', 'wishes:set_progress', 'wishes:set_released']);
assert.equal(made.account.role, 'wish_grant');
assert.equal((await call('/api/god/service-accounts', { method: 'POST', body: { name: 'grant-a-wish-bot' } })).status, 409);
const stored = sqlite.prepare('SELECT token_hash FROM service_accounts WHERE id=?').get(made.account.id);
assert.equal(stored.token_hash, sha(BOT), 'only the hash is stored');
assert.ok(!JSON.stringify(sqlite.prepare('SELECT * FROM service_accounts').all()).includes(BOT), 'plaintext never stored');
const accts = await ok(await call('/api/god/service-accounts'));
assert.ok(!JSON.stringify(accts).includes(BOT) && !JSON.stringify(accts).includes('token_hash'), 'list never returns token or hash');
assert.ok(sqlite.prepare('SELECT count(*) n FROM players').get().n === 3, 'not a player');

const bot = { authorization: `Bearer ${BOT}` };
const me = await ok(await call('/api/god/me', { headers: bot }));
assert.equal(me.role, 'wish_grant');
// scoped read: accepted only by default, narrow view
listed = await ok(await call('/api/god/wishes', { headers: bot }));
assert.deepEqual(listed.wishes.map((x) => x.id), [ids[0]]);
assert.equal(listed.wishes[0].playerId, undefined, 'no player data');
assert.equal(listed.wishes[0].inspectUrl, undefined);
assert.equal((await call('/api/god/wishes?status=new', { headers: bot })).status, 403);
assert.equal((await call('/api/god/wishes?status=rejected', { headers: bot })).status, 403);
assert.equal((await call(`/api/god/wishes/${ids[1]}`, { headers: bot })).status, 404, 'rejected wish is invisible');
const one = await ok(await call(`/api/god/wishes/${ids[0]}`, { headers: bot }));
assert.equal(one.state, undefined, 'no state document');
// denied routes
for (const [path, method] of [[`/api/god/wishes/${ids[2]}/accept`, 'POST'], [`/api/god/wishes/${ids[2]}/reject`, 'POST'], ['/api/god/wishes/mark-read', 'POST'], ['/api/god/players', 'GET'], ['/api/god/dashboard', 'GET'], ['/api/god/service-accounts', 'GET'], ['/api/god/line', 'GET']]) {
  assert.equal((await call(path, { method, headers: bot, body: method === 'POST' ? { ids: [ids[2]] } : undefined })).status, 403, `${method} ${path}`);
}
assert.equal((await call('/api/wishes', { method: 'POST', headers: bot, body: { text: 'bot wish' } })).status, 403, 'bot cannot post wishes');
// progress / released
assert.equal((await call(`/api/god/wishes/${ids[0]}/progress`, { method: 'POST', headers: bot, body: { storyId: '' } })).status, 400);
w = (await ok(await call(`/api/god/wishes/${ids[0]}/progress`, { method: 'POST', headers: bot, body: { storyId: '20261130_nes-wish-one' } }))).wish;
assert.equal(w.status, 'in_progress');
assert.equal(w.storyId, '20261130_nes-wish-one');
assert.equal((await call(`/api/god/wishes/${ids[0]}/reject`, { method: 'POST' })).status, 409, 'locked after in_progress');
assert.equal((await call(`/api/god/wishes/${ids[0]}/released`, { method: 'POST', headers: bot, body: { version: '0.8' } })).status, 400);
w = (await ok(await call(`/api/god/wishes/${ids[0]}/released`, { method: 'POST', headers: bot, body: { version: '0.8.1' } }))).wish;
assert.equal(w.status, 'released');
assert.equal(w.releasedVersion, '0.8.1');
const audit = sqlite.prepare('SELECT action, actor FROM god_wish_events WHERE wish_id=? ORDER BY id').all(ids[0]).map((r) => `${r.action}:${r.actor.split(':')[0]}`);
assert.deepEqual(audit, ['accept:god', 'progress:service', 'released:service']);
assert.ok(sqlite.prepare('SELECT last_used_at FROM service_accounts WHERE id=?').get(made.account.id).last_used_at > 0);

// scope enforcement: read-only account
const ro = await ok(await call('/api/god/service-accounts', { method: 'POST', body: { name: 'reader', scopes: ['wishes:read_accepted'] } }));
await ok(await call(`/api/god/wishes/${ids[2]}/accept`, { method: 'POST' }));
assert.equal((await call(`/api/god/wishes/${ids[2]}/progress`, { method: 'POST', headers: { authorization: `Bearer ${ro.token}` }, body: { storyId: 'abc-story' } })).status, 403, 'missing scope');

// rotate + revoke
const rot = await ok(await call(`/api/god/service-accounts/${made.account.id}/rotate`, { method: 'POST' }));
assert.notEqual(rot.token, BOT);
assert.equal((await call('/api/god/wishes', { headers: bot })).status, 401, 'old token dead after rotate');
assert.equal((await call('/api/god/wishes', { headers: { authorization: `Bearer ${rot.token}` } })).status, 200);
await ok(await call(`/api/god/service-accounts/${made.account.id}/revoke`, { method: 'POST' }));
assert.equal((await call('/api/god/wishes', { headers: { authorization: `Bearer ${rot.token}` } })).status, 401, 'revoked');
assert.equal((await call('/api/god/wishes', { headers: { authorization: 'Bearer nessa_forged' } })).status, 401);

console.log('wishStatus: transitions, god decide, system account hashing/scopes/rotate/revoke, audit passed');
