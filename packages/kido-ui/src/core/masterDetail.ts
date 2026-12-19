/**
 * Kido UI Pure-TS Master-Detail Helper — ZERO framework or DOM imports.
 * Manages master list filtering, active item selection, and responsive split-pane state.
 */

export type KidoMasterDetailItem = Record<string, unknown>;

export interface KidoMasterDetailState {
  selectedKey: string | null;
  filter: string;
  splitRatio: number;
  detailOpenMobile: boolean;
}

export const MIN_SPLIT_RATIO = 0.2;
export const MAX_SPLIT_RATIO = 0.7;
export const DEFAULT_SPLIT_RATIO = 0.35;

export function clampSplitRatio(
  ratio: number,
  min = MIN_SPLIT_RATIO,
  max = MAX_SPLIT_RATIO
): number {
  if (!Number.isFinite(ratio)) return DEFAULT_SPLIT_RATIO;
  return Math.min(max, Math.max(min, ratio));
}

export function createMasterDetailState(
  init?: Partial<KidoMasterDetailState>
): KidoMasterDetailState {
  return {
    selectedKey: init?.selectedKey ?? null,
    filter: init?.filter ?? "",
    splitRatio: clampSplitRatio(init?.splitRatio ?? DEFAULT_SPLIT_RATIO),
    detailOpenMobile: init?.detailOpenMobile ?? Boolean(init?.selectedKey),
  };
}

export function filterMasterItems<T extends KidoMasterDetailItem>(
  items: readonly T[],
  filter: string,
  searchFields?: readonly string[]
): T[] {
  const needle = filter.trim().toLowerCase();
  if (!needle) return [...items];

  return items.filter((item) => {
    const keys = searchFields && searchFields.length > 0 ? searchFields : Object.keys(item);
    return keys.some((key) => {
      const val = item[key];
      if (val === null || val === undefined) return false;
      return String(val).toLowerCase().includes(needle);
    });
  });
}

export function resolveSelectedMasterItem<T extends KidoMasterDetailItem>(
  items: readonly T[],
  selectedKey: string | null,
  itemKey = "id"
): { item: T | null; key: string | null } {
  if (items.length === 0) {
    return { item: null, key: null };
  }
  if (selectedKey !== null) {
    const matched = items.find((entry, idx) => String(entry[itemKey] ?? idx) === selectedKey);
    if (matched) {
      return { item: matched, key: selectedKey };
    }
  }
  const first = items[0]!;
  return { item: first, key: String(first[itemKey] ?? 0) };
}

export function selectMasterItem(
  state: KidoMasterDetailState,
  key: string | null
): KidoMasterDetailState {
  return {
    ...state,
    selectedKey: key,
    detailOpenMobile: key !== null,
  };
}

export function setMasterFilter(
  state: KidoMasterDetailState,
  filter: string
): KidoMasterDetailState {
  return {
    ...state,
    filter,
  };
}

export function setMasterSplitRatio(
  state: KidoMasterDetailState,
  ratio: number
): KidoMasterDetailState {
  return {
    ...state,
    splitRatio: clampSplitRatio(ratio),
  };
}

export function closeMobileDetail(state: KidoMasterDetailState): KidoMasterDetailState {
  return {
    ...state,
    detailOpenMobile: false,
  };
}
