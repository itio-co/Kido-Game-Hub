<script lang="ts">
  /** Sub-page for one game/module: overview, mechanism/pack, rulesets, stats, leaderboard, recent runs, config, GDD. */
  import { t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { CHARACTERS } from '../character';
  import { ARTWORKS } from '../cutscene';
  import { currentRuleset, moduleRules, supportedRulesets } from '../../lib/rulesetCatalog';
  import { fmtDate, fmtTime, god, short, ApiError } from './api';
  import { renderMarkdown } from '../../lib/markdown';
  import { isLab } from '../../lib/moduleTags';
  import { GROUP_ICON, depsBad, groupOf, usedBy } from './modulesView';
  import { listSettingsFor } from '../settings/registry.ts';
  import '../settings/discover.ts';
  import { starGame, StarRulesPanel } from '../star-rules';
  import { GameSettingsSheet } from '../settings';
  import { QuizDecksAdmin } from '../quiz-dash';

  type Row = Record<string, any>;
  /** `back` picks the back link: the Modules list or the Games page (both open this sub-page). */
  let {
    id, onError, back = 'games', pane = null,
    canStars = false, canWriteStars = false, genericStars = false, canDecks = false,
    onFlash = () => {}, errorCode = () => 'network',
  }: {
    id: string; onError: (e: unknown) => void; back?: 'games' | 'modules';
    /** Hash segment after the module id: `stars` or `decks` opens that admin tab. */
    pane?: string | null;
    /** Star rules tab: `minigame:configure` and `feature:rules-admin`. */
    canStars?: boolean;
    canWriteStars?: boolean;
    /** `feature:settings-admin` + `settings:configure`: edit stars with the generic settings form. */
    genericStars?: boolean;
    /** Quiz Dash decks tab: `minigame:configure`. */
    canDecks?: boolean;
    onFlash?: (msg: string) => void;
    errorCode?: (e: unknown) => string | null;
  } = $props();

  /** Module id -> server "game" key (challenge games use short keys; packs use their leaderboardId). */
  const GAME_KEY: Record<string, string> = { crossword: 'cross', jigsaw: 'jig', slide: 'slide' };
  const DIFFS = ['easy', 'medium', 'hard'];

  let reg = $state<Row | null>(null);
  let stats = $state<Row[]>([]);
  let byRuleset = $state<Row[]>([]);
  type Tab = 'overview' | 'versions' | 'board' | 'gdd' | 'gallery' | 'stars' | 'decks';
  let tab = $state<Tab>('overview');
  const showStars = $derived(canStars && !!starGame(id));
  const showDecks = $derived(canDecks && id === 'quiz-dash');
  const tabLabel = (k: string) => (k === 'versions' ? t('god.mod.versions') : k === 'stars' ? t('god.page.stars') : k === 'decks' ? t('god.page.decks') : t(`god.page.${k}`));
  function selectTab(k: Tab) {
    tab = k;
    if (typeof location === 'undefined') return;
    const base = back === 'modules' ? 'modules' : 'games';
    const next = k === 'overview' ? `#/${base}/${encodeURIComponent(id)}` : `#/${base}/${encodeURIComponent(id)}/${k}`;
    if (location.hash !== next) location.hash = next;
  }
  $effect(() => {
    if (pane === 'stars' && showStars) tab = 'stars';
    else if (pane === 'decks' && showDecks) tab = 'decks';
  });
  /** Run waiting for the delete confirm sheet, with its rank on the board. */
  let ask = $state<{ r: Row; rank: number } | null>(null);
  let deleting = $state(false);
  let copied = $state('');
  let diff = $state('easy');
  let rulesetFilter = $state('all');
  let rows = $state<Row[] | null>(null);
  let missing = $state(false);

  const packOf = (m: Row | undefined) => (m?.pack ?? m?.edition ?? null) as Row | null;
  const mod = $derived<Row | undefined>(reg?.modules?.find((m: Row) => m.id === id));
  const pack = $derived(packOf(mod));
  const gameKey = $derived<string | null>(mod ? GAME_KEY[mod.id] ?? pack?.leaderboardId ?? null : null);
  const supported = $derived(gameKey ? supportedRulesets(gameKey) : []);
  const currentKey = $derived(gameKey ? currentRuleset(gameKey) : '');
  const ownRules = $derived(moduleRules(id));
  const packList = $derived<string[]>(mod?.packs ?? mod?.editions ?? []);
  const diffs = $derived(gameKey && !GAME_KEY[id] ? ['easy', 'normal', 'hard'] : DIFFS);
  const modName = (mid: string) => reg?.modules?.find((m: Row) => m.id === mid)?.name ?? mid;
  const diffName = (d: string) => (d === 'normal' ? t('god.games.normal') : t(`challenge.diff.${d}`));
  const users = $derived<string[]>(reg?.modules ? usedBy(reg.modules, id) : []);
  const hist = $derived<Row[]>(Array.isArray(mod?.history) ? mod.history : []);
  const hasSettings = $derived(listSettingsFor(id).length > 0);
  const galleryKind = $derived(mod?.kind === 'character' || mod?.kind === 'cutscene');
  async function copyText(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      copied = text;
    } catch {
      copied = '';
    }
  }
  const kindName = (k: string) => {
    const key = k === 'edition' ? 'pack' : k;
    return t(`god.mod.kind.${key}`) === `god.mod.kind.${key}` ? key : t(`god.mod.kind.${key}`);
  };
  const runsFor = (key: string) => byRuleset.filter((r) => r.game === gameKey && r.ruleset === key).reduce((n, r) => n + Number(r.runs || 0), 0);
  const playersFor = (key: string) => byRuleset.filter((r) => r.game === gameKey && r.ruleset === key).reduce((n, r) => n + Number(r.players || 0), 0);

  async function load() {
    try {
      reg = ((await god<Row>('modules')) as Row).registry;
      const games = await god<Row>('games');
      stats = (games.stats as Row[]) ?? [];
      byRuleset = (games.byRuleset as Row[]) ?? [];
      missing = !mod;
      if (gameKey) { diff = diffs[0]; rulesetFilter = currentRuleset(gameKey); await loadBoard(); }
    } catch (e) { onError(e); }
  }
  async function loadBoard() {
    if (!gameKey) return;
    rows = null;
    const q = new URLSearchParams({ difficulty: diff });
    if (rulesetFilter && rulesetFilter !== 'all') q.set('ruleset', rulesetFilter);
    try { rows = ((await god<Row>(`games/${gameKey}/board?${q}`)) as Row).rows; } catch (e) { onError(e); }
  }
  async function confirmRemove() {
    if (!ask || deleting) return;
    deleting = true;
    try { await god(`runs/${encodeURIComponent(ask.r.sessionId)}`, { method: 'DELETE' }); ask = null; await loadBoard(); } catch (e) { if (!(e instanceof ApiError)) throw e; onError(e); } finally { deleting = false; }
  }
  $effect(() => { void id; void load(); });
  const recent = $derived(rows ? [...rows].sort((a, b) => b.ts - a.ts).slice(0, 10) : []);
</script>

{#snippet timeline(list: Row[])}
  <ol class="tl">{#each list as h, i (h.sha + h.version)}<li class:cur={i === 0 && h.version === mod?.version}><b>v{h.version}</b>{#if i === 0 && h.version === mod?.version} <span class="mtag new">{t('god.mod.inUse')}</span>{/if}<small>{h.app ? t('god.mod.shippedIn', { v: h.app }) : ''} · {fmtDate(Date.parse(h.date))}</small><span>{h.subject}</span></li>{/each}</ol>
{/snippet}

{#if missing}
  <p>{t('god.empty')}</p>
{:else if mod}
  <a href={back === 'modules' ? '#/modules' : '#/games'} class="gback" data-testid="mod-back">‹ {back === 'modules' ? t('god.mod.backAll') : t('god.nav.games')}</a>
  <section class="hero">
    <div class="hh"><span class="mic" aria-hidden="true">{GROUP_ICON[groupOf(mod.kind)]}</span>
      <div class="ht"><h2 class="title">{mod.name}{#if isLab(mod.tags)} <span class="lab" data-testid="mod-lab">LAB</span>{/if}</h2><code>{mod.id} · {kindName(mod.kind)}</code></div></div>
    <p class="desc">{mod.description}</p>
    <div class="vbox">
      <div><small>{t('god.mod.current')}</small><b data-testid="mod-current">v{mod.version}</b><span>{t('god.mod.inApp', { v: reg?.appVersion ?? '' })}</span></div>
      <div><small>{t('god.mod.updated')}</small><b class="sm">{hist[0] ? fmtDate(Date.parse(hist[0].date)) : '–'}</b><span>{hist[0]?.app ? t('god.mod.shippedIn', { v: hist[0].app }) : ''}</span></div>
    </div>
    <div class="mtags">
      {#if depsBad(mod)}<span class="mtag bad">✗ {t('god.mod.depsBad')}</span>{:else}<span class="mtag ok">✓ {t('god.mod.depsOk')}</span>{/if}
      {#if users.length}<span class="mtag">{t('god.mod.usedByN', { n: users.length })}</span>{/if}
    </div>
    <div class="acts"><button type="button" class="chip" onclick={() => copyText(mod.id)}>{copied === mod.id ? t('god.art.copied') : t('god.mod.copyId')}</button>
      {#if hasSettings}<a class="chip" href="#/settings/{encodeURIComponent(id)}" data-testid="mod-settings">{t('cfg.settings')}</a>{/if}
    </div>
  </section>
  <div class="tabs seg" role="tablist">
    {#each ['overview', 'versions', 'board', 'gallery', 'gdd', 'stars', 'decks'] as k (k)}
      {#if (k !== 'board' || gameKey) && (k !== 'gallery' || galleryKind) && (k !== 'stars' || showStars) && (k !== 'decks' || showDecks)}
        <button type="button" role="tab" class:on={tab === k} aria-selected={tab === k} data-testid="mod-tab-{k}" onclick={() => selectTab(k as Tab)}>{tabLabel(k)}</button>
      {/if}
    {/each}
  </div>

  {#if tab === 'overview'}
    <h3>{t('god.mod.needs')} <small>{mod.dependsOn.length}</small></h3>
    <ul class="deps">{#each mod.dependsOn as d (d.id)}<li class:bad={!d.ok}><span class="ok">{d.ok ? '✓' : '✗'}</span><a href="#/{back}/{d.id}">{modName(d.id)} <code>{d.id}</code></a><small>{t('god.mod.wants', { range: d.range, v: d.version ?? '–' })}</small></li>{:else}<li class="note">{t('god.mod.noDeps')}</li>{/each}</ul>
    <h3>{t('god.mod.usedBy')} <small>{users.length}</small></h3>
    <p class="users">{#each users as u (u)}<a class="mtag" href="#/{back}/{u}">{modName(u)}</a>{:else}<span class="note">–</span>{/each}</p>
    {#if hist.length}
      <h3>{t('god.mod.latest')} <button type="button" class="linkish" onclick={() => (tab = 'versions')}>{t('god.mod.allVersions', { n: hist.length })}</button></h3>
      {@render timeline(hist.slice(0, 3))}
    {/if}
    {#if gameKey}
      <h3>{t('god.page.stats')}</h3>
      <table><thead><tr><th>{t('god.col.diff')}</th><th>{t('god.col.runs')}</th><th>{t('god.page.players')}</th><th>{t('god.col.best')}</th></tr></thead>
        <tbody>{#each diffs as d (d)}{@const s = stats.find((x) => x.game === gameKey && x.difficulty === d)}<tr><td>{diffName(d)}</td><td>{s?.runs ?? 0}</td><td>{s?.players ?? 0}</td><td>{s?.best ?? '–'}</td></tr>{/each}</tbody></table>
    {/if}
    <details class="tech"><summary>{t('god.mod.tech')}</summary>
      <dl>
        <dt>{t('god.mod.hash')}</dt><dd><code>{mod.hash}</code></dd>
        <dt>{t('god.mod.size')}</dt><dd>{(mod.size / 1024).toFixed(1)} KB · {mod.files} {t('god.mod.files')}</dd>
        <dt>{t('god.mod.commit')}</dt><dd>{#if mod.lastCommit}<code>{mod.lastCommit.sha.slice(0, 7)}</code> · {fmtDate(Date.parse(mod.lastCommit.date))}<br />{mod.lastCommit.subject}{:else}–{/if}</dd>
        {#if pack}<dt>{t('god.page.mechanism')}</dt><dd><a href="#/{back}/{pack.mechanism}">{modName(pack.mechanism)}</a></dd>
          {#each Object.entries(pack) as [k, v] (k)}{#if k !== 'mechanism'}<dt>{k}</dt><dd>{Array.isArray(v) ? v.join(', ') : String(v)}</dd>{/if}{/each}{/if}
        {#if packList.length}<dt>{t('god.page.packs')}</dt><dd>{#each packList as e (e)}<a href="#/{back}/{e}">{modName(e)}</a> {/each}</dd>{/if}
      </dl>
    </details>
  {:else if tab === 'versions'}
    <h3>{t('god.mod.history')} <small>{t('god.mod.historyNote')}</small></h3>
    {#if hist.length}{@render timeline(hist)}{:else}<p class="note">{t('god.empty')}</p>{/if}
    {#if gameKey}
      <h3>{t('god.page.rulesetRuns')}</h3>
      <ul class="deps">{#each supported.filter((k) => k === currentKey || runsFor(k) > 0) as key (key)}<li><span class="ok">{key === currentKey ? '●' : '○'}</span><code>{key}</code><small>{t('god.mod.runsPlayers', { r: runsFor(key), p: playersFor(key) })}</small></li>{/each}</ul>
      <p class="note">{t('god.mod.unusedRulesets', { n: supported.filter((k) => k !== currentKey && runsFor(k) === 0).length })}</p>
    {:else if ownRules}
      <h3>{t('god.page.rulesets')}</h3>
      <ul>{#each ownRules.versions as v (v)}<li><code>{id}@{v}</code>{#if v === ownRules.current} · {t('god.page.current')}{/if}{#if v === ownRules.legacy} · {t('god.page.legacy')}{/if}</li>{/each}</ul>
    {/if}
  {:else if tab === 'board' && gameKey}
    <div class="tabs">
      {#if diffs.length > 1}{#each diffs as d (d)}<button type="button" class="chip" class:on={diff === d} onclick={() => { diff = d; void loadBoard(); }}>{diffName(d)}</button>{/each}{/if}
      {#if supported.length}
        <select bind:value={rulesetFilter} onchange={loadBoard} aria-label={t('god.col.ruleset')} data-testid="mod-ruleset">
          <option value="all">{t('god.board.allRulesets')}</option>
          {#each supported as key (key)}<option value={key}>{key === currentKey ? `${t('god.page.current')} · ${key}` : key}</option>{/each}
        </select>
      {/if}
    </div>
    {#if rows}
      <ol class="runs">{#each rows as r, i (r.sessionId)}
        <li class="run" class:target={ask?.r.sessionId === r.sessionId}><span class="rk">{i + 1}</span>
          <span class="rt"><a href="#/players/{encodeURIComponent(r.playerId)}">{r.nickname || short(r.playerId)}</a><small>{fmtTime(r.timeMs)} · {fmtDate(r.ts)} · {r.verified ? t('god.mod.verified') : t('god.mod.unverified')}</small></span>
          <b class="sc">{r.score}</b>
          <button type="button" class="kebab" aria-label={t('god.mod.runActions')} data-testid="run-menu" onclick={() => (ask = { r, rank: i + 1 })}>⋯</button></li>
      {:else}<li class="note">{t('god.empty')}</li>{/each}</ol>
    {:else}<p>{t('god.loading')}</p>{/if}
  {:else if tab === 'gallery' && mod.kind === 'character'}
    <div class="cast">
      {#each CHARACTERS as person (person.id)}
        <article class="castcard">
          <img src={imageUrl(person.portraits[0])} alt={t(person.nameKey)} />
          <h3>{t(person.nameKey)} <code>{person.id}</code></h3>
          <p>{t(person.roleKey)}</p>
          <p class="note">{t('god.art.version')} v{person.version} · {t(person.promptSource === 'original' ? 'god.art.original' : 'god.art.reconstructed')}</p>
          <p class="note">{person.portraits.join(', ')}</p>
          <h4>{t('god.art.prompt')}</h4>
          <pre>{person.prompt}</pre>
          <button type="button" class="chip" onclick={() => copyText(person.prompt)}>{copied === person.prompt ? t('god.art.copied') : t('god.art.copy')}</button>
          <h4>{t('god.art.negative')}</h4>
          <pre>{person.negative}</pre>
          <button type="button" class="chip" onclick={() => copyText(person.negative)}>{copied === person.negative ? t('god.art.copied') : t('god.art.copy')}</button>
          <h4>{t('god.art.notes')}</h4>
          <p>{person.styleNotes}</p>
        </article>
      {/each}
    </div>
  {:else if tab === 'gallery' && mod.kind === 'cutscene'}
    <div class="cast">
      {#each ARTWORKS as art (art.id)}
        <article class="castcard">
          <img src={imageUrl(art.file)} alt={art.id} />
          <h3><code>{art.id}</code></h3>
          <p class="note">{t('god.art.used')}: {art.usedIn.join(', ')}</p>
          <p class="note">{t('god.art.cast')}: {art.characterIds.join(', ') || '–'}</p>
          <p class="note">{t('god.art.version')} v{art.version} · {t(art.promptSource === 'original' ? 'god.art.original' : 'god.art.reconstructed')}</p>
          <h4>{t('god.art.prompt')}</h4>
          <pre>{art.prompt}</pre>
          <button type="button" class="chip" onclick={() => copyText(art.prompt)}>{copied === art.prompt ? t('god.art.copied') : t('god.art.copy')}</button>
          <h4>{t('god.art.negative')}</h4>
          <pre>{art.negative}</pre>
          <button type="button" class="chip" onclick={() => copyText(art.negative)}>{copied === art.negative ? t('god.art.copied') : t('god.art.copy')}</button>
          <h4>{t('god.art.notes')}</h4>
          <p>{art.styleNotes}</p>
        </article>
      {/each}
    </div>
  {:else if tab === 'stars' && showStars}
    {#if genericStars}
      <GameSettingsSheet owner={id} group="stars" embedded showClose={false} request={god} canWrite={canWriteStars} {onFlash} {errorCode} onClose={() => {}} />
    {:else}
      <StarRulesPanel request={god} gameId={id} embedded canWrite={canWriteStars} {onFlash} {errorCode} />
    {/if}
  {:else if tab === 'decks' && showDecks}
    <QuizDecksAdmin request={god} canWrite={canDecks} {onFlash} />
  {:else if tab === 'gdd'}
    {#if mod.gddMarkdown}
      <p class="note"><code>{mod.gdd}</code></p>
      <article class="gdd" data-testid="god-gdd">{@html renderMarkdown(mod.gddMarkdown)}</article>
    {:else}<p>{t('god.empty')}</p>{/if}
  {/if}
  {#if ask}
    <div class="scrim" role="presentation" onclick={() => (ask = null)}></div>
    <div class="sheet" role="alertdialog" aria-modal="true" aria-labelledby="run-del-title" data-testid="run-delete-sheet">
      <h3 id="run-del-title">{t('god.mod.delTitle')}</h3>
      <div class="what"><b>{ask.r.nickname || short(ask.r.playerId)} · {ask.r.score} · {t('god.mod.rank', { n: ask.rank })}</b>
        <small>{mod.name} · {diffName(diff)} · {fmtTime(ask.r.timeMs)} · {fmtDate(ask.r.ts)}{ask.r.ruleset ? ` · ${ask.r.ruleset}` : ''} · {ask.r.verified ? t('god.mod.verified') : t('god.mod.unverified')}</small></div>
      <ul><li>{t('god.mod.delPermanent')}</li><li>{t('god.mod.delRanks')}</li></ul>
      <div class="row2"><button type="button" onclick={() => (ask = null)}>{t('god.mod.cancel')}</button>
        <button type="button" class="danger" disabled={deleting} data-testid="run-delete-confirm" onclick={confirmRemove}>{t('god.games.remove')}</button></div>
    </div>
  {/if}
{:else}
  <p>{t('god.loading')}</p>
{/if}

<style>
  .title { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .tabs { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 14px; }
  .chip { border-radius: 999px; padding: 6px 14px; background: transparent; font-weight: 600; border: 1px solid var(--cyan); color: var(--foam); }
  .chip.on { background: var(--cyan); color: var(--accent-ink); }
  .gback { display: inline-block; margin-bottom: 6px; color: var(--cyan); }
  .bad { color: var(--danger); }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; font-size: 0.9em; }
  dt { opacity: 0.7; }
  dd { margin: 0; word-break: break-word; }
  table { width: 100%; border-collapse: collapse; font-size: 0.92em; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
  a { color: var(--cyan); }
  button.danger { background: var(--danger); border: 1px solid var(--danger); color: var(--foam); border-radius: 8px; padding: 4px 8px; }
  .note { opacity: 0.7; font-size: 0.9em; }
  .gdd { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 4px 18px 16px; line-height: 1.6; max-width: 900px; }
  .gdd :global(h2) { font-size: 1.3em; color: var(--cyan); }
  .gdd :global(h3) { font-size: 1.1em; margin-top: 18px; }
  .gdd :global(table) { margin: 8px 0; width: 100%; max-width: 100%; }
  .gdd :global(th), .gdd :global(td) { white-space: normal; overflow-wrap: anywhere; word-break: break-word; }
  .gdd :global(th:not(:last-child)), .gdd :global(td:not(:last-child)) { white-space: nowrap; overflow-wrap: normal; word-break: normal; }
  .gdd :global(td:last-child), .gdd :global(td:last-child) :global(code) { overflow-wrap: anywhere; word-break: break-word; white-space: normal; }
  .gdd :global(code) { background: var(--surface-2); padding: 1px 5px; border-radius: 4px; }
  .gdd :global(pre) { background: var(--surface-2); padding: 10px; border-radius: 8px; overflow: auto; overscroll-behavior-y: contain; }
  .gdd :global(blockquote) { border-left: 3px solid var(--cyan); margin: 8px 0; padding-left: 10px; opacity: 0.85; }
  .cast { display: grid; gap: 14px; }
  .castcard { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 12px; }
  .castcard img { width: 100%; max-height: 280px; object-fit: cover; border-radius: 8px; background: var(--shade); }
  .castcard pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--surface-2); padding: 8px; border-radius: 8px; font-size: 0.82em; }
  .castcard h3, .castcard h4 { margin: 10px 0 4px; }
  @media (max-width: 760px) {
    table { display: block; overflow-x: auto; overscroll-behavior: contain; white-space: nowrap; }
    .gdd { padding: 4px 10px 12px; }
    .gdd :global(table) { display: table; width: 100%; max-width: 100%; overflow: visible; white-space: normal; }
    .gdd :global(th), .gdd :global(td) { white-space: normal; overflow-wrap: anywhere; word-break: break-word; }
    .gdd :global(th:not(:last-child)), .gdd :global(td:not(:last-child)) { white-space: nowrap; overflow-wrap: normal; word-break: normal; }
    .gdd :global(td:last-child), .gdd :global(td:last-child) :global(code) { overflow-wrap: anywhere; word-break: break-word; white-space: normal; }
  }
  .gback { min-height: 40px; display: inline-flex; align-items: center; font-weight: 700; text-decoration: none; }
  .hero { display: grid; gap: 8px; padding: 14px; border-radius: 16px; background: var(--surface); border: 1px solid var(--border); }
  .hh { display: flex; gap: 12px; align-items: center; }
  .ht { min-width: 0; display: grid; }
  .ht .title { margin: 0; }
  .ht code { color: var(--text-muted); }
  .mic { width: 48px; height: 48px; flex: none; border-radius: 12px; display: grid; place-items: center; background: var(--chip); color: var(--cyan); font-size: 22px; }
  .desc { margin: 0; font-size: 0.9em; color: var(--text-muted); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .vbox { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .vbox > div { display: grid; padding: 10px 12px; border-radius: 12px; background: var(--surface-2); }
  .vbox small, .vbox span { font-size: 0.8em; color: var(--text-muted); }
  .vbox b { font-size: 1.3em; color: var(--cyan); }
  .vbox b.sm { font-size: 1em; }
  .mtags, .users { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; }
  .mtag { font-size: 0.75em; padding: 1px 8px; border-radius: 999px; background: var(--chip); color: var(--chip-ink); white-space: nowrap; text-decoration: none; }
  .mtag.new { background: var(--cyan); color: var(--accent-ink); font-weight: 700; }
  .lab { font-size: 0.6em; vertical-align: middle; padding: 1px 8px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font-weight: 800; letter-spacing: 0.06em; }
  .mtag.ok { color: var(--success); }
  .mtag.bad { color: var(--danger); }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; }
  .tabs.seg { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); }
  .tabs.seg button { flex: 1 1 6.5rem; min-height: 40px; border: 0; background: transparent; color: var(--text-muted); padding: 8px 6px; border-radius: 9px; font-weight: 700; }
  .tabs.seg button.on { background: var(--cyan); color: var(--accent-ink); }
  h3 { display: flex; align-items: center; gap: 8px; }
  h3 small { font-weight: 400; color: var(--text-muted); font-size: 0.8em; margin-left: auto; }
  .linkish { margin-left: auto; border: 0; background: transparent; color: var(--cyan); font-size: 0.8em; padding: 0; }
  .deps, .runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .deps > li, .runs > li, .tl > li { margin: 0; }
  .deps > li { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 8px 12px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); }
  .deps .ok { color: var(--success); font-weight: 700; }
  .deps .bad .ok { color: var(--danger); }
  .deps small { color: var(--text-muted); text-align: right; }
  .deps code { overflow-wrap: anywhere; }
  .tl { list-style: none; margin: 0; padding: 0 0 0 6px; }
  .tl > li { position: relative; display: grid; padding: 0 0 12px 20px; border-left: 2px solid var(--border); }
  .tl > li:last-child { border-left-color: transparent; }
  .tl > li::before { content: ''; position: absolute; left: -7px; top: 4px; width: 12px; height: 12px; border-radius: 50%; background: var(--surface-2); border: 2px solid var(--text-muted); }
  .tl > li.cur::before { background: var(--cyan); border-color: var(--cyan); }
  .tl small { color: var(--text-muted); }
  details.tech { margin-top: 14px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface); }
  details.tech summary { min-height: 44px; display: flex; align-items: center; font-weight: 700; cursor: pointer; }
  .run { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto auto; gap: 8px; align-items: center; padding: 8px 10px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); }
  .run.target { border-color: var(--danger); }
  .rk { font-weight: 700; color: var(--text-muted); }
  .rt { min-width: 0; display: grid; }
  .rt small { color: var(--text-muted); }
  .sc { font-size: 1.1em; }
  .kebab { width: 36px; height: 36px; padding: 0; border-radius: 10px; border: 1px solid var(--border); background: transparent; color: var(--foam); font-size: 18px; }
  .scrim { position: fixed; inset: 0; z-index: 60; background: var(--scrim); }
  .sheet { position: fixed; left: 0; right: 0; bottom: 0; z-index: 61; display: grid; gap: 12px; padding: 14px 16px calc(18px + env(safe-area-inset-bottom)); border-radius: 20px 20px 0 0; border-top: 2px solid var(--danger); background: var(--surface); }
  .sheet h3 { margin: 0; color: var(--danger); }
  .sheet .what { display: grid; gap: 4px; padding: 12px; border-radius: 12px; background: var(--surface-2); }
  .sheet .what small { color: var(--text-muted); }
  .sheet ul { margin: 0; padding-left: 18px; color: var(--text-muted); }
  .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .row2 button { min-height: 44px; border-radius: 12px; border: 1px solid var(--cyan); background: transparent; color: var(--foam); font-weight: 700; }
  .row2 button.danger { background: var(--danger); border-color: var(--danger); color: var(--accent-ink); padding: 4px 8px; }
  select { padding: 6px 10px; border-radius: 999px; border: 1px solid var(--cyan); background: var(--surface); color: var(--foam); max-width: 100%; }
  @media (min-width: 900px) { .sheet { left: 50%; right: auto; bottom: auto; top: 50%; transform: translate(-50%, -50%); width: 440px; border-radius: 18px; border: 2px solid var(--danger); } }
</style>
