/** Category stock photos used when a typist quote has no author portrait. */
import catalog from './stock/catalog.json' with { type: 'json' };
import titles from './stock/titles.json' with { type: 'json' };

export type StockPhoto = {
  id: string;
  file: string;
  sourceUrl: string;
  photographer: string;
  license: string;
  licenseUrl: string;
  source?: string;
  title?: string;
};

const CATALOG = catalog as Record<string, StockPhoto[]>;
const TITLES = titles as Record<string, string>;

/** Map a lesson title, including numbered continuations like "General Wisdoms #2", to a stock pack slug. */
export function stockCategoryKey(title: string): string {
  const base = title.trim().replace(/\s+#\d+\s*$/, '');
  for (const [slug, name] of Object.entries(TITLES)) {
    if (name === base) return slug;
  }
  return slugify(base);
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/c\+\+/g, 'cpp')
    .replace(/c#/g, 'csharp')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function stockPhotosFor(categoryTitle: string): readonly StockPhoto[] {
  return CATALOG[stockCategoryKey(categoryTitle)] ?? [];
}

/**
 * Pick a stock photo from the category pack.
 * The same `roll` always yields the same photo; a new roll (for example on restart) may change it.
 */
export function pickStockPhoto(categoryTitle: string, roll: number): StockPhoto | null {
  const list = stockPhotosFor(categoryTitle);
  if (!list.length) return null;
  const i = Math.abs(roll | 0) % list.length;
  return list[i] ?? null;
}

export const stockCategoryTitles: Readonly<Record<string, string>> = TITLES;
export const stockCatalog: Readonly<Record<string, readonly StockPhoto[]>> = CATALOG;
