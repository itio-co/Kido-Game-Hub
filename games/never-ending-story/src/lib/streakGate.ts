/**
 * One owner for the daily-streak celebration screen.
 * The server reply can land at any time after a win; the screen is held while a minigame win dialog is open
 * or while a "next round" gate runs, so it never pops over a game that has already restarted.
 */
import type { StreakView } from './streak';

/** Same shape as cloudSync's StreakCelebrate (kept here so this module has no network imports). */
export type StreakCelebrate = { view: StreakView; batteryGranted: boolean };

let current: StreakCelebrate | null = null;
let held: StreakCelebrate | null = null;
let gates = 0;
/**
 * App-level hold (nes-streak-daily-checkin): the daily check-in can count the day while the player is still in the
 * prologue, a deep-linked game, etc. While held, the celebration is never shown, not even by playHeldCelebrate
 * (MinigameHost "next round"), so it only appears once the player is back in My Room.
 */
let roomHold = false;
let pumpTimer: ReturnType<typeof setTimeout> | undefined;
let waiters: Array<() => void> = [];
const subs = new Set<(c: StreakCelebrate | null) => void>();

const winDialogOpen = (): boolean =>
  typeof document !== 'undefined' && !!document.querySelector('[data-testid="minigame-win-dialog"]');

function set(next: StreakCelebrate | null): void {
  current = next;
  for (const fn of subs) fn(next);
}

/** Show a held offer once nothing else owns the screen. */
function pump(): void {
  clearTimeout(pumpTimer);
  if (!held || current || gates > 0 || roomHold) return;
  if (winDialogOpen()) {
    pumpTimer = setTimeout(pump, 200);
    return;
  }
  const next = held;
  held = null;
  set(next);
}

/** The App renders whatever this reports. */
export function subscribeCelebrate(fn: (c: StreakCelebrate | null) => void): () => void {
  subs.add(fn);
  fn(current);
  return () => subs.delete(fn);
}

/** A counted-day reply arrived (already de-duplicated per day by takeStreakCelebrate). */
export function offerCelebrate(offer: StreakCelebrate): void {
  if (current) return; // one screen at a time; the same day is never offered twice
  held = offer;
  pump();
}

export function dismissCelebrate(): void {
  set(null);
  const done = waiters;
  waiters = [];
  for (const fn of done) fn();
  pump();
}

/** While a gate is open the screen is never shown on its own; the gate decides when. */
export function beginRoundGate(): void {
  gates += 1;
}

export function endRoundGate(): void {
  gates = Math.max(0, gates - 1);
  pump();
}

/** Show the held offer now (if any) and resolve when the player dismisses it. False when there was nothing to show. */
export function playHeldCelebrate(): Promise<boolean> {
  // The app-level hold wins over the round gate: a check-in celebration waits for My Room.
  if (roomHold && !current) return Promise.resolve(false);
  if (!current && held) {
    const next = held;
    held = null;
    set(next);
  }
  if (!current) return Promise.resolve(false);
  return new Promise((resolve) => waiters.push(() => resolve(true)));
}

/** Hold (true) or release (false) the celebration until the player is back in My Room. */
export function setCelebrateRoomHold(on: boolean): void {
  roomHold = on;
  if (!on) pump();
}

/** Test helper. */
export function resetStreakGate(): void {
  clearTimeout(pumpTimer);
  current = null;
  held = null;
  gates = 0;
  roomHold = false;
  waiters = [];
  subs.clear();
}
