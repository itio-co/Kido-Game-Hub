import type { WorldFile } from './schema.ts';

/** The folders of the library, in load order. context.yaml sits next to them. */
export const WORLD_DIRS = ['styles', 'characters', 'places', 'props', 'shots'] as const;

/**
 * Read every *.yaml of the library through injected I/O (keeps the module free of node imports).
 * list(dir) returns file names of a folder relative to the library root; read(path) returns text.
 */
export function loadWorld(io: { list(dir: string): string[]; read(path: string): string }, parse: (text: string) => unknown): WorldFile[] {
  const out: WorldFile[] = [];
  for (const dir of WORLD_DIRS) {
    for (const name of io.list(dir).filter((f) => f.endsWith('.yaml')).sort()) {
      const path = dir + '/' + name;
      out.push({ path, doc: parse(io.read(path)) });
    }
  }
  return out;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Merge a YAML-LD "@context" value into one mapping. A string is a relative reference to a context file
 * (its own top-level "@context" is used); an array is merged left to right. load(ref) returns the parsed file.
 */
export function resolveContext(ctx: unknown, load: (ref: string) => unknown, depth = 0): Obj {
  if (depth > 4) return {};
  if (typeof ctx === 'string') { const d = load(ctx); return isObj(d) ? resolveContext(d['@context'], load, depth + 1) : {}; }
  if (Array.isArray(ctx)) return ctx.reduce<Obj>((acc, c) => Object.assign(acc, resolveContext(c, load, depth + 1)), {});
  return isObj(ctx) ? { ...ctx } : {};
}
