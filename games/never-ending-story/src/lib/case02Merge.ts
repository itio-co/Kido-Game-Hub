/** Case 02 (event-02) run save nesg.case02.v1 is a synced state key; no imports so the Worker and tests can use it. */
/** LINE merge of two synced run saves (lineMerge): keep the primary's run, union the zodiac stars, keep the higher clear count. */
export function mergeCase02Save(primary: unknown, source: unknown): unknown {
  const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const p = obj(primary), q = obj(source);
  if (!Object.keys(p).length) return Object.keys(q).length ? q : null;
  if (!Object.keys(q).length) return p;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  return { ...p, stars: [...new Set([...list(p.stars), ...list(q.stars)])], cleared: Math.max(Number(p.cleared) || 0, Number(q.cleared) || 0) };
}
/** t1117u: Case 02 counts as finished (event picker «ไขแล้ว · เล่นซ้ำได้», «จบคดี 02») once its synced run save has cleared > 0. */
export function case02Cleared(raw: string | null | undefined): boolean {
  try { const v = raw ? JSON.parse(raw) : null; return !!v && typeof v === 'object' && (Number((v as Record<string, unknown>).cleared) || 0) > 0; } catch { return false; }
}

/** nes-god-event-detail: Case 02 steps in play order (same list as event-02 code.ts STEPS; checked by tests/godEventsCatalog). */
export const CASE02_STEPS = [
  'opening', 'grandma-ask', 'study-shelf', 'disc-front', 'disc-back', 'cabinet', 'drawer-try', 'grandma-recipe', 'stirfry', 'recipe-card',
  'dinner', 'night-sound', 'porch-mek', 'knot', 'lantern-lit', 'disc-insert', 'lantern', 'memory-1', 'memory-2', 'telescope', 'chair',
  'connecting-star', 'star-get', 'study-night', 'photo', 'dial', 'socket', 'drawer-open', 'collection', 'done',
] as const;

/** Case 02 run save (nesg.case02.v1) → the player_events body PUT to events/case-02, the same shape Case 01 sends.
 * progress.reached = index of the furthest step in CASE02_STEPS (a cleared run counts as done, even on a replay).
 * null when there is no valid run save. */
export function case02EventBody(raw: unknown): { status: 'started' | 'completed'; progress: Record<string, unknown> } | null {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!s || s.v !== 1 || typeof s.step !== 'string') return null;
  const at = (CASE02_STEPS as readonly string[]).indexOf(s.step);
  if (at < 0) return null;
  const cleared = Number(s.cleared) || 0;
  const completed = cleared > 0 || s.step === 'done';
  const stars = Array.isArray(s.stars) ? s.stars.length : 0;
  return {
    status: completed ? 'completed' : 'started',
    progress: { step: s.step, reached: completed ? CASE02_STEPS.length - 1 : at, cleared, stars, difficulty: typeof s.difficulty === 'string' ? s.difficulty : null },
  };
}
