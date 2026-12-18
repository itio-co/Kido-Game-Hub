# @itio/kido-ui

**Kido UI** is a decoupled, framework- and CSS-agnostic UI design system built around:

1. **YAML UI Schema (`schema: kido-ui/0.1`)** — declarative screens using `ui:component`, `id`, `bind`, `props`, `children`, `dependsOn`, and `density`.
2. **4-Layer Design Tokens** — Primitive → Semantic → Component → Theme/Density overrides, emitted as `--kido-*` CSS custom properties.
3. **Pure TypeScript `KidoRendererEngine`** — 100% framework-agnostic core that resolves the schema, evaluates `dependsOn`, binds state, and resolves styles into a framework-neutral **Resolved Render Tree (`KidoResolvedNode[]`)**.
4. **Pluggable Style / CSS Framework Adapters (`KidoStyleAdapter`)** — swap **Tailwind CSS** (`tailwindStyleAdapter`) and **CSS Variables** (`cssVarsStyleAdapter`) in real time without changing any component or schema.
5. **Pluggable JS / Native Framework Adapters (`KidoFrameworkAdapter<TNode>`)** — Milestone 1 ships the **Svelte 5** adapter; React, Vue, and native targets like **SwiftUI** can bind directly to `KidoRendererEngine` with zero Svelte leakage in core.

> **Relationship to NES UI:** **NES UI** depends on `@itio/kido-ui` as a library dependency, consuming Kido UI components with `nesTheme` (aligned with `games/never-ending-story/src/modules/theme/themes.css`) and zero duplicated base component logic.

---

## Package Structure

```
packages/kido-ui/
├── src/
│   ├── core/                    # 100% pure TypeScript (zero Svelte/React/CSS-framework imports)
│   │   ├── types.ts             # Schema, Token, StyleAdapter, ResolvedNode, FrameworkAdapter types
│   │   ├── tokens.ts            # 4-layer token resolver + --kido-* CSS custom property emitter
│   │   ├── registry.ts          # KidoComponentRegistry (14 Phase 1 foundational components)
│   │   ├── schema.ts            # YAML UI Schema parser & validator (kido-ui/0.1)
│   │   ├── state.ts             # Headless bind path & dependsOn evaluator
│   │   ├── engine.ts            # KidoRendererEngine (subscribe / getSnapshot / setValue / dispatch)
│   │   └── dataSchema.ts        # Data Schema (JSON Schema subset) parser + live Data validator
│   ├── adapters/
│   │   ├── style/
│   │   │   ├── tailwind.ts      # tailwindStyleAdapter + kidoTailwindPreset + kidoTailwindThemeCss
│   │   │   ├── cssVars.ts       # cssVarsStyleAdapter (semantic kido-* classes)
│   │   │   └── kido-vars.css    # --kido-* backed semantic stylesheet
│   │   └── svelte/              # Milestone 1 framework adapter (Svelte 5)
│   │       ├── KidoRenderer.svelte
│   │       ├── KidoNode.svelte
│   │       └── index.ts
│   └── themes/
│       ├── kidoDefault.ts       # Clean enterprise/admin theme
│       └── nesTheme.ts          # NES warm parchment/wood/gold game theme
├── demo/                        # Vite interactive showcase (Pilot 1 Admin + Pilot 2 NES UI)
│   └── schemas/
│       ├── admin-user-profile.{ui,data,schema}.yaml
│       └── nes-inspector.{ui,data,schema}.yaml
└── tests/                       # Vitest unit test suite
```

---

## Multi-Framework Renderer Engine Contract

`KidoRendererEngine` (`src/core/engine.ts`) owns all schema parsing, state binding, `dependsOn` evaluation, token resolution, and style resolution. Every UI framework adapter is a thin view layer over `snapshot.tree: KidoResolvedNode[]` and `engine.getAdapterContext()`:

### 1. Svelte 5 (Included in Milestone 1)
```svelte
<script lang="ts">
  import type { KidoRendererEngine } from "@itio/kido-ui";
  let { engine }: { engine: KidoRendererEngine } = $props();
  let snapshot = $state(engine.getSnapshot());

  $effect(() => {
    snapshot = engine.getSnapshot();
    return engine.subscribe((next) => (snapshot = next));
  });
</script>
```

### 2. React (Planned after standalone repo extraction)
```tsx
import { useSyncExternalStore } from "react";
import type { KidoRendererEngine } from "@itio/kido-ui";

export function KidoReactRenderer({ engine }: { engine: KidoRendererEngine }) {
  const snapshot = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  const ctx = engine.getAdapterContext();
  return <>{snapshot.tree.map((node) => renderReactNode(node, ctx))}</>;
}
```

### 3. Vue 3 (Planned)
```ts
import { shallowRef, onUnmounted } from "vue";
import type { KidoRendererEngine } from "@itio/kido-ui";

export function useKidoEngine(engine: KidoRendererEngine) {
  const snapshot = shallowRef(engine.getSnapshot());
  const unsub = engine.subscribe((next) => (snapshot.value = next));
  onUnmounted(unsub);
  return { snapshot, ctx: engine.getAdapterContext() };
}
```

### 4. Native SwiftUI Bridge (Planned)
Because `KidoResolvedNode` is plain JSON-serializable data (`id`, `component`, `visible`, `disabled`, `density`, `variant`, `value`, `props`, `events`, `children`), a SwiftUI `ObservableObject` store can receive snapshots from a JS runtime (JavaScriptCore / WebView / server) and switch on `node.component`:
```swift
@ViewBuilder
func renderKidoNode(_ node: KidoResolvedNode, store: KidoStore) -> some View {
    if node.visible {
        switch node.component {
        case "stack":
            VStack(spacing: node.density == .compact ? 8 : 16) {
                ForEach(node.children) { child in renderKidoNode(child, store: store) }
            }
        case "button":
            Button(node.stringProp("label")) { store.dispatch(nodeId: node.id, action: node.action) }
                .disabled(node.disabled)
        // ...other foundational components
        }
    }
}
```

---

## Separated Layers: UI Schema · Data · Data Schema

Kido UI keeps the three layers separate (JSON-Forms-style trio), so a screen is a full UI — multiple forms, nested forms, tables, tabs, game screens — not just one form:

| Layer | File | Contents |
|---|---|---|
| **UI Schema** | `*.ui.yaml` | `schema: kido-ui/0.1` — layout, `ui:component`, `bind`, `dependsOn`, `density` (no inline data) |
| **Data** | `*.data.yaml` | Initial runtime data bound by `bind` paths |
| **Schema** (Data Schema) | `*.schema.yaml` | JSON Schema subset (`type`, `properties`, `required`, `enum`, `title`, `description`, `items`, `minimum`/`maximum`, `minLength`/`maxLength`, `format`, …) |

```ts
const engine = createKidoRendererEngine({
  document: { uiSchema: uiYaml, data: dataYaml, dataSchema: dataSchemaYaml },
  // or top-level: uiSchema, data, dataSchema
  styleAdapter: tailwindStyleAdapter,
  theme: kidoDefaultTheme,
});
const snap = engine.getSnapshot();
snap.data;    // live Data
snap.errors;  // KidoDataValidationError[] from validating live Data against the Data Schema
snap.valid;
```

Inline `state:` inside a UI Schema still works for backward compatibility; separate `data` overrides it. The showcase (`npm -w @itio/kido-ui run dev`) has a **View** switcher: **UI | UI Schema | Data | Schema | Split** (UI on the left, code tabs on the right), with live Data, YAML/JSON toggle, Copy, and a live validation badge.

---

## Development & Verification

```bash
# Run unit tests
npm -w @itio/kido-ui run test

# Typecheck core + style adapters + themes
npm -w @itio/kido-ui run typecheck

# Build library + Vite demo showcase
npm -w @itio/kido-ui run build

# Start interactive showcase locally (http://localhost:5179)
npm -w @itio/kido-ui run dev
```

## `code-editor` component (Monaco Editor)

`code-editor` is registered in `KidoComponentRegistry` (props: `language: "yaml" | "json"`, `readOnly`, `height`, `schema`, `theme`) and rendered by the Svelte 5 adapter as `KidoCodeEditor.svelte`:

```svelte
<script lang="ts">
  import { KidoCodeEditor } from "@itio/kido-ui/svelte";
  let text = $state("role: admin");
</script>

<KidoCodeEditor bind:value={text} language="json" jsonSchema={dataSchema} theme="nes-parchment" readOnly={false} />
```

- Monaco (`monaco-editor`) plus its editor/JSON workers are **lazy-loaded** with dynamic `import()` on mount; the UI-only view never downloads Monaco. A plain-text fallback shows while it loads, and the editor is disposed on unmount.
- Only the editor core, the YAML tokenizer and the JSON language service are loaded.
- When `language="json"` and `jsonSchema` is set, Monaco JSON diagnostics give VS Code-style squiggles and schema validation.
- Themes: `kido-dark`, `kido-light` (Kido Default) and `nes-parchment` (NES Theme).
- Grids respond to the **renderer container width** (container queries), so Split View and device-sized previews stack columns when the pane is narrow.
