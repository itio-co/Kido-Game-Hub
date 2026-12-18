import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

const dir = import.meta.dirname;

export default defineConfig({
  root: path.resolve(dir, "demo"),
  // Relative asset URLs so the built demo (dist-demo/) also works when NES serves it under a subpath
  // such as /never/playgrounds/kido-ui/ (nes-admin-playgrounds-menu).
  base: "./",
  plugins: [tailwindcss(), svelte()],
  resolve: {
    alias: {
      "@itio/kido-ui/editor": path.resolve(dir, "src/editor/svelte.ts"),
      "@itio/kido-ui/svelte": path.resolve(dir, "src/adapters/svelte/index.ts"),
      "@itio/kido-ui/style/kido-vars.css": path.resolve(dir, "src/adapters/style/kido-vars.css"),
      "@itio/kido-ui/style": path.resolve(dir, "src/adapters/style/index.ts"),
      "@itio/kido-ui/themes": path.resolve(dir, "src/themes/index.ts"),
      "@itio/kido-ui/core": path.resolve(dir, "src/core/index.ts"),
      "@itio/kido-ui": path.resolve(dir, "src/index.ts"),
    },
  },
  build: {
    outDir: path.resolve(dir, "dist-demo"),
    emptyOutDir: true,
  },
  server: {
    port: 5179,
  },
});
