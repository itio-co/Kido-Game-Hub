<script lang="ts">
  /**
   * The Achievement page (gamification 1.3.0): every achievement in one sheet, grouped (streak tiers, first clears, any other
   * metric a rule table adds), each with its own icon, progress and an earned / locked state, plus the earned count.
   * No fetching here: the shell passes the rows, the games and the saved first clears (see catalog.ts).
   */
  import { t } from '../../lib/i18n';
  import AchievementIcon from './AchievementIcon.svelte';
  import { buildCatalog, type AchievementInput } from './catalog';

  let { input, onClose }: { input: AchievementInput; onClose: () => void } = $props();
  const catalog = $derived(buildCatalog(input));
  const pct = $derived(catalog.total ? Math.round((catalog.earned / catalog.total) * 100) : 0);
</script>

<div class="scrim" onclick={onClose} role="presentation">
  <dialog
    class="sheet calendar-sheet achv-sheet"
    aria-label={t('gam.page.title')}
    data-testid="achievements-page"
    open
    onclick={(event) => event.stopPropagation()}
  >
    <div class="sheet-body">
      <header class="achv-top">
        <h2>{t('gam.page.title')}</h2>
        <span class="achv-count" data-testid="achv-count" data-earned={String(catalog.earned)} data-total={String(catalog.total)}>
          {t('gam.page.count', { done: catalog.earned, total: catalog.total })}
        </span>
      </header>
      <div class="achv-overall" role="progressbar" aria-valuemin={0} aria-valuemax={catalog.total} aria-valuenow={catalog.earned} aria-label={t('gam.page.overall', { done: catalog.earned, total: catalog.total })}>
        <span class="achv-overall-fill" style:width="{pct}%"></span>
      </div>

      {#each catalog.groups as g (g.id)}
        <section class="achv-group" data-testid="achv-group" data-group={g.id}>
          <h3 class="achv-group-h">
            <span>{t(g.titleKey)}</span>
            <small data-testid="achv-group-count">{g.earned}/{g.entries.length}</small>
          </h3>
          <ul class="achv-list" class:achv-tiles={g.id === 'first-clear'}>
            {#each g.entries as e (e.id)}
              <li
                class="achv-item"
                class:achv-earned={e.earned}
                data-testid="achv-item"
                data-id={e.id}
                data-state={e.earned ? 'earned' : 'locked'}
                data-value={String(e.value)}
                aria-label={`${t(e.name.key, e.name.params)}: ${t(e.earned ? 'gam.page.state.earned' : 'gam.page.state.locked')}`}
              >
                <AchievementIcon icon={e.icon} earned={e.earned} size={g.id === 'first-clear' ? 52 : 56} testid="achv-icon" />
                <div class="achv-text">
                  <b class="achv-name">{t(e.name.key, e.name.params)}</b>
                  {#if g.id === 'first-clear'}
                    <span class="achv-state">{t(e.earned ? 'gam.page.state.earned' : 'gam.page.state.locked')}</span>
                  {:else}
                    <div class="achv-bar" role="progressbar" aria-valuemin={0} aria-valuemax={e.target} aria-valuenow={e.value} aria-label={t('gam.page.progress', { done: e.value, total: e.target })}>
                      <span class="achv-fill" style:width="{Math.min(100, (e.value / e.target) * 100)}%"></span>
                    </div>
                    <span class="achv-meta">
                      <span class="achv-num">{e.value}/{e.target}</span>
                      {#if e.times > 0}<span class="achv-times" data-testid="achv-times">{t('gam.row.earned', { n: e.times })}</span>{/if}
                    </span>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>
    <div class="sheet-foot">
      <button type="button" class="close" data-testid="achievements-close" onclick={onClose}>{t('calendar.close')}</button>
    </div>
  </dialog>
</div>

<style>
  .achv-sheet { text-align: left; }
  .achv-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .achv-top h2 { margin: 0; }
  .achv-count { font-size: var(--fs-sm); font-weight: 800; color: var(--accent); font-variant-numeric: tabular-nums; }
  .achv-overall { height: 8px; margin: 8px 0 4px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, var(--border) 25%, transparent); }
  .achv-overall-fill { display: block; height: 100%; background: var(--accent); border-radius: 999px; }
  .achv-group { margin-top: 12px; }
  .achv-group-h { display: flex; align-items: baseline; justify-content: space-between; margin: 0 0 6px; font-size: var(--fs); color: var(--text); }
  .achv-group-h small { font-size: var(--fs-sm); color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .achv-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .achv-list.achv-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .achv-item {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding: 8px 10px;
    border-radius: 12px;
    background: var(--chip);
    border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  }
  .achv-item.achv-earned { border-color: var(--accent); }
  .achv-tiles .achv-item { flex-direction: column; text-align: center; gap: 4px; padding: 10px 6px 8px; }
  .achv-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1 1 auto; }
  .achv-tiles .achv-text { align-items: center; flex: none; }
  .achv-name { font-size: var(--fs-sm); line-height: 1.25; overflow-wrap: anywhere; }
  .achv-item:not(.achv-earned) .achv-name { color: var(--text-muted); }
  .achv-state { font-size: 12px; font-weight: 700; color: var(--text-muted); }
  .achv-earned .achv-state { color: var(--accent); }
  .achv-bar { height: 8px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, var(--border) 25%, transparent); }
  .achv-fill { display: block; height: 100%; background: var(--accent); border-radius: 999px; }
  .achv-meta { display: flex; flex-wrap: wrap; gap: 2px 8px; font-size: 12px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .achv-times { color: var(--accent); font-weight: 700; }
</style>
