import {
  defineComponent,
  h,
  type Component,
  type PropType,
  type VNode,
} from "vue";
import type { KidoAdapterRenderContext, KidoResolvedNode } from "../../core/index.js";

export type KidoVueComponentMap = Record<string, Component>;

function slotClass(node: KidoResolvedNode, name: string): string {
  return node.slots[name]?.className ?? "";
}

function formatCell(row: Record<string, unknown>, key: string): string {
  const v = row[key];
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

function buildNodeStyle(node: KidoResolvedNode): Record<string, string> | undefined {
  const style: Record<string, string> = { ...(node.styleVars ?? {}) };
  if (typeof node.props.colSpan === "number") {
    style.gridColumn = `span ${node.props.colSpan} / span ${node.props.colSpan}`;
  }
  return Object.keys(style).length > 0 ? style : undefined;
}

/**
 * Vue 3 render-function component for a single KidoResolvedNode.
 * Written in pure TypeScript (`defineComponent` + `h`) so consumers do not need `@vitejs/plugin-vue`.
 */
export const KidoNode = defineComponent({
  name: "KidoNode",
  props: {
    node: {
      type: Object as PropType<KidoResolvedNode>,
      required: true,
    },
    context: {
      type: Object as PropType<KidoAdapterRenderContext>,
      required: true,
    },
    components: {
      type: Object as PropType<KidoVueComponentMap>,
      required: false,
      default: undefined,
    },
  },
  setup(props) {
    return (): VNode | null => {
      const { node, context, components } = props;
      if (!node.visible) return null;

      const customComp = components?.[node.component];
      if (customComp) {
        return h(customComp, { node, context, components });
      }

      const nodeStyle = buildNodeStyle(node);
      const renderChildren = (list: KidoResolvedNode[] = node.children): VNode[] =>
        list.map((child) =>
          h(KidoNode, { key: child.id, node: child, context, components }),
        );

      switch (node.component) {
        case "page": {
          const hasHeader = Boolean(node.props.title || node.props.subtitle || node.props.badge);
          const headerChildren: VNode[] = [];
          if (hasHeader) {
            const titleChildren: VNode[] = [];
            if (node.props.title) {
              titleChildren.push(h("h1", { class: slotClass(node, "title") }, String(node.props.title)));
            }
            if (node.props.subtitle) {
              titleChildren.push(h("p", { class: slotClass(node, "subtitle") }, String(node.props.subtitle)));
            }
            const headerInner: VNode[] = [h("div", null, titleChildren)];
            if (node.props.badge) {
              headerInner.push(
                h(
                  "span",
                  {
                    class: "kido-page-badge",
                    style: {
                      fontSize: "0.75rem",
                      fontWeight: "600",
                      padding: "0.25rem 0.65rem",
                      borderRadius: "999px",
                      background: "var(--kido-bg-surface-subtle)",
                      color: "var(--kido-text-secondary)",
                      border: "1px solid var(--kido-border-default)",
                    },
                  },
                  String(node.props.badge),
                ),
              );
            }
            headerChildren.push(h("header", { class: slotClass(node, "header") }, headerInner));
          }
          return h(
            "section",
            { class: slotClass(node, "root"), "data-kido-id": node.id, style: nodeStyle },
            [...headerChildren, h("div", { class: slotClass(node, "body") }, renderChildren())],
          );
        }

        case "panel": {
          const panelChildren: VNode[] = [];
          if (node.props.title || node.props.subtitle) {
            const headerText: VNode[] = [];
            if (node.props.title) {
              headerText.push(h("h2", { class: slotClass(node, "title") }, String(node.props.title)));
            }
            if (node.props.subtitle) {
              headerText.push(h("p", { class: slotClass(node, "subtitle") }, String(node.props.subtitle)));
            }
            panelChildren.push(h("div", { class: slotClass(node, "header") }, [h("div", null, headerText)]));
          }
          panelChildren.push(h("div", { class: slotClass(node, "body") }, renderChildren()));
          return h(
            "section",
            { class: slotClass(node, "root"), "data-kido-id": node.id, style: nodeStyle },
            panelChildren,
          );
        }

        case "stack":
        case "grid":
          return h(
            "div",
            { class: slotClass(node, "root"), "data-kido-id": node.id, style: nodeStyle },
            renderChildren(),
          );

        case "heading": {
          const level = Number(node.props.level ?? 2);
          const tag = level === 1 ? "h1" : level === 3 ? "h3" : "h2";
          return h(tag, { class: slotClass(node, "root"), "data-kido-id": node.id }, String(node.props.text ?? ""));
        }

        case "text":
          return h(
            "p",
            { class: slotClass(node, "root"), "data-kido-id": node.id },
            node.bindPath && node.value !== undefined ? String(node.value) : String(node.props.text ?? ""),
          );

        case "button":
          return h(
            "button",
            {
              type: "button",
              class: slotClass(node, "root"),
              "data-kido-id": node.id,
              disabled: node.disabled,
              onClick: () => {
                if (node.disabled) return;
                const action = typeof node.props.action === "string" ? node.props.action : "click";
                context.dispatch({
                  type: action,
                  nodeId: node.id,
                  component: node.component,
                  payload: node.props.payload,
                });
              },
            },
            String(node.props.label ?? "Button"),
          );

        case "text-input":
          return h("div", { class: slotClass(node, "root"), "data-kido-id": node.id }, [
            h("input", {
              id: node.id,
              class: slotClass(node, "input"),
              type: typeof node.props.inputType === "string" ? node.props.inputType : "text",
              value: node.value !== undefined && node.value !== null ? String(node.value) : "",
              placeholder: typeof node.props.placeholder === "string" ? node.props.placeholder : "",
              disabled: node.disabled,
              readonly: Boolean(node.props.readonly),
              onInput: (e: Event) => {
                const next = (e.target as HTMLInputElement).value;
                if (node.bindPath) {
                  context.setValue(node.bindPath, next);
                }
                const action = typeof node.props.action === "string" ? node.props.action : undefined;
                if (action) {
                  context.dispatch({ type: action, nodeId: node.id, component: node.component, payload: next });
                }
              },
            }),
          ]);

        case "select": {
          const options = Array.isArray(node.props.options)
            ? (node.props.options as Array<{ label: string; value: string }>)
            : [];
          return h("div", { class: slotClass(node, "root"), "data-kido-id": node.id }, [
            h(
              "select",
              {
                id: node.id,
                class: slotClass(node, "input"),
                value: node.value !== undefined && node.value !== null ? String(node.value) : "",
                disabled: node.disabled,
                onChange: (e: Event) => {
                  const next = (e.target as HTMLSelectElement).value;
                  if (node.bindPath) {
                    context.setValue(node.bindPath, next);
                  }
                  const action = typeof node.props.action === "string" ? node.props.action : undefined;
                  if (action) {
                    context.dispatch({ type: action, nodeId: node.id, component: node.component, payload: next });
                  }
                },
              },
              options.map((opt) => h("option", { key: opt.value, value: opt.value }, opt.label)),
            ),
          ]);
        }

        case "toggle": {
          const checked = Boolean(node.value);
          const children: VNode[] = [
            h("span", { class: slotClass(node, "track") }, [
              h("span", { class: slotClass(node, "thumb") }),
            ]),
          ];
          if (node.props.label) {
            children.push(h("span", { class: slotClass(node, "label") }, String(node.props.label)));
          }
          return h(
            "button",
            {
              type: "button",
              role: "switch",
              "aria-checked": checked,
              class: slotClass(node, "root"),
              "data-kido-id": node.id,
              disabled: node.disabled,
              onClick: () => {
                if (node.disabled) return;
                const next = !checked;
                if (node.bindPath) {
                  context.setValue(node.bindPath, next);
                }
                const action = typeof node.props.action === "string" ? node.props.action : undefined;
                if (action) {
                  context.dispatch({ type: action, nodeId: node.id, component: node.component, payload: next });
                }
              },
            },
            children,
          );
        }

        case "badge":
          return h(
            "span",
            { class: slotClass(node, "root"), "data-kido-id": node.id },
            node.bindPath && node.value !== undefined ? String(node.value) : String(node.props.label ?? ""),
          );

        case "table": {
          const columns = Array.isArray(node.props.columns)
            ? (node.props.columns as Array<{ key: string; label: string }>)
            : [];
          const rows = Array.isArray(node.value)
            ? (node.value as Array<Record<string, unknown>>)
            : [];
          const rowKey = typeof node.props.rowKey === "string" ? node.props.rowKey : "id";
          const selectedBind =
            typeof node.props.selectedBind === "string" ? node.props.selectedBind : undefined;
          const selectedId = selectedBind ? context.getSnapshot().state[selectedBind] : undefined;

          const bodyRows =
            rows.length === 0
              ? [
                  h("tr", null, [
                    h(
                      "td",
                      { class: slotClass(node, "empty"), colspan: Math.max(columns.length, 1) },
                      String(node.props.emptyText ?? "No records"),
                    ),
                  ]),
                ]
              : rows.map((row, index) => {
                  const isSelected = selectedId !== undefined && row[rowKey] === selectedId;
                  return h(
                    "tr",
                    {
                      key: String(row[rowKey] ?? index),
                      class: isSelected ? slotClass(node, "trSelected") : slotClass(node, "tr"),
                      onClick: () => {
                        if (selectedBind) {
                          context.setValue(selectedBind, row[rowKey] ?? index);
                        }
                        const action =
                          typeof node.props.action === "string" ? node.props.action : "rowSelect";
                        context.dispatch({
                          type: action,
                          nodeId: node.id,
                          component: node.component,
                          payload: row,
                        });
                      },
                    },
                    columns.map((col) =>
                      h("td", { key: col.key, class: slotClass(node, "td") }, formatCell(row, col.key)),
                    ),
                  );
                });

          return h("div", { class: slotClass(node, "root"), "data-kido-id": node.id }, [
            h("table", { class: slotClass(node, "table") }, [
              h("thead", { class: slotClass(node, "thead") }, [
                h(
                  "tr",
                  null,
                  columns.map((col) =>
                    h("th", { key: col.key, class: slotClass(node, "th") }, col.label),
                  ),
                ),
              ]),
              h("tbody", { class: slotClass(node, "tbody") }, bodyRows),
            ]),
          ]);
        }

        case "form-field": {
          const fieldChildren: VNode[] = [];
          if (node.props.label) {
            fieldChildren.push(
              h("label", { class: slotClass(node, "label"), for: node.children[0]?.id }, String(node.props.label)),
            );
          }
          fieldChildren.push(h("div", { class: slotClass(node, "control") }, renderChildren()));
          if (node.props.hint) {
            fieldChildren.push(h("span", { class: slotClass(node, "hint") }, String(node.props.hint)));
          }
          return h(
            "div",
            { class: slotClass(node, "root"), "data-kido-id": node.id, style: nodeStyle },
            fieldChildren,
          );
        }

        case "tabs": {
          const tabs = Array.isArray(node.props.tabs)
            ? (node.props.tabs as Array<{ id: string; label: string }>)
            : [];
          const activeTab = typeof node.value === "string" ? node.value : tabs[0]?.id;
          const visibleChildren = node.children.filter(
            (child) => !child.props.tabId || child.props.tabId === activeTab,
          );
          return h(
            "div",
            { class: slotClass(node, "root"), "data-kido-id": node.id, style: nodeStyle },
            [
              h(
                "div",
                { class: slotClass(node, "list"), role: "tablist" },
                tabs.map((tab) =>
                  h(
                    "button",
                    {
                      key: tab.id,
                      type: "button",
                      role: "tab",
                      "aria-selected": activeTab === tab.id,
                      class:
                        activeTab === tab.id ? slotClass(node, "tabActive") : slotClass(node, "tab"),
                      onClick: () => {
                        if (node.bindPath) {
                          context.setValue(node.bindPath, tab.id);
                        }
                        context.dispatch({
                          type: typeof node.props.action === "string" ? node.props.action : "tabChange",
                          nodeId: node.id,
                          component: node.component,
                          payload: tab.id,
                        });
                      },
                    },
                    tab.label,
                  ),
                ),
              ),
              h("div", { class: slotClass(node, "panel") }, renderChildren(visibleChildren)),
            ],
          );
        }

        case "code-editor":
          return h(
            "div",
            { class: slotClass(node, "root"), "data-kido-id": node.id, style: nodeStyle },
            [
              h("textarea", {
                id: node.id,
                class: slotClass(node, "editor"),
                value: node.value !== undefined && node.value !== null ? String(node.value) : "",
                readonly: Boolean(node.props.readonly),
                disabled: node.disabled,
                onInput: (e: Event) => {
                  const next = (e.target as HTMLTextAreaElement).value;
                  if (node.bindPath) {
                    context.setValue(node.bindPath, next);
                  }
                },
              }),
            ],
          );

        case "device-viewport":
          return h(
            "div",
            {
              class: slotClass(node, "root"),
              "data-kido-id": node.id,
              "data-kido-preset": typeof node.props.preset === "string" ? node.props.preset : "responsive",
              style: nodeStyle,
            },
            renderChildren(),
          );

        case "dock-layout":
        default:
          return h(
            "div",
            {
              class: slotClass(node, "root"),
              "data-kido-id": node.id,
              "data-kido-component": node.component,
              style: nodeStyle,
            },
            renderChildren(),
          );
      }
    };
  },
});
