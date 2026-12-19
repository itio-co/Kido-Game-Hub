/** Build a public-asset path → content-hash map and helpers for versioned URLs. */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export function contentHash(buf) {
  return createHash('sha256').update(buf).digest('hex').slice(0, 8);
}

export function normalizeAssetPath(p) {
  return String(p).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

export async function walkFiles(dir) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walkFiles(full)));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

export async function buildAssetManifest(publicDir) {
  const files = (await walkFiles(publicDir)).sort();
  const manifest = {};
  for (const file of files) {
    const rel = normalizeAssetPath(path.relative(publicDir, file));
    manifest[rel] = contentHash(await readFile(file));
  }
  return manifest;
}

export function shouldVersionPrecache(rel) {
  const file = rel.split('/').pop() || '';
  return file !== 'sw.js' && file !== 'index.html' && file !== 'god.html' && file !== 'modules.json';
}

export function assetCacheControl(key, versioned) {
  const htmlOrSw = key.endsWith('.html') || key.endsWith('sw.js');
  if (htmlOrSw) return 'no-cache';
  if (key.startsWith('/assets/') || versioned) return 'public, max-age=31536000, immutable';
  return 'public, max-age=3600';
}


const SENTINEL = 'const manifest: Record<string, string> = {}; // nes-asset-manifest';

/** Vite plugin: bake content hashes into src/lib/assetUrl.ts at dev/build time. */
export function assetManifestPlugin() {
  let publicDir = '';
  return {
    name: 'nesg-asset-manifest',
    enforce: 'pre',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    async transform(code, id) {
      const norm = id.replace(/\\/g, '/').split('?')[0];
      if (!norm.endsWith('/src/lib/assetUrl.ts') && !norm.endsWith('/src/lib/assetUrl.js')) return;
      if (!code.includes(SENTINEL)) this.error('assetUrl.ts manifest sentinel missing: '+id);
      const manifest = await buildAssetManifest(publicDir);
      // Publish split (world 0.1.1): private pictures under public/ never get a versioned URL in the player bundle.
      const { strippedPaths } = await import('./publishAssets.mjs');
      for (const rel of strippedPaths()) delete manifest[rel];
      const baked = `const manifest: Record<string, string> = ${JSON.stringify(manifest)}; // nes-asset-manifest`;
      return { code: code.replace(SENTINEL, baked), map: null };
    },
    configureServer(server) {
      const bump = (file) => {
        if (!publicDir || !String(file).startsWith(publicDir)) return;
        const mods = [...server.moduleGraph.urlToModulesMap.values()].flatMap((set) => [...set]);
        for (const mod of mods) {
          const id = (mod.id || mod.file || '').replace(/\\/g, '/');
          if (id.endsWith('/src/lib/assetUrl.ts')) void server.reloadModule(mod);
        }
      };
      if (publicDir) server.watcher.add(publicDir);
      server.watcher.on('change', bump);
      server.watcher.on('add', bump);
      server.watcher.on('unlink', bump);
    },
  };
}
