<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import {
    fetchGodTenantAudit,
    createGodTenant,
    fetchGodTenants,
    patchGodTenant,
    type GodTenantSummary,
    type OrgAuditItem,
  } from './client';

  let tenants = $state<GodTenantSummary[]>([]);
  let loading = $state(true);
  let unconfigured = $state(false);
  let errorMsg = $state('');
  let auditFor = $state<string | null>(null);
  let auditRows = $state<OrgAuditItem[]>([]);
  let showAdd = $state(false);
  let addName = $state('');
  let addDomain = $state('');
  let addSeatLimit = $state('');
  let addBusy = $state(false);
  let addError = $state('');
  let addOk = $state(false);

  function addErrorText(code: string): string {
    const key = 'corp.admin.err.' + code;
    const txt = t(key);
    return txt && txt !== key ? txt : code;
  }

  function resetAdd() {
    addName = '';
    addDomain = '';
    addSeatLimit = '';
    addError = '';
  }

  function toggleAdd() {
    showAdd = !showAdd;
    addOk = false;
    if (!showAdd) resetAdd();
  }

  async function submitAdd(ev: Event) {
    ev.preventDefault();
    addError = '';
    addOk = false;
    const displayName = addName.trim();
    const domain = addDomain.trim().toLowerCase();
    const seatRaw = String(addSeatLimit ?? '').trim();
    if (!displayName) {
      addError = addErrorText('invalid_display_name');
      return;
    }
    if (!domain || domain.includes('@') || !domain.includes('.')) {
      addError = addErrorText('invalid_domain');
      return;
    }
    let seatLimit: number | null = null;
    if (seatRaw) {
      const n = Number(seatRaw);
      if (!Number.isInteger(n) || n <= 0) {
        addError = addErrorText('invalid_seat_limit');
        return;
      }
      seatLimit = n;
    }
    addBusy = true;
    try {
      const res = await createGodTenant({ displayName, domain, seatLimit });
      if (res.ok) {
        showAdd = false;
        resetAdd();
        addOk = true;
        await load();
      } else {
        addError = addErrorText(res.data.error ?? 'HTTP ' + res.status);
      }
    } catch {
      addError = 'network';
    } finally {
      addBusy = false;
    }
  }

  async function load() {
    loading = true;
    errorMsg = '';
    try {
      const res = await fetchGodTenants();
      if (res.status === 503 && res.data.error === 'corporate_connect_unconfigured') {
        unconfigured = true;
        tenants = [];
      } else if (res.ok) {
        unconfigured = false;
        tenants = res.data.tenants ?? [];
      } else {
        errorMsg = res.data.error ?? `HTTP ${res.status}`;
      }
    } catch {
      errorMsg = 'network';
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
  });

  async function setStatus(tenantId: string, status: 'active' | 'suspended' | 'offboarded') {
    const res = await patchGodTenant(tenantId, { status });
    if (res.ok) await load();
    else errorMsg = res.data.error ?? 'error';
  }

  async function toggleAudit(tenantId: string) {
    if (auditFor === tenantId) {
      auditFor = null;
      return;
    }
    auditFor = tenantId;
    const res = await fetchGodTenantAudit(tenantId);
    auditRows = res.ok ? (res.data.rows ?? []) : [];
  }
</script>

<section class="cc-admin" data-testid="god-corporate-admin">
  <header class="cc-admin-head">
    <div class="cc-admin-headrow">
      <h2 class="cc-admin-title">{t('corp.admin.title')}</h2>
      {#if !unconfigured}
        <button
          class="cc-admin-btn cc-admin-primary"
          type="button"
          data-testid="god-add-tenant-btn"
          aria-expanded={showAdd}
          onclick={toggleAdd}
        >
          {showAdd ? t('corp.admin.cancel') : '+ ' + t('corp.admin.add')}
        </button>
      {/if}
    </div>
    <p class="cc-admin-sub">{t('corp.admin.subtitle')}</p>
  </header>

  {#if showAdd && !unconfigured}
    <form class="cc-admin-form" data-testid="god-add-tenant-form" onsubmit={submitAdd} novalidate>
      <strong>{t('corp.admin.addTitle')}</strong>
      <label class="cc-admin-field">
        <span>{t('corp.admin.displayName')}</span>
        <input class="cc-admin-input" type="text" bind:value={addName} placeholder={t('corp.admin.displayNamePh')} maxlength="120" data-testid="god-add-tenant-name" />
      </label>
      <label class="cc-admin-field">
        <span>{t('corp.admin.domain')}</span>
        <input class="cc-admin-input" type="text" bind:value={addDomain} placeholder={t('corp.admin.domainPh')} autocapitalize="off" spellcheck="false" data-testid="god-add-tenant-domain" />
      </label>
      <label class="cc-admin-field">
        <span>{t('corp.admin.seatLimit')}</span>
        <input class="cc-admin-input" type="number" min="1" step="1" inputmode="numeric" bind:value={addSeatLimit} data-testid="god-add-tenant-seats" />
      </label>
      {#if addError}
        <p class="cc-admin-note cc-admin-err" role="alert" data-testid="god-add-tenant-error">{addError}</p>
      {/if}
      <div class="cc-admin-actions">
        <button class="cc-admin-btn cc-admin-primary" type="submit" disabled={addBusy} data-testid="god-add-tenant-submit">
          {t('corp.admin.create')}
        </button>
        <button class="cc-admin-btn" type="button" onclick={toggleAdd}>{t('corp.admin.cancel')}</button>
      </div>
    </form>
  {/if}
  {#if addOk}
    <p class="cc-admin-note" role="status">{t('corp.admin.created')}</p>
  {/if}

  {#if unconfigured}
    <p class="cc-admin-note">{t('corp.unconfigured')}</p>
  {:else if errorMsg}
    <p class="cc-admin-note cc-admin-err">{errorMsg}</p>
  {:else if loading}
    <p class="cc-admin-sub">…</p>
  {:else if tenants.length === 0}
    <p class="cc-admin-sub">{t('corp.admin.noTenants')}</p>
  {:else}
    <ul class="cc-admin-list">
      {#each tenants as tn (tn.tenant_id)}
        <li class="cc-admin-card">
          <div class="cc-admin-top">
            <strong>{tn.display_name}</strong>
            <span class="cc-admin-pill">{tn.domain ?? tn.slug}</span>
            <span class="cc-admin-pill">{tn.status}</span>
            {#if tn.domain_status}<span class="cc-admin-pill">{tn.domain_status}</span>{/if}
          </div>
          <div class="cc-admin-meta">
            <span>{t('corp.admin.activeMembers')}: {tn.active_members}{tn.seat_limit ? ` / ${tn.seat_limit}` : ''}</span>
            <span>{t('corp.admin.claims')}: {tn.dns_claim_count}</span>
            <span>Admin: {tn.primary_admin_email_masked ?? '—'}</span>
          </div>
          <div class="cc-admin-actions">
            {#if tn.status !== 'active'}
              <button class="cc-admin-btn" type="button" onclick={() => setStatus(tn.tenant_id, 'active')}>
                {t('corp.admin.activate')}
              </button>
            {/if}
            {#if tn.status === 'active'}
              <button class="cc-admin-btn" type="button" onclick={() => setStatus(tn.tenant_id, 'suspended')}>
                {t('corp.admin.suspend')}
              </button>
            {/if}
            {#if tn.status !== 'offboarded'}
              <button class="cc-admin-btn cc-admin-danger" type="button" onclick={() => setStatus(tn.tenant_id, 'offboarded')}>
                {t('corp.admin.offboard')}
              </button>
            {/if}
            <button class="cc-admin-btn" type="button" onclick={() => toggleAudit(tn.tenant_id)}>
              {t('corp.audit')}
            </button>
          </div>
          {#if auditFor === tn.tenant_id}
            <ul class="cc-admin-audit">
              {#each auditRows.slice(0, 12) as ev (ev.seq)}
                <li>#{ev.seq} {ev.action} · {ev.actor_role}</li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .cc-admin { display: flex; flex-direction: column; gap: 0.75rem; min-width: 0; }
  .cc-admin-head { display: flex; flex-direction: column; gap: 0.25rem; }
  .cc-admin-title { margin: 0; font-size: 1.15rem; }
  .cc-admin-sub { margin: 0; font-size: 0.88rem; opacity: 0.8; }
  .cc-admin-note {
    margin: 0;
    padding: 0.65rem 0.8rem;
    border-radius: 0.6rem;
    border: 1px solid var(--border);
  }
  .cc-admin-err { border-color: var(--danger); color: var(--danger); }
  .cc-admin-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.65rem; }
  .cc-admin-card {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.8rem;
    border-radius: 0.75rem;
    border: 1px solid var(--border);
    background: var(--panel);
  }
  .cc-admin-top, .cc-admin-meta, .cc-admin-actions { display: flex; flex-wrap: wrap; gap: 0.45rem; align-items: center; }
  .cc-admin-meta { font-size: 0.82rem; opacity: 0.85; }
  .cc-admin-pill {
    font-size: 0.75rem;
    padding: 0.15rem 0.5rem;
    border-radius: 999px;
    border: 1px solid var(--border);
  }
  .cc-admin-btn {
    padding: 0.35rem 0.65rem;
    border-radius: 0.45rem;
    border: 1px solid var(--border);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
  }
  .cc-admin-headrow { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; justify-content: space-between; }
  .cc-admin-primary { border-color: var(--accent); color: var(--accent); font-weight: 600; }
  .cc-admin-btn:disabled { opacity: 0.6; cursor: default; }
  .cc-admin-form {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.8rem;
    border-radius: 0.75rem;
    border: 1px solid var(--border);
    background: var(--panel);
  }
  .cc-admin-field { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.85rem; }
  .cc-admin-input {
    padding: 0.45rem 0.6rem;
    border-radius: 0.45rem;
    border: 1px solid var(--border);
    background: transparent;
    color: inherit;
    font: inherit;
    min-width: 0;
  }
  .cc-admin-input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .cc-admin-danger { border-color: var(--danger); color: var(--danger); }
  .cc-admin-audit { list-style: none; margin: 0; padding: 0.4rem 0 0; border-top: 1px solid var(--border); font-size: 0.8rem; display: flex; flex-direction: column; gap: 0.25rem; }
</style>
