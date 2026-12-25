/**
 * sound: central, configurable audio for every NES game.
 *
 * A game registers a data pack ({ id, bgm, sfx slots }) and then calls playSfx(slot) / startBgm(id).
 * Runtime overrides (configureSoundPack) can swap the BGM or any SFX URL without touching game code,
 * so a white-label skin or God Studio can re-theme the audio later.
 *
 * Player preferences (BGM / SFX on-off and volume) live in localStorage through the app storage adapter.
 * Every call is a safe no-op in Node / headless / when audio is blocked: nothing here throws.
 */
import { writable, type Readable } from 'svelte/store';
import { appStorage } from '../../lib/deployment.ts';

export interface SoundClip {
  url: string;
  /** Clip gain 0..1, multiplied by the player's SFX volume. Default 1. */
  volume?: number;
}
export interface SoundBgm {
  url: string;
  /** Track gain 0..1, multiplied by the player's BGM volume. Default 1. */
  volume?: number;
  /** Default true. */
  loop?: boolean;
}
export interface SoundPackConfig {
  id: string;
  bgm?: SoundBgm;
  sfx?: Record<string, SoundClip>;
}
/** Partial override. `bgm: null` removes the BGM; an sfx slot set to `null` removes that slot. */
export interface SoundPackOverride {
  bgm?: Partial<SoundBgm> | null;
  sfx?: Record<string, Partial<SoundClip> | null>;
}

export interface SoundPrefs {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  /** Player BGM level 0..1. */
  bgmVolume: number;
  /** Player SFX level 0..1. */
  sfxVolume: number;
}

export const SOUND_PREFS_KEY = 'nes.sound.prefs.v1';
export const DEFAULT_SOUND_PREFS: Readonly<SoundPrefs> = Object.freeze({
  bgmEnabled: true,
  sfxEnabled: true,
  bgmVolume: 0.35,
  sfxVolume: 0.8,
});

/** Clamp to 0..1; non-numbers fall back to `fallback`. */
export function clampVolume(value: unknown, fallback: number): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
}

/** Field-by-field validation: bad stored fields fall back to defaults, never throws. */
export function normalizePrefs(raw: unknown): SoundPrefs {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    bgmEnabled: typeof o.bgmEnabled === 'boolean' ? o.bgmEnabled : DEFAULT_SOUND_PREFS.bgmEnabled,
    sfxEnabled: typeof o.sfxEnabled === 'boolean' ? o.sfxEnabled : DEFAULT_SOUND_PREFS.sfxEnabled,
    bgmVolume: clampVolume(o.bgmVolume, DEFAULT_SOUND_PREFS.bgmVolume),
    sfxVolume: clampVolume(o.sfxVolume, DEFAULT_SOUND_PREFS.sfxVolume),
  };
}

function storage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return appStorage;
  } catch {
    return null;
  }
}

function loadPrefs(): SoundPrefs {
  try {
    const raw = storage()?.getItem(SOUND_PREFS_KEY);
    return raw ? normalizePrefs(JSON.parse(raw)) : { ...DEFAULT_SOUND_PREFS };
  } catch {
    return { ...DEFAULT_SOUND_PREFS };
  }
}

let prefs: SoundPrefs = loadPrefs();
const prefsStore = writable<SoundPrefs>(prefs);
/** Reactive player preferences for HUD buttons and settings controls. */
export const soundPrefs: Readable<SoundPrefs> = { subscribe: prefsStore.subscribe };
export function getSoundPrefs(): SoundPrefs {
  return { ...prefs };
}

function savePrefs(next: SoundPrefs): void {
  prefs = next;
  prefsStore.set({ ...prefs });
  try { storage()?.setItem(SOUND_PREFS_KEY, JSON.stringify(prefs)); } catch { /* storage blocked; keep in memory */ }
}

/** Re-read preferences from storage (e.g. after another tab changed them). */
export function reloadSoundPrefs(): SoundPrefs {
  prefs = loadPrefs();
  prefsStore.set({ ...prefs });
  applyBgmVolume(true);
  return getSoundPrefs();
}

// ---------------------------------------------------------------- packs

const packs = new Map<string, SoundPackConfig>();
const overrides = new Map<string, SoundPackOverride>();

function clonePack(p: SoundPackConfig): SoundPackConfig {
  const sfx: Record<string, SoundClip> = {};
  for (const [k, v] of Object.entries(p.sfx ?? {})) if (v && typeof v.url === 'string') sfx[k] = { ...v };
  return { id: p.id, ...(p.bgm && typeof p.bgm.url === 'string' ? { bgm: { ...p.bgm } } : {}), sfx };
}

/** Register (or replace) a default pack. */
export function registerSoundPack(pack: SoundPackConfig): void {
  if (!pack || typeof pack.id !== 'string' || !pack.id) return;
  packs.set(pack.id, clonePack(pack));
  if (bgm.packId === pack.id) refreshBgmSource();
}

export function unregisterSoundPack(id: string): void {
  packs.delete(id);
  overrides.delete(id);
}

/** Merge a runtime override into a pack (later overrides merge on top of earlier ones). */
export function configureSoundPack(id: string, override: SoundPackOverride): void {
  if (typeof id !== 'string' || !id || !override || typeof override !== 'object') return;
  const prev = overrides.get(id) ?? {};
  const next: SoundPackOverride = { ...prev };
  if (override.bgm === null) next.bgm = null;
  else if (override.bgm) next.bgm = { ...(prev.bgm ?? {}), ...override.bgm };
  if (override.sfx) {
    next.sfx = { ...(prev.sfx ?? {}) };
    for (const [k, v] of Object.entries(override.sfx)) next.sfx[k] = v === null ? null : { ...(prev.sfx?.[k] ?? {}), ...v };
  }
  overrides.set(id, next);
  if (bgm.packId === id) refreshBgmSource();
}

/** Drop runtime overrides for a pack (back to the registered default). */
export function resetSoundPack(id: string): void {
  overrides.delete(id);
  if (bgm.packId === id) refreshBgmSource();
}

/** The effective pack: registered default + runtime override. Null when unknown. */
export function resolveSoundPack(id: string): SoundPackConfig | null {
  const base = packs.get(id);
  const ov = overrides.get(id);
  if (!base && !ov) return null;
  const out: SoundPackConfig = base ? clonePack(base) : { id, sfx: {} };
  if (ov) {
    if (ov.bgm === null) delete out.bgm;
    else if (ov.bgm) {
      const url = ov.bgm.url ?? out.bgm?.url;
      if (typeof url === 'string' && url) out.bgm = { ...(out.bgm ?? {}), ...ov.bgm, url };
    }
    for (const [k, v] of Object.entries(ov.sfx ?? {})) {
      if (v === null) { delete out.sfx![k]; continue; }
      const url = v.url ?? out.sfx![k]?.url;
      if (typeof url === 'string' && url) out.sfx![k] = { ...(out.sfx![k] ?? {}), ...v, url };
    }
  }
  return out;
}

export function listSoundPacks(): string[] {
  return [...new Set([...packs.keys(), ...overrides.keys()])];
}

// ---------------------------------------------------------------- environment

type AudioLike = HTMLAudioElement;
function audioCtor(): (new (src?: string) => AudioLike) | null {
  const A = (globalThis as { Audio?: new (src?: string) => AudioLike }).Audio;
  return typeof A === 'function' ? A : null;
}
function hasDom(): boolean {
  return typeof document !== 'undefined' && typeof window !== 'undefined';
}

// ---------------------------------------------------------------- SFX

let ctx: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const elements = new Map<string, AudioLike[]>();
const MAX_CLONES = 6;

function audioContext(): AudioContext | null {
  if (ctx) return ctx;
  const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const AC = g.AudioContext ?? g.webkitAudioContext;
  if (typeof AC !== 'function') return null;
  try {
    ctx = new AC({ latencyHint: 'interactive' });
  } catch {
    ctx = null;
  }
  return ctx;
}

function loadBuffer(url: string): Promise<AudioBuffer | null> {
  let p = buffers.get(url);
  if (p) return p;
  const c = audioContext();
  if (!c || typeof fetch !== 'function') return Promise.resolve(null);
  p = fetch(url)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('http ' + r.status))))
    .then((bytes) => c.decodeAudioData(bytes))
    .catch(() => null);
  buffers.set(url, p);
  return p;
}

/** Warm the SFX buffers (and the BGM file) of a pack so the first tap is not late. */
export function preloadSoundPack(id: string): void {
  try {
    const pack = resolveSoundPack(id);
    if (!pack) return;
    for (const clip of Object.values(pack.sfx ?? {})) void loadBuffer(clip.url);
    const A = audioCtor();
    if (pack.bgm && A) {
      try { const a = new A(pack.bgm.url); a.preload = 'auto'; } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

function playElement(url: string, volume: number): void {
  const A = audioCtor();
  if (!A) return;
  try {
    let pool = elements.get(url);
    if (!pool) { pool = []; elements.set(url, pool); }
    let el = pool.find((a) => a.paused || a.ended);
    if (!el) {
      if (pool.length >= MAX_CLONES) el = pool[0];
      else { el = new A(url); el.preload = 'auto'; pool.push(el); }
    }
    try { el.currentTime = 0; } catch { /* not loaded yet */ }
    el.volume = volume;
    const p = el.play();
    if (p && typeof p.catch === 'function') p.catch(() => undefined);
  } catch { /* ignore */ }
}

function playBufferNow(c: AudioContext, buf: AudioBuffer, volume: number): void {
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = volume;
  src.connect(g);
  g.connect(c.destination);
  src.start(0);
  src.onended = () => { try { g.disconnect(); } catch { /* gone */ } };
}

let activePack: string | null = null;
/** Pack used when playSfx / startBgm are called without a pack id. */
export function setActiveSoundPack(id: string | null): void {
  activePack = id;
}
export function getActiveSoundPack(): string | null {
  return activePack;
}

/**
 * Play one SFX slot. Overlapping calls each start their own voice, so rapid taps never cut each other off.
 * No-op when SFX are off, the player volume is 0, the slot or pack is missing, or audio is unavailable.
 */
export function playSfx(slot: string, packId?: string): boolean {
  try {
    unlockAudio();
    if (!prefs.sfxEnabled || prefs.sfxVolume <= 0) return false;
    const id = packId ?? activePack;
    if (!id) return false;
    const clip = resolveSoundPack(id)?.sfx?.[slot];
    if (!clip) return false;
    const volume = clampVolume(prefs.sfxVolume * clampVolume(clip.volume, 1), 0);
    if (volume <= 0) return false;
    const c = audioContext();
    if (c) {
      if (c.state === 'suspended') void c.resume().catch(() => undefined);
      const cached = buffers.get(clip.url);
      if (cached) {
        void cached.then((buf) => { if (buf) { try { playBufferNow(c, buf, volume); } catch { /* ignore */ } } else playElement(clip.url, volume); });
        return true;
      }
      // Not decoded yet: play through an element now (no first-tap silence) and decode for next time.
      playElement(clip.url, volume);
      void loadBuffer(clip.url);
      return true;
    }
    if (!audioCtor()) return false;
    playElement(clip.url, volume);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- BGM

interface BgmState {
  packId: string | null;
  el: AudioLike | null;
  url: string | null;
  /** startBgm was called and stopBgm has not been called since. */
  wanted: boolean;
  pausedByCaller: boolean;
  hidden: boolean;
  blocked: boolean;
  fade: number | null;
}
const bgm: BgmState = { packId: null, el: null, url: null, wanted: false, pausedByCaller: false, hidden: false, blocked: false, fade: null };

function bgmTargetVolume(): number {
  const pack = bgm.packId ? resolveSoundPack(bgm.packId) : null;
  if (!pack?.bgm || !prefs.bgmEnabled) return 0;
  return clampVolume(prefs.bgmVolume * clampVolume(pack.bgm.volume, 1), 0);
}

function cancelFade(): void {
  if (bgm.fade !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(bgm.fade);
  bgm.fade = null;
}

/** Move the live BGM element toward `target`. Smooth when animation frames exist, immediate otherwise. */
function rampBgm(target: number, ms: number, done?: () => void): void {
  const el = bgm.el;
  if (!el) { done?.(); return; }
  cancelFade();
  const from = el.volume;
  if (ms <= 0 || typeof requestAnimationFrame !== 'function' || Math.abs(from - target) < 0.005) {
    try { el.volume = target; } catch { /* ignore */ }
    done?.();
    return;
  }
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const step = (): void => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const k = Math.min(1, (now - t0) / ms);
    try { el.volume = clampVolume(from + (target - from) * k, target); } catch { /* ignore */ }
    if (k < 1) bgm.fade = requestAnimationFrame(step);
    else { bgm.fade = null; done?.(); }
  };
  bgm.fade = requestAnimationFrame(step);
}

function applyBgmVolume(smooth = true): void {
  if (!bgm.el || bgm.el.paused) return;
  rampBgm(bgmTargetVolume(), smooth ? 120 : 0);
}

function ensureBgmElement(pack: SoundPackConfig): AudioLike | null {
  const A = audioCtor();
  if (!A || !pack.bgm) return null;
  if (!bgm.el) {
    try { bgm.el = new A(); } catch { return null; }
    bgm.el.preload = 'auto';
  }
  if (bgm.url !== pack.bgm.url) {
    try { bgm.el.src = pack.bgm.url; } catch { /* ignore */ }
    bgm.url = pack.bgm.url;
  }
  bgm.el.loop = pack.bgm.loop !== false;
  return bgm.el;
}

function refreshBgmSource(): void {
  if (!bgm.wanted || !bgm.packId) return;
  const pack = resolveSoundPack(bgm.packId);
  if (!pack?.bgm) { try { bgm.el?.pause(); } catch { /* ignore */ } return; }
  const before = bgm.url;
  ensureBgmElement(pack);
  if (before !== bgm.url) tryPlayBgm();
  else applyBgmVolume();
}

function tryPlayBgm(): void {
  if (!bgm.wanted || bgm.pausedByCaller || bgm.hidden || !prefs.bgmEnabled) return;
  const pack = bgm.packId ? resolveSoundPack(bgm.packId) : null;
  if (!pack?.bgm) return;
  const el = ensureBgmElement(pack);
  if (!el) return;
  try {
    cancelFade();
    el.volume = 0;
    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(() => { bgm.blocked = false; rampBgm(bgmTargetVolume(), 600); }).catch(() => { bgm.blocked = true; armUnlock(); });
    } else {
      rampBgm(bgmTargetVolume(), 600);
    }
  } catch {
    bgm.blocked = true;
    armUnlock();
  }
}

let unlockArmed = false;
function onFirstGesture(): void {
  unlockArmed = false;
  removeGestureListeners();
  unlockAudio();
}
function gestureTargets(): EventTarget[] {
  if (!hasDom()) return [];
  return [document];
}
function removeGestureListeners(): void {
  for (const t of gestureTargets()) {
    t.removeEventListener('pointerdown', onFirstGesture, true);
    t.removeEventListener('keydown', onFirstGesture, true);
    t.removeEventListener('touchend', onFirstGesture, true);
  }
}
function armUnlock(): void {
  if (unlockArmed || !hasDom()) return;
  unlockArmed = true;
  for (const t of gestureTargets()) {
    t.addEventListener('pointerdown', onFirstGesture, true);
    t.addEventListener('keydown', onFirstGesture, true);
    t.addEventListener('touchend', onFirstGesture, true);
  }
}

/** Call from any user gesture: resumes the audio context and retries a BGM start that autoplay blocked. */
export function unlockAudio(): void {
  try {
    const c = ctx;
    if (c && c.state === 'suspended') void c.resume().catch(() => undefined);
    if (bgm.wanted && bgm.el?.paused !== false && !bgm.pausedByCaller && !bgm.hidden && prefs.bgmEnabled) {
      if (bgm.blocked || !bgm.el || bgm.el.paused) tryPlayBgm();
    }
  } catch { /* ignore */ }
}

let visibilityBound = false;
function onVisibility(): void {
  bgm.hidden = document.visibilityState === 'hidden';
  if (!bgm.wanted || !bgm.el) return;
  if (bgm.hidden) { cancelFade(); try { bgm.el.pause(); } catch { /* ignore */ } }
  else tryPlayBgm();
}
function bindVisibility(): void {
  if (visibilityBound || !hasDom()) return;
  visibilityBound = true;
  document.addEventListener('visibilitychange', onVisibility);
}

/**
 * Start (or switch to) a pack's looping BGM at the player's BGM volume.
 * If the browser blocks autoplay, it starts on the first tap / key press instead.
 */
export function startBgm(packId?: string): void {
  try {
    const id = packId ?? activePack;
    if (!id) return;
    if (bgm.wanted && bgm.packId === id && bgm.el && !bgm.el.paused) return;
    bgm.packId = id;
    bgm.wanted = true;
    bgm.pausedByCaller = false;
    bindVisibility();
    if (hasDom()) bgm.hidden = document.visibilityState === 'hidden';
    tryPlayBgm();
  } catch { /* ignore */ }
}

/** Stop the BGM and rewind it. Call when leaving the game. */
export function stopBgm(): void {
  try {
    bgm.wanted = false;
    bgm.pausedByCaller = false;
    bgm.blocked = false;
    const el = bgm.el;
    if (!el) return;
    rampBgm(0, 250, () => {
      if (bgm.wanted) return;
      try { el.pause(); el.currentTime = 0; } catch { /* ignore */ }
    });
    if (bgm.fade === null) { try { el.pause(); el.currentTime = 0; } catch { /* ignore */ } }
  } catch { /* ignore */ }
}

export function pauseBgm(): void {
  bgm.pausedByCaller = true;
  cancelFade();
  try { bgm.el?.pause(); } catch { /* ignore */ }
}

export function resumeBgm(): void {
  bgm.pausedByCaller = false;
  tryPlayBgm();
}

/** Debug / test view of the BGM state. */
export function bgmState(): { packId: string | null; wanted: boolean; playing: boolean; url: string | null; volume: number } {
  return { packId: bgm.packId, wanted: bgm.wanted, playing: !!bgm.el && !bgm.el.paused, url: bgm.url, volume: bgm.el?.volume ?? 0 };
}

// ---------------------------------------------------------------- preferences

export function setBgmVolume(value: number): void {
  savePrefs({ ...prefs, bgmVolume: clampVolume(value, prefs.bgmVolume) });
  applyBgmVolume(true);
}
export function setSfxVolume(value: number): void {
  savePrefs({ ...prefs, sfxVolume: clampVolume(value, prefs.sfxVolume) });
}
export function setBgmEnabled(on: boolean): void {
  savePrefs({ ...prefs, bgmEnabled: !!on });
  if (!prefs.bgmEnabled) { cancelFade(); try { bgm.el?.pause(); } catch { /* ignore */ } }
  else tryPlayBgm();
}
export function setSfxEnabled(on: boolean): void {
  savePrefs({ ...prefs, sfxEnabled: !!on });
}
/** Quick mute: turns both BGM and SFX off, or both back on. */
export function setAllSoundEnabled(on: boolean): void {
  savePrefs({ ...prefs, bgmEnabled: !!on, sfxEnabled: !!on });
  if (!on) { cancelFade(); try { bgm.el?.pause(); } catch { /* ignore */ } }
  else tryPlayBgm();
}
export function toggleAllSound(): boolean {
  const anyOn = prefs.bgmEnabled || prefs.sfxEnabled;
  setAllSoundEnabled(!anyOn);
  return !anyOn;
}

/** Test hook: reset module state (packs, overrides, prefs in memory). */
export function __resetSoundForTests(): void {
  packs.clear();
  overrides.clear();
  prefs = { ...DEFAULT_SOUND_PREFS };
  prefsStore.set({ ...prefs });
  cancelFade();
  try { bgm.el?.pause(); } catch { /* ignore */ }
  bgm.packId = null; bgm.el = null; bgm.url = null; bgm.wanted = false; bgm.pausedByCaller = false; bgm.hidden = false; bgm.blocked = false;
  activePack = null;
  buffers.clear();
  elements.clear();
}
