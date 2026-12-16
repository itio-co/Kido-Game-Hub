import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { editorFilesPlugin } from './scripts/editorFilesPlugin.mjs';
import { flowEditorDataPlugin } from './scripts/flowEditorData.mjs';
// @ts-expect-error module has no types
import { checkEditorBundlePlugin } from './scripts/checkEditorBundle.mjs';
// @ts-expect-error module has no types
import { publishedAssetsPlugin } from './scripts/publishAssets.mjs';
// @ts-expect-error module has no types
import { assetManifestPlugin } from './scripts/assetManifest.mjs';

function modulesPlugin(): Plugin {
  return {
    name: 'nesg-modules',
    // `virtual:nes-module-tags`: { [moduleId]: tags } for modules with tags only (no other manifest fields reach players).
    resolveId(id) {
      return id === 'virtual:nes-module-tags' ? '\0virtual:nes-module-tags' : null;
    },
    async load(id) {
      if (id !== '\0virtual:nes-module-tags') return null;
      // @ts-expect-error module has no types
      const mod = (await import('./scripts/modules.mjs')) as { moduleTags(): Record<string, Record<string, boolean | string>> };
      return `export default ${JSON.stringify(mod.moduleTags())};`;
    },
    async buildStart() {
      // @ts-expect-error module has no types
      const mod = (await import('./scripts/modules.mjs')) as { checkBoundaries(): string[] };
      const errors = mod.checkBoundaries();
      if (errors.length) this.error(`module boundary violations:\n${errors.join('\n')}`);
    },
    async generateBundle() {
      // @ts-expect-error module has no types
      const mod = (await import('./scripts/modules.mjs')) as { buildRegistry(): unknown };
      this.emitFile({ type: 'asset', fileName: 'modules.json', source: JSON.stringify(mod.buildRegistry(), null, 2) });
    },
    configureServer(server) {
      server.middlewares.use('/modules.json', async (_req, res) => {
        // @ts-expect-error module has no types
        const mod = (await import('./scripts/modules.mjs')) as { buildRegistry(): unknown };
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(mod.buildRegistry()));
      });
    },
  };
}

function precachePlugin(): Plugin {
  let outDir = '';
  return {
    name: 'nesg-precache',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      // precache.mjs is a Node build script and has no declaration file.
      // @ts-expect-error module has no types
      return import('./scripts/precache.mjs').then((mod) =>
        (mod as { generatePrecache(dir: string): Promise<void> }).generatePrecache(outDir),
      );
    },
  };
}

export default defineConfig({
  plugins: [svelte(), assetManifestPlugin(), modulesPlugin(), precachePlugin(), editorFilesPlugin(), flowEditorDataPlugin(), checkEditorBundlePlugin(), publishedAssetsPlugin()],
  base: './',
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: { input: { main: 'index.html', god: 'god.html', editor: 'editor.html' } },
  },
});
