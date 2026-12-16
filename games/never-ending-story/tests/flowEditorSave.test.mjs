// /api/god/editor-pr (flow-editor 0.1.2, story nes-case01-flow): God edits case01.yaml -> server validates -> GitHub OAuth as
// that God -> commit + PR authored by the God's own GitHub account; one open editor PR per God (later saves add commits).
// GitHub is mocked (global fetch is replaced): no real GitHub call and no real PR. Test-only ids, tokens and passwords only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';
import { parse } from 'yaml';
import { buildEditorEvents, renderEvents, gitBlobSha } from '../scripts/flowEditorData.mjs';

const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

const sha = (s) => createHash('sha256').update(s).digest('hex');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(fs.readFileSync('worker/schema.sql', 'utf8'));
const TOKENS = { player: 'test-only-save-player', god: 'test-only-save-god', god2: 'test-only-save-god2' };
const ROLE = { player: 'player', god: 'god', god2: 'god' };
for (const k of Object.keys(TOKENS)) sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)').run('save-' + k + '-00000001', 'n', sha(TOKENS[k]), 1, 1, ROLE[k]);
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
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
};
const kv = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };
const PASSWORD = 'test-only-password';
const base = { APP_BASE: '/never', ASSETS_KV: kv, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
const env = { ...base, GITHUB_OAUTH_CLIENT_ID: 'test-client-id', GITHUB_OAUTH_CLIENT_SECRET: 'test-only-client-secret' };

const FILE = 'games/never-ending-story/src/modules/event-01/case01.yaml';
const GENFILE = 'games/never-ending-story/worker/editor-data.generated.ts';
const SRC = fs.readFileSync('src/modules/event-01/case01.yaml', 'utf8');
const BASE_SHA = gitBlobSha(SRC);
const EDITED = SRC.replace(/^([ \t]*th:[ \t]*).+$/m, '$1แก้ไขจาก editor');
assert.notEqual(EDITED, SRC);

// ---- mocked GitHub (OAuth + REST)
const USER_TOKEN = 'test-only-user-token';
const calls = [];
const gh = { user: { id: 4242, login: 'God-One' }, scope: 'public_repo', pulls: [], mainFileSha: BASE_SHA, history: [], refStatus: 201 };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  const u = new URL(url);
  const method = (init.method ?? 'GET').toUpperCase();
  const body = init.body ? JSON.parse(init.body) : null;
  const auth = new Headers(init.headers ?? {}).get('authorization');
  calls.push({ method, host: u.host, path: u.pathname + u.search, body, auth });
  if (u.host === 'github.com' && u.pathname === '/login/oauth/access_token') {
    assert.equal(body.client_id, 'test-client-id'); assert.ok(body.code_verifier && body.redirect_uri.endsWith('/never/god/github/editor'));
    return json(200, { access_token: USER_TOKEN, token_type: 'bearer', scope: gh.scope });
  }
  if (u.host !== 'api.github.com') throw new Error('unexpected fetch in test: ' + url);
  assert.equal(auth, 'Bearer ' + USER_TOKEN, 'every GitHub API call uses the God user token');
  const R = '/repos/itio-co/Kido-Game-Hub';
  const p = u.pathname;
  if (p === '/user') return json(200, gh.user);
  if (p === R + '/pulls' && method === 'GET') return json(200, gh.pulls);
  if (p === R + '/git/ref/heads/main') return json(200, { object: { sha: 'mainsha' } });
  if (p.startsWith(R + '/git/ref/heads/')) return json(200, { object: { sha: 'branchhead' } });
  if (p === R + '/contents/' + FILE) {
    const ref = u.searchParams.get('ref');
    if (ref === 'main') return json(200, { sha: gh.mainFileSha });
    const h = gh.history.find((x) => x.sha === ref);
    return h ? json(200, { sha: h.fileSha }) : json(404, {});
  }
  if (p === R + '/commits') return json(200, gh.history.map((x) => ({ sha: x.sha })));
  if (p === R + '/git/refs' && method === 'POST') return json(gh.refStatus, gh.refStatus < 300 ? {} : { message: 'Resource not accessible' });
  if (p.startsWith(R + '/git/commits/') && method === 'GET') return json(200, { sha: p.split('/').pop(), tree: { sha: 'basetree' } });
  if (p === R + '/git/trees' && method === 'POST') return json(201, { sha: 'newtree' });
  if (p === R + '/git/commits' && method === 'POST') return json(201, { sha: 'newcommit' });
  if (p.startsWith(R + '/git/refs/heads/') && method === 'PATCH') return json(200, {});
  if (p === R + '/pulls' && method === 'POST') return json(201, { number: 501, html_url: 'https://github.com/itio-co/Kido-Game-Hub/pull/501' });
  return json(404, { message: 'mock: no route ' + method + ' ' + p });
};

const call = async (who, sub, payload, e = env, method = payload === undefined ? 'GET' : 'POST', origin = 'https://games.itio.space') => {
  const headers = { 'content-type': 'application/json', origin, ...(who === 'cookie' ? { cookie } : who ? { authorization: 'Bearer ' + TOKENS[who] } : {}) };
  const r = await worker.fetch(new Request('https://games.itio.space/never/api/god/editor-pr' + sub, { method, headers, body: method === 'POST' ? JSON.stringify(payload) : undefined }), e);
  const text = await r.text();
  assert.equal(text.includes(USER_TOKEN), false, 'the user token never appears in a response');
  assert.equal(text.includes('test-only-client-secret'), false, 'the client secret never appears in a response');
  let b = null; try { b = JSON.parse(text); } catch { /* */ }
  return { status: r.status, body: b };
};
const loginRes = await worker.fetch(new Request('https://games.itio.space/never/api/god/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }) }), env);
assert.equal(loginRes.status, 200);
const cookie = loginRes.headers.get('set-cookie').split(';')[0];
const save = { eventId: 'case-01', yaml: EDITED, note: 'ทดสอบ' };
/** start + GitHub round trip + finish, as the browser does it */
async function roundTrip(who, payload) {
  const s = await call(who, '/start', payload);
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const au = new URL(s.body.url);
  assert.equal(au.origin + au.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(au.searchParams.get('scope'), 'public_repo');
  assert.equal(au.searchParams.get('redirect_uri'), 'https://games.itio.space/never/god/github/editor');
  assert.equal(au.searchParams.get('code_challenge_method'), 'S256');
  return call(who, '/finish', { ...payload, code: 'test-only-code-123', state: au.searchParams.get('state') });
}

try {
  // the generated editor data is typed TypeScript, and the Worker regenerates it exactly like the build script
  const gen = fs.readFileSync('worker/editor-data.generated.ts', 'utf8');
  assert.match(gen, /export type EditorData = /); assert.match(gen, /\nconst data: EditorData = \{/); assert.match(gen, /export default data;\n$/);
  assert.ok(!fs.existsSync('worker/editor-data.generated.js'), 'the old .js module is gone');
  const all = buildEditorEvents();
  assert.equal(all.events['case-01'].caseYamlSha, BASE_SHA);

  // gate: no session, player, cross-origin
  assert.equal((await call(null, '/status')).status, 401);
  assert.equal((await call('player', '/status')).status, 403);
  assert.equal((await call('god', '/start', save, env, 'POST', 'https://evil.example')).status, 403, 'cross-origin POST 403');
  const st = await call('god', '/status');
  assert.deepEqual({ ...st.body, ok: undefined }, { ok: undefined, configured: true, linked: false, login: null, canLink: true, repo: 'itio-co/Kido-Game-Hub', scope: 'public_repo' });
  assert.equal((await call('god', '/status', undefined, base)).body.configured, false, 'no OAuth app configured');

  // server-side validation happens before anything else
  const bad = await call('god', '/start', { eventId: 'case-01', yaml: 'case: [unclosed\n' });
  assert.equal(bad.status, 422); assert.equal(bad.body.error, 'yaml-parse');
  const invalid = await call('god', '/start', { eventId: 'case-01', yaml: EDITED.replace(/schema:\s*\S+/, 'schema: nes-case/9.9') });
  assert.equal(invalid.status, 422); assert.equal(invalid.body.error, 'invalid');
  assert.equal((await call('god', '/start', { eventId: 'case-01', yaml: EDITED.replace(/(id:\s*)case-01/, '$1case-02') })).status, 422, 'case.id must stay');
  assert.equal((await call('god', '/start', { eventId: 'case-02', yaml: EDITED })).status, 400, 'case-02 is not editable');
  assert.equal((await call('god', '/start', { eventId: 'case-01', yaml: SRC })).body.error, 'no-changes');
  assert.equal((await call('god', '/start', save, base)).status, 503, 'OAuth app not configured -> 503');
  assert.equal((await call('cookie', '/start', save)).body.error, 'no-player', 'the password session has no GitHub account to author a PR');
  assert.equal(calls.length, 0, 'nothing reached GitHub so far');
  // invalid YAML is also rejected at /finish (the browser could change it during the round trip)
  {
    const s = await call('god', '/start', save);
    const state = new URL(s.body.url).searchParams.get('state');
    const f = await call('god', '/finish', { eventId: 'case-01', yaml: 'case: [unclosed\n', code: 'test-only-code-123', state });
    assert.equal(f.status, 422); assert.equal(calls.length, 0);
    assert.equal((await call('god', '/finish', { ...save, code: 'test-only-code-123', state: 'f'.repeat(48) })).body.error, 'bad-state');
  }

  // first save: links the God's GitHub account and opens a PR authored by it
  calls.length = 0;
  const r1 = await roundTrip('god', save);
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  assert.equal(r1.body.added, false); assert.equal(r1.body.login, 'God-One'); assert.equal(r1.body.pr.number, 501);
  assert.match(r1.body.branch, /^flow-editor\/case-01-god-one-\d{8}-\d{6}$/);
  assert.equal(r1.body.mainChanged, false);
  const mk = calls.find((c) => c.method === 'POST' && c.path.endsWith('/git/refs'));
  assert.equal(mk.body.sha, 'mainsha', 'new branch from main');
  const tree = calls.find((c) => c.method === 'POST' && c.path.endsWith('/git/trees'));
  assert.equal(tree.body.base_tree, 'basetree');
  assert.deepEqual(tree.body.tree.map((x) => x.path), [FILE, GENFILE], 'one commit with the case file and the regenerated editor data');
  assert.equal(tree.body.tree[0].content, EDITED);
  const expected = structuredClone(all);
  expected.events['case-01'] = { ...expected.events['case-01'], caseDoc: parse(EDITED, { uniqueKeys: true }), caseYaml: EDITED, caseYamlSha: gitBlobSha(EDITED) };
  assert.equal(tree.body.tree[1].content, renderEvents(expected), 'the Worker writes the same .ts the build script would');
  const pr = calls.find((c) => c.method === 'POST' && c.path.endsWith('/pulls'));
  assert.equal(pr.body.head, r1.body.branch); assert.equal(pr.body.base, 'main'); assert.match(pr.body.body, /@God-One/); assert.match(pr.body.body, /ทดสอบ/);
  assert.ok(calls.filter((c) => c.host === 'api.github.com').every((c) => c.auth === 'Bearer ' + USER_TOKEN));
  const st2 = await call('god', '/status');
  assert.equal(st2.body.linked, true); assert.equal(st2.body.login, 'God-One');

  // second save: the God's open editor PR gets a new commit; another God's PR is never touched
  gh.pulls = [
    { number: 600, html_url: 'https://github.com/itio-co/Kido-Game-Hub/pull/600', user: { login: 'other-god' }, head: { ref: 'flow-editor/case-01-other-god-20261216-000000', repo: { full_name: 'itio-co/Kido-Game-Hub' } } },
    { number: 501, html_url: 'https://github.com/itio-co/Kido-Game-Hub/pull/501', user: { login: 'God-One' }, head: { ref: r1.body.branch, repo: { full_name: 'itio-co/Kido-Game-Hub' } } },
  ];
  calls.length = 0;
  const r2 = await roundTrip('god', { ...save, yaml: EDITED.replace('แก้ไขจาก editor', 'แก้ครั้งที่สอง') });
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  assert.equal(r2.body.added, true); assert.equal(r2.body.pr.number, 501); assert.equal(r2.body.branch, r1.body.branch);
  assert.equal(calls.some((c) => c.method === 'POST' && (c.path.endsWith('/pulls') || c.path.endsWith('/git/refs'))), false, 'no new branch or PR');
  const moved = calls.filter((c) => c.method === 'PATCH');
  assert.deepEqual(moved.map((c) => c.path), ['/repos/itio-co/Kido-Game-Hub/git/refs/heads/' + r1.body.branch]);
  assert.equal(calls.some((c) => c.path.includes('other-god')), false, "another God's branch is never read or written");
  const cm = calls.find((c) => c.method === 'POST' && c.path.endsWith('/git/commits'));
  assert.deepEqual(cm.body.parents, ['branchhead'], 'commit on top of the PR branch');

  // main changed case01.yaml since the editor's version: still saves, branching from the commit with that version (real conflict in the PR)
  gh.pulls = []; gh.mainFileSha = 'changed-on-main'; gh.history = [{ sha: 'c3', fileSha: 'changed-on-main' }, { sha: 'c2', fileSha: BASE_SHA }];
  calls.length = 0;
  const r3 = await roundTrip('god', save);
  assert.equal(r3.status, 200); assert.equal(r3.body.mainChanged, true); assert.equal(r3.body.baseFound, true);
  assert.equal(calls.find((c) => c.method === 'POST' && c.path.endsWith('/git/refs')).body.sha, 'c2');
  assert.match(calls.find((c) => c.method === 'POST' && c.path.endsWith('/pulls')).body.body, /conflict/);
  gh.history = [];
  const r4 = await roundTrip('god', save);
  assert.equal(r4.status, 200); assert.equal(r4.body.baseFound, false, 'version not in history: branch from main with a warning');
  gh.mainFileSha = BASE_SHA;

  // errors
  gh.user = { id: 9999, login: 'someone-else' };
  const mm = await roundTrip('god', save);
  assert.equal(mm.status, 409); assert.equal(mm.body.error, 'github-mismatch'); assert.equal(mm.body.login, 'God-One');
  gh.user = { id: 7777, login: 'god-two' }; gh.scope = 'read:user';
  const sc = await roundTrip('god2', save);
  assert.equal(sc.status, 403); assert.equal(sc.body.error, 'github-scope');
  gh.scope = 'public_repo'; gh.refStatus = 403;
  const nw = await roundTrip('god2', save);
  assert.equal(nw.status, 502); assert.equal(nw.body.error, 'github-no-write'); assert.equal(nw.body.login, 'god-two');
  gh.refStatus = 201;
  // link only (no yaml)
  const ln = await roundTrip('god2', { eventId: 'case-01' });
  assert.equal(ln.status, 200); assert.equal(ln.body.linked, true);

  // God without feature:flow-editor -> 403, nothing sent
  sqlite.prepare("INSERT INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES ('pol_test_no_editor','deny','deny',?,?, 'null', 1, 1, 1, 'test')")
    .run(JSON.stringify([{ type: 'role', id: 'god' }]), JSON.stringify(['feature:flow-editor']));
  const realNow = Date.now; Date.now = () => realNow() + 60_000;
  try {
    calls.length = 0;
    assert.equal((await call('god', '/start', save)).status, 403, 'God without the flag 403');
    assert.equal(calls.length, 0);
  } finally { Date.now = realNow; }
  console.log('flowEditorSave: all checks passed');
} finally { globalThis.fetch = realFetch; }
