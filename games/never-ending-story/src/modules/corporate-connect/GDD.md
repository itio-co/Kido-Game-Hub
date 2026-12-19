# Corporate Connect (`corporate-connect`)

FEATURE-0005 (seed_rev 5, accepted).

## Design summary
- **Data isolation (Option B):** Dedicated `nes-corporate` D1 database (`CORP_DB`) separated from public `nes-game` D1 (`DB`), enforced via `TenantScopedDb` query wrapper (requires verified `tenantId`) + per-tenant 256-bit AES-256-GCM DEK + separate 256-bit HMAC-SHA-256 blind-index key.
- **Crypto-agile & PQC-ready envelope:** `{ v: 1, alg: "A256GCM", kv, iv, ct }` with 96-bit random IV and AAD `tenantId:recordId:field`; 256-bit symmetric keys only; `CryptoAdapter` interface ready for Phase 2 ML-KEM / ML-DSA.
- **Email OTP primary path & multi-org:** 6-digit OTP (10m TTL, single-use, max 5 attempts, uniform anti-enumeration response, 180d re-verify). 1 player can belong to multiple orgs from v1 with distinct opaque `member_id` and `org_nickname`.
- **Optional DNS TXT admin takeover (rev 5):** `_nes-verify.<domain>` TXT claim lets any verified member who controls domain DNS take primary `org_admin` at any time; repeatable, no domain lock, no seat cap, append-only audit + email notice to previous primary admin.
- **Org-scoped challenges:** `shares.visibility = 'tenant'` + `tenant_id`; non-members receive `404` on all share/room/board/run endpoints; org runs carry `runs.tenant_id` and are excluded from public `GET /api/leaderboard`; landing/OG never leak org or player names.
- **Adapters & transit:** `EmailTransport` (Cloudflare Email Service for hosted v1), `DnsResolver` (DoH), `CryptoAdapter`, and `Strict-Transport-Security: max-age=31536000; includeSubDomains` on Worker responses.
- **Gating:** `feature:corporate-connect` (God-only by default, trunk-based) + `tenant:manage` / `tenant:audit` policy actions. Graceful 503 when `CORP_DB` or KEK is unprovisioned.

## Changelog

| Version | Date | Summary |
|---|---|---|
| 0.1.0 | 2026-12-19 | Initial FEATURE-0005 v1 implementation (Option B D1, envelope crypto, Email OTP, multi-org, optional DNS TXT admin takeover, org-scoped shares/runs/leaderboard, PDPA export/unlink, God tenant admin, HSTS). |
