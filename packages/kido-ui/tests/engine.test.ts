import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  createKidoRendererEngine,
  type KidoResolvedNode,
} from "../src/core/index.js";
import { cssVarsStyleAdapter, tailwindStyleAdapter } from "../src/adapters/style/index.js";
import { kidoDefaultTheme, nesTheme } from "../src/themes/index.js";

function findResolved(nodes: KidoResolvedNode[], id: string): KidoResolvedNode | undefined {
  for (const n of nodes) {
    if (n.id === id) return n;
    const nested = findResolved(n.children, id);
    if (nested) return nested;
  }
  return undefined;
}

describe("KidoRendererEngine (framework-agnostic core)", () => {
  const sampleYaml = `
schema: kido-ui/0.1
id: engine-test
density: compact
state:
  profile:
    role: admin
    readOnly: false
root:
  id: page-1
  ui:component: page
  children:
    - id: admin-panel
      ui:component: panel
      dependsOn:
        visibleWhen:
          path: profile.role
          equals: admin
      children:
        - id: save-btn
          ui:component: button
          props:
            label: Save
            variant: primary
            action: saveProfile
          dependsOn:
            enabledWhen:
              path: profile.readOnly
              falsy: true
`;

  it("resolves nodes, evaluates dependsOn, binds values, and notifies subscribers on state/adapter/theme changes", () => {
    const engine = createKidoRendererEngine({
      schema: sampleYaml,
      styleAdapter: tailwindStyleAdapter,
      theme: kidoDefaultTheme,
    });

    const versions: number[] = [];
    const unsubscribe = engine.subscribe((snap) => versions.push(snap.version));

    let snap = engine.getSnapshot();
    expect(snap.styleAdapterId).toBe("tailwind");
    expect(snap.density).toBe("compact");
    expect(findResolved(snap.tree, "admin-panel")?.visible).toBe(true);
    expect(findResolved(snap.tree, "save-btn")?.disabled).toBe(false);

    // Trigger dependsOn.enabledWhen -> disabled
    engine.setValue("profile.readOnly", true);
    snap = engine.getSnapshot();
    expect(findResolved(snap.tree, "save-btn")?.disabled).toBe(true);

    // Trigger dependsOn.visibleWhen -> hidden
    engine.setValue("profile.role", "viewer");
    snap = engine.getSnapshot();
    expect(findResolved(snap.tree, "admin-panel")?.visible).toBe(false);

    // Hot-swap style adapter & theme & density without touching schema
    engine.setStyleAdapter(cssVarsStyleAdapter);
    engine.setTheme(nesTheme);
    engine.setDensity("comfortable");
    snap = engine.getSnapshot();
    expect(snap.styleAdapterId).toBe("css-vars");
    expect(snap.theme.id).toBe("nes-parchment");
    expect(snap.density).toBe("comfortable");
    expect(snap.tokens.cssVars["--kido-bg-canvas"]).toBe("#e9d7b8");

    // Dispatch action
    engine.dispatch({ type: "saveProfile", nodeId: "save-btn", component: "button" });
    expect(engine.getSnapshot().actionLog[0]?.type).toBe("saveProfile");

    expect(versions.length).toBeGreaterThanOrEqual(5);
    unsubscribe();
  });

  it("enforces zero Svelte imports or runes in core, style adapters, and themes", () => {
    const dirs = [
      path.resolve(import.meta.dirname, "../src/core"),
      path.resolve(import.meta.dirname, "../src/adapters/style"),
      path.resolve(import.meta.dirname, "../src/themes"),
      path.resolve(import.meta.dirname, "../src/editor"),
    ];
    for (const dir of dirs) {
      for (const file of readdirSync(dir)) {
        if (!file.endsWith(".ts") || file === "svelte.ts") continue;
        const content = readFileSync(path.join(dir, file), "utf8");
        expect(content).not.toMatch(/monaco/i);
        expect(content).not.toMatch(/from\s+["']svelte/);
        expect(content).not.toMatch(/\$state|\$derived|\$effect|\$props/);
      }
    }
  });
});
