/** Short relative age for admin lists ("5 นาที" / "5 min"). Older than 30 days: null, so the caller shows the full date. */
export type RelUnit = 'now' | 'min' | 'hour' | 'day';
export function relAge(ms: unknown, now: number): { unit: RelUnit; n: number } | null {
  if (typeof ms !== 'number' || !(ms > 0)) return null;
  const s = Math.max(0, (now - ms) / 1000);
  if (s < 60) return { unit: 'now', n: 0 };
  if (s < 3600) return { unit: 'min', n: Math.floor(s / 60) };
  if (s < 86400) return { unit: 'hour', n: Math.floor(s / 3600) };
  if (s < 30 * 86400) return { unit: 'day', n: Math.floor(s / 86400) };
  return null;
}
