import { parseDocument, stringify as stringifyYaml } from "yaml";
import {
  cloneState,
  createDefaultComponentRegistry,
  findNodeById,
  parseKidoData,
  parseKidoDataSchema,
  parseKidoSchema,
  validateKidoData,
  type KidoComponentRegistry,
  type KidoDataSchema,
  type KidoDataValidationError,
  type KidoDensity,
  type KidoDependsOnCondition,
  type KidoDependsOnRule,
  type KidoDocument,
  type KidoSchemaDocument,
  type KidoSchemaNode,
} from "../core/index.js";

/**
 * Pure TypeScript Self-Hosted Kido UI Editor Engine — 100% framework- and UI-agnostic.
 *
 * Manages an editable Kido UI trio { uiSchema, data, dataSchema }, tree selection,
 * immutable component-tree mutations, two-way YAML/JSON parsing, and dynamic
 * Kido UI Schema generation for the self-hosted Property Inspector (dogfooding Kido UI).
 */

export type KidoEditorCodeTarget = "uiSchema" | "data" | "dataSchema";
export type KidoEditorCodeFormat = "yaml" | "json";

export interface KidoNodePatch {
  id?: string;
  "ui:component"?: string;
  bind?: string | null;
  density?: KidoDensity | null;
  props?: Record<string, unknown>;
  dependsOn?: KidoDependsOnRule | null;
}

export interface KidoEditorSnapshot {
  version: number;
  uiSchema: KidoSchemaDocument;
  data: Record<string, unknown>;
  dataSchema: KidoDataSchema | undefined;
  selectedNodeId: string;
  selectedNode: KidoSchemaNode;
  validationErrors: KidoDataValidationError[];
  canUndo: boolean;
  canRedo: boolean;
}

export type KidoEditorListener = (snapshot: KidoEditorSnapshot) => void;

export interface KidoInspectorDocument {
  uiSchema: KidoSchemaDocument;
  data: Record<string, unknown>;
  dataSchema: KidoDataSchema;
}

export interface KidoYamlUpdateResult {
  ok: boolean;
  error?: string;
}

interface EditorHistoryEntry {
  uiSchema: KidoSchemaDocument;
  data: Record<string, unknown>;
  dataSchema: KidoDataSchema | undefined;
  selectedNodeId: string;
}

function cloneNode(node: KidoSchemaNode): KidoSchemaNode {
  return cloneState(node as unknown as Record<string, unknown>) as unknown as KidoSchemaNode;
}

function cloneDocument(doc: KidoSchemaDocument): KidoSchemaDocument {
  return cloneState(doc as unknown as Record<string, unknown>) as unknown as KidoSchemaDocument;
}

export function collectNodeIds(node: KidoSchemaNode, out = new Set<string>()): Set<string> {
  out.add(node.id);
  for (const child of node.children ?? []) {
    collectNodeIds(child, out);
  }
  return out;
}

export function generateUniqueNodeId(root: KidoSchemaNode, prefix: string): string {
  const existing = collectNodeIds(root);
  const safe = prefix.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "node";
  let n = 1;
  while (existing.has(`${safe}-${n}`)) {
    n += 1;
  }
  return `${safe}-${n}`;
}

export function findParentNode(
  root: KidoSchemaNode,
  targetId: string
): { parent: KidoSchemaNode; index: number } | undefined {
  const children = root.children ?? [];
  for (let i = 0; i < children.length; i += 1) {
    if (children[i].id === targetId) {
      return { parent: root, index: i };
    }
    const nested = findParentNode(children[i], targetId);
    if (nested) return nested;
  }
  return undefined;
}

function mapTree(
  node: KidoSchemaNode,
  fn: (current: KidoSchemaNode) => KidoSchemaNode
): KidoSchemaNode {
  const nextChildren = node.children ? node.children.map((c) => mapTree(c, fn)) : undefined;
  const updated: KidoSchemaNode = nextChildren ? { ...node, children: nextChildren } : { ...node };
  return fn(updated);
}

function buildStarterProps(componentType: string, registry: KidoComponentRegistry): Record<string, unknown> {
  const def = registry.get(componentType);
  const base = def?.defaultProps ? { ...def.defaultProps } : {};
  switch (componentType) {
    case "page":
      return { ...base, title: "New Page", subtitle: "" };
    case "panel":
      return { ...base, title: "New Panel", subtitle: "" };
    case "heading":
      return { ...base, text: "Section Heading", level: 2 };
    case "text":
      return { ...base, text: "Descriptive text content" };
    case "button":
      return { ...base, label: "Action Button", variant: "primary", action: "customAction" };
    case "badge":
      return { ...base, label: "Status", variant: "info" };
    case "text-input":
      return { ...base, placeholder: "Enter value..." };
    case "select":
      return {
        ...base,
        options: [
          { label: "Option A", value: "a" },
          { label: "Option B", value: "b" },
        ],
      };
    case "toggle":
      return { ...base, label: "Enable option" };
    case "form-field":
      return { ...base, label: "Field Label", hint: "" };
    case "table":
      return {
        ...base,
        rowKey: "id",
        columns: [
          { key: "id", label: "ID" },
          { key: "name", label: "Name" },
        ],
      };
    case "tabs":
      return {
        ...base,
        tabs: [
          { id: "tab1", label: "Tab 1" },
          { id: "tab2", label: "Tab 2" },
        ],
      };
    default:
      return base;
  }
}

function cloneWithFreshIds(node: KidoSchemaNode, usedIds: Set<string>): KidoSchemaNode {
  const basePrefix = node.id.replace(/-d+$/, "");
  let n = 1;
  let nextId = `${basePrefix}-copy`;
  while (usedIds.has(nextId)) {
    n += 1;
    nextId = `${basePrefix}-copy-${n}`;
  }
  usedIds.add(nextId);
  return {
    ...cloneNode(node),
    id: nextId,
    ...(node.children
      ? { children: node.children.map((child) => cloneWithFreshIds(child, usedIds)) }
      : {}),
  };
}

const VARIANT_OPTIONS = [
  { label: "Default", value: "default" },
  { label: "Primary", value: "primary" },
  { label: "Secondary", value: "secondary" },
  { label: "Ghost", value: "ghost" },
  { label: "Success", value: "success" },
  { label: "Warning", value: "warning" },
  { label: "Danger", value: "danger" },
  { label: "Info", value: "info" },
  { label: "Elevated", value: "elevated" },
  { label: "Outlined", value: "outlined" },
  { label: "Muted", value: "muted" },
];

function extractFirstVisibleCondition(rule?: KidoDependsOnRule): KidoDependsOnCondition | undefined {
  if (!rule?.visibleWhen) return undefined;
  return Array.isArray(rule.visibleWhen) ? rule.visibleWhen[0] : rule.visibleWhen;
}

function detectConditionOperator(cond?: KidoDependsOnCondition): string {
  if (!cond) return "equals";
  if ("equals" in cond) return "equals";
  if ("notEquals" in cond) return "notEquals";
  if ("truthy" in cond) return "truthy";
  if ("falsy" in cond) return "falsy";
  return "equals";
}

function detectConditionValue(cond?: KidoDependsOnCondition): string {
  if (!cond) return "";
  if ("equals" in cond && cond.equals !== undefined) return String(cond.equals);
  if ("notEquals" in cond && cond.notEquals !== undefined) return String(cond.notEquals);
  return "";
}

/**
 * TRUE DOGFOODING: Dynamically builds a Kido UI Document (schema: kido-ui/0.1)
 * describing the Property Inspector form for the selected component node.
 *
 * Rendered by KidoRenderer itself inside KidoUiEditor!
 */
export function buildInspectorDocument(
  node: KidoSchemaNode,
  registry: KidoComponentRegistry = createDefaultComponentRegistry()
): KidoInspectorDocument {
  const compType = node["ui:component"];
  const compDef = registry.get(compType);
  const props = node.props ?? {};

  const componentOptions = registry.list().map((def) => ({
    label: `${def.displayName} (${def.type})`,
    value: def.type,
  }));

  const propFields: KidoSchemaNode[] = [];

  const addTextProp = (key: string, label: string, placeholder = "") => {
    propFields.push({
      id: `inspector-field-prop-${key}`,
      "ui:component": "form-field",
      props: { label },
      children: [
        {
          id: `inspector-input-prop-${key}`,
          "ui:component": "text-input",
          bind: `props.${key}`,
          props: { placeholder },
        },
      ],
    });
  };

  const addSelectProp = (
    key: string,
    label: string,
    options: Array<{ label: string; value: string }>
  ) => {
    propFields.push({
      id: `inspector-field-prop-${key}`,
      "ui:component": "form-field",
      props: { label },
      children: [
        {
          id: `inspector-select-prop-${key}`,
          "ui:component": "select",
          bind: `props.${key}`,
          props: { options },
        },
      ],
    });
  };

  if (compType === "page" || compType === "panel") {
    addTextProp("title", "Title", "Panel or page title");
    addTextProp("subtitle", "Subtitle", "Optional subtitle");
    addTextProp("badge", "Badge", "Optional header badge");
  }
  if (compType === "button" || compType === "badge" || compType === "toggle" || compType === "form-field") {
    addTextProp("label", "Label", "Component label");
  }
  if (compType === "heading" || compType === "text") {
    addTextProp("text", "Text", "Displayed text");
  }
  if (compType === "form-field") {
    addTextProp("hint", "Hint", "Helper text below control");
  }
  if (compType === "text-input") {
    addTextProp("placeholder", "Placeholder", "Input placeholder...");
  }
  if (compType === "button" || compType === "badge" || compType === "panel" || compType === "text") {
    addSelectProp("variant", "Variant", VARIANT_OPTIONS);
  }
  if (compType === "stack") {
    addSelectProp("direction", "Direction", [
      { label: "Vertical", value: "vertical" },
      { label: "Horizontal", value: "horizontal" },
    ]);
    addSelectProp("justify", "Justify", [
      { label: "Start", value: "start" },
      { label: "Center", value: "center" },
      { label: "End", value: "end" },
      { label: "Space Between", value: "between" },
    ]);
  }
  if (compType === "grid") {
    addSelectProp("columns", "Columns", [
      { label: "1 Column", value: "1" },
      { label: "2 Columns", value: "2" },
      { label: "3 Columns", value: "3" },
      { label: "4 Columns", value: "4" },
    ]);
  }
  if (compType === "heading") {
    addSelectProp("level", "Heading Level", [
      { label: "H1", value: "1" },
      { label: "H2", value: "2" },
      { label: "H3", value: "3" },
    ]);
  }
  if (compType === "button" || compType === "table" || compType === "tabs") {
    addTextProp("action", "Action Event", "e.g. saveProfile");
  }

  const identityChildren: KidoSchemaNode[] = [
    {
      id: "inspector-field-id",
      "ui:component": "form-field",
      props: { label: "Component ID" },
      children: [
        {
          id: "inspector-input-id",
          "ui:component": "text-input",
          bind: "node.id",
          props: { placeholder: "unique-component-id" },
        },
      ],
    },
    {
      id: "inspector-field-type",
      "ui:component": "form-field",
      props: { label: "ui:component" },
      children: [
        {
          id: "inspector-select-type",
          "ui:component": "select",
          bind: "node.component",
          props: { options: componentOptions },
        },
      ],
    },
  ];

  if (!compDef || compDef.supportsBind) {
    identityChildren.push({
      id: "inspector-field-bind",
      "ui:component": "form-field",
      props: { label: "Data Bind Path", hint: "Dot path into Data (e.g. profile.name)" },
      children: [
        {
          id: "inspector-input-bind",
          "ui:component": "text-input",
          bind: "node.bind",
          props: { placeholder: "e.g. profile.email" },
        },
      ],
    });
  }

  const rootChildren: KidoSchemaNode[] = [
    {
      id: "inspector-identity-panel",
      "ui:component": "panel",
      props: {
        title: "Component Identity",
        subtitle: `Editing <${compType}> via Kido UI`,
      },
      children: identityChildren,
    },
  ];

  if (propFields.length > 0) {
    rootChildren.push({
      id: "inspector-props-panel",
      "ui:component": "panel",
      props: {
        title: "Properties (props)",
      },
      children: propFields,
    });
  }

  rootChildren.push({
    id: "inspector-depends-panel",
    "ui:component": "panel",
    props: {
      title: "Visibility Rule (dependsOn)",
      subtitle: "Conditionally show this component from Data",
    },
    children: [
      {
        id: "inspector-depends-toggle",
        "ui:component": "toggle",
        bind: "dependsOn.enabled",
        props: { label: "Enable visibleWhen rule" },
      },
      {
        id: "inspector-depends-path-field",
        "ui:component": "form-field",
        props: { label: "Data Path" },
        dependsOn: { visibleWhen: { path: "dependsOn.enabled", truthy: true } },
        children: [
          {
            id: "inspector-depends-path",
            "ui:component": "text-input",
            bind: "dependsOn.path",
            props: { placeholder: "e.g. profile.role" },
          },
        ],
      },
      {
        id: "inspector-depends-op-field",
        "ui:component": "form-field",
        props: { label: "Operator" },
        dependsOn: { visibleWhen: { path: "dependsOn.enabled", truthy: true } },
        children: [
          {
            id: "inspector-depends-op",
            "ui:component": "select",
            bind: "dependsOn.operator",
            props: {
              options: [
                { label: "equals", value: "equals" },
                { label: "notEquals", value: "notEquals" },
                { label: "truthy", value: "truthy" },
                { label: "falsy", value: "falsy" },
              ],
            },
          },
        ],
      },
      {
        id: "inspector-depends-value-field",
        "ui:component": "form-field",
        props: { label: "Expected Value" },
        dependsOn: {
          visibleWhen: [
            { path: "dependsOn.enabled", truthy: true },
            { path: "dependsOn.operator", in: ["equals", "notEquals"] },
          ],
          match: "all",
        },
        children: [
          {
            id: "inspector-depends-value",
            "ui:component": "text-input",
            bind: "dependsOn.value",
            props: { placeholder: "e.g. admin" },
          },
        ],
      },
    ],
  });

  const firstCond = extractFirstVisibleCondition(node.dependsOn);

  const uiSchema: KidoSchemaDocument = {
    schema: "kido-ui/0.1",
    id: "kido-property-inspector",
    title: "Property Inspector",
    density: "compact",
    root: {
      id: "inspector-root",
      "ui:component": "stack",
      props: { direction: "vertical" },
      children: rootChildren,
    },
  };

  const data: Record<string, unknown> = {
    node: {
      id: node.id,
      component: compType,
      bind: node.bind ?? "",
    },
    props: {
      title: typeof props.title === "string" ? props.title : "",
      subtitle: typeof props.subtitle === "string" ? props.subtitle : "",
      badge: typeof props.badge === "string" ? props.badge : "",
      label: typeof props.label === "string" ? props.label : "",
      text: typeof props.text === "string" ? props.text : "",
      hint: typeof props.hint === "string" ? props.hint : "",
      placeholder: typeof props.placeholder === "string" ? props.placeholder : "",
      variant: typeof props.variant === "string" ? props.variant : "default",
      direction: typeof props.direction === "string" ? props.direction : "vertical",
      justify: typeof props.justify === "string" ? props.justify : "start",
      columns: props.columns !== undefined ? String(props.columns) : "2",
      level: props.level !== undefined ? String(props.level) : "2",
      action: typeof props.action === "string" ? props.action : "",
    },
    dependsOn: {
      enabled: Boolean(firstCond),
      path: firstCond?.path ?? "",
      operator: detectConditionOperator(firstCond),
      value: detectConditionValue(firstCond),
    },
  };

  const dataSchema: KidoDataSchema = {
    schema: "kido-data/0.1",
    title: "Property Inspector State",
    type: "object",
    required: ["node"],
    properties: {
      node: {
        type: "object",
        required: ["id", "component"],
        properties: {
          id: { type: "string", minLength: 1 },
          component: { type: "string", minLength: 1 },
          bind: { type: "string" },
        },
      },
      props: { type: "object" },
      dependsOn: { type: "object" },
    },
  };

  return { uiSchema, data, dataSchema };
}

/**
 * Converts edited Inspector Kido UI state back into a KidoNodePatch for the target node.
 */
export function applyInspectorDataToNode(
  node: KidoSchemaNode,
  inspectorData: Record<string, unknown>
): KidoNodePatch {
  const nodeRec = (inspectorData.node ?? {}) as Record<string, unknown>;
  const propsRec = (inspectorData.props ?? {}) as Record<string, unknown>;
  const depRec = (inspectorData.dependsOn ?? {}) as Record<string, unknown>;

  const nextProps: Record<string, unknown> = { ...(node.props ?? {}) };
  const compType = typeof nodeRec.component === "string" && nodeRec.component.trim()
    ? nodeRec.component.trim()
    : node["ui:component"];

  const syncStr = (key: string) => {
    if (!(key in propsRec)) return;
    const raw = String(propsRec[key] ?? "");
    if (raw === "") {
      delete nextProps[key];
    } else {
      nextProps[key] = raw;
    }
  };

  if (compType === "page" || compType === "panel") {
    syncStr("title");
    syncStr("subtitle");
    syncStr("badge");
  }
  if (compType === "button" || compType === "badge" || compType === "toggle" || compType === "form-field") {
    syncStr("label");
  }
  if (compType === "heading" || compType === "text") {
    syncStr("text");
  }
  if (compType === "form-field") {
    syncStr("hint");
  }
  if (compType === "text-input") {
    syncStr("placeholder");
  }
  if (compType === "button" || compType === "badge" || compType === "panel" || compType === "text") {
    syncStr("variant");
  }
  if (compType === "stack") {
    syncStr("direction");
    syncStr("justify");
  }
  if (compType === "grid" && "columns" in propsRec) {
    const parsed = Number(propsRec.columns);
    if (Number.isFinite(parsed) && parsed >= 1) nextProps.columns = parsed;
  }
  if (compType === "heading" && "level" in propsRec) {
    const parsed = Number(propsRec.level);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 6) nextProps.level = parsed;
  }
  if (compType === "button" || compType === "table" || compType === "tabs") {
    syncStr("action");
  }

  let nextDependsOn: KidoDependsOnRule | null = node.dependsOn ?? null;
  const depEnabled = Boolean(depRec.enabled);
  const depPath = typeof depRec.path === "string" ? depRec.path.trim() : "";
  const depOp = typeof depRec.operator === "string" ? depRec.operator : "equals";
  const depVal = typeof depRec.value === "string" ? depRec.value : "";

  if (!depEnabled) {
    if (node.dependsOn?.enabledWhen) {
      nextDependsOn = { enabledWhen: node.dependsOn.enabledWhen, ...(node.dependsOn.match ? { match: node.dependsOn.match } : {}) };
    } else {
      nextDependsOn = null;
    }
  } else if (depPath) {
    const cond: KidoDependsOnCondition = { path: depPath };
    if (depOp === "equals") cond.equals = depVal;
    else if (depOp === "notEquals") cond.notEquals = depVal;
    else if (depOp === "truthy") cond.truthy = true;
    else if (depOp === "falsy") cond.falsy = true;
    nextDependsOn = {
      ...(node.dependsOn?.enabledWhen ? { enabledWhen: node.dependsOn.enabledWhen } : {}),
      visibleWhen: cond,
    };
  }

  const nextId = typeof nodeRec.id === "string" && nodeRec.id.trim() ? nodeRec.id.trim() : node.id;
  const nextBind = typeof nodeRec.bind === "string" ? nodeRec.bind.trim() : "";

  return {
    id: nextId,
    "ui:component": compType,
    bind: nextBind === "" ? null : nextBind,
    props: nextProps,
    dependsOn: nextDependsOn,
  };
}

export class KidoEditorEngine {
  private uiSchema: KidoSchemaDocument;
  private data: Record<string, unknown>;
  private dataSchema: KidoDataSchema | undefined;
  private selectedNodeId: string;
  private readonly registry: KidoComponentRegistry;
  private readonly listeners = new Set<KidoEditorListener>();
  private undoStack: EditorHistoryEntry[] = [];
  private redoStack: EditorHistoryEntry[] = [];
  private version = 0;
  private snapshot: KidoEditorSnapshot;

  constructor(
    document: KidoDocument,
    registry: KidoComponentRegistry = createDefaultComponentRegistry()
  ) {
    this.registry = registry;
    this.uiSchema = parseKidoSchema(document.uiSchema, this.registry);
    this.dataSchema =
      document.dataSchema === undefined ? undefined : parseKidoDataSchema(document.dataSchema);
    this.data =
      document.data !== undefined
        ? cloneState(parseKidoData(document.data))
        : this.uiSchema.state
          ? cloneState(this.uiSchema.state)
          : {};
    this.selectedNodeId = this.uiSchema.root.id;
    this.snapshot = this.computeSnapshot();
  }

  getRegistry(): KidoComponentRegistry {
    return this.registry;
  }

  getSnapshot = (): KidoEditorSnapshot => {
    return this.snapshot;
  };

  subscribe = (listener: KidoEditorListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  loadDocument(document: KidoDocument): void {
    this.uiSchema = parseKidoSchema(document.uiSchema, this.registry);
    this.dataSchema =
      document.dataSchema === undefined ? undefined : parseKidoDataSchema(document.dataSchema);
    this.data =
      document.data !== undefined
        ? cloneState(parseKidoData(document.data))
        : this.uiSchema.state
          ? cloneState(this.uiSchema.state)
          : {};
    this.selectedNodeId = this.uiSchema.root.id;
    this.undoStack = [];
    this.redoStack = [];
    this.recompute();
  }

  selectNode(nodeId: string): boolean {
    if (!findNodeById(this.uiSchema.root, nodeId)) return false;
    if (this.selectedNodeId === nodeId) return true;
    this.selectedNodeId = nodeId;
    this.recompute();
    return true;
  }

  addChildNode(parentId: string, componentType: string): KidoSchemaNode | null {
    if (!this.registry.has(componentType)) return null;
    const target = findNodeById(this.uiSchema.root, parentId);
    if (!target) return null;

    const targetDef = this.registry.get(target["ui:component"]);
    let actualParentId = parentId;
    if (targetDef && !targetDef.supportsChildren) {
      const parentInfo = findParentNode(this.uiSchema.root, parentId);
      actualParentId = parentInfo ? parentInfo.parent.id : this.uiSchema.root.id;
    }

    const newNode: KidoSchemaNode = {
      id: generateUniqueNodeId(this.uiSchema.root, componentType),
      "ui:component": componentType,
      props: buildStarterProps(componentType, this.registry),
    };

    this.pushHistory();
    const nextRoot = mapTree(this.uiSchema.root, (n) => {
      if (n.id !== actualParentId) return n;
      return { ...n, children: [...(n.children ?? []), newNode] };
    });
    this.uiSchema = { ...this.uiSchema, root: nextRoot };
    this.selectedNodeId = newNode.id;
    this.recompute();
    return newNode;
  }

  deleteNode(nodeId: string): boolean {
    if (nodeId === this.uiSchema.root.id) return false;
    const parentInfo = findParentNode(this.uiSchema.root, nodeId);
    if (!parentInfo) return false;

    this.pushHistory();
    const nextRoot = mapTree(this.uiSchema.root, (n) => {
      if (n.id !== parentInfo.parent.id) return n;
      const filtered = (n.children ?? []).filter((c) => c.id !== nodeId);
      return filtered.length > 0 ? { ...n, children: filtered } : { ...n, children: undefined };
    });
    this.uiSchema = { ...this.uiSchema, root: nextRoot };
    if (this.selectedNodeId === nodeId || !findNodeById(nextRoot, this.selectedNodeId)) {
      this.selectedNodeId = parentInfo.parent.id;
    }
    this.recompute();
    return true;
  }

  duplicateNode(nodeId: string): KidoSchemaNode | null {
    if (nodeId === this.uiSchema.root.id) return null;
    const parentInfo = findParentNode(this.uiSchema.root, nodeId);
    if (!parentInfo) return null;
    const original = parentInfo.parent.children?.[parentInfo.index];
    if (!original) return null;

    const usedIds = collectNodeIds(this.uiSchema.root);
    const cloned = cloneWithFreshIds(original, usedIds);

    this.pushHistory();
    const nextRoot = mapTree(this.uiSchema.root, (n) => {
      if (n.id !== parentInfo.parent.id) return n;
      const list = [...(n.children ?? [])];
      list.splice(parentInfo.index + 1, 0, cloned);
      return { ...n, children: list };
    });
    this.uiSchema = { ...this.uiSchema, root: nextRoot };
    this.selectedNodeId = cloned.id;
    this.recompute();
    return cloned;
  }

  moveNode(nodeId: string, direction: "up" | "down"): boolean {
    if (nodeId === this.uiSchema.root.id) return false;
    const parentInfo = findParentNode(this.uiSchema.root, nodeId);
    if (!parentInfo) return false;
    const siblings = parentInfo.parent.children ?? [];
    const targetIdx = direction === "up" ? parentInfo.index - 1 : parentInfo.index + 1;
    if (targetIdx < 0 || targetIdx >= siblings.length) return false;

    this.pushHistory();
    const nextRoot = mapTree(this.uiSchema.root, (n) => {
      if (n.id !== parentInfo.parent.id) return n;
      const list = [...(n.children ?? [])];
      const [moved] = list.splice(parentInfo.index, 1);
      list.splice(targetIdx, 0, moved);
      return { ...n, children: list };
    });
    this.uiSchema = { ...this.uiSchema, root: nextRoot };
    this.recompute();
    return true;
  }

  updateNodeField(nodeId: string, patch: KidoNodePatch): boolean {
    const existing = findNodeById(this.uiSchema.root, nodeId);
    if (!existing) return false;

    if (patch.id !== undefined && patch.id !== nodeId) {
      const trimmed = patch.id.trim();
      if (!trimmed) return false;
      const used = collectNodeIds(this.uiSchema.root);
      if (used.has(trimmed)) return false;
    }

    if (patch["ui:component"] !== undefined && !this.registry.has(patch["ui:component"])) {
      return false;
    }

    this.pushHistory();
    const nextId = patch.id?.trim() || nodeId;
    const nextRoot = mapTree(this.uiSchema.root, (n) => {
      if (n.id !== nodeId) return n;
      const updated: KidoSchemaNode = { ...n, id: nextId };
      if (patch["ui:component"] !== undefined) {
        updated["ui:component"] = patch["ui:component"];
      }
      if (patch.bind !== undefined) {
        if (patch.bind === null || patch.bind === "") {
          delete updated.bind;
        } else {
          updated.bind = patch.bind;
        }
      }
      if (patch.density !== undefined) {
        if (patch.density === null) {
          delete updated.density;
        } else {
          updated.density = patch.density;
        }
      }
      if (patch.props !== undefined) {
        const cleaned: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(patch.props)) {
          if (v !== undefined) cleaned[k] = v;
        }
        if (Object.keys(cleaned).length > 0) {
          updated.props = cleaned;
        } else {
          delete updated.props;
        }
      }
      if (patch.dependsOn !== undefined) {
        if (patch.dependsOn === null) {
          delete updated.dependsOn;
        } else {
          updated.dependsOn = patch.dependsOn;
        }
      }
      return updated;
    });

    this.uiSchema = { ...this.uiSchema, root: nextRoot };
    if (this.selectedNodeId === nodeId) {
      this.selectedNodeId = nextId;
    }
    this.recompute();
    return true;
  }

  setData(nextData: Record<string, unknown>): void {
    this.data = cloneState(nextData);
    this.recompute();
  }

  updateFromYaml(
    target: KidoEditorCodeTarget,
    rawText: string,
    format: KidoEditorCodeFormat = "yaml"
  ): KidoYamlUpdateResult {
    let parsed: unknown;
    try {
      if (format === "json") {
        parsed = JSON.parse(rawText);
      } else {
        const doc = parseDocument(rawText);
        if (doc.errors.length > 0) {
          return { ok: false, error: `YAML parse error: ${doc.errors[0].message.split("\n")[0]}` };
        }
        parsed = doc.toJS();
      }
    } catch (err) {
      return {
        ok: false,
        error: `${format.toUpperCase()} parse error: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    try {
      if (target === "uiSchema") {
        const validated = parseKidoSchema(parsed as KidoSchemaDocument, this.registry);
        this.pushHistory();
        this.uiSchema = validated;
        if (!findNodeById(this.uiSchema.root, this.selectedNodeId)) {
          this.selectedNodeId = this.uiSchema.root.id;
        }
        this.recompute();
        return { ok: true };
      }
      if (target === "data") {
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          return { ok: false, error: "Data must be a mapping/object at the top level" };
        }
        this.pushHistory();
        this.data = cloneState(parsed as Record<string, unknown>);
        this.recompute();
        return { ok: true };
      }
      if (target === "dataSchema") {
        const validated = parseKidoDataSchema(parsed as KidoDataSchema);
        this.pushHistory();
        this.dataSchema = validated;
        this.recompute();
        return { ok: true };
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    return { ok: false, error: `Unknown target "${target}"` };
  }

  serialize(target: KidoEditorCodeTarget, format: KidoEditorCodeFormat = "yaml"): string {
    const value =
      target === "uiSchema"
        ? this.uiSchema
        : target === "data"
          ? this.data
          : (this.dataSchema ?? {});
    return format === "json"
      ? JSON.stringify(value, null, 2) + "\n"
      : stringifyYaml(value, { indent: 2 });
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(this.captureHistory());
    this.uiSchema = prev.uiSchema;
    this.data = prev.data;
    this.dataSchema = prev.dataSchema;
    this.selectedNodeId = prev.selectedNodeId;
    this.recompute();
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(this.captureHistory());
    this.uiSchema = next.uiSchema;
    this.data = next.data;
    this.dataSchema = next.dataSchema;
    this.selectedNodeId = next.selectedNodeId;
    this.recompute();
    return true;
  }

  private captureHistory(): EditorHistoryEntry {
    return {
      uiSchema: cloneDocument(this.uiSchema),
      data: cloneState(this.data),
      dataSchema: this.dataSchema ? cloneState(this.dataSchema as Record<string, unknown>) as KidoDataSchema : undefined,
      selectedNodeId: this.selectedNodeId,
    };
  }

  private pushHistory(): void {
    this.undoStack.push(this.captureHistory());
    if (this.undoStack.length > 40) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  private recompute(): void {
    this.version += 1;
    this.snapshot = this.computeSnapshot();
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private computeSnapshot(): KidoEditorSnapshot {
    const selectedNode = findNodeById(this.uiSchema.root, this.selectedNodeId) ?? this.uiSchema.root;
    const validationErrors = validateKidoData(this.data, this.dataSchema).errors;
    return {
      version: this.version,
      uiSchema: this.uiSchema,
      data: this.data,
      dataSchema: this.dataSchema,
      selectedNodeId: selectedNode.id,
      selectedNode,
      validationErrors,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
    };
  }
}

export function createKidoEditorEngine(
  document: KidoDocument,
  registry?: KidoComponentRegistry
): KidoEditorEngine {
  return new KidoEditorEngine(document, registry);
}
