/** Theme table for the stage (themes.json). Event theming adds entries here later; the stage code stays the same. */
import data from './themes.json';
import { pickTheme, type StageTheme } from './stage';

export const STAGE_THEMES = data as unknown as Record<string, StageTheme>;
export const stageTheme = (id: string): StageTheme => pickTheme(STAGE_THEMES, id);
