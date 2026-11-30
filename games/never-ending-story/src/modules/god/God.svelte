<script lang="ts">
  import { onMount } from 'svelte';
  import { t, setLocale, getLocale, GOD_LOCALE_KEY, isLocale, detectLocale, type Locale } from '../../lib/i18n';
  import { appStorage } from '../../lib/deployment';
  import { ApiError, fmtDate, fmtTime, god, hasPlayerSession, short } from './api';
  import { atLeast, type Role } from '../../lib/roles';
  import GodModule from './GodModule.svelte';
  import SnapshotPage from './SnapshotPage.svelte';
  import { GodShares } from '../share';
  import '../../app.css';
  import { version } from '../../../package.json';

  (function initGodLocale() {
    const stored = appStorage.getItem(GOD_LOCALE_KEY);
    const next = isLocale(stored) ? stored : detectLocale(typeof navigator === 'undefined' ? undefined : navigator);
    setLocale(next);
    if (!isLocale(stored)) appStorage.setItem(GOD_LOCALE_KEY, next);
  })();

  function setGodLocale(next: Locale): void {
    setLocale(next);
    appStorage.setItem(GOD_LOCALE_KEY, next);
  }


  type Row = Record<string, any>;
  type Section = 'dashboard' | 'players' | 'line' | 'games' | 'events' | 'modules' | 'snapshots' | 'shares' | 'wishes' | 'accounts' | 'roles';
  const ALL_SECTIONS: Section[] = ['dashboard', 'players', 'line', 'games', 'events', 'modules', 'snapshots', 'shares', 'wishes', 'accounts', 'roles'];
  const DIFFS = ['easy', 'medium', 'hard'];

  let authed = $state<boolean | null>(null);
  let notConfigured = $state(false);
  let password = $state('');
  let loginError = $state('');
  let busy = $state(false);
  let accountBusy = $state(false);
  /** After a token-session logout, do not auto-enter again until the player asks. */
  let skipAutoEnter = $state(false);
  type Session = { role: Role; via: 'password' | 'token'; playerId: string | null; bootstrapEligible: boolean };
  let session = $state<Session | null>(null);
  // Path deep links (/never/god/games/stirfry) map onto the hash router.
  // A snapshot link stays on its path so it can open without a God session.
  const snapshotPath = /\/snapshot\/([^/]+)$/.exec(location.pathname);
  const snapshotId = snapshotPath ? decodeURIComponent(snapshotPath[1]) : null;
  const snapshotToken = new URLSearchParams(location.search).get('t') ?? '';
  const deep = /\/god\/(.+)$/.exec(location.pathname);
  if (deep && !snapshotId && !location.hash) history.replaceState(null, '', `${location.pathname.slice(0, location.pathname.indexOf('/god/'))}/god#/${deep[1]}`);
  let route = $state(location.hash);
  let drawer = $state(false);
  let data = $state<Row | null>(null);
  let detail = $state<Row | null>(null);
  let loadError = $state('');
  let query = $state('');
  let playerPage = $state(1);
  let boardGame = $state('cross');
  let boardDiff = $state('easy');
  let board = $state<Row[] | null>(null);
  let toast = $state('');
  let renameTo = $state('');
  let confirmText = $state('');
  type RoleName = 'player' | 'god' | 'super_god';
  /** Pending role change shown in the confirmation sheet. */
  let roleAsk = $state<{ id: string; nick: string; from: RoleName; to: RoleName } | null>(null);
  let roleBusy = $state(false);
  const KIND_ORDER = ['core', 'character', 'cutscene', 'minigame-core', 'engine', 'pack', 'feature', 'minigame', 'event-core', 'event', 'admin'];
  /** Old registries stored kind "edition". Group them with packs. */
  const normalizeKind = (k: string) => (k === 'edition' ? 'pack' : k);
  const packOf = (m: Row) => (m.pack ?? m.edition ?? null) as { mechanism?: string } | null;
  const GAME_MODULE: Record<string, string> = { cross: 'crossword', jig: 'jigsaw', slide: 'slide', stirfry: 'stirfry' };
  let kindFilter = $state('all');
  let collapsed = $state<Record<string, boolean>>({});
  const kindName = (k: string) => {
    const key = normalizeKind(k);
    return t(`god.mod.kind.${key}`) === `god.mod.kind.${key}` ? key : t(`god.mod.kind.${key}`);
  };

  const parts = $derived(route.replace(/^#\/?/, '').split('/'));
  const canManageRoles = $derived(!!session && atLeast(session.role, 'super_god'));
  const navSections = $derived<Section[]>(canManageRoles ? ALL_SECTIONS : ALL_SECTIONS.filter((sec) => sec !== 'roles' && sec !== 'accounts'));
  const section = $derived<Section>(navSections.includes(parts[0] as Section) ? (parts[0] as Section) : (navSections[0] ?? 'dashboard'));
  const playerId = $derived(section === 'players' && parts[1] ? decodeURIComponent(parts[1]) : null);
  const subId = $derived((section === 'games' || section === 'modules') && parts[1] ? decodeURIComponent(parts[1]) : null);
  const modules = $derived<Row[]>(section === 'modules' && Array.isArray(data?.modules) ? data.modules.map((m: Row) => ({ ...m, kind: normalizeKind(String(m.kind)), pack: packOf(m) })) : []);
  const kinds = $derived.by((): string[] => {
    const present = [...new Set(modules.map((m) => String(m.kind)))];
    return [...KIND_ORDER.filter((k) => present.includes(k)), ...present.filter((k) => !KIND_ORDER.includes(k)).sort()];
  });

  // Win reports (0.7.0) also name unranked games (typing, typist, piano...): fall back to the game's own title.
  const gameName = (g: string) => {
    const k = `god.game.${g}`;
    const name = t(k);
    if (name !== k) return name;
    const title = t(`${g}.title`);
    return title !== `${g}.title` ? title : g;
  };
  const diffName = (d: string) => (d === 'normal' ? t('god.games.normal') : t(`challenge.diff.${d}`));
  function flash(msg: string) { toast = msg; setTimeout(() => (toast = ''), 2500); }
  function errText(e: unknown): string {
    if (e instanceof ApiError) {
      if (e.status === 401) { authed = false; session = null; return t('god.err.session'); }
      return t('god.err.api', { code: e.code });
    }
    return t('god.err.api', { code: '?' });
  }

  function readSession(data: Record<string, unknown>): Session {
    const role = data.role === 'super_god' || data.role === 'god' ? data.role : 'player';
    return {
      role,
      via: data.via === 'token' ? 'token' : 'password',
      playerId: typeof data.playerId === 'string' ? data.playerId : null,
      bootstrapEligible: data.bootstrapEligible === true,
    };
  }

  async function enterWithMe(): Promise<boolean> {
    const me = await god<Record<string, unknown>>('me');
    const next = readSession(me);
    if (!atLeast(next.role, 'god')) return false;
    session = next;
    authed = true;
    skipAutoEnter = false;
    return true;
  }

  async function checkSession() {
    try {
      if (skipAutoEnter) { authed = false; return; }
      if (await enterWithMe()) return;
      authed = false;
    } catch (e) {
      authed = false;
      session = null;
      notConfigured = e instanceof ApiError && e.code === 'not-configured';
    }
  }

  async function login(event: SubmitEvent) {
    event.preventDefault();
    busy = true; loginError = '';
    try {
      await god('login', { method: 'POST', body: JSON.stringify({ password }) });
      password = '';
      skipAutoEnter = false;
      if (!(await enterWithMe())) authed = true;
      void load();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'locked') loginError = t('god.login.locked', { min: Math.ceil(Number(e.data.retryAfterSec ?? 900) / 60) });
      else if (e instanceof ApiError && e.code === 'bad-password') loginError = t('god.login.bad', { n: Number(e.data.attemptsLeft ?? 0) });
      else if (e instanceof ApiError && e.code === 'not-configured') { notConfigured = true; loginError = t('god.login.notConfigured'); }
      else loginError = errText(e);
    } finally { busy = false; }
  }

  async function loginWithAccount() {
    accountBusy = true; loginError = '';
    try {
      skipAutoEnter = false;
      if (!(await enterWithMe())) loginError = t('god.login.accountForbidden');
      else void load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) loginError = t('god.login.accountForbidden');
      else if (e instanceof ApiError && e.status === 401) loginError = t('god.login.accountMissing');
      else if (e instanceof ApiError && e.code === 'not-configured') { notConfigured = true; loginError = t('god.login.notConfigured'); }
      else loginError = errText(e);
    } finally { accountBusy = false; }
  }

  async function logout() {
    try { await god('logout', { method: 'POST' }); } catch { /* ignore */ }
    if (session?.via === 'token') skipAutoEnter = true;
    session = null;
    authed = false;
  }

  async function bootstrapSelf() {
    if (!session?.bootstrapEligible || roleBusy) return;
    roleBusy = true;
    try {
      await god('bootstrap-super', { method: 'POST', body: '{}' });
      flash(t('god.role.bootstrapOk'));
      await enterWithMe();
      void load();
    } catch (e) {
      flash(e instanceof ApiError && t(`god.role.err.${e.code}`) !== `god.role.err.${e.code}` ? t(`god.role.err.${e.code}`) : errText(e));
    } finally { roleBusy = false; }
  }

  async function load() {
    if (!authed) return;
    loadError = ''; data = null; detail = null;
    try {
      if (section === 'dashboard') data = await god<Row>('dashboard');
      else if (section === 'players') {
        if (playerId) { detail = await god<Row>(`players/${encodeURIComponent(playerId)}`); renameTo = String(detail.player?.nickname ?? ''); confirmText = ''; }
        else data = await god<Row>(`players?q=${encodeURIComponent(query)}&page=${playerPage}`);
      } else if (subId) { data = null; }
      else if (section === 'games') { data = await god<Row>('games'); await loadBoard(); }
      else if (section === 'events') data = await god<Row>('events');
      else if (section === 'line') data = await god<Row>('line');
      else if (section === 'modules') data = ((await god<Row>('modules')) as Row).registry;
      else if (section === 'snapshots') data = await god<Row>('snapshots');
      else if (section === 'shares') data = { ok: true };
      else if (section === 'wishes') data = await god<Row>(`wishes?order=desc&limit=100${wishUnread ? '&unread=1' : ''}${wishStatus ? `&status=${wishStatus}` : ''}`);
      else if (section === 'accounts') data = await god<Row>('service-accounts');
      else if (section === 'roles') data = await god<Row>('roles/audit?limit=100');
    } catch (e) { loadError = errText(e); }
  }

  async function loadBoard() {
    board = null;
    try { board = ((await god(`games/${boardGame}/board?difficulty=${boardDiff}`)) as Row).rows; } catch (e) { loadError = errText(e); }
  }

  async function rename() {
    if (!detail) return;
    try {
      await god(`players/${encodeURIComponent(detail.player.playerId)}`, { method: 'PATCH', body: JSON.stringify({ nickname: renameTo }) });
      flash(t('god.player.renamed')); await load();
    } catch (e) { flash(errText(e)); }
  }

  const roleName = (r: unknown) => t(`god.role.${r === 'god' || r === 'super_god' ? r : 'player'}`);
  /** Moves an admin can make from a role. SUPER GOD is only ever granted here, behind the admin password. */
  const roleMoves = (r: unknown): { to: RoleName; label: string }[] =>
    r === 'super_god' ? [{ to: 'god', label: t('god.role.demoteGod') }]
    : r === 'god' ? [{ to: 'player', label: t('god.role.demotePlayer') }, { to: 'super_god', label: t('god.role.makeSuper') }]
    : [{ to: 'god', label: t('god.role.promoteGod') }];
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
    a.from === 'super_god' ? t('god.role.noteFromSuper') : a.to === 'super_god' ? t('god.role.noteToSuper') : a.to === 'god' ? t('god.role.noteToGod') : t('god.role.noteToPlayer');

  async function removePlayer() {
    if (!detail) return;
    const id = String(detail.player.playerId);
    if (confirmText.trim() !== short(id)) return;
    try {
      await god(`players/${encodeURIComponent(id)}`, { method: 'DELETE' });
      flash(t('god.player.deleted')); location.hash = '#/players';
    } catch (e) { flash(errText(e)); }
  }

  async function removeRun(row: Row) {
    if (!confirm(t('god.games.confirmRemove', { nick: row.nickname || '?', score: row.score }))) return;
    try {
      await god(`runs/${encodeURIComponent(row.sessionId)}`, { method: 'DELETE' });
      flash(t('god.games.removed')); await loadBoard();
    } catch (e) { flash(errText(e)); }
  }

  function statFor(game: string, diff: string): Row | undefined {
    return (data?.stats as Row[] | undefined)?.find((s) => s.game === game && s.difficulty === diff);
  }

  let wishUnread = $state(false);
  let wishStatus = $state('');
  const WISH_STATUSES = ['new', 'accepted', 'rejected', 'in_progress', 'released'] as const;
  async function markWishRead(id: string) {
    try {
      await god('wishes/mark-read', { method: 'POST', body: JSON.stringify({ ids: [id] }) });
      await load();
    } catch (e) { flash(errText(e)); }
  }
  async function decideWish(id: string, action: 'accept' | 'reject') {
    try {
      await god(`wishes/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: '{}' });
      await load();
    } catch (e) { flash(errText(e)); }
  }
  let saName = $state('grant-a-wish-bot');
  let saToken = $state('');
  async function createAccount() {
    try {
      const out = await god<Row>('service-accounts', { method: 'POST', body: JSON.stringify({ name: saName.trim() }) });
      saToken = String(out.token ?? '');
      flash(t('god.accounts.created'));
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

  async function revokeSnapshot(id: string) {
    try {
      await god(`snapshots/${encodeURIComponent(id)}`, { method: 'DELETE' });
      flash(t('god.snap.revokedDone'));
      await load();
    } catch (e) { flash(errText(e)); }
  }

  onMount(() => {
    const onHash = () => { route = location.hash; drawer = false; };
    addEventListener('hashchange', onHash);
    void checkSession();
    return () => removeEventListener('hashchange', onHash);
  });

  $effect(() => {
    void route;
    if (authed) void load();
  });
</script>

<!-- 0.7.0 score tags (god 2.4.0): device · platform · app/browser · typing help; the full User-Agent is the tooltip. -->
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

{#if snapshotId}
  <SnapshotPage id={snapshotId} token={snapshotToken} />
{:else if authed === null}
  <p class="center">{t('god.loading')}</p>
{:else if !authed}
  <main class="login">
    <form onsubmit={login}>
      <h1>Game of Dev</h1>
      <p>{t('god.login.subtitle')}</p>
      <div class="lang-row" data-testid="god-language">
        <span>{t('god.locale')}</span>
        <button type="button" class="choice" class:on={getLocale() === 'th'} aria-pressed={getLocale() === 'th'} data-testid="god-lang-th" onclick={() => setGodLocale('th')}>{t('god.lang.th')}</button>
        <button type="button" class="choice" class:on={getLocale() === 'en'} aria-pressed={getLocale() === 'en'} data-testid="god-lang-en" onclick={() => setGodLocale('en')}>{t('god.lang.en')}</button>
      </div>
      {#if notConfigured}<p class="warn">{t('god.login.notConfigured')}</p>{/if}
      {#if hasPlayerSession()}
        <button type="button" class="account" data-testid="god-login-account" disabled={accountBusy || busy} onclick={loginWithAccount}>{accountBusy ? t('god.loading') : t('god.login.account')}</button>
        <p class="or">{t('god.login.orPassword')}</p>
      {:else}
        <p class="hint">{t('god.login.accountHint')}</p>
      {/if}
      <label>{t('god.login.password')}
        <input type="password" autocomplete="current-password" bind:value={password} />
      </label>
      <button type="submit" disabled={busy || accountBusy || !password}>{busy ? t('god.loading') : t('god.login.submit')}</button>
      {#if loginError}<p class="gerr" role="alert">{loginError}</p>{/if}
    </form>
  </main>
{:else}
  <div class="shell">
    <header>
      <b>Game of Dev</b>
      <span class="crumb">{t(`god.nav.${section}`)}</span>
      {#if session}<span class="role-pill" data-testid="god-session-role">{roleName(session.role)}</span>{/if}
      <div class="lang-row header-lang" data-testid="god-language">
        <button type="button" class="choice" class:on={getLocale() === 'th'} aria-pressed={getLocale() === 'th'} data-testid="god-lang-th" onclick={() => setGodLocale('th')}>{t('god.lang.th')}</button>
        <button type="button" class="choice" class:on={getLocale() === 'en'} aria-pressed={getLocale() === 'en'} data-testid="god-lang-en" onclick={() => setGodLocale('en')}>{t('god.lang.en')}</button>
      </div>
      <button type="button" class="burger" aria-label={t('god.menu')} onclick={() => (drawer = !drawer)}>☰</button>
    </header>
    <main class="content">
      {#if session?.bootstrapEligible}
        <div class="bootstrap" data-testid="god-bootstrap">
          <p>{t('god.role.bootstrapHelp')}</p>
          <button type="button" data-testid="god-bootstrap-btn" disabled={roleBusy} onclick={bootstrapSelf}>{t('god.role.bootstrap')}</button>
        </div>
      {/if}
      {#if loadError}<p class="gerr">{loadError} <button type="button" onclick={load}>{t('god.retry')}</button></p>{/if}

      {#if section === 'dashboard' && data}
        <div class="cards">
          {#each [['players', data.counts.players], ['runs', data.counts.runs], ['active24', data.counts.active24], ['active7', data.counts.active7], ['new7', data.counts.new7]] as [k, v] (k)}
            <div class="card"><small>{t(`god.dash.${k}`)}</small><strong>{v}</strong></div>
          {/each}
        </div>
        <h2>{t('god.dash.byGame')}</h2>
        <table><thead><tr><th>{t('god.col.game')}</th><th>{t('god.col.diff')}</th><th>{t('god.col.runs')}</th><th>{t('god.col.best')}</th></tr></thead>
          <tbody>{#each data.byGame as r (r.game + r.difficulty)}<tr><td>{gameName(r.game)}</td><td>{diffName(r.difficulty)}</td><td>{r.n}</td><td>{r.best}</td></tr>{:else}<tr><td colspan="4">{t('god.empty')}</td></tr>{/each}</tbody></table>
        <div class="two">
          <section><h2>{t('god.dash.recentRuns')}</h2>
            <table><tbody>{#each data.recentRuns as r (r.sessionId)}<tr><td><a href="#/players/{encodeURIComponent(r.playerId)}">{r.nickname || short(r.playerId)}</a></td><td>{gameName(r.game)} · {diffName(r.difficulty)}</td><td>{r.score}</td><td>{@render scoreTags(r)}</td><td>{fmtDate(r.ts)}</td></tr>{:else}<tr><td>{t('god.empty')}</td></tr>{/each}</tbody></table>
            <h2>{t('god.dash.recentWins')}</h2>
            <table data-testid="god-recent-wins"><tbody>{#each data.recentWins ?? [] as w (w.id)}<tr><td><a href="#/players/{encodeURIComponent(w.playerId)}">{w.nickname || short(w.playerId)}</a></td><td>{gameName(w.game)}{w.difficulty ? ` · ${diffName(w.difficulty)}` : ''}</td><td>{w.score ?? '–'}</td><td>{@render scoreTags(w)}</td><td>{fmtDate(w.ts)}</td></tr>{:else}<tr><td>{t('god.empty')}</td></tr>{/each}</tbody></table>
          </section>
          <section><h2>{t('god.dash.recentPlayers')}</h2>
            <table><tbody>{#each data.recentPlayers as p (p.playerId)}<tr><td><a href="#/players/{encodeURIComponent(p.playerId)}">{p.nickname || t('god.noName')}</a></td><td><code>{short(p.playerId)}</code></td><td>{fmtDate(p.created_at)}</td></tr>{:else}<tr><td>{t('god.empty')}</td></tr>{/each}</tbody></table>
          </section>
        </div>
        <p class="note">{t('god.dash.note', { at: fmtDate(data.now) })}</p>
      {:else if section === 'players' && !playerId}
        <form class="search" onsubmit={(e) => { e.preventDefault(); playerPage = 1; void load(); }}>
          <input type="search" placeholder={t('god.player.search')} bind:value={query} />
          <button type="submit">{t('god.player.searchBtn')}</button>
        </form>
        {#if data}
          <table class="wide"><thead><tr><th>{t('god.col.nick')}</th><th>ID</th><th>{t('god.col.role')}</th><th>{t('god.col.created')}</th><th>{t('god.col.lastSeen')}</th><th>{t('god.col.runs')}</th><th>{t('god.col.best')}</th><th>{t('god.col.events')}</th></tr></thead>
            <tbody>{#each data.players as p (p.playerId)}
              <tr><td><a href="#/players/{encodeURIComponent(p.playerId)}">{p.nickname || t('god.noName')}</a>{#if !p.registered}<span class="tag">{t('god.player.unclaimed')}</span>{/if}</td><td><code>{short(p.playerId)}</code></td><td><div class="role-cell"><span class="role {p.role}" data-testid="role-badge" data-role={p.role}>{roleName(p.role)}</span>{#if canManageRoles && p.registered}{@const move = roleMoves(p.role)[0]}<button type="button" class="sm role-act" data-testid="role-action" onclick={() => askRole(p, move.to)}>{move.label}</button>{:else if canManageRoles}<small class="note" title={t('god.role.needRegistered')}>–</small>{/if}</div></td><td>{fmtDate(p.created_at)}</td><td>{fmtDate(p.last_seen)}</td><td>{p.runs}</td><td>{p.best ?? '–'}</td><td>{p.events ? String(p.events).split(',').map((s) => { const [id, st] = s.split(':'); return `${id} ${t(`god.status.${st}`)}`; }).join(', ') : '–'}</td></tr>
            {:else}<tr><td colspan="8">{t('god.empty')}</td></tr>{/each}</tbody></table>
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
          <div class="card"><small>{t('god.col.lastSeen')}</small><strong class="sm">{fmtDate(detail.player.last_seen)}</strong></div>
          <div class="card"><small>{t('god.col.runs')}</small><strong>{detail.runs.length}</strong></div>
          <div class="card"><small>{t('god.player.registered')}</small><strong class="sm">{detail.player.registered ? t('god.yes') : t('god.no')}</strong></div>
          <div class="card"><small>{t('god.col.role')}</small><strong class="sm"><span class="role {detail.player.role}" data-testid="role-badge" data-role={detail.player.role}>{roleName(detail.player.role)}</span></strong></div>
        </div>
        <section class="roles" data-testid="role-panel">
          <h2>{t('god.role.manage')}</h2>
          <p class="note">{t('god.role.help')}</p>
          {#if detail.player.role_updated_at}<p class="note">{t('god.role.updated', { at: fmtDate(detail.player.role_updated_at) })} · {t('god.role.updatedBy', { by: detail.player.role_updated_by === 'password' ? t('god.role.byPassword') : short(detail.player.role_updated_by) })}</p>{/if}
          {#if canManageRoles}
          <div class="role-row">
            {#each roleMoves(detail.player.role) as mv (mv.to)}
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
      {:else if subId}
        {#key subId}<GodModule id={subId} onError={(e) => (loadError = errText(e))} />{/key}
      {:else if section === 'games' && data}
        <table class="wide"><thead><tr><th>{t('god.col.game')}</th>{#each DIFFS as d (d)}<th>{diffName(d)}<br /><small>{t('god.games.cell')}</small></th>{/each}</tr></thead>
          <tbody>{#each data.games as g (g)}<tr><td><a href="#/games/{GAME_MODULE[g] ?? g}">{gameName(g)}</a></td>
            {#if g === 'stirfry'}{#each ['easy', 'normal', 'hard'] as d (d)}{@const s = statFor(g, d)}<td>{#if s}{d === 'normal' ? `${t('god.games.normal')}: ` : ''}{s.runs} · {s.players} · <b>{s.best}</b> · {fmtTime(s.fastest)}{:else}–{/if}</td>{/each}
            {:else}{#each DIFFS as d (d)}{@const s = statFor(g, d)}<td>{#if s}{s.runs} · {s.players} · <b>{s.best}</b> · {fmtTime(s.fastest)}{:else}–{/if}</td>{/each}{/if}
          </tr>{/each}</tbody></table>
        <h2>{t('god.games.board')}</h2>
        <div class="search">
          <select bind:value={boardGame} onchange={() => { boardDiff = boardGame === 'stirfry' ? 'normal' : 'easy'; void loadBoard(); }}>{#each ['cross', 'jig', 'slide', 'stirfry'] as g (g)}<option value={g}>{gameName(g)}</option>{/each}</select>
          <select bind:value={boardDiff} onchange={loadBoard}>{#each boardGame === 'stirfry' ? ['easy', 'normal', 'hard'] : DIFFS as d (d)}<option value={d}>{diffName(d)}</option>{/each}</select>
        </div>
        {#if board}
          <table class="wide"><thead><tr><th>#</th><th>{t('god.col.nick')}</th><th>{t('god.col.score')}</th><th>{t('god.col.time')}</th><th>{t('god.col.verified')}</th><th>{t('god.col.when')}</th><th></th></tr></thead>
            <tbody>{#each board as r, i (r.sessionId)}<tr><td>{i + 1}</td><td><a href="#/players/{encodeURIComponent(r.playerId)}">{r.nickname || short(r.playerId)}</a></td><td>{r.score}</td><td>{fmtTime(r.timeMs)}</td><td>{r.verified ? '✓' : '–'}</td><td>{fmtDate(r.ts)}</td><td><button type="button" class="danger sm" onclick={() => removeRun(r)}>{t('god.games.remove')}</button></td></tr>
            {:else}<tr><td colspan="7">{t('god.empty')}</td></tr>{/each}</tbody></table>
        {/if}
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
      {:else if section === 'events' && data}
        {#each data.events as e (e.eventId)}
          <section class="event">
            <h2>{t(`god.event.${e.eventId}`) === `god.event.${e.eventId}` ? e.eventId : t(`god.event.${e.eventId}`)}</h2>
            <div class="cards">
              <div class="card"><small>{t('god.events.started')}</small><strong>{e.started}</strong></div>
              <div class="card"><small>{t('god.events.completed')}</small><strong>{e.completed}</strong></div>
              <div class="card"><small>{t('god.events.rate')}</small><strong>{e.started ? Math.round((e.completed / e.started) * 100) : 0}%</strong></div>
            </div>
            <h3>{t('god.events.funnel')}</h3>
            {#each data.steps as step (step)}
              <div class="bar"><span>{t(`god.step.${step}`)}</span><i style="width:{e.started ? (e.funnel[step] / e.started) * 100 : 0}%"></i><b>{e.funnel[step]}</b></div>
            {/each}
          </section>
        {:else}<p>{t('god.empty')}</p>{/each}
        <p class="note">{t('god.events.note')}</p>
      {:else if section === 'modules' && data}
        <p class="note">{t('god.mod.app', { v: data.appVersion, at: fmtDate(Date.parse(data.generatedAt)) })}</p>
        <div class="chips" role="group" aria-label={t('god.mod.kind')}>
          <button type="button" class="chip" class:on={kindFilter === 'all'} aria-pressed={kindFilter === 'all'} onclick={() => (kindFilter = 'all')}>{t('god.mod.all')} <small>{modules.length}</small></button>
          {#each kinds as k (k)}
            <button type="button" class="chip" class:on={kindFilter === k} aria-pressed={kindFilter === k} onclick={() => (kindFilter = k)}>{kindName(k)} <small>{modules.filter((m) => m.kind === k).length}</small></button>
          {/each}
        </div>
        {#each kinds.filter((k) => kindFilter === 'all' || kindFilter === k) as k (k)}
          {@const mods = modules.filter((m) => m.kind === k).sort((x, y) => String(x.name).localeCompare(String(y.name)))}
          <section class="kgroup">
            <button type="button" class="khead" aria-expanded={!collapsed[k]} onclick={() => (collapsed = { ...collapsed, [k]: !collapsed[k] })}>
              <span class="caret">{collapsed[k] ? '▸' : '▾'}</span> <b>{kindName(k)}</b> <span class="tag kind">{mods.length}</span>
            </button>
            {#if !collapsed[k]}
              <table class="wide"><thead><tr><th>{t('god.mod.name')}</th><th>{t('god.mod.version')}</th><th>{t('god.mod.deps')}</th><th>{t('god.mod.size')}</th><th>{t('god.mod.hash')}</th><th>{t('god.mod.commit')}</th></tr></thead>
                <tbody>{#each mods as m (m.id)}
                  <tr><td><a href="#/modules/{m.id}"><b>{m.name}</b></a><br /><code>{m.id}</code>{#if m.pack}<br /><small>↳ {m.pack.mechanism}</small>{/if}</td><td><b>{m.version}</b></td>
                    <td>{#each m.dependsOn as d (d.id)}<div class:bad={!d.ok}>{d.ok ? '✓' : '✗'} {d.id} {d.range} <small>({d.version ?? '–'})</small></div>{:else}–{/each}</td>
                    <td>{(m.size / 1024).toFixed(1)} KB<br /><small>{m.files} {t('god.mod.files')}</small></td><td><code>{m.hash}</code></td>
                    <td>{#if m.lastCommit}<code>{m.lastCommit.sha.slice(0, 7)}</code> <small>{fmtDate(Date.parse(m.lastCommit.date))}</small><br /><small>{m.lastCommit.subject}</small>{:else}–{/if}</td></tr>
                {/each}</tbody></table>
            {/if}
          </section>
        {/each}
        <p class="note">{t('god.mod.note')}</p>
      {:else if section === 'snapshots' && data}
        <h2>{t('god.snap.list')}</h2>
        <table>
          <thead><tr><th>{t('god.snap.titleCol')}</th><th>{t('god.snap.expires')}</th><th></th></tr></thead>
          <tbody>
            {#each data.snapshots ?? [] as item (item.id)}
              <tr>
                <td>{item.title}<br /><code>{item.id.slice(0, 12)}</code></td>
                <td>{fmtDate(item.exp)}</td>
                <td><button type="button" onclick={() => revokeSnapshot(item.id)}>{t('god.snap.revoke')}</button></td>
              </tr>
            {:else}
              <tr><td colspan="3">{t('god.snap.empty')}</td></tr>
            {/each}
          </tbody>
        </table>
      {:else if section === 'shares'}
        <GodShares />
      {:else if section === 'wishes' && data}
        <h2>{t('god.wishes.title')}</h2>
        <div class="wish-filter" data-testid="god-wishes-filters">
          <button type="button" class="chip" class:on={!wishStatus} data-testid="wish-filter-all" onclick={() => { wishStatus = ''; void load(); }}>{t('god.wishes.filterAll')}</button>
          {#each WISH_STATUSES as st (st)}
            <button type="button" class="chip" class:on={wishStatus === st} data-testid={`wish-filter-${st}`} onclick={() => { wishStatus = st; void load(); }}>{t(`god.wishes.status.${st}`)}</button>
          {/each}
          <label class="wish-unread"><input type="checkbox" data-testid="god-wishes-unread" checked={wishUnread} onchange={(e) => { wishUnread = e.currentTarget.checked; void load(); }} /> {t('god.wishes.unreadOnly')}</label>
        </div>
        <table data-testid="god-wishes">
          <tbody>
            {#each data.wishes ?? [] as w (w.id)}
              <tr data-testid="god-wish-row" data-status={w.status ?? 'new'}>
                <td>
                  <span class="tag wstat" data-testid="wish-status">{t(`god.wishes.status.${w.status ?? 'new'}`)}</span>
                  <span class="tag">{w.readAt ? t('god.wishes.read') : t('god.wishes.unread')}</span>
                  {fmtDate(w.createdMs)} · <code>{short(w.id)}</code>
                  {#if w.role}<span class="tag">{t(`god.role.${w.role}`)}</span>{/if}
                  {#if w.playerId}<code>{short(w.playerId)}</code>{/if}<br />
                  <span style="white-space:pre-wrap">{w.text}</span><br />
                  <small>{w.title || w.screen || '–'} · v{w.appVersion || '–'}</small>
                  {#if w.storyId} · {t('god.wishes.story', { id: w.storyId })}{/if}
                  {#if w.releasedVersion} · {t('god.wishes.version', { v: w.releasedVersion })}{/if}<br />
                  {#if w.screenshotUrl}<a href={w.screenshotUrl} target="_blank" rel="noopener">{t('god.wishes.screenshot')}</a>{/if}
                  {#if w.inspectUrl} <a href={w.inspectUrl} target="_blank" rel="noopener">{t('god.wishes.inspect')}</a>{/if}
                </td>
                <td class="wish-actions">
                  {#if w.status === 'new' || w.status === 'accepted' || w.status === 'rejected' || !w.status}
                    {#if w.status !== 'accepted'}<button type="button" data-testid="wish-accept" onclick={() => decideWish(w.id, 'accept')}>{t('god.wishes.accept')}</button>{/if}
                    {#if w.status !== 'rejected'}<button type="button" class="danger" data-testid="wish-reject" onclick={() => decideWish(w.id, 'reject')}>{t('god.wishes.reject')}</button>{/if}
                  {/if}
                  {#if !w.readAt}<button type="button" onclick={() => markWishRead(w.id)}>{t('god.wishes.markRead')}</button>{/if}
                </td>
              </tr>
            {:else}
              <tr><td colspan="2">{t('god.wishes.empty')}</td></tr>
            {/each}
          </tbody>
        </table>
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
        <form class="sa-create" data-testid="sa-create" onsubmit={(e) => { e.preventDefault(); void createAccount(); }}>
          <label>{t('god.accounts.name')} <input data-testid="sa-name" bind:value={saName} /></label>
          <button type="submit" data-testid="sa-create-btn">{t('god.accounts.create')}</button>
        </form>
        <table data-testid="god-accounts">
          <tbody>
            {#each data.accounts ?? [] as a (a.id)}
              <tr data-testid="sa-row" data-revoked={a.revokedAt ? '1' : '0'}>
                <td>
                  <b>{a.name}</b> · <code>{short(a.id)}</code>
                  {#if a.revokedAt}<span class="tag">{t('god.accounts.revoked')}</span>{/if}<br />
                  <small>{t('god.accounts.scopes')}: {(a.scopes ?? []).join(', ') || '–'}</small><br />
                  <small>{t('god.accounts.lastUsed')}: {a.lastUsedAt ? fmtDate(a.lastUsedAt) : '–'}</small>
                </td>
                <td>
                  {#if !a.revokedAt}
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
                <td>{fmtDate(g.at)}</td>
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
      {:else if !loadError}
        <p class="center">{t('god.loading')}</p>
      {/if}
    </main>
    {#if drawer}<button type="button" class="scrim-god" aria-label={t('god.close')} onclick={() => (drawer = false)}></button>{/if}
    <nav class:open={drawer}>
      {#each navSections as s (s)}
        <a href="#/{s}" class:on={section === s}>{t(`god.nav.${s}`)}</a>
      {/each}
      <button type="button" class="logout" onclick={logout}>{t('god.logout')}</button>
      <small class="ver">v{version}</small>
    </nav>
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
    {#if toast}<p class="toast-god" role="status">{toast}</p>{/if}
  </div>
{/if}

<style>
  :global(html), :global(body) { overscroll-behavior-y: none; }
  :global(body) { overflow: auto !important; background: var(--surface); }
  :global(#god) { min-height: 100vh; overscroll-behavior-y: none; }
  .center { text-align: center; padding: 40px; }
  .login { min-height: 100vh; display: grid; place-items: center; padding: 16px; }
  .login form { width: min(360px, 100%); background: var(--hud); border: 2px solid var(--cyan); border-radius: 16px; padding: 24px; display: grid; gap: 12px; }
  .login h1 { margin: 0; color: var(--cyan); }
  .login p { margin: 0; opacity: 0.85; }
  label { display: grid; gap: 6px; }
  input, select { padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--foam); }
  button { padding: 10px 14px; border-radius: 10px; border: 1px solid var(--cyan); background: var(--chip); color: var(--foam); font-weight: 700; cursor: pointer; }
  button:disabled { opacity: 0.45; cursor: default; }
  button.danger { background: var(--danger); border-color: var(--danger); }
  button.sm { padding: 4px 8px; font-size: 0.85em; }
  .gerr { color: var(--danger); }
  .warn { color: var(--accent); }
  .shell { display: grid; grid-template-columns: 220px 1fr; grid-template-rows: auto 1fr; min-height: 100vh; }
  header { grid-column: 1 / -1; display: flex; gap: 12px; align-items: center; padding: 12px 20px; border-bottom: 1px solid var(--border); background: var(--surface); }
  header b { color: var(--cyan); font-size: 1.2em; }
  .crumb { opacity: 0.7; }
  .burger { display: none; order: -1; }
  .content { grid-column: 2; grid-row: 2; padding: 20px; overflow-x: auto; min-width: 0; overscroll-behavior-y: contain; }
  .line .tomb { color: var(--accent); }
  nav { grid-column: 1; grid-row: 2; border-right: 1px solid var(--border); background: var(--surface); padding: 16px 12px; display: flex; flex-direction: column; gap: 6px; }
  nav a { padding: 10px 14px; border-radius: 10px; color: var(--ink); text-decoration: none; }
  nav a.on { background: var(--chip); color: var(--cyan); font-weight: 700; }
  nav .logout { margin-top: auto; background: transparent; }
  .ver { opacity: 0.5; text-align: center; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; margin-bottom: 16px; }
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
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  .note { opacity: 0.6; font-size: 0.85em; }
  .search { display: flex; gap: 8px; margin: 8px 0 16px; flex-wrap: wrap; }
  .search input { flex: 1; min-width: 160px; }
  .pager { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 16px 0 8px; }
  .page-btn { min-height: 44px; min-width: 88px; padding: 8px 14px; }
  .pager span { font-size: 0.95em; }
  .bad { color: var(--danger); }
  .tag.kind { background: var(--chip); color: var(--cyan); margin: 0; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 16px; }
  .chip { border-radius: 999px; padding: 6px 14px; background: transparent; font-weight: 600; }
  .chip.on { background: var(--cyan); color: var(--text); }
  .chip small { opacity: 0.75; margin-left: 4px; }
  .kgroup { margin-bottom: 18px; border: 1px solid var(--border); border-radius: 12px; padding: 4px 12px 8px; background: var(--surface); }
  .khead { width: 100%; text-align: left; background: transparent; border: 0; padding: 10px 0; display: flex; gap: 8px; align-items: center; font-size: 1.05em; }
  .caret { width: 1em; color: var(--cyan); }
  .tag { margin-left: 6px; font-size: 0.75em; padding: 1px 6px; border-radius: 6px; background: var(--surface); color: var(--accent); }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; font-size: 0.9em; }
  dt { opacity: 0.7; }
  dd { margin: 0; word-break: break-all; }
  pre { background: var(--surface-2); padding: 10px; border-radius: 10px; font-size: 0.8em; overflow: auto; max-height: 260px; overscroll-behavior-y: contain; }
  .admin { margin-top: 24px; padding: 16px; border: 1px solid var(--danger); border-radius: 12px; }
  .danger-note { color: var(--text); font-size: 0.9em; }
  .gback { display: inline-block; margin-bottom: 8px; }
  .event { background: var(--surface-2); border: 1px solid var(--border); border-radius: 12px; padding: 16px; margin-bottom: 16px; }
  .bar { display: grid; grid-template-columns: 170px 1fr 40px; align-items: center; gap: 8px; margin: 4px 0; }
  .bar i { display: block; height: 14px; border-radius: 7px; background: linear-gradient(90deg, var(--surface), var(--surface)); min-width: 2px; }
  .bar b { text-align: right; }
  .role { display: inline-block; font-size: 0.75em; font-weight: 800; letter-spacing: 0.04em; padding: 2px 8px; border-radius: 999px; background: var(--surface); color: var(--text); }
  .role.god { background: var(--surface); color: var(--accent); }
  .role.super_god { background: var(--surface); color: var(--text); }
  .role-cell { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
  .role-act { min-height: 32px; white-space: nowrap; }
  .roles { margin: 16px 0; padding: 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface-2); }
  .role-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
  .role-scrim { position: fixed; inset: 0; z-index: 60; background: var(--scrim); display: flex; align-items: center; justify-content: center; padding: 16px; }
  .role-sheet { width: min(420px, 100%); background: var(--surface); border: 1px solid var(--cyan); border-radius: 16px; padding: 18px; }
  .role-sheet h2 { margin-top: 0; }
  .toast-god { position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: var(--hud); border: 1px solid var(--cyan); padding: 10px 16px; border-radius: 12px; }
  .scrim-god { display: none; }
  @media (max-width: 760px) {
    .shell { grid-template-columns: 1fr; }
    .burger { display: block; }
    .content { grid-column: 1; padding: 12px; }
    .two { grid-template-columns: 1fr; }
    nav { position: fixed; top: 0; left: 0; bottom: 0; width: 240px; z-index: 30; transform: translateX(-100%); transition: transform 0.2s; }
    .pager { position: static; transform: none; width: auto; z-index: auto; background: transparent; border: 0; padding: 0; flex-direction: row; }
    nav.open { transform: none; }
    .scrim-god { display: block; position: fixed; inset: 0; z-index: 29; background: var(--scrim); border: 0; border-radius: 0; }
    table.wide { display: block; overflow-x: auto; overscroll-behavior: contain; white-space: nowrap; }
    .bar { grid-template-columns: 120px 1fr 32px; }
  }
  .tags { display: inline-flex; flex-wrap: wrap; gap: 3px; }
  .tag { font-size: 11px; padding: 1px 6px; border-radius: 9px; background: var(--surface); white-space: nowrap; }
  .tag.warn { background: var(--surface); }
  .tags.none { opacity: 0.5; font-size: 11px; }
  .wish-filter { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 0 0 12px; }
  .wish-unread { display: flex; gap: 6px; align-items: center; }
  .chip { padding: 6px 12px; border-radius: 999px; border: 1px solid var(--cyan); background: var(--surface); color: var(--foam); font-weight: 700; }
  .chip.on { background: var(--chip); }
  .tag.wstat { background: var(--chip); }
  .wish-actions { display: flex; flex-direction: column; gap: 6px; white-space: nowrap; }
  .token-once { border: 2px solid var(--cyan); background: var(--hud); border-radius: 12px; padding: 12px; margin: 0 0 16px; display: grid; gap: 8px; }
  .token-once code { word-break: break-all; color: var(--cyan); }
  .sa-create { display: flex; gap: 8px; align-items: end; flex-wrap: wrap; margin: 0 0 16px; }


  .login .or, .login .hint { font-size: 0.9em; text-align: center; }
  .login .account { background: var(--chip); border-color: var(--success, var(--cyan)); color: var(--foam); }
  .role-pill { margin-left: auto; margin-right: 8px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--cyan); font-size: 0.75em; letter-spacing: 0.04em; }
  .bootstrap { background: var(--hud); border: 1px solid var(--cyan); border-radius: 12px; padding: 12px 14px; margin: 0 0 16px; display: grid; gap: 8px; }

</style>
