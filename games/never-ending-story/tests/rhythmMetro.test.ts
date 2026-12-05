import { approachMarks, approachProgress, metroAccent, nextMetroBeat } from '../src/modules/rhythm/metro.ts';

function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}
function equal(a: unknown, b: unknown, msg: string): void {
  if (a !== b) throw new Error(`${msg}: ${String(a)} !== ${String(b)}`);
}
function close(a: number, b: number, msg: string): void {
  if (Math.abs(a - b) > 1e-9) throw new Error(`${msg}: ${a} !== ${b}`);
}

ok(!metroAccent(-1, 0) && metroAccent(0, 0) && !metroAccent(1, 0) && !metroAccent(2, 0) && !metroAccent(3, 0), 'beat 0 is the first downbeat');
ok(metroAccent(4, 0) && metroAccent(8, 0), 'every fourth beat is accented');
ok(!metroAccent(0, 3) && metroAccent(3, 3) && !metroAccent(4, 3) && metroAccent(7, 3), 'lead-in is not accented');
equal(nextMetroBeat(0, 780), 0, 't=0 schedules beat 0');
equal(nextMetroBeat(780, 780), 1, 'exact beat is already due; next is +1');
equal(nextMetroBeat(781, 780), 2, 'just after a beat stays in the future');
close(approachProgress(0, 780, 780, 3), 1 - 1 / 3, 'one beat out of three');
equal(approachProgress(780, 780, 780, 3), 1, 'on the hit zone');
equal(approachProgress(0, 2340, 780, 3), 0, 'at the horizon');
const marks = approachMarks(0, 780, 780, null, 3);
ok(marks.length === 3, 'three upcoming beats');
close(marks[0]!.p, 1 - 1 / 3, 'first mark');
close(marks[1]!.p, 1 / 3, 'second mark');
close(marks[2]!.p, 0, 'horizon mark');
ok(marks.every((m) => !m.ingredient), 'no extra-lane tint by default');
const withIng = approachMarks(0, 780, 780, 1560, 3);
ok(withIng.some((m) => m.ingredient && Math.abs(m.p - 1 / 3) < 1e-9), 'ingredient cue tints the nearest beat');
console.log('rhythmMetro.test.ts ok');
