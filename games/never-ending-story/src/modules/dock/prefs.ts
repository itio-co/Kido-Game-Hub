import { markDirty } from '../../lib/cloudSync.ts';
import { readSave, writeSave } from '../../lib/save.ts';
import { applyPreset, normalizeDockPrefs } from './presets.ts';
import type { DockPrefs, DockPresetId } from './types.ts';

export function setDockPrefs(next: DockPrefs): DockPrefs {
  const prefs = normalizeDockPrefs(next);
  const save = readSave();
  save.player.dock = prefs;
  writeSave(save);
  markDirty();
  return prefs;
}

export function setDockPreset(preset: DockPresetId): DockPrefs {
  const save = readSave();
  const prefs = applyPreset(preset, save.player.dock);
  save.player.dock = prefs;
  writeSave(save);
  markDirty();
  return prefs;
}
