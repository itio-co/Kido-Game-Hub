/** Versioned URL for a file under public/. The hash changes only when that file changes. */
// The Vite plugin replaces the empty manifest object with content hashes at build/dev time.
const manifest: Record<string, string> = {}; // nes-asset-manifest

export function normalizeAssetPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

export function withVersion(base: string, path: string, hashes: Record<string, string> = {}): string {
  const key = normalizeAssetPath(path);
  const url = `${base}${key}`;
  const hash = hashes[key];
  return hash ? `${url}?v=${hash}` : url;
}

export function assetUrl(path: string): string {
  return withVersion(import.meta.env.BASE_URL, path, manifest);
}
