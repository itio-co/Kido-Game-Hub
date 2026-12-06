<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n';

  type Row = Record<string, any>;
  type Request = <T = Row>(path: string, init?: RequestInit) => Promise<T>;
  let {
    request,
    canModerate = false,
    canManage = false,
    onFlash,
    errorCode,
  }: {
    /** God shell API client (same auth as every admin call). */
    request: Request;
    /** invites:moderate: approve and reject. */
    canModerate?: boolean;
    /** invites:manage: special codes and the waiting-list flag. */
    canManage?: boolean;
    onFlash: (msg: string) => void;
    /** Map an API error to its code, or null when the shell already handled it (401). */
    errorCode: (e: unknown) => string | null;
  } = $props();

  const FILTERS = ['pending', 'approved', 'rejected', 'all'] as const;
  let status = $state<(typeof FILTERS)[number]>('pending');
  let referrer = $state('');
  let query = $state('');
  let list = $state<Row | null>(null);
  let referrers = $state<Row[]>([]);
  let codes = $state<Row[]>([]);
  let waitingList = $state<boolean | null>(null);
  let loadErr = $state('');
  let busy = $state(false);
  let form = $state({ note: '', maxUses: '', days: '', autoApprove: false });

  const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const short = (id: string) => id.slice(0, 8);
  const fail = (e: unknown) => { const c = errorCode(e); if (c) onFlash(t(`invite.admin.err.${c}`) === `invite.admin.err.${c}` ? c : t(`invite.admin.err.${c}`)); };

  async function load(): Promise<void> {
    loadErr = '';
    try {
      const q = new URLSearchParams();
      if (status !== 'all') q.set('status', status);
      if (referrer) q.set('referrer', referrer);
      if (query.trim()) q.set('q', query.trim());
      list = await request<Row>(`invites/requests?${q.toString()}`);
    } catch (e) { loadErr = errorCode(e) ?? ''; }
  }
  async function loadSide(): Promise<void> {
    try {
      referrers = ((await request<Row>('invites/referrers')).referrers ?? []) as Row[];
      const st = await request<Row>('invites/settings');
      waitingList = typeof st.waitingList === 'boolean' ? st.waitingList : st.mode === 'beta';
      if (canManage) codes = ((await request<Row>('invites/codes')).codes ?? []) as Row[];
    } catch (e) { fail(e); }
  }
  onMount(() => { void load(); void loadSide(); });

  async function decide(id: string, action: 'approve' | 'reject'): Promise<void> {
    busy = true;
    try { await request(`invites/requests/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: '{}' }); onFlash(t(action === 'approve' ? 'invite.admin.approved' : 'invite.admin.rejected')); await load(); await loadSide(); }
    catch (e) { fail(e); }
    busy = false;
  }
  async function setFlag(next: boolean): Promise<void> {
    busy = true;
    try { await request('invites/settings', { method: 'PUT', body: JSON.stringify({ waitingList: next }) }); waitingList = next; onFlash(t('invite.admin.flagSaved')); }
    catch (e) { fail(e); }
    busy = false;
  }
  async function createCode(e: Event): Promise<void> {
    e.preventDefault();
    busy = true;
    const days = Number(form.days);
    try {
      await request('invites/codes', { method: 'POST', body: JSON.stringify({
        note: form.note, maxUses: form.maxUses ? Number(form.maxUses) : null,
        expiresAt: days > 0 ? Date.now() + days * 86_400_000 : null, autoApprove: form.autoApprove,
      }) });
      form = { note: '', maxUses: '', days: '', autoApprove: false };
      onFlash(t('invite.admin.codeCreated'));
      await loadSide();
    } catch (err) { fail(err); }
    busy = false;
  }
  async function revoke(code: string): Promise<void> {
    busy = true;
    try { await request(`invites/codes/${encodeURIComponent(code)}/revoke`, { method: 'POST', body: '{}' }); await loadSide(); }
    catch (e) { fail(e); }
    busy = false;
  }
  const codeState = (c: Row) => (c.revokedAt ? 'revoked' : c.expiresAt && c.expiresAt <= Date.now() ? 'expired' : c.maxUses != null && c.uses >= c.maxUses ? 'exhausted' : 'active');
  function sourceLine(r: Row): string {
    const src = r.source === 'line' || r.source === 'challenge' || r.source === 'invite' ? r.source
      : (r.code === 'LINE' ? 'line' : (String(r.code ?? '').replace(/-/g, '').length === 6 || String(r.code ?? '').replace(/-/g, '').length === 10 ? 'challenge' : 'invite'));
    if (src === 'line') return t('invite.admin.source.line');
    if (src === 'challenge') {
      const who = r.referrer?.nickname || (r.referrer?.playerId ? short(r.referrer.playerId) : '');
      return t('invite.admin.source.challenge', { who: who ? ` · ${who}` : '' });
    }
    const name = r.referrer?.nickname || (r.referrer?.playerId ? short(r.referrer.playerId) : t('invite.admin.referrerNone'));
    return t('invite.admin.source.invite', { name, code: r.code || '—' });
  }
</script>

<section class="inv-admin" data-testid="invite-admin">
  <h2>{t('invite.admin.title')}</h2>
  {#if waitingList !== null}
    <div class="inv-mode" data-testid="invite-flag" data-on={waitingList ? 'true' : 'false'}>
      <span>{t('invite.admin.flag')}: <b>{t(waitingList ? 'invite.admin.flag.on' : 'invite.admin.flag.off')}</b></span>
      {#if canManage}
        <button type="button" class="inv-chip" disabled={busy} data-testid="invite-flag-toggle" onclick={() => setFlag(!waitingList)}>
          {waitingList ? t('invite.admin.flagOff') : t('invite.admin.flagOn')}
        </button>
      {/if}
    </div>
    <p class="inv-hint">{t(waitingList ? 'invite.admin.flag.on.hint' : 'invite.admin.flag.off.hint')}</p>
  {/if}

  <div class="inv-chips" data-testid="invite-filters">
    {#each FILTERS as f (f)}
      <button type="button" class="inv-chip" class:on={status === f} data-testid={`invite-filter-${f}`} onclick={() => { status = f; void load(); }}>
        {t(`invite.admin.filter.${f}`)}{#if f !== 'all' && list}<i>{list.counts?.[f] ?? 0}</i>{/if}
      </button>
    {/each}
  </div>
  <div class="inv-tools">
    <select class="inv-select" data-testid="invite-referrer" bind:value={referrer} onchange={() => void load()} aria-label={t('invite.admin.referrer')}>
      <option value="">{t('invite.admin.referrerAll')}</option>
      <option value="none">{t('invite.admin.referrerNone')}</option>
      {#each referrers as r (r.playerId)}
        <option value={r.playerId}>{r.nickname || short(r.playerId)} ({r.total})</option>
      {/each}
    </select>
    <input class="inv-select" data-testid="invite-search" type="search" bind:value={query} placeholder={t('invite.admin.search')} onkeydown={(e) => { if (e.key === 'Enter') void load(); }} />
  </div>

  {#if loadErr}<p class="inv-hint" role="alert">{t('invite.admin.loadFail')}</p>{/if}
  <ul class="inv-list" data-testid="invite-requests">
    {#each list?.requests ?? [] as r (r.id)}
      <li class="inv-row" data-testid="invite-request" data-status={r.status}>
        <div class="inv-head">
          <b data-testid="invite-request-nick">{r.nickname || t('invite.admin.noNick')}</b>
          <span class="inv-tag {r.status}">{t(`invite.admin.status.${r.status}`)}</span>
        </div>
        <div class="inv-meta" data-testid="invite-request-source">{sourceLine(r)} · {when(r.createdAt)}</div>
        <div class="inv-meta"><code>{short(r.playerId)}</code></div>
        {#if r.registered}<div class="inv-meta">{t('invite.admin.registered')}</div>{/if}
        {#if canModerate && !r.registered}
          <div class="inv-actions">
            {#if r.status !== 'approved'}<button type="button" class="inv-go" disabled={busy} data-testid="invite-approve" onclick={() => decide(r.id, 'approve')}>{t('invite.admin.approve')}</button>{/if}
            {#if r.status !== 'rejected'}<button type="button" class="inv-no" disabled={busy} data-testid="invite-reject" onclick={() => decide(r.id, 'reject')}>{t('invite.admin.reject')}</button>{/if}
          </div>
        {/if}
      </li>
    {:else}
      <li class="inv-empty" data-testid="invite-empty">{t('invite.admin.empty')}</li>
    {/each}
  </ul>

  {#if canManage}
    <h3>{t('invite.admin.codes')}</h3>
    <form class="inv-form" onsubmit={createCode} data-testid="invite-code-form">
      <input class="inv-select" bind:value={form.note} maxlength="120" placeholder={t('invite.admin.note')} data-testid="invite-code-note" />
      <div class="inv-tools">
        <input class="inv-select" type="number" min="1" bind:value={form.maxUses} placeholder={t('invite.admin.maxUses')} data-testid="invite-code-max" />
        <input class="inv-select" type="number" min="1" bind:value={form.days} placeholder={t('invite.admin.days')} data-testid="invite-code-days" />
      </div>
      <label class="inv-check"><input type="checkbox" bind:checked={form.autoApprove} data-testid="invite-code-auto" /> {t('invite.admin.autoApprove')}</label>
      <button type="submit" class="inv-go" disabled={busy} data-testid="invite-code-create">{t('invite.admin.createCode')}</button>
    </form>
    <ul class="inv-list" data-testid="invite-codes">
      {#each codes as c (c.code)}
        <li class="inv-row" data-testid="invite-code-row" data-state={codeState(c)}>
          <div class="inv-head"><b class="inv-mono">{c.display}</b><span class="inv-tag {codeState(c)}">{t(`invite.admin.codeState.${codeState(c)}`)}</span></div>
          <div class="inv-meta">{c.note || '—'}</div>
          <div class="inv-meta">{t('invite.admin.uses', { uses: c.uses, max: c.maxUses ?? '∞' })}{#if c.expiresAt} · {t('invite.admin.expires', { when: when(c.expiresAt) })}{/if}{#if c.autoApprove} · {t('invite.admin.auto')}{/if}</div>
          {#if !c.revokedAt}<div class="inv-actions"><button type="button" class="inv-no" disabled={busy} data-testid="invite-code-revoke" onclick={() => revoke(c.code)}>{t('invite.admin.revoke')}</button></div>{/if}
        </li>
      {:else}
        <li class="inv-empty">{t('invite.admin.noCodes')}</li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .inv-admin { color: var(--text); max-width: 100%; }
  h2 { margin: 0 0 8px; }
  h3 { margin: 18px 0 8px; }
  .inv-mode { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .inv-hint { margin: 4px 0 10px; color: var(--text-muted); font-size: 0.85rem; line-height: 1.4; }
  .inv-chips { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 6px; scrollbar-width: none; }
  .inv-chip { flex: 0 0 auto; min-height: 36px; padding: 4px 12px; border-radius: 999px; border: 2px solid var(--border); background: transparent; color: var(--text); font: inherit; font-weight: 700; white-space: nowrap; }
  .inv-chip.on { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
  .inv-chip i { margin-left: 6px; font-style: normal; opacity: 0.8; }
  .inv-tools { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 6px 0 10px; }
  .inv-select { min-width: 0; width: 100%; box-sizing: border-box; min-height: 40px; padding: 6px 10px; border-radius: 10px; border: 2px solid var(--border); background: var(--surface); color: var(--text); font: inherit; }
  .inv-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .inv-row { padding: 10px 12px; border: 2px solid var(--border); border-radius: 14px; background: var(--surface); }
  .inv-row[data-status='pending'] { border-color: var(--accent); }
  .inv-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .inv-meta { margin-top: 2px; color: var(--text-muted); font-size: 0.82rem; overflow-wrap: anywhere; }
  .inv-mono { letter-spacing: 0.1em; }
  .inv-tag { padding: 1px 10px; border-radius: 999px; border: 2px solid var(--border); font-size: 0.75rem; font-weight: 800; }
  .inv-tag.pending { border-color: var(--accent); color: var(--accent); }
  .inv-tag.approved, .inv-tag.active { border-color: var(--success); color: var(--success); }
  .inv-tag.rejected, .inv-tag.revoked, .inv-tag.expired, .inv-tag.exhausted { border-color: var(--danger); color: var(--danger); }
  .inv-actions { display: flex; gap: 8px; margin-top: 8px; }
  .inv-go, .inv-no { flex: 1; min-height: 40px; border-radius: 999px; font: inherit; font-weight: 800; }
  .inv-go { border: 0; background: var(--accent); color: var(--accent-ink); }
  .inv-no { border: 2px solid var(--danger); background: transparent; color: var(--danger); }
  button:disabled { opacity: 0.6; }
  .inv-empty { padding: 14px; text-align: center; color: var(--text-muted); }
  .inv-form { display: grid; gap: 8px; margin-bottom: 10px; }
  .inv-check { display: flex; align-items: center; gap: 8px; font-size: 0.9rem; }
</style>
