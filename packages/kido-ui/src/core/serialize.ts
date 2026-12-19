import type {
  KidoComponentTokens,
  KidoDensity,
  KidoEngineSnapshot,
  KidoEventDescriptor,
  KidoResolvedNode,
  KidoSchemaVersion,
  KidoSemanticTokens,
  KidoSize,
  KidoSlotStyle,
} from "./types.js";

/**
 * Versioned wire contract for serializing a resolved Kido UI render tree to JSON.
 * Consumed by native renderers (e.g. SwiftUI), SSR bridges, and cross-process hosts.
 *
 * 100% pure TypeScript — zero framework imports.
 */
export const KIDO_RESOLVED_CONTRACT_VERSION = "kido-ui-resolved/0.1" as const;

export interface KidoSerializedValidationError {
  path: string;
  message: string;
  keyword?: string;
}

export interface KidoSerializedTheme {
  id: string;
  name: string;
  colorScheme: "light" | "dark";
}

export interface KidoSerializedTokens {
  semantic: KidoSemanticTokens;
  component: KidoComponentTokens;
}

export interface KidoSerializedNode {
  id: string;
  component: string;
  visible: boolean;
  disabled: boolean;
  density: KidoDensity;
  variant: string;
  size: KidoSize;
  bindPath?: string;
  value?: unknown;
  props: Record<string, unknown>;
  className: string;
  styleVars: Record<string, string>;
  slots: Record<string, KidoSlotStyle>;
  events: KidoEventDescriptor[];
  children: KidoSerializedNode[];
}

export interface KidoSerializedSnapshot {
  contract: typeof KIDO_RESOLVED_CONTRACT_VERSION;
  schema: KidoSchemaVersion;
  schemaId: string;
  title?: string;
  description?: string;
  density: KidoDensity;
  theme: KidoSerializedTheme;
  tokens: KidoSerializedTokens;
  styleAdapterId: string;
  valid: boolean;
  errors: KidoSerializedValidationError[];
  data: Record<string, unknown>;
  tree: KidoSerializedNode[];
  version: number;
}

function toJsonSafe(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  const t = typeof value;
  if (t === "string" || t === "boolean") return value;
  if (t === "number") return Number.isFinite(value) ? value : null;
  if (t === "function" || t === "symbol") return undefined;
  if (t === "bigint") return value.toString();
  if (Array.isArray(value)) {
    return value.map((item) => {
      const next = toJsonSafe(item);
      return next === undefined ? null : next;
    });
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (t === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const next = toJsonSafe(v);
      if (next !== undefined) {
        out[k] = next;
      }
    }
    return out;
  }
  return undefined;
}

function serializeSlotMap(slots: Record<string, KidoSlotStyle>): Record<string, KidoSlotStyle> {
  const out: Record<string, KidoSlotStyle> = {};
  for (const [slotName, slot] of Object.entries(slots)) {
    const entry: KidoSlotStyle = { className: String(slot.className ?? "") };
    if (slot.styleVars && Object.keys(slot.styleVars).length > 0) {
      entry.styleVars = { ...slot.styleVars };
    }
    out[slotName] = entry;
  }
  return out;
}

function serializeNode(node: KidoResolvedNode): KidoSerializedNode {
  const serialized: KidoSerializedNode = {
    id: node.id,
    component: node.component,
    visible: Boolean(node.visible),
    disabled: Boolean(node.disabled),
    density: node.density,
    variant: node.variant,
    size: node.size,
    props: (toJsonSafe(node.props) as Record<string, unknown>) ?? {},
    className: node.className,
    styleVars: { ...node.styleVars },
    slots: serializeSlotMap(node.slots),
    events: node.events.map((ev) => ({
      event: ev.event,
      ...(ev.action !== undefined ? { action: ev.action } : {}),
      ...(ev.bindPath !== undefined ? { bindPath: ev.bindPath } : {}),
    })),
    children: node.children.map(serializeNode),
  };

  if (node.bindPath !== undefined) {
    serialized.bindPath = node.bindPath;
  }
  const safeValue = toJsonSafe(node.value);
  if (safeValue !== undefined) {
    serialized.value = safeValue;
  }
  return serialized;
}

/**
 * Serialize a live KidoEngineSnapshot into the JSON-safe `kido-ui-resolved/0.1`
 * wire contract consumed by SwiftUI (`KidoResolvedSnapshot`) and other non-JS hosts.
 */
export function serializeResolvedTree(snapshot: KidoEngineSnapshot): KidoSerializedSnapshot {
  const serialized: KidoSerializedSnapshot = {
    contract: KIDO_RESOLVED_CONTRACT_VERSION,
    schema: "kido-ui/0.1",
    schemaId: snapshot.schemaId,
    density: snapshot.density,
    theme: {
      id: snapshot.theme.id,
      name: snapshot.theme.name,
      colorScheme: snapshot.theme.colorScheme,
    },
    tokens: {
      semantic: { ...snapshot.tokens.semantic },
      component: { ...snapshot.tokens.component },
    },
    styleAdapterId: snapshot.styleAdapterId,
    valid: Boolean(snapshot.valid),
    errors: snapshot.errors.map((err) => ({
      path: err.path,
      message: err.message,
      ...(err.keyword !== undefined ? { keyword: err.keyword } : {}),
    })),
    data: (toJsonSafe(snapshot.data) as Record<string, unknown>) ?? {},
    tree: snapshot.tree.map(serializeNode),
    version: snapshot.version,
  };

  if (snapshot.title !== undefined) {
    serialized.title = snapshot.title;
  }
  if (snapshot.description !== undefined) {
    serialized.description = snapshot.description;
  }
  return serialized;
}

/**
 * Convenience helper that emits the JSON string for `serializeResolvedTree(snapshot)`.
 */
export function serializeResolvedTreeToJson(
  snapshot: KidoEngineSnapshot,
  pretty = false,
): string {
  return JSON.stringify(serializeResolvedTree(snapshot), null, pretty ? 2 : undefined);
}

/**
 * Parse and validate a JSON string produced by `serializeResolvedTreeToJson`.
 */
export function parseSerializedResolvedTree(json: string): KidoSerializedSnapshot {
  const parsed: unknown = JSON.parse(json);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid Kido serialized snapshot: expected JSON object");
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.contract !== KIDO_RESOLVED_CONTRACT_VERSION) {
    throw new Error(
      `Unsupported Kido serialized contract: expected "${KIDO_RESOLVED_CONTRACT_VERSION}", got "${String(obj.contract)}"`,
    );
  }
  if (typeof obj.schemaId !== "string" || obj.schemaId.length === 0) {
    throw new Error("Invalid Kido serialized snapshot: missing schemaId");
  }
  if (!Array.isArray(obj.tree)) {
    throw new Error("Invalid Kido serialized snapshot: tree must be an array");
  }
  return parsed as KidoSerializedSnapshot;
}
