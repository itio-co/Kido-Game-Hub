// /api/god/editor-pr (flow-editor 0.1.2, story nes-case01-flow): God edits a case or world file -> server validates -> GitHub OAuth as
// that God -> commit + PR authored by the God's own GitHub account (fork without push access); one PR per God per file; server drafts.
// GitHub is mocked (global fetch is replaced): no real GitHub call and no real PR. Test-only ids, tokens and passwords only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';
import { parse } from 'yaml';
import { buildEditorEvents, renderEvents, gitBlobSha, GENERATED_HEADER } from '../scripts/flowEditorData.mjs';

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


const GAME = 'games/never-ending-story/';
const KEY = 'src/modules/event-01/case01.yaml';
const FILE = GAME + KEY;
const GENFILE = GAME + 'worker/editor-data.generated.ts';
const SRC = fs.readFileSync(KEY, 'utf8');
const BASE_SHA = gitBlobSha(SRC);
const EDITED = SRC.replace(/^([ \t]*th:[ \t]*).+$/m, '$1แก้ไขจาก editor');
assert.notEqual(EDITED, SRC);
const KEY2 = 'src/modules/event-02/case02.yaml';
const SRC2 = fs.readFileSync(KEY2, 'utf8');
const EDITED2 = SRC2.replace(/^([ \t]*th:[ \t]*).+$/m, '$1แก้คดี 02 จาก editor');
const WKEY = 'src/modules/world/shots/case-01.yaml';
const WSRC = fs.readFileSync(WKEY, 'utf8');
const WEDITED = WSRC.replace('  th: ช็อตคดี 01', '  th: ช็อตคดี 01 (แก้จาก editor)');
const WBAD = WSRC.replace('id: shot/case-01/house-map-1f', 'id: BAD ID');
assert.notEqual(WEDITED, WSRC); assert.notEqual(WBAD, WSRC);

// ---- mocked GitHub (OAuth + REST + GraphQL + raw)
const USER_TOKEN = 'test-only-user-token';
const UP = 'itio-co/Kido-Game-Hub';
const calls = [];
const gh = { user: { id: 4242, login: 'God-One' }, scope: 'public_repo', pulls: [], prs: {}, nextPr: 501, push: true, forkReady: true, mainSha: {}, history: [], refStatus: 201, raw: 'raw-from-branch', gen: null, rawByPath: {},
  // round 5 git model (off by default): real branch heads, commits with parents, non-fast-forward refused, generated data per commit
  model: false, heads: {}, commits: {}, trees: {}, n: 0, raceOnce: false, delayMs: 0 };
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
  if (u.host === 'raw.githubusercontent.com') { assert.equal(auth, null, 'raw reads carry no token'); const hit = Object.entries(gh.rawByPath).find(([k]) => u.pathname.endsWith('/' + k)); return new Response(hit ? hit[1] : gh.raw, { status: 200 }); }
  if (u.host !== 'api.github.com') throw new Error('unexpected fetch in test: ' + url);
  const p = u.pathname;
  const pm = p.match(/^\/repos\/itio-co\/Kido-Game-Hub\/pulls\/(\d+)$/);
  if (pm && method === 'GET' && auth === null) { const pr = gh.prs[pm[1]]; return pr ? json(200, pr) : json(404, {}); } // public read (GET /file)
  assert.equal(auth, 'Bearer ' + USER_TOKEN, 'every other GitHub API call uses the God user token: ' + method + ' ' + p);
  if (p === '/graphql') return json(200, { data: {} });
  if (p === '/user') return json(200, gh.user);
  if (pm && method === 'GET') { const pr = gh.prs[pm[1]]; return pr ? json(200, pr) : json(404, {}); }
  if (pm && method === 'PATCH') { const pr = gh.prs[pm[1]]; Object.assign(pr, body); return json(200, pr); }
  const m = p.match(/^\/repos\/([^/]+\/[^/]+)(\/.*)?$/);
  if (!m) return json(404, { message: 'mock: no route ' + method + ' ' + p });
  const [, repo, rest = ''] = m;
  if (repo === UP && rest === '' && method === 'GET') return json(200, { full_name: UP, permissions: { push: gh.push, pull: true } });
  if (repo === UP && rest === '/forks' && method === 'POST') return json(202, { full_name: gh.user.login + '/Kido-Game-Hub' });
  if (repo !== UP && rest === '' && method === 'GET') return gh.forkReady ? json(200, { full_name: repo }) : json(404, {});
  if (rest === '/merge-upstream' && method === 'POST') return json(200, {});
  if (rest === '/pulls' && method === 'GET') return json(200, gh.pulls);
  if (rest === '/git/ref/heads/main') return json(200, { object: { sha: 'mainsha' } });
  if (rest.startsWith('/git/ref/heads/')) { const br = rest.slice('/git/ref/heads/'.length); return json(200, { object: { sha: gh.model ? (gh.heads[repo + '#' + br] ?? 'c0') : 'branchhead' } }); }
  if (rest.startsWith('/contents/')) {
    const file = rest.slice('/contents/'.length);
    if (file === GENFILE) {
      if (gh.model) { const t = gh.commits[u.searchParams.get('ref')]; const g = t && gh.trees[t.tree]?.[GENFILE]; return g ? json(200, { content: Buffer.from(g, 'utf8').toString('base64') }) : json(404, {}); }
      return gh.gen ? json(200, { content: Buffer.from(gh.gen, 'utf8').toString('base64') }) : json(404, {});
    }
    const ref = u.searchParams.get('ref');
    if (ref === 'main') return json(200, { sha: gh.mainSha[file] ?? gitBlobSha(fs.readFileSync(file.slice(GAME.length), 'utf8')) });
    const h = gh.history.find((x) => x.sha === ref);
    return h ? json(200, { sha: h.fileSha }) : json(404, {});
  }
  if (rest === '/commits') return json(200, gh.history.map((x) => ({ sha: x.sha })));
  if (rest === '/git/refs' && method === 'POST' && gh.model) { gh.heads[repo + '#' + body.ref.replace('refs/heads/', '')] = body.sha; return json(201, {}); }
  if (rest === '/git/refs' && method === 'POST') return json(gh.refStatus, gh.refStatus < 300 ? {} : { message: 'Resource not accessible' });
  if (rest.startsWith('/git/commits/') && method === 'GET') { const c = rest.split('/').pop(); return json(200, { sha: c, tree: { sha: gh.model ? (gh.commits[c]?.tree ?? 'basetree') : 'basetree' } }); }
  if (rest === '/git/trees' && method === 'POST') {
    if (!gh.model) return json(201, { sha: 'newtree' });
    if (gh.delayMs) await new Promise((r) => setTimeout(r, gh.delayMs));
    const id = '7ee' + (++gh.n).toString(16).padStart(5, '0'); const files = { ...(gh.trees[body.base_tree] ?? {}) };
    for (const e of body.tree) files[e.path] = e.content;
    gh.trees[id] = files; return json(201, { sha: id });
  }
  if (rest === '/git/commits' && method === 'POST') {
    if (!gh.model) return json(201, { sha: 'newcommit' });
    const id = 'c0ffee' + (++gh.n).toString(16).padStart(4, '0'); gh.commits[id] = { tree: body.tree, parents: body.parents }; return json(201, { sha: id });
  }
  if (rest.startsWith('/git/refs/heads/') && method === 'PATCH') {
    if (!gh.model) return json(200, {});
    const key = repo + '#' + rest.slice('/git/refs/heads/'.length);
    if (gh.raceOnce) { // someone else moved the branch between our read and our update
      gh.raceOnce = false; const ext = 'e87' + (++gh.n).toString(16).padStart(4, '0'); const cur = gh.heads[key] ?? 'c0';
      gh.commits[ext] = { tree: gh.commits[cur]?.tree ?? 'basetree', parents: [cur] }; gh.heads[key] = ext;
    }
    const cur = gh.heads[key] ?? 'c0';
    if (!(gh.commits[body.sha]?.parents ?? []).includes(cur)) return json(422, { message: 'Update is not a fast forward' });
    gh.heads[key] = body.sha; return json(200, {});
  }
  if (repo === UP && rest === '/pulls' && method === 'POST') {
    const n = gh.nextPr++;
    const [owner, ref] = body.head.includes(':') ? body.head.split(':') : ['itio-co', body.head];
    const hr = owner === 'itio-co' ? UP : owner + '/Kido-Game-Hub';
    gh.prs[n] = { number: n, html_url: 'https://github.com/itio-co/Kido-Game-Hub/pull/' + n, node_id: 'PR_' + n, state: 'open', merged: false, draft: !!body.draft, user: { login: gh.user.login }, head: { ref, sha: gh.model ? (gh.heads[hr + '#' + ref] ?? 'c0') : 'head' + n, repo: { full_name: hr } } };
    return json(201, gh.prs[n]);
  }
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
const save = { key: KEY, yaml: EDITED, note: 'ทดสอบ', prDraft: true };
/** start + GitHub round trip + finish, as the browser does it */
async function roundTrip(who, payload) {
  const s = await call(who, '/start', payload);
  if (s.status !== 200) return s;
  const au = new URL(s.body.url);
  assert.equal(au.origin + au.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(au.searchParams.get('scope'), 'public_repo');
  assert.equal(au.searchParams.get('redirect_uri'), 'https://games.itio.space/never/god/github/editor');
  assert.equal(au.searchParams.get('code_challenge_method'), 'S256');
  return call(who, '/finish', { ...payload, code: 'test-only-code-123', state: au.searchParams.get('state') });
}
const posts = (suffix) => calls.filter((c) => c.method === 'POST' && c.path.endsWith(suffix));

try {
  // the generated editor data is typed TypeScript (case files + world texts), and the Worker regenerates it like the build script
  const gen = fs.readFileSync('worker/editor-data.generated.ts', 'utf8');
  assert.match(gen, /export type EditorData = /); assert.match(gen, /\nconst data: EditorData = \{/); assert.match(gen, /export default data;\n$/);
  assert.ok(!fs.existsSync('worker/editor-data.generated.js'), 'the old .js module is gone');
  const all = buildEditorEvents();
  assert.equal(all.events['case-01'].caseYamlSha, BASE_SHA);
  assert.equal(all.events['case-01'].caseFile, KEY); assert.equal(all.events['case-02'].caseFile, KEY2);
  assert.equal(all.world.find((w) => w.path === 'shots/case-01.yaml').yaml, WSRC);
  const saveTs = fs.readFileSync('src/modules/flow-editor/save.ts', 'utf8');
  assert.ok(saveTs.includes(JSON.stringify(GENERATED_HEADER).slice(1, 80)), 'save.ts and the build script share one header');

  // gate: no session, player, cross-origin
  assert.equal((await call(null, '/status')).status, 401);
  assert.equal((await call('player', '/status')).status, 403);
  assert.equal((await call('god', '/start', save, env, 'POST', 'https://evil.example')).status, 403, 'cross-origin POST 403');
  const st = await call('god', '/status');
  assert.deepEqual({ ...st.body, ok: undefined }, { ok: undefined, configured: true, linked: false, login: null, canLink: true, canEdit: true, repo: UP, scope: 'public_repo' });
  assert.equal((await call('god', '/status', undefined, base)).body.configured, false, 'no OAuth app configured');

  // server-side validation happens before anything else
  const bad = await call('god', '/start', { key: KEY, yaml: 'case: [unclosed\n' });
  assert.equal(bad.status, 422); assert.equal(bad.body.error, 'yaml-parse');
  const invalid = await call('god', '/start', { key: KEY, yaml: EDITED.replace(/schema:\s*\S+/, 'schema: nes-case/9.9') });
  assert.equal(invalid.status, 422); assert.equal(invalid.body.error, 'invalid');
  assert.equal((await call('god', '/start', { key: KEY, yaml: EDITED.replace(/(id:\s*)case-01/, '$1case-02') })).status, 422, 'case.id must stay');
  assert.equal((await call('god', '/start', { key: 'src/lib/groups.ts', yaml: EDITED })).body.error, 'unsupported-file', 'only case + world files');
  assert.equal((await call('god', '/start', { key: KEY, yaml: SRC })).body.error, 'no-changes');
  assert.equal((await call('god', '/start', save, base)).status, 503, 'OAuth app not configured -> 503');
  assert.equal((await call('cookie', '/start', save)).body.error, 'no-player', 'the password session has no GitHub account to author a PR');
  // every case is editable (Case 02 too), and world/*.yaml, under the same permission; the older eventId body still works
  assert.equal((await call('god', '/start', { key: KEY2, yaml: EDITED2 })).status, 200, 'Case 02 is editable');
  assert.equal((await call('god', '/start', { eventId: 'case-01', yaml: EDITED })).status, 200, 'eventId = that case file');
  assert.equal((await call('god', '/start', { key: WKEY, yaml: WEDITED })).status, 200, 'world file is editable');
  const wbad = await call('god', '/start', { key: WKEY, yaml: WBAD });
  assert.equal(wbad.status, 422); assert.equal(wbad.body.error, 'invalid', 'world validator runs on world edits');
  assert.equal(calls.length, 0, 'nothing reached GitHub so far');

  // server drafts, per God per file (follow the God to another device)
  assert.equal((await call('god', '/draft', { key: KEY, yaml: EDITED, base: 'main' })).status, 200);
  assert.equal((await call('god', '/draft', { key: WKEY, yaml: WEDITED, base: 'main' })).status, 200);
  let fi = await call('god', '/file?key=' + encodeURIComponent(KEY));
  assert.equal(fi.body.draft.yaml, EDITED); assert.equal(fi.body.draft.base, 'main'); assert.equal(fi.body.pr, null);
  assert.equal((await call('god2', '/file?key=' + encodeURIComponent(KEY))).body.draft, null, "another God never sees this God's draft");
  assert.equal((await call('cookie', '/draft', { key: KEY, yaml: EDITED })).body.error, 'no-player');
  assert.equal((await call('god', '/draft', { key: 'x.yaml', yaml: EDITED })).status, 400);
  assert.equal((await call('god', '/draft/delete', { key: WKEY })).status, 200);
  assert.equal((await call('god', '/file?key=' + encodeURIComponent(WKEY))).body.draft, null);
  assert.equal(calls.length, 0);

  // invalid YAML is also rejected at /finish (the browser could change it during the round trip)
  {
    const s = await call('god', '/start', save);
    const state = new URL(s.body.url).searchParams.get('state');
    const f = await call('god', '/finish', { key: KEY, yaml: 'case: [unclosed\n', code: 'test-only-code-123', state });
    assert.equal(f.status, 422); assert.equal(calls.length, 0);
    assert.equal((await call('god', '/finish', { ...save, code: 'test-only-code-123', state: 'f'.repeat(48) })).body.error, 'bad-state');
  }

  // first save: links the God's GitHub account and opens a draft PR authored by it (the God chose draft)
  calls.length = 0;
  const r1 = await roundTrip('god', save);
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  assert.equal(r1.body.added, false); assert.equal(r1.body.login, 'God-One'); assert.equal(r1.body.pr.number, 501); assert.equal(r1.body.forked, false);
  assert.equal(r1.body.draft, true); assert.equal(r1.body.teamSync, false, 'GITHUB_TEAM_SYNC off: no team sync');
  assert.match(r1.body.branch, /^flow-editor\/god-god-one-\d{8}-\d{6}$/);
  assert.equal(r1.body.mainChanged, false);
  assert.equal(posts('/git/refs')[0].body.sha, 'mainsha', 'new branch from main');
  const tree = posts('/git/trees')[0];
  assert.equal(tree.body.base_tree, 'basetree');
  assert.deepEqual(tree.body.tree.map((x) => x.path), [FILE, GENFILE], 'one commit with the case file and the regenerated editor data');
  assert.equal(tree.body.tree[0].content, EDITED);
  const expected = structuredClone(all);
  expected.events['case-01'] = { ...expected.events['case-01'], caseDoc: parse(EDITED, { uniqueKeys: true }), caseYaml: EDITED, caseYamlSha: gitBlobSha(EDITED) };
  assert.equal(tree.body.tree[1].content, renderEvents(expected), 'the Worker writes the same .ts the build script would');
  const pr = posts('/pulls')[0];
  assert.equal(pr.body.head, r1.body.branch); assert.equal(pr.body.base, 'main'); assert.equal(pr.body.draft, true);
  assert.match(pr.body.body, /@God-One/); assert.match(pr.body.body, /ทดสอบ/);
  const st2 = await call('god', '/status');
  assert.equal(st2.body.linked, true); assert.equal(st2.body.login, 'God-One');
  // the saved draft is gone; the PR is remembered and read back from public GitHub (no token) for the chooser
  calls.length = 0;
  fi = await call('god', '/file?key=' + encodeURIComponent(KEY));
  assert.equal(fi.body.draft, null); assert.equal(fi.body.pr.number, 501); assert.equal(fi.body.pr.state, 'open'); assert.equal(fi.body.pr.draft, true);
  assert.equal(fi.body.prYaml, 'raw-from-branch', 'the PR text comes from the branch head');
  assert.ok(calls.every((c) => c.auth === null), 'the chooser read uses no token');
  assert.ok(calls.some((c) => c.host === 'raw.githubusercontent.com' && c.path === '/' + UP + '/head501/' + FILE));

  // second save (God now picks ready): a commit on the God's PR, which is switched to ready; another God's PR is never touched
  gh.pulls = [{ number: 600, html_url: 'https://github.com/itio-co/Kido-Game-Hub/pull/600', user: { login: 'other-god' }, head: { ref: 'flow-editor/god-other-god-20261216-000000', repo: { full_name: UP } } }];
  calls.length = 0;
  const r2 = await roundTrip('god', { ...save, yaml: EDITED.replace('แก้ไขจาก editor', 'แก้ครั้งที่สอง'), prDraft: false });
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  assert.equal(r2.body.added, true); assert.equal(r2.body.pr.number, 501); assert.equal(r2.body.branch, r1.body.branch);
  assert.equal(r2.body.draft, false); assert.equal(r2.body.draftChanged, true);
  assert.equal(posts('/pulls').length + posts('/git/refs').length, 0, 'no new branch or PR');
  assert.deepEqual(calls.filter((c) => c.method === 'PATCH').map((c) => c.path), ['/repos/itio-co/Kido-Game-Hub/git/refs/heads/' + r1.body.branch]);
  assert.equal(calls.some((c) => c.path.includes('other-god') || c.path.endsWith('/pulls/600')), false, "another God's PR is never read or written");
  assert.deepEqual(posts('/git/commits')[0].body.parents, ['branchhead'], 'commit on top of the PR branch');
  const gq = posts('/graphql')[0];
  assert.match(gq.body.query, /markPullRequestReadyForReview/); assert.equal(gq.body.variables.id, 'PR_501');

  // PR closed without merge: the save asks first (reopen / new)
  gh.prs[501].state = 'closed';
  calls.length = 0;
  const ask = await roundTrip('god', save);
  assert.equal(ask.status, 409); assert.equal(ask.body.error, 'pr-closed-choose'); assert.equal(ask.body.pr.number, 501);
  assert.equal(calls.some((c) => c.method !== 'GET' && c.host === 'api.github.com'), false, 'nothing written before the God chooses');
  const ro = await roundTrip('god', { ...save, closedPr: 'reopen' });
  assert.equal(ro.status, 200, JSON.stringify(ro.body)); assert.equal(ro.body.reopened, true); assert.equal(ro.body.added, true); assert.equal(ro.body.pr.number, 501);
  assert.deepEqual(calls.find((c) => c.method === 'PATCH' && c.path.endsWith('/pulls/501')).body, { state: 'open' });
  gh.prs[501].state = 'closed';
  calls.length = 0;
  const nw1 = await roundTrip('god', { ...save, closedPr: 'new', prDraft: false });
  assert.equal(nw1.status, 200); assert.equal(nw1.body.added, false); assert.equal(nw1.body.pr.number, 502); assert.equal(posts('/git/refs').length, 1, 'a new branch');
  assert.equal(posts('/pulls')[0].body.draft, false, 'ready for review, as chosen');

  // PR merged: the next save starts a new branch from main. Main changed case01.yaml meanwhile: branch from the commit with the
  // editor's version (real conflict in the PR), or from main with a warning when that version is not in recent history.
  Object.assign(gh.prs[502], { state: 'closed', merged: true });
  gh.mainSha[FILE] = 'changed-on-main'; gh.history = [{ sha: 'c3', fileSha: 'changed-on-main' }, { sha: 'c2', fileSha: BASE_SHA }];
  calls.length = 0;
  const r3 = await roundTrip('god', save);
  assert.equal(r3.status, 200, JSON.stringify(r3.body)); assert.equal(r3.body.added, false); assert.equal(r3.body.mainChanged, true); assert.equal(r3.body.baseFound, true);
  assert.equal(posts('/git/refs')[0].body.sha, 'c2');
  assert.match(posts('/pulls')[0].body.body, /conflict/);
  Object.assign(gh.prs[r3.body.pr.number], { state: 'closed', merged: true });
  gh.history = [];
  const r4 = await roundTrip('god', save);
  assert.equal(r4.status, 200); assert.equal(r4.body.baseFound, false, 'version not in history: branch from main with a warning');
  delete gh.mainSha[FILE];

  // round 4: ONE PR per God for every file. The God's PR is open again; a world file save adds a commit to it, and the
  // generated data is regenerated from the branch's copy, so the case01.yaml edit saved there earlier stays in it.
  const edited1 = EDITED;
  const onBranch = structuredClone(all);
  onBranch.events['case-01'] = { ...onBranch.events['case-01'], caseDoc: parse(edited1, { uniqueKeys: true }), caseYaml: edited1, caseYamlSha: gitBlobSha(edited1) };
  gh.gen = renderEvents(onBranch);
  Object.assign(gh.prs[r4.body.pr.number], { state: 'open', merged: false });
  calls.length = 0;
  const w1 = await roundTrip('god', { key: WKEY, yaml: WEDITED, prDraft: true });
  assert.equal(w1.status, 200, JSON.stringify(w1.body)); assert.equal(w1.body.added, true, 'the world edit goes into the God\'s one PR');
  assert.equal(w1.body.pr.number, r4.body.pr.number); assert.equal(w1.body.branch, r4.body.branch);
  assert.equal(posts('/pulls').length + posts('/git/refs').length, 0, 'no new branch or PR for another file');
  // the chooser for case01.yaml still offers the God's PR (its text), and the world file too
  gh.rawByPath = { [KEY]: edited1, [WKEY]: WEDITED };
  const f1 = await call('god', '/file?key=' + encodeURIComponent(KEY));
  assert.equal(f1.body.pr.number, r4.body.pr.number); assert.equal(f1.body.prYaml, edited1);
  const fw = await call('god', '/file?key=' + encodeURIComponent(WKEY));
  assert.equal(fw.body.pr.number, r4.body.pr.number); assert.equal(fw.body.prYaml, WEDITED);
  // a file the God's PR never touched: no recorded text; the branch text equals main, so the chooser does not offer it as different
  gh.rawByPath = { [KEY2]: SRC2 };
  assert.equal((await call('god', '/file?key=' + encodeURIComponent(KEY2))).body.prYaml, SRC2);
  gh.rawByPath = {};
  calls.length = 0;
  await roundTrip('god', { key: WKEY, yaml: WEDITED, prDraft: true });
  const wt = posts('/git/trees')[0];
  assert.deepEqual(wt.body.tree.map((x) => x.path), [GAME + WKEY, GENFILE]);
  const wexp = structuredClone(onBranch);
  const wdoc = parse(WEDITED, { uniqueKeys: true });
  for (const ev of Object.values(wexp.events)) ev.worldFiles = ev.worldFiles.map((f) => (f.path === 'shots/case-01.yaml' ? { path: f.path, doc: wdoc } : f));
  wexp.world = wexp.world.map((w) => (w.path === 'shots/case-01.yaml' ? { path: w.path, yaml: WEDITED, sha: gitBlobSha(WEDITED) } : w));
  assert.equal(wt.body.tree[1].content, renderEvents(wexp), 'world edit: same .ts as the build script');

  // ---- round 5: two near-simultaneous saves by the same God (two tabs) into the same PR
  {
    gh.model = true; gh.delayMs = 40; gh.heads = {}; gh.commits = { c0: { tree: 'basetree', parents: [] } }; gh.trees = { basetree: {} }; gh.n = 0;
    sqlite.prepare('DELETE FROM flow_editor_prs').run(); sqlite.prepare('DELETE FROM flow_editor_pr_files').run();
    const startState = async (payload) => { const st = await call('god', '/start', payload); assert.equal(st.status, 200, JSON.stringify(st.body)); return new URL(st.body.url).searchParams.get('state'); };
    const A = { key: KEY, yaml: EDITED.replace('แก้ไขจาก editor', 'แท็บ A'), prDraft: true };
    const Bw = { key: WKEY, yaml: WEDITED, prDraft: true };
    // both tabs start (two pending states survive), then both come back from GitHub at the same time: no PR yet
    const sA = await startState(A); const sB = await startState(Bw);
    calls.length = 0;
    const [ra, rb] = await Promise.all([
      call('god', '/finish', { ...A, code: 'test-only-code-123', state: sA }),
      call('god', '/finish', { ...Bw, code: 'test-only-code-123', state: sB }),
    ]);
    assert.equal(ra.status, 200, JSON.stringify(ra.body)); assert.equal(rb.status, 200, JSON.stringify(rb.body));
    assert.equal(posts('/pulls').length, 1, 'two simultaneous first saves open ONE PR');
    assert.equal([ra.body.added, rb.body.added].filter(Boolean).length, 1, 'one save opened the PR, the other added a commit');
    assert.equal(ra.body.pr.number, rb.body.pr.number);
    const rec = sqlite.prepare('SELECT number, branch FROM flow_editor_prs').all();
    assert.equal(rec.length, 1);
    const key = UP + '#' + rec[0].branch;
    const head = gh.heads[key];
    const files = gh.trees[gh.commits[head].tree];
    assert.equal(files[FILE], A.yaml, 'tab A edit is in the PR head');
    assert.equal(files[GAME + WKEY], Bw.yaml, 'tab B edit is in the PR head');
    const gen = JSON.parse(files[GENFILE].slice(files[GENFILE].indexOf('const data: EditorData = ') + 25, files[GENFILE].lastIndexOf(';\nexport default data;')));
    assert.equal(gen.events['case-01'].caseYaml, A.yaml, 'regenerated data keeps tab A');
    assert.equal(gen.world.find((w) => w.path === 'shots/case-01.yaml').yaml, Bw.yaml, 'regenerated data keeps tab B');
    assert.equal(sqlite.prepare('SELECT count(*) n FROM flow_editor_pr_files').get().n, 2, 'both files recorded for the PR');
    assert.equal(sqlite.prepare('SELECT count(*) n FROM flow_editor_locks').get().n, 0, 'the save lease is released');

    // the branch moved outside the editor between read and update: refused (not forced), rebuilt on the new head, both kept
    const C = { key: KEY2, yaml: EDITED2, prDraft: true };
    gh.raceOnce = true;
    calls.length = 0;
    const rc = await roundTrip('god', C);
    assert.equal(rc.status, 200, JSON.stringify(rc.body)); assert.equal(rc.body.added, true);
    const moves = calls.filter((c) => c.method === 'PATCH' && c.path.includes('/git/refs/heads/'));
    assert.equal(moves.length, 2, 'first ref update refused, second after rebuilding');
    assert.ok(moves.every((c) => c.body.force === false), 'never forced');
    const head2 = gh.heads[key];
    assert.ok(gh.commits[head2].parents[0].startsWith('e87'), 'the rebuilt commit sits on the commit made outside the editor');
    const f2 = gh.trees[gh.commits[head2].tree];
    assert.equal(f2[GAME + KEY2], EDITED2); assert.equal(f2[FILE], A.yaml); assert.equal(f2[GAME + WKEY], Bw.yaml);

    // ---- round 5: stale draft. A draft that started from the PR head; then the PR gets a newer commit.
    const headNow = gh.heads[key]; gh.prs[rec[0].number].head.sha = headNow; // GitHub: the PR head follows its branch
    assert.equal((await call('god', '/draft', { key: KEY, yaml: EDITED.replace('แก้ไขจาก editor', 'ร่างเก่า'), base: 'pr', baseSha: headNow })).status, 200);
    let fi2 = await call('god', '/file?key=' + encodeURIComponent(KEY));
    assert.equal(fi2.body.draft.baseSha, headNow); assert.equal(fi2.body.pr.headSha, headNow); assert.equal(fi2.body.draftStale, false, 'same head: not stale');
    const nx = '1a7e' + (++gh.n).toString(16).padStart(4, '0'); gh.commits[nx] = { tree: gh.commits[head2].tree, parents: [head2] }; gh.heads[key] = nx; gh.prs[rec[0].number].head.sha = nx;
    fi2 = await call('god', '/file?key=' + encodeURIComponent(KEY));
    assert.equal(fi2.body.pr.headSha, nx); assert.equal(fi2.body.draftStale, true, 'PR head moved on: the draft is stale');
    // a draft started from main has no base sha: never reported stale
    await call('god', '/draft', { key: KEY, yaml: EDITED.replace('แก้ไขจาก editor', 'ร่างจาก main'), base: 'main' });
    assert.equal((await call('god', '/file?key=' + encodeURIComponent(KEY))).body.draftStale, false);
    assert.equal((await call('god', '/draft', { key: KEY, yaml: EDITED, base: 'pr', baseSha: 'not a sha!' })).status, 200);
    assert.equal((await call('god', '/file?key=' + encodeURIComponent(KEY))).body.draft.baseSha, null, 'a malformed base sha is dropped');
    gh.model = false; gh.delayMs = 0;
  }
  // errors
  gh.user = { id: 9999, login: 'someone-else' };
  const mm = await roundTrip('god', save);
  assert.equal(mm.status, 409); assert.equal(mm.body.error, 'github-mismatch'); assert.equal(mm.body.login, 'God-One');
  gh.user = { id: 7777, login: 'god-two' }; gh.scope = 'read:user';
  const sc = await roundTrip('god2', save);
  assert.equal(sc.status, 403); assert.equal(sc.body.error, 'github-scope');
  gh.scope = 'public_repo'; gh.refStatus = 403;
  const nwr = await roundTrip('god2', save);
  assert.equal(nwr.status, 502); assert.equal(nwr.body.error, 'github-no-write'); assert.equal(nwr.body.login, 'god-two');
  gh.refStatus = 201;

  // no push access: fork into the God's account and open the PR from the fork
  gh.push = false; gh.pulls = [];
  calls.length = 0;
  const fk = await roundTrip('god2', { ...save, prDraft: false });
  assert.equal(fk.status, 200, JSON.stringify(fk.body)); assert.equal(fk.body.forked, true); assert.equal(fk.body.headRepo, 'god-two/Kido-Game-Hub');
  assert.equal(posts('/repos/itio-co/Kido-Game-Hub/forks').length, 1);
  assert.equal(posts('/git/refs')[0].path, '/repos/god-two/Kido-Game-Hub/git/refs', 'branch in the fork');
  assert.equal(posts('/git/trees')[0].path, '/repos/god-two/Kido-Game-Hub/git/trees');
  const fpr = posts('/pulls')[0];
  assert.equal(fpr.path, '/repos/itio-co/Kido-Game-Hub/pulls'); assert.equal(fpr.body.head, 'god-two:' + fk.body.branch); assert.match(fpr.body.body, /fork/);
  // the next save by that God goes into the same fork PR
  calls.length = 0;
  const fk2 = await roundTrip('god2', { ...save, yaml: EDITED.replace('แก้ไขจาก editor', 'แก้จาก fork'), prDraft: false });
  assert.equal(fk2.status, 200); assert.equal(fk2.body.added, true); assert.equal(fk2.body.pr.number, fk.body.pr.number);
  assert.equal(posts('/forks').length, 0); assert.ok(calls.some((c) => c.method === 'PATCH' && c.path === '/repos/god-two/Kido-Game-Hub/git/refs/heads/' + fk.body.branch));
  gh.push = true;
  // link only (no yaml)
  const ln = await roundTrip('god2', { key: KEY });
  assert.equal(ln.status, 200); assert.equal(ln.body.linked, true);

  // God without feature:flow-editor -> 403, nothing sent
  sqlite.prepare("INSERT INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES ('pol_test_no_editor','deny','deny',?,?, 'null', 1, 1, 1, 'test')")
    .run(JSON.stringify([{ type: 'role', id: 'god' }]), JSON.stringify(['feature:flow-editor']));
  const realNow = Date.now; Date.now = () => realNow() + 60_000;
  try {
    calls.length = 0;
    assert.equal((await call('god', '/start', save)).status, 403, 'God without the flag 403');
    assert.equal((await call('god', '/draft', { key: KEY, yaml: EDITED })).status, 403);
    assert.equal(calls.length, 0);
  } finally { Date.now = realNow; }

  console.log('flowEditorSave: all checks passed');
} finally { globalThis.fetch = realFetch; }
