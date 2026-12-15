/**
 * nes-world/0.1: the shared world library. One YAML-LD file per character, place (house with rooms), prop and style.
 * Pure types and constants; no I/O. Case files (nes-case/0.1) refer to these entities by id.
 *
 * Hierarchy (an id is the path of its parents, so "same room" and "same house" are readable from the id):
 *   house   place/<house>
 *   room    place/<house>/<room>
 *   variant place/<house>/<room>/<variant>              a state of the room (time of day, who is in it)
 *   view    place/<house>/<room>/<variant>/<view>       a camera angle; lists the asset files
 *   character/<id>/<variant>/<view>   and   prop/<id>/<variant>/<view>   follow the same variant > view > asset shape.
 */
export const WORLD_SCHEMA = 'nes-world/0.1';

export const ENTITY_TYPES = ['character', 'place', 'prop', 'style'] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

/** Each top-level file kind, the id prefix it must use and the folder it lives in. */
export const TOP_KINDS = { character: 'characters', house: 'places', prop: 'props', style: 'styles' } as const;
export const KIND_PREFIX: Record<string, EntityType> = { character: 'character', house: 'place', prop: 'prop', style: 'style' };

/** Lower-case segments joined by "/": character/grandma-mali, place/grandma-house/study/library/frontal. */
export const WORLD_ID = /^(character|place|prop|style)\/[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)*$/;

export const PROMPT_SOURCES = ['original', 'reconstructed'] as const;
export const ASSET_TYPES = ['image', 'model', 'reference'] as const;
export const ASSET_ORIGINS = ['ai-image', 'tripo', 'meshy', 'blender', 'crop', 'composite'] as const;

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
};
export type Asset = {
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
  generation?: Generation;
  notes?: string;
};
export type Node = {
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
  assets?: Asset[];
  variants?: Node[];
  views?: Node[];
  rooms?: Node[];
  illustrations?: Node[];
  [k: string]: unknown;
};
export type WorldFile = { path: string; doc: unknown };
export type Issue = { level: 'error' | 'warning'; path: string; message: string };
