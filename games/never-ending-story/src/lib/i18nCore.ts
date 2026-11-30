/** Locale tables, lookup, and locale detection. No Svelte runes — safe for Node tests and the Worker. */

export type Locale = 'th' | 'en';
export const LOCALES: readonly Locale[] = ['th', 'en'];

export type Vars = Record<string, string | number>;
export type Tables = Record<Locale, Record<string, string>>;

export function isLocale(value: unknown): value is Locale {
  return value === 'th' || value === 'en';
}

/**
 * `th` / `th-TH` → th. Any other language tag → en.
 * If there is no language information at all, fall back to th.
 */
export function detectLocale(nav?: { language?: string; languages?: readonly string[] } | null): Locale {
  const hints = [...(nav?.languages ?? []), nav?.language].filter(
    (item): item is string => typeof item === 'string' && item.length > 0,
  );
  if (!hints.length) return 'th';
  for (const hint of hints) {
    if (hint.toLowerCase().startsWith('th')) return 'th';
  }
  return 'en';
}

export function emptyTables(): Tables {
  return { th: {}, en: {} };
}

export function addTable(tables: Tables, locale: Locale, part: Record<string, string>): void {
  Object.assign(tables[locale], part);
}

export function lookup(tables: Tables, locale: Locale, key: string, vars?: Vars): string {
  const table = tables[locale] ?? {};
  const fallback = tables.en ?? {};
  let text = table[key] ?? fallback[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

export const GOD_LOCALE_KEY = 'nesg.god.locale';

type Translate = (key: string, vars?: Vars) => string;
let translate: Translate = (key) => key;

/** Bind the reactive app `t()` (or a test double). Until bound, `t` returns the key. */
export function bindTranslate(fn: Translate): void {
  translate = fn;
}

/** Safe to import from Node tests and non-Svelte modules. */
export function t(key: string, vars?: Vars): string {
  return translate(key, vars);
}
