import { describe, expect, it } from "vitest";
import {
  applyInspectorDataToNode,
  buildInspectorDocument,
  createKidoEditorEngine,
} from "../src/editor/editorEngine.js";
import { createKidoRendererEngine, findNodeById } from "../src/core/index.js";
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
    - id: badge-1
      ui:component: badge
      props:
        label: Ready
        variant: success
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

describe("KidoEditorEngine (Self-Hosted Kido UI Editor)", () => {
  it("supports node selection, addChildNode, moveNode, duplicateNode, deleteNode (root protected), and undo/redo", () => {
    const editor = createKidoEditorEngine({
      uiSchema: SAMPLE_UI,
      data: SAMPLE_DATA,
      dataSchema: SAMPLE_SCHEMA,
    });

    expect(editor.getSnapshot().selectedNodeId).toBe("page-root");
    expect(editor.deleteNode("page-root")).toBe(false);

    const added = editor.addChildNode("panel-1", "text");
    expect(added).not.toBeNull();
    expect(editor.getSnapshot().selectedNodeId).toBe(added!.id);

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
