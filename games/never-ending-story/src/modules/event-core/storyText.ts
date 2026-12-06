import type { Locale } from '../../lib/i18nCore.ts';
import { localizedField, localizedList } from '../../lib/localized.ts';

type Translate = (key: string) => string;

/** i18n keys in story data look like `ending.line.1.child` (a dot, no spaces). */
function maybeKey(value: string, translate: Translate): string {
  if (value.includes('.') && !value.includes(' ')) return translate(value);
  return value;
}

/**
 * Player-facing story string. English uses `fieldEn` when it is set;
 * a value that is an i18n key is translated. Thai (and a missing English
 * field) keeps the base string.
 */
export function storyField(entity: unknown, field: string, locale: Locale, translate: Translate): string {
  return maybeKey(localizedField(entity, field, locale), translate);
}

/** Same as `storyField` for a string list such as `lines` / `linesEn`. */
export function storyList(entity: unknown, field: string, locale: Locale, translate: Translate): string[] {
  return localizedList(entity, field, locale).map((value) => maybeKey(value, translate));
}
