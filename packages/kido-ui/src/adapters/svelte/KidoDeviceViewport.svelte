<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    KIDO_DEVICE_PRESETS,
    KIDO_DEVICE_ZOOMS,
    computeDeviceScale,
    createDeviceViewportState,
    createKidoRendererEngine,
    formatDeviceViewportBadge,
    selectDevicePreset,
    setDeviceDimensions,
    setDeviceZoom,
    toggleDeviceOrientation,
    type KidoDataSchema,
    type KidoDensity,
    type KidoDeviceViewportState,
    type KidoRendererEngine,
    type KidoSchemaDocument,
    type KidoStyleAdapter,
    type KidoTheme,
  } from "../../core/index.js";
  import { cssVarsStyleAdapter, tailwindStyleAdapter } from "../style/index.js";
  import { kidoDefaultTheme } from "../../themes/index.js";
  import KidoRenderer from "./KidoRenderer.svelte";

  interface Props {
    /** UI Schema YAML (or parsed document) to render inside the viewport. Ignored when `engine` or `children` is given. */
    uiYaml?: string | KidoSchemaDocument;
    /** Data YAML/JSON (or object) for the rendered UI Schema. */
    dataYaml?: string | Record<string, unknown>;
    /** Data Schema YAML/JSON (or object) validating the Data. */
    schemaYaml?: string | KidoDataSchema;
    document?: KidoSchemaDocument;
    data?: string | Record<string, unknown>;
    dataSchema?: string | KidoDataSchema;
    theme?: KidoTheme;
    styleAdapter?: KidoStyleAdapter;
    density?: KidoDensity;
    /** Existing renderer engine to preview (keeps its live state, e.g. the editor's Live Preview). */
    engine?: KidoRendererEngine;
    /** Slot content rendered inside the viewport instead of a Kido UI document. */
    children?: Snippet;
    /** Initial device preset id (default "responsive"). */
    preset?: string;
    /** Show the Chrome DevTools-style toolbar (default true). */
    showToolbar?: boolean;
    /** Extra class on the outer wrapper. */
    class?: string;
  }

  let {
    uiYaml,
    dataYaml,
    schemaYaml,
    document: docProp,
    data,
    dataSchema,
    theme = kidoDefaultTheme,
    styleAdapter,
    density,
    engine,
    children,
    preset = "responsive",
    showToolbar = true,
    class: className = "",
  }: Props = $props();

  // svelte-ignore state_referenced_locally
  let vp = $state<KidoDeviceViewportState>(createDeviceViewportState({ preset }));

  let canvasW = $state(0);
  let canvasH = $state(0);
  const PADDING = 16;
  const scale = $derived(computeDeviceScale(vp, canvasW, canvasH, PADDING));
  const badge = $derived(formatDeviceViewportBadge(vp, scale));

  // Own engine for YAML / document input (only when neither a slot nor an external engine is provided).
  let ownEngine: KidoRendererEngine | null = $state.raw(null);
  const usesOwnEngine = $derived(!children && !engine && (uiYaml !== undefined || docProp !== undefined));

  $effect(() => {
    if (!usesOwnEngine) return;
    const ui = uiYaml ?? docProp;
    if (ui === undefined) return;
    const d = dataYaml ?? data;
    const ds = schemaYaml ?? dataSchema;
    const adapter = styleAdapter ?? (theme.id === "nes-parchment" ? cssVarsStyleAdapter : tailwindStyleAdapter);
    if (!ownEngine) {
      ownEngine = createKidoRendererEngine({ uiSchema: ui, data: d, dataSchema: ds, theme, styleAdapter: adapter, density });
    } else {
      ownEngine.setStyleAdapter(adapter);
      ownEngine.setTheme(theme);
      if (density) ownEngine.setDensity(density);
      ownEngine.setDocument({ uiSchema: ui, data: d, dataSchema: ds }, density);
    }
  });

  const renderEngine = $derived(engine ?? (usesOwnEngine ? ownEngine : null));

  function onPreset(e: Event) {
    vp = selectDevicePreset(vp, (e.currentTarget as HTMLSelectElement).value);
  }
  function onDim(axis: "width" | "height", e: Event) {
    const raw = (e.currentTarget as HTMLInputElement).value;
    if (raw.trim() === "") return;
    vp = axis === "width" ? setDeviceDimensions(vp, Number(raw), vp.height) : setDeviceDimensions(vp, vp.width, Number(raw));
  }
  function onZoom(e: Event) {
    vp = setDeviceZoom(vp, (e.currentTarget as HTMLSelectElement).value);
  }
  function zoomLabel(z: (typeof KIDO_DEVICE_ZOOMS)[number]): string {
    return z === "fit" ? "Fit" : `${Math.round(z * 100)}%`;
  }
</script>

<div class="kido-device-viewport {className}" data-kido-component="device-viewport" data-testid="device-viewport" data-device-preset={vp.preset}>
  {#if showToolbar}
    <div class="kdv-toolbar" role="toolbar" aria-label="Device viewport" data-testid="device-toolbar">
      <select class="kdv-select kdv-preset" aria-label="Device preset" data-testid="device-preset" value={vp.preset} onchange={onPreset}>
        {#each KIDO_DEVICE_PRESETS as p (p.id)}
          <option value={p.id}>{p.label}{p.id === "responsive" ? "" : ` (${p.width}×${p.height})`}</option>
        {/each}
        {#if vp.preset === "custom"}<option value="custom">Custom</option>{/if}
      </select>
      <span class="kdv-dims">
        <input
          class="kdv-num"
          type="number"
          inputmode="numeric"
          min="240"
          max="3840"
          aria-label="Viewport width"
          data-testid="device-width"
          value={vp.width}
          onchange={(e) => onDim("width", e)}
        />
        <span class="kdv-x" aria-hidden="true">×</span>
        <input
          class="kdv-num"
          type="number"
          inputmode="numeric"
          min="240"
          max="3840"
          aria-label="Viewport height"
          data-testid="device-height"
          value={vp.height}
          onchange={(e) => onDim("height", e)}
        />
      </span>
      <button
        type="button"
        class="kdv-rotate"
        data-testid="device-rotate"
        aria-label={vp.orientation === "portrait" ? "Rotate to landscape" : "Rotate to portrait"}
        title={vp.orientation === "portrait" ? "Rotate to landscape" : "Rotate to portrait"}
        onclick={() => (vp = toggleDeviceOrientation(vp))}
      >
        ⟳ <span class="kdv-orient">{vp.orientation === "portrait" ? "Portrait" : "Landscape"}</span>
      </button>
      <select class="kdv-select" aria-label="Zoom" data-testid="device-zoom" value={String(vp.zoom)} onchange={onZoom}>
        {#each KIDO_DEVICE_ZOOMS as z (z)}
          <option value={String(z)}>{zoomLabel(z)}</option>
        {/each}
      </select>
      <span class="kdv-badge" data-testid="device-badge">{badge}</span>
    </div>
  {/if}
  <div class="kdv-canvas" bind:clientWidth={canvasW} bind:clientHeight={canvasH} data-testid="device-canvas">
    <div class="kdv-stage" style:width={`${vp.width * scale}px`} style:height={`${vp.height * scale}px`}>
      <div
        class="kdv-box"
        data-testid="device-box"
        data-device-width={vp.width}
        data-device-height={vp.height}
        data-device-scale={scale.toFixed(4)}
        style:width={`${vp.width}px`}
        style:height={`${vp.height}px`}
        style:transform={`scale(${scale})`}
      >
        {#if children}
          {@render children()}
        {:else if renderEngine}
          <KidoRenderer engine={renderEngine} />
        {/if}
      </div>
    </div>
  </div>
</div>

<style>
  .kido-device-viewport {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  }
  .kdv-toolbar {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 5px 8px;
    background: #f1f3f4;
    color: #202124;
    border-bottom: 1px solid #dadce0;
    font-size: 12px;
  }
  .kdv-select,
  .kdv-num,
  .kdv-rotate {
    height: 24px;
    font: inherit;
    font-size: 12px;
    color: #202124;
    background: #ffffff;
    border: 1px solid #bdc1c6;
    border-radius: 3px;
    padding: 0 4px;
    box-sizing: border-box;
  }
  .kdv-preset {
    max-width: 210px;
  }
  .kdv-dims {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .kdv-num {
    width: 58px;
    text-align: right;
  }
  .kdv-x {
    color: #5f6368;
  }
  .kdv-rotate {
    cursor: pointer;
    padding: 0 7px;
  }
  .kdv-badge {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
    color: #5f6368;
    white-space: nowrap;
    font-size: 11px;
  }
  .kdv-canvas {
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
    overflow: auto;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 16px;
    box-sizing: border-box;
    background-color: #e8eaed;
    background-image: linear-gradient(45deg, #dfe1e5 25%, transparent 25%), linear-gradient(-45deg, #dfe1e5 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #dfe1e5 75%), linear-gradient(-45deg, transparent 75%, #dfe1e5 75%);
    background-size: 16px 16px;
    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  }
  .kdv-stage {
    flex: none;
    position: relative;
    margin: auto;
  }
  /* Plain viewport box: exact target W×H, crisp border, no device bezel. */
  .kdv-box {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
    overflow: auto;
    background: #ffffff;
    border: 1px solid #80868b;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18);
    box-sizing: content-box;
    container: kido-device / inline-size;
  }
  @media (max-width: 480px) {
    .kdv-orient {
      display: none;
    }
    .kdv-canvas {
      padding: 8px;
    }
  }
</style>
