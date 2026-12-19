import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const PKG_ROOT = resolve(import.meta.dirname, "..");

function walkFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist" || entry === "dist-demo") continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

const IMPORT_RE = /(?:import|export)\s+(?:type\s+)?(?:[^"'()]*?from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

describe("Standalone repo-extraction & architecture boundaries", () => {
  it("has ZERO relative imports escaping packages/kido-ui/", () => {
    const dirs = ["src", "demo", "tests", "examples"].map((d) => join(PKG_ROOT, d));
    const violations: string[] = [];

    for (const dir of dirs) {
      for (const file of walkFiles(dir, [".ts", ".tsx", ".svelte", ".js", ".mjs"])) {
        const content = readFileSync(file, "utf8");
        for (const match of content.matchAll(IMPORT_RE)) {
          const spec = match[1] ?? match[2];
          if (!spec || !spec.startsWith(".")) continue;
          const resolved = resolve(dirname(file), spec);
          const rel = relative(PKG_ROOT, resolved);
          if (rel.startsWith("..")) {
            violations.push(`${relative(PKG_ROOT, file)} -> ${spec}`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("keeps src/core/ 100% pure TypeScript with ZERO framework or Monaco imports", () => {
    const coreDir = join(PKG_ROOT, "src/core");
    const forbidden = ["svelte", "react", "react-dom", "vue", "monaco-editor"];
    const violations: string[] = [];

    for (const file of walkFiles(coreDir, [".ts", ".tsx"])) {
      const content = readFileSync(file, "utf8");
      for (const match of content.matchAll(IMPORT_RE)) {
        const spec = match[1] ?? match[2];
        if (!spec) continue;
        if (
          forbidden.some((pkg) => spec === pkg || spec.startsWith(`${pkg}/`)) ||
          spec.includes("adapters/")
        ) {
          violations.push(`${relative(PKG_ROOT, file)} -> ${spec}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("declares complete exports map and optional peerDependencies in package.json", () => {
    const pkg = JSON.parse(readFileSync(join(PKG_ROOT, "package.json"), "utf8"));
    for (const subpath of [".", "./core", "./svelte", "./react", "./vue", "./styles/*", "./style/kido-vars.css"]) {
      expect(pkg.exports[subpath], `missing export "${subpath}"`).toBeDefined();
    }
    for (const peer of ["svelte", "react", "vue"]) {
      expect(pkg.peerDependencies[peer], `missing peerDependency "${peer}"`).toBeDefined();
      expect(pkg.peerDependenciesMeta[peer]?.optional).toBe(true);
    }
  });
});
