-- FEATURE-0005 Corporate Connect: opaque tenant scope columns on main nes-game D1.
-- Main DB stores only opaque visibility + tenant_id (no org names or PII).

ALTER TABLE shares ADD COLUMN visibility TEXT NOT NULL DEFAULT 'link';
ALTER TABLE shares ADD COLUMN tenant_id TEXT;
CREATE INDEX IF NOT EXISTS idx_shares_tenant ON shares(tenant_id) WHERE tenant_id IS NOT NULL;

ALTER TABLE runs ADD COLUMN tenant_id TEXT;
CREATE INDEX IF NOT EXISTS idx_runs_tenant ON runs(tenant_id) WHERE tenant_id IS NOT NULL;
