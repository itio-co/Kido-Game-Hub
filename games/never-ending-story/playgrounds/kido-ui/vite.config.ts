// Kido UI Playground (nes-admin-playgrounds-menu, nes-use-kido-ui-npm): the standalone Kido UI demo, moved here from
// packages/kido-ui/demo. It imports @itio/kido-ui from npm (node_modules), and scripts/playgrounds.mjs builds it into
// dist/playgrounds/kido-ui/ during the NES build.
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

const dir = import.meta.dirname;

export default defineConfig({
  root: dir,
  // Relative asset URLs so the built page also works when NES serves it under a subpath such as /never/playgrounds/kido-ui/.
  base: './',
  plugins: [tailwindcss(), svelte()],
  resolve: {
    // The playground and the NES app must share one Svelte runtime.
    dedupe: ['svelte'],
  },
  build: {
    outDir: path.resolve(dir, '../../dist/playgrounds/kido-ui'),
    emptyOutDir: true,
  },
  server: {
    port: 5179,
  },
});
