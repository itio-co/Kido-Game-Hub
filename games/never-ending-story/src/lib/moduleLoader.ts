/**
 * Runtime loader for incremental content-hashed module chunks (dist/modules/manifest.json).
 *
 * In production/preview builds, fetches `./modules/manifest.json` (cache: 'no-cache' so a
 * per-module rollback takes effect immediately on reload) and dynamically imports the chunk
 * URL for the requested module id.
 *
 * In `vite dev` or unit tests (where `modules/manifest.json` is not built yet), returns null
 * so callers seamlessly fall back to Vite's native dynamic `import()`.
 */
import type { Component } from 'svelte';

export type RetainedModuleChunk = {
  hash: string;
  sourceHash?: string;
  file: string;
  size?: number;
  builtAt?: string;
};

export type ModuleManifestEntry = {
  current: string;
  sourceHash: string;
  file: string;
  entry: string;
  exportName: string | null;
  kind: string;
  isLab: boolean;
  size?: number;
  retained: RetainedModuleChunk[];
  rolledBackFrom?: string;
  rolledBackAt?: string;
};

export type ModuleManifest = {
  schema: number;
  generatedAt: string;
  runtime: Record<string, string>;
  modules: Record<string, ModuleManifestEntry>;
};

let manifestPromise: Promise<ModuleManifest | null> | null = null;

/** Reset cached manifest (used by tests or after a manual refresh). */
export function resetModuleManifestCache(): void {
  manifestPromise = null;
}

export async function fetchModuleManifest(): Promise<ModuleManifest | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  if (!manifestPromise) {
    manifestPromise = fetch('./modules/manifest.json', { cache: 'no-cache' })
      .then(async (res) => {
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') ?? '';
        if (!ct.includes('json')) return null;
        const data = (await res.json()) as Partial<ModuleManifest>;
        if (!data || typeof data.modules !== 'object') return null;
        return data as ModuleManifest;
      })
      .catch(() => null);
  }
  return manifestPromise;
}

/**
 * Resolve and dynamically import a built incremental module chunk from `modules/manifest.json`.
 * Returns the imported ES module namespace, or null when running in dev / manifest missing.
 */
export async function loadModuleNamespace(moduleId: string): Promise<Record<string, unknown> | null> {
  const manifest = await fetchModuleManifest();
  const entry = manifest?.modules?.[moduleId];
  if (!entry?.file) return null;
  const href = new URL(`./${entry.file}`, document.baseURI).href;
  return (await import(/* @vite-ignore */ href)) as Record<string, unknown>;
}

/**
 * Load a Svelte component from an incremental module chunk, falling back to Vite's native
 * dynamic import in dev/test environments.
 */
export async function loadGameComponent<Props extends Record<string, unknown>>(
  moduleId: string,
  exportName: string,
  fallback: () => Promise<Record<string, unknown>>,
): Promise<Component<Props>> {
  const ns = (await loadModuleNamespace(moduleId)) ?? (await fallback());
  const comp = (ns[exportName] ?? ns.default) as Component<Props> | undefined;
  if (!comp) throw new Error(`module "${moduleId}" did not export "${exportName}"`);
  return comp;
}
