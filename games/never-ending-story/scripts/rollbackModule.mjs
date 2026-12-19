#!/usr/bin/env node
/**
 * Per-module rollback CLI & library (Q6).
 *
 * Switches dist/modules/manifest.json's active pointer for one module back to a
 * previously retained content-hashed chunk (without rebuilding or deleting chunks).
 *
 * Usage:
 *   node scripts/rollbackModule.mjs <moduleId> [targetHash] [--dry-run] [--list]
 *     [--dist <distDir>] [--cache <cacheDir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultCacheDir } from './buildModules.mjs';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function readModuleManifest(distDir) {
  const manifestPath = path.join(distDir, 'modules', 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`module manifest not found at ${manifestPath}; run build first`);
  }
  return {
    manifestPath,
    manifest: JSON.parse(fs.readFileSync(manifestPath, 'utf8')),
  };
}

export function listModuleHistory({ distDir, moduleId }) {
  const { manifest } = readModuleManifest(distDir);
  const mod = manifest.modules?.[moduleId];
  if (!mod) throw new Error(`unknown incremental module "${moduleId}"`);
  return {
    moduleId,
    current: mod.current,
    file: mod.file,
    retained: Array.isArray(mod.retained) ? mod.retained : [],
  };
}

/**
 * Roll back a single module in dist/modules/manifest.json to a retained content hash.
 * If targetHash is omitted, selects the most recent retained hash different from current.
 */
export function rollbackModule({
  distDir = path.join(DEFAULT_ROOT, 'dist'),
  cacheDir = defaultCacheDir(),
  moduleId,
  targetHash = null,
  dryRun = false,
}) {
  if (!moduleId) throw new Error('moduleId is required');
  const { manifestPath, manifest } = readModuleManifest(distDir);
  const mod = manifest.modules?.[moduleId];
  if (!mod) throw new Error(`unknown incremental module "${moduleId}"`);

  const retained = Array.isArray(mod.retained) ? mod.retained : [];
  const chosen = targetHash
    ? retained.find((r) => r.hash === targetHash)
    : retained.find((r) => r.hash !== mod.current);

  if (!chosen) {
    if (targetHash) {
      const available = retained.map((r) => r.hash).join(', ') || '(none)';
      throw new Error(`hash "${targetHash}" is not in retained history for "${moduleId}" (available: ${available})`);
    }
    throw new Error(`no previous retained hash available to roll back "${moduleId}" (current: ${mod.current})`);
  }

  if (chosen.hash === mod.current) {
    return {
      changed: false,
      moduleId,
      previous: mod.current,
      current: chosen.hash,
      file: chosen.file,
      dryRun,
    };
  }

  const distChunkPath = path.join(distDir, chosen.file);
  const cacheChunkPath = path.join(cacheDir, 'chunks', moduleId, `${chosen.hash}.js`);
  let restoredFromCache = false;

  if (!fs.existsSync(distChunkPath)) {
    if (!fs.existsSync(cacheChunkPath)) {
      throw new Error(`retained chunk missing on disk and in cache: ${chosen.file}`);
    }
    if (!dryRun) {
      fs.mkdirSync(path.dirname(distChunkPath), { recursive: true });
      fs.copyFileSync(cacheChunkPath, distChunkPath);
      restoredFromCache = true;
    }
  }

  const previous = mod.current;
  if (!dryRun) {
    mod.current = chosen.hash;
    mod.sourceHash = chosen.sourceHash ?? mod.sourceHash;
    mod.file = chosen.file;
    mod.rolledBackFrom = previous;
    mod.rolledBackAt = new Date().toISOString();
    manifest.generatedAt = new Date().toISOString();
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  }

  return {
    changed: true,
    moduleId,
    previous,
    current: chosen.hash,
    file: chosen.file,
    restoredFromCache,
    dryRun,
  };
}

function parseArgs(argv) {
  const opts = { moduleId: null, targetHash: null, list: false, dryRun: false, distDir: path.join(DEFAULT_ROOT, 'dist'), cacheDir: defaultCacheDir() };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--list') opts.list = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--dist') opts.distDir = path.resolve(argv[++i]);
    else if (a === '--cache') opts.cacheDir = path.resolve(argv[++i]);
    else positional.push(a);
  }
  opts.moduleId = positional[0] ?? null;
  opts.targetHash = positional[1] ?? null;
  return opts;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.moduleId) {
    console.error('Usage: node scripts/rollbackModule.mjs <moduleId> [targetHash] [--list] [--dry-run]');
    process.exit(2);
  }
  try {
    if (opts.list) {
      const info = listModuleHistory(opts);
      console.log(JSON.stringify(info, null, 2));
    } else {
      const res = rollbackModule(opts);
      console.log(JSON.stringify(res, null, 2));
    }
  } catch (err) {
    console.error(String(err instanceof Error ? err.message : err));
    process.exit(1);
  }
}
