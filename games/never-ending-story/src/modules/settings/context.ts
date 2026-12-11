/**
 * In-game God settings context (module `settings`). App.svelte provides it so a lab header or the practice list
 * can open that game's settings sheet without each game talking to the API. Missing context = hidden (players, tests).
 */
import { getContext, setContext } from 'svelte';

export type SettingsRequest = <T = Record<string, unknown>>(path: string, init?: RequestInit) => Promise<T>;
export type GodSettingsCtx = {
  visible: boolean;
  canWrite: boolean;
  request: SettingsRequest;
  open: (owner: string) => void;
  onFlash: (msg: string) => void;
  errorCode: (e: unknown) => string | null;
};

const KEY = 'nes.settings.god';
export const setGodSettingsCtx = (ctx: GodSettingsCtx): void => { setContext(KEY, ctx); };
export const getGodSettingsCtx = (): GodSettingsCtx | undefined => getContext<GodSettingsCtx | undefined>(KEY);
