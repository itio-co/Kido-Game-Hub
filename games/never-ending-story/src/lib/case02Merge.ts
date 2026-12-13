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
