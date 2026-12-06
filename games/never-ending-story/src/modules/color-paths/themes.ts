/** Theme and level tables (themes.json, levels.json). Event theming adds entries; the stage code stays the same. */
import levelData from './levels.json';
import data from './themes.json';
import type { Level, PathsTheme } from './paths';

export const LEVELS = levelData as unknown as Record<string, Level>;
export const PATHS_THEMES = data as unknown as Record<string, PathsTheme>;

export function pathsTheme(id: string): PathsTheme {
  const theme = PATHS_THEMES[id];
  if (!theme) throw new Error(`unknown color-paths theme ${id}`);
  return theme;
}
export function levelById(id: string): Level {
  const l = LEVELS[id];
  if (!l) throw new Error(`unknown color-paths level ${id}`);
  return l;
}
