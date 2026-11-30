/** Shared theme ids. Owned as data here so save.ts can validate without importing UI modules. */
export const THEME_IDS = ['console', 'house', 'case'] as const;
export type ThemeId = (typeof THEME_IDS)[number];
export const DEFAULT_THEME: ThemeId = 'console';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

export function parseTheme(value: unknown, fallback: ThemeId = DEFAULT_THEME): ThemeId {
  return isThemeId(value) ? value : fallback;
}
