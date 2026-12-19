import type { ChangeEvent, ComponentType, CSSProperties, ReactElement } from "react";
import type { KidoAdapterRenderContext, KidoResolvedNode } from "../../core/index.js";

export interface KidoReactNodeProps {
  node: KidoResolvedNode;
  context: KidoAdapterRenderContext;
  /** Optional custom component overrides keyed by component type (e.g. "card", "nes-portrait"). */
  components?: Record<string, KidoReactComponentOverride>;
}

export type KidoReactComponentOverride = ComponentType<KidoReactNodeProps>;

function slotClass(node: KidoResolvedNode, name: string): string {
  return node.slots[name]?.className ?? "";
}

function formatCell(row: Record<string, unknown>, key: string): string {
  const v = row[key];
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

function buildNodeStyle(node: KidoResolvedNode): CSSProperties | undefined {
  const style: Record<string, string> = {};
  for (const [k, v] of Object.entries(node.styleVars ?? {})) {
    style[k] = v;
  }
  if (typeof node.props.colSpan === "number") {
    style.gridColumn = `span ${node.props.colSpan} / span ${node.props.colSpan}`;
  }
  return Object.keys(style).length > 0 ? (style as CSSProperties) : undefined;
}

export function KidoNode({
  node,
  context,
  components,
}: KidoReactNodeProps): ReactElement | null {
  if (!node.visible) return null;

  const CustomComponent = components?.[node.component];
  if (CustomComponent) {
    return <CustomComponent node={node} context={context} components={components} />;
  }

  const nodeStyle = buildNodeStyle(node);

  const renderChildren = (list: KidoResolvedNode[] = node.children) =>
    list.map((child) => (
      <KidoNode key={child.id} node={child} context={context} components={components} />
    ));

  switch (node.component) {
    case "page": {
      const hasHeader = Boolean(node.props.title || node.props.subtitle || node.props.badge);
      return (
        <section className={slotClass(node, "root")} data-kido-id={node.id} style={nodeStyle}>
          {hasHeader && (
            <header className={slotClass(node, "header")}>
              <div>
                {Boolean(node.props.title) && (
                  <h1 className={slotClass(node, "title")}>{String(node.props.title)}</h1>
                )}
                {Boolean(node.props.subtitle) && (
                  <p className={slotClass(node, "subtitle")}>{String(node.props.subtitle)}</p>
                )}
              </div>
              {Boolean(node.props.badge) && (
                <span
                  className="kido-page-badge"
                  style={{
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    padding: "0.25rem 0.65rem",
                    borderRadius: "999px",
                    background: "var(--kido-bg-surface-subtle)",
                    color: "var(--kido-text-secondary)",
                    border: "1px solid var(--kido-border-default)",
                  }}
                >
                  {String(node.props.badge)}
                </span>
              )}
            </header>
          )}
          <div className={slotClass(node, "body")}>{renderChildren()}</div>
        </section>
      );
    }

    case "panel": {
      const hasHeader = Boolean(node.props.title || node.props.subtitle);
      return (
        <section className={slotClass(node, "root")} data-kido-id={node.id} style={nodeStyle}>
          {hasHeader && (
            <div className={slotClass(node, "header")}>
              <div>
                {Boolean(node.props.title) && (
                  <h2 className={slotClass(node, "title")}>{String(node.props.title)}</h2>
                )}
                {Boolean(node.props.subtitle) && (
                  <p className={slotClass(node, "subtitle")}>{String(node.props.subtitle)}</p>
                )}
              </div>
            </div>
          )}
          <div className={slotClass(node, "body")}>{renderChildren()}</div>
        </section>
      );
    }

    case "stack":
    case "grid":
      return (
        <div className={slotClass(node, "root")} data-kido-id={node.id} style={nodeStyle}>
          {renderChildren()}
        </div>
      );

    case "heading": {
      const level = Number(node.props.level ?? 2);
      const text = String(node.props.text ?? "");
      if (level === 1) {
        return <h1 className={slotClass(node, "root")} data-kido-id={node.id}>{text}</h1>;
      }
      if (level === 3) {
        return <h3 className={slotClass(node, "root")} data-kido-id={node.id}>{text}</h3>;
      }
      return <h2 className={slotClass(node, "root")} data-kido-id={node.id}>{text}</h2>;
    }

    case "text":
      return (
        <p className={slotClass(node, "root")} data-kido-id={node.id}>
          {node.bindPath && node.value !== undefined
            ? String(node.value)
            : String(node.props.text ?? "")}
        </p>
      );

    case "button": {
      const handleClick = () => {
        if (node.disabled) return;
        const action = typeof node.props.action === "string" ? node.props.action : "click";
        context.dispatch({
          type: action,
          nodeId: node.id,
          component: node.component,
          payload: node.props.payload,
        });
      };
      return (
        <button
          type="button"
          className={slotClass(node, "root")}
          data-kido-id={node.id}
          disabled={node.disabled}
          onClick={handleClick}
        >
          {String(node.props.label ?? "Button")}
        </button>
      );
    }

    case "text-input": {
      const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
        const next = e.currentTarget.value;
        if (node.bindPath) {
          context.setValue(node.bindPath, next);
        }
        const action = typeof node.props.action === "string" ? node.props.action : undefined;
        if (action) {
          context.dispatch({ type: action, nodeId: node.id, component: node.component, payload: next });
        }
      };
      return (
        <div className={slotClass(node, "root")} data-kido-id={node.id}>
          <input
            id={node.id}
            className={slotClass(node, "input")}
            type={typeof node.props.inputType === "string" ? node.props.inputType : "text"}
            value={node.value !== undefined && node.value !== null ? String(node.value) : ""}
            placeholder={typeof node.props.placeholder === "string" ? node.props.placeholder : ""}
            disabled={node.disabled}
            readOnly={Boolean(node.props.readonly)}
            onChange={handleChange}
          />
        </div>
      );
    }

    case "select": {
      const options = Array.isArray(node.props.options)
        ? (node.props.options as Array<{ label: string; value: string }>)
        : [];
      const handleChange = (e: ChangeEvent<HTMLSelectElement>) => {
        const next = e.currentTarget.value;
        if (node.bindPath) {
          context.setValue(node.bindPath, next);
        }
        const action = typeof node.props.action === "string" ? node.props.action : undefined;
        if (action) {
          context.dispatch({ type: action, nodeId: node.id, component: node.component, payload: next });
        }
      };
      return (
        <div className={slotClass(node, "root")} data-kido-id={node.id}>
          <select
            id={node.id}
            className={slotClass(node, "input")}
            value={node.value !== undefined && node.value !== null ? String(node.value) : ""}
            disabled={node.disabled}
            onChange={handleChange}
          >
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      );
    }

    case "toggle": {
      const checked = Boolean(node.value);
      const handleToggle = () => {
        if (node.disabled) return;
        const next = !checked;
        if (node.bindPath) {
          context.setValue(node.bindPath, next);
        }
        const action = typeof node.props.action === "string" ? node.props.action : undefined;
        if (action) {
          context.dispatch({ type: action, nodeId: node.id, component: node.component, payload: next });
        }
      };
      return (
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          className={slotClass(node, "root")}
          data-kido-id={node.id}
          disabled={node.disabled}
          onClick={handleToggle}
        >
          <span className={slotClass(node, "track")}>
            <span className={slotClass(node, "thumb")} />
          </span>
          {Boolean(node.props.label) && (
            <span className={slotClass(node, "label")}>{String(node.props.label)}</span>
          )}
        </button>
      );
    }

    case "badge":
      return (
        <span className={slotClass(node, "root")} data-kido-id={node.id}>
          {node.bindPath && node.value !== undefined
            ? String(node.value)
            : String(node.props.label ?? "")}
        </span>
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

      const handleRowClick = (row: Record<string, unknown>, index: number) => {
        if (selectedBind) {
          context.setValue(selectedBind, row[rowKey] ?? index);
        }
        const action = typeof node.props.action === "string" ? node.props.action : "rowSelect";
        context.dispatch({
          type: action,
          nodeId: node.id,
          component: node.component,
          payload: row,
        });
      };

      return (
        <div className={slotClass(node, "root")} data-kido-id={node.id}>
          <table className={slotClass(node, "table")}>
            <thead className={slotClass(node, "thead")}>
              <tr>
                {columns.map((col) => (
                  <th key={col.key} className={slotClass(node, "th")}>
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={slotClass(node, "tbody")}>
              {rows.length === 0 ? (
                <tr>
                  <td className={slotClass(node, "empty")} colSpan={Math.max(columns.length, 1)}>
                    {String(node.props.emptyText ?? "No records")}
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => {
                  const isSelected = selectedId !== undefined && row[rowKey] === selectedId;
                  return (
                    <tr
                      key={String(row[rowKey] ?? index)}
                      className={isSelected ? slotClass(node, "trSelected") : slotClass(node, "tr")}
                      onClick={() => handleRowClick(row, index)}
                    >
                      {columns.map((col) => (
                        <td key={col.key} className={slotClass(node, "td")}>
                          {formatCell(row, col.key)}
                        </td>
                      ))}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      );
    }

    case "form-field":
      return (
        <div className={slotClass(node, "root")} data-kido-id={node.id} style={nodeStyle}>
          {Boolean(node.props.label) && (
            <label className={slotClass(node, "label")} htmlFor={node.children[0]?.id}>
              {String(node.props.label)}
            </label>
          )}
          <div className={slotClass(node, "control")}>{renderChildren()}</div>
          {Boolean(node.props.hint) && (
            <span className={slotClass(node, "hint")}>{String(node.props.hint)}</span>
          )}
        </div>
      );

    case "tabs": {
      const tabs = Array.isArray(node.props.tabs)
        ? (node.props.tabs as Array<{ id: string; label: string }>)
        : [];
      const activeTab = typeof node.value === "string" ? node.value : tabs[0]?.id;
      const handleTabClick = (tabId: string) => {
        if (node.bindPath) {
          context.setValue(node.bindPath, tabId);
        }
        context.dispatch({
          type: typeof node.props.action === "string" ? node.props.action : "tabChange",
          nodeId: node.id,
          component: node.component,
          payload: tabId,
        });
      };
      const visibleTabChildren = node.children.filter(
        (child) => !child.props.tabId || child.props.tabId === activeTab,
      );
      return (
        <div className={slotClass(node, "root")} data-kido-id={node.id} style={nodeStyle}>
          <div className={slotClass(node, "list")} role="tablist">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={
                  activeTab === tab.id ? slotClass(node, "tabActive") : slotClass(node, "tab")
                }
                onClick={() => handleTabClick(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className={slotClass(node, "panel")}>{renderChildren(visibleTabChildren)}</div>
        </div>
      );
    }

    case "code-editor": {
      const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
        const next = e.currentTarget.value;
        if (node.bindPath) {
          context.setValue(node.bindPath, next);
        }
      };
      return (
        <div className={slotClass(node, "root")} data-kido-id={node.id} style={nodeStyle}>
          <textarea
            id={node.id}
            className={slotClass(node, "editor")}
            value={node.value !== undefined && node.value !== null ? String(node.value) : ""}
            readOnly={Boolean(node.props.readonly)}
            disabled={node.disabled}
            onChange={handleChange}
          />
        </div>
      );
    }

    case "device-viewport":
      return (
        <div
          className={slotClass(node, "root")}
          data-kido-id={node.id}
          data-kido-preset={typeof node.props.preset === "string" ? node.props.preset : "responsive"}
          style={nodeStyle}
        >
          {renderChildren()}
        </div>
      );

    case "dock-layout":
    default:
      return (
        <div
          className={slotClass(node, "root")}
          data-kido-id={node.id}
          data-kido-component={node.component}
          style={nodeStyle}
        >
          {renderChildren()}
        </div>
      );
  }
}
