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
