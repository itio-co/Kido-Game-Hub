-- FEATURE-0005 Corporate Connect: separate nes-corporate D1 database (Option B).
-- Apply to the dedicated nes-corporate D1 database (binding CORP_DB) at provisioning/release.
-- Every tenant table carries tenant_id and is accessed only through TenantScopedDb.

CREATE TABLE IF NOT EXISTS tenants (
  tenant_id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','suspended','offboarded')),
  seat_limit INTEGER,
  storage_mode TEXT NOT NULL DEFAULT 'shared' CHECK (storage_mode IN ('shared','dedicated')),
  reverify_days INTEGER NOT NULL DEFAULT 180,
  nickname_policy TEXT NOT NULL DEFAULT 'player_choice',
  brand_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tenant_domains (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  domain TEXT NOT NULL UNIQUE,
  domain_status TEXT NOT NULL DEFAULT 'otp_verified' CHECK (domain_status IN ('otp_verified','dns_claimed')),
  primary_admin_member_id TEXT,
  creator_member_id TEXT,
  otp_verified_at INTEGER NOT NULL,
  dns_claimed_at INTEGER,
  dns_claim_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, domain)
);

CREATE TABLE IF NOT EXISTS tenant_domain_claims (
  claim_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  domain TEXT NOT NULL,
  requester_member_id TEXT NOT NULL,
  dns_txt_token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  completed_at INTEGER,
  result TEXT NOT NULL DEFAULT 'pending' CHECK (result IN ('pending','completed','expired'))
);
CREATE INDEX IF NOT EXISTS idx_tdc_tenant_domain ON tenant_domain_claims(tenant_id, domain, result);

CREATE TABLE IF NOT EXISTS tenant_keys (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  key_version INTEGER NOT NULL,
  alg TEXT NOT NULL DEFAULT 'A256GCM',
  wrapped_dek TEXT NOT NULL,
  wrapped_index_key TEXT NOT NULL,
  kek_version TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  destroyed_at INTEGER,
  PRIMARY KEY (tenant_id, key_version)
);

CREATE TABLE IF NOT EXISTS tenant_members (
  member_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  player_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'org_member' CHECK (role IN ('org_admin','org_member')),
  email_enc TEXT,
  email_iv TEXT,
  enc_alg TEXT,
  key_version INTEGER,
  email_bidx TEXT,
  bidx_alg TEXT,
  email_masked TEXT,
  org_nickname TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked','expired')),
  consent_at INTEGER,
  verified_at INTEGER,
  reverify_due_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (tenant_id, player_id),
  UNIQUE (tenant_id, email_bidx)
);
CREATE INDEX IF NOT EXISTS idx_tm_player ON tenant_members(player_id, status);
CREATE INDEX IF NOT EXISTS idx_tm_tenant_status ON tenant_members(tenant_id, status);

CREATE TABLE IF NOT EXISTS email_verifications (
  id TEXT PRIMARY KEY,
  tenant_id TEXT,
  domain TEXT NOT NULL,
  player_id TEXT NOT NULL,
  email_bidx TEXT NOT NULL,
  email_enc TEXT,
  email_masked TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'bind' CHECK (purpose IN ('bind','create_tenant')),
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ev_player_domain ON email_verifications(player_id, domain, used_at);
CREATE INDEX IF NOT EXISTS idx_ev_expires ON email_verifications(expires_at);

CREATE TABLE IF NOT EXISTS corp_rate_limits (
  scope_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  locked_until INTEGER
);

CREATE TABLE IF NOT EXISTS tenant_audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  tenant_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT,
  ip_hash TEXT,
  detail_json TEXT NOT NULL DEFAULT '{}',
  sig_alg TEXT,
  sig TEXT
);
CREATE INDEX IF NOT EXISTS idx_ta_tenant_seq ON tenant_audit(tenant_id, seq DESC);

-- Append-only enforcement on tenant_audit
CREATE TRIGGER IF NOT EXISTS trg_tenant_audit_no_update
BEFORE UPDATE ON tenant_audit
BEGIN
  SELECT RAISE(ABORT, 'tenant_audit is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_audit_no_delete
BEFORE DELETE ON tenant_audit
BEGIN
  SELECT RAISE(ABORT, 'tenant_audit is append-only');
END;

CREATE TABLE IF NOT EXISTS tenant_shares (
  share_code TEXT PRIMARY KEY,
  room_code TEXT,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  created_by_member_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ts_tenant ON tenant_shares(tenant_id, created_at DESC);
