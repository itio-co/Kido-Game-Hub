import type { KidoTheme } from "../core/types.js";

/**
 * Clean neutral enterprise/admin default theme for Kido UI.
 */
export const kidoDefaultTheme: KidoTheme = {
  id: "kido-default",
  name: "Kido Default",
  colorScheme: "light",
  description: "Neutral enterprise/admin palette with crisp slate surfaces and indigo accents.",
  overrides: {
    semantic: {
      bgCanvas: "#f8fafc",
      bgSurface: "#ffffff",
      bgSurfaceSubtle: "#f1f5f9",
      bgSurfaceElevated: "#ffffff",
      bgAccent: "#4f46e5",
      bgAccentHover: "#4338ca",
      textPrimary: "#0f172a",
      textSecondary: "#334155",
      textMuted: "#64748b",
      textOnAccent: "#ffffff",
      borderDefault: "#e2e8f0",
      borderStrong: "#cbd5e1",
      borderAccent: "#4f46e5",
      focusRing: "rgba(79, 70, 229, 0.25)",
    },
  },
};
