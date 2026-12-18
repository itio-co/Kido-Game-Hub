<script lang="ts">
  import {
    createKidoRendererEngine,
    tailwindStyleAdapter,
    cssVarsStyleAdapter,
    kidoDefaultTheme,
    nesTheme,
    type KidoActionEvent,
    type KidoDensity,
    type KidoRendererEngine,
  } from "@itio/kido-ui";
  import { KidoRenderer } from "@itio/kido-ui/svelte";
  import adminSchemaYaml from "./schemas/admin-user-profile.yaml?raw";
  import nesSchemaYaml from "./schemas/nes-inspector.yaml?raw";

  type PilotId = "admin" | "nes";
  type StyleId = "tailwind" | "css-vars";
  type ThemeId = "kido-default" | "nes-parchment";

  function readInitialParams(): {
    pilot: PilotId;
    style: StyleId;
    theme: ThemeId;
    density: KidoDensity;
  } {
    const params = new URLSearchParams(window.location.search);
    const pilot: PilotId = params.get("pilot") === "nes" ? "nes" : "admin";
    const defaultStyle: StyleId = pilot === "nes" ? "css-vars" : "tailwind";
    const defaultTheme: ThemeId = pilot === "nes" ? "nes-parchment" : "kido-default";
    const defaultDensity: KidoDensity = pilot === "nes" ? "comfortable" : "compact";

    const styleParam = params.get("style");
    const themeParam = params.get("theme");
    const densityParam = params.get("density");

    return {
      pilot,
      style: styleParam === "tailwind" || styleParam === "css-vars" ? styleParam : defaultStyle,
      theme: themeParam === "kido-default" || themeParam === "nes-parchment" ? themeParam : defaultTheme,
      density: densityParam === "compact" || densityParam === "comfortable" ? densityParam : defaultDensity,
    };
  }

  const initial = readInitialParams();

  let pilot = $state<PilotId>(initial.pilot);
  let styleId = $state<StyleId>(initial.style);
  let themeId = $state<ThemeId>(initial.theme);
  let density = $state<KidoDensity>(initial.density);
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

  const engine = createKidoRendererEngine({
    schema: initial.pilot === "nes" ? nesSchemaYaml : adminSchemaYaml,
    styleAdapter: getStyleAdapter(initial.style),
    theme: getTheme(initial.theme),
    density: initial.density,
    onAction: handleEngineAction,
  });

  function switchPilot(nextPilot: PilotId) {
    pilot = nextPilot;
    if (nextPilot === "admin") {
      styleId = "tailwind";
      themeId = "kido-default";
      density = "compact";
      engine.setStyleAdapter(tailwindStyleAdapter);
      engine.setTheme(kidoDefaultTheme);
      engine.setSchema(adminSchemaYaml, true, "compact");
    } else {
      styleId = "css-vars";
      themeId = "nes-parchment";
      density = "comfortable";
      engine.setStyleAdapter(cssVarsStyleAdapter);
      engine.setTheme(nesTheme);
      engine.setSchema(nesSchemaYaml, true, "comfortable");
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
</script>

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
        <button
          type="button"
          class:active={pilot === "admin"}
          onclick={() => switchPilot("admin")}
        >
          1. Kido Admin
        </button>
        <button
          type="button"
          class:active={pilot === "nes"}
          onclick={() => switchPilot("nes")}
        >
          2. NES UI
        </button>
      </div>

      <div class="control-group" role="group" aria-label="Style Adapter">
        <span class="group-label">Style Adapter</span>
        <button
          type="button"
          class:active={styleId === "tailwind"}
          onclick={() => switchStyle("tailwind")}
        >
          Tailwind CSS
        </button>
        <button
          type="button"
          class:active={styleId === "css-vars"}
          onclick={() => switchStyle("css-vars")}
        >
          CSS Variables
        </button>
      </div>

      <div class="control-group" role="group" aria-label="Theme">
        <span class="group-label">Theme</span>
        <button
          type="button"
          class:active={themeId === "kido-default"}
          onclick={() => switchTheme("kido-default")}
        >
          Kido Default
        </button>
        <button
          type="button"
          class:active={themeId === "nes-parchment"}
          onclick={() => switchTheme("nes-parchment")}
        >
          NES Theme
        </button>
      </div>

      <div class="control-group" role="group" aria-label="Density">
        <span class="group-label">Density</span>
        <button
          type="button"
          class:active={density === "compact"}
          onclick={() => switchDensity("compact")}
        >
          Compact
        </button>
        <button
          type="button"
          class:active={density === "comfortable"}
          onclick={() => switchDensity("comfortable")}
        >
          Comfortable
        </button>
      </div>
    </div>
  </header>

  <main class="showcase-canvas">
    <KidoRenderer {engine} />
  </main>

  <footer class="showcase-footer">
    <span>Engine: <code>KidoRendererEngine</code> (pure TS, framework-agnostic)</span>
    <span>Active Adapter: <code>{styleId}</code> · Theme: <code>{themeId}</code> · Density: <code>{density}</code></span>
    <span>Last Event: <code>{lastAction}</code></span>
  </footer>
</div>

<style>
  .showcase-shell {
    min-height: 100vh;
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

  .showcase-canvas {
    flex: 1;
    display: flex;
    flex-direction: column;
  }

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
