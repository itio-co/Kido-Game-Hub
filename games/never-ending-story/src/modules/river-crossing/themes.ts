/** Theme and level tables (themes.json, levels.json). Event theming adds entries; the stage code stays the same. */
import levelData from './levels.json';
import data from './themes.json';
import type { Level, RiverTheme } from './crossing';

export const LEVELS = levelData as unknown as Record<string, Level>;
export const RIVER_THEMES = data as unknown as Record<string, RiverTheme>;

export function riverTheme(id: string): RiverTheme {
  const theme = RIVER_THEMES[id];
  if (!theme) throw new Error(`unknown river-crossing theme ${id}`);
  return theme;
}
export function levelById(id: string): Level {
  const l = LEVELS[id];
  if (!l) throw new Error(`unknown river-crossing level ${id}`);
  return l;
}
