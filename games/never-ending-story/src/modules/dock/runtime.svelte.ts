import type { DockPanelId } from './types.ts';

/** Shared dock chrome state so event panels can skip full-screen overlays when expanded. */
export const dockRuntime = $state({
  wide: false,
  leftTab: 'map' as DockPanelId,
  rightTab: 'notebook' as DockPanelId,
});
