/**
 * Reactive locale for the player-facing app and God admin.
 * Components import `t` from `./i18n` (this module). Reading `t()` from a template
 * subscribes to the `$state` locale so a Settings or God switch re-renders immediately.
 */
import coreTh from '../locales/th.json';
import coreEn from '../locales/en.json';
import { addTable, bindTranslate, detectLocale, emptyTables, isLocale, lookup, type Locale, type Tables, type Vars } from './i18nCore';

const moduleLocales = import.meta.glob('../modules/*/locales/{th,en}.json', {
  eager: true,
  import: 'default',
}) as Record<string, Record<string, string>>;

function loadTables(): Tables {
  const tables = emptyTables();
  addTable(tables, 'th', coreTh as Record<string, string>);
  addTable(tables, 'en', coreEn as Record<string, string>);
  for (const [path, part] of Object.entries(moduleLocales)) {
    if (path.endsWith('/th.json')) addTable(tables, 'th', part);
    else if (path.endsWith('/en.json')) addTable(tables, 'en', part);
  }
  return tables;
}

const tables = loadTables();

let locale: Locale = $state('th');

export type { Locale, Vars };
export { detectLocale, isLocale, GOD_LOCALE_KEY } from './i18nCore';

export function getLocale(): Locale {
  return locale;
}

export function setLocale(next: Locale): void {
  locale = isLocale(next) ? next : 'th';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}

export function t(key: string, vars?: Vars): string {
  // Read `locale` so Svelte 5 tracks this call as a dependency.
  return lookup(tables, locale, key, vars);
}

bindTranslate(t);

export function tablesForTests(): Tables {
  return tables;
}
