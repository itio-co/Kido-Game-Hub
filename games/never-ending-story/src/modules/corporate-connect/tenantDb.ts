/**
 * Option B data isolation layer for nes-corporate D1 (FEATURE-0005 §7).
 * - TenantScopedDb binds a verified tenantId at construction; every query filters by tenant_id = this.tenantId.
 * - No cross-tenant query is possible through TenantScopedDb.
 * - CorpRegistryDb handles domain resolution, player-scoped membership listing, OTP staging, rate limits,
 *   and God admin aggregate views (counts + masked emails only, never plaintext PII).
 */

export interface CorpD1Prepared {
  bind(...values: unknown[]): {
    first<T = Record<string, unknown>>(): Promise<T | null>;
    all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
    run(): Promise<{ meta?: { changes?: number } }>;
  };
}

export interface CorpD1Database {
  prepare(sql: string): CorpD1Prepared;
  batch?(statements: Array<{ run(): Promise<{ meta?: { changes?: number } }> }>): Promise<unknown>;
}

export type TenantStatus = 'pending' | 'active' | 'suspended' | 'offboarded';
export type DomainStatus = 'otp_verified' | 'dns_claimed';
export type MemberRole = 'org_admin' | 'org_member';
export type MemberStatus = 'active' | 'revoked' | 'expired';

export interface TenantRow {
  tenant_id: string;
  slug: string;
  display_name: string;
  status: TenantStatus;
  seat_limit: number | null;
  storage_mode: 'shared' | 'dedicated';
  reverify_days: number;
  nickname_policy: string;
  brand_json: string;
  created_at: number;
  updated_at: number;
}

export interface TenantDomainRow {
  tenant_id: string;
  domain: string;
  domain_status: DomainStatus;
  primary_admin_member_id: string | null;
  creator_member_id: string | null;
  otp_verified_at: number;
  dns_claimed_at: number | null;
  dns_claim_count: number;
}

export interface TenantKeyRow {
  tenant_id: string;
  key_version: number;
  alg: string;
  wrapped_dek: string;
  wrapped_index_key: string;
  kek_version: string;
  created_at: number;
  destroyed_at: number | null;
}

export interface TenantMemberRow {
  member_id: string;
  tenant_id: string;
  player_id: string;
  role: MemberRole;
  email_enc: string | null;
  email_iv: string | null;
  enc_alg: string | null;
  key_version: number | null;
  email_bidx: string | null;
  bidx_alg: string | null;
  email_masked: string | null;
  org_nickname: string;
  status: MemberStatus;
  consent_at: number | null;
  verified_at: number | null;
  reverify_due_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface DomainClaimRow {
  claim_id: string;
  tenant_id: string;
  domain: string;
  requester_member_id: string;
  dns_txt_token_hash: string;
  created_at: number;
  expires_at: number;
  completed_at: number | null;
  result: 'pending' | 'completed' | 'expired';
}

export interface TenantAuditRow {
  seq: number;
  at: number;
  tenant_id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  target_id: string | null;
  ip_hash: string | null;
  detail_json: string;
  sig_alg: string | null;
  sig: string | null;
}

export interface TenantShareRow {
  share_code: string;
  room_code: string | null;
  tenant_id: string;
  created_by_member_id: string;
  title: string;
  created_at: number;
}

export interface EmailVerificationRow {
  id: string;
  tenant_id: string | null;
  domain: string;
  player_id: string;
  email_bidx: string;
  email_enc: string | null;
  email_masked: string;
  otp_hash: string;
  purpose: 'bind' | 'create_tenant';
  attempts: number;
  expires_at: number;
  used_at: number | null;
  created_at: number;
}

/**
 * Strictly tenant-scoped database wrapper.
 * Construct only with a server-verified tenantId.
 */
export class TenantScopedDb {
  readonly tenantId: string;
  private readonly db: CorpD1Database;

  constructor(db: CorpD1Database, tenantId: string) {
    if (!tenantId || typeof tenantId !== 'string') throw new Error('tenant_id_required');
    this.db = db;
    this.tenantId = tenantId;
  }

  async getTenant(): Promise<TenantRow | null> {
    return this.db
      .prepare('SELECT * FROM tenants WHERE tenant_id = ?')
      .bind(this.tenantId)
      .first<TenantRow>();
  }

  async updateTenantSettings(patch: {
    displayName?: string;
    reverifyDays?: number;
    nicknamePolicy?: string;
    brandJson?: string;
    now: number;
  }): Promise<void> {
    const cur = await this.getTenant();
    if (!cur) return;
    await this.db
      .prepare(
        `UPDATE tenants
         SET display_name = ?, reverify_days = ?, nickname_policy = ?, brand_json = ?, updated_at = ?
         WHERE tenant_id = ?`,
      )
      .bind(
        patch.displayName ?? cur.display_name,
        patch.reverifyDays ?? cur.reverify_days,
        patch.nicknamePolicy ?? cur.nickname_policy,
        patch.brandJson ?? cur.brand_json,
        patch.now,
        this.tenantId,
      )
      .run();
  }

  async getDomains(): Promise<TenantDomainRow[]> {
    const res = await this.db
      .prepare('SELECT * FROM tenant_domains WHERE tenant_id = ? ORDER BY domain ASC')
      .bind(this.tenantId)
      .all<TenantDomainRow>();
    return res.results ?? [];
  }

  async getDomain(domain: string): Promise<TenantDomainRow | null> {
    return this.db
      .prepare('SELECT * FROM tenant_domains WHERE tenant_id = ? AND domain = ?')
      .bind(this.tenantId, domain)
      .first<TenantDomainRow>();
  }

  async getActiveKey(): Promise<TenantKeyRow | null> {
    return this.db
      .prepare(
        `SELECT * FROM tenant_keys
         WHERE tenant_id = ? AND destroyed_at IS NULL
         ORDER BY key_version DESC LIMIT 1`,
      )
      .bind(this.tenantId)
      .first<TenantKeyRow>();
  }

  async getKeyByVersion(keyVersion: number): Promise<TenantKeyRow | null> {
    return this.db
      .prepare('SELECT * FROM tenant_keys WHERE tenant_id = ? AND key_version = ? AND destroyed_at IS NULL')
      .bind(this.tenantId, keyVersion)
      .first<TenantKeyRow>();
  }

  async insertKey(row: Omit<TenantKeyRow, 'tenant_id' | 'destroyed_at'>): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO tenant_keys (tenant_id, key_version, alg, wrapped_dek, wrapped_index_key, kek_version, created_at, destroyed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .bind(
        this.tenantId,
        row.key_version,
        row.alg,
        row.wrapped_dek,
        row.wrapped_index_key,
        row.kek_version,
        row.created_at,
      )
      .run();
  }

  /** Crypto-shred all keys for this tenant on offboard. */
  async destroyKeys(now: number): Promise<void> {
    await this.db
      .prepare(
        `UPDATE tenant_keys
         SET wrapped_dek = '', wrapped_index_key = '', destroyed_at = ?
         WHERE tenant_id = ? AND destroyed_at IS NULL`,
      )
      .bind(now, this.tenantId)
      .run();
  }

  async getMemberByPlayer(playerId: string): Promise<TenantMemberRow | null> {
    return this.db
      .prepare('SELECT * FROM tenant_members WHERE tenant_id = ? AND player_id = ?')
      .bind(this.tenantId, playerId)
      .first<TenantMemberRow>();
  }

  async getMemberById(memberId: string): Promise<TenantMemberRow | null> {
    return this.db
      .prepare('SELECT * FROM tenant_members WHERE tenant_id = ? AND member_id = ?')
      .bind(this.tenantId, memberId)
      .first<TenantMemberRow>();
  }

  async getMemberByEmailBidx(emailBidx: string): Promise<TenantMemberRow | null> {
    return this.db
      .prepare('SELECT * FROM tenant_members WHERE tenant_id = ? AND email_bidx = ?')
      .bind(this.tenantId, emailBidx)
      .first<TenantMemberRow>();
  }

  async countActiveMembers(): Promise<number> {
    const row = await this.db
      .prepare("SELECT COUNT(*) AS n FROM tenant_members WHERE tenant_id = ? AND status = 'active'")
      .bind(this.tenantId)
      .first<{ n: number }>();
    return Number(row?.n ?? 0);
  }

  async listMembers(limit = 200): Promise<TenantMemberRow[]> {
    const res = await this.db
      .prepare('SELECT * FROM tenant_members WHERE tenant_id = ? ORDER BY created_at ASC LIMIT ?')
      .bind(this.tenantId, Math.min(500, Math.max(1, limit)))
      .all<TenantMemberRow>();
    return res.results ?? [];
  }

  async upsertMember(row: Omit<TenantMemberRow, 'tenant_id'>): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO tenant_members (
           member_id, tenant_id, player_id, role,
           email_enc, email_iv, enc_alg, key_version, email_bidx, bidx_alg, email_masked,
           org_nickname, status, consent_at, verified_at, reverify_due_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id, player_id) DO UPDATE SET
           role = excluded.role,
           email_enc = excluded.email_enc,
           email_iv = excluded.email_iv,
           enc_alg = excluded.enc_alg,
           key_version = excluded.key_version,
           email_bidx = excluded.email_bidx,
           bidx_alg = excluded.bidx_alg,
           email_masked = excluded.email_masked,
           org_nickname = CASE WHEN excluded.org_nickname != '' THEN excluded.org_nickname ELSE tenant_members.org_nickname END,
           status = excluded.status,
           consent_at = COALESCE(excluded.consent_at, tenant_members.consent_at),
           verified_at = excluded.verified_at,
           reverify_due_at = excluded.reverify_due_at,
           updated_at = excluded.updated_at`,
      )
      .bind(
        row.member_id,
        this.tenantId,
        row.player_id,
        row.role,
        row.email_enc,
        row.email_iv,
        row.enc_alg,
        row.key_version,
        row.email_bidx,
        row.bidx_alg,
        row.email_masked,
        row.org_nickname,
        row.status,
        row.consent_at,
        row.verified_at,
        row.reverify_due_at,
        row.created_at,
        row.updated_at,
      )
      .run();
  }

  async updateMemberNickname(memberId: string, orgNickname: string, now: number): Promise<boolean> {
    const res = await this.db
      .prepare('UPDATE tenant_members SET org_nickname = ?, updated_at = ? WHERE tenant_id = ? AND member_id = ?')
      .bind(orgNickname, now, this.tenantId, memberId)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async updateMemberRole(memberId: string, role: MemberRole, now: number): Promise<boolean> {
    const res = await this.db
      .prepare('UPDATE tenant_members SET role = ?, updated_at = ? WHERE tenant_id = ? AND member_id = ?')
      .bind(role, now, this.tenantId, memberId)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async markMemberExpired(memberId: string, now: number): Promise<void> {
    await this.db
      .prepare("UPDATE tenant_members SET status = 'expired', updated_at = ? WHERE tenant_id = ? AND member_id = ? AND status = 'active'")
      .bind(now, this.tenantId, memberId)
      .run();
  }

  /** Revoke/unlink member and immediately erase encrypted email + blind index (PDPA right to erasure). */
  async revokeAndEraseMemberPii(memberId: string, now: number): Promise<boolean> {
    const res = await this.db
      .prepare(
        `UPDATE tenant_members
         SET status = 'revoked',
             email_enc = NULL,
             email_iv = NULL,
             enc_alg = NULL,
             key_version = NULL,
             email_bidx = NULL,
             bidx_alg = NULL,
             email_masked = NULL,
             updated_at = ?
         WHERE tenant_id = ? AND member_id = ?`,
      )
      .bind(now, this.tenantId, memberId)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async updateMemberCiphertext(
    memberId: string,
    enc: { emailEnc: string; emailIv: string; encAlg: string; keyVersion: number; now: number },
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE tenant_members
         SET email_enc = ?, email_iv = ?, enc_alg = ?, key_version = ?, updated_at = ?
         WHERE tenant_id = ? AND member_id = ?`,
      )
      .bind(enc.emailEnc, enc.emailIv, enc.encAlg, enc.keyVersion, enc.now, this.tenantId, memberId)
      .run();
  }

  async insertDomainClaim(row: Omit<DomainClaimRow, 'tenant_id' | 'completed_at' | 'result'>): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO tenant_domain_claims (claim_id, tenant_id, domain, requester_member_id, dns_txt_token_hash, created_at, expires_at, completed_at, result)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'pending')`,
      )
      .bind(row.claim_id, this.tenantId, row.domain, row.requester_member_id, row.dns_txt_token_hash, row.created_at, row.expires_at)
      .run();
  }

  async getDomainClaim(claimId: string, domain: string): Promise<DomainClaimRow | null> {
    return this.db
      .prepare('SELECT * FROM tenant_domain_claims WHERE tenant_id = ? AND domain = ? AND claim_id = ?')
      .bind(this.tenantId, domain, claimId)
      .first<DomainClaimRow>();
  }

  async completeDomainClaim(claimId: string, domain: string, newPrimaryMemberId: string, now: number): Promise<void> {
    await this.db
      .prepare("UPDATE tenant_domain_claims SET result = 'completed', completed_at = ? WHERE tenant_id = ? AND claim_id = ?")
      .bind(now, this.tenantId, claimId)
      .run();
    await this.db
      .prepare(
        `UPDATE tenant_domains
         SET domain_status = 'dns_claimed',
             primary_admin_member_id = ?,
             dns_claimed_at = ?,
             dns_claim_count = dns_claim_count + 1
         WHERE tenant_id = ? AND domain = ?`,
      )
      .bind(newPrimaryMemberId, now, this.tenantId, domain)
      .run();
    await this.db
      .prepare("UPDATE tenant_members SET role = 'org_admin', updated_at = ? WHERE tenant_id = ? AND member_id = ?")
      .bind(now, this.tenantId, newPrimaryMemberId)
      .run();
  }

  async expireDomainClaim(claimId: string): Promise<void> {
    await this.db
      .prepare("UPDATE tenant_domain_claims SET result = 'expired' WHERE tenant_id = ? AND claim_id = ? AND result = 'pending'")
      .bind(this.tenantId, claimId)
      .run();
  }

  async appendAudit(entry: {
    at: number;
    actorId: string;
    actorRole: string;
    action: string;
    targetId?: string | null;
    ipHash?: string | null;
    detail?: Record<string, unknown>;
  }): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO tenant_audit (at, tenant_id, actor_id, actor_role, action, target_id, ip_hash, detail_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        entry.at,
        this.tenantId,
        entry.actorId,
        entry.actorRole,
        entry.action,
        entry.targetId ?? null,
        entry.ipHash ?? null,
        JSON.stringify(entry.detail ?? {}),
      )
      .run();
  }

  async listAudit(limit = 100): Promise<TenantAuditRow[]> {
    const res = await this.db
      .prepare('SELECT * FROM tenant_audit WHERE tenant_id = ? ORDER BY seq DESC LIMIT ?')
      .bind(this.tenantId, Math.min(500, Math.max(1, limit)))
      .all<TenantAuditRow>();
    return res.results ?? [];
  }

  async recordTenantShare(row: Omit<TenantShareRow, 'tenant_id'>): Promise<void> {
    await this.db
      .prepare(
        `INSERT OR REPLACE INTO tenant_shares (share_code, room_code, tenant_id, created_by_member_id, title, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(row.share_code, row.room_code, this.tenantId, row.created_by_member_id, row.title, row.created_at)
      .run();
  }

  async listTenantShares(limit = 50): Promise<TenantShareRow[]> {
    const res = await this.db
      .prepare('SELECT * FROM tenant_shares WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?')
      .bind(this.tenantId, Math.min(200, Math.max(1, limit)))
      .all<TenantShareRow>();
    return res.results ?? [];
  }
}

/**
 * Registry / cross-tenant lookup helper (domain lookup, player's own memberships, OTP staging, God aggregate views).
 */
export class CorpRegistryDb {
  private readonly db: CorpD1Database;

  constructor(db: CorpD1Database) {
    this.db = db;
  }

  scoped(tenantId: string): TenantScopedDb {
    return new TenantScopedDb(this.db, tenantId);
  }

  async findDomain(domain: string): Promise<TenantDomainRow | null> {
    return this.db
      .prepare('SELECT * FROM tenant_domains WHERE domain = ?')
      .bind(domain.toLowerCase())
      .first<TenantDomainRow>();
  }

  async findTenantBySlug(slug: string): Promise<{ tenant_id: string } | null> {
    return this.db.prepare('SELECT tenant_id FROM tenants WHERE slug = ?').bind(slug).first<{ tenant_id: string }>();
  }

  /** God-provisioned tenant (no creator member yet): tenant + wrapped DEK/index key + domain. */
  async createGodProvisionedTenant(args: {
    tenant: TenantRow;
    domain: TenantDomainRow;
    key: TenantKeyRow;
  }): Promise<void> {
    const stmts = [
      this.db
        .prepare(
          `INSERT INTO tenants (tenant_id, slug, display_name, status, seat_limit, storage_mode, reverify_days, nickname_policy, brand_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          args.tenant.tenant_id, args.tenant.slug, args.tenant.display_name, args.tenant.status, args.tenant.seat_limit,
          args.tenant.storage_mode, args.tenant.reverify_days, args.tenant.nickname_policy, args.tenant.brand_json,
          args.tenant.created_at, args.tenant.updated_at,
        ),
      this.db
        .prepare(
          `INSERT INTO tenant_keys (tenant_id, key_version, alg, wrapped_dek, wrapped_index_key, kek_version, created_at, destroyed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
        )
        .bind(
          args.key.tenant_id, args.key.key_version, args.key.alg, args.key.wrapped_dek, args.key.wrapped_index_key,
          args.key.kek_version, args.key.created_at,
        ),
      this.db
        .prepare(
          `INSERT INTO tenant_domains (tenant_id, domain, domain_status, primary_admin_member_id, creator_member_id, otp_verified_at, dns_claimed_at, dns_claim_count)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          args.domain.tenant_id, args.domain.domain, args.domain.domain_status, args.domain.primary_admin_member_id,
          args.domain.creator_member_id, args.domain.otp_verified_at, args.domain.dns_claimed_at, args.domain.dns_claim_count,
        ),
    ];
    if (this.db.batch) {
      await this.db.batch(stmts);
      return;
    }
    for (const st of stmts) await st.run();
  }

  async createTenantWithDomain(args: {
    tenant: TenantRow;
    domain: TenantDomainRow;
    key: TenantKeyRow;
    creator: TenantMemberRow;
  }): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO tenants (tenant_id, slug, display_name, status, seat_limit, storage_mode, reverify_days, nickname_policy, brand_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        args.tenant.tenant_id,
        args.tenant.slug,
        args.tenant.display_name,
        args.tenant.status,
        args.tenant.seat_limit,
        args.tenant.storage_mode,
        args.tenant.reverify_days,
        args.tenant.nickname_policy,
        args.tenant.brand_json,
        args.tenant.created_at,
        args.tenant.updated_at,
      )
      .run();

    await this.db
      .prepare(
        `INSERT INTO tenant_keys (tenant_id, key_version, alg, wrapped_dek, wrapped_index_key, kek_version, created_at, destroyed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .bind(
        args.key.tenant_id,
        args.key.key_version,
        args.key.alg,
        args.key.wrapped_dek,
        args.key.wrapped_index_key,
        args.key.kek_version,
        args.key.created_at,
      )
      .run();

    await this.db
      .prepare(
        `INSERT INTO tenant_domains (tenant_id, domain, domain_status, primary_admin_member_id, creator_member_id, otp_verified_at, dns_claimed_at, dns_claim_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        args.domain.tenant_id,
        args.domain.domain,
        args.domain.domain_status,
        args.domain.primary_admin_member_id,
        args.domain.creator_member_id,
        args.domain.otp_verified_at,
        args.domain.dns_claimed_at,
        args.domain.dns_claim_count,
      )
      .run();

    await this.scoped(args.tenant.tenant_id).upsertMember({
      member_id: args.creator.member_id,
      player_id: args.creator.player_id,
      role: args.creator.role,
      email_enc: args.creator.email_enc,
      email_iv: args.creator.email_iv,
      enc_alg: args.creator.enc_alg,
      key_version: args.creator.key_version,
      email_bidx: args.creator.email_bidx,
      bidx_alg: args.creator.bidx_alg,
      email_masked: args.creator.email_masked,
      org_nickname: args.creator.org_nickname,
      status: args.creator.status,
      consent_at: args.creator.consent_at,
      verified_at: args.creator.verified_at,
      reverify_due_at: args.creator.reverify_due_at,
      created_at: args.creator.created_at,
      updated_at: args.creator.updated_at,
    });
  }

  async listPlayerMemberships(playerId: string): Promise<
    Array<
      TenantMemberRow & {
        slug: string;
        display_name: string;
        tenant_status: TenantStatus;
        domain: string | null;
        domain_status: DomainStatus | null;
        primary_admin_member_id: string | null;
        reverify_days: number;
      }
    >
  > {
    const res = await this.db
      .prepare(
        `SELECT m.*, t.slug, t.display_name, t.status AS tenant_status, t.reverify_days,
                d.domain, d.domain_status, d.primary_admin_member_id
         FROM tenant_members m
         JOIN tenants t ON t.tenant_id = m.tenant_id
         LEFT JOIN tenant_domains d ON d.tenant_id = m.tenant_id
         WHERE m.player_id = ? AND m.status != 'revoked'
         ORDER BY m.created_at DESC`,
      )
      .bind(playerId)
      .all<
        TenantMemberRow & {
          slug: string;
          display_name: string;
          tenant_status: TenantStatus;
          domain: string | null;
          domain_status: DomainStatus | null;
          primary_admin_member_id: string | null;
          reverify_days: number;
        }
      >();
    return res.results ?? [];
  }

  async insertEmailVerification(row: EmailVerificationRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO email_verifications (id, tenant_id, domain, player_id, email_bidx, email_enc, email_masked, otp_hash, purpose, attempts, expires_at, used_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        row.id,
        row.tenant_id,
        row.domain,
        row.player_id,
        row.email_bidx,
        row.email_enc,
        row.email_masked,
        row.otp_hash,
        row.purpose,
        row.attempts,
        row.expires_at,
        row.used_at,
        row.created_at,
      )
      .run();
  }

  async latestPendingVerification(playerId: string, domain: string): Promise<EmailVerificationRow | null> {
    return this.db
      .prepare(
        `SELECT * FROM email_verifications
         WHERE player_id = ? AND domain = ? AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(playerId, domain)
      .first<EmailVerificationRow>();
  }

  async incrementVerificationAttempts(id: string): Promise<void> {
    await this.db
      .prepare('UPDATE email_verifications SET attempts = attempts + 1 WHERE id = ?')
      .bind(id)
      .run();
  }

  async markVerificationUsed(id: string, now: number): Promise<void> {
    await this.db
      .prepare('UPDATE email_verifications SET used_at = ? WHERE id = ?')
      .bind(now, id)
      .run();
  }

  async checkAndBumpRateLimit(
    scopeKey: string,
    maxCount: number,
    windowMs: number,
    now: number,
  ): Promise<{ allowed: boolean; retryAfterMs: number }> {
    const row = await this.db
      .prepare('SELECT count, window_start, locked_until FROM corp_rate_limits WHERE scope_key = ?')
      .bind(scopeKey)
      .first<{ count: number; window_start: number; locked_until: number | null }>();
    if (row?.locked_until && row.locked_until > now) {
      return { allowed: false, retryAfterMs: row.locked_until - now };
    }
    if (!row || now - row.window_start >= windowMs) {
      await this.db
        .prepare(
          `INSERT INTO corp_rate_limits (scope_key, count, window_start, locked_until)
           VALUES (?, 1, ?, NULL)
           ON CONFLICT(scope_key) DO UPDATE SET count = 1, window_start = excluded.window_start, locked_until = NULL`,
        )
        .bind(scopeKey, now)
        .run();
      return { allowed: true, retryAfterMs: 0 };
    }
    const next = row.count + 1;
    if (next > maxCount) {
      const lockUntil = row.window_start + windowMs;
      await this.db
        .prepare('UPDATE corp_rate_limits SET count = ?, locked_until = ? WHERE scope_key = ?')
        .bind(next, lockUntil, scopeKey)
        .run();
      return { allowed: false, retryAfterMs: Math.max(1000, lockUntil - now) };
    }
    await this.db
      .prepare('UPDATE corp_rate_limits SET count = ? WHERE scope_key = ?')
      .bind(next, scopeKey)
      .run();
    return { allowed: true, retryAfterMs: 0 };
  }

  /** God admin overview: aggregate counts + masked primary admin email only (never plaintext PII). */
  async listTenantsForGod(limit = 100): Promise<
    Array<
      TenantRow & {
        domain: string | null;
        domain_status: DomainStatus | null;
        dns_claim_count: number;
        active_members: number;
        primary_admin_email_masked: string | null;
      }
    >
  > {
    const res = await this.db
      .prepare(
        `SELECT t.*,
                d.domain,
                d.domain_status,
                COALESCE(d.dns_claim_count, 0) AS dns_claim_count,
                (SELECT COUNT(*) FROM tenant_members m WHERE m.tenant_id = t.tenant_id AND m.status = 'active') AS active_members,
                (SELECT m2.email_masked FROM tenant_members m2 WHERE m2.tenant_id = t.tenant_id AND m2.member_id = d.primary_admin_member_id LIMIT 1) AS primary_admin_email_masked
         FROM tenants t
         LEFT JOIN tenant_domains d ON d.tenant_id = t.tenant_id
         ORDER BY t.created_at DESC
         LIMIT ?`,
      )
      .bind(Math.min(200, Math.max(1, limit)))
      .all<
        TenantRow & {
          domain: string | null;
          domain_status: DomainStatus | null;
          dns_claim_count: number;
          active_members: number;
          primary_admin_email_masked: string | null;
        }
      >();
    return res.results ?? [];
  }

  async updateTenantGod(
    tenantId: string,
    patch: { status?: TenantStatus; seatLimit?: number | null; now: number },
  ): Promise<boolean> {
    const cur = await this.scoped(tenantId).getTenant();
    if (!cur) return false;
    const status = patch.status ?? cur.status;
    const seatLimit = patch.seatLimit !== undefined ? patch.seatLimit : cur.seat_limit;
    const res = await this.db
      .prepare('UPDATE tenants SET status = ?, seat_limit = ?, updated_at = ? WHERE tenant_id = ?')
      .bind(status, seatLimit, patch.now, tenantId)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }
}
