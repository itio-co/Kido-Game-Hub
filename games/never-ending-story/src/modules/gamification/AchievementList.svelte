<script lang="ts">
  /**
   * Reusable achievement rows: one row per rule with a progress bar, the reward chip and how many times it was earned.
   * Pass any rows (`fetchAchievements()` or your own); `metrics` limits the list to those metric keys. Names come from `gam.ach.<metricKey>.name`
   * ({n} = threshold). No data fetching here, so it works anywhere.
   */
  import { t } from '../../lib/i18n';
  import type { AchievementRowData } from './index';
  import { rewardCurrency } from './rules';

  let { rows, metrics, testid = 'achievement-list' }: { rows: AchievementRowData[]; metrics?: string[]; testid?: string } = $props();

  const shown = $derived(rows.filter((r) => !metrics || metrics.includes(r.metricKey)));
  const hasCoin = (type: string): boolean => rewardCurrency(type) !== null;
</script>

<ul class="ach-list" data-testid={testid}>
  {#each shown as r (r.key)}
    {@const done = r.value >= r.threshold}
    <li class="ach-row" class:done data-testid="ach-row" data-key={r.key} data-value={String(r.value)} data-earned={String(r.earned)}>
      <div class="ach-head">
        <span class="ach-name">{t(`gam.ach.${r.metricKey}.name`, { n: r.threshold })}</span>
        {#if r.reward}
          <span class="ach-reward" data-testid="ach-reward" aria-label={t('gam.row.reward', { n: r.reward.amount })}>
            {#if hasCoin(r.reward.type)}<span class="ach-coin" aria-hidden="true"></span>{/if}×{r.reward.amount}
          </span>
        {/if}
        {#if r.earned > 0}<span class="ach-earned" data-testid="ach-earned">{t('gam.row.earned', { n: r.earned })}</span>{/if}
      </div>
      <div class="ach-bar" role="progressbar" aria-valuemin={0} aria-valuemax={r.threshold} aria-valuenow={Math.min(r.value, r.threshold)} aria-label={t('gam.row.progress', { done: Math.min(r.value, r.threshold), total: r.threshold })}>
        <span class="ach-fill" style:width="{Math.min(100, (r.value / r.threshold) * 100)}%"></span>
      </div>
      <span class="ach-count">{Math.min(r.value, r.threshold)}/{r.threshold}</span>
    </li>
  {/each}
</ul>

<style>
  .ach-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; text-align: left; }
  .ach-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px 8px;
    align-items: center;
    padding: 8px 10px;
    border-radius: 12px;
    background: var(--chip);
    border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  }
  .ach-row.done { border-color: var(--accent); }
  .ach-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; min-width: 0; }
  .ach-name { font-weight: 700; font-size: var(--fs-sm); }
  .ach-reward {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--coin);
    color: var(--coin-ink);
    font-size: 12px;
    font-weight: 800;
  }
  .ach-coin { width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--coin-ink); box-sizing: border-box; }
  .ach-earned { font-size: 12px; color: var(--accent); font-weight: 700; }
  .ach-count { font-size: 12px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .ach-bar {
    grid-column: 1;
    height: 8px;
    border-radius: 999px;
    overflow: hidden;
    background: color-mix(in srgb, var(--border) 25%, transparent);
  }
  .ach-fill { display: block; height: 100%; background: var(--accent); border-radius: 999px; }
</style>
