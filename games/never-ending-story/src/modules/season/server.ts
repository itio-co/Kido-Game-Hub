/**
 * Core season API (season 0.1.0): GET /api/season/current returns the current season, its reset boundary and the
 * registered seasonal-reset items. Public, no player data. Seasonal content APIs (e.g. /api/season/fish/*) belong to
 * the modules that own that content.
 */
import { currentSeason, seasonPublic } from './calendar.ts';
import { resetBoundary } from './resetItems.ts';
import { discoverSeasonalResetItems } from './discover.ts';

export function seasonApi(path: string, method: string, nowMs: number = Date.now()): Response | null {
  if (path !== '/season/current') return null;
  if (method !== 'GET') return new Response(JSON.stringify({ ok: false, error: 'method' }), { status: 405, headers: { 'content-type': 'application/json; charset=utf-8' } });
  const season = currentSeason(nowMs);
  return new Response(JSON.stringify({
    ok: true,
    season: { ...seasonPublic(season, nowMs), phase: season.phase },
    reset: resetBoundary(nowMs),
    resetItems: discoverSeasonalResetItems().map((i) => ({ id: i.id, owner: i.owner, label: i.label })),
  }), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}
