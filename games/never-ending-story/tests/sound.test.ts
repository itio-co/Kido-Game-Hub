// sound module: pack registration, runtime overrides of BGM / SFX URLs, preference clamping + persistence,
// live BGM volume update, mute, and safe no-ops in Node / headless.
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');
const assert = {
  equal(a: unknown, b: unknown, m?: string) { if (a !== b) throw new Error((m ? m + ': ' : '') + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); },
  deepEqual(a: unknown, b: unknown, m?: string) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m ? m + ': ' : '') + x + ' !== ' + y); },
  ok(v: unknown, m?: string) { if (!v) throw new Error(m ?? 'expected truthy'); },
};
import {
  registerSoundPack, configureSoundPack, resetSoundPack, resolveSoundPack, playSfx, startBgm, stopBgm,
  setBgmVolume, setSfxVolume, setBgmEnabled, setSfxEnabled, toggleAllSound, getSoundPrefs, reloadSoundPrefs,
  clampVolume, normalizePrefs, bgmState, SOUND_PREFS_KEY, __resetSoundForTests,
} from '../src/modules/sound/engine.ts';

let failed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try { await fn(); console.log('ok ' + name); } catch (e) { failed++; console.error('FAIL ' + name + ': ' + (e as Error).message); }
}
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// ---- fakes ----
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
};

class FakeAudio {
  static instances: FakeAudio[] = [];
  static rejectPlay = false;
  src = '';
  volume = 1;
  loop = false;
  paused = true;
  ended = false;
  preload = '';
  currentTime = 0;
  plays = 0;
  constructor(src?: string) { if (src) this.src = src; FakeAudio.instances.push(this); }
  play(): Promise<void> { this.plays++; if (FakeAudio.rejectPlay) return Promise.reject(new Error('NotAllowedError')); this.paused = false; return Promise.resolve(); }
  pause(): void { this.paused = true; }
}

const pack = () => ({
  id: 'meawdoku',
  bgm: { url: 'audio/meawdoku/bgm-3-marimba-puzzle.mp3', loop: true },
  sfx: {
    place: { url: 'audio/meawdoku/cat-v2-1-place-cat.mp3' },
    markX: { url: 'audio/meawdoku/cat-v2-2-mark-x.mp3' },
    mistake: { url: 'audio/meawdoku/cat-v2-3-mistake.mp3' },
    win: { url: 'audio/meawdoku/cat-v2-4-win.mp3' },
  },
});
const tick = () => new Promise((r) => setTimeout(r, 0));

await test('manifest and public entry', () => {
  const mod = JSON.parse(read('../../src/modules/sound/module.json'));
  assert.equal(mod.id, 'sound');
  assert.equal(mod.version, '0.1.0');
  assert.deepEqual(mod.publicEntries, ['src/modules/sound/index.ts']);
  const idx = read('../../src/modules/sound/index.ts');
  for (const n of ['registerSoundPack', 'configureSoundPack', 'playSfx', 'startBgm', 'stopBgm', 'soundPrefs', 'SoundSettingsControls', 'SoundButton']) assert.ok(idx.includes(n), n);
});

await test('headless / Node: playback is a safe no-op', () => {
  __resetSoundForTests();
  registerSoundPack(pack());
  assert.equal(playSfx('place', 'meawdoku'), false, 'no Audio, no AudioContext');
  startBgm('meawdoku');
  stopBgm();
  assert.equal(playSfx('missing', 'meawdoku'), false);
  assert.equal(playSfx('place', 'nope'), false);
});

await test('pack registration and lookup', () => {
  __resetSoundForTests();
  registerSoundPack(pack());
  const p = resolveSoundPack('meawdoku')!;
  assert.equal(p.bgm!.url, 'audio/meawdoku/bgm-3-marimba-puzzle.mp3');
  assert.deepEqual(Object.keys(p.sfx!).sort(), ['markX', 'mistake', 'place', 'win']);
  assert.equal(resolveSoundPack('unknown'), null);
});

await test('runtime override swaps BGM and one SFX URL, null removes, reset restores', () => {
  __resetSoundForTests();
  registerSoundPack(pack());
  configureSoundPack('meawdoku', { bgm: { url: 'skin/other-bgm.mp3' }, sfx: { win: { url: 'skin/win.mp3' } } });
  let p = resolveSoundPack('meawdoku')!;
  assert.equal(p.bgm!.url, 'skin/other-bgm.mp3');
  assert.equal(p.bgm!.loop, true, 'loop kept from default');
  assert.equal(p.sfx!.win.url, 'skin/win.mp3');
  assert.equal(p.sfx!.place.url, 'audio/meawdoku/cat-v2-1-place-cat.mp3', 'other slots untouched');
  configureSoundPack('meawdoku', { sfx: { mistake: null } });
  p = resolveSoundPack('meawdoku')!;
  assert.equal(p.sfx!.mistake, undefined);
  assert.equal(p.bgm!.url, 'skin/other-bgm.mp3', 'earlier override kept');
  configureSoundPack('meawdoku', { bgm: null });
  assert.equal(resolveSoundPack('meawdoku')!.bgm, undefined);
  resetSoundPack('meawdoku');
  assert.deepEqual(resolveSoundPack('meawdoku'), { ...pack() });
  // registered default is not mutated by overrides
  configureSoundPack('meawdoku', { sfx: { place: { url: 'x.mp3' } } });
  resolveSoundPack('meawdoku')!.sfx!.place.url = 'mutated';
  resetSoundPack('meawdoku');
  assert.equal(resolveSoundPack('meawdoku')!.sfx!.place.url, 'audio/meawdoku/cat-v2-1-place-cat.mp3');
});

await test('volume clamping 0..1 and bad stored data', () => {
  assert.equal(clampVolume(-3, 0.5), 0);
  assert.equal(clampVolume(7, 0.5), 1);
  assert.equal(clampVolume(0.42, 0.5), 0.42);
  assert.equal(clampVolume('0.6', 0.5), 0.6);
  assert.equal(clampVolume('abc', 0.5), 0.5);
  assert.equal(clampVolume(NaN, 0.5), 0.5);
  assert.equal(clampVolume(undefined, 0.8), 0.8);
  assert.deepEqual(normalizePrefs(null), { bgmEnabled: true, sfxEnabled: true, bgmVolume: 0.35, sfxVolume: 0.8 });
  assert.deepEqual(normalizePrefs({ bgmVolume: 9, sfxVolume: -1, bgmEnabled: 'yes' }), { bgmEnabled: true, sfxEnabled: true, bgmVolume: 1, sfxVolume: 0 });
});

await test('preferences persist in localStorage and reload', () => {
  __resetSoundForTests();
  mem.clear();
  setBgmVolume(0.5);
  setSfxVolume(0.25);
  setBgmEnabled(false);
  const stored = JSON.parse(mem.get(SOUND_PREFS_KEY)!);
  assert.deepEqual(stored, { bgmEnabled: false, sfxEnabled: true, bgmVolume: 0.5, sfxVolume: 0.25 });
  setSfxVolume(4);
  assert.equal(getSoundPrefs().sfxVolume, 1, 'setter clamps');
  setBgmVolume(-2);
  assert.equal(getSoundPrefs().bgmVolume, 0, 'setter clamps low');
  mem.set(SOUND_PREFS_KEY, JSON.stringify({ bgmEnabled: true, sfxEnabled: false, bgmVolume: 0.2, sfxVolume: 0.9 }));
  assert.deepEqual(reloadSoundPrefs(), { bgmEnabled: true, sfxEnabled: false, bgmVolume: 0.2, sfxVolume: 0.9 });
  mem.set(SOUND_PREFS_KEY, '{broken');
  assert.deepEqual(reloadSoundPrefs(), { bgmEnabled: true, sfxEnabled: true, bgmVolume: 0.35, sfxVolume: 0.8 });
  mem.clear();
  reloadSoundPrefs();
});

await test('mute state persists and silences playback', async () => {
  __resetSoundForTests();
  (globalThis as unknown as { Audio: unknown }).Audio = FakeAudio;
  FakeAudio.instances = [];
  registerSoundPack(pack());
  assert.equal(playSfx('markX', 'meawdoku'), true);
  setSfxEnabled(false);
  assert.equal(playSfx('markX', 'meawdoku'), false, 'sfx off');
  assert.equal(JSON.parse(mem.get(SOUND_PREFS_KEY)!).sfxEnabled, false);
  setSfxEnabled(true);
  assert.equal(toggleAllSound(), false, 'quick mute turns all off');
  assert.equal(getSoundPrefs().bgmEnabled, false);
  assert.equal(playSfx('win', 'meawdoku'), false);
  assert.equal(toggleAllSound(), true);
  assert.equal(getSoundPrefs().bgmEnabled && getSoundPrefs().sfxEnabled, true);
});

await test('rapid overlapping SFX use separate voices', () => {
  __resetSoundForTests();
  (globalThis as unknown as { Audio: unknown }).Audio = FakeAudio;
  FakeAudio.instances = [];
  registerSoundPack(pack());
  for (let i = 0; i < 4; i++) assert.equal(playSfx('markX', 'meawdoku'), true);
  const voices = FakeAudio.instances.filter((a) => a.src.includes('mark-x'));
  assert.equal(voices.length, 4, 'one element per overlapping tap');
  assert.ok(voices.every((a) => !a.paused && a.plays === 1));
  assert.equal(voices[0].volume, 0.8, 'default sfx volume');
});

await test('BGM loops, live volume follows bgmVolume, disabling pauses it', async () => {
  __resetSoundForTests();
  (globalThis as unknown as { Audio: unknown }).Audio = FakeAudio;
  FakeAudio.instances = [];
  FakeAudio.rejectPlay = false;
  registerSoundPack(pack());
  startBgm('meawdoku');
  await tick();
  const el = FakeAudio.instances.find((a) => a.src.includes('marimba'))!;
  assert.ok(el, 'bgm element created');
  assert.equal(el.loop, true);
  assert.equal(el.paused, false);
  assert.equal(bgmState().wanted, true);
  setBgmVolume(0.6);
  assert.equal(el.volume, 0.6, 'live update');
  setBgmVolume(0.1);
  assert.equal(el.volume, 0.1, 'live update down');
  configureSoundPack('meawdoku', { bgm: { volume: 0.5 } });
  assert.equal(el.volume, 0.05, 'pack gain multiplies player volume');
  resetSoundPack('meawdoku');
  setBgmEnabled(false);
  assert.equal(el.paused, true, 'bgm off pauses');
  setBgmEnabled(true);
  await tick();
  assert.equal(el.paused, false, 'bgm on resumes');
  configureSoundPack('meawdoku', { bgm: { url: 'skin/new-bgm.mp3' } });
  assert.equal(el.src, 'skin/new-bgm.mp3', 'override swaps the playing BGM source');
  stopBgm();
  assert.equal(bgmState().wanted, false);
  assert.equal(el.paused, true);
  assert.equal(el.currentTime, 0);
});

await test('blocked autoplay does not throw', async () => {
  __resetSoundForTests();
  (globalThis as unknown as { Audio: unknown }).Audio = FakeAudio;
  FakeAudio.instances = [];
  FakeAudio.rejectPlay = true;
  registerSoundPack(pack());
  startBgm('meawdoku');
  await tick();
  assert.equal(bgmState().playing, false);
  FakeAudio.rejectPlay = false;
  stopBgm();
});

if (failed) { console.error(failed + ' failed'); process.exitCode = 1; } else console.log('sound: all ok');
