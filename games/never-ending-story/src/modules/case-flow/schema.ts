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
/** A room of the case: a link to a room of the world library (place: title, floor, plan position). Without place the room carries its own title (legacy). Rooms hold no hotspots and no picture: those belong to scenes. */
export type Room = { id: string; place?: string; title?: Text; floor?: number; map?: { x: number; y: number }; locked?: unknown };
/** A scene the player looks at outside the step flow: the free-roam screen of a room (kind explore). view is its picture (a world view of the room); hotspots are tapped on that picture (x/y percent of it). Doors lead to a room, i.e. to that room's explore scene. */
export const SCENE_KINDS = ['explore'] as const;
export type Scene = { id: string; kind: (typeof SCENE_KINDS)[number]; room: string; view: string; hotspots?: Hotspot[] };
/** A chapter groups steps in play order (one section of the flow editor canvas). Every step belongs to exactly one chapter. */
export type Chapter = { id: string; title: Text; steps: string[] };
export type Page = { id: string; kind?: string; room?: string; toRoom?: string; image?: string; hud?: Text; lines?: Line[]; action?: { label: Text }; shot?: string; hotspots?: Hotspot[] };
export type Step = {
  id: string; title: Text; room: string | null; kind: StepKind;
  image?: string; hud?: Text; lines?: Line[]; action?: { label: Text }; pages?: Page[]; shot?: string;
  /** Hotspots on this step's own picture (x/y percent of it). Hotspots are bound to the frame that shows them, never to a room. */
  hotspots?: Hotspot[];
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
  scenes?: Scene[];
  chapters?: Chapter[];
  steps: Step[];
  edges: Edge[];
  deduction?: { unlockWhen?: string[]; digits?: { n: number; from: string }[]; onSolve?: { goto?: string } };
  twist?: null | { setup?: string; reveal?: string };
};

/** Characters of Thai/English text above which a dialogue line is flagged as too long (editor warning). */
export const LONG_LINE_CHARS = 60;

export type Issue = { level: 'error' | 'warning'; path: string; message: string };
