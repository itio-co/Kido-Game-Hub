// GET /api/god/asset/<file> (flow-editor 0.1.2) through the real Worker over SQLite (node:sqlite standing in for D1)
// with a mocked private R2 bucket. No session 401; a player 403; a God whose feature:flow-editor is denied 403; a God 200
// with the bytes, private no-store and nosniff. Unknown or unsafe files 404/400, missing binding 503, not uploaded 404.
// Test-only tokens; never a real secret; no network.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';
import { buildEditorData } from '../scripts/flowEditorData.mjs';

const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

const sha = (s) => createHash('sha256').update(s).digest('hex');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE players (
  playerId TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', token_hash TEXT,
  created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'player', role_updated_at INTEGER, role_updated_by TEXT
)`);
const TOKENS = { player: 'test-only-asset-player', god: 'test-only-asset-god', super_god: 'test-only-asset-super' };
for (const k of Object.keys(TOKENS)) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run('asset-' + k + '-00000001', 'nick-' + k, sha(TOKENS[k]), 1, 1, k);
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
const kv = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };

const PRIVATE = buildEditorData().privateAssets;
assert.ok(PRIVATE.length >= 1 && PRIVATE.every((f) => !f.startsWith('public/') || f), 'private list is not empty');
const KEY = PRIVATE[0];
const BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
const gets = [];
const r2 = {
  async get(key) {
    gets.push(key);
    if (key !== KEY) return null;
    return { body: new Blob([BYTES]).stream(), size: BYTES.length, httpEtag: '"test-etag"' };
  },
};
const ENV = { APP_BASE: '/never', ASSETS_KV: kv, DB: db, EDITOR_ASSETS: r2 };
const enc = (f) => f.split('/').map(encodeURIComponent).join('/');
const get = async (who, file = enc(KEY), { method = 'GET', env = ENV } = {}) => {
  const headers = who ? { authorization: 'Bearer ' + TOKENS[who] } : {};
  const r = await worker.fetch(new Request('https://games.itio.space/never/api/god/asset/' + file, { method, headers }), env);
  const buf = new Uint8Array(await r.arrayBuffer());
  return { status: r.status, headers: r.headers, buf };
};
const isPng = (b) => b.length === BYTES.length && b.every((x, i) => x === BYTES[i]);

// God tables exist in production; create them here through the God API like the admin page does (GET /me).
assert.equal((await worker.fetch(new Request('https://games.itio.space/never/api/god/me', { headers: { authorization: 'Bearer ' + TOKENS.god } }), ENV)).status, 200);

// 1. no session -> 401, bucket never read
{
  const r = await get(null);
  assert.equal(r.status, 401, 'no session is 401');
  assert.equal(isPng(r.buf), false);
  assert.equal(gets.length, 0, 'no R2 read without a session');
}
// 2. a signed-in player -> 403
{
  const r = await get('player');
  assert.equal(r.status, 403, 'player is 403');
  assert.equal(gets.length, 0, 'no R2 read for a player');
}
// 3. a God with the flag -> 200 with the bytes and private headers
{
  const r = await get('god');
  assert.equal(r.status, 200, 'God gets 200');
  assert.ok(isPng(r.buf), 'bytes come from R2');
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.match(r.headers.get('content-type') ?? '', /^image\//);
  assert.equal(r.headers.get('etag'), '"test-etag"');
  assert.deepEqual(gets, [KEY], 'reads the file key');
  const h = await get('god', enc(KEY), { method: 'HEAD' });
  assert.equal(h.status, 200);
  assert.equal(h.buf.length, 0, 'HEAD has no body');
}
// 4. files that are not on the private list, unsafe paths, other methods
{
  gets.length = 0;
  assert.equal((await get('god', 'public/img/case02/study-frontal.webp')).status, 404, 'published picture is not served here');
  assert.equal((await get('god', 'assets-src/nightstand/asset.json')).status, 400, 'non-picture path is 400');
  // the URL parser resolves dot segments before the Worker routes, so this never reaches the asset route
  assert.notEqual((await get('god', 'assets-src/%2e%2e/%2e%2e/wrangler.jsonc')).status, 200, 'traversal is not served');
  assert.equal((await get('god', 'assets-src/a%2Fb/..%5c..%5cx.png')).status, 400, 'encoded slash / backslash traversal is 400');
  assert.equal((await get('god', 'assets-src/x/%ZZ.png')).status, 400, 'bad escape is 400');
  assert.equal((await get('god', 'assets-src/never-listed.png')).status, 404, 'unlisted key is 404');
  assert.deepEqual(gets, [], 'R2 is read only for listed files');
  assert.equal((await get('god', enc(KEY), { method: 'POST' })).status, 405);
}
// 5. graceful without the bucket: missing binding 503, object not uploaded 404, R2 error 503 (never a crash)
{
  const noBinding = { ...ENV };
  delete noBinding.EDITOR_ASSETS;
  const a = await get('god', enc(KEY), { env: noBinding });
  assert.equal(a.status, 503, 'missing binding is 503');
  assert.equal(a.headers.get('cache-control'), 'private, no-store');
  if (PRIVATE.length > 1) assert.equal((await get('god', enc(PRIVATE[1]))).status, 404, 'listed but not uploaded is 404');
  const broken = { ...ENV, EDITOR_ASSETS: { async get() { throw new Error('r2 down'); } } };
  assert.equal((await get('god', enc(KEY), { env: broken })).status, 503, 'R2 error is 503');
  // without a session the missing binding still answers 401 (the gate comes first)
  assert.equal((await get(null, enc(KEY), { env: noBinding })).status, 401);
}
// 6. a God without the flag (deny policy on feature:flow-editor for role god) -> 403
sqlite.prepare("INSERT INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES ('pol_test_no_editor_asset','deny','deny',?,?, 'null', 1, 1, 1, 'test')")
  .run(JSON.stringify([{ type: 'role', id: 'god' }]), JSON.stringify(['feature:flow-editor']));
const realNow = Date.now;
Date.now = () => realNow() + 60_000; // step past the 15 s policy cache
try {
  gets.length = 0;
  assert.equal((await get('god')).status, 403, 'God without the flag is 403');
  assert.deepEqual(gets, [], 'no R2 read without the flag');
  assert.equal((await get('super_god')).status, 200, 'super god is all-allow');
} finally { Date.now = realNow; }
// 7. aliases used by the player-bundle pages (3D model editor) resolve to the private file, behind the same gate
{
  const { PRIVATE_ALIASES } = await import('../src/modules/world/aliases.ts');
  for (const [alias, file] of Object.entries(PRIVATE_ALIASES)) {
    assert.ok(PRIVATE.includes(file), alias + ' maps to a private file');
    assert.equal((await get(null, alias)).status, 401, 'alias without a session is 401');
    assert.equal((await get('player', alias)).status, 403, 'alias for a player is 403');
  }
  const alias = Object.keys(PRIVATE_ALIASES).find((k) => PRIVATE_ALIASES[k] === KEY);
  if (alias) { const r = await get('super_god', alias); assert.equal(r.status, 200, 'God gets the aliased picture'); assert.ok(isPng(r.buf)); }
}
console.log('editorAssetHttp: all checks passed (' + PRIVATE.length + ' private files listed)');
