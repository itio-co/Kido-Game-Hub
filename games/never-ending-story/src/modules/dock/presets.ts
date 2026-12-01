import type { DockPanelId, DockPlacement, DockPrefs, DockPresetId, DockSide } from './types.ts';

/** Variant B: map+helper left, notebook+bag right, all pinned. */
export const STANDARD_PANELS: Record<DockPanelId, DockPlacement> = {
  map: { side: 'left', order: 0, pinned: true },
  helper: { side: 'left', order: 1, pinned: true },
  notebook: { side: 'right', order: 0, pinned: true },
  bag: { side: 'right', order: 1, pinned: true },
};

/** Kids: fewer pinned panels (helper + notebook) so the scene stays large. */
export const KIDS_PANELS: Record<DockPanelId, DockPlacement> = {
  map: { side: 'left', order: 0, pinned: false },
  helper: { side: 'left', order: 1, pinned: true },
  notebook: { side: 'right', order: 0, pinned: true },
  bag: { side: 'right', order: 1, pinned: false },
};

/** Elders: same as standard (large targets come from the console theme). */
export const ELDERS_PANELS: Record<DockPanelId, DockPlacement> = { ...STANDARD_PANELS };

const PRESET_PANELS: Record<Exclude<DockPresetId, 'custom'>, Record<DockPanelId, DockPlacement>> = {
  standard: STANDARD_PANELS,
  kids: KIDS_PANELS,
  elders: ELDERS_PANELS,
};

export function panelsForPreset(preset: DockPresetId, custom?: DockPrefs['panels']): Record<DockPanelId, DockPlacement> {
  if (preset === 'custom') {
    return { ...STANDARD_PANELS, ...custom };
  }
  return PRESET_PANELS[preset];
}

export function defaultDockPrefs(): DockPrefs {
  return { preset: 'standard', panels: { ...STANDARD_PANELS } };
}

export function applyPreset(preset: DockPresetId, current?: DockPrefs): DockPrefs {
  if (preset === 'custom') {
    return { preset: 'custom', panels: { ...STANDARD_PANELS, ...(current?.panels ?? {}) } };
  }
  return { preset, panels: { ...panelsForPreset(preset) } };
}

export function normalizeDockPrefs(raw: unknown): DockPrefs {
  const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const preset: DockPresetId =
    rec.preset === 'kids' || rec.preset === 'elders' || rec.preset === 'custom' || rec.preset === 'standard'
      ? rec.preset
      : 'standard';
  if (preset !== 'custom') return applyPreset(preset);
  const panelsRaw = rec.panels && typeof rec.panels === 'object' && !Array.isArray(rec.panels)
    ? (rec.panels as Record<string, unknown>)
    : {};
  const panels: DockPrefs['panels'] = {};
  for (const id of ['map', 'helper', 'notebook', 'bag'] as const) {
    const item = panelsRaw[id];
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const side = row.side === 'right' ? 'right' : row.side === 'left' ? 'left' : undefined;
    if (!side) continue;
    panels[id] = {
      side,
      order: typeof row.order === 'number' && Number.isFinite(row.order) ? row.order : 0,
      pinned: row.pinned !== false,
    };
  }
  return { preset: 'custom', panels: { ...STANDARD_PANELS, ...panels } };
}


export function hasPinnedSide(prefs: DockPrefs, side: DockSide): boolean {
  const layout = panelsForPreset(prefs.preset, prefs.panels);
  return Object.values(layout).some((placement) => placement.pinned && placement.side === side);
}

export function pinnedSideCount(prefs: DockPrefs): number {
  const layout = panelsForPreset(prefs.preset, prefs.panels);
  const sides = new Set<DockSide>();
  for (const placement of Object.values(layout)) {
    if (placement.pinned) sides.add(placement.side);
  }
  return sides.size;
}
