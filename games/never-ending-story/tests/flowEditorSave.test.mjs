// POST /api/god/editor-pr (flow-editor 0.1.2, story nes-case01-flow): God edits case01.yaml -> server validates -> PR.
// GitHub is mocked (global fetch is replaced); no real GitHub call and no real PR. Test-only keys and tokens only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

const sha = (s) => createHash('sha256').update(s).digest('hex');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec('CREATE TABLE players (playerId TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT \'\', token_hash TEXT, created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, role TEXT NOT NULL DEFAULT \'player\', role_updated_at INTEGER, role_updated_by TEXT)');
const TOKENS = { player: 'test-only-save-player', god: 'test-only-save-god', super_god: 'test-only-save-super' };
for (const k of Object.keys(TOKENS)) sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)').run('save-' + k + '-00000001', 'n', sha(TOKENS[k]), 1, 1, k);
sqlite.exec(fs.readFileSync('worker/schema.sql', 'utf8'));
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

// throwaway RSA key so the App JWT can be signed; never a real key
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const TEST_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const base = { APP_BASE: '/never', ASSETS_KV: kv, DB: db };
const appEnv = { ...base, GITHUB_APP_ID: '12345', GITHUB_APP_PRIVATE_KEY: TEST_KEY };

const SRC = fs.readFileSync('src/modules/event-01/case01.yaml', 'utf8');
const GEN = fs.readFileSync('worker/editor-data.generated.js', 'utf8');
const EDITED = SRC.replace(/^([ \t]*th:[ \t]*).+$/m, '$1แก้ไขจาก editor');
assert.notEqual(EDITED, SRC, 'test edit changed the file');

// ---- mocked GitHub
const calls = [];
let ghMode = 'ok';
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  if (!url.startsWith('https://api.github.com/')) throw new Error('unexpected fetch in test: ' + url);
  const u = new URL(url);
  const method = (init.method ?? 'GET').toUpperCase();
  const body = init.body ? JSON.parse(init.body) : null;
  calls.push({ method, path: u.pathname + u.search, body });
  const p = u.pathname;
  if (p === '/repos/itio-co/Kido-Game-Hub/installation') return json(200, { id: 777 });
  if (p === '/app/installations/777/access_tokens') return json(201, { token: 'test-only-installation-token' });
  if (ghMode === 'forbidden' && p.startsWith('/repos/itio-co/Kido-Game-Hub/git/refs')) return json(403, { message: 'Resource not accessible by integration' });
  if (p === '/repos/itio-co/Kido-Game-Hub/git/ref/heads/main') return json(200, { object: { sha: 'basesha' } });
  if (p.startsWith('/repos/itio-co/Kido-Game-Hub/contents/games/never-ending-story/src/modules/event-01/case01.yaml')) return json(200, { sha: 'filesha', content: Buffer.from(SRC).toString('base64') });
  if (p.startsWith('/repos/itio-co/Kido-Game-Hub/contents/games/never-ending-story/worker/editor-data.generated.js')) return json(200, { sha: 'gensha', content: Buffer.from(GEN).toString('base64') });
  if (p === '/repos/itio-co/Kido-Game-Hub/git/refs' && method === 'POST') return json(201, {});
  if (p.startsWith('/repos/itio-co/Kido-Game-Hub/contents/') && method === 'PUT') return json(200, {});
  if (p === '/repos/itio-co/Kido-Game-Hub/pulls' && method === 'POST') return json(201, { number: 999, html_url: 'https://github.com/itio-co/Kido-Game-Hub/pull/999' });
  return json(404, { message: 'mock: no route ' + method + ' ' + p });
};

const post = async (who, payload, env = appEnv, extraHeaders = {}) => {
  const headers = { 'content-type': 'application/json', origin: 'https://games.itio.space', ...(who ? { authorization: 'Bearer ' + TOKENS[who] } : {}), ...extraHeaders };
  const r = await worker.fetch(new Request('https://games.itio.space/never/api/god/editor-pr', { method: 'POST', headers, body: JSON.stringify(payload) }), env);
  const text = await r.text();
  let b = null; try { b = JSON.parse(text); } catch { /* */ }
  return { status: r.status, body: b };
};
const ok = { eventId: 'case-01', yaml: EDITED };

try {
  assert.equal((await post(null, ok)).status, 401, 'no session 401');
  assert.equal((await post('player', ok)).status, 403, 'player 403');
  assert.equal(calls.length, 0, 'no GitHub call for unauthorized requests');
  const xo = await worker.fetch(new Request('https://games.itio.space/never/api/god/editor-pr', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example', authorization: 'Bearer ' + TOKENS.god }, body: JSON.stringify(ok) }), appEnv);
  assert.equal(xo.status, 403, 'cross-origin POST 403');

  const bad = await post('god', { eventId: 'case-01', yaml: 'case: [unclosed\n' });
  assert.equal(bad.status, 422, 'bad YAML 422'); assert.equal(bad.body.error, 'yaml-parse');
  const invalid = await post('god', { eventId: 'case-01', yaml: EDITED.replace(/schema:\s*\S+/, 'schema: nes-case/9.9') });
  assert.equal(invalid.status, 422, 'schema error 422'); assert.equal(invalid.body.error, 'invalid', JSON.stringify(invalid.body));
  const other = await post('god', { eventId: 'case-01', yaml: EDITED.replace(/(id:\s*)case-01/, '$1case-02') });
  assert.equal(other.status, 422, 'changed case.id 422');
  const c2 = await post('god', { eventId: 'case-02', yaml: EDITED });
  assert.equal(c2.status, 400, 'case-02 not editable yet');
  assert.equal(calls.length, 0, 'invalid input never reaches GitHub');

  const nc = await post('god', ok, base);
  assert.equal(nc.status, 503, 'no App configured -> 503'); assert.equal(nc.body.error, 'not-configured');
  const same = await post('god', { eventId: 'case-01', yaml: SRC });
  assert.equal(same.status, 409, 'unchanged file -> no PR'); assert.equal(same.body.error, 'no-changes');
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path.endsWith('/pulls')).length, 0);

  ghMode = 'forbidden';
  const fb = await post('god', ok);
  assert.equal(fb.status, 502); assert.equal(fb.body.error, 'github-forbidden', 'App without write permission is reported');
  assert.equal(calls.filter((c) => c.path.endsWith('/pulls')).length, 0);
  ghMode = 'ok';

  calls.length = 0;
  const r = await post('god', { ...ok, note: 'ทดสอบ' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.pr.url, 'https://github.com/itio-co/Kido-Game-Hub/pull/999');
  assert.match(r.body.branch, /^flow-editor\/case-01-\d{8}-\d{6}$/);
  const mk = calls.find((c) => c.method === 'POST' && c.path === '/repos/itio-co/Kido-Game-Hub/git/refs');
  assert.equal(mk.body.sha, 'basesha'); assert.equal(mk.body.ref, 'refs/heads/' + r.body.branch);
  const put = calls.find((c) => c.method === 'PUT' && c.path.endsWith('event-01/case01.yaml'));
  assert.equal(Buffer.from(put.body.content, 'base64').toString('utf8'), EDITED, 'PR writes the edited YAML');
  assert.equal(put.body.branch, r.body.branch); assert.equal(put.body.sha, 'filesha');
  const gp = calls.find((c) => c.method === 'PUT' && c.path.endsWith('editor-data.generated.js'));
  const genText = Buffer.from(gp.body.content, 'base64').toString('utf8');
  const genData = JSON.parse(genText.replace(/^\/\/.*\n\/\/.*\nexport default /, '').replace(/;\n$/, ''));
  assert.equal(genData.events['case-01'].caseYaml, EDITED, 'generated data carries the edited source');
  assert.deepEqual(genData.events['case-02'], JSON.parse(GEN.replace(/^\/\/.*\n\/\/.*\nexport default /, '').replace(/;\n$/, '')).events['case-02'], 'case-02 untouched');
  const pr = calls.find((c) => c.method === 'POST' && c.path === '/repos/itio-co/Kido-Game-Hub/pulls');
  assert.equal(pr.body.head, r.body.branch); assert.equal(pr.body.base, 'main'); assert.match(pr.body.body, /ทดสอบ/);
  const sg = await post('super_god', ok);
  assert.equal(sg.status, 200, 'super god can save');

  // God without feature:flow-editor -> 403
  sqlite.prepare("INSERT INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES ('pol_test_no_editor','deny','deny',?,?, 'null', 1, 1, 1, 'test')")
    .run(JSON.stringify([{ type: 'role', id: 'god' }]), JSON.stringify(['feature:flow-editor']));
  const realNow = Date.now; Date.now = () => realNow() + 60_000;
  try {
    calls.length = 0;
    assert.equal((await post('god', ok)).status, 403, 'God without the flag 403');
    assert.equal(calls.length, 0);
  } finally { Date.now = realNow; }
  console.log('flowEditorSave: all checks passed');
} finally { globalThis.fetch = realFetch; }
