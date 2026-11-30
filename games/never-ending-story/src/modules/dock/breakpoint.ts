import { DEFAULT_BREAKPOINT, type DockBreakpoint } from './types.ts';

/** Variant B expands only when the viewport is wide *and* landscape-ish. Phones never expand. */
export function isDockWide(
  width: number,
  height: number,
  breakpoint: DockBreakpoint = DEFAULT_BREAKPOINT,
): boolean {
  if (width < breakpoint.minWidth || height <= 0) return false;
  return width / height >= breakpoint.minAspect;
}
