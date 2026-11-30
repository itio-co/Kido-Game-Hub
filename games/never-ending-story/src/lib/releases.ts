/** Bundled in-game release notes. Sourced from src/data/releases.json at build time. */
import catalog from '../data/releases.json' with { type: 'json' };

export type ReleaseText = { en: string; th: string };

export type ReleaseEntry = {
  version: string;
  date: string;
  title: ReleaseText;
  body: ReleaseText;
  url: string;
};

type Catalog = { releases: ReleaseEntry[] };

const data = catalog as Catalog;

function versionKey(version: string): number[] {
  return version.split('.').map((part) => Number.parseInt(part, 10) || 0);
}

function cmpVersionDesc(a: ReleaseEntry, b: ReleaseEntry): number {
  const left = versionKey(a.version);
  const right = versionKey(b.version);
  const n = Math.max(left.length, right.length);
  for (let i = 0; i < n; i++) {
    const diff = (right[i] ?? 0) - (left[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

/** Newest first. */
export function listReleases(): ReleaseEntry[] {
  return [...data.releases].sort(cmpVersionDesc);
}

/** Prefer the player locale; fall back to English when that locale is empty. */
export function releaseText(entry: ReleaseText, locale: 'th' | 'en'): string {
  const localized = locale === 'th' ? entry.th : entry.en;
  return localized.trim() ? localized : entry.en;
}

export function formatReleaseDate(date: string, locale: 'th' | 'en'): string {
  const tag = locale === 'th' ? 'th-TH' : 'en-GB';
  return new Intl.DateTimeFormat(tag, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Bangkok',
  }).format(new Date(`${date}T12:00:00+07:00`));
}
