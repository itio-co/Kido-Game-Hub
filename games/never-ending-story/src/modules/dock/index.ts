/** Public entry of the dock module: layout framework, presets, and YAML config. */
export { isDockWide } from './breakpoint.ts';
export { defaultEventDock, dockConfig } from './fluent.ts';
export { applyPreset, defaultDockPrefs, normalizeDockPrefs, panelsForPreset } from './presets.ts';
export { setDockPrefs, setDockPreset } from './prefs.ts';
export { dockRuntime } from './runtime.svelte';
export { dockConfigFromUnknown, parseDockConfigYaml, parseDockYaml } from './yaml.ts';
export { default as DockLayout } from './DockLayout.svelte';
export { default as DockSettings } from './DockSettings.svelte';
export type { DockBreakpoint, DockConfig, DockPanelId, DockPrefs, DockPresetId, DockSide } from './types.ts';
export { DEFAULT_BREAKPOINT, DOCK_PANEL_IDS, DOCK_PRESET_IDS } from './types.ts';
export { layoutPortraitDock, containPortraitStage, dockLeftOffset, dockRightOffset } from './layout.ts';
export type { DockChromeMode, PortraitDockLayout, PortraitDockOptions } from './layout.ts';
export { DEFAULT_PANEL_MAX, DEFAULT_PANEL_MIN, PORTRAIT_ART_H, PORTRAIT_ART_W } from './layout.ts';
export { hasPinnedSide, pinnedSideCount } from './presets.ts';
