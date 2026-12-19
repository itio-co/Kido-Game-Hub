import { describe, expect, it } from "vitest";
import { defineComponent, h, shallowRef, type VNode } from "vue";
import {
  createKidoRendererEngine,
  cssVarsStyleAdapter,
  kidoDefaultTheme,
  type KidoSchemaDocument,
} from "../src/index.js";
import {
  createVueFrameworkAdapter,
  KidoNode,
  KidoRenderer,
  useKidoEngine,
} from "../src/adapters/vue/index.js";

const VUE_DOC: KidoSchemaDocument = {
  schema: "kido-ui/0.1",
  id: "vue-adapter-test",
  title: "Vue Test",
  state: {
    name: "Kido",
    enabled: true,
    tab: "one",
  },
  root: {
    id: "root-page",
    "ui:component": "page",
    props: { title: "Vue Screen", badge: "Vue 3" },
    children: [
      {
        id: "name-input",
        "ui:component": "text-input",
        bind: "name",
        props: { placeholder: "Name", action: "nameChanged" },
      },
      {
        id: "enabled-toggle",
        "ui:component": "toggle",
        bind: "enabled",
        props: { label: "Enabled", action: "toggleEnabled" },
      },
      {
        id: "submit-btn",
        "ui:component": "button",
        props: { label: "Submit", action: "submit" },
      },
      {
        id: "conditional-text",
        "ui:component": "text",
        props: { text: "Visible when enabled" },
        dependsOn: { visibleWhen: { path: "enabled", equals: true } },
      },
    ],
  },
};

function renderSetup<T>(comp: { setup?: (...args: any[]) => () => T }, props: Record<string, unknown>): T {
  const renderFn = comp.setup!(props, { attrs: {}, slots: {}, emit: () => {}, expose: () => {} });
  return renderFn();
}

describe("Vue 3 adapter (@itio/kido-ui/vue)", () => {
  it("subscribes reactively via useKidoEngine and cleans up on stop()", () => {
    const engine = createKidoRendererEngine({
      document: { uiSchema: VUE_DOC },
      theme: kidoDefaultTheme,
      styleAdapter: cssVarsStyleAdapter,
    });

    const { snapshot, context, stop } = useKidoEngine(engine);
    expect(snapshot.value.schemaId).toBe("vue-adapter-test");
    expect(snapshot.value.data.name).toBe("Kido");

    context.value.setValue("name", "Kido UI");
    expect(snapshot.value.data.name).toBe("Kido UI");

    stop();
    engine.setValue("name", "After Stop");
    expect(snapshot.value.data.name).toBe("Kido UI");
  });

  it("supports switching ShallowRef<KidoRendererEngine> in useKidoEngine", async () => {
    const engine1 = createKidoRendererEngine({
      document: { uiSchema: VUE_DOC },
      theme: kidoDefaultTheme,
      styleAdapter: cssVarsStyleAdapter,
    });
    const engine2 = createKidoRendererEngine({
      document: { uiSchema: { ...VUE_DOC, id: "vue-adapter-second" } },
      theme: kidoDefaultTheme,
      styleAdapter: cssVarsStyleAdapter,
    });

    const engineRef = shallowRef(engine1);
    const { snapshot, stop } = useKidoEngine(engineRef);
    expect(snapshot.value.schemaId).toBe("vue-adapter-test");

    engineRef.value = engine2;
    await Promise.resolve();
    expect(snapshot.value.schemaId).toBe("vue-adapter-second");
    stop();
  });

  it("renders VNode tree via KidoRenderer and dispatches actions via KidoNode", () => {
    const engine = createKidoRendererEngine({
      document: { uiSchema: VUE_DOC },
      theme: kidoDefaultTheme,
      styleAdapter: cssVarsStyleAdapter,
    });

    const rootVNode = renderSetup<VNode>(KidoRenderer as any, { engine });
    expect(rootVNode.type).toBe("div");
    expect(rootVNode.props?.["data-kido-schema"]).toBe("vue-adapter-test");
    expect(rootVNode.props?.["data-kido-theme"]).toBe("kido-default");

    const ctx = engine.getAdapterContext();
    const children = engine.getSnapshot().tree[0].children;
    const btnNode = children.find((c) => c.id === "submit-btn")!;
    const toggleNode = children.find((c) => c.id === "enabled-toggle")!;

    const btnVNode = renderSetup<VNode | null>(KidoNode as any, { node: btnNode, context: ctx })!;
    expect(btnVNode.type).toBe("button");
    btnVNode.props?.onClick();

    const toggleVNode = renderSetup<VNode | null>(KidoNode as any, { node: toggleNode, context: ctx })!;
    toggleVNode.props?.onClick();

    expect(engine.getSnapshot().data.enabled).toBe(false);
    expect(engine.getSnapshot().actionLog.map((e) => e.type)).toEqual(["toggleEnabled", "submit"]);

    const hiddenNode = engine.getSnapshot().tree[0].children.find((c) => c.id === "conditional-text")!;
    const hiddenVNode = renderSetup<VNode | null>(KidoNode as any, { node: hiddenNode, context: ctx });
    expect(hiddenVNode).toBeNull();
  });

  it("supports custom component overrides and createVueFrameworkAdapter", () => {
    const engine = createKidoRendererEngine({
      document: { uiSchema: VUE_DOC },
      theme: kidoDefaultTheme,
      styleAdapter: cssVarsStyleAdapter,
    });
    const CustomButton = defineComponent({
      name: "CustomButton",
      props: ["node"],
      setup(props) {
        return () => h("a", { "data-custom": "vue" }, String(props.node.props.label));
      },
    });

    const btnNode = engine.getSnapshot().tree[0].children.find((c) => c.id === "submit-btn")!;
    const vnode = renderSetup<VNode | null>(KidoNode as any, {
      node: btnNode,
      context: engine.getAdapterContext(),
      components: { button: CustomButton },
    })!;
    expect(vnode.type).toBe(CustomButton);

    const adapter = createVueFrameworkAdapter({ button: CustomButton });
    expect(adapter.id).toBe("vue");
    expect(adapter.framework).toBe("vue");
    const rendered = adapter.renderNode(btnNode, engine.getAdapterContext());
    expect(rendered.key).toBe("submit-btn");
  });
});
