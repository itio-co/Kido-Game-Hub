import {
  defineComponent,
  h,
  toRef,
  type PropType,
  type VNode,
} from "vue";
import type { KidoRendererEngine } from "../../core/index.js";
import { useKidoEngine } from "./useKidoEngine.js";
import { KidoNode, type KidoVueComponentMap } from "./KidoNode.js";

/**
 * Vue 3 render-function component that mounts a KidoRendererEngine.
 */
export const KidoRenderer = defineComponent({
  name: "KidoRenderer",
  props: {
    engine: {
      type: Object as PropType<KidoRendererEngine>,
      required: true,
    },
    components: {
      type: Object as PropType<KidoVueComponentMap>,
      required: false,
      default: undefined,
    },
    class: {
      type: String,
      required: false,
      default: undefined,
    },
  },
  setup(props) {
    const engineRef = toRef(props, "engine");
    const { snapshot, context } = useKidoEngine(engineRef);

    return (): VNode => {
      const snap = snapshot.value;
      const ctx = context.value;
      const rootClass = props.class
        ? `kido-renderer-root @container ${props.class}`
        : "kido-renderer-root @container";

      return h(
        "div",
        {
          class: rootClass,
          "data-kido-schema": snap.schemaId,
          "data-kido-theme": snap.theme.id,
          "data-kido-style-adapter": snap.styleAdapterId,
          "data-kido-density": snap.density,
          style: {
            width: "100%",
            height: "100%",
            ...snap.tokens.cssVars,
          },
        },
        snap.tree.map((rootNode) =>
          h(KidoNode, {
            key: rootNode.id,
            node: rootNode,
            context: ctx,
            components: props.components,
          }),
        ),
      );
    };
  },
});
