/** Fit the 720×1280 player-room art so every edge stays visible (object-fit: contain). */

export const ART_W = 720;
export const ART_H = 1280;

export type PercentBox = { left: number; top: number; width: number; height: number };

/** CSS-percent box of the art inside a viewport, matching object-fit: contain. */
export function containBox(viewW: number, viewH: number, artW = ART_W, artH = ART_H): PercentBox {
  if (viewW <= 0 || viewH <= 0) return { left: 0, top: 0, width: 100, height: 100 };
  const view = viewW / viewH;
  const art = artW / artH;
  if (view > art) {
    const width = (art / view) * 100;
    return { left: (100 - width) / 2, top: 0, width, height: 100 };
  }
  const height = (view / art) * 100;
  return { left: 0, top: (100 - height) / 2, width: 100, height };
}

/** Map a hotspot/screen rect (percent of the art) into percent of the viewport. */
export function mapRect(screen: PercentBox, box: PercentBox): PercentBox {
  return {
    left: box.left + (screen.left / 100) * box.width,
    top: box.top + (screen.top / 100) * box.height,
    width: (screen.width / 100) * box.width,
    height: (screen.height / 100) * box.height,
  };
}
