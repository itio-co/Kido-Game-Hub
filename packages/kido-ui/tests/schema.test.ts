import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  createDefaultComponentRegistry,
  findNodeById,
  KidoSchemaError,
  parseKidoSchema,
  validateKidoSchema,
} from "../src/core/index.js";

describe("YAML UI Schema parser & validator", () => {
  const registry = createDefaultComponentRegistry();

  it("parses and validates a valid kido-ui/0.1 YAML document", () => {
    const yaml = `
schema: kido-ui/0.1
id: sample-form
density: compact
state:
  role: admin
root:
  id: root-page
  ui:component: page
  props:
    title: Sample
  children:
    - id: role-input
      ui:component: text-input
      bind: role
      dependsOn:
        visibleWhen:
          path: role
          equals: admin
`;
    const doc = parseKidoSchema(yaml, registry);
    expect(doc.schema).toBe("kido-ui/0.1");
    expect(doc.id).toBe("sample-form");
    expect(doc.density).toBe("compact");
    expect(findNodeById(doc.root, "role-input")?.bind).toBe("role");
  });

  it("rejects unsupported schema versions, duplicate ids, and unknown components", () => {
    const badYaml = `
schema: kido-ui/9.9
id: broken
root:
  id: dup
  ui:component: page
  children:
    - id: dup
      ui:component: mystery-element
`;
    const result = validateKidoSchema(
      {
        schema: "kido-ui/9.9",
        id: "broken",
        root: {
          id: "dup",
          "ui:component": "page",
          children: [{ id: "dup", "ui:component": "mystery-element" }],
        },
      },
      registry
    );
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.path === "$.schema")).toBe(true);
    expect(result.issues.some((i) => i.message.includes("Duplicate node id"))).toBe(true);
    expect(result.issues.some((i) => i.message.includes("Unknown component"))).toBe(true);
    expect(() => parseKidoSchema(badYaml, registry)).toThrow(KidoSchemaError);
  });

  it("validates both real pilot YAML schemas (Admin Tool + NES Inspector)", () => {
    const adminPath = path.resolve(import.meta.dirname, "../demo/schemas/admin-user-profile.ui.yaml");
    const nesPath = path.resolve(import.meta.dirname, "../demo/schemas/nes-inspector.ui.yaml");

    const adminDoc = parseKidoSchema(readFileSync(adminPath, "utf8"), registry);
    const nesDoc = parseKidoSchema(readFileSync(nesPath, "utf8"), registry);

    expect(adminDoc.id).toBe("kido-admin-user-profile");
    expect(adminDoc.density).toBe("compact");
    expect(nesDoc.id).toBe("nes-case-inspector");
    expect(nesDoc.density).toBe("comfortable");
    // Split pilots keep UI Schema pure: no inline state.
    expect(adminDoc.state).toBeUndefined();
    expect(nesDoc.state).toBeUndefined();
  });
});
