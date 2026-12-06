/**
 * Stir-Fry with Grandma: rhythm sounds, all WebAudio synth (no audio files), through the rhythm engine's shared
 * context. Silent unless the player's global sound setting is on (same switch as the metronome click).
 *
 * Design: the engine's metronome tick marks the beat. On top of it:
 *   stir hit    wooden "tok" (perfect brighter and a touch higher than good), miss a dull low thud
 *   ring soon   two quick rising blips ("get ready")
 *   ring open   bright rising "ding" plus a sizzle burst
 *   each tap    sizzle burst + a pop whose pitch climbs a semitone per tap (so mashing sounds like a rising scale)
 *   ring end    two-note chime when it was a good mash, a soft falling blip when it was thin
 */
import { playBlip, playNoise, type Judgement } from '../rhythm';
import { readSave } from '../../lib/save.ts';
import { MASH_FULL_TAPS, tapFreq } from './mash';

export function soundOn(): boolean {
  try {
    return readSave().player.soundEnabled === true;
  } catch {
    return false;
  }
}

export function stirSound(j: Judgement): void {
  if (!soundOn()) return;
  if (j === 'perfect') {
    playBlip(260, 0.09, { type: 'triangle', endFreq: 150, peak: 0.3 });
    playNoise(0.04, { peak: 0.06, highpass: 2500 });
  } else if (j === 'good') {
    playBlip(200, 0.09, { type: 'triangle', endFreq: 120, peak: 0.24 });
  } else if (j === 'miss') {
    playBlip(110, 0.14, { type: 'sine', endFreq: 70, peak: 0.22 });
  }
}

export const mashSounds = {
  soon(): void {
    if (!soundOn()) return;
    playBlip(660, 0.07, { type: 'square', peak: 0.1 });
    playBlip(880, 0.09, { type: 'square', peak: 0.12, delaySec: 0.1 });
  },
  start(): void {
    if (!soundOn()) return;
    playBlip(660, 0.22, { type: 'triangle', endFreq: 1320, peak: 0.26 });
    playNoise(0.18, { peak: 0.1, highpass: 3500 });
  },
  tap(n: number): void {
    if (!soundOn()) return;
    playNoise(0.05, { peak: 0.1, highpass: 4000 });
    playBlip(tapFreq(n), 0.07, { type: 'triangle', endFreq: tapFreq(n) * 0.7, peak: 0.2 });
  },
  end(taps: number): void {
    if (!soundOn()) return;
    if (taps >= MASH_FULL_TAPS) {
      playBlip(784, 0.12, { type: 'triangle', peak: 0.22 });
      playBlip(1175, 0.2, { type: 'triangle', peak: 0.22, delaySec: 0.11 });
    } else {
      playBlip(330, 0.18, { type: 'sine', endFreq: 220, peak: 0.16 });
    }
  },
};
