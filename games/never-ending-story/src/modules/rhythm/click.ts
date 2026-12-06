/** Short WebAudio metronome click, matching the piano click (NEG-65) without importing piano. */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function ensure(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 1;
    master.connect(ctx.destination);
  }
  return ctx;
}

/** Resume the context after a user gesture so scheduled clicks can sound. */
export function resumeClick(): void {
  const c = ensure();
  if (c && c.state === 'suspended') void c.resume();
}

/** `delaySec` is seconds from now; accents are higher and a bit louder. */
export function playMetroClick(accent: boolean, delaySec = 0): void {
  const c = ensure();
  if (!c || !master) return;
  const at = c.currentTime + Math.max(0, delaySec);
  const osc = c.createOscillator();
  osc.type = 'square';
  osc.frequency.value = accent ? 1320 : 880;
  const gain = c.createGain();
  const peak = accent ? 0.28 : 0.16;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  osc.connect(gain);
  gain.connect(master);
  osc.start(at);
  osc.stop(at + 0.06);
  osc.onended = () => {
    try { gain.disconnect(); } catch { /* already gone */ }
  };
}

export function disposeClick(): void {
  const c = ctx;
  ctx = null;
  master = null;
  if (c) void c.close().catch(() => undefined);
}

/** One synth blip: pitch glide, short envelope. `delaySec` is seconds from now. Used by hosts for cue sounds. */
export function playBlip(freq: number, durSec: number, opts: { type?: OscillatorType; peak?: number; endFreq?: number; delaySec?: number } = {}): void {
  const c = ensure();
  if (!c || !master) return;
  const at = c.currentTime + Math.max(0, opts.delaySec ?? 0);
  const osc = c.createOscillator();
  osc.type = opts.type ?? 'triangle';
  osc.frequency.setValueAtTime(freq, at);
  if (opts.endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), at + durSec);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(opts.peak ?? 0.2, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + durSec);
  osc.connect(gain);
  gain.connect(master);
  osc.start(at);
  osc.stop(at + durSec + 0.02);
  osc.onended = () => {
    try { gain.disconnect(); } catch { /* already gone */ }
  };
}

/** Short high-passed noise burst (a sizzle / pop body). */
export function playNoise(durSec: number, opts: { peak?: number; highpass?: number; delaySec?: number } = {}): void {
  const c = ensure();
  if (!c || !master) return;
  const at = c.currentTime + Math.max(0, opts.delaySec ?? 0);
  const len = Math.max(1, Math.floor(c.sampleRate * durSec));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = opts.highpass ?? 3000;
  const gain = c.createGain();
  gain.gain.setValueAtTime(opts.peak ?? 0.12, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + durSec);
  src.connect(hp);
  hp.connect(gain);
  gain.connect(master);
  src.start(at);
  src.onended = () => {
    try { gain.disconnect(); } catch { /* already gone */ }
  };
}
