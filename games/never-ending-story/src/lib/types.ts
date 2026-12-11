import type { BooksState, BookmarkState } from '../modules/books/store.ts';
import type { ThemeId } from './themeIds';
import type { DockPrefs } from '../modules/dock/types';
import type { RoomDecorState } from './calendarDecor';
import type { EntityKind } from './catalog';

export type Vec3 = [number, number, number];

export type ShadowMode = 'cast' | 'receive' | 'both' | 'none';

export type Identity = {
  id: string;
  kind: EntityKind;
  title: string;
  titleEn?: string;
  slug: string;
};

export type CameraShot = { position: Vec3; target: Vec3; fov: number };

type Placed = { position: Vec3; rotation?: Vec3 };

export type BoxEntity = Identity &
  Placed & {
    kind: 'box';
    size: Vec3;
    color: string;
    shadow?: ShadowMode;
  };

export type FloorEntity = Identity & {
  kind: 'floor';
  position: Vec3;
  size: Vec3;
  colors: string[];
};

export type WindowEntity = Identity &
  Placed & {
    kind: 'window';
    size: [number, number];
    colors: {
      frame: string;
      glass: string;
      curtain: string;
      rod: string;
      sky: string;
      tree: string;
      sun: string;
    };
  };

export type DoorEntity = Identity &
  Placed & {
    kind: 'door';
    size: [number, number];
    colors: { frame: string; slab: string; panel: string; knob: string };
  };

export type BedEntity = Identity &
  Placed & {
    kind: 'bed';
    size: [number, number, number];
    colors: { wood: string; sheet: string; pillow: string; quilt: string[] };
  };

export type NightstandEntity = Identity &
  Placed & {
    kind: 'nightstand';
    size: [number, number, number];
    colors: { wood: string; top: string; knob: string };
  };

export type DeskEntity = Identity &
  Placed & {
    kind: 'desk';
    size: [number, number, number];
    colors: { top: string; leg: string; bezel: string; screen: string; key: string };
  };

export type BookEntity = Identity & {
  kind: 'book';
  color: string;
  width: number;
  height: number;
  depth: number;
  tilt?: number;
  pose?: 'upright' | 'flat';
  stackOn?: string;
};

export type ShelfRowEntity = Identity & {
  kind: 'shelf-row';
  y: number;
  gapEnd?: number;
  books: BookEntity[];
};

export type BookshelfEntity = Identity &
  Placed & {
    kind: 'bookshelf';
    size: [number, number, number];
    color: string;
    rows: ShelfRowEntity[];
  };

export type CalendarThemeEntity = Identity & {
  kind: 'calendar-theme';
  paper: string;
  ink: string;
  head: string;
  frame: string;
  art: string;
  unlock: { afterCase: string } | null;
  lockedHint?: string;
  /** Wall design id this skin matches (see lib/calendarDecor.ts). */
  wall?: string;
};

export type CalendarEntryEntity = Identity & {
  kind: 'calendar-entry';
  date: string;
  icon: string;
  type?: string;
  eventRef?: string;
};

export type CalendarEntity = Identity &
  Placed & {
    kind: 'calendar';
    size: [number, number];
    colors: { paper: string; head: string; ink: string };
    purpose: 'upcoming';
    theme: string;
    themeSwitch: boolean;
    month: string;
    monthLabel: string;
    today: string;
    entries: CalendarEntryEntity[];
    themes: CalendarThemeEntity[];
  };

export type RugEntity = Identity & {
  kind: 'rug';
  position: Vec3;
  size: [number, number];
  colors: { edge: string; fill: string; patches: string[] };
};

export type PlantEntity = Identity &
  Placed & {
    kind: 'plant';
    colors: { pot: string; soil: string; leaf: string };
  };

export type LampEntity = Identity &
  Placed & {
    kind: 'lamp';
    colors: { wood: string; shade: string };
  };

export type SceneObject =
  | BoxEntity
  | FloorEntity
  | WindowEntity
  | DoorEntity
  | BedEntity
  | NightstandEntity
  | DeskEntity
  | BookshelfEntity
  | CalendarEntity
  | RugEntity
  | PlantEntity
  | LampEntity;

export type Buildable = SceneObject | ShelfRowEntity | BookEntity;

export type HotspotAction = 'event-select' | 'practice' | 'calendar' | 'case-board' | 'storage' | 'books' | 'bookmark';

export type HitBox = { position: Vec3; size: Vec3 };

/** Percentage rect on the 2D backdrop (object-fit: cover), from the click-through prototype. */
export type ScreenRect = { left: number; top: number; width: number; height: number };

export type HotspotEntity = Identity & {
  kind: 'hotspot';
  action: HotspotAction;
  targetId: string;
  anchor: Vec3;
  hit: HitBox;
  screen: ScreenRect;
};

export type DecorSlotEntity = Identity & {
  kind: 'decor-slot';
  action: 'decor';
  targetId: string;
  emptyHint: string;
  anchor: Vec3;
  hit: HitBox;
  screen: ScreenRect;
};

export type PlayerRoom = Identity & {
  kind: 'room';
  /** 2D hub backdrop under public/img/ (hub runtime; 3D scene.ts kept but unused). */
  backdrop: string;
  camera: CameraShot;
  shots?: Record<string, CameraShot>;
  lighting: {
    ambient: { color: string; intensity: number };
    hemisphere: { sky: string; ground: string; intensity: number };
    sun: { color: string; intensity: number; position: Vec3 };
    fill: { color: string; intensity: number; position: Vec3 };
  };
  background: string;
  objects: SceneObject[];
  hotspots: Array<HotspotEntity | DecorSlotEntity>;
  hud: {
    backLabel: string;
    caseLabel: string;
    hintLabel: string;
    settingsLabel: string;
    hereToast: string;
    hintTarget: string;
    hintLines: [string, string];
  };
  onboarding: { title: string; body: string }[];
  screens: {
    eventSelect: { title: string; body: string; cardTitle: string; cardBody: string };
    practice: { title: string; body: string };
    caseBoard: { title: string; body: string };
  };
};

export type TextSize = 'sm' | 'md' | 'lg';

/** Player perception and preferences. Kept apart from shared case facts. */
export type PlayerProfile = {
  onboardingComplete: boolean;
  /** Home-entry prologue was shown (or skipped). */
  prologueSeen: boolean;
  textSize: TextSize;
  soundEnabled: boolean;
  /** Player UI language. Omitted in pre-0.7.5 saves; `readSave` then keeps `th`. */
  locale?: 'th' | 'en';
  /** How locale was chosen. Omitted on 0.7.5 writes. Settings sets `user`. */
  localeSource?: 'auto' | 'user' | 'legacy';
  calendarTheme: string | null;
  decor: Record<string, string | null>;
  /** What hangs on the player-room wall (calendar design, or taken down). */
  room: RoomDecorState;
  /** Player's room theme preference. Default console. Event-declared themes can override while an event is active. */
  uiTheme?: ThemeId;
  /** Side-panel layout preset and placements. */
  dock?: DockPrefs;
  /** Library cache (books@2.0.0). The server (D1) is the source of truth; see src/modules/books/store.ts. */
  books?: BooksState;
  /** Old Book Mark list (bookmark@1.x). Read once into `books`, then kept unchanged so a rollback still finds it. */
  bookmark?: BookmarkState;
  /** Minigame how-to rule ids this player has already seen, keyed by game id. */
  howtoSeen?: Record<string, string[]>;
};

/** What this player has learned. Not the case's objective facts. */
export type PlayerKnowledge = {
  evidence: string[];
  solvedCaseIds: string[];
  exploreHints: number;
};

/** Objective case facts. Empty on the hub; filled in later by story packs. */
export type CaseState = {
  facts: Record<string, boolean>;
};

export type NavContext = 'hub' | 'event' | 'practice';

export type FlowProgress = {
  evidence: string[];
  solved: boolean;
  deduced: boolean;
  reward: boolean;
  difficulty: string;
  played: string[];
  /** Gamification 1.1.0 first-clear achievements ('first-clear:<game>'). Permanent: kept across a replay, union-merged on a LINE merge. */
  achievements?: string[];
  seen: string[];
  levels: { cross: number[]; jig: number[]; slide: number[] };
  /** Player picked up the postcard/poster from the album. */
  poster: boolean;
  /** Case-01 fully finished (ending comic done / home). Enables replay skip. */
  caseDone: boolean;
  /** The case has been cleared at least once. Kept across a replay; skip-intro and the badge read this. */
  cleared?: boolean;
  /** Sync copy of the jigsaw gate. The button reads the evidence code, not this flag. A true flag without that evidence is cleared on load. */
  mapUnlocked?: boolean;
  /** Item ids in the bag. The case key is awarded when the deduction is solved, not as evidence. */
  bag?: string[];
  /** Keepable items stored in the player's room storage box. Survives a case replay. */
  storage?: string[];
  /** Keepable items obtained in the current event trip, still in the bag until homecoming. */
  tripLoot?: string[];
  /** Story puzzles won in this event run, e.g. 'crossword'. Reset on replay. */
  clearedPuzzles?: string[];

  /** Restored navigation after refresh. */
  nav?: {
    screen: string;
    history: string[];
    slot: 'yesterday' | 'afternoon' | 'now';
    page: number;
    talkSlug: string | null;
    context?: NavContext;
    /** 2+ = post-0.5.8 practice/event gate */
    schema?: number;
    practice?: boolean;
    lvGame?: 'cross' | 'jig' | 'slide';
    lvN?: number;
  };
};

export type SaveV1 = {
  version: 1;
  player: PlayerProfile;
  knowledge: PlayerKnowledge;
  caseState: CaseState;
  flow: FlowProgress;
};
