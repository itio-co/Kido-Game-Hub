// gdp API through the real Worker over SQLite (node:sqlite standing in for D1).
// RBAC: player 403; god reads + comments (seed policy) but cannot write; super god and the password session do everything.
// Run by `npm test`. Test-only password and tokens; never a real secret.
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
const { GDP_SEEDS } = await load('src/modules/gdp/seeds.generated.ts');
const seedIdsDesc = [...GDP_SEEDS].map((s) => s.id).sort().reverse();

const sha = (s) => createHash('sha256').update(s).digest('hex');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE players (
  playerId TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', token_hash TEXT,
  created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'player', role_updated_at INTEGER, role_updated_by TEXT
)`);
const TOKENS = { player: 'test-only-gdp-player', god: 'test-only-gdp-god', god2: 'test-only-gdp-god2', super_god: 'test-only-gdp-super' };
const IDS = { player: 'gdp-player-00001', god: 'gdp-god-000000001', god2: 'gdp-god-000000002', super_god: 'gdp-super-0000001' };
const ROLE = { player: 'player', god: 'god', god2: 'god', super_god: 'super_god' };
for (const k of Object.keys(TOKENS)) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run(IDS[k], `nick-${k}`, sha(TOKENS[k]), 1, 1, ROLE[k]);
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

// ---- unauthenticated and player
assert.equal((await worker.fetch(req('/gdp'), env)).status, 401);
assert.equal((await call('/gdp', 'player')).status, 403);
assert.equal((await call('/gdp/GAME-0001', 'player')).status, 403);
assert.equal((await call('/gdp/GAME-0001/comments', 'player')).status, 403);

// ---- /me lists the new actions per role
const meGod = await call('/me', 'god');
assert.ok(meGod.body.actions.includes('gdp:read') && meGod.body.actions.includes('gdp:comment'), 'god reads and comments via pol_seed_god_gdp');
assert.ok(!meGod.body.actions.includes('gdp:write'), 'god cannot write by default');
const meSuper = await call('/me', 'super_god');
for (const a of ['gdp:read', 'gdp:write', 'gdp:comment']) assert.ok(meSuper.body.actions.includes(a), `super_god has ${a}`);
assert.ok(!(await call('/me', 'player')).body.actions.includes('gdp:read'));
assert.equal(sqlite.prepare("SELECT value FROM god_meta WHERE key='seed_policies_gdp_v1'").get().value, '1');

// ---- list: seeds from seeds.generated.ts, status filter, counts
let r = await call('/gdp', 'god');
assert.equal(r.status, 200);
assert.deepEqual(r.body.gdps.map((g) => g.id), seedIdsDesc);
assert.equal(r.body.total, seedIdsDesc.length);
assert.equal(r.body.counts.proposed, GDP_SEEDS.filter((s) => s.status === 'proposed').length);
assert.equal(r.body.gdps[0].body, undefined, 'list omits the body');
assert.equal(r.headers.get('cache-control'), 'no-store');
assert.equal((await call('/gdp?status=bogus', 'god')).status, 400);
assert.equal((await call('/gdp?status=accepted', 'god')).body.gdps.length, 0);

// ---- detail
r = await call('/gdp/GAME-0001', 'god');
assert.equal(r.status, 200);
assert.equal(r.body.gdp.seeded, true);
assert.equal(r.body.gdp.targetVersion, '0.9.0');
assert.equal(r.body.gdp.legacyId, 'GDP-0002');
assert.equal(r.body.gdp.kind, 'game');
assert.ok(r.body.gdp.body.length > 500);
assert.equal((await call('/gdp/GDP-0002', 'god')).body.gdp.id, 'GAME-0001', 'a legacy id resolves');
assert.equal(r.body.events[0].action, 'seed');
assert.equal((await call('/gdp/GAME-9999', 'god')).status, 404);
assert.equal((await call('/gdp/nope', 'god')).status, 404);

// ---- god cannot write
assert.equal((await post('/gdp', 'god', { title: 'x' })).status, 403);
assert.equal((await post('/gdp/GAME-0001', 'god', { title: 'x' }, 'PUT')).status, 403);
assert.equal((await post('/gdp/GAME-0001/status', 'god', { status: 'accepted' })).status, 403);

// ---- super god creates, edits, changes status
r = await post('/gdp', 'super_god', { title: 'ทดสอบ', body: '## หัวข้อ\n\nเนื้อหา', modules: 'gdp, god', gddModules: ['gdp'], sourceWishIds: ['wish-abc-12345678'], targetVersion: '0.9.0' });
assert.equal(r.status, 201);
const id = r.body.gdp.id;
assert.equal(id, 'GAME-0010');
assert.equal(r.body.gdp.author, 'super_god', 'author defaults to the actor role');
assert.equal(r.body.gdp.updatedBy, 'super_god');
assert.deepEqual(r.body.gdp.sourceWishIds, ['wish-abc-12345678']);
assert.ok(!JSON.stringify(r.body).includes(IDS.super_god), 'responses never carry the player id');
assert.equal((await post('/gdp', 'super_god', { title: 'x', targetVersion: 'next' })).body.error, 'bad-target-version');
assert.equal((await post('/gdp', 'super_god', { title: 'x', type: 'quest' })).body.error, 'bad-type');
assert.equal((await post('/gdp', 'super_god', { title: 'x', sourceWishIds: ['no'] })).body.error, 'bad-source-wish-ids');
assert.equal((await call('/gdp', 'super_god', { method: 'POST', body: '{' })).status, 400);
const stamp = r.body.gdp.updatedAt;
r = await post(`/gdp/${id}`, 'super_god', { title: 'ทดสอบ 2', updatedAt: stamp }, 'PUT');
assert.equal(r.status, 200);
assert.equal(r.body.gdp.title, 'ทดสอบ 2');
assert.deepEqual(r.body.gdp.modules, ['gdp', 'god'], 'partial edit keeps other fields');
assert.equal((await post(`/gdp/${id}`, 'super_god', { title: 'stale', updatedAt: stamp - 1 }, 'PUT')).status, 409);
assert.equal((await post(`/gdp/${id}/status`, 'super_god', { status: 'proposed' })).status, 409);
assert.equal((await post(`/gdp/${id}/status`, 'super_god', { status: 'superseded', supersededBy: 'GAME-0099' })).body.error, 'superseded-by-missing');
r = await post(`/gdp/${id}/status`, 'super_god', { status: 'accepted', note: 'ok' });
assert.equal(r.status, 200);
assert.equal(r.body.gdp.status, 'accepted');
// Password session can do everything too; a status change on a seed row detaches it from the file.
r = await post('/gdp/GAME-0001/status', 'cookie', { status: 'superseded', supersededBy: id });
assert.equal(r.status, 200);
assert.equal(r.body.gdp.supersededBy, id);
assert.equal(r.body.gdp.seeded, false);
r = await call(`/gdp/${id}`, 'god');
assert.deepEqual(r.body.supersedes, ['GAME-0001']);
assert.deepEqual(r.body.events.map((e) => e.action), ['status', 'edit', 'create']);
assert.equal(r.body.events[0].from, 'proposed');
assert.equal(r.body.events[0].to, 'accepted');
r = await call('/gdp', 'god');
assert.equal(r.body.counts.superseded, 1);
assert.equal(r.body.counts.accepted, 1);

// ---- comments
assert.equal((await call(`/gdp/${id}/comments`, 'god')).body.comments.length, 0);
assert.equal((await post(`/gdp/${id}/comments`, 'player', { body: 'hi' })).status, 403);
assert.equal((await post(`/gdp/${id}/comments`, 'god', { body: '   ' })).body.error, 'bad-comment');
assert.equal((await post('/gdp/GAME-0999/comments', 'god', { body: 'x' })).status, 404);
r = await post(`/gdp/${id}/comments`, 'god', { body: 'เห็นด้วย **มาก**' });
assert.equal(r.status, 201);
assert.equal(r.body.comment.authorName, 'nick-god');
assert.equal(r.body.comment.authorRole, 'god');
assert.equal(r.body.comment.mine, true);
const cid = r.body.comment.id;
await post(`/gdp/${id}/comments`, 'cookie', { body: 'from the password session' });
r = await call(`/gdp/${id}/comments`, 'god2');
assert.equal(r.body.comments.length, 2);
assert.deepEqual(r.body.comments.map((c) => c.mine), [false, false], 'mine is per caller');
assert.equal(r.body.comments[1].authorName, 'Super God');
assert.ok(!JSON.stringify(r.body).includes(IDS.god), 'comment responses never carry player ids');
assert.equal((await call(`/gdp/${id}/comments/${cid}`, 'god2', { method: 'DELETE' })).status, 403, 'another god cannot delete it');
assert.equal((await call(`/gdp/${id}/comments/${cid}`, 'god', { method: 'DELETE' })).status, 200, 'the author can');
assert.equal((await call(`/gdp/${id}/comments/${cid}`, 'god', { method: 'DELETE' })).status, 404, 'already deleted');
assert.equal(sqlite.prepare('SELECT count(*) AS n FROM gdp_comments WHERE deleted_at IS NOT NULL').get().n, 1, 'soft delete keeps the row');
const other = (await call(`/gdp/${id}/comments`, 'god')).body.comments[0];
assert.equal((await call(`/gdp/${id}/comments/${other.id}`, 'super_god', { method: 'DELETE' })).status, 200, 'gdp:write deletes any comment');
assert.equal((await call(`/gdp/${id}/comments`, 'god')).body.comments.length, 0);

// ---- a deny policy on gdp:comment wins for god
sqlite.prepare("INSERT INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES ('pol_test_deny','deny','deny',?,?, 'null', 1, 1, 1, 'test')")
  .run(JSON.stringify([{ type: 'role', id: 'god' }]), JSON.stringify(['gdp:comment']));
const later = Date.now() + 60_000;
const realNow = Date.now;
Date.now = () => later; // step past the 15 s policy cache
try {
  assert.equal((await post(`/gdp/${id}/comments`, 'god', { body: 'x' })).status, 403);
  assert.equal((await call(`/gdp/${id}/comments`, 'god')).status, 200, 'reading is still allowed');
} finally { Date.now = realNow; }

// ---- PR discussion (gdp 1.2.0): God-auth like every GDP route; GitHub mocked; the id number is the PR number in the repo of the kind
{
  const realFetch = globalThis.fetch;
  const seen = [];
  const repoPull = (repo, number) => ({ number, title: `PR ${number}`, state: 'open', html_url: `https://github.com/${repo}/pull/${number}`, created_at: '2026-12-05T10:00:00Z', head: { ref: `gdp/${number}`, repo: { full_name: repo } } });
  const comment = { id: 5, user: { login: 'nguansak', type: 'User', html_url: 'https://github.com/nguansak' }, created_at: '2026-12-05T11:00:00Z', updated_at: '2026-12-05T11:00:00Z', body: 'looks good', html_url: 'https://github.com/itio-co/nes-gdp-game/pull/3#issuecomment-5', author_association: 'OWNER' };
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    seen.push({ host: u.host, path: u.pathname, auth: init?.headers?.authorization });
    const ok = (b) => new Response(JSON.stringify(b), { status: 200 });
    if (u.host !== 'api.github.com') throw new Error(`unexpected fetch ${u.host}`);
    const m = /^\/repos\/(itio-co\/[^/]+)\/(pulls|issues\/\d+\/comments|pulls\/\d+\/comments)$/.exec(u.pathname);
    if (!m) return new Response('{}', { status: 404 });
    if (m[2] === 'pulls') return ok(u.searchParams.get('page') === '1' ? [repoPull(m[1], 1), repoPull(m[1], 3)] : []);
    return ok(m[2].startsWith('issues') ? [comment] : []);
  };
  try {
    assert.equal((await worker.fetch(req('/gdp/GAME-0003/pr-comments'), env)).status, 401);
    assert.equal((await call('/gdp/GAME-0003/pr-comments', 'player')).status, 403);
    assert.equal((await call('/gdp/pr-links?ids=GAME-0003', 'player')).status, 403);
    assert.equal(seen.length, 0, 'no GitHub call before auth');
    let pc = await call('/gdp/GAME-0003/pr-comments', 'god');
    assert.equal(pc.status, 200);
    assert.equal(pc.body.status, 'ok');
    assert.equal(pc.body.pr.number, 3, 'GAME-0003 = PR #3 of nes-gdp-game');
    assert.equal(pc.body.pr.url, 'https://github.com/itio-co/nes-gdp-game/pull/3');
    assert.equal(pc.body.comments.length, 1);
    assert.equal(pc.body.comments[0].author, 'nguansak');
    assert.equal(pc.headers.get('cache-control'), 'no-store');
    assert.ok(seen.every((x) => x.host === 'api.github.com' && x.auth === undefined), 'read-only GETs to api.github.com, no token configured');
    assert.equal((await call('/gdp/game-0003/pr-comments', 'cookie')).body.pr.number, 3, 'id is case-insensitive; the password session may read');
    assert.equal((await call('/gdp/GDP-0004/pr-comments', 'god')).body.pr.number, 3, 'legacy GDP-0004 = GAME-0003');
    assert.equal((await call('/gdp/GAME-3/pr-comments', 'god')).status, 400);
    assert.equal((await post('/gdp/GAME-0003/pr-comments', 'super_god', {})).status, 405, 'read-only endpoint');
    const links = await call('/gdp/pr-links?ids=GAME-0001,GAME-0003,GDP-0004,bogus', 'god');
    assert.deepEqual(Object.keys(links.body.links).sort(), ['GAME-0001', 'GAME-0003', 'GDP-0004']);
    assert.equal((await call('/gdp/GAME-0001', 'god')).status, 200, '/gdp/pr-links does not shadow detail routes');
    // optional token: referenced by env name, sent only as a header
    env.GDP_GITHUB_TOKEN = 'test-only-token';
    seen.length = 0;
    await call('/gdp/GAME-0004/pr-comments', 'god');
    assert.ok(seen.length > 0 && seen.every((x) => x.auth === 'Bearer test-only-token'));
    delete env.GDP_GITHUB_TOKEN;
    // GitHub down: still 200 with a notice status
    globalThis.fetch = async () => new Response('{}', { status: 503 });
    pc = await call('/gdp/GAME-0005/pr-comments', 'god');
    assert.equal(pc.status, 200);
    assert.equal(pc.body.status, 'unavailable');
    assert.match(pc.body.pullsUrl, /^https:\/\/github\.com\/itio-co\/nes-gdp-game\/pulls\?q=/);
  } finally { globalThis.fetch = realFetch; }
}

// ---- migration 017 applies cleanly to a fresh DB and twice
const fresh = new DatabaseSync(':memory:');
const { readFileSync } = await import('node:fs');
const mig = readFileSync('worker/migrations/017_gdp.sql', 'utf8');
fresh.exec(mig); fresh.exec(mig);
assert.deepEqual(fresh.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'gdp_%' ORDER BY name").all().map((x) => x.name), ['gdp_comments', 'gdp_events', 'gdp_proposals']);
console.log('ok gdpHttp');
