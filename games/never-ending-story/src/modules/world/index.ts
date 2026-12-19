/** Public entry of world: the shared world library (characters, places, props, styles) as YAML-LD, its validator and id helpers. Not used by gameplay. */
export { validateWorld, indexWorld, worldStats, regenList, coverage, canonOf, referencesOf, isCanonicalRef, timeOf, composeGeneration, viewFile, hasId, kindOf, hasFile, iri, hasErrors } from './validate.ts';
export { assetVisibility, splitAssets, strippedFromDist, PUBLIC_DIR, PRIVATE_KEY } from './publish.ts';
export type { PublishSplit, Visibility } from './publish.ts';
export { loadWorld, resolveContext, WORLD_DIRS } from './load.ts';
export { WORLD_SCHEMA, WORLD_ID, ENTITY_TYPES, TOP_KINDS, KIND_PREFIX, PROMPT_SOURCES, ASSET_TYPES, ASSET_ORIGINS } from './schema.ts';
export type { WorldIndex, WorldStats, RegenItem, CoverageRow, CoverageCell, CanonInfo, Entry, AssetEntry, PromptStatus } from './validate.ts';
export type { WorldFile, Issue, Node, Asset, Generation } from './schema.ts';
