import type { KidoComponentDefinition } from "./types.js";

export const BUILTIN_KIDO_COMPONENTS: readonly KidoComponentDefinition[] = [
  {
    type: "page",
    displayName: "Page",
    category: "layout",
    supportsChildren: true,
    supportsBind: false,
    slots: ["root", "header", "title", "subtitle", "body"],
  },
  {
    type: "panel",
    displayName: "Panel",
    category: "layout",
    supportsChildren: true,
    supportsBind: false,
    slots: ["root", "header", "title", "subtitle", "body"],
  },
  {
    type: "stack",
    displayName: "Stack",
    category: "layout",
    supportsChildren: true,
    supportsBind: false,
    slots: ["root"],
    defaultProps: { direction: "vertical", align: "stretch", justify: "start" },
  },
  {
    type: "grid",
    displayName: "Grid",
    category: "layout",
    supportsChildren: true,
    supportsBind: false,
    slots: ["root"],
    defaultProps: { columns: 2 },
  },
  {
    type: "heading",
    displayName: "Heading",
    category: "typography",
    supportsChildren: false,
    supportsBind: false,
    slots: ["root"],
    defaultProps: { level: 2 },
  },
  {
    type: "text",
    displayName: "Text",
    category: "typography",
    supportsChildren: false,
    supportsBind: true,
    slots: ["root"],
  },
  {
    type: "button",
    displayName: "Button",
    category: "action",
    supportsChildren: false,
    supportsBind: false,
    slots: ["root"],
    defaultProps: { variant: "primary", size: "md" },
  },
  {
    type: "text-input",
    displayName: "Text Input",
    category: "input",
    supportsChildren: false,
    supportsBind: true,
    slots: ["root", "input"],
  },
  {
    type: "select",
    displayName: "Select",
    category: "input",
    supportsChildren: false,
    supportsBind: true,
    slots: ["root", "input"],
  },
  {
    type: "toggle",
    displayName: "Toggle",
    category: "input",
    supportsChildren: false,
    supportsBind: true,
    slots: ["root", "track", "thumb", "label"],
  },
  {
    type: "badge",
    displayName: "Badge",
    category: "feedback",
    supportsChildren: false,
    supportsBind: true,
    slots: ["root"],
    defaultProps: { variant: "default" },
  },
  {
    type: "table",
    displayName: "Table",
    category: "data",
    supportsChildren: false,
    supportsBind: true,
    slots: ["root", "table", "thead", "th", "tbody", "tr", "trSelected", "td", "empty"],
  },
  {
    type: "form-field",
    displayName: "Form Field",
    category: "input",
    supportsChildren: true,
    supportsBind: false,
    slots: ["root", "label", "hint", "control"],
  },
  {
    type: "tabs",
    displayName: "Tabs",
    category: "navigation",
    supportsChildren: true,
    supportsBind: true,
    slots: ["root", "list", "tab", "tabActive", "panel"],
  },
  {
    // Code viewer/editor (rendered by a lazy-loaded code editor in each framework adapter). Used by Code View and Kido UI Editor.
    type: "code-editor",
    displayName: "Code Editor",
    category: "input",
    supportsChildren: false,
    supportsBind: true,
    slots: ["root"],
    defaultProps: { language: "yaml", readOnly: true, height: "100%", theme: "kido-dark" },
  },
  {
    // 4-zone VS Code Workbench Shell (left / main / right / bottom) with resizable splitters and movable panels.
    type: "dock-layout",
    displayName: "Dock Layout",
    category: "layout",
    supportsChildren: true,
    supportsBind: true,
    slots: ["root", "left", "main", "right", "bottom"],
    defaultProps: { leftPx: 260, rightPx: 320, bottomPx: 250 },
  },
  {
    // Chrome DevTools-style device viewport: plain bordered box at a target W×H with preset / size / rotate / zoom toolbar.
    type: "device-viewport",
    displayName: "Device Viewport",
    category: "layout",
    supportsChildren: true,
    supportsBind: false,
    slots: ["root", "toolbar", "canvas", "viewport"],
    defaultProps: { preset: "responsive", zoom: "fit" },
  },
  {
    type: "data-table",
    displayName: "Data Table",
    category: "data",
    supportsChildren: false,
    supportsBind: true,
    slots: [
      "root",
      "toolbar",
      "search",
      "tableWrap",
      "table",
      "thead",
      "th",
      "tbody",
      "tr",
      "trSelected",
      "td",
      "empty",
      "pagination",
      "pageButton",
    ],
    defaultProps: {
      sortable: true,
      filterable: true,
      paginated: true,
      pageSize: 10,
      selectable: "none",
      rowKey: "id",
    },
  },
  {
    type: "master-detail",
    displayName: "Master-Detail",
    category: "layout",
    supportsChildren: true,
    supportsBind: true,
    slots: [
      "root",
      "master",
      "masterHeader",
      "search",
      "list",
      "item",
      "itemSelected",
      "detail",
      "detailHeader",
      "empty",
    ],
    defaultProps: { itemKey: "id", splitRatio: 0.35, searchable: true },
  },
  {
    type: "stepper",
    displayName: "Stepper",
    category: "navigation",
    supportsChildren: true,
    supportsBind: true,
    slots: ["root", "header", "step", "stepActive", "stepCompleted", "content", "footer"],
    defaultProps: { mode: "linear", showProgress: true },
  },
  {
    type: "modal",
    displayName: "Modal",
    category: "feedback",
    supportsChildren: true,
    supportsBind: true,
    slots: ["root", "backdrop", "dialog", "header", "title", "close", "body", "footer"],
    defaultProps: { size: "md", closeOnBackdrop: true, closeOnEscape: true },
  },
  {
    type: "drawer",
    displayName: "Drawer",
    category: "feedback",
    supportsChildren: true,
    supportsBind: true,
    slots: ["root", "backdrop", "panel", "header", "title", "close", "body", "footer"],
    defaultProps: { placement: "right", size: "md", closeOnBackdrop: true, closeOnEscape: true },
  },
  {
    type: "file-upload",
    displayName: "File Upload",
    category: "input",
    supportsChildren: false,
    supportsBind: true,
    slots: ["root", "dropzone", "dropzoneActive", "label", "hint", "list", "item", "error"],
    defaultProps: { multiple: false, accept: "", maxSizeBytes: 10485760 },
  },
];

/**
 * Typed registry for Kido UI components.
 * Apps (such as NES UI) can register domain-specific components or consume
 * a curated subset of built-in Kido UI components without duplicating logic.
 */
export class KidoComponentRegistry {
  private readonly components = new Map<string, KidoComponentDefinition>();

  constructor(initial: readonly KidoComponentDefinition[] = BUILTIN_KIDO_COMPONENTS) {
    for (const def of initial) {
      this.register(def);
    }
  }

  register(definition: KidoComponentDefinition): this {
    if (!definition.type || typeof definition.type !== "string") {
      throw new Error("KidoComponentRegistry: component definition must have a non-empty type");
    }
    this.components.set(definition.type, definition);
    return this;
  }

  unregister(type: string): boolean {
    return this.components.delete(type);
  }

  get(type: string): KidoComponentDefinition | undefined {
    return this.components.get(type);
  }

  has(type: string): boolean {
    return this.components.has(type);
  }

  list(): KidoComponentDefinition[] {
    return Array.from(this.components.values());
  }

  /** Create a scoped registry containing only a subset of component types (e.g. for NES UI). */
  subset(types: readonly string[]): KidoComponentRegistry {
    const picked: KidoComponentDefinition[] = [];
    for (const type of types) {
      const def = this.components.get(type);
      if (!def) {
        throw new Error(`KidoComponentRegistry.subset: unknown component type "${type}"`);
      }
      picked.push(def);
    }
    return new KidoComponentRegistry(picked);
  }
}

export function createDefaultComponentRegistry(): KidoComponentRegistry {
  return new KidoComponentRegistry(BUILTIN_KIDO_COMPONENTS);
}
