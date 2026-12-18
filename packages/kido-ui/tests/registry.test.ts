import { describe, expect, it } from "vitest";
import {
  BUILTIN_KIDO_COMPONENTS,
  createDefaultComponentRegistry,
  KidoComponentRegistry,
} from "../src/core/index.js";

describe("KidoComponentRegistry", () => {
  it("registers all 14 Phase 1 foundational components plus code-editor, dock-layout and device-viewport", () => {
    const registry = createDefaultComponentRegistry();
    expect(registry.list()).toHaveLength(23);
    for (const def of BUILTIN_KIDO_COMPONENTS) {
      expect(registry.has(def.type)).toBe(true);
      expect(registry.get(def.type)?.slots).toContain("root");
    }
  });

  it("supports registering custom components and creating scoped subsets for NES UI", () => {
    const registry = createDefaultComponentRegistry();
    registry.register({
      type: "nes-coin-counter",
      displayName: "NES Coin Counter",
      category: "feedback",
      supportsChildren: false,
      supportsBind: true,
      slots: ["root", "icon", "count"],
    });
    expect(registry.has("nes-coin-counter")).toBe(true);

    const nesSubset = registry.subset(["page", "panel", "table", "button", "nes-coin-counter"]);
    expect(nesSubset.list().map((c) => c.type)).toEqual([
      "page",
      "panel",
      "table",
      "button",
      "nes-coin-counter",
    ]);
    expect(nesSubset.has("tabs")).toBe(false);
  });

  it("throws when requesting an unknown component in subset()", () => {
    const empty = new KidoComponentRegistry([]);
    expect(() => empty.subset(["non-existent"])).toThrow(/unknown component type/i);
  });
  it("registers the reusable code-editor component with Code View / Editor defaults", () => {
    const registry = createDefaultComponentRegistry();
    const def = registry.get("code-editor");
    expect(def).toBeDefined();
    expect(def?.supportsBind).toBe(true);
    expect(def?.supportsChildren).toBe(false);
    expect(def?.defaultProps).toEqual({ language: "yaml", readOnly: true, height: "100%", theme: "kido-dark" });
  });
  it("registers all 6 Enterprise/ERP components (data-table, master-detail, stepper, modal, drawer, file-upload)", () => {
    const registry = createDefaultComponentRegistry();
    for (const type of ["data-table", "master-detail", "stepper", "modal", "drawer", "file-upload"]) {
      const def = registry.get(type);
      expect(def, `Expected ${type} to be registered`).toBeDefined();
      expect(def?.slots).toContain("root");
    }
    expect(registry.get("data-table")?.defaultProps).toMatchObject({
      sortable: true,
      filterable: true,
      paginated: true,
      pageSize: 10,
      selectable: "none",
    });
  });

  it("registers the declarative dock-layout 4-zone workbench component", () => {
    const registry = createDefaultComponentRegistry();
    const def = registry.get("dock-layout");
    expect(def).toBeDefined();
    expect(def?.category).toBe("layout");
    expect(def?.supportsChildren).toBe(true);
    expect(def?.slots).toEqual(["root", "left", "main", "right", "bottom"]);
  });
});
