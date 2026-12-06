// Player logout: revoke only the caller's session, keep the LINE link, restore on re-login.
// Tokens are never printed. Local preview / in-memory DB only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const kido = await load('worker/kidoAuth.ts');
const { default: worker } = await load('worker/index.ts');

function d1(db) {
  const norm = (a) => a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
  const prepare = (sql) => {
    let args = [];
    const s = {
      bind(...a) { args = norm(a); return s; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
    return s;
  };
  return {
    prepare,
    async batch(list) {
      db.exec('BEGIN');
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
const DB = d1(sqlite);

const B64 = (buf) => Buffer.from(buf).toString('base64url');
async function keyPair(kid) {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  return { kid, privateKey: kp.privateKey, jwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, kid, use: 'sig', alg: 'ES256' } };
}
const K1 = await keyPair('k1');
const cfg = kido.authConfig({});
const nowSec = () => Math.floor(Date.now() / 1000);
async function jwt(claims, key = K1, header = {}) {
  const h = B64(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: key.kid, ...header }));
  const p = B64(JSON.stringify({ iss: cfg.issuer, aud: 'nes', exp: nowSec() + 600, iat: nowSec(), ...claims }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${B64(sig)}`;
}
const codes = new Map();
const accessToLine = new Map();
kido.resetJwksCache();
globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  const headers = new Headers(init.headers);
  const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  if (url === `${cfg.publicUrl}/.well-known/jwks.json`) return reply(200, { keys: [K1.jwk] });
  if (url === `${cfg.publicUrl}/clients/nes/line-channel`) return reply(200, { client_id: 'nes', channel_id: '2012855099' });
  if (url === `${cfg.publicUrl}/auth/line`) {
    const b = JSON.parse(init.body);
    const who = codes.get(b.code);
    if (!who) return reply(401, { error: 'invalid_grant' });
    const access = await jwt({ sub: who.sub });
    accessToLine.set(access, who.line);
    return reply(200, { access_token: access, refresh_token: 'not-used', token_type: 'Bearer' });
  }
  if (url === `${cfg.publicUrl}/graphql`) {
    const tok = /^Bearer (.+)$/.exec(headers.get('authorization') ?? '')?.[1];
    const line = accessToLine.get(tok);
    return reply(200, { data: { myAuthAccount: { linkedProviders: line ? [{ provider: 'LINE', subject: line }] : [] } } });
  }
  return reply(404, { error: 'unexpected' });
};

function noSecrets(data, label) {
  const text = JSON.stringify(data);
  assert.equal(/eyJ|"token"\s*:/.test(text), false, `${label}: must not return a token`);
}

const ENV = { INVITE_MODE: 'public', DB, ASSETS_KV: { get: async () => null, put: async () => {}, delete: async () => {} }, GOD_ADMIN_PASSWORD: 'test-only-password' };
const ORIGIN = 'https://games.itio.space';
async function call(method, path, { token, body } = {}) {
  const headers = { origin: ORIGIN };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request(`${ORIGIN}/never/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }), ENV);
  return { status: res.status, data: await res.json(), headers: res.headers };
}
async function register(id) {
  const r = await call('POST', '/players/register', { body: { playerId: id, nickname: id.slice(0, 6) } });
  assert.equal(r.status, 200);
  return r.data.token;
}
const progressState = (ev, items) => ({ 'nesg.player.v1': { version: 1, player: { onboardingComplete: true }, knowledge: { evidence: ev, exploreHints: 1 }, flow: { storage: items, tripLoot: [] } } });
const putState = async (token, data) => assert.equal((await call('PUT', '/players/me/state', { token, body: { rev: 0, data } })).status, 200);
const session = (code, token) => call('POST', '/auth/line/session', { token, body: { code } });

let pass = 0;
const test = async (name, fn) => { await fn(); pass++; console.log('ok -', name); };

await test('POST /players/me/logout without a token is 401', async () => {
  const r = await call('POST', '/players/me/logout');
  assert.equal(r.status, 401);
});

const A = 'player-llll-0001', C = 'player-llll-0003', D = 'player-llll-0004', X = 'player-xxxx-0009';
const tA = await register(A);
const tC = await register(C);
const tX = await register(X);
await putState(tA, progressState(['e-logout'], ['fan-sticker']));
codes.set('code-logout', { sub: 'kido-logout', line: 'U-line-logout-aaaa' });

await test('first LINE sign-in binds the current player', async () => {
  const r = await session('code-logout', tA);
  assert.deepEqual([r.status, r.data.status, r.data.playerId], [200, 'bound', A]);
});
let tAdopted;
await test('a second empty device is adopted and stays signed in after the first logs out', async () => {
  const r = await session('code-logout', tC);
  assert.equal(r.data.status, 'adopted');
  assert.equal(r.data.playerId, A);
  tAdopted = r.data.token;
  assert.ok(tAdopted && tAdopted !== tA);
});

await test('logout revokes only the caller and does not return a token', async () => {
  const r = await call('POST', '/players/me/logout', { token: tA });
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  noSecrets(r.data, 'logout');
  assert.equal((await call('GET', '/players/me', { token: tA })).status, 401, 'primary session revoked');
  const other = await call('GET', '/players/me', { token: tAdopted });
  assert.equal(other.status, 200);
  assert.equal(other.data.playerId, A, 'other device still signed in');
  assert.equal((await call('GET', '/players/me', { token: tX })).status, 200, 'another player untouched');
  const line = await call('GET', '/players/me/line', { token: tAdopted });
  assert.equal(line.data.linked, true, 'LINE link stays');
  const st = await call('GET', '/players/me/state', { token: tAdopted });
  assert.deepEqual(st.data.data['nesg.player.v1'].knowledge.evidence, ['e-logout']);
});

await test('GET /players/me/logout is not allowed', async () => {
  const r = await call('GET', '/players/me/logout', { token: tAdopted });
  assert.notEqual(r.status, 200);
});

await test('logout of the remaining device, then LINE re-login restores the same account and progress', async () => {
  assert.equal((await call('POST', '/players/me/logout', { token: tAdopted })).status, 200);
  assert.equal((await call('GET', '/players/me', { token: tAdopted })).status, 401);
  assert.equal((await call('POST', '/players/register', { body: { playerId: A } })).status, 409, 'id cannot be reclaimed');
  const tD = await register(D);
  const r = await session('code-logout', tD);
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'adopted');
  assert.equal(r.data.playerId, A);
  assert.ok(r.data.token);
  const me = await call('GET', '/players/me', { token: r.data.token });
  assert.equal(me.data.playerId, A);
  const st = await call('GET', '/players/me/state', { token: r.data.token });
  assert.deepEqual(st.data.data['nesg.player.v1'].knowledge.evidence, ['e-logout']);
  assert.deepEqual(st.data.data['nesg.player.v1'].flow.storage, ['fan-sticker']);
  const line = await call('GET', '/players/me/line', { token: r.data.token });
  assert.equal(line.data.linked, true);
});

console.log(`logout: ${pass} passed`);
