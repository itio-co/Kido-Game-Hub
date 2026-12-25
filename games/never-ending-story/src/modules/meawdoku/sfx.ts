/**
 * Meawdoku sounds (GAME-0014 section 11.2). Web Audio only in v1: short buffers are synthesised and cached by
 * preloadSfx() so the first tap is not late, and the same cache is what a later version would fill with
 * decodeAudioData. Nothing plays unless the player's global sound switch AND this profile's sound switch are on.
 * A blocked audio device fails quietly and the puzzle keeps going.
 */
import { appStorage } from '../../lib/deployment.ts';

const RATE = 22050;
type SampleName = 'noise' | 'meow' | 'pop';

let samples: Record<SampleName, Float32Array> | null = null;
let buffers = new Map<string, AudioBuffer>();
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let extra = new Map<string, AudioBuffer>();

function env(n: number, i: number): number {
  const t = i / n;
  const a = Math.min(1, t / 0.08);
  const r = Math.min(1, (1 - t) / 0.2);
  return Math.max(0, Math.min(a, r));
}

function makeNoise(n: number): Float32Array {
  const a = new Float32Array(n);
  let x = 0x6d2b79f5;
  for (let i = 0; i < n; i++) {
    x = Math.imul(x ^ (x >>> 15), 0x6d2b79f5) >>> 0;
    a[i] = ((x / 4294967296) * 2 - 1) * env(n, i);
  }
  return a;
}

function makeTone(seconds: number, f0: number, f1: number): Float32Array {
  const n = Math.max(1, Math.floor(RATE * seconds));
  const a = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1 || 1);
    const f = f0 + (f1 - f0) * t;
    phase += (2 * Math.PI * f) / RATE;
    a[i] = Math.sin(phase) * env(n, i);
  }
  return a;
}

function ensureSamples(): Record<SampleName, Float32Array> {
  if (!samples) {
    samples = {
      noise: makeNoise(Math.floor(RATE * 0.12)),
      meow: makeTone(0.2, 520, 780),
      pop: makeTone(0.07, 660, 420),
    };
  }
  return samples;
}

/** True after preloadSfx has built the reusable sample cache. */
export function sfxPrepared(): boolean {
  return samples !== null;
}

function cacheBuffers(): void {
  const OC = typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : undefined;
  if (!OC || buffers.size) return;
  try {
    const ready = ensureSamples();
    const off = new OC(1, RATE, RATE);
    for (const [name, data] of Object.entries(ready) as [SampleName, Float32Array][]) {
      const buf = off.createBuffer(1, data.length, RATE);
      buf.getChannelData(0).set(data);
      buffers.set(name, buf);
    }
  } catch { /* audio is blocked; the puzzle still plays */ }
}

/**
 * Prepare reusable buffers during the intro / building screen. Safe to call more than once.
 * A future version can pass real audio bytes to decodeSfxFile and store them under the same cache.
 */
export function preloadSfx(): void {
  try {
    ensureSamples();
    cacheBuffers();
  } catch { /* ignore */ }
}

/** Create or wake the AudioContext. Call from the first tap (the Start button). */
export function resumeSfx(): void {
  try {
    preloadSfx();
    const c = ensure();
    if (c && c.state === 'suspended') void c.resume().catch(() => undefined);
  } catch { /* ignore */ }
}

function ensure(): AudioContext | null {
  const AC = typeof AudioContext !== 'undefined' ? AudioContext : undefined;
  if (!AC) return null;
  if (!ctx) {
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  return ctx;
}

/** Decode a future audio file into the cache. Returns null when audio is unavailable. */
export async function decodeSfxFile(name: string, bytes: ArrayBuffer): Promise<AudioBuffer | null> {
  try {
    const c = ensure();
    if (!c) return null;
    const buf = await c.decodeAudioData(bytes.slice(0));
    extra.set(name, buf);
    return buf;
  } catch {
    return null;
  }
}

/** Both switches: the global player setting (default off) and this game's profile. */
export function sfxEnabled(profileSound: boolean): boolean {
  if (!profileSound) return false;
  try {
    const raw = appStorage.getItem('nesg.player.v1');
    if (!raw) return false;
    const data = JSON.parse(raw) as { player?: { soundEnabled?: boolean } };
    return data.player?.soundEnabled === true;
  } catch {
    return false;
  }
}

function playBuffer(name: string, opts: { rate?: number; gain?: number; when?: number } = {}): boolean {
  const c = ctx;
  const buf = extra.get(name) ?? buffers.get(name);
  if (!c || !master || !buf) return false;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = opts.rate ?? 1;
  const g = c.createGain();
  g.gain.value = opts.gain ?? 0.5;
  src.connect(g);
  g.connect(master);
  const at = c.currentTime + Math.max(0, opts.when ?? 0);
  src.start(at);
  src.onended = () => { try { g.disconnect(); } catch { /* already gone */ } };
  return true;
}

function blip(freq: number, durSec: number, type: OscillatorType, peak: number, endFreq?: number, delaySec = 0): void {
  const c = ensure();
  if (!c || !master) return;
  const at = c.currentTime + Math.max(0, delaySec);
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(40, freq), at);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), at + durSec);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + durSec);
  osc.connect(gain);
  gain.connect(master);
  osc.start(at);
  osc.stop(at + durSec + 0.02);
  osc.onended = () => { try { gain.disconnect(); } catch { /* already gone */ } };
}

function burst(durSec: number, peak: number, delaySec = 0): void {
  if (playBuffer('noise', { gain: peak, rate: 1, when: delaySec })) return;
  const c = ensure();
  if (!c || !master || !samples) return;
  const at = c.currentTime + Math.max(0, delaySec);
  const data = samples.noise;
  const buf = c.createBuffer(1, data.length, RATE);
  buf.getChannelData(0).set(data);
  const src = c.createBufferSource();
  src.buffer = buf;
  const gain = c.createGain();
  gain.gain.setValueAtTime(peak, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + durSec);
  src.connect(gain);
  gain.connect(master);
  src.start(at);
  src.onended = () => { try { gain.disconnect(); } catch { /* already gone */ } };
}

function hear(on: boolean, fn: () => void): void {
  if (!on) return;
  try { fn(); } catch { /* audio failed; keep playing */ }
}

export function playPlaceX(on: boolean): void {
  hear(on, () => { burst(0.04, 0.12); blip(520, 0.04, 'triangle', 0.06, 420); });
}
export function playRemoveX(on: boolean): void {
  hear(on, () => blip(340, 0.05, 'sine', 0.05, 220));
}
let lastDragAt = 0;
/** Rising tick along a drag. `step` restarts at 0 for each new drag. Ticks closer than 40 ms are skipped so a fast swipe never buzzes. */
export function playDragX(on: boolean, step: number): void {
  hear(on, () => {
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (step > 0 && now - lastDragAt < 40) return;
    lastDragAt = now;
    blip(480 * 2 ** (Math.min(step, 12) / 12), 0.035, 'triangle', 0.05);
  });
}
export function playCatOk(on: boolean): void {
  hear(on, () => {
    if (!playBuffer('meow', { gain: 0.45 })) blip(520, 0.16, 'triangle', 0.1, 760);
    blip(880, 0.06, 'sine', 0.05, 660);
    blip(1318, 0.12, 'sine', 0.035, undefined, 0.06);
  });
}
export function playCatBad(on: boolean): void {
  hear(on, () => { blip(420, 0.12, 'triangle', 0.08, 180); blip(140, 0.1, 'sine', 0.07); });
}
export function playLoseLife(on: boolean): void {
  hear(on, () => blip(196, 0.16, 'sine', 0.07, 98, 0.05));
}
export function playUndo(on: boolean): void {
  hear(on, () => burst(0.06, 0.08));
}
export function playClearX(on: boolean): void {
  hear(on, () => burst(0.18, 0.1));
}
export function playHintOpen(on: boolean): void {
  hear(on, () => { blip(660, 0.07, 'sine', 0.06); blip(880, 0.09, 'sine', 0.06, undefined, 0.08); });
}
export function playHintAccept(on: boolean): void {
  hear(on, () => blip(740, 0.08, 'triangle', 0.07, 980));
}
export function playHintCancel(on: boolean): void {
  hear(on, () => blip(440, 0.06, 'sine', 0.04, 320));
}
export function playWin(on: boolean): void {
  hear(on, () => {
    [523, 659, 784, 1046].forEach((f, i) => blip(f, 0.14, 'triangle', 0.07, undefined, i * 0.12));
    if (!playBuffer('meow', { gain: 0.4, when: 0.5 })) blip(620, 0.18, 'triangle', 0.08, 880, 0.5);
  });
}
export function playLose(on: boolean): void {
  hear(on, () => { [494, 392, 330, 262].forEach((f, i) => blip(f, 0.16, 'sine', 0.06, undefined, i * 0.12)); });
}
export function playTap(on: boolean): void {
  hear(on, () => blip(680, 0.04, 'sine', 0.05));
}

export function buzz(on: boolean, ms: number): void {
  if (!on) return;
  try { navigator.vibrate?.(ms); } catch { /* this device does not vibrate */ }
}
