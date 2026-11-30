import { markDirty } from '../../lib/cloudSync.ts';
import { readSave, writeSave } from '../../lib/save.ts';
import { parseTheme, type ThemeId } from '../../lib/themeIds.ts';

export function setPlayerTheme(id: ThemeId | string): ThemeId {
  const theme = parseTheme(id);
  const save = readSave();
  save.player.uiTheme = theme;
  writeSave(save);
  markDirty();
  return theme;
}
