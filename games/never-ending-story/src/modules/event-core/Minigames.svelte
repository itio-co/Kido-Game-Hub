<script lang="ts">
  import { t } from '../../lib/i18n';
  import { flowDifficulty } from '../../lib/flowDifficulty';
  import { imageUrl } from '../../lib/imageUrl';
  import { artworkFile } from '../cutscene';
  import { jigComplete } from '../jigsaw';
  import JigsawBoard from '../jigsaw/JigsawBoard.svelte';
  import { formatTime } from '../minigame-core/result';
  import WinResultDialog from '../minigame-core/WinResultDialog.svelte';
  import GameStatusBar from '../minigame-core/GameStatusBar.svelte';
  import MinigameSettingsSheet from '../minigame-core/MinigameSettingsSheet.svelte';
  import { CROSS_GRID, CROSS_KEYS, CROSS_NUM } from './puzzles';
  import type { FlowSession } from './session.svelte';

  let { session }: { session: FlowSession } = $props();

  let now = $state(Date.now());
  $effect(() => {
    if (session.winResult) return;
    now = Date.now();
    const timer = window.setInterval(() => { now = Date.now(); }, 250);
    return () => window.clearInterval(timer);
  });

  const elapsed = $derived(formatTime(session.puzzleElapsedMs(now)));
  const best = $derived(session.puzzleBestMs());
  const bestText = $derived(best != null ? formatTime(best) : '—');
  const difficultyLabel = $derived(session.practice ? t('event.practiceLevel', { n: session.lvN }) : t(`challenge.diff.${flowDifficulty(session.difficulty)}`));
  const gameTitle = $derived(session.title);
  let settingsOpen = $state(false);
</script>

<div class="mg" data-gameplay="story">
  <GameStatusBar
    title={gameTitle}
    onBack={() => session.back()}
    timer={elapsed}
    showHint={true}
    hintLabel={t('event.hint')}
    onHint={() => session.puzzleHint()}
    onSettings={() => (settingsOpen = true)}
  />
  <div class="mgbar">
    {#if session.practice}<span class="prac">{t('event.practiceTag', { n: session.lvN })}</span>{/if}
    <span class="t">🏆 <span data-testid="minigame-hud-best">{bestText}</span> <small>({difficultyLabel})</small></span>
  </div>

  {#if session.screen === 'crossword'}
    <div class="cw">
      <div class="cwg">
        {#each [0, 1, 2] as row (row)}
          {#each [0, 1, 2, 3, 4] as col (col)}
            {@const id = `${row},${col}`}
            {#if CROSS_GRID[row][col] === '#'}
              <div class="cwc blk"></div>
            {:else}
              <button
                type="button"
                class="cwc"
                class:sel={session.cross.sel === id}
                class:hl={row === 2}
                onclick={() => session.pickCell(id)}
              >
                {#if CROSS_NUM[id]}<i>{CROSS_NUM[id]}</i>{/if}
                {session.cross.fill[id] ?? ''}
              </button>
            {/if}
          {/each}
        {/each}
      </div>
      <p class="clues">
        <b>{t('event.cross.across')}</b> 1. {t('event.cross.clue1')}<br />
        3. {t('event.cross.clue3')}<br />
        <b>{t('event.cross.down')}</b> 2. {t('event.cross.clue2')}
      </p>
    </div>
    <div class="keys">
      {#each CROSS_KEYS as letter, index (index)}
        <button type="button" onclick={() => session.typeLetter(letter)}>{letter}</button>
      {/each}
    </div>
    {#if !session.practice}
      <button type="button" class="mgbtn done" data-testid="crossword-submit" onclick={() => session.submitCross()}>
        {t('event.submit')}
      </button>
    {/if}
  {:else if session.screen === 'jigsaw'}
    <JigsawBoard
      jig={session.jig}
      imageSrc={imageUrl(artworkFile('house.map-2f'))}
      onUpdate={(next) => session.setJig(next)}
      onComplete={() => session.finishJigsaw()}
    />
    {#if jigComplete(session.jig) && !session.winResult}
      <button type="button" class="mgbtn done" data-testid="jigsaw-done" onclick={() => session.finishJigsaw()}>
        {t('event.done')}
      </button>
    {/if}
  {:else}
    <div class="sb">
      <div class="sbg">
        {#each [0, 1, 2, 3] as row (row)}
          {#each [0, 1, 2, 3] as col (col)}
            <div class="sbcell" style="left:{col * 25}%;top:{row * 25}%"></div>
          {/each}
        {/each}
        <div class="exit"></div>
        <div class="keyhole">🔒</div>
        {#each Object.entries(session.slide) as [name, block] (name)}
          <button
            type="button"
            class="blk2"
            style="left:calc({block.c * 25}% + 4px);top:calc({block.r * 25}% + 4px);width:calc({(block.v ? 25 : 25 * block.len)}% - 8px);height:calc({(block.v ? 25 * block.len : 25)}% - 8px);background:{block.col}"
            onclick={() => session.tapBlock(name as 'A' | 'B' | 'K')}
          >{block.label}</button>
        {/each}
      </div>
    </div>
    <p class="slide-note">{t('event.slideNote')}</p>
  {/if}
</div>

<MinigameSettingsSheet open={settingsOpen} onClose={() => (settingsOpen = false)} />

{#if session.winResult}
  <WinResultDialog result={session.winResult} onContinue={() => void session.confirmWin()} />
{/if}

<style>
  .mg { position: absolute; inset: 0; z-index: 1; padding: 0 12px 96px; display: flex; flex-direction: column; gap: 10px; overflow: auto; background: linear-gradient(160deg, var(--surface), var(--surface)); }
  .mgbar { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: 12px; padding: 8px 10px; font-size: var(--fs-sm); }
  .t { font-variant-numeric: tabular-nums; }
  .prac { background: var(--accent); color: var(--accent-ink); border-radius: 8px; padding: 2px 6px; font-weight: 800; }
  .mgbtn { background: var(--chip); border: 1px solid var(--border); color: var(--text); border-radius: 10px; padding: 8px 12px; font-weight: 700; }
  .done { align-self: flex-end; }
  .cw { background: var(--surface); color: var(--text); border-radius: 10px; padding: 12px; }
  .cwg { display: grid; grid-template-columns: repeat(5, 1fr); gap: 3px; max-width: 320px; margin: 0 auto; }
  .cwc { aspect-ratio: 1; border: 2px solid var(--text); background: var(--surface-2); display: flex; align-items: center; justify-content: center; font-size: calc(var(--fs) + 8px); font-weight: 800; position: relative; color: var(--text); }
  .cwc.blk { background: var(--surface); border-color: var(--border); }
  .cwc.sel { background: var(--surface); outline: 3px solid var(--border); }
  .cwc.hl { background: var(--surface); }
  .cwc.sel.hl { background: var(--surface); }
  .cwc i { position: absolute; left: 3px; top: 1px; font-size: 12px; font-style: normal; font-weight: 700; }
  .clues { font-size: var(--fs-sm); line-height: 1.55; margin: 8px 0 0; }
  .clues b { color: var(--chip); }
  .keys { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
  .keys button { width: 48px; height: 48px; font-size: calc(var(--fs) + 6px); border-radius: 10px; border: 2px solid var(--border); background: var(--surface-2); color: var(--text); font-weight: 800; }
  .sb { background: var(--surface); border-radius: 16px; padding: 16px; width: min(100%, 320px); margin: 0 auto; }
  .sbg { position: relative; background: var(--surface); border-radius: 8px; aspect-ratio: 1; box-shadow: inset 0 0 0 4px var(--scrim); }
  .sbcell { position: absolute; width: 25%; height: 25%; border: 1px dashed color-mix(in srgb, var(--scrim) 27%, transparent); }
  .blk2 { position: absolute; border: 0; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-size: calc(var(--fs) + 4px); font-weight: 800; color: var(--text); box-shadow: 0 3px 0 color-mix(in srgb, var(--scrim) 55%, transparent); }
  .exit { position: absolute; right: -16px; top: 28%; width: 16px; height: 19%; background: var(--surface); border-radius: 0 6px 6px 0; }
  .keyhole { position: absolute; right: -46px; top: 30%; font-size: 26px; }
  .slide-note { color: var(--text); font-size: var(--fs-sm); text-align: center; margin: 0; }
</style>
