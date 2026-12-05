// God login + /me on the Worker: the password session answers without D1, login returns role + actions,
// setup flags are set only after success (never a shared in-flight Promise), and an uncaught error is logged safely.
// Test-only password; nothing real is read or printed.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const PASSWORD = 'test-only-god-password';
const KV = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };

/** Recording D1 stand-in. present: the god tables already exist. failRun: throw on the Nth run() (1-based). */
function makeDb({ present = true, failRun = 0, delay = 0, boom = '' } = {}) {
  const ops = [];
  let runs = 0;
  const wait = () => (delay ? new Promise((r) => setTimeout(r, delay)) : Promise.resolve());
  const db = {
    ops,
    prepare(sql) {
      const s = sql.replace(/\s+/g, ' ').trim();
      return {
        bind() { return this; },
        async first() {
          ops.push(s); await wait();
          if (boom && s.startsWith('SELECT value FROM god_meta')) throw new Error(boom);
          if (s.startsWith('SELECT playerId, role FROM players WHERE token_hash=?')) return null;
          if (s.startsWith('SELECT value FROM god_meta') || s.startsWith('SELECT fails, locked_until FROM god_login')) return null;
          throw new Error('unexpected first: ' + s);
        },
        async all() {
          ops.push(s); await wait();
          if (s.includes('sqlite_master')) return { results: present ? ['god_login', 'god_meta', 'god_role_audit'].map((name) => ({ name })) : [] };
          if (s.startsWith('SELECT playerId, role FROM players WHERE playerId LIKE ?')) return { results: [] };
          if (s.startsWith('SELECT id, name, role, scopes_json FROM service_accounts')) return { results: [] };
          if (s.startsWith('SELECT key, value FROM god_meta')) return { results: [] };
          throw new Error('unexpected all: ' + s);
        },
        async run() {
          ops.push(s); await wait();
          if (++runs === failRun) throw new Error('D1_ERROR: boom');
          return { meta: { changes: 0 } };
        },
      };
    },
    async batch() { return []; },
  };
  return db;
}
const envOf = (DB) => ({ APP_BASE: '/never', ASSETS_KV: KV, DB, GOD_ADMIN_PASSWORD: PASSWORD });
const call = (env, path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const login = (env) => call(env, '/god/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }) });
const ddl = (db) => db.ops.filter((s) => s.startsWith('CREATE'));

// 1. Login returns role + actions with the cookie, so the client can show the float at once.
{
  const res = await login(envOf(makeDb()));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.role, 'super_god');
  assert.equal(body.via, 'password');
  assert.ok(body.actions.includes('god_pet:use'), 'login carries god_pet:use');
  assert.ok(res.headers.get('set-cookie')?.startsWith('nes_god='), 'cookie still set');
  assert.equal(JSON.stringify(body).includes(PASSWORD), false);
}

// 2. Password cookie alone: /me never touches D1 (a broken or cold database cannot fail it) and still has every action.
{
  const cookie = (await login(envOf(makeDb()))).headers.get('set-cookie').split(';')[0];
  const dead = makeDb();
  dead.prepare = () => { throw new Error('D1 must not be used'); };
  const res = await call(envOf(dead), '/god/me', { headers: { cookie } });
  assert.equal(res.status, 200);
  const me = await res.json();
  assert.deepEqual([me.role, me.via, me.playerId, me.bootstrapEligible], ['super_god', 'password', null, false]);
  assert.ok(me.actions.includes('god_pet:use') && me.actions.includes('rbac:manage'));
  // A stale bearer next to the cookie still ends on the cookie.
  const stale = await call(envOf(makeDb()), '/god/me', { headers: { cookie, authorization: 'Bearer not-a-real-token' } });
  assert.equal(stale.status, 200);
  assert.equal((await stale.json()).via, 'password');
}

// 3. Healthy database: one read replaces the four CREATEs. Missing tables: they are created.
{
  const healthy = makeDb({ present: true });
  assert.equal((await login(envOf(healthy))).status, 200);
  assert.equal(ddl(healthy).length, 0, 'no DDL when the tables exist');
  const bare = makeDb({ present: false });
  assert.equal((await login(envOf(bare))).status, 200);
  assert.equal(ddl(bare).length, 4, 'DDL runs when a table is missing');
}

// 4. The ready flag is set only after success: later requests skip setup, a failed setup retries, and nothing in-flight is shared.
{
  const env = envOf(makeDb({ present: true }));
  await login(env);
  const first = env.DB.ops.length;
  await login(env);
  const perLoginAfterWarm = env.DB.ops.length - first;
  assert.ok(perLoginAfterWarm < first, 'warm login does less D1 work than the cold one');
  assert.equal(env.DB.ops.filter((s) => s.includes('sqlite_master')).length, 1, 'tables probed once per isolate');

  const flaky = makeDb({ present: false, failRun: 1 });
  const e2 = envOf(flaky);
  const err = console.error; console.error = () => {};
  try { assert.equal((await login(e2)).status, 500, 'setup failure is a 500'); } finally { console.error = err; }
  assert.equal((await login(e2)).status, 200, 'next request heals instead of replaying a failed promise');

  const slow = makeDb({ present: false, delay: 5 });
  const e3 = envOf(slow);
  const both = await Promise.all([login(e3), login(e3)]);
  assert.deepEqual(both.map((r) => r.status), [200, 200]);
  assert.equal(ddl(slow).length, 8, 'two cold requests each run their own idempotent setup');
}

// 5. An uncaught error is logged with name + message only; opaque tokens are masked; the reply stays generic.
{
  const token = 'a'.repeat(48);
  const lines = [];
  const err = console.error; console.error = (...a) => lines.push(a.join(' '));
  let res;
  try { res = await login(envOf(makeDb({ boom: `D1_ERROR: nope ${token}` }))); } finally { console.error = err; }
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { ok: false, error: 'internal' });
  const line = lines.find((l) => l.startsWith('worker-error'));
  assert.ok(line, 'error was logged');
  assert.match(line, /^worker-error POST \/api\/god\/login Error: D1_ERROR: nope \[masked\]$/);
  assert.equal(line.includes(token) || line.includes(PASSWORD), false);
}

console.log('god /me + login HTTP: cookie /me without D1, login role+actions, flags not promises, safe error log');
