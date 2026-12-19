<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import {
    exportOrgData,
    fetchMyOrgs,
    fetchOrgAudit,
    fetchOrgMembers,
    patchOrgMember,
    startDnsAdminClaim,
    startOrgOtp,
    unlinkFromOrg,
    updateOrgNickname,
    verifyDnsAdminClaim,
    verifyOrgOtp,
    type DnsClaimChallenge,
    type OrgAuditItem,
    type OrgMembership,
    type OrgMemberSummary,
  } from './client';

  let memberships = $state<OrgMembership[]>([]);
  let loading = $state(true);
  let unconfigured = $state(false);
  let email = $state('');
  let otp = $state('');
  let orgNickname = $state('');
  let consent = $state(false);
  let otpSent = $state(false);
  let busy = $state(false);
  let notice = $state('');
  let errorMsg = $state('');
  let nickDrafts = $state<Record<string, string>>({});
  let activeClaim = $state<DnsClaimChallenge | null>(null);
  let managingTenantId = $state<string | null>(null);
  let orgMembers = $state<OrgMemberSummary[]>([]);
  let orgAudit = $state<OrgAuditItem[]>([]);

  async function loadOrgs() {
    loading = true;
    errorMsg = '';
    try {
      const res = await fetchMyOrgs();
      if (res.status === 503 && res.data.error === 'corporate_connect_unconfigured') {
        unconfigured = true;
        memberships = [];
      } else if (res.ok) {
        unconfigured = false;
        memberships = res.data.memberships ?? [];
        const drafts: Record<string, string> = {};
        for (const m of memberships) drafts[m.tenantId] = m.orgNickname;
        nickDrafts = drafts;
      }
    } catch {
      errorMsg = 'network';
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void loadOrgs();
  });

  async function onSendOtp() {
    if (!email.trim()) return;
    busy = true;
    errorMsg = '';
    notice = '';
    try {
      const res = await startOrgOtp(email.trim());
      if (res.status === 503) {
        unconfigured = true;
      } else if (res.ok) {
        otpSent = true;
        notice = t('corp.otpSent');
      } else {
        errorMsg = res.data.error ?? 'error';
      }
    } finally {
      busy = false;
    }
  }

  async function onVerifyOtp() {
    if (!email.trim() || !otp.trim() || !consent) return;
    busy = true;
    errorMsg = '';
    notice = '';
    try {
      const res = await verifyOrgOtp({
        email: email.trim(),
        otp: otp.trim(),
        consent,
        orgNickname: orgNickname.trim() || undefined,
      });
      if (res.ok) {
        notice = t('corp.verified');
        otp = '';
        otpSent = false;
        email = '';
        await loadOrgs();
      } else {
        errorMsg = res.data.error ?? 'error';
      }
    } finally {
      busy = false;
    }
  }

  async function onSaveNick(tenantId: string) {
    const val = (nickDrafts[tenantId] ?? '').trim();
    if (!val) return;
    busy = true;
    try {
      const res = await updateOrgNickname(tenantId, val);
      if (res.ok) await loadOrgs();
      else errorMsg = res.data.error ?? 'error';
    } finally {
      busy = false;
    }
  }

  async function onUnlink(tenantId: string) {
    busy = true;
    try {
      const res = await unlinkFromOrg(tenantId);
      if (res.ok) {
        if (managingTenantId === tenantId) managingTenantId = null;
        await loadOrgs();
      } else {
        errorMsg = res.data.error ?? 'error';
      }
    } finally {
      busy = false;
    }
  }

  async function onExport(tenantId: string) {
    busy = true;
    try {
      const res = await exportOrgData(tenantId);
      if (res.ok) {
        const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nes-org-export-${tenantId.slice(0, 8)}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } finally {
      busy = false;
    }
  }

  async function onStartDns(domain: string) {
    busy = true;
    errorMsg = '';
    try {
      const res = await startDnsAdminClaim(domain);
      if (res.ok && res.data.claimId && res.data.recordName && res.data.txtValue) {
        activeClaim = {
          claimId: res.data.claimId,
          domain,
          recordName: res.data.recordName,
          txtValue: res.data.txtValue,
          expiresAt: res.data.expiresAt ?? 0,
        };
      } else {
        errorMsg = res.data.error ?? 'error';
      }
    } finally {
      busy = false;
    }
  }

  async function onVerifyDns() {
    if (!activeClaim) return;
    busy = true;
    errorMsg = '';
    try {
      const res = await verifyDnsAdminClaim(activeClaim.domain, activeClaim.claimId);
      if (res.ok) {
        notice = t('corp.dnsClaimed');
        activeClaim = null;
        await loadOrgs();
      } else {
        errorMsg = res.data.error ?? 'error';
      }
    } finally {
      busy = false;
    }
  }

  async function onManage(tenantId: string) {
    if (managingTenantId === tenantId) {
      managingTenantId = null;
      return;
    }
    managingTenantId = tenantId;
    const [mRes, aRes] = await Promise.all([fetchOrgMembers(tenantId), fetchOrgAudit(tenantId)]);
    orgMembers = mRes.ok ? (mRes.data.members ?? []) : [];
    orgAudit = aRes.ok ? (aRes.data.rows ?? []) : [];
  }

  async function onPatchMember(tenantId: string, memberId: string, patch: { role?: 'org_admin' | 'org_member'; status?: 'revoked' }) {
    const res = await patchOrgMember(tenantId, memberId, patch);
    if (res.ok) await onManage(tenantId), await onManage(tenantId);
  }
</script>

<section class="cc-root" data-testid="corporate-connect-panel">
  <header class="cc-head">
    <h3 class="cc-title">{t('corp.title')}</h3>
    <p class="cc-sub">{t('corp.subtitle')}</p>
  </header>

  {#if unconfigured}
    <p class="cc-notice">{t('corp.unconfigured')}</p>
  {:else}
    {#if notice}<p class="cc-notice cc-ok">{notice}</p>{/if}
    {#if errorMsg}<p class="cc-notice cc-err">{errorMsg}</p>{/if}

    <div class="cc-card">
      <h4 class="cc-h4">{t('corp.myOrgs')}</h4>
      {#if loading}
        <p class="cc-muted">…</p>
      {:else if memberships.length === 0}
        <p class="cc-muted">{t('corp.empty')}</p>
      {:else}
        <ul class="cc-list">
          {#each memberships as m (m.memberId)}
            <li class="cc-item">
              <div class="cc-item-top">
                <strong class="cc-org-name">{m.displayName}</strong>
                <span class="cc-badge">{t(`corp.role.${m.role}`)}</span>
                {#if m.isPrimaryAdmin}<span class="cc-badge cc-badge-accent">{t('corp.primaryAdmin')}</span>{/if}
                {#if m.domainStatus}<span class="cc-badge">{t(`corp.domainStatus.${m.domainStatus}`)}</span>{/if}
              </div>
              <div class="cc-meta">
                <span>{m.domain ?? ''}</span>
                <span>{m.emailMasked ?? ''}</span>
                <span>{t(`corp.status.${m.status}`)}</span>
              </div>
              <div class="cc-row">
                <input
                  class="cc-input"
                  type="text"
                  maxlength="32"
                  value={nickDrafts[m.tenantId] ?? m.orgNickname}
                  oninput={(e) => (nickDrafts = { ...nickDrafts, [m.tenantId]: (e.currentTarget as HTMLInputElement).value })}
                  aria-label={t('corp.orgNickLabel')}
                />
                <button class="cc-btn" type="button" disabled={busy} onclick={() => onSaveNick(m.tenantId)}>
                  {t('corp.saveNick')}
                </button>
              </div>
              <div class="cc-actions">
                <button class="cc-btn cc-btn-ghost" type="button" disabled={busy} onclick={() => onExport(m.tenantId)}>
                  {t('corp.export')}
                </button>
                {#if m.domain}
                  <button class="cc-btn cc-btn-ghost" type="button" disabled={busy} onclick={() => onStartDns(m.domain!)}>
                    {t('corp.dnsStart')}
                  </button>
                {/if}
                {#if m.role === 'org_admin'}
                  <button class="cc-btn cc-btn-ghost" type="button" disabled={busy} onclick={() => onManage(m.tenantId)}>
                    {t('corp.manageOrg')}
                  </button>
                {/if}
                <button class="cc-btn cc-btn-danger" type="button" disabled={busy} onclick={() => onUnlink(m.tenantId)}>
                  {t('corp.unlink')}
                </button>
              </div>

              {#if managingTenantId === m.tenantId}
                <div class="cc-admin-box">
                  <h5 class="cc-h5">{t('corp.members')} ({orgMembers.length})</h5>
                  <ul class="cc-sublist">
                    {#each orgMembers as mem (mem.memberId)}
                      <li class="cc-subitem">
                        <span>{mem.orgNickname} ({mem.emailMasked ?? '—'}) · {mem.role} · {mem.status}</span>
                        {#if mem.status === 'active'}
                          <span class="cc-inline-btns">
                            <button
                              class="cc-btn cc-btn-xs"
                              type="button"
                              onclick={() => onPatchMember(m.tenantId, mem.memberId, { role: mem.role === 'org_admin' ? 'org_member' : 'org_admin' })}
                            >
                              {mem.role === 'org_admin' ? t('corp.makeMember') : t('corp.makeAdmin')}
                            </button>
                            <button
                              class="cc-btn cc-btn-xs cc-btn-danger"
                              type="button"
                              onclick={() => onPatchMember(m.tenantId, mem.memberId, { status: 'revoked' })}
                            >
                              {t('corp.revoke')}
                            </button>
                          </span>
                        {/if}
                      </li>
                    {/each}
                  </ul>
                  <h5 class="cc-h5">{t('corp.audit')} ({orgAudit.length})</h5>
                  <ul class="cc-sublist">
                    {#each orgAudit.slice(0, 8) as ev (ev.seq)}
                      <li class="cc-subitem"><span>#{ev.seq} {ev.action} ({ev.actor_role})</span></li>
                    {/each}
                  </ul>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    {#if activeClaim}
      <div class="cc-card cc-dns-card">
        <h4 class="cc-h4">{t('corp.dnsTitle')}</h4>
        <p class="cc-muted">{t('corp.dnsHint')}</p>
        <div class="cc-code-line"><strong>TXT</strong> <code>{activeClaim.recordName}</code></div>
        <div class="cc-code-line"><code>{activeClaim.txtValue}</code></div>
        <button class="cc-btn" type="button" disabled={busy} onclick={onVerifyDns}>{t('corp.dnsVerify')}</button>
      </div>
    {/if}

    <div class="cc-card">
      <h4 class="cc-h4">{t('corp.bindTitle')}</h4>
      <label class="cc-label">
        <span>{t('corp.emailLabel')}</span>
        <input
          class="cc-input"
          type="email"
          bind:value={email}
          placeholder={t('corp.emailPlaceholder')}
          autocomplete="email"
        />
      </label>
      <div class="cc-actions">
        <button class="cc-btn" type="button" disabled={busy || !email.trim()} onclick={onSendOtp}>
          {t('corp.sendOtp')}
        </button>
      </div>

      {#if otpSent}
        <div class="cc-otp-box">
          <label class="cc-label">
            <span>{t('corp.otpLabel')}</span>
            <input class="cc-input" type="text" inputmode="numeric" maxlength="6" bind:value={otp} placeholder="123456" />
          </label>
          <label class="cc-label">
            <span>{t('corp.orgNickLabel')}</span>
            <input class="cc-input" type="text" maxlength="32" bind:value={orgNickname} />
          </label>
          <label class="cc-check">
            <input type="checkbox" bind:checked={consent} />
            <span>{t('corp.consent')}</span>
          </label>
          <button
            class="cc-btn"
            type="button"
            disabled={busy || otp.trim().length !== 6 || !consent}
            onclick={onVerifyOtp}
          >
            {t('corp.verifyOtp')}
          </button>
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .cc-root {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    color: var(--ink);
    min-width: 0;
  }
  .cc-head { display: flex; flex-direction: column; gap: 0.25rem; }
  .cc-title { margin: 0; font-size: 1rem; font-weight: 700; }
  .cc-sub, .cc-muted { margin: 0; font-size: 0.85rem; opacity: 0.8; }
  .cc-card {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem;
    border-radius: 0.75rem;
    background: var(--panel);
    border: 1px solid var(--border);
    min-width: 0;
  }
  .cc-h4, .cc-h5 { margin: 0; font-size: 0.9rem; font-weight: 700; }
  .cc-list, .cc-sublist {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  .cc-item {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 0.6rem;
    border-radius: 0.5rem;
    border: 1px solid var(--border);
    min-width: 0;
  }
  .cc-item-top, .cc-meta, .cc-actions, .cc-row, .cc-inline-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .cc-meta { font-size: 0.8rem; opacity: 0.8; }
  .cc-badge {
    font-size: 0.72rem;
    padding: 0.15rem 0.45rem;
    border-radius: 999px;
    border: 1px solid var(--border);
  }
  .cc-badge-accent {
    background: var(--accent);
    color: var(--accent-ink);
    border-color: transparent;
  }
  .cc-label { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.85rem; }
  .cc-input {
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
    padding: 0.45rem 0.6rem;
    border-radius: 0.5rem;
    border: 1px solid var(--border);
    background: var(--bg);
    color: inherit;
    font: inherit;
  }
  .cc-row .cc-input { flex: 1 1 10rem; }
  .cc-btn {
    padding: 0.45rem 0.75rem;
    border-radius: 0.5rem;
    border: 1px solid transparent;
    background: var(--accent);
    color: var(--accent-ink);
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }
  .cc-btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .cc-btn-ghost {
    background: transparent;
    color: inherit;
    border-color: var(--border);
  }
  .cc-btn-danger {
    background: transparent;
    color: var(--danger);
    border-color: var(--danger);
  }
  .cc-btn-xs { padding: 0.2rem 0.45rem; font-size: 0.75rem; }
  .cc-check { display: flex; gap: 0.5rem; align-items: flex-start; font-size: 0.82rem; }
  .cc-otp-box, .cc-admin-box {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding-top: 0.45rem;
    border-top: 1px solid var(--border);
  }
  .cc-subitem {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.35rem;
    font-size: 0.8rem;
  }
  .cc-notice {
    margin: 0;
    padding: 0.5rem 0.65rem;
    border-radius: 0.5rem;
    font-size: 0.84rem;
    border: 1px solid var(--border);
  }
  .cc-err { border-color: var(--danger); color: var(--danger); }
  .cc-code-line { overflow-wrap: anywhere; font-size: 0.82rem; }
</style>
