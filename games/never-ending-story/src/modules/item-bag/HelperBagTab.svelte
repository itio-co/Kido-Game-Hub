<script lang="ts">
  /**
   * ตัวช่วย tab content. item-bag 0.1.1: each registered helper is a slot of the shared grid list control
   * (item-box GridList), the same control and slot size as the ของเรื่องราว tab, with a ×N badge and dashed
   * empty placeholders. Tapping a helper opens the item detail view inside the box (description,
   * «ใช้แล้วหมดไป», «ใช้ได้ใน: …»); Android back closes that detail first.
   */
  import { getLocale, t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { GridList, openBagDetail, type GridListItem } from '../item-box';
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

  const cells = $derived(rows.map((row): GridListItem => ({
    id: row.id,
    label: row.title,
    icon: row.iconUrl,
    count: row.count,
    locked: row.count === 0,
    testid: 'helper-slot-' + row.id,
    countTestid: 'helper-count-' + row.id,
    ariaLabel: `${row.title} ${t('itemBag.count', { n: row.count })}`,
  })));

  function select(id: string): void {
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    openBagDetail({
      title: `${row.title} ×${row.count}`,
      description: row.description,
      imageUrl: row.iconUrl,
      lines: [t('itemBag.consumable'), t('itemBag.usedIn', { games: row.games })],
      testid: 'helper-' + row.id,
    });
  }
</script>

<div class="ibg" data-testid="helper-bag-tab">
  {#if rows.length === 0}
    <p class="ibg-empty">{t('itemBag.empty')}</p>
  {/if}
  <GridList items={cells} onSelect={select} testid="helper-bag-grid" />
</div>

<style>
  .ibg-empty {
    margin: 16px 8px;
    text-align: center;
  }
  /* Helpers at 0 stay readable but look spent. */
  .ibg :global(.gl-slot.locked .gl-art) {
    opacity: 0.55;
  }
</style>
