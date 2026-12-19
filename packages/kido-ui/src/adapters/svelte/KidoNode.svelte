<script lang="ts">
  import type { KidoAdapterRenderContext, KidoResolvedNode } from "../../core/index.js";
  import KidoNode from "./KidoNode.svelte";
import KidoDeviceViewport from "./KidoDeviceViewport.svelte";
  import KidoDataTable from "./KidoDataTable.svelte";
  import KidoMasterDetail from "./KidoMasterDetail.svelte";
  import KidoStepper from "./KidoStepper.svelte";
  import KidoModal from "./KidoModal.svelte";
  import KidoDrawer from "./KidoDrawer.svelte";
  import KidoFileUpload from "./KidoFileUpload.svelte";

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
  }

  let { node, context }: Props = $props();

  function slotClass(name: string): string {
    return node.slots[name]?.className ?? "";
  }

  function formatCell(row: Record<string, unknown>, key: string): string {
    const v = row[key];
    if (v === null || v === undefined) return "—";
    if (typeof v === "boolean") return v ? "Yes" : "No";
    return String(v);
  }

  function handleTextInput(e: Event) {
    const target = e.currentTarget as HTMLInputElement;
    if (node.bindPath) {
      context.setValue(node.bindPath, target.value);
    }
    const action = typeof node.props.action === "string" ? node.props.action : undefined;
    if (action) {
      context.dispatch({ type: action, nodeId: node.id, component: node.component, payload: target.value });
    }
  }

  function handleSelectChange(e: Event) {
    const target = e.currentTarget as HTMLSelectElement;
    if (node.bindPath) {
      context.setValue(node.bindPath, target.value);
    }
    const action = typeof node.props.action === "string" ? node.props.action : undefined;
    if (action) {
      context.dispatch({ type: action, nodeId: node.id, component: node.component, payload: target.value });
    }
  }

  function handleToggle() {
    if (node.disabled) return;
    const next = !Boolean(node.value);
    if (node.bindPath) {
      context.setValue(node.bindPath, next);
    }
    const action = typeof node.props.action === "string" ? node.props.action : undefined;
    if (action) {
      context.dispatch({ type: action, nodeId: node.id, component: node.component, payload: next });
    }
  }

  function handleButtonClick() {
    if (node.disabled) return;
    const action = typeof node.props.action === "string" ? node.props.action : "click";
    context.dispatch({
      type: action,
      nodeId: node.id,
      component: node.component,
      payload: node.props.payload,
    });
  }

  function handleRowClick(row: Record<string, unknown>, index: number) {
    const selectedBind = typeof node.props.selectedBind === "string" ? node.props.selectedBind : undefined;
    const rowKey = typeof node.props.rowKey === "string" ? node.props.rowKey : "id";
    if (selectedBind) {
      context.setValue(selectedBind, row[rowKey] ?? index);
    }
    const action = typeof node.props.action === "string" ? node.props.action : "rowSelect";
    context.dispatch({
      type: action,
      nodeId: node.id,
      component: node.component,
      payload: { row, index },
    });
  }

  function handleTabClick(tabId: string) {
    if (node.bindPath) {
      context.setValue(node.bindPath, tabId);
    }
    context.dispatch({
      type: typeof node.props.action === "string" ? node.props.action : "tabChange",
      nodeId: node.id,
      component: node.component,
      payload: tabId,
    });
  }

  const colSpanStyle = $derived.by(() => {
    const parts = Object.entries(node.styleVars ?? {}).map(([k, v]) => `${k}: ${v}`);
    if (typeof node.props.colSpan === "number") {
      parts.push(`grid-column: span ${node.props.colSpan} / span ${node.props.colSpan}`);
    }
    return parts.length > 0 ? parts.join("; ") + ";" : undefined;
  });
</script>

{#if node.visible}
  {#if node.component === "page"}
    <section class={slotClass("root")} data-kido-id={node.id} style={colSpanStyle}>
      {#if node.props.title || node.props.subtitle || node.props.badge}
        <header class={slotClass("header")}>
          <div>
            {#if node.props.title}
              <h1 class={slotClass("title")}>{String(node.props.title)}</h1>
            {/if}
            {#if node.props.subtitle}
              <p class={slotClass("subtitle")}>{String(node.props.subtitle)}</p>
            {/if}
          </div>
          {#if node.props.badge}
            <span class="kido-page-badge" style="font-size: 0.75rem; font-weight: 600; padding: 0.25rem 0.65rem; border-radius: 999px; background: var(--kido-bg-surface-subtle); color: var(--kido-text-secondary); border: 1px solid var(--kido-border-default);">
              {String(node.props.badge)}
            </span>
          {/if}
        </header>
      {/if}
      <div class={slotClass("body")}>
        {#each node.children as child (child.id)}
          <KidoNode node={child} {context} />
        {/each}
      </div>
    </section>

  {:else if node.component === "panel"}
    <section class={slotClass("root")} data-kido-id={node.id} style={colSpanStyle}>
      {#if node.props.title || node.props.subtitle}
        <div class={slotClass("header")}>
          <div>
            {#if node.props.title}
              <h2 class={slotClass("title")}>{String(node.props.title)}</h2>
            {/if}
            {#if node.props.subtitle}
              <p class={slotClass("subtitle")}>{String(node.props.subtitle)}</p>
            {/if}
          </div>
        </div>
      {/if}
      <div class={slotClass("body")}>
        {#each node.children as child (child.id)}
          <KidoNode node={child} {context} />
        {/each}
      </div>
    </section>

  {:else if node.component === "stack"}
    <div class={slotClass("root")} data-kido-id={node.id} style={colSpanStyle}>
      {#each node.children as child (child.id)}
        <KidoNode node={child} {context} />
      {/each}
    </div>

  {:else if node.component === "grid"}
    <div class={slotClass("root")} data-kido-id={node.id} style={colSpanStyle}>
      {#each node.children as child (child.id)}
        <KidoNode node={child} {context} />
      {/each}
    </div>

  {:else if node.component === "heading"}
    {@const level = Number(node.props.level ?? 2)}
    {#if level === 1}
      <h1 class={slotClass("root")} data-kido-id={node.id}>{String(node.props.text ?? "")}</h1>
    {:else if level === 3}
      <h3 class={slotClass("root")} data-kido-id={node.id}>{String(node.props.text ?? "")}</h3>
    {:else}
      <h2 class={slotClass("root")} data-kido-id={node.id}>{String(node.props.text ?? "")}</h2>
    {/if}

  {:else if node.component === "text"}
    <p class={slotClass("root")} data-kido-id={node.id}>
      {node.bindPath && node.value !== undefined ? String(node.value) : String(node.props.text ?? "")}
    </p>

  {:else if node.component === "button"}
    <button
      type="button"
      class={slotClass("root")}
      data-kido-id={node.id}
      disabled={node.disabled}
      onclick={handleButtonClick}
    >
      {String(node.props.label ?? "Button")}
    </button>

  {:else if node.component === "text-input"}
    <div class={slotClass("root")} data-kido-id={node.id}>
      <input
        id={node.id}
        class={slotClass("input")}
        type={typeof node.props.inputType === "string" ? node.props.inputType : "text"}
        value={node.value !== undefined && node.value !== null ? String(node.value) : ""}
        placeholder={typeof node.props.placeholder === "string" ? node.props.placeholder : ""}
        disabled={node.disabled}
        readonly={Boolean(node.props.readonly)}
        oninput={handleTextInput}
      />
    </div>

  {:else if node.component === "select"}
    {@const options = Array.isArray(node.props.options)
      ? (node.props.options as Array<{ label: string; value: string }>)
      : []}
    <div class={slotClass("root")} data-kido-id={node.id}>
      <select
        id={node.id}
        class={slotClass("input")}
        value={node.value !== undefined && node.value !== null ? String(node.value) : ""}
        disabled={node.disabled}
        onchange={handleSelectChange}
      >
        {#each options as opt (opt.value)}
          <option value={opt.value}>{opt.label}</option>
        {/each}
      </select>
    </div>

  {:else if node.component === "toggle"}
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(node.value)}
      class={slotClass("root")}
      data-kido-id={node.id}
      disabled={node.disabled}
      onclick={handleToggle}
    >
      <span class={slotClass("track")}>
        <span class={slotClass("thumb")}></span>
      </span>
      {#if node.props.label}
        <span class={slotClass("label")}>{String(node.props.label)}</span>
      {/if}
    </button>

  {:else if node.component === "badge"}
    <span class={slotClass("root")} data-kido-id={node.id}>
      {node.bindPath && node.value !== undefined ? String(node.value) : String(node.props.label ?? "")}
    </span>

  {:else if node.component === "table"}
    {@const columns = Array.isArray(node.props.columns)
      ? (node.props.columns as Array<{ key: string; label: string }>)
      : []}
    {@const rows = Array.isArray(node.value)
      ? (node.value as Array<Record<string, unknown>>)
      : []}
    {@const rowKey = typeof node.props.rowKey === "string" ? node.props.rowKey : "id"}
    {@const selectedBind = typeof node.props.selectedBind === "string" ? node.props.selectedBind : undefined}
    {@const selectedId = selectedBind ? context.getSnapshot().state[selectedBind] : undefined}
    <div class={slotClass("root")} data-kido-id={node.id}>
      <table class={slotClass("table")}>
        <thead class={slotClass("thead")}>
          <tr>
            {#each columns as col (col.key)}
              <th class={slotClass("th")}>{col.label}</th>
            {/each}
          </tr>
        </thead>
        <tbody class={slotClass("tbody")}>
          {#if rows.length === 0}
            <tr>
              <td class={slotClass("empty")} colspan={Math.max(columns.length, 1)}>
                {String(node.props.emptyText ?? "No records")}
              </td>
            </tr>
          {:else}
            {#each rows as row, index (String(row[rowKey] ?? index))}
              {@const isSelected = selectedId !== undefined && row[rowKey] === selectedId}
              <tr
                class={isSelected ? slotClass("trSelected") : slotClass("tr")}
                onclick={() => handleRowClick(row, index)}
              >
                {#each columns as col (col.key)}
                  <td class={slotClass("td")}>{formatCell(row, col.key)}</td>
                {/each}
              </tr>
            {/each}
          {/if}
        </tbody>
      </table>
    </div>

  {:else if node.component === "form-field"}
    <div class={slotClass("root")} data-kido-id={node.id} style={colSpanStyle}>
      {#if node.props.label}
        <label class={slotClass("label")} for={node.children[0]?.id}>{String(node.props.label)}</label>
      {/if}
      <div class={slotClass("control")}>
        {#each node.children as child (child.id)}
          <KidoNode node={child} {context} />
        {/each}
      </div>
      {#if node.props.hint}
        <span class={slotClass("hint")}>{String(node.props.hint)}</span>
      {/if}
    </div>

  {:else if node.component === "tabs"}
    {@const tabs = Array.isArray(node.props.tabs)
      ? (node.props.tabs as Array<{ id: string; label: string }>)
      : []}
    {@const activeTab = typeof node.value === "string" ? node.value : tabs[0]?.id}
    <div class={slotClass("root")} data-kido-id={node.id} style={colSpanStyle}>
      <div class={slotClass("list")} role="tablist">
        {#each tabs as tab (tab.id)}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            class={activeTab === tab.id ? slotClass("tabActive") : slotClass("tab")}
            onclick={() => handleTabClick(tab.id)}
          >
            {tab.label}
          </button>
        {/each}
      </div>
      <div class={slotClass("panel")}>
        {#each node.children as child (child.id)}
          {#if !child.props.tabId || child.props.tabId === activeTab}
            <KidoNode node={child} {context} />
          {/if}
        {/each}
      </div>
    </div>
  {:else if node.component === "device-viewport"}
    <div class={slotClass("root")} data-kido-id={node.id} style={colSpanStyle}>
      <KidoDeviceViewport
        preset={typeof node.props.preset === "string" ? node.props.preset : "responsive"}
        showToolbar={node.props.toolbar !== false}
      >
        {#each node.children as child (child.id)}
          <KidoNode node={child} {context} />
        {/each}
      </KidoDeviceViewport>
    </div>

  {:else if node.component === "data-table"}
    <div style={colSpanStyle}>
      <KidoDataTable {node} {context} />
    </div>

  {:else if node.component === "master-detail"}
    <div style={colSpanStyle}>
      <KidoMasterDetail {node} {context} />
    </div>

  {:else if node.component === "stepper"}
    <div style={colSpanStyle}>
      <KidoStepper {node} {context} />
    </div>

  {:else if node.component === "modal"}
    <KidoModal {node} {context} />

  {:else if node.component === "drawer"}
    <KidoDrawer {node} {context} />

  {:else if node.component === "file-upload"}
    <div style={colSpanStyle}>
      <KidoFileUpload {node} {context} />
    </div>
  {/if}
{/if}
