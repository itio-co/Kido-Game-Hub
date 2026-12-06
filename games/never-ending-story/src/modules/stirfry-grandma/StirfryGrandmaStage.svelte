<script lang="ts">
  import { onDestroy } from 'svelte';
  import { t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { FirstClearPage, peekFirstClearPage, recordClear, takeFirstClearPage } from '../minigame-core';
  import { RhythmGame, type RhythmPack, type RhythmStoryResult } from '../rhythm';
  import { stirfryPack } from '../stirfry';
  import { GAME_ID, STAGE_DIFFICULTIES, seedFor, stageResult, type StageDifficulty, type StageResult } from './stage';
  import { stageTheme } from './themes';
  import { mashConfig } from './mash';
  import { mashSounds, stirSound } from './sfx';

  /** `theme` picks a themes.json entry; `onResult` is the seam an event uses later (lab only logs it). */
  let { theme: themeId, onResult, onExit }: { theme: string; onResult?: (result: StageResult) => void; onExit: () => void } = $props();

  const theme = $derived(stageTheme(themeId));
  const line = (key: string, vars?: Record<string, string | number>) => t(`${theme.copy}.${key}`, vars);

  type Phase = 'invite' | 'play' | 'rim' | 'reveal' | 'lose';
  let phase = $state<Phase>('invite');
  let difficulty = $state<StageDifficulty>('easy');
  let result = $state<StageResult | null>(null);
  let rimTap = $state(0);
  let timer = 0;
  let clearPage = $state(false);
  let afterClear = $state<(() => void) | null>(null);
  function afterWin(action: () => void): void {
    if (!peekFirstClearPage()) {
      action();
      return;
    }
    afterClear = action;
    clearPage = true;
  }
  function finishClear(): void {
    takeFirstClearPage();
    clearPage = false;
    const action = afterClear;
    afterClear = null;
    action?.();
  }

  // url() inside a custom property resolves against the stylesheet, so pass an absolute href.
  const bgHref = $derived(new URL(imageUrl(theme.background), document.baseURI).href);
  // Sound follows the rhythm: stir hits knock, taps on the ingredient ring pop (sfx.ts; silent when the player's sound is off).
  const pack = $derived<RhythmPack>({
    ...stirfryPack,
    storageKey: theme.storageKey,
    theme: { background: imageUrl(theme.background) },
    hooks: { onJudge: (j) => stirSound(j) },
  });
  // One input + the ingredient mash ring (rhythm story `mash`): the play helper replaces the two buttons.
  const mash = mashConfig(
    { stir: t('stirfryGrandma.assist.stir'), mash: t('stirfryGrandma.assist.mash'), soon: t('stirfryGrandma.assist.soon'), cue: t('stirfryGrandma.mash.cue') },
    { onSoon: mashSounds.soon, onStart: mashSounds.start, onTap: mashSounds.tap, onEnd: mashSounds.end },
  );
  const story = $derived({ difficulty, seed: seedFor(theme, difficulty), onResult: finished, mash });

  function accept(): void {
    result = null;
    rimTap = 0;
    phase = 'play';
  }

  function finished(run: RhythmStoryResult): void {
    const res = stageResult(themeId, theme, run);
    result = res;
    // First-clear rule: the stage's own win rule decides. Lab gating: see stage.ts GAME_ID; the achievement is stored, the player menu never lists a Lab game.
    recordClear(GAME_ID, res.won);
    onResult?.(res);
    if (!res.won) {
      phase = 'lose';
      return;
    }
    phase = 'rim';
    tapRim();
  }

  /** Grandma taps the wok rim `rimTaps` times, then the recipe card flips. */
  function tapRim(): void {
    window.clearTimeout(timer);
    if (rimTap >= theme.rimTaps) {
      timer = window.setTimeout(() => (phase = 'reveal'), 320);
      return;
    }
    timer = window.setTimeout(() => {
      rimTap += 1;
      tapRim();
    }, 420);
  }

  onDestroy(() => window.clearTimeout(timer));
</script>

<div class="sfg" data-testid="sfg-stage" data-phase={phase} data-theme={themeId} style="--sfg-bg:url('{bgHref}')">
  {#if phase === 'invite' || phase === 'lose'}
    <section class="card invite" data-testid="sfg-invite">
      <img class="portrait" src={imageUrl(theme.portrait)} alt={t('stirfryGrandma.grandma')} />
      <div class="bubble">
        <p class="who">{t('stirfryGrandma.grandma')}</p>
        {#if phase === 'lose'}
          <p data-testid="sfg-lose">{line('lose')}</p>
        {:else}
          <p>{line('invite1')}</p>
          <p>{line('invite2')}</p>
        {/if}
      </div>
      <div class="diffs" role="radiogroup" aria-label={t('stirfryGrandma.diffLabel')}>
        {#each STAGE_DIFFICULTIES as d (d)}
          <button type="button" role="radio" aria-checked={difficulty === d} class="diff" class:on={difficulty === d} data-diff={d} onclick={() => (difficulty = d)}>{t(`stirfryGrandma.diff.${d}`)}</button>
        {/each}
      </div>
      <p class="meta" data-testid="sfg-seed">{t('stirfryGrandma.chart', { seed: seedFor(theme, difficulty) })}</p>
      <button type="button" class="primary" data-testid="sfg-accept" onclick={accept}>{phase === 'lose' ? t('stirfryGrandma.retry') : line('accept')}</button>
      <button type="button" class="ghost" onclick={onExit}>{t('stirfryGrandma.later')}</button>
    </section>
  {:else if phase === 'play'}
    <div class="play">
      {#key `${difficulty}:${story.seed}:${result ? 1 : 0}`}
        <RhythmGame {pack} {story} onExit={() => (phase = 'invite')} />
      {/key}
    </div>
  {:else}
    <section class="card reveal" data-testid="sfg-reveal">
      <div class="wok" class:tap={phase === 'rim'} data-taps={rimTap}>
        {#key rimTap}<img src={imageUrl(theme.dish)} alt="" />{/key}
      </div>
      <p class="say">{phase === 'rim' ? line('rim') : line('win')}</p>
      {#if phase === 'reveal' && result?.reveal}
        <div class="recipe" data-testid="sfg-card" data-reveal-kind={result.reveal.kind}>
          <div class="flip">
            <div class="face back" aria-hidden="true"></div>
            <div class="face front">
              <p class="card-title">{line('cardTitle')}</p>
              {#if result.reveal.kind === 'text'}
                <p class="value text" data-testid="sfg-reveal-value">{t(result.reveal.key)}</p>
              {:else if result.reveal.kind === 'number'}
                <p class="value num" data-testid="sfg-reveal-value">{result.reveal.value}</p>
              {:else}
                <img class="value" data-testid="sfg-reveal-value" src={imageUrl(result.reveal.src)} alt={t(result.reveal.altKey)} />
              {/if}
            </div>
          </div>
        </div>
        <p class="meta" data-testid="sfg-result">{t('stirfryGrandma.resultLine', { stars: result.stars, score: result.score })}</p>
        <div class="row">
          <button type="button" class="primary" onclick={() => afterWin(() => (phase = 'invite'))}>{t('stirfryGrandma.again')}</button>
          <button type="button" class="ghost" onclick={() => afterWin(onExit)}>{t('stirfryGrandma.close')}</button>
        </div>
      {/if}
    </section>
  {/if}
</div>
{#if clearPage}
  <FirstClearPage gameLabel={t('stirfryGrandma.title')} onContinue={finishClear} />
{/if}

<style>
  .sfg {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background-color: var(--surface);
    background-image: var(--sfg-bg);
    background-size: cover;
    background-position: center top;
    color: var(--text);
    overflow: hidden;
  }
  .play { position: relative; flex: 1; min-height: 0; }
  .play :global(.sf.sf) { background-color: transparent; background-image: none; }
  .play :global(.sf.sf .meters), .play :global(.sf.sf .prompt) { background: var(--hud); border-radius: 12px; padding: 6px 10px; }
  .card {
    margin: auto 12px;
    padding: 14px;
    border-radius: 18px;
    background: var(--hud);
    border: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
  .portrait { width: 112px; height: 112px; object-fit: cover; object-position: center 20%; border-radius: 50%; border: 3px solid var(--accent); }
  .bubble { align-self: stretch; background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 8px 12px; }
  .bubble p { margin: 4px 0; line-height: 1.45; }
  .who { font-weight: 800; color: var(--accent); }
  .diffs { display: flex; gap: 8px; align-self: stretch; }
  .diff { flex: 1; border-radius: var(--radius-pill, 999px); padding: 8px 6px; border: 1px solid var(--border); background: transparent; color: var(--text); font-weight: 700; }
  .diff.on { background: var(--accent); color: var(--accent-ink); }
  .meta { margin: 0; font-size: var(--fs-sm, 13px); color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .primary, .ghost { align-self: stretch; min-height: 44px; border-radius: 12px; font-weight: 800; border: 1px solid var(--border); }
  .primary { background: var(--accent); color: var(--accent-ink); }
  .ghost { background: transparent; color: var(--text); }
  .row { display: flex; gap: 8px; align-self: stretch; }
  .row > * { flex: 1; }
  .wok { width: 180px; height: 180px; }
  .wok img { width: 100%; height: 100%; object-fit: contain; }
  .wok.tap img { animation: rim 0.36s ease-out; }
  @keyframes rim { 0% { transform: rotate(0); } 30% { transform: rotate(-5deg) scale(1.03); } 60% { transform: rotate(3deg); } 100% { transform: rotate(0); } }
  .say { margin: 0; font-weight: 800; text-align: center; }
  .recipe { perspective: 700px; width: 200px; height: 150px; }
  .flip { position: relative; width: 100%; height: 100%; transform-style: preserve-3d; animation: flip 0.7s ease-out forwards; }
  @keyframes flip { from { transform: rotateY(180deg); } to { transform: rotateY(0); } }
  .face { position: absolute; inset: 0; border-radius: 12px; backface-visibility: hidden; border: 2px solid var(--border); }
  .back { transform: rotateY(180deg); background: repeating-linear-gradient(45deg, var(--accent), var(--accent) 8px, var(--chip) 8px, var(--chip) 16px); }
  .front { background: var(--surface); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 8px; }
  .card-title { margin: 0; font-size: var(--fs-sm, 13px); color: var(--text-muted); font-weight: 700; }
  .value { margin: 0; font-weight: 900; text-align: center; }
  .value.text { font-size: calc(var(--fs, 16px) + 2px); }
  .value.num { font-size: 56px; color: var(--accent); line-height: 1; }
  img.value { max-width: 90%; max-height: 90px; }
  @media (prefers-reduced-motion: reduce) { .flip, .wok.tap img { animation: none; } }
</style>
