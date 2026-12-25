/**
 * sound: central configurable audio (BGM + SFX packs) with persisted player volume preferences.
 * Games register a pack as data and call playSfx / startBgm; skins override URLs with configureSoundPack.
 */
export {
  DEFAULT_SOUND_PREFS, SOUND_PREFS_KEY,
  registerSoundPack, unregisterSoundPack, configureSoundPack, resetSoundPack, resolveSoundPack, listSoundPacks,
  setActiveSoundPack, getActiveSoundPack, preloadSoundPack,
  playSfx, startBgm, stopBgm, pauseBgm, resumeBgm, unlockAudio, bgmState,
  soundPrefs, getSoundPrefs, reloadSoundPrefs,
  setBgmVolume, setSfxVolume, setBgmEnabled, setSfxEnabled, setAllSoundEnabled, toggleAllSound,
  clampVolume, normalizePrefs,
  type SoundClip, type SoundBgm, type SoundPackConfig, type SoundPackOverride, type SoundPrefs,
} from './engine.ts';
export { default as SoundSettingsControls } from './SoundSettingsControls.svelte';
export { default as SoundButton } from './SoundButton.svelte';
