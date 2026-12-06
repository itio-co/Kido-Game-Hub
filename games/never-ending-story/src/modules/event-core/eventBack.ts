/** Screens where the event owns a bottom-right in-scene back (zoom out / previous room). */
export const EVENT_SCENE_BACK_SCREENS = [
  'cutscene',
  'difficulty',
  'ending-comic',
  'house-map',
  'living-room',
  'study',
  'kitchen',
  'kitchen-close',
  'table',
  'tray',
  'grandma',
  'uncle',
  'star-box',
  'notebook',
  'case-board',
  'album',
] as const;

export type EventSceneBackScreen = (typeof EVENT_SCENE_BACK_SCREENS)[number];

const SCREEN_SET = new Set<string>(EVENT_SCENE_BACK_SCREENS);

/** True when this screen should use the event back, not the shared status-bar back. */
export function isEventSceneBackScreen(screen: string): boolean {
  return SCREEN_SET.has(screen);
}

export type EventSceneBackInput = {
  screen: string;
  talk?: boolean;
  overlay?: string | null;
  leaveConfirm?: boolean;
  winResult?: boolean;
  note?: boolean;
  eggReveal?: boolean;
};

/**
 * Show the event's own back control. Hidden while a dialogue, sheet, leave
 * confirm, note, egg, or win dialog is open — those surfaces already have
 * their own dismiss control (e.g. ปิด).
 */
export function showEventSceneBack(input: EventSceneBackInput): boolean {
  if (!isEventSceneBackScreen(input.screen)) return false;
  if (input.talk || input.leaveConfirm || input.winResult || input.note || input.eggReveal) return false;
  if (input.overlay) return false;
  return true;
}
