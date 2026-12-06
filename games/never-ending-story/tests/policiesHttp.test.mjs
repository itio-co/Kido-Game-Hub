// PBAC over HTTP: seed matrix, deny-wins, super-god bypass, policy CRUD, audit, no secrets. Run by `npm test`.
// Uses test-only passwords and tokens; nothing real is read or printed.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';
import { makePolicyState, withPolicySql } from './fixtures/policyDb.mjs';

const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

const PASSWORD = 'test-only-god-password';

function makeDb() {
  const players = new Map();
  const audit = [];
  const meta = new Map();
  const policy = makePolicyState();
  function rawStmt(sql) {
    const s = sql.replace(/\s+/g, ' ').trim();
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() {
        if (s.startsWith('SELECT playerId, role FROM players WHERE token_hash=?')) {
          for (const [id, p] of players) if (p.token_hash === args[0]) return { playerId: id, role: p.role ?? 'player' };
          return null;
        }
        
        if (s.startsWith('SELECT role FROM players WHERE playerId=?')) {
          const p = players.get(args[0]);
          return p ? { role: p.role ?? 'player' } : null;
        }

        if (s.startsWith('SELECT token_hash FROM players WHERE playerId=?')) return players.get(args[0]) ? { token_hash: players.get(args[0]).token_hash } : null;
        if (s.startsWith("SELECT 1 AS n FROM players WHERE role='super_god'")) {
          for (const p of players.values()) if ((p.role ?? 'player') === 'super_god') return { n: 1 };
          return null;
        }
        if (s.includes("FROM players WHERE role='super_god'") && /count\(\*\)/.test(s)) {
          let n = 0;
          for (const p of players.values()) if ((p.role ?? 'player') === 'super_god') n += 1;
          return { n };
        }
        if (s.startsWith('SELECT role, (token_hash IS NOT NULL) AS registered FROM players WHERE playerId=?')) {
          const p = players.get(args[0]);
          return p ? { role: p.role ?? 'player', registered: p.token_hash ? 1 : 0 } : null;
        }
        if (s.startsWith('SELECT value FROM god_meta WHERE key=?')) {
          const v = meta.get(args[0]);
          return v == null ? null : { value: v };
        }
        if (s.startsWith('SELECT fails, locked_until FROM god_login')) return null;
        if (s.startsWith('SELECT count(*) n FROM god_wishes')) throw new Error('D1_ERROR: no such table: god_wishes');
        throw new Error('unexpected first: ' + s);
      },
      async all() {
        if (s.startsWith('SELECT playerId, role FROM players WHERE playerId LIKE ?')) return { results: [] };
        throw new Error('unexpected all: ' + s);
      },
      async run() {
        if (s.startsWith('CREATE TABLE IF NOT EXISTS god_login') || s.startsWith('DELETE FROM god_login')) return { meta: { changes: 0 } };
        // Open Beta invites (module invite): tables are created on first use; this fake has no use for them.
        if (/^CREATE (TABLE|INDEX) IF NOT EXISTS/.test(s) || /^ALTER TABLE players ADD COLUMN referred_/.test(s)) return { meta: { changes: 0 } };
        if (s.startsWith('CREATE TABLE IF NOT EXISTS god_meta') || s.startsWith('CREATE TABLE IF NOT EXISTS god_role_audit') || s.startsWith('CREATE INDEX IF NOT EXISTS god_role_audit_at')) return { meta: { changes: 0 } };
        if (s.startsWith('INSERT INTO god_meta')) { meta.set(args[0], args[1]); return { meta: { changes: 1 } }; }
        if (s.startsWith('INSERT INTO god_role_audit')) return { meta: { changes: 1 } };
        if (s.startsWith('INSERT INTO players')) {
          const [id, nickname, token_hash] = args;
          const cur = players.get(id);
          if (!cur) players.set(id, { nickname, token_hash, role: 'player' });
          else if (cur.token_hash == null) cur.token_hash = token_hash;
          return { meta: { changes: 1 } };
        }
        if (s.startsWith('UPDATE players SET role=?')) {
          const [role, at, by, id, was] = args;
          const p = players.get(id);
          if (!p || (p.role ?? 'player') !== was) return { meta: { changes: 0 } };
          Object.assign(p, { role, role_updated_at: at, role_updated_by: by });
          return { meta: { changes: 1 } };
        }

        if (s.startsWith("UPDATE players SET role='beta_player'")) {
          // One-shot heal (all registered players) or grantBetaPlayer (one id).
          const now = args[0];
          if (s.includes('WHERE playerId=?')) {
            const id = args[2];
            const p = players.get(id);
            if (!p || (p.role ?? 'player') !== 'player') return { meta: { changes: 0 } };
            Object.assign(p, { role: 'beta_player', role_updated_at: now, role_updated_by: args[1] });
            return { meta: { changes: 1 } };
          }
          let n = 0;
          for (const p of players.values()) {
            if ((p.role ?? 'player') === 'player' && p.token_hash) {
              Object.assign(p, { role: 'beta_player', role_updated_at: now, role_updated_by: 'heal:beta_player' });
              n += 1;
            }
          }
          return { meta: { changes: n } };
        }

        throw new Error('unexpected run: ' + s);
      },
    };
  }
  return { players, meta, policy, db: { prepare: withPolicySql(policy, rawStmt), async batch() { return []; } } };
}

const kv = new Map();
const KV = {
  async getWithMetadata() { return { value: null, metadata: null }; },
  async get(key, type) { const raw = kv.get(key); return raw == null ? null : type === 'json' ? JSON.parse(raw) : raw; },
  async put(key, value) { kv.set(key, value); },
  async delete(key) { kv.delete(key); },
};
const call = (env, path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const JSON_H = { 'content-type': 'application/json' };

async function adminCookie(env) {
  const res = await call(env, '/god/login', { method: 'POST', headers: JSON_H, body: JSON.stringify({ password: PASSWORD }) });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}
async function register(env, id) {
  const res = await call(env, '/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: id, nickname: id.slice(0, 6) }) });
  assert.equal(res.status, 200);
  return (await res.json()).token;
}
const bearer = (token) => ({ authorization: `Bearer ${token}` });

function assertNoSecrets(value) {
  const text = JSON.stringify(value);
  assert.equal(/nessa_[A-Za-z0-9]|token_hash|"token":\s*"/i.test(text), false, 'no token fields');
}

{
  const { db, players } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  const G = 'pol-test-god-00000001';
  const tokG = await register(env, G);
  const admin = { cookie: await adminCookie(env) };
  assert.equal((await call(env, `/god/players/${G}/role`, { method: 'POST', headers: { ...JSON_H, ...admin }, body: JSON.stringify({ role: 'god' }) })).status, 200);
  assert.equal(players.get(G).role, 'god');

  assert.equal((await call(env, '/god/policies')).status, 401, 'anonymous policies');
  assert.equal((await call(env, '/god/me')).status, 401, 'anonymous me');

  const godHeaders = bearer(tokG);
  const gMe = await (await call(env, '/god/me', { headers: godHeaders })).json();
  assert.equal(gMe.role, 'god');
  assert.ok(gMe.actions.includes('god_pet:use'), 'seed GOD Pet');
  assert.ok(gMe.actions.includes('admin:access') && gMe.actions.includes('users:read') && gMe.actions.includes('wishes:mark_read'), '0.8.2 god matrix');
  assert.equal(gMe.actions.includes('users:set_role'), false);
  assert.equal(gMe.actions.includes('audit:read'), false);
  assert.equal(gMe.actions.includes('accounts:manage'), false);
  assert.equal(gMe.actions.includes('wishes:set_progress'), false);
  assert.equal(gMe.actions.includes('wishes:set_released'), false);
  assert.equal(gMe.actions.includes('rbac:manage'), false);
  assertNoSecrets(gMe);

  assert.equal((await call(env, '/god/policies', { headers: godHeaders })).status, 403, 'god cannot list policies');
  assert.equal((await call(env, `/god/players/${G}/role`, { method: 'POST', headers: { ...JSON_H, ...godHeaders }, body: JSON.stringify({ role: 'player' }) })).status, 403, 'god cannot set_role');

  const sMe = await (await call(env, '/god/me', { headers: admin })).json();
  assert.equal(sMe.role, 'super_god');
  assert.ok(sMe.actions.includes('rbac:manage') && sMe.actions.includes('god_pet:use'), 'super has all');

  const listed = await call(env, '/god/policies', { headers: admin });
  assert.equal(listed.status, 200);
  const body = await listed.json();
  assert.equal(body.ok, true);
  const ids = body.policies.map((p) => p.id).sort();
  // nes-pbac: + one allow policy per game/event/feature group (nine); infra has none (a_god only, hard rule).
  const groupIds = ['game', 'event', 'feature'].flatMap((d) => ['read', 'write', 'admin'].map((l) => `pol_seed_group_${d}_${l}`));
  assert.deepEqual(ids, ['pol_seed_god_admin', 'pol_seed_god_gdp', 'pol_seed_god_invites', 'pol_seed_god_pet', ...groupIds, 'pol_seed_never_gdp', 'pol_seed_wish_grant'].sort());
  assert.equal(body.matrix.god['gdp:read'], 'allow');
  assert.equal(body.matrix.wish_grant['wishes:read_accepted'], 'allow');
  assert.equal(body.matrix.wish_grant['wishes:read'], 'none');
  assert.equal(body.matrix.never_gdp['gdp:write'], 'allow');
  assert.equal(body.matrix.never_gdp['wishes:set_progress'], 'none');
  assert.ok(body.catalog.includes('wishes:read_accepted'));
  assert.equal(body.matrix.god['gdp:comment'], 'allow');
  assert.equal(body.matrix.god['gdp:write'], 'none');
  assert.ok(body.catalog.includes('god_pet:use'));
  assert.equal(body.matrix.super_god['rbac:manage'], 'allow');
  assert.equal(body.matrix.god['god_pet:use'], 'allow');
  assert.equal(body.matrix.god['users:set_role'], 'none');
  assert.equal(body.matrix.player['admin:access'], 'none');
  assertNoSecrets(body);

  const created = await call(env, '/god/policies', {
    method: 'POST',
    headers: { ...JSON_H, ...admin },
    body: JSON.stringify({
      name: 'Deny GOD Pet for god',
      effect: 'deny',
      subjects: [{ type: 'role', id: 'god' }],
      actions: ['god_pet:use'],
    }),
  });
  assert.equal(created.status, 201);
  const made = await created.json();
  assert.equal(made.policy.effect, 'deny');
  assertNoSecrets(made);

  const gMe2 = await (await call(env, '/god/me', { headers: godHeaders })).json();
  assert.equal(gMe2.actions.includes('god_pet:use'), false, 'deny wins for god');
  const sMe2 = await (await call(env, '/god/me', { headers: admin })).json();
  assert.ok(sMe2.actions.includes('god_pet:use'), 'super still has pet');

  const patched = await call(env, `/god/policies/${made.policy.id}`, {
    method: 'PUT',
    headers: { ...JSON_H, ...admin },
    body: JSON.stringify({
      name: 'Deny GOD Pet for god (off hours)',
      effect: 'deny',
      subjects: [{ type: 'role', id: 'god' }],
      actions: ['god_pet:use'],
      conditions: { all: [{ attr: 'time.hour', op: 'gte', value: 0 }] },
    }),
  });
  assert.equal(patched.status, 200);

  const audit = await (await call(env, '/god/policies/audit', { headers: admin })).json();
  assert.ok(audit.audit.some((row) => row.action === 'update' && row.policy_id === made.policy.id), 'audit row on update');
  assert.ok(audit.audit.some((row) => row.action === 'seed'), 'seed audited');
  assertNoSecrets(audit);

  const sneak = await call(env, '/god/policies', {
    method: 'POST',
    headers: { ...JSON_H, ...admin },
    body: JSON.stringify({ name: 'grant manage', effect: 'allow', subjects: [{ type: 'role', id: 'god' }], actions: ['rbac:manage'] }),
  });
  assert.equal(sneak.status, 400);

  const disabled = await call(env, `/god/policies/${made.policy.id}/disable`, { method: 'POST', headers: { ...JSON_H, ...admin }, body: '{}' });
  assert.equal(disabled.status, 200);
  const gMe3 = await (await call(env, '/god/me', { headers: godHeaders })).json();
  assert.ok(gMe3.actions.includes('god_pet:use'), 'pet restored when deny disabled');

  const deleted = await call(env, `/god/policies/${made.policy.id}`, { method: 'DELETE', headers: admin });
  assert.equal(deleted.status, 200);
}

console.log('policies HTTP: seed, deny-wins, super-god bypass, CRUD, audit, no secrets passed');
