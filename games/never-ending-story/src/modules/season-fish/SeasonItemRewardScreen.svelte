<script lang="ts">
  /**
   * Card-draw screen (season-fish 0.1.3, Revision 4).
   * Opens from «ไปต่อ» on the leftover summary. The fish were already drawn in the one headless batch when the win
   * happened; this screen only reveals them: every card starts face down and flips open automatically one by one,
   * quickly («action เร็วๆ»): first flip after 100 ms, one card every 160 ms, each flip 220 ms, so 3 cards are all
   * face up after ~640 ms and 5 cards after ~960 ms. A tap on the cards finishes the reveal at once, and
   * prefers-reduced-motion shows every card face up without the flip.
   * Each face shows FishIcon, the Thai name (English in the en locale), the rarity badge and «ใหม่!» for a species
   * newly unlocked by this win. After the reveal, «ไปต่อ» goes to the Score Summary, the final screen (share lives
   * there). No «กระดานถัดไป» here. «เปิดสมุดสะสมปลา» stays as a secondary action.
   */
  import { onMount } from 'svelte';
  import { getLocale, t } from '../../lib/i18n';
  import { RARITY_LABEL } from './catalog.ts';
  import type { SeasonFishAward } from './client.ts';
  import FishIcon from './FishIcon.svelte';

  let { award, onAlbum, onBack, onContinue }: {
    award: SeasonFishAward;
    onAlbum: () => void;
    /** Back to the leftover summary. */
    onBack: () => void;
    /** Continue to the Score Summary. */
    onContinue: () => void;
  } = $props();
  const lang = $derived(getLocale() === 'en' ? 'en' : 'th');
  // A species is "new" only on its first appearance in this batch.
  const isNew = (id: string, i: number) => award.newSpecies.includes(id) && award.fish.findIndex((f) => f.id === id) === i;
  const rights = $derived(award.rights ?? award.count);
  const total = $derived(award.fish.length);

  const FIRST_MS = 100;
  const STEP_MS = 160;
  const FLIP_MS = 220;
  let revealed = $state(0);
  let instant = $state(false);
  let done = $state(false);
  const timers: number[] = [];

  function clearTimers(): void { while (timers.length) window.clearTimeout(timers.pop()); }
  function finishNow(): void {
    clearTimers();
    instant = true;
    revealed = total;
    done = true;
  }
  function revealAll(): void { if (!done) finishNow(); }

  onMount(() => {
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || total === 0) { finishNow(); return; }
    for (let i = 0; i < total; i++) timers.push(window.setTimeout(() => { revealed = Math.max(revealed, i + 1); }, FIRST_MS + i * STEP_MS));
    timers.push(window.setTimeout(() => { done = true; }, FIRST_MS + (total - 1) * STEP_MS + FLIP_MS));
    return clearTimers;
  });

  function onKey(e: KeyboardEvent): void { if (e.key === 'Escape') { e.stopPropagation(); onBack(); } }
  function focusTitle(node: HTMLElement) { node.focus({ preventScroll: true }); }
</script>

<svelte:window onkeydown={onKey} />

<section class="ssn-cards" aria-labelledby="ssn-cards-title" data-testid="season-card-draw" data-count={award.count} data-rights={rights}
  data-revealed={revealed} data-done={done ? 'yes' : 'no'} data-new={award.newSpecies.length ? 'yes' : 'no'}>
  <div class="ssn-cards-body">
    <h2 class="ssn-cards-title" id="ssn-cards-title" tabindex="-1" use:focusTitle data-testid="season-card-draw-title">{t('seasonFish.cardsTitle')}</h2>
    <p class="ssn-cards-sub" data-testid="season-card-draw-sub">{t('seasonFish.batchRights', { n: rights })}</p>

    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <ul class="ssn-cards-list" class:instant data-testid="season-card-draw-list" aria-live="polite" onclick={revealAll}>
      {#each award.fish as f, i (i)}
        {@const open = i < revealed}
        <li class="ssn-card" class:open class:fresh={open && !instant} data-testid="season-fish-card" data-open={open ? 'yes' : 'no'}
          data-species={open ? f.id : ''} data-rarity={open ? f.rarity : ''} data-new={open && isNew(f.id, i) ? 'yes' : 'no'}>
          <div class="ssn-card-inner">
            <div class="ssn-card-face ssn-card-back" aria-hidden={open ? 'true' : undefined} aria-label={open ? undefined : t('seasonFish.cardFaceDown', { n: i + 1 })}>
              <span class="ssn-card-back-mark">✦</span>
            </div>
            <div class="ssn-card-face ssn-card-front" data-testid={open ? 'season-fish-drawn' : undefined} aria-hidden={open ? undefined : 'true'}>
              {#if isNew(f.id, i)}<span class="ssn-card-new" data-testid="season-fish-new">{t('seasonFish.newTag')}</span>{/if}
              <span class="ssn-card-art"><FishIcon species={f} size={76} /></span>
              <b class="ssn-card-name">{f.name[lang]}</b>
              <span class="ssn-card-rarity" data-rarity={f.rarity}>{RARITY_LABEL[f.rarity][lang]}</span>
            </div>
          </div>
        </li>
      {/each}
    </ul>
    <p class="ssn-cards-hint" data-testid="season-card-draw-hint" class:gone={done}>{t('seasonFish.cardsTap')}</p>
  </div>

  <div class="ssn-cards-actions" data-testid="season-card-draw-actions">
    <button type="button" class="ssn-cards-btn primary" data-testid="season-card-draw-continue" disabled={!done} onclick={onContinue}>{t('seasonFish.continue')}</button>
    <button type="button" class="ssn-cards-btn" data-testid="season-card-draw-album" onclick={onAlbum}>{t('seasonFish.itemsAlbum')}</button>
  </div>
</section>

<style>
  .ssn-cards {
    position: relative; display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 400px; min-height: 100%; margin: auto;
    box-sizing: border-box; color: var(--text); overflow-x: clip;
    animation: ssn-cards-in 140ms ease-out both;
  }
  .ssn-cards-body { display: flex; flex-direction: column; align-items: center; gap: 6px; margin: auto 0; width: 100%; }
  .ssn-cards-title { margin: 2px 0 0; font-size: 26px; font-weight: 900; line-height: 1.25; text-align: center; outline: none; }
  .ssn-cards-sub { margin: 0 0 10px; font-size: 14px; font-weight: 700; opacity: 0.8; text-align: center; }
  .ssn-cards-list {
    list-style: none; margin: 0; padding: 10px 0 0; width: 100%; box-sizing: border-box;
    display: flex; flex-wrap: wrap; justify-content: center; gap: 16px 12px; cursor: pointer;
  }
  .ssn-card { position: relative; flex: 0 1 104px; width: 104px; height: 142px; min-width: 0; perspective: 700px; }
  .ssn-card-inner {
    position: relative; width: 100%; height: 100%; transform-style: preserve-3d;
    transition: transform 220ms cubic-bezier(0.3, 0.8, 0.3, 1);
  }
  .ssn-card.open .ssn-card-inner { transform: rotateY(180deg); }
  .ssn-cards-list.instant .ssn-card-inner { transition: none; }
  .ssn-card-face {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
    padding: 12px 4px 10px; border-radius: 18px; box-sizing: border-box; backface-visibility: hidden; -webkit-backface-visibility: hidden;
  }
  .ssn-card-back {
    background:
      radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--ssn-card-back-mark) 22%, transparent) 0 26%, transparent 27%),
      repeating-linear-gradient(45deg, transparent 0 9px, color-mix(in srgb, var(--ssn-card-back-mark) 14%, transparent) 9px 11px),
      var(--ssn-card-back);
    border: 2px solid var(--ssn-card-back-border); box-shadow: 0 3px 0 var(--ssn-card-back-border);
  }
  .ssn-card-back-mark {
    display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 50%;
    font-size: 24px; line-height: 1; color: var(--ssn-card-back-mark);
    background: color-mix(in srgb, var(--ssn-card-back-mark) 18%, transparent); border: 2px solid color-mix(in srgb, var(--ssn-card-back-mark) 55%, transparent);
  }
  .ssn-card-front {
    transform: rotateY(180deg);
    background: var(--ssn-batch-card); border: 2px solid var(--ssn-batch-card-border); box-shadow: 0 3px 0 var(--ssn-batch-card-border);
  }
  .ssn-card[data-new='yes'] .ssn-card-front { border-color: var(--ssn-batch-new-bg); }
  .ssn-card.open.fresh .ssn-card-front { animation: ssn-card-pop 260ms ease-out 120ms both; }
  .ssn-card-art { display: flex; align-items: center; justify-content: center; min-height: 60px; }
  .ssn-card-name { font-size: 14px; font-weight: 800; line-height: 1.2; max-width: 100%; text-align: center; word-break: keep-all; overflow-wrap: normal; }
  .ssn-card-rarity { font-size: 11px; font-weight: 800; padding: 1px 8px; border-radius: 8px; background: var(--ssn-rarity-common-bg); color: var(--ssn-rarity-common-ink); }
  .ssn-card-rarity[data-rarity='uncommon'] { background: var(--ssn-rarity-uncommon-bg); color: var(--ssn-rarity-uncommon-ink); }
  .ssn-card-rarity[data-rarity='rare'] { background: var(--ssn-rarity-rare-bg); color: var(--ssn-rarity-rare-ink); }
  .ssn-card-rarity[data-rarity='legendary'] { background: var(--ssn-rarity-legendary-bg); color: var(--ssn-rarity-legendary-ink); }
  .ssn-card-new {
    position: absolute; top: -9px; right: -6px; z-index: 1; font-size: 11px; font-weight: 900; line-height: 1; padding: 3px 7px; border-radius: 9px;
    background: var(--ssn-batch-new-bg); color: var(--ssn-batch-new-ink); border: 1.5px solid var(--ssn-batch-new-border);
  }
  .ssn-cards-hint { margin: 8px 0 0; min-height: 18px; font-size: 13px; font-weight: 700; opacity: 0.7; text-align: center; }
  .ssn-cards-hint.gone { visibility: hidden; }
  .ssn-cards-actions { display: flex; flex-direction: column; gap: 8px; width: 100%; padding-top: 4px; }
  .ssn-cards-btn {
    display: flex; width: 100%; min-height: 48px; align-items: center; justify-content: center; box-sizing: border-box;
    border-radius: 12px; font: inherit; font-weight: 800; border: 1px solid var(--border); padding: 0 12px; cursor: pointer;
    background: var(--hud); color: var(--text);
  }
  .ssn-cards-btn.primary { background: var(--accent); color: var(--accent-ink); font-size: 17px; }
  .ssn-cards-btn:disabled { opacity: 0.45; cursor: default; }
  .ssn-cards-btn:focus-visible { outline: 3px solid var(--ssn-reward-border); outline-offset: 2px; }

  @keyframes ssn-cards-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  @keyframes ssn-card-pop { 0% { box-shadow: 0 3px 0 var(--ssn-batch-card-border); } 50% { box-shadow: 0 3px 0 var(--ssn-batch-card-border), 0 0 0 6px color-mix(in srgb, var(--ssn-crown) 45%, transparent); } 100% { box-shadow: 0 3px 0 var(--ssn-batch-card-border); } }
  @media (prefers-reduced-motion: reduce) {
    .ssn-cards, .ssn-card.open.fresh .ssn-card-front { animation: none; }
    .ssn-card-inner { transition: none; }
  }
</style>
