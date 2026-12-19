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
  import { KidoRenderer, KidoCodeEditor, KidoDeviceViewport, KidoUiEditor } from "@itio/kido-ui/svelte";
  import { parseDocument, stringify as stringifyYaml } from "yaml";
  import {
    DEMO_SCENARIOS,
    SCENARIO_CATEGORIES,
    getScenarioById,
    resolveInitialScenarioId,
  } from "./scenarios.js";

  type AppMode = "showcase" | "editor";
  type StyleId = "tailwind" | "css-vars";
  type ThemeId = "kido-default" | "nes-parchment";
  type ViewId = "ui" | "ui-schema" | "data" | "schema" | "split";
  type CodeTab = "ui-schema" | "data" | "schema";
  type CodeFormat = "yaml" | "json";

  const VIEWS: ViewId[] = ["ui", "ui-schema", "data", "schema", "split"];

  function readInitialParams() {
    const params = new URLSearchParams(window.location.search);
    const mode: AppMode = params.get("mode") === "editor" ? "editor" : "showcase";
    const scenarioId = resolveInitialScenarioId(params);
    const sc = getScenarioById(scenarioId);

    const styleParam = params.get("style");
    const themeParam = params.get("theme");
    const densityParam = params.get("density");
    const viewParam = params.get("view") as ViewId | null;
    const tabParam = params.get("tab") as CodeTab | null;

    return {
      mode,
      scenarioId,
      style: (styleParam === "tailwind" || styleParam === "css-vars" ? styleParam : sc.defaultStyle) as StyleId,
      theme: (themeParam === "kido-default" || themeParam === "nes-parchment" ? themeParam : sc.defaultTheme) as ThemeId,
      density: (densityParam === "compact" || densityParam === "comfortable" ? densityParam : sc.defaultDensity) as KidoDensity,
      view: viewParam && VIEWS.includes(viewParam) ? viewParam : "ui",
      codeTab: (tabParam === "ui-schema" || tabParam === "schema" ? tabParam : "data") as CodeTab,
    };
  }

  const initial = readInitialParams();

  let mode = $state<AppMode>(initial.mode);
  let scenarioId = $state<string>(initial.scenarioId);
  let styleId = $state<StyleId>(initial.style);
  let themeId = $state<ThemeId>(initial.theme);
  let density = $state<KidoDensity>(initial.density);
  let view = $state<ViewId>(initial.view);
  let splitTab = $state<CodeTab>(initial.codeTab);
  let format = $state<CodeFormat>("yaml");
  let copied = $state<string>("");
  let dataDraft = $state<string | null>(null);
  let dataParseError = $state<string>("");
  let monacoMarkers = $state<number>(0);
  let lastAction = $state<string>("Ready");
  // kido-ui-device-preview: Device viewport preview of the rendered UI at a target device size.
  let devicePreview = $state<boolean>(new URLSearchParams(window.location.search).get("device") === "1");
  // kido-ui-mobile-toolbar: on phones the secondary controls live in a drawer, collapsed by default.
  let mobileControlsOpen = $state<boolean>(false);

  const activeScenario = $derived(getScenarioById(scenarioId));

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
        eng.setValue("statusMessage", `Loaded ${String(row.name ?? "")} (${String(row.role ?? "")})`);
      }
    } else if (event.type === "saveProfile") {
      const name = String(eng.getValue("profile.name") ?? "");
      eng.setValue("statusMessage", `Saved profile for ${name} at ${new Date().toLocaleTimeString()}`);
    } else if (event.type === "resetProfile") {
      eng.setData(activeScenario.data);
      eng.setValue("statusMessage", "Reset Data to initial file.");
    } else if (event.type === "openAuditDrawer") {
      eng.setValue("ui.auditDrawerOpen", true);
    } else if (event.type === "saveAuditNote") {
      eng.setValue("statusMessage", "Saved vendor compliance audit note.");
    } else if (event.type === "openApproveModal") {
      eng.setValue("ui.approveModalOpen", true);
    } else if (event.type === "confirmVendorApproval") {
      eng.setValue("statusMessage", "Vendor tier upgrade approved and recorded.");
    } else if (event.type === "openSubmitModal") {
      eng.setValue("ui.submitModalOpen", true);
    } else if (event.type === "confirmInvoiceSubmit") {
      eng.setValue("statusMessage", "Invoice posted to Accounts Payable ledger.");
    }
  }

  const initialScenario = getScenarioById(initial.scenarioId);
  const engine = createKidoRendererEngine({
    uiSchema: initialScenario.ui,
    data: initialScenario.data,
    dataSchema: initialScenario.schema,
    styleAdapter: getStyleAdapter(initial.style),
    theme: getTheme(initial.theme),
    density: initial.density,
    onAction: handleEngineAction,
  });

  let snapshot = $state<KidoEngineSnapshot>(engine.getSnapshot());

  $effect(() => {
    const unsub = engine.subscribe((next) => {
      snapshot = next;
    });
    return unsub;
  });

  const errors = $derived(snapshot.errors);
  const valid = $derived(errors.length === 0);
  const monacoTheme = $derived<"kido-dark" | "nes-parchment">(
    themeId === "nes-parchment" ? "nes-parchment" : "kido-dark"
  );
  const dataSchemaObject = $derived(parseKidoDataSchema(activeScenario.schema));

  function switchScenario(nextId: string) {
    const sc = getScenarioById(nextId);
    scenarioId = sc.id;
    styleId = sc.defaultStyle;
    themeId = sc.defaultTheme;
    density = sc.defaultDensity;
    dataDraft = null;
    dataParseError = "";
    engine.setStyleAdapter(getStyleAdapter(styleId));
    engine.setTheme(getTheme(themeId));
    engine.setDocument({ uiSchema: sc.ui, data: sc.data, dataSchema: sc.schema }, density);
    lastAction = `Scenario → ${sc.id}`;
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

  function codeFor(tab: CodeTab): string {
    if (tab === "data" && dataDraft !== null) return dataDraft;
    if (tab === "ui-schema") {
      return format === "json"
        ? JSON.stringify(parseKidoData(activeScenario.ui), null, 2) + "\n"
        : activeScenario.ui;
    }
    if (tab === "data") {
      return format === "json"
        ? JSON.stringify(snapshot.state, null, 2) + "\n"
        : stringifyYaml(snapshot.state, { indent: 2 });
    }
    return format === "json"
      ? JSON.stringify(parseKidoData(activeScenario.schema), null, 2) + "\n"
      : activeScenario.schema;
  }

  function fileNameFor(tab: CodeTab): string {
    const ext = format === "json" ? "json" : "yaml";
    if (tab === "ui-schema") return `${activeScenario.id}.ui.${ext}`;
    if (tab === "data") return `${activeScenario.id}.data.${ext} (live)`;
    return `${activeScenario.id}.schema.${ext}`;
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

<div class="showcase-shell" class:mobile-controls-open={mobileControlsOpen} data-mode={mode}>
  <header class="showcase-toolbar">
    <div class="toolbar-brand">
      <span class="brand-dot"></span>
      <strong>Kido UI</strong>
      <span class="brand-sub">{mode === "editor" ? "Self-Hosted UI Editor" : "Renderer Engine"}</span>
    </div>

    <div class="toolbar-controls">
      <div class="control-group group-mode" role="group" aria-label="App Mode">
        <span class="group-label">Mode</span>
        <button type="button" data-mode-btn="showcase" class:active={mode === "showcase"} onclick={() => (mode = "showcase")}>Showcase</button>
        <button type="button" data-mode-btn="editor" class:active={mode === "editor"} onclick={() => (mode = "editor")}><span class="label-desktop">UI Editor</span><span class="label-mobile">Editor</span></button>
      </div>

      <div class="control-group group-scenario" role="group" aria-label="Scenario">
        <span class="group-label">Scenario ({DEMO_SCENARIOS.length})</span>
        <select
          class="scenario-select"
          aria-label="Select UI Scenario"
          data-testid="scenario-select"
          value={scenarioId}
          onchange={(e) => switchScenario((e.currentTarget as HTMLSelectElement).value)}
        >
          {#each SCENARIO_CATEGORIES as cat (cat)}
            <optgroup label={cat}>
              {#each DEMO_SCENARIOS.filter((s) => s.category === cat) as sc (sc.id)}
                <option value={sc.id}>{sc.label}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
      </div>

      <div class="control-group" role="group" aria-label="Style Adapter">
        <span class="group-label">Style</span>
        <button type="button" class:active={styleId === "tailwind"} onclick={() => switchStyle("tailwind")}>Tailwind</button>
        <button type="button" class:active={styleId === "css-vars"} onclick={() => switchStyle("css-vars")}>CSS Vars</button>
      </div>

      <div class="control-group" role="group" aria-label="Theme">
        <span class="group-label">Theme</span>
        <button type="button" class:active={themeId === "kido-default"} onclick={() => switchTheme("kido-default")}>Kido</button>
        <button type="button" class:active={themeId === "nes-parchment"} onclick={() => switchTheme("nes-parchment")}>NES</button>
      </div>

      <div class="control-group" role="group" aria-label="Density">
        <span class="group-label">Density</span>
        <button type="button" class:active={density === "compact"} onclick={() => switchDensity("compact")}>Compact</button>
        <button type="button" class:active={density === "comfortable"} onclick={() => switchDensity("comfortable")}>Comfortable</button>
      </div>

      {#if mode === "showcase"}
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
      {/if}

      <div class="control-group group-device" role="group" aria-label="Device preview">
        <span class="group-label">Preview</span>
        <button
          type="button"
          class:active={devicePreview}
          aria-pressed={devicePreview}
          data-testid="device-preview-toggle-mobile"
          onclick={() => (devicePreview = !devicePreview)}
        >
          📱 Device preview
        </button>
      </div>
    </div>

    <button
      type="button"
      class="mobile-controls-toggle"
      aria-expanded={mobileControlsOpen}
      aria-controls="kido-mobile-controls"
      data-testid="mobile-controls-toggle"
      onclick={() => (mobileControlsOpen = !mobileControlsOpen)}
    >
      <span aria-hidden="true">⚙</span>
      <span>Controls</span>
      <span class="mobile-valid-dot" class:ok={valid} class:bad={!valid} aria-hidden="true"></span>
      <span class="mobile-chevron" aria-hidden="true">{mobileControlsOpen ? "▴" : "▾"}</span>
    </button>
  </header>

  {#if mode === "editor"}
    <main class="editor-main">
      <KidoUiEditor
        uiSchema={activeScenario.ui}
        data={activeScenario.data}
        dataSchema={activeScenario.schema}
        styleAdapter={getStyleAdapter(styleId)}
        theme={getTheme(themeId)}
        {density}
      />
    </main>
  {:else}
    <main class="showcase-canvas" class:split={view === "split"}>
      {#if showUi}
        <div class="ui-pane">
          <div class="ui-pane-tools">
            <button
              type="button"
              class="device-toggle"
              class:active={devicePreview}
              aria-pressed={devicePreview}
              data-testid="device-preview-toggle"
              onclick={() => (devicePreview = !devicePreview)}
            >
              📱 Device preview
            </button>
          </div>
          {#if devicePreview}
            <div class="ui-pane-device">
              <KidoDeviceViewport {engine} />
            </div>
          {:else}
            <KidoRenderer {engine} />
          {/if}
        </div>
      {/if}
      {#if activeCodeTab}
        <div class="code-wrap">
          {@render codePane(activeCodeTab)}
        </div>
      {/if}
    </main>
  {/if}

  <footer class="showcase-footer">
    <span>Engine: <code>KidoRendererEngine</code> · Mode: <code>{mode}</code> · Scenario: <code>{activeScenario.id}</code></span>
    <span>Adapter: <code>{styleId}</code> · Theme: <code>{themeId}</code> · Density: <code>{density}</code></span>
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

  .ui-pane-tools {
    flex: none;
    display: flex;
    justify-content: flex-end;
    padding: 4px 8px;
    background: #0f172a;
    border-bottom: 1px solid #1e293b;
  }
  .device-toggle {
    border: 1px solid #334155;
    background: #1e293b;
    color: #cbd5e1;
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0.22rem 0.55rem;
    border-radius: 0.35rem;
    cursor: pointer;
  }
  .device-toggle.active { background: #4f46e5; color: #ffffff; border-color: #4f46e5; }
  .ui-pane-device {
    flex: 1;
    min-height: 0;
    display: flex;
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

  .scenario-select {
    background: #0f172a;
    color: #f8fafc;
    border: 1px solid #475569;
    border-radius: 0.375rem;
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.25rem 0.5rem;
    max-width: 260px;
    cursor: pointer;
  }

  .label-mobile,
  .mobile-controls-toggle,
  .group-device {
    display: none;
  }

  @media (max-width: 768px) {
    .showcase-toolbar {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 0.35rem 0.5rem;
      padding: 0.35rem 0.6rem;
    }
    .toolbar-brand {
      gap: 0.35rem;
      font-size: 0.8rem;
      white-space: nowrap;
    }
    .brand-sub { display: none; }
    .toolbar-controls { display: contents; }
    .toolbar-brand { order: 0; }
    .group-mode { order: 1; }
    .mobile-controls-toggle { order: 2; }
    .group-scenario { order: 3; }
    .toolbar-controls > .control-group:not(.group-mode):not(.group-scenario) { order: 4; }

    .group-mode {
      justify-self: center;
      padding: 0.12rem;
    }
    .group-mode .group-label { display: none; }
    .label-desktop { display: none; }
    .label-mobile { display: inline; }
    .control-group button { padding: 0.22rem 0.5rem; }

    .mobile-controls-toggle {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      height: 1.9rem;
      padding: 0 0.55rem;
      border: 1px solid #334155;
      border-radius: 0.5rem;
      background: #1e293b;
      color: #e2e8f0;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .mobile-controls-open .mobile-controls-toggle {
      border-color: #4f46e5;
      background: #312e81;
      color: #fff;
    }
    .mobile-valid-dot {
      width: 0.45rem;
      height: 0.45rem;
      border-radius: 999px;
    }
    .mobile-valid-dot.ok { background: #34d399; }
    .mobile-valid-dot.bad { background: #f87171; }
    .mobile-chevron { font-size: 0.65rem; color: #94a3b8; }

    .group-scenario {
      grid-column: 1 / -1;
      display: flex;
      padding: 0;
      background: transparent;
      border: none;
    }
    .group-scenario .group-label { display: none; }
    .group-scenario .scenario-select {
      width: 100%;
      max-width: none;
      min-width: 0;
      padding: 0.3rem 0.5rem;
    }
    .showcase-shell[data-mode="editor"] .group-scenario { display: none; }

    /* Secondary controls: hidden until the Controls drawer is opened. */
    .toolbar-controls > .control-group:not(.group-mode):not(.group-scenario) {
      display: none;
    }
    .mobile-controls-open .toolbar-controls > .control-group:not(.group-mode):not(.group-scenario) {
      display: inline-flex;
      flex-wrap: wrap;
      grid-column: 1 / -1;
      justify-self: stretch;
    }
    .mobile-controls-open .group-device { display: inline-flex; }
    .showcase-shell[data-mode="editor"] .group-device { display: none !important; }

    .ui-pane-tools { display: none; }

    .showcase-footer {
      flex-wrap: nowrap;
      gap: 0.6rem;
      padding: 0.3rem 0.6rem;
      font-size: 0.68rem;
      white-space: nowrap;
      overflow: hidden;
    }
    .showcase-footer span {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .showcase-footer span:nth-child(2) { display: none; }
  }

  .editor-main {
    flex: 1;
    min-height: 0;
    overflow: hidden;
    display: flex;
  }
</style>

