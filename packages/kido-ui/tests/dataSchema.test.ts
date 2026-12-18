import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  createKidoRendererEngine,
  parseKidoData,
  parseKidoDataSchema,
  validateKidoData,
  KidoDataSchemaError,
} from "../src/core/index.js";
import { tailwindStyleAdapter } from "../src/adapters/style/index.js";
import { kidoDefaultTheme } from "../src/themes/index.js";

const demo = (f: string) => readFileSync(path.resolve(import.meta.dirname, "../demo/schemas", f), "utf8");

describe("Data Schema parser & validator", () => {
  it("parses YAML Data Schemas and validates type, required, enum, format, length, and ranges", () => {
    const schema = parseKidoDataSchema(`
type: object
required: [name, role]
properties:
  name:
    type: string
    minLength: 2
  email:
    type: string
    format: email
  role:
    type: string
    enum: [admin, viewer]
  age:
    type: integer
    minimum: 0
    maximum: 120
  tags:
    type: array
    items:
      type: string
`);
    expect(validateKidoData({ name: "Mali", role: "admin", email: "mali@itio.co", age: 90, tags: ["a"] }, schema).valid).toBe(true);

    const bad = validateKidoData({ name: "M", role: "god", email: "not-an-email", age: 200, tags: [1] }, schema);
    expect(bad.valid).toBe(false);
    const keywords = bad.errors.map((e) => `${e.path}:${e.keyword}`);
    expect(keywords).toContain("name:minLength");
    expect(keywords).toContain("role:enum");
    expect(keywords).toContain("email:format");
    expect(keywords).toContain("age:maximum");
    expect(keywords).toContain("tags[0]:type");

    const missing = validateKidoData({ name: "" }, schema);
    expect(missing.errors.filter((e) => e.keyword === "required").map((e) => e.path).sort()).toEqual(["name", "role"]);
  });

  it("rejects malformed Data Schemas", () => {
    expect(() => parseKidoDataSchema("type: bogus")).toThrow(KidoDataSchemaError);
    expect(() => parseKidoDataSchema("type: object\nrequired: name")).toThrow(KidoDataSchemaError);
  });

  it("validates both pilot Data files against their pilot Data Schemas", () => {
    for (const base of ["admin-user-profile", "nes-inspector"]) {
      const data = parseKidoData(demo(`${base}.data.yaml`));
      const schema = parseKidoDataSchema(demo(`${base}.schema.yaml`));
      const result = validateKidoData(data, schema);
      expect(result.errors).toEqual([]);
    }
  });
});

describe("Separated trio { uiSchema, data, dataSchema } in KidoRendererEngine", () => {
  it("loads UI Schema, Data, and Data Schema separately and exposes live validation errors in snapshots", () => {
    const engine = createKidoRendererEngine({
      document: {
        uiSchema: demo("admin-user-profile.ui.yaml"),
        data: demo("admin-user-profile.data.yaml"),
        dataSchema: demo("admin-user-profile.schema.yaml"),
      },
      styleAdapter: tailwindStyleAdapter,
      theme: kidoDefaultTheme,
    });

    let snap = engine.getSnapshot();
    expect(snap.density).toBe("compact");
    expect(snap.valid).toBe(true);
    expect(snap.errors).toEqual([]);
    expect((snap.data.profile as Record<string, unknown>).name).toBe("Sanguansak P.");
    expect(snap.data).toBe(snap.state);

    const seen: number[] = [];
    engine.subscribe((s) => seen.push(s.errors.length));

    engine.setValue("profile.email", "broken");
    snap = engine.getSnapshot();
    expect(snap.valid).toBe(false);
    expect(snap.errors.some((e) => e.path === "profile.email" && e.keyword === "format")).toBe(true);

    engine.setValue("profile.role", "superuser");
    expect(engine.getSnapshot().errors.some((e) => e.path === "profile.role" && e.keyword === "enum")).toBe(true);

    engine.setValue("profile.email", "ok@itio.co");
    engine.setValue("profile.role", "editor");
    expect(engine.getSnapshot().valid).toBe(true);
    expect(seen.length).toBe(4);
  });

  it("accepts uiSchema/data/dataSchema as top-level options and keeps inline state: backward compatible", () => {
    const separate = createKidoRendererEngine({
      uiSchema: demo("nes-inspector.ui.yaml"),
      data: demo("nes-inspector.data.yaml"),
      dataSchema: demo("nes-inspector.schema.yaml"),
      styleAdapter: tailwindStyleAdapter,
      theme: kidoDefaultTheme,
    });
    expect(separate.getSnapshot().density).toBe("comfortable");
    expect(separate.getData().selectedItemId).toBe("clue-drawer-key");

    const legacy = createKidoRendererEngine({
      schema: `
schema: kido-ui/0.1
id: legacy
state:
  name: Legacy
root:
  id: t
  ui:component: text
  bind: name
`,
      initialState: {},
      dataSchema: { type: "object", required: ["name"] },
      styleAdapter: tailwindStyleAdapter,
      theme: kidoDefaultTheme,
    });
    expect(legacy.getSnapshot().data.name).toBe("Legacy");
    expect(legacy.getSnapshot().valid).toBe(true);
    legacy.setValue("name", "");
    expect(legacy.getSnapshot().errors[0]?.keyword).toBe("required");
  });

  it("switches pilots with setDocument and resets Data + Data Schema together", () => {
    const engine = createKidoRendererEngine({
      uiSchema: demo("admin-user-profile.ui.yaml"),
      data: demo("admin-user-profile.data.yaml"),
      dataSchema: demo("admin-user-profile.schema.yaml"),
      styleAdapter: tailwindStyleAdapter,
      theme: kidoDefaultTheme,
    });
    engine.setDocument(
      {
        uiSchema: demo("nes-inspector.ui.yaml"),
        data: demo("nes-inspector.data.yaml"),
        dataSchema: demo("nes-inspector.schema.yaml"),
      },
      "comfortable"
    );
    const snap = engine.getSnapshot();
    expect(snap.schemaId).toBe("nes-case-inspector");
    expect(snap.data.caseSettings).toBeDefined();
    expect(snap.data.profile).toBeUndefined();
    expect(snap.valid).toBe(true);
    engine.setDataSchema(undefined);
    expect(engine.getSnapshot().errors).toEqual([]);
  });
});
