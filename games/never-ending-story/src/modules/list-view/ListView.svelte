<script lang="ts" generics="T">
  import type { Snippet } from 'svelte';
  import { t } from '../../lib/i18n';
  import { LIST_VIEWS, loadView, saveView, type ListGroup, type ListViewMode } from './listView';

  let {
    groups,
    key,
    item,
    id,
    views = LIST_VIEWS,
    initial = 'grid',
    testid = 'list-view',
  }: {
    /** Titled groups; pass one group with an empty title for a flat list. Empty groups are skipped. */
    groups: ListGroup<T>[];
    /** Stable key of an item (for keyed each). */
    key: (entry: T) => string;
    /** Renders one entry; gets the current view so a row can differ from a tile. */
    item: Snippet<[T, ListViewMode]>;
    /** List id: the chosen view is remembered per id on this device. */
    id: string;
    /** View modes offered; one mode hides the switch. */
    views?: readonly ListViewMode[];
    initial?: ListViewMode;
    testid?: string;
  } = $props();

  /** The user's pick this session; before that, the remembered choice for this list id. */
  let picked = $state<ListViewMode | null>(null);
  const view = $derived(picked ?? loadView(id, initial, views));

  function pick(mode: ListViewMode): void {
    picked = mode;
    saveView(id, mode);
  }

  const shown = $derived(groups.filter((g) => g.items.length > 0));
</script>

<div class="lv" data-testid={testid} data-view={view}>
  {#if views.length > 1}
    <div class="lv-bar" role="group" aria-label={t('listview.label')}>
      {#each views as mode (mode)}
        <button
          type="button"
          class="lv-mode"
          class:on={view === mode}
          aria-pressed={view === mode}
          aria-label={t(`listview.view.${mode}`)}
          data-testid={`${testid}-mode-${mode}`}
          onclick={() => pick(mode)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {#if mode === 'grid'}
              <rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" />
              <rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" />
            {:else}
              <path d="M4 6h16M4 12h16M4 18h16" />
            {/if}
          </svg>
        </button>
      {/each}
    </div>
  {/if}
  {#each shown as group (group.id)}
    <section class="lv-group" data-testid={`${testid}-group-${group.id}`}>
      {#if group.title}
        <h3 class="lv-head">
          <span>{group.title}</span>
          <span class="lv-count">{group.total === undefined ? group.items.length : `${group.items.length}/${group.total}`}</span>
        </h3>
      {/if}
      <div class={view === 'list' ? 'lv-list' : 'lv-grid'}>
        {#each group.items as entry (key(entry))}
          {@render item(entry, view)}
        {/each}
      </div>
    </section>
  {/each}
</div>

<style>
  .lv-bar {
    display: flex;
    justify-content: flex-end;
    gap: 4px;
    margin: 0 2px 8px;
  }
  .lv-mode {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    border: 2px solid var(--border);
    background: var(--surface);
    color: var(--text);
    display: grid;
    place-items: center;
  }
  .lv-mode.on {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .lv-mode svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .lv-group + .lv-group {
    margin-top: 12px;
  }
  .lv-head {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    margin: 0 2px 6px;
    font-size: var(--fs, 1rem);
    font-weight: 800;
  }
  .lv-count {
    color: var(--text-muted, var(--text));
    font-variant-numeric: tabular-nums;
  }
  .lv-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(56px, 1fr));
    gap: 6px;
  }
  .lv-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
</style>
