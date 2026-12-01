import { layoutPortraitDock } from './layout.ts';
import { DEFAULT_BREAKPOINT, type DockBreakpoint } from './types.ts';

/** True when the viewport can show a contained portrait stage plus at least one side panel. Phones never expand. */
export function isDockWide(
  width: number,
  height: number,
  breakpoint: DockBreakpoint = DEFAULT_BREAKPOINT,
): boolean {
  return layoutPortraitDock(width, height, { minViewWidth: breakpoint.minWidth }).mode !== 'hidden';
}
