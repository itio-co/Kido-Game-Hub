<script lang="ts">
  import { t, getLocale } from '../../lib/i18n';
  import { readPlayerId } from '../../lib/playerId';
  import { cachedTop, onlineBoard, type OnlineMe, type OnlineRow } from '../../lib/cloudSync';
  import { mergeBoard } from '../../lib/offlineStats';
  import { offlineState } from '../../lib/offline.svelte';
  import { ALL_RULESETS } from '../../lib/rulesetCatalog';
  import { allowedLinePictureUrl } from '../../lib/linePicture';
  import { CHALLENGE_GAMES, DIFFICULTIES, fmtTime, leaderboard, type ChallengeGame, type Difficulty, type LeaderEntry } from './challenge';
  import { initialOf, rankRows } from './boardRank';

  type BoardGame = ChallengeGame | 'stirfry';
  let { onExit, onPlay }: { onExit: () => void; onPlay: (game: BoardGame) => void } = $props();

  const BOARD_GAMES: BoardGame[] = [...CHALLENGE_GAMES, 'stirfry'];
  let game = $state<BoardGame>('cross');
  let diff = $state<Difficulty>('easy');
  const SF_DIFFS = ['easy', 'normal', 'hard'] as const;
  let sfDiff = $state<(typeof SF_DIFFS)[number]>('normal');
  let rows = $state<LeaderEntry[]>([]);
  let scope = $state<'online' | 'local'>('online');
  let online = $state<OnlineRow[] | null>(null);
  let meOnline = $state<OnlineMe | null>(null);
  let saved = $state(false);
  let loading = $state(false);
  let error = $state(false);
  let meVisible = $state(true);
  let detail = $state<ViewRow | null>(null);
  let closeBtn = $state<HTMLButtonElement | null>(null);
  let brokenAvatars = $state(new Set<string>());
  const myId = readPlayerId().playerId;
  const boardGameId = $derived(game === 'stirfry' ? 'stirfry' : game);
  const activeDiff = $derived(game === 'stirfry' ? sfDiff : diff);

  type ViewRow = {
    key: string;
    name: string;
    score: number;
    timeSec: number;
    me: boolean;
    pending?: boolean;
    rank: number;
    avatarUrl?: string;
    ruleset?: string;
    version?: string;
    game?: string;
    difficulty?: string;
    seed?: number;
    ts?: number;
  };

  function extras(r: OnlineRow | OnlineMe): Pick<ViewRow, 'avatarUrl' | 'ruleset' | 'version' | 'game' | 'difficulty' | 'seed' | 'ts'> {
    return {
      avatarUrl: r.avatarUrl,
      ruleset: r.ruleset,
      version: r.version,
      game: r.game,
      difficulty: r.difficulty,
      seed: r.seed,
      ts: r.ts,
    };
  }

  const viewRows = $derived.by(() => {
    if (scope === 'online') {
      const list = (online ?? []).map((r) => ({
        key: r.playerId,
        name: r.nickname || '?',
        score: r.score,
        timeSec: r.timeMs / 1000,
        me: r.playerId === myId,
        pending: (r as { pending?: boolean }).pending,
        ...extras(r),
      }));
      return rankRows(list);
    }
    return rankRows(rows.map((r, i) => ({
      key: `${r.source}-${r.nick}-${i}`,
      name: r.nick,
      score: r.score,
      timeSec: r.time,
      me: r.source === 'me',
      pending: false,
      avatarUrl: undefined as string | undefined,
      ruleset: r.ruleset,
      game: r.game,
      difficulty: r.difficulty,
      seed: r.seed,
      ts: r.at,
    })));
  });

  const pinned = $derived.by(() => {
    const inList = viewRows.find((r) => r.me) ?? null;
    if (scope === 'online' && meOnline && !inList) {
      return {
        key: meOnline.playerId,
        name: meOnline.nickname || '?',
        score: meOnline.score,
        timeSec: meOnline.timeMs / 1000,
        me: true as const,
        rank: meOnline.rank,
        ...extras(meOnline),
      };
    }
    return inList;
  });

  const showPin = $derived(!!pinned && !meVisible);

  $effect(() => {
    const g = game, d = diff;
    if (g === 'stirfry') { rows = []; return; }
    void leaderboard.top(g, d, 20, ALL_RULESETS).then((list) => (rows = list));
  });

  async function loadOnline(): Promise<void> {
    const g = game, d = activeDiff;
    loading = true;
    error = false;
    const board = await onlineBoard(g, d, 20, ALL_RULESETS);
    saved = board === null;
    const base = board?.rows ?? cachedTop(g, d, ALL_RULESETS);
    const merged = mergeBoard(base ?? [], myId, g, d, ALL_RULESETS);
    online = base || merged.length ? merged : null;
    meOnline = board?.me ?? null;
    loading = false;
    if (online === null && board === null) error = true;
  }

  $effect(() => {
    if (scope !== 'online') return;
    void offlineState.offline;
    void game;
    void activeDiff;
    void loadOnline();
  });

  function bindMe(node: HTMLElement, active: boolean) {
    if (!active) return {};
    const io = new IntersectionObserver((entries) => {
      meVisible = entries.some((e) => e.isIntersecting);
    }, { root: node.closest('.ch-lb-list'), threshold: 0.6 });
    io.observe(node);
    meVisible = true;
    return { destroy() { io.disconnect(); } };
  }

  function avatarSrc(url?: string): string | null {
    const ok = allowedLinePictureUrl(url);
    if (!ok || brokenAvatars.has(ok)) return null;
    return ok;
  }

  function onAvatarError(url: string): void {
    brokenAvatars = new Set(brokenAvatars).add(url);
  }

  function fmtWhen(ts?: number): string | null {
    if (!ts) return null;
    return new Intl.DateTimeFormat(getLocale() === 'th' ? 'th-TH' : 'en-GB', {
      timeZone: 'Asia/Bangkok',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ts));
  }

  function diffLabel(row: ViewRow): string | null {
    const d = row.difficulty;
    if (!d) return null;
    if (row.game === 'stirfry' && (d === 'easy' || d === 'normal' || d === 'hard')) return t(`stirfry.diff.${d}`);
    return t(`challenge.diff.${d}`);
  }

  function onDocKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && detail) {
      e.preventDefault();
      detail = null;
    }
  }

  $effect(() => {
    if (!detail) return;
    document.addEventListener('keydown', onDocKey);
    queueMicrotask(() => closeBtn?.focus());
    return () => document.removeEventListener('keydown', onDocKey);
  });

  // onExit is owned by the shared GameStatusBar back button; keep the prop so the parent can pass it.
  void onExit;
  void boardGameId;
</script>

{#snippet avatar(url: string | undefined, name: string, size = 32)}
  {@const src = avatarSrc(url)}
  {#if src}
    <img
      class="ch-lb-av-img"
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerpolicy="no-referrer"
      onerror={() => onAvatarError(src)}
    />
  {:else}
    <span class="ch-lb-av" aria-hidden="true">{initialOf(name)}</span>
  {/if}
{/snippet}

<div class="ch-lb" data-testid="leaderboard" data-board="v2">
  <div class="ch-lb-seg two" data-testid="board-scope" role="tablist" aria-label={t('board.title')}>
    <button type="button" class:on={scope === 'online'} onclick={() => (scope = 'online')}>{t('board.online')}</button>
    <button type="button" class:on={scope === 'local'} onclick={() => (scope = 'local')}>{t('board.local')}</button>
  </div>
  <div class="ch-lb-seg games" data-testid="board-games">
    {#each BOARD_GAMES as g (g)}
      <button type="button" class:on={game === g} onclick={() => (game = g)}>{t(`challenge.game.${g}`)}</button>
    {/each}
  </div>
  {#if game === 'stirfry'}
    <div class="ch-lb-seg small" data-testid="board-sf-diffs">
      {#each SF_DIFFS as d (d)}
        <button type="button" class:on={sfDiff === d} onclick={() => (sfDiff = d)}>{t(`stirfry.diff.${d}`)}</button>
      {/each}
    </div>
  {:else}
    <div class="ch-lb-seg small" data-testid="board-diffs">
      {#each DIFFICULTIES as d (d)}
        <button type="button" class:on={diff === d} onclick={() => (diff = d)}>{t(`challenge.diff.${d}`)}</button>
      {/each}
    </div>
  {/if}

  {#if scope === 'online' && error}
    <div class="ch-lb-state" data-testid="board-error">
      <p>{t('board.error')}</p>
      <button type="button" class="ch-lb-retry" onclick={() => void loadOnline()}>{t('board.retry')}</button>
    </div>
  {:else}
    <ol class="ch-lb-list" data-testid={scope === 'online' ? 'board-online' : 'board-local'}>
      {#each viewRows as r (r.key)}
        <li class:me={r.me} class:top={r.rank <= 3} data-rank={r.rank} data-testid={r.me ? 'board-me' : undefined} use:bindMe={r.me}>
          <button
            type="button"
            class="ch-lb-row"
            aria-label={t('board.rowLabel', { rank: r.rank, name: r.name, score: r.score })}
            onclick={() => (detail = r)}
          >
            <span class="ch-lb-rk">{r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}</span>
            {@render avatar(r.avatarUrl, r.name)}
            <span class="ch-lb-nm">{r.name}{r.me ? ` (${t('board.you')})` : ''}</span>
            <span class="ch-lb-sc">{r.score.toLocaleString()} <small>{t('board.points')}</small>{#if r.pending}<small data-testid="board-pending"> · {t('board.pending')}</small>{/if}</span>
          </button>
        </li>
      {:else}
        <li class="ch-lb-empty">{loading ? t('board.loading') : t('board.empty')}</li>
      {/each}
    </ol>
    {#if showPin && pinned}
      <p class="ch-lb-pin-label">{t('board.pinned')}</p>
      <button
        type="button"
        class="ch-lb-pin"
        data-testid="board-me-pinned"
        aria-label={t('board.rowLabel', { rank: pinned.rank, name: pinned.name, score: pinned.score })}
        onclick={() => (detail = pinned)}
      >
        <span class="ch-lb-rk">{pinned.rank}</span>
        {@render avatar(pinned.avatarUrl, pinned.name)}
        <span class="ch-lb-nm">{pinned.name} ({t('board.you')})</span>
        <span class="ch-lb-sc">{pinned.score.toLocaleString()} <small>{t('board.points')}</small></span>
      </button>
    {/if}
    <p class="ch-lb-note">{scope === 'online' ? t('board.allNote') : t('board.localOnly')}</p>
    {#if saved || (scope === 'local' && offlineState.offline)}<p class="ch-lb-note" data-testid="board-offline-note">{t('board.offlineNote')}</p>{/if}
  {/if}

  <div class="ch-lb-foot">
    <button type="button" class="ch-lb-go" onclick={() => onPlay(game)}>{t('challenge.start')}</button>
  </div>
</div>

{#if detail}
  <div class="ch-lb-mask" role="presentation" onclick={() => (detail = null)}>
    <div
      class="ch-lb-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ch-lb-detail-title"
      data-testid="board-detail"
      onclick={(e) => e.stopPropagation()}
    >
      <header class="ch-lb-sheet-hd">
        <h2 id="ch-lb-detail-title">{t('board.detail.title')}</h2>
        <button type="button" class="ch-lb-sheet-x" bind:this={closeBtn} aria-label={t('board.detail.close')} onclick={() => (detail = null)}>×</button>
      </header>
      <div class="ch-lb-sheet-who">
        {@render avatar(detail.avatarUrl, detail.name, 48)}
        <div>
          <p class="ch-lb-sheet-name">{detail.name}{detail.me ? ` (${t('board.you')})` : ''}</p>
          {#if detail.pending}<p class="ch-lb-sheet-pending">{t('board.detail.pending')}</p>{/if}
        </div>
      </div>
      <dl class="ch-lb-sheet-dl">
        <div><dt>{t('board.detail.rank')}</dt><dd>{detail.rank}</dd></div>
        <div><dt>{t('board.detail.score')}</dt><dd>{detail.score.toLocaleString()} {t('board.points')}</dd></div>
        <div><dt>{t('board.detail.timeUsed')}</dt><dd>{fmtTime(detail.timeSec)}</dd></div>
        {#if diffLabel(detail)}<div><dt>{t('board.detail.difficulty')}</dt><dd>{diffLabel(detail)}</dd></div>{/if}
        {#if fmtWhen(detail.ts)}<div><dt>{t('board.detail.playedAt')}</dt><dd>{fmtWhen(detail.ts)}</dd></div>{/if}
        {#if detail.ruleset}<div><dt>{t('board.detail.ruleset')}</dt><dd class="ch-lb-mono">{detail.ruleset}</dd></div>{/if}
        {#if detail.version}<div><dt>{t('board.detail.version')}</dt><dd>{detail.version}</dd></div>{/if}
        {#if detail.seed != null}<div><dt>{t('board.detail.seed')}</dt><dd>{detail.seed}</dd></div>{/if}
      </dl>
    </div>
  </div>
{/if}

<style>
  .ch-lb {
    position: absolute; inset: 0; z-index: 9; height: 100dvh;
    background: var(--surface); color: var(--text);
    display: flex; flex-direction: column; gap: 8px;
    padding: var(--app-status-h, calc(48px + env(safe-area-inset-top, 0px))) 12px calc(12px + env(safe-area-inset-bottom));
    box-sizing: border-box;
  }
  .ch-lb-seg { display: grid; gap: 6px; flex: none; }
  .ch-lb-seg.two { grid-template-columns: repeat(2, 1fr); }
  .ch-lb-seg.games { grid-template-columns: repeat(2, 1fr); }
  .ch-lb-seg.small { grid-template-columns: repeat(3, 1fr); }
  @media (min-width: 600px) {
    .ch-lb-seg.games { grid-template-columns: repeat(4, 1fr); }
  }
  .ch-lb-seg button {
    min-height: 40px; border-radius: 12px; border: 2px solid var(--border);
    background: var(--chip); color: var(--chip-ink); font-weight: 700; padding: 0 8px;
  }
  .ch-lb-seg.small button { min-height: 36px; }
  .ch-lb-seg button.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .ch-lb-list {
    flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 0;
    list-style: none; display: flex; flex-direction: column; gap: 6px;
  }
  .ch-lb-list li {
    display: block; padding: 0; margin: 0; background: transparent; border: 0;
  }
  .ch-lb-row, .ch-lb-pin {
    display: grid;
    grid-template-columns: 2.25rem 2rem minmax(0, 1fr) auto;
    gap: 8px; align-items: center;
    width: 100%; text-align: start; cursor: pointer;
    background: var(--surface-2); color: var(--text);
    border: 1px solid var(--border); border-radius: 12px;
    padding: 10px 12px;
    font: inherit;
    font-variant-numeric: tabular-nums;
  }
  .ch-lb-list li.me .ch-lb-row, .ch-lb-pin {
    border: 2px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, var(--surface-2));
  }
  .ch-lb-list li.top .ch-lb-row { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent); }
  .ch-lb-list li.ch-lb-empty { display: block; grid-column: 1 / -1; text-align: center; color: var(--text-muted); padding: 24px 12px; background: transparent; border: 0; }
  .ch-lb-rk { font-weight: 900; color: var(--accent); text-align: center; }
  .ch-lb-av, .ch-lb-av-img {
    width: 2rem; height: 2rem; border-radius: 50%;
  }
  .ch-lb-av {
    display: grid; place-items: center;
    background: var(--chip); color: var(--chip-ink);
    font-weight: 800; font-size: 0.85rem;
  }
  .ch-lb-av-img { object-fit: cover; display: block; background: var(--chip); }
  .ch-lb-nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ch-lb-sc { font-weight: 800; text-align: right; white-space: nowrap; }
  .ch-lb-sc small { font-weight: 600; color: var(--text-muted); }
  .ch-lb-note { margin: 0; font-size: 12px; color: var(--text-muted); text-align: center; overflow-wrap: anywhere; }
  .ch-lb-pin-label { margin: 4px 0 0; font-size: 12px; color: var(--text-muted); }
  .ch-lb-pin { flex: none; }
  .ch-lb-state { flex: 1; display: grid; place-content: center; gap: 12px; text-align: center; color: var(--text-muted); }
  .ch-lb-retry, .ch-lb-go {
    min-height: 48px; border-radius: 14px; font-weight: 800; font-size: var(--fs-sm);
    background: var(--accent); color: var(--accent-ink); border: 0; padding: 0 16px;
  }
  .ch-lb-foot { flex: none; display: grid; gap: 8px; }
  .ch-lb-mask {
    position: fixed; inset: 0; z-index: 20;
    background: color-mix(in srgb, var(--text) 40%, transparent);
    display: grid; place-items: end center;
    padding: 12px 12px calc(12px + env(safe-area-inset-bottom));
    box-sizing: border-box;
  }
  .ch-lb-sheet {
    width: min(28rem, 100%);
    max-height: min(80dvh, 36rem);
    overflow: auto;
    background: var(--surface); color: var(--text);
    border: 1px solid var(--border); border-radius: 16px;
    padding: 12px 14px 16px;
    box-shadow: 0 12px 40px color-mix(in srgb, var(--text) 20%, transparent);
  }
  .ch-lb-sheet-hd {
    display: flex; align-items: center; gap: 8px;
    margin: 0 0 12px;
  }
  .ch-lb-sheet-hd h2 { flex: 1; margin: 0; font-size: 1.05rem; }
  .ch-lb-sheet-x {
    flex: none; margin-left: auto;
    width: 2.25rem; height: 2.25rem; border-radius: 999px;
    border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink);
    font-size: 1.25rem; line-height: 1; font-weight: 700;
  }
  .ch-lb-sheet-who { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
  .ch-lb-sheet-who :global(.ch-lb-av),
  .ch-lb-sheet-who :global(.ch-lb-av-img) { width: 3rem; height: 3rem; font-size: 1.2rem; }
  .ch-lb-sheet-name { margin: 0; font-weight: 800; overflow-wrap: anywhere; }
  .ch-lb-sheet-pending { margin: 2px 0 0; font-size: 12px; color: var(--text-muted); }
  .ch-lb-sheet-dl { margin: 0; display: grid; gap: 8px; }
  .ch-lb-sheet-dl div { display: grid; grid-template-columns: 7.5rem minmax(0, 1fr); gap: 8px; align-items: start; }
  .ch-lb-sheet-dl dt { margin: 0; color: var(--text-muted); font-size: 12px; }
  .ch-lb-sheet-dl dd { margin: 0; font-weight: 700; overflow-wrap: anywhere; }
  .ch-lb-mono { font-family: ui-monospace, monospace; font-size: 0.85rem; font-weight: 600; }
</style>
