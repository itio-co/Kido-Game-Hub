<script lang="ts">
  import { onMount } from "svelte";
  import {
    loadMonaco,
    resolveMonacoTheme,
    setMonacoJsonSchema,
    type KidoCodeLanguage,
  } from "./monacoLoader.js";

  interface Props {
    /** Current text. Two-way: updated as the user types when not readOnly. */
    value?: string;
    language?: KidoCodeLanguage;
    readOnly?: boolean;
    /** CSS height, e.g. "100%", "420px". Defaults to 100%. */
    height?: string;
    /** JSON Schema used for Monaco JSON diagnostics + autocomplete (JSON language only). */
    jsonSchema?: Record<string, unknown>;
    /** "kido-dark" | "kido-light" | "nes-parchment" | Kido theme id ("kido-default"). */
    theme?: string;
    fontSize?: number;
    ariaLabel?: string;
    onChange?: (value: string) => void;
    onMarkers?: (markers: Array<{ message: string; severity: number; startLineNumber: number }>) => void;
  }

  let {
    value = $bindable(""),
    language = "yaml",
    readOnly = false,
    height = "100%",
    jsonSchema = undefined,
    theme = "kido-dark",
    fontSize = 12.5,
    ariaLabel = "Kido UI code editor",
    onChange,
    onMarkers,
  }: Props = $props();

  let host: HTMLDivElement;
  let status = $state<"loading" | "ready" | "error">("loading");
  let errorMessage = $state("");

  type Editor = import("monaco-editor/editor/editor.api.js").editor.IStandaloneCodeEditor;
  type Monaco = Awaited<ReturnType<typeof loadMonaco>>;
  let editor: Editor | undefined;
  let monacoRef: Monaco | undefined;
  let applyingExternal = false;

  onMount(() => {
    let disposed = false;
    let markerSub: { dispose(): void } | undefined;
    loadMonaco()
      .then((monaco) => {
        if (disposed) return;
        monacoRef = monaco;
        editor = monaco.editor.create(host, {
          value,
          language,
          readOnly,
          theme: resolveMonacoTheme(theme),
          automaticLayout: true,
          minimap: { enabled: false },
          fontSize,
          fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
          tabSize: 2,
          scrollBeyondLastLine: false,
          wordWrap: "off",
          folding: true,
          lineNumbersMinChars: 3,
          renderLineHighlight: readOnly ? "none" : "line",
          ariaLabel,
          quickSuggestions: !readOnly,
          fixedOverflowWidgets: true,
        });
        editor.onDidChangeModelContent(() => {
          if (!editor || applyingExternal) return;
          const next = editor.getValue();
          if (next !== value) {
            value = next;
            onChange?.(next);
          }
        });
        markerSub = monaco.editor.onDidChangeMarkers((uris) => {
          const model = editor?.getModel();
          if (!model || !onMarkers) return;
          if (!uris.some((u) => u.toString() === model.uri.toString())) return;
          onMarkers(
            monaco.editor.getModelMarkers({ resource: model.uri }).map((m) => ({
              message: m.message,
              severity: m.severity,
              startLineNumber: m.startLineNumber,
            }))
          );
        });
        applyJsonSchema();
        status = "ready";
      })
      .catch((err: unknown) => {
        status = "error";
        errorMessage = err instanceof Error ? err.message : String(err);
      });

    return () => {
      disposed = true;
      markerSub?.dispose();
      const model = editor?.getModel();
      editor?.dispose();
      model?.dispose();
      editor = undefined;
    };
  });

  function applyJsonSchema() {
    if (!monacoRef) return;
    setMonacoJsonSchema(monacoRef, language === "json" ? jsonSchema : undefined);
  }

  // Sync external value changes (e.g. live Data edits from the UI pane) into Monaco.
  $effect(() => {
    const next = value;
    if (!editor) return;
    if (editor.getValue() !== next) {
      applyingExternal = true;
      const pos = editor.getPosition();
      const scroll = editor.getScrollTop();
      editor.setValue(next);
      if (pos) editor.setPosition(pos);
      editor.setScrollTop(scroll);
      applyingExternal = false;
    }
  });

  $effect(() => {
    const lang = language;
    const model = editor?.getModel();
    if (monacoRef && model) {
      monacoRef.editor.setModelLanguage(model, lang);
      applyJsonSchema();
    }
  });

  $effect(() => {
    void jsonSchema;
    void language;
    applyJsonSchema();
  });

  $effect(() => {
    const t = resolveMonacoTheme(theme);
    monacoRef?.editor.setTheme(t);
  });

  $effect(() => {
    editor?.updateOptions({ readOnly, renderLineHighlight: readOnly ? "none" : "line", quickSuggestions: !readOnly });
  });
</script>

<div class="kido-code-editor" class:nes={theme === "nes-parchment"} style:height data-kido-code-editor data-status={status} data-language={language} data-readonly={readOnly}>
  <div class="kido-code-editor__host" bind:this={host}></div>
  {#if status !== "ready"}
    <pre class="kido-code-editor__fallback" aria-busy={status === "loading"}>{#if status === "error"}Monaco failed to load: {errorMessage}

{/if}{value}</pre>
  {/if}
</div>

<style>
  .kido-code-editor {
    position: relative;
    width: 100%;
    min-height: 120px;
    overflow: hidden;
    background: #0b1220;
  }
  .kido-code-editor.nes {
    background: #fff8ea;
  }
  .kido-code-editor__host {
    position: absolute;
    inset: 0;
  }
  .kido-code-editor__fallback {
    position: absolute;
    inset: 0;
    margin: 0;
    padding: 0.75rem 1rem;
    overflow: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.74rem;
    line-height: 1.5;
    color: #94a3b8;
    background: inherit;
    white-space: pre;
  }
</style>
