/**
 * Kido UI Pure-TS DataTable Helper — ZERO framework or DOM imports.
 * Handles sorting, global/column filtering, pagination, and single/multi row selection.
 */

export type KidoSortDirection = "asc" | "desc" | "none";

export interface KidoSortState {
  key: string | null;
  direction: KidoSortDirection;
}

export interface KidoDataTableColumn {
  key: string;
  label: string;
  sortable?: boolean;
  filterable?: boolean;
  align?: "left" | "center" | "right";
}

export type KidoSelectionMode = "none" | "single" | "multi";

export interface KidoDataTableState {
  sort: KidoSortState;
  search: string;
  columnFilters: Record<string, string>;
  page: number;
  pageSize: number;
  selectedKeys: string[];
}

export interface KidoDataTablePageResult<T> {
  rows: T[];
  filteredCount: number;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
}

export function createDataTableState(init?: Partial<KidoDataTableState>): KidoDataTableState {
  return {
    sort: init?.sort ? { ...init.sort } : { key: null, direction: "none" },
    search: init?.search ?? "",
    columnFilters: init?.columnFilters ? { ...init.columnFilters } : {},
    page: Math.max(1, Math.floor(init?.page ?? 1)),
    pageSize: Math.max(1, Math.floor(init?.pageSize ?? 10)),
    selectedKeys: init?.selectedKeys ? [...init.selectedKeys] : [],
  };
}

export function cycleSortDirection(current: KidoSortDirection): KidoSortDirection {
  if (current === "none") return "asc";
  if (current === "asc") return "desc";
  return "none";
}

export function toggleDataTableSort(sort: KidoSortState, key: string): KidoSortState {
  if (sort.key !== key) {
    return { key, direction: "asc" };
  }
  const nextDirection = cycleSortDirection(sort.direction);
  return {
    key: nextDirection === "none" ? null : key,
    direction: nextDirection,
  };
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const cleaned = trimmed.replace(/^[$€£¥฿]/, "").replace(/,/g, "");
    if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

export function compareCellValues(a: unknown, b: unknown, direction: "asc" | "desc"): number {
  const aEmpty = a === null || a === undefined || a === "";
  const bEmpty = b === null || b === undefined || b === "";
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;

  const mult = direction === "asc" ? 1 : -1;

  const aNum = toFiniteNumber(a);
  const bNum = toFiniteNumber(b);
  if (aNum !== null && bNum !== null) {
    return (aNum - bNum) * mult;
  }

  if (typeof a === "boolean" && typeof b === "boolean") {
    return (Number(a) - Number(b)) * mult;
  }

  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }) * mult;
}

export function sortDataTableRows<T extends Record<string, unknown>>(
  rows: readonly T[],
  sort: KidoSortState
): T[] {
  if (!sort.key || sort.direction === "none") {
    return [...rows];
  }
  const { key, direction } = sort;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const cmp = compareCellValues(a.row[key], b.row[key], direction);
      return cmp !== 0 ? cmp : a.index - b.index;
    })
    .map((entry) => entry.row);
}

export function filterDataTableRows<T extends Record<string, unknown>>(
  rows: readonly T[],
  search: string,
  columnFilters: Record<string, string> = {},
  columns?: readonly KidoDataTableColumn[]
): T[] {
  const needle = search.trim().toLowerCase();
  const activeColFilters = Object.entries(columnFilters)
    .map(([key, val]) => [key, val.trim().toLowerCase()] as const)
    .filter(([, val]) => val.length > 0);

  const searchableKeys = columns
    ? columns.filter((col) => col.filterable !== false).map((col) => col.key)
    : null;

  return rows.filter((row) => {
    for (const [colKey, colNeedle] of activeColFilters) {
      const raw = row[colKey];
      const text = raw === null || raw === undefined ? "" : String(raw).toLowerCase();
      if (!text.includes(colNeedle)) {
        return false;
      }
    }

    if (needle.length === 0) return true;

    const keys = searchableKeys ?? Object.keys(row);
    return keys.some((key) => {
      const raw = row[key];
      if (raw === null || raw === undefined) return false;
      return String(raw).toLowerCase().includes(needle);
    });
  });
}

export function paginateDataTableRows<T>(
  rows: readonly T[],
  page: number,
  pageSize: number,
  totalCount: number = rows.length
): KidoDataTablePageResult<T> {
  const safePageSize = Math.max(1, Math.floor(pageSize || 10));
  const filteredCount = rows.length;
  const totalPages = Math.max(1, Math.ceil(filteredCount / safePageSize));
  const safePage = Math.min(Math.max(1, Math.floor(page || 1)), totalPages);
  const startIndex = filteredCount === 0 ? 0 : (safePage - 1) * safePageSize;
  const slice = rows.slice(startIndex, startIndex + safePageSize);
  const endIndex = startIndex + slice.length;

  return {
    rows: slice,
    filteredCount,
    totalCount,
    page: safePage,
    pageSize: safePageSize,
    totalPages,
    startIndex,
    endIndex,
  };
}

export function processDataTableRows<T extends Record<string, unknown>>(
  rows: readonly T[],
  state: KidoDataTableState,
  columns?: readonly KidoDataTableColumn[],
  paginated = true
): KidoDataTablePageResult<T> {
  const filtered = filterDataTableRows(rows, state.search, state.columnFilters, columns);
  const sorted = sortDataTableRows(filtered, state.sort);
  if (!paginated) {
    return {
      rows: sorted,
      filteredCount: sorted.length,
      totalCount: rows.length,
      page: 1,
      pageSize: Math.max(1, sorted.length),
      totalPages: 1,
      startIndex: 0,
      endIndex: sorted.length,
    };
  }
  return paginateDataTableRows(sorted, state.page, state.pageSize, rows.length);
}

export function getRowKeyValue(
  row: Record<string, unknown>,
  rowKey: string,
  fallbackIndex: number
): string {
  const raw = row[rowKey];
  if (raw === null || raw === undefined || raw === "") {
    return String(fallbackIndex);
  }
  return String(raw);
}

export function toggleRowSelection(
  selectedKeys: readonly string[],
  key: string,
  mode: KidoSelectionMode
): string[] {
  if (mode === "none") return [];
  const exists = selectedKeys.includes(key);
  if (mode === "single") {
    return exists ? [] : [key];
  }
  return exists ? selectedKeys.filter((k) => k !== key) : [...selectedKeys, key];
}

export function toggleSelectAllRows(
  selectedKeys: readonly string[],
  visibleKeys: readonly string[],
  mode: KidoSelectionMode
): string[] {
  if (mode !== "multi" || visibleKeys.length === 0) {
    return mode === "single" ? selectedKeys.slice(0, 1) : [];
  }
  const allSelected = visibleKeys.every((k) => selectedKeys.includes(k));
  if (allSelected) {
    return selectedKeys.filter((k) => !visibleKeys.includes(k));
  }
  const next = new Set(selectedKeys);
  for (const k of visibleKeys) next.add(k);
  return Array.from(next);
}

export function isRowSelected(selectedKeys: readonly string[], key: string): boolean {
  return selectedKeys.includes(key);
}
