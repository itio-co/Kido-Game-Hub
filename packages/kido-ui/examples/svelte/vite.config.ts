import { defineConfig, type PluginOption } from "vite";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";

const exampleDir = import.meta.dirname;
const pkgRoot = path.resolve(exampleDir, "../..");

// Resolve @itio/kido-ui from this package's source so the example runs without a prior library build.
export const kidoUiAliases = {
  "@itio/kido-ui/svelte": path.resolve(pkgRoot, "src/adapters/svelte/index.ts"),
  "@itio/kido-ui/react": path.resolve(pkgRoot, "src/adapters/react/index.ts"),
  "@itio/kido-ui/vue": path.resolve(pkgRoot, "src/adapters/vue/index.ts"),
  "@itio/kido-ui/style/kido-vars.css": path.resolve(pkgRoot, "src/adapters/style/kido-vars.css"),
  "@itio/kido-ui/style": path.resolve(pkgRoot, "src/adapters/style/index.ts"),
  "@itio/kido-ui/themes": path.resolve(pkgRoot, "src/themes/index.ts"),
  "@itio/kido-ui/core": path.resolve(pkgRoot, "src/core/index.ts"),
  "@itio/kido-ui": path.resolve(pkgRoot, "src/index.ts"),
};

export default defineConfig({
  root: exampleDir,
  base: "./",
  plugins: [tailwindcss(), svelte()],
  resolve: { alias: kidoUiAliases },
  build: { outDir: path.resolve(exampleDir, "dist"), emptyOutDir: true },
  server: { port: 5181, strictPort: true, fs: { allow: [pkgRoot] } },
  preview: { port: 5181, strictPort: true },
});
