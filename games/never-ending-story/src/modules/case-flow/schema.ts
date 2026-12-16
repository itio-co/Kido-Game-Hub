/**
 * nes-case/0.1 — the case design as structured data (authoring source for the flow editor).
 * Pure types and constants, no UI. The game does not read this yet (slice 1).
 */
/** Newest schema this validator writes/knows. 0.1 files (case02.yaml) stay valid. */
export const CASE_SCHEMA = 'nes-case/0.2';
/** Schemas the validator accepts. 0.2 adds time-slot scenes, goals, dialogues, special hotspot actions and cross-event links (Case 01). */
export const CASE_SCHEMAS = ['nes-case/0.1', 'nes-case/0.2'] as const;
export const MINIGAME_SCHEMA = 'nes-minigame/0.1';

export type Text = { th: string; en?: string };

export const STEP_KINDS = ['dialogue', 'comic', 'inspect', 'input', 'minigame', 'walk', 'card', 'choice', 'end'] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export const HOTSPOT_KINDS = ['door', 'object', 'clue'] as const;

export type Line = { who: string; text: Text };
/** Actions a Case 01 hotspot or dialogue choice can run (the FlowAction types of public/data/case-flow.json, plus minigame/open-event). */
export const ACTION_TYPES = ['go', 'toast', 'locked', 'floor', 'evidence', 'dialogue', 'lines', 'inspect-note', 'clock', 'calendar', 'minigame', 'box-lock', 'home', 'take-poster', 'show-photo', 'ending-comic', 'egg-fan', 'open-event'] as const;
export type FlowActionRef = { type: (typeof ACTION_TYPES)[number]; [k: string]: unknown };
export const TIME_SLOTS = ['now', 'afternoon', 'yesterday'] as const;
export type TimeSlot = (typeof TIME_SLOTS)[number];
export type Hotspot = {
  id: string; kind: (typeof HOTSPOT_KINDS)[number]; x: number; y: number; to?: string; label?: Text; action?: unknown;
  /** 0.2: time slot the hotspot belongs to (Case 01 time travel). */ when?: 'always' | TimeSlot;
  /** 0.2: evidence that marks the hotspot done. */ doneEvidence?: string | null;
  /** 0.2: feature flag that shows / hides the hotspot. */ flag?: string; unlessFlag?: string;
  /** 0.2: cross-event link, e.g. case-02; the editor links to ?event=<toEvent>. */ toEvent?: string;
};
/** A room of the case: a link to a room of the world library (place: title, floor, plan position). Without place the room carries its own title (legacy). Rooms hold no hotspots and no picture: those belong to scenes. */
export type Room = { id: string; place?: string; title?: Text; floor?: number; map?: { x: number; y: number }; locked?: unknown };
/** A scene the player looks at outside the step flow: the free-roam screen of a room (kind explore). view is its picture (a world view of the room); hotspots are tapped on that picture (x/y percent of it). Doors lead to a room, i.e. to that room's explore scene. */
export const SCENE_KINDS = ['explore'] as const;
export type Scene = {
  id: string; kind: (typeof SCENE_KINDS)[number]; room: string; view: string; hotspots?: Hotspot[];
  /** 0.2: frame title (defaults to the room name). */ title?: Text;
  /** 0.2: runtime screen id of public/data/case-flow.json. */ screen?: string;
  /** 0.2: time slot of this frame; a room may have one frame per time slot (and close-up screens). */ time?: TimeSlot;
  /** 0.2: floor of a multi-floor map frame. */ floor?: 1 | 2;
  shot?: string;
  enter?: string; enterWhenSolved?: string;
};
/** 0.2: a Case 01 dialogue (public/data/case-flow.json dialogues[]). */
export type Dialogue = { id: string; who?: string; speaker?: Text; text: Text; choices?: { id: string; label: Text; next?: string; action?: FlowActionRef }[] };
/** 0.2: a hint goal (case-flow.json goals[]). doneWhen lists clue:/flag: tokens that finish it. */
export type Goal = { id: string; title: Text; room?: Text; object?: Text; screen?: string; doneWhen?: string[] };
/** 0.2: a time-travel slot (case-flow.json slots[]). */
export type TimeSlotDef = { id: TimeSlot; part?: 'hour' | 'day'; title: Text; unlockBy?: string[] };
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
  /** 0.2 */
  timeSlots?: TimeSlotDef[];
  dialogues?: Dialogue[];
  goals?: Goal[];
  chapters?: Chapter[];
  steps: Step[];
  edges: Edge[];
  deduction?: { unlockWhen?: string[]; digits?: { n: number; from: string }[]; onSolve?: { goto?: string } };
  twist?: null | { setup?: string; reveal?: string };
};

/** Characters of Thai/English text above which a dialogue line is flagged as too long (editor warning). */
export const LONG_LINE_CHARS = 60;

export type Issue = { level: 'error' | 'warning'; path: string; message: string };
