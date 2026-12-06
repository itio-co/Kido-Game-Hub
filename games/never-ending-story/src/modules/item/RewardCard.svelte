<script lang="ts">
  import { getLocale } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { itemCopy, itemIconFile, kindCopy, kindForItem } from './catalog';
  import { rewardsFor, type MinigameRewardEvent } from './rewards';

  /** Shows items the item module awarded (or already owns) for this result. */
  let { event }: { event: MinigameRewardEvent } = $props();
  const grants = $derived(rewardsFor(event));
  const locale = $derived(getLocale());
</script>

{#each grants as g (g.slug)}
  {#if g.item}
    {@const copy = itemCopy(g.item, locale)}
    {@const kind = kindForItem(g.item)}
    {@const icon = itemIconFile(g.item)}
    <div class="item-reward" data-testid="item-reward" data-slug={g.slug} data-granted={g.granted ? '1' : '0'}>
      {#if kind}<small>{kindCopy(kind, locale).title}</small>{/if}
      {#if icon}<img class="item-reward-icon" src={imageUrl(icon)} alt="" />{/if}
      <b>{copy.title}</b>
    </div>
  {/if}
{/each}

<style>
  .item-reward { display: grid; justify-items: center; gap: 2px; padding: 8px; border-radius: 12px; border: 2px dashed var(--accent); background: var(--surface); }
  .item-reward small { color: var(--text-muted); font-weight: 700; }
  .item-reward-icon { width: 48px; height: 48px; object-fit: contain; }
  .item-reward b { text-align: center; }
</style>
