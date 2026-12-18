/**
 * Lazy Monaco loader for the Kido UI `code-editor` component.
 *
 * Pure TypeScript (no Svelte). Everything Monaco-related is behind dynamic `import()`,
 * so Monaco (and its workers) only load when a code-editor is actually mounted.
 * Only the editor core + YAML tokenizer + JSON language service/worker are loaded.
 */

export type KidoCodeLanguage = "yaml" | "json";
export type KidoCodeEditorTheme = "kido-dark" | "kido-light" | "nes-parchment" | "vs" | "vs-dark" | (string & {});

export interface KidoMonacoJsonSchema {
  uri: string;
  fileMatch?: string[];
  schema?: Record<string, unknown>;
}

type MonacoModule = typeof import("monaco-editor/editor/editor.api.js") & {
  json?: { jsonDefaults: { setDiagnosticsOptions(options: Record<string, unknown>): void } };
};

let monacoPromise: Promise<MonacoModule> | null = null;

export function loadMonaco(): Promise<MonacoModule> {
  if (!monacoPromise) {
    monacoPromise = (async () => {
      const [{ default: EditorWorker }, { default: JsonWorker }] = await Promise.all([
        import("monaco-editor/editor/editor.worker.js?worker"),
        import("monaco-editor/language/json/json.worker.js?worker"),
      ]);
      (globalThis as unknown as { MonacoEnvironment?: unknown }).MonacoEnvironment = {
        getWorker(_workerId: string, label: string) {
          return label === "json" ? new JsonWorker() : new EditorWorker();
        },
      };
      const monaco = (await import("monaco-editor/editor/editor.api.js")) as MonacoModule;
      await Promise.all([
        import("monaco-editor/languages/definitions/yaml/register.js"),
        import("monaco-editor/language/json/monaco.contribution" + ".js"),
      ]);
      const json = await import("monaco-editor/languages/features/json/register.js");
      monaco.json = { jsonDefaults: json.jsonDefaults as never };
      defineKidoMonacoThemes(monaco);
      return monaco;
    })();
  }
  return monacoPromise;
}

let themesDefined = false;
function defineKidoMonacoThemes(monaco: MonacoModule): void {
  if (themesDefined) return;
  themesDefined = true;
  monaco.editor.defineTheme("kido-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "type", foreground: "93c5fd" },
      { token: "string.yaml", foreground: "a5f3fc" },
      { token: "number", foreground: "fcd34d" },
      { token: "keyword", foreground: "c4b5fd" },
    ],
    colors: {
      "editor.background": "#0b1220",
      "editor.foreground": "#dbeafe",
      "editorLineNumber.foreground": "#475569",
      "editorLineNumber.activeForeground": "#cbd5e1",
      "editorGutter.background": "#0b1220",
      "editor.lineHighlightBackground": "#111c31",
      "editorIndentGuide.background1": "#1e293b",
    },
  });
  monaco.editor.defineTheme("kido-light", {
    base: "vs",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#ffffff",
      "editorLineNumber.foreground": "#94a3b8",
    },
  });
  monaco.editor.defineTheme("nes-parchment", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "type", foreground: "6b3f22", fontStyle: "bold" },
      { token: "string.yaml", foreground: "1e6b3a" },
      { token: "string", foreground: "1e6b3a" },
      { token: "number", foreground: "8a5a00" },
      { token: "keyword", foreground: "a83220" },
      { token: "comment", foreground: "#8a6a4a", fontStyle: "italic" },
    ],
    colors: {
      "editor.background": "#fff8ea",
      "editor.foreground": "#2a1c12",
      "editorLineNumber.foreground": "#b08d66",
      "editorLineNumber.activeForeground": "#5a3318",
      "editorGutter.background": "#f3e6cf",
      "editor.lineHighlightBackground": "#f6ead3",
      "editorIndentGuide.background1": "#e2cda9",
      "editor.selectionBackground": "#efe0c4",
    },
  });
}

/** Map Kido UI theme ids / Monaco theme names to a registered Monaco theme. */
export function resolveMonacoTheme(theme: string | undefined): string {
  switch (theme) {
    case undefined:
    case "":
    case "kido-dark":
      return "kido-dark";
    case "nes-parchment":
    case "nes":
    case "nesTheme":
      return "nes-parchment";
    case "kido-default":
    case "kido-light":
      return "kido-light";
    default:
      return theme;
  }
}

/** Configure Monaco JSON diagnostics/autocomplete against a JSON Schema (or clear when undefined). */
export function setMonacoJsonSchema(monaco: MonacoModule, schema: Record<string, unknown> | undefined, uri = "kido://schema/data.json"): void {
  const defaults = monaco.json?.jsonDefaults;
  if (!defaults) return;
  defaults.setDiagnosticsOptions({
    validate: Boolean(schema),
    allowComments: false,
    enableSchemaRequest: false,
    schemas: schema ? [{ uri, fileMatch: ["*", "inmemory://*", "**"], schema }] : [],
  });
}
