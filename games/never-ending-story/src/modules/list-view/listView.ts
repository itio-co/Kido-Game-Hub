/** Pure helpers of the list-view module: view modes, grouping and the remembered choice. No UI, no i18n. */

export const LIST_VIEWS = ['grid', 'list'] as const;
export type ListViewMode = (typeof LIST_VIEWS)[number];

/** One titled group of items. `total` (optional) shows "count/total", e.g. stickers owned out of the set. */
export type ListGroup<T> = { id: string; title: string; items: T[]; total?: number };

const KEY = 'nesg.listView.v1:';

export function isListView(value: unknown): value is ListViewMode {
  return typeof value === 'string' && (LIST_VIEWS as readonly string[]).includes(value);
}

/**
 * Group items by key, keeping the first-seen order of keys unless `order` lists them (listed keys first, in that order).
 * `titleOf` names a group from its key.
 */
export function groupBy<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  titleOf: (key: string) => string,
  order: readonly string[] = [],
): ListGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  const rank = (key: string) => {
    const i = order.indexOf(key);
    return i < 0 ? order.length : i;
  };
  return [...map.keys()]
    .map((key, i) => ({ key, i }))
    .sort((a, b) => rank(a.key) - rank(b.key) || a.i - b.i)
    .map(({ key }) => ({ id: key, title: titleOf(key), items: map.get(key)! }));
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function store(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Remembered view for a list id, or `fallback` when unset, unreadable or not allowed. */
export function loadView(id: string, fallback: ListViewMode, allowed: readonly ListViewMode[] = LIST_VIEWS, s: Store | null = store()): ListViewMode {
  try {
    const value = s?.getItem(KEY + id);
    return isListView(value) && allowed.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function saveView(id: string, view: ListViewMode, s: Store | null = store()): void {
  try {
    s?.setItem(KEY + id, view);
  } catch { /* private mode / full: the choice just is not remembered */ }
}
