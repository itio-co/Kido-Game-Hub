<script lang="ts">
  /**
   * Fish earned on a win summary (season-fish 0.1.1).
   * - Batch draw (Revision 2, Meawdoku leftover ปลาทู lives): every fish of the single headless batch, each with the
   *   redrawn FishIcon, its Thai name, a rarity badge and a "ใหม่!" tag when that species was unlocked by this win.
   *   The whole card is a button that opens the Fish Album.
   * - Legacy award: the compact pill with the fish icons, "+N ปลา" and the first-clear bonus.
   * Positive-only copy.
   */
  import { getLocale, t } from '../../lib/i18n';
  import { RARITY_LABEL } from './catalog.ts';
  import type { SeasonFishAward } from './client.ts';
  import FishIcon from './FishIcon.svelte';
  let { award, onOpen }: { award: SeasonFishAward; onOpen?: () => void } = $props();
  const lang = $derived(getLocale() === 'en' ? 'en' : 'th');
  const names = $derived([...new Set(award.fish.map((f) => f.name[lang]))].join(', '));
  const batch = $derived(typeof award.rights === 'number');
  // A species is "new" only on its first appearance in this batch.
  const isNew = (id: string, i: number) => award.newSpecies.includes(id) && award.fish.findIndex((f) => f.id === id) === i;
</script>

{#if batch}
  <button type="button" class="ssn-batch" data-testid="season-fish-reward" data-batch="yes" data-count={award.count} data-rights={award.rights}
    aria-label={t('seasonFish.batchOpen', { rights: award.rights ?? 0, n: award.count })} onclick={() => onOpen?.()}>
    <span class="ssn-batch-head">
      <b>{t('seasonFish.batchTitle', { n: award.count })}</b>
      <small data-testid="season-fish-rights">{t('seasonFish.batchRights', { n: award.rights ?? 0 })}</small>
    </span>
    <span class="ssn-batch-list">
      {#each award.fish as f, i (i)}
        <span class="ssn-batch-item" data-testid="season-fish-drawn" data-species={f.id} data-rarity={f.rarity} data-new={isNew(f.id, i) ? 'yes' : 'no'}>
          {#if isNew(f.id, i)}<span class="ssn-batch-new" data-testid="season-fish-new">{t('seasonFish.newTag')}</span>{/if}
          <FishIcon species={f} size={52} />
          <span class="ssn-batch-name">{f.name[lang]}</span>
          <span class="ssn-batch-rarity" data-rarity={f.rarity}>{RARITY_LABEL[f.rarity][lang]}</span>
        </span>
      {/each}
    </span>
    <span class="ssn-batch-open">{t('seasonFish.batchTap')} ›</span>
  </button>
{:else}
  <div class="ssn-reward" data-testid="season-fish-reward" data-count={award.count} data-bonus={award.bonus} data-first-clear={award.firstClear ? 'yes' : 'no'} role="status">
    <span class="ssn-reward-icons" aria-hidden="true">
      {#each award.fish as f, i (i)}<FishIcon species={f} size={34} />{/each}
    </span>
    <span class="ssn-reward-text">
      <b>{t('seasonFish.reward', { n: award.count })}</b>
      <small>{names}{#if award.bonus > 0} · {t('seasonFish.rewardFirstClear', { n: award.bonus })}{/if}{#if award.newSpecies.length} · {t('seasonFish.rewardNew')}{/if}</small>
    </span>
  </div>
{/if}

<style>
  .ssn-reward {
    display: inline-flex; align-items: center; gap: 8px; margin: 6px auto 2px; padding: 4px 14px 4px 8px; border-radius: 18px;
    background: linear-gradient(180deg, var(--ssn-reward-1), var(--ssn-reward-2)); border: 2px solid var(--ssn-reward-border); color: var(--ssn-reward-ink); max-width: 100%; box-sizing: border-box;
  }
  .ssn-reward-icons { display: inline-flex; }
  .ssn-reward-icons :global(.ssn-fish + .ssn-fish) { margin-left: -12px; }
  .ssn-reward-text { display: flex; flex-direction: column; align-items: flex-start; line-height: 1.2; text-align: left; }
  .ssn-reward-text b { font-size: 15px; font-weight: 900; }
  .ssn-reward-text small { font-size: 11px; font-weight: 700; opacity: 0.85; }

  .ssn-batch {
    display: flex; flex-direction: column; align-items: stretch; gap: 4px; width: 100%; max-width: 100%; box-sizing: border-box;
    margin: 6px 0 2px; padding: 6px 8px 5px; border-radius: 16px; cursor: pointer; font: inherit; text-align: center;
    background: linear-gradient(180deg, var(--ssn-reward-1), var(--ssn-reward-2)); border: 2px solid var(--ssn-reward-border); color: var(--ssn-reward-ink);
  }
  .ssn-batch:focus-visible { outline: 3px solid var(--ssn-reward-border); outline-offset: 2px; }
  .ssn-batch-head { display: flex; flex-direction: column; line-height: 1.2; }
  .ssn-batch-head b { font-size: 14px; font-weight: 900; }
  .ssn-batch-head small { font-size: 11px; font-weight: 700; opacity: 0.85; }
  .ssn-batch-list { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; max-width: 100%; }
  .ssn-batch-item {
    position: relative; display: flex; flex-direction: column; align-items: center; gap: 1px; flex: 0 1 100px; min-width: 0; max-width: 104px;
    padding: 6px 2px 4px; border-radius: 12px; background: var(--ssn-batch-card); border: 1.5px solid var(--ssn-batch-card-border); box-sizing: border-box;
  }
  .ssn-batch-name { font-size: 11px; font-weight: 800; line-height: 1.15; max-width: 100%; word-break: keep-all; overflow-wrap: normal; }
  .ssn-batch-rarity { font-size: 10px; font-weight: 800; padding: 0 6px; border-radius: 7px; background: var(--ssn-rarity-common-bg); color: var(--ssn-rarity-common-ink); }
  .ssn-batch-rarity[data-rarity='uncommon'] { background: var(--ssn-rarity-uncommon-bg); color: var(--ssn-rarity-uncommon-ink); }
  .ssn-batch-rarity[data-rarity='rare'] { background: var(--ssn-rarity-rare-bg); color: var(--ssn-rarity-rare-ink); }
  .ssn-batch-rarity[data-rarity='legendary'] { background: var(--ssn-rarity-legendary-bg); color: var(--ssn-rarity-legendary-ink); }
  .ssn-batch-new {
    position: absolute; top: -6px; right: -4px; font-size: 9px; font-weight: 900; line-height: 1; padding: 2px 5px; border-radius: 7px;
    background: var(--ssn-batch-new-bg); color: var(--ssn-batch-new-ink); border: 1.5px solid var(--ssn-batch-new-border);
  }
  .ssn-batch-open { font-size: 11px; font-weight: 800; opacity: 0.8; }
</style>
