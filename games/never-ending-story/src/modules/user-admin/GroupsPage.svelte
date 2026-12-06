<script lang="ts">
  import { untrack } from 'svelte';
  import { t } from '../../lib/i18n';
  import { ApiError, fmtDate, god, short } from '../god/api';

  type Row = Record<string, any>;
  let {
    wide,
    canLink = false,
    isSuper = false,
    githubCallback = null,
    onCallbackDone,
    onFlash,
    onAuthError,
  }: {
    wide: boolean;
    /** feature:github-link: show the GitHub card. */
    canLink?: boolean;
    /** super_god / password session: sees the team-sync status. */
    isSuper?: boolean;
    /** `?code&state` GitHub returned to /never/god/github, read once by the shell. */
    githubCallback?: { code: string | null; state: string | null; error: string | null } | null;
    onCallbackDone?: () => void;
    onFlash: (msg: string) => void;
    onAuthError: () => void;
  } = $props();

  let data = $state<Row | null>(null);
  let gh = $state<Row | null>(null);
  let sync = $state<Row | null>(null);
  let loadError = $state('');
  let ghError = $state('');
  let busy = $state(false);
  let formErr = $state('');
  let draft = $state({ playerId: '', group: '', scope: '', reason: '' });

  const errText = (e: unknown): string => {
    if (e instanceof ApiError) {
      if (e.status === 401) { onAuthError(); return t('god.err.session'); }
      const k = `god.groups.err.${e.code}`;
      return t(k) === k ? t('god.err.api', { code: e.code }) : t(k);
    }
    return t('god.err.api', { code: '?' });
  };
  const domainName = (d: string) => t(`god.groups.domain.${d}`);
  const levelName = (l: string) => t(`god.groups.level.${l}`);
  const groupName = (id: string) => { const [d, l] = id.split(':'); return `${domainName(d)} · ${levelName(l)}`; };
  const titleText = (x: Row) => (x.kind === 'x-god' ? t('god.groups.title.xgod', { domain: domainName(x.domain) }) : t('god.groups.title.godOf', { scope: String(x.scope).replace(/^(tag|gdp):/, '') }));
  const scopeText = (s: string) => (s ? s.replace(/^(tag|gdp):/, '') : t('god.groups.scope.all'));

  async function load() {
    loadError = '';
    try { data = await god<Row>('groups'); } catch (e) { loadError = errText(e); return; }
    if (canLink) { try { gh = await god<Row>('github/me'); } catch (e) { ghError = errText(e); } }
    if (isSuper) { try { sync = await god<Row>('github/sync'); } catch { sync = null; } }
    if (!draft.group) draft.group = ((data?.catalog ?? []) as Row[]).find((c) => c.canManage)?.id ?? '';
  }

  async function connect() {
    if (busy) return;
    busy = true; ghError = '';
    try { const r = await god<Row>('github/start', { method: 'POST', body: '{}' }); location.assign(String(r.url)); }
    catch (e) { ghError = errText(e); busy = false; }
  }
  async function finishLink(cb: { code: string | null; state: string | null; error: string | null }) {
    busy = true; ghError = '';
    try {
      if (cb.error || !cb.code || !cb.state) throw new ApiError(400, 'bad-request');
      const r = await god<Row>('github/link', { method: 'POST', body: JSON.stringify({ code: cb.code, state: cb.state }) });
      onFlash(t('god.gh.linkedFlash', { login: String(r.login) }));
    } catch (e) { ghError = errText(e); }
    finally { busy = false; if (onCallbackDone) onCallbackDone(); else await load(); }
  }
  async function unlink() {
    if (busy || !confirm(t('god.gh.unlinkConfirm'))) return;
    busy = true; ghError = '';
    try { await god('github/unlink', { method: 'POST', body: '{}' }); onFlash(t('god.gh.unlinkedFlash')); await load(); }
    catch (e) { ghError = errText(e); } finally { busy = false; }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    busy = true; formErr = '';
    try {
      const r = await god<Row>('groups/grant', { method: 'POST', body: JSON.stringify({ ...draft, scope: draft.scope.trim() ? (/^(tag|gdp):/.test(draft.scope.trim()) ? draft.scope.trim() : `tag:${draft.scope.trim()}`) : '' }) });
      onFlash(r.state === 'pending-link' ? t('god.groups.grantedPending') : t('god.groups.granted'));
      draft.playerId = ''; draft.scope = ''; draft.reason = '';
      await load();
    } catch (e) { formErr = errText(e); } finally { busy = false; }
  }
  async function revoke(m: Row) {
    if (busy || !confirm(t('god.groups.revokeConfirm', { group: groupName(m.group) }))) return;
    busy = true; formErr = '';
    try {
      await god('groups/revoke', { method: 'POST', body: JSON.stringify({ playerId: m.playerId, group: m.group, scope: m.scope }) });
      onFlash(t('god.groups.revoked'));
      await load();
    } catch (e) { formErr = errText(e); } finally { busy = false; }
  }
  async function syncNow() {
    if (busy) return;
    busy = true; ghError = '';
    try { await god('github/sync', { method: 'POST', body: '{}' }); onFlash(t('god.gh.syncDone')); await load(); }
    catch (e) { ghError = errText(e); } finally { busy = false; }
  }

  const membersOf = (group: string) => ((data?.members ?? []) as Row[]).filter((m) => m.group === group);
  const manageable = $derived(((data?.catalog ?? []) as Row[]).filter((c) => c.canManage));
  const picked = $derived(manageable.find((c) => c.id === draft.group) ?? null);

  $effect(() => {
    const cb = githubCallback;
    untrack(() => { if (cb) void finishLink(cb); else void load(); });
  });
</script>

<section class="grp" data-testid="groups-page">
  <h2>{t('god.groups.title')}</h2>
  <p class="grp-note">{t('god.groups.intro')}</p>
  {#if loadError}<p class="grp-err" role="alert">{loadError}</p>{/if}

  {#if canLink}
    <div class="grp-card" data-testid="gh-card" data-linked={gh?.linked ? '1' : '0'}>
      <div class="grp-cardhead">
        <strong>{t('god.gh.title')}</strong>
        {#if gh?.linked}<span class="grp-tag grp-ok" data-testid="gh-state">{t('god.gh.linked')}</span>{:else}<span class="grp-tag grp-warn" data-testid="gh-state">{t('god.gh.notLinked')}</span>{/if}
      </div>
      {#if gh?.linked}
        <p data-testid="gh-login">{t('god.gh.linkedAs')} <a href="https://github.com/{encodeURIComponent(String(gh.login))}" target="_blank" rel="noopener noreferrer"><b>@{gh.login}</b></a></p>
        <p class="grp-note">{t('god.gh.linkedNote')}</p>
        <button type="button" class="grp-btn" data-testid="gh-unlink" disabled={busy} onclick={unlink}>{t('god.gh.unlink')}</button>
      {:else}
        <p>{t('god.gh.unlinkedNote')}</p>
        {#if gh && !gh.configured}<p class="grp-note" data-testid="gh-not-configured">{t('god.gh.notConfigured')}</p>{/if}
        <button type="button" class="grp-btn grp-pri" data-testid="gh-connect" disabled={busy || !gh?.configured || !gh?.canLink} onclick={connect}>{t('god.gh.connect')}</button>
      {/if}
      {#if ghError}<p class="grp-err" role="alert" data-testid="gh-error">{ghError}</p>{/if}
      <p class="grp-note">{t('god.gh.privacy')}</p>
    </div>
  {/if}

  {#if data}
    <div class="grp-mine" data-testid="groups-mine">
      <h3>{t('god.groups.mine')}</h3>
      {#if (data.titles ?? []).length}
        <p>{#each data.titles as x, i (i)}<span class="grp-tag grp-title" data-testid="groups-title">{titleText(x)}</span>{/each}</p>
      {/if}
      <p>
        {#each data.mine ?? [] as g (g.id + g.scope)}
          <span class="grp-tag" data-testid="groups-mine-chip" data-state={g.state}>{[groupName(g.id), g.scope ? scopeText(g.scope) : '', g.state === 'pending-link' ? t('god.groups.pending') : ''].filter(Boolean).join(' · ')}</span>
        {:else}
          <span class="grp-note">{t('god.groups.mineNone')}</span>
        {/each}
      </p>
      {#if (data.mine ?? []).some((g: Row) => g.state === 'pending-link')}<p class="grp-note" data-testid="groups-pending-note">{t('god.groups.pendingNote')}</p>{/if}
    </div>

    {#if manageable.length}
      <form class="grp-form" onsubmit={submit} data-testid="groups-grant-form">
        <h3>{t('god.groups.grant')}</h3>
        <label>{t('god.groups.player')}<input bind:value={draft.playerId} required minlength="8" maxlength="64" autocomplete="off" autocapitalize="off" placeholder={t('god.groups.playerHint')} data-testid="groups-player" /></label>
        <label>{t('god.groups.group')}
          <select bind:value={draft.group} data-testid="groups-group">
            {#each manageable as c (c.id)}<option value={c.id}>{groupName(c.id)}</option>{/each}
          </select>
        </label>
        {#if picked?.level === 'write'}
          <label>{t('god.groups.scope')}<input bind:value={draft.scope} maxlength="48" autocomplete="off" autocapitalize="off" placeholder={t('god.groups.scopeHint')} data-testid="groups-scope" /></label>
        {/if}
        <label>{t('god.groups.reason')}<input bind:value={draft.reason} maxlength="200" data-testid="groups-reason" /></label>
        {#if formErr}<p class="grp-err" role="alert" data-testid="groups-error">{formErr}</p>{/if}
        <button type="submit" class="grp-btn grp-pri" disabled={busy} data-testid="groups-submit">{t('god.groups.grantBtn')}</button>
      </form>
    {/if}

    <div class="grp-domains" data-testid="groups-catalog">
      {#each data.domains ?? [] as d (d)}
        <section class="grp-domain" data-testid="groups-domain-{d}">
          <h3>{domainName(d)}
            {#if (data.catalog as Row[]).find((c) => c.domain === d)?.private}<span class="grp-tag">{t('god.groups.private')}</span>{:else}<span class="grp-tag grp-ok">{t('god.groups.public')}</span>{/if}
            {#if d === 'infra'}<span class="grp-tag grp-warn" data-testid="groups-agod-only">{t('god.groups.aGodOnly')}</span>{/if}
          </h3>
          <p class="grp-note"><code>{(data.catalog as Row[]).find((c) => c.domain === d)?.repo}</code></p>
          <ul class="grp-levels">
            {#each (data.catalog as Row[]).filter((c) => c.domain === d) as c (c.id)}
              <li data-testid="groups-level-{c.id}">
                <div class="grp-levelhead"><b>{levelName(c.level)}</b><span class="grp-tag">{t('god.groups.team')}: {c.team}</span><span class="grp-tag">{c.permission}</span></div>
                <p class="grp-note">{d === 'infra' ? t('god.groups.levelNote.infra') : t(`god.groups.levelNote.${c.level}${c.id === 'event:admin' ? 'Event' : ''}`)}</p>
                <ul class="grp-members">
                  {#each membersOf(c.id) as m (m.playerId + m.scope)}
                    <li data-testid="groups-member" data-state={m.state}>
                      <span class="grp-who">{m.nickname || short(m.playerId)}</span>
                      {#if m.scope}<span class="grp-tag">{scopeText(m.scope)}</span>{/if}
                      {#if m.state === 'pending-link'}<span class="grp-tag grp-warn">{t('god.groups.pending')}</span>{:else if m.githubLogin}<span class="grp-tag grp-ok">@{m.githubLogin}</span>{/if}
                      {#if c.canManage}<button type="button" class="grp-btn grp-sm" data-testid="groups-revoke" disabled={busy} onclick={() => revoke(m)}>{t('god.groups.revoke')}</button>{/if}
                    </li>
                  {:else}
                    <li class="grp-note">{t('god.groups.noMembers')}</li>
                  {/each}
                </ul>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>

    {#if isSuper && sync}
      <div class="grp-card" data-testid="groups-sync" data-state={sync.state}>
        <div class="grp-cardhead"><strong>{t('god.gh.sync.title')}</strong><span class="grp-tag" class:grp-ok={sync.state === 'ready'} class:grp-warn={sync.state !== 'ready'}>{t(`god.gh.sync.${sync.state}`)}</span></div>
        <p class="grp-note">{t(`god.gh.sync.note.${sync.state}`)}</p>
        {#if sync.plan}
          <p>{t('god.gh.sync.plan', { add: sync.plan.add.length, remove: sync.plan.remove.length, missing: sync.plan.missingTeams.length })}</p>
          <button type="button" class="grp-btn" disabled={busy} data-testid="groups-sync-now" onclick={syncNow}>{t('god.gh.sync.now')}</button>
        {/if}
      </div>
    {/if}

    <h3>{t('god.groups.audit')}</h3>
    <ul class="grp-audit" data-testid="groups-audit">
      {#each data.audit ?? [] as a, i (i)}
        <li>{fmtDate(a.at)} · <b>{t(`god.groups.auditAction.${a.action}`)}</b> {groupName(String(a.group))}{#if a.scope} · {scopeText(String(a.scope))}{/if} · <code>{a.playerId}</code>{#if a.reason} · {a.reason}{/if}</li>
      {:else}
        <li class="grp-note">{t('god.empty')}</li>
      {/each}
    </ul>
  {:else if !loadError}
    <p class="grp-note">{t('god.loading')}</p>
  {/if}
</section>

<style>
  .grp { display: grid; gap: 12px; min-width: 0; max-width: 960px; }
  .grp h2, .grp h3 { margin: 0; }
  .grp h3 { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 1em; margin-top: 8px; }
  .grp-note { margin: 0; color: var(--text-muted); font-size: var(--fs-sm, 0.85em); overflow-wrap: anywhere; }
  .grp-err { margin: 0; color: var(--danger); }
  .grp-card { display: grid; gap: 8px; padding: 14px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); }
  .grp-card p { margin: 0; }
  .grp-cardhead { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .grp-tag { display: inline-block; font-size: 0.75em; padding: 2px 8px; border-radius: 999px; background: var(--chip); color: var(--chip-ink); max-width: 100%; overflow-wrap: anywhere; }
  .grp-ok { border: 1px solid var(--success); color: var(--success); background: var(--surface); }
  .grp-warn { border: 1px solid var(--accent); color: var(--accent); background: var(--surface); }
  .grp-title { border: 1px solid var(--cyan); color: var(--cyan); background: var(--surface); font-weight: 700; }
  .grp-mine { display: grid; gap: 6px; }
  .grp-mine p { margin: 0; display: flex; gap: 6px; flex-wrap: wrap; }
  .grp-form { display: grid; gap: 8px; padding: 14px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); }
  .grp-form label { display: grid; gap: 4px; }
  .grp-form input, .grp-form select { min-height: 44px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; min-width: 0; }
  .grp-btn { min-height: 44px; padding: 8px 14px; border-radius: 10px; border: 1px solid var(--cyan); background: var(--chip); color: var(--chip-ink); font-weight: 700; cursor: pointer; justify-self: start; }
  .grp-btn:disabled { opacity: 0.5; cursor: default; }
  .grp-pri { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .grp-sm { min-height: 36px; padding: 4px 10px; margin-left: auto; }
  .grp-domains { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); }
  .grp-domain { display: grid; gap: 6px; padding: 12px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); min-width: 0; align-content: start; }
  .grp-levels, .grp-members, .grp-audit { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .grp-levels > li { display: grid; gap: 4px; padding-top: 8px; border-top: 1px solid var(--border); }
  .grp-levelhead { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .grp-members > li { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
  .grp-who { font-weight: 700; overflow-wrap: anywhere; }
  .grp-audit { font-size: var(--fs-sm, 0.85em); color: var(--text-muted); }
  .grp-audit code, .grp code { opacity: 0.8; }
</style>
