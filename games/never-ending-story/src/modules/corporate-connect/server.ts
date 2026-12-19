/**
 * Corporate Connect server routes & access helpers (FEATURE-0005, seed_rev 5).
 *
 * Security & privacy invariants:
 * - Graceful 503 when CORP_DB or KEK is not yet provisioned (never crashes production).
 * - All endpoints return Cache-Control: no-store.
 * - Never reads email, OTP, or bearer tokens from URL query strings (POST body / Authorization header only).
 * - Never logs plaintext email, OTP, bearer tokens, or keys.
 * - Uniform anti-enumeration response on OTP start.
 * - Strict 404 on cross-tenant / non-member access.
 */
import {
  CloudflareEmailTransport,
  DohDnsResolver,
  type CloudflareSendEmailBinding,
  type CryptoAdapter,
  type CryptoEnvelope,
  type DnsResolver,
  type EmailTransport,
} from './adapters.ts';
import {
  deriveKekBytes,
  fieldAad,
  generateOtp6,
  maskEmail,
  normalizeEmail,
  randomBytes,
  sha256Hex,
  timingSafeEqualStr,
  toB64Url,
  webCryptoAdapter,
} from './crypto.ts';
import {
  CorpRegistryDb,
  type CorpD1Database,
  type MemberRole,
  type TenantMemberRow,
  type TenantRow,
  type TenantScopedDb,
  type TenantStatus,
} from './tenantDb.ts';

export interface CorpSecretStore {
  get(): Promise<string | null | undefined>;
}

export interface CorpEnv {
  DB: CorpD1Database;
  CORP_DB?: CorpD1Database;
  NES_CORP_KEK_V1?: string;
  NES_CORP_KEK_V1_STORE?: CorpSecretStore;
  EMAIL_SEND?: CloudflareSendEmailBinding;
  SEND_EMAIL?: CloudflareSendEmailBinding;
  CORP_EMAIL_FROM?: string;
  /** Optional overrides for testing or self-hosted deployments. */
  emailTransport?: EmailTransport;
  dnsResolver?: DnsResolver;
  cryptoAdapter?: CryptoAdapter;
  now?: () => number;
}

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes (rev 5)
const OTP_MAX_ATTEMPTS = 5;
const CLAIM_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const DEFAULT_REVERIFY_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_PER_PLAYER = 8;
const RATE_MAX_PER_EMAIL = 6;
const RATE_MAX_PER_IP = 20;
const KEK_VERSION = 'v1';

const UNIFORM_OTP_MSG = 'If this email belongs to an eligible organization, a 6-digit verification code has been sent.';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function err(status: number, error: string): Response {
  return json({ ok: false, error }, status);
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const raw = await req.json();
    return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function bearer(req: Request): string | null {
  const h = req.headers.get('authorization') ?? '';
  const m = /^Bearer\s+([A-Za-z0-9._~+/-]{16,256})$/.exec(h.trim());
  return m ? m[1]! : null;
}

async function resolvePlayer(env: CorpEnv, req: Request): Promise<{ playerId: string; nickname: string } | null> {
  const tok = bearer(req);
  if (!tok) return null;
  const h = await sha256Hex(tok);
  const direct = await env.DB
    .prepare('SELECT playerId, nickname FROM players WHERE token_hash = ?')
    .bind(h)
    .first<{ playerId: string; nickname: string | null }>();
  if (direct) return { playerId: direct.playerId, nickname: direct.nickname ?? '' };
  const extra = await env.DB
    .prepare('SELECT playerId FROM player_tokens WHERE token_hash = ?')
    .bind(h)
    .first<{ playerId: string }>()
    .catch(() => null);
  if (!extra) return null;
  const p = await env.DB
    .prepare('SELECT playerId, nickname FROM players WHERE playerId = ?')
    .bind(extra.playerId)
    .first<{ playerId: string; nickname: string | null }>();
  return p ? { playerId: p.playerId, nickname: p.nickname ?? '' } : { playerId: extra.playerId, nickname: '' };
}

async function resolveKek(env: CorpEnv): Promise<Uint8Array | null> {
  const direct = env.NES_CORP_KEK_V1?.trim();
  if (direct) return deriveKekBytes(direct);
  if (env.NES_CORP_KEK_V1_STORE) {
    try {
      const fromStore = (await env.NES_CORP_KEK_V1_STORE.get())?.trim();
      if (fromStore) return deriveKekBytes(fromStore);
    } catch {
      return null;
    }
  }
  return null;
}

function getEmailTransport(env: CorpEnv): EmailTransport {
  if (env.emailTransport) return env.emailTransport;
  return new CloudflareEmailTransport(env.EMAIL_SEND ?? env.SEND_EMAIL, env.CORP_EMAIL_FROM ?? 'noreply@itio.space');
}

function getDnsResolver(env: CorpEnv): DnsResolver {
  return env.dnsResolver ?? new DohDnsResolver();
}

function getCrypto(env: CorpEnv): CryptoAdapter {
  return env.cryptoAdapter ?? webCryptoAdapter;
}

function nowMs(env: CorpEnv): number {
  return env.now ? env.now() : Date.now();
}

function clientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    '0.0.0.0'
  );
}

async function ipHashFor(cryptoAdapter: CryptoAdapter, kekBytes: Uint8Array, req: Request): Promise<string> {
  return cryptoAdapter.hmacHex(kekBytes, `ip:${clientIp(req)}`);
}

function slugFromDomain(domain: string): string {
  const base = domain.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'org';
  return `${base}-${toB64Url(randomBytes(3)).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
}

function displayNameFromDomain(domain: string): string {
  const label = domain.split('.')[0] ?? domain;
  return label ? label[0]!.toUpperCase() + label.slice(1) : domain;
}


const PUBLIC_FREE_MAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.th', 'hotmail.com', 'outlook.com', 'live.com',
  'msn.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'mail.com', 'gmx.com',
  'yandex.com', 'zoho.com', 'hotmail.co.th', 'outlook.co.th',
]);

/** Normalize a corporate domain using the same rules as the OTP email flow (via normalizeEmail). */
function normalizeCorporateDomain(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  if (!v || v.includes('@')) return null;
  const parsed = normalizeEmail(`probe@${v}`);
  if (!parsed) return null;
  if (PUBLIC_FREE_MAIL_DOMAINS.has(parsed.domain)) return null;
  return parsed.domain;
}

function normalizeSlug(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(s) ? s : null;
}

async function unwrapTenantKeys(
  scoped: TenantScopedDb,
  cryptoAdapter: CryptoAdapter,
  kekBytes: Uint8Array,
  keyVersion?: number,
): Promise<{ keyVersion: number; dek: Uint8Array; indexKey: Uint8Array } | null> {
  const row = keyVersion != null ? await scoped.getKeyByVersion(keyVersion) : await scoped.getActiveKey();
  if (!row || row.destroyed_at != null || !row.wrapped_dek || !row.wrapped_index_key) return null;
  const dekEnv = JSON.parse(row.wrapped_dek) as CryptoEnvelope;
  const idxEnv = JSON.parse(row.wrapped_index_key) as CryptoEnvelope;
  const dek = await cryptoAdapter.unwrapKey(kekBytes, dekEnv, fieldAad(scoped.tenantId, `key-${row.key_version}`, 'dek'));
  const indexKey = await cryptoAdapter.unwrapKey(kekBytes, idxEnv, fieldAad(scoped.tenantId, `key-${row.key_version}`, 'index_key'));
  return { keyVersion: row.key_version, dek, indexKey };
}

/**
 * Server-side membership gate for org-scoped shares, rooms, boards, and runs (FEATURE-0005 §6.2).
 * Automatically transitions past-due memberships to 'expired'.
 */
export async function checkActiveTenantMember(
  env: CorpEnv,
  playerId: string | null,
  tenantId: string | null | undefined,
): Promise<{ ok: true; member: TenantMemberRow; tenant: TenantRow } | { ok: false }> {
  if (!playerId || !tenantId || !env.CORP_DB) return { ok: false };
  const now = nowMs(env);
  const scoped = new CorpRegistryDb(env.CORP_DB).scoped(tenantId);
  const tenant = await scoped.getTenant();
  if (!tenant || tenant.status !== 'active') return { ok: false };
  const member = await scoped.getMemberByPlayer(playerId);
  if (!member || member.status !== 'active') return { ok: false };
  if (member.reverify_due_at != null && member.reverify_due_at <= now) {
    await scoped.markMemberExpired(member.member_id, now);
    return { ok: false };
  }
  return { ok: true, member, tenant };
}

/**
 * Returns a Map<playerId, orgNickname> for all active, non-expired members of a tenant.
 * Used by org-scoped share boards so only org members appear and org_nickname is shown (never email).
 */
export async function getTenantMemberNicknames(
  env: CorpEnv,
  tenantId: string,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!env.CORP_DB || !tenantId) return out;
  const now = nowMs(env);
  const scoped = new CorpRegistryDb(env.CORP_DB).scoped(tenantId);
  const members = await scoped.listMembers(500);
  for (const m of members) {
    if (m.status !== 'active') continue;
    if (m.reverify_due_at != null && m.reverify_due_at <= now) continue;
    out.set(m.player_id, m.org_nickname || '');
  }
  return out;
}

/** Records an org-scoped share room in CORP_DB tenant_shares. */
export async function recordTenantShareLink(
  env: CorpEnv,
  tenantId: string,
  playerId: string,
  shareCode: string,
  roomCode: string | null,
  title = '',
): Promise<void> {
  if (!env.CORP_DB) return;
  const scoped = new CorpRegistryDb(env.CORP_DB).scoped(tenantId);
  const m = await scoped.getMemberByPlayer(playerId);
  if (!m) return;
  await scoped.recordTenantShare({
    share_code: shareCode,
    room_code: roomCode,
    created_by_member_id: m.member_id,
    title: title.slice(0, 80),
    created_at: nowMs(env),
  });
}

async function handleOtpStart(req: Request, env: CorpEnv): Promise<Response> {
  // Reject PII in query string (FEATURE-0005 §9.3)
  const u = new URL(req.url);
  if (u.searchParams.has('email') || u.searchParams.has('otp')) {
    return err(400, 'pii_in_query_forbidden');
  }
  const player = await resolvePlayer(env, req);
  if (!player) return err(401, 'unauthorized');
  if (!env.CORP_DB) return err(503, 'corporate_connect_unconfigured');
  const kekBytes = await resolveKek(env);
  if (!kekBytes) return err(503, 'corporate_connect_unconfigured');

  const body = await readBody(req);
  const parsed = normalizeEmail(String(body.email ?? ''));
  if (!parsed) return err(400, 'invalid_email');

  const now = nowMs(env);
  const cryptoAdapter = getCrypto(env);
  const registry = new CorpRegistryDb(env.CORP_DB);
  const ipHash = await ipHashFor(cryptoAdapter, kekBytes, req);
  const stagingBidx = await cryptoAdapter.hmacHex(kekBytes, `staging-email:${parsed.email}`);

  // Rate limit per player, per email blind-index, and per IP
  const [rlPlayer, rlEmail, rlIp] = await Promise.all([
    registry.checkAndBumpRateLimit(`otp:player:${player.playerId}`, RATE_MAX_PER_PLAYER, RATE_WINDOW_MS, now),
    registry.checkAndBumpRateLimit(`otp:email:${stagingBidx}`, RATE_MAX_PER_EMAIL, RATE_WINDOW_MS, now),
    registry.checkAndBumpRateLimit(`otp:ip:${ipHash}`, RATE_MAX_PER_IP, RATE_WINDOW_MS, now),
  ]);
  if (!rlPlayer.allowed || !rlEmail.allowed || !rlIp.allowed) {
    return err(429, 'rate_limited');
  }

  const existingDomain = await registry.findDomain(parsed.domain);
  let tenantId: string | null = existingDomain?.tenant_id ?? null;
  let purpose: 'bind' | 'create_tenant' = existingDomain ? 'bind' : 'create_tenant';

  if (tenantId) {
    const t = await registry.scoped(tenantId).getTenant();
    // If tenant is suspended or offboarded, still return uniform message without sending OTP.
    if (!t || t.status !== 'active') {
      return json({ ok: true, message: UNIFORM_OTP_MSG });
    }
  }

  const otp = generateOtp6();
  const verId = crypto.randomUUID();
  const otpHash = await cryptoAdapter.hmacHex(kekBytes, `otp:${verId}:${otp}`);
  const emailEnv = await cryptoAdapter.encryptField(
    kekBytes,
    parsed.email,
    1,
    fieldAad(tenantId ?? parsed.domain, verId, 'staging_email'),
  );

  await registry.insertEmailVerification({
    id: verId,
    tenant_id: tenantId,
    domain: parsed.domain,
    player_id: player.playerId,
    email_bidx: stagingBidx,
    email_enc: JSON.stringify(emailEnv),
    email_masked: maskEmail(parsed.email),
    otp_hash: otpHash,
    purpose,
    attempts: 0,
    expires_at: now + OTP_TTL_MS,
    used_at: null,
    created_at: now,
  });

  const transport = getEmailTransport(env);
  await transport.send({
    to: parsed.email,
    subject: 'Kido NES — Corporate Connect verification code',
    text: `Your 6-digit verification code is: ${otp}\nThis code expires in 10 minutes and can only be used once.`,
  });

  return json({ ok: true, message: UNIFORM_OTP_MSG });
}

async function handleOtpVerify(req: Request, env: CorpEnv): Promise<Response> {
  const u = new URL(req.url);
  if (u.searchParams.has('email') || u.searchParams.has('otp')) {
    return err(400, 'pii_in_query_forbidden');
  }
  const player = await resolvePlayer(env, req);
  if (!player) return err(401, 'unauthorized');
  if (!env.CORP_DB) return err(503, 'corporate_connect_unconfigured');
  const kekBytes = await resolveKek(env);
  if (!kekBytes) return err(503, 'corporate_connect_unconfigured');

  const body = await readBody(req);
  const parsed = normalizeEmail(String(body.email ?? ''));
  const otp = String(body.otp ?? '').trim();
  const consent = body.consent === true;
  const requestedOrgNickname = String(body.orgNickname ?? '').trim().slice(0, 32);
  const requestedDisplayName = String(body.displayName ?? '').trim().slice(0, 64);

  if (!parsed) return err(400, 'invalid_email');
  if (!/^\d{6}$/.test(otp)) return err(400, 'invalid_otp');
  if (!consent) return err(400, 'consent_required');

  const now = nowMs(env);
  const cryptoAdapter = getCrypto(env);
  const registry = new CorpRegistryDb(env.CORP_DB);
  const pending = await registry.latestPendingVerification(player.playerId, parsed.domain);
  if (!pending) return err(400, 'invalid_or_expired_otp');
  if (pending.expires_at <= now) return err(400, 'otp_expired');
  if (pending.attempts >= OTP_MAX_ATTEMPTS) return err(429, 'otp_attempts_exceeded');

  const expectedBidx = await cryptoAdapter.hmacHex(kekBytes, `staging-email:${parsed.email}`);
  if (!timingSafeEqualStr(expectedBidx, pending.email_bidx)) {
    await registry.incrementVerificationAttempts(pending.id);
    return err(400, 'invalid_or_expired_otp');
  }

  const candidateHash = await cryptoAdapter.hmacHex(kekBytes, `otp:${pending.id}:${otp}`);
  if (!timingSafeEqualStr(candidateHash, pending.otp_hash)) {
    await registry.incrementVerificationAttempts(pending.id);
    return err(400, 'invalid_or_expired_otp');
  }

  await registry.markVerificationUsed(pending.id, now);
  const ipHash = await ipHashFor(cryptoAdapter, kekBytes, req);
  const orgNickname = requestedOrgNickname || player.nickname || 'Member';
  const existingDomain = await registry.findDomain(parsed.domain);

  if (!existingDomain) {
    // Primary rev 5 path: create active tenant immediately with full access (no pilot cap, no DNS lock)
    const tenantId = crypto.randomUUID();
    const memberId = crypto.randomUUID();
    const dek = cryptoAdapter.generateSymmetricKeyBytes();
    const indexKey = cryptoAdapter.generateSymmetricKeyBytes();
    const wrappedDek = await cryptoAdapter.wrapKey(kekBytes, dek, 1, fieldAad(tenantId, 'key-1', 'dek'));
    const wrappedIndexKey = await cryptoAdapter.wrapKey(kekBytes, indexKey, 1, fieldAad(tenantId, 'key-1', 'index_key'));
    const emailEnv = await cryptoAdapter.encryptField(dek, parsed.email, 1, fieldAad(tenantId, memberId, 'email'));
    const emailBidx = await cryptoAdapter.blindIndex(indexKey, parsed.email);
    const reverifyDueAt = now + DEFAULT_REVERIFY_DAYS * DAY_MS;

    await registry.createTenantWithDomain({
      tenant: {
        tenant_id: tenantId,
        slug: slugFromDomain(parsed.domain),
        display_name: requestedDisplayName || displayNameFromDomain(parsed.domain),
        status: 'active',
        seat_limit: null,
        storage_mode: 'shared',
        reverify_days: DEFAULT_REVERIFY_DAYS,
        nickname_policy: 'player_choice',
        brand_json: '{}',
        created_at: now,
        updated_at: now,
      },
      domain: {
        tenant_id: tenantId,
        domain: parsed.domain,
        domain_status: 'otp_verified',
        primary_admin_member_id: memberId,
        creator_member_id: memberId,
        otp_verified_at: now,
        dns_claimed_at: null,
        dns_claim_count: 0,
      },
      key: {
        tenant_id: tenantId,
        key_version: 1,
        alg: cryptoAdapter.alg,
        wrapped_dek: JSON.stringify(wrappedDek),
        wrapped_index_key: JSON.stringify(wrappedIndexKey),
        kek_version: KEK_VERSION,
        created_at: now,
        destroyed_at: null,
      },
      creator: {
        member_id: memberId,
        tenant_id: tenantId,
        player_id: player.playerId,
        role: 'org_admin',
        email_enc: JSON.stringify(emailEnv),
        email_iv: emailEnv.iv,
        enc_alg: emailEnv.alg,
        key_version: 1,
        email_bidx: emailBidx,
        bidx_alg: cryptoAdapter.blindIndexAlg,
        email_masked: maskEmail(parsed.email),
        org_nickname: orgNickname,
        status: 'active',
        consent_at: now,
        verified_at: now,
        reverify_due_at: reverifyDueAt,
        created_at: now,
        updated_at: now,
      },
    });

    await registry.scoped(tenantId).appendAudit({
      at: now,
      actorId: memberId,
      actorRole: 'org_admin',
      action: 'tenant.created_by_otp',
      targetId: tenantId,
      ipHash,
      detail: { domain: parsed.domain, domainStatus: 'otp_verified' },
    });

    return json({
      ok: true,
      createdTenant: true,
      membership: {
        memberId,
        tenantId,
        domain: parsed.domain,
        domainStatus: 'otp_verified',
        role: 'org_admin',
        isPrimaryAdmin: true,
        orgNickname,
        emailMasked: maskEmail(parsed.email),
        status: 'active',
        reverifyDueAt,
      },
    });
  }

  // Existing tenant: join or re-verify membership
  const tenantId = existingDomain.tenant_id;
  const scoped = registry.scoped(tenantId);
  const tenant = await scoped.getTenant();
  if (!tenant || tenant.status !== 'active') return err(403, 'tenant_inactive');

  const keys = await unwrapTenantKeys(scoped, cryptoAdapter, kekBytes);
  if (!keys) return err(503, 'tenant_key_unavailable');

  const emailBidx = await cryptoAdapter.blindIndex(keys.indexKey, parsed.email);
  const existingByEmail = await scoped.getMemberByEmailBidx(emailBidx);
  if (existingByEmail && existingByEmail.player_id !== player.playerId && existingByEmail.status === 'active') {
    return err(409, 'email_already_bound');
  }

  const existingByPlayer = await scoped.getMemberByPlayer(player.playerId);
  if (!existingByPlayer && tenant.seat_limit != null) {
    const activeCount = await scoped.countActiveMembers();
    if (activeCount >= tenant.seat_limit) return err(403, 'seat_limit_reached');
  }

  const memberId = existingByPlayer?.member_id ?? crypto.randomUUID();
  const role: MemberRole = existingByPlayer?.role ?? 'org_member';
  const emailEnv = await cryptoAdapter.encryptField(
    keys.dek,
    parsed.email,
    keys.keyVersion,
    fieldAad(tenantId, memberId, 'email'),
  );
  const reverifyDays = tenant.reverify_days > 0 ? tenant.reverify_days : DEFAULT_REVERIFY_DAYS;
  const reverifyDueAt = now + reverifyDays * DAY_MS;

  await scoped.upsertMember({
    member_id: memberId,
    player_id: player.playerId,
    role,
    email_enc: JSON.stringify(emailEnv),
    email_iv: emailEnv.iv,
    enc_alg: emailEnv.alg,
    key_version: keys.keyVersion,
    email_bidx: emailBidx,
    bidx_alg: cryptoAdapter.blindIndexAlg,
    email_masked: maskEmail(parsed.email),
    org_nickname: requestedOrgNickname || existingByPlayer?.org_nickname || orgNickname,
    status: 'active',
    consent_at: now,
    verified_at: now,
    reverify_due_at: reverifyDueAt,
    created_at: existingByPlayer?.created_at ?? now,
    updated_at: now,
  });

  await scoped.appendAudit({
    at: now,
    actorId: memberId,
    actorRole: role,
    action: existingByPlayer ? 'member.reverified' : 'member.verified',
    targetId: memberId,
    ipHash,
    detail: { domain: parsed.domain },
  });

  return json({
    ok: true,
    createdTenant: false,
    membership: {
      memberId,
      tenantId,
      domain: parsed.domain,
      domainStatus: existingDomain.domain_status,
      role,
      isPrimaryAdmin: existingDomain.primary_admin_member_id === memberId,
      orgNickname: requestedOrgNickname || existingByPlayer?.org_nickname || orgNickname,
      emailMasked: maskEmail(parsed.email),
      status: 'active',
      reverifyDueAt,
    },
  });
}

async function handleAdminClaimStart(req: Request, env: CorpEnv, rawDomain: string): Promise<Response> {
  const player = await resolvePlayer(env, req);
  if (!player) return err(401, 'unauthorized');
  if (!env.CORP_DB) return err(503, 'corporate_connect_unconfigured');
  const kekBytes = await resolveKek(env);
  if (!kekBytes) return err(503, 'corporate_connect_unconfigured');

  const domain = decodeURIComponent(rawDomain).trim().toLowerCase();
  const registry = new CorpRegistryDb(env.CORP_DB);
  const domainRow = await registry.findDomain(domain);
  if (!domainRow) return err(404, 'not_found');

  const access = await checkActiveTenantMember(env, player.playerId, domainRow.tenant_id);
  if (!access.ok) return err(404, 'not_found');

  const now = nowMs(env);
  const cryptoAdapter = getCrypto(env);
  const ipHash = await ipHashFor(cryptoAdapter, kekBytes, req);
  const claimId = crypto.randomUUID();
  const rawToken = `nes-verify=${toB64Url(randomBytes(24))}`;
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = now + CLAIM_TTL_MS;

  const scoped = registry.scoped(domainRow.tenant_id);
  await scoped.insertDomainClaim({
    claim_id: claimId,
    domain,
    requester_member_id: access.member.member_id,
    dns_txt_token_hash: tokenHash,
    created_at: now,
    expires_at: expiresAt,
  });

  await scoped.appendAudit({
    at: now,
    actorId: access.member.member_id,
    actorRole: access.member.role,
    action: 'domain.admin_takeover_initiated',
    targetId: claimId,
    ipHash,
    detail: { domain, claimId },
  });

  return json({
    ok: true,
    claimId,
    domain,
    recordName: `_nes-verify.${domain}`,
    txtValue: rawToken,
    expiresAt,
  });
}

async function handleAdminClaimVerify(req: Request, env: CorpEnv, rawDomain: string, claimId: string): Promise<Response> {
  const player = await resolvePlayer(env, req);
  if (!player) return err(401, 'unauthorized');
  if (!env.CORP_DB) return err(503, 'corporate_connect_unconfigured');
  const kekBytes = await resolveKek(env);
  if (!kekBytes) return err(503, 'corporate_connect_unconfigured');

  const domain = decodeURIComponent(rawDomain).trim().toLowerCase();
  const registry = new CorpRegistryDb(env.CORP_DB);
  const domainRow = await registry.findDomain(domain);
  if (!domainRow) return err(404, 'not_found');

  const access = await checkActiveTenantMember(env, player.playerId, domainRow.tenant_id);
  if (!access.ok) return err(404, 'not_found');

  const now = nowMs(env);
  const scoped = registry.scoped(domainRow.tenant_id);
  const claim = await scoped.getDomainClaim(claimId, domain);
  if (!claim || claim.requester_member_id !== access.member.member_id) return err(404, 'not_found');
  if (claim.result !== 'pending') return err(400, 'claim_already_processed');
  if (claim.expires_at <= now) {
    await scoped.expireDomainClaim(claim.claim_id);
    return err(400, 'claim_expired');
  }

  const recordName = `_nes-verify.${domain}`;
  const txtRecords = await getDnsResolver(env).resolveTxt(recordName);
  let matched = false;
  for (const txt of txtRecords) {
    const h = await sha256Hex(txt.trim());
    if (timingSafeEqualStr(h, claim.dns_txt_token_hash)) {
      matched = true;
      break;
    }
  }
  if (!matched) {
    return err(400, 'dns_txt_not_found');
  }

  const previousAdminMemberId = domainRow.primary_admin_member_id;
  await scoped.completeDomainClaim(claim.claim_id, domain, access.member.member_id, now);

  const cryptoAdapter = getCrypto(env);
  const ipHash = await ipHashFor(cryptoAdapter, kekBytes, req);
  await scoped.appendAudit({
    at: now,
    actorId: access.member.member_id,
    actorRole: 'org_admin',
    action: 'domain.admin_takeover_completed',
    targetId: claim.claim_id,
    ipHash,
    detail: {
      domain,
      claimId: claim.claim_id,
      previousAdminMemberId,
      newAdminMemberId: access.member.member_id,
      at: now,
    },
  });

  // Notify previous primary admin by email (decrypt in-memory only, never log)
  if (previousAdminMemberId && previousAdminMemberId !== access.member.member_id) {
    const prevAdmin = await scoped.getMemberById(previousAdminMemberId);
    if (prevAdmin?.email_enc && prevAdmin.key_version != null) {
      const keys = await unwrapTenantKeys(scoped, cryptoAdapter, kekBytes, prevAdmin.key_version);
      if (keys) {
        try {
          const prevEmail = await cryptoAdapter.decryptField(
            keys.dek,
            JSON.parse(prevAdmin.email_enc) as CryptoEnvelope,
            fieldAad(domainRow.tenant_id, prevAdmin.member_id, 'email'),
          );
          await getEmailTransport(env).send({
            to: prevEmail,
            subject: `Kido NES — Primary admin updated for ${domain}`,
            text: `A verified member of ${domain} completed DNS TXT verification (${recordName}) and became the primary org_admin (claim ${claim.claim_id}). Your existing admin access remains intact unless modified.`,
          });
        } catch {
          // Notification failure never rolls back a valid DNS TXT claim
        }
      }
    }
  }

  return json({
    ok: true,
    domain,
    domainStatus: 'dns_claimed',
    primaryAdminMemberId: access.member.member_id,
    previousAdminMemberId,
    claimId: claim.claim_id,
  });
}

async function handleGetMe(req: Request, env: CorpEnv): Promise<Response> {
  const player = await resolvePlayer(env, req);
  if (!player) return err(401, 'unauthorized');
  if (!env.CORP_DB) return err(503, 'corporate_connect_unconfigured');

  const now = nowMs(env);
  const registry = new CorpRegistryDb(env.CORP_DB);
  const rows = await registry.listPlayerMemberships(player.playerId);
  const memberships = [];
  for (const r of rows) {
    let status = r.status;
    if (status === 'active' && r.reverify_due_at != null && r.reverify_due_at <= now) {
      await registry.scoped(r.tenant_id).markMemberExpired(r.member_id, now);
      status = 'expired';
    }
    memberships.push({
      memberId: r.member_id,
      tenantId: r.tenant_id,
      slug: r.slug,
      displayName: r.display_name,
      tenantStatus: r.tenant_status,
      domain: r.domain,
      domainStatus: r.domain_status,
      role: r.role,
      isPrimaryAdmin: r.primary_admin_member_id === r.member_id,
      orgNickname: r.org_nickname,
      emailMasked: r.email_masked,
      status,
      verifiedAt: r.verified_at,
      reverifyDueAt: r.reverify_due_at,
      reverifyDays: r.reverify_days,
    });
  }
  return json({ ok: true, memberships });
}

async function handleExportSelf(req: Request, env: CorpEnv, tenantId?: string): Promise<Response> {
  const player = await resolvePlayer(env, req);
  if (!player) return err(401, 'unauthorized');
  if (!env.CORP_DB) return err(503, 'corporate_connect_unconfigured');
  const kekBytes = await resolveKek(env);
  if (!kekBytes) return err(503, 'corporate_connect_unconfigured');

  const now = nowMs(env);
  const cryptoAdapter = getCrypto(env);
  const registry = new CorpRegistryDb(env.CORP_DB);
  const ipHash = await ipHashFor(cryptoAdapter, kekBytes, req);
  const allRows = await registry.listPlayerMemberships(player.playerId);
  const targetRows = tenantId ? allRows.filter((r) => r.tenant_id === tenantId) : allRows;
  if (tenantId && targetRows.length === 0) return err(404, 'not_found');

  const exported = [];
  for (const r of targetRows) {
    const scoped = registry.scoped(r.tenant_id);
    let email: string | null = null;
    if (r.email_enc && r.key_version != null) {
      const keys = await unwrapTenantKeys(scoped, cryptoAdapter, kekBytes, r.key_version);
      if (keys) {
        try {
          email = await cryptoAdapter.decryptField(
            keys.dek,
            JSON.parse(r.email_enc) as CryptoEnvelope,
            fieldAad(r.tenant_id, r.member_id, 'email'),
          );
        } catch {
          email = null;
        }
      }
    }
    await scoped.appendAudit({
      at: now,
      actorId: r.member_id,
      actorRole: r.role,
      action: 'member.pdpa_export',
      targetId: r.member_id,
      ipHash,
    });
    exported.push({
      tenantId: r.tenant_id,
      displayName: r.display_name,
      domain: r.domain,
      memberId: r.member_id,
      role: r.role,
      orgNickname: r.org_nickname,
      email,
      status: r.status,
      consentAt: r.consent_at,
      verifiedAt: r.verified_at,
      reverifyDueAt: r.reverify_due_at,
    });
  }
  return json({ ok: true, exportedAt: now, memberships: exported });
}

async function handlePatchMe(req: Request, env: CorpEnv, tenantId: string): Promise<Response> {
  const player = await resolvePlayer(env, req);
  if (!player) return err(401, 'unauthorized');
  if (!env.CORP_DB) return err(503, 'corporate_connect_unconfigured');

  const access = await checkActiveTenantMember(env, player.playerId, tenantId);
  if (!access.ok) return err(404, 'not_found');

  const body = await readBody(req);
  const orgNickname = String(body.orgNickname ?? '').trim().slice(0, 32);
  if (!orgNickname) return err(400, 'invalid_nickname');

  const scoped = new CorpRegistryDb(env.CORP_DB).scoped(tenantId);
  await scoped.updateMemberNickname(access.member.member_id, orgNickname, nowMs(env));
  return json({ ok: true, memberId: access.member.member_id, orgNickname });
}

async function handleUnlinkSelf(req: Request, env: CorpEnv, tenantId: string): Promise<Response> {
  const player = await resolvePlayer(env, req);
  if (!player) return err(401, 'unauthorized');
  if (!env.CORP_DB) return err(503, 'corporate_connect_unconfigured');
  const kekBytes = await resolveKek(env);

  const registry = new CorpRegistryDb(env.CORP_DB);
  const scoped = registry.scoped(tenantId);
  const member = await scoped.getMemberByPlayer(player.playerId);
  if (!member || member.status === 'revoked') return err(404, 'not_found');

  const now = nowMs(env);
  await scoped.revokeAndEraseMemberPii(member.member_id, now);
  const ipHash = kekBytes ? await ipHashFor(getCrypto(env), kekBytes, req) : null;
  await scoped.appendAudit({
    at: now,
    actorId: member.member_id,
    actorRole: member.role,
    action: 'member.self_unlinked',
    targetId: member.member_id,
    ipHash,
  });
  return json({ ok: true, tenantId, memberId: member.member_id, erased: true });
}

async function requireOrgAdmin(
  req: Request,
  env: CorpEnv,
  tenantId: string,
): Promise<{ ok: true; member: TenantMemberRow; tenant: TenantRow; scoped: TenantScopedDb } | { ok: false; res: Response }> {
  const player = await resolvePlayer(env, req);
  if (!player) return { ok: false, res: err(401, 'unauthorized') };
  if (!env.CORP_DB) return { ok: false, res: err(503, 'corporate_connect_unconfigured') };

  const access = await checkActiveTenantMember(env, player.playerId, tenantId);
  if (!access.ok) return { ok: false, res: err(404, 'not_found') };
  if (access.member.role !== 'org_admin') return { ok: false, res: err(403, 'org_admin_required') };
  return { ok: true, member: access.member, tenant: access.tenant, scoped: new CorpRegistryDb(env.CORP_DB).scoped(tenantId) };
}

async function handleOrgAdminMembers(req: Request, env: CorpEnv, tenantId: string): Promise<Response> {
  const gate = await requireOrgAdmin(req, env, tenantId);
  if (!gate.ok) return gate.res;
  const members = await gate.scoped.listMembers(200);
  const domains = await gate.scoped.getDomains();
  const primaryId = domains[0]?.primary_admin_member_id ?? null;
  return json({
    ok: true,
    tenantId,
    members: members.map((m) => ({
      memberId: m.member_id,
      role: m.role,
      isPrimaryAdmin: m.member_id === primaryId,
      orgNickname: m.org_nickname,
      emailMasked: m.email_masked,
      status: m.status,
      verifiedAt: m.verified_at,
      reverifyDueAt: m.reverify_due_at,
    })),
  });
}

async function handleOrgAdminPatchMember(
  req: Request,
  env: CorpEnv,
  tenantId: string,
  memberId: string,
): Promise<Response> {
  const gate = await requireOrgAdmin(req, env, tenantId);
  if (!gate.ok) return gate.res;
  const target = await gate.scoped.getMemberById(memberId);
  if (!target) return err(404, 'not_found');

  const body = await readBody(req);
  const now = nowMs(env);
  const kekBytes = await resolveKek(env);
  const ipHash = kekBytes ? await ipHashFor(getCrypto(env), kekBytes, req) : null;

  if (body.status === 'revoked') {
    await gate.scoped.revokeAndEraseMemberPii(memberId, now);
    await gate.scoped.appendAudit({
      at: now,
      actorId: gate.member.member_id,
      actorRole: 'org_admin',
      action: 'member.revoked',
      targetId: memberId,
      ipHash,
    });
    return json({ ok: true, memberId, status: 'revoked' });
  }

  if (body.role === 'org_admin' || body.role === 'org_member') {
    await gate.scoped.updateMemberRole(memberId, body.role, now);
    await gate.scoped.appendAudit({
      at: now,
      actorId: gate.member.member_id,
      actorRole: 'org_admin',
      action: 'member.role_changed',
      targetId: memberId,
      ipHash,
      detail: { role: body.role },
    });
    return json({ ok: true, memberId, role: body.role });
  }

  return err(400, 'nothing_to_update');
}

async function handleOrgAdminSettings(req: Request, env: CorpEnv, tenantId: string): Promise<Response> {
  const gate = await requireOrgAdmin(req, env, tenantId);
  if (!gate.ok) return gate.res;
  const body = await readBody(req);
  const now = nowMs(env);
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 64) : undefined;
  const reverifyDays =
    body.reverifyDays === 90 || body.reverifyDays === 180 || body.reverifyDays === 365
      ? (body.reverifyDays as number)
      : undefined;
  const nicknamePolicy =
    body.nicknamePolicy === 'player_choice' || body.nicknamePolicy === 'org_only'
      ? (body.nicknamePolicy as string)
      : undefined;

  await gate.scoped.updateTenantSettings({ displayName, reverifyDays, nicknamePolicy, now });
  const kekBytes = await resolveKek(env);
  const ipHash = kekBytes ? await ipHashFor(getCrypto(env), kekBytes, req) : null;
  await gate.scoped.appendAudit({
    at: now,
    actorId: gate.member.member_id,
    actorRole: 'org_admin',
    action: 'tenant.settings_updated',
    targetId: tenantId,
    ipHash,
    detail: { ...(displayName ? { displayName } : {}), ...(reverifyDays ? { reverifyDays } : {}), ...(nicknamePolicy ? { nicknamePolicy } : {}) },
  });
  const updated = await gate.scoped.getTenant();
  return json({ ok: true, tenant: updated });
}

async function handleOrgAdminRotateKey(req: Request, env: CorpEnv, tenantId: string): Promise<Response> {
  const gate = await requireOrgAdmin(req, env, tenantId);
  if (!gate.ok) return gate.res;
  const kekBytes = await resolveKek(env);
  if (!kekBytes) return err(503, 'corporate_connect_unconfigured');

  const cryptoAdapter = getCrypto(env);
  const cur = await unwrapTenantKeys(gate.scoped, cryptoAdapter, kekBytes);
  if (!cur) return err(503, 'tenant_key_unavailable');

  const now = nowMs(env);
  const nextVersion = cur.keyVersion + 1;
  const nextDek = cryptoAdapter.generateSymmetricKeyBytes();
  // Keep index key stable across DEK rotation so blind-index uniqueness remains intact
  const wrappedDek = await cryptoAdapter.wrapKey(kekBytes, nextDek, nextVersion, fieldAad(tenantId, `key-${nextVersion}`, 'dek'));
  const wrappedIdx = await cryptoAdapter.wrapKey(kekBytes, cur.indexKey, nextVersion, fieldAad(tenantId, `key-${nextVersion}`, 'index_key'));

  await gate.scoped.insertKey({
    key_version: nextVersion,
    alg: cryptoAdapter.alg,
    wrapped_dek: JSON.stringify(wrappedDek),
    wrapped_index_key: JSON.stringify(wrappedIdx),
    kek_version: KEK_VERSION,
    created_at: now,
  });

  // Re-encrypt active member emails with new DEK
  const members = await gate.scoped.listMembers(500);
  let reencrypted = 0;
  for (const m of members) {
    if (m.status !== 'active' || !m.email_enc || m.key_version == null) continue;
    const oldKeys = m.key_version === cur.keyVersion ? cur : await unwrapTenantKeys(gate.scoped, cryptoAdapter, kekBytes, m.key_version);
    if (!oldKeys) continue;
    const plain = await cryptoAdapter.decryptField(
      oldKeys.dek,
      JSON.parse(m.email_enc) as CryptoEnvelope,
      fieldAad(tenantId, m.member_id, 'email'),
    );
    const nextEnv = await cryptoAdapter.encryptField(nextDek, plain, nextVersion, fieldAad(tenantId, m.member_id, 'email'));
    await gate.scoped.updateMemberCiphertext(m.member_id, {
      emailEnc: JSON.stringify(nextEnv),
      emailIv: nextEnv.iv,
      encAlg: nextEnv.alg,
      keyVersion: nextVersion,
      now,
    });
    reencrypted++;
  }

  const ipHash = await ipHashFor(cryptoAdapter, kekBytes, req);
  await gate.scoped.appendAudit({
    at: now,
    actorId: gate.member.member_id,
    actorRole: 'org_admin',
    action: 'tenant.key_rotated',
    targetId: `key-${nextVersion}`,
    ipHash,
    detail: { keyVersion: nextVersion, reencrypted },
  });

  return json({ ok: true, keyVersion: nextVersion, reencrypted });
}

async function handleOrgAdminAudit(req: Request, env: CorpEnv, tenantId: string): Promise<Response> {
  const gate = await requireOrgAdmin(req, env, tenantId);
  if (!gate.ok) return gate.res;
  const rows = await gate.scoped.listAudit(100);
  return json({ ok: true, tenantId, rows });
}

async function handleOrgChallenges(req: Request, env: CorpEnv, tenantId: string): Promise<Response> {
  const player = await resolvePlayer(env, req);
  if (!player) return err(401, 'unauthorized');
  if (!env.CORP_DB) return err(503, 'corporate_connect_unconfigured');
  const access = await checkActiveTenantMember(env, player.playerId, tenantId);
  if (!access.ok) return err(404, 'not_found');
  const scoped = new CorpRegistryDb(env.CORP_DB).scoped(tenantId);
  const rows = await scoped.listTenantShares(50);
  return json({ ok: true, tenantId, shares: rows });
}

/**
 * Main router for /api/org/* (path passed without leading /api).
 */
export async function corporateConnectApi(req: Request, env: CorpEnv, path: string): Promise<Response | null> {
  if (!path.startsWith('/org/') && path !== '/org') return null;

  if ((path === '/org/tenants/otp/start' || path === '/org/bind/start') && req.method === 'POST') {
    return handleOtpStart(req, env);
  }
  if ((path === '/org/tenants/otp/verify' || path === '/org/bind/verify') && req.method === 'POST') {
    return handleOtpVerify(req, env);
  }
  if (path === '/org/me' && req.method === 'GET') {
    return handleGetMe(req, env);
  }
  if (path === '/org/me/export' && req.method === 'GET') {
    return handleExportSelf(req, env);
  }

  let m = /^\/org\/domains\/([^/]+)\/admin-claim$/.exec(path);
  if (m && req.method === 'POST') {
    return handleAdminClaimStart(req, env, m[1]!);
  }
  m = /^\/org\/domains\/([^/]+)\/admin-claim\/([^/]+)\/verify$/.exec(path);
  if (m && req.method === 'POST') {
    return handleAdminClaimVerify(req, env, m[1]!, m[2]!);
  }

  m = /^\/org\/tenants\/([^/]+)\/me$/.exec(path);
  if (m && req.method === 'PATCH') return handlePatchMe(req, env, m[1]!);
  if (m && req.method === 'DELETE') return handleUnlinkSelf(req, env, m[1]!);

  m = /^\/org\/tenants\/([^/]+)\/me\/export$/.exec(path);
  if (m && req.method === 'GET') return handleExportSelf(req, env, m[1]!);

  m = /^\/org\/tenants\/([^/]+)\/members$/.exec(path);
  if (m && req.method === 'GET') return handleOrgAdminMembers(req, env, m[1]!);

  m = /^\/org\/tenants\/([^/]+)\/members\/([^/]+)$/.exec(path);
  if (m && req.method === 'PATCH') return handleOrgAdminPatchMember(req, env, m[1]!, m[2]!);

  m = /^\/org\/tenants\/([^/]+)\/settings$/.exec(path);
  if (m && req.method === 'PATCH') return handleOrgAdminSettings(req, env, m[1]!);

  m = /^\/org\/tenants\/([^/]+)\/audit$/.exec(path);
  if (m && req.method === 'GET') return handleOrgAdminAudit(req, env, m[1]!);

  m = /^\/org\/tenants\/([^/]+)\/challenges$/.exec(path);
  if (m && req.method === 'GET') return handleOrgChallenges(req, env, m[1]!);

  m = /^\/org\/tenants\/([^/]+)\/rotate-key$/.exec(path);
  if (m && req.method === 'POST') return handleOrgAdminRotateKey(req, env, m[1]!);

  return err(404, 'no_such_org_endpoint');
}

export interface GodAuthContext {
  actorId: string;
  actorRole: string;
  canManage: boolean;
  canAudit: boolean;
}

/**
 * God Admin router for /api/god/tenants* (path passed without leading /api/god).
 * Never exposes plaintext emails — only counts, domain status, and masked emails.
 */
export async function corporateGodApi(
  req: Request,
  env: CorpEnv,
  path: string,
  auth: GodAuthContext,
): Promise<Response | null> {
  if (path !== '/tenants' && !path.startsWith('/tenants/')) return null;
  if (!env.CORP_DB) return err(503, 'corporate_connect_unconfigured');

  const registry = new CorpRegistryDb(env.CORP_DB);

  if (path === '/tenants' && req.method === 'POST') {
    if (!auth.canManage) return err(403, 'forbidden');
    const kekBytes = await resolveKek(env);
    if (!kekBytes) return err(503, 'corporate_connect_unconfigured');

    const body = await readBody(req);
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 120) : '';
    if (!displayName) return err(400, 'invalid_display_name');
    const domain = typeof body.domain === 'string' ? normalizeCorporateDomain(body.domain) : null;
    if (!domain) return err(400, 'invalid_domain');

    let seatLimit: number | null = null;
    if (body.seatLimit !== undefined && body.seatLimit !== null && body.seatLimit !== '') {
      const n =
        typeof body.seatLimit === 'string' && /^\d+$/.test(body.seatLimit.trim())
          ? Number(body.seatLimit.trim())
          : body.seatLimit;
      if (typeof n !== 'number' || !Number.isInteger(n) || n <= 0) return err(400, 'invalid_seat_limit');
      seatLimit = n;
    }

    let slug: string;
    if (body.slug !== undefined && body.slug !== null && body.slug !== '') {
      if (typeof body.slug !== 'string') return err(400, 'invalid_slug');
      const ns = normalizeSlug(body.slug);
      if (!ns) return err(400, 'invalid_slug');
      slug = ns;
      if (await registry.findTenantBySlug(slug)) return err(409, 'slug_already_exists');
    } else {
      slug = slugFromDomain(domain);
    }

    if (await registry.findDomain(domain)) return err(409, 'domain_already_exists');

    const now = nowMs(env);
    const cryptoAdapter = getCrypto(env);
    const tenantId = crypto.randomUUID();
    const dek = cryptoAdapter.generateSymmetricKeyBytes();
    const indexKey = cryptoAdapter.generateSymmetricKeyBytes();
    const wrappedDek = await cryptoAdapter.wrapKey(kekBytes, dek, 1, fieldAad(tenantId, 'key-1', 'dek'));
    const wrappedIndexKey = await cryptoAdapter.wrapKey(kekBytes, indexKey, 1, fieldAad(tenantId, 'key-1', 'index_key'));

    try {
      await registry.createGodProvisionedTenant({
        tenant: {
          tenant_id: tenantId,
          slug,
          display_name: displayName,
          status: 'active',
          seat_limit: seatLimit,
          storage_mode: 'shared',
          reverify_days: DEFAULT_REVERIFY_DAYS,
          nickname_policy: 'player_choice',
          brand_json: '{}',
          created_at: now,
          updated_at: now,
        },
        domain: {
          tenant_id: tenantId,
          domain,
          // 001_corporate_connect.sql CHECK allows only 'otp_verified' | 'dns_claimed'; god provenance lives in tenant_audit.
          domain_status: 'otp_verified',
          primary_admin_member_id: null,
          creator_member_id: null,
          otp_verified_at: now,
          dns_claimed_at: null,
          dns_claim_count: 0,
        },
        key: {
          tenant_id: tenantId,
          key_version: 1,
          alg: cryptoAdapter.alg,
          wrapped_dek: JSON.stringify(wrappedDek),
          wrapped_index_key: JSON.stringify(wrappedIndexKey),
          kek_version: KEK_VERSION,
          created_at: now,
          destroyed_at: null,
        },
      });
    } catch (e) {
      if (await registry.findDomain(domain)) return err(409, 'domain_already_exists');
      throw e;
    }

    const ipHash = await ipHashFor(cryptoAdapter, kekBytes, req);
    await registry.scoped(tenantId).appendAudit({
      at: now,
      actorId: auth.actorId,
      actorRole: auth.actorRole,
      action: 'tenant.god_created',
      targetId: tenantId,
      ipHash,
      detail: { domain, slug, seatLimit },
    });

    return json(
      {
        ok: true,
        tenant: {
          tenant_id: tenantId,
          slug,
          display_name: displayName,
          status: 'active',
          seat_limit: seatLimit,
          domain,
          domain_status: 'otp_verified',
          created_at: now,
        },
      },
      201,
    );
  }

  if (path === '/tenants' && req.method === 'GET') {
    if (!auth.canManage && !auth.canAudit) return err(403, 'forbidden');
    const rows = await registry.listTenantsForGod(100);
    return json({ ok: true, tenants: rows });
  }

  let m = /^\/tenants\/([^/]+)$/.exec(path);
  if (m && req.method === 'PATCH') {
    if (!auth.canManage) return err(403, 'forbidden');
    const tenantId = m[1]!;
    const body = await readBody(req);
    const now = nowMs(env);
    const status =
      body.status === 'active' || body.status === 'suspended' || body.status === 'offboarded'
        ? (body.status as TenantStatus)
        : undefined;
    const seatLimit =
      body.seatLimit === null
        ? null
        : typeof body.seatLimit === 'number' && Number.isInteger(body.seatLimit) && body.seatLimit > 0
          ? body.seatLimit
          : undefined;
    const ok = await registry.updateTenantGod(tenantId, { status, seatLimit, now });
    if (!ok) return err(404, 'not_found');

    const scoped = registry.scoped(tenantId);
    if (status === 'offboarded') {
      await scoped.destroyKeys(now);
    }
    const kekBytes = await resolveKek(env);
    const ipHash = kekBytes ? await ipHashFor(getCrypto(env), kekBytes, req) : null;
    await scoped.appendAudit({
      at: now,
      actorId: auth.actorId,
      actorRole: auth.actorRole,
      action: status === 'offboarded' ? 'tenant.offboarded_crypto_shred' : 'tenant.god_updated',
      targetId: tenantId,
      ipHash,
      detail: { ...(status ? { status } : {}), ...(seatLimit !== undefined ? { seatLimit } : {}) },
    });
    return json({ ok: true, tenantId, status, seatLimit });
  }

  m = /^\/tenants\/([^/]+)\/audit$/.exec(path);
  if (m && req.method === 'GET') {
    if (!auth.canAudit && !auth.canManage) return err(403, 'forbidden');
    const rows = await registry.scoped(m[1]!).listAudit(100);
    return json({ ok: true, tenantId: m[1]!, rows });
  }

  return err(404, 'not_found');
}
