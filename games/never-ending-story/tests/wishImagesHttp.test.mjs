// Multi-image wishes (0.8.7): several images per wish stored server-side. Worker over node:sqlite standing in for D1.
// Covers: upload of several images, count/size limits, bad images, all-or-nothing storage, old single-image wishes (and an old
// database without god_wish_images), role gates and the narrow service-account view. Synthetic image bytes only; no real wish content.
// Run by `npm test`. Uses a test-only password and tokens; never a real secret.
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
const wish = await load('src/modules/god/wish.ts');
const client = await load('src/modules/god-mode/wish.ts');

const sha = (s) => createHash('sha256').update(s).digest('hex');
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47];
/** A fake but magic-byte-valid image of `n` decoded bytes, filled with `fill` so every image differs. */
const imgOf = (n, fill, kind = 'png') => {
  const head = kind === 'png' ? PNG_HEAD : [0xff, 0xd8, 0xff, 0xe0];
  return `data:image/${kind === 'png' ? 'png' : 'jpeg'};base64,` + Buffer.concat([Buffer.from(head), Buffer.alloc(n - 4, fill)]).toString('base64');
};
const bytesOf = (url) => Buffer.from(url.split(',')[1], 'base64');

// ---- limits agree between client and Worker
assert.equal(client.WISH_MAX_IMAGES, wish.WISH_MAX_IMAGES);
assert.equal(client.WISH_MAX_IMAGES_BYTES, wish.WISH_MAX_IMAGES_BYTES);
assert.equal(wish.WISH_MAX_IMAGES, 6);
assert.ok(wish.WISH_MAX_IMAGES * (wish.WISH_MAX_SHOT_BYTES * 4 / 3) > wish.WISH_MAX_IMAGES_BYTES * 4 / 3, 'the total cap is the tighter one');
assert.ok(wish.WISH_MAX_BODY_BYTES >= (wish.WISH_MAX_IMAGES_BYTES * 4) / 3 + wish.WISH_MAX_STATE_BYTES + wish.WISH_MAX_TEXT * 3, 'the body cap fits a full set of images, state and text');

// ---- pure: readShots
assert.deepEqual(wish.readShots({}), []);
assert.deepEqual(wish.readShots({ screenshot: null }), []);
assert.equal(wish.readShots({ screenshot: imgOf(100, 1) }).length, 1, 'old clients send one `screenshot`');
assert.equal(wish.readShots({ screenshots: [imgOf(100, 1), imgOf(100, 2, 'jpeg')] }).length, 2);
assert.equal(wish.readShots({ screenshots: [imgOf(100, 1)], screenshot: imgOf(100, 9) }).length, 1, '`screenshots` wins over `screenshot`');
assert.equal(wish.readShots({ screenshots: 'nope' }).status, 400);
assert.equal(wish.readShots({ screenshots: [null] }).status, 400);
assert.equal(wish.readShots({ screenshots: [imgOf(100, 1), 'data:image/gif;base64,R0lGODlh'] }).status, 400);
assert.equal(wish.readShots({ screenshots: Array.from({ length: 7 }, (_, i) => imgOf(100, i)) }).body.error, 'too-many-images');
assert.equal(wish.readShots({ screenshots: [imgOf(wish.WISH_MAX_SHOT_BYTES + 10, 1)] }).body.error, 'screenshot-too-large');
const sixBig = Array.from({ length: 6 }, (_, i) => imgOf(wish.WISH_MAX_SHOT_BYTES, i));
assert.equal(wish.readShots({ screenshots: sixBig }).body.error, 'images-too-large', 'six 400 KB images pass each check but not the total');
assert.equal(wish.readShots({ screenshots: Array.from({ length: 6 }, (_, i) => imgOf(200_000, i)) }).length, 6, 'six 200 KB images fit exactly under the total');

// ---- Worker over SQLite
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE players (
  playerId TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', token_hash TEXT,
  created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'player', role_updated_at INTEGER, role_updated_by TEXT
)`);
const TOKENS = { player: 'test-only-player-token', god: 'test-only-god-token' };
const IDS = { player: 'wish-player-0001', god: 'wish-god-00000001' };
function seedPlayers(target) {
  target.exec(`CREATE TABLE IF NOT EXISTS players (
    playerId TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', token_hash TEXT,
    created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
    role TEXT NOT NULL DEFAULT 'player', role_updated_at INTEGER, role_updated_by TEXT
  )`);
  for (const role of ['player', 'god']) {
    target.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
      .run(IDS[role], role, sha(TOKENS[role]), 1, 1, role);
  }
}
seedPlayers(sqlite);
sqlite.exec('DELETE FROM players'); // seeded below through the shared helper so the old-DB case reuses it
seedPlayers(sqlite);

let failImageInsert = false;
const dbOf = (target) => ({
  prepare(sql) {
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() { return target.prepare(sql).get(...args) ?? null; },
      async all() { return { results: target.prepare(sql).all(...args) }; },
      async run() {
        if (failImageInsert && sql.includes('INSERT INTO god_wish_images')) throw new Error('simulated D1 failure');
        const r = target.prepare(sql).run(...args);
        return { meta: { changes: Number(r.changes) } };
      },
    };
  },
  async batch() { return []; },
});
const kvValues = new Map();
const kv = {
  async getWithMetadata() { return { value: null, metadata: null }; },
  async get(key, type) { const raw = kvValues.get(key); return raw == null ? null : type === 'json' ? JSON.parse(raw) : raw; },
  async put(key, value) { kvValues.set(key, value); },
  async delete(key) { kvValues.delete(key); },
};
const env = { APP_BASE: '/never', ASSETS_KV: kv, DB: dbOf(sqlite), GOD_ADMIN_PASSWORD: 'test-only-password' };
const req = (path, init) => new Request('https://games.itio.space/never' + path, init);
const j = (headers = {}) => ({ 'content-type': 'application/json', ...headers });
const bearer = (role) => ({ authorization: `Bearer ${TOKENS[role]}` });

const login = await worker.fetch(req('/api/god/login', { method: 'POST', headers: j(), body: JSON.stringify({ password: 'test-only-password' }) }), env);
const cookie = login.headers.get('set-cookie').split(';')[0];
const call = (path, { method = 'GET', headers = { cookie }, body, e = env } = {}) =>
  worker.fetch(req(path, { method, headers: j(headers), body: body === undefined ? undefined : JSON.stringify(body) }), e);
const ok = async (res, status = 200) => { assert.equal(res.status, status, `${res.status} ${await res.clone().text()}`); return res.json(); };
const path = (url) => url.replace('https://games.itio.space/never', '');
const rows = () => sqlite.prepare('SELECT count(*) n FROM god_wishes').get().n;
const imageRows = () => sqlite.prepare('SELECT count(*) n FROM god_wish_images').get().n;

// ---- upload several images
const shots = [imgOf(3000, 1), imgOf(4000, 2, 'jpeg'), imgOf(5000, 3)];
const made = await ok(await call('/api/wishes', { method: 'POST', body: { text: 'three images', screenshots: shots } }));
const id = made.wish.id;
assert.equal(made.wish.imageCount, 3);
assert.deepEqual(made.wish.images.map((i) => i.index), [0, 1, 2]);
assert.match(made.wish.images[0].url, /\/never\/api\/god\/wishes\/.+\/screenshot$/, 'image 0 keeps the old URL');
assert.match(made.wish.images[2].url, /\/never\/api\/god\/wishes\/.+\/images\/2$/);
assert.equal(made.wish.screenshotUrl, made.wish.images[0].url, 'screenshotUrl stays for older readers');
const stored = sqlite.prepare('SELECT shot_mime, shot_bytes FROM god_wishes WHERE id=?').get(id);
assert.deepEqual({ ...stored }, { shot_mime: 'image/png', shot_bytes: 3000 }, 'image 0 stays in god_wishes');
assert.deepEqual(sqlite.prepare('SELECT idx, mime, bytes FROM god_wish_images WHERE wish_id=? ORDER BY idx').all(id).map((r) => ({ ...r })),
  [{ idx: 1, mime: 'image/jpeg', bytes: 4000 }, { idx: 2, mime: 'image/png', bytes: 5000 }]);

for (const [i, url] of shots.entries()) {
  const res = await call(path(made.wish.images[i].url));
  assert.equal(res.status, 200, `image ${i}`);
  assert.equal(res.headers.get('content-type'), url.slice(5, url.indexOf(';')));
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(bytesOf(url)), `image ${i} bytes come back unchanged`);
}
assert.equal((await call(`/api/god/wishes/${id}/images/3`)).status, 404, 'no such image');
assert.equal((await call(`/api/god/wishes/${id}/images/6`)).status, 404);
assert.equal((await call(`/api/god/wishes/${id}/images/0`)).status, 200, 'images/0 is the screenshot');
assert.equal((await call(`/api/god/wishes/${id}/images/x`)).status, 404);
assert.equal((await call('/api/god/wishes/abcdefghijklmnop12/images/1')).status, 404, 'no such wish');

// detail + list show the images (metadata only)
const one = await ok(await call(`/api/god/wishes/${id}`));
assert.equal(one.wish.imageCount, 3);
const listBody = await (await call('/api/god/wishes')).text();
assert.equal(JSON.parse(listBody).wishes.find((w) => w.id === id).imageCount, 3);
for (const url of shots) assert.ok(!listBody.includes(url.split(',')[1].slice(0, 40)), 'list never carries image bytes');

// ---- role gates
assert.equal((await call(`/api/god/wishes/${id}/images/1`, { headers: bearer('player') })).status, 403);
assert.equal((await call(`/api/god/wishes/${id}/images/1`, { headers: {} })).status, 401);
assert.equal((await call(`/api/god/wishes/${id}/images/1`, { headers: bearer('god') })).status, 200, 'a god player can read every image');
assert.equal((await call('/api/wishes', { method: 'POST', headers: bearer('player'), body: { text: 'x', screenshots: shots } })).status, 403);

// ---- limits and bad images (nothing is stored on a refusal)
const before = [rows(), imageRows()];
const refuse = async (body, status, error) => {
  const res = await call('/api/wishes', { method: 'POST', body: { text: 'x', ...body } });
  assert.equal(res.status, status);
  assert.equal((await res.json()).error, error);
};
await refuse({ screenshots: Array.from({ length: 7 }, (_, i) => imgOf(100, i)) }, 413, 'too-many-images');
await refuse({ screenshots: Array.from({ length: 4 }, (_, i) => imgOf(350_000, i)) }, 413, 'images-too-large');
await refuse({ screenshots: sixBig }, 413, 'too-large'); // a 3 MB body is stopped before it is parsed
await refuse({ screenshots: [imgOf(100, 1), imgOf(wish.WISH_MAX_SHOT_BYTES + 10, 2)] }, 413, 'screenshot-too-large');
await refuse({ screenshots: [imgOf(100, 1), 'data:image/gif;base64,R0lGODlh'] }, 400, 'bad-screenshot');
await refuse({ screenshots: [imgOf(100, 1), 'data:image/png;base64,' + Buffer.from('not a png, just text....').toString('base64')] }, 400, 'bad-screenshot');
await refuse({ screenshots: 'nope' }, 400, 'bad-screenshot');
await refuse({ screenshots: [imgOf(100, 1), null] }, 400, 'bad-screenshot');
assert.deepEqual([rows(), imageRows()], before, 'refused wishes leave no rows behind');
// six images, the most allowed, is fine
const six = await ok(await call('/api/wishes', { method: 'POST', body: { text: 'six', screenshots: Array.from({ length: 6 }, (_, i) => imgOf(150_000, i + 10)) } }));
assert.equal(six.wish.imageCount, 6);
assert.equal((await call(path(six.wish.images[5].url))).status, 200);
// a full body (six images at the total cap, plus state) is under the body cap
const fullBody = JSON.stringify({ text: 'x'.repeat(wish.WISH_MAX_TEXT), screenshots: Array.from({ length: 6 }, (_, i) => imgOf(200_000, i + 20)), state: { page: { screen: 'a' } } });
assert.ok(fullBody.length < wish.WISH_MAX_BODY_BYTES);

// ---- all or nothing: a failed image insert removes the wish
failImageInsert = true;
const failed = await call('/api/wishes', { method: 'POST', body: { text: 'will fail', screenshots: [imgOf(100, 1), imgOf(100, 2)] } });
failImageInsert = false;
assert.equal(failed.status, 500);
assert.equal((await failed.json()).error, 'image-store-failed');
assert.deepEqual([rows(), imageRows()], [before[0] + 1, before[1] + 5], 'only the six-image wish was added; the failed wish left nothing');

// ---- old clients: one `screenshot`, and old rows with a single image
const legacy = await ok(await call('/api/wishes', { method: 'POST', body: { text: 'old client', screenshot: imgOf(2000, 7) } }));
assert.equal(legacy.wish.imageCount, 1);
assert.deepEqual(legacy.wish.images.map((i) => i.index), [0]);
assert.equal((await call(path(legacy.wish.screenshotUrl))).status, 200);
assert.equal((await call(`/api/god/wishes/${legacy.wish.id}/images/1`)).status, 404);
const noImage = await ok(await call('/api/wishes', { method: 'POST', body: { text: 'no image at all' } }));
assert.equal(noImage.wish.imageCount, 0);
assert.deepEqual(noImage.wish.images, []);
assert.equal(noImage.wish.screenshotUrl, null);

// ---- an old database: god_wishes from migrations 005 + 010, no god_wish_images, one stored screenshot
const old = new DatabaseSync(':memory:');
seedPlayers(old);
old.exec(readFileSync('worker/migrations/005_wishes.sql', 'utf8'));
old.exec(readFileSync('worker/migrations/010_wish_status.sql', 'utf8'));
const oldPng = imgOf(1500, 5);
old.prepare(`INSERT INTO god_wishes (id, created_at, created_iso, day_bkk, text, shot_mime, shot_b64, shot_bytes) VALUES (?,?,?,?,?,?,?,?)`)
  .run('old-wish-0000000001', 1, '2026-11-01T00:00:00.000Z', '2026-11-01', 'from before 0.8.7', 'image/png', oldPng.split(',')[1], 1500);
assert.ok(!old.prepare("SELECT name FROM sqlite_master WHERE name='god_wish_images'").get(), 'the old DB has no images table yet');
const oldEnv = { ...env, DB: dbOf(old) };
const oldList = await ok(await call('/api/god/wishes', { e: oldEnv }));
assert.equal(oldList.wishes[0].imageCount, 1, 'an old wish reads as one image');
assert.deepEqual(oldList.wishes[0].images.map((i) => i.index), [0]);
const oldShot = await call('/api/god/wishes/old-wish-0000000001/screenshot', { e: oldEnv });
assert.equal(oldShot.status, 200);
assert.ok(Buffer.from(await oldShot.arrayBuffer()).equals(bytesOf(oldPng)));
assert.ok(old.prepare("SELECT name FROM sqlite_master WHERE name='god_wish_images'").get(), 'the Worker creates the images table on first use');
const oldNew = await ok(await call('/api/wishes', { method: 'POST', body: { text: 'new wish on old db', screenshots: [imgOf(100, 1), imgOf(100, 2)] }, e: oldEnv }));
assert.equal(oldNew.wish.imageCount, 2);

// ---- the migration file is the same table the Worker creates
const fresh = new DatabaseSync(':memory:');
fresh.exec(readFileSync('worker/migrations/016_wish_images.sql', 'utf8'));
fresh.exec(readFileSync('worker/migrations/016_wish_images.sql', 'utf8')); // idempotent
const cols = (db, t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => `${c.name}:${c.type}:${c.pk}`);
assert.deepEqual(cols(fresh, 'god_wish_images'), cols(sqlite, 'god_wish_images'));
const schemaDb = new DatabaseSync(':memory:');
schemaDb.exec(readFileSync('worker/schema.sql', 'utf8'));
assert.deepEqual(cols(schemaDb, 'god_wish_images'), cols(sqlite, 'god_wish_images'), 'schema.sql matches too');

// ---- service account: narrow view, only accepted+ wishes, all images
const acct = await ok(await call('/api/god/service-accounts', { method: 'POST', body: { name: 'images-bot' } }));
const bot = { authorization: `Bearer ${acct.token}` };
const grant = await call('/api/god/policies', { method: 'POST', body: { name: 'player may wish', effect: 'allow', subjects: [{ type: 'role', id: 'player' }], actions: ['wishes:create'] } });
assert.equal(grant.status, 201, await grant.clone().text());
assert.equal((await call(`/api/god/wishes/${id}/images/1`, { headers: bot })).status, 200, 'a God wish is accepted on create, so the bot can read it');
const botOne = await ok(await call(`/api/god/wishes/${id}`, { headers: bot }));
assert.equal(botOne.wish.status, 'accepted');
assert.equal(botOne.wish.imageCount, 3);
assert.equal(botOne.wish.playerId, undefined);
const botImg = await call(`/api/god/wishes/${id}/images/2`, { headers: bot });
assert.equal(botImg.status, 200);
assert.ok(Buffer.from(await botImg.arrayBuffer()).equals(bytesOf(shots[2])));
assert.equal((await call(`/api/god/wishes/${id}/images/9`, { headers: bot })).status, 404);
const hidden = await ok(await call('/api/wishes', { method: 'POST', headers: bearer('player'), body: { text: 'from a player', screenshots: [shots[0]] } }));
assert.equal(hidden.wish.status, 'new');
assert.equal((await call(path(hidden.wish.images[0].url), { headers: bot })).status, 404, 'a non-God wish stays hidden until accepted');

// ---- client payload and send
globalThis.location = { origin: 'https://games.itio.space' };
globalThis.document = { querySelector: () => null };
const page = { page: { screen: 'player-room', title: 't', route: '#/play' }, room: null, scene: null, hotspots: [], event: {}, save: {}, versions: { app: '0.8.7', modules: {} } };
assert.deepEqual(client.wishPayload(page, 'a', shots.slice(0, 2)).screenshots, shots.slice(0, 2));
assert.deepEqual(client.wishPayload(page, 'a', shots[0]).screenshots, [shots[0]], 'one string still works');
assert.deepEqual(client.wishPayload(page, 'a', null).screenshots, []);
assert.equal(client.wishPayload(page, 'a', Array.from({ length: 9 }, () => shots[0])).screenshots.length, 6, 'never more than six');
let sent = null;
const reply = await client.sendWish(client.wishPayload(page, 'hello', shots), async (url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ ok: true, wish: { id: 'abc', createdAt: '2026-11-28T01:00:00.000Z', dayBangkok: '2026-11-28', inspectUrl: null, screenshotUrl: 'https://x/s', imageCount: 3 } }), { status: 200 }); });
assert.deepEqual(sent.screenshots, shots, 'every image goes in one request');
assert.equal(reply.wish.imageCount, 3);
let hit = false;
const tooMany = await client.sendWish({ ...client.wishPayload(page, 'x', shots), screenshots: Array.from({ length: 7 }, () => shots[0]) }, async () => { hit = true; return new Response('{}'); });
assert.deepEqual(tooMany, { ok: false, failure: 'too-many-images' });
const tooBig = await client.sendWish(client.wishPayload(page, 'x', sixBig), async () => { hit = true; return new Response('{}'); });
assert.deepEqual(tooBig, { ok: false, failure: 'too-large' });
assert.equal(hit, false, 'an oversized set never reaches the network');
assert.equal(client.failureOf(413, 'too-many-images'), 'too-many-images');
assert.equal(client.failureOf(413, 'images-too-large'), 'too-large');
// the list reader maps `images`, and falls back to the lone screenshot from an older Worker
const rowsOut = await client.fetchWishPage(1, async () => new Response(JSON.stringify({ ok: true, total: 2, page: 1, pageSize: 20, wishes: [
  { id: 'a', createdAt: 'x', createdMs: 1, dayBangkok: 'x', text: 't', screenshotUrl: 'https://x/a/screenshot', images: [{ index: 0, url: 'https://x/a/screenshot' }, { index: 1, url: 'https://x/a/images/1' }] },
  { id: 'b', createdAt: 'x', createdMs: 1, dayBangkok: 'x', text: 't', screenshotUrl: 'https://x/b/screenshot' },
] }), { status: 200 }), {}, 'https://games.itio.space', '/never');
assert.deepEqual(rowsOut.page.wishes[0].images.map((i) => i.index), [0, 1]);
assert.deepEqual(rowsOut.page.wishes[1].images, [{ index: 0, url: 'https://x/b/screenshot' }]);

console.log('wish images: several images per wish, limits, bad images, all-or-nothing, old wishes and old DB, roles, service view, client passed');
