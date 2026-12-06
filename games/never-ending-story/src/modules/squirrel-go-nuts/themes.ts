/** Theme and level tables (themes.json, levels.json). Event theming adds entries; the stage code stays the same. */
import levelData from './levels.json';
import data from './themes.json';
import type { Level, NutsTheme } from './nuts';

export const LEVELS = levelData as unknown as Record<string, Level>;
export const NUTS_THEMES = data as unknown as Record<string, NutsTheme>;

export function nutsTheme(id: string): NutsTheme {
  const theme = NUTS_THEMES[id];
  if (!theme) throw new Error(`unknown squirrel-go-nuts theme ${id}`);
  return theme;
}
export function levelById(id: string): Level {
  const l = LEVELS[id];
  if (!l) throw new Error(`unknown squirrel-go-nuts level ${id}`);
  return l;
}
