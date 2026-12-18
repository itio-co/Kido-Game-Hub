import type {
  KidoActionEvent,
  KidoAdapterRenderContext,
  KidoDensity,
  KidoEngineListener,
  KidoEngineSnapshot,
  KidoEventDescriptor,
  KidoResolvedNode,
  KidoSchemaDocument,
  KidoSchemaNode,
  KidoSize,
  KidoSlotStyle,
  KidoStyleAdapter,
  KidoStyleState,
  KidoTheme,
} from "./types.js";
import { createDefaultComponentRegistry, KidoComponentRegistry } from "./registry.js";
import { parseKidoSchema } from "./schema.js";
import { cloneState, evaluateDependsOn, getByPath, setByPath } from "./state.js";
import { resolveTokens } from "./tokens.js";
import {
  parseKidoData,
  parseKidoDataSchema,
  validateKidoData,
  type KidoDataSchema,
  type KidoDataValidationError,
} from "./dataSchema.js";

/** Separated Kido UI trio: UI Schema + Data + Data Schema. */
export interface KidoDocument {
  uiSchema: string | KidoSchemaDocument;
  data?: string | Record<string, unknown>;
  dataSchema?: string | KidoDataSchema;
}

export interface KidoRendererEngineOptions {
  /** UI Schema (YAML string or parsed document). Optional when `uiSchema` or `document` is given. */
  schema?: string | KidoSchemaDocument;
  /** Alias of `schema`: the UI Schema, passed separately from Data and Data Schema. */
  uiSchema?: string | KidoSchemaDocument;
  /** Initial Data (YAML/JSON string or object). Overrides inline `state:` in the UI Schema. */
  data?: string | Record<string, unknown>;
  /** Data Schema (JSON Schema subset, YAML/JSON string or object) used to validate live Data. */
  dataSchema?: string | KidoDataSchema;
  /** Convenience bundle { uiSchema, data, dataSchema }. Individual options win over the bundle. */
  document?: KidoDocument;
  styleAdapter: KidoStyleAdapter;
  theme: KidoTheme;
  density?: KidoDensity;
  initialState?: Record<string, unknown>;
  registry?: KidoComponentRegistry;
  onAction?: (event: KidoActionEvent, engine: KidoRendererEngine) => void;
}

/**
 * Pure TypeScript, 100% framework-agnostic Kido UI Renderer Engine.
 *
 * Takes (schema, state, styleAdapter, theme, density) and produces a
 * framework-neutral Resolved Render Tree (KidoResolvedNode[]).
 *
 * Any UI framework adapter (Svelte 5, React via useSyncExternalStore,
 * Vue via ref/watch, Web Components, or native SwiftUI bridge) subscribes
 * to this engine and renders the resolved nodes without duplicating
 * schema parsing, state binding, dependsOn evaluation, or style resolution.
 */
export class KidoRendererEngine {
  private schema: KidoSchemaDocument;
  private state: Record<string, unknown>;
  private styleAdapter: KidoStyleAdapter;
  private theme: KidoTheme;
  private density: KidoDensity;
  private readonly registry: KidoComponentRegistry;
  private readonly onActionCallback?: (event: KidoActionEvent, engine: KidoRendererEngine) => void;
  private readonly listeners = new Set<KidoEngineListener>();
  private actionLog: KidoActionEvent[] = [];
  private version = 0;
  private snapshot: KidoEngineSnapshot;
  private dataSchema: KidoDataSchema | undefined;

  constructor(options: KidoRendererEngineOptions) {
    this.registry = options.registry ?? createDefaultComponentRegistry();
    const uiSchemaInput = options.uiSchema ?? options.schema ?? options.document?.uiSchema;
    if (uiSchemaInput === undefined) {
      throw new Error("KidoRendererEngine: a UI Schema is required (pass uiSchema, schema, or document.uiSchema)");
    }
    this.schema = parseKidoSchema(uiSchemaInput, this.registry);
    const dsInput = options.dataSchema ?? options.document?.dataSchema;
    this.dataSchema = dsInput === undefined ? undefined : parseKidoDataSchema(dsInput);
    this.styleAdapter = options.styleAdapter;
    this.theme = options.theme;
    this.density = options.density ?? this.schema.density ?? "comfortable";
    this.onActionCallback = options.onAction;

    const separateData = options.data ?? options.document?.data;
    const mergedState = {
      ...(this.schema.state ? cloneState(this.schema.state) : {}),
      ...(separateData !== undefined ? cloneState(parseKidoData(separateData)) : {}),
      ...(options.initialState ? cloneState(options.initialState) : {}),
    };
    this.state = mergedState;
    this.snapshot = this.computeSnapshot();
  }

  /** Compatible with React useSyncExternalStore, Svelte 5 effects, Vue watch, and SwiftUI bridges. */
  getSnapshot = (): KidoEngineSnapshot => {
    return this.snapshot;
  };

  subscribe = (listener: KidoEngineListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getAdapterContext(): KidoAdapterRenderContext {
    return {
      setValue: (bindPath, value) => this.setValue(bindPath, value),
      dispatch: (action) => this.dispatch(action),
      getSnapshot: () => this.getSnapshot(),
    };
  }

  getState(): Record<string, unknown> {
    return this.state;
  }

  /** Alias of getState(): the live Data. */
  getData(): Record<string, unknown> {
    return this.state;
  }

  getDataSchema(): KidoDataSchema | undefined {
    return this.dataSchema;
  }

  setDataSchema(dataSchema: string | KidoDataSchema | undefined): void {
    this.dataSchema = dataSchema === undefined ? undefined : parseKidoDataSchema(dataSchema);
    this.recompute();
  }

  /** Replace live Data (YAML/JSON string or object). */
  setData(data: string | Record<string, unknown>): void {
    this.replaceState(parseKidoData(data));
  }

  /**
   * Load a separated Kido UI trio { uiSchema, data, dataSchema }.
   * Data falls back to inline `state:` in the UI Schema (backward compatible) or the given Data.
   */
  setDocument(doc: KidoDocument, overrideDensity?: KidoDensity): void {
    this.schema = parseKidoSchema(doc.uiSchema, this.registry);
    this.dataSchema = doc.dataSchema === undefined ? undefined : parseKidoDataSchema(doc.dataSchema);
    if (overrideDensity) {
      this.density = overrideDensity;
    } else if (this.schema.density) {
      this.density = this.schema.density;
    }
    if (doc.data !== undefined) {
      this.state = cloneState(parseKidoData(doc.data));
    } else {
      this.state = this.schema.state ? cloneState(this.schema.state) : {};
    }
    this.actionLog = [];
    this.recompute();
  }

  validate(): KidoDataValidationError[] {
    return validateKidoData(this.state, this.dataSchema).errors;
  }

  getValue(bindPath: string): unknown {
    return getByPath(this.state, bindPath);
  }

  setValue(bindPath: string, value: unknown): void {
    this.state = setByPath(this.state, bindPath, value);
    this.recompute();
  }

  patchState(patch: Record<string, unknown>): void {
    this.state = { ...this.state, ...cloneState(patch) };
    this.recompute();
  }

  replaceState(nextState: Record<string, unknown>): void {
    this.state = cloneState(nextState);
    this.recompute();
  }

  dispatch(action: Omit<KidoActionEvent, "timestamp">): void {
    const event: KidoActionEvent = {
      ...action,
      timestamp: Date.now(),
    };
    this.actionLog = [event, ...this.actionLog].slice(0, 25);
    this.onActionCallback?.(event, this);
    this.recompute();
  }

  setStyleAdapter(adapter: KidoStyleAdapter): void {
    if (this.styleAdapter.id === adapter.id) return;
    this.styleAdapter = adapter;
    this.recompute();
  }

  setTheme(theme: KidoTheme): void {
    if (this.theme.id === theme.id) return;
    this.theme = theme;
    this.recompute();
  }

  setDensity(density: KidoDensity): void {
    if (this.density === density) return;
    this.density = density;
    this.recompute();
  }

  setSchema(schema: string | KidoSchemaDocument, resetState = true, overrideDensity?: KidoDensity): void {
    this.schema = parseKidoSchema(schema, this.registry);
    if (overrideDensity) {
      this.density = overrideDensity;
    } else if (this.schema.density) {
      this.density = this.schema.density;
    }
    if (resetState) {
      this.state = this.schema.state ? cloneState(this.schema.state) : {};
      this.actionLog = [];
    }
    this.recompute();
  }

  private recompute(): void {
    this.version += 1;
    this.snapshot = this.computeSnapshot();
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private computeSnapshot(): KidoEngineSnapshot {
    const tokens = resolveTokens(this.theme, this.density);
    const resolvedRoot = this.resolveNode(this.schema.root, this.density);
    return {
      schemaId: this.schema.id,
      title: this.schema.title,
      description: this.schema.description,
      density: this.density,
      theme: this.theme,
      styleAdapterId: this.styleAdapter.id,
      styleAdapterName: this.styleAdapter.name,
      tokens,
      state: this.state,
      data: this.state,
      errors: validateKidoData(this.state, this.dataSchema).errors,
      valid: validateKidoData(this.state, this.dataSchema).valid,
      tree: [resolvedRoot],
      actionLog: this.actionLog,
      version: this.version,
    };
  }

  private resolveNode(node: KidoSchemaNode, inheritedDensity: KidoDensity): KidoResolvedNode {
    const component = node["ui:component"];
    const definition = this.registry.get(component);
    const density = node.density ?? inheritedDensity;
    const props: Record<string, unknown> = {
      ...(definition?.defaultProps ?? {}),
      ...(node.props ?? {}),
    };

    const { visible, enabled } = evaluateDependsOn(this.state, node.dependsOn);
    const disabled = Boolean(props.disabled) || !enabled;
    const value = node.bind ? getByPath(this.state, node.bind) : undefined;

    const variant = typeof props.variant === "string" ? props.variant : "default";
    const size = (props.size === "sm" || props.size === "md" || props.size === "lg"
      ? props.size
      : "md") as KidoSize;

    const styleState: KidoStyleState = {
      disabled,
      checked: component === "toggle" ? Boolean(value) : undefined,
      readonly: Boolean(props.readonly),
    };

    const slotNames = definition?.slots ?? ["root"];
    const slots: Record<string, KidoSlotStyle> = {};
    for (const slot of slotNames) {
      slots[slot] = this.styleAdapter.resolve({
        component,
        slot,
        variant,
        size,
        density,
        state: styleState,
        props,
      });
    }

    const rootSlot = slots.root ?? { className: "" };
    const events = this.buildEventDescriptors(component, node.bind, props);

    const children = visible && node.children
      ? node.children.map((child) => this.resolveNode(child, density))
      : [];

    return {
      id: node.id,
      component,
      visible,
      disabled,
      density,
      variant,
      size,
      bindPath: node.bind,
      value,
      props,
      slots,
      className: rootSlot.className,
      styleVars: rootSlot.styleVars ?? {},
      events,
      children,
    };
  }

  private buildEventDescriptors(
    component: string,
    bindPath: string | undefined,
    props: Record<string, unknown>
  ): KidoEventDescriptor[] {
    const descriptors: KidoEventDescriptor[] = [];
    const action = typeof props.action === "string" ? props.action : undefined;

    switch (component) {
      case "button":
        descriptors.push({ event: "click", action: action ?? "click" });
        break;
      case "text-input":
        descriptors.push({ event: "change", bindPath, action });
        break;
      case "select":
        descriptors.push({ event: "select", bindPath, action });
        break;
      case "toggle":
        descriptors.push({ event: "toggle", bindPath, action });
        break;
      case "table":
        descriptors.push({ event: "rowSelect", bindPath, action: action ?? "rowSelect" });
        break;
      case "tabs":
        descriptors.push({ event: "tabChange", bindPath, action: action ?? "tabChange" });
        break;
      default:
        if (action) {
          descriptors.push({ event: "click", action });
        }
    }
    return descriptors;
  }
}

export function createKidoRendererEngine(options: KidoRendererEngineOptions): KidoRendererEngine {
  return new KidoRendererEngine(options);
}
