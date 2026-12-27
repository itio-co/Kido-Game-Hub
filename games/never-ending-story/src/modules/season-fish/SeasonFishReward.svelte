<script lang="ts">
  /**
   * Earned-items entry on the win Score Summary (season-fish 0.1.2, Revision 3).
   * - Batch draw (Meawdoku leftover ปลาทู lives): a single compact CTA button «รับไอเท็มเพิ่ม (ปลา N ตัว)» that opens the
   *   separate Item Reward screen (SeasonItemRewardScreen). The drawn fish themselves are no longer embedded in the
   *   Score Summary, so it stays clean. A small «ใหม่!» sparkle shows when this win unlocked a new species.
   * - Legacy award: the compact pill with the fish icons, "+N ปลา" and the first-clear bonus.
   * Positive-only copy.
   */
  import { getLocale, t } from '../../lib/i18n';
  import type { SeasonFishAward } from './client.ts';
  import FishIcon from './FishIcon.svelte';
  let { award, onOpen }: { award: SeasonFishAward; onOpen?: () => void } = $props();
  const lang = $derived(getLocale() === 'en' ? 'en' : 'th');
  const names = $derived([...new Set(award.fish.map((f) => f.name[lang]))].join(', '));
  const batch = $derived(typeof award.rights === 'number');
  const hasNew = $derived(award.newSpecies.length > 0);
</script>

{#if batch}
  <button type="button" class="ssn-cta" data-testid="season-fish-reward" data-batch="yes" data-count={award.count} data-rights={award.rights} data-new={hasNew ? 'yes' : 'no'}
    aria-haspopup="dialog" aria-label={t('seasonFish.itemsCtaLabel', { n: award.count, rights: award.rights ?? 0 })} onclick={() => onOpen?.()}>
    <span class="ssn-cta-icon" aria-hidden="true">{#if award.fish[0]}<FishIcon species={award.fish[0]} size={30} />{/if}</span>
    <span class="ssn-cta-text">{t('seasonFish.itemsCta', { n: award.count })}</span>
    {#if hasNew}<span class="ssn-cta-new" data-testid="season-fish-cta-new"><span aria-hidden="true">✦</span> {t('seasonFish.newTag')}</span>{/if}
    <span class="ssn-cta-chev" aria-hidden="true">›</span>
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

  .ssn-cta {
    display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; max-width: 100%; min-height: 46px; box-sizing: border-box;
    margin: 2px 0; padding: 4px 12px 4px 8px; border-radius: 14px; cursor: pointer; font: inherit; text-align: center;
    background: linear-gradient(180deg, var(--ssn-reward-1), var(--ssn-reward-2)); border: 2px solid var(--ssn-reward-border); color: var(--ssn-reward-ink);
  }
  .ssn-cta:focus-visible { outline: 3px solid var(--ssn-reward-border); outline-offset: 2px; }
  .ssn-cta-icon { display: inline-flex; flex: none; }
  .ssn-cta-text { font-size: 15px; font-weight: 900; line-height: 1.2; min-width: 0; }
  .ssn-cta-new {
    flex: none; display: inline-flex; align-items: center; gap: 2px; font-size: 11px; font-weight: 900; line-height: 1; padding: 3px 7px; border-radius: 9px;
    background: var(--ssn-batch-new-bg); color: var(--ssn-batch-new-ink); border: 1.5px solid var(--ssn-batch-new-border);
  }
  .ssn-cta-chev { flex: none; font-size: 20px; font-weight: 900; line-height: 1; opacity: 0.7; }
</style>
