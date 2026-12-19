# Kido UI — Vue 3 Example

Standalone, runnable **Vue 3** example of `@itio/kido-ui`. It renders the shared 3-file scenario in
[`../shared/`](../shared/) (`profile.ui.yaml` + `profile.data.yaml` + `profile.schema.yaml`) — the exact same
Kido UI YAML used by the Svelte 5, React, and Vue 3 examples, so you can compare the three side by side.

Features: two-way form binding, `dependsOn` visibility/enabled rules, live Data Schema validation status,
style adapter toggle (**CSS Variables** / **Tailwind CSS**), live Data preview, and an action log showing dispatched actions.

Uses `@itio/kido-ui` + `@itio/kido-ui/vue` (`KidoRenderer`, `useKidoEngine`), written with pure-TS `defineComponent` + `h` render functions.

## Run

From the repository root (dependencies are hoisted by npm workspaces):

```bash
npm install
npm run build:lib -w @itio/kido-ui   # optional: the example aliases @itio/kido-ui to source
cd packages/kido-ui/examples/vue
npm run dev
```

Dev server: http://localhost:5183
