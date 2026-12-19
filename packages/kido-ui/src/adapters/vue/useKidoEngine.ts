import {
  computed,
  getCurrentInstance,
  isRef,
  onUnmounted,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import type {
  KidoAdapterRenderContext,
  KidoEngineSnapshot,
  KidoRendererEngine,
} from "../../core/index.js";

export interface UseKidoVueEngineResult {
  snapshot: ShallowRef<KidoEngineSnapshot>;
  context: ComputedRef<KidoAdapterRenderContext>;
  /** Manually unsubscribe (also called automatically in onUnmounted when inside a component). */
  stop: () => void;
}

export type KidoEngineSource =
  | KidoRendererEngine
  | ShallowRef<KidoRendererEngine>
  | Ref<KidoRendererEngine>;

/**
 * Vue 3 composable subscribing to a KidoRendererEngine via shallowRef + onUnmounted.
 * Accepts either a direct KidoRendererEngine instance or a reactive ShallowRef/Ref.
 */
export function useKidoEngine(engineSource: KidoEngineSource): UseKidoVueEngineResult {
  const getEngine = (): KidoRendererEngine =>
    isRef(engineSource) ? engineSource.value : engineSource;

  const snapshot = shallowRef<KidoEngineSnapshot>(getEngine().getSnapshot());
  const context = computed<KidoAdapterRenderContext>(() => getEngine().getAdapterContext());

  let unsubscribe: (() => void) | null = null;

  const bind = (eng: KidoRendererEngine) => {
    unsubscribe?.();
    snapshot.value = eng.getSnapshot();
    unsubscribe = eng.subscribe((next) => {
      snapshot.value = next;
    });
  };

  bind(getEngine());

  let stopWatch: (() => void) | null = null;
  if (isRef(engineSource)) {
    stopWatch = watch(engineSource, (nextEngine) => {
      bind(nextEngine);
    });
  }

  const stop = () => {
    stopWatch?.();
    stopWatch = null;
    unsubscribe?.();
    unsubscribe = null;
  };

  if (getCurrentInstance()) {
    onUnmounted(stop);
  }

  return { snapshot, context, stop };
}
