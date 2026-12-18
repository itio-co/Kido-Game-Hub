<script lang="ts">
  import {
    createDockLayout,
    createKidoRendererEngine,
    cssVarsStyleAdapter,
    cssVarsToInlineStyle,
    kidoDefaultTheme,
    loadDockLayoutFromStorage,
    nesTheme,
    resolveTokens,
    saveDockLayoutToStorage,
    tailwindStyleAdapter,
    type KidoDataSchema,
    type KidoDensity,
    type KidoDockLayoutState,
    type KidoDockPanel,
    type KidoDocument,
    type KidoSchemaDocument,
    type KidoSchemaNode,
    type KidoStyleAdapter,
    type KidoTheme,
  } from "../index.js";
  import KidoRenderer from "../adapters/svelte/KidoRenderer.svelte";
  import KidoCodeEditor from "../adapters/svelte/KidoCodeEditor.svelte";
  import KidoDockLayout from "../adapters/svelte/KidoDockLayout.svelte";
  import KidoDeviceViewport from "../adapters/svelte/KidoDeviceViewport.svelte";
  import {
    applyInspectorDataToNode,
    buildInspectorDocument,
    createKidoEditorEngine,
    type KidoEditorCodeFormat,
    type KidoEditorCodeTarget,
    type KidoEditorSnapshot,
  } from "./editorEngine.js";

  interface Props {
    uiSchema: string | KidoSchemaDocument;
    data?: string | Record<string, unknown>;
    dataSchema?: string | KidoDataSchema;
    styleAdapter?: KidoStyleAdapter;
    theme?: KidoTheme;
    density?: KidoDensity;
    storageKey?: string;
    onDocumentChange?: (snapshot: KidoEditorSnapshot) => void;
  }

  let {
    uiSchema,
    data,
    dataSchema,
    styleAdapter = tailwindStyleAdapter,
    theme = kidoDefaultTheme,
    density = "compact",
    storageKey = "kido-ui-editor-dock-v1",
    onDocumentChange,
  }: Props = $props();

  const DEFAULT_PANELS: readonly KidoDockPanel[] = [
    { id: "tree", title: "Component Tree", icon: "🌲", zone: "left", order: 0 },
    { id: "preview", title: "Live Preview", icon: "👁", zone: "main", order: 0 },
    { id: "inspector", title: "Inspector (Kido UI)", icon: "🎛", zone: "right", order: 0 },
    { id: "code", title: "Code (Monaco)", icon: "{}", zone: "bottom", order: 0 },
  ];

  function makeDefaultDockLayout(): KidoDockLayoutState {
    return createDockLayout(DEFAULT_PANELS, {
      sizes: { leftPx: 255, rightPx: 335, bottomPx: 240 },
    });
  }

  let dockLayout = $state<KidoDockLayoutState>(
    loadDockLayoutFromStorage(storageKey, makeDefaultDockLayout())
  );

  function handleDockLayoutChange(next: KidoDockLayoutState) {
    dockLayout = next;
    saveDockLayoutToStorage(storageKey, next);
  }

  function handleResetLayout() {
    const fresh = makeDefaultDockLayout();
    dockLayout = fresh;
    saveDockLayoutToStorage(storageKey, fresh);
  }

  // Editor Engine (pure TypeScript)
  const editorEngine = createKidoEditorEngine({ uiSchema, data, dataSchema });
  let editorSnap = $state.raw<KidoEditorSnapshot>(editorEngine.getSnapshot());

  $effect(() => {
    const unsub = editorEngine.subscribe((next) => {
      editorSnap = next;
      onDocumentChange?.(next);
    });
    return unsub;
  });

  // Reload document when parent switches scenario
  let lastDocKey = "";
  $effect(() => {
    const key =
      (typeof uiSchema === "string" ? uiSchema.slice(0, 120) : uiSchema.id) +
      "::" +
      (typeof data === "string" ? data.slice(0, 80) : JSON.stringify(data ?? "").slice(0, 80));
    if (lastDocKey !== "" && lastDocKey !== key) {
      editorEngine.loadDocument({ uiSchema, data, dataSchema });
      codeDraft = null;
      codeError = "";
    }
    lastDocKey = key;
  });

  // Live Preview Renderer Engine
  let previewStyleId = $state<"tailwind" | "css-vars">(
    styleAdapter.id === "css-vars" ? "css-vars" : "tailwind"
  );
  let previewThemeId = $state<"kido-default" | "nes-parchment">(
    theme.id === "nes-parchment" ? "nes-parchment" : "kido-default"
  );
  let previewDensity = $state<KidoDensity>(density);

  $effect(() => {
    previewStyleId = styleAdapter.id === "css-vars" ? "css-vars" : "tailwind";
  });
  $effect(() => {
    previewThemeId = theme.id === "nes-parchment" ? "nes-parchment" : "kido-default";
  });
  $effect(() => {
    previewDensity = density;
  });

  const activeStyleAdapter = $derived(
    previewStyleId === "css-vars" ? cssVarsStyleAdapter : tailwindStyleAdapter
  );
  const activeTheme = $derived(
    previewThemeId === "nes-parchment" ? nesTheme : kidoDefaultTheme
  );

  const workbenchStyle = $derived(
    cssVarsToInlineStyle(resolveTokens(activeTheme, "compact").cssVars)
  );

  const previewEngine = createKidoRendererEngine({
    uiSchema: editorSnap.uiSchema,
    data: editorSnap.data,
    dataSchema: editorSnap.dataSchema,
    styleAdapter: activeStyleAdapter,
    theme: activeTheme,
    density: previewDensity,
  });

  let syncingPreviewData = false;
  $effect(() => {
    const unsub = previewEngine.subscribe((snap) => {
      if (syncingPreviewData) return;
      const previewJson = JSON.stringify(snap.state);
      const editorJson = JSON.stringify(editorEngine.getSnapshot().data);
      if (previewJson !== editorJson) {
        editorEngine.setData(snap.state);
      }
    });
    return unsub;
  });

  $effect(() => {
    syncingPreviewData = true;
    previewEngine.setStyleAdapter(activeStyleAdapter);
    previewEngine.setTheme(activeTheme);
    previewEngine.setDensity(previewDensity);
    previewEngine.setDocument(
      {
        uiSchema: editorSnap.uiSchema,
        data: editorSnap.data,
        dataSchema: editorSnap.dataSchema,
      },
      previewDensity
    );
    syncingPreviewData = false;
  });

  // TRUE DOGFOODING: Property Inspector Renderer Engine (Kido UI rendering Kido UI's own Inspector!)
  let inspectorTargetId = "";
  let syncingInspector = false;
  const initialInspectorDoc = buildInspectorDocument(
    editorSnap.selectedNode,
    editorEngine.getRegistry()
  );
  const inspectorEngine = createKidoRendererEngine({
    uiSchema: initialInspectorDoc.uiSchema,
    data: initialInspectorDoc.data,
    dataSchema: initialInspectorDoc.dataSchema,
    styleAdapter: activeStyleAdapter,
    theme: activeTheme,
    density: "compact",
  });

  $effect(() => {
    const unsub = inspectorEngine.subscribe((snap) => {
      if (syncingInspector) return;
      const current = editorEngine.getSnapshot().selectedNode;
      const patch = applyInspectorDataToNode(current, snap.state);
      editorEngine.updateNodeField(current.id, patch);
    });
    return unsub;
  });

  $effect(() => {
    const node = editorSnap.selectedNode;
    const doc = buildInspectorDocument(node, editorEngine.getRegistry());
    syncingInspector = true;
    inspectorEngine.setStyleAdapter(activeStyleAdapter);
    inspectorEngine.setTheme(activeTheme);
    if (inspectorTargetId !== node.id) {
      inspectorTargetId = node.id;
      inspectorEngine.setDocument(doc, "compact");
    } else {
      // Keep schema synced if component type changed, while preserving live edits
      inspectorEngine.setSchema(doc.uiSchema, false, "compact");
      const curStateJson = JSON.stringify(inspectorEngine.getState());
      const nextStateJson = JSON.stringify(doc.data);
      if (curStateJson !== nextStateJson) {
        inspectorEngine.replaceState(doc.data);
      }
    }
    syncingInspector = false;
  });

  // Component Tree controls
  const registryComponents = editorEngine
    .getRegistry()
    .list()
    .filter((c) => c.type !== "dock-layout");
  let addComponentType = $state<string>("panel");

  function handlePreviewClick(e: MouseEvent) {
    const target = e.target as HTMLElement | null;
    const el = target?.closest("[data-kido-id]") as HTMLElement | null;
    if (!el) return;
    const id = el.getAttribute("data-kido-id");
    if (id && id !== editorSnap.selectedNodeId) {
      editorEngine.selectNode(id);
    }
  }

  // Highlight selected node in Live Preview via data attribute
  let previewHost: HTMLDivElement | undefined = $state();
  // kido-ui-device-preview: preview the Live Preview inside the shared Device viewport.
  let devicePreview = $state(false);
  $effect(() => {
    void editorSnap.version;
    const selectedId = editorSnap.selectedNodeId;
    if (!previewHost) return;
    for (const prev of previewHost.querySelectorAll(".kido-preview-selected")) {
      prev.classList.remove("kido-preview-selected");
    }
    if (selectedId) {
      const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(selectedId) : selectedId;
      const match = previewHost.querySelector(`[data-kido-id="${escaped}"]`);
      if (match) match.classList.add("kido-preview-selected");
    }
  });

  // Monaco Code Panel (two-way editable across all 3 tabs!)
  let codeTarget = $state<KidoEditorCodeTarget>("uiSchema");
  let codeFormat = $state<KidoEditorCodeFormat>("yaml");
  let codeDraft = $state<string | null>(null);
  let codeError = $state<string>("");
  let copied = $state<boolean>(false);

  const serializedCode = $derived.by(() => {
    void editorSnap.version;
    return editorEngine.serialize(codeTarget, codeFormat);
  });

  const activeCodeValue = $derived(codeDraft ?? serializedCode);

  function handleCodeChange(nextText: string) {
    codeDraft = nextText;
    const res = editorEngine.updateFromYaml(codeTarget, nextText, codeFormat);
    if (res.ok) {
      codeError = "";
      codeDraft = null;
    } else {
      codeError = res.error ?? "Invalid syntax";
    }
  }

  function switchCodeTarget(next: KidoEditorCodeTarget) {
    codeTarget = next;
    codeDraft = null;
    codeError = "";
  }

  function switchCodeFormat(next: KidoEditorCodeFormat) {
    codeFormat = next;
    codeDraft = null;
    codeError = "";
  }

  async function copyActiveCode() {
    try {
      await navigator.clipboard.writeText(activeCodeValue);
      copied = true;
      setTimeout(() => (copied = false), 1200);
    } catch {
      copied = false;
    }
  }
</script>

{#snippet treeNodeItem(node: KidoSchemaNode, depth: number)}
  <div class="tree-row" class:selected={editorSnap.selectedNodeId === node.id} style={`padding-left: ${8 + depth * 14}px;`}>
    <button
      type="button"
      class="tree-node-btn"
      data-tree-node={node.id}
      onclick={() => editorEngine.selectNode(node.id)}
    >
      <span class="tree-type-tag">{node["ui:component"]}</span>
      <span class="tree-id">{node.id}</span>
      {#if node.bind}
        <span class="tree-bind">→ {node.bind}</span>
      {/if}
    </button>
    {#if depth > 0 && editorSnap.selectedNodeId === node.id}
      <span class="tree-row-actions">
        <button type="button" title="Move up" onclick={() => editorEngine.moveNode(node.id, "up")}>↑</button>
        <button type="button" title="Move down" onclick={() => editorEngine.moveNode(node.id, "down")}>↓</button>
        <button type="button" title="Duplicate" onclick={() => editorEngine.duplicateNode(node.id)}>⧉</button>
        <button type="button" class="danger" title="Delete" onclick={() => editorEngine.deleteNode(node.id)}>✕</button>
      </span>
    {/if}
  </div>
  {#if node.children}
    {#each node.children as child (child.id)}
      {@render treeNodeItem(child, depth + 1)}
    {/each}
  {/if}
{/snippet}

{#snippet editorPanel(panel: KidoDockPanel)}
  {#if panel.id === "tree"}
    <div class="panel-pane tree-pane" data-editor-panel="tree">
      <div class="tree-toolbar">
        <select bind:value={addComponentType} class="tree-select" aria-label="Component type to add">
          {#each registryComponents as comp (comp.type)}
            <option value={comp.type}>{comp.displayName} ({comp.type})</option>
          {/each}
        </select>
        <button
          type="button"
          class="tree-add-btn"
          data-testid="tree-add-component"
          onclick={() => editorEngine.addChildNode(editorSnap.selectedNodeId, addComponentType)}
        >
          + Add
        </button>
      </div>
      <div class="tree-list" role="tree" aria-label="Component hierarchy">
        {@render treeNodeItem(editorSnap.uiSchema.root, 0)}
      </div>
    </div>
  {:else if panel.id === "preview"}
    <div class="panel-pane preview-pane" data-editor-panel="preview">
      <div class="preview-toolbar">
        <div class="preview-toolbar-group">
          <span class="preview-pill">Selected: <strong>{editorSnap.selectedNodeId}</strong></span>
          <span
            class="preview-valid-pill"
            class:ok={editorSnap.validationErrors.length === 0}
            class:bad={editorSnap.validationErrors.length > 0}
          >
            {editorSnap.validationErrors.length === 0
              ? "✓ Data valid"
              : `✕ ${editorSnap.validationErrors.length} error${editorSnap.validationErrors.length > 1 ? "s" : ""}`}
          </span>
        </div>
        <div class="preview-toolbar-group">
          <button
            type="button"
            class="mini-btn"
            class:mini-btn-on={devicePreview}
            aria-pressed={devicePreview}
            data-testid="editor-device-preview-toggle"
            onclick={() => (devicePreview = !devicePreview)}
          >
            📱 Device
          </button>
          <button
            type="button"
            class="mini-btn"
            disabled={!editorSnap.canUndo}
            onclick={() => editorEngine.undo()}
          >
            ↶ Undo
          </button>
          <button
            type="button"
            class="mini-btn"
            disabled={!editorSnap.canRedo}
            onclick={() => editorEngine.redo()}
          >
            ↷ Redo
          </button>
          <button type="button" class="mini-btn" data-testid="reset-dock-layout" onclick={handleResetLayout}>
            Reset Dock
          </button>
        </div>
      </div>
      <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
      <div class="preview-canvas" class:preview-canvas-device={devicePreview} bind:this={previewHost} onclick={handlePreviewClick}>
        {#if devicePreview}
          <KidoDeviceViewport engine={previewEngine} />
        {:else}
          <KidoRenderer engine={previewEngine} />
        {/if}
      </div>
    </div>
  {:else if panel.id === "inspector"}
    <div class="panel-pane inspector-pane" data-editor-panel="inspector">
      <div class="inspector-banner">
        <span class="dogfood-badge">Rendered by Kido UI</span>
        <span class="inspector-node-chip">{editorSnap.selectedNode["ui:component"]} · {editorSnap.selectedNodeId}</span>
      </div>
      <div class="inspector-body">
        <KidoRenderer engine={inspectorEngine} />
      </div>
    </div>
  {:else if panel.id === "code"}
    <div class="panel-pane code-pane" data-editor-panel="code">
      <div class="code-toolbar">
        <div class="code-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="code-tab-btn"
            class:active={codeTarget === "uiSchema"}
            data-code-tab="uiSchema"
            onclick={() => switchCodeTarget("uiSchema")}
          >
            UI Schema
          </button>
          <button
            type="button"
            role="tab"
            class="code-tab-btn"
            class:active={codeTarget === "data"}
            data-code-tab="data"
            onclick={() => switchCodeTarget("data")}
          >
            Data
          </button>
          <button
            type="button"
            role="tab"
            class="code-tab-btn"
            class:active={codeTarget === "dataSchema"}
            data-code-tab="dataSchema"
            onclick={() => switchCodeTarget("dataSchema")}
          >
            Data Schema
          </button>
        </div>
        <div class="code-actions">
          <span class="editable-pill">Two-way live edit</span>
          <div class="format-switch">
            <button
              type="button"
              class:active={codeFormat === "yaml"}
              onclick={() => switchCodeFormat("yaml")}
            >
              YAML
            </button>
            <button
              type="button"
              class:active={codeFormat === "json"}
              onclick={() => switchCodeFormat("json")}
            >
              JSON
            </button>
          </div>
          <button type="button" class="mini-btn" onclick={copyActiveCode}>
            {copied ? "✓ Copied" : "Copy"}
          </button>
        </div>
      </div>
      {#if codeError}
        <div class="code-error-banner" role="alert">{codeError}</div>
      {/if}
      <div class="code-editor-host">
        <KidoCodeEditor
          value={activeCodeValue}
          language={codeFormat}
          readOnly={false}
          theme={previewThemeId === "nes-parchment" ? "nes-parchment" : "kido-dark"}
          jsonSchema={codeTarget === "data" && codeFormat === "json" ? (editorSnap.dataSchema as Record<string, unknown> | undefined) : undefined}
          height="100%"
          fontSize={12}
          ariaLabel={`Kido UI Editor ${codeTarget} (${codeFormat})`}
          onChange={handleCodeChange}
        />
      </div>
    </div>
  {/if}
{/snippet}

<div class="kido-ui-editor-shell" style={workbenchStyle} data-kido-editor-theme={previewThemeId}>
  <KidoDockLayout
    layout={dockLayout}
    onLayoutChange={handleDockLayoutChange}
    onResetLayout={handleResetLayout}
    renderPanel={editorPanel}
  />
</div>

<style>
  .kido-ui-editor-shell {
    width: 100%;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .panel-pane {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--kido-bg-surface, #ffffff);
    color: var(--kido-text-primary, #0f172a);
  }

  /* Tree Panel */
  .tree-toolbar {
    display: flex;
    gap: 6px;
    padding: 8px;
    border-bottom: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface-subtle, #f8fafc);
  }

  .tree-select {
    flex: 1;
    min-width: 0;
    padding: 4px 6px;
    font-size: 12px;
    border-radius: var(--kido-radius-sm, 5px);
    border: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface, #ffffff);
    color: var(--kido-text-primary, #0f172a);
  }

  .tree-add-btn {
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 600;
    border-radius: var(--kido-radius-sm, 5px);
    border: none;
    background: var(--kido-bg-accent, #2563eb);
    color: var(--kido-text-on-accent, #ffffff);
    cursor: pointer;
    white-space: nowrap;
  }

  .tree-list {
    flex: 1;
    overflow: auto;
    padding: 6px 0;
  }

  .tree-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding-right: 6px;
    min-height: 26px;
  }

  .tree-row.selected {
    background: color-mix(in srgb, var(--kido-bg-accent, #2563eb) 14%, transparent);
  }

  .tree-node-btn {
    display: flex;
    align-items: center;
    gap: 5px;
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    font-size: 12px;
    padding: 3px 4px;
    cursor: pointer;
    overflow: hidden;
  }

  .tree-type-tag {
    font-family: var(--kido-font-mono, monospace);
    font-size: 10px;
    font-weight: 700;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--kido-bg-surface-subtle, #e2e8f0);
    color: var(--kido-text-secondary, #334155);
    flex-shrink: 0;
  }

  .tree-id {
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tree-bind {
    font-family: var(--kido-font-mono, monospace);
    font-size: 10px;
    color: var(--kido-text-muted, #64748b);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tree-row-actions {
    display: inline-flex;
    gap: 2px;
    flex-shrink: 0;
  }

  .tree-row-actions button {
    border: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface, #ffffff);
    color: var(--kido-text-primary, #0f172a);
    font-size: 10px;
    padding: 1px 4px;
    border-radius: 3px;
    cursor: pointer;
  }

  .tree-row-actions button.danger {
    color: var(--kido-text-danger, #dc2626);
  }

  /* Preview Panel */
  .preview-pane {
    background: var(--kido-bg-canvas, #f8fafc);
  }

  .preview-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 6px 10px;
    border-bottom: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface, #ffffff);
    font-size: 12px;
  }

  .preview-toolbar-group {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .preview-pill {
    font-size: 11px;
    color: var(--kido-text-secondary, #475569);
  }

  .preview-valid-pill {
    font-size: 11px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 999px;
  }

  .preview-valid-pill.ok {
    background: var(--kido-bg-success, #dcfce7);
    color: var(--kido-text-success, #166534);
  }

  .preview-valid-pill.bad {
    background: var(--kido-bg-danger, #fee2e2);
    color: var(--kido-text-danger, #991b1b);
  }

  .mini-btn {
    padding: 3px 8px;
    font-size: 11px;
    font-weight: 600;
    border-radius: var(--kido-radius-sm, 5px);
    border: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface, #ffffff);
    color: var(--kido-text-primary, #0f172a);
    cursor: pointer;
  }

  .mini-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .preview-canvas {
    flex: 1;
    overflow: auto;
    padding: 12px;
  }

  .preview-canvas-device {
    padding: 0;
    overflow: hidden;
    display: flex;
  }

  .mini-btn-on {
    background: var(--kido-bg-accent, #2563eb);
    border-color: var(--kido-bg-accent, #2563eb);
    color: #ffffff;
  }

  .preview-canvas :global(.kido-preview-selected) {
    outline: 2px solid var(--kido-bg-accent, #2563eb) !important;
    outline-offset: 2px;
    border-radius: 4px;
  }

  /* Inspector Panel */
  .inspector-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 7px 10px;
    border-bottom: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface-subtle, #f1f5f9);
  }

  .dogfood-badge {
    font-size: 10px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--kido-bg-accent, #2563eb);
    color: var(--kido-text-on-accent, #ffffff);
    white-space: nowrap;
  }

  .inspector-node-chip {
    font-family: var(--kido-font-mono, monospace);
    font-size: 11px;
    color: var(--kido-text-secondary, #475569);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .inspector-body {
    flex: 1;
    overflow: auto;
    padding: 10px;
  }

  /* Code Panel */
  .code-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 8px;
    padding: 5px 8px;
    border-bottom: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface-subtle, #f1f5f9);
    flex-shrink: 0;
  }

  .code-tabs {
    display: flex;
    gap: 4px;
  }

  .code-tab-btn {
    border: 1px solid transparent;
    background: transparent;
    color: var(--kido-text-secondary, #475569);
    font-size: 12px;
    font-weight: 600;
    padding: 3px 9px;
    border-radius: var(--kido-radius-sm, 5px);
    cursor: pointer;
  }

  .code-tab-btn.active {
    background: var(--kido-bg-surface, #ffffff);
    color: var(--kido-text-primary, #0f172a);
    border-color: var(--kido-border-default, #cbd5e1);
  }

  .code-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .editable-pill {
    font-size: 10px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--kido-bg-info, #dbeafe);
    color: var(--kido-text-info, #1d4ed8);
  }

  .format-switch {
    display: inline-flex;
    border: 1px solid var(--kido-border-default, #cbd5e1);
    border-radius: var(--kido-radius-sm, 5px);
    overflow: hidden;
  }

  .format-switch button {
    border: none;
    background: var(--kido-bg-surface, #ffffff);
    color: var(--kido-text-secondary, #475569);
    font-size: 11px;
    font-weight: 600;
    padding: 3px 7px;
    cursor: pointer;
  }

  .format-switch button.active {
    background: var(--kido-bg-accent, #2563eb);
    color: var(--kido-text-on-accent, #ffffff);
  }

  .code-error-banner {
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
    background: var(--kido-bg-danger, #fee2e2);
    color: var(--kido-text-danger, #991b1b);
    border-bottom: 1px solid var(--kido-border-default, #cbd5e1);
  }

  .code-editor-host {
    flex: 1;
    min-height: 0;
  }
</style>
