import { createElement, type ReactElement } from "react";
import type {
  KidoAdapterRenderContext,
  KidoFrameworkAdapter,
  KidoResolvedNode,
} from "../../core/index.js";
import { KidoNode, type KidoReactComponentOverride } from "./KidoNode.js";

export { useKidoEngine, type UseKidoEngineResult } from "./useKidoEngine.js";
export {
  KidoNode,
  type KidoReactNodeProps,
  type KidoReactComponentOverride,
} from "./KidoNode.js";
export { KidoRenderer, type KidoRendererProps } from "./KidoRenderer.js";

/**
 * Create a KidoFrameworkAdapter implementation targeting React 18/19.
 */
export function createReactFrameworkAdapter(
  components?: Record<string, KidoReactComponentOverride>,
): KidoFrameworkAdapter<ReactElement> {
  return {
    id: "react",
    framework: "react",
    renderNode(node: KidoResolvedNode, context: KidoAdapterRenderContext): ReactElement {
      return createElement(KidoNode, { key: node.id, node, context, components });
    },
  };
}
