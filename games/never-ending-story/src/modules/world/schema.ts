/**
 * nes-world/0.1: the shared world library. One YAML-LD file per character, place (house with rooms), prop, style and shot set.
 * Pure types and constants; no I/O. Case files (nes-case/0.1) refer to these entities by id.
 *
 * Hierarchy (an id is the path of its parents, so "same room" and "same house" are readable from the id):
 *   house   place/<house>
 *   room    place/<house>/<room>
 *   variant place/<house>/<room>/<variant>              a state of the room: time of day / lighting, prop states (no people)
 *   view    place/<house>/<room>/<variant>/<view>       a camera angle; lists the asset files; carries floorPlan {floor,x,y,facing}
 *   character/<id>/<variant>/<view>   and   prop/<id>/<variant>/<view>   follow the same variant > view > asset shape.
 *   character/<id>/sprite/<pose>-<expression>-<angle>-<lighting>   a transparent character cut-out
 *   shot/<case>/<name>                                  a composition: one room view (plate) + character sprites + prop overlays
 */
export const WORLD_SCHEMA = 'nes-world/0.1';

export const ENTITY_TYPES = ['character', 'place', 'prop', 'style', 'shot'] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

/** Each top-level file kind, the id prefix it must use and the folder it lives in. */
export const TOP_KINDS = { character: 'characters', house: 'places', prop: 'props', style: 'styles', shotset: 'shots' } as const;
export const KIND_PREFIX: Record<string, EntityType> = { character: 'character', house: 'place', prop: 'prop', style: 'style', shotset: 'shot' };

/** Lower-case segments joined by "/": character/grandma-mali, place/grandma-house/study/library/frontal. */
export const WORLD_ID = /^(character|place|prop|style|shot)\/[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)*$/;

export const PROMPT_SOURCES = ['original', 'reconstructed'] as const;
export const ASSET_TYPES = ['image', 'model', 'reference', 'sprite'] as const;
export const ASSET_ORIGINS = ['ai-image', 'tripo', 'meshy', 'blender', 'crop', 'composite'] as const;

/** Times of day / lighting used by the coverage matrix of rooms (a variant state.time maps onto one of these). */
export const TIMES = ['day', 'afternoon', 'evening', 'night'] as const;
export const TIME_ALIASES: Record<string, string> = { yesterday: 'day', past: 'day' };
/** Turnaround angles of a character sprite. */
export const SPRITE_ANGLES = ['front', 'side', 'back', 'three-quarter'] as const;
export const SPRITE_LIGHTING = ['day', 'night'] as const;

/** Where a room camera stands and looks, on the floor plan of its house. */
export type FloorPlanCamera = {
  floor: number;
  /** Percent of the floor-plan image, same space as room.plan (x to the right, y down). */
  x: number;
  y: number;
  /** Degrees clockwise from the top of the plan image: 0 = up, 90 = right, 180 = down, 270 = left. */
  facing: number;
  /** How the numbers were found. */
  source?: string;
};

export type Text = { th: string; en?: string };
export type Generation = {
  /** id of a style entity; its prompt and negative are prepended. */
  style?: string;
  prompt?: string;
  negative?: string;
  /** original = the prompt that made the picture; reconstructed = written afterwards from the picture. */
  promptSource?: (typeof PROMPT_SOURCES)[number];
  model?: string;
  seed?: number | string;
  /** Where the original prompt is kept, when it is a file. */
  source?: string;
  /** View / illustration / sprite ids whose pictures were, or should be, fed in as reference images. */
  references?: string[];
};
/** Canon status. Absent = canon. canon: false marks art that contradicts the canon; needsRegen: true asks for a new picture. */
export type Canon = { canon?: boolean; needsRegen?: boolean; note?: string };
/** A legacy baked picture that has people painted into the background and must be split into a plate and sprites. */
export type Composite = { composite?: 'legacy'; needsSplit?: boolean };
export type Asset = Canon & Composite & {
  /** Project-relative path (public/img/..., public/models/..., assets-src/...). */
  file?: string;
  type?: (typeof ASSET_TYPES)[number];
  size?: string;
  origin?: (typeof ASSET_ORIGINS)[number];
  /** Input picture of an image-to-3D run, or of a crop. */
  reference?: string;
  /** Source pack folder under assets-src/. */
  source?: string;
  /** A crop of another file: percent or pixel box. */
  from?: string;
  crop?: { x: number; y: number; w: number; h: number; unit?: 'percent' | 'px' };
  /** A link to a view or illustration that owns the file (the file is listed once, at its home). */
  ref?: string;
  /** Approved source picture that other pictures are regenerated from. */
  canonical?: boolean;
  /**
   * world 0.1.1 publish split: false keeps a file under public/ out of the player build (God-only, served from the
   * private R2 bucket after release). Absent = published for files under public/. Files outside public/ are never published.
   */
  published?: boolean;
  generation?: Generation;
  notes?: string;
};
/** One entry of an entity's reference set: a picture tagged by angle and time of day. */
export type ReferenceEntry = { ref: string; angle?: string; time?: string; canonical?: boolean; note?: string };
export type Node = Canon & Composite & {
  id: string;
  kind: string;
  name?: Text;
  aliases?: string[];
  properties?: Record<string, unknown>;
  visual?: { summary?: string; must?: string[]; never?: string[] };
  generation?: Generation;
  notes?: string;
  depicts?: string[];
  setting?: string;
  state?: Record<string, unknown>;
  camera?: string;
  floorPlan?: FloorPlanCamera;
  canonical?: boolean;
  references?: ReferenceEntry[];
  assets?: Asset[];
  variants?: Node[];
  views?: Node[];
  rooms?: Node[];
  illustrations?: Node[];
  sprites?: Node[];
  shots?: Node[];
  [k: string]: unknown;
};
export type WorldFile = { path: string; doc: unknown };
export type Issue = { level: 'error' | 'warning'; path: string; message: string };
