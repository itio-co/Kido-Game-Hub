/**
 * Device Viewport (device-viewport): Chrome DevTools Device Toolbar-style preview sizing.
 * Pure TypeScript, framework-agnostic: presets, custom dimensions, orientation, zoom / fit scaling.
 * No decorative device frame: the viewport is a plain box of exactly the target width x height.
 */

export type KidoDevicePresetId =
  | "responsive"
  | "iphone-se"
  | "iphone-14-pro-max"
  | "pixel-7"
  | "galaxy-s24-ultra"
  | "ipad-mini"
  | "ipad-air"
  | "desktop"
  | "desktop-wide"
  | "custom";

export interface KidoDevicePreset {
  id: Exclude<KidoDevicePresetId, "custom">;
  label: string;
  width: number;
  height: number;
}

export const KIDO_DEVICE_PRESETS: readonly KidoDevicePreset[] = [
  { id: "responsive", label: "Responsive", width: 390, height: 844 },
  { id: "iphone-se", label: "iPhone SE", width: 375, height: 667 },
  { id: "iphone-14-pro-max", label: "iPhone 14 Pro Max", width: 430, height: 932 },
  { id: "pixel-7", label: "Pixel 7", width: 412, height: 915 },
  { id: "galaxy-s24-ultra", label: "Galaxy S24 Ultra", width: 412, height: 915 },
  { id: "ipad-mini", label: "iPad Mini", width: 768, height: 1024 },
  { id: "ipad-air", label: "iPad Air", width: 820, height: 1180 },
  { id: "desktop", label: "Desktop", width: 1280, height: 800 },
  { id: "desktop-wide", label: "Desktop Wide", width: 1440, height: 900 },
];

export type KidoDeviceZoom = "fit" | 0.5 | 0.75 | 1 | 1.25 | 1.5;
export const KIDO_DEVICE_ZOOMS: readonly KidoDeviceZoom[] = ["fit", 0.5, 0.75, 1, 1.25, 1.5];

export type KidoDeviceOrientation = "portrait" | "landscape";

export const KIDO_DEVICE_MIN_SIZE = 240;
export const KIDO_DEVICE_MAX_SIZE = 3840;

export interface KidoDeviceViewportState {
  preset: KidoDevicePresetId;
  /** Target viewport width in CSS px, as currently oriented. */
  width: number;
  /** Target viewport height in CSS px, as currently oriented. */
  height: number;
  orientation: KidoDeviceOrientation;
  zoom: KidoDeviceZoom;
}

export function getKidoDevicePreset(id: string): KidoDevicePreset | undefined {
  return KIDO_DEVICE_PRESETS.find((p) => p.id === id);
}

/** Clamp a dimension to [240, 3840]; non-finite input falls back to `fallback`. */
export function clampDeviceDimension(value: unknown, fallback = KIDO_DEVICE_MIN_SIZE): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(KIDO_DEVICE_MAX_SIZE, Math.max(KIDO_DEVICE_MIN_SIZE, n)));
}

function orientationOf(width: number, height: number): KidoDeviceOrientation {
  return width > height ? "landscape" : "portrait";
}

export interface KidoDeviceViewportInit {
  preset?: string;
  width?: number;
  height?: number;
  orientation?: KidoDeviceOrientation;
  zoom?: KidoDeviceZoom | string | number;
}

export function normalizeDeviceZoom(zoom: unknown): KidoDeviceZoom {
  if (zoom === "fit" || zoom === undefined || zoom === null) return "fit";
  const n = Number(zoom);
  const found = KIDO_DEVICE_ZOOMS.find((z) => z !== "fit" && z === n);
  return found ?? "fit";
}

export function createDeviceViewportState(init: KidoDeviceViewportInit = {}): KidoDeviceViewportState {
  const preset = init.preset ? getKidoDevicePreset(init.preset) : KIDO_DEVICE_PRESETS[0];
  let state: KidoDeviceViewportState;
  if (preset) {
    state = {
      preset: preset.id,
      width: preset.width,
      height: preset.height,
      orientation: orientationOf(preset.width, preset.height),
      zoom: normalizeDeviceZoom(init.zoom),
    };
    if (init.width !== undefined || init.height !== undefined) {
      state = setDeviceDimensions(state, init.width ?? state.width, init.height ?? state.height);
    }
  } else {
    const width = clampDeviceDimension(init.width ?? 390, 390);
    const height = clampDeviceDimension(init.height ?? 844, 844);
    state = { preset: "custom", width, height, orientation: orientationOf(width, height), zoom: normalizeDeviceZoom(init.zoom) };
  }
  if (init.orientation && init.orientation !== state.orientation) state = setDeviceOrientation(state, init.orientation);
  return state;
}

/** Pick a preset: resets to the preset's native size and orientation. Unknown ids leave the state unchanged. */
export function selectDevicePreset(state: KidoDeviceViewportState, id: string): KidoDeviceViewportState {
  if (id === "custom") return { ...state, preset: "custom" };
  const preset = getKidoDevicePreset(id);
  if (!preset) return state;
  return {
    ...state,
    preset: preset.id,
    width: preset.width,
    height: preset.height,
    orientation: orientationOf(preset.width, preset.height),
  };
}

/** Set custom dimensions (clamped). Keeps the preset only while the size still matches it (either orientation). */
export function setDeviceDimensions(
  state: KidoDeviceViewportState,
  width: unknown,
  height: unknown
): KidoDeviceViewportState {
  const w = clampDeviceDimension(width, state.width);
  const h = clampDeviceDimension(height, state.height);
  const preset = state.preset !== "custom" ? getKidoDevicePreset(state.preset) : undefined;
  const matches =
    !!preset &&
    ((preset.width === w && preset.height === h) || (preset.width === h && preset.height === w));
  return { ...state, width: w, height: h, orientation: orientationOf(w, h), preset: matches ? state.preset : "custom" };
}

export function setDeviceOrientation(
  state: KidoDeviceViewportState,
  orientation: KidoDeviceOrientation
): KidoDeviceViewportState {
  if (orientation === state.orientation || state.width === state.height) return { ...state, orientation };
  return { ...state, width: state.height, height: state.width, orientation };
}

export function toggleDeviceOrientation(state: KidoDeviceViewportState): KidoDeviceViewportState {
  return setDeviceOrientation(state, state.orientation === "portrait" ? "landscape" : "portrait");
}

export function setDeviceZoom(state: KidoDeviceViewportState, zoom: unknown): KidoDeviceViewportState {
  return { ...state, zoom: normalizeDeviceZoom(zoom) };
}

/**
 * Effective scale. Fixed zoom returns the zoom factor. "fit" scales down so the target size fits the
 * available canvas (minus padding on each side), never scaling above 100%. Unknown canvas size -> 1.
 */
export function computeDeviceScale(
  state: Pick<KidoDeviceViewportState, "width" | "height" | "zoom">,
  containerWidth: number,
  containerHeight: number,
  padding = 0
): number {
  if (state.zoom !== "fit") return state.zoom;
  const availW = containerWidth - padding * 2;
  const availH = containerHeight - padding * 2;
  if (!(availW > 0) || !(availH > 0) || !(state.width > 0) || !(state.height > 0)) return 1;
  return Math.min(1, availW / state.width, availH / state.height);
}

/** Compact badge text, e.g. "375 × 667 · 62%". */
export function formatDeviceViewportBadge(
  state: Pick<KidoDeviceViewportState, "width" | "height">,
  scale: number
): string {
  return `${state.width} × ${state.height} · ${Math.round(scale * 100)}%`;
}
