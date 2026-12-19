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

export type KidoDropPosition = "before" | "after" | "inside";

export interface KidoEditorEngineOptions {
  /** Maximum number of snapshots kept in the undo/redo history stack (default: 50). */
  maxHistory?: number;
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
  historyIndex: number;
  historyLength: number;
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

/**
 * Resolve either a node id ("panel-1") or a slash-delimited path ("page-root/panel-1")
 * to an existing node id in the tree.
 */
export function resolveNodeId(root: KidoSchemaNode, pathOrId: string): string | undefined {
  if (!pathOrId) return undefined;
  if (findNodeById(root, pathOrId)) return pathOrId;
  if (pathOrId.includes("/")) {
    const segments = pathOrId.split("/").filter(Boolean);
    const tail = segments[segments.length - 1];
    if (tail && findNodeById(root, tail)) return tail;
  }
  return undefined;
}

/**
 * Returns true if candidateId is a strict descendant of ancestor.
 */
export function isDescendantNode(ancestor: KidoSchemaNode, candidateId: string): boolean {
  for (const child of ancestor.children ?? []) {
    if (child.id === candidateId || isDescendantNode(child, candidateId)) {
      return true;
    }
  }
  return false;
}

/**
 * Pure cycle-safe guard for drag-and-drop node moves.
 * Rejects dropping root, dropping onto self, dropping into a descendant,
 * dropping before/after root, or dropping inside a non-container leaf component.
 */
export function canDropNode(
  root: KidoSchemaNode,
  sourcePath: string,
  targetPath: string,
  position: KidoDropPosition,
  registry?: KidoComponentRegistry
): boolean {
  const sourceId = resolveNodeId(root, sourcePath);
  const targetId = resolveNodeId(root, targetPath);
  if (!sourceId || !targetId) return false;
  if (sourceId === root.id) return false;
  if (sourceId === targetId) return false;

  const sourceNode = findNodeById(root, sourceId);
  const targetNode = findNodeById(root, targetId);
  if (!sourceNode || !targetNode) return false;

  if (isDescendantNode(sourceNode, targetId)) return false;

  if ((position === "before" || position === "after") && targetId === root.id) {
    return false;
  }

  if (position === "inside" && registry) {
    const targetDef = registry.get(targetNode["ui:component"]);
    if (targetDef && !targetDef.supportsChildren) {
      return false;
    }
  }

  return true;
}

/**
 * Pure guard for palette component insertion at a target path and drop position.
 */
export function canInsertComponent(
  root: KidoSchemaNode,
  componentType: string,
  targetPath: string,
  position: KidoDropPosition,
  registry: KidoComponentRegistry
): boolean {
  if (!registry.has(componentType)) return false;
  const targetId = resolveNodeId(root, targetPath);
  if (!targetId) return false;
  if ((position === "before" || position === "after") && targetId === root.id) {
    return false;
  }
  return true;
}

function removeNodeFromTree(
  root: KidoSchemaNode,
  nodeId: string
): { tree: KidoSchemaNode; removed: KidoSchemaNode | null } {
  let removed: KidoSchemaNode | null = null;
  const walk = (node: KidoSchemaNode): KidoSchemaNode => {
    if (!node.children || node.children.length === 0) return node;
    const nextChildren: KidoSchemaNode[] = [];
    for (const child of node.children) {
      if (child.id === nodeId) {
        removed = child;
      } else {
        nextChildren.push(walk(child));
      }
    }
    return nextChildren.length > 0 ? { ...node, children: nextChildren } : { ...node, children: undefined };
  };
  return { tree: walk(root), removed };
}

function insertNodeRelativeToTarget(
  root: KidoSchemaNode,
  nodeToInsert: KidoSchemaNode,
  targetId: string,
  position: KidoDropPosition
): KidoSchemaNode | null {
  if (position === "inside") {
    let inserted = false;
    const nextRoot = mapTree(root, (n) => {
      if (n.id !== targetId) return n;
      inserted = true;
      return { ...n, children: [...(n.children ?? []), nodeToInsert] };
    });
    return inserted ? nextRoot : null;
  }

  const parentInfo = findParentNode(root, targetId);
  if (!parentInfo) return null;
  const insertIdx = position === "before" ? parentInfo.index : parentInfo.index + 1;
  return mapTree(root, (n) => {
    if (n.id !== parentInfo.parent.id) return n;
    const list = [...(n.children ?? [])];
    list.splice(insertIdx, 0, nodeToInsert);
    return { ...n, children: list };
  });
}

function cloneHistoryEntry(entry: EditorHistoryEntry): EditorHistoryEntry {
  return {
    uiSchema: cloneDocument(entry.uiSchema),
    data: cloneState(entry.data),
    dataSchema: entry.dataSchema
      ? (cloneState(entry.dataSchema as Record<string, unknown>) as KidoDataSchema)
      : undefined,
    selectedNodeId: entry.selectedNodeId,
  };
}

export class KidoEditorEngine {
  private uiSchema: KidoSchemaDocument;
  private data: Record<string, unknown>;
  private dataSchema: KidoDataSchema | undefined;
  private selectedNodeId: string;
  private readonly registry: KidoComponentRegistry;
  private readonly maxHistory: number;
  private readonly listeners = new Set<KidoEditorListener>();
  private history: EditorHistoryEntry[] = [];
  private _historyIndex = 0;
  private version = 0;
  private snapshot: KidoEditorSnapshot;

  constructor(
    document: KidoDocument,
    registry: KidoComponentRegistry = createDefaultComponentRegistry(),
    options: KidoEditorEngineOptions = {}
  ) {
    this.registry = registry;
    this.maxHistory = Math.max(1, Math.floor(options.maxHistory ?? 50));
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
    this.history = [this.captureHistory()];
    this._historyIndex = 0;
    this.snapshot = this.computeSnapshot();
  }

  get canUndo(): boolean {
    return this._historyIndex > 0;
  }

  get canRedo(): boolean {
    return this._historyIndex < this.history.length - 1;
  }

  get historyIndex(): number {
    return this._historyIndex;
  }

  get historyLength(): number {
    return this.history.length;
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
    this.history = [this.captureHistory()];
    this._historyIndex = 0;
    this.recompute();
  }

  selectNode(nodeId: string): boolean {
    const resolvedId = resolveNodeId(this.uiSchema.root, nodeId);
    if (!resolvedId) return false;
    if (this.selectedNodeId === resolvedId) return true;
    this.selectedNodeId = resolvedId;
    this.recompute();
    return true;
  }

  /**
   * Insert a new component from the Component Palette relative to targetPath.
   * For position === "inside", if target does not support children, inserts right after
   * target inside its parent (matching addChildNode ergonomics).
   */
  insertComponentFromPalette(
    componentType: string,
    targetPath: string,
    position: KidoDropPosition = "inside"
  ): KidoSchemaNode | null {
    if (!this.registry.has(componentType)) return null;
    const targetId = resolveNodeId(this.uiSchema.root, targetPath);
    if (!targetId) return null;
    const target = findNodeById(this.uiSchema.root, targetId);
    if (!target) return null;

    let effectiveTargetId = targetId;
    let effectivePosition: KidoDropPosition = position;

    if (position === "inside") {
      const targetDef = this.registry.get(target["ui:component"]);
      if (targetDef && !targetDef.supportsChildren) {
        if (targetId === this.uiSchema.root.id) return null;
        effectivePosition = "after";
      }
    } else if (targetId === this.uiSchema.root.id) {
      return null;
    }

    const newNode: KidoSchemaNode = {
      id: generateUniqueNodeId(this.uiSchema.root, componentType),
      "ui:component": componentType,
      props: buildStarterProps(componentType, this.registry),
    };

    const nextRoot = insertNodeRelativeToTarget(
      this.uiSchema.root,
      newNode,
      effectiveTargetId,
      effectivePosition
    );
    if (!nextRoot) return null;

    this.uiSchema = { ...this.uiSchema, root: nextRoot };
    this.selectedNodeId = newNode.id;
    this.commitHistory();
    this.recompute();
    return newNode;
  }

  addChildNode(parentId: string, componentType: string): KidoSchemaNode | null {
    return this.insertComponentFromPalette(componentType, parentId, "inside");
  }

  deleteNode(path: string): boolean {
    const nodeId = resolveNodeId(this.uiSchema.root, path);
    if (!nodeId || nodeId === this.uiSchema.root.id) return false;
    const parentInfo = findParentNode(this.uiSchema.root, nodeId);
    if (!parentInfo) return false;

    const nextRoot = mapTree(this.uiSchema.root, (n) => {
      if (n.id !== parentInfo.parent.id) return n;
      const filtered = (n.children ?? []).filter((c) => c.id !== nodeId);
      return filtered.length > 0 ? { ...n, children: filtered } : { ...n, children: undefined };
    });
    this.uiSchema = { ...this.uiSchema, root: nextRoot };
    if (this.selectedNodeId === nodeId || !findNodeById(nextRoot, this.selectedNodeId)) {
      this.selectedNodeId = parentInfo.parent.id;
    }
    this.commitHistory();
    this.recompute();
    return true;
  }

  duplicateNode(path: string): KidoSchemaNode | null {
    const nodeId = resolveNodeId(this.uiSchema.root, path);
    if (!nodeId || nodeId === this.uiSchema.root.id) return null;
    const parentInfo = findParentNode(this.uiSchema.root, nodeId);
    if (!parentInfo) return null;
    const original = parentInfo.parent.children?.[parentInfo.index];
    if (!original) return null;

    const usedIds = collectNodeIds(this.uiSchema.root);
    const cloned = cloneWithFreshIds(original, usedIds);

    const nextRoot = mapTree(this.uiSchema.root, (n) => {
      if (n.id !== parentInfo.parent.id) return n;
      const list = [...(n.children ?? [])];
      list.splice(parentInfo.index + 1, 0, cloned);
      return { ...n, children: list };
    });
    this.uiSchema = { ...this.uiSchema, root: nextRoot };
    this.selectedNodeId = cloned.id;
    this.commitHistory();
    this.recompute();
    return cloned;
  }

  moveNode(nodeId: string, direction: "up" | "down"): boolean;
  moveNode(sourcePath: string, targetPath: string, position: KidoDropPosition): boolean;
  moveNode(
    sourcePath: string,
    targetPathOrDirection: string,
    position?: KidoDropPosition
  ): boolean {
    if (position === undefined && (targetPathOrDirection === "up" || targetPathOrDirection === "down")) {
      return this.moveNodeByDirection(sourcePath, targetPathOrDirection);
    }
    if (!position) return false;
    return this.moveNodeToTarget(sourcePath, targetPathOrDirection, position);
  }

  private moveNodeByDirection(path: string, direction: "up" | "down"): boolean {
    const nodeId = resolveNodeId(this.uiSchema.root, path);
    if (!nodeId || nodeId === this.uiSchema.root.id) return false;
    const parentInfo = findParentNode(this.uiSchema.root, nodeId);
    if (!parentInfo) return false;
    const siblings = parentInfo.parent.children ?? [];
    const targetIdx = direction === "up" ? parentInfo.index - 1 : parentInfo.index + 1;
    if (targetIdx < 0 || targetIdx >= siblings.length) return false;

    const nextRoot = mapTree(this.uiSchema.root, (n) => {
      if (n.id !== parentInfo.parent.id) return n;
      const list = [...(n.children ?? [])];
      const [moved] = list.splice(parentInfo.index, 1);
      list.splice(targetIdx, 0, moved);
      return { ...n, children: list };
    });
    this.uiSchema = { ...this.uiSchema, root: nextRoot };
    this.commitHistory();
    this.recompute();
    return true;
  }

  private moveNodeToTarget(
    sourcePath: string,
    targetPath: string,
    position: KidoDropPosition
  ): boolean {
    if (!canDropNode(this.uiSchema.root, sourcePath, targetPath, position, this.registry)) {
      return false;
    }
    const sourceId = resolveNodeId(this.uiSchema.root, sourcePath)!;
    const targetId = resolveNodeId(this.uiSchema.root, targetPath)!;

    const beforeJson = JSON.stringify(this.uiSchema.root);
    const { tree: withoutSource, removed } = removeNodeFromTree(this.uiSchema.root, sourceId);
    if (!removed) return false;

    const nextRoot = insertNodeRelativeToTarget(withoutSource, removed, targetId, position);
    if (!nextRoot) return false;
    if (JSON.stringify(nextRoot) === beforeJson) return false;

    this.uiSchema = { ...this.uiSchema, root: nextRoot };
    this.selectedNodeId = sourceId;
    this.commitHistory();
    this.recompute();
    return true;
  }

  updateNodeField(nodeId: string, patch: KidoNodePatch): boolean {
    const resolvedId = resolveNodeId(this.uiSchema.root, nodeId);
    if (!resolvedId) return false;
    const existing = findNodeById(this.uiSchema.root, resolvedId);
    if (!existing) return false;

    if (patch.id !== undefined && patch.id !== resolvedId) {
      const trimmed = patch.id.trim();
      if (!trimmed) return false;
      const used = collectNodeIds(this.uiSchema.root);
      if (used.has(trimmed)) return false;
    }

    if (patch["ui:component"] !== undefined && !this.registry.has(patch["ui:component"])) {
      return false;
    }

    const nextId = patch.id?.trim() || resolvedId;
    const nextRoot = mapTree(this.uiSchema.root, (n) => {
      if (n.id !== resolvedId) return n;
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
    if (this.selectedNodeId === resolvedId) {
      this.selectedNodeId = nextId;
    }
    this.commitHistory();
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
        this.uiSchema = validated;
        if (!findNodeById(this.uiSchema.root, this.selectedNodeId)) {
          this.selectedNodeId = this.uiSchema.root.id;
        }
        this.commitHistory();
        this.recompute();
        return { ok: true };
      }
      if (target === "data") {
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          return { ok: false, error: "Data must be a mapping/object at the top level" };
        }
        this.data = cloneState(parsed as Record<string, unknown>);
        this.commitHistory();
        this.recompute();
        return { ok: true };
      }
      if (target === "dataSchema") {
        const validated = parseKidoDataSchema(parsed as KidoDataSchema);
        this.dataSchema = validated;
        this.commitHistory();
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
    return format === "json" ? JSON.stringify(value, null, 2) : stringifyYaml(value);
  }

  undo(): boolean {
    if (this._historyIndex <= 0) return false;
    this._historyIndex -= 1;
    const prev = cloneHistoryEntry(this.history[this._historyIndex]);
    this.uiSchema = prev.uiSchema;
    this.data = prev.data;
    this.dataSchema = prev.dataSchema;
    this.selectedNodeId = prev.selectedNodeId;
    this.recompute();
    return true;
  }

  redo(): boolean {
    if (this._historyIndex >= this.history.length - 1) return false;
    this._historyIndex += 1;
    const next = cloneHistoryEntry(this.history[this._historyIndex]);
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
      dataSchema: this.dataSchema
        ? (cloneState(this.dataSchema as Record<string, unknown>) as KidoDataSchema)
        : undefined,
      selectedNodeId: this.selectedNodeId,
    };
  }

  private commitHistory(): void {
    this.history = this.history.slice(0, this._historyIndex + 1);
    this.history.push(this.captureHistory());
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
    this._historyIndex = this.history.length - 1;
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
      canUndo: this._historyIndex > 0,
      canRedo: this._historyIndex < this.history.length - 1,
      historyIndex: this._historyIndex,
      historyLength: this.history.length,
    };
  }
}

export function createKidoEditorEngine(
  document: KidoDocument,
  registry?: KidoComponentRegistry,
  options?: KidoEditorEngineOptions
): KidoEditorEngine {
  return new KidoEditorEngine(document, registry, options);
}

export * from "./bundle.js";
