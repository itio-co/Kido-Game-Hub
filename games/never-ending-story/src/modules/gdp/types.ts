/** GDP categories shown as list tags. A proposal may omit a type. */
export const GDP_TYPES = ['minigame', 'event', 'episode', 'mode', 'system'] as const;
export type GdpType = (typeof GDP_TYPES)[number];
export const isGdpType = (v: unknown): v is GdpType =>
  typeof v === 'string' && (GDP_TYPES as readonly string[]).includes(v);
