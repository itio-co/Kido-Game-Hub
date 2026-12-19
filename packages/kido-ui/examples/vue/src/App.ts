import { defineComponent, h, ref, type VNode } from "vue";
import { KidoRenderer, useKidoEngine } from "@itio/kido-ui/vue";
import {
  createExampleEngine,
  exampleAdapters,
  formatAction,
  prettyJson,
  type ExampleStyleAdapterId,
} from "../../shared/exampleEngine";

const engine = createExampleEngine();

/** Vue 3 example app written with pure-TS render functions (no .vue SFC, no @vitejs/plugin-vue). */
export const App = defineComponent({
  name: "KidoVueExampleApp",
  setup() {
    const { snapshot } = useKidoEngine(engine);
    const adapterId = ref<ExampleStyleAdapterId>("css-vars");

    const setAdapter = (id: ExampleStyleAdapterId) => {
      adapterId.value = id;
      engine.setStyleAdapter(exampleAdapters[id]);
    };

    const adapterButton = (id: ExampleStyleAdapterId, label: string): VNode =>
      h(
        "button",
        {
          type: "button",
          "data-adapter": id,
          "aria-pressed": adapterId.value === id,
          onClick: () => setAdapter(id),
        },
        label,
      );

    return () => {
      const snap = snapshot.value;
      return h("div", { class: "example-shell", "data-example-framework": "vue" }, [
        h("header", { class: "example-toolbar" }, [
          h("h1", null, "Kido UI Example"),
          h("span", { class: "example-framework" }, "Vue 3"),
          h("div", { class: "example-group", role: "group", "aria-label": "Style adapter" }, [
            adapterButton("css-vars", "CSS Variables"),
            adapterButton("tailwind", "Tailwind CSS"),
          ]),
          h(
            "span",
            { class: "example-valid", "data-valid": String(snap.valid), "data-testid": "validity" },
            snap.valid ? "Data valid" : `${snap.errors.length} validation error(s)`,
          ),
        ]),
        h("main", { class: "example-main" }, [
          h(KidoRenderer, { engine }),
          h("aside", { class: "example-side" }, [
            h("section", { class: "example-card" }, [
              h("h2", null, "Live Data"),
              h("pre", { "data-testid": "live-data" }, prettyJson(snap.data)),
            ]),
            h("section", { class: "example-card" }, [
              h("h2", null, "Action Log"),
              snap.actionLog.length === 0
                ? h("p", { class: "example-empty" }, "No actions dispatched yet.")
                : h(
                    "ol",
                    { "data-testid": "action-log" },
                    snap.actionLog.map((ev, i) => h("li", { key: `${ev.timestamp}-${i}` }, formatAction(ev))),
                  ),
            ]),
          ]),
        ]),
      ]);
    };
  },
});
