/** Theme and level tables (themes.json, levels.json). Event theming adds entries; the stage code stays the same. */
import levelData from './levels.json';
import data from './themes.json';
import type { KnotTheme, Level } from './knot';

export const LEVELS = levelData as unknown as Record<string, Level>;
export const KNOT_THEMES = data as unknown as Record<string, KnotTheme>;

export function knotTheme(id: string): KnotTheme {
  const theme = KNOT_THEMES[id];
  if (!theme) throw new Error(`unknown knot-untangle theme ${id}`);
  return theme;
}
export function levelById(id: string): Level {
  const l = LEVELS[id];
  if (!l) throw new Error(`unknown knot-untangle level ${id}`);
  return l;
}
