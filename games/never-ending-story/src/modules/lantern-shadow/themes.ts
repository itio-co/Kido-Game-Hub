/** Theme and figure tables (themes.json, figures.json). Event theming adds entries; the stage code stays the same. */
import figureData from './figures.json';
import data from './themes.json';
import type { Figure, LanternTheme } from './puzzle';

export const FIGURES = figureData as unknown as Record<string, Figure>;
export const LANTERN_THEMES = data as unknown as Record<string, LanternTheme>;

export function lanternTheme(id: string): LanternTheme {
  const theme = LANTERN_THEMES[id];
  if (!theme) throw new Error(`unknown lantern-shadow theme ${id}`);
  return theme;
}
export function figureById(id: string): Figure {
  const f = FIGURES[id];
  if (!f) throw new Error(`unknown lantern-shadow figure ${id}`);
  return f;
}
