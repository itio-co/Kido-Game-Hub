<script lang="ts">
  import { untrack } from 'svelte';
  import { t, getLocale } from '../../lib/i18n';
  import { renderMarkdown } from '../../lib/markdown';
  import { GDD_LINK_STATUSES, GDP_STATUSES, type GdpStatus } from './statuses';
  import { GDP_TYPES } from './types';
  import { GDP_KINDS, type GdpKind } from './ids';

  type Row = Record<string, any>;
  type Request = <T = Row>(path: string, init?: RequestInit) => Promise<T>;
  let {
    request,
    gdpId = null,
    canComment = false,
    onFlash,
    errorCode,
  }: {
    /** God shell API client (same auth as every admin call). */
    request: Request;
    /** Route part after #/gdp/ ("GDP-0001" or "new"). */
    gdpId?: string | null;
    /** gdp:comment: post comments and delete your own (the server decides per GDP; moderators delete any). */
    canComment?: boolean;
    onFlash: (msg: string) => void;
    /** Map an API error to its code, or null when the shell already handled it (401). */
    errorCode: (e: unknown) => string | null;
  } = $props();

  let filter = $state<'' | GdpStatus>('');
  /** Kind filter (nes-pbac): '' = every kind the caller can read. */
  let kindFilter = $state<'' | GdpKind>('');
  /** Kind of a new GDP and the optional explicit id (EVENT-0004: the number is the PR number). */
  let newKind = $state<GdpKind>('game');
  let newId = $state('');
  let list = $state<Row | null>(null);
  let detail = $state<Row | null>(null);
  let loadErr = $state('');
  let busy = $state(false);
  /** Edit form; null when not editing. */
  let form = $state<{ title: string; targetVersion: string; author: string; type: string; modules: string; gddModules: string; sourceWishIds: string; body: string } | null>(null);
  let formErr = $state('');
  let nextStatus = $state<GdpStatus>('accepted');
  let supersededBy = $state('');
  let statusNote = $state('');
  let comments = $state<Row[] | null>(null);
  let commentDraft = $state('');
  let commentErr = $state('');
  /** PR discussion from GitHub (read-only, cached by the Worker). null = not loaded yet. */
  let pr = $state<Row | null>(null);
  let prLoading = $state(false);
  let prFor = '';
  /** GDP id -> { number, url, state } for the list tag. Best effort. */
  let prLinks = $state<Record<string, Row>>({});

  const creating = $derived(gdpId === 'new');
  /** Per-GDP rights come from the server (kind, tags and group grants); the UI only mirrors them. */
  const acc = $derived((detail?.access ?? {}) as Record<string, boolean>);
  const canEdit = $derived(!!acc.edit);
  const canStatus = $derived(!!acc.status);
  const canModerate = $derived(!!acc.moderate);
  const canCommentHere = $derived(!!acc.comment);
  const createKinds = $derived(GDP_KINDS.filter((k) => !!list?.access?.[k]?.create));
  const kindName = (k: string) => t(`gdp.kind.${k}`);
  const fmt = (ms: unknown) => (typeof ms === 'number' && ms > 0 ? new Date(ms).toLocaleString(getLocale() === 'th' ? 'th-TH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' }) : '–');
  const errMsg = (e: unknown) => {
    const code = errorCode(e);
    if (!code) return '';
    const k = `gdp.err.${code}`;
    return t(k) === k ? t('gdp.err.generic', { code }) : t(k);
  };
  const statusName = (s: string) => t(`gdp.status.${s}`);
  const typeName = (s: string) => t(`gdp.type.${s}`);
  const prStateName = (s: string) => t(`gdp.pr.state.${s}`);
  const prWhere = (c: Row) => (c.path ? `${c.path}${c.line ? `:${c.line}` : ''}` : '');
  const joinIds = (ids: unknown) => (Array.isArray(ids) ? ids.join(', ') : '');

  async function loadList() {
    loadErr = '';
    const q = new URLSearchParams();
    if (filter) q.set('status', filter);
    if (kindFilter) q.set('kind', kindFilter);
    try { list = await request(`gdp${q.toString() ? `?${q}` : ''}`); } catch (e) { loadErr = errMsg(e); return; }
    if (!createKinds.includes(newKind) && createKinds.length) newKind = createKinds[0];
    void loadPrLinks();
  }
  async function loadPrLinks() {
    const ids = ((list?.gdps as Row[]) ?? []).map((g) => g.id).join(',');
    if (!ids) return;
    try { prLinks = ((await request<Row>(`gdp/pr-links?ids=${encodeURIComponent(ids)}`)).links as Record<string, Row>) ?? {}; } catch { /* the list works without PR links */ }
  }
  async function loadDetail(id: string) {
    loadErr = ''; detail = null; pr = null;
    void loadPr(id);
    try {
      detail = await request(`gdp/${encodeURIComponent(id)}`);
      const s = detail?.gdp?.status as GdpStatus;
      nextStatus = GDP_STATUSES.find((x) => x !== s) ?? 'accepted';
      supersededBy = ''; statusNote = '';
    } catch (e) { loadErr = errMsg(e); }
    await loadComments(id);
  }

  async function loadPr(id: string) {
    prFor = id; prLoading = true;
    let r: Row;
    try { r = await request<Row>(`gdp/${encodeURIComponent(id)}/pr-comments`); } catch { r = { status: 'unavailable', pr: null, comments: [], pullsUrl: '' }; }
    if (prFor !== id) return;
    pr = r; prLoading = false;
  }

  async function loadComments(id: string) {
    commentErr = '';
    try { comments = ((await request<Row>(`gdp/${encodeURIComponent(id)}/comments`)).comments as Row[]) ?? []; } catch (e) { comments = null; commentErr = errMsg(e); }
  }

  async function postComment(event: SubmitEvent) {
    event.preventDefault();
    const id = detail?.gdp?.id;
    if (!id || busy || !commentDraft.trim()) return;
    busy = true; commentErr = '';
    try {
      await request(`gdp/${encodeURIComponent(id)}/comments`, { method: 'POST', body: JSON.stringify({ body: commentDraft }) });
      commentDraft = '';
      onFlash(t('gdp.commentSent'));
      await loadComments(id);
    } catch (e) { commentErr = errMsg(e); } finally { busy = false; }
  }

  async function removeComment(c: Row) {
    const id = detail?.gdp?.id;
    if (!id || busy || !confirm(t('gdp.commentDeleteConfirm'))) return;
    busy = true; commentErr = '';
    try {
      await request(`gdp/${encodeURIComponent(id)}/comments/${c.id}`, { method: 'DELETE' });
      onFlash(t('gdp.commentDeleted'));
      await loadComments(id);
    } catch (e) { commentErr = errMsg(e); } finally { busy = false; }
  }

  function openForm(g: Row | null) {
    formErr = '';
    form = {
      title: g?.title ?? '',
      targetVersion: g?.targetVersion ?? '',
      author: g?.author ?? '',
      type: g?.type ?? '',
      modules: joinIds(g?.modules),
      gddModules: joinIds(g?.gddModules),
      sourceWishIds: joinIds(g?.sourceWishIds),
      body: g?.body ?? '',
    };
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!form || busy) return;
    busy = true; formErr = '';
    const payload: Row = { ...form };
    try {
      if (creating) {
        if (newId.trim()) payload.id = newId.trim().toUpperCase(); else payload.kind = newKind;
        const out = await request<Row>('gdp', { method: 'POST', body: JSON.stringify(payload) });
        onFlash(t('gdp.created', { id: out.gdp.id }));
        form = null;
        location.hash = `#/gdp/${encodeURIComponent(out.gdp.id)}`;
      } else if (detail?.gdp) {
        payload.updatedAt = detail.gdp.updatedAt;
        await request(`gdp/${encodeURIComponent(detail.gdp.id)}`, { method: 'PUT', body: JSON.stringify(payload) });
        onFlash(t('gdp.saved'));
        form = null;
        await loadDetail(detail.gdp.id);
      }
    } catch (e) { formErr = errMsg(e); } finally { busy = false; }
  }

  async function changeStatus(event: SubmitEvent) {
    event.preventDefault();
    if (!detail?.gdp || busy) return;
    busy = true; formErr = '';
    try {
      await request(`gdp/${encodeURIComponent(detail.gdp.id)}/status`, { method: 'POST', body: JSON.stringify({ status: nextStatus, supersededBy: nextStatus === 'superseded' ? supersededBy.trim().toUpperCase() : undefined, note: statusNote }) });
      onFlash(t('gdp.statusDone', { status: statusName(nextStatus) }));
      await loadDetail(detail.gdp.id);
    } catch (e) { formErr = errMsg(e); } finally { busy = false; }
  }

  $effect(() => {
    const id = gdpId;
    untrack(() => {
      form = null; formErr = '';
      if (id === 'new') { detail = null; newId = ''; openForm(null); void loadList(); }
      else if (id) void loadDetail(id);
      else void loadList();
    });
  });
</script>

{#snippet statusTag(s: string)}
  <span class="tag st-{s}" data-testid="gdp-status">{statusName(s)}</span>
{/snippet}

{#snippet editForm()}
  {#if form}
    <form class="form" onsubmit={save} data-testid="gdp-form">
      {#if creating}
        <div class="grid2">
          <label>{t('gdp.field.kind')}
            <select bind:value={newKind} disabled={!!newId.trim()} data-testid="gdp-form-kind">
              {#each createKinds as k (k)}<option value={k}>{kindName(k)}</option>{/each}
            </select>
          </label>
          <label>{t('gdp.field.id')}<input bind:value={newId} placeholder={t('gdp.idHint')} autocapitalize="characters" autocomplete="off" data-testid="gdp-form-id" /></label>
        </div>
        {#if !createKinds.length && list}<p class="err" role="alert" data-testid="gdp-no-create">{t('gdp.err.forbidden')}</p>{/if}
      {/if}
      <label>{t('gdp.field.title')}<input required maxlength="200" bind:value={form.title} data-testid="gdp-form-title" /></label>
      <div class="grid2">
        <label>{t('gdp.field.target')}<input bind:value={form.targetVersion} placeholder={t('gdp.versionHint')} inputmode="decimal" data-testid="gdp-form-target" /></label>
        <label>{t('gdp.field.author')}<input maxlength="80" bind:value={form.author} data-testid="gdp-form-author" /></label>
      </div>
      <label>{t('gdp.field.type')}
        <select bind:value={form.type} data-testid="gdp-form-type">
          <option value="">{t('gdp.type.none')}</option>
          {#each GDP_TYPES as typ (typ)}<option value={typ}>{typeName(typ)}</option>{/each}
        </select>
      </label>
      <label>{t('gdp.field.modules')}<input bind:value={form.modules} placeholder={t('gdp.listHint')} autocapitalize="off" data-testid="gdp-form-modules" /></label>
      <label>{t('gdp.field.gddModules')}<input bind:value={form.gddModules} placeholder={t('gdp.listHint')} autocapitalize="off" data-testid="gdp-form-gdd" /></label>
      <label>{t('gdp.field.sourceWishIds')}<input bind:value={form.sourceWishIds} placeholder={t('gdp.listHint')} autocapitalize="off" data-testid="gdp-form-wishes" /></label>
      <label>{t('gdp.field.body')}<textarea rows="14" bind:value={form.body} data-testid="gdp-form-body"></textarea></label>
      {#if formErr}<p class="err" role="alert" data-testid="gdp-form-error">{formErr}</p>{/if}
      <div class="actions">
        <button type="submit" class="pri" disabled={busy} data-testid="gdp-form-save">{t('gdp.save')}</button>
        {#if creating}<a class="ghost" href="#/gdp">{t('gdp.cancel')}</a>{:else}<button type="button" class="ghost" onclick={() => (form = null)}>{t('gdp.cancel')}</button>{/if}
      </div>
    </form>
  {/if}
{/snippet}

<section class="gdp" data-testid="gdp-panel">
  {#if creating}
    <a class="gdp-back" href="#/gdp">{t('gdp.back')}</a>
    <h2>{t('gdp.newTitle')}</h2>
    {@render editForm()}
  {:else if gdpId}
    <a class="gdp-back" href="#/gdp" data-testid="gdp-back">{t('gdp.back')}</a>
    {#if loadErr}<p class="err">{loadErr}</p>{/if}
    {#if detail?.gdp}
      {@const g = detail.gdp}
      <header class="dhead" data-testid="gdp-detail">
        <div class="idrow"><code class="gid">{g.id}</code><span class="tag kind-{g.kind}" data-testid="gdp-kind">{kindName(g.kind)}</span>{@render statusTag(g.status)}{#if g.targetVersion}<span class="tag ver">v{g.targetVersion}</span>{/if}{#if g.legacyId}<small class="muted legacy" data-testid="gdp-legacy-id">{t('gdp.legacyId', { id: g.legacyId })}</small>{/if}</div>
        <h2 data-testid="gdp-detail-title">{g.title}</h2>
      </header>
      {#if form}
        {@render editForm()}
      {:else}
        <dl class="meta">
          <dt>{t('gdp.field.author')}</dt><dd>{g.author || '–'}</dd>
          <dt>{t('gdp.field.type')}</dt><dd>{#if g.type}<span class="tag ty-{g.type}" data-testid="gdp-type">{typeName(g.type)}</span>{:else}–{/if}</dd>
          <dt>{t('gdp.field.modules')}</dt><dd>{#each g.modules as m (m)}<a class="chip" href="#/modules/{encodeURIComponent(m)}">{m}</a>{:else}–{/each}</dd>
          <dt>{t('gdp.gddLinks')}</dt>
          <dd data-testid="gdp-gdd-links">
            {#if GDD_LINK_STATUSES.includes(g.status)}
              {#each g.gddModules as m (m)}<a class="chip gddlink" href="#/modules/{encodeURIComponent(m)}" data-testid="gdp-gdd-link">{m} · GDD</a>{:else}–{/each}
            {:else}
              {#each g.gddModules as m (m)}<span class="chip off">{m}</span>{/each}<small class="muted">{t('gdp.gddPending')}</small>
            {/if}
          </dd>
          <dt>{t('gdp.field.sourceWishIds')}</dt><dd data-testid="gdp-wish-ids">{#each g.sourceWishIds as w (w)}<code class="wid">{w}</code>{:else}–{/each}</dd>
          {#if g.supersededBy}<dt>{t('gdp.field.supersededBy')}</dt><dd><a href="#/gdp/{encodeURIComponent(g.supersededBy)}">{g.supersededBy}</a></dd>{/if}
          {#if detail.supersedes?.length}<dt>{t('gdp.field.supersedes')}</dt><dd>{#each detail.supersedes as s (s)}<a class="chip" href="#/gdp/{encodeURIComponent(s)}">{s}</a>{/each}</dd>{/if}
          <dt>{t('gdp.field.created')}</dt><dd>{fmt(g.createdAt)}</dd>
          <dt>{t('gdp.field.updated')}</dt><dd>{fmt(g.updatedAt)} · {g.updatedBy}{#if g.seeded}{' · '}<small class="muted">{t('gdp.seeded')}</small>{/if}</dd>
        </dl>
        {#if detail?.redacted}<p class="notice" role="status" data-testid="gdp-redacted">{t('gdp.secretRedacted')}</p>{/if}
        {#if canEdit}
          <div class="actions"><button type="button" class="ghost" data-testid="gdp-edit" onclick={() => openForm(g)}>{t('gdp.edit')}</button></div>
        {/if}
        {#if canStatus}
          <form class="gdp-status" onsubmit={changeStatus} data-testid="gdp-status-form">
            <strong>{t('gdp.statusChange')}</strong>
            <div class="gdp-srow">
              <select bind:value={nextStatus} data-testid="gdp-status-select">
                {#each GDP_STATUSES as s (s)}<option value={s} disabled={s === g.status && s !== 'superseded'}>{statusName(s)}</option>{/each}
              </select>
              {#if nextStatus === 'superseded'}<input bind:value={supersededBy} placeholder="GAME-0002" autocapitalize="characters" data-testid="gdp-superseded-by" />{/if}
            </div>
            <input bind:value={statusNote} maxlength="500" placeholder={t('gdp.statusNote')} data-testid="gdp-status-note" />
            <button type="submit" class="pri" disabled={busy} data-testid="gdp-status-apply">{t('gdp.statusApply')}</button>
          </form>
          {#if formErr}<p class="err" role="alert" data-testid="gdp-status-error">{formErr}</p>{/if}
        {/if}
        {#if !canEdit && !canStatus}<p class="muted" data-testid="gdp-readonly">{t('gdp.readOnly')}</p>{/if}
        <article class="md" data-testid="gdp-body">{@html renderMarkdown(g.body ?? '')}</article>
        <section class="thread prthread" data-testid="gdp-pr-comments" aria-label={t('gdp.pr.title')}>
          <div class="prhead">
            <h3>{pr?.status === 'ok' ? t('gdp.pr.count', { n: pr.comments.length }) : t('gdp.pr.title')}</h3>
            {#if pr?.pr}<span class="tag prst-{pr.pr.state}" data-testid="gdp-pr-state">{prStateName(pr.pr.state)}</span>{/if}
            <span class="grow"></span>
            {#if pr?.pr}
              <a class="pri prlink" href={pr.pr.url} target="_blank" rel="noopener noreferrer" data-testid="gdp-pr-link">{t('gdp.pr.open', { n: pr.pr.number })}</a>
            {:else if pr?.pullsUrl}
              <a class="ghost prlink" href={pr.pullsUrl} target="_blank" rel="noopener noreferrer" data-testid="gdp-pr-link">{t('gdp.pr.search')}</a>
            {/if}
          </div>
          {#if prLoading && !pr}
            <p class="muted" data-testid="gdp-pr-loading">{t('gdp.pr.loading')}</p>
          {:else if pr?.status === 'ok'}
            <ul class="clist">
              {#each pr.comments as c (`${c.kind}-${c.id}`)}
                <li class="comment" data-testid="gdp-pr-comment" data-kind={c.kind}>
                  <div class="chead">
                    <a class="author" href={c.authorUrl} target="_blank" rel="noopener noreferrer"><b>{c.author}</b></a>
                    {#if c.bot}<span class="tag">{t('gdp.pr.bot')}</span>{/if}
                    <small class="muted">{fmt(c.createdAt)}</small>
                    {#if c.kind === 'review' && prWhere(c)}<small class="muted">· {t('gdp.pr.inline', { where: prWhere(c) })}</small>{/if}
                    <a class="vlink" href={c.url} target="_blank" rel="noopener noreferrer">{t('gdp.pr.viewComment')}</a>
                  </div>
                  <div class="cbody">{@html renderMarkdown(c.body)}</div>
                </li>
              {:else}
                <li class="muted" data-testid="gdp-pr-empty">{t('gdp.pr.empty')}</li>
              {/each}
            </ul>
            <p class="muted small">{t('gdp.pr.note')}</p>
          {:else if pr?.status === 'no-pr'}
            <p class="muted" data-testid="gdp-pr-none">{t('gdp.pr.none')}</p>
          {:else if pr}
            <p class="notice" role="status" data-testid="gdp-pr-unavailable">{t('gdp.pr.unavailable')}</p>
            <div class="actions"><button type="button" class="ghost" onclick={() => detail?.gdp?.id && loadPr(detail.gdp.id)}>{t('gdp.pr.reload')}</button></div>
          {/if}
        </section>
        <section class="thread legacy" data-testid="gdp-comments" aria-label={t('gdp.comments')}>
          <h4>{t('gdp.legacy.title', { n: comments?.length ?? 0 })}</h4>
          <p class="muted small">{t('gdp.legacy.hint')}</p>
          <ul class="clist">
            {#each comments ?? [] as c (c.id)}
              <li class="comment" data-testid="gdp-comment">
                <div class="chead"><b>{c.authorName}</b><small class="muted">{c.authorRole} · {fmt(c.createdAt)}</small>
                  {#if (c.mine && canCommentHere) || canModerate}<button type="button" class="link" data-testid="gdp-comment-delete" onclick={() => removeComment(c)}>{t('gdp.commentDelete')}</button>{/if}
                </div>
                <div class="cbody">{@html renderMarkdown(c.body)}</div>
              </li>
            {:else}
              <li class="muted">{t('gdp.commentsEmpty')}</li>
            {/each}
          </ul>
          {#if canCommentHere && canComment}
            <form class="cform" onsubmit={postComment} data-testid="gdp-comment-form">
              <textarea rows="3" maxlength="4000" bind:value={commentDraft} placeholder={t('gdp.commentPlaceholder')} aria-label={t('gdp.commentPlaceholder')} data-testid="gdp-comment-input"></textarea>
              <button type="submit" class="pri" disabled={busy || !commentDraft.trim()} data-testid="gdp-comment-send">{t('gdp.commentSend')}</button>
            </form>
          {:else}
            <p class="muted">{t('gdp.commentReadOnly')}</p>
          {/if}
          {#if commentErr}<p class="err" role="alert" data-testid="gdp-comment-error">{commentErr}</p>{/if}
        </section>
        {#if detail.events?.length}
          <h3>{t('gdp.history')}</h3>
          <ul class="events" data-testid="gdp-events">
            {#each detail.events as ev, i (i)}
              <li><span>{fmt(ev.at)}</span> · <b>{t(`gdp.event.${ev.action}`)}</b>{#if ev.from || ev.to} {ev.from ? statusName(ev.from) : ''}{ev.from && ev.to ? ' → ' : ''}{ev.to ? statusName(ev.to) : ''}{/if} · {ev.actor}{#if ev.note} · {ev.note}{/if}</li>
            {/each}
          </ul>
        {/if}
      {/if}
    {:else if !loadErr}
      <p class="muted">{t('gdp.loading')}</p>
    {/if}
  {:else}
    <div class="lhead">
      <div class="grow"><h2>{t('gdp.title')}</h2><p class="muted">{t('gdp.intro')}</p></div>
      {#if createKinds.length}<a class="pri new" href="#/gdp/new" data-testid="gdp-new">{t('gdp.new')}</a>{/if}
    </div>
    <div class="filters" data-testid="gdp-filters">
      <button type="button" class="chip" class:on={!filter} data-testid="gdp-filter-all" onclick={() => { filter = ''; void loadList(); }}>{t('gdp.filter.all')} {list?.total ?? ''}</button>
      {#each GDP_STATUSES as s (s)}
        <button type="button" class="chip" class:on={filter === s} data-testid="gdp-filter-{s}" onclick={() => { filter = s; void loadList(); }}>{statusName(s)} {list?.counts?.[s] ?? ''}</button>
      {/each}
    </div>
    <div class="filters" data-testid="gdp-kind-filters">
      <button type="button" class="chip" class:on={!kindFilter} data-testid="gdp-kind-all" onclick={() => { kindFilter = ''; void loadList(); }}>{t('gdp.kind.all')}</button>
      {#each GDP_KINDS.filter((k) => (list?.kinds?.[k] ?? 0) > 0 || kindFilter === k) as k (k)}
        <button type="button" class="chip kindchip kind-{k}" class:on={kindFilter === k} data-testid="gdp-kind-{k}" onclick={() => { kindFilter = k; void loadList(); }}>{kindName(k)} {list?.kinds?.[k] ?? ''}</button>
      {/each}
    </div>
    {#if loadErr}<p class="err">{loadErr}</p>{/if}
    {#if list}
      <ul class="cards" data-testid="gdp-list">
        {#each list.gdps ?? [] as g (g.id)}
          <li class="cardli">
            <a class="card" class:haspr={!!prLinks[g.id]} href="#/gdp/{encodeURIComponent(g.id)}" data-testid="gdp-row" data-status={g.status} data-kind={g.kind} data-can-edit={g.access?.edit ? '1' : '0'}>
              <div class="idrow"><code class="gid">{g.id}</code><span class="tag kind-{g.kind}" data-testid="gdp-row-kind">{kindName(g.kind)}</span>{@render statusTag(g.status)}{#if g.targetVersion}<span class="tag ver">v{g.targetVersion}</span>{/if}</div>
              <b class="ttl">{g.title}</b>
              <div class="foot">
                {#if g.type}<span class="tag ty-{g.type}" data-testid="gdp-type">{typeName(g.type)}</span>{/if}
                <small class="muted">{fmt(g.updatedAt)}</small>
              </div>
            </a>
            {#if prLinks[g.id]}<a class="tag prchip prst-{prLinks[g.id].state}" href={prLinks[g.id].url} target="_blank" rel="noopener noreferrer" title={prStateName(prLinks[g.id].state)} data-testid="gdp-row-pr">{t('gdp.pr.listLink', { n: prLinks[g.id].number })}</a>{/if}
          </li>
        {:else}
          <li class="muted empty">{t('gdp.empty')}</li>
        {/each}
      </ul>
    {:else if !loadErr}
      <p class="muted">{t('gdp.loading')}</p>
    {/if}
  {/if}
</section>

<style>
  .gdp { display: grid; gap: 12px; min-width: 0; }
  h2 { margin: 0; }
  h3 { margin: 8px 0 0; }
  .muted { color: var(--text-muted); }
  .err { color: var(--danger); margin: 0; }
  .grow { flex: 1; min-width: 0; }
  .grow p { margin: 4px 0 0; }
  .lhead { display: flex; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
  .gdp-back { justify-self: start; }
  .filters { display: flex; gap: 8px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding-bottom: 4px; overscroll-behavior-x: contain; }
  .chip { display: inline-flex; align-items: center; gap: 4px; min-height: 32px; padding: 4px 12px; border-radius: 999px; border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink); white-space: nowrap; text-decoration: none; font: inherit; cursor: pointer; }
  .chip.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .chip.off { opacity: 0.6; cursor: default; }
  dd .chip { min-height: 28px; margin: 0 6px 6px 0; }
  .tag.kind-event { border-color: var(--accent); color: var(--accent); }
  .tag.kind-infra { border-color: var(--danger); color: var(--danger); }
  .tag.kind-feature { border-color: var(--cyan); color: var(--cyan); }
  .legacy { font-size: var(--fs-sm, 0.85em); }
  .tag { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: var(--fs-sm, 0.85em); border: 1px solid var(--border); background: var(--surface-2); color: var(--text); }
  .st-proposed { border-color: var(--cyan); color: var(--cyan); }
  .st-accepted { border-color: var(--success); color: var(--success); }
  .st-implemented { background: var(--success); color: var(--accent-ink); border-color: var(--success); }
  .st-rejected { border-color: var(--danger); color: var(--danger); }
  .st-superseded { color: var(--text-muted); }
  .ver { color: var(--text-muted); }
  .foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .ty-minigame { border-color: var(--accent); color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, transparent); }
  .ty-event { border-color: var(--coin); color: var(--coin); background: color-mix(in srgb, var(--coin) 16%, transparent); }
  .ty-episode { border-color: color-mix(in srgb, var(--accent) 45%, var(--text-muted)); color: color-mix(in srgb, var(--accent) 45%, var(--text-muted)); background: color-mix(in srgb, var(--accent) 10%, var(--surface-2)); }
  .ty-mode { border-color: var(--success); color: var(--success); background: color-mix(in srgb, var(--success) 16%, transparent); }
  .ty-system { border-color: var(--text-muted); color: var(--text-muted); background: var(--surface-2); }
  .cards { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); }
  .card { display: grid; gap: 6px; padding: 12px 14px; border-radius: 12px; border: 1px solid color-mix(in srgb, var(--border) 35%, transparent); background: var(--surface); color: var(--text); text-decoration: none; min-width: 0; }
  .card:hover, .card:focus-visible { border-color: var(--accent); }
  .ttl { overflow-wrap: anywhere; }
  .idrow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .gid { font-weight: 700; color: var(--accent); }
  .empty { padding: 12px 0; }
  .dhead { display: grid; gap: 6px; }
  .dhead h2 { overflow-wrap: anywhere; }
  .meta { display: grid; grid-template-columns: max-content 1fr; gap: 6px 12px; margin: 0; padding: 12px 14px; border-radius: 12px; background: var(--surface); border: 1px solid color-mix(in srgb, var(--border) 35%, transparent); }
  .meta dt { color: var(--text-muted); }
  .meta dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  .wid { display: inline-block; margin: 0 6px 4px 0; padding: 1px 6px; border-radius: 4px; background: var(--surface-2); }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .pri, .ghost { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 6px 14px; border-radius: 10px; font: inherit; text-decoration: none; cursor: pointer; }
  .pri { background: var(--accent); color: var(--accent-ink); border: 1px solid var(--accent); }
  .pri:disabled { opacity: 0.6; }
  .ghost { background: transparent; color: var(--text); border: 1px solid var(--border); }
  .gdp-status { display: grid; gap: 8px; padding: 12px 14px; border-radius: 12px; background: var(--surface); border: 1px solid color-mix(in srgb, var(--border) 35%, transparent); }
  .gdp-status .pri { justify-self: start; }
  .gdp-status .gdp-srow { display: flex; gap: 8px; flex-wrap: wrap; }
  .gdp-status .gdp-srow > * { flex: 1 1 140px; min-width: 0; }
  .form { display: grid; gap: 10px; }
  .form label { display: grid; gap: 4px; color: var(--text-muted); }
  .grid2 { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); }
  input, select, textarea { width: 100%; box-sizing: border-box; min-height: 40px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; }
  textarea { min-height: 220px; resize: vertical; line-height: 1.5; overscroll-behavior-y: contain; }
  .md { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 4px 18px 16px; line-height: 1.6; max-width: 900px; min-width: 0; overflow-wrap: anywhere; }
  .md :global(h2) { font-size: 1.3em; color: var(--cyan); }
  .md :global(h3) { font-size: 1.1em; margin-top: 18px; }
  .md :global(table) { margin: 8px 0; width: 100%; max-width: 100%; border-collapse: collapse; }
  .md :global(th), .md :global(td) { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); vertical-align: top; white-space: normal; overflow-wrap: anywhere; word-break: break-word; }
  .md :global(code) { background: var(--surface-2); padding: 1px 5px; border-radius: 4px; }
  .md :global(pre) { background: var(--surface-2); padding: 10px; border-radius: 8px; overflow: auto; overscroll-behavior-y: contain; }
  .md :global(blockquote) { border-left: 3px solid var(--cyan); margin: 8px 0; padding-left: 10px; opacity: 0.85; }
  .thread { display: grid; gap: 8px; max-width: 900px; }
  .clist { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .comment { padding: 10px 12px; border-radius: 12px; background: var(--surface); border: 1px solid color-mix(in srgb, var(--border) 35%, transparent); min-width: 0; }
  .chead { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .chead .link { margin-left: auto; background: none; border: 0; padding: 4px 0; color: var(--danger); font: inherit; cursor: pointer; min-height: 32px; }
  .cbody { overflow-wrap: anywhere; line-height: 1.5; }
  .cbody :global(p) { margin: 6px 0 0; }
  .cbody :global(code) { background: var(--surface-2); padding: 1px 5px; border-radius: 4px; }
  .cform { display: grid; gap: 8px; }
  .cform textarea { min-height: 88px; }
  .cform .pri { justify-self: end; }
  .cardli { position: relative; min-width: 0; }
  .card.haspr .idrow { padding-right: 76px; }
  .prchip { position: absolute; top: 10px; right: 12px; text-decoration: none; }
  .prchip:hover, .prchip:focus-visible { border-color: var(--accent); }
  .prst-open { border-color: var(--cyan); color: var(--cyan); }
  .prst-merged { border-color: var(--success); color: var(--success); }
  .prst-closed { color: var(--text-muted); }
  .prhead { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .prhead h3, .legacy h4 { margin: 0; }
  .prlink { min-height: 36px; }
  .vlink { margin-left: auto; color: var(--text-muted); text-decoration: underline; }
  .chead .author { color: var(--text); text-decoration: none; }
  .notice { margin: 0; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--danger); background: var(--surface); color: var(--text); }
  .small { font-size: var(--fs-sm, 0.85em); margin: 0; }
  .legacy { margin-top: 8px; padding-top: 12px; border-top: 1px solid var(--border); font-size: var(--fs-sm, 0.9em); }
  .legacy h4 { color: var(--text-muted); }
  .events { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; color: var(--text-muted); }
  @media (max-width: 899px) {
    .md { padding: 4px 10px 12px; }
    .meta { grid-template-columns: 1fr; gap: 2px; }
    .meta dd { margin-bottom: 6px; }
  }
</style>
