import type { KidoAdapterRenderContext, KidoFrameworkAdapter, KidoResolvedNode } from "../../core/index.js";
import KidoRenderer from "./KidoRenderer.svelte";
import KidoNode from "./KidoNode.svelte";
import KidoCodeEditor from "./KidoCodeEditor.svelte";
import KidoDockLayout from "./KidoDockLayout.svelte";
import KidoDeviceViewport from "./KidoDeviceViewport.svelte";
import KidoUiEditor from "../../editor/KidoUiEditor.svelte";

export { KidoRenderer, KidoNode, KidoCodeEditor, KidoDockLayout, KidoDeviceViewport, KidoUiEditor };

/**
 * Svelte 5 Framework Adapter descriptor implementing KidoFrameworkAdapter.
 */
export const svelteFrameworkAdapter: KidoFrameworkAdapter<{
  component: typeof KidoNode;
  props: { node: KidoResolvedNode; context: KidoAdapterRenderContext };
}> = {
  id: "svelte-5",
  framework: "svelte",
  renderNode(node, context) {
    return {
      component: KidoNode,
      props: { node, context },
    };
  },
};
