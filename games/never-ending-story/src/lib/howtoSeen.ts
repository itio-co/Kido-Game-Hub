/** Seen how-to rule ids, per minigame, stored on the player profile (`player.howtoSeen`). */

export type HowtoSeen = Record<string, string[]>;

const ID = /^[a-z][a-z0-9-]*$/;

/** Bad stored data is ignored field by field; never throws. */
export function parseHowtoSeen(raw: unknown): HowtoSeen {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: HowtoSeen = {};
  for (const [game, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!ID.test(game) || !Array.isArray(value)) continue;
    const ids = [...new Set(value.filter((id): id is string => typeof id === 'string' && ID.test(id)))];
    if (ids.length) out[game] = ids;
  }
  return out;
}

/** Union of rule ids per game (LINE merge: keep everything either side has seen). */
export function mergeHowtoSeen(primary: unknown, source: unknown): HowtoSeen {
  const a = parseHowtoSeen(primary);
  const b = parseHowtoSeen(source);
  const out: HowtoSeen = { ...a };
  for (const [game, ids] of Object.entries(b)) {
    out[game] = [...new Set([...(out[game] ?? []), ...ids])];
  }
  return out;
}
