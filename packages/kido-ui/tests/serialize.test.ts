import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createKidoRendererEngine,
  cssVarsStyleAdapter,
  KIDO_RESOLVED_CONTRACT_VERSION,
  kidoDefaultTheme,
  parseSerializedResolvedTree,
  serializeResolvedTree,
  serializeResolvedTreeToJson,
  type KidoSchemaDocument,
} from "../src/index.js";

const SWIFT_CONTRACT_DOC: KidoSchemaDocument = {
  schema: "kido-ui/0.1",
  id: "swift-contract-doc",
  title: "SwiftUI Contract",
  description: "Round-trip JSON verification",
  state: {
    title: "Hello iOS",
    count: 3,
    enabled: true,
    items: [{ id: "1", label: "First" }],
  },
  root: {
    id: "root",
    "ui:component": "page",
    props: { title: "SwiftUI Contract", badge: "iOS" },
    children: [
      {
        id: "toggle-1",
        "ui:component": "toggle",
        bind: "enabled",
        props: { label: "Notifications", action: "toggleNotify" },
      },
      {
        id: "btn-1",
        "ui:component": "button",
        props: { label: "Confirm", action: "confirm", payload: { step: 2 } },
      },
    ],
  },
};

describe("SwiftUI resolved-tree JSON contract (serializeResolvedTree)", () => {
  it("serializes and round-trips KidoEngineSnapshot cleanly", () => {
    const engine = createKidoRendererEngine({
      document: { uiSchema: SWIFT_CONTRACT_DOC },
      theme: kidoDefaultTheme,
      styleAdapter: cssVarsStyleAdapter,
    });

    const serialized = serializeResolvedTree(engine.getSnapshot());
    expect(serialized.contract).toBe(KIDO_RESOLVED_CONTRACT_VERSION);
    expect(serialized.schema).toBe("kido-ui/0.1");
    expect(serialized.schemaId).toBe("swift-contract-doc");
    expect(serialized.theme).toEqual({
      id: "kido-default",
      name: kidoDefaultTheme.name,
      colorScheme: kidoDefaultTheme.colorScheme,
    });
    expect(typeof serialized.tokens.semantic.bgCanvas).toBe("string");
    expect(typeof serialized.tokens.component.stackGap).toBe("string");
    expect(serialized.tree).toHaveLength(1);
    expect(serialized.tree[0].children).toHaveLength(2);

    const json = serializeResolvedTreeToJson(engine.getSnapshot(), true);
    const reparsed = parseSerializedResolvedTree(json);
    expect(reparsed).toEqual(serialized);
  });

  it("rejects invalid or unsupported contract versions", () => {
    expect(() =>
      parseSerializedResolvedTree(JSON.stringify({ contract: "unknown/9.9", schemaId: "x", tree: [] })),
    ).toThrow(/Unsupported Kido serialized contract/);

    expect(() =>
      parseSerializedResolvedTree(JSON.stringify({ contract: KIDO_RESOLVED_CONTRACT_VERSION, tree: [] })),
    ).toThrow(/missing schemaId/);
  });

  it("matches the contract version declared in swift/Sources/KidoUI/KidoSchema.swift", () => {
    const swiftSchemaPath = path.resolve(
      import.meta.dirname,
      "../swift/Sources/KidoUI/KidoSchema.swift",
    );
    const swiftSrc = readFileSync(swiftSchemaPath, "utf8");
    expect(swiftSrc).toContain(`"${KIDO_RESOLVED_CONTRACT_VERSION}"`);
  });
});
