/** Public entry of the event framework. Story content (event-01) sits on top of this. */
export { default as FlowView } from './FlowView.svelte';
export { default as ComicPanel } from './ComicPanel.svelte';
export type { ComicLine } from './ComicPanel.svelte';
export type { FaceMask } from './bubbleLayout';
export { loadFlow, imageUrl } from './loadFlow';
export { createFlow } from './session.svelte';
export type { FlowSession } from './session.svelte';
export {
  eventProgressBody,
  houseMapGate,
  allowHouseMapTravel,
  houseMapUnlocked,
  mapUnlockNeedsPersist,
  registerHouseMapGate,
  showHouseMapButton,
  type EventProgressBody,
  type HouseMapFlow,
} from './progress';
export { endingIdFor, primaryEventId } from './story';
export { registerEventOpener } from './opener.ts';
export type { CaseFlow, FlowEvent, FlowScene, FlowSpot, ScreenId } from './types';
export { default as ImageScene } from './ImageScene.svelte';

export { default as NotebookPanel } from './NotebookPanel.svelte';
export { default as HelperPanel } from './HelperPanel.svelte';
export { default as MapPanel } from './MapPanel.svelte';

export { isEventSceneBackScreen, showEventSceneBack, EVENT_SCENE_BACK_SCREENS } from './eventBack.ts';
