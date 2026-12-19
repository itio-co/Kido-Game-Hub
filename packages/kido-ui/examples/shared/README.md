# Shared example scenario

`profile.ui.yaml`, `profile.data.yaml`, and `profile.schema.yaml` form the shared Kido UI 3-file scenario
consumed by `../svelte`, `../react`, and `../vue`. `exampleEngine.ts` creates the `KidoRendererEngine` and handles
the `saveProfile` / `resetProfile` actions identically for all three frameworks; `example.css` styles the host toolbar and side panels.
