import type { KidoTheme } from "../core/types.js";

/**
 * Never Ending Story (NES) Game Theme for Kido UI.
 * Inspired directly by games/never-ending-story/src/modules/theme/themes.css
 * (console warm parchment, deep wood ink, antique border, and coin gold accents).
 *
 * Demonstrates how NES UI depends on Kido UI as a library and skins the exact
 * same Kido UI components with zero duplicated base component logic.
 */
export const nesTheme: KidoTheme = {
  id: "nes-parchment",
  name: "NES Parchment",
  colorScheme: "light",
  description: "Warm parchment, wood-ink, and coin-gold palette aligned with NES console theme.",
  overrides: {
    semantic: {
      bgCanvas: "#e9d7b8",
      bgSurface: "#fff8ea",
      bgSurfaceSubtle: "#f3e6cf",
      bgSurfaceElevated: "#fffaf0",
      bgAccent: "#6b3f22",
      bgAccentHover: "#543018",
      bgDanger: "#fbe6e1",
      bgSuccess: "#e3f2e7",
      bgWarning: "#fff3c4",
      bgInfo: "#efe0c4",
      textPrimary: "#2a1c12",
      textSecondary: "#4a3322",
      textMuted: "#6a4e38",
      textOnAccent: "#fff8ea",
      textDanger: "#a83220",
      textSuccess: "#1e6b3a",
      textWarning: "#8a5a00",
      textInfo: "#5a3318",
      borderDefault: "#c7a982",
      borderStrong: "#5a3318",
      borderAccent: "#6b3f22",
      focusRing: "rgba(107, 63, 34, 0.28)",
      fontBody: '"Noto Sans Thai", "Noto Sans", system-ui, sans-serif',
      fontHeading: '"Noto Sans Thai", "Noto Sans", system-ui, sans-serif',
      radiusSm: "0.5rem",
      radiusMd: "0.75rem",
      radiusLg: "1rem",
      shadowSm: "0 2px 0 rgba(90, 51, 24, 0.16)",
      shadowMd: "0 6px 18px rgba(42, 28, 18, 0.16)",
    },
    component: {
      borderWidth: "2px",
    },
  },
};
