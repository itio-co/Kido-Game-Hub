<script lang="ts">
  import {
    createDockLayout,
    createKidoRendererEngine,
    cssVarsStyleAdapter,
    cssVarsToInlineStyle,
    findNodeById,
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
    type KidoSchemaDocument,
    type KidoSchemaNode,
    type KidoStyleAdapter,
    type KidoTheme,
  } from "../index.js";
  import KidoRenderer from "../adapters/svelte/KidoRenderer.svelte";
  import KidoCodeEditor from "../adapters/svelte/KidoCodeEditor.svelte";
  import KidoDockLayout from "../adapters/svelte/KidoDockLayout.svelte";
  import KidoDeviceViewport from "../adapters/svelte/KidoDeviceViewport.svelte";
  import KidoComponentPalette from "./KidoComponentPalette.svelte";
  import {
    applyInspectorDataToNode,
    buildInspectorDocument,
    buildYamlBundle,
    canDropNode,
    canInsertComponent,
    clearEditorDraftFromStorage,
    createKidoEditorEngine,
    getPaletteGroups,
    KIDO_DRAG_MIME,
    loadEditorDraftFromStorage,
    parseDragPayload,
    saveEditorDraftToStorage,
    serializeDragPayload,
    type KidoDragPayload,
    type KidoDropPosition,
    type KidoEditorCodeFormat,
    type KidoEditorCodeTarget,
    type KidoEditorSnapshot,
    type KidoYamlBundle,
  } from "./editorEngine.js";

  interface Props {
    uiSchema: string | KidoSchemaDocument;
    data?: string | Record<string, unknown>;
    dataSchema?: string | KidoDataSchema;
    styleAdapter?: KidoStyleAdapter;
    theme?: KidoTheme;
    density?: KidoDensity;
    storageKey?: string;
    draftStorageKey?: string;
    onDocumentChange?: (snapshot: KidoEditorSnapshot) => void;
    onSave?: (bundle: KidoYamlBundle) => void | Promise<void>;
  }

  let {
    uiSchema,
    data,
    dataSchema,
    styleAdapter = tailwindStyleAdapter,
    theme = kidoDefaultTheme,
    density = "compact",
    storageKey = "kido-ui-editor-dock-v2",
    draftStorageKey,
    onDocumentChange,
    onSave,
  }: Props = $props();

  const DEFAULT_PANELS: readonly KidoDockPanel[] = [
    { id: "tree", title: "Tree", icon: "🌲", zone: "left", order: 0 },
    { id: "palette", title: "Palette", icon: "🧩", zone: "left", order: 1 },
    { id: "preview", title: "Live Preview", icon: "👁", zone: "main", order: 0 },
    { id: "inspector", title: "Inspector (Kido UI)", icon: "🎛", zone: "right", order: 0 },
    { id: "code", title: "Code (Monaco)", icon: "{}", zone: "bottom", order: 0 },
  ];

  function makeDefaultDockLayout(): KidoDockLayoutState {
    return createDockLayout(DEFAULT_PANELS, {
      sizes: { leftPx: 265, rightPx: 335, bottomPx: 240 },
    });
  }

  function loadReconciledDockLayout(key: string): KidoDockLayoutState {
    const fallback = makeDefaultDockLayout();
    const loaded = loadDockLayoutFromStorage(key, fallback);
    const existingIds = new Set(loaded.panels.map((p) => p.id));
    const missing = DEFAULT_PANELS.filter((p) => !existingIds.has(p.id));
    if (missing.length === 0) return loaded;
    return {
      ...loaded,
      panels: [...loaded.panels, ...missing.map((p) => ({ ...p }))],
    };
  }

  let dockLayout = $state<KidoDockLayoutState>(loadReconciledDockLayout(storageKey));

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

  // Draft persistence state
  const effectiveDraftKey = $derived(
    draftStorageKey ?? `${storageKey}:draft:${editorSnap.uiSchema.id || "default"}`
  );
  let draftStatus = $state<"idle" | "saved" | "restored">("idle");
  let draftSavedAt = $state<string>("");
  let suppressDraftSave = false;

  function tryRestoreDraft(key: string) {
    const saved = loadEditorDraftFromStorage(key);
    if (!saved) {
      draftStatus = "idle";
      draftSavedAt = "";
      return;
    }
    try {
      suppressDraftSave = true;
      editorEngine.loadDocument({
        uiSchema: saved.uiYaml,
        data: saved.dataYaml,
        dataSchema: saved.schemaYaml,
      });
      if (saved.selectedNodeId) {
        editorEngine.selectNode(saved.selectedNodeId);
      }
      draftStatus = "restored";
      draftSavedAt = saved.savedAt;
    } catch {
      clearEditorDraftFromStorage(key);
      draftStatus = "idle";
      draftSavedAt = "";
    } finally {
      suppressDraftSave = false;
    }
  }

  // Attempt draft restore for initial document once on mount
  let initialDraftChecked = false;
  $effect(() => {
    if (initialDraftChecked) return;
    initialDraftChecked = true;
    tryRestoreDraft(effectiveDraftKey);
  });

  $effect(() => {
    const unsub = editorEngine.subscribe((next) => {
      editorSnap = next;
      onDocumentChange?.(next);
      if (!suppressDraftSave && next.historyIndex > 0) {
        const key = draftStorageKey ?? `${storageKey}:draft:${next.uiSchema.id || "default"}`;
        const saved = saveEditorDraftToStorage(key, next);
        if (saved) {
          draftStatus = "saved";
          draftSavedAt = saved.savedAt;
        }
      }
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
      suppressDraftSave = true;
      editorEngine.loadDocument({ uiSchema, data, dataSchema });
      suppressDraftSave = false;
      codeDraft = null;
      codeError = "";
      const nextDraftKey =
        draftStorageKey ?? `${storageKey}:draft:${editorEngine.getSnapshot().uiSchema.id || "default"}`;
      tryRestoreDraft(nextDraftKey);
    }
    lastDocKey = key;
  });

  function handleResetDraft() {
    clearEditorDraftFromStorage(effectiveDraftKey);
    suppressDraftSave = true;
    editorEngine.loadDocument({ uiSchema, data, dataSchema });
    suppressDraftSave = false;
    codeDraft = null;
    codeError = "";
    draftStatus = "idle";
    draftSavedAt = "";
  }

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
      inspectorEngine.setSchema(doc.uiSchema, false, "compact");
      const curStateJson = JSON.stringify(inspectorEngine.getState());
      const nextStateJson = JSON.stringify(doc.data);
      if (curStateJson !== nextStateJson) {
        inspectorEngine.replaceState(doc.data);
      }
    }
    syncingInspector = false;
  });

  // Component Tree & Palette data
  const registryComponents = editorEngine
    .getRegistry()
    .list()
    .filter((c) => c.type !== "dock-layout");
  const paletteGroups = getPaletteGroups(editorEngine.getRegistry(), ["dock-layout"]);
  let addComponentType = $state<string>("panel");
  const isRootSelected = $derived(editorSnap.selectedNodeId === editorSnap.uiSchema.root.id);

  // Drag-and-Drop state (Tree + Palette + Live Preview Canvas)
  let activeDrag = $state<KidoDragPayload | null>(null);
  let treeDropTarget = $state<{ nodeId: string; position: KidoDropPosition } | null>(null);
  let previewDropTarget = $state<{ nodeId: string; position: KidoDropPosition } | null>(null);

  function extractDragPayload(e: DragEvent): KidoDragPayload | null {
    if (activeDrag) return activeDrag;
    const dt = e.dataTransfer;
    if (!dt) return null;
    return parseDragPayload(dt.getData(KIDO_DRAG_MIME) || dt.getData("text/plain"));
  }

  function computeDropPosition(
    rect: DOMRect,
    clientY: number,
    targetNode: KidoSchemaNode,
    isRoot: boolean
  ): KidoDropPosition {
    if (isRoot) return "inside";
    const def = editorEngine.getRegistry().get(targetNode["ui:component"]);
    const supportsChildren = def ? def.supportsChildren : true;
    const ratio = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
    if (!supportsChildren) {
      return ratio < 0.5 ? "before" : "after";
    }
    if (ratio < 0.28) return "before";
    if (ratio > 0.72) return "after";
    return "inside";
  }

  function isValidDrop(
    payload: KidoDragPayload,
    targetId: string,
    position: KidoDropPosition
  ): boolean {
    const root = editorSnap.uiSchema.root;
    const registry = editorEngine.getRegistry();
    if (payload.kind === "palette") {
      return canInsertComponent(root, payload.componentType, targetId, position, registry);
    }
    return canDropNode(root, payload.nodeId, targetId, position, registry);
  }

  function applyDrop(payload: KidoDragPayload, targetId: string, position: KidoDropPosition) {
    if (payload.kind === "palette") {
      editorEngine.insertComponentFromPalette(payload.componentType, targetId, position);
    } else {
      editorEngine.moveNode(payload.nodeId, targetId, position);
    }
  }

  function clearDragState() {
    activeDrag = null;
    treeDropTarget = null;
    previewDropTarget = null;
  }

  function handleTreeDragStart(e: DragEvent, nodeId: string) {
    const payload: KidoDragPayload = { kind: "node", nodeId };
    activeDrag = payload;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      const serialized = serializeDragPayload(payload);
      e.dataTransfer.setData(KIDO_DRAG_MIME, serialized);
      e.dataTransfer.setData("text/plain", serialized);
    }
  }

  function handleTreeDragOver(e: DragEvent, node: KidoSchemaNode, depth: number) {
    const payload = extractDragPayload(e);
    if (!payload) return;
    const targetEl = e.currentTarget as HTMLElement;
    const pos = computeDropPosition(targetEl.getBoundingClientRect(), e.clientY, node, depth === 0);
    if (!isValidDrop(payload, node.id, pos)) {
      if (treeDropTarget?.nodeId === node.id) treeDropTarget = null;
      return;
    }
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = payload.kind === "palette" ? "copy" : "move";
    }
    treeDropTarget = { nodeId: node.id, position: pos };
  }

  function handleTreeDrop(e: DragEvent, node: KidoSchemaNode, depth: number) {
    const payload = extractDragPayload(e);
    if (!payload) return;
    const targetEl = e.currentTarget as HTMLElement;
    const pos = computeDropPosition(targetEl.getBoundingClientRect(), e.clientY, node, depth === 0);
    if (isValidDrop(payload, node.id, pos)) {
      e.preventDefault();
      applyDrop(payload, node.id, pos);
    }
    clearDragState();
  }

  function handlePreviewDragOver(e: DragEvent) {
    const payload = extractDragPayload(e);
    if (!payload) return;
    const rawTarget = e.target as HTMLElement | null;
    const el = rawTarget?.closest("[data-kido-id]") as HTMLElement | null;
    const root = editorSnap.uiSchema.root;
    const targetId = el?.getAttribute("data-kido-id") || root.id;
    const targetNode = findNodeById(root, targetId) ?? root;
    const isRoot = targetNode.id === root.id;
    const pos = el
      ? computeDropPosition(el.getBoundingClientRect(), e.clientY, targetNode, isRoot)
      : "inside";

    if (!isValidDrop(payload, targetNode.id, pos)) {
      previewDropTarget = null;
      return;
    }
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = payload.kind === "palette" ? "copy" : "move";
    }
    previewDropTarget = { nodeId: targetNode.id, position: pos };
  }

  function handlePreviewDragLeave(e: DragEvent) {
    const related = e.relatedTarget as Node | null;
    if (previewHost && related && previewHost.contains(related)) return;
    previewDropTarget = null;
  }

  function handlePreviewDrop(e: DragEvent) {
    const payload = extractDragPayload(e);
    if (!payload) return;
    const target = previewDropTarget ?? {
      nodeId: editorSnap.uiSchema.root.id,
      position: "inside" as KidoDropPosition,
    };
    if (isValidDrop(payload, target.nodeId, target.position)) {
      e.preventDefault();
      applyDrop(payload, target.nodeId, target.position);
    }
    clearDragState();
  }

  function handlePreviewClick(e: MouseEvent) {
    const target = e.target as HTMLElement | null;
    const el = target?.closest("[data-kido-id]") as HTMLElement | null;
    if (!el) return;
    const id = el.getAttribute("data-kido-id");
    if (id && id !== editorSnap.selectedNodeId) {
      editorEngine.selectNode(id);
    }
  }

  // Highlight selected node & active drop target in Live Preview via data attribute
  let previewHost: HTMLDivElement | undefined = $state();
  let devicePreview = $state(false);
  $effect(() => {
    void editorSnap.version;
    const selectedId = editorSnap.selectedNodeId;
    const drop = previewDropTarget;
    if (!previewHost) return;
    for (const prev of previewHost.querySelectorAll(
      ".kido-preview-selected, .kido-drop-before, .kido-drop-inside, .kido-drop-after"
    )) {
      prev.classList.remove(
        "kido-preview-selected",
        "kido-drop-before",
        "kido-drop-inside",
        "kido-drop-after"
      );
    }
    const esc = (id: string) => (typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id);
    if (selectedId) {
      const match = previewHost.querySelector(`[data-kido-id="${esc(selectedId)}"]`);
      if (match) match.classList.add("kido-preview-selected");
    }
    if (drop) {
      const match = previewHost.querySelector(`[data-kido-id="${esc(drop.nodeId)}"]`);
      if (match) match.classList.add(`kido-drop-${drop.position}`);
    }
  });

  // Keyboard shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y)
  function handleWindowKeydown(e: KeyboardEvent) {
    if (e.key === "Escape" && exportMenuOpen) {
      exportMenuOpen = false;
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable ||
        target.closest(".monaco-editor"))
    ) {
      return;
    }
    const key = e.key.toLowerCase();
    if (key === "z" && !e.shiftKey) {
      if (editorSnap.canUndo) {
        e.preventDefault();
        editorEngine.undo();
      }
    } else if ((key === "z" && e.shiftKey) || (key === "y" && !e.metaKey)) {
      if (editorSnap.canRedo) {
        e.preventDefault();
        editorEngine.redo();
      }
    }
  }

  // Export / Save menu
  let exportMenuOpen = $state(false);
  let exportToast = $state("");
  let saving = $state(false);

  function showExportToast(message: string) {
    exportToast = message;
    setTimeout(() => {
      if (exportToast === message) exportToast = "";
    }, 1800);
  }

  function triggerDownload(filename: string, contents: string) {
    const blob = new Blob([contents], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }

  function handleDownloadAll() {
    const bundle = buildYamlBundle(editorSnap);
    triggerDownload(bundle.uiFilename, bundle.uiYaml);
    triggerDownload(bundle.dataFilename, bundle.dataYaml);
    triggerDownload(bundle.schemaFilename, bundle.schemaYaml);
    exportMenuOpen = false;
    showExportToast(`Downloaded 3 YAML files (${bundle.baseName})`);
  }

  function handleDownloadSingle(kind: "ui" | "data" | "schema") {
    const bundle = buildYamlBundle(editorSnap);
    if (kind === "ui") triggerDownload(bundle.uiFilename, bundle.uiYaml);
    else if (kind === "data") triggerDownload(bundle.dataFilename, bundle.dataYaml);
    else triggerDownload(bundle.schemaFilename, bundle.schemaYaml);
    exportMenuOpen = false;
    showExportToast(`Downloaded ${kind === "ui" ? bundle.uiFilename : kind === "data" ? bundle.dataFilename : bundle.schemaFilename}`);
  }

  async function handleCopyBundlePart(kind: "ui" | "data" | "schema" | "markdown") {
    const bundle = buildYamlBundle(editorSnap);
    const text =
      kind === "ui"
        ? bundle.uiYaml
        : kind === "data"
          ? bundle.dataYaml
          : kind === "schema"
            ? bundle.schemaYaml
            : bundle.combinedMarkdown;
    try {
      await navigator.clipboard.writeText(text);
      showExportToast(`Copied ${kind === "markdown" ? "Markdown bundle" : `${kind.toUpperCase()} YAML`}`);
    } catch {
      showExportToast("Clipboard unavailable");
    }
    exportMenuOpen = false;
  }

  async function handleInvokeSave() {
    if (!onSave || saving) return;
    saving = true;
    try {
      const bundle = buildYamlBundle(editorSnap);
      await onSave(bundle);
      showExportToast(`Saved ${bundle.baseName}`);
    } finally {
      saving = false;
      exportMenuOpen = false;
    }
  }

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

<svelte:window onkeydown={handleWindowKeydown} />

{#snippet treeNodeItem(node: KidoSchemaNode, depth: number)}
  <div
    class="tree-row"
    class:selected={editorSnap.selectedNodeId === node.id}
    class:drop-before={treeDropTarget?.nodeId === node.id && treeDropTarget.position === "before"}
    class:drop-inside={treeDropTarget?.nodeId === node.id && treeDropTarget.position === "inside"}
    class:drop-after={treeDropTarget?.nodeId === node.id && treeDropTarget.position === "after"}
    style={`padding-left: ${8 + depth * 14}px;`}
    role="treeitem"
    tabindex="-1"
    aria-selected={editorSnap.selectedNodeId === node.id}
    draggable={depth > 0}
    data-tree-row={node.id}
    ondragstart={(e) => depth > 0 && handleTreeDragStart(e, node.id)}
    ondragend={clearDragState}
    ondragover={(e) => handleTreeDragOver(e, node, depth)}
    ondragleave={() => {
      if (treeDropTarget?.nodeId === node.id) treeDropTarget = null;
    }}
    ondrop={(e) => handleTreeDrop(e, node, depth)}
  >
    {#if depth > 0}
      <span class="tree-drag-handle" aria-hidden="true" title="Drag to reorder or reparent">⋮⋮</span>
    {/if}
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
          onclick={() => editorEngine.insertComponentFromPalette(addComponentType, editorSnap.selectedNodeId, "inside")}
        >
          + Add
        </button>
      </div>
      <div class="tree-list" role="tree" aria-label="Component hierarchy">
        {@render treeNodeItem(editorSnap.uiSchema.root, 0)}
      </div>
    </div>
  {:else if panel.id === "palette"}
    <KidoComponentPalette
      groups={paletteGroups}
      selectedNodeId={editorSnap.selectedNodeId}
      onAdd={(componentType) =>
        editorEngine.insertComponentFromPalette(componentType, editorSnap.selectedNodeId, "inside")}
      onDragStartComponent={(componentType) => {
        activeDrag = { kind: "palette", componentType };
      }}
      onDragEndComponent={clearDragState}
    />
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
          {#if draftStatus !== "idle"}
            <span class="draft-badge" data-testid="editor-draft-badge" title={draftSavedAt ? `Saved ${draftSavedAt}` : "Draft saved locally"}>
              {draftStatus === "restored" ? "Draft restored" : "Draft saved"}
            </span>
            <button
              type="button"
              class="mini-btn"
              data-testid="editor-reset-draft"
              title="Discard local draft and restore original document"
              onclick={handleResetDraft}
            >
              Reset draft
            </button>
          {/if}
          {#if exportToast}
            <span class="export-toast" role="status" data-testid="editor-export-toast">{exportToast}</span>
          {/if}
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
            title="Undo (Ctrl/Cmd+Z)"
            data-testid="editor-undo-btn"
            onclick={() => editorEngine.undo()}
          >
            ↶ Undo
          </button>
          <button
            type="button"
            class="mini-btn"
            disabled={!editorSnap.canRedo}
            title="Redo (Ctrl/Cmd+Shift+Z)"
            data-testid="editor-redo-btn"
            onclick={() => editorEngine.redo()}
          >
            ↷ Redo
          </button>
          <span class="history-pill" data-testid="editor-history-badge" title="History position">
            {editorSnap.historyIndex + 1}/{editorSnap.historyLength}
          </span>
          <button
            type="button"
            class="mini-btn"
            disabled={isRootSelected}
            title="Duplicate selected component"
            data-testid="editor-duplicate-btn"
            onclick={() => editorEngine.duplicateNode(editorSnap.selectedNodeId)}
          >
            ⧉ Duplicate
          </button>
          <button
            type="button"
            class="mini-btn danger-btn"
            disabled={isRootSelected}
            title="Delete selected component"
            data-testid="editor-delete-btn"
            onclick={() => editorEngine.deleteNode(editorSnap.selectedNodeId)}
          >
            ✕ Delete
          </button>
          <div class="export-menu-wrap">
            <button
              type="button"
              class="mini-btn accent-btn"
              aria-expanded={exportMenuOpen}
              aria-haspopup="menu"
              data-testid="editor-export-menu-btn"
              onclick={() => (exportMenuOpen = !exportMenuOpen)}
            >
              ↓ Export / Save
            </button>
            {#if exportMenuOpen}
              <div class="export-dropdown" role="menu" data-testid="editor-export-menu">
                {#if onSave}
                  <button
                    type="button"
                    role="menuitem"
                    class="export-menu-item primary"
                    disabled={saving}
                    data-testid="editor-save-btn"
                    onclick={handleInvokeSave}
                  >
                    {saving ? "Saving..." : "💾 Save YAML Bundle"}
                  </button>
                  <div class="export-menu-divider"></div>
                {/if}
                <button type="button" role="menuitem" class="export-menu-item" data-testid="editor-download-all" onclick={handleDownloadAll}>
                  📦 Download all 3 YAML files
                </button>
                <button type="button" role="menuitem" class="export-menu-item" onclick={() => handleDownloadSingle("ui")}>
                  Download UI YAML (.ui.yaml)
                </button>
                <button type="button" role="menuitem" class="export-menu-item" onclick={() => handleDownloadSingle("data")}>
                  Download Data YAML (.data.yaml)
                </button>
                <button type="button" role="menuitem" class="export-menu-item" onclick={() => handleDownloadSingle("schema")}>
                  Download Schema YAML (.schema.yaml)
                </button>
                <div class="export-menu-divider"></div>
                <button type="button" role="menuitem" class="export-menu-item" onclick={() => handleCopyBundlePart("ui")}>
                  Copy UI YAML
                </button>
                <button type="button" role="menuitem" class="export-menu-item" onclick={() => handleCopyBundlePart("data")}>
                  Copy Data YAML
                </button>
                <button type="button" role="menuitem" class="export-menu-item" onclick={() => handleCopyBundlePart("schema")}>
                  Copy Schema YAML
                </button>
                <button type="button" role="menuitem" class="export-menu-item" data-testid="editor-copy-markdown" onclick={() => handleCopyBundlePart("markdown")}>
                  Copy Markdown Bundle
                </button>
              </div>
            {/if}
          </div>
          <button type="button" class="mini-btn" data-testid="reset-dock-layout" onclick={handleResetLayout}>
            Reset Dock
          </button>
        </div>
      </div>
      {#if previewDropTarget}
        <div class="canvas-drop-banner" data-testid="canvas-drop-indicator">
          Drop <strong>{previewDropTarget.position}</strong> <code>{previewDropTarget.nodeId}</code>
        </div>
      {/if}
      <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
      <div
        role="region"
        aria-label="Live preview canvas"
        class="preview-canvas"
        class:preview-canvas-device={devicePreview}
        bind:this={previewHost}
        onclick={handlePreviewClick}
        ondragover={handlePreviewDragOver}
        ondragleave={handlePreviewDragLeave}
        ondrop={handlePreviewDrop}
      >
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
    position: relative;
    border-top: 2px solid transparent;
    border-bottom: 2px solid transparent;
  }

  .tree-row.selected {
    background: color-mix(in srgb, var(--kido-bg-accent, #2563eb) 14%, transparent);
  }

  .tree-row.drop-before {
    border-top-color: var(--kido-bg-accent, #2563eb);
  }

  .tree-row.drop-after {
    border-bottom-color: var(--kido-bg-accent, #2563eb);
  }

  .tree-row.drop-inside {
    outline: 2px dashed var(--kido-bg-accent, #2563eb);
    outline-offset: -2px;
    background: color-mix(in srgb, var(--kido-bg-accent, #2563eb) 12%, transparent);
  }

  .tree-drag-handle {
    font-size: 10px;
    color: var(--kido-text-muted, #94a3b8);
    cursor: grab;
    user-select: none;
    flex-shrink: 0;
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
    position: relative;
  }

  .preview-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
    padding: 6px 10px;
    border-bottom: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface, #ffffff);
    font-size: 12px;
  }

  .preview-toolbar-group {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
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

  .draft-badge {
    font-size: 10px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--kido-bg-warning, #fef3c7);
    color: var(--kido-text-warning, #92400e);
  }

  .history-pill {
    font-family: var(--kido-font-mono, monospace);
    font-size: 10px;
    font-weight: 600;
    padding: 2px 6px;
    border-radius: 4px;
    background: var(--kido-bg-surface-subtle, #f1f5f9);
    color: var(--kido-text-secondary, #475569);
  }

  .export-toast {
    font-size: 11px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--kido-bg-info, #dbeafe);
    color: var(--kido-text-info, #1d4ed8);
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
    white-space: nowrap;
  }

  .mini-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .mini-btn.danger-btn:not(:disabled) {
    color: var(--kido-text-danger, #dc2626);
  }

  .mini-btn.accent-btn {
    background: var(--kido-bg-accent, #2563eb);
    border-color: var(--kido-bg-accent, #2563eb);
    color: var(--kido-text-on-accent, #ffffff);
  }

  .mini-btn-on {
    background: var(--kido-bg-accent, #2563eb);
    border-color: var(--kido-bg-accent, #2563eb);
    color: #ffffff;
  }

  .export-menu-wrap {
    position: relative;
  }

  .export-dropdown {
    position: absolute;
    right: 0;
    top: calc(100% + 4px);
    min-width: 220px;
    z-index: 40;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border-radius: var(--kido-radius-md, 8px);
    border: 1px solid var(--kido-border-default, #cbd5e1);
    background: var(--kido-bg-surface, #ffffff);
    box-shadow: 0 10px 24px rgba(15, 23, 42, 0.14);
  }

  .export-menu-item {
    border: none;
    background: transparent;
    color: var(--kido-text-primary, #0f172a);
    text-align: left;
    font-size: 12px;
    padding: 6px 10px;
    border-radius: var(--kido-radius-sm, 5px);
    cursor: pointer;
  }

  .export-menu-item:hover {
    background: var(--kido-bg-surface-subtle, #f1f5f9);
  }

  .export-menu-item.primary {
    font-weight: 700;
    color: var(--kido-bg-accent, #2563eb);
  }

  .export-menu-divider {
    height: 1px;
    margin: 4px 2px;
    background: var(--kido-border-default, #e2e8f0);
  }

  .canvas-drop-banner {
    padding: 4px 10px;
    font-size: 11px;
    background: color-mix(in srgb, var(--kido-bg-accent, #2563eb) 12%, var(--kido-bg-surface, #ffffff));
    color: var(--kido-text-primary, #0f172a);
    border-bottom: 1px solid var(--kido-bg-accent, #2563eb);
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

  .preview-canvas :global(.kido-preview-selected) {
    outline: 2px solid var(--kido-bg-accent, #2563eb) !important;
    outline-offset: 2px;
    border-radius: 4px;
  }

  .preview-canvas :global(.kido-drop-before) {
    box-shadow: inset 0 3px 0 0 var(--kido-bg-accent, #2563eb) !important;
  }

  .preview-canvas :global(.kido-drop-after) {
    box-shadow: inset 0 -3px 0 0 var(--kido-bg-accent, #2563eb) !important;
  }

  .preview-canvas :global(.kido-drop-inside) {
    outline: 2px dashed var(--kido-bg-accent, #2563eb) !important;
    outline-offset: -2px;
    background: color-mix(in srgb, var(--kido-bg-accent, #2563eb) 8%, transparent) !important;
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
