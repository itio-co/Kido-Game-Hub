<script lang="ts">
  import {
    createDataTableState,
    getRowKeyValue,
    isRowSelected,
    processDataTableRows,
    toggleDataTableSort,
    toggleRowSelection,
    toggleSelectAllRows,
    type KidoAdapterRenderContext,
    type KidoDataTableColumn,
    type KidoDataTableState,
    type KidoResolvedNode,
    type KidoSelectionMode,
  } from "../../core/index.js";

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
  }

  let { node, context }: Props = $props();

  const columns = $derived<KidoDataTableColumn[]>(
    Array.isArray(node.props.columns) ? (node.props.columns as KidoDataTableColumn[]) : []
  );
  const rows = $derived<Array<Record<string, unknown>>>(
    Array.isArray(node.value) ? (node.value as Array<Record<string, unknown>>) : []
  );
  const rowKey = $derived(typeof node.props.rowKey === "string" ? node.props.rowKey : "id");
  const sortable = $derived(node.props.sortable !== false);
  const filterable = $derived(node.props.filterable !== false);
  const paginated = $derived(node.props.paginated !== false);
  const initialPageSize = $derived(
    typeof node.props.pageSize === "number" && node.props.pageSize > 0
      ? Math.floor(node.props.pageSize)
      : 10
  );
  const selectionMode = $derived<KidoSelectionMode>(
    node.props.selectable === "multi" || node.props.selectable === "single"
      ? node.props.selectable
      : "none"
  );
  const selectedBind = $derived(
    typeof node.props.selectedBind === "string" ? node.props.selectedBind : undefined
  );
  const searchPlaceholder = $derived(
    typeof node.props.searchPlaceholder === "string" ? node.props.searchPlaceholder : "Search records..."
  );

  let tableState = $state<KidoDataTableState>(createDataTableState());

  $effect(() => {
    if (tableState.pageSize !== initialPageSize) {
      tableState = { ...tableState, pageSize: initialPageSize, page: 1 };
    }
  });

  const pageResult = $derived(processDataTableRows(rows, tableState, columns, paginated));

  const visibleKeys = $derived(
    pageResult.rows.map((row, idx) => getRowKeyValue(row, rowKey, pageResult.startIndex + idx))
  );

  const allVisibleSelected = $derived(
    selectionMode === "multi" &&
      visibleKeys.length > 0 &&
      visibleKeys.every((k) => tableState.selectedKeys.includes(k))
  );

  function slotClass(name: string): string {
    return node.slots[name]?.className ?? "";
  }

  function formatCell(row: Record<string, unknown>, key: string): string {
    const v = row[key];
    if (v === null || v === undefined) return "—";
    if (typeof v === "boolean") return v ? "Yes" : "No";
    return String(v);
  }

  function handleSearch(e: Event) {
    const val = (e.currentTarget as HTMLInputElement).value;
    tableState = { ...tableState, search: val, page: 1 };
  }

  function handleSort(col: KidoDataTableColumn) {
    if (!sortable || col.sortable === false) return;
    tableState = {
      ...tableState,
      sort: toggleDataTableSort(tableState.sort, col.key),
      page: 1,
    };
  }

  function syncSelection(nextKeys: string[], clickedRow?: Record<string, unknown>) {
    tableState = { ...tableState, selectedKeys: nextKeys };
    if (selectedBind) {
      context.setValue(
        selectedBind,
        selectionMode === "multi" ? nextKeys : (nextKeys[0] ?? null)
      );
    }
    const action = typeof node.props.action === "string" ? node.props.action : "rowSelect";
    context.dispatch({
      type: action,
      nodeId: node.id,
      component: node.component,
      payload: { selectedKeys: nextKeys, row: clickedRow },
    });
  }

  function handleRowClick(row: Record<string, unknown>, key: string) {
    if (selectionMode !== "none") {
      syncSelection(toggleRowSelection(tableState.selectedKeys, key, selectionMode), row);
      return;
    }
    if (selectedBind) {
      context.setValue(selectedBind, key);
    }
    const action = typeof node.props.action === "string" ? node.props.action : "rowSelect";
    context.dispatch({
      type: action,
      nodeId: node.id,
      component: node.component,
      payload: { row, key },
    });
  }

  function handleToggleAll() {
    syncSelection(toggleSelectAllRows(tableState.selectedKeys, visibleKeys, selectionMode));
  }

  function goToPage(nextPage: number) {
    tableState = {
      ...tableState,
      page: Math.min(Math.max(1, nextPage), pageResult.totalPages),
    };
  }

  function sortIndicator(col: KidoDataTableColumn): string {
    if (!sortable || col.sortable === false) return "";
    if (tableState.sort.key !== col.key || tableState.sort.direction === "none") return "⇅";
    return tableState.sort.direction === "asc" ? "▲" : "▼";
  }

  function ariaSort(col: KidoDataTableColumn): "ascending" | "descending" | "none" | undefined {
    if (!sortable || col.sortable === false) return undefined;
    if (tableState.sort.key !== col.key || tableState.sort.direction === "none") return "none";
    return tableState.sort.direction === "asc" ? "ascending" : "descending";
  }
</script>

<div class={slotClass("root")} data-kido-id={node.id} data-kido-component="data-table">
  {#if filterable || selectionMode !== "none"}
    <div class={slotClass("toolbar")}>
      {#if filterable}
        <input
          type="search"
          class={slotClass("search")}
          placeholder={searchPlaceholder}
          value={tableState.search}
          oninput={handleSearch}
          aria-label="Filter table rows"
        />
      {/if}
      {#if selectionMode !== "none" && tableState.selectedKeys.length > 0}
        <span style="font-size: 0.75rem; font-weight: 600; color: var(--kido-text-secondary);">
          {tableState.selectedKeys.length} selected
        </span>
      {/if}
    </div>
  {/if}

  <div class={slotClass("tableWrap")}>
    <table class={slotClass("table")}>
      <thead class={slotClass("thead")}>
        <tr>
          {#if selectionMode !== "none"}
            <th class={slotClass("th")} style="width: 2.25rem;">
              {#if selectionMode === "multi"}
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onchange={handleToggleAll}
                  aria-label="Select all visible rows"
                />
              {/if}
            </th>
          {/if}
          {#each columns as col (col.key)}
            <th
              class={slotClass("th")}
              aria-sort={ariaSort(col)}
              style={col.align ? `text-align: ${col.align};` : undefined}
            >
              {#if sortable && col.sortable !== false}
                <button
                  type="button"
                  onclick={() => handleSort(col)}
                  style="display: inline-flex; align-items: center; gap: 0.3rem; background: none; border: none; padding: 0; font: inherit; color: inherit; text-transform: inherit; letter-spacing: inherit; cursor: pointer;"
                >
                  <span>{col.label}</span>
                  <span aria-hidden="true" style="opacity: 0.7; font-size: 0.7em;">{sortIndicator(col)}</span>
                </button>
              {:else}
                {col.label}
              {/if}
            </th>
          {/each}
        </tr>
      </thead>
      <tbody class={slotClass("tbody")}>
        {#if pageResult.rows.length === 0}
          <tr>
            <td
              class={slotClass("empty")}
              colspan={Math.max(columns.length + (selectionMode !== "none" ? 1 : 0), 1)}
            >
              {String(node.props.emptyText ?? "No matching records")}
            </td>
          </tr>
        {:else}
          {#each pageResult.rows as row, idx (getRowKeyValue(row, rowKey, pageResult.startIndex + idx))}
            {@const key = getRowKeyValue(row, rowKey, pageResult.startIndex + idx)}
            {@const selected = isRowSelected(tableState.selectedKeys, key)}
            <tr
              class={selected ? slotClass("trSelected") : slotClass("tr")}
              onclick={() => handleRowClick(row, key)}
            >
              {#if selectionMode !== "none"}
                <td class={slotClass("td")} onclick={(e) => e.stopPropagation()}>
                  <input
                    type={selectionMode === "multi" ? "checkbox" : "radio"}
                    checked={selected}
                    onchange={() => handleRowClick(row, key)}
                    aria-label={`Select row ${key}`}
                  />
                </td>
              {/if}
              {#each columns as col (col.key)}
                <td
                  class={slotClass("td")}
                  style={col.align ? `text-align: ${col.align};` : undefined}
                >
                  {formatCell(row, col.key)}
                </td>
              {/each}
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>

  {#if paginated && pageResult.filteredCount > 0}
    <div class={slotClass("pagination")}>
      <span>
        Showing {pageResult.startIndex + 1}–{pageResult.endIndex} of {pageResult.filteredCount}
        {#if pageResult.filteredCount !== pageResult.totalCount}
          (filtered from {pageResult.totalCount})
        {/if}
      </span>
      <div style="display: inline-flex; align-items: center; gap: 0.4rem;">
        <button
          type="button"
          class={slotClass("pageButton")}
          disabled={pageResult.page <= 1}
          onclick={() => goToPage(pageResult.page - 1)}
        >
          Prev
        </button>
        <span>Page {pageResult.page} / {pageResult.totalPages}</span>
        <button
          type="button"
          class={slotClass("pageButton")}
          disabled={pageResult.page >= pageResult.totalPages}
          onclick={() => goToPage(pageResult.page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  {/if}
</div>
