/**
 * nes-case/0.1 — the case design as structured data (authoring source for the flow editor).
 * Pure types and constants, no UI. The game does not read this yet (slice 1).
 */
export const CASE_SCHEMA = 'nes-case/0.1';
export const MINIGAME_SCHEMA = 'nes-minigame/0.1';

export type Text = { th: string; en?: string };

export const STEP_KINDS = ['dialogue', 'comic', 'inspect', 'input', 'minigame', 'walk', 'card', 'choice', 'end'] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export const HOTSPOT_KINDS = ['door', 'object', 'clue'] as const;

export type Line = { who: string; text: Text };
export type Hotspot = { id: string; kind: (typeof HOTSPOT_KINDS)[number]; x: number; y: number; to?: string; label?: Text; action?: unknown };
/** A room of the case. With place (a room id of the world library) the title, floor, plan position and picture come from the library; view picks the variant and camera angle. Without place the room carries its own title and image (legacy). */
export type Room = { id: string; place?: string; view?: string; title?: Text; floor?: number; image?: string | null; map?: { x: number; y: number }; locked?: unknown; hotspots: Hotspot[] };
export type Page = { id: string; kind?: string; room?: string; toRoom?: string; image?: string; hud?: Text; lines?: Line[]; action?: { label: Text } };
export type Step = {
  id: string; title: Text; room: string | null; kind: StepKind;
  image?: string; hud?: Text; lines?: Line[]; action?: { label: Text }; pages?: Page[];
  gives?: string[]; sets?: string[]; requires?: string[];
  minigame?: string; onFailBack?: string;
};
export type Edge = { from: string; to: string; when: string };
export type MinigameRef = { id: string; gdp?: string; module: string; playedAtStep?: string; inputs?: Record<string, unknown>; outputs?: Record<string, unknown>; reads?: string[]; produces?: string[] };
export type Clue = { id: string; title: string | Text; foundAt?: string };
export type Flag = { id: string; set?: string };

export type CaseDoc = {
  schema: typeof CASE_SCHEMA;
  case: { id: string; title: Text; [k: string]: unknown };
  /** id is the speaker id used by lines; ref points to a character of the world library (name and look live there). */
  characters?: { id: string; ref?: string; name?: Text }[];
  questions?: { id: string; prompt: Text; solvedBy?: string[]; revealedBy?: string; reveals?: string }[];
  flags?: Flag[];
  clues?: Clue[];
  minigames?: MinigameRef[];
  rooms: Room[];
  steps: Step[];
  edges: Edge[];
  deduction?: { unlockWhen?: string[]; digits?: { n: number; from: string }[]; onSolve?: { goto?: string } };
  twist?: null | { setup?: string; reveal?: string };
};

/** Characters of Thai/English text above which a dialogue line is flagged as too long (editor warning). */
export const LONG_LINE_CHARS = 60;

export type Issue = { level: 'error' | 'warning'; path: string; message: string };
