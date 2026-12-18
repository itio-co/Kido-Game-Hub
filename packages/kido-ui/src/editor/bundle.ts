import { stringify as stringifyYaml } from "yaml";
import type {
  KidoComponentDefinition,
  KidoComponentRegistry,
  KidoDataSchema,
  KidoSchemaDocument,
} from "../core/index.js";

/**
 * Pure TypeScript Editor v2 helpers: YAML bundle export, component palette
 * grouping, drag-and-drop payload serialization, and draft storage persistence.
 * Zero framework or DOM dependencies.
 */

export interface KidoEditorBundleInput {
  uiSchema: KidoSchemaDocument;
  data: Record<string, unknown>;
  dataSchema: KidoDataSchema | undefined;
}

export interface KidoYamlBundle {
  baseName: string;
  uiFilename: string;
  uiYaml: string;
  dataFilename: string;
  dataYaml: string;
  schemaFilename: string;
  schemaYaml: string;
  combinedMarkdown: string;
}

export function sanitizeBundleBaseName(raw?: string): string {
  const cleaned = (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "kido-ui-document";
}

export function buildYamlBundle(
  state: KidoEditorBundleInput | { getSnapshot(): KidoEditorBundleInput },
  baseName?: string
): KidoYamlBundle {
  const source: KidoEditorBundleInput =
    typeof (state as { getSnapshot?: unknown }).getSnapshot === "function"
      ? (state as { getSnapshot(): KidoEditorBundleInput }).getSnapshot()
      : (state as KidoEditorBundleInput);

  const safeBase = sanitizeBundleBaseName(baseName ?? source.uiSchema.id);
  const uiFilename = `${safeBase}.ui.yaml`;
  const dataFilename = `${safeBase}.data.yaml`;
  const schemaFilename = `${safeBase}.schema.yaml`;

  const uiYaml = stringifyYaml(source.uiSchema);
  const dataYaml = stringifyYaml(source.data ?? {});
  const schemaYaml = source.dataSchema
    ? stringifyYaml(source.dataSchema)
    : stringifyYaml({ schema: "kido-data/0.1", type: "object", properties: {} });

  const combinedMarkdown = [
    `# Kido UI Bundle: ${safeBase}`,
    "",
    `## ${uiFilename}`,
    "",
    "```yaml",
    uiYaml.trimEnd(),
    "```",
    "",
    `## ${dataFilename}`,
    "",
    "```yaml",
    dataYaml.trimEnd(),
    "```",
    "",
    `## ${schemaFilename}`,
    "",
    "```yaml",
    schemaYaml.trimEnd(),
    "```",
    "",
  ].join("\n");

  return {
    baseName: safeBase,
    uiFilename,
    uiYaml,
    dataFilename,
    dataYaml,
    schemaFilename,
    schemaYaml,
    combinedMarkdown,
  };
}

// ---------------------------------------------------------------------------
// Component Palette grouping (from KidoComponentRegistry)
// ---------------------------------------------------------------------------

export interface KidoPaletteGroup {
  category: string;
  label: string;
  components: KidoComponentDefinition[];
}

const CATEGORY_ORDER = [
  "layout",
  "typography",
  "action",
  "input",
  "data",
  "feedback",
  "navigation",
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  layout: "Layout",
  typography: "Typography",
  action: "Actions",
  input: "Inputs",
  data: "Data",
  feedback: "Feedback",
  navigation: "Navigation",
};

export function getPaletteGroups(
  registry: KidoComponentRegistry,
  excludeTypes: readonly string[] = ["dock-layout"]
): KidoPaletteGroup[] {
  const excluded = new Set(excludeTypes);
  const grouped = new Map<string, KidoComponentDefinition[]>();

  for (const comp of registry.list()) {
    if (excluded.has(comp.type)) continue;
    const cat = comp.category || "other";
    const list = grouped.get(cat) ?? [];
    list.push(comp);
    grouped.set(cat, list);
  }

  const orderedCategories = [
    ...CATEGORY_ORDER.filter((cat) => grouped.has(cat)),
    ...Array.from(grouped.keys())
      .filter((cat) => !(CATEGORY_ORDER as readonly string[]).includes(cat))
      .sort(),
  ];

  return orderedCategories.map((category) => ({
    category,
    label: CATEGORY_LABELS[category] ?? category.charAt(0).toUpperCase() + category.slice(1),
    components: grouped.get(category) ?? [],
  }));
}

// ---------------------------------------------------------------------------
// Drag-and-drop payload helpers (pure TS)
// ---------------------------------------------------------------------------

export const KIDO_DRAG_MIME = "application/x-kido-ui-component";

export type KidoDragPayload =
  | { kind: "palette"; componentType: string }
  | { kind: "node"; nodeId: string };

export function serializeDragPayload(payload: KidoDragPayload): string {
  return JSON.stringify(payload);
}

export function parseDragPayload(raw: string | null | undefined): KidoDragPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed.kind === "palette" && typeof parsed.componentType === "string" && parsed.componentType.trim()) {
      return { kind: "palette", componentType: parsed.componentType.trim() };
    }
    if (parsed.kind === "node" && typeof parsed.nodeId === "string" && parsed.nodeId.trim()) {
      return { kind: "node", nodeId: parsed.nodeId.trim() };
    }
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Draft persistence helpers (SSR-safe, injectable storage)
// ---------------------------------------------------------------------------

export interface KidoEditorDraftPayload {
  version: 1;
  savedAt: string;
  uiYaml: string;
  dataYaml: string;
  schemaYaml: string;
  selectedNodeId?: string;
}

export interface KidoStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveStorage(override?: Partial<KidoStorageLike>): Partial<KidoStorageLike> | null {
  if (override) return override;
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

export function saveEditorDraftToStorage(
  storageKey: string,
  state: KidoEditorBundleInput & { selectedNodeId?: string },
  storage?: Pick<KidoStorageLike, "setItem">
): KidoEditorDraftPayload | null {
  const target = resolveStorage(storage);
  if (!target?.setItem) return null;
  const bundle = buildYamlBundle(state);
  const payload: KidoEditorDraftPayload = {
    version: 1,
    savedAt: new Date().toISOString(),
    uiYaml: bundle.uiYaml,
    dataYaml: bundle.dataYaml,
    schemaYaml: bundle.schemaYaml,
    ...(state.selectedNodeId ? { selectedNodeId: state.selectedNodeId } : {}),
  };
  try {
    target.setItem(storageKey, JSON.stringify(payload));
    return payload;
  } catch {
    return null;
  }
}

export function loadEditorDraftFromStorage(
  storageKey: string,
  storage?: Pick<KidoStorageLike, "getItem">
): KidoEditorDraftPayload | null {
  const target = resolveStorage(storage);
  if (!target?.getItem) return null;
  try {
    const raw = target.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<KidoEditorDraftPayload>;
    if (
      parsed.version !== 1 ||
      typeof parsed.uiYaml !== "string" ||
      typeof parsed.dataYaml !== "string" ||
      typeof parsed.schemaYaml !== "string"
    ) {
      return null;
    }
    return {
      version: 1,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
      uiYaml: parsed.uiYaml,
      dataYaml: parsed.dataYaml,
      schemaYaml: parsed.schemaYaml,
      ...(typeof parsed.selectedNodeId === "string" ? { selectedNodeId: parsed.selectedNodeId } : {}),
    };
  } catch {
    return null;
  }
}

export function clearEditorDraftFromStorage(
  storageKey: string,
  storage?: Pick<KidoStorageLike, "removeItem">
): void {
  const target = resolveStorage(storage);
  if (!target?.removeItem) return;
  try {
    target.removeItem(storageKey);
  } catch {
    // Ignore storage removal errors
  }
}
