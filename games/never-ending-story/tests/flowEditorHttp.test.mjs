// GET /api/god/editor-data (flow-editor 0.1.0) through the real Worker over SQLite (node:sqlite standing in for D1).
// No session 401; a player 403; a God whose feature:flow-editor is denied 403; a God with the flag and the password
// session 200 with the compiled case + world data, no-store. Also: the generated Worker data is fresh, and the
// built client (dist/, when present) contains no editor data. Test-only password and tokens; never a real secret.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';
import { isFresh, buildEditorData, buildEditorEvents } from '../scripts/flowEditorData.mjs';
import { editorDataNeedles, findEditorDataLeaks } from '../scripts/checkEditorBundle.mjs';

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
const TOKENS = { player: 'test-only-editor-player', god: 'test-only-editor-god', super_god: 'test-only-editor-super' };
const ROLE = { player: 'player', god: 'god', super_god: 'super_god' };
for (const k of Object.keys(TOKENS)) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run('editor-' + k + '-0000001', 'nick-' + k, sha(TOKENS[k]), 1, 1, ROLE[k]);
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
const PASSWORD = 'test-only-password';
const env = { APP_BASE: '/never', ASSETS_KV: kv, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
const get = async (who, path = '/editor-data', method = 'GET') => {
  const headers = who === 'cookie' ? { cookie } : who ? { authorization: 'Bearer ' + TOKENS[who] } : {};
  const r = await worker.fetch(new Request('https://games.itio.space/never/api/god' + path, { method, headers }), env);
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* empty */ }
  return { status: r.status, body, headers: r.headers, text };
};

// password session cookie (super_god), obtained through the login route with the test-only password
const loginRes = await worker.fetch(new Request('https://games.itio.space/never/api/god/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }) }), env);
assert.equal(loginRes.status, 200);
const cookie = loginRes.headers.get('set-cookie').split(';')[0];

// 1. no session -> 401
{
  const r = await get(null);
  assert.equal(r.status, 401, 'no session is 401');
  assert.equal(r.body.ok, false);
  assert.equal(r.text.includes('caseDoc'), false, 'no data without a session');
}
// 2. a signed-in player (no admin:access) -> 403
{
  const r = await get('player');
  assert.equal(r.status, 403, 'player is 403');
  assert.equal(r.text.includes('caseDoc'), false, 'no data for a player');
}
// 3. a God with the flag (God has every feature flag by default) -> 200 + JSON shape
for (const who of ['god', 'super_god', 'cookie']) {
  const r = await get(who);
  assert.equal(r.status, 200, who + ' with the flag gets 200');
  assert.equal(r.body.ok, true);
  assert.ok(r.body.data && r.body.data.defaultEvent === 'case-02' && r.body.data.events && r.body.data.events['case-02'], who + ': data shape { defaultEvent, events: { [eventId]: { caseDoc, worldFiles[] } } }');
  r.body.data = r.body.data.events['case-02'];
  assert.equal(r.body.data.caseDoc.case.id, 'case-02');
  assert.ok(r.body.data.caseDoc.chapters.length === 6, 'case chapters included');
  assert.ok(r.body.data.worldFiles.length > 5 && r.body.data.worldFiles.every((f) => typeof f.path === 'string' && f.doc), 'world files included');
  assert.deepEqual(r.body.data, JSON.parse(JSON.stringify(buildEditorData())), who + ': the data is the compiled YAML');
  assert.deepEqual((await get(who)).body.data, JSON.parse(JSON.stringify(buildEditorEvents())), who + ': full keyed payload is the compiled events');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-type') ?? '', /application\/json/);
  assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
}
// the God /me of that God lists the flag (same actions the client gate checks)
{
  const me = await get('god', '/me');
  assert.equal(me.status, 200);
  assert.ok(me.body.actions.includes('admin:access') && me.body.actions.includes('feature:flow-editor'));
}
// 4. a God without the flag (deny policy on feature:flow-editor for role god) -> 403
sqlite.prepare("INSERT INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES ('pol_test_no_editor','deny','deny',?,?, 'null', 1, 1, 1, 'test')")
  .run(JSON.stringify([{ type: 'role', id: 'god' }]), JSON.stringify(['feature:flow-editor']));
const realNow = Date.now;
Date.now = () => realNow() + 60_000; // step past the 15 s policy cache
try {
  const me = await get('god', '/me');
  assert.equal(me.body.actions.includes('feature:flow-editor'), false, 'deny policy removes the flag from the God');
  assert.equal(me.body.actions.includes('admin:access'), true);
  const r = await get('god');
  assert.equal(r.status, 403, 'God without the flag is 403');
  assert.equal(r.text.includes('caseDoc'), false, 'no data without the flag');
  const s = await get('super_god');
  assert.equal(s.status, 200, 'super god is all-allow');
} finally { Date.now = realNow; }
// 5. other methods
assert.equal((await get('cookie', '/editor-data', 'POST')).status, 405, 'POST is 405');

// 6. generated Worker data is up to date with the YAML
assert.ok(isFresh(), 'worker/editor-data.generated.ts matches case02.yaml + world (run node scripts/flowEditorData.mjs)');

// 7. built client has no editor data (the vite build runs the same check)
{
  const { needles, thai, ids } = editorDataNeedles();
  assert.ok(thai.length >= 3 && ids.length >= 3 && needles.length > 50, 'enough distinctive needles');
  if (fs.existsSync('dist/assets')) {
    const leaks = findEditorDataLeaks('dist');
    assert.deepEqual(leaks.slice(0, 10), [], 'no editor data in dist');
    console.log('editor bundle: no editor data in dist (' + needles.length + ' needles)');
  } else console.log('editor bundle: dist/ not built, skipped (vite build runs the check)');
}
console.log('flowEditorHttp: all checks passed');
