import { useMemo, useSyncExternalStore } from "react";
import type {
  KidoAdapterRenderContext,
  KidoEngineSnapshot,
  KidoRendererEngine,
} from "../../core/index.js";

export interface UseKidoEngineResult {
  snapshot: KidoEngineSnapshot;
  context: KidoAdapterRenderContext;
}

/**
 * Subscribe a React 18/19 component to a KidoRendererEngine using
 * `useSyncExternalStore` (concurrent- and SSR-safe).
 */
export function useKidoEngine(engine: KidoRendererEngine): UseKidoEngineResult {
  const snapshot = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot,
  );
  const context = useMemo(() => engine.getAdapterContext(), [engine]);
  return { snapshot, context };
}
