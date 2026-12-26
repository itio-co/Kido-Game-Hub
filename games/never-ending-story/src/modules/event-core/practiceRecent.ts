/**
 * Practice list ("มุมฝึกเล่น") sorted by most recently played (event-core 1.11.0).
 *
 * Each time a card is opened from the practice list, `recordPracticePlay` stores `Date.now()` for that card's
 * `slug` (unique per card: the two «ผัดกับย่า» cards are `flow/practice/stirfry` and
 * `flow/practice/stirfry-grandma`, and the future placeholders share `game: 'ex'`). The map lives in its own
 * localStorage key through the app storage adapter, so the synced player save is untouched.
 *
 * Fallback for plays made before this update: the save's `seen` list holds the practice slugs in the order the
 * player first opened them from the menu. A seen slug without a timestamp gets a small rank (its position + 1),
 * which is always older than a real timestamp, so those games sort above never-played games, in first-open order.
 */

export const PRACTICE_RECENT_KEY = 'nes.practice.recent.v1';

/** slug -> last-played time in ms (or a small fallback rank). */
export type RecentPlays = Record<string, number>;

export type RecentStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** Keep only slug -> positive finite number entries. Anything else is dropped. */
export function cleanRecentPlays(value: unknown): RecentPlays {
  const out: RecentPlays = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [slug, at] of Object.entries(value as Record<string, unknown>)) {
    if (slug && validTime(at)) out[slug] = at;
  }
  return out;
}

/** Read the stored map. Missing, corrupted or unavailable storage reads as empty. */
export function readRecentPlays(storage: RecentStorage | null | undefined): RecentPlays {
  try {
    const raw = storage?.getItem(PRACTICE_RECENT_KEY);
    if (!raw) return {};
    return cleanRecentPlays(JSON.parse(raw));
  } catch {
    return {};
  }
}

/** Store `now` as the last-played time of `slug`. Returns the updated map; never throws. */
export function recordPracticePlay(storage: RecentStorage | null | undefined, slug: string, now: number = Date.now()): RecentPlays {
  const map = readRecentPlays(storage);
  if (!slug || !validTime(now)) return map;
  map[slug] = now;
  try {
    storage?.setItem(PRACTICE_RECENT_KEY, JSON.stringify(map));
  } catch {
    // Storage full or blocked: the list simply keeps its previous order.
  }
  return map;
}

/** Add first-open ranks from the save's `seen` list for slugs that have no recorded timestamp. */
export function withSeenFallback(recent: RecentPlays, seen: readonly string[] | null | undefined): RecentPlays {
  const out: RecentPlays = { ...cleanRecentPlays(recent) };
  if (!Array.isArray(seen)) return out;
  seen.forEach((slug, index) => {
    if (typeof slug === 'string' && slug && out[slug] === undefined) out[slug] = index + 1;
  });
  return out;
}

/**
 * Played cards first, most recent at the top; cards never played keep their original relative order below them.
 * Stable for equal timestamps. Does not mutate `cards`.
 */
export function sortByRecentPlay<T extends { slug: string }>(cards: readonly T[], recent: RecentPlays): T[] {
  const at = (card: T): number | undefined => {
    const value = recent?.[card.slug];
    return validTime(value) ? value : undefined;
  };
  return cards
    .map((card, index) => ({ card, index, at: at(card) }))
    .sort((a, b) => {
      if (a.at !== undefined && b.at !== undefined) return b.at - a.at || a.index - b.index;
      if (a.at !== undefined) return -1;
      if (b.at !== undefined) return 1;
      return a.index - b.index;
    })
    .map((entry) => entry.card);
}
