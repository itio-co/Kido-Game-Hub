<script lang="ts">
  import { t } from '../lib/i18n';
  import { MAX_BATTERIES, weekRow, type StreakView } from '../lib/streak';
  import { AchievementList, type AchievementRowData } from '../modules/gamification';

  let {
    view,
    coins = 0,
    achievements = [],
    synced,
    onClose,
  }: {
    view: StreakView;
    /** Streak Coin balance (server wallet). */
    coins?: number;
    /** Achievement rows from the server list; progress of the streak tiers is the live clean-day count of `view`. */
    achievements?: AchievementRowData[];
    /** False when the board shows a local fallback (never reached the server). */
    synced: boolean;
    onClose: () => void;
  } = $props();

  const week = $derived(weekRow(view));
  const stateText = $derived(t(`streak.state.${view.state}`));
  const tiers = $derived(achievements.filter((r) => r.metricKey === 'streak_in_a_row').map((r) => ({ ...r, value: view.clean ?? 0 })));
  /** The first tier that pays a coin: how far away it is in this clean run. */
  const coinTier = $derived(tiers.find((r) => r.reward));
  const coinLeft = $derived(coinTier ? Math.max(0, coinTier.threshold - (view.clean ?? 0)) : 0);
  const batteryList = $derived(Array.from({ length: view.maxBatteries || MAX_BATTERIES }, (_, i) => i < view.batteries));
</script>

<div class="scrim" onclick={onClose} role="presentation">
  <dialog
    class="sheet calendar-sheet streak-sheet"
    aria-label={t('streak.title')}
    data-testid="streak-panel"
    data-state={view.state}
    open
    onclick={(event) => event.stopPropagation()}
  >
    <div class="sheet-body">
      <header class="st-top">
        <h2>{t('streak.title')}</h2>
        <div
          class="st-batteries"
          data-testid="streak-batteries"
          data-count={String(view.batteries)}
          role="img"
          aria-label={t('streak.batteries', { n: view.batteries, max: view.maxBatteries })}
        >
          {#each batteryList as full, i (i)}
            <svg class="st-battery" class:full viewBox="0 0 30 16" width="30" height="16" aria-hidden="true">
              <rect x="1" y="1" width="24" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2" />
              <rect x="26" y="5" width="3" height="6" rx="1" fill="currentColor" />
              {#if full}<rect x="4" y="4" width="18" height="8" rx="1.5" fill="currentColor" />{/if}
            </svg>
          {/each}
        </div>
      </header>

      <div class="st-hero" class:cold={view.count === 0}>
        <svg class="st-bolt" viewBox="0 0 24 24" width="52" height="52" aria-hidden="true">
          <path d="M13.6 2 4.8 13.4h6l-1.4 8.6 8.8-11.4h-6z" fill="currentColor" stroke="var(--accent-ink)" stroke-width="1.2" stroke-linejoin="round" />
        </svg>
        <p class="st-count" data-testid="streak-count">{view.count}</p>
        <p class="st-unit">{t('streak.days')}</p>
      </div>
      <p class="st-status" data-testid="streak-status">{stateText}</p>

      <ol class="st-week" data-testid="streak-week">
        {#each week as d, i (d.date)}
          <li
            class="st-day"
            class:win={d.kind === 'win'}
            class:saved={d.kind === 'saved'}
            class:today={d.today}
            class:future={d.future}
            data-date={d.date}
            data-kind={d.kind ?? ''}
            aria-label={`${t(`streak.day.${i}`)} ${d.kind === 'win' ? t('streak.won') : d.kind === 'saved' ? t('streak.saved') : ''}`.trim()}
          >
            <span class="st-dot">
              {#if d.kind === 'win'}
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M13.6 2 4.8 13.4h6l-1.4 8.6 8.8-11.4h-6z" fill="currentColor" /></svg>
              {:else if d.kind === 'saved'}
                <svg viewBox="0 0 30 16" width="20" height="11" aria-hidden="true">
                  <rect x="1" y="1" width="24" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2.4" />
                  <rect x="26" y="5" width="3" height="6" rx="1" fill="currentColor" />
                  <rect x="4" y="4" width="9" height="8" rx="1.5" fill="currentColor" />
                </svg>
              {/if}
            </span>
            <span class="st-label">{t(`streak.day.${i}`)}</span>
          </li>
        {/each}
      </ol>

      <div class="st-cards">
        <div class="st-card" data-testid="streak-best">
          <span class="st-k">{t('streak.best')}</span>
          <span class="st-v">{t('streak.bestValue', { n: view.best })}</span>
        </div>
        <div class="st-card" data-testid="streak-wins">
          <span class="st-k">{t('streak.wins')}</span>
          <span class="st-v">{t('streak.winsValue', { n: view.totalWins })}</span>
        </div>
      </div>

      {#if tiers.length}
        <section class="st-ach" data-testid="streak-coin-row">
          <div class="st-coin-line">
            <span class="st-coin-label"><span class="st-coin" aria-hidden="true"></span>{t('gam.streakRow.label')}</span>
            <b class="st-coin-n" data-testid="streak-coins" aria-label={t('gam.streakRow.coins', { n: coins })}>×{coins}</b>
          </div>
          {#if coinTier}
            <p class="st-coin-next" data-testid="streak-coin-next">
              {coinLeft === 0 ? t('gam.streakRow.gotIt') : coinLeft === 1 ? t('gam.streakRow.nextOne') : t('gam.streakRow.next', { n: coinLeft })}
            </p>
          {/if}
          <AchievementList rows={tiers} metrics={['streak_in_a_row']} testid="streak-tiers" />
        </section>
      {/if}

      <p class="st-refill" data-testid="streak-refill">
        {view.batteries >= view.maxBatteries ? t('streak.refillFull') : view.count > 0 ? t('streak.refill') : t('streak.refillRestart')}
      </p>
      <p class="st-rules">{t('streak.rules')}</p>
      {#if !synced}<p class="st-offline" data-testid="streak-offline">{t('streak.offline')}</p>{/if}
    </div>
    <div class="sheet-foot">
      <button type="button" class="close" data-testid="streak-close" onclick={onClose}>{t('calendar.close')}</button>
    </div>
  </dialog>
</div>

<style>
  .streak-sheet { text-align: center; }
  .st-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    text-align: left;
  }
  .st-top h2 { margin: 0; }
  .st-batteries { display: flex; gap: 6px; color: var(--accent); flex: none; }
  .st-battery { opacity: 0.4; }
  .st-battery.full { opacity: 1; }
  .st-hero {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    margin: 14px 0 2px;
    color: var(--accent);
  }
  .st-hero.cold { color: var(--text-muted); }
  .st-bolt { filter: drop-shadow(0 0 8px color-mix(in srgb, var(--accent) 45%, transparent)); }
  .st-hero.cold .st-bolt { filter: none; }
  .st-count {
    margin: 0;
    font-family: "Itim", "Noto Sans Thai", sans-serif;
    font-size: 64px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--accent);
  }
  .st-hero.cold .st-count { color: var(--text-muted); }
  .st-unit { margin: 18px 0 0; font-weight: 700; color: var(--accent); align-self: flex-start; }
  .st-hero.cold .st-unit { color: var(--text-muted); }
  .st-status { margin: 6px 0 14px; color: var(--text-muted); font-size: var(--fs-sm); }
  .st-week {
    list-style: none;
    margin: 0 0 14px;
    padding: 10px 6px;
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 4px;
    background: color-mix(in srgb, var(--chip) 70%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
    border-radius: 14px;
  }
  .st-day { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .st-dot {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    border: 2px solid color-mix(in srgb, var(--border) 35%, transparent);
    background: color-mix(in srgb, var(--surface) 60%, transparent);
    color: var(--accent-ink);
  }
  .st-day.win .st-dot { background: var(--accent); border-color: var(--accent); box-shadow: 0 0 10px color-mix(in srgb, var(--accent) 45%, transparent); }
  .st-day.saved .st-dot { background: var(--chip); border-color: var(--border); color: var(--accent); }
  .st-day.today .st-dot { outline: 2px solid var(--border); outline-offset: 2px; }
  .st-day.future .st-dot { opacity: 0.35; }
  .st-label { font-size: 12px; color: var(--text-muted); }
  .st-day.today .st-label { color: var(--accent); font-weight: 700; }
  .st-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
  .st-card {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 8px;
    border-radius: 12px;
    background: var(--chip);
    border: 1px solid color-mix(in srgb, var(--accent) 50%, transparent);
  }
  .st-card .st-k { font-size: var(--fs-sm); color: var(--text-muted); }
  .st-card .st-v { font-weight: 800; font-size: calc(var(--fs) + 3px); font-variant-numeric: tabular-nums; }
  .st-ach { margin: 0 0 10px; text-align: left; }
  .st-coin-line { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 2px; }
  .st-coin-label { display: inline-flex; align-items: center; gap: 6px; font-weight: 800; }
  .st-coin { width: 16px; height: 16px; border-radius: 50%; background: var(--coin); border: 2px solid var(--coin-ink); box-sizing: border-box; }
  .st-coin-n { font-size: calc(var(--fs) + 3px); font-variant-numeric: tabular-nums; color: var(--accent); }
  .st-coin-next { margin: 0 0 8px; font-size: var(--fs-sm); color: var(--text-muted); }
  .st-refill { margin: 0 0 6px; font-size: var(--fs-sm); color: var(--accent); }
  .st-rules { margin: 0 0 4px; font-size: 13px; line-height: 1.45; color: var(--text-muted); }
  .st-offline { margin: 6px 0 0; font-size: 13px; color: var(--danger); }
</style>
