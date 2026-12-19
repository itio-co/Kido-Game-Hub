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

## Multi-Framework Renderer Adapters

`KidoRendererEngine` (`src/core/engine.ts`) owns all schema parsing, state binding, `dependsOn` evaluation, token resolution, and style resolution with **zero framework imports**. Every UI framework adapter is a thin view layer over `snapshot.tree: KidoResolvedNode[]` and `engine.getAdapterContext()`. All framework peer dependencies (`svelte`, `react`, `vue`) are **optional**.

### 1. Svelte 5 (`@itio/kido-ui/svelte`)
```svelte
<script lang="ts">
  import { createKidoRendererEngine, kidoDefaultTheme, cssVarsStyleAdapter } from "@itio/kido-ui";
  import { KidoRenderer } from "@itio/kido-ui/svelte";
  import "@itio/kido-ui/styles/kido-vars.css";

  const engine = createKidoRendererEngine({
    document: uiYaml,
    theme: kidoDefaultTheme,
    styleAdapter: cssVarsStyleAdapter,
  });
</script>

<KidoRenderer {engine} />
```

### 2. React 18 / 19 (`@itio/kido-ui/react`)
Built on `useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot)` for concurrent and SSR safety:
```tsx
import { createKidoRendererEngine, kidoDefaultTheme, tailwindStyleAdapter } from "@itio/kido-ui";
import { KidoRenderer, useKidoEngine } from "@itio/kido-ui/react";

const engine = createKidoRendererEngine({
  document: uiYaml,
  theme: kidoDefaultTheme,
  styleAdapter: tailwindStyleAdapter,
});

export function Screen() {
  return <KidoRenderer engine={engine} />;
}
```
Custom component overrides can be passed via `components={{ "custom-card": CustomCard }}`.

### 3. Vue 3 (`@itio/kido-ui/vue`)
Pure TypeScript render-function components (`defineComponent` + `h`) and composable (`useKidoEngine` with `shallowRef` + `onUnmounted`) — no `@vitejs/plugin-vue` required to consume the library:
```ts
import { defineComponent, h } from "vue";
import { createKidoRendererEngine, kidoDefaultTheme, cssVarsStyleAdapter } from "@itio/kido-ui";
import { KidoRenderer } from "@itio/kido-ui/vue";
import "@itio/kido-ui/styles/kido-vars.css";

const engine = createKidoRendererEngine({
  document: uiYaml,
  theme: kidoDefaultTheme,
  styleAdapter: cssVarsStyleAdapter,
});

export default defineComponent({
  setup() {
    return () => h(KidoRenderer, { engine });
  },
});
```

### 4. SwiftUI (`packages/kido-ui/swift`)
Emit the versioned JSON wire contract (`kido-ui-resolved/0.1`) from JS/Server using `serializeResolvedTreeToJson(engine.getSnapshot())`, then decode and render natively in SwiftUI:
```ts
import { serializeResolvedTreeToJson } from "@itio/kido-ui/core";

const payloadJson = serializeResolvedTreeToJson(engine.getSnapshot());
```
```swift
import SwiftUI
import KidoUI

struct KidoScreen: View {
    let snapshot: KidoResolvedSnapshot

    var body: some View {
        KidoRendererView(
            snapshot: snapshot,
            onValueChange: { bindPath, value in
                // Forward value update back to KidoRendererEngine host
            },
            onAction: { event in
                // Handle dispatched component action
            }
        )
    }
}
```

### Standalone Repository Extraction
See [`EXTRACTION.md`](./EXTRACTION.md) for the `git subtree split` procedure, package audit checklist, and GitHub Actions CI template to extract `@itio/kido-ui` into `itio-co/kido-ui`.

## Framework Examples (Svelte 5 · React · Vue 3)

`examples/` contains a separate, runnable Vite example per framework. All three render the **exact same**
shared Kido UI scenario in `examples/shared/` (`profile.ui.yaml` + `profile.data.yaml` + `profile.schema.yaml`),
with two-way form binding, `dependsOn` rules, live Data Schema validation status, a style adapter toggle
(**CSS Variables** / **Tailwind CSS**), a live Data preview, and an action log.

| Example | Path | Imports | Dev server |
| --- | --- | --- | --- |
| Svelte 5 | [`examples/svelte/`](./examples/svelte/) | `@itio/kido-ui`, `@itio/kido-ui/svelte` | http://localhost:5181 |
| React 18/19 | [`examples/react/`](./examples/react/) | `@itio/kido-ui`, `@itio/kido-ui/react` | http://localhost:5182 |
| Vue 3 | [`examples/vue/`](./examples/vue/) | `@itio/kido-ui`, `@itio/kido-ui/vue` (pure-TS `defineComponent` + `h`) | http://localhost:5183 |

Run any example from the repository root after `npm install` (the example `vite.config.ts` aliases
`@itio/kido-ui` to this package's source, so no library build is required):

```bash
npm run dev   --prefix packages/kido-ui/examples/svelte   # or: react / vue
npm run build --prefix packages/kido-ui/examples/react
npm run preview --prefix packages/kido-ui/examples/vue
```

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
