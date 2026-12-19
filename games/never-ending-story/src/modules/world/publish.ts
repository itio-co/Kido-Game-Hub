/**
 * Publish split (world 0.1.1): which catalogued pictures ship to players and which stay God-only.
 * Pure; no I/O. Used at build time (scripts/publishAssets.mjs strips private files from dist and uploads them to the
 * private R2 bucket at release) and by the Worker allowlist of GET /api/god/asset/<file>.
 *
 * Rule (the repo is the only source of every picture; R2 is never edited by hand):
 *   public  = a file under public/ whose asset does not say `published: false` (every picture the live game uses today)
 *   private = a file under public/ marked `published: false` (not released yet), and every file outside public/
 *             (assets-src/ canonical references, generation inputs, editor-only art). Private files never enter dist.
 */
import type { Asset, WorldFile } from './schema.ts';
import { indexWorld } from './validate.ts';

export const PUBLIC_DIR = 'public/';
export type Visibility = 'public' | 'private';
export type PublishSplit = { public: string[]; private: string[] };

/** public when the file is under public/ and not marked published: false; private otherwise. */
export function assetVisibility(a: Pick<Asset, 'file' | 'published'>): Visibility {
  return typeof a.file === 'string' && a.file.startsWith(PUBLIC_DIR) && a.published !== false ? 'public' : 'private';
}

/** Every catalogued asset file, split into public and private (sorted, each file once). */
export function splitAssets(files: WorldFile[]): PublishSplit {
  const pub = new Set<string>();
  const priv = new Set<string>();
  for (const a of indexWorld(files).assets) {
    const f = a.asset.file;
    if (typeof f !== 'string' || !f || typeof a.asset.ref === 'string') continue;
    (assetVisibility(a.asset) === 'public' ? pub : priv).add(f);
  }
  for (const f of priv) pub.delete(f);
  return { public: [...pub].sort(), private: [...priv].sort() };
}

/** Private files that live under public/, as dist-relative paths (img/x.webp): the build removes these from dist. */
export function strippedFromDist(split: PublishSplit): string[] {
  return split.private.filter((f) => f.startsWith(PUBLIC_DIR)).map((f) => f.slice(PUBLIC_DIR.length));
}

/** A safe R2 key / route path for a private picture: project-relative, no "..", no leading slash, picture extension. */
export const PRIVATE_KEY = /^(?!.*\.\.)(?!\/)[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*\.(png|jpe?g|webp|gif)$/;
