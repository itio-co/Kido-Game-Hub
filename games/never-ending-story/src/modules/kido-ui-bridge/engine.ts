/**
 * Pure TypeScript factory for NES Kido UI engines.
 * Preconfigures cssVarsStyleAdapter + nesTheme + NES domain component registry.
 */
import {
  KidoRendererEngine,
  cssVarsStyleAdapter,
  nesTheme,
  type KidoActionEvent,
  type KidoComponentRegistry,
  type KidoDataSchema,
  type KidoDensity,
  type KidoDocument,
  type KidoResolvedNode,
  type KidoSchemaDocument,
  type KidoStyleAdapter,
  type KidoTheme,
} from '@itio/kido-ui';
import {
  NES_COMPONENT_TYPES,
  NES_DOMAIN_COMPONENTS,
  createNesComponentRegistry,
} from './registry.ts';

/** Policy feature flag gating migrated Kido UI screens in NES (God-only by default). */
export const KIDO_UI_SCREENS_FLAG = 'feature:kido-ui-screens' as const;

export interface CreateNesKidoEngineOptions {
  uiSchema?: string | KidoSchemaDocument;
  schema?: string | KidoSchemaDocument;
  data?: string | Record<string, unknown>;
  dataSchema?: string | KidoDataSchema;
  document?: KidoDocument;
  density?: KidoDensity;
  initialState?: Record<string, unknown>;
  styleAdapter?: KidoStyleAdapter;
  theme?: KidoTheme;
  registry?: KidoComponentRegistry;
  onAction?: (event: KidoActionEvent, engine: KidoRendererEngine) => void;
}

/**
 * Create a KidoRendererEngine preconfigured for Never Ending Story screens:
 * cssVarsStyleAdapter + nesTheme + built-in and NES domain components.
 */
export function createNesKidoEngine(options: CreateNesKidoEngineOptions): KidoRendererEngine {
  return new KidoRendererEngine({
    uiSchema: options.uiSchema,
    schema: options.schema,
    data: options.data,
    dataSchema: options.dataSchema,
    document: options.document,
    density: options.density ?? 'comfortable',
    initialState: options.initialState,
    styleAdapter: options.styleAdapter ?? cssVarsStyleAdapter,
    theme: options.theme ?? nesTheme,
    registry: options.registry ?? createNesComponentRegistry(),
    onAction: options.onAction,
  });
}

/** True when a resolved node or any of its descendants is an NES domain component. */
export function hasNesDomainDescendant(node: KidoResolvedNode): boolean {
  if (NES_COMPONENT_TYPES.has(node.component)) return true;
  for (const child of node.children) {
    if (hasNesDomainDescendant(child)) return true;
  }
  return false;
}

export {
  NES_COMPONENT_TYPES,
  NES_DOMAIN_COMPONENTS,
  createNesComponentRegistry,
};
