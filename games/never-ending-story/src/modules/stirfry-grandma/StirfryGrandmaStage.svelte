<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { FirstClearPage, peekFirstClearPage, publishResult, ShareAction, StartCountdown, takeFirstClearPage, LabDialog } from '../minigame-core';
  import { appStorage } from '../../lib/deployment';
  import { RhythmGame, applyPackBest, bestFor, parsePackBests, type RhythmBests, type RhythmPack, type RhythmStoryResult } from '../rhythm';
  import { stirfryPack } from '../stirfry';
  import { GAME_ID, HOWTO_LINES, STAGE_DIFFICULTIES, bestsKey, inviteKeys, resetRunState, seedFor, stageResult, summaryOf, type StageDifficulty, type StageResult } from './stage';
  import { STIRFRY_PACK_STARS } from './ruleSets';
  import { stageTheme } from './themes';
  import { mashConfig } from './mash';
  import { mashSounds, stirSound } from './sfx';

  /** `theme` picks a themes.json entry; `onResult` is the seam an event uses later (lab only logs it). */
  let { theme: themeId, onResult, onExit, fixedDifficulty }: { theme: string; onResult?: (result: StageResult) => void; onExit: () => void; /** An event picked the difficulty (Case 02 card): play it and hide the picker. */ fixedDifficulty?: StageDifficulty } = $props();

  const theme = $derived(stageTheme(themeId));
  const line = (key: string, vars?: Record<string, string | number>) => t(`${theme.copy}.${key}`, vars);

  type Phase = 'intro' | 'countdown' | 'play' | 'summary' | 'rim' | 'reveal' | 'lose';
  let phase = $state<Phase>('intro');
  let difficulty = $state<StageDifficulty>('easy');
  $effect.pre(() => { if (fixedDifficulty) difficulty = fixedDifficulty; });
  let result = $state<StageResult | null>(null);
  let rimTap = $state(0);
  let timer = 0;
  // Lab rule: the intro is a short how-to; Grandma's story lines only come from an event theme (`invite`).
  const invite = $derived(inviteKeys(theme).map((k) => t(k)));
  // Separate star record per difficulty, never the practice board (GDP-0006 §7). The stage keeps its own copy next to the
  // theme's run store: the engine's story-mode teardown rewrites its run store with the pre-finish state (bestsKey in stage.ts).
  function readBests(): RhythmBests {
    try {
      return parsePackBests(JSON.parse(appStorage.getItem(bestsKey(theme)) ?? 'null'));
    } catch {
      return {};
    }
  }
  let bests = $state<RhythmBests>({});
  $effect(() => {
    if (phase === 'intro' || phase === 'lose') bests = readBests();
  });
  const starRow = (n: number): string => '★'.repeat(n) + '☆'.repeat(3 - n);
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
    window.clearTimeout(timer);
    phase = 'countdown';
  }

  function beginPlay(): void {
    if (phase === 'countdown') phase = 'play';
  }

  /** Leave a run and return to the how-to. The engine may persist mid-play on unmount, so clear after that. */
  function leaveToIntro(): void {
    window.clearTimeout(timer);
    result = null;
    rimTap = 0;
    difficulty = 'easy';
    phase = 'intro';
    void tick().then(() => resetRunState(theme));
  }

  /** 0.4.2 (t1112u): every finished round shows a score summary first (score, stars, pass bar). Below the bar is not a win:
   *  no first clear, no best stars, the summary offers เล่นอีกครั้ง; the host (Case 02) gets won=false and does not move on. */
  function finished(run: RhythmStoryResult): void {
    const res = stageResult(themeId, theme, run);
    result = res;
    if (res.won) {
      const next = applyPackBest(readBests(), res.difficulty, res.score, res.stars).bests;
      appStorage.setItem(bestsKey(theme), JSON.stringify(next));
    }
    // First-clear rule: the stage's own win rule decides. Lab gating: see stage.ts GAME_ID; the achievement is stored, the player menu never lists a Lab game.
    publishResult({ game: GAME_ID, won: res.won, theme: themeId, puzzle: res.difficulty, stars: res.stars });
    onResult?.(res);
    phase = 'summary';
  }

  /** Summary «ไปต่อ» after a pass: Grandma's rim tap, then the recipe card. */
  function continueWin(): void {
    phase = 'rim';
    tapRim();
  }
  const summary = $derived(result ? summaryOf(result, theme) : null);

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

  onDestroy(() => {
    window.clearTimeout(timer);
    resetRunState(theme);
  });
</script>

<div class="sfg" data-gameplay="minigame" data-testid="sfg-stage" data-phase={phase} data-theme={themeId} style="--sfg-bg:url('{bgHref}')">
  {#if phase === 'intro' || phase === 'lose'}
    <LabDialog testid="mg-howto-intro">
    <section class="sfg-card" data-testid="sfg-intro">
      {#if phase === 'lose' || invite.length}
        <div class="sfg-who">
          <img class="sfg-portrait" src={imageUrl(theme.portrait)} alt={t('stirfryGrandma.grandma')} />
          <div class="sfg-bubble">
            <p class="sfg-name">{t('stirfryGrandma.grandma')}</p>
            {#if phase === 'lose'}
              <p data-testid="sfg-lose">{line('lose')}</p>
            {:else}
              {#each invite as row, i (i)}<p>{row}</p>{/each}
            {/if}
          </div>
        </div>
      {/if}
      <ul class="sfg-howto" data-testid="sfg-howto">
        {#each HOWTO_LINES as key (key)}<li>{line(key)}</li>{/each}
      </ul>
      {#if !fixedDifficulty}
      <div class="sfg-diffs" role="radiogroup" aria-label={t('stirfryGrandma.diffLabel')}>
        {#each STAGE_DIFFICULTIES as d (d)}
          {@const best = bestFor(bests, d).bestStars}
          <button type="button" role="radio" aria-checked={difficulty === d} class="sfg-diff" class:on={difficulty === d} data-diff={d} data-best={best} onclick={() => (difficulty = d)}>
            <span>{t(`stirfryGrandma.diff.${d}`)}</span>
            <small class="sfg-best" aria-label={t('stirfryGrandma.best', { stars: best })}>{starRow(best)}</small>
          </button>
        {/each}
      </div>
      {/if}
      <p class="sfg-meta" data-testid="sfg-seed">{t('stirfryGrandma.chart', { seed: seedFor(theme, difficulty) })}</p>
      <button type="button" class="sfg-primary" data-testid="sfg-accept" onclick={accept}>{phase === 'lose' ? t('stirfryGrandma.retry') : line('accept')}</button>
      <button type="button" class="sfg-ghost" data-testid="sfg-later" onclick={onExit}>{t('stirfryGrandma.later')}</button>
    </section>
    </LabDialog>
  {:else if phase === 'summary' && result && summary}
    <LabDialog testid="sfg-summary-dialog">
    <section class="sfg-card sfg-summary" data-testid="sfg-summary" data-pass={summary.pass ? '1' : '0'}>
      <h2 class="sfg-sum-title" class:pass={summary.pass}>{summary.pass ? t('stirfryGrandma.summary.pass') : t('stirfryGrandma.summary.fail')}</h2>
      <p class="sfg-stars" data-testid="sfg-summary-stars" data-stars={result.stars} aria-label={t('stirfryGrandma.starsLabel', { stars: result.stars })}>
        {#each [1, 2, 3] as n (n)}<span class:on={n <= result.stars}>★</span>{/each}
      </p>
      <dl class="sfg-sum">
        <dt>{t('stirfryGrandma.summary.score')}</dt><dd data-testid="sfg-summary-score">{result.score}</dd>
        <dt>{t('stirfryGrandma.summary.dish')}</dt><dd data-testid="sfg-summary-progress">{result.progress}%</dd>
        <dt>{t('stirfryGrandma.summary.stars')}</dt><dd>{result.stars}/3</dd>
      </dl>
      <p class="sfg-need" data-testid="sfg-summary-need">{t('stirfryGrandma.summary.need' + summary.need, { two: STIRFRY_PACK_STARS.two, three: STIRFRY_PACK_STARS.three })}</p>
      {#if !summary.pass}
        <div class="sfg-who">
          <img class="sfg-portrait" src={imageUrl(theme.portrait)} alt={t('stirfryGrandma.grandma')} />
          <div class="sfg-bubble"><p class="sfg-name">{t('stirfryGrandma.grandma')}</p><p data-testid="sfg-lose">{line('lose')}</p></div>
        </div>
        <button type="button" class="sfg-primary" data-testid="sfg-retry" onclick={accept}>{t('stirfryGrandma.summary.retry')}</button>
        <button type="button" class="sfg-ghost" data-testid="sfg-later" onclick={onExit}>{t('stirfryGrandma.later')}</button>
      {:else}
        <button type="button" class="sfg-primary" data-testid="sfg-continue" onclick={continueWin}>{t('stirfryGrandma.summary.continue')}</button>
      {/if}
    </section>
    </LabDialog>
  {:else if phase === 'countdown'}
    <div class="sfg-play">
      <StartCountdown onDone={beginPlay} />
    </div>
  {:else if phase === 'play'}
    <div class="sfg-play">
      {#key `${difficulty}:${story.seed}:${result ? 1 : 0}`}
        <RhythmGame {pack} {story} onExit={leaveToIntro} />
      {/key}
    </div>
  {:else}
      <LabDialog testid="mg-lab-win">
    <section class="sfg-card sfg-reveal" data-testid="sfg-reveal">
      <div class="sfg-wok" class:tap={phase === 'rim'} data-taps={rimTap}>
        {#key rimTap}<img src={imageUrl(theme.dish)} alt="" />{/key}
      </div>
      <p class="sfg-say">{phase === 'rim' ? line('rim') : line('win')}</p>
      {#if phase === 'reveal' && result?.reveal}
        <div class="sfg-recipe" data-testid="sfg-card" data-reveal-kind={result.reveal.kind}>
          <div class="sfg-flip">
            <div class="sfg-face sfg-back" aria-hidden="true"></div>
            <div class="sfg-face sfg-front">
              <p class="sfg-card-title">{line('cardTitle')}</p>
              {#if result.reveal.kind === 'text'}
                <p class="sfg-value text" data-testid="sfg-reveal-value">{t(result.reveal.key)}</p>
              {:else if result.reveal.kind === 'number'}
                <p class="sfg-value num" data-testid="sfg-reveal-value">{result.reveal.value}</p>
              {:else}
                <img class="sfg-value" data-testid="sfg-reveal-value" src={imageUrl(result.reveal.src)} alt={t(result.reveal.altKey)} />
              {/if}
            </div>
          </div>
        </div>
        <p class="sfg-stars" data-testid="sfg-stars" data-stars={result.stars} aria-label={t('stirfryGrandma.starsLabel', { stars: result.stars })}>
          {#each [1, 2, 3] as n (n)}<span class:on={n <= result.stars}>★</span>{/each}
        </p>
        <p class="sfg-meta" data-testid="sfg-result">{t('stirfryGrandma.resultLine', { stars: result.stars, score: result.score })}</p>
        <div class="sfg-row">
          <ShareAction payload={{ module: GAME_ID, gameLabel: t('stirfryGrandma.title'), stars: result.stars, score: result.score, isLab: true }} />
          <button type="button" class="sfg-primary" data-testid="sfg-again" onclick={() => afterWin(() => (phase = 'intro'))}>{t('stirfryGrandma.again')}</button>
          <button type="button" class="sfg-ghost" data-testid="sfg-close" onclick={() => afterWin(onExit)}>{t('stirfryGrandma.close')}</button>
        </div>
      {/if}
    </section>
      </LabDialog>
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
  .sfg-play { position: relative; flex: 1; min-height: 0; }
  .sfg-play :global(.sf.sf) { background-color: transparent; background-image: none; }
  .sfg-play :global(.sf.sf .meters), .sfg-play :global(.sf.sf .prompt) { background: var(--hud); border-radius: 12px; padding: 6px 10px; }
  .sfg-card {
    margin: auto 16px;
    padding: 14px;
    border-radius: 18px;
    background: var(--hud);
    border: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    max-height: calc(100% - 16px);
    overflow-y: auto;
    box-sizing: border-box;
  }
  .sfg-who { display: flex; align-items: center; gap: 10px; align-self: stretch; }
  .sfg-portrait { width: 72px; height: 72px; flex: none; object-fit: cover; object-position: center 20%; border-radius: 50%; border: 3px solid var(--accent); }
  .sfg-bubble { flex: 1; min-width: 0; background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 6px 10px; }
  .sfg-bubble p { margin: 3px 0; line-height: 1.45; }
  .sfg-name { font-weight: 800; color: var(--accent); }
  .sfg-howto { align-self: stretch; margin: 0; padding: 6px 10px 6px 26px; border-radius: 10px; border: 1px dashed var(--accent); font-size: var(--fs-sm, 13px); line-height: 1.45; color: var(--text); }
  .sfg-howto li { margin: 4px 0; }
  .sfg-diffs { display: flex; gap: 8px; align-self: stretch; }
  .sfg-diff { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 1px; border-radius: 14px; padding: 6px 4px; border: 1px solid var(--border); background: transparent; color: var(--text); font-weight: 700; min-height: 48px; }
  .sfg-diff.on { background: var(--accent); color: var(--accent-ink); }
  .sfg-best { font-size: 12px; letter-spacing: 1px; color: var(--coin, var(--accent)); line-height: 1; }
  .sfg-diff.on .sfg-best { color: var(--accent-ink); }
  .sfg-meta { margin: 0; font-size: var(--fs-sm, 13px); color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .sfg-primary, .sfg-ghost { align-self: stretch; min-height: 44px; border-radius: 12px; font-weight: 800; border: 1px solid var(--border); }
  .sfg-primary { background: var(--accent); color: var(--accent-ink); }
  .sfg-ghost { background: transparent; color: var(--text); }
  .sfg-row { display: flex; gap: 8px; align-self: stretch; }
  .sfg-row > * { flex: 1; }
  .sfg-wok { width: 160px; height: 160px; flex: none; }
  .sfg-wok img { width: 100%; height: 100%; object-fit: contain; }
  .sfg-wok.tap img { animation: sfg-rim 0.36s ease-out; }
  @keyframes sfg-rim { 0% { transform: rotate(0); } 30% { transform: rotate(-5deg) scale(1.03); } 60% { transform: rotate(3deg); } 100% { transform: rotate(0); } }
  .sfg-say { margin: 0; font-weight: 800; text-align: center; }
  .sfg-recipe { perspective: 700px; width: 200px; height: 140px; flex: none; }
  .sfg-flip { position: relative; width: 100%; height: 100%; transform-style: preserve-3d; animation: sfg-flip 0.7s ease-out forwards; }
  @keyframes sfg-flip { from { transform: rotateY(180deg); } to { transform: rotateY(0); } }
  .sfg-face { position: absolute; inset: 0; border-radius: 12px; backface-visibility: hidden; border: 2px solid var(--border); }
  .sfg-back { transform: rotateY(180deg); background: repeating-linear-gradient(45deg, var(--accent), var(--accent) 8px, var(--chip) 8px, var(--chip) 16px); }
  .sfg-front { background: var(--surface); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 8px; }
  .sfg-card-title { margin: 0; font-size: var(--fs-sm, 13px); color: var(--text-muted); font-weight: 700; }
  .sfg-value { margin: 0; font-weight: 900; text-align: center; }
  .sfg-value.text { font-size: calc(var(--fs, 16px) + 2px); }
  .sfg-value.num { font-size: 56px; color: var(--accent); line-height: 1; }
  img.sfg-value { max-width: 90%; max-height: 90px; }
  .sfg-stars { margin: 0; text-align: center; font-size: 28px; letter-spacing: 4px; color: var(--text-muted); line-height: 1; }
  .sfg-stars .on { color: var(--coin, var(--accent)); }
  .sfg-sum-title { margin: 0; font-size: 1.25em; color: var(--danger, var(--text)); }
  .sfg-sum-title.pass { color: var(--accent); }
  .sfg-sum { display: grid; grid-template-columns: auto auto; gap: 4px 16px; margin: 0; font-variant-numeric: tabular-nums; }
  .sfg-sum dt { color: var(--text-muted); }
  .sfg-sum dd { margin: 0; font-weight: 800; text-align: right; }
  .sfg-need { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); padding: 6px 10px; border-radius: 10px; border: 1px dashed var(--accent); align-self: stretch; }
  @media (prefers-reduced-motion: reduce) { .sfg-flip, .sfg-wok.tap img { animation: none; } }
</style>
