import { ASSET_ORIGINS, ASSET_TYPES, KIND_PREFIX, PROMPT_SOURCES, TOP_KINDS, WORLD_ID, WORLD_SCHEMA, type Asset, type Generation, type Issue, type Node, type WorldFile } from './schema.ts';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** One node of the library (entity, room, variant, view or illustration) with the path of its parents. */
export type Entry = { id: string; kind: string; node: Node; file: string; chain: Node[]; owner: string };
/** One asset with the nodes above it, used to compose its generation prompt. */
export type AssetEntry = { asset: Asset; ownerId: string; index: number; path: string; chain: Node[]; file: string; top: string };
export type WorldIndex = { entries: Map<string, Entry>; assets: AssetEntry[]; files: Map<string, string>; styles: Map<string, Node> };
export type PromptStatus = 'original' | 'reconstructed' | 'derived' | 'missing';

const NESTED = ['rooms', 'illustrations', 'variants', 'views'] as const;
/** Kinds whose assets count towards "this entity has assets but no gen prompt". */
const OWNER_KINDS = new Set(['character', 'house', 'room', 'prop', 'illustration']);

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
    if (n.kind !== 'variant' && n.kind !== 'view' && n.kind !== 'style') {
      const nm = n.name as Obj | undefined;
      if (!isObj(nm) || !isStr(nm.th)) err(n.id + '.name', 'name must be { th, en } with a non-empty th');
    }
    if (n.generation !== undefined) checkGeneration(n.generation, n.id + '.generation');
    if (n.kind === 'view' && !isStr(n.camera)) warn(n.id + '.camera', 'view has no camera');
    const slots: Record<string, string[]> = { house: ['rooms', 'illustrations', 'views'], room: ['variants'], variant: ['views'], view: [], illustration: [], character: ['variants'], prop: ['variants'], style: [] };
    const allowed = slots[String(n.kind)] ?? [];
    for (const key of ['rooms', 'illustrations', 'variants', 'views'] as const) {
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
    if (isStr(as.file)) {
      const prev = used.get(as.file);
      if (prev) err(where + '.file', 'file already listed at ' + prev + ' (list a file once; link to it with "ref")'); else used.set(as.file, where);
    }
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
  return out;
}

export const hasErrors = (issues: Issue[]): boolean => issues.some((i) => i.level === 'error');
