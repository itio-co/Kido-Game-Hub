/**
 * Theme colour lookup for canvas effects.
 * The theme module owns every colour value, so effects only name CSS custom properties and read
 * their current value from the host element at runtime. canvas-confetti parses hex colours only,
 * so functional rgb() or named values are converted to hex here.
 */

/** Default pastel-friendly token order used when a caller passes no palette. */
export const DEFAULT_CONFETTI_TOKENS = ['--accent', '--mwd-spark', '--mwd-apply'] as const;

function hex2(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

/** Normalise a CSS colour string to `#rrggbb`, or null when it cannot be parsed. */
export function toHexColor(value: string): string | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v);
  if (hex) {
    const h = hex[1];
    if (h.length <= 4) return '#' + h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return '#' + h.slice(0, 6);
  }
  const rgb = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)/.exec(v);
  if (rgb) {
    const ch = (s: string) => (s.endsWith('%') ? (parseFloat(s) * 255) / 100 : parseFloat(s));
    return '#' + hex2(ch(rgb[1])) + hex2(ch(rgb[2])) + hex2(ch(rgb[3]));
  }
  return null;
}

export type StyleReader = (prop: string) => string;

/**
 * Read `tokens` (CSS custom property names) through `read`, follow one level of `var(--x)` aliases,
 * and return hex colours. Empty or unparsable tokens fall back to `fallbackTokens`, then to the
 * element's own `color`. Returns [] only when nothing resolves (caller then skips drawing).
 */
export function resolveTokenColors(read: StyleReader, tokens: readonly string[], fallbackTokens: readonly string[] = ['--accent', '--text']): string[] {
  const valueOf = (name: string, depth = 0): string => {
    const raw = (read(name) ?? '').trim();
    const alias = /^var\(\s*(--[\w-]+)/.exec(raw);
    if (alias && depth < 4) return valueOf(alias[1], depth + 1);
    return raw;
  };
  const out: string[] = [];
  for (const t of tokens) {
    const hex = toHexColor(valueOf(t));
    if (hex) out.push(hex);
  }
  if (out.length) return out;
  for (const t of fallbackTokens) {
    const hex = toHexColor(valueOf(t));
    if (hex) return [hex];
  }
  const own = toHexColor(read('color') ?? '');
  return own ? [own] : [];
}

/** Runtime reader bound to an element (empty strings when there is no DOM). */
export function styleReaderOf(el: Element | null | undefined): StyleReader {
  if (!el || typeof getComputedStyle !== 'function') return () => '';
  const cs = getComputedStyle(el);
  return (prop) => (prop.startsWith('--') ? cs.getPropertyValue(prop) : String((cs as unknown as Record<string, unknown>)[prop] ?? ''));
}

export function tokenColors(el: Element | null | undefined, tokens: readonly string[]): string[] {
  return resolveTokenColors(styleReaderOf(el), tokens);
}
