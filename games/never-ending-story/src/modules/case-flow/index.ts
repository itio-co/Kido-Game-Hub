/** Public entry of case-flow: case design YAML (nes-case/0.1) reader, validator and markdown generator. Not used by gameplay. */
export { parseYaml, YamlError } from './yaml.ts';
export { validateCase, validateMinigame, hasErrors } from './validate.ts';
export { generateCaseMarkdown, spliceGenerated, GEN_START, GEN_END } from './docs.ts';
export { CASE_SCHEMA, MINIGAME_SCHEMA, STEP_KINDS, HOTSPOT_KINDS, LONG_LINE_CHARS } from './schema.ts';
export type { CaseDoc, Step, Room, Edge, Issue, Text } from './schema.ts';
