<script lang="ts">
  import { t } from '../../lib/i18n';
  import { dockRuntime } from './runtime.svelte';
  import { panelsForPreset } from './presets';
  import type { DockPanelId, DockPrefs, DockSide } from './types';
  import type { Snippet } from 'svelte';

  let {
    enabled = false,
    prefs,
    mapLocked = false,
    stage,
    panel,
  }: {
    enabled?: boolean;
    prefs: DockPrefs;
    mapLocked?: boolean;
    stage: Snippet;
    panel: Snippet<[DockPanelId]>;
  } = $props();

  const labels: Record<DockPanelId, string> = {
    get map() { return t('dock.panel.map'); },
    get helper() { return t('dock.panel.helper'); },
    get notebook() { return t('dock.panel.notebook'); },
    get bag() { return t('dock.panel.bag'); },
  };

  const layout = $derived(panelsForPreset(prefs.preset, prefs.panels));

  function tabsFor(side: DockSide): DockPanelId[] {
    return (Object.entries(layout) as Array<[DockPanelId, (typeof layout)[DockPanelId]]>)
      .filter(([, placement]) => placement.side === side && placement.pinned)
      .sort((a, b) => a[1].order - b[1].order)
      .map(([id]) => id);
  }

  const leftTabs = $derived(tabsFor('left'));
  const rightTabs = $derived(tabsFor('right'));

  $effect(() => {
    dockRuntime.wide = enabled;
    if (enabled) {
      if (!leftTabs.includes(dockRuntime.leftTab) && leftTabs[0]) dockRuntime.leftTab = leftTabs[0];
      if (!rightTabs.includes(dockRuntime.rightTab) && rightTabs[0]) dockRuntime.rightTab = rightTabs[0];
    }
  });

  function tabLabel(id: DockPanelId): string {
    return labels[id];
  }
</script>

{#if !enabled}
  {@render stage()}
{:else}
  <div class="dock-shell" data-testid="dock-shell">
    <aside class="dock-side left" data-testid="dock-left">
      <div class="dock-tabs" role="tablist">
        {#each leftTabs as id (id)}
          <button
            type="button"
            role="tab"
            class="dock-tab"
            class:on={dockRuntime.leftTab === id}
            class:locked={id === 'map' && mapLocked}
            aria-selected={dockRuntime.leftTab === id}
            data-testid={`dock-tab-${id}`}
            onclick={() => (dockRuntime.leftTab = id)}
          >{tabLabel(id)}</button>
        {/each}
      </div>
      <div class="dock-body" data-testid={`dock-body-${dockRuntime.leftTab}`}>
        {@render panel(dockRuntime.leftTab)}
      </div>
    </aside>
    <div class="dock-stage" data-testid="dock-stage">
      {@render stage()}
    </div>
    <aside class="dock-side right" data-testid="dock-right">
      <div class="dock-tabs" role="tablist">
        {#each rightTabs as id (id)}
          <button
            type="button"
            role="tab"
            class="dock-tab"
            class:on={dockRuntime.rightTab === id}
            aria-selected={dockRuntime.rightTab === id}
            data-testid={`dock-tab-${id}`}
            onclick={() => (dockRuntime.rightTab = id)}
          >{tabLabel(id)}</button>
        {/each}
      </div>
      <div class="dock-body" data-testid={`dock-body-${dockRuntime.rightTab}`}>
        {@render panel(dockRuntime.rightTab)}
      </div>
    </aside>
  </div>
{/if}

<style>
  .dock-shell {
    display: grid;
    grid-template-columns: var(--dock-w, 240px) minmax(0, 1fr) var(--dock-w, 240px);
    width: 100%;
    height: 100%;
    min-height: 0;
    gap: 0;
  }
  .dock-side {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--paper, var(--hud));
    color: var(--ink);
    border: var(--frame, 8px) solid var(--wood, var(--line, var(--cyan)));
    border-radius: var(--radius, 16px);
    overflow: hidden;
  }
  .dock-side.left { border-right-width: calc(var(--frame, 8px) * 0.6); }
  .dock-side.right { border-left-width: calc(var(--frame, 8px) * 0.6); }
  .dock-tabs {
    display: flex;
    flex-shrink: 0;
    gap: 0;
    background: var(--wood, var(--line));
  }
  .dock-tab {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--paper, #f3e6cf);
    font: inherit;
    font-size: 0.82em;
    font-weight: 800;
    line-height: 1.2;
    padding: 6px 4px;
    white-space: normal;
    overflow: visible;
    text-wrap: balance;
  }
  .dock-tab.on {
    background: var(--paper, var(--hud));
    color: var(--ink);
  }
  .dock-tab.locked { opacity: 0.75; }
  .dock-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    padding: 10px;
  }
  .dock-stage {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .dock-stage :global(.stage) {
    position: absolute;
    inset: 0;
    width: auto;
    height: auto;
  }
</style>
