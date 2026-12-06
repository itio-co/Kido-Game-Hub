<script lang="ts">
  import { t } from '../../lib/i18n';
  import { readPlayerId } from '../../lib/playerId';
  import { cachedTop, onlineBoard, type OnlineMe, type OnlineRow } from '../../lib/cloudSync';
  import { mergeBoard } from '../../lib/offlineStats';
  import { offlineState } from '../../lib/offline.svelte';
  import { ALL_RULESETS } from '../../lib/rulesetCatalog';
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
  const myId = readPlayerId().playerId;
  const boardGameId = $derived(game === 'stirfry' ? 'stirfry' : game);
  const activeDiff = $derived(game === 'stirfry' ? sfDiff : diff);

  type ViewRow = { key: string; name: string; score: number; timeSec: number; me: boolean; pending?: boolean; rank: number };

  const viewRows = $derived.by(() => {
    if (scope === 'online') {
      const list = (online ?? []).map((r) => ({
        key: r.playerId,
        name: r.nickname || '?',
        score: r.score,
        timeSec: r.timeMs / 1000,
        me: r.playerId === myId,
        pending: (r as { pending?: boolean }).pending,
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
    })));
  });

  const pinned = $derived.by(() => {
    const inList = viewRows.find((r) => r.me) ?? null;
    if (scope === 'online' && meOnline && !inList) {
      return { key: meOnline.playerId, name: meOnline.nickname || '?', score: meOnline.score, timeSec: meOnline.timeMs / 1000, me: true as const, rank: meOnline.rank };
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

  // onExit is owned by the shared GameStatusBar back button; keep the prop so the parent can pass it.
  void onExit;
</script>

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
          <span class="ch-lb-rk">{r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}</span>
          <span class="ch-lb-av" aria-hidden="true">{initialOf(r.name)}</span>
          <span class="ch-lb-nm">{r.name}{r.me ? ` (${t('board.you')})` : ''}</span>
          <span class="ch-lb-sc">{r.score.toLocaleString()} <small>{t('board.points')}</small></span>
          <span class="ch-lb-tm">{fmtTime(r.timeSec)}{#if r.pending}<small data-testid="board-pending"> · {t('board.pending')}</small>{/if}</span>
        </li>
      {:else}
        <li class="ch-lb-empty">{loading ? t('board.loading') : t('board.empty')}</li>
      {/each}
    </ol>
    {#if showPin && pinned}
      <p class="ch-lb-pin-label">{t('board.pinned')}</p>
      <div class="ch-lb-pin" data-testid="board-me-pinned">
        <span class="ch-lb-rk">{pinned.rank}</span>
        <span class="ch-lb-av" aria-hidden="true">{initialOf(pinned.name)}</span>
        <span class="ch-lb-nm">{pinned.name} ({t('board.you')})</span>
        <span class="ch-lb-sc">{pinned.score.toLocaleString()} <small>{t('board.points')}</small></span>
        <span class="ch-lb-tm">{fmtTime(pinned.timeSec)}</span>
      </div>
    {/if}
    <p class="ch-lb-note">{scope === 'online' ? t('board.allNote') : t('board.localOnly')}</p>
    {#if saved || (scope === 'local' && offlineState.offline)}<p class="ch-lb-note" data-testid="board-offline-note">{t('board.offlineNote')}</p>{/if}
  {/if}

  <div class="ch-lb-foot">
    <button type="button" class="ch-lb-go" onclick={() => onPlay(game)}>{t('challenge.start')}</button>
  </div>
</div>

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
  .ch-lb-list li, .ch-lb-pin {
    display: grid;
    grid-template-columns: 2.25rem 2rem minmax(0, 1fr) auto auto;
    gap: 8px; align-items: center;
    background: var(--surface-2); color: var(--text);
    border: 1px solid var(--border); border-radius: 12px;
    padding: 10px 12px;
    font-variant-numeric: tabular-nums;
  }
  .ch-lb-list li.me, .ch-lb-pin {
    border: 2px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, var(--surface-2));
  }
  .ch-lb-list li.top { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent); }
  .ch-lb-list li.ch-lb-empty { display: block; grid-column: 1 / -1; text-align: center; color: var(--text-muted); padding: 24px 12px; background: transparent; border: 0; }
  .ch-lb-rk { font-weight: 900; color: var(--accent); text-align: center; }
  .ch-lb-av {
    width: 2rem; height: 2rem; border-radius: 50%;
    display: grid; place-items: center;
    background: var(--chip); color: var(--chip-ink);
    font-weight: 800; font-size: 0.85rem;
  }
  .ch-lb-nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ch-lb-sc { font-weight: 800; text-align: right; white-space: nowrap; }
  .ch-lb-sc small { font-weight: 600; color: var(--text-muted); }
  .ch-lb-tm { text-align: right; color: var(--text-muted); white-space: nowrap; }
  .ch-lb-note { margin: 0; font-size: 12px; color: var(--text-muted); text-align: center; overflow-wrap: anywhere; }
  .ch-lb-pin-label { margin: 4px 0 0; font-size: 12px; color: var(--text-muted); }
  .ch-lb-pin { flex: none; }
  .ch-lb-state { flex: 1; display: grid; place-content: center; gap: 12px; text-align: center; color: var(--text-muted); }
  .ch-lb-retry, .ch-lb-go {
    min-height: 48px; border-radius: 14px; font-weight: 800; font-size: var(--fs-sm);
    background: var(--accent); color: var(--accent-ink); border: 0; padding: 0 16px;
  }
  .ch-lb-foot { flex: none; display: grid; gap: 8px; }
</style>
