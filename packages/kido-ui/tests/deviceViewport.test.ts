import { describe, expect, it } from "vitest";
import {
  KIDO_DEVICE_PRESETS,
  KIDO_DEVICE_ZOOMS,
  clampDeviceDimension,
  computeDeviceScale,
  createDefaultComponentRegistry,
  createDeviceViewportState,
  formatDeviceViewportBadge,
  selectDevicePreset,
  setDeviceDimensions,
  setDeviceOrientation,
  setDeviceZoom,
  toggleDeviceOrientation,
} from "../src/core/index.js";

describe("Kido UI device-viewport core", () => {
  it("lists the Chrome DevTools-style presets with their sizes", () => {
    expect(KIDO_DEVICE_PRESETS.map((p) => [p.id, p.width, p.height])).toEqual([
      ["responsive", 390, 844],
      ["iphone-se", 375, 667],
      ["iphone-14-pro-max", 430, 932],
      ["pixel-7", 412, 915],
      ["galaxy-s24-ultra", 412, 915],
      ["ipad-mini", 768, 1024],
      ["ipad-air", 820, 1180],
      ["desktop", 1280, 800],
      ["desktop-wide", 1440, 900],
    ]);
    expect(KIDO_DEVICE_ZOOMS).toEqual(["fit", 0.5, 0.75, 1, 1.25, 1.5]);
  });

  it("starts on Responsive 390×844, portrait, Fit", () => {
    expect(createDeviceViewportState()).toEqual({
      preset: "responsive",
      width: 390,
      height: 844,
      orientation: "portrait",
      zoom: "fit",
    });
  });

  it("selects a preset and derives its native orientation (desktop is landscape)", () => {
    const s = selectDevicePreset(createDeviceViewportState(), "iphone-se");
    expect([s.preset, s.width, s.height, s.orientation]).toEqual(["iphone-se", 375, 667, "portrait"]);
    const d = selectDevicePreset(s, "desktop-wide");
    expect([d.preset, d.width, d.height, d.orientation]).toEqual(["desktop-wide", 1440, 900, "landscape"]);
    expect(selectDevicePreset(d, "nope")).toBe(d);
  });

  it("clamps custom dimensions to 240–3840 and marks the preset custom", () => {
    expect(clampDeviceDimension(10)).toBe(240);
    expect(clampDeviceDimension(9999)).toBe(3840);
    expect(clampDeviceDimension("abc", 500)).toBe(500);
    const s = setDeviceDimensions(selectDevicePreset(createDeviceViewportState(), "pixel-7"), 100, 5000);
    expect([s.preset, s.width, s.height]).toEqual(["custom", 240, 3840]);
    const same = setDeviceDimensions(selectDevicePreset(createDeviceViewportState(), "pixel-7"), 412, 915);
    expect(same.preset).toBe("pixel-7");
    const bad = setDeviceDimensions(same, "x", Number.NaN);
    expect([bad.width, bad.height]).toEqual([412, 915]);
  });

  it("rotates by swapping width and height and keeps the preset", () => {
    const s = selectDevicePreset(createDeviceViewportState(), "galaxy-s24-ultra");
    const l = toggleDeviceOrientation(s);
    expect([l.width, l.height, l.orientation, l.preset]).toEqual([915, 412, "landscape", "galaxy-s24-ultra"]);
    const p = toggleDeviceOrientation(l);
    expect([p.width, p.height, p.orientation]).toEqual([412, 915, "portrait"]);
    expect(setDeviceOrientation(l, "landscape")).toEqual(l);
    const rotatedPreset = setDeviceDimensions(s, 915, 412);
    expect(rotatedPreset.preset).toBe("galaxy-s24-ultra");
  });

  it("computes fit scale to fit the canvas (never above 100%) or returns the fixed zoom", () => {
    const s = selectDevicePreset(createDeviceViewportState(), "iphone-se"); // 375×667
    // canvas 407×699 with 16px padding -> 375×667 available -> scale 1
    expect(computeDeviceScale(s, 407, 699, 16)).toBe(1);
    // half width available -> limited by width
    expect(computeDeviceScale(s, 375 / 2 + 32, 2000, 16)).toBeCloseTo(0.5, 6);
    // limited by height
    expect(computeDeviceScale(s, 2000, 667 * 0.25 + 32, 16)).toBeCloseTo(0.25, 6);
    // large canvas does not upscale in fit mode
    expect(computeDeviceScale(s, 4000, 4000, 16)).toBe(1);
    // unknown canvas size
    expect(computeDeviceScale(s, 0, 0)).toBe(1);
    expect(computeDeviceScale(setDeviceZoom(s, 1.5), 100, 100)).toBe(1.5);
    expect(computeDeviceScale(setDeviceZoom(s, "0.75"), 100, 100)).toBe(0.75);
    expect(setDeviceZoom(s, 3).zoom).toBe("fit");
  });

  it("formats the compact badge", () => {
    expect(formatDeviceViewportBadge({ width: 375, height: 667 }, 0.6234)).toBe("375 × 667 · 62%");
  });

  it("registers device-viewport as a first-class Kido UI component", () => {
    const def = createDefaultComponentRegistry().get("device-viewport");
    expect(def?.displayName).toBe("Device Viewport");
    expect(def?.supportsChildren).toBe(true);
  });
});
