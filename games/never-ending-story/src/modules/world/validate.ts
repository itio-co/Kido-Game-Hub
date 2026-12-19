import { ASSET_ORIGINS, ASSET_TYPES, KIND_PREFIX, PROMPT_SOURCES, SPRITE_ANGLES, SPRITE_LIGHTING, TIME_ALIASES, TIMES, TOP_KINDS, WORLD_ID, WORLD_SCHEMA, type Asset, type Canon, type Composite, type Generation, type Issue, type Node, type ReferenceEntry, type WorldFile } from './schema.ts';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** One node of the library (entity, room, variant, view or illustration) with the path of its parents. */
export type Entry = { id: string; kind: string; node: Node; file: string; chain: Node[]; owner: string };
/** One asset with the nodes above it, used to compose its generation prompt. */
export type AssetEntry = { asset: Asset; ownerId: string; index: number; path: string; chain: Node[]; file: string; top: string };
export type WorldIndex = { entries: Map<string, Entry>; assets: AssetEntry[]; files: Map<string, string>; styles: Map<string, Node> };
export type PromptStatus = 'original' | 'reconstructed' | 'derived' | 'missing';

const NESTED = ['rooms', 'illustrations', 'variants', 'views', 'sprites', 'shots'] as const;
/** Kinds whose assets count towards "this entity has assets but no gen prompt". */
const OWNER_KINDS = new Set(['character', 'house', 'room', 'prop', 'illustration', 'sprite']);

/** Walk every file once: entries by id, assets with their ancestors, file path -> asset path. Pure; never throws. */
export function indexWorld(files: WorldFile[]): WorldIndex {
  const entries = new Map<string, Entry>();
  const assets: AssetEntry[] = [];
  const fileMap = new Map<string, string>();
  const styles = new Map<string, Node>();
  const visit = (node: unknown, chain: Node[], file: string, owner: string): void => {
    if (!isObj(node) || !isStr(node.id)) return;
    const n = node as Node;
    const nextOwner = OWNER_KINDS.has(n.kind) ? n.id : owner;
    const here = [...chain, n];
    if (!entries.has(n.id)) entries.set(n.id, { id: n.id, kind: String(n.kind), node: n, file, chain: here, owner: nextOwner });
    if (n.kind === 'style') styles.set(n.id, n);
    if (Array.isArray(n.assets)) {
      n.assets.forEach((a, index) => {
        if (!isObj(a)) return;
        const p = n.id + '.assets[' + index + ']';
        assets.push({ asset: a as Asset, ownerId: n.id, index, path: p, chain: here, file, top: nextOwner });
        const f = (a as Asset).file;
        if (isStr(f) && !fileMap.has(f)) fileMap.set(f, p);
      });
    }
    for (const key of NESTED) if (Array.isArray(n[key])) (n[key] as unknown[]).forEach((c) => visit(c, here, file, nextOwner));
  };
  for (const f of files) visit(f.doc, [], f.path, '');
  return { entries, assets, files: fileMap, styles };
}

export const hasId = (w: WorldIndex, id: unknown): boolean => typeof id === 'string' && w.entries.has(id);
export const kindOf = (w: WorldIndex, id: string): string | undefined => w.entries.get(id)?.kind;
/** True when this project-relative path is catalogued as an asset file. */
export const hasFile = (w: WorldIndex, file: string): boolean => w.files.has(file);
/** The IRI an id has once the @base of the shared context is applied. */
export const iri = (id: string, base: string): string => base + id;

/** First picture file of a view or illustration (a linked asset is followed once). */
export function viewFile(w: WorldIndex, id: string): string | null {
  const seen = new Set<string>();
  const go = (vid: string): string | null => {
    if (seen.has(vid)) return null;
    seen.add(vid);
    const e = w.entries.get(vid);
    if (!e) return null;
    for (const a of e.node.assets ?? []) {
      if (isStr(a.ref)) { const r = go(a.ref); if (r) return r; }
      else if (isStr(a.file) && (a.type ?? 'image') === 'image') return a.file;
    }
    return null;
  };
  return go(id);
}

/** Style prompt first, then every generation.prompt from the entity down to the asset. */
export function composeGeneration(w: WorldIndex, a: AssetEntry): { prompt: string; negative: string; source: PromptStatus } {
  const levels: Generation[] = [...a.chain.map((n) => n.generation), a.asset.generation].filter(isObj) as Generation[];
  const styleId = levels.find((g) => isStr(g.style))?.style;
  const style = styleId ? w.styles.get(styleId)?.generation : undefined;
  const parts = levels.filter((g) => isStr(g.prompt));
  const prompt = [style?.prompt, ...parts.map((g) => g.prompt)].filter(isStr).join(' ');
  const negative = [style?.negative, ...levels.map((g) => g.negative)].filter(isStr).join(', ');
  const derived = isStr(a.asset.reference) || isStr(a.asset.from) || a.asset.type === 'reference' || a.asset.origin === 'crop' || a.asset.type === 'model';
  let source: PromptStatus;
  if (!parts.length) source = derived ? 'derived' : 'missing';
  else source = parts.every((g) => g.promptSource === 'original') ? 'original' : 'reconstructed';
  return { prompt, negative, source };
}

export type WorldStats = { characters: number; houses: number; rooms: number; variants: number; views: number; illustrations: number; props: number; styles: number; assets: number; links: number; derived: number; byStatus: Record<PromptStatus, number>; missing: string[] };
export function worldStats(w: WorldIndex): WorldStats {
  const count = (k: string) => [...w.entries.values()].filter((e) => e.kind === k).length;
  const own = w.assets.filter((a) => !isStr(a.asset.ref));
  const byStatus: Record<PromptStatus, number> = { original: 0, reconstructed: 0, derived: 0, missing: 0 };
  const missing: string[] = [];
  for (const a of own) { const s = composeGeneration(w, a).source; byStatus[s]++; if (s === 'missing') missing.push(a.path + ' (' + (a.asset.file ?? '') + ')'); }
  return { characters: count('character'), houses: count('house'), rooms: count('room'), variants: count('variant'), views: count('view'), illustrations: count('illustration'), props: count('prop'), styles: count('style'), assets: own.length, links: w.assets.length - own.length, derived: own.filter((a) => isStr(a.asset.reference) || isStr(a.asset.from) || a.asset.type === 'reference' || a.asset.origin === 'crop' || a.asset.type === 'model').length, byStatus, missing };
}

/**
 * Validate the whole library. Never throws.
 * options.assetExists(path) says whether a project-relative file is on disk; without it the existence check is skipped.
 */
export function validateWorld(files: WorldFile[], options: { assetExists?: (path: string) => boolean } = {}): Issue[] {
  const out: Issue[] = [];
  const err = (path: string, message: string) => out.push({ level: 'error', path, message });
  const warn = (path: string, message: string) => out.push({ level: 'warning', path, message });
  const w = indexWorld(files);

  // ids: unique, well formed, prefixed by the parent
  const seen = new Set<string>();
  const checkNode = (node: unknown, parent: Node | null, file: string, where: string): void => {
    if (!isObj(node)) { err(where, 'must be a mapping'); return; }
    const n = node as Node;
    if (!isStr(n.id)) { err(where, 'missing id'); return; }
    if (!WORLD_ID.test(n.id)) err(n.id, 'id must be lower-case segments joined by "/" starting with character/, place/, prop/ or style/');
    if (seen.has(n.id)) err(n.id, 'duplicate id'); else seen.add(n.id);
    if (!isStr(n.kind)) err(n.id + '.kind', 'missing kind');
    if (parent && !n.id.startsWith(parent.id + '/')) err(n.id, 'id must start with its parent id "' + parent.id + '/"');
    if (parent === null) {
      const kind = String(n.kind);
      const prefix = KIND_PREFIX[kind];
      if (!prefix) err(n.id + '.kind', 'top-level kind must be one of ' + Object.keys(KIND_PREFIX).join(', '));
      else {
        if (!n.id.startsWith(prefix + '/')) err(n.id, 'kind ' + kind + ' needs an id starting with ' + prefix + '/');
        const dir = (TOP_KINDS as Record<string, string>)[kind];
        const slug = n.id.split('/').slice(1).join('/');
        if (!file.startsWith(dir + '/') || file !== dir + '/' + slug + '.yaml') err(n.id, 'file must be ' + dir + '/' + slug + '.yaml, found ' + file);
      }
    }
    if (!['variant', 'view', 'style', 'sprite', 'shot', 'shotset'].includes(String(n.kind))) {
      const nm = n.name as Obj | undefined;
      if (!isObj(nm) || !isStr(nm.th)) err(n.id + '.name', 'name must be { th, en } with a non-empty th');
    }
    if (n.generation !== undefined) checkGeneration(n.generation, n.id + '.generation');
    if (n.kind === 'view' && !isStr(n.camera)) warn(n.id + '.camera', 'view has no camera');
    const slots: Record<string, string[]> = { house: ['rooms', 'illustrations', 'views'], room: ['variants'], variant: ['views'], view: [], illustration: [], character: ['variants', 'sprites'], prop: ['variants'], style: [], shotset: ['shots'], shot: [], sprite: [] };
    const allowed = slots[String(n.kind)] ?? [];
    for (const key of ['rooms', 'illustrations', 'variants', 'views', 'sprites', 'shots'] as const) {
      const child = n[key];
      if (child === undefined) continue;
      if (!allowed.includes(key)) { err(n.id + '.' + key, key + ' not allowed under kind ' + String(n.kind)); continue; }
      if (!Array.isArray(child)) { err(n.id + '.' + key, 'must be a list'); continue; }
      child.forEach((c, i) => checkNode(c, n, file, n.id + '.' + key + '[' + i + ']'));
    }
    if (n.assets !== undefined && !Array.isArray(n.assets)) err(n.id + '.assets', 'must be a list');
  };
  function checkGeneration(g: unknown, path: string): void {
    if (!isObj(g)) { err(path, 'generation must be a mapping'); return; }
    const gen = g as Generation;
    if (gen.promptSource !== undefined && !(PROMPT_SOURCES as readonly unknown[]).includes(gen.promptSource)) err(path + '.promptSource', 'must be one of ' + PROMPT_SOURCES.join(', '));
    if (gen.promptSource !== undefined && !isStr(gen.prompt)) err(path + '.promptSource', 'promptSource without a prompt');
    if (gen.prompt !== undefined && !isStr(gen.prompt)) err(path + '.prompt', 'prompt must be a non-empty string');
  }
  for (const f of files) {
    if (!isObj(f.doc)) { err(f.path, 'document must be a mapping'); continue; }
    if (f.doc.schema !== WORLD_SCHEMA) err(f.path + ':schema', 'expected "' + WORLD_SCHEMA + '"');
    if (f.doc['@context'] == null) err(f.path + ':"@context"', 'missing top-level "@context" (YAML-LD)');
    checkNode(f.doc, null, f.path, f.path);
  }

  // references
  const ref = (id: unknown, path: string, kinds: string[], what: string): void => {
    if (!isStr(id)) { err(path, what + ' must be an id'); return; }
    const e = w.entries.get(id);
    if (!e) { err(path, 'unknown ' + what + ' "' + id + '"'); return; }
    if (!kinds.includes(e.kind)) err(path, what + ' "' + id + '" is a ' + e.kind + ', expected ' + kinds.join(' or '));
  };
  for (const e of w.entries.values()) {
    const n = e.node;
    const g = isObj(n.generation) ? (n.generation as Generation) : undefined;
    if (g?.style !== undefined) ref(g.style, e.id + '.generation.style', ['style'], 'style');
    if (n.depicts !== undefined) { if (!Array.isArray(n.depicts)) err(e.id + '.depicts', 'must be a list'); else n.depicts.forEach((d, i) => ref(d, e.id + '.depicts[' + i + ']', ['character', 'prop'], 'depicted entity')); }
    if (n.setting !== undefined) ref(n.setting, e.id + '.setting', ['house', 'room', 'variant', 'view'], 'setting');
    const occ = isObj(n.state) ? (n.state as Obj).occupants : undefined;
    if (occ !== undefined && n.kind === 'variant' && e.chain.some((c) => c.kind === 'room')) err(e.id + '.state.occupants', 'room variants are environment-only: people belong in shots, not in state.occupants');
    if (occ !== undefined) { if (!Array.isArray(occ)) err(e.id + '.state.occupants', 'must be a list'); else occ.forEach((d, i) => ref(d, e.id + '.state.occupants[' + i + ']', ['character'], 'occupant')); }
  }

  // assets
  const used = new Map<string, string>();
  for (const a of w.assets) {
    const as = a.asset;
    const where = a.path;
    if (isStr(as.ref)) {
      ref(as.ref, where + '.ref', ['view', 'illustration'], 'linked view');
      if (isStr(as.file)) err(where, 'a link ("ref") must not also list a file: the file lives at its home');
      continue;
    }
    if (as.type !== undefined && !(ASSET_TYPES as readonly unknown[]).includes(as.type)) err(where + '.type', 'type must be one of ' + ASSET_TYPES.join(', '));
    if (as.origin !== undefined && !(ASSET_ORIGINS as readonly unknown[]).includes(as.origin)) err(where + '.origin', 'origin must be one of ' + ASSET_ORIGINS.join(', '));
    if (as.generation !== undefined) checkGeneration(as.generation, where + '.generation');
    if (!isStr(as.file) && !isStr(as.from)) { err(where, 'asset needs "file", "from" (a crop) or "ref" (a link)'); continue; }
    if (isStr(as.from)) {
      const c = as.crop;
      if (!isObj(c) || !['x', 'y', 'w', 'h'].every((k) => typeof (c as Obj)[k] === 'number')) err(where + '.crop', 'a crop needs numeric x, y, w, h');
      if (!w.files.has(as.from)) err(where + '.from', 'crop source "' + as.from + '" is not an asset file of the library');
      if (options.assetExists && !options.assetExists(as.from)) err(where + '.from', 'file not found: ' + as.from);
    }
    for (const key of ['file', 'reference', 'source'] as const) {
      const p = as[key];
      if (p === undefined) continue;
      if (!isStr(p)) { err(where + '.' + key, 'must be a path'); continue; }
      if (options.assetExists && !options.assetExists(p)) err(where + '.' + key, 'file not found: ' + p);
    }
    if (as.published !== undefined && typeof as.published !== 'boolean') err(where + '.published', 'published must be true or false');
    if (as.published === true && isStr(as.file) && !as.file.startsWith('public/')) err(where + '.published', 'only a file under public/ can be published (' + as.file + ')');
    if (isStr(as.file)) {
      const prev = used.get(as.file);
      if (prev) err(where + '.file', 'file already listed at ' + prev + ' (list a file once; link to it with "ref")'); else used.set(as.file, where);
    }
  }


  // ---- editor-only floor plans (publish split): the player map images are the house planImages; any other
  // floor-plan picture (a view whose id ends in /plan-<floor>, e.g. a more detailed plan with cameras) is God-only.
  const playerPlans = new Set<string>();
  for (const f of files) {
    const d = f.doc;
    const props = isObj(d) && isObj(d.properties) ? d.properties : null;
    if (props && Array.isArray(props.planImages)) for (const x of props.planImages) if (isStr(x)) playerPlans.add(x);
  }
  for (const a of w.assets) {
    const file = a.asset.file;
    if (!isStr(file) || isStr(a.asset.ref)) continue;
    if (!/\/plan-[a-z0-9-]+$/.test(a.ownerId)) continue;
    if (playerPlans.has(file) || !file.startsWith('public/')) continue;
    if (a.asset.published !== false) err(a.path + '.published', 'editor-only floor plan ' + file + ' is not a player map image (house planImages); it must be published: false so it stays God-only');
  }

  // entities that have pictures but no gen prompt
  const perOwner = new Map<string, { total: number; missing: number }>();
  for (const a of w.assets) {
    if (isStr(a.asset.ref)) continue;
    const s = composeGeneration(w, a).source;
    const rec = perOwner.get(a.top) ?? { total: 0, missing: 0 };
    rec.total++; if (s === 'missing') rec.missing++;
    perOwner.set(a.top, rec);
  }
  for (const [id, r] of perOwner) if (r.missing > 0) warn(id, r.missing + ' of ' + r.total + ' asset(s) have no gen prompt (add generation.prompt on the entity, variant or view)');

  // ---- canon flags, reference sets, generation.references, cameras on the floor plan, layers and shots
  const isBool = (v: unknown) => v === undefined || typeof v === 'boolean';
  const checkCanon = (o: Canon & Composite & { canonical?: boolean }, path: string) => {
    for (const k of ['canon', 'needsRegen', 'needsSplit', 'canonical'] as const) if (!isBool((o as Obj)[k])) err(path + '.' + k, k + ' must be true or false');
    if (o.composite !== undefined && o.composite !== 'legacy') err(path + '.composite', 'composite must be "legacy"');
    if (o.canon === false && !isStr(o.note)) warn(path, 'off-canon without a note explaining why');
  };
  for (const e of w.entries.values()) {
    const n = e.node;
    checkCanon(n, e.id);
    if (n.kind === 'variant' && isObj(n.state) && (n.state as Obj).occupants !== undefined && !e.chain.some((c) => c.kind === 'room')) { /* character/prop variants may keep state */ }
    // reference set of an entity
    if (n.references !== undefined) {
      if (!Array.isArray(n.references)) err(e.id + '.references', 'references must be a list');
      else (n.references as ReferenceEntry[]).forEach((r, i) => {
        const p = e.id + '.references[' + i + ']';
        if (!isObj(r)) { err(p, 'reference must be a mapping { ref, angle, time, canonical }'); return; }
        ref(r.ref, p + '.ref', ['view', 'illustration', 'sprite'], 'reference picture');
        if (r.canonical === true && isStr(r.ref) && w.entries.get(r.ref)?.chain.some((c) => c.canon === false)) err(p, 'an off-canon picture cannot be a canonical reference');
      });
    }
    const g = isObj(n.generation) ? (n.generation as Generation) : undefined;
    if (g?.references !== undefined) {
      if (!Array.isArray(g.references)) err(e.id + '.generation.references', 'must be a list of ids');
      else g.references.forEach((r, i) => ref(r, e.id + '.generation.references[' + i + ']', ['view', 'illustration', 'sprite'], 'reference picture'));
    }
    // room views: camera on the floor plan
    if (n.kind === 'view' && e.chain.some((c) => c.kind === 'room')) {
      const room = e.chain.find((c) => c.kind === 'room')!;
      const fp = n.floorPlan as Obj | undefined;
      if (fp === undefined) warn(e.id + '.floorPlan', 'room view has no floor-plan camera (floor, x, y, facing)');
      else if (!isObj(fp)) err(e.id + '.floorPlan', 'floorPlan must be { floor, x, y, facing }');
      else {
        for (const k of ['x', 'y'] as const) if (typeof fp[k] !== 'number' || (fp[k] as number) < 0 || (fp[k] as number) > 100) err(e.id + '.floorPlan.' + k, 'must be a percent of the plan image, 0..100');
        if (typeof fp.facing !== 'number' || (fp.facing as number) < 0 || (fp.facing as number) >= 360) err(e.id + '.floorPlan.facing', 'must be degrees 0..360 (0 = top of the plan, clockwise)');
        if (typeof fp.floor !== 'number') err(e.id + '.floorPlan.floor', 'floor must be a number');
        else if (typeof room.floor === 'number' && fp.floor !== room.floor) err(e.id + '.floorPlan.floor', 'floor ' + fp.floor + ' differs from the room floor ' + room.floor);
      }
      if (n.cameraId !== undefined) {
        const cams = (room.cameras ?? []) as { id: string }[];
        if (!cams.some((c) => c.id === n.cameraId)) err(e.id + '.cameraId', 'camera "' + String(n.cameraId) + '" is not declared in cameras of ' + room.id);
      } else warn(e.id + '.cameraId', 'room view has no cameraId (which declared camera angle it is)');
    }
    // sprites
    if (n.kind === 'sprite') {
      if (!(SPRITE_ANGLES as readonly unknown[]).includes(n.angle)) err(e.id + '.angle', 'sprite angle must be one of ' + SPRITE_ANGLES.join(', '));
      if (!(SPRITE_LIGHTING as readonly unknown[]).includes(n.lighting)) err(e.id + '.lighting', 'sprite lighting must be one of ' + SPRITE_LIGHTING.join(', '));
      for (const k of ['pose', 'expression'] as const) if (!isStr(n[k])) err(e.id + '.' + k, 'sprite needs ' + k);
    }
    // shots
    if (n.kind === 'shot') {
      ref(n.view, e.id + '.view', ['view'], 'plate view');
      const v = isStr(n.view) ? w.entries.get(n.view) : undefined;
      if (v && !v.chain.some((c) => c.kind === 'room') && v.kind === 'view') warn(e.id + '.view', 'plate is not a room view');
      if (n.characters !== undefined) {
        if (!Array.isArray(n.characters)) err(e.id + '.characters', 'must be a list');
        else (n.characters as Obj[]).forEach((c, i) => {
          const p = e.id + '.characters[' + i + ']';
          if (!isObj(c)) { err(p, 'placement must be a mapping'); return; }
          ref(c.character, p + '.character', ['character'], 'character');
          if (c.sprite !== undefined && c.sprite !== null) ref(c.sprite, p + '.sprite', ['sprite'], 'sprite');
          for (const k of ['x', 'y'] as const) if (typeof c[k] !== 'number' || (c[k] as number) < 0 || (c[k] as number) > 100) err(p + '.' + k, 'anchor must be a percent of the plate, 0..100');
          if (c.scale !== undefined && (typeof c.scale !== 'number' || (c.scale as number) <= 0)) err(p + '.scale', 'scale must be a positive number');
        });
      }
      if (n.props !== undefined) {
        if (!Array.isArray(n.props)) err(e.id + '.props', 'must be a list');
        else (n.props as Obj[]).forEach((c, i) => { if (isObj(c)) ref(c.prop, e.id + '.props[' + i + '].prop', ['prop'], 'prop'); });
      }
      if (n.legacyImage !== undefined && isStr(n.legacyImage) && !w.files.has(n.legacyImage)) err(e.id + '.legacyImage', 'legacy image "' + n.legacyImage + '" is not an asset file of the library');
    }
  }
  for (const a of w.assets) {
    if (isStr(a.asset.ref)) continue;
    checkCanon(a.asset, a.path);
    const gr = a.asset.generation?.references;
    if (gr !== undefined) { if (!Array.isArray(gr)) err(a.path + '.generation.references', 'must be a list of ids'); else gr.forEach((r, i) => ref(r, a.path + '.generation.references[' + i + ']', ['view', 'illustration', 'sprite'], 'reference picture')); }
    const c = canonOf(a);
    if ((c.offCanon || c.needsRegen) && !referencesOf(w, a).some((r) => isCanonicalRef(w, r))) warn(a.path, 'needs regeneration but has no canonical reference image to regenerate from (' + (a.asset.file ?? '') + ')');
  }
  return out;
}

export const hasErrors = (issues: Issue[]): boolean => issues.some((i) => i.level === 'error');

// ---------------------------------------------------------------- canon, references, cameras, layers, coverage

export type CanonInfo = { offCanon: boolean; needsRegen: boolean; notes: string[]; legacy: boolean; needsSplit: boolean };
/** Canon flags of an asset: its own flags plus those of every node above it. */
export function canonOf(a: AssetEntry): CanonInfo {
  const levels: (Canon & Composite)[] = [...a.chain, a.asset];
  const notes = levels.filter((l) => l.canon === false || l.needsRegen === true).map((l) => l.note).filter(isStr);
  return { offCanon: levels.some((l) => l.canon === false), needsRegen: levels.some((l) => l.needsRegen === true), notes: [...new Set(notes)], legacy: levels.some((l) => l.composite === 'legacy'), needsSplit: levels.some((l) => l.needsSplit === true) };
}

/** The view/illustration/sprite ids that own a picture, following links: for a link the home is returned. */
function homesOf(w: WorldIndex, e: Entry): string[] {
  const out: string[] = [];
  for (const a of e.node.assets ?? []) {
    if (isStr(a.ref)) { const h = w.entries.get(a.ref); if (h) out.push(...homesOf(w, h)); }
    else if (isStr(a.file) || isStr(a.from)) out.push(e.id);
  }
  return [...new Set(out)];
}

/** Reference pictures that apply to an asset: generation.references of the asset and of the nodes above it, plus the reference set of its owner. */
export function referencesOf(w: WorldIndex, a: AssetEntry): string[] {
  const ids: string[] = [];
  for (const g of [...a.chain.map((n) => n.generation), a.asset.generation]) if (isObj(g) && Array.isArray((g as Generation).references)) ids.push(...((g as Generation).references as string[]));
  const owner = w.entries.get(a.top);
  for (const r of owner?.node.references ?? []) if (isStr(r.ref)) ids.push(r.ref);
  return [...new Set(ids)];
}
/** True when the picture at this view/illustration/sprite id (or a linked home) is marked canonical and is itself canon. */
export function isCanonicalRef(w: WorldIndex, id: string): boolean {
  const e = w.entries.get(id);
  if (!e) return false;
  for (const home of homesOf(w, e)) {
    const h = w.entries.get(home);
    if (!h) continue;
    const flagged = h.node.canonical === true || (h.node.assets ?? []).some((x) => x.canonical === true) || (w.entries.get(h.owner)?.node.references ?? []).some((r) => r.ref === h.id && r.canonical === true);
    const off = h.chain.some((n) => n.canon === false) || (h.node.assets ?? []).some((x) => x.canon === false);
    if (flagged && !off) return true;
  }
  return false;
}

export type RegenItem = { file: string; owner: string; reasons: string[]; canonicalRefs: string[]; legacySplit: boolean };
/** Every picture that must be regenerated or split, with the canonical references it can be regenerated from. */
export function regenList(w: WorldIndex): RegenItem[] {
  const out: RegenItem[] = [];
  for (const a of w.assets) {
    if (isStr(a.asset.ref)) continue;
    const c = canonOf(a);
    if (!c.offCanon && !c.needsRegen && !c.needsSplit) continue;
    const refs = referencesOf(w, a).filter((r) => isCanonicalRef(w, r));
    out.push({ file: a.asset.file ?? a.asset.from ?? a.path, owner: a.top, reasons: c.notes, canonicalRefs: refs, legacySplit: c.needsSplit });
  }
  return out;
}

export type CoverageCell = { angle: string; time: string; status: 'canonical' | 'present' | 'legacy' | 'off-canon' | 'missing'; views: string[] };
export type CoverageRow = { entity: string; kind: string; cells: CoverageCell[] };
/** Room: camera angle x time of day. Character: pose x expression x angle x lighting (sprites). Prop: angle. */
export function coverage(w: WorldIndex): CoverageRow[] {
  const rows: CoverageRow[] = [];
  const all = [...w.entries.values()];
  const statusOfView = (id: string): CoverageCell['status'] => {
    const e = w.entries.get(id);
    if (!e) return 'missing';
    const homes = homesOf(w, e).map((h) => w.entries.get(h)!).filter(Boolean);
    if (!homes.length) return 'missing';
    const info = homes.map((h) => { const a = w.assets.find((x) => x.ownerId === h.id && !isStr(x.asset.ref)); return a ? canonOf(a) : null; });
    if (info.some((c) => c && (c.offCanon || c.needsRegen))) return 'off-canon';
    if (homes.some((h) => h.node.canonical === true || (h.node.assets ?? []).some((x) => x.canonical === true)) || isCanonicalRef(w, id)) return info.some((c) => c?.legacy) ? 'legacy' : 'canonical';
    if (info.some((c) => c?.legacy)) return 'legacy';
    return 'present';
  };
  const rank = { canonical: 5, legacy: 4, present: 3, 'off-canon': 2, missing: 1 } as const;
  const best = (ids: string[]): CoverageCell['status'] => ids.map(statusOfView).sort((a, b) => rank[b] - rank[a])[0] ?? 'missing';

  for (const room of all.filter((e) => e.kind === 'room')) {
    const cams = (room.node.cameras ?? []) as { id: string; name?: string }[];
    const times = ((room.node.times ?? TIMES) as string[]);
    if (!cams.length) continue;
    const views = all.filter((e) => e.kind === 'view' && e.id.startsWith(room.id + '/'));
    const cells: CoverageCell[] = [];
    for (const cam of cams) for (const t of times) {
      const hit = views.filter((v) => v.node.cameraId === cam.id && timeOf(v) === t);
      cells.push({ angle: cam.id, time: t, status: hit.length ? best(hit.map((v) => v.id)) : 'missing', views: hit.map((v) => v.id) });
    }
    rows.push({ entity: room.id, kind: 'room', cells });
  }
  for (const ch of all.filter((e) => e.kind === 'character')) {
    const axes = ch.node.spriteAxes as { poses?: string[]; expressions?: string[]; angles?: string[]; lighting?: string[] } | undefined;
    if (!axes) continue;
    const sprites = (ch.node.sprites ?? []) as Node[];
    const cells: CoverageCell[] = [];
    for (const p of axes.poses ?? []) for (const x of axes.expressions ?? []) for (const an of axes.angles ?? []) for (const l of axes.lighting ?? []) {
      const hit = sprites.filter((s) => s.pose === p && s.expression === x && s.angle === an && s.lighting === l && (s.assets ?? []).some((a) => isStr(a.file)));
      cells.push({ angle: [p, x, an].join('/'), time: l, status: hit.length ? best(hit.map((s) => s.id)) : 'missing', views: hit.map((s) => s.id) });
    }
    rows.push({ entity: ch.id, kind: 'character', cells });
  }
  for (const pr of all.filter((e) => e.kind === 'prop')) {
    const angles = (pr.node.angles ?? []) as string[];
    if (!angles.length) continue;
    const views = all.filter((e) => e.kind === 'view' && e.id.startsWith(pr.id + '/'));
    const cells = angles.map((an) => { const hit = views.filter((v) => v.node.camera === an); return { angle: an, time: '', status: hit.length ? best(hit.map((v) => v.id)) : 'missing', views: hit.map((v) => v.id) }; });
    rows.push({ entity: pr.id, kind: 'prop', cells });
  }
  return rows;
}
/** Time of day of a view: its own "time", else the state.time of its variant, mapped through TIME_ALIASES. */
export function timeOf(e: Entry): string {
  const own = e.node.time;
  const variant = [...e.chain].reverse().find((n) => n.kind === 'variant');
  const t = isStr(own) ? own : isStr(variant?.state?.time) ? String(variant!.state!.time) : '';
  return TIME_ALIASES[t] ?? t;
}
