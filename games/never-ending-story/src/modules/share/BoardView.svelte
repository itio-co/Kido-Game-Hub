<script lang="ts">
  import { t } from '../../lib/i18n';
  import { formatTime } from '../minigame-core';
  import type { ShareBoard } from './board';

  let { board, teaser = false }: { board: ShareBoard | null; teaser?: boolean } = $props();

  const rows = $derived(board?.rows ?? []);
  const pinned = $derived(board?.me ?? null);
</script>

{#if board}
  <div class="board" class:teaser data-testid={teaser ? 'share-board-teaser' : 'share-board'}>
    <header>
      <h3>{teaser ? t('share.landing.board') : t('share.board.title')}</h3>
      {#if !teaser}<p class="sub">{t('share.board.sub')}</p>{/if}
    </header>
    {#if !rows.length}
      <p class="empty">{t('share.board.empty')}</p>
    {:else}
      <ol>
        {#each rows as row (row.rank)}
          <li class:me={row.me} data-testid={row.me ? 'share-board-me' : undefined}>
            <span class="rank">{row.rank}</span>
            <span class="name">{row.me ? t('share.board.you', { name: row.name }) : row.name}</span>
            <span class="score">{row.score.toLocaleString()}</span>
            <span class="time">{formatTime(row.timeMs)}</span>
          </li>
        {/each}
      </ol>
      {#if pinned}
        <p class="pin-label">{t('share.board.pinned')}</p>
        <ol class="pin">
          <li class="me" data-testid="share-board-pinned">
            <span class="rank">{pinned.rank}</span>
            <span class="name">{t('share.board.you', { name: pinned.name })}</span>
            <span class="score">{pinned.score.toLocaleString()}</span>
            <span class="time">{formatTime(pinned.timeMs)}</span>
          </li>
        </ol>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .board { margin: 12px 0 0; color: var(--text); }
  header h3 { margin: 0; font-size: 1rem; color: var(--accent); }
  .sub { margin: 4px 0 10px; color: var(--text-muted); font-size: 0.85rem; line-height: 1.4; }
  .empty { margin: 8px 0; color: var(--text-muted); }
  ol { list-style: none; margin: 0; padding: 0; }
  li {
    display: grid;
    grid-template-columns: 2rem minmax(0, 1fr) auto auto;
    gap: 8px;
    align-items: center;
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    margin-bottom: 6px;
    background: var(--surface-2);
  }
  li.me { border-color: var(--accent); background: var(--success); box-shadow: inset 0 0 0 1px var(--accent); }
  .rank { font-weight: 800; color: var(--accent); }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .score { font-weight: 800; }
  .time { color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .pin-label { margin: 10px 0 4px; font-size: 0.8rem; color: var(--text-muted); }
  .teaser li { padding: 6px 8px; }
</style>
