import { describe, expect, it } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  createKidoRendererEngine,
  cssVarsStyleAdapter,
  kidoDefaultTheme,
  type KidoSchemaDocument,
} from "../src/index.js";
import {
  createReactFrameworkAdapter,
  KidoNode,
  KidoRenderer,
  type KidoReactNodeProps,
} from "../src/adapters/react/index.js";

const SAMPLE_DOC: KidoSchemaDocument = {
  schema: "kido-ui/0.1",
  id: "react-adapter-test",
  title: "React Test",
  state: {
    username: "sanguansak",
    role: "admin",
    active: true,
    activeTab: "general",
    selectedRow: "r1",
    rows: [
      { id: "r1", name: "Alpha", enabled: true },
      { id: "r2", name: "Beta", enabled: false },
    ],
  },
  root: {
    id: "page-1",
    "ui:component": "page",
    props: { title: "User Settings", subtitle: "React adapter", badge: "v1" },
    children: [
      {
        id: "panel-1",
        "ui:component": "panel",
        props: { title: "Profile" },
        children: [
          {
            id: "field-1",
            "ui:component": "form-field",
            props: { label: "Username", hint: "Public handle" },
            children: [
              {
                id: "input-user",
                "ui:component": "text-input",
                bind: "username",
                props: { placeholder: "Enter username", action: "userTyped" },
              },
            ],
          },
          {
            id: "select-role",
            "ui:component": "select",
            bind: "role",
            props: {
              options: [
                { label: "Admin", value: "admin" },
                { label: "Editor", value: "editor" },
              ],
            },
          },
          {
            id: "toggle-active",
            "ui:component": "toggle",
            bind: "active",
            props: { label: "Active", action: "toggled" },
          },
          {
            id: "admin-badge",
            "ui:component": "badge",
            props: { label: "Admin Mode" },
            dependsOn: { visibleWhen: { path: "active", equals: true } },
          },
          {
            id: "save-btn",
            "ui:component": "button",
            props: { label: "Save", action: "save", payload: { ok: true } },
          },
          {
            id: "tabs-1",
            "ui:component": "tabs",
            bind: "activeTab",
            props: {
              tabs: [
                { id: "general", label: "General" },
                { id: "advanced", label: "Advanced" },
              ],
            },
            children: [
              {
                id: "tab-gen",
                "ui:component": "text",
                props: { tabId: "general", text: "General Tab Content" },
              },
              {
                id: "tab-adv",
                "ui:component": "text",
                props: { tabId: "advanced", text: "Advanced Tab Content" },
              },
            ],
          },
          {
            id: "table-1",
            "ui:component": "table",
            bind: "rows",
            props: {
              rowKey: "id",
              selectedBind: "selectedRow",
              columns: [
                { key: "name", label: "Name" },
                { key: "enabled", label: "Enabled" },
              ],
            },
          },
        ],
      },
    ],
  },
};

describe("React 18/19 adapter (@itio/kido-ui/react)", () => {
  it("renders full resolved component tree via KidoRenderer and useKidoEngine", () => {
    const engine = createKidoRendererEngine({
      document: { uiSchema: SAMPLE_DOC },
      theme: kidoDefaultTheme,
      styleAdapter: cssVarsStyleAdapter,
    });

    const html = renderToStaticMarkup(createElement(KidoRenderer, { engine }));
    expect(html).toContain('data-kido-schema="react-adapter-test"');
    expect(html).toContain('data-kido-theme="kido-default"');
    expect(html).toContain("User Settings");
    expect(html).toContain("sanguansak");
    expect(html).toContain("Admin Mode");
    expect(html).toContain("General Tab Content");
    expect(html).not.toContain("Advanced Tab Content");
    expect(html).toContain("Alpha");
    expect(html).toContain("Beta");
  });

  it("reflects engine state updates and dependsOn visibility changes", () => {
    const engine = createKidoRendererEngine({
      document: { uiSchema: SAMPLE_DOC },
      theme: kidoDefaultTheme,
      styleAdapter: cssVarsStyleAdapter,
    });

    engine.setValue("active", false);
    engine.setValue("activeTab", "advanced");

    const html = renderToStaticMarkup(createElement(KidoRenderer, { engine }));
    expect(html).not.toContain("Admin Mode");
    expect(html).not.toContain("General Tab Content");
    expect(html).toContain("Advanced Tab Content");
  });

  it("dispatches actions and updates state via KidoNode event handlers", () => {
    const engine = createKidoRendererEngine({
      document: { uiSchema: SAMPLE_DOC },
      theme: kidoDefaultTheme,
      styleAdapter: cssVarsStyleAdapter,
    });
    const ctx = engine.getAdapterContext();
    const panel = engine.getSnapshot().tree[0].children[0];
    const buttonNode = panel.children.find((c) => c.id === "save-btn")!;
    const toggleNode = panel.children.find((c) => c.id === "toggle-active")!;

    const btnEl = KidoNode({ node: buttonNode, context: ctx }) as ReactElement<{
      onClick: () => void;
    }>;
    btnEl.props.onClick();

    const toggleEl = KidoNode({ node: toggleNode, context: ctx }) as ReactElement<{
      onClick: () => void;
    }>;
    toggleEl.props.onClick();

    const snap = engine.getSnapshot();
    expect(snap.data.active).toBe(false);
    expect(snap.actionLog.map((a) => a.type)).toEqual(["toggled", "save"]);
    expect(snap.actionLog[1].payload).toEqual({ ok: true });
  });

  it("supports custom component overrides and createReactFrameworkAdapter", () => {
    const engine = createKidoRendererEngine({
      document: { uiSchema: SAMPLE_DOC },
      theme: kidoDefaultTheme,
      styleAdapter: cssVarsStyleAdapter,
    });

    function CustomBadge({ node }: KidoReactNodeProps) {
      return createElement("mark", { "data-custom": "true" }, String(node.props.label ?? ""));
    }

    const html = renderToStaticMarkup(
      createElement(KidoRenderer, {
        engine,
        components: { badge: CustomBadge },
      }),
    );
    expect(html).toContain('<mark data-custom="true">Admin Mode</mark>');

    const adapter = createReactFrameworkAdapter({ badge: CustomBadge });
    expect(adapter.id).toBe("react");
    expect(adapter.framework).toBe("react");
    const rootEl = adapter.renderNode(engine.getSnapshot().tree[0], engine.getAdapterContext());
    expect(rootEl.key).toBe("page-1");
  });
});
