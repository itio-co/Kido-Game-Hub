import type { KidoDataValidationError } from "./dataSchema.js";

/**
 * Kido UI Core Types — 100% framework- and CSS-agnostic.
 *
 * Terminology rule: ALWAYS "component" (KidoComponentRegistry, ui:component, etc.).
 */

export type KidoSchemaVersion = "kido-ui/0.1";

export type KidoDensity = "compact" | "comfortable";

export type KidoSize = "sm" | "md" | "lg";

export type KidoVariant =
  | "default"
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "success"
  | "warning"
  | "info"
  | "elevated"
  | "outlined"
  | "muted";

export type KidoComponentType =
  | "page"
  | "panel"
  | "stack"
  | "grid"
  | "heading"
  | "text"
  | "button"
  | "text-input"
  | "select"
  | "toggle"
  | "badge"
  | "table"
  | "form-field"
  | "tabs"
  | "code-editor"
  | "dock-layout"
  | "device-viewport"
  | "data-table"
  | "master-detail"
  | "stepper"
  | "modal"
  | "drawer"
  | "file-upload";

export interface KidoDependsOnCondition {
  /** Dot-separated path into the engine state object (e.g. "profile.role"). */
  path: string;
  equals?: unknown;
  notEquals?: unknown;
  in?: unknown[];
  notIn?: unknown[];
  truthy?: boolean;
  falsy?: boolean;
}

export interface KidoDependsOnRule {
  /** Controls whether the component is rendered. Evaluated against state. */
  visibleWhen?: KidoDependsOnCondition | KidoDependsOnCondition[];
  /** Controls whether the component is interactive. Evaluated against state. */
  enabledWhen?: KidoDependsOnCondition | KidoDependsOnCondition[];
  /** Logical combinator when an array of conditions is provided (default: "all"). */
  match?: "all" | "any";
}

export interface KidoSchemaNode {
  id: string;
  "ui:component": KidoComponentType | (string & {});
  bind?: string;
  props?: Record<string, unknown>;
  children?: KidoSchemaNode[];
  dependsOn?: KidoDependsOnRule;
  density?: KidoDensity;
}

export interface KidoSchemaDocument {
  schema: KidoSchemaVersion;
  id: string;
  title?: string;
  description?: string;
  density?: KidoDensity;
  state?: Record<string, unknown>;
  root: KidoSchemaNode;
}

export interface KidoComponentDefinition {
  type: string;
  displayName: string;
  category: "layout" | "typography" | "input" | "action" | "data" | "navigation" | "feedback";
  supportsChildren: boolean;
  supportsBind: boolean;
  slots: readonly string[];
  defaultProps?: Record<string, unknown>;
}

/** 4-Layer Design Token Architecture */
export interface KidoPrimitiveTokens {
  colors: Record<string, string>;
  space: Record<string, string>;
  radii: Record<string, string>;
  fontSizes: Record<string, string>;
  fontFamilies: Record<string, string>;
  shadows: Record<string, string>;
  borderWidths: Record<string, string>;
}

export interface KidoSemanticTokens {
  bgCanvas: string;
  bgSurface: string;
  bgSurfaceSubtle: string;
  bgSurfaceElevated: string;
  bgAccent: string;
  bgAccentHover: string;
  bgDanger: string;
  bgSuccess: string;
  bgWarning: string;
  bgInfo: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnAccent: string;
  textDanger: string;
  textSuccess: string;
  textWarning: string;
  textInfo: string;
  borderDefault: string;
  borderStrong: string;
  borderAccent: string;
  focusRing: string;
  fontBody: string;
  fontHeading: string;
  fontMono: string;
  radiusSm: string;
  radiusMd: string;
  radiusLg: string;
  radiusPill: string;
  shadowSm: string;
  shadowMd: string;
}

export interface KidoComponentTokens {
  controlHeight: string;
  controlPaddingX: string;
  controlPaddingY: string;
  panelPadding: string;
  stackGap: string;
  tableCellPaddingX: string;
  tableCellPaddingY: string;
  fontSizeBody: string;
  fontSizeLabel: string;
  fontSizeHeading: string;
  borderWidth: string;
}

export interface KidoThemeOverrides {
  primitives?: Partial<{ [K in keyof KidoPrimitiveTokens]: Partial<KidoPrimitiveTokens[K]> }>;
  semantic?: Partial<KidoSemanticTokens>;
  component?: Partial<KidoComponentTokens>;
  density?: Partial<Record<KidoDensity, Partial<KidoComponentTokens>>>;
}

export interface KidoTheme {
  id: string;
  name: string;
  colorScheme: "light" | "dark";
  description?: string;
  overrides?: KidoThemeOverrides;
}

export interface KidoResolvedTokens {
  primitives: KidoPrimitiveTokens;
  semantic: KidoSemanticTokens;
  component: KidoComponentTokens;
  cssVars: Record<string, string>;
}

/** Style Adapter Contract */
export interface KidoStyleState {
  disabled?: boolean;
  active?: boolean;
  checked?: boolean;
  invalid?: boolean;
  selected?: boolean;
  readonly?: boolean;
}

export interface KidoStyleRequest {
  component: string;
  slot: string;
  variant?: KidoVariant | string;
  size?: KidoSize | string;
  density: KidoDensity;
  state?: KidoStyleState;
  props?: Record<string, unknown>;
}

export interface KidoSlotStyle {
  className: string;
  styleVars?: Record<string, string>;
}

export interface KidoStyleAdapter {
  readonly id: string;
  readonly name: string;
  readonly framework: string;
  resolve(request: KidoStyleRequest): KidoSlotStyle;
}

/** Framework-neutral Action & Event Descriptors */
export interface KidoActionEvent {
  type: string;
  nodeId: string;
  component: string;
  payload?: unknown;
  timestamp: number;
}

export interface KidoEventDescriptor {
  event: "click" | "change" | "select" | "toggle" | "rowSelect" | "tabChange";
  action?: string;
  bindPath?: string;
}

/** Framework-neutral Resolved Render Tree Node */
export interface KidoResolvedNode {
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
  /** Resolved styles keyed by slot name (always includes "root"). */
  slots: Record<string, KidoSlotStyle>;
  /** Convenience alias for slots.root.className */
  className: string;
  /** Convenience alias for slots.root.styleVars */
  styleVars: Record<string, string>;
  /** Framework-neutral event descriptors supported by this node. */
  events: KidoEventDescriptor[];
  children: KidoResolvedNode[];
}

export interface KidoEngineSnapshot {
  schemaId: string;
  title?: string;
  description?: string;
  density: KidoDensity;
  theme: KidoTheme;
  styleAdapterId: string;
  styleAdapterName: string;
  tokens: KidoResolvedTokens;
  /** Live runtime Data (same object as `data`). Kept as "state" for backward compatibility. */
  state: Record<string, unknown>;
  /** Live runtime Data bound by the UI Schema. */
  data: Record<string, unknown>;
  /** Validation errors of live Data against the Data Schema (empty when no Data Schema or valid). */
  errors: KidoDataValidationError[];
  /** True when live Data satisfies the Data Schema (or no Data Schema is set). */
  valid: boolean;
  tree: KidoResolvedNode[];
  actionLog: readonly KidoActionEvent[];
  version: number;
}

export type KidoEngineListener = (snapshot: KidoEngineSnapshot) => void;

/**
 * Multi-framework Renderer Adapter contract.
 * Svelte 5, React, Vue, Web Components, and native targets (e.g. SwiftUI)
 * implement this contract on top of KidoRendererEngine without leaking
 * any framework runtime into core.
 */
export interface KidoFrameworkAdapter<TNode = unknown> {
  readonly id: string;
  readonly framework: string;
  renderNode(node: KidoResolvedNode, context: KidoAdapterRenderContext): TNode;
}

export interface KidoAdapterRenderContext {
  setValue(bindPath: string, value: unknown): void;
  dispatch(action: Omit<KidoActionEvent, "timestamp">): void;
  getSnapshot(): KidoEngineSnapshot;
}
