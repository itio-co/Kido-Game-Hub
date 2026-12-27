/**
 * Season fish catalog (season-fish 0.1.0). Pure data + lookup, no UI, no storage: usable by the Worker,
 * the client and tests. A Season is a time-bounded period shared by the whole game, with its own catalog of
 * collectible fish species. Collectible fish are NOT Meawdoku's ปลาทู lives: lives are spent during a board,
 * collectible fish are only ever added to the season album.
 */

import { currentSeason, seasonById, type LocaleText, type SeasonDef } from '../season/calendar.ts';

export type { LocaleText, SeasonDef };

export type FishRarity = 'common' | 'uncommon' | 'rare' | 'legendary';

/** Which drawn fish shape the album uses for a species (see FishIcon.svelte). */
export type FishShape = 'round' | 'flowing' | 'koi' | 'fan' | 'emperor' | 'slim' | 'angel' | 'puffer';

export type FishSpecies = {
  id: string;
  name: LocaleText;
  rarity: FishRarity;
  /** Relative chance of this species on a drop. */
  weight: number;
  shape: FishShape;
  /** Body, fin and accent colours of the drawn icon. */
  colors: { body: string; fin: string; accent: string };
};

export type SeasonMilestone = { species: number; label: LocaleText };

/** Fish content of one season: the collectible species and the album milestones. */
export type SeasonFishCatalog = { seasonId: string; species: FishSpecies[]; milestones: SeasonMilestone[] };

export const RARITY_LABEL: Record<FishRarity, LocaleText> = {
  common: { th: 'ธรรมดา', en: 'Common' },
  uncommon: { th: 'ไม่ธรรมดา', en: 'Uncommon' },
  rare: { th: 'หายาก', en: 'Rare' },
  legendary: { th: 'ตำนาน', en: 'Legendary' },
};

/** Fish catalogs per season. A season without an entry falls back to the latest earlier catalog. */
export const SEASON_FISH_CATALOGS: readonly SeasonFishCatalog[] = [
  {
    seasonId: 's1',
    species: [
      { id: 'goldfish', name: { th: 'ปลาทอง', en: 'Goldfish' }, rarity: 'common', weight: 30, shape: 'round', colors: { body: 'var(--ssn-fish-goldfish-body)', fin: 'var(--ssn-fish-goldfish-fin)', accent: 'var(--ssn-fish-goldfish-accent)' } },
      { id: 'betta', name: { th: 'ปลากัด', en: 'Betta' }, rarity: 'common', weight: 26, shape: 'flowing', colors: { body: 'var(--ssn-fish-betta-body)', fin: 'var(--ssn-fish-betta-fin)', accent: 'var(--ssn-fish-betta-accent)' } },
      { id: 'guppy', name: { th: 'ปลาหางนกยูง', en: 'Guppy' }, rarity: 'common', weight: 22, shape: 'fan', colors: { body: 'var(--ssn-fish-guppy-body)', fin: 'var(--ssn-fish-guppy-fin)', accent: 'var(--ssn-fish-guppy-accent)' } },
      { id: 'platy', name: { th: 'ปลาสอด', en: 'Platy' }, rarity: 'common', weight: 18, shape: 'slim', colors: { body: 'var(--ssn-fish-platy-body)', fin: 'var(--ssn-fish-platy-fin)', accent: 'var(--ssn-fish-platy-accent)' } },
      { id: 'koi', name: { th: 'ปลาคาร์ฟ', en: 'Koi' }, rarity: 'uncommon', weight: 12, shape: 'koi', colors: { body: 'var(--ssn-fish-koi-body)', fin: 'var(--ssn-fish-koi-fin)', accent: 'var(--ssn-fish-koi-accent)' } },
      { id: 'angelfish', name: { th: 'ปลาเทวดา', en: 'Angelfish' }, rarity: 'uncommon', weight: 8, shape: 'angel', colors: { body: 'var(--ssn-fish-angelfish-body)', fin: 'var(--ssn-fish-angelfish-fin)', accent: 'var(--ssn-fish-angelfish-accent)' } },
      { id: 'puffer', name: { th: 'ปลาปักเป้า', en: 'Pufferfish' }, rarity: 'rare', weight: 4, shape: 'puffer', colors: { body: 'var(--ssn-fish-puffer-body)', fin: 'var(--ssn-fish-puffer-fin)', accent: 'var(--ssn-fish-puffer-accent)' } },
      { id: 'emperor-koi', name: { th: 'ปลาคราฟจักรพรรดิ', en: 'Emperor Koi' }, rarity: 'legendary', weight: 2, shape: 'emperor', colors: { body: 'var(--ssn-fish-emperor-koi-body)', fin: 'var(--ssn-fish-emperor-koi-fin)', accent: 'var(--ssn-fish-emperor-koi-accent)' } },
    ],
    milestones: [
      { species: 3, label: { th: 'นักตกปลามือใหม่', en: 'Rookie angler' } },
      { species: 6, label: { th: 'คนรักปลา', en: 'Fish friend' } },
      { species: 8, label: { th: 'ครบทุกชนิดในซีซัน', en: 'Season complete' } },
    ],
  },
];

/** A season together with its fish catalog: what the album and rewards work with. */
export type FishSeason = SeasonDef & { species: FishSpecies[]; milestones: SeasonMilestone[] };

export function fishCatalogFor(seasonId: string): SeasonFishCatalog {
  const own = SEASON_FISH_CATALOGS.find((c) => c.seasonId === seasonId);
  if (own) return own;
  return SEASON_FISH_CATALOGS[SEASON_FISH_CATALOGS.length - 1]!;
}

export function fishSeason(season: SeasonDef): FishSeason {
  const c = fishCatalogFor(season.id);
  return { id: season.id, title: season.title, startsOn: season.startsOn, endsOn: season.endsOn, accent: season.accent, species: c.species, milestones: c.milestones };
}

/** The fish season of the current core season (seasonal-reset: a new current season means a fresh album). */
export function currentFishSeason(nowMs: number = Date.now()): FishSeason {
  return fishSeason(currentSeason(nowMs));
}

export function fishSeasonById(id: string): FishSeason | null {
  const s = seasonById(id);
  return s ? fishSeason(s) : null;
}

export function speciesOf(season: FishSeason, id: string): FishSpecies | null {
  return season.species.find((s) => s.id === id) ?? null;
}

/** Public shape of the fish season for the API. */
export function fishSeasonPublic(season: FishSeason) {
  return {
    id: season.id,
    title: season.title,
    startsOn: season.startsOn,
    endsOn: season.endsOn,
    accent: season.accent,
    species: season.species.map((s) => ({ id: s.id, name: s.name, rarity: s.rarity, weight: s.weight, shape: s.shape, colors: s.colors })),
    milestones: season.milestones,
  };
}
