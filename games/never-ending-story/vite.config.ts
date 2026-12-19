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
// @ts-expect-error module has no types
import { playgroundsPlugin } from './scripts/playgrounds.mjs';

function modulesPlugin(): Plugin {
  return {
    name: 'nesg-modules',
    // `virtual:nes-module-tags`: { [moduleId]: tags } for modules with tags only (no other manifest fields reach players).
    resolveId(id) {
      if (id === 'virtual:nes-module-tags') return '\0virtual:nes-module-tags';
      if (id === 'virtual:nes-published-games') return '\0virtual:nes-published-games';
      return null;
    },
    async load(id) {
      if (id === '\0virtual:nes-module-tags') {
        // @ts-expect-error module has no types
        const mod = (await import('./scripts/modules.mjs')) as { moduleTags(): Record<string, Record<string, boolean | string>> };
        return `export default ${JSON.stringify(mod.moduleTags())};`;
      }
      if (id === '\0virtual:nes-published-games') {
        // @ts-expect-error module has no types
        const pub = (await import('./scripts/publishedGames.mjs')) as { publishedGameCards(): unknown[] };
        return `export default ${JSON.stringify(pub.publishedGameCards())};`;
      }
      return null;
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
      server.middlewares.use('/modules/published-games.json', async (_req, res) => {
        // @ts-expect-error module has no types
        const pub = (await import('./scripts/publishedGames.mjs')) as { buildPublishedGames(): unknown };
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(pub.buildPublishedGames()));
      });
    },
  };
}

/** One Svelte for the host and for dist/modules/<id>/*.js. The import map in each HTML file resolves these. */
function externalSveltePlugin(): Plugin {
  return {
    name: 'nes-external-svelte',
    apply: 'build',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'svelte' || id.startsWith('svelte/')) return { id, external: true };
      return null;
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

/** The app and incremental lab chunks must share one Svelte module. Lab chunks import it through the import map emitted by scripts/buildModules.mjs; bundling a second copy leaves their effects and context unset. */
function externalSvelte(id: string): boolean {
  return id === 'svelte' || id.startsWith('svelte/');
}

export default defineConfig({
  plugins: [externalSveltePlugin(), svelte(), assetManifestPlugin(), playgroundsPlugin(), modulesPlugin(), precachePlugin(), editorFilesPlugin(), flowEditorDataPlugin(), checkEditorBundlePlugin(), publishedAssetsPlugin()],
  base: './',
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      external: externalSvelte,
      input: { main: 'index.html', god: 'god.html', editor: 'editor.html' },
    },
  },
});
