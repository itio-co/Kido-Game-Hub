<script lang="ts">
  import {
    KIDO_DRAG_MIME,
    serializeDragPayload,
    type KidoPaletteGroup,
  } from "./bundle.js";

  interface Props {
    groups: KidoPaletteGroup[];
    selectedNodeId: string;
    onAdd: (componentType: string) => void;
    onDragStartComponent?: (componentType: string) => void;
    onDragEndComponent?: () => void;
  }

  let {
    groups,
    selectedNodeId,
    onAdd,
    onDragStartComponent,
    onDragEndComponent,
  }: Props = $props();

  let query = $state("");

  const filteredGroups = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((group) => ({
        ...group,
        components: group.components.filter(
          (c) =>
            c.displayName.toLowerCase().includes(q) ||
            c.type.toLowerCase().includes(q) ||
            group.label.toLowerCase().includes(q)
        ),
      }))
      .filter((group) => group.components.length > 0);
  });

  function handleDragStart(e: DragEvent, componentType: string) {
    const serialized = serializeDragPayload({ kind: "palette", componentType });
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "copy";
      e.dataTransfer.setData(KIDO_DRAG_MIME, serialized);
      e.dataTransfer.setData("text/plain", serialized);
    }
    onDragStartComponent?.(componentType);
  }

  function handleDragEnd() {
    onDragEndComponent?.();
  }
</script>

<div class="palette-pane" data-editor-panel="palette">
  <div class="palette-header">
    <input
      type="search"
      class="palette-search"
      bind:value={query}
      placeholder="Filter components..."
      aria-label="Filter palette components"
      data-testid="palette-search"
    />
    <div class="palette-hint">
      Drag onto Canvas or click <strong>+</strong> to add into <code>{selectedNodeId}</code>
    </div>
  </div>

  <div class="palette-scroll" role="list" aria-label="Component palette">
    {#if filteredGroups.length === 0}
      <div class="palette-empty">No components match "{query}"</div>
    {:else}
      {#each filteredGroups as group (group.category)}
        <section class="palette-group" data-palette-category={group.category}>
          <header class="palette-group-title">{group.label}</header>
          <div class="palette-grid">
            {#each group.components as comp (comp.type)}
              <div
                class="palette-item"
                role="listitem"
                draggable="true"
                data-palette-component={comp.type}
                ondragstart={(e) => handleDragStart(e, comp.type)}
                ondragend={handleDragEnd}
              >
                <div class="palette-item-info">
                  <span class="palette-item-name">{comp.displayName}</span>
                  <span class="palette-item-meta">
                    <code>{comp.type}</code>
                    {#if comp.supportsChildren}
                      <span class="palette-container-tag">container</span>
                    {/if}
                  </span>
                </div>
                <button
                  type="button"
                  class="palette-add-btn"
                  title={`Add ${comp.displayName} component`}
                  aria-label={`Add ${comp.displayName} component`}
                  data-palette-add={comp.type}
                  onclick={() => onAdd(comp.type)}
                >
                  +
                </button>
              </div>
            {/each}
          </div>
        </section>
      {/each}
    {/if}
  </div>
</div>

<style>
  .palette-pane {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--kido-bg-surface, #ffffff);
    color: var(--kido-text-primary, #0f172a);
  }

  .palette-header {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-bottom: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface-subtle, #f8fafc);
  }

  .palette-search {
    width: 100%;
    box-sizing: border-box;
    padding: 5px 8px;
    font-size: 12px;
    border-radius: var(--kido-radius-sm, 5px);
    border: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface, #ffffff);
    color: var(--kido-text-primary, #0f172a);
  }

  .palette-hint {
    font-size: 11px;
    color: var(--kido-text-muted, #64748b);
    line-height: 1.35;
  }

  .palette-hint code {
    font-family: var(--kido-font-mono, monospace);
    font-size: 10px;
    padding: 1px 4px;
    border-radius: 3px;
    background: var(--kido-bg-surface, #ffffff);
    border: 1px solid var(--kido-border-default, #cbd5e1);
  }

  .palette-scroll {
    flex: 1;
    overflow: auto;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .palette-empty {
    padding: 16px 8px;
    text-align: center;
    font-size: 12px;
    color: var(--kido-text-muted, #64748b);
  }

  .palette-group {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .palette-group-title {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--kido-text-muted, #64748b);
    padding: 0 2px;
  }

  .palette-grid {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .palette-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 6px 8px;
    border-radius: var(--kido-radius-sm, 6px);
    border: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface, #ffffff);
    cursor: grab;
    transition: border-color 120ms ease, background-color 120ms ease;
  }

  .palette-item:hover {
    border-color: var(--kido-bg-accent, #2563eb);
    background: color-mix(in srgb, var(--kido-bg-accent, #2563eb) 6%, var(--kido-bg-surface, #ffffff));
  }

  .palette-item:active {
    cursor: grabbing;
  }

  .palette-item-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 2px;
  }

  .palette-item-name {
    font-size: 12px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .palette-item-meta {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 10px;
    color: var(--kido-text-muted, #64748b);
  }

  .palette-item-meta code {
    font-family: var(--kido-font-mono, monospace);
    font-size: 10px;
  }

  .palette-container-tag {
    font-size: 9px;
    font-weight: 700;
    padding: 0 4px;
    border-radius: 3px;
    background: var(--kido-bg-surface-subtle, #e2e8f0);
    color: var(--kido-text-secondary, #475569);
  }

  .palette-add-btn {
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--kido-radius-sm, 5px);
    border: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface-subtle, #f8fafc);
    color: var(--kido-text-primary, #0f172a);
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
  }

  .palette-add-btn:hover {
    background: var(--kido-bg-accent, #2563eb);
    border-color: var(--kido-bg-accent, #2563eb);
    color: var(--kido-text-on-accent, #ffffff);
  }
</style>
