/** Public entry of case-flow: case design YAML (nes-case/0.1) reader, validator and markdown generator. Not used by gameplay. */
export { parseYaml, YamlError } from './yaml.ts';
export { validateCase, validateMinigame, hasErrors } from './validate.ts';
export { generateCaseMarkdown, spliceGenerated, GEN_START, GEN_END } from './docs.ts';
export { CASE_SCHEMA, CASE_SCHEMAS, ACTION_TYPES, TIME_SLOTS, MINIGAME_SCHEMA, STEP_KINDS, HOTSPOT_KINDS, SCENE_KINDS, LONG_LINE_CHARS } from './schema.ts';
export type { CaseDoc, Step, Room, Scene, Chapter, Page, Hotspot, Line, Edge, Issue, Text, MinigameRef, Dialogue, Goal, TimeSlotDef, FlowActionRef } from './schema.ts';
