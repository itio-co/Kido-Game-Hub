<script lang="ts">
  /**
   * Legacy season fish pill on a win summary (season-fish 0.1.0): fish icons, "+N ปลา" and the first-clear bonus.
   * Revision 4 (0.1.3): a Meawdoku batch award (rights is a number) renders nothing here. Its fish are revealed on the
   * leftover summary and the card-draw screen before the Score Summary, so the final Score Summary stays the clean
   * original summary with its share button.
   * Positive-only copy.
   */
  import { getLocale, t } from '../../lib/i18n';
  import type { SeasonFishAward } from './client.ts';
  import FishIcon from './FishIcon.svelte';
  let { award }: { award: SeasonFishAward } = $props();
  const lang = $derived(getLocale() === 'en' ? 'en' : 'th');
  const names = $derived([...new Set(award.fish.map((f) => f.name[lang]))].join(', '));
  const batch = $derived(typeof award.rights === 'number');
</script>

{#if !batch}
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

</style>
