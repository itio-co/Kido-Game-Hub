/**
 * GDP ids after the repo split (nes-pbac): GAME-/EVENT-/FEATURE-NNNN, where NNNN is the PR number in the matching repo
 * (itio-co/nes-gdp-game|event|feature). itio-co/nes-infra is not a GDP repo (private infra, a_god only through the infra teams). The old GDP-NNNN ids stay valid for lookups through `legacy_id`. The kind always comes
 * from the id prefix (a GDP's `type` can differ from its repo). Shared by the Worker, the God panel and the seed script.
 */
import legacy from './legacyIds.json';

export const GDP_KINDS = ['game', 'event', 'feature'] as const;
export type GdpKind = (typeof GDP_KINDS)[number];
export const isGdpKind = (v: unknown): v is GdpKind => typeof v === 'string' && (GDP_KINDS as readonly string[]).includes(v);

/** The canonical id. */
export const GDP_ID_RE = /^(?:GAME|EVENT|FEATURE)-\d{4}$/;
/** A pre-split id, still accepted by every lookup. */
export const GDP_LEGACY_ID_RE = /^GDP-\d{4}$/;
export const gdpPrefixOf = (kind: GdpKind) => kind.toUpperCase();

/** Old id -> new id for the 16 GDPs that existed at the split. Frozen: new GDPs never get a legacy id. */
export const GDP_LEGACY_MAP: Readonly<Record<string, string>> = legacy;
export const GDP_LEGACY_BY_NEW: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(GDP_LEGACY_MAP).map(([o, n]) => [n, o]));
/**
 * Event GDPs renumbered into story order (t174u; old repo renamed itio-co/nes-gdp-event-old): legacy id -> the EVENT id it had first
 * (`previous_id` in the frontmatter). Only used to move rows written with the first numbering onto the current ids.
 */
export const GDP_PREVIOUS_IDS: Readonly<Record<string, string>> = { 'GDP-0001': 'EVENT-0001', 'GDP-0008': 'EVENT-0002', 'GDP-0010': 'EVENT-0003' };

/** "GAME-0003" -> "game". Legacy ids resolve through the map; an unmapped GDP-NNNN is a game GDP. */
export function gdpKindOf(id: string): GdpKind | null {
  const m = /^(GAME|EVENT|FEATURE)-\d{4}$/.exec(id);
  if (m) return m[1].toLowerCase() as GdpKind;
  if (GDP_LEGACY_ID_RE.test(id)) { const n = GDP_LEGACY_MAP[id]; return n ? gdpKindOf(n) : 'game'; }
  return null;
}
/** Canonical id for an id the caller typed: legacy ids map to the new one, canonical ids pass, anything else is null. */
export function canonicalGdpId(id: string): string | null {
  if (GDP_ID_RE.test(id)) return id;
  if (GDP_LEGACY_ID_RE.test(id)) return GDP_LEGACY_MAP[id] ?? id;
  return null;
}
/** Either form of a GDP id. */
export const isAnyGdpId = (v: unknown): v is string => typeof v === 'string' && (GDP_ID_RE.test(v) || GDP_LEGACY_ID_RE.test(v));
/** Number part = the pull request number in the repo of its kind. */
export const gdpNumberOf = (id: string): number | null => { const m = /^(?:GAME|EVENT|FEATURE)-(\d{4})$/.exec(id); return m ? Number(m[1]) : null; };
export const gdpIdFor = (kind: GdpKind, n: number) => `${gdpPrefixOf(kind)}-${String(n).padStart(4, '0')}`;
