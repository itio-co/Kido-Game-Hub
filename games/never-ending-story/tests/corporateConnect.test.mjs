// FEATURE-0005: Corporate Connect (seed_rev 5) — unit + HTTP integration tests over node:sqlite D1 shims.
// Covers: Option B TenantScopedDb isolation, append-only tenant_audit triggers, AES-256-GCM DEK envelope & AAD tamper rejection,
// per-tenant HMAC-SHA-256 blind-index, DEK rotation, crypto-shredding on offboard, 6-digit OTP lifecycle (uniform response,
// query-string PII rejection, 10m TTL, 5-attempt cap, single-use, 180d re-verify, multi-org & per-org nickname, PDPA export/unlink),
// repeatable optional DNS TXT (_nes-verify.<domain>) admin takeover with audit + email notice to previous admin,
// org-scoped shares/rooms/boards/runs returning 404 to non-members & excluded from public leaderboard,
// HSTS header on Worker responses, and graceful 503 when CORP_DB or KEK is absent.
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

const cryptoMod = await load('src/modules/corporate-connect/crypto.ts');
const adaptersMod = await load('src/modules/corporate-connect/adapters.ts');
const tenantDbMod = await load('src/modules/corporate-connect/tenantDb.ts');
const corpServer = await load('src/modules/corporate-connect/server.ts');
const shareServer = await load('src/modules/share/server.ts');
const workerMod = await load('worker/index.ts');
const protoMod = await load('src/modules/challenge/proto.ts');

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
      db.exec('SAVEPOINT b');
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('RELEASE b'); return out; }
      catch (e) { db.exec('ROLLBACK TO b'); db.exec('RELEASE b'); throw e; }
    },
  };
}

function makeMainDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE players (
      playerId TEXT PRIMARY KEY,
      nickname TEXT NOT NULL DEFAULT '',
      token_hash TEXT,
      role TEXT NOT NULL DEFAULT 'player',
      share_hide_name INTEGER NOT NULL DEFAULT 0,
      referred_by_share_code TEXT,
      created_at INTEGER NOT NULL DEFAULT 0,
      last_seen INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE player_tokens (token_hash TEXT PRIMARY KEY, playerId TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE runs (
      sessionId TEXT PRIMARY KEY,
      playerId TEXT NOT NULL,
      nickname TEXT NOT NULL DEFAULT '',
      game TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      seed INTEGER NOT NULL,
      score INTEGER NOT NULL,
      timeMs INTEGER NOT NULL,
      version TEXT NOT NULL DEFAULT '0.12.3',
      ruleset TEXT NOT NULL DEFAULT 'cross-v1',
      ts INTEGER NOT NULL DEFAULT 0,
      challenger_session TEXT,
      integrity_ok INTEGER NOT NULL DEFAULT 1,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE run_tags (sessionId TEXT NOT NULL, tag TEXT NOT NULL);
    CREATE TABLE shares (
      code TEXT PRIMARY KEY,
      player_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      parent_share_code TEXT,
      root_share_code TEXT NOT NULL,
      depth INTEGER NOT NULL DEFAULT 0,
      module TEXT NOT NULL,
      module_version TEXT NOT NULL,
      setting_json TEXT NOT NULL,
      stats_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      room_code TEXT
    );
    CREATE TABLE share_nonces (nonce TEXT PRIMARY KEY, code TEXT NOT NULL, exp INTEGER NOT NULL);
    CREATE TABLE share_visits (share_code TEXT NOT NULL, player_id TEXT, ip_hash TEXT, user_agent TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE share_conversions (share_code TEXT NOT NULL, player_id TEXT, kind TEXT NOT NULL, session_id TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE god_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  db.exec(readFileSync('worker/migrations/033_corporate_scope.sql', 'utf8'));
  return db;
}

function makeCorpDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('worker/migrations-corporate/001_corporate_connect.sql', 'utf8'));
  return db;
}

async function seedPlayer(mainDb, playerId, nickname, token) {
  const h = await cryptoMod.sha256Hex(token);
  mainDb.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen) VALUES (?,?,?,?,?)')
    .run(playerId, nickname, h, 1000, 1000);
}

function req(path, method = 'GET', bodyObj = null, token = null) {
  const headers = {};
  if (bodyObj !== null) headers['content-type'] = 'application/json';
  if (token) headers['authorization'] = `Bearer ${token}`;
  return new Request(`https://games.itio.space/never${path}`, {
    method,
    headers,
    ...(bodyObj !== null ? { body: JSON.stringify(bodyObj) } : {}),
  });
}

// 1. Crypto-agile AES-256-GCM DEK envelope + AAD tamper rejection + blind index
{
  const adapter = cryptoMod.webCryptoAdapter;
  const kek = await cryptoMod.deriveKekBytes('test-master-kek-secret-256-bit');
  const dekA = adapter.generateSymmetricKeyBytes();
  const idxA = adapter.generateSymmetricKeyBytes();
  const idxB = adapter.generateSymmetricKeyBytes();

  const wrapped = await adapter.wrapKey(kek, dekA, 1, cryptoMod.fieldAad('tenant-a', 'key-1', 'dek'));
  assert.equal(wrapped.v, 1);
  assert.equal(wrapped.alg, 'A256GCM');
  assert.equal(wrapped.kv, 1);

  const unwrapped = await adapter.unwrapKey(kek, wrapped, cryptoMod.fieldAad('tenant-a', 'key-1', 'dek'));
  assert.deepEqual(unwrapped, dekA);

  // Wrong AAD (cross-tenant swap) must fail
  await assert.rejects(() => adapter.unwrapKey(kek, wrapped, cryptoMod.fieldAad('tenant-b', 'key-1', 'dek')));

  const envField = await adapter.encryptField(dekA, 'alice@acme.co.th', 1, cryptoMod.fieldAad('tenant-a', 'mem-1', 'email'));
  const plain = await adapter.decryptField(dekA, envField, cryptoMod.fieldAad('tenant-a', 'mem-1', 'email'));
  assert.equal(plain, 'alice@acme.co.th');
  await assert.rejects(() => adapter.decryptField(dekA, envField, cryptoMod.fieldAad('tenant-a', 'mem-2', 'email')));

  // Blind index is deterministic per tenant and distinct across tenants
  const b1 = await adapter.blindIndex(idxA, 'alice@acme.co.th');
  const b2 = await adapter.blindIndex(idxA, 'alice@acme.co.th');
  const b3 = await adapter.blindIndex(idxB, 'alice@acme.co.th');
  assert.equal(b1, b2);
  assert.notEqual(b1, b3);
  assert.equal(cryptoMod.maskEmail('alice@acme.co.th'), 'a***@acme.co.th');
  console.log('✓ 1. AES-256-GCM envelope, AAD tamper rejection & per-tenant HMAC blind-index');
}

// 2. Full OTP lifecycle, multi-org, 180d re-verify, PDPA export/unlink, DEK rotation, DNS TXT admin takeover (repeatable)
{
  const mainSqlite = makeMainDb();
  const corpSqlite = makeCorpDb();
  const mainDb = d1(mainSqlite);
  const corpDb = d1(corpSqlite);
  const emailTransport = new adaptersMod.InMemoryEmailTransport();
  const dnsMap = new Map();
  const dnsResolver = { async resolveTxt(host) { return dnsMap.get(host.toLowerCase()) ?? []; } };

  let fakeNow = Date.now();
  const env = {
    DB: mainDb,
    CORP_DB: corpDb,
    NES_CORP_KEK_V1: 'super-secret-kek-for-unit-tests-2026',
    emailTransport,
    dnsResolver,
    now: () => fakeNow,
  };

  const tokAlice = 'tok_alice_1234567890abcdef';
  const tokBob = 'tok_bob_1234567890abcdef12';
  const tokOutsider = 'tok_out_1234567890abcdef12';
  await seedPlayer(mainSqlite, 'player-alice', 'AliceNES', tokAlice);
  await seedPlayer(mainSqlite, 'player-bob', 'BobNES', tokBob);
  await seedPlayer(mainSqlite, 'player-out', 'OutsiderNES', tokOutsider);

  // Reject PII in query string
  const qRes = await corpServer.corporateConnectApi(
    new Request('https://games.itio.space/never/api/org/tenants/otp/start?email=a@b.co', {
      method: 'POST',
      headers: { authorization: `Bearer ${tokAlice}`, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.co' }),
    }),
    env,
    '/org/tenants/otp/start',
  );
  assert.equal(qRes.status, 400);

  // Alice starts OTP for acme.co.th (new tenant)
  const s1 = await corpServer.corporateConnectApi(req('/api/org/tenants/otp/start', 'POST', { email: 'Alice@ACME.co.th' }, tokAlice), env, '/org/tenants/otp/start');
  assert.equal(s1.status, 200);
  assert.equal(s1.headers.get('cache-control'), 'no-store');
  const s1Body = await s1.json();
  assert.equal(s1Body.ok, true);
  assert.equal(emailTransport.sent.length, 1);
  const otp1 = /\b(\d{6})\b/.exec(emailTransport.sent[0].text)[1];

  // Missing consent rejected
  const noConsent = await corpServer.corporateConnectApi(
    req('/api/org/tenants/otp/verify', 'POST', { email: 'alice@acme.co.th', otp: otp1, consent: false }, tokAlice),
    env,
    '/org/tenants/otp/verify',
  );
  assert.equal(noConsent.status, 400);

  // Wrong OTP increments attempts; 5 wrong attempts locks OTP
  for (let i = 0; i < 5; i++) {
    const wrong = await corpServer.corporateConnectApi(
      req('/api/org/tenants/otp/verify', 'POST', { email: 'alice@acme.co.th', otp: '000000', consent: true }, tokAlice),
      env,
      '/org/tenants/otp/verify',
    );
    assert.equal(wrong.status, 400);
  }
  const locked = await corpServer.corporateConnectApi(
    req('/api/org/tenants/otp/verify', 'POST', { email: 'alice@acme.co.th', otp: otp1, consent: true }, tokAlice),
    env,
    '/org/tenants/otp/verify',
  );
  assert.equal(locked.status, 429);

  // Issue fresh OTP and test 10m TTL expiry
  await corpServer.corporateConnectApi(req('/api/org/tenants/otp/start', 'POST', { email: 'alice@acme.co.th' }, tokAlice), env, '/org/tenants/otp/start');
  const otpExp = /\b(\d{6})\b/.exec(emailTransport.sent.at(-1).text)[1];
  fakeNow += 11 * 60 * 1000;
  const expRes = await corpServer.corporateConnectApi(
    req('/api/org/tenants/otp/verify', 'POST', { email: 'alice@acme.co.th', otp: otpExp, consent: true }, tokAlice),
    env,
    '/org/tenants/otp/verify',
  );
  assert.equal(expRes.status, 400);
  assert.equal((await expRes.json()).error, 'otp_expired');

  // Fresh OTP succeeds and creates active acme.co.th tenant immediately (otp_verified, full access)
  await corpServer.corporateConnectApi(req('/api/org/tenants/otp/start', 'POST', { email: 'alice@acme.co.th' }, tokAlice), env, '/org/tenants/otp/start');
  const otpGood = /\b(\d{6})\b/.exec(emailTransport.sent.at(-1).text)[1];
  const v1 = await corpServer.corporateConnectApi(
    req('/api/org/tenants/otp/verify', 'POST', { email: 'alice@acme.co.th', otp: otpGood, consent: true, orgNickname: 'Alice@Acme' }, tokAlice),
    env,
    '/org/tenants/otp/verify',
  );
  assert.equal(v1.status, 200);
  const v1Data = await v1.json();
  assert.equal(v1Data.createdTenant, true);
  assert.equal(v1Data.membership.role, 'org_admin');
  assert.equal(v1Data.membership.domainStatus, 'otp_verified');
  assert.equal(v1Data.membership.isPrimaryAdmin, true);
  const acmeId = v1Data.membership.tenantId;
  const aliceAcmeMemberId = v1Data.membership.memberId;

  // Replay of same OTP fails (single-use)
  const replay = await corpServer.corporateConnectApi(
    req('/api/org/tenants/otp/verify', 'POST', { email: 'alice@acme.co.th', otp: otpGood, consent: true }, tokAlice),
    env,
    '/org/tenants/otp/verify',
  );
  assert.equal(replay.status, 400);

  // Alice ALSO binds to a SECOND org (beta.co.th) — multi-org from v1 with distinct member_id & org_nickname
  await corpServer.corporateConnectApi(req('/api/org/tenants/otp/start', 'POST', { email: 'alice@beta.co.th' }, tokAlice), env, '/org/tenants/otp/start');
  const otpBeta = /\b(\d{6})\b/.exec(emailTransport.sent.at(-1).text)[1];
  const vBeta = await corpServer.corporateConnectApi(
    req('/api/org/tenants/otp/verify', 'POST', { email: 'alice@beta.co.th', otp: otpBeta, consent: true, orgNickname: 'Alice@Beta' }, tokAlice),
    env,
    '/org/tenants/otp/verify',
  );
  const vBetaData = await vBeta.json();
  const betaId = vBetaData.membership.tenantId;
  assert.notEqual(acmeId, betaId);
  assert.notEqual(aliceAcmeMemberId, vBetaData.membership.memberId);

  // TenantScopedDb isolation check: scoped(acmeId) cannot read betaId's member
  const scopedAcme = new tenantDbMod.TenantScopedDb(corpDb, acmeId);
  assert.equal(await scopedAcme.getMemberById(vBetaData.membership.memberId), null);

  // Append-only trigger on tenant_audit forbids UPDATE and DELETE
  assert.throws(() => corpSqlite.prepare("UPDATE tenant_audit SET action = 'tampered'").run());
  assert.throws(() => corpSqlite.prepare("DELETE FROM tenant_audit").run());

  // Bob joins acme.co.th as org_member
  await corpServer.corporateConnectApi(req('/api/org/bind/start', 'POST', { email: 'bob@acme.co.th' }, tokBob), env, '/org/bind/start');
  const otpBob = /\b(\d{6})\b/.exec(emailTransport.sent.at(-1).text)[1];
  const vBob = await corpServer.corporateConnectApi(
    req('/api/org/bind/verify', 'POST', { email: 'bob@acme.co.th', otp: otpBob, consent: true, orgNickname: 'Bob@Acme' }, tokBob),
    env,
    '/org/bind/verify',
  );
  const vBobData = await vBob.json();
  assert.equal(vBobData.createdTenant, false);
  assert.equal(vBobData.membership.role, 'org_member');
  const bobMemberId = vBobData.membership.memberId;

  // Non-member (outsider) gets 404 on org endpoints
  const outMembers = await corpServer.corporateConnectApi(req(`/api/org/tenants/${acmeId}/members`, 'GET', null, tokOutsider), env, `/org/tenants/${acmeId}/members`);
  assert.equal(outMembers.status, 404);
  // Regular member (Bob) gets 403 on org_admin members endpoint
  const bobMembers = await corpServer.corporateConnectApi(req(`/api/org/tenants/${acmeId}/members`, 'GET', null, tokBob), env, `/org/tenants/${acmeId}/members`);
  assert.equal(bobMembers.status, 403);

  // Optional DNS TXT Admin Takeover (rev 5): Bob claims primary org_admin via _nes-verify.acme.co.th
  const claimStart = await corpServer.corporateConnectApi(
    req('/api/org/domains/acme.co.th/admin-claim', 'POST', {}, tokBob),
    env,
    '/org/domains/acme.co.th/admin-claim',
  );
  assert.equal(claimStart.status, 200);
  const claimData = await claimStart.json();
  assert.equal(claimData.recordName, '_nes-verify.acme.co.th');

  // Verify before TXT record is set -> 400 dns_txt_not_found
  const failVerify = await corpServer.corporateConnectApi(
    req(`/api/org/domains/acme.co.th/admin-claim/${claimData.claimId}/verify`, 'POST', {}, tokBob),
    env,
    `/org/domains/acme.co.th/admin-claim/${claimData.claimId}/verify`,
  );
  assert.equal(failVerify.status, 400);

  // Set DNS TXT and verify -> Bob becomes primary org_admin, Alice notified by email, audit recorded
  dnsMap.set('_nes-verify.acme.co.th', [claimData.txtValue]);
  const sentBefore = emailTransport.sent.length;
  const okVerify = await corpServer.corporateConnectApi(
    req(`/api/org/domains/acme.co.th/admin-claim/${claimData.claimId}/verify`, 'POST', {}, tokBob),
    env,
    `/org/domains/acme.co.th/admin-claim/${claimData.claimId}/verify`,
  );
  assert.equal(okVerify.status, 200);
  const okVerifyData = await okVerify.json();
  assert.equal(okVerifyData.domainStatus, 'dns_claimed');
  assert.equal(okVerifyData.primaryAdminMemberId, bobMemberId);
  assert.equal(okVerifyData.previousAdminMemberId, aliceAcmeMemberId);
  // Email notice sent to previous primary admin (Alice)
  assert.equal(emailTransport.sent.length, sentBefore + 1);
  assert.equal(emailTransport.sent.at(-1).to, 'alice@acme.co.th');

  // Repeatable / No domain lock: Alice can claim primary org_admin back with a fresh TXT token!
  const claim2 = await (await corpServer.corporateConnectApi(
    req('/api/org/domains/acme.co.th/admin-claim', 'POST', {}, tokAlice),
    env,
    '/org/domains/acme.co.th/admin-claim',
  )).json();
  dnsMap.set('_nes-verify.acme.co.th', [claim2.txtValue]);
  const verify2 = await corpServer.corporateConnectApi(
    req(`/api/org/domains/acme.co.th/admin-claim/${claim2.claimId}/verify`, 'POST', {}, tokAlice),
    env,
    `/org/domains/acme.co.th/admin-claim/${claim2.claimId}/verify`,
  );
  assert.equal(verify2.status, 200);
  assert.equal((await verify2.json()).primaryAdminMemberId, aliceAcmeMemberId);
  assert.equal(emailTransport.sent.at(-1).to, 'bob@acme.co.th');

  // DEK key rotation re-encrypts active member emails with key_version = 2
  const rotRes = await corpServer.corporateConnectApi(
    req(`/api/org/tenants/${acmeId}/rotate-key`, 'POST', {}, tokAlice),
    env,
    `/org/tenants/${acmeId}/rotate-key`,
  );
  assert.equal(rotRes.status, 200);
  const rotData = await rotRes.json();
  assert.equal(rotData.keyVersion, 2);
  assert.equal(rotData.reencrypted, 2);

  // PDPA export decrypts rotated email cleanly
  const expSelf = await corpServer.corporateConnectApi(
    req(`/api/org/tenants/${acmeId}/me/export`, 'GET', null, tokAlice),
    env,
    `/org/tenants/${acmeId}/me/export`,
  );
  assert.equal(expSelf.status, 200);
  const expSelfData = await expSelf.json();
  assert.equal(expSelfData.memberships[0].email, 'alice@acme.co.th');

  // Self-unlink from beta.co.th erases PII in beta only; acme.co.th stays active
  const unlinkBeta = await corpServer.corporateConnectApi(
    req(`/api/org/tenants/${betaId}/me`, 'DELETE', null, tokAlice),
    env,
    `/org/tenants/${betaId}/me`,
  );
  assert.equal(unlinkBeta.status, 200);
  const betaRow = corpSqlite.prepare('SELECT status, email_enc, email_bidx FROM tenant_members WHERE tenant_id = ? AND player_id = ?').get(betaId, 'player-alice');
  assert.equal(betaRow.status, 'revoked');
  assert.equal(betaRow.email_enc, null);
  assert.equal(betaRow.email_bidx, null);
  const meAfter = await (await corpServer.corporateConnectApi(req('/api/org/me', 'GET', null, tokAlice), env, '/org/me')).json();
  assert.equal(meAfter.memberships.length, 1);
  assert.equal(meAfter.memberships[0].tenantId, acmeId);

  console.log('✓ 2. OTP lifecycle, multi-org, repeatable DNS TXT takeover + email notice, DEK rotation, PDPA export & unlink');

  // 3. Org-scoped shares, runs, boards, landing/OG, public leaderboard exclusion & 180d expiry
  mainSqlite.prepare(
    'INSERT INTO runs (sessionId, playerId, nickname, game, difficulty, seed, score, timeMs, version, ruleset, ts, verified, created_at, tenant_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  ).run('sess-alice-org1', 'player-alice', 'AliceNES', 'cross', 'easy', 42, 950, 12000, '0.12.3', 'cross-v1', fakeNow, 1, fakeNow, acmeId);

  const shareEnv = {
    DB: mainDb,
    tenantGate: {
      async checkMember(pid, tid) { return (await corpServer.checkActiveTenantMember(env, pid, tid)).ok; },
      async memberNicknames(tid) { return corpServer.getTenantMemberNicknames(env, tid); },
      async onTenantShareCreated(tid, pid, code, room) { await corpServer.recordTenantShareLink(env, tid, pid, code, room); },
    },
  };

  // Non-member cannot create a share in acmeId -> 404
  mainSqlite.prepare(
    'INSERT INTO runs (sessionId, playerId, nickname, game, difficulty, seed, score, timeMs, version, ruleset, ts, verified, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
  ).run('sess-out-pub1', 'player-out', 'OutsiderNES', 'cross', 'easy', 42, 800, 15000, '0.12.3', 'cross-v1', fakeNow, 1, fakeNow);
  const badCreate = await shareServer.shareApi(
    req('/api/shares', 'POST', {
      sessionId: 'sess-out-pub1',
      setting: { schema: 1, module: 'cross', moduleVersion: '1.0.0', variant: 'challenge', level: 'easy', seed: 42 },
      visibility: 'tenant',
      tenantId: acmeId,
    }, tokOutsider),
    shareEnv,
    '/shares',
  );
  assert.equal(badCreate.status, 404);

  // Active member (Alice) creates org-scoped share
  const okCreate = await shareServer.shareApi(
    req('/api/shares', 'POST', {
      sessionId: 'sess-alice-org1',
      setting: { schema: 1, module: 'cross', moduleVersion: '1.0.0', variant: 'challenge', level: 'easy', seed: 42 },
      visibility: 'tenant',
      tenantId: acmeId,
    }, tokAlice),
    shareEnv,
    '/shares',
  );
  assert.equal(okCreate.status, 200);
  const createdShare = await okCreate.json();
  assert.equal(createdShare.visibility, 'tenant');

  // Non-member and anonymous get 404 on GET share & GET board & OG image
  assert.equal((await shareServer.shareApi(req(`/api/share/${createdShare.code}`), shareEnv, `/share/${createdShare.code}`)).status, 404);
  assert.equal((await shareServer.shareApi(req(`/api/share/${createdShare.code}`, 'GET', null, tokOutsider), shareEnv, `/share/${createdShare.code}`)).status, 404);
  assert.equal((await shareServer.shareApi(req(`/api/share/${createdShare.code}/board`, 'GET', null, tokOutsider), shareEnv, `/share/${createdShare.code}/board`)).status, 404);
  assert.equal((await shareServer.shareOgResponse(shareEnv, createdShare.code)).status, 404);

  // Landing HTML for tenant share does not leak player/org name
  const baseHtml = '<html><head><title>NES</title></head><body></body></html>';
  const landHtml = await shareServer.shareLandingHtml(baseHtml, shareEnv, req(`/r/${createdShare.roomCode}`), createdShare.code, '/never');
  assert.equal(landHtml, baseHtml);

  // Active member (Bob) gets 200 on GET share & GET board, seeing Alice's org_nickname (never email!)
  const bobGet = await shareServer.shareApi(req(`/api/share/${createdShare.code}`, 'GET', null, tokBob), shareEnv, `/share/${createdShare.code}`);
  assert.equal(bobGet.status, 200);
  const bobBoardRes = await shareServer.shareApi(req(`/api/share/${createdShare.code}/board`, 'GET', null, tokBob), shareEnv, `/share/${createdShare.code}/board`);
  assert.equal(bobBoardRes.status, 200);
  const bobBoard = await bobBoardRes.json();
  assert.equal(bobBoard.rows.length, 1);
  assert.equal(bobBoard.rows[0].name, 'Alice@Acme');

  // Worker POST /api/runs: non-member submitting to org share gets 404; public GET /api/leaderboard excludes org runs; HSTS present!
  const workerEnv = { DB: mainDb, CORP_DB: corpDb, NES_CORP_KEK_V1: env.NES_CORP_KEK_V1, ASSETS_KV: { get: async () => null } };
  const makeRunTok = async (pid, sid, score) => protoMod.packRun({
    sessionId: sid, playerId: pid, nickname: 'Test', game: 'cross', difficulty: 'easy',
    seed: 42, score, timeMs: 11000, version: '0.12.3', timestampMs: Date.now(),
  });

  const outRunRes = await workerMod.default.fetch(
    req('/api/runs', 'POST', { token: await makeRunTok('player-out', 'sess-out-org-try', 999), shareCode: createdShare.code }, tokOutsider),
    workerEnv,
  );
  assert.equal(outRunRes.status, 404);
  assert.equal(outRunRes.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');

  const bobRunRes = await workerMod.default.fetch(
    req('/api/runs', 'POST', { token: await makeRunTok('player-bob', 'sess-bob-org-ok', 980), shareCode: createdShare.code }, tokBob),
    workerEnv,
  );
  assert.equal(bobRunRes.status, 200);

  // Public leaderboard MUST exclude tenant-scoped runs (Alice 950 & Bob 980), showing only Outsider's public run (800)
  const pubLbRes = await workerMod.default.fetch(req('/api/leaderboard?game=cross&difficulty=easy&ruleset=all'), workerEnv);
  assert.equal(pubLbRes.status, 200);
  assert.equal(pubLbRes.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
  const pubLb = await pubLbRes.json();
  assert.equal(pubLb.rows.length, 1);
  assert.equal(pubLb.rows[0].score, 800);

  // 180-day re-verification expiry automatically blocks access
  fakeNow += 181 * 24 * 60 * 60 * 1000;
  const expiredBoard = await shareServer.shareApi(req(`/api/share/${createdShare.code}/board`, 'GET', null, tokBob), shareEnv, `/share/${createdShare.code}/board`);
  assert.equal(expiredBoard.status, 404);

  // God offboard crypto-shreds tenant_keys
  const godOff = await corpServer.corporateGodApi(
    req(`/api/god/tenants/${acmeId}`, 'PATCH', { status: 'offboarded' }),
    env,
    `/tenants/${acmeId}`,
    { actorId: 'super_god:test', actorRole: 'super_god', canManage: true, canAudit: true },
  );
  assert.equal(godOff.status, 200);
  const shreddedKey = corpSqlite.prepare('SELECT wrapped_dek, destroyed_at FROM tenant_keys WHERE tenant_id = ?').get(acmeId);
  assert.equal(shreddedKey.wrapped_dek, '');
  assert.ok(shreddedKey.destroyed_at > 0);

  console.log('✓ 3. Org-scoped share/board/run 404 isolation, public leaderboard exclusion, HSTS, 180d expiry & offboard crypto-shred');
}

// 4. Graceful degradation when CORP_DB or KEK is absent (never crashes Worker)
{
  const mainSqlite = makeMainDb();
  const mainDb = d1(mainSqlite);
  const tok = 'tok_graceful_1234567890abc';
  await seedPlayer(mainSqlite, 'player-g', 'Grace', tok);

  const workerEnvNoCorp = { DB: mainDb, ASSETS_KV: { get: async () => null } };
  const resOrg = await workerMod.default.fetch(req('/api/org/me', 'GET', null, tok), workerEnvNoCorp);
  assert.equal(resOrg.status, 503);
  assert.equal((await resOrg.json()).error, 'corporate_connect_unconfigured');
  assert.equal(resOrg.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');

  const resLb = await workerMod.default.fetch(req('/api/leaderboard?game=cross&difficulty=easy&ruleset=all'), workerEnvNoCorp);
  assert.equal(resLb.status, 200);
  console.log('✓ 4. Graceful 503 when CORP_DB/KEK unprovisioned + HSTS header on all Worker responses');
}

// 5. God POST /api/god/tenants — create tenant + wrapped DEK + tenant.god_created audit; validation, duplicates, permissions
{
  const mainSqlite = makeMainDb();
  const corpSqlite = makeCorpDb();
  const env = {
    DB: d1(mainSqlite),
    CORP_DB: d1(corpSqlite),
    NES_CORP_KEK_V1: 'super-secret-kek-for-unit-tests-2026',
    now: () => 1_800_000_000_000,
  };
  const manager = { actorId: 'super_god:test', actorRole: 'super_god', canManage: true, canAudit: true };
  const auditor = { actorId: 'a_god:audit', actorRole: 'a_god', canManage: false, canAudit: true };
  const post = (body, auth = manager, e = env) =>
    corpServer.corporateGodApi(req('/api/god/tenants', 'POST', body), e, '/tenants', auth);

  const ok = await post({ displayName: '  Acme Thailand  ', domain: ' ACME.co.th ', seatLimit: 50 });
  assert.equal(ok.status, 201);
  const okBody = await ok.json();
  assert.equal(okBody.ok, true);
  assert.equal(okBody.tenant.display_name, 'Acme Thailand');
  assert.equal(okBody.tenant.domain, 'acme.co.th');
  assert.equal(okBody.tenant.status, 'active');
  assert.equal(okBody.tenant.seat_limit, 50);
  assert.ok(okBody.tenant.slug.startsWith('acme-co-th-'));
  const tid = okBody.tenant.tenant_id;
  const row = corpSqlite.prepare('SELECT * FROM tenants WHERE tenant_id = ?').get(tid);
  assert.equal(row.status, 'active');
  const dom = corpSqlite.prepare('SELECT * FROM tenant_domains WHERE domain = ?').get('acme.co.th');
  assert.equal(dom.tenant_id, tid);
  assert.equal(dom.primary_admin_member_id, null);
  const key = corpSqlite.prepare('SELECT * FROM tenant_keys WHERE tenant_id = ? AND key_version = 1').get(tid);
  assert.ok(key && key.wrapped_dek && key.wrapped_index_key);
  const kek = await cryptoMod.deriveKekBytes(env.NES_CORP_KEK_V1);
  const dek = await cryptoMod.webCryptoAdapter.unwrapKey(kek, JSON.parse(key.wrapped_dek), cryptoMod.fieldAad(tid, 'key-1', 'dek'));
  assert.equal(dek.length, 32);
  const audit = corpSqlite.prepare('SELECT * FROM tenant_audit WHERE tenant_id = ? ORDER BY seq').all(tid);
  assert.equal(audit.length, 1);
  assert.equal(audit[0].action, 'tenant.god_created');
  assert.equal(audit[0].actor_role, 'super_god');
  assert.ok(!JSON.stringify(okBody).includes('wrapped'));

  // Visible in God list
  const list = await corpServer.corporateGodApi(req('/api/god/tenants'), env, '/tenants', manager);
  assert.equal((await list.json()).tenants.length, 1);

  // Duplicate domain (case-insensitive) -> 409
  const dup = await post({ displayName: 'Acme Again', domain: 'acme.CO.th' });
  assert.equal(dup.status, 409);
  assert.equal((await dup.json()).error, 'domain_already_exists');

  // Invalid inputs -> 400
  for (const [body, code] of [
    [{ displayName: '', domain: 'beta.co.th' }, 'invalid_display_name'],
    [{ domain: 'beta.co.th' }, 'invalid_display_name'],
    [{ displayName: 'Beta', domain: 'not a domain' }, 'invalid_domain'],
    [{ displayName: 'Beta', domain: '' }, 'invalid_domain'],
    [{ displayName: 'Beta', domain: 'gmail.com' }, 'invalid_domain'],
    [{ displayName: 'Beta', domain: 'beta.co.th', seatLimit: 0 }, 'invalid_seat_limit'],
    [{ displayName: 'Beta', domain: 'beta.co.th', seatLimit: 2.5 }, 'invalid_seat_limit'],
    [{ displayName: 'Beta', domain: 'beta.co.th', slug: 'Bad Slug!' }, 'invalid_slug'],
  ]) {
    const r = await post(body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal((await r.json()).error, code, JSON.stringify(body));
  }
  assert.equal(corpSqlite.prepare('SELECT COUNT(*) AS n FROM tenants').get().n, 1);

  // Explicit slug + null seat limit
  const ok2 = await post({ displayName: 'Beta Corp', domain: 'beta.co.th', slug: 'beta', seatLimit: null });
  assert.equal(ok2.status, 201);
  const t2 = (await ok2.json()).tenant;
  assert.equal(t2.slug, 'beta');
  assert.equal(t2.seat_limit, null);

  // Non-manager -> 403
  const forbidden = await post({ displayName: 'Gamma', domain: 'gamma.co.th' }, auditor);
  assert.equal(forbidden.status, 403);
  assert.equal((await forbidden.json()).error, 'forbidden');

  // Missing KEK -> 503
  const noKek = await post({ displayName: 'Gamma', domain: 'gamma.co.th' }, manager, { DB: env.DB, CORP_DB: env.CORP_DB });
  assert.equal(noKek.status, 503);
  assert.equal((await noKek.json()).error, 'corporate_connect_unconfigured');
  console.log('✓ 5. God POST /api/god/tenants creates tenant + DEK + audit; 409 duplicate, 400 invalid, 403 non-manager, 503 unconfigured');
}
