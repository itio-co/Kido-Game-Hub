import { h, type VNode } from "vue";
import type {
  KidoAdapterRenderContext,
  KidoFrameworkAdapter,
  KidoResolvedNode,
} from "../../core/index.js";
import { KidoNode, type KidoVueComponentMap } from "./KidoNode.js";

export { useKidoEngine, type UseKidoVueEngineResult } from "./useKidoEngine.js";
export { KidoNode, type KidoVueComponentMap } from "./KidoNode.js";
export { KidoRenderer } from "./KidoRenderer.js";

/**
 * Create a KidoFrameworkAdapter implementation targeting Vue 3.
 */
export function createVueFrameworkAdapter(
  components?: KidoVueComponentMap,
): KidoFrameworkAdapter<VNode> {
  return {
    id: "vue",
    framework: "vue",
    renderNode(node: KidoResolvedNode, context: KidoAdapterRenderContext): VNode {
      return h(KidoNode, { key: node.id, node, context, components });
    },
  };
}
