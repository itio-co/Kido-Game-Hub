/**
 * Core Season system (season 0.1.0): season lifecycle and calendar only.
 * A Season is a time-bounded period shared by the whole game (id, Thai/English title, Bangkok date range, accent).
 * This module knows nothing about fish or any other seasonal content: content that resets each season plugs in
 * through the seasonal-reset registry (resetItems.ts).
 */

export type LocaleText = { th: string; en: string };

export type SeasonDef = {
  id: string;
  title: LocaleText;
  /** Inclusive calendar dates in Asia/Bangkok, YYYY-MM-DD. */
  startsOn: string;
  endsOn: string;
  /** Theme accent (CSS colour) seasonal content may use. */
  accent: string;
};

export const SEASONS: readonly SeasonDef[] = [
  { id: 's1', title: { th: 'ซีซัน 1 · หน้าหนาว', en: 'Season 1 · Winter' }, startsOn: '2026-12-01', endsOn: '2027-02-28', accent: 'var(--ssn-accent-s1)' },
  { id: 's2', title: { th: 'ซีซัน 2 · หน้าร้อน', en: 'Season 2 · Summer' }, startsOn: '2027-03-01', endsOn: '2027-05-31', accent: 'var(--ssn-accent-s2)' },
];

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar day (YYYY-MM-DD) of a timestamp in Asia/Bangkok. */
export function bangkokDay(nowMs: number): string {
  return new Date(nowMs + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/** Timestamp (ms) of 00:00 Asia/Bangkok on a YYYY-MM-DD day. */
export function bangkokMidnightMs(day: string): number {
  return Date.parse(day + 'T00:00:00Z') - BANGKOK_OFFSET_MS;
}

export function seasonById(id: string): SeasonDef | null {
  return SEASONS.find((s) => s.id === id) ?? null;
}

export type SeasonPhase = 'active' | 'gap' | 'before-first';

/**
 * The current season at `nowMs`: the season whose Bangkok date range contains today (phase 'active').
 * In a gap after a season ended, the most recently ended season stays current (phase 'gap') so its content remains
 * visible until the next season starts; before the first season, the first one (phase 'before-first').
 */
export function currentSeason(nowMs: number = Date.now()): SeasonDef & { phase: SeasonPhase } {
  const day = bangkokDay(nowMs);
  const active = SEASONS.find((s) => s.startsOn <= day && day <= s.endsOn);
  if (active) return { ...active, phase: 'active' };
  const ended = SEASONS.filter((s) => s.endsOn < day).sort((a, b) => (a.endsOn < b.endsOn ? 1 : -1));
  if (ended[0]) return { ...ended[0], phase: 'gap' };
  const first = [...SEASONS].sort((a, b) => (a.startsOn < b.startsOn ? -1 : 1))[0]!;
  return { ...first, phase: 'before-first' };
}

/** The season that follows `seasonId` by start date, or null. */
export function nextSeason(seasonId: string): SeasonDef | null {
  const s = seasonById(seasonId);
  if (!s) return null;
  return [...SEASONS].filter((x) => x.startsOn > s.startsOn).sort((a, b) => (a.startsOn < b.startsOn ? -1 : 1))[0] ?? null;
}

/** Start of a season: 00:00 Bangkok on startsOn. */
export function seasonStartMs(season: SeasonDef): number {
  return bangkokMidnightMs(season.startsOn);
}

/** End of a season: 00:00 Bangkok on the day after endsOn (exclusive). */
export function seasonEndMs(season: SeasonDef): number {
  return bangkokMidnightMs(season.endsOn) + DAY_MS;
}

/**
 * Reset boundary of a season: the moment seasonal-reset items scoped to it stop being current, i.e. the start of the
 * next season (or the season end when no next season is defined).
 */
export function seasonResetMs(season: SeasonDef): number {
  const next = nextSeason(season.id);
  return next ? seasonStartMs(next) : seasonEndMs(season);
}

/** Public shape of a season for APIs. */
export function seasonPublic(season: SeasonDef, nowMs: number = Date.now()) {
  return {
    id: season.id,
    title: season.title,
    startsOn: season.startsOn,
    endsOn: season.endsOn,
    accent: season.accent,
    startsAt: seasonStartMs(season),
    endsAt: seasonEndMs(season),
    resetsAt: seasonResetMs(season),
    nextSeasonId: nextSeason(season.id)?.id ?? null,
    now: nowMs,
  };
}
