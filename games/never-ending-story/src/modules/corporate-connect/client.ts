/**
 * Client API helpers for Corporate Connect (FEATURE-0005).
 * Sends email/OTP only in POST JSON body over TLS, never in URL query params.
 */
import { appBase } from '../../lib/deployment';
import { playerAuthHeaders } from '../../lib/cloudSync';

export interface OrgMembership {
  memberId: string;
  tenantId: string;
  slug: string;
  displayName: string;
  tenantStatus: 'pending' | 'active' | 'suspended' | 'offboarded';
  domain: string | null;
  domainStatus: 'otp_verified' | 'dns_claimed' | null;
  role: 'org_admin' | 'org_member';
  isPrimaryAdmin: boolean;
  orgNickname: string;
  emailMasked: string | null;
  status: 'active' | 'revoked' | 'expired';
  verifiedAt: number | null;
  reverifyDueAt: number | null;
  reverifyDays: number;
}

export interface OrgMemberSummary {
  memberId: string;
  role: 'org_admin' | 'org_member';
  isPrimaryAdmin: boolean;
  orgNickname: string;
  emailMasked: string | null;
  status: 'active' | 'revoked' | 'expired';
  verifiedAt: number | null;
  reverifyDueAt: number | null;
}

export interface OrgAuditItem {
  seq: number;
  at: number;
  actor_id: string;
  actor_role: string;
  action: string;
  target_id: string | null;
  detail_json: string;
}

export interface OrgShareItem {
  share_code: string;
  room_code: string | null;
  title: string;
  created_at: number;
}

export interface DnsClaimChallenge {
  claimId: string;
  domain: string;
  recordName: string;
  txtValue: string;
  expiresAt: number;
}

export interface GodTenantSummary {
  tenant_id: string;
  slug: string;
  display_name: string;
  status: 'pending' | 'active' | 'suspended' | 'offboarded';
  seat_limit: number | null;
  storage_mode: 'shared' | 'dedicated';
  reverify_days: number;
  domain: string | null;
  domain_status: 'otp_verified' | 'dns_claimed' | null;
  dns_claim_count: number;
  active_members: number;
  primary_admin_email_masked: string | null;
  created_at: number;
}

function orgApiUrl(path: string): string {
  return new URL(`api/org/${path.replace(/^\//, '')}`, `${location.origin}${appBase()}/`).href;
}

function godTenantsUrl(path: string): string {
  return new URL(`api/god/${path.replace(/^\//, '')}`, `${location.origin}${appBase()}/`).href;
}

async function reqJson<T>(url: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const auth = playerAuthHeaders();
  const headers: Record<string, string> = {
    ...(init.body ? { 'content-type': 'application/json' } : {}),
    ...(auth.authorization ? { authorization: auth.authorization } : {}),
  };
  const res = await fetch(url, { ...init, credentials: 'same-origin', headers });
  let data = {} as T & { error?: string };
  try {
    data = (await res.json()) as T & { error?: string };
  } catch {
    /* non-JSON */
  }
  return { ok: res.ok, status: res.status, data };
}

export async function fetchMyOrgs() {
  return reqJson<{ ok: boolean; memberships?: OrgMembership[] }>(orgApiUrl('me'));
}

export async function startOrgOtp(email: string) {
  return reqJson<{ ok: boolean; message?: string }>(orgApiUrl('tenants/otp/start'), {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function verifyOrgOtp(input: {
  email: string;
  otp: string;
  consent: boolean;
  orgNickname?: string;
  displayName?: string;
}) {
  return reqJson<{ ok: boolean; createdTenant?: boolean; membership?: OrgMembership }>(
    orgApiUrl('tenants/otp/verify'),
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export async function updateOrgNickname(tenantId: string, orgNickname: string) {
  return reqJson<{ ok: boolean; orgNickname?: string }>(
    orgApiUrl(`tenants/${encodeURIComponent(tenantId)}/me`),
    { method: 'PATCH', body: JSON.stringify({ orgNickname }) },
  );
}

export async function unlinkFromOrg(tenantId: string) {
  return reqJson<{ ok: boolean; erased?: boolean }>(
    orgApiUrl(`tenants/${encodeURIComponent(tenantId)}/me`),
    { method: 'DELETE' },
  );
}

export async function exportOrgData(tenantId?: string) {
  const path = tenantId ? `tenants/${encodeURIComponent(tenantId)}/me/export` : 'me/export';
  return reqJson<{ ok: boolean; exportedAt?: number; memberships?: unknown[] }>(orgApiUrl(path));
}

export async function startDnsAdminClaim(domain: string) {
  return reqJson<{ ok: boolean } & Partial<DnsClaimChallenge>>(
    orgApiUrl(`domains/${encodeURIComponent(domain)}/admin-claim`),
    { method: 'POST', body: '{}' },
  );
}

export async function verifyDnsAdminClaim(domain: string, claimId: string) {
  return reqJson<{ ok: boolean; domainStatus?: string; primaryAdminMemberId?: string }>(
    orgApiUrl(`domains/${encodeURIComponent(domain)}/admin-claim/${encodeURIComponent(claimId)}/verify`),
    { method: 'POST', body: '{}' },
  );
}

export async function fetchOrgMembers(tenantId: string) {
  return reqJson<{ ok: boolean; members?: OrgMemberSummary[] }>(
    orgApiUrl(`tenants/${encodeURIComponent(tenantId)}/members`),
  );
}

export async function patchOrgMember(tenantId: string, memberId: string, patch: { role?: 'org_admin' | 'org_member'; status?: 'revoked' }) {
  return reqJson<{ ok: boolean }>(
    orgApiUrl(`tenants/${encodeURIComponent(tenantId)}/members/${encodeURIComponent(memberId)}`),
    { method: 'PATCH', body: JSON.stringify(patch) },
  );
}

export async function fetchOrgAudit(tenantId: string) {
  return reqJson<{ ok: boolean; rows?: OrgAuditItem[] }>(
    orgApiUrl(`tenants/${encodeURIComponent(tenantId)}/audit`),
  );
}

export async function fetchOrgChallenges(tenantId: string) {
  return reqJson<{ ok: boolean; shares?: OrgShareItem[] }>(
    orgApiUrl(`tenants/${encodeURIComponent(tenantId)}/challenges`),
  );
}

export async function fetchGodTenants() {
  return reqJson<{ ok: boolean; tenants?: GodTenantSummary[] }>(godTenantsUrl('tenants'));
}

export async function createGodTenant(input: { displayName: string; domain: string; seatLimit?: number | null; slug?: string }) {
  return reqJson<{ ok: boolean; tenant?: GodTenantSummary & { created_at?: number } }>(godTenantsUrl('tenants'), {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function patchGodTenant(tenantId: string, patch: { status?: 'active' | 'suspended' | 'offboarded'; seatLimit?: number | null }) {
  return reqJson<{ ok: boolean }>(godTenantsUrl(`tenants/${encodeURIComponent(tenantId)}`), {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function fetchGodTenantAudit(tenantId: string) {
  return reqJson<{ ok: boolean; rows?: OrgAuditItem[] }>(godTenantsUrl(`tenants/${encodeURIComponent(tenantId)}/audit`));
}
