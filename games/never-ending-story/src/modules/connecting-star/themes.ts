/** Theme and puzzle tables (themes.json, constellations.json). Event theming adds entries; the stage code stays the same. */
import puzzleData from './constellations.json';
import data from './themes.json';
import type { Puzzle, StarTheme } from './puzzle';

export const PUZZLES = puzzleData as unknown as Record<string, Puzzle>;
export const STAR_THEMES = data as unknown as Record<string, StarTheme>;

export function starTheme(id: string): StarTheme {
  const theme = STAR_THEMES[id];
  if (!theme) throw new Error(`unknown connecting-star theme ${id}`);
  return theme;
}
export function puzzleById(id: string): Puzzle {
  const p = PUZZLES[id];
  if (!p) throw new Error(`unknown connecting-star puzzle ${id}`);
  return p;
}
