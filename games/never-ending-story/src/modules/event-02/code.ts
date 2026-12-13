/** Case 02 «ลิ้นชักหมายเลข 7» pure rules (EVENT-0002). No UI, no i18n runtime: usable by tests. */

/** Zodiac by the month number of the Thai month whose name holds it (GDP t188u item 59). Star id Z01–Z12 = that month number. */
export const ZODIAC = [
  { month: 1, id: 'capricorn', glyph: '♑' },
  { month: 2, id: 'aquarius', glyph: '♒' },
  { month: 3, id: 'pisces', glyph: '♓' },
  { month: 4, id: 'aries', glyph: '♈' },
  { month: 5, id: 'taurus', glyph: '♉' },
  { month: 6, id: 'gemini', glyph: '♊' },
  { month: 7, id: 'cancer', glyph: '♋' },
  { month: 8, id: 'leo', glyph: '♌' },
  { month: 9, id: 'virgo', glyph: '♍' },
  { month: 10, id: 'libra', glyph: '♎' },
  { month: 11, id: 'scorpio', glyph: '♏' },
  { month: 12, id: 'sagittarius', glyph: '♐' },
] as const;
export type Zodiac = (typeof ZODIAC)[number];

/** One play-through: rolled at event start, kept in the run save, re-rolled on replay (t186u items 53–54). */
export type Round = { page: number; zodiac: number; hour: number; seed: number };

export function starId(month: number): string {
  return 'Z' + String(month).padStart(2, '0');
}
export function zodiacOf(month: number): Zodiac {
  return ZODIAC[(((month - 1) % 12) + 12) % 12]!;
}
/** The dial shows one digit: 10 → 0, 11 → 1, 12 → 2 (t186u item 50). */
export function unitDigit(value: number): number {
  return ((value % 10) + 10) % 10;
}
/** Mulberry32, so a seed gives the same round everywhere (tests, reload). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Digit 1 = recipe page of ข้าวผัดไข่ (1–12), digit 2 = month number of the zodiac (1–12), digit 3 = hour on the old photo's clock (1–12). */
export function rollRound(seed: number): Round {
  const next = rng(seed);
  const pick = () => 1 + Math.floor(next() * 12);
  return { page: pick(), zodiac: pick(), hour: pick(), seed };
}
/** The three dial digits for a round, in order. */
export function codeOf(round: Round): [number, number, number] {
  return [unitDigit(round.page), unitDigit(round.zodiac), unitDigit(round.hour)];
}
export function codeMatches(round: Round, dial: readonly number[]): boolean {
  const want = codeOf(round);
  return dial.length === 3 && dial.every((d, i) => d === want[i]);
}
/** Clock hand angles (degrees clockwise from 12) for an hour 1–12 at :00. */
export function clockAngles(hour: number): { hour: number; minute: number } {
  return { hour: (hour % 12) * 30, minute: 0 };
}

/** Steps of the case (GDP section 6, 11 steps). Fixed order. */
export const STEPS = [
  'opening', 'grandma-ask', 'study-shelf', 'disc-front', 'disc-back', 'cabinet', 'drawer-try', 'grandma-recipe', 'stirfry', 'recipe-card',
  'dinner', 'night-sound', 'porch-mek', 'knot', 'lantern-lit', 'disc-insert', 'lantern', 'memory-1', 'memory-2', 'telescope', 'chair',
  'connecting-star', 'star-get', 'study-night', 'photo', 'dial', 'socket', 'drawer-open', 'collection', 'done',
] as const;
export type Step = (typeof STEPS)[number];
export function nextStep(step: Step): Step {
  const i = STEPS.indexOf(step);
  return STEPS[Math.min(i + 1, STEPS.length - 1)]!;
}

/** Collect Zodiac Stars (kind: collections, 12 items). */
export function collectionProgress(owned: readonly string[]): { have: number; total: 12; slots: { id: string; owned: boolean }[] } {
  const set = new Set(owned);
  const slots = ZODIAC.map((z) => ({ id: starId(z.month), owned: set.has(starId(z.month)) }));
  return { have: slots.filter((s) => s.owned).length, total: 12, slots };
}

/** Run save (device). One per play-through; a new run rolls a new round. */
export type Case02Save = { v: 1; round: Round; step: Step; /** Chosen on the event card (GDP §2.1). */ difficulty?: 'easy' | 'medium' | 'hard'; tracker: { page?: boolean; zodiac?: boolean; hour?: boolean; star?: boolean }; stars: string[]; cleared: number; /** Room the player stands in (house walk, t1111u). */ room?: Room };
export const SAVE_KEY = 'nesg.case02.v1';
export function newRun(seed: number, prev?: Case02Save | null): Case02Save {
  return { v: 1, round: rollRound(seed), step: 'opening', difficulty: prev?.difficulty ?? 'medium', tracker: {}, stars: prev?.stars ?? [], cleared: prev?.cleared ?? 0 };
}
export function readSave(raw: string | null): Case02Save | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Case02Save;
    if (s?.v !== 1 || !s.round || !STEPS.includes(s.step)) return null;
    return { ...s, stars: Array.isArray(s.stars) ? s.stars.filter((x) => /^Z(0[1-9]|1[0-2])$/.test(x)) : [] };
  } catch {
    return null;
  }
}


/** House walk (t1111u/t1118u): every scene happens in a room; moving to a scene in another room goes through the house map
 *  with the camera travelling along the plan (no warp). Grandma's room stays closed. */
export type Room = 'living' | 'kitchen' | 'study' | 'mek' | 'deck' | 'grandma';
export type RoomBox = { id: Room; floor: 1 | 2; x: number; y: number; w: number; h: number; locked?: boolean };
export const HOUSE: RoomBox[] = [
  { id: 'study', floor: 2, x: 6, y: 8, w: 28, h: 34 },
  { id: 'mek', floor: 2, x: 36, y: 8, w: 28, h: 34 },
  { id: 'deck', floor: 2, x: 66, y: 8, w: 28, h: 34 },
  { id: 'living', floor: 1, x: 6, y: 56, w: 28, h: 34 },
  { id: 'kitchen', floor: 1, x: 36, y: 56, w: 28, h: 34 },
  { id: 'grandma', floor: 1, x: 66, y: 56, w: 28, h: 34, locked: true },
];
/** Stairs between the floors (plan %): a walk that changes floor goes through here. */
export const STAIRS = { x: 20, y: 49 };
export const centreOf = (room: Room) => { const r = HOUSE.find((b) => b.id === room)!; return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
/** Plan points the walker passes from one room to another (via the stairs when the floor changes). */
export function walkPath(from: Room, to: Room): { x: number; y: number }[] {
  const a = HOUSE.find((b) => b.id === from)!, b = HOUSE.find((r) => r.id === to)!;
  return a.floor === b.floor ? [centreOf(to)] : [STAIRS, centreOf(to)];
}
const ROOM_OF: Partial<Record<Step, Room>> = {
  'grandma-ask': 'kitchen', 'study-shelf': 'study', 'disc-front': 'study', 'disc-back': 'study', cabinet: 'study', 'drawer-try': 'study',
  'grandma-recipe': 'kitchen', stirfry: 'kitchen', 'recipe-card': 'kitchen', dinner: 'kitchen',
  'night-sound': 'deck', 'porch-mek': 'deck', knot: 'deck', 'lantern-lit': 'deck', 'disc-insert': 'deck', lantern: 'deck', 'memory-1': 'deck', 'memory-2': 'deck',
  telescope: 'deck', chair: 'deck', 'connecting-star': 'deck', 'star-get': 'deck',
  'study-night': 'study', photo: 'study', dial: 'study', socket: 'study', 'drawer-open': 'study', collection: 'study',
};
/** The room a scene happens in (null = no room: opening comic, done). Telescope page 2 is Uncle Mek's room. */
export function roomOf(step: Step, page: number): Room | null {
  if (step === 'telescope' && page === 2) return 'mek';
  return ROOM_OF[step] ?? null;
}
