import type {
  KidoComponentTokens,
  KidoDensity,
  KidoPrimitiveTokens,
  KidoResolvedTokens,
  KidoSemanticTokens,
  KidoTheme,
} from "./types.js";

/**
 * Layer 1: Primitive Design Tokens
 */
export const DEFAULT_PRIMITIVE_TOKENS: KidoPrimitiveTokens = {
  colors: {
    white: "#ffffff",
    black: "#09090b",
    slate50: "#f8fafc",
    slate100: "#f1f5f9",
    slate200: "#e2e8f0",
    slate300: "#cbd5e1",
    slate500: "#64748b",
    slate700: "#334155",
    slate900: "#0f172a",
    indigo600: "#4f46e5",
    indigo700: "#4338ca",
    red600: "#dc2626",
    red50: "#fef2f2",
    emerald600: "#059669",
    emerald50: "#ecfdf5",
    amber600: "#d97706",
    amber50: "#fffbeb",
    sky600: "#0284c7",
    sky50: "#f0f9ff",
  },
  space: {
    xs: "0.25rem",
    sm: "0.5rem",
    md: "0.75rem",
    lg: "1rem",
    xl: "1.5rem",
  },
  radii: {
    sm: "0.375rem",
    md: "0.5rem",
    lg: "0.75rem",
    pill: "9999px",
  },
  fontSizes: {
    xs: "0.75rem",
    sm: "0.875rem",
    md: "0.9375rem",
    lg: "1.125rem",
    xl: "1.375rem",
  },
  fontFamilies: {
    sans: '"Inter", "Noto Sans Thai", system-ui, -apple-system, sans-serif',
    heading: '"Inter", "Noto Sans Thai", system-ui, -apple-system, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
  shadows: {
    sm: "0 1px 2px rgba(15, 23, 42, 0.06)",
    md: "0 4px 12px rgba(15, 23, 42, 0.08)",
  },
  borderWidths: {
    thin: "1px",
    medium: "2px",
  },
};

/**
 * Layer 2: Semantic Design Tokens (derived from primitives)
 */
export function createDefaultSemanticTokens(p: KidoPrimitiveTokens): KidoSemanticTokens {
  return {
    bgCanvas: p.colors.slate50,
    bgSurface: p.colors.white,
    bgSurfaceSubtle: p.colors.slate100,
    bgSurfaceElevated: p.colors.white,
    bgAccent: p.colors.indigo600,
    bgAccentHover: p.colors.indigo700,
    bgDanger: p.colors.red50,
    bgSuccess: p.colors.emerald50,
    bgWarning: p.colors.amber50,
    bgInfo: p.colors.sky50,
    textPrimary: p.colors.slate900,
    textSecondary: p.colors.slate700,
    textMuted: p.colors.slate500,
    textOnAccent: p.colors.white,
    textDanger: p.colors.red600,
    textSuccess: p.colors.emerald600,
    textWarning: p.colors.amber600,
    textInfo: p.colors.sky600,
    borderDefault: p.colors.slate200,
    borderStrong: p.colors.slate300,
    borderAccent: p.colors.indigo600,
    focusRing: "rgba(79, 70, 229, 0.28)",
    fontBody: p.fontFamilies.sans,
    fontHeading: p.fontFamilies.heading,
    fontMono: p.fontFamilies.mono,
    radiusSm: p.radii.sm,
    radiusMd: p.radii.md,
    radiusLg: p.radii.lg,
    radiusPill: p.radii.pill,
    shadowSm: p.shadows.sm,
    shadowMd: p.shadows.md,
  };
}

/**
 * Layer 3: Component & Density Tokens
 */
export const DENSITY_COMPONENT_TOKENS: Record<KidoDensity, KidoComponentTokens> = {
  compact: {
    controlHeight: "2rem",
    controlPaddingX: "0.625rem",
    controlPaddingY: "0.25rem",
    panelPadding: "0.875rem",
    stackGap: "0.625rem",
    tableCellPaddingX: "0.625rem",
    tableCellPaddingY: "0.4375rem",
    fontSizeBody: "0.8125rem",
    fontSizeLabel: "0.75rem",
    fontSizeHeading: "1.125rem",
    borderWidth: "1px",
  },
  comfortable: {
    controlHeight: "2.625rem",
    controlPaddingX: "0.9375rem",
    controlPaddingY: "0.5625rem",
    panelPadding: "1.25rem",
    stackGap: "1rem",
    tableCellPaddingX: "0.9375rem",
    tableCellPaddingY: "0.75rem",
    fontSizeBody: "0.9375rem",
    fontSizeLabel: "0.84375rem",
    fontSizeHeading: "1.375rem",
    borderWidth: "1.5px",
  },
};

function toKebab(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/**
 * Layer 4: Resolve Theme & Density Overrides and emit --kido-* CSS custom properties.
 */
export function resolveTokens(theme: KidoTheme, density: KidoDensity): KidoResolvedTokens {
  const ov = theme.overrides;

  const primitives: KidoPrimitiveTokens = {
    colors: { ...DEFAULT_PRIMITIVE_TOKENS.colors, ...(ov?.primitives?.colors as Record<string, string> | undefined) },
    space: { ...DEFAULT_PRIMITIVE_TOKENS.space, ...(ov?.primitives?.space as Record<string, string> | undefined) },
    radii: { ...DEFAULT_PRIMITIVE_TOKENS.radii, ...(ov?.primitives?.radii as Record<string, string> | undefined) },
    fontSizes: {
      ...DEFAULT_PRIMITIVE_TOKENS.fontSizes,
      ...(ov?.primitives?.fontSizes as Record<string, string> | undefined),
    },
    fontFamilies: {
      ...DEFAULT_PRIMITIVE_TOKENS.fontFamilies,
      ...(ov?.primitives?.fontFamilies as Record<string, string> | undefined),
    },
    shadows: { ...DEFAULT_PRIMITIVE_TOKENS.shadows, ...(ov?.primitives?.shadows as Record<string, string> | undefined) },
    borderWidths: {
      ...DEFAULT_PRIMITIVE_TOKENS.borderWidths,
      ...(ov?.primitives?.borderWidths as Record<string, string> | undefined),
    },
  };

  const semantic: KidoSemanticTokens = {
    ...createDefaultSemanticTokens(primitives),
    ...ov?.semantic,
  };

  const component: KidoComponentTokens = {
    ...DENSITY_COMPONENT_TOKENS[density],
    ...ov?.component,
    ...ov?.density?.[density],
  };

  const cssVars = tokensToCssVars(semantic, component, theme, density);

  return { primitives, semantic, component, cssVars };
}

export function tokensToCssVars(
  semantic: KidoSemanticTokens,
  component: KidoComponentTokens,
  theme: KidoTheme,
  density: KidoDensity
): Record<string, string> {
  const vars: Record<string, string> = {
    "--kido-color-scheme": theme.colorScheme,
    "--kido-density": density,
  };

  for (const [k, v] of Object.entries(semantic)) {
    vars[`--kido-${toKebab(k)}`] = v;
  }
  for (const [k, v] of Object.entries(component)) {
    vars[`--kido-comp-${toKebab(k)}`] = v;
  }
  return vars;
}

export function cssVarsToInlineStyle(cssVars: Record<string, string>): string {
  return Object.entries(cssVars)
    .map(([k, v]) => `${k}: ${v}`)
    .join("; ");
}
