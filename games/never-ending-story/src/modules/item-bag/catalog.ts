/**
 * Helper (consumable) item catalog for the shared bag (item-bag 0.1.0).
 * Pure data + registry: usable by the Worker, the client and tests. A new helper (undo, extra life, ...)
 * is added by calling registerHelper() with its own definition; nothing else in the bag changes.
 */

export type Localized = { th: string; en: string };

export type HelperGame = {
  /** Minigame module id, e.g. 'meawdoku'. */
  id: string;
  title: Localized;
};

export type HelperItem = {
  /** Stable kebab-case id; also the item-catalog slug and the D1 item_id. */
  id: string;
  /** What the helper does. Minigames ask the bag for a helper by effect, so a future helper plugs in by effect. */
  effect: 'hint' | 'undo' | 'extra-life' | (string & {});
  icon: string;
  title: Localized;
  description: Localized;
  /** Minigames that can spend this helper (shown in the bag tab). */
  games: HelperGame[];
  /** One-time welcome amount granted by the server the first time the player opens the bag (0 = none). */
  starter: number;
};

export const HINT_BULB = 'hint-bulb';

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const helpers: HelperItem[] = [];

export function registerHelper(def: HelperItem): void {
  if (!ID_RE.test(def.id)) throw new Error(`helper id must be kebab-case: ${def.id}`);
  const i = helpers.findIndex((h) => h.id === def.id);
  if (i >= 0) helpers.splice(i, 1, { ...def });
  else helpers.push({ ...def });
}

export function listHelpers(): readonly HelperItem[] {
  return helpers;
}

export function helperById(id: string): HelperItem | undefined {
  return helpers.find((h) => h.id === id);
}

/** Helpers that provide an effect (e.g. 'hint'), in registration order. */
export function helpersForEffect(effect: string): HelperItem[] {
  return helpers.filter((h) => h.effect === effect);
}

export function helperTitle(h: HelperItem, locale: 'th' | 'en' = 'th'): string {
  return locale === 'en' ? h.title.en : h.title.th;
}

registerHelper({
  id: HINT_BULB,
  effect: 'hint',
  icon: 'items/hint-bulb.png',
  title: { th: 'หลอดไฟคำใบ้', en: 'Hint Bulb' },
  description: {
    th: 'ไอเทมตัวช่วยที่ใช้แล้วหมดไป ใช้ได้เมื่อคำใบ้ฟรีของกระดานหมดแล้ว กดปุ่มคำใบ้เพื่อใช้หลอดไฟ 1 หลอด แล้วได้คำใบ้เพิ่ม 1 ครั้ง',
    en: 'A consumable helper. When the free hints of a board run out, tap the hint button to spend 1 Hint Bulb for one extra hint.',
  },
  games: [
    { id: 'meawdoku', title: { th: 'Meawdoku', en: 'Meawdoku' } },
    { id: 'sudoku', title: { th: 'ซูโดกุ', en: 'Sudoku' } },
  ],
  starter: 3,
});

/** Item kind of every helper (stackable). Lives here because catalog files may hold Thai catalog text. */
export const HELPER_KIND = {
  id: '3a7d9c52-6e41-4b8a-9f0d-2c5e8b1a7d64',
  kind: 'item-kind',
  title: 'ตัวช่วย',
  titleEn: 'Helper',
  slug: 'helper',
  icon: 'items/hint-bulb.png',
  stackable: true,
} as const;
