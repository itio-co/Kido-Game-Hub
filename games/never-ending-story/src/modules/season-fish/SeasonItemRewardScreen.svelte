<script lang="ts">
  /**
   * Dedicated Item Reward screen (season-fish 0.1.2, Revision 3).
   * Opens from the «รับไอเท็มเพิ่ม» CTA on the win Score Summary and replaces it while open, so the Score Summary stays
   * scannable and the earned items get their own celebratory spotlight. Items are rendered as a generic card list
   * (icon · name · badge · «ใหม่!»), so other earned item types can join the same screen later; today it shows the
   * seasonal fish drawn in the one headless batch from leftover ปลาทู lives.
   * Actions: open the Fish Album, go to the next board (when the host offers one), back to the Score Summary.
   */
  import { getLocale, t } from '../../lib/i18n';
  import { RARITY_LABEL } from './catalog.ts';
  import type { SeasonFishAward } from './client.ts';
  import FishIcon from './FishIcon.svelte';

  let { award, hasNext = false, onAlbum, onBack, onNext }: {
    award: SeasonFishAward;
    hasNext?: boolean;
    onAlbum: () => void;
    onBack: () => void;
    onNext?: () => void;
  } = $props();
  const lang = $derived(getLocale() === 'en' ? 'en' : 'th');
  // A species is "new" only on its first appearance in this batch.
  const isNew = (id: string, i: number) => award.newSpecies.includes(id) && award.fish.findIndex((f) => f.id === id) === i;
  const rights = $derived(award.rights ?? award.count);
  function onKey(e: KeyboardEvent): void { if (e.key === 'Escape') { e.stopPropagation(); onBack(); } }
  function focusTitle(node: HTMLElement) { node.focus({ preventScroll: true }); }
</script>

<svelte:window onkeydown={onKey} />

<section class="ssn-items" role="dialog" aria-modal="true" aria-labelledby="ssn-items-title" data-testid="season-item-reward" data-count={award.count} data-rights={rights} data-new={award.newSpecies.length ? 'yes' : 'no'}>
  <div class="ssn-items-body">
    <div class="ssn-items-hero" aria-hidden="true">
      <span class="ssn-items-spark s1">✦</span>
      <span class="ssn-items-spark s2">✧</span>
      <span class="ssn-items-spark s3">✦</span>
      <span class="ssn-items-gift">🎁</span>
    </div>
    <h2 class="ssn-items-title" id="ssn-items-title" tabindex="-1" use:focusTitle data-testid="season-item-reward-title">{t('seasonFish.itemsTitle')}</h2>
    <p class="ssn-items-sub" data-testid="season-item-reward-sub">{t('seasonFish.batchRights', { n: rights })} · {t('seasonFish.itemsCount', { n: award.count })}</p>

    <ul class="ssn-items-list" data-testid="season-item-reward-list">
      {#each award.fish as f, i (i)}
        <li class="ssn-items-card" data-testid="season-fish-drawn" data-kind="fish" data-species={f.id} data-rarity={f.rarity} data-new={isNew(f.id, i) ? 'yes' : 'no'} style="--i: {i}">
          {#if isNew(f.id, i)}<span class="ssn-items-new" data-testid="season-fish-new">{t('seasonFish.newTag')}</span>{/if}
          <span class="ssn-items-art"><FishIcon species={f} size={84} /></span>
          <b class="ssn-items-name">{f.name[lang]}</b>
          <span class="ssn-items-rarity" data-rarity={f.rarity}>{RARITY_LABEL[f.rarity][lang]}</span>
        </li>
      {/each}
    </ul>
  </div>

  <div class="ssn-items-actions" data-testid="season-item-reward-actions">
    {#if hasNext && onNext}
      <button type="button" class="ssn-items-btn primary" data-testid="season-item-reward-next" onclick={onNext}>{t('seasonFish.itemsNext')}</button>
    {/if}
    <button type="button" class="ssn-items-btn" data-testid="season-item-reward-album" onclick={onAlbum}>{t('seasonFish.itemsAlbum')}</button>
    <button type="button" class="ssn-items-btn" data-testid="season-item-reward-back" onclick={onBack}>{t('seasonFish.itemsBack')}</button>
  </div>
</section>

<style>
  .ssn-items {
    position: relative; display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 400px; min-height: 100%; margin: auto;
    box-sizing: border-box; color: var(--text); overflow-x: clip;
    animation: ssn-items-in 260ms cubic-bezier(0.2, 0.9, 0.3, 1.1) both;
  }
  .ssn-items-body { display: flex; flex-direction: column; align-items: center; gap: 6px; margin: auto 0; width: 100%; }
  .ssn-items-hero { position: relative; width: 120px; height: 64px; display: flex; align-items: center; justify-content: center; }
  .ssn-items-gift { font-size: 46px; line-height: 1; animation: ssn-items-pop 420ms cubic-bezier(0.2, 0.9, 0.3, 1.4) both; }
  .ssn-items-spark { position: absolute; color: var(--ssn-crown); font-size: 18px; line-height: 1; animation: ssn-items-twinkle 1.6s ease-in-out infinite; }
  .ssn-items-spark.s1 { left: 6px; top: 8px; }
  .ssn-items-spark.s2 { right: 4px; top: 2px; font-size: 22px; animation-delay: 0.4s; }
  .ssn-items-spark.s3 { right: 14px; bottom: 4px; font-size: 13px; animation-delay: 0.8s; }
  .ssn-items-title { margin: 2px 0 0; font-size: 26px; font-weight: 900; line-height: 1.25; text-align: center; outline: none; }
  .ssn-items-sub { margin: 0 0 8px; font-size: 14px; font-weight: 700; opacity: 0.8; text-align: center; }
  .ssn-items-list {
    list-style: none; margin: 0; padding: 6px 0 0; width: 100%; box-sizing: border-box;
    display: flex; flex-wrap: wrap; justify-content: center; gap: 14px 12px;
  }
  .ssn-items-card {
    position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; flex: 0 1 104px; min-width: 0; max-width: 112px;
    padding: 12px 4px 10px; border-radius: 18px; box-sizing: border-box;
    background: var(--ssn-batch-card); border: 2px solid var(--ssn-batch-card-border); box-shadow: 0 3px 0 var(--ssn-batch-card-border);
    animation: ssn-items-card 360ms cubic-bezier(0.2, 0.9, 0.3, 1.3) both; animation-delay: calc(120ms + var(--i) * 90ms);
  }
  .ssn-items-card[data-new='yes'] { border-color: var(--ssn-batch-new-bg); }
  .ssn-items-art { display: flex; align-items: center; justify-content: center; min-height: 64px; }
  .ssn-items-name { font-size: 14px; font-weight: 800; line-height: 1.2; max-width: 100%; text-align: center; word-break: keep-all; overflow-wrap: normal; }
  .ssn-items-rarity { font-size: 11px; font-weight: 800; padding: 1px 8px; border-radius: 8px; background: var(--ssn-rarity-common-bg); color: var(--ssn-rarity-common-ink); }
  .ssn-items-rarity[data-rarity='uncommon'] { background: var(--ssn-rarity-uncommon-bg); color: var(--ssn-rarity-uncommon-ink); }
  .ssn-items-rarity[data-rarity='rare'] { background: var(--ssn-rarity-rare-bg); color: var(--ssn-rarity-rare-ink); }
  .ssn-items-rarity[data-rarity='legendary'] { background: var(--ssn-rarity-legendary-bg); color: var(--ssn-rarity-legendary-ink); }
  .ssn-items-new {
    position: absolute; top: -9px; right: -6px; font-size: 11px; font-weight: 900; line-height: 1; padding: 3px 7px; border-radius: 9px;
    background: var(--ssn-batch-new-bg); color: var(--ssn-batch-new-ink); border: 1.5px solid var(--ssn-batch-new-border);
  }
  .ssn-items-actions { display: flex; flex-direction: column; gap: 8px; width: 100%; padding-top: 4px; }
  .ssn-items-btn {
    display: flex; width: 100%; min-height: 46px; align-items: center; justify-content: center; box-sizing: border-box;
    border-radius: 12px; font: inherit; font-weight: 800; border: 1px solid var(--border); padding: 0 12px; cursor: pointer;
    background: var(--hud); color: var(--text);
  }
  .ssn-items-btn.primary { background: var(--accent); color: var(--accent-ink); }
  .ssn-items-btn:focus-visible { outline: 3px solid var(--ssn-reward-border); outline-offset: 2px; }

  @keyframes ssn-items-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  @keyframes ssn-items-pop { from { opacity: 0; transform: scale(0.4); } to { opacity: 1; transform: none; } }
  @keyframes ssn-items-card { from { opacity: 0; transform: translateY(14px) scale(0.85); } to { opacity: 1; transform: none; } }
  @keyframes ssn-items-twinkle { 0%, 100% { opacity: 0.35; transform: scale(0.8); } 50% { opacity: 1; transform: scale(1.1); } }
  @media (prefers-reduced-motion: reduce) {
    .ssn-items, .ssn-items-gift, .ssn-items-card, .ssn-items-spark { animation: none; }
  }
</style>
