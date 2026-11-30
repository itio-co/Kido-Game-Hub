/** Resolve the player UI locale for a save. Pure: no storage, no DOM. */

import { detectLocale, isLocale, type Locale } from './i18nCore.ts';

/** How the current locale was chosen. Omitted on 0.7.5 writes (no flag existed yet). */
export type LocaleSource = 'auto' | 'user' | 'legacy';

export type LocaleResolution = {
  locale: Locale;
  localeSource: LocaleSource | undefined;
  persist: boolean;
  /** True when an existing save with no locale is kept as Thai. */
  migrated: boolean;
};

export function isLocaleSource(value: unknown): value is LocaleSource {
  return value === 'auto' || value === 'user' || value === 'legacy';
}

/**
 * Existing saves (a `nesg.player.v1` value is present) never auto-detect.
 * A missing locale stays `th` with source `legacy`.
 *
 * Only a genuinely new player (no save at all) uses `detectLocale`, with source `auto`.
 *
 * 0.7.5 may already have persisted `locale: 'en'` with no source, both for
 * auto-detect on an old Thai save and for a player who picked English in
 * Settings. There is no reliable pre-0.7.5 signal once that write happened
 * (difficulty and other fields were normalised in the same 0.7.5 read), so
 * this function does **not** migrate untagged `en` back to `th`.
 */
export function resolvePlayerLocale(
  input: { hasSave: boolean; locale?: unknown; localeSource?: unknown },
  nav?: { language?: string; languages?: readonly string[] } | null,
): LocaleResolution {
  const source = isLocaleSource(input.localeSource) ? input.localeSource : undefined;
  if (!input.hasSave) {
    return { locale: detectLocale(nav), localeSource: 'auto', persist: true, migrated: false };
  }

  if (!isLocale(input.locale)) {
    return { locale: 'th', localeSource: 'legacy', persist: true, migrated: true };
  }

  return { locale: input.locale, localeSource: source, persist: false, migrated: false };
}
