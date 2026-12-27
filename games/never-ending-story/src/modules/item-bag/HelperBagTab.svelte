<script lang="ts">
  /** ตัวช่วย tab content: one row per registered helper with icon, ×N stack badge, Thai description and the minigames that can use it. */
  import { getLocale, t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { helperTitle, listHelpers } from './catalog.ts';
  import { readBag } from './client.ts';

  let { counts = null }: {
    /** Counts by helper id. Null = read the client cache. */
    counts?: Readonly<Record<string, number>> | null;
  } = $props();

  const rows = $derived.by(() => {
    const locale = getLocale();
    const have = counts ?? readBag().counts;
    return listHelpers().map((h) => ({
      id: h.id,
      title: helperTitle(h, locale),
      description: locale === 'en' ? h.description.en : h.description.th,
      iconUrl: imageUrl(h.icon),
      count: Math.max(0, Math.floor(have[h.id] ?? 0)),
      games: h.games.map((g) => (locale === 'en' ? g.title.en : g.title.th)).join(', '),
    }));
  });
</script>

<div class="ibg" data-testid="helper-bag-tab">
  {#if rows.length === 0}
    <p class="ibg-empty">{t('itemBag.empty')}</p>
  {/if}
  {#each rows as row (row.id)}
    <article class="ibg-row" class:ibg-zero={row.count === 0} data-testid={'helper-row-' + row.id} data-item={row.id} data-count={row.count}>
      <div class="ibg-icon">
        <img src={row.iconUrl} alt="" />
        <span class="ibg-count" data-testid={'helper-count-' + row.id} aria-label={t('itemBag.count', { n: row.count })}>×{row.count}</span>
      </div>
      <div class="ibg-text">
        <strong class="ibg-title">{row.title} <small>{t('itemBag.consumable')}</small></strong>
        <p class="ibg-desc">{row.description}</p>
        <p class="ibg-games" data-testid={'helper-games-' + row.id}>{t('itemBag.usedIn', { games: row.games })}</p>
      </div>
    </article>
  {/each}
</div>

<style>
  .ibg {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 4px 2px 8px;
  }
  .ibg-row {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 10px;
    border-radius: 12px;
    border: 2px solid var(--border);
    background: var(--surface);
    color: var(--text);
  }
  .ibg-zero .ibg-icon img { opacity: 0.55; }
  .ibg-icon {
    position: relative;
    flex: none;
    width: 64px;
    height: 64px;
    display: grid;
    place-items: center;
    border-radius: 10px;
    background: var(--surface-2);
  }
  .ibg-icon img {
    width: 52px;
    height: 52px;
    object-fit: contain;
  }
  .ibg-count {
    position: absolute;
    top: -6px;
    right: -8px;
    min-width: 22px;
    padding: 0 5px;
    border-radius: var(--radius-pill, 999px);
    background: var(--coin, var(--accent));
    color: var(--coin-ink, var(--accent-ink));
    border: 2px solid var(--border);
    font-weight: 800;
    font-size: calc(var(--fs-sm, 15px) * 0.8);
    line-height: 1.35;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .ibg-text {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .ibg-title {
    font-size: calc(var(--fs, 1rem) + 1px);
  }
  .ibg-title small {
    font-weight: 600;
    font-size: var(--fs-sm, 0.85rem);
    opacity: 0.75;
    margin-left: 4px;
  }
  .ibg-desc,
  .ibg-games {
    margin: 0;
    font-size: var(--fs, 1rem);
    line-height: 1.45;
  }
  .ibg-games {
    font-weight: 700;
  }
  .ibg-empty {
    margin: 16px 8px;
    text-align: center;
  }
</style>
