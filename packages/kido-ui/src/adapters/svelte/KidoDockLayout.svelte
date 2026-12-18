<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    getZonePanels,
    movePanelToZone,
    resizeZone,
    setActivePanel,
    toggleZoneCollapsed,
    type KidoDockLayoutState,
    type KidoDockPanel,
    type KidoDockZone,
    type KidoResizableDockZone,
  } from "../../core/index.js";

  interface Props {
    layout: KidoDockLayoutState;
    onLayoutChange: (next: KidoDockLayoutState) => void;
    renderPanel: Snippet<[KidoDockPanel]>;
    onResetLayout?: () => void;
    class?: string;
  }

  let { layout, onLayoutChange, renderPanel, onResetLayout, class: className = "" }: Props = $props();

  let mobileActivePanelId = $state<string | null>(null);
  let dragging = $state<KidoResizableDockZone | null>(null);
  let dragStartPos = 0;
  let dragStartSize = 0;

  const leftPanels = $derived(getZonePanels(layout, "left"));
  const mainPanels = $derived(getZonePanels(layout, "main"));
  const rightPanels = $derived(getZonePanels(layout, "right"));
  const bottomPanels = $derived(getZonePanels(layout, "bottom"));

  const activeLeft = $derived(leftPanels.find((p) => p.id === layout.activePanelByZone.left) ?? leftPanels[0] ?? null);
  const activeMain = $derived(mainPanels.find((p) => p.id === layout.activePanelByZone.main) ?? mainPanels[0] ?? null);
  const activeRight = $derived(rightPanels.find((p) => p.id === layout.activePanelByZone.right) ?? rightPanels[0] ?? null);
  const activeBottom = $derived(bottomPanels.find((p) => p.id === layout.activePanelByZone.bottom) ?? bottomPanels[0] ?? null);

  const mobileActivePanel = $derived(
    layout.panels.find((p) => p.id === mobileActivePanelId) ?? layout.panels[0] ?? null
  );

  const ZONE_BUTTONS: Array<{ zone: KidoDockZone; short: string; label: string }> = [
    { zone: "left", short: "←", label: "Move to Left zone" },
    { zone: "main", short: "◻", label: "Move to Main zone" },
    { zone: "right", short: "→", label: "Move to Right zone" },
    { zone: "bottom", short: "↓", label: "Move to Bottom zone" },
  ];

  function handleMove(panelId: string, targetZone: KidoDockZone) {
    onLayoutChange(movePanelToZone(layout, panelId, targetZone));
  }

  function handleSelectTab(zone: KidoDockZone, panelId: string) {
    onLayoutChange(setActivePanel(layout, zone, panelId));
  }

  function handleToggleCollapse(zone: KidoResizableDockZone) {
    onLayoutChange(toggleZoneCollapsed(layout, zone));
  }

  function startResize(zone: KidoResizableDockZone, e: PointerEvent) {
    e.preventDefault();
    dragging = zone;
    dragStartPos = zone === "bottom" ? e.clientY : e.clientX;
    dragStartSize =
      zone === "left"
        ? layout.sizes.leftPx
        : zone === "right"
          ? layout.sizes.rightPx
          : layout.sizes.bottomPx;

    const onMove = (ev: PointerEvent) => {
      const delta = (zone === "bottom" ? ev.clientY : ev.clientX) - dragStartPos;
      const nextPx = zone === "left" ? dragStartSize + delta : dragStartSize - delta;
      onLayoutChange(resizeZone(layout, zone, nextPx));
    };
    const onUp = () => {
      dragging = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }
</script>

{#snippet zoneHeader(zone: KidoDockZone, panels: KidoDockPanel[], active: KidoDockPanel | null)}
  <header class="kido-dock-header" data-dock-zone-header={zone}>
    <div class="kido-dock-tabs" role="tablist" aria-label={`${zone} zone panels`}>
      {#each panels as p (p.id)}
        <button
          type="button"
          role="tab"
          aria-selected={active?.id === p.id}
          class="kido-dock-tab"
          class:active={active?.id === p.id}
          data-dock-tab={p.id}
          onclick={() => handleSelectTab(zone, p.id)}
        >
          {#if p.icon}<span class="kido-dock-tab-icon">{p.icon}</span>{/if}
          <span>{p.title}</span>
        </button>
      {/each}
    </div>
    <div class="kido-dock-actions">
      {#if active}
        <div class="kido-dock-move-group" role="group" aria-label={`Move ${active.title} panel`}>
          {#each ZONE_BUTTONS as btn (btn.zone)}
            {#if btn.zone !== zone}
              <button
                type="button"
                class="kido-dock-icon-btn"
                title={`${btn.label} (${active.title})`}
                data-dock-move={`${active.id}:${btn.zone}`}
                onclick={() => handleMove(active.id, btn.zone)}
              >
                {btn.short}
              </button>
            {/if}
          {/each}
        </div>
      {/if}
      {#if zone === "left" || zone === "right" || zone === "bottom"}
        <button
          type="button"
          class="kido-dock-icon-btn"
          title={`Collapse ${zone} zone`}
          data-dock-collapse={zone}
          onclick={() => handleToggleCollapse(zone)}
        >
          {zone === "left" ? "⟨" : zone === "right" ? "⟩" : "⌄"}
        </button>
      {/if}
    </div>
  </header>
{/snippet}

<div class="kido-dock-workbench {className}" class:is-dragging={dragging !== null} data-kido-component="dock-layout">
  <!-- Desktop / Tablet 4-Zone Workbench -->
  <div class="kido-dock-desktop">
    <div class="kido-dock-top-row">
      <!-- LEFT ZONE -->
      {#if leftPanels.length > 0}
        {#if layout.collapsed.left}
          <aside class="kido-dock-rail kido-dock-rail-left" data-dock-zone="left" data-collapsed="true">
            <button
              type="button"
              class="kido-dock-rail-btn"
              title="Expand left zone"
              data-dock-expand="left"
              onclick={() => handleToggleCollapse("left")}
            >
              ⟩ {leftPanels.map((p) => p.title).join(" · ")}
            </button>
          </aside>
        {:else}
          <aside
            class="kido-dock-zone kido-dock-left"
            data-dock-zone="left"
            style={`width: ${layout.sizes.leftPx}px;`}
          >
            {@render zoneHeader("left", leftPanels, activeLeft)}
            <div class="kido-dock-body">
              {#if activeLeft}
                {@render renderPanel(activeLeft)}
              {/if}
            </div>
          </aside>
          <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
          <div
            class="kido-dock-splitter kido-dock-splitter-v"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize left panel"
            onpointerdown={(e) => startResize("left", e)}
          ></div>
        {/if}
      {/if}

      <!-- MAIN ZONE -->
      <section class="kido-dock-zone kido-dock-main" data-dock-zone="main">
        {#if mainPanels.length > 0}
          {@render zoneHeader("main", mainPanels, activeMain)}
          <div class="kido-dock-body">
            {#if activeMain}
              {@render renderPanel(activeMain)}
            {/if}
          </div>
        {:else}
          <div class="kido-dock-empty">
            <p>Main zone is empty. Move any panel here using <strong>◻</strong>.</p>
            {#if onResetLayout}
              <button type="button" class="kido-dock-reset-btn" onclick={onResetLayout}>Reset Layout</button>
            {/if}
          </div>
        {/if}
      </section>

      <!-- RIGHT ZONE -->
      {#if rightPanels.length > 0}
        {#if layout.collapsed.right}
          <aside class="kido-dock-rail kido-dock-rail-right" data-dock-zone="right" data-collapsed="true">
            <button
              type="button"
              class="kido-dock-rail-btn"
              title="Expand right zone"
              data-dock-expand="right"
              onclick={() => handleToggleCollapse("right")}
            >
              ⟨ {rightPanels.map((p) => p.title).join(" · ")}
            </button>
          </aside>
        {:else}
          <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
          <div
            class="kido-dock-splitter kido-dock-splitter-v"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize right panel"
            onpointerdown={(e) => startResize("right", e)}
          ></div>
          <aside
            class="kido-dock-zone kido-dock-right"
            data-dock-zone="right"
            style={`width: ${layout.sizes.rightPx}px;`}
          >
            {@render zoneHeader("right", rightPanels, activeRight)}
            <div class="kido-dock-body">
              {#if activeRight}
                {@render renderPanel(activeRight)}
              {/if}
            </div>
          </aside>
        {/if}
      {/if}
    </div>

    <!-- BOTTOM ZONE -->
    {#if bottomPanels.length > 0}
      {#if layout.collapsed.bottom}
        <footer class="kido-dock-rail-bottom" data-dock-zone="bottom" data-collapsed="true">
          <button
            type="button"
            class="kido-dock-rail-bottom-btn"
            title="Expand bottom zone"
            data-dock-expand="bottom"
            onclick={() => handleToggleCollapse("bottom")}
          >
            ⌃ {bottomPanels.map((p) => p.title).join(" · ")}
          </button>
        </footer>
      {:else}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div
          class="kido-dock-splitter kido-dock-splitter-h"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize bottom panel"
          onpointerdown={(e) => startResize("bottom", e)}
        ></div>
        <section
          class="kido-dock-zone kido-dock-bottom"
          data-dock-zone="bottom"
          style={`height: ${layout.sizes.bottomPx}px;`}
        >
          {@render zoneHeader("bottom", bottomPanels, activeBottom)}
          <div class="kido-dock-body">
            {#if activeBottom}
              {@render renderPanel(activeBottom)}
            {/if}
          </div>
        </section>
      {/if}
    {/if}
  </div>

  <!-- Mobile (< 900px) Tabbed Fallback -->
  <div class="kido-dock-mobile">
    <nav class="kido-dock-mobile-tabs" aria-label="Editor panels">
      {#each layout.panels as p (p.id)}
        <button
          type="button"
          class="kido-dock-tab"
          class:active={mobileActivePanel?.id === p.id}
          onclick={() => (mobileActivePanelId = p.id)}
        >
          {#if p.icon}<span class="kido-dock-tab-icon">{p.icon}</span>{/if}
          <span>{p.title}</span>
        </button>
      {/each}
    </nav>
    <div class="kido-dock-body kido-dock-mobile-body">
      {#if mobileActivePanel}
        {@render renderPanel(mobileActivePanel)}
      {/if}
    </div>
  </div>
</div>

<style>
  .kido-dock-workbench {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    background: var(--kido-bg-canvas, #f8fafc);
    color: var(--kido-text-primary, #0f172a);
    font-family: var(--kido-font-body, system-ui, sans-serif);
  }

  .kido-dock-workbench.is-dragging {
    user-select: none;
    cursor: col-resize;
  }

  .kido-dock-desktop {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .kido-dock-top-row {
    display: flex;
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }

  .kido-dock-zone {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--kido-bg-surface, #ffffff);
    overflow: hidden;
  }

  .kido-dock-left,
  .kido-dock-right {
    flex-shrink: 0;
  }

  .kido-dock-main {
    flex: 1;
    background: var(--kido-bg-canvas, #f8fafc);
  }

  .kido-dock-bottom {
    flex-shrink: 0;
  }

  .kido-dock-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 0 8px;
    min-height: 34px;
    background: var(--kido-bg-surface-subtle, #f1f5f9);
    border-bottom: 1px solid var(--kido-border-default, #cbd5e1);
    flex-shrink: 0;
  }

  .kido-dock-tabs {
    display: flex;
    align-items: center;
    gap: 2px;
    overflow-x: auto;
    min-width: 0;
  }

  .kido-dock-tab {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--kido-text-secondary, #475569);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .kido-dock-tab:hover {
    color: var(--kido-text-primary, #0f172a);
  }

  .kido-dock-tab.active {
    color: var(--kido-text-primary, #0f172a);
    border-bottom-color: var(--kido-bg-accent, #2563eb);
    background: var(--kido-bg-surface, #ffffff);
  }

  .kido-dock-tab-icon {
    font-size: 12px;
    opacity: 0.85;
  }

  .kido-dock-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .kido-dock-move-group {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border-radius: var(--kido-radius-sm, 5px);
    background: var(--kido-bg-surface, #ffffff);
    border: 1px solid var(--kido-border-default, #cbd5e1);
  }

  .kido-dock-icon-btn {
    border: none;
    background: transparent;
    color: var(--kido-text-secondary, #475569);
    font-size: 11px;
    font-weight: 700;
    line-height: 1;
    padding: 3px 5px;
    border-radius: 3px;
    cursor: pointer;
  }

  .kido-dock-icon-btn:hover {
    background: var(--kido-bg-accent, #2563eb);
    color: var(--kido-text-on-accent, #ffffff);
  }

  .kido-dock-body {
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: auto;
    position: relative;
  }

  .kido-dock-splitter {
    background: var(--kido-border-default, #cbd5e1);
    flex-shrink: 0;
    transition: background 0.12s;
  }

  .kido-dock-splitter:hover {
    background: var(--kido-bg-accent, #2563eb);
  }

  .kido-dock-splitter-v {
    width: 4px;
    cursor: col-resize;
  }

  .kido-dock-splitter-h {
    height: 4px;
    cursor: row-resize;
  }

  .kido-dock-rail {
    width: 28px;
    flex-shrink: 0;
    background: var(--kido-bg-surface-subtle, #f1f5f9);
    border-right: 1px solid var(--kido-border-default, #cbd5e1);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .kido-dock-rail-right {
    border-right: none;
    border-left: 1px solid var(--kido-border-default, #cbd5e1);
  }

  .kido-dock-rail-btn {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    border: none;
    background: transparent;
    color: var(--kido-text-secondary, #475569);
    font-size: 11px;
    font-weight: 700;
    padding: 8px 4px;
    cursor: pointer;
    white-space: nowrap;
  }

  .kido-dock-rail-bottom {
    height: 28px;
    flex-shrink: 0;
    background: var(--kido-bg-surface-subtle, #f1f5f9);
    border-top: 1px solid var(--kido-border-default, #cbd5e1);
    display: flex;
    align-items: center;
    padding: 0 10px;
  }

  .kido-dock-rail-bottom-btn {
    border: none;
    background: transparent;
    color: var(--kido-text-secondary, #475569);
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
  }

  .kido-dock-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    height: 100%;
    padding: 24px;
    color: var(--kido-text-muted, #64748b);
    font-size: 13px;
    text-align: center;
  }

  .kido-dock-reset-btn {
    padding: 6px 12px;
    border-radius: var(--kido-radius-sm, 6px);
    border: 1px solid var(--kido-border-strong, #94a3b8);
    background: var(--kido-bg-surface, #ffffff);
    color: var(--kido-text-primary, #0f172a);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .kido-dock-mobile {
    display: none;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }

  .kido-dock-mobile-tabs {
    display: flex;
    overflow-x: auto;
    gap: 4px;
    padding: 6px 8px;
    background: var(--kido-bg-surface-subtle, #f1f5f9);
    border-bottom: 1px solid var(--kido-border-default, #cbd5e1);
  }

  @media (max-width: 900px) {
    .kido-dock-desktop {
      display: none;
    }
    .kido-dock-mobile {
      display: flex;
    }
  }
</style>
