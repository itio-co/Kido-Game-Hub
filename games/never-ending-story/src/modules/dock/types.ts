export type DockSide = 'left' | 'right';
export type DockPanelId = 'map' | 'helper' | 'notebook' | 'bag';
export type DockPresetId = 'standard' | 'kids' | 'elders' | 'custom';

export type DockBreakpoint = {
  minWidth: number;
  minAspect: number;
};

export type DockPlacement = {
  side: DockSide;
  order: number;
  pinned: boolean;
};

export type DockPrefs = {
  preset: DockPresetId;
  panels: Partial<Record<DockPanelId, DockPlacement>>;
};

export type DockConfig = {
  screen: string;
  breakpoint: DockBreakpoint;
  panels: Array<{
    id: DockPanelId;
    side: DockSide;
    order: number;
    pinned: boolean;
  }>;
};

export const DOCK_PANEL_IDS: DockPanelId[] = ['map', 'helper', 'notebook', 'bag'];
export const DOCK_PRESET_IDS: DockPresetId[] = ['standard', 'kids', 'elders', 'custom'];
export const DEFAULT_BREAKPOINT: DockBreakpoint = { minWidth: 900, minAspect: 1.2 };
