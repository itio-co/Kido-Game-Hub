/**
 * Meawdoku sound pack (data for the central `sound` module).
 * Files live under public/audio/meawdoku/ and are resolved with assetUrl so they work at the dev root and under /never/.
 * A skin can swap any URL later with configureSoundPack('meawdoku', { bgm: { url }, sfx: { win: { url } } }).
 */
import { assetUrl } from '../../lib/assetUrl.ts';
import { registerSoundPack, setActiveSoundPack, preloadSoundPack } from '../sound';

export const MEAWDOKU_SOUND_PACK = 'meawdoku';
export type MeawdokuSfx = 'place' | 'markX' | 'mistake' | 'win';

let registered = false;
export function registerMeawdokuSounds(): void {
  if (!registered) {
    registered = true;
    registerSoundPack({
      id: MEAWDOKU_SOUND_PACK,
      bgm: { url: assetUrl('audio/meawdoku/bgm-3-marimba-puzzle.mp3'), volume: 1, loop: true },
      sfx: {
        place: { url: assetUrl('audio/meawdoku/cat-v2-1-place-cat.mp3') },
        markX: { url: assetUrl('audio/meawdoku/cat-v2-2-mark-x.mp3') },
        mistake: { url: assetUrl('audio/meawdoku/cat-v2-3-mistake.mp3') },
        win: { url: assetUrl('audio/meawdoku/cat-v2-4-win.mp3') },
      },
    });
    preloadSoundPack(MEAWDOKU_SOUND_PACK);
  }
  setActiveSoundPack(MEAWDOKU_SOUND_PACK);
}
