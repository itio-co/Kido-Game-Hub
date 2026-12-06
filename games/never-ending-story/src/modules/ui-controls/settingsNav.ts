/**
 * Pure logic of the standard settings control (no UI, no i18n runtime), so tests and other consumers can use it.
 * A settings page is a master-detail: a list of categories and one detail page per category.
 */

export type SettingsCategory = {
  id: string;
  title: string;
  /** One-line summary of the current value, shown under the title in the list. */
  summary?: string;
  /** Key of ICONS, or an SVG path `d` (24x24 viewBox). Missing or unknown -> the generic icon. */
  icon?: string;
  /** Hidden categories are not listed (e.g. God-only items for a player). */
  hidden?: boolean;
};

export type SettingsMode = 'narrow' | 'wide';

/** Handed to a category's detail snippet so it can push nested sub-pages (a back arrow and Escape pop them). */
export type SettingsSub = {
  /** Id of the open sub-page, or null on the category's own page. */
  readonly id: string | null;
  readonly depth: number;
  push(id: string, title: string): void;
  back(): void;
};

/** Container width (px) from which the menu becomes a persistent left rail. */
export const WIDE_AT = 600;

export function settingsMode(width: number, wideAt: number = WIDE_AT): SettingsMode {
  return Number.isFinite(width) && width >= wideAt ? 'wide' : 'narrow';
}

export function visibleCategories(categories: readonly SettingsCategory[]): SettingsCategory[] {
  return categories.filter((c) => !c.hidden);
}

/**
 * Which category the detail pane shows. Wide screens always show one (the first when none is picked);
 * narrow screens show the list (null) until one is picked. An unknown or hidden id counts as none.
 */
export function resolveSelected(categories: readonly SettingsCategory[], selected: string | null | undefined, mode: SettingsMode): string | null {
  const list = visibleCategories(categories);
  const hit = selected && list.some((c) => c.id === selected) ? selected : null;
  if (hit) return hit;
  return mode === 'wide' ? (list[0]?.id ?? null) : null;
}

/** Roving focus in the menu: ArrowUp/Down move (wrapping), Home/End jump. Returns the new index or null when the key is not ours. */
export function menuKeyTarget(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === 'ArrowDown') return (index + 1) % count;
  if (key === 'ArrowUp') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export type SettingsBackAction = 'pop' | 'list' | 'close';

/** What Escape / the back arrow does: leave a sub-page, else return to the list (narrow only), else close. */
export function backAction(mode: SettingsMode, selected: string | null, subDepth: number): SettingsBackAction {
  if (subDepth > 0) return 'pop';
  if (mode === 'narrow' && selected) return 'list';
  return 'close';
}

/** 24x24 stroke icons (currentColor, drawn by the control). Add a key here and every consumer can use it. */
export const ICONS: Record<string, string> = {
  generic: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM19.4 13a7.6 7.6 0 0 0 0-2l2-1.5-2-3.4-2.3.9a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 2l-2 1.5 2 3.4 2.3-.9a7.6 7.6 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 1.7-1l2.3.9 2-3.4z',
  palette: 'M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3zM7.5 12a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4zm3-4a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4zm5 0a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4z',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c0-3.5 3.6-6 8-6s8 2.5 8 6',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5v.5',
  volume: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  shield: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16zM10 20a2 2 0 0 0 4 0',
};

export function iconPath(icon: string | undefined): string {
  if (!icon) return ICONS.generic;
  if (ICONS[icon]) return ICONS[icon];
  return /^[Mm][\d\s.,a-zA-Z-]*$/.test(icon) ? icon : ICONS.generic;
}
