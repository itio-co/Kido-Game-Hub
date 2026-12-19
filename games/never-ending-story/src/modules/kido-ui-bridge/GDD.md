# Kido UI Bridge (`kido-ui-bridge`)

Bridges `@itio/kido-ui` and `@itio/kido-ui/svelte` into Never Ending Story so real NES Admin and Player screens render from declarative `.ui.yaml` + `.schema.yaml` documents with zero duplicated base component logic.

## Design

- **Registry extension (`registry.ts`):** Extends `KidoComponentRegistry` (`BUILTIN_KIDO_COMPONENTS`) with 4 NES domain components:
  - `nes-case-header` — screen / case title banner with status badge, progress indicator, and optional header action.
  - `nes-stat-strip` — responsive strip of KPI / status tiles bound to live data.
  - `nes-evidence-card` — interactive card for evidence, case files, or playground entries with metadata, badge, link or action dispatch.
  - `nes-action-bar` — responsive row of NES action buttons dispatching typed Kido UI actions.
- **Preconfigured engine (`engine.ts`):** `createNesKidoEngine(...)` wires `cssVarsStyleAdapter`, `nesTheme`, and `createNesComponentRegistry()`.
- **Renderer (`NesKidoRenderer.svelte` + `NesKidoNode.svelte`):** Delegates built-in components and pure built-in subtrees directly to `@itio/kido-ui/svelte`'s `KidoNode`, renders NES domain components strictly with NES CSS theme tokens (`var(--surface)`, `var(--text)`, `var(--accent)`, etc. — zero hardcoded color literals).
- **Gating:** Trunk-based behind `feature:kido-ui-screens` (God-only by default in `policy@1.3.3`).

## Migrated Real Screens

1. **God Admin — Playgrounds & Runtime Overview (`#/playgrounds`):** Rendered by `GodPlaygroundsKido.svelte` from `src/modules/god/screens/playgrounds.ui.yaml` + `playgrounds.schema.yaml` with a live Kido UI YAML / Legacy toggle.
2. **Player Room — Case Dossier & Status (`overlay === 'kido-dossier'`):** Rendered by `PlayerDossierKido.svelte` from `src/modules/kido-ui-bridge/screens/player-dossier.ui.yaml` + `player-dossier.schema.yaml`, bound to live player save, solved cases, bag items, wallet, streak, achievements, and real NES actions.

## Changelog

| Version | Notes |
|---|---|
| `0.1.0` | Initial NES Kido UI bridge, 4 NES domain components, `createNesKidoEngine`, `NesKidoRenderer`, and real Player Case Dossier screen behind `feature:kido-ui-screens`. |
