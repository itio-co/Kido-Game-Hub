import { describe, expect, it } from "vitest";
import {
  applyInspectorDataToNode,
  buildInspectorDocument,
  buildYamlBundle,
  canDropNode,
  canInsertComponent,
  clearEditorDraftFromStorage,
  createKidoEditorEngine,
  getPaletteGroups,
  isDescendantNode,
  loadEditorDraftFromStorage,
  parseDragPayload,
  saveEditorDraftToStorage,
  serializeDragPayload,
  type KidoStorageLike,
} from "../src/editor/editorEngine.js";
import { createKidoRendererEngine, findNodeById, parseKidoSchema } from "../src/core/index.js";
import { tailwindStyleAdapter } from "../src/adapters/style/index.js";
import { kidoDefaultTheme } from "../src/themes/index.js";

const SAMPLE_UI = `
schema: kido-ui/0.1
id: editor-test
root:
  id: page-root
  ui:component: page
  props:
    title: Original Page
  children:
    - id: panel-1
      ui:component: panel
      props:
        title: First Panel
      children:
        - id: btn-1
          ui:component: button
          props:
            label: Submit
            variant: primary
        - id: inner-stack
          ui:component: stack
          props:
            direction: vertical
          children:
            - id: deep-text
              ui:component: text
              props:
                text: Deep leaf
    - id: badge-1
      ui:component: badge
      props:
        label: Ready
        variant: success
    - id: panel-2
      ui:component: panel
      props:
        title: Second Panel
      children: []
`;

const SAMPLE_DATA = `
profile:
  role: admin
`;

const SAMPLE_SCHEMA = `
schema: kido-data/0.1
type: object
required: [profile]
properties:
  profile:
    type: object
    required: [role]
    properties:
      role:
        type: string
        enum: [admin, viewer]
`;

function createMemoryStorage(): KidoStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe("KidoEditorEngine (Self-Hosted Kido UI Editor v2)", () => {
  it("supports node selection, addChildNode, moveNode, duplicateNode, deleteNode (root protected), and undo/redo", () => {
    const editor = createKidoEditorEngine({
      uiSchema: SAMPLE_UI,
      data: SAMPLE_DATA,
      dataSchema: SAMPLE_SCHEMA,
    });

    expect(editor.getSnapshot().selectedNodeId).toBe("page-root");
    expect(editor.historyIndex).toBe(0);
    expect(editor.historyLength).toBe(1);
    expect(editor.canUndo).toBe(false);
    expect(editor.canRedo).toBe(false);
    expect(editor.deleteNode("page-root")).toBe(false);
    expect(editor.duplicateNode("page-root")).toBeNull();

    const added = editor.addChildNode("panel-1", "text");
    expect(added).not.toBeNull();
    expect(editor.getSnapshot().selectedNodeId).toBe(added!.id);
    expect(editor.historyIndex).toBe(1);
    expect(editor.historyLength).toBe(2);

    const dup = editor.duplicateNode("badge-1");
    expect(dup).not.toBeNull();
    expect(findNodeById(editor.getSnapshot().uiSchema.root, dup!.id)).toBeDefined();

    expect(editor.moveNode(dup!.id, "up")).toBe(true);
    expect(editor.deleteNode(dup!.id)).toBe(true);
    expect(findNodeById(editor.getSnapshot().uiSchema.root, dup!.id)).toBeUndefined();

    expect(editor.getSnapshot().canUndo).toBe(true);
    expect(editor.undo()).toBe(true);
    expect(findNodeById(editor.getSnapshot().uiSchema.root, dup!.id)).toBeDefined();
    expect(editor.redo()).toBe(true);
    expect(findNodeById(editor.getSnapshot().uiSchema.root, dup!.id)).toBeUndefined();
  });

  it("maintains a bounded undo/redo history stack (max 50 by default) across tree, inspector, drag-drop, and YAML edits", () => {
    const editor = createKidoEditorEngine(
      { uiSchema: SAMPLE_UI, data: SAMPLE_DATA, dataSchema: SAMPLE_SCHEMA },
      undefined,
      { maxHistory: 5 }
    );

    expect(editor.historyLength).toBe(1);
    expect(editor.historyIndex).toBe(0);

    // Push 7 edits -> bounded to 5 entries
    for (let i = 1; i <= 7; i += 1) {
      expect(
        editor.updateNodeField("page-root", { props: { title: `Title ${i}` } })
      ).toBe(true);
    }

    expect(editor.historyLength).toBe(5);
    expect(editor.historyIndex).toBe(4);
    expect(editor.getSnapshot().historyLength).toBe(5);
    expect(editor.getSnapshot().historyIndex).toBe(4);
    expect(editor.getSnapshot().uiSchema.root.props?.title).toBe("Title 7");

    // Undo 4 steps back to index 0 (Title 3)
    expect(editor.undo()).toBe(true);
    expect(editor.undo()).toBe(true);
    expect(editor.undo()).toBe(true);
    expect(editor.undo()).toBe(true);
    expect(editor.undo()).toBe(false);
    expect(editor.historyIndex).toBe(0);
    expect(editor.canUndo).toBe(false);
    expect(editor.canRedo).toBe(true);
    expect(editor.getSnapshot().uiSchema.root.props?.title).toBe("Title 3");

    // Making a new edit truncates the redo branch
    const inserted = editor.insertComponentFromPalette("badge", "panel-2", "inside");
    expect(inserted).not.toBeNull();
    expect(editor.canRedo).toBe(false);
    expect(editor.historyLength).toBe(2);
    expect(editor.historyIndex).toBe(1);

    // Default maxHistory is 50
    const defaultEditor = createKidoEditorEngine({ uiSchema: SAMPLE_UI });
    for (let i = 1; i <= 60; i += 1) {
      defaultEditor.updateNodeField("page-root", { props: { title: `Default ${i}` } });
    }
    expect(defaultEditor.historyLength).toBe(50);
    expect(defaultEditor.historyIndex).toBe(49);
  });

  it("supports insertComponentFromPalette for before, after, and inside positions with registry defaults", () => {
    const editor = createKidoEditorEngine({ uiSchema: SAMPLE_UI });

    // Insert inside container
    const insideBtn = editor.insertComponentFromPalette("button", "panel-2", "inside");
    expect(insideBtn).not.toBeNull();
    expect(insideBtn?.["ui:component"]).toBe("button");
    expect(insideBtn?.props?.variant).toBe("primary");
    const panel2 = findNodeById(editor.getSnapshot().uiSchema.root, "panel-2");
    expect(panel2?.children?.map((c) => c.id)).toContain(insideBtn!.id);

    // Insert before sibling
    const beforeBadge = editor.insertComponentFromPalette("heading", "badge-1", "before");
    expect(beforeBadge).not.toBeNull();
    const rootChildrenAfterBefore = editor.getSnapshot().uiSchema.root.children!.map((c) => c.id);
    expect(rootChildrenAfterBefore.indexOf(beforeBadge!.id)).toBe(
      rootChildrenAfterBefore.indexOf("badge-1") - 1
    );

    // Insert after sibling using slash path
    const afterBadge = editor.insertComponentFromPalette("text", "page-root/badge-1", "after");
    expect(afterBadge).not.toBeNull();
    const rootChildrenAfterAfter = editor.getSnapshot().uiSchema.root.children!.map((c) => c.id);
    expect(rootChildrenAfterAfter.indexOf(afterBadge!.id)).toBe(
      rootChildrenAfterAfter.indexOf("badge-1") + 1
    );

    // Inserting "inside" a leaf falls back to inserting after the leaf in its parent
    const leafFallback = editor.insertComponentFromPalette("toggle", "btn-1", "inside");
    expect(leafFallback).not.toBeNull();
    const panel1Children = findNodeById(editor.getSnapshot().uiSchema.root, "panel-1")!.children!.map(
      (c) => c.id
    );
    expect(panel1Children.indexOf(leafFallback!.id)).toBe(panel1Children.indexOf("btn-1") + 1);

    // Reject before/after root and unknown component types
    expect(editor.insertComponentFromPalette("panel", "page-root", "before")).toBeNull();
    expect(editor.insertComponentFromPalette("panel", "page-root", "after")).toBeNull();
    expect(editor.insertComponentFromPalette("non-existent-component", "panel-1", "inside")).toBeNull();
    expect(canInsertComponent(editor.getSnapshot().uiSchema.root, "panel", "page-root", "before", editor.getRegistry())).toBe(false);
    expect(canInsertComponent(editor.getSnapshot().uiSchema.root, "panel", "page-root", "inside", editor.getRegistry())).toBe(true);
  });

  it("supports drag-and-drop moveNode (before/after/inside) and enforces cycle guards", () => {
    const editor = createKidoEditorEngine({ uiSchema: SAMPLE_UI });
    const root = editor.getSnapshot().uiSchema.root;

    // Cycle guard checks
    expect(isDescendantNode(findNodeById(root, "panel-1")!, "deep-text")).toBe(true);
    expect(isDescendantNode(findNodeById(root, "panel-1")!, "panel-2")).toBe(false);

    // Reject moving root
    expect(editor.moveNode("page-root", "panel-2", "inside")).toBe(false);
    // Reject dropping node onto itself
    expect(editor.moveNode("panel-1", "panel-1", "inside")).toBe(false);
    expect(editor.moveNode("panel-1", "panel-1", "before")).toBe(false);
    // Reject dropping ancestor into direct child or deep descendant (cycle!)
    expect(editor.moveNode("panel-1", "inner-stack", "inside")).toBe(false);
    expect(editor.moveNode("panel-1", "deep-text", "before")).toBe(false);
    expect(canDropNode(root, "panel-1", "deep-text", "after", editor.getRegistry())).toBe(false);
    // Reject dropping before/after root
    expect(editor.moveNode("badge-1", "page-root", "before")).toBe(false);
    expect(editor.moveNode("badge-1", "page-root", "after")).toBe(false);
    // Reject dropping inside non-container leaf
    expect(editor.moveNode("badge-1", "btn-1", "inside")).toBe(false);
    // None of the rejected moves polluted history
    expect(editor.historyLength).toBe(1);

    // Valid reparent: move btn-1 inside panel-2
    expect(editor.moveNode("panel-1/btn-1", "panel-2", "inside")).toBe(true);
    expect(findNodeById(editor.getSnapshot().uiSchema.root, "panel-2")!.children!.map((c) => c.id)).toEqual([
      "btn-1",
    ]);
    expect(findNodeById(editor.getSnapshot().uiSchema.root, "panel-1")!.children!.map((c) => c.id)).toEqual([
      "inner-stack",
    ]);

    // Valid reorder: move panel-2 before panel-1
    expect(editor.moveNode("panel-2", "panel-1", "before")).toBe(true);
    expect(editor.getSnapshot().uiSchema.root.children!.map((c) => c.id)).toEqual([
      "panel-2",
      "panel-1",
      "badge-1",
    ]);

    // Valid reorder: move panel-2 after badge-1
    expect(editor.moveNode("panel-2", "badge-1", "after")).toBe(true);
    expect(editor.getSnapshot().uiSchema.root.children!.map((c) => c.id)).toEqual([
      "panel-1",
      "badge-1",
      "panel-2",
    ]);

    // Undo restores previous order cleanly
    expect(editor.undo()).toBe(true);
    expect(editor.getSnapshot().uiSchema.root.children!.map((c) => c.id)).toEqual([
      "panel-2",
      "panel-1",
      "badge-1",
    ]);
  });

  it("builds a complete YAML bundle (filenames, YAML strings, combinedMarkdown) ready for export/save", () => {
    const editor = createKidoEditorEngine({
      uiSchema: SAMPLE_UI,
      data: SAMPLE_DATA,
      dataSchema: SAMPLE_SCHEMA,
    });

    const bundle = buildYamlBundle(editor.getSnapshot(), "My Custom Screen!");
    expect(bundle.baseName).toBe("my-custom-screen");
    expect(bundle.uiFilename).toBe("my-custom-screen.ui.yaml");
    expect(bundle.dataFilename).toBe("my-custom-screen.data.yaml");
    expect(bundle.schemaFilename).toBe("my-custom-screen.schema.yaml");

    // Round-trip parse the exported UI YAML
    const reparsed = parseKidoSchema(bundle.uiYaml, editor.getRegistry());
    expect(reparsed.id).toBe("editor-test");
    expect(bundle.dataYaml).toContain("role: admin");
    expect(bundle.schemaYaml).toContain("kido-data/0.1");
    expect(bundle.combinedMarkdown).toContain("## my-custom-screen.ui.yaml");
    expect(bundle.combinedMarkdown).toContain("## my-custom-screen.data.yaml");
    expect(bundle.combinedMarkdown).toContain("## my-custom-screen.schema.yaml");

    // Also accepts engine directly and defaults baseName to uiSchema.id
    const fromEngine = buildYamlBundle(editor);
    expect(fromEngine.baseName).toBe("editor-test");
    expect(fromEngine.uiFilename).toBe("editor-test.ui.yaml");
  });

  it("supports palette grouping, drag payload serialization, and draft storage persistence", () => {
    const editor = createKidoEditorEngine({
      uiSchema: SAMPLE_UI,
      data: SAMPLE_DATA,
      dataSchema: SAMPLE_SCHEMA,
    });

    const groups = getPaletteGroups(editor.getRegistry());
    expect(groups.length).toBeGreaterThanOrEqual(5);
    expect(groups.map((g) => g.category)).toContain("layout");
    expect(groups.flatMap((g) => g.components).some((c) => c.type === "dock-layout")).toBe(false);

    const paletteRaw = serializeDragPayload({ kind: "palette", componentType: "button" });
    expect(parseDragPayload(paletteRaw)).toEqual({ kind: "palette", componentType: "button" });
    const nodeRaw = serializeDragPayload({ kind: "node", nodeId: "panel-1" });
    expect(parseDragPayload(nodeRaw)).toEqual({ kind: "node", nodeId: "panel-1" });
    expect(parseDragPayload("not-json")).toBeNull();

    const storage = createMemoryStorage();
    const saved = saveEditorDraftToStorage("draft-key-1", editor.getSnapshot(), storage);
    expect(saved).not.toBeNull();
    const loaded = loadEditorDraftFromStorage("draft-key-1", storage);
    expect(loaded?.version).toBe(1);
    expect(loaded?.uiYaml).toContain("editor-test");

    clearEditorDraftFromStorage("draft-key-1", storage);
    expect(loadEditorDraftFromStorage("draft-key-1", storage)).toBeNull();
  });

  it("dogfoods Kido UI: buildInspectorDocument generates a valid Kido UI schema rendered by KidoRendererEngine", () => {
    const editor = createKidoEditorEngine({
      uiSchema: SAMPLE_UI,
      data: SAMPLE_DATA,
      dataSchema: SAMPLE_SCHEMA,
    });
    editor.selectNode("btn-1");
    const selected = editor.getSnapshot().selectedNode;

    const inspectorDoc = buildInspectorDocument(selected, editor.getRegistry());
    expect(inspectorDoc.uiSchema.schema).toBe("kido-ui/0.1");

    // Render the Inspector itself through KidoRendererEngine!
    const inspectorRenderer = createKidoRendererEngine({
      uiSchema: inspectorDoc.uiSchema,
      data: inspectorDoc.data,
      dataSchema: inspectorDoc.dataSchema,
      styleAdapter: tailwindStyleAdapter,
      theme: kidoDefaultTheme,
      density: "compact",
    });

    // Simulate user editing button label & adding a dependsOn visibility rule in the Kido-UI-rendered Inspector
    inspectorRenderer.setValue("props.label", "Save Changes");
    inspectorRenderer.setValue("dependsOn.enabled", true);
    inspectorRenderer.setValue("dependsOn.path", "profile.role");
    inspectorRenderer.setValue("dependsOn.operator", "equals");
    inspectorRenderer.setValue("dependsOn.value", "admin");

    const patch = applyInspectorDataToNode(selected, inspectorRenderer.getState());
    expect(editor.updateNodeField("btn-1", patch)).toBe(true);

    const updated = findNodeById(editor.getSnapshot().uiSchema.root, "btn-1");
    expect(updated?.props?.label).toBe("Save Changes");
    expect(updated?.dependsOn?.visibleWhen).toEqual({ path: "profile.role", equals: "admin" });
  });

  it("supports two-way YAML/JSON updates for uiSchema, data, and dataSchema while preserving state on errors", () => {
    const editor = createKidoEditorEngine({
      uiSchema: SAMPLE_UI,
      data: SAMPLE_DATA,
      dataSchema: SAMPLE_SCHEMA,
    });

    // Valid YAML edit to UI Schema
    const updatedYaml = editor.serialize("uiSchema", "yaml").replace("Original Page", "Edited Page");
    expect(editor.updateFromYaml("uiSchema", updatedYaml, "yaml").ok).toBe(true);
    expect(editor.getSnapshot().uiSchema.root.props?.title).toBe("Edited Page");

    // Invalid YAML does not clobber last valid schema
    const bad = editor.updateFromYaml("uiSchema", "schema: kido-ui/0.1\nroot: [broken", "yaml");
    expect(bad.ok).toBe(false);
    expect(editor.getSnapshot().uiSchema.root.props?.title).toBe("Edited Page");

    // Data validation error surfaces cleanly when Data violates Data Schema
    expect(editor.updateFromYaml("data", "profile:\n  role: invalid-role\n", "yaml").ok).toBe(true);
    expect(editor.getSnapshot().validationErrors.length).toBeGreaterThan(0);
  });
});
