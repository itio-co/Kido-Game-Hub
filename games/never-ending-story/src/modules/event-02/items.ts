/** Case 02 item catalog: Grandpa's star disc and the 12 zodiac stars (collection zodiac-stars). Identities live in items.json. */
import { registerCollections, registerItems, registerKinds, type Item, type ItemKindRecord } from '../item';
import kinds from './kinds.json' with { type: 'json' };
import catalog from './items.json' with { type: 'json' };
import collections from './collections.json' with { type: 'json' };

registerKinds(kinds as ItemKindRecord[]);
registerCollections(collections);
registerItems(catalog as Item[]);

export const DISC_SLUG = 'case02-star-disc';
export const ZODIAC_COLLECTION = 'zodiac-stars';
/** Bag slug of the zodiac star for a month 1-12 (Z01-Z12). */
export function starSlug(month: number): string {
  return 'zodiac-star-z' + String(month).padStart(2, '0');
}
export const ZODIAC_STAR_SLUGS: readonly string[] = Array.from({ length: 12 }, (_, i) => starSlug(i + 1));
/** Library entry id of Grandma's recipe book gift. */
export const RECIPE_BOOK_ID = 'case02-recipe-book';
