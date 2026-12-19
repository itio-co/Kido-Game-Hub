<script lang="ts">
  import {
    clampSplitRatio,
    createMasterDetailState,
    filterMasterItems,
    resolveSelectedMasterItem,
    selectMasterItem,
    setMasterFilter,
    type KidoAdapterRenderContext,
    type KidoMasterDetailItem,
    type KidoMasterDetailState,
    type KidoResolvedNode,
  } from "../../core/index.js";
  import KidoNode from "./KidoNode.svelte";

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
  }

  let { node, context }: Props = $props();

  const items = $derived<KidoMasterDetailItem[]>(
    Array.isArray(node.value) ? (node.value as KidoMasterDetailItem[]) : []
  );
  const itemKey = $derived(typeof node.props.itemKey === "string" ? node.props.itemKey : "id");
  const titleKey = $derived(typeof node.props.titleKey === "string" ? node.props.titleKey : "name");
  const subtitleKey = $derived(
    typeof node.props.subtitleKey === "string" ? node.props.subtitleKey : "subtitle"
  );
  const badgeKey = $derived(typeof node.props.badgeKey === "string" ? node.props.badgeKey : "");
  const searchable = $derived(node.props.searchable !== false);
  const splitRatio = $derived(
    clampSplitRatio(typeof node.props.splitRatio === "number" ? node.props.splitRatio : 0.35)
  );
  const selectedBind = $derived(
    typeof node.props.selectedBind === "string" ? node.props.selectedBind : undefined
  );
  const selectedItemBind = $derived(
    typeof node.props.selectedItemBind === "string" ? node.props.selectedItemBind : undefined
  );
  const masterTitle = $derived(
    typeof node.props.masterTitle === "string" ? node.props.masterTitle : "Items"
  );
  const emptyText = $derived(
    typeof node.props.emptyText === "string" ? node.props.emptyText : "No items found"
  );

  let mdState = $state<KidoMasterDetailState>(createMasterDetailState());

  const filteredItems = $derived(filterMasterItems(items, mdState.filter));
  const resolved = $derived(resolveSelectedMasterItem(filteredItems, mdState.selectedKey, itemKey));

  function slotClass(name: string): string {
    return node.slots[name]?.className ?? "";
  }

  function handleSelect(item: KidoMasterDetailItem, key: string) {
    mdState = selectMasterItem(mdState, key);
    if (selectedBind) {
      context.setValue(selectedBind, key);
    }
    if (selectedItemBind) {
      context.setValue(selectedItemBind, { ...item });
    }
    const action = typeof node.props.action === "string" ? node.props.action : "masterSelect";
    context.dispatch({
      type: action,
      nodeId: node.id,
      component: node.component,
      payload: { key, item },
    });
  }

  function handleFilterInput(e: Event) {
    mdState = setMasterFilter(mdState, (e.currentTarget as HTMLInputElement).value);
  }
</script>

<div
  class={slotClass("root")}
  data-kido-id={node.id}
  data-kido-component="master-detail"
  style={`--kido-md-master: ${Math.round(splitRatio * 100)}%;`}
>
  <aside class={slotClass("master")}>
    <div class={slotClass("masterHeader")}>
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;">
        <span style="font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--kido-text-secondary);">
          {masterTitle}
        </span>
        <span style="font-size: 0.72rem; color: var(--kido-text-muted);">
          {filteredItems.length}
        </span>
      </div>
      {#if searchable}
        <input
          type="search"
          class={slotClass("search")}
          placeholder="Filter list..."
          value={mdState.filter}
          oninput={handleFilterInput}
          aria-label="Filter master list"
        />
      {/if}
    </div>

    <div class={slotClass("list")} role="listbox" aria-label={masterTitle}>
      {#if filteredItems.length === 0}
        <div class={slotClass("empty")}>{emptyText}</div>
      {:else}
        {#each filteredItems as item, idx (String(item[itemKey] ?? idx))}
          {@const key = String(item[itemKey] ?? idx)}
          {@const isSelected = resolved.key === key}
          <button
            type="button"
            role="option"
            aria-selected={isSelected}
            class={isSelected ? slotClass("itemSelected") : slotClass("item")}
            onclick={() => handleSelect(item, key)}
          >
            <div style="min-width: 0; display: flex; flex-direction: column; gap: 0.1rem;">
              <span style="font-size: 0.85rem; color: var(--kido-text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                {String(item[titleKey] ?? key)}
              </span>
              {#if item[subtitleKey] !== undefined && item[subtitleKey] !== null && String(item[subtitleKey]) !== ""}
                <span style="font-size: 0.72rem; color: var(--kido-text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                  {String(item[subtitleKey])}
                </span>
              {/if}
            </div>
            {#if badgeKey && item[badgeKey] !== undefined && item[badgeKey] !== null}
              <span style="font-size: 0.68rem; font-weight: 600; padding: 0.12rem 0.45rem; border-radius: 999px; background: var(--kido-bg-surface); border: 1px solid var(--kido-border-default); color: var(--kido-text-secondary); white-space: nowrap;">
                {String(item[badgeKey])}
              </span>
            {/if}
          </button>
        {/each}
      {/if}
    </div>
  </aside>

  <section class={slotClass("detail")}>
    {#if resolved.item}
      <header class={slotClass("detailHeader")}>
        <div>
          <h3 style="margin: 0; font-size: 1rem; font-weight: 700; color: var(--kido-text-primary);">
            {String(resolved.item[titleKey] ?? resolved.key ?? "")}
          </h3>
          {#if resolved.item[subtitleKey]}
            <p style="margin: 0.15rem 0 0; font-size: 0.78rem; color: var(--kido-text-muted);">
              {String(resolved.item[subtitleKey])}
            </p>
          {/if}
        </div>
        {#if badgeKey && resolved.item[badgeKey]}
          <span style="font-size: 0.72rem; font-weight: 600; padding: 0.2rem 0.55rem; border-radius: 999px; background: var(--kido-bg-info); color: var(--kido-text-info);">
            {String(resolved.item[badgeKey])}
          </span>
        {/if}
      </header>

      {#if node.children.length > 0}
        {#each node.children as child (child.id)}
          <KidoNode node={child} {context} />
        {/each}
      {:else}
        <dl style="display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 0.75rem; margin: 0;">
          {#each Object.entries(resolved.item) as [k, v] (k)}
            <div style="padding: 0.5rem 0.65rem; border-radius: var(--kido-radius-sm); background: var(--kido-bg-surface-subtle); border: 1px solid var(--kido-border-default);">
              <dt style="font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--kido-text-muted);">{k}</dt>
              <dd style="margin: 0.2rem 0 0; font-size: 0.85rem; font-weight: 500; color: var(--kido-text-primary);">{String(v ?? "—")}</dd>
            </div>
          {/each}
        </dl>
      {/if}
    {:else}
      <div class={slotClass("empty")}>{emptyText}</div>
    {/if}
  </section>
</div>
