#!/usr/bin/env node
/**
 * Incremental module chunk builder for Never Ending Story (Q1–Q4, Q6–Q7).
 *
 * - Builds ONLY modules whose source content hash changed; reuses cached chunks for unchanged modules.
 * - Uses content hash ONLY (no manual module.json version bumps enforced for CI builds).
 * - Stores cache in node_modules/.cache/nes-modules (preserved by Cloudflare Workers Builds)
 *   with optional ASSETS_KV fallback when NES_MODULE_KV_CACHE=1 + Cloudflare API env vars are present.
 * - Retains prior built chunks (up to MAX_RETAINED per module) for instant per-module rollback.
 * - Emits dist/modules/manifest.json and dist/modules/published-games.json alongside the shared Svelte runtime.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { moduleTags, readManifests } from './modules.mjs';
import { buildPublishedGames, publishedGameCards } from './publishedGames.mjs';
import { generatePrecache } from './precache.mjs';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(DEFAULT_ROOT, '../..');
const require = createRequire(import.meta.url);

export const BUILDER_SCHEMA = 4;
export const MAX_RETAINED = 10;

/**
 * Easy older game modules that can be split cleanly into standalone lazy chunks
 * (in addition to all Lab modules with tags.isLab + lab.ts).
 */
export const OLDER_INCREMENTAL_MODULES = [
  { id: 'rhythm', entry: 'src/modules/rhythm/index.ts', exportName: null },
  { id: 'stirfry', entry: 'src/modules/stirfry/index.ts', exportName: 'StirFryGame' },
  { id: 'piano', entry: 'src/modules/piano/index.ts', exportName: 'PianoGame' },
  { id: 'typing', entry: 'src/modules/typing/index.ts', exportName: 'TypingGame' },
  { id: 'typist', entry: 'src/modules/typist/index.ts', exportName: 'TypistGame' },
];

/** Core-coupled game modules intentionally kept in core for now (documented for audits). */
export const CORE_KEPT_GAME_MODULES = {
  crossword: 'Tightly coupled to event-core/puzzles.ts, event-core/Minigames.svelte, and challenge/ChallengeView.svelte',
  jigsaw: 'Tightly coupled to event-core/puzzles.ts, event-core/Minigames.svelte, and challenge/ChallengeView.svelte',
  slide: 'Tightly coupled to event-core/puzzles.ts, event-core/Minigames.svelte, and challenge/ChallengeView.svelte',
  books: 'Tightly coupled to core save/merge (src/lib/save.ts, types.ts, lineLink.ts) and 3D RoomView.svelte',
  'corporate-connect': 'Admin/settings panel imported directly by SettingsPanel.svelte and god module',
};

const SVELTE_RUNTIME = [
  { specifier: 'svelte', name: 'svelte', entry: 'src/index-client.js' },
  { specifier: 'svelte/internal/client', name: 'client', entry: 'src/internal/client/index.js' },
  { specifier: 'svelte/internal/disclose-version', name: 'disclose-version', entry: 'src/internal/disclose-version.js' },
  { specifier: 'svelte/internal/flags/legacy', name: 'legacy', entry: 'src/internal/flags/legacy.js' },
  { specifier: 'svelte/reactivity', name: 'reactivity', entry: 'src/reactivity/index-client.js' },
  { specifier: 'svelte/store', name: 'store', entry: 'src/store/index-client.js' },
];

function externalSvelte(id) {
  return id === 'svelte' || id.startsWith('svelte/');
}

export function defaultCacheDir(repoRoot = REPO_ROOT) {
  if (process.env.NES_MODULE_CACHE_DIR) return path.resolve(process.env.NES_MODULE_CACHE_DIR);
  return path.join(repoRoot, 'node_modules', '.cache', 'nes-modules');
}

/**
 * Discover all incremental modules:
 * 1) Every Lab module (tags.isLab === true with src/modules/<id>/lab.ts)
 * 2) Explicitly registered easy older game modules (rhythm, stirfry, piano, typing, typist)
 */
export function listIncrementalModules(root = DEFAULT_ROOT) {
  const manifests = readManifests();
  const byId = new Map(manifests.map((m) => [m.id, m]));
  const result = [];
  const seen = new Set();

  for (const mod of manifests) {
    const labEntry = path.join(mod.dir, 'lab.ts');
    if (mod.tags?.isLab === true && fs.existsSync(labEntry)) {
      result.push({
        id: mod.id,
        kind: mod.kind,
        isLab: true,
        entry: `src/modules/${mod.id}/lab.ts`,
        exportName: 'default',
      });
      seen.add(mod.id);
    }
  }

  for (const item of OLDER_INCREMENTAL_MODULES) {
    if (seen.has(item.id)) continue;
    const mod = byId.get(item.id);
    if (!mod) continue;
    const absEntry = path.join(root, item.entry);
    if (!fs.existsSync(absEntry)) continue;
    result.push({
      id: item.id,
      kind: mod.kind,
      isLab: mod.tags?.isLab === true,
      entry: item.entry,
      exportName: item.exportName,
    });
    seen.add(item.id);
  }

  return result.sort((a, b) => a.id.localeCompare(b.id));
}

function resolveRelative(from, spec) {
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(from), spec);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.mts`,
    `${base}.svelte`,
    `${base}.svelte.ts`,
    `${base}.js`,
    `${base}.mjs`,
    `${base}.json`,
    `${base}.css`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.js'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

const IMPORT_RE = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;

function walkModuleFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkModuleFiles(p));
    else if (e.isFile() && /\.(ts|mts|js|mjs|svelte|json|css)$/.test(e.name)) out.push(p);
  }
  return out;
}

function toolchainFingerprint() {
  const sveltePkg = JSON.parse(fs.readFileSync(require.resolve('svelte/package.json'), 'utf8'));
  const vitePkg = JSON.parse(fs.readFileSync(require.resolve('vite/package.json'), 'utf8'));
  return `schema=${BUILDER_SCHEMA};svelte=${sveltePkg.version};vite=${vitePkg.version}`;
}

/**
 * Compute deterministic 16-char SHA-256 content hash of a module's source graph.
 * Deliberately ignores module.json's "version" field (Q4: content hash only, no manual bump enforcement).
 */
export function computeModuleSourceHash(mod, root = DEFAULT_ROOT) {
  const entryAbs = path.join(root, mod.entry);
  const modDir = path.join(root, 'src/modules', mod.id);
  const visited = new Set();
  const queue = [entryAbs, ...walkModuleFiles(modDir)];

  while (queue.length) {
    const file = queue.shift();
    if (!file || visited.has(file) || !fs.existsSync(file)) continue;
    visited.add(file);
    if (/\.(ts|mts|js|mjs|svelte)$/.test(file)) {
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(IMPORT_RE)) {
        const spec = m[1] ?? m[2] ?? m[3];
        if (!spec || !spec.startsWith('.')) continue;
        const resolved = resolveRelative(file, spec);
        if (resolved && !visited.has(resolved)) queue.push(resolved);
      }
    }
  }

  const hash = createHash('sha256');
  hash.update(toolchainFingerprint());
  hash.update(`\nmodule:${mod.id};entry:${mod.entry}\n`);
  const sorted = [...visited].sort();
  for (const file of sorted) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    // Skip module.json version field so manual version bumps do not invalidate or gate CI artifacts.
    if (rel.endsWith('/module.json')) {
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        delete parsed.version;
        hash.update(rel).update('\0').update(JSON.stringify(parsed)).update('\0');
      } catch {
        hash.update(rel).update('\0').update(fs.readFileSync(file)).update('\0');
      }
    } else {
      hash.update(rel).update('\0').update(fs.readFileSync(file)).update('\0');
    }
  }
  return hash.digest('hex').slice(0, 16);
}

// --- Optional ASSETS_KV remote cache fallback (Q3, no R2 required) ---

function readAssetsKvId(root = DEFAULT_ROOT) {
  if (process.env.NES_ASSETS_KV_ID) return process.env.NES_ASSETS_KV_ID;
  const wranglerPath = path.join(root, 'wrangler.jsonc');
  if (!fs.existsSync(wranglerPath)) return null;
  const raw = fs.readFileSync(wranglerPath, 'utf8');
  const m = /"binding"\s*:\s*"ASSETS_KV"[\s\S]{0,160}?"id"\s*:\s*"([a-f0-9]+)"/.exec(raw);
  return m ? m[1] : null;
}

function kvCacheConfig(root = DEFAULT_ROOT) {
  if (process.env.NES_MODULE_KV_CACHE !== '1') return null;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const namespaceId = readAssetsKvId(root);
  if (!token || !accountId || !namespaceId) return null;
  return { token, accountId, namespaceId, prefix: 'nes-module-cache/' };
}

async function kvGet(cfg, key) {
  if (!cfg) return null;
  try {
    const url = `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/storage/kv/namespaces/${cfg.namespaceId}/values/${encodeURIComponent(cfg.prefix + key)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${cfg.token}` } });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function kvPut(cfg, key, value) {
  if (!cfg) return false;
  try {
    const url = `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/storage/kv/namespaces/${cfg.namespaceId}/values/${encodeURIComponent(cfg.prefix + key)}`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'text/plain; charset=utf-8' },
      body: value,
    });
    return res.ok;
  } catch {
    return false;
  }
}

// --- Local cache index helpers ---

function loadCacheIndex(cacheDir) {
  const indexPath = path.join(cacheDir, 'index.json');
  if (!fs.existsSync(indexPath)) return { schema: BUILDER_SCHEMA, modules: {} };
  try {
    const data = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    if (data?.schema === BUILDER_SCHEMA && data.modules && typeof data.modules === 'object') return data;
  } catch { /* corrupt cache index -> rebuild cleanly */ }
  return { schema: BUILDER_SCHEMA, modules: {} };
}

async function saveCacheIndex(cacheDir, index) {
  await mkdir(cacheDir, { recursive: true });
  await writeFile(path.join(cacheDir, 'index.json'), JSON.stringify(index, null, 2));
}

function cachedChunkPath(cacheDir, moduleId, contentHash) {
  return path.join(cacheDir, 'chunks', moduleId, `${contentHash}.js`);
}

// --- Shared Svelte runtime & chunk compilation ---

/** Lab chunks import this runtime through the import map, while the app bundle has its own Svelte. `init_operations()` only runs from that copy's `mount()`, so a lab's first `get_first_child` would call an unset getter. Initialize on first DOM read. */
function ensureDomOperationsInit() {
  return {
    name: 'nes-svelte-dom-init',
    transform(code, id) {
      if (!id.replaceAll('\\', '/').includes('internal/client/dom/operations.js')) return null;
      const next = code
        .replace(
          'export function get_first_child(node) {\n\treturn /** @type {TemplateNode | null} */ (first_child_getter.call(node));\n}',
          'export function get_first_child(node) {\n\tif (first_child_getter === undefined) init_operations();\n\treturn /** @type {TemplateNode | null} */ (first_child_getter.call(node));\n}',
        )
        .replace(
          'export function get_next_sibling(node) {\n\treturn /** @type {TemplateNode | null} */ (next_sibling_getter.call(node));\n}',
          'export function get_next_sibling(node) {\n\tif (next_sibling_getter === undefined) init_operations();\n\treturn /** @type {TemplateNode | null} */ (next_sibling_getter.call(node));\n}',
        );
      if (next === code) this.error(`nes-svelte-dom-init did not patch ${id}`);
      return next;
    },
  };
}

async function emitSvelteRuntime(distDir) {
  const svelteRoot = path.dirname(require.resolve('svelte/package.json'));
  const outDir = path.join(distDir, 'modules', 'runtime');
  const input = Object.fromEntries(SVELTE_RUNTIME.map((item) => [item.name, path.join(svelteRoot, item.entry)]));
  await viteBuild({
    configFile: false,
    root: svelteRoot,
    publicDir: false,
    logLevel: 'warn',
    plugins: [ensureDomOperationsInit()],
    build: {
      outDir,
      emptyOutDir: true,
      sourcemap: false,
      rollupOptions: {
        input,
        preserveEntrySignatures: 'strict',
        output: {
          entryFileNames: '[name].js',
          chunkFileNames: 'shared-[hash].js',
          format: 'es',
        },
      },
    },
  });
  return Object.fromEntries(SVELTE_RUNTIME.map((item) => [item.specifier, `./modules/runtime/${item.name}.js`]));
}

function inlineCss(js, css, styleId) {
  if (!css) return js;
  const boot = `if(typeof document!=="undefined"&&!document.getElementById(${JSON.stringify(styleId)})){const s=document.createElement("style");s.id=${JSON.stringify(styleId)};s.textContent=${JSON.stringify(css)};document.head.appendChild(s);}\n`;
  return boot + js;
}

async function compileModuleChunk(mod, root, tmpDir) {
  await rm(tmpDir, { recursive: true, force: true });
  await viteBuild({
    configFile: false,
    root,
    publicDir: false,
    logLevel: 'warn',
    plugins: [
      svelte(),
      {
        name: 'nes-virtual-modules',
        resolveId(id) {
          if (id === 'virtual:nes-module-tags') return '\0virtual:nes-module-tags';
          if (id === 'virtual:nes-published-games') return '\0virtual:nes-published-games';
          return null;
        },
        load(id) {
          if (id === '\0virtual:nes-module-tags') return `export default ${JSON.stringify(moduleTags())};`;
          if (id === '\0virtual:nes-published-games') return `export default ${JSON.stringify(publishedGameCards(root))};`;
          return null;
        },
      },
    ],
    define: { 'import.meta.env.BASE_URL': JSON.stringify('./') },
    build: {
      outDir: tmpDir,
      emptyOutDir: true,
      sourcemap: false,
      cssCodeSplit: false,
      lib: {
        entry: path.join(root, mod.entry),
        formats: ['es'],
        fileName: () => 'mod.js',
      },
      rollupOptions: {
        external: externalSvelte,
        output: {
          // Rolldown's lib build emits shared chunks beside mod.js and this writer only keeps mod.js, so those imports 404. Inline them. Svelte stays external and is resolved by the import map. codeSplitting: false inlines that external Svelte and mounts a second runtime, so keep inlineDynamicImports.
          inlineDynamicImports: true,
          manualChunks: undefined,
        },
      },
    },
  });
  const js = await readFile(path.join(tmpDir, 'mod.js'), 'utf8');
  let css = '';
  const cssFile = fs.readdirSync(tmpDir).find((f) => f.endsWith('.css'));
  if (cssFile) css = await readFile(path.join(tmpDir, cssFile), 'utf8');
  return inlineCss(js, css, `nes-mod-${mod.id}`);
}

export function injectImportMap(html, imports) {
  const tag = `<script type="importmap">${JSON.stringify({ imports })}</script>`;
  const stripped = html.replace(/<script type="importmap">[\s\S]*?<\/script>/g, '');
  return stripped.replace('<head>', `<head>${tag}`);
}

/**
 * Run incremental module build for all discovered incremental modules.
 */
export async function buildIncrementalModules(options = {}) {
  const root = options.root ?? DEFAULT_ROOT;
  const distDir = options.distDir ?? path.join(root, 'dist');
  const cacheDir = options.cacheDir ?? defaultCacheDir();
  const skipRuntime = options.skipRuntime === true;
  const skipPrecache = options.skipPrecache === true;
  const filterIds = options.only ? new Set(options.only) : null;
  const kvCfg = kvCacheConfig(root);

  const startedAt = Date.now();
  const modules = listIncrementalModules(root).filter((m) => !filterIds || filterIds.has(m.id));
  const cacheIndex = loadCacheIndex(cacheDir);
  const tmpBase = path.join(distDir, '.mod-build-tmp');

  const runtimeImports = skipRuntime
    ? Object.fromEntries(SVELTE_RUNTIME.map((item) => [item.specifier, `./modules/runtime/${item.name}.js`]))
    : await emitSvelteRuntime(distDir);

  const manifestModules = {};
  const stats = { built: [], cached: [], kvCached: [], total: modules.length };

  for (const mod of modules) {
    const sourceHash = computeModuleSourceHash(mod, root);
    const modCache = cacheIndex.modules[mod.id] ?? { bySourceHash: {}, history: [] };
    cacheIndex.modules[mod.id] = modCache;

    let entry = modCache.bySourceHash[sourceHash];
    let jsContent = null;
    let source = 'built';

    // 1. Check local / CF Builds cache
    if (entry && fs.existsSync(cachedChunkPath(cacheDir, mod.id, entry.contentHash))) {
      jsContent = await readFile(cachedChunkPath(cacheDir, mod.id, entry.contentHash), 'utf8');
      source = 'cache';
    }

    // 2. Optional ASSETS_KV fallback on local cache miss
    if (!jsContent && kvCfg) {
      const kvMetaRaw = await kvGet(kvCfg, `meta/${mod.id}/${sourceHash}.json`);
      if (kvMetaRaw) {
        try {
          const kvMeta = JSON.parse(kvMetaRaw);
          const kvChunk = await kvGet(kvCfg, `chunks/${mod.id}/${kvMeta.contentHash}.js`);
          if (kvChunk) {
            jsContent = kvChunk;
            entry = kvMeta;
            source = 'kv';
            const localPath = cachedChunkPath(cacheDir, mod.id, kvMeta.contentHash);
            await mkdir(path.dirname(localPath), { recursive: true });
            await writeFile(localPath, jsContent);
          }
        } catch { /* ignore malformed kv meta */ }
      }
    }

    // 3. Cache miss -> build ONLY this module
    if (!jsContent) {
      const tmpDir = path.join(tmpBase, mod.id);
      jsContent = await compileModuleChunk(mod, root, tmpDir);
      const contentHash = createHash('sha256').update(jsContent).digest('hex').slice(0, 16);
      const builtAt = new Date().toISOString();
      entry = {
        contentHash,
        sourceHash,
        file: `modules/${mod.id}/${contentHash}.js`,
        size: Buffer.byteLength(jsContent, 'utf8'),
        builtAt,
      };
      const localPath = cachedChunkPath(cacheDir, mod.id, contentHash);
      await mkdir(path.dirname(localPath), { recursive: true });
      await writeFile(localPath, jsContent);
      if (kvCfg) {
        await kvPut(kvCfg, `chunks/${mod.id}/${contentHash}.js`, jsContent);
        await kvPut(kvCfg, `meta/${mod.id}/${sourceHash}.json`, JSON.stringify(entry));
      }
      source = 'built';
    }

    modCache.bySourceHash[sourceHash] = entry;
    // Update retained history (newest first, deduplicated by contentHash, capped at MAX_RETAINED)
    const prevHistory = Array.isArray(modCache.history) ? modCache.history : [];
    const nextHistory = [
      { hash: entry.contentHash, sourceHash: entry.sourceHash, file: entry.file, size: entry.size, builtAt: entry.builtAt },
      ...prevHistory.filter((h) => h.hash !== entry.contentHash),
    ].slice(0, MAX_RETAINED);
    modCache.history = nextHistory;

    // Emit current + retained chunks into dist/modules/<id>/
    const modDistDir = path.join(distDir, 'modules', mod.id);
    await mkdir(modDistDir, { recursive: true });
    await writeFile(path.join(distDir, entry.file), jsContent);

    const retainedInDist = [];
    for (const item of nextHistory) {
      const srcFile = cachedChunkPath(cacheDir, mod.id, item.hash);
      const dstFile = path.join(distDir, item.file);
      if (fs.existsSync(dstFile)) {
        retainedInDist.push(item);
      } else if (fs.existsSync(srcFile)) {
        await writeFile(dstFile, await readFile(srcFile));
        retainedInDist.push(item);
      }
    }

    manifestModules[mod.id] = {
      current: entry.contentHash,
      sourceHash: entry.sourceHash,
      file: entry.file,
      entry: mod.entry,
      exportName: mod.exportName,
      kind: mod.kind,
      isLab: mod.isLab,
      size: entry.size,
      retained: retainedInDist,
    };

    if (source === 'cache') stats.cached.push(mod.id);
    else if (source === 'kv') stats.kvCached.push(mod.id);
    else stats.built.push(mod.id);
  }

  await rm(tmpBase, { recursive: true, force: true });
  await saveCacheIndex(cacheDir, cacheIndex);

  const manifest = {
    schema: BUILDER_SCHEMA,
    generatedAt: new Date().toISOString(),
    runtime: runtimeImports,
    modules: manifestModules,
    coreKept: CORE_KEPT_GAME_MODULES,
  };

  await mkdir(path.join(distDir, 'modules'), { recursive: true });
  await writeFile(path.join(distDir, 'modules', 'manifest.json'), JSON.stringify(manifest, null, 2));

  // Q7: Emit static published-games.json alongside the module manifest
  const published = buildPublishedGames(root);
  await writeFile(path.join(distDir, 'modules', 'published-games.json'), JSON.stringify(published, null, 2));

  // Inject the shared Svelte import map into every app entry. Bare `svelte` imports in the app and in lab chunks resolve to this one runtime.
  let indexHtmlPath = '';
  for (const name of ['index.html', 'god.html', 'editor.html']) {
    const htmlPath = path.join(distDir, name);
    if (!fs.existsSync(htmlPath)) continue;
    if (name === 'index.html') indexHtmlPath = htmlPath;
    const html = await readFile(htmlPath, 'utf8');
    await writeFile(htmlPath, injectImportMap(html, runtimeImports));
  }

  // Regenerate sw.js precache (excluding lazy modules/)
  if (!skipPrecache && indexHtmlPath) {
    await generatePrecache(distDir);
  }

  const elapsedMs = Date.now() - startedAt;
  return { manifest, published, stats, elapsedMs, cacheDir };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const only = onlyArg ? onlyArg.slice('--only='.length).split(',').filter(Boolean) : undefined;
  const result = await buildIncrementalModules({ only });
  const { stats, elapsedMs, cacheDir } = result;
  console.log(
    `incremental modules (${stats.total}): built=${stats.built.length} [${stats.built.join(', ')}] cached=${stats.cached.length} kv=${stats.kvCached.length} in ${elapsedMs}ms (cache: ${cacheDir})`,
  );
}
