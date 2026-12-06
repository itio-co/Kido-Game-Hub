import { FADE_BEATS, HIT_INSET, approachMarks, approachOpacity, approachP, approachProgress, mapHitRim, metroAccent, nextMetroBeat, ringRadius } from '../src/modules/rhythm/metro.ts';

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
ok(marks.length === 4, 'three upcoming beats plus the one on the hit zone');
const byP = [...marks].sort((a, b) => b.p - a.p);
close(byP[0]!.p, 1, 'a mark sits on the hit zone');
close(byP[1]!.p, 1 - 1 / 3, 'first approaching');
close(byP[2]!.p, 1 / 3, 'second approaching');
close(byP[3]!.p, 0, 'horizon mark');
ok(marks.every((m) => !m.ingredient), 'no extra-lane tint by default');
const withIng = approachMarks(0, 780, 780, 1560, 3);
ok(withIng.some((m) => m.ingredient && Math.abs(m.p - 1 / 3) < 1e-9), 'ingredient cue tints the nearest beat');

// Fade past the wok edge: a beat 0.2 beats ago is still visible and dimmer than on the rim.
const past = approachMarks(780 + 0.2 * 780, 780 + 780, 780, null, 3, FADE_BEATS);
const faded = past.find((m) => m.p > 1);
ok(!!faded, 'a ring that has crossed the hit zone is still in the list');
ok(faded!.p > 1 && faded!.p < 1 + FADE_BEATS / 3, 'it is in the fade window');
ok(faded!.op < 1 && faded!.op > 0, `opacity is fading (${faded!.op})`);
ok(approachOpacity(1) === 1, 'full opacity on the rim');
ok(approachOpacity(1 + FADE_BEATS / 3) === 0, 'gone at the end of the fade');
ok(approachOpacity(0.5) > approachOpacity(0) && approachOpacity(0.5) < 1, 'ramps in on the way');
ok(approachP(780, 780, 780, 3) === 1, 'unclamped p is 1 on the beat');
ok(approachP(780 + 780, 780, 780, 3) > 1, 'unclamped p is past 1 after the beat');

// mapHitRim: default is centred; a pack rim is mapped through object-fit: cover.
const def = mapHitRim({ w: 200, h: 200 });
ok(Math.abs(def.cx - 100) < 1e-9 && Math.abs(def.cy - 100) < 1e-9, 'default centre is the box centre');
ok(Math.abs(def.r - (0.5 - HIT_INSET) * 200) < 1e-9, 'default radius is the 12% inset');
const wok = { cx: 322 / 640, cy: 304 / 640, r: 276 / 640 };
const mapped = mapHitRim({ w: 200, h: 200 }, wok, { x: 0, y: 0, w: 200, h: 200, natW: 640, natH: 640 });
ok(Math.abs(mapped.cx - wok.cx * 200) < 1e-9, 'cx follows the photo');
ok(Math.abs(mapped.cy - wok.cy * 200) < 1e-9, 'cy follows the photo (not the tile centre)');
ok(Math.abs(mapped.r - wok.r * 200) < 1e-9, 'r follows the photo rim');
ok(Math.abs(mapped.cy - def.cy) > 2, 'the wok centre is visibly off the tile centre');
ok(Math.abs(ringRadius(1, mapped) - mapped.r) < 1e-9, 'p=1 sits on the rim');
ok(ringRadius(0, mapped) > mapped.r && ringRadius(1.2, mapped) < mapped.r, 'rings shrink inward past the rim');
// Cover on a taller box crops the sides; cy still maps through the displayed image.
const tall = mapHitRim({ w: 100, h: 200 }, wok, { x: 0, y: 0, w: 100, h: 200, natW: 640, natH: 640 });
ok(Math.abs(tall.cx - 50) < 1 && tall.r > mapped.r * 0.9, 'cover on a tall box still centres on the wok');
console.log('rhythmMetro.test.ts ok');
