<script lang="ts">
  /**
   * Board Leaderboard sheet (🏆): Top-100 of one board key, the current player's row highlighted, and a pinned
   * "your rank" footer when the player is outside the Top-100. Works for a normal board (meawdoku:<diff>:<board>)
   * and for a Challenge (meawdoku:challenge:<diff>-<board>); the header says which one is shown.
   */
  import { LabDialog, formatTime } from '../minigame-core';
  import { t } from '../../lib/i18n';
  import { fetchBoardLeaderboard, type BoardRef, type BoardView } from '../../lib/leaderboard';
  import { formatPercentile } from '../../lib/boardLeaderboard';
  import { formatScore } from './ruleSets.ts';

  let { board, difficulty, boardNo, isChallenge, onClose }: {
    board: BoardRef; difficulty: string; boardNo: number; isChallenge: boolean; onClose: () => void;
  } = $props();

  let view = $state<BoardView | null>(null);
  let status = $state<'loading' | 'ready' | 'offline'>('loading');

  async function load(): Promise<void> {
    status = 'loading';
    const v = await fetchBoardLeaderboard(board, { limit: 100 });
    if (v) { view = v; status = 'ready'; } else { view = null; status = 'offline'; }
  }
  $effect(() => { void board; void load(); });

  const metaNum = (m: Record<string, unknown>, k: string): number => (typeof m[k] === 'number' ? (m[k] as number) : 0);
  const medal = (rank: number): string => (rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank));
  const meOutside = $derived(!!view?.me && !view.me.inTop);
</script>

<LabDialog testid="mwd-lb-dialog">
  <section class="mwd-lb" data-testid="mwd-lb" data-state={status} data-challenge={isChallenge ? 'yes' : 'no'} data-challenge-id={board} role="dialog" aria-modal="true" aria-label={t('meawdoku.lb.title')}>
    <header class="mwd-lb-head">
      <h2 class="mwd-lb-title">🏆 {t('meawdoku.lb.title')}</h2>
      <p class="mwd-lb-sub" data-testid="mwd-lb-sub">
        {#if isChallenge}<span class="mwd-lb-chip" data-testid="mwd-lb-challenge">{t('meawdoku.lb.challenge')}</span>{/if}
        {t('meawdoku.board', { n: boardNo })} · {t('meawdoku.diff.' + difficulty)}
      </p>
      {#if view}<p class="mwd-lb-total" data-testid="mwd-lb-total" data-total={view.totalPlayers}>{t('meawdoku.lb.players', { n: view.totalPlayers.toLocaleString('en-US') })}</p>{/if}
    </header>

    {#if status === 'loading'}
      <p class="mwd-lb-msg" data-testid="mwd-lb-loading" aria-live="polite">{t('meawdoku.lb.loading')}</p>
    {:else if status === 'offline'}
      <p class="mwd-lb-msg" data-testid="mwd-lb-offline">{t('meawdoku.lb.offline')}</p>
    {:else if view && view.top.length === 0}
      <p class="mwd-lb-msg" data-testid="mwd-lb-empty">{t('meawdoku.lb.empty')}</p>
    {:else if view}
      <ol class="mwd-lb-list" data-testid="mwd-lb-list">
        {#each view.top as e (e.rank)}
          <li class="mwd-lb-row" class:me={e.isMe} data-testid="mwd-lb-row" data-rank={e.rank} data-me={e.isMe ? 'yes' : 'no'}>
            <span class="mwd-lb-rank" aria-label={t('meawdoku.lb.rankLabel', { n: e.rank })}>{medal(e.rank)}</span>
            <span class="mwd-lb-name">{e.displayName}{#if e.isMe} <small>{t('meawdoku.lb.you')}</small>{/if}</span>
            <span class="mwd-lb-score">{formatScore(e.score)}</span>
            <span class="mwd-lb-meta">
              <span>{'★'.repeat(Math.max(0, Math.min(3, metaNum(e.meta, 'stars'))))}</span>
              <span>{formatTime(metaNum(e.meta, 'timeSec') * 1000)}</span>
              <span>{t('meawdoku.lb.combo', { n: metaNum(e.meta, 'bestCombo') })}</span>
            </span>
          </li>
        {/each}
      </ol>
    {/if}

    {#if meOutside && view?.me}
      <div class="mwd-lb-mine" data-testid="mwd-lb-mine" data-rank={view.me.rank}>
        <b>{t('meawdoku.lb.yourRank')}</b>
        <span>{t('meawdoku.lb.rankOf', { rank: view.me.rank.toLocaleString('en-US'), total: view.totalPlayers.toLocaleString('en-US') })}</span>
        <span>{t('meawdoku.lb.pct', { pct: formatPercentile(view.me.percentile) })}</span>
        <span>{formatScore(view.me.score)}</span>
      </div>
    {/if}

    <button type="button" class="mwd-lb-close" data-testid="mwd-lb-close" onclick={onClose}>{t('meawdoku.close')}</button>
  </section>
</LabDialog>

<style>
  .mwd-lb { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 16px; background: var(--hud); color: var(--text); border: 1px solid var(--border); box-shadow: 0 10px 24px color-mix(in srgb, var(--shade) 18%, transparent); max-height: calc(100dvh - 64px); box-sizing: border-box; }
  .mwd-lb-head { text-align: center; }
  .mwd-lb-title { margin: 0; font-size: 18px; }
  .mwd-lb-sub { margin: 2px 0 0; font-weight: 700; font-size: var(--fs-sm, 13px); }
  .mwd-lb-chip { display: inline-block; padding: 0 8px; border-radius: 999px; background: var(--mwd-apply, var(--accent)); color: var(--mwd-cream, var(--accent-ink)); font-size: 11px; margin-right: 4px; }
  .mwd-lb-total { margin: 2px 0 0; font-size: 12px; color: var(--text-muted); }
  .mwd-lb-msg { margin: 8px 0; text-align: center; padding: 14px 8px; border-radius: 12px; background: var(--mwd-cream, var(--surface)); font-size: var(--fs-sm, 13px); }
  .mwd-lb-list { list-style: none; margin: 0; padding: 0; overflow: auto; display: flex; flex-direction: column; gap: 4px; min-height: 0; }
  .mwd-lb-row { display: grid; grid-template-columns: 30px 1fr auto; grid-template-rows: auto auto; column-gap: 6px; align-items: center; padding: 5px 8px; border-radius: 10px; background: var(--mwd-cream, var(--surface)); font-size: var(--fs-sm, 13px); }
  .mwd-lb-row.me { outline: 2px solid var(--mwd-apply, var(--accent)); background: color-mix(in srgb, var(--mwd-apply, var(--accent)) 18%, var(--mwd-cream, var(--surface))); font-weight: 800; }
  .mwd-lb-rank { grid-row: span 2; text-align: center; font-weight: 800; }
  .mwd-lb-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mwd-lb-name small { font-weight: 700; color: var(--text-muted); }
  .mwd-lb-score { font-weight: 800; font-variant-numeric: tabular-nums; }
  .mwd-lb-meta { grid-column: 2 / span 2; display: flex; gap: 10px; font-size: 11px; color: var(--text-muted); }
  .mwd-lb-mine { display: flex; flex-wrap: wrap; gap: 4px 10px; justify-content: center; padding: 6px 8px; border-radius: 10px; background: color-mix(in srgb, var(--mwd-apply, var(--accent)) 22%, var(--mwd-cream, var(--surface))); font-size: 12px; }
  .mwd-lb-close { min-height: 40px; border-radius: 12px; border: 1px solid var(--border); background: var(--hud); color: var(--text); font-weight: 700; }
</style>
