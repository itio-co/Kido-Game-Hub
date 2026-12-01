/** Size a portrait stage at full viewport height (contain) and flow side panels into the leftover width. */

export const PORTRAIT_ART_W = 720;
export const PORTRAIT_ART_H = 1280;
export const DEFAULT_PANEL_MIN = 280;
export const DEFAULT_PANEL_MAX = 420;
export const DEFAULT_MIN_VIEW_WIDTH = 900;

export type DockChromeMode = 'hidden' | 'tabs' | 'sides';

export type PortraitDockLayout = {
  mode: DockChromeMode;
  stageW: number;
  stageH: number;
  panelW: number;
  padX: number;
};

export type PortraitDockOptions = {
  artW?: number;
  artH?: number;
  minWidth?: number;
  maxWidth?: number;
  minViewWidth?: number;
  /** How many side columns are pinned (1 or 2). Tabs kick in when leftover cannot fit this many at minWidth. */
  sideCount?: number;
};

/** Contain the portrait art in the viewport: full height when it fits, otherwise full width. */
export function containPortraitStage(
  viewW: number,
  viewH: number,
  artW = PORTRAIT_ART_W,
  artH = PORTRAIT_ART_H,
): { stageW: number; stageH: number } {
  if (viewW <= 0 || viewH <= 0 || artW <= 0 || artH <= 0) return { stageW: 0, stageH: 0 };
  let stageH = viewH;
  let stageW = (viewH * artW) / artH;
  if (stageW > viewW) {
    stageW = viewW;
    stageH = (viewW * artH) / artW;
  }
  return { stageW, stageH };
}

/**
 * Place a contained portrait stage, then assign leftover width to side panels.
 * Hidden when the view is narrower than minViewWidth (phones) or leftover is below minWidth.
 * Sides when leftover fits every pinned side at minWidth; otherwise one tab column.
 */
export function layoutPortraitDock(
  viewW: number,
  viewH: number,
  options: PortraitDockOptions = {},
): PortraitDockLayout {
  const artW = options.artW ?? PORTRAIT_ART_W;
  const artH = options.artH ?? PORTRAIT_ART_H;
  const minW = options.minWidth ?? DEFAULT_PANEL_MIN;
  const maxW = Math.max(minW, options.maxWidth ?? DEFAULT_PANEL_MAX);
  const minView = options.minViewWidth ?? DEFAULT_MIN_VIEW_WIDTH;
  const sideCount = Math.max(0, Math.min(2, options.sideCount ?? 2));
  const { stageW, stageH } = containPortraitStage(viewW, viewH, artW, artH);
  const leftover = Math.max(0, viewW - stageW);
  const hidden: PortraitDockLayout = {
    mode: 'hidden',
    stageW,
    stageH,
    panelW: 0,
    padX: Math.max(0, (viewW - stageW) / 2),
  };

  if (viewW < minView || viewH <= 0 || leftover < minW || sideCount === 0) return hidden;

  if (sideCount >= 2 && leftover >= sideCount * minW) {
    const panelW = Math.min(maxW, Math.max(minW, leftover / sideCount));
    const padX = Math.max(0, (viewW - stageW - panelW * sideCount) / 2);
    return { mode: 'sides', stageW, stageH, panelW, padX };
  }

  const panelW = Math.min(maxW, Math.max(minW, leftover));
  const padX = Math.max(0, (viewW - stageW - panelW) / 2);
  return {
    mode: sideCount >= 2 ? 'tabs' : 'sides',
    stageW,
    stageH,
    panelW,
    padX,
  };
}

export function dockLeftOffset(layout: PortraitDockLayout, hasLeft: boolean): number {
  if (layout.mode === 'hidden') return 0;
  if (layout.mode === 'sides' && hasLeft) return layout.padX + layout.panelW;
  return layout.padX;
}

export function dockRightOffset(layout: PortraitDockLayout, hasRight: boolean): number {
  if (layout.mode === 'hidden') return 0;
  if (layout.mode === 'tabs' || (layout.mode === 'sides' && hasRight)) return layout.padX + layout.panelW;
  return layout.padX;
}
