<script lang="ts">
  import {
    createKidoRendererEngine,
    tailwindStyleAdapter,
    cssVarsStyleAdapter,
    kidoDefaultTheme,
    nesTheme,
    parseKidoData,
    parseKidoDataSchema,
    type KidoActionEvent,
    type KidoDensity,
    type KidoEngineSnapshot,
    type KidoRendererEngine,
  } from "@itio/kido-ui";
  import { KidoRenderer, KidoCodeEditor } from "@itio/kido-ui/svelte";
  import { parseDocument } from "yaml";
  import { stringify as stringifyYaml } from "yaml";
  import adminUiYaml from "./schemas/admin-user-profile.ui.yaml?raw";
  import adminDataYaml from "./schemas/admin-user-profile.data.yaml?raw";
  import adminSchemaYaml from "./schemas/admin-user-profile.schema.yaml?raw";
  import nesUiYaml from "./schemas/nes-inspector.ui.yaml?raw";
  import nesDataYaml from "./schemas/nes-inspector.data.yaml?raw";
  import nesSchemaYaml from "./schemas/nes-inspector.schema.yaml?raw";

  type PilotId = "admin" | "nes";
  type StyleId = "tailwind" | "css-vars";
  type ThemeId = "kido-default" | "nes-parchment";
  type ViewId = "ui" | "ui-schema" | "data" | "schema" | "split";
  type CodeTab = "ui-schema" | "data" | "schema";
  type CodeFormat = "yaml" | "json";

  interface PilotFiles {
    base: string;
    ui: string;
    data: string;
    schema: string;
  }

  const PILOTS: Record<PilotId, PilotFiles> = {
    admin: { base: "admin-user-profile", ui: adminUiYaml, data: adminDataYaml, schema: adminSchemaYaml },
    nes: { base: "nes-inspector", ui: nesUiYaml, data: nesDataYaml, schema: nesSchemaYaml },
  };

  const VIEWS: ViewId[] = ["ui", "ui-schema", "data", "schema", "split"];

  function readInitialParams(): {
    pilot: PilotId;
    style: StyleId;
    theme: ThemeId;
    density: KidoDensity;
    view: ViewId;
    codeTab: CodeTab;
  } {
    const params = new URLSearchParams(window.location.search);
    const pilot: PilotId = params.get("pilot") === "nes" ? "nes" : "admin";
    const defaultStyle: StyleId = pilot === "nes" ? "css-vars" : "tailwind";
    const defaultTheme: ThemeId = pilot === "nes" ? "nes-parchment" : "kido-default";
    const defaultDensity: KidoDensity = pilot === "nes" ? "comfortable" : "compact";

    const styleParam = params.get("style");
    const themeParam = params.get("theme");
    const densityParam = params.get("density");
    const viewParam = params.get("view") as ViewId | null;
    const tabParam = params.get("tab") as CodeTab | null;

    return {
      pilot,
      style: styleParam === "tailwind" || styleParam === "css-vars" ? styleParam : defaultStyle,
      theme: themeParam === "kido-default" || themeParam === "nes-parchment" ? themeParam : defaultTheme,
      density: densityParam === "compact" || densityParam === "comfortable" ? densityParam : defaultDensity,
      view: viewParam && VIEWS.includes(viewParam) ? viewParam : "ui",
      codeTab: tabParam === "ui-schema" || tabParam === "schema" ? tabParam : "data",
    };
  }

  const initial = readInitialParams();

  let pilot = $state<PilotId>(initial.pilot);
  let styleId = $state<StyleId>(initial.style);
  let themeId = $state<ThemeId>(initial.theme);
  let density = $state<KidoDensity>(initial.density);
  let view = $state<ViewId>(initial.view);
  let splitTab = $state<CodeTab>(initial.codeTab);
  let format = $state<CodeFormat>("yaml");
  let copied = $state<string>("");
  /** Unparsed text while the user edits Data in Monaco (null = show engine Data). */
  let dataDraft = $state<string | null>(null);
  let dataParseError = $state<string>("");
  let monacoMarkers = $state<number>(0);
  let lastAction = $state<string>("Ready");

  function getStyleAdapter(id: StyleId) {
    return id === "tailwind" ? tailwindStyleAdapter : cssVarsStyleAdapter;
  }

  function getTheme(id: ThemeId) {
    return id === "nes-parchment" ? nesTheme : kidoDefaultTheme;
  }

  function handleEngineAction(event: KidoActionEvent, eng: KidoRendererEngine) {
    lastAction = `${event.type} (${event.nodeId})`;
    if (event.type === "selectUser" && event.payload && typeof event.payload === "object") {
      const row = (event.payload as { row?: Record<string, unknown> }).row;
      if (row) {
        eng.setValue("profile.name", String(row.name ?? ""));
        eng.setValue("profile.email", String(row.email ?? ""));
        eng.setValue("profile.role", String(row.role ?? "viewer"));
        eng.setValue("profile.mfaRequired", Boolean(row.mfa));
        eng.setValue("statusMessage", `Loaded ${String(row.name ?? "")} (${String(row.role ?? "")}) into Profile Editor.`);
      }
    } else if (event.type === "saveProfile") {
      const name = String(eng.getValue("profile.name") ?? "");
      eng.setValue("statusMessage", `Saved profile changes for ${name}.`);
    } else if (event.type === "inspectItem" && event.payload && typeof event.payload === "object") {
      const row = (event.payload as { row?: Record<string, unknown> }).row;
      if (row) {
        eng.setValue(
          "statusBanner",
          `Inspecting "${String(row.item ?? "")}" from ${String(row.room ?? "")} [${String(row.status ?? "")}].`
        );
      }
    } else if (event.type === "applyCaseSettings") {
      const chapter = String(eng.getValue("caseSettings.chapter") ?? "");
      eng.setValue("statusBanner", `Applied NES case settings for ${chapter}.`);
    }
  }

  function pilotDocument(id: PilotId) {
    const f = PILOTS[id];
    return { uiSchema: f.ui, data: f.data, dataSchema: f.schema };
  }

  const engine = createKidoRendererEngine({
    document: pilotDocument(initial.pilot),
    styleAdapter: getStyleAdapter(initial.style),
    theme: getTheme(initial.theme),
    density: initial.density,
    onAction: handleEngineAction,
  });

  let liveSnapshot = $state<KidoEngineSnapshot | null>(null);
  $effect(() => {
    liveSnapshot = engine.getSnapshot();
    return engine.subscribe((next) => {
      liveSnapshot = next;
    });
  });
  const snapshot = $derived(liveSnapshot ?? engine.getSnapshot());
  const errors = $derived(snapshot.errors);
  const valid = $derived(snapshot.valid);

  function switchPilot(nextPilot: PilotId) {
    pilot = nextPilot;
    if (nextPilot === "admin") {
      styleId = "tailwind";
      themeId = "kido-default";
      density = "compact";
      engine.setStyleAdapter(tailwindStyleAdapter);
      engine.setTheme(kidoDefaultTheme);
      engine.setDocument(pilotDocument("admin"), "compact");
    } else {
      styleId = "css-vars";
      themeId = "nes-parchment";
      density = "comfortable";
      engine.setStyleAdapter(cssVarsStyleAdapter);
      engine.setTheme(nesTheme);
      engine.setDocument(pilotDocument("nes"), "comfortable");
    }
    lastAction = `Switched to ${nextPilot === "admin" ? "Pilot 1: Kido Admin" : "Pilot 2: NES UI"}`;
  }

  function switchStyle(next: StyleId) {
    styleId = next;
    engine.setStyleAdapter(getStyleAdapter(next));
  }

  function switchTheme(next: ThemeId) {
    themeId = next;
    engine.setTheme(getTheme(next));
  }

  function switchDensity(next: KidoDensity) {
    density = next;
    engine.setDensity(next);
  }

  const files = $derived(PILOTS[pilot]);
  const dataSchemaObject = $derived(parseKidoDataSchema(files.schema) as unknown as Record<string, unknown>);
  const monacoTheme = $derived(themeId === "nes-parchment" ? "nes-parchment" : "kido-dark");

  function codeFor(tab: CodeTab): string {
    if (tab === "data") {
      if (dataDraft !== null) return dataDraft;
      const data = snapshot.data;
      return format === "json" ? JSON.stringify(data, null, 2) : stringifyYaml(data, { lineWidth: 120 });
    }
    const src = tab === "ui-schema" ? files.ui : files.schema;
    if (format === "yaml") return src.trimEnd();
    const obj = tab === "ui-schema" ? parseKidoData(src) : parseKidoDataSchema(src);
    return JSON.stringify(obj, null, 2);
  }

  function fileNameFor(tab: CodeTab): string {
    const ext = format === "yaml" ? "yaml" : "json";
    if (tab === "ui-schema") return `${files.base}.ui.${ext}`;
    if (tab === "data") return `${files.base}.data.${ext} (live)`;
    return `${files.base}.schema.${ext}`;
  }

  async function copyCode(tab: CodeTab) {
    try {
      await navigator.clipboard.writeText(codeFor(tab));
      copied = tab;
      setTimeout(() => (copied = ""), 1200);
    } catch {
      copied = "";
    }
  }

  function handleDataEdit(text: string) {
    dataDraft = text;
    let parsed: unknown;
    try {
      if (format === "json") {
        parsed = JSON.parse(text);
      } else {
        const doc = parseDocument(text);
        if (doc.errors.length > 0) throw new Error(doc.errors[0].message.split("\n")[0]);
        parsed = doc.toJS();
      }
    } catch (err) {
      dataParseError = `${format.toUpperCase()} parse error: ${err instanceof Error ? err.message : String(err)}`;
      return;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      dataParseError = "Data must be a mapping/object at the top level";
      return;
    }
    dataParseError = "";
    dataDraft = null;
    engine.setData(parsed as Record<string, unknown>);
    lastAction = "Edited Data in Monaco";
  }

  function switchFormat(next: CodeFormat) {
    format = next;
    dataDraft = null;
    dataParseError = "";
  }

  $effect(() => {
    void pilot;
    void activeCodeTab;
    dataDraft = null;
    dataParseError = "";
  });

  /** Which code tab a non-split view shows. */
  const fullCodeTab = $derived<CodeTab | null>(
    view === "ui-schema" || view === "data" || view === "schema" ? view : null
  );
  const showUi = $derived(view === "ui" || view === "split");
  const activeCodeTab = $derived<CodeTab | null>(view === "split" ? splitTab : fullCodeTab);
</script>

{#snippet validationBadge()}
  <span class="validation-badge" class:ok={valid} class:bad={!valid} data-testid="validation-badge">
    {#if valid}
      ✓ Data valid
    {:else}
      ✕ {errors.length} validation {errors.length === 1 ? "error" : "errors"}
    {/if}
  </span>
{/snippet}

{#snippet codePane(tab: CodeTab)}
  <section class="code-pane" data-testid={`code-${tab}`}>
    <div class="code-head">
      <div class="code-tabs" role="tablist" aria-label="Code View">
        {#if view === "split"}
          <button type="button" role="tab" class:active={tab === "ui-schema"} onclick={() => (splitTab = "ui-schema")}>UI Schema</button>
          <button type="button" role="tab" class:active={tab === "data"} onclick={() => (splitTab = "data")}>Data</button>
          <button type="button" role="tab" class:active={tab === "schema"} onclick={() => (splitTab = "schema")}>Schema</button>
        {:else}
          <span class="code-title">
            {tab === "ui-schema" ? "UI Schema" : tab === "data" ? "Data (live)" : "Schema (Data Schema)"}
          </span>
        {/if}
      </div>
      <div class="code-tools">
        {#if tab === "data"}
          {@render validationBadge()}
        {/if}
        <span class="mode-chip" data-testid="edit-mode">{tab === "data" ? "✎ Editable" : "🔒 Read-only"}</span>
        <code class="code-file">{fileNameFor(tab)}</code>
        <div class="format-toggle" role="group" aria-label="Code format">
          <button type="button" class:active={format === "yaml"} onclick={() => switchFormat("yaml")}>YAML</button>
          <button type="button" class:active={format === "json"} onclick={() => switchFormat("json")}>JSON</button>
        </div>
        <button type="button" class="copy-btn" onclick={() => copyCode(tab)}>{copied === tab ? "Copied!" : "Copy"}</button>
      </div>
    </div>
    {#if tab === "data" && errors.length > 0}
      <ul class="error-list" data-testid="validation-errors">
        {#each errors as err, i (i)}
          <li><code>{err.path || "$"}</code> — {err.message} <span class="kw">({err.keyword})</span></li>
        {/each}
      </ul>
    {/if}
    {#if tab === "data" && dataParseError}
      <div class="parse-error" data-testid="parse-error">{dataParseError} — preview keeps the last valid Data</div>
    {/if}
    {#if tab === "data" && format === "json" && monacoMarkers > 0}
      <div class="parse-error monaco-markers" data-testid="monaco-markers">Monaco JSON schema: {monacoMarkers} problem{monacoMarkers === 1 ? "" : "s"}</div>
    {/if}
    <div class="code-editor-host">
      <KidoCodeEditor
        value={codeFor(tab)}
        language={format}
        readOnly={tab !== "data"}
        jsonSchema={tab === "data" ? dataSchemaObject : undefined}
        theme={monacoTheme}
        ariaLabel={`Kido UI ${tab} code`}
        onChange={tab === "data" ? handleDataEdit : undefined}
        onMarkers={(m) => (monacoMarkers = tab === "data" && format === "json" ? m.filter((x) => x.severity >= 4).length : 0)}
      />
    </div>
  </section>
{/snippet}

<div class="showcase-shell">
  <header class="showcase-toolbar">
    <div class="toolbar-brand">
      <span class="brand-dot"></span>
      <strong>Kido UI</strong>
      <span class="brand-sub">Renderer Engine · Svelte 5 Adapter</span>
    </div>

    <div class="toolbar-controls">
      <div class="control-group" role="group" aria-label="Pilot Screen">
        <span class="group-label">Pilot</span>
        <button type="button" class:active={pilot === "admin"} onclick={() => switchPilot("admin")}>1. Kido Admin</button>
        <button type="button" class:active={pilot === "nes"} onclick={() => switchPilot("nes")}>2. NES UI</button>
      </div>

      <div class="control-group" role="group" aria-label="Style Adapter">
        <span class="group-label">Style Adapter</span>
        <button type="button" class:active={styleId === "tailwind"} onclick={() => switchStyle("tailwind")}>Tailwind CSS</button>
        <button type="button" class:active={styleId === "css-vars"} onclick={() => switchStyle("css-vars")}>CSS Variables</button>
      </div>

      <div class="control-group" role="group" aria-label="Theme">
        <span class="group-label">Theme</span>
        <button type="button" class:active={themeId === "kido-default"} onclick={() => switchTheme("kido-default")}>Kido Default</button>
        <button type="button" class:active={themeId === "nes-parchment"} onclick={() => switchTheme("nes-parchment")}>NES Theme</button>
      </div>

      <div class="control-group" role="group" aria-label="Density">
        <span class="group-label">Density</span>
        <button type="button" class:active={density === "compact"} onclick={() => switchDensity("compact")}>Compact</button>
        <button type="button" class:active={density === "comfortable"} onclick={() => switchDensity("comfortable")}>Comfortable</button>
      </div>

      <div class="control-group" role="group" aria-label="View">
        <span class="group-label">View</span>
        <button type="button" class:active={view === "ui"} onclick={() => (view = "ui")}>
          UI {@render validationBadge()}
        </button>
        <button type="button" class:active={view === "ui-schema"} onclick={() => (view = "ui-schema")}>UI Schema</button>
        <button type="button" class:active={view === "data"} onclick={() => (view = "data")}>Data</button>
        <button type="button" class:active={view === "schema"} onclick={() => (view = "schema")}>Schema</button>
        <button type="button" class:active={view === "split"} onclick={() => (view = "split")}>Split</button>
      </div>
    </div>
  </header>

  <main class="showcase-canvas" class:split={view === "split"}>
    {#if showUi}
      <div class="ui-pane">
        <KidoRenderer {engine} />
      </div>
    {/if}
    {#if activeCodeTab}
      <div class="code-wrap">
        {@render codePane(activeCodeTab)}
      </div>
    {/if}
  </main>

  <footer class="showcase-footer">
    <span>Engine: <code>KidoRendererEngine</code> (pure TS, framework-agnostic) · Layers: <code>UI Schema</code> + <code>Data</code> + <code>Schema</code></span>
    <span>Active Adapter: <code>{styleId}</code> · Theme: <code>{themeId}</code> · Density: <code>{density}</code> · View: <code>{view}</code></span>
    <span>Last Event: <code>{lastAction}</code></span>
  </footer>
</div>

<style>
  .showcase-shell {
    height: 100vh;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    background: #0f172a;
  }

  .showcase-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1.25rem;
    padding: 0.65rem 1.25rem;
    background: #0f172a;
    color: #f8fafc;
    border-bottom: 1px solid #1e293b;
  }

  .toolbar-brand {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.875rem;
  }

  .brand-dot {
    width: 0.6rem;
    height: 0.6rem;
    border-radius: 999px;
    background: #6366f1;
    box-shadow: 0 0 10px rgba(99, 102, 241, 0.8);
  }

  .brand-sub {
    color: #94a3b8;
    font-size: 0.75rem;
    margin-left: 0.25rem;
  }

  .toolbar-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
  }

  .control-group {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    background: #1e293b;
    padding: 0.2rem;
    border-radius: 0.5rem;
    border: 1px solid #334155;
  }

  .group-label {
    font-size: 0.6875rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #94a3b8;
    padding: 0 0.45rem;
    font-weight: 600;
  }

  .control-group button {
    border: none;
    background: transparent;
    color: #cbd5e1;
    font-size: 0.75rem;
    font-weight: 500;
    padding: 0.28rem 0.55rem;
    border-radius: 0.35rem;
    cursor: pointer;
    transition: background 120ms ease, color 120ms ease;
  }

  .control-group button:hover {
    color: #ffffff;
  }

  .control-group button.active {
    background: #4f46e5;
    color: #ffffff;
    font-weight: 600;
  }

  .validation-badge {
    display: inline-flex;
    align-items: center;
    margin-left: 0.25rem;
    padding: 0.05rem 0.4rem;
    border-radius: 999px;
    font-size: 0.65rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .validation-badge.ok { background: #064e3b; color: #6ee7b7; }
  .validation-badge.bad { background: #7f1d1d; color: #fca5a5; }

  .showcase-canvas {
    flex: 1;
    display: flex;
    min-height: 0;
  }

  .ui-pane {
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
  }

  .code-wrap {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    background: #0b1220;
  }

  .showcase-canvas.split .ui-pane { flex: 1 1 60%; }
  .showcase-canvas.split .code-wrap {
    flex: 1 1 40%;
    border-left: 1px solid #1e293b;
  }

  .code-pane {
    display: flex;
    flex-direction: column;
    width: 100%;
    min-height: 0;
    color: #e2e8f0;
  }

  .code-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.5rem 0.85rem;
    border-bottom: 1px solid #1e293b;
    background: #0f172a;
  }

  .code-tabs { display: inline-flex; gap: 0.2rem; align-items: center; }
  .code-tabs button {
    border: none;
    background: transparent;
    color: #94a3b8;
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.25rem 0.6rem;
    border-radius: 0.35rem;
    cursor: pointer;
  }
  .code-tabs button.active { background: #1e293b; color: #ffffff; }
  .code-title { font-size: 0.8rem; font-weight: 700; color: #f8fafc; }

  .code-tools { display: inline-flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 0.45rem; max-width: 100%; }
  .showcase-canvas.split .code-file { display: none; }
  .code-file { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.7rem; color: #94a3b8; font-family: ui-monospace, SFMono-Regular, monospace; }

  .format-toggle {
    display: inline-flex;
    border: 1px solid #334155;
    border-radius: 0.35rem;
    overflow: hidden;
  }
  .format-toggle button,
  .copy-btn {
    border: none;
    background: #1e293b;
    color: #cbd5e1;
    font-size: 0.7rem;
    font-weight: 600;
    padding: 0.22rem 0.5rem;
    cursor: pointer;
  }
  .format-toggle button.active { background: #4f46e5; color: #fff; }
  .copy-btn { border: 1px solid #334155; border-radius: 0.35rem; }

  .error-list {
    margin: 0;
    padding: 0.5rem 1.25rem 0.5rem 2rem;
    background: #2a0f14;
    color: #fecaca;
    font-size: 0.75rem;
    border-bottom: 1px solid #7f1d1d;
  }
  .error-list code { color: #fca5a5; }
  .kw { color: #f87171; }

  .code-editor-host {
    flex: 1;
    min-height: 0;
    position: relative;
  }
  .mode-chip {
    font-size: 0.66rem;
    font-weight: 600;
    color: #cbd5e1;
    padding: 0.1rem 0.4rem;
    border: 1px solid #334155;
    border-radius: 999px;
    white-space: nowrap;
  }
  .parse-error {
    padding: 0.4rem 0.9rem;
    background: #3b2a05;
    color: #fde68a;
    font-size: 0.74rem;
    border-bottom: 1px solid #92400e;
  }
  .monaco-markers { background: #2a0f14; color: #fecaca; border-bottom-color: #7f1d1d; }


  .showcase-footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding: 0.45rem 1.25rem;
    background: #0f172a;
    color: #94a3b8;
    font-size: 0.75rem;
    border-top: 1px solid #1e293b;
  }

  .showcase-footer code {
    color: #e2e8f0;
    font-family: ui-monospace, SFMono-Regular, monospace;
  }
</style>
