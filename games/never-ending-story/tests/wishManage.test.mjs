// Author pull-back of a wish: edit and resend, or delete, only for the author and only while God has not decided (status new).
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



const login = await worker.fetch(req('/api/god/login', { method: 'POST', headers: j(), body: JSON.stringify({ password: 'test-only-password' }) }), env);
const cookie = login.headers.get('set-cookie').split(';')[0];
const call = (path, { method = 'GET', headers = { cookie }, body } = {}) =>
  worker.fetch(req(path, { method, headers: j(headers), body: body === undefined ? undefined : JSON.stringify(body) }), env);
const ok = async (res, status = 200) => { assert.equal(res.status, status, `${res.status} ${await res.clone().text()}`); return res.json(); };

const anon = (path, init = {}) => worker.fetch(req(path, { ...init, headers: j(init.headers ?? {}) }), env);
const post = (role, text, extra = {}) => call('/api/wishes', { method: 'POST', headers: bearer(role), body: { text, ...extra } });
const row = (id) => sqlite.prepare('SELECT * FROM god_wishes WHERE id=?').get(id);
const events = (id) => sqlite.prepare('SELECT action, actor, detail FROM god_wish_events WHERE wish_id=? ORDER BY id').all(id).map((e) => ({ ...e }));

// ---- pure client helpers
const draftMod = await load('src/modules/god-mode/wishDraft.ts');
const mine = { playerId: 'me', status: 'new' };
assert.equal(draftMod.canPullBack(mine, 'me'), true);
assert.equal(draftMod.canPullBack({ ...mine, playerId: 'other' }, 'me'), false, 'not the author');
assert.equal(draftMod.canPullBack({ ...mine, playerId: null }, null), false, 'no player id');
for (const status of ['accepted', 'rejected', 'in_progress', 'released']) assert.equal(draftMod.canPullBack({ ...mine, status }, 'me'), false, status);

// A God wish is accepted on create, so its author can no longer pull it back.
const auto = (await ok(await post('god', 'from a god', { screenshots: [PNG] }))).wish;
assert.equal(auto.status, 'accepted');
assert.equal((await call(`/api/god/wishes/${auto.id}`, { method: 'PUT', headers: bearer('god'), body: { text: 'too late' } })).status, 409);
assert.equal((await call(`/api/god/wishes/${auto.id}`, { method: 'DELETE', headers: bearer('god') })).status, 409);

// Pull-back still works for a non-God author while the wish is new.
const grant = await call('/api/god/policies', { method: 'POST', body: { name: 'player may wish', effect: 'allow', subjects: [{ type: 'role', id: 'player' }], actions: ['wishes:create'] } });
assert.equal(grant.status, 201, await grant.clone().text());

// ---- author edits and resends
const made = (await ok(await post('player', 'first draft', { screenshots: [PNG] }))).wish;
const id = made.id;
assert.equal(made.status, 'new');
assert.equal(made.playerId, IDS.player);
await ok(await call('/api/god/wishes/mark-read', { method: 'POST', body: { ids: [id] } }));
assert.ok(row(id).read_at, 'God read it');
const before = row(id).created_at;
await new Promise((r) => setTimeout(r, 5));

assert.equal((await anon(`/api/god/wishes/${id}`, { method: 'PUT', headers: {}, body: JSON.stringify({ text: 'x' }) })).status, 401, 'anonymous');
assert.equal((await call(`/api/god/wishes/${id}`, { method: 'PUT', headers: bearer('god'), body: { text: 'x' } })).status, 403, 'not the author');
const other = await call(`/api/god/wishes/${id}`, { method: 'PUT', headers: bearer('super_god'), body: { text: 'hijack' } });
assert.equal(other.status, 403);
assert.equal((await other.json()).error, 'not-author');
assert.equal((await call(`/api/god/wishes/${id}`, { method: 'PUT', body: { text: 'hijack' } })).status, 403, 'a password session has no player id');
assert.equal((await call(`/api/god/wishes/${id}`, { method: 'DELETE', headers: bearer('super_god') })).status, 403, 'only the author deletes');
assert.equal((await call(`/api/god/wishes/${id}`, { method: 'DELETE' })).status, 403);
assert.equal(row(id).text, 'first draft', 'refused edits changed nothing');

assert.equal((await call(`/api/god/wishes/${id}`, { method: 'PUT', headers: bearer('player'), body: { text: '   ' } })).status, 400, 'empty text');
assert.equal((await call(`/api/god/wishes/${id}`, { method: 'PUT', headers: bearer('player'), body: { text: 'x'.repeat(wish.WISH_MAX_TEXT + 1) } })).status, 413);
assert.equal((await call(`/api/god/wishes/${'z'.repeat(20)}`, { method: 'PUT', headers: bearer('player'), body: { text: 'x' } })).status, 404, 'unknown wish');

const edited = (await ok(await call(`/api/god/wishes/${id}`, { method: 'PUT', headers: bearer('player'), body: { text: '  second draft  ' } }))).wish;
assert.equal(edited.id, id, 'same wish');
assert.equal(edited.text, 'second draft');
assert.equal(edited.status, 'new');
assert.equal(edited.readAt, null, 'sent again: God sees it as unread');
assert.ok(row(id).created_at > before, 'stamped as sent now');
assert.equal(row(id).player_id, IDS.player, 'still the same author');
assert.equal(edited.imageCount, 1, 'text-only edit keeps the images');

const twice = (await ok(await call(`/api/god/wishes/${id}`, { method: 'PUT', headers: bearer('player'), body: { text: 'third draft', screenshots: [PNG, PNG, PNG] } }))).wish;
assert.equal(twice.imageCount, 3, 'screenshots replace the images');
assert.equal(sqlite.prepare('SELECT count(*) n FROM god_wish_images WHERE wish_id=?').get(id).n, 2);
const none = (await ok(await call(`/api/god/wishes/${id}`, { method: 'PUT', headers: bearer('player'), body: { text: 'no images', screenshots: [] } }))).wish;
assert.equal(none.imageCount, 0);
assert.equal(sqlite.prepare('SELECT count(*) n FROM god_wish_images WHERE wish_id=?').get(id).n, 0);
assert.equal((await call(`/api/god/wishes/${id}`, { method: 'PUT', headers: bearer('player'), body: { text: 'bad image', screenshots: ['data:image/gif;base64,AAAA'] } })).status, 400);
assert.equal(row(id).text, 'no images', 'a bad payload changes nothing');
assert.deepEqual(events(id).map((e) => e.action), ['revise', 'revise', 'revise']);

// ---- once God decides, the author can no longer touch it
for (const action of ['accept', 'reject']) {
  const decided = (await ok(await post('player', `decided ${action}`))).wish.id;
  await ok(await call(`/api/god/wishes/${decided}/${action}`, { method: 'POST' }));
  const put = await call(`/api/god/wishes/${decided}`, { method: 'PUT', headers: bearer('player'), body: { text: 'late edit' } });
  assert.equal(put.status, 409, action);
  assert.equal((await put.json()).error, 'not-pending');
  assert.equal((await call(`/api/god/wishes/${decided}`, { method: 'DELETE', headers: bearer('player') })).status, 409, action);
  assert.equal(row(decided).text, `decided ${action}`);
}

// ---- author deletes
const gone = (await ok(await post('player', 'delete me', { screenshots: [PNG, PNG] }))).wish.id;
assert.equal(sqlite.prepare('SELECT count(*) n FROM god_wish_images WHERE wish_id=?').get(gone).n, 1);
const del = await ok(await call(`/api/god/wishes/${gone}`, { method: 'DELETE', headers: bearer('player') }));
assert.deepEqual(del, { ok: true, id: gone });
assert.equal(row(gone), undefined, 'row is gone');
assert.equal(sqlite.prepare('SELECT count(*) n FROM god_wish_images WHERE wish_id=?').get(gone).n, 0, 'images are gone');
assert.equal((await call(`/api/god/wishes/${gone}`)).status, 404);
assert.equal((await call(`/api/god/wishes/${gone}`, { method: 'DELETE', headers: bearer('player') })).status, 404, 'deleting twice');
assert.deepEqual(events(gone), [{ action: 'withdraw', actor: 'author', detail: null }], 'audit keeps no text and no player');
const all = await ok(await call('/api/god/wishes?limit=200'));
assert.ok(!all.wishes.some((w) => w.id === gone));

// ---- client calls (request shape and failure mapping)
const client = await load('src/modules/god-mode/wish.ts');
globalThis.location = { origin: 'https://games.itio.space' };
const seen = [];
const fake = (status, body) => async (url, init) => { seen.push({ url: String(url), method: init.method, body: init.body }); return new Response(JSON.stringify(body), { status }); };
assert.deepEqual(await client.deleteWish('abc', fake(200, { ok: true, id: 'abc' })), { ok: true, wish: null });
assert.equal(seen[0].url, 'https://games.itio.space/never/api/god/wishes/abc');
assert.equal(seen[0].method, 'DELETE');
const sent = await client.resendWish('abc', '  new text ', '  New title ', fake(200, { ok: true, wish: { id: 'abc', text: 'new text', wishTitle: 'New title', status: 'new' } }));
assert.equal(sent.ok, true);
assert.equal(sent.wish.text, 'new text');
assert.equal(seen[1].method, 'PUT');
assert.deepEqual(JSON.parse(seen[1].body), { text: 'new text', wishTitle: 'New title' }, 'the trimmed title and description are sent');
assert.deepEqual(await client.resendWish('abc', '   ', '', fake(200, {})), { ok: false, failure: 'empty' }, 'empty text never reaches the server');
const titleOnly = await client.resendWish('abc', '', 'Only title', fake(200, { ok: true, wish: { id: 'abc', text: 'Only title', wishTitle: 'Only title', status: 'new' } }));
assert.equal(titleOnly.ok, true);
assert.deepEqual(JSON.parse(seen[2].body), { text: 'Only title', wishTitle: 'Only title' }, 'a title alone is stored as the text too');
assert.equal(seen.length, 3);
assert.deepEqual(await client.deleteWish('abc', fake(409, { ok: false, error: 'not-pending' })), { ok: false, failure: 'not-pending' });
assert.deepEqual(await client.deleteWish('abc', fake(403, { ok: false, error: 'not-author' })), { ok: false, failure: 'not-author' });
assert.deepEqual(await client.deleteWish('abc', fake(404, { ok: false, error: 'not-found' })), { ok: false, failure: 'not-found' });
assert.deepEqual(await client.deleteWish('abc', fake(401, { ok: false })), { ok: false, failure: 'unauthorized' });
assert.deepEqual(await client.deleteWish('abc', async () => { throw new Error('offline'); }), { ok: false, failure: 'network' });

console.log('wishManage ok');
