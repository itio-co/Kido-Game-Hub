import type { Locale } from './i18nCore';

/** Read `field` or `fieldEn` from a catalog/flow record, according to the UI locale. */
export function localizedField(entity: unknown, field: string, locale: Locale): string {
  if (!entity || typeof entity !== 'object') return '';
  const rec = entity as Record<string, unknown>;
  if (locale === 'en') {
    const en = rec[`${field}En`];
    if (typeof en === 'string' && en) return en;
  }
  const base = rec[field];
  return typeof base === 'string' ? base : '';
}

/** Read a string list such as `hintLines` / `hintLinesEn`. */
export function localizedList(entity: unknown, field: string, locale: Locale): string[] {
  if (!entity || typeof entity !== 'object') return [];
  const rec = entity as Record<string, unknown>;
  if (locale === 'en') {
    const en = rec[`${field}En`];
    if (Array.isArray(en)) return en.filter((item): item is string => typeof item === 'string');
  }
  const base = rec[field];
  return Array.isArray(base) ? base.filter((item): item is string => typeof item === 'string') : [];
}

/** Map an onboarding step (or similar) to locale-specific title/body. */
export function localizedPair(entity: unknown, locale: Locale): { title: string; body: string } {
  return {
    title: localizedField(entity, 'title', locale),
    body: localizedField(entity, 'body', locale),
  };
}
