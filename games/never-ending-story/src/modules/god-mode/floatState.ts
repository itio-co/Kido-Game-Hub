/** Local GOD-float preference. The admin session cookie is separate and is never stored here. */

export type FloatPrefs = { on: boolean; x: number; y: number };

export const GOD_FLOAT_KEY = 'nesg.god.float.v1';

const MIN = 0.04;
const MAX = 0.92;

/** Pixel size of the GOD bubble (matches `.god-float` in GodFloat.svelte). */
export const GOD_FLOAT_SIZE_PX = 64;

/**
 * Stacking order for the GOD bubble and its menu.
 * Higher than ShareSheet / JoinRoom (80), loading (50), win / streak dialogs, and sheets.
 */
export const GOD_FLOAT_Z_INDEX = 200;

export type FractionBox = { left: number; top: number; right: number; bottom: number };

/**
 * If the bubble overlaps a dialog or sheet box (fractions of the phone),
 * shift it just outside that box. Saved preferences are not changed.
 */
export function avoidOverlappingBox(
  pos: { x: number; y: number },
  box: FractionBox | null,
  stage: { width: number; height: number },
  sizePx = GOD_FLOAT_SIZE_PX,
): { x: number; y: number } {
  if (!box || stage.width <= 0 || stage.height <= 0) return { x: pos.x, y: pos.y };
  const hx = sizePx / 2 / stage.width;
  const hy = sizePx / 2 / stage.height;
  const gapX = 8 / stage.width;
  const gapY = 8 / stage.height;
  const overlaps =
    pos.x - hx < box.right &&
    pos.x + hx > box.left &&
    pos.y - hy < box.bottom &&
    pos.y + hy > box.top;
  if (!overlaps) return { x: pos.x, y: pos.y };
  const below = box.bottom + hy + gapY;
  if (below <= MAX) return { x: pos.x, y: axis(below, pos.y) };
  const above = box.top - hy - gapY;
  if (above >= MIN) return { x: pos.x, y: axis(above, pos.y) };
  const left = box.left - hx - gapX;
  if (left >= MIN) return { x: axis(left, pos.x), y: pos.y };
  return { x: axis(box.right + hx + gapX, pos.x), y: pos.y };
}


/** A shorter pointer travel stays a tap, so the menu still opens. */
export const FLOAT_TAP_SLOP_PX = 6;

export function defaultFloatPrefs(): FloatPrefs {
  return { on: true, x: 0.78, y: 0.62 };
}

function axis(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.min(MAX, Math.max(MIN, value));
}

export function parseFloatPrefs(raw: string | null): FloatPrefs {
  const base = defaultFloatPrefs();
  if (!raw) return base;
  try {
    const data = JSON.parse(raw) as { on?: unknown; x?: unknown; y?: unknown };
    return { on: data.on === true, x: axis(data.x, base.x), y: axis(data.y, base.y) };
  } catch {
    return base;
  }
}

export function loadFloatPrefs(read: (key: string) => string | null): FloatPrefs {
  return parseFloatPrefs(read(GOD_FLOAT_KEY));
}

export function saveFloatPrefs(write: (key: string, value: string) => void, prefs: FloatPrefs): void {
  const next = { on: prefs.on === true, x: axis(prefs.x, defaultFloatPrefs().x), y: axis(prefs.y, defaultFloatPrefs().y) };
  write(GOD_FLOAT_KEY, JSON.stringify(next));
}

export function hasAction(actions: readonly string[] | null | undefined, action: string): boolean {
  return !!actions?.includes(action);
}

/** The «Admin» entry opens /never/god when the caller has `admin:access`. */
export function godAdminLinkVisible(actions: readonly string[] | null | undefined): boolean {
  return hasAction(actions, 'admin:access');
}

/** Wish list uses `wishes:read`; the create entry uses `wishes:create`. */
export function godWishListVisible(actions: readonly string[] | null | undefined): boolean {
  return hasAction(actions, 'wishes:read');
}
export function godWishVisible(actions: readonly string[] | null | undefined): boolean {
  return hasAction(actions, 'wishes:create');
}

/** Inspect the current scene when the caller has `inspect:use`. */
export function godInspectVisible(actions: readonly string[] | null | undefined): boolean {
  return hasAction(actions, 'inspect:use');
}

/** The «Lab» entry lists GOD-only lab games (module `tags.isLab`): same gate as the bubble. */
export function godLabVisible(actions: readonly string[] | null | undefined, labCount: number): boolean {
  return labCount > 0 && hasAction(actions, 'god_pet:use');
}

/** Settings shows the GOD control when the caller has `god_pet:use`. */
export function hasGodPet(actions: readonly string[] | null | undefined): boolean {
  return hasAction(actions, 'god_pet:use');
}

/** Settings shows the GOD control only while this device has `god_pet:use`. */
export function godButtonVisible(hasPet: boolean): boolean {
  return hasPet === true;
}

/**
 * The pet bubble shows when the caller has `god_pet:use`, the local toggle is on
 * (default on; `nesg.god.float.v1` `on: false` is an explicit off), and this tab
 * has not stayed out after a logout.
 */
export function godFloatVisible(hasPet: boolean, on: boolean, stayOut = false): boolean {
  return hasPet === true && on === true && stayOut !== true;
}

/** True once the pointer has left the tap slop. */
export function floatDragged(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > FLOAT_TAP_SLOP_PX;
}

/**
 * Next bubble anchor after a pointer move.
 *
 * `origin` and the result are fractions of the positioning parent (the phone).
 * The bubble's `left` and `top` are percentages of that parent, and a
 * `translate(-50%, -50%)` keeps the grabbed point on the bubble.
 * `deltaPx` is pointer travel in viewport pixels from the grab.
 * `stage` is that parent's visual box from `getBoundingClientRect`.
 * The bubble itself is `position: absolute`, so it is the button's
 * `offsetParent`; dividing by the bubble box moves it at phoneSize/bubbleSize.
 * A CSS scale makes `offsetWidth` differ from the visual box; only the visual
 * box keeps the grab point under the pointer.
 */
export function nextFloatPosition(
  origin: { x: number; y: number },
  deltaPx: { x: number; y: number },
  stage: { width: number; height: number },
): { x: number; y: number } {
  const width = stage.width > 0 ? stage.width : 0;
  const height = stage.height > 0 ? stage.height : 0;
  return {
    x: axis(width > 0 ? origin.x + deltaPx.x / width : origin.x, origin.x),
    y: axis(height > 0 ? origin.y + deltaPx.y / height : origin.y, origin.y),
  };
}

/** Admin page for this deployment. `/never` and `/dev/never` both stay on their own base. */
export function godAdminUrl(origin: string, base: string): string {
  const root = base.endsWith('/') ? base : `${base}/`;
  return new URL('god', `${origin}${root}`).href;
}

/**
 * True when a menu-item click is the leftover click of the gesture that just
 * opened the menu. A short tap opens the menu on pointerup; the following
 * click must not activate an item. A later pointerdown on the menu is a new
 * gesture and may choose an item immediately. A long press typically has no
 * leftover click, and the menu stays open (there is no separate long-press action).
 */
export function leftoverMenuClick(openedByThisGesture: boolean, itemSawPointerDown: boolean): boolean {
  return openedByThisGesture === true && itemSawPointerDown !== true;
}

/**
 * Cancel the browser default for a GOD-bubble gesture so a downward drag
 * cannot pull-to-refresh, scroll the page, or start a back/forward swipe.
 * Call this from non-passive `touchstart` / `touchmove` as well as pointer
 * events: Android Chrome still starts its own refresh if `touchmove` is left
 * cancelable.
 */
export function guardFloatGesture(event: { preventDefault(): void; stopPropagation(): void; cancelable?: boolean }): void {
  event.stopPropagation();
  if (event.cancelable !== false) event.preventDefault();
}

/** Gap between the bubble and the menu when the menu sits on a preferred side. */
export const GOD_MENU_GAP_PX = 6;

/** Inset from the allowed stage edge (and below the top HUD) when placing the menu. */
export const GOD_MENU_MARGIN_PX = 8;

export type Rect = { x: number; y: number; width: number; height: number };

export type GodMenuInsets = { top: number; right: number; bottom: number; left: number };

export type GodMenuPlacementInput = {
  bubble: Rect;
  menu: { width: number; height: number };
  stage: { width: number; height: number };
  insets?: Partial<GodMenuInsets>;
  /** Bottom edge of the top HUD, in the same coordinates as `stage`. */
  hudBottom?: number;
  gap?: number;
  margin?: number;
};

export type GodMenuSide = 'above' | 'below' | 'left' | 'right';

export type GodMenuPlacement = {
  /** Menu top-left in stage coordinates. */
  x: number;
  y: number;
  side: GodMenuSide;
  /** True when the natural-size menu sits fully inside the allowed rectangle. */
  fits: boolean;
  /** Allowed height; the view may set this as max-height when the menu is taller. */
  maxHeight: number;
};

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function boxesOverlap(a: Rect, b: Rect): boolean {
  return !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
}

/**
 * Place the GOD menu inside the stage so it stays on-screen and clear of the
 * top HUD. Prefers opening above the bubble, then below, then to the left,
 * then to the right. Each try is centered on the bubble along the free axis
 * and shifted just enough to stay inside the allowed rectangle (stage minus
 * safe-area insets, a margin, and the HUD). If no side fits without covering
 * the bubble, the roomiest side is used and the box is clamped, shrinking
 * through `maxHeight` when the menu is taller than the allowed band.
 */
export function placeGodMenu(input: GodMenuPlacementInput): GodMenuPlacement {
  const gap = input.gap ?? GOD_MENU_GAP_PX;
  const margin = input.margin ?? GOD_MENU_MARGIN_PX;
  const insets: GodMenuInsets = {
    top: input.insets?.top ?? 0,
    right: input.insets?.right ?? 0,
    bottom: input.insets?.bottom ?? 0,
    left: input.insets?.left ?? 0,
  };
  const hudBottom = input.hudBottom ?? 0;
  const allowedLeft = insets.left + margin;
  const allowedTop = Math.max(insets.top + margin, hudBottom > 0 ? hudBottom + margin : 0);
  const allowedRight = input.stage.width - insets.right - margin;
  const allowedBottom = input.stage.height - insets.bottom - margin;
  const allowedWidth = Math.max(0, allowedRight - allowedLeft);
  const allowedHeight = Math.max(0, allowedBottom - allowedTop);
  const maxHeight = allowedHeight;
  const width = Math.min(input.menu.width, allowedWidth);
  const height = Math.min(input.menu.height, allowedHeight);
  const bubble = input.bubble;
  const midX = bubble.x + bubble.width / 2;
  const midY = bubble.y + bubble.height / 2;

  const clampX = (x: number): number => clamp(x, allowedLeft, allowedRight - width);
  const clampY = (y: number): number => clamp(y, allowedTop, allowedBottom - height);

  const inAllowed = (x: number, y: number): boolean =>
    x >= allowedLeft - 0.01 &&
    y >= allowedTop - 0.01 &&
    x + width <= allowedRight + 0.01 &&
    y + height <= allowedBottom + 0.01;

  const coversBubble = (x: number, y: number): boolean =>
    boxesOverlap({ x, y, width, height }, bubble);

  const centeredX = clampX(midX - width / 2);
  const centeredY = clampY(midY - height / 2);
  const aboveY = bubble.y - gap - height;
  const belowY = bubble.y + bubble.height + gap;
  const leftX = bubble.x - gap - width;
  const rightX = bubble.x + bubble.width + gap;

  // Clamp each try into the allowed box first. A top-left bubble's natural
  // "below" pose may sit a few pixels into the HUD margin; shifting it down
  // to allowedTop is fine when it still clears the bubble.
  const preferred: { x: number; y: number; side: GodMenuSide }[] = [
    { x: centeredX, y: clampY(aboveY), side: 'above' },
    { x: centeredX, y: clampY(belowY), side: 'below' },
    { x: clampX(leftX), y: centeredY, side: 'left' },
    { x: clampX(rightX), y: centeredY, side: 'right' },
  ];
  for (const candidate of preferred) {
    if (inAllowed(candidate.x, candidate.y) && !coversBubble(candidate.x, candidate.y)) {
      return { x: candidate.x, y: candidate.y, side: candidate.side, fits: true, maxHeight };
    }
  }

  const space: { side: GodMenuSide; amount: number }[] = [
    { side: 'above', amount: Math.max(0, bubble.y - gap - allowedTop) },
    { side: 'below', amount: Math.max(0, allowedBottom - (bubble.y + bubble.height + gap)) },
    { side: 'left', amount: Math.max(0, bubble.x - gap - allowedLeft) },
    { side: 'right', amount: Math.max(0, allowedRight - (bubble.x + bubble.width + gap)) },
  ];
  space.sort((a, b) => b.amount - a.amount);
  const side = space[0]?.side ?? 'below';
  const x = side === 'left' || side === 'right' ? clampX(side === 'left' ? leftX : rightX) : centeredX;
  const y = side === 'above' || side === 'below' ? clampY(side === 'above' ? aboveY : belowY) : centeredY;
  return { x, y, side, fits: inAllowed(x, y) && height >= input.menu.height && width >= input.menu.width, maxHeight };
}
