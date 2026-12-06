<script lang="ts">
  import { t } from '../lib/i18n';
  import { MAX_BATTERIES, weekRow, type StreakView } from '../lib/streak';
  import { AchievementList, type AchievementCatalog, type AchievementRowData } from '../modules/gamification';

  let {
    view,
    achievements = [],
    achievementsSummary = null,
    onOpenAchievements,
    synced,
    onClose,
  }: {
    view: StreakView;
    /** Achievement rows from the server list; progress of the streak tiers is the live clean-day count of `view`. */
    achievements?: AchievementRowData[];
    /** Flag feature:achievements-page on: the earned count of the Achievement page. The milestones then live there, not in this sheet. */
    achievementsSummary?: AchievementCatalog | null;
    onOpenAchievements?: () => void;
    /** False when the board shows a local fallback (never reached the server). */
    synced: boolean;
    onClose: () => void;
  } = $props();

  const week = $derived(weekRow(view));
  const stateText = $derived(t(`streak.state.${view.state}`));
  const tiers = $derived(achievements.filter((r) => r.metricKey === 'streak_in_a_row').map((r) => ({ ...r, value: view.clean ?? 0 })));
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

      {#if achievementsSummary && onOpenAchievements}
        <button type="button" class="st-achv" data-testid="streak-achv-link" onclick={onOpenAchievements}>
          <span class="st-achv-text">
            <b>{t('gam.page.title')}</b>
            <small data-testid="streak-achv-count">{t('gam.page.count', { done: achievementsSummary.earned, total: achievementsSummary.total })}</small>
          </span>
          <span class="st-achv-go">{t('gam.page.open')} ›</span>
        </button>
      {:else if tiers.length}
        <section class="st-ach" data-testid="streak-milestones">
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
  .st-achv {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    min-height: 44px;
    margin: 0 0 10px;
    padding: 8px 12px;
    border-radius: 12px;
    border: 1px solid var(--accent);
    background: var(--chip);
    color: var(--chip-ink);
    font: inherit;
    text-align: left;
  }
  .st-achv-text { display: flex; flex-direction: column; gap: 2px; }
  .st-achv-text small { font-size: var(--fs-sm); color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .st-achv-go { font-size: var(--fs-sm); font-weight: 800; color: var(--accent); white-space: nowrap; }
  .st-refill { margin: 0 0 6px; font-size: var(--fs-sm); color: var(--accent); }
  .st-rules { margin: 0 0 4px; font-size: 13px; line-height: 1.45; color: var(--text-muted); }
  .st-offline { margin: 6px 0 0; font-size: 13px; color: var(--danger); }
</style>
