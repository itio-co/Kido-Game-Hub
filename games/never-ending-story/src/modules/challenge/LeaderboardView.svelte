<script lang="ts">
  import { t } from '../../lib/i18n';
  import { readPlayerId } from '../../lib/playerId';
  import { onlineTop, type OnlineRow } from '../../lib/cloudSync';
  import { CHALLENGE_GAMES, DIFFICULTIES, fmtTime, leaderboard, type ChallengeGame, type Difficulty, type LeaderEntry } from './challenge';
  import { currentRuleset, supportedRulesets } from '../../lib/rulesetCatalog';

  type BoardGame = ChallengeGame | 'stirfry';
  let { onExit, onPlay }: { onExit: () => void; onPlay: (game: BoardGame) => void } = $props();

  const BOARD_GAMES: BoardGame[] = [...CHALLENGE_GAMES, 'stirfry'];
  let game = $state<BoardGame>('cross');
  let diff = $state<Difficulty>('easy');
  /** Rhythm packs (stirfry) use their own difficulty set. */
  const SF_DIFFS = ['easy', 'normal', 'hard'] as const;
  let sfDiff = $state<(typeof SF_DIFFS)[number]>('normal');
  let rows = $state<LeaderEntry[]>([]);
  let scope = $state<'online' | 'local'>('online');
  let online = $state<OnlineRow[] | null>(null);
  let loading = $state(false);
  let rulesetPick = $state<string | null>(null);
  const myId = readPlayerId().playerId;
  const boardGameId = $derived(game === 'stirfry' ? 'stirfry' : game);
  const rulesetOptions = $derived(supportedRulesets(boardGameId));
  const ruleset = $derived(rulesetPick && rulesetOptions.includes(rulesetPick) ? rulesetPick : currentRuleset(boardGameId));

  $effect(() => {
    const g = game, d = diff, rs = ruleset;
    if (g === 'stirfry') { rows = []; return; }
    void leaderboard.top(g, d, 10, rs).then((list) => (rows = list));
  });

  $effect(() => {
    const g = game, d = diff, sd = sfDiff, rs = ruleset;
    if (scope !== 'online') return;
    loading = true;
    void onlineTop(g, g === 'stirfry' ? sd : d, 20, rs).then((list) => {
      online = list;
      loading = false;
      if (list === null) scope = 'local'; // offline / preview host: fall back to this device's board
    });
  });

</script>

<div class="lb" data-testid="leaderboard">
  <div class="top">
    <button type="button" class="x" aria-label={t('stirfry.exit')} onclick={onExit}>✕</button>
    <h1>🏆 {t('board.title')}</h1>
    <span></span>
  </div>
  <div class="tabs two" data-testid="board-scope">
    <button type="button" class:on={scope === 'online'} onclick={() => (scope = 'online')}>🌐 {t('board.online')}</button>
    <button type="button" class:on={scope === 'local'} onclick={() => (scope = 'local')}>📱 {t('board.local')}</button>
  </div>
  <div class="tabs">
    {#each BOARD_GAMES as g (g)}
      <button type="button" class:on={game === g} onclick={() => (game = g)}>{t(`challenge.game.${g}`)}</button>
    {/each}
  </div>
  {#if game === 'stirfry'}
  <div class="tabs small" data-testid="board-sf-diffs">
    {#each SF_DIFFS as d (d)}
      <button type="button" class:on={sfDiff === d} onclick={() => (sfDiff = d)}>{t(`stirfry.diff.${d}`)}</button>
    {/each}
  </div>
  {:else}
  <div class="tabs small">
    {#each DIFFICULTIES as d (d)}
      <button type="button" class:on={diff === d} onclick={() => (diff = d)}>{t(`challenge.diff.${d}`)}</button>
    {/each}
  </div>
  {/if}
  <p class="local" data-testid="board-ruleset">{t('board.ruleset', { ruleset })}</p>
  {#if rulesetOptions.length > 1}
    <div class="tabs small" data-testid="board-ruleset-pick">
      {#each rulesetOptions as key (key)}
        <button type="button" class:on={ruleset === key} onclick={() => (rulesetPick = key)}>{key}</button>
      {/each}
    </div>
  {/if}
  {#if scope === 'online'}
  <ol class="list" data-testid="board-online">
    {#each online ?? [] as r, i (r.playerId)}
      <li class:me={r.playerId === myId}>
        <span class="rk">{i + 1}</span>
        <span class="nm">{r.nickname || '?'}{r.playerId === myId ? ` (${t('board.you')})` : ''}</span>
        <b>{r.score}</b>
        <span class="tm">{fmtTime(r.timeMs / 1000)}</span>
      </li>
    {:else}
      <li class="empty">{loading ? t('board.loading') : t('board.empty')}</li>
    {/each}
  </ol>
  <p class="local">{t('board.onlineNote')}</p>
  {:else}
  <ol class="list">
    {#each rows as r, i (i)}
      <li class:me={r.source === 'me'}>
        <span class="rk">{i + 1}</span>
        <span class="nm">{r.nick}{r.source === 'me' ? ` (${t('board.you')})` : ' ⚔️'}</span>
        <b>{r.score}</b>
        <span class="tm">{fmtTime(r.time)}</span>
      </li>
    {:else}
      <li class="empty">{t('board.empty')}</li>
    {/each}
  </ol>
  <p class="local">{t('board.localOnly')}</p>
  {/if}
  <div class="foot">
    <button type="button" class="primary" onclick={() => onPlay(game)}>{t('challenge.start')}</button>
  </div>
</div>

<style>
  .lb { position: absolute; inset: 0; z-index: 9; height: 100dvh; background: var(--surface); color: var(--text); display: flex; flex-direction: column; gap: 8px; padding: calc(8px + env(safe-area-inset-top)) 12px calc(12px + env(safe-area-inset-bottom)); box-sizing: border-box; }
  .top { display: grid; grid-template-columns: 44px 1fr 44px; align-items: center; }
  h1 { margin: 0; text-align: center; font-size: calc(var(--fs) + 2px); }
  .x { width: 44px; height: 44px; border-radius: 50%; border: 2px solid var(--border); background: var(--chip); color: var(--text); font-size: 18px; }
  .tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; flex: none; }
  .tabs button { min-height: 44px; border-radius: 12px; border: 2px solid var(--border); background: var(--surface); color: var(--text); font-weight: 700; }
  .tabs.two { grid-template-columns: repeat(2, 1fr); }
  .tabs.small button { min-height: 36px; }
  .tabs button.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .list { flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; }
  .list li { display: grid; grid-template-columns: 28px 1fr auto 56px; gap: 8px; align-items: center; background: var(--surface); border-radius: 10px; padding: 10px; font-variant-numeric: tabular-nums; }
  .list li.me { border: 2px solid var(--accent); }
  .list li.empty { display: block; text-align: center; opacity: 0.7; }
  .rk { font-weight: 900; color: var(--accent); }
  .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tm { text-align: right; opacity: 0.8; }
  .local { margin: 0; font-size: 12px; opacity: 0.75; text-align: center; overflow-wrap: anywhere; }
  .foot { flex: none; display: grid; gap: 8px; }
  .primary { min-height: 52px; border-radius: 14px; font-weight: 800; font-size: var(--fs-sm); }
  .primary { background: var(--accent); color: var(--accent-ink); border: 0; }
</style>
