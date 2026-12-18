/**
 * Playgrounds registry (nes-admin-playgrounds-menu): static demo / playground pages served under the NES app base
 * (e.g. /never/playgrounds/<id>/) and listed on the God-only Admin page #/playgrounds.
 *
 * Adding a playground = add one object to PLAYGROUNDS (and ship its files under dist/<href>/ at build time).
 * Pure logic, no UI and no i18n runtime, so tests can use it directly.
 */

export type PlaygroundEntry = {
  /** Stable id, used in test ids and the default folder name. */
  id: string;
  /** Display name (same in every locale, usually a product name). */
  name: string;
  /** Locale key of the short description (strings live in the god locales th/en). */
  descriptionKey: string;
  /** Path relative to the app base, e.g. 'playgrounds/kido-ui/'. Absolute http(s) URLs are allowed too. */
  href: string;
  /** Optional small label, e.g. 'Demo', 'Lab'. */
  badge?: string;
  /** Open in a new tab (default true, so the Admin stays open). */
  openInNewTab?: boolean;
  /** Only listed for God sessions (default true). */
  godOnly?: boolean;
};

export const PLAYGROUNDS: readonly PlaygroundEntry[] = [
  {
    id: 'kido-ui',
    name: 'Kido UI Playground',
    descriptionKey: 'god.playgrounds.kidoUi.desc',
    href: 'playgrounds/kido-ui/',
    badge: 'Demo',
    openInNewTab: true,
    godOnly: true,
  },
];

/** Entries visible to the current viewer. */
export function visiblePlaygrounds(entries: readonly PlaygroundEntry[], isGod: boolean): PlaygroundEntry[] {
  return entries.filter((e) => isGod || e.godOnly === false);
}

/**
 * Resolve an entry href against the app base ('/never', '/dev/never', ...).
 * Absolute http(s) URLs and root-absolute paths are returned unchanged.
 */
export function playgroundHref(entry: Pick<PlaygroundEntry, 'href'>, base: string): string {
  const href = entry.href.trim();
  if (/^https?:\/\//i.test(href) || href.startsWith('/')) return href;
  const b = (base || '/').replace(/\/+$/, '');
  return b + '/' + href.replace(/^\.\//, '').replace(/^\/+/, '');
}

export function playgroundTarget(entry: PlaygroundEntry): '_blank' | '_self' {
  return entry.openInNewTab === false ? '_self' : '_blank';
}
