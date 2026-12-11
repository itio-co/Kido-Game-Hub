// Storybook builds with its own minimal Vite config: the game's config also runs the module registry, asset manifest,
// service-worker precache and editor-file plugins, none of which belong in a component catalogue.
import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// The real settings dialog imports the game's lab list, which reads this virtual module (module tags). Stories need none.
const tagsStub: Plugin = {
  name: 'sb-nes-module-tags',
  resolveId: (id) => (id === 'virtual:nes-module-tags' ? '\0virtual:nes-module-tags' : null),
  load: (id) => (id === '\0virtual:nes-module-tags' ? 'export default {};' : null),
};

export default defineConfig({
  plugins: [svelte(), tagsStub],
  base: './',
  publicDir: false,
});
