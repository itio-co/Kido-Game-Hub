<script lang="ts">
  import { t } from '../../lib/i18n';
  import { ApiError, fmtDate, fmtTime, god, short } from '../god/api';
  import { PLAYER_FILTERS, PLAYER_SORTS, type PlayerFilter, type PlayerSort } from './playerQuery';
  import { relAge } from '../../lib/relTime';
  import PoliciesPage from './PoliciesPage.svelte';
  import GroupsPage from './GroupsPage.svelte';
  import PlayerMerge from './PlayerMerge.svelte';

  type Row = Record<string, any>;
  type RoleName = 'player' | 'beta_player' | 'god' | 'super_god';
  type Section = 'players' | 'line' | 'accounts' | 'roles' | 'policies' | 'groups';

  let {
    section,
    playerId,
    wide,
    canManageRoles,
    canToggleBeta = false,
    canMerge = false,
    canLink = false,
    isSuper = false,
    githubCallback = null,
    onCallbackDone,
    onFlash,
    onAuthError,
  }: {
    section: string;
    playerId: string | null;
    wide: boolean;
    canManageRoles: boolean;
    canToggleBeta?: boolean;
    canMerge?: boolean;
    canLink?: boolean;
    isSuper?: boolean;
    githubCallback?: { code: string | null; state: string | null; error: string | null } | null;
    onCallbackDone?: () => void;
    onFlash: (msg: string) => void;
    onAuthError: () => void;
  } = $props();

  let data = $state<Row | null>(null);
  let detail = $state<Row | null>(null);
  let loadError = $state('');
  let query = $state('');
  let playerPage = $state(1);
  let playerFilter = $state<PlayerFilter>('all');
  let playerSort = $state<PlayerSort>('last_seen');
  let renameTo = $state('');
  let confirmText = $state('');
  let roleAsk = $state<{ id: string; nick: string; from: RoleName; to: RoleName } | null>(null);
  let roleBusy = $state(false);
  let nowMs = $state(Date.now());
  let saName = $state('grant-a-wish-bot');
  let saRole = $state('wish_grant');
  let saToken = $state('');

  const initial = (name: unknown) => String(name || '?').trim().slice(0, 1).toUpperCase() || '?';
  function rel(ms: unknown): string | null {
    const a = relAge(typeof ms === 'string' ? Date.parse(ms) : ms, nowMs);
    return a ? t(`god.rel.${a.unit}`, { n: a.n }) : null;
  }
  function errText(e: unknown): string {
    if (e instanceof ApiError) {
      if (e.status === 401) { onAuthError(); return t('god.err.session'); }
      return t('god.err.api', { code: e.code });
    }
    return t('god.err.api', { code: '?' });
  }
  function flash(msg: string) { onFlash(msg); }

  async function load() {
    loadError = ''; data = null; detail = null; nowMs = Date.now();
    try {
      if (section === 'players') {
        if (playerId) {
          detail = await god<Row>(`players/${encodeURIComponent(playerId)}`);
          renameTo = String(detail.player?.nickname ?? '');
          confirmText = '';
        } else {
          const params = new URLSearchParams({ q: query, page: String(playerPage) });
          if (playerFilter !== 'all') params.set('filter', playerFilter);
          if (playerSort !== 'last_seen') params.set('sort', playerSort);
          data = await god<Row>(`players?${params}`);
        }
      } else if (section === 'line') data = await god<Row>('line');
      else if (section === 'accounts') data = await god<Row>('service-accounts');
      else if (section === 'roles') data = await god<Row>('roles/audit?limit=100');
      else if (section === 'policies' || section === 'groups') { /* PoliciesPage and GroupsPage load themselves */ }
    } catch (e) { loadError = errText(e); }
  }

  const roleName = (r: unknown) => t(`god.role.${r === 'god' || r === 'super_god' || r === 'a_god' || r === 'beta_player' ? r : 'player'}`);
  const saRoleName = (r: unknown) => {
    const k = `god.role.${r}`;
    const v = t(k);
    return v === k ? String(r || '–') : v;
  };
  const roleMoves = (r: unknown): { to: RoleName; label: string }[] =>
    r === 'a_god' ? []
    : r === 'super_god' ? [{ to: 'god', label: t('god.role.demoteGod') }]
    : r === 'god' ? [{ to: 'beta_player', label: t('god.role.demoteBeta') }, { to: 'player', label: t('god.role.demotePlayer') }, { to: 'super_god', label: t('god.role.makeSuper') }]
    : r === 'beta_player' ? [{ to: 'player', label: t('god.role.revokeBeta') }, { to: 'god', label: t('god.role.promoteGod') }]
    : [{ to: 'beta_player', label: t('god.role.grantBeta') }, { to: 'god', label: t('god.role.promoteGod') }];
  const isBetaToggle = (from: unknown, to: RoleName) => (from === 'player' || from === 'beta_player') && (to === 'player' || to === 'beta_player');
  const visibleMoves = (r: unknown) => roleMoves(r).filter((m) => isBetaToggle(r, m.to) ? (canToggleBeta || canManageRoles) : canManageRoles);
  const canActOn = (r: unknown) => visibleMoves(r).length > 0;
  function originText(p: Row): string {
    if (p.referred_by_share_code) {
      const who = p.invited_by_nickname ? ` · ${p.invited_by_nickname}` : '';
      return t('god.player.viaChallenge', { who });
    }
    if (p.referred_by_invite_code) {
      return t('god.player.viaInvite', { name: p.invited_by_nickname || t('god.noName'), code: p.referred_by_invite_code });
    }
    if (Number(p.line_linked)) return t('god.player.viaLine');
    return '';
  }
  function originWhen(p: Row): string {
    const line = originText(p);
    if (!line) return '';
    const at = p.referred_at ? fmtDate(p.referred_at) : fmtDate(p.created_at);
    return at ? `${line} · ${at}` : line;
  }

  const askRole = (p: Row, to: RoleName) => { roleAsk = { id: String(p.playerId), nick: String(p.nickname || t('god.noName')), from: (p.role ?? 'player') as RoleName, to }; };
  async function applyRole() {
    const ask = roleAsk;
    if (!ask || roleBusy) return;
    roleBusy = true;
    try {
      await god(`players/${encodeURIComponent(ask.id)}/role`, { method: 'POST', body: JSON.stringify({ role: ask.to, confirmSuperGod: ask.from === 'super_god' }) });
      roleAsk = null; flash(t('god.role.changed')); await load();
    } catch (e) {
      roleAsk = null;
      flash(e instanceof ApiError && e.status !== 401 && t(`god.role.err.${e.code}`) !== `god.role.err.${e.code}` ? t(`god.role.err.${e.code}`) : errText(e));
    } finally { roleBusy = false; }
  }
  const roleNote = (a: { from: RoleName; to: RoleName }) =>
    a.from === 'super_god' ? t('god.role.noteFromSuper') : a.to === 'super_god' ? t('god.role.noteToSuper') : a.to === 'god' ? t('god.role.noteToGod') : a.to === 'beta_player' ? t('god.role.noteToBeta') : a.from === 'beta_player' ? t('god.role.noteRevokeBeta') : t('god.role.noteToPlayer');

  const gameName = (g: string) => {
    const k = `god.game.${g}`;
    const name = t(k);
    if (name !== k) return name;
    const title = t(`${g}.title`);
    return title !== `${g}.title` ? title : g;
  };
  const diffName = (d: string) => (d === 'normal' ? t('god.games.normal') : t(`challenge.diff.${d}`));


  async function rename() {
    if (!detail) return;
    try {
      await god(`players/${encodeURIComponent(detail.player.playerId)}`, { method: 'PATCH', body: JSON.stringify({ nickname: renameTo }) });
      flash(t('god.player.renamed')); await load();
    } catch (e) { flash(errText(e)); }
  }
  async function removePlayer() {
    if (!detail) return;
    const id = String(detail.player.playerId);
    if (confirmText.trim() !== short(id)) return;
    try {
      await god(`players/${encodeURIComponent(id)}`, { method: 'DELETE' });
      flash(t('god.player.deleted')); location.hash = '#/players';
    } catch (e) { flash(errText(e)); }
  }
  async function createAccount() {
    try {
      const out = await god<Row>('service-accounts', { method: 'POST', body: JSON.stringify({ name: saName.trim(), role: saRole }) });
      saToken = String(out.token ?? '');
      flash(t('god.accounts.created'));
      await load();
    } catch (e) { flash(errText(e)); }
  }
  async function setAccountRole(id: string, role: string) {
    try {
      await god(`service-accounts/${encodeURIComponent(id)}/role`, { method: 'POST', body: JSON.stringify({ role }) });
      flash(t('god.accounts.roleChanged'));
      await load();
    } catch (e) { flash(errText(e)); }
  }
  async function rotateAccount(id: string) {
    try {
      const out = await god<Row>(`service-accounts/${encodeURIComponent(id)}/rotate`, { method: 'POST', body: '{}' });
      saToken = String(out.token ?? '');
      await load();
    } catch (e) { flash(errText(e)); }
  }
  async function revokeAccount(id: string) {
    if (!confirm(t('god.accounts.revoke'))) return;
    try {
      await god(`service-accounts/${encodeURIComponent(id)}/revoke`, { method: 'POST', body: '{}' });
      await load();
    } catch (e) { flash(errText(e)); }
  }
  async function copyToken() {
    try { await navigator.clipboard.writeText(saToken); flash(t('god.accounts.copied')); } catch { flash(errText(new Error('copy'))); }
  }
  async function copyId(id: string) {
    try { await navigator.clipboard.writeText(id); flash(t('god.accounts.copied')); } catch { flash(errText(new Error('copy'))); }
  }
  const lineLabel = (p: Row) => t(p.line_linked ? 'god.player.filter.line' : 'god.player.filter.unlinked');

  $effect(() => {
    void section;
    void playerId;
    void load();
  });
</script>

{#snippet scoreTags(r: any)}
  {#if r.device_type || r.platform || r.user_agent}
    <span class="tags" data-testid="score-tags" title={r.user_agent ?? ''}>
      <span class="tag">{t(`god.device.${r.device_type ?? 'unknown'}`)}</span>
      <span class="tag">{r.platform ?? '?'}</span>
      {#if r.display_mode}<span class="tag">{t(`god.display.${r.display_mode}`)}</span>{/if}
      {#if r.autocomplete_used === 1}<span class="tag warn" data-testid="tag-assisted">{t('god.tags.assisted', { n: r.assisted_inputs ?? 0 })}</span>{:else if r.autocomplete_used === 0}<span class="tag">{t('god.tags.typedSelf')}</span>{/if}
    </span>
  {:else}<span class="tags none">{t('god.tags.none')}</span>{/if}
{/snippet}

{#snippet when(ms: unknown)}
  {@const r = rel(ms)}
  {#if r}<button type="button" class="when" title={fmtDate(typeof ms === 'string' ? Date.parse(ms) : ms)} data-testid="god-when" onclick={(e) => { e.preventDefault(); e.stopPropagation(); flash(fmtDate(typeof ms === 'string' ? Date.parse(ms) : ms)); }}>{r}</button>{:else}{fmtDate(typeof ms === 'string' ? Date.parse(ms) : ms)}{/if}
{/snippet}

{#if loadError}
  <p class="gerr">{loadError}</p>
{:else if section === 'players' && !playerId}
        <div class="ua-head">
          <h2 class="ua-title">{t('god.nav.players')}</h2>
          {#if canMerge}<PlayerMerge {onFlash} {onAuthError} onDone={() => void load()} />{/if}
        </div>
        <form class="search" onsubmit={(e) => { e.preventDefault(); playerPage = 1; void load(); }}>
          <input type="search" placeholder={t('god.player.search')} bind:value={query} />
          <button type="submit">{t('god.player.searchBtn')}</button>
        </form>
        <div class="chips" role="group" aria-label={t('god.player.search')} data-testid="player-filters">
          {#each PLAYER_FILTERS as f (f)}
            <button type="button" class="chip" class:on={playerFilter === f} aria-pressed={playerFilter === f} data-testid="player-filter-{f}" onclick={() => { playerFilter = f; playerPage = 1; void load(); }}>{t(`god.player.filter.${f}`)}</button>
          {/each}
        </div>
        <div class="ua-sort">
          <label for="ua-player-sort">{t('god.player.sort.label')}
            <select id="ua-player-sort" data-testid="player-sort" bind:value={playerSort} onchange={() => { playerPage = 1; void load(); }}>
              {#each PLAYER_SORTS as s (s)}
                <option value={s}>{t(`god.player.sort.${s}`)}</option>
              {/each}
            </select>
          </label>
        </div>
        {#if data}
          {#if wide}
            <table class="wide"><thead><tr><th>{t('god.col.nick')}</th><th>ID</th><th>{t('god.player.filter.line')}</th><th>{t('god.col.role')}</th><th>{t('god.col.created')}</th><th>{t('god.col.lastSeen')}</th><th>{t('god.col.runs')}</th><th>{t('god.col.best')}</th><th>{t('god.col.events')}</th></tr></thead>
              <tbody>{#each data.players as p (p.playerId)}
                <tr><td><a href="#/players/{encodeURIComponent(p.playerId)}">{p.nickname || t('god.noName')}</a>{#if !p.registered}<span class="tag">{t('god.player.unclaimed')}</span>{/if}{#if originWhen(p)}<div class="origin" data-testid="player-origin">{originWhen(p)}</div>{/if}</td><td><span class="ua-id"><code title={p.playerId}>{short(p.playerId)}</code><button type="button" class="sm ua-copy" data-testid="player-id-copy" title={p.playerId} onclick={() => void copyId(String(p.playerId))}><svg class="ua-copy-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="5" y="4" width="8" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="3" y="2" width="8" height="10" rx="1.5" fill="var(--surface)" stroke="currentColor" stroke-width="1.5"/></svg></button></span></td><td><span class="tag" class:off={!p.line_linked} data-testid="player-line">{lineLabel(p)}</span></td><td><div class="role-cell"><span class="role {p.role}" data-testid="role-badge" data-role={p.role}>{roleName(p.role)}</span>{#if canActOn(p.role) && p.registered}{@const move = visibleMoves(p.role)[0]}<button type="button" class="sm role-act" data-testid="role-action" onclick={() => askRole(p, move.to)}>{move.label}</button>{:else if canActOn(p.role)}<small class="note" title={t('god.role.needRegistered')}>–</small>{/if}</div></td><td>{fmtDate(p.created_at)}</td><td>{@render when(p.last_seen)}</td><td>{p.runs}</td><td>{p.best ?? '–'}</td><td>{p.events ? String(p.events).split(',').map((s) => { const [id, st] = s.split(':'); return `${id} ${t(`god.status.${st}`)}`; }).join(', ') : '–'}</td></tr>
              {:else}<tr><td colspan="9">{t('god.empty')}</td></tr>{/each}</tbody></table>
          {:else}
            {#if canManageRoles || canToggleBeta}<p class="note" data-testid="role-on-detail">{t('god.player.roleOnDetail')}</p>{/if}
            <ul class="pcards" data-testid="player-cards">
              {#each data.players as p (p.playerId)}
                <li><article class="pcard" data-testid="player-card">
                  <div class="head"><a class="pcard-main" href="#/players/{encodeURIComponent(p.playerId)}"><span class="av" aria-hidden="true">{initial(p.nickname)}</span><div class="t"><b>{p.nickname || t('god.noName')}{#if !p.registered} <span class="tag">{t('god.player.unclaimed')}</span>{/if}</b><span class="ua-id"><code title={p.playerId}>{short(p.playerId)}</code></span>{#if originWhen(p)}<small class="origin" data-testid="player-origin">{originWhen(p)}</small>{/if}</div></a><span class="role {p.role}" data-testid="role-badge" data-role={p.role}>{roleName(p.role)}</span><button type="button" class="sm ua-copy" data-testid="player-id-copy" title={p.playerId} onclick={() => void copyId(String(p.playerId))}><svg class="ua-copy-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="5" y="4" width="8" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="3" y="2" width="8" height="10" rx="1.5" fill="var(--surface)" stroke="currentColor" stroke-width="1.5"/></svg></button></div>
                  <div class="kv"><div>{t('god.col.lastSeen')}<b>{@render when(p.last_seen)}</b></div><div>{t('god.col.runs')}<b>{p.runs}</b></div><div>{t('god.col.best')}<b>{p.best ?? '–'}</b></div><div data-testid="player-joined">{t('god.col.created')}<b>{fmtDate(p.created_at)}</b></div></div>
                  <div class="tags"><span class="tag" class:off={!p.line_linked} data-testid="player-line">{lineLabel(p)}</span>{#if p.events}{#each String(p.events).split(',') as ev (ev)}{@const [id, st] = ev.split(':')}<span class="tag">{id} {t(`god.status.${st}`)}</span>{/each}{/if}</div>
                </article></li>
              {:else}<li class="empty">{t('god.empty')}</li>{/each}
            </ul>
          {/if}
          {@const total = Number(data.total ?? 0)}
          {@const pageSize = Number(data.pageSize ?? 20)}
          {@const pages = Math.max(1, Math.ceil(total / pageSize))}
          <div class="pager" data-testid="player-pager" role="navigation">
            <button type="button" class="page-btn" data-testid="player-prev" disabled={playerPage <= 1} onclick={() => { playerPage = Math.max(1, playerPage - 1); void load(); }}>{t('god.player.prev')}</button>
            <span data-testid="player-page-info">{t('god.player.page', { page: playerPage, pages, total })}</span>
            <button type="button" class="page-btn" data-testid="player-next" disabled={playerPage >= pages} onclick={() => { playerPage = Math.min(pages, playerPage + 1); void load(); }}>{t('god.player.next')}</button>
          </div>
        {/if}
{:else if section === 'players' && detail}
        <a href="#/players" class="gback">← {t('god.player.back')}</a>
        <h2>{detail.player.nickname || t('god.noName')} <code>{detail.player.playerId}</code></h2>
        <div class="cards">
          <div class="card"><small>{t('god.col.created')}</small><strong class="sm">{fmtDate(detail.player.created_at)}</strong></div>
          {#if originWhen(detail.player)}<div class="card" data-testid="player-origin"><small>{t('god.col.origin')}</small><strong class="sm">{originWhen(detail.player)}</strong></div>{/if}
          <div class="card"><small>{t('god.col.lastSeen')}</small><strong class="sm">{@render when(detail.player.last_seen)}</strong></div>
          <div class="card"><small>{t('god.col.runs')}</small><strong>{detail.runs.length}</strong></div>
          <div class="card"><small>{t('god.player.registered')}</small><strong class="sm">{detail.player.registered ? t('god.yes') : t('god.no')}</strong></div>
          <div class="card"><small>{t('god.col.role')}</small><strong class="sm"><span class="role {detail.player.role}" data-testid="role-badge" data-role={detail.player.role}>{roleName(detail.player.role)}</span></strong></div>
        </div>
        <section class="roles" data-testid="role-panel">
          <h2>{t('god.role.manage')}</h2>
          <p class="note">{t('god.role.help')}</p>
          {#if detail.player.role_updated_at}<p class="note">{t('god.role.updated', { at: fmtDate(detail.player.role_updated_at) })} · {t('god.role.updatedBy', { by: detail.player.role_updated_by === 'password' ? t('god.role.byPassword') : short(detail.player.role_updated_by) })}</p>{/if}
          {#if detail.player.role === 'a_god'}<p class="note" data-testid="role-a-god-note">{t('god.role.aGodNote')}</p>{/if}
          {#if visibleMoves(detail.player.role).length}
          <div class="role-row">
            {#each visibleMoves(detail.player.role) as mv (mv.to)}
              <button type="button" data-testid="role-action-{mv.to}" disabled={!detail.player.registered} onclick={() => askRole(detail!.player, mv.to)}>{mv.label}</button>
            {/each}
          </div>
          {/if}
        </section>
        {#if detail.line}
          <section class="line" data-testid="god-player-line">
            <h2>{t('god.line.title')}</h2>
            {#if detail.line.mergedInto}
              <p class="tomb" data-testid="god-player-tombstone">{t('god.line.tombstoneOf')} <a href="#/players/{encodeURIComponent(detail.line.mergedInto)}"><code>{short(detail.line.mergedInto)}</code></a> · {fmtDate(detail.line.mergedAt)}</p>
            {/if}
            {#if detail.line.link}
              <p>{t('god.line.bound')} · {fmtDate(detail.line.link.bound_at)} · {t('god.line.lastLogin')} {fmtDate(detail.line.link.last_login_at)}</p>
              <p class="note">{t('god.line.subject')} <code>{detail.line.link.line_subject}</code> · {t('god.line.devices')} {detail.line.extraDevices}</p>
            {:else if !detail.line.mergedInto}<p class="note">{t('god.line.notBound')}</p>{/if}
            {#if detail.line.sources.length}
              <p>{t('god.line.sources')}: {#each detail.line.sources as src, i (src.playerId)}{i ? ', ' : ''}<a href="#/players/{encodeURIComponent(src.playerId)}">{src.nickname || short(src.playerId)}</a>{/each}</p>
            {/if}
            {#if detail.line.merges.length}
              <table class="wide"><thead><tr><th>{t('god.col.when')}</th><th>{t('god.line.kind')}</th><th>{t('god.line.from')}</th><th>{t('god.line.into')}</th><th>{t('god.line.streak')}</th><th>{t('god.line.backup')}</th></tr></thead>
                <tbody>{#each detail.line.merges as m (m.id)}<tr><td>{fmtDate(m.started_at)}</td><td>{t(`god.line.kind.${m.kind}`)}</td><td><code>{short(m.source_id)}</code></td><td><code>{short(m.primary_id)}</code></td><td>{m.summary?.before?.primary?.streak ?? 0}/{m.summary?.before?.source?.streak ?? 0} → <b>{m.summary?.after?.streak ?? '-'}</b> ({t('god.line.best')} {m.summary?.after?.best ?? '-'})</td><td><code>{m.backup_id}</code></td></tr>{/each}</tbody></table>
            {/if}
          </section>
        {/if}
        <div class="two">
          <section><h2>{t('god.player.state')}</h2>
            {#if detail.state}<p class="note">rev {detail.state.rev} · {detail.state.bytes} B · {fmtDate(detail.state.updated_at)}</p>
              {#if detail.state.summary}<dl>{#each Object.entries(detail.state.summary) as [k, v] (k)}<dt>{k}</dt><dd>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd>{/each}</dl>{/if}
            {:else}<p>{t('god.empty')}</p>{/if}
            <h2>{t('god.player.home')}</h2>
            {#if detail.home}<p class="note">rev {detail.home.rev} · {detail.home.bytes} B · {fmtDate(detail.home.updated_at)}</p><pre>{JSON.stringify(detail.home.data, null, 1).slice(0, 1200)}</pre>{:else}<p>{t('god.empty')}</p>{/if}
          </section>
          <section><h2>{t('god.player.events')}</h2>
            {#each detail.events as e (e.eventId)}<p><b>{e.eventId}</b> · {t(`god.status.${e.status}`)} · {t('god.player.evidence')} {Array.isArray(e.progress?.evidence) ? e.progress.evidence.length : 0}/4 · {fmtDate(e.updated_at)}</p>{:else}<p>{t('god.empty')}</p>{/each}
            <h2>{t('god.player.runs')}</h2>
            <table><tbody>{#each detail.runs as r (r.sessionId)}<tr><td>{gameName(r.game)} · {diffName(r.difficulty)}</td><td>{r.score}</td><td>{fmtTime(r.timeMs)}</td><td>{r.verified ? '✓' : ''}</td><td>{@render scoreTags(r)}</td><td>{fmtDate(r.ts)}</td></tr>{:else}<tr><td>{t('god.empty')}</td></tr>{/each}</tbody></table>
            <h2>{t('god.player.wins')}</h2>
            <table data-testid="god-player-wins"><tbody>{#each detail.wins ?? [] as w (w.id)}<tr><td>{gameName(w.game)}{w.difficulty ? ` · ${diffName(w.difficulty)}` : ''}</td><td>{w.score ?? '–'}</td><td>{@render scoreTags(w)}</td><td>{fmtDate(w.ts)}</td></tr>{:else}<tr><td>{t('god.empty')}</td></tr>{/each}</tbody></table>
          </section>
        </div>
        {#if canMerge && !detail.player.merged_into}<PlayerMerge source={String(detail.player.playerId)} {onFlash} {onAuthError} onDone={() => void load()} />{/if}
        <section class="admin">
          <h2>{t('god.player.manage')}</h2>
          <form class="search" onsubmit={(e) => { e.preventDefault(); void rename(); }}>
            <input bind:value={renameTo} maxlength="24" aria-label={t('god.player.rename')} />
            <button type="submit" disabled={!renameTo.trim()}>{t('god.player.rename')}</button>
          </form>
          <p class="danger-note">{t('god.player.deleteHelp', { code: short(detail.player.playerId) })}</p>
          <form class="search" onsubmit={(e) => { e.preventDefault(); void removePlayer(); }}>
            <input bind:value={confirmText} placeholder={short(detail.player.playerId)} aria-label={t('god.player.delete')} />
            <button type="submit" class="danger" disabled={confirmText.trim() !== short(detail.player.playerId)}>{t('god.player.delete')}</button>
          </form>
        </section>
{:else if section === 'line' && data?.links}
        <section data-testid="god-line-links"><h2>{t('god.line.links')} ({data.links.length})</h2>
          <table class="wide"><thead><tr><th>{t('god.col.nick')}</th><th>ID</th><th>{t('god.line.subject')}</th><th>{t('god.line.boundAt')}</th><th>{t('god.line.lastLogin')}</th><th>{t('god.line.devices')}</th><th>{t('god.line.tombstones')}</th></tr></thead>
            <tbody>{#each data.links as l (l.playerId + l.line_subject)}<tr><td><a href="#/players/{encodeURIComponent(l.playerId)}">{l.nickname || t('god.noName')}</a></td><td><code>{short(l.playerId)}</code></td><td><code>{l.line_subject}</code></td><td>{fmtDate(l.bound_at)}</td><td>{fmtDate(l.last_login_at)}</td><td>{l.devices}</td><td>{l.tombstones}</td></tr>{:else}<tr><td colspan="7">{t('god.empty')}</td></tr>{/each}</tbody></table>
        </section>
        <section data-testid="god-line-tombstones"><h2>{t('god.line.tombstoneList')} ({data.tombstones.length})</h2>
          <table class="wide"><thead><tr><th>{t('god.col.nick')}</th><th>ID</th><th>{t('god.line.into')}</th><th>{t('god.col.when')}</th></tr></thead>
            <tbody>{#each data.tombstones as x (x.playerId)}<tr><td><a href="#/players/{encodeURIComponent(x.playerId)}">{x.nickname || t('god.noName')}</a></td><td><code>{short(x.playerId)}</code></td><td><a href="#/players/{encodeURIComponent(x.merged_into)}">{x.primary_nickname || short(x.merged_into)}</a></td><td>{fmtDate(x.merged_at)}</td></tr>{:else}<tr><td colspan="4">{t('god.empty')}</td></tr>{/each}</tbody></table>
        </section>
        <section data-testid="god-line-merges"><h2>{t('god.line.mergeLog')} ({data.merges.length})</h2>
          <table class="wide"><thead><tr><th>{t('god.col.when')}</th><th>{t('god.line.kind')}</th><th>{t('god.line.from')}</th><th>{t('god.line.into')}</th><th>{t('god.line.streak')}</th><th>{t('god.line.items')}</th><th>{t('god.line.backup')}</th></tr></thead>
            <tbody>{#each data.merges as m (m.id)}<tr><td>{fmtDate(m.started_at)}</td><td>{t(`god.line.kind.${m.kind}`)}</td><td><a href="#/players/{encodeURIComponent(m.source_id)}">{m.summary?.before?.source?.nickname || short(m.source_id)}</a></td><td><a href="#/players/{encodeURIComponent(m.primary_id)}">{m.summary?.before?.primary?.nickname || short(m.primary_id)}</a></td><td>{m.summary?.before?.primary?.streak ?? 0}/{m.summary?.before?.source?.streak ?? 0} → <b>{m.summary?.after?.streak ?? '-'}</b> ({t('god.line.best')} {m.summary?.after?.best ?? '-'})</td><td>{m.summary?.after?.items ?? '-'}</td><td><code>{m.backup_id}</code>{#if !m.finished_at} ⚠{/if}</td></tr>{:else}<tr><td colspan="7">{t('god.empty')}</td></tr>{/each}</tbody></table>
        </section>
{:else if section === 'accounts' && data}
        <h2>{t('god.accounts.title')}</h2>
        <p class="note">{t('god.accounts.blurb')}</p>
        {#if saToken}
          <div class="token-once" data-testid="sa-token-once">
            <p>{t('god.accounts.tokenOnce')}</p>
            <code data-testid="sa-token">{saToken}</code>
            <button type="button" data-testid="sa-copy" onclick={() => copyToken()}>{t('god.accounts.copy')}</button>
          </div>
        {/if}
        <p class="note"><a href="#/policies">{t('god.accounts.policiesLink')}</a></p>
        <form class="sa-create" data-testid="sa-create" onsubmit={(e) => { e.preventDefault(); void createAccount(); }}>
          <label>{t('god.accounts.name')} <input data-testid="sa-name" bind:value={saName} /></label>
          <label>{t('god.accounts.role')}
            <select data-testid="sa-role" bind:value={saRole}>
              {#each data.roles ?? [] as r (r.id)}
                <option value={r.id}>{saRoleName(r.id)}</option>
              {/each}
            </select>
          </label>
          <button type="submit" data-testid="sa-create-btn">{t('god.accounts.create')}</button>
        </form>
        <table data-testid="god-accounts">
          <tbody>
            {#each data.accounts ?? [] as a (a.id)}
              <tr data-testid="sa-row" data-revoked={a.revokedAt ? '1' : '0'}>
                <td>
                  <b>{a.name}</b> · <code>{short(a.id)}</code>
                  {#if a.revokedAt}<span class="tag">{t('god.accounts.revoked')}</span>{/if}<br />
                  <small>{t('god.accounts.role')}: {saRoleName(a.role)}</small><br />
                  <small>{t('god.accounts.actions')}: {(a.actions ?? a.scopes ?? []).join(', ') || '–'}</small><br />
                  <small>{t('god.accounts.lastUsed')}: {#if a.lastUsedAt}{@render when(a.lastUsedAt)}{:else}–{/if}</small>
                </td>
                <td>
                  {#if !a.revokedAt}
                    <label class="note">{t('god.accounts.changeRole')}
                      <select data-testid="sa-role-set" value={a.role} onchange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; if (v && v !== a.role) void setAccountRole(a.id, v); }}>
                        {#each data.roles ?? [] as r (r.id)}
                          <option value={r.id}>{saRoleName(r.id)}</option>
                        {/each}
                      </select>
                    </label>
                    <button type="button" data-testid="sa-rotate" onclick={() => rotateAccount(a.id)}>{t('god.accounts.rotate')}</button>
                    <button type="button" class="danger" data-testid="sa-revoke" onclick={() => revokeAccount(a.id)}>{t('god.accounts.revoke')}</button>
                  {/if}
                </td>
              </tr>
            {:else}
              <tr><td colspan="2">{t('god.accounts.empty')}</td></tr>
            {/each}
          </tbody>
        </table>
{:else if section === 'roles' && data}
        <h2>{t('god.nav.roles')}</h2>
        <p class="note">{t('god.role.auditHelp')}</p>
        <table data-testid="role-audit">
          <thead><tr><th>{t('god.role.auditAt')}</th><th>{t('god.role.auditPlayer')}</th><th>{t('god.role.auditFrom')}</th><th>{t('god.role.auditTo')}</th><th>{t('god.role.auditBy')}</th><th>{t('god.role.auditReason')}</th></tr></thead>
          <tbody>
            {#each data.grants ?? [] as g (g.id)}
              <tr>
                <td>{@render when(g.at)}</td>
                <td><a href="#/players/{encodeURIComponent(g.player_id)}"><code>{short(g.player_id)}</code></a></td>
                <td>{roleName(g.from_role)}</td>
                <td>{roleName(g.to_role)}</td>
                <td>{g.actor_id === 'password' ? t('god.role.byPassword') : g.actor_id === 'seed' ? t('god.role.bySeed') : short(g.actor_id)}</td>
                <td>{t(`god.role.reason.${g.reason}`) === `god.role.reason.${g.reason}` ? g.reason : t(`god.role.reason.${g.reason}`)}</td>
              </tr>
            {:else}
              <tr><td colspan="6">{t('god.empty')}</td></tr>
            {/each}
          </tbody>
        </table>
{:else if section === 'policies'}
  <PoliciesPage {wide} {onFlash} {onAuthError} />
{:else if section === 'groups'}
  <GroupsPage {wide} {canLink} {isSuper} {githubCallback} {onCallbackDone} {onFlash} {onAuthError} />
{:else if !loadError}
        <p class="center">{t('god.loading')}</p>
{/if}

    {#if roleAsk}
      <div class="role-scrim" role="presentation" onclick={() => (roleAsk = null)}>
        <div class="role-sheet" role="alertdialog" aria-modal="true" aria-label={t('god.role.confirmTitle')} data-testid="role-confirm" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => { if (e.key === 'Escape') roleAsk = null; }}>
          <h2>{t('god.role.confirmTitle')}</h2>
          <p data-testid="role-confirm-body">{t('god.role.confirmBody', { nick: roleAsk.nick, from: roleName(roleAsk.from), to: roleName(roleAsk.to) })}</p>
          <p class="note">{roleNote(roleAsk)}</p>
          <div class="role-row">
            <button type="button" class="danger" data-testid="role-confirm-yes" disabled={roleBusy} onclick={applyRole}>{t('god.role.confirm')}</button>
            <button type="button" data-testid="role-confirm-no" onclick={() => (roleAsk = null)}>{t('god.role.cancel')}</button>
          </div>
        </div>
      </div>
    {/if}

<style>
  .gerr { color: var(--danger); }
  .warn { color: var(--accent); }
  .line .tomb { color: var(--accent); }
  .card { background: var(--surface-2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; display: grid; gap: 4px; }
  .card strong { font-size: 1.8em; color: var(--cyan); }
  .card strong.sm { font-size: 1em; }
  h2 { font-size: 1.1em; margin: 18px 0 8px; }
  h3 { font-size: 1em; margin: 12px 0 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 0.92em; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
  th { opacity: 0.7; font-weight: 700; }
  a { color: var(--cyan); }
  code { font-size: 0.85em; opacity: 0.8; }
  .note { opacity: 0.6; font-size: 0.85em; }
  .search { display: flex; gap: 8px; margin: 8px 0 16px; flex-wrap: wrap; }
  .search input { flex: 1; min-width: 160px; }
  .pager { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 16px 0 8px; }
  .page-btn { min-height: 44px; min-width: 88px; padding: 8px 14px; }
  .pager span { font-size: 0.95em; }
  label { display: grid; gap: 6px; }
  input, select { padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--foam); }
  button { padding: 10px 14px; border-radius: 10px; border: 1px solid var(--cyan); background: var(--chip); color: var(--foam); font-weight: 700; cursor: pointer; }
  button:disabled { opacity: 0.45; cursor: default; }
  button.danger { background: var(--danger); border-color: var(--danger); }
  button.sm { padding: 4px 8px; font-size: 0.85em; }
  .admin { margin-top: 24px; padding: 16px; border: 1px solid var(--danger); border-radius: 12px; }
  .danger-note { color: var(--text); font-size: 0.9em; }
  .gback { display: inline-block; margin-bottom: 8px; }
  .role { display: inline-block; font-size: 0.75em; font-weight: 800; letter-spacing: 0.04em; padding: 2px 8px; border-radius: 999px; background: var(--surface); color: var(--text); }
  .role.beta_player { background: var(--surface); color: var(--accent); }
  .role.god { background: var(--surface); color: var(--accent); }
  .role.super_god { background: var(--surface); color: var(--text); }
  .role-cell { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
  .role-act { min-height: 32px; white-space: nowrap; }
  .roles { margin: 16px 0; padding: 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface-2); }
  .role-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
  .role-scrim { position: fixed; inset: 0; z-index: 60; background: var(--scrim); display: flex; align-items: center; justify-content: center; padding: 16px; }
  .role-sheet { width: min(420px, 100%); background: var(--surface); border: 1px solid var(--cyan); border-radius: 16px; padding: 18px; }
  .role-sheet h2 { margin-top: 0; }
  .tags { display: inline-flex; flex-wrap: wrap; gap: 3px; }
  .tag { margin-left: 6px; font-size: 0.75em; padding: 1px 6px; border-radius: 6px; background: var(--surface); color: var(--accent); }
  .tag.warn { background: var(--surface); }
  .tags.none { opacity: 0.5; font-size: 11px; }
  .chips { display: flex; flex-wrap: nowrap; gap: 8px; margin: 8px 0 12px; overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; padding-bottom: 4px; max-width: 100%; min-width: 0; overscroll-behavior-x: contain; -webkit-overflow-scrolling: touch; }
  .chip { flex: none; border-radius: 999px; padding: 6px 12px; border: 1px solid var(--cyan); background: var(--surface); color: var(--foam); font-weight: 700; }
  .chip.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .ua-sort { display: grid; gap: 6px; margin: 0 0 16px; max-width: 100%; min-width: 0; }
  .ua-sort label { display: grid; gap: 6px; font-size: 0.9em; color: var(--text-muted); }
  .ua-sort select { width: 100%; max-width: 100%; min-height: 44px; }
  .token-once { border: 2px solid var(--cyan); background: var(--hud); border-radius: 12px; padding: 12px; margin: 0 0 16px; display: grid; gap: 8px; }
  .token-once code { word-break: break-all; color: var(--cyan); }
  .sa-create { display: flex; gap: 8px; align-items: end; flex-wrap: wrap; margin: 0 0 16px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; margin-bottom: 14px; }
  .rows, .pcards { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .rows > li, .pcards > li { margin: 0; }
  .av { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: var(--chip); color: var(--accent); font-weight: 700; flex: none; }
  .empty { padding: 10px 12px; color: var(--text-muted); list-style: none; }
  .when { all: unset; cursor: pointer; color: inherit; font-size: inherit; text-decoration: underline dotted color-mix(in srgb, var(--text-muted) 60%, transparent); text-underline-offset: 3px; }
  .ua-head { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; }
  .ua-title { flex: 1; min-width: 0; margin: 0; font-size: 1.1em; }
  .ua-id { display: inline-flex; align-items: center; gap: 6px; }
  .ua-copy { min-height: 32px; min-width: 32px; padding: 4px 8px; display: inline-grid; place-items: center; }
  .ua-copy-ic { display: block; }
  .tag.off { opacity: 0.65; }
  .pcard { display: grid; gap: 8px; padding: 12px; border-radius: 14px; background: color-mix(in srgb, var(--surface) 80%, transparent); border: 1px solid color-mix(in srgb, var(--border) 22%, transparent); color: var(--text); text-decoration: none; }
  .pcard .head { display: flex; align-items: center; gap: 10px; }
  .pcard-main { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; color: inherit; text-decoration: none; }
  .pcard .head .t { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .kv { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; font-size: 12px; color: var(--text-muted); }
  .kv b { display: block; font-size: 14px; color: var(--text); }
  .pcard .tags { margin-top: 2px; }
  .pcard .tag { margin: 0; background: var(--chip); color: var(--chip-ink); }
  .center { text-align: center; padding: 40px; }
  pre { background: var(--surface-2); padding: 10px; border-radius: 10px; font-size: 0.8em; overflow: auto; max-height: 260px; overscroll-behavior-y: contain; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; font-size: 0.9em; }
  dt { opacity: 0.7; }
  dd { margin: 0; word-break: break-all; }
  @media (max-width: 899px) {
    table.wide { display: block; overflow-x: auto; overscroll-behavior: contain; white-space: nowrap; }
  }
</style>
