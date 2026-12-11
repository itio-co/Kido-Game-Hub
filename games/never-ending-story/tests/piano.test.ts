// Piano rules: pitch math, key layout, keyboard map, songs, chart, judging, scoring, prefs.
import { accuracy, buildChart, createRun, HIT_LINE_FROM_BOTTOM, MIN_NOTE_PX, PORTRAIT_LOOKAHEAD, PORTRAIT_MIN_NOTE_PX, isFinished, judgementCount, maxScore, noteHeadY, noteHeight, press, release, starsFor, sweep, visualFallMs } from '../src/modules/piano/engine.ts';
import { autoKeyboardOctave, clampKeyboardOctave, keyboardRangeLabel, labelForMidi, midiForCode, isPianoCode, KEYBOARD_SPAN, BLACK_CODES, SHIFT_DOWN_CODES, SHIFT_UP_CODES, WHITE_CODES } from '../src/modules/piano/keymap.ts';
import { buildKeys, clampOctave, clampSpan, isBlack, midiFreq, MIN_WHITE_PX, noteName, octaveStart, songStartOctave, spanForWidth, whitesForSpan } from '../src/modules/piano/notes.ts';
import { PIANO_RULESETS, PIANO_VERSION, pianoRuleset } from '../src/modules/piano/ruleset.ts';
import { degreeSemitones, SONGS } from '../src/modules/piano/songs.ts';
import { metroAccent, nextMetroBeat } from '../src/modules/piano/metro.ts';
import { parsePrefs } from '../src/modules/piano/store.ts';

declare const process: { exitCode?: number };
let failed = 0;
let passed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}

const rules = pianoRuleset(PIANO_VERSION)!;
const C4 = octaveStart(4);

test('pitch math: A4 is 440 Hz, C4 is midi 60, names and black keys', () => {
  ok(octaveStart(4) === 60, 'C4 = 60');
  ok(Math.abs(midiFreq(69) - 440) < 1e-9, 'A4');
  ok(Math.abs(midiFreq(81) - 880) < 1e-9, 'A5');
  ok(noteName(60) === 'C4' && noteName(61) === 'C#4' && noteName(71) === 'B4' && noteName(84) === 'C6', 'names');
  ok(isBlack(61) && isBlack(70) && !isBlack(60) && !isBlack(64), 'black keys');
});

test('one-octave view has 8 white and 5 black keys; two octaves 15 and 10', () => {
  const one = buildKeys(C4, 1);
  ok(one.whites === 8 && one.keys.filter((k) => !k.black).length === 8 && one.keys.filter((k) => k.black).length === 5, 'one octave');
  const two = buildKeys(C4, 2);
  ok(two.whites === 15 && two.keys.filter((k) => k.black).length === 10, 'two octaves');
  ok(one.keys[0].midi === 60 && one.keys[one.keys.length - 1].midi === 72, 'range C4..C5');
  const first = one.keys[0];
  ok(Math.abs(first.width - 12.5) < 1e-9, 'white width');
  const cs = one.keys.find((k) => k.midi === 61)!;
  ok(cs.black && cs.center > first.center && cs.center < one.keys[2].center, 'C# sits between C and D');
});

test('octave range is C2..C6', () => {
  ok(clampOctave(0, 1) === 2 && clampOctave(99, 1) === 5, 'one octave: C2..C6');
  ok(clampOctave(99, 2) === 4 && clampOctave(99, 3) === 3 && clampOctave(99, 4) === 2, 'wider spans still end at C6');
  ok(clampSpan(0) === 1 && clampSpan(9) === 4, 'span 1..4');
});

test('spanForWidth grows with the board and keeps white keys at least MIN_WHITE_PX', () => {
  // Board width is the keyboard row (viewport minus padding). These viewports use 20 px of padding.
  const cases: [number, number, number][] = [
    [824, 1, 844],   // phone landscape
    [1004, 2, 1024], // tablet
    [1160, 2, 1180],
    [1346, 3, 1366],
    [1420, 3, 1440], // desktop
  ];
  for (const [board, expect, viewport] of cases) {
    const span = spanForWidth(board);
    ok(span === expect, `${viewport}px (board ${board}) → ${span}, want ${expect}`);
    const whites = whitesForSpan(span);
    ok(board / whites >= MIN_WHITE_PX, `${viewport}px white keys ${board / whites}px`);
  }
  ok(spanForWidth(0) === 1 && spanForWidth(200) === 1, 'tiny widths stay at one octave');
  ok(spanForWidth(1004) === spanForWidth(1004, MIN_WHITE_PX), 'default min width');
});

test('songStartOctave keeps C4–C5 in view and centres it when the span allows', () => {
  ok(songStartOctave(4, 1) === 4, 'phone: just the song octave');
  ok(songStartOctave(4, 2) === 4, 'two octaves start at the song (C4–C6)');
  ok(songStartOctave(4, 3) === 3, 'three octaves centre on C4 (C3–C6)');
  ok(songStartOctave(4, 4) === 2, 'four octaves fill C2–C6 and still include C4–C5');
});

test('keyboard map: Musical Typing home-row whites, upper-row blacks, V/N shift, no Z/X', () => {
  ok(WHITE_CODES.length === 11 && BLACK_CODES.length === 7, 'eleven whites and seven blacks');
  ok(midiForCode('KeyA', C4) === 60 && midiForCode('KeyS', C4) === 62 && midiForCode('KeyD', C4) === 64, 'A S D are C D E');
  ok(midiForCode('KeyF', C4) === 65 && midiForCode('KeyG', C4) === 67 && midiForCode('KeyH', C4) === 69 && midiForCode('KeyJ', C4) === 71, 'F G H J are F G A B');
  ok(midiForCode('KeyK', C4) === 72 && midiForCode('KeyL', C4) === 74 && midiForCode('Semicolon', C4) === 76 && midiForCode('Quote', C4) === 77, 'K L ; \' are C D E F above');
  ok(midiForCode('KeyW', C4) === 61 && midiForCode('KeyE', C4) === 63, 'W E are C# D#');
  ok(midiForCode('KeyT', C4) === 66 && midiForCode('KeyY', C4) === 68 && midiForCode('KeyU', C4) === 70, 'T Y U are F# G# A#');
  ok(midiForCode('KeyO', C4) === 73 && midiForCode('KeyP', C4) === 75, 'O P are C# D# above');
  ok(midiForCode('KeyR', C4) === null && midiForCode('KeyI', C4) === null, 'R and I have no note');
  ok(midiForCode('KeyZ', C4) === null && midiForCode('KeyX', C4) === null && !isPianoCode('KeyZ') && !isPianoCode('KeyX'), 'Z and X are unbound');
  ok(!isPianoCode('ArrowUp') && !isPianoCode('Comma') && isPianoCode('KeyV') && isPianoCode('KeyN'), 'only V/N shift');
  ok(SHIFT_DOWN_CODES.includes('KeyV') && SHIFT_UP_CODES.includes('KeyN'), 'shift codes');
  ok(isBlack(midiForCode('KeyW', C4)!) && isBlack(midiForCode('KeyT', C4)!) && !isBlack(midiForCode('KeyA', C4)!), 'black key positions');
  ok(labelForMidi(60, C4) === 'A' && labelForMidi(61, C4) === 'W' && labelForMidi(72, C4) === 'K', 'labels');
  ok(labelForMidi(76, C4) === ';' && labelForMidi(77, C4) === "'" && labelForMidi(78, C4) === null, 'top of the map');
  const seen = new Set([...WHITE_CODES, ...BLACK_CODES]);
  ok(seen.size === 18, 'no duplicate keys');
  ok(KEYBOARD_SPAN === 17 && keyboardRangeLabel(4) === 'C4–F5', 'mapped range');
});

test('autoKeyboardOctave picks a start C that covers the song notes', () => {
  ok(autoKeyboardOctave([60, 64, 67, 72]) === 4, 'C4–C5 starts at C4');
  ok(autoKeyboardOctave([48, 52, 55, 60]) === 3, 'C3–C4 starts at C3');
  ok(autoKeyboardOctave([55, 64]) === 3, 'G3–E4 fits in C3–F4');
  ok(autoKeyboardOctave([]) === 4 && autoKeyboardOctave([Number.NaN]) === 4, 'empty falls back to C4');
  ok(clampKeyboardOctave(0) === 2 && clampKeyboardOctave(99) === 5, 'keyboard octave clamps to C2..C5');
  // Wider than 17 semitones: cover as many as possible, prefer the lowest notes.
  const wide = [36, 48, 60, 72, 84]; // C2, C3, C4, C5, C6
  const oct = autoKeyboardOctave(wide);
  ok(oct === 2 || oct === 3, `wide range prefers the low end (${oct})`);
  const start = (oct + 1) * 12;
  ok(36 >= start && 36 <= start + 17, 'lowest note is covered');
});

test('songs stay inside one octave and have no overlapping notes (one hand, no chords)', () => {
  ok(SONGS.length === 5, 'five songs');
    ok(SONGS.some((song) => song.id === 'canon'), 'includes Canon in D');
  for (const song of SONGS) {
    ok(song.notes.length >= 20, `${song.id} is a real tune`);
    for (const [degree, beats] of song.notes) ok(Number.isInteger(degree) && degree >= 0 && degree <= 7 && beats > 0, `${song.id} note range`);
    const chart = buildChart(song, { beatMs: 600 }, 3, C4);
    const lo = Math.min(...chart.notes.map((n) => n.midi));
    const hi = Math.max(...chart.notes.map((n) => n.midi));
    ok(lo >= 60 && hi <= 72 && hi - lo <= 12, `${song.id} spans at most an octave`);
    ok(chart.notes.every((n) => !isBlack(n.midi)), `${song.id} uses white keys only`);
    for (let i = 1; i < chart.notes.length; i++) ok(chart.notes[i].at > chart.notes[i - 1].at, `${song.id} notes are in sequence`);
  }
  ok(degreeSemitones(0) === 0 && degreeSemitones(4) === 7 && degreeSemitones(7) === 12, 'major scale');
});

test('hard is quicker than easy and still leaves room between the closest notes', () => {
  for (const song of SONGS) {
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const t = rules.difficulties[d];
      const chart = buildChart(song, t, rules.leadInBeats, C4);
      for (let i = 1; i < chart.notes.length; i++) ok(chart.notes[i].at - chart.notes[i - 1].at > t.goodMs, `${song.id}/${d} windows do not overlap`);
    }
  }
  ok(rules.difficulties.hard.beatMs < rules.difficulties.easy.beatMs && rules.difficulties.hard.goodMs < rules.difficulties.easy.goodMs, 'hard is tighter');
  ok(PIANO_RULESETS[PIANO_VERSION] !== undefined, 'current version has a ruleset');
});

const timing = rules.difficulties.normal;
const sc = rules.scoring;
function fresh() {
  return createRun(buildChart(SONGS[0], timing, rules.leadInBeats, C4));
}

test('a right key on time is perfect, a bit off is good, outside the window is a free stray', () => {
  const run = fresh();
  const first = run.chart.notes[0];
  ok(press(run, first.midi, first.at + 20, timing, sc).kind === 'perfect', 'perfect');
  ok(run.score === sc.perfect && run.combo === 1, 'score and combo');
  const second = run.chart.notes[1];
  ok(press(run, second.midi, second.at + timing.perfectMs + 30, timing, sc).kind === 'good', 'good');
  ok(run.combo === 2 && run.score === sc.perfect + sc.good + sc.comboBonus, 'combo bonus');
  const third = run.chart.notes[2];
  const stray = press(run, third.midi, third.at - timing.goodMs - 50, timing, sc);
  ok(stray.kind === 'stray' && run.combo === 2 && run.wrong === 0, 'early press is free');
});

test('a wrong key near a waiting note resets combo; a note cannot be hit twice', () => {
  const run = fresh();
  const n = run.chart.notes[0];
  press(run, n.midi, n.at, timing, sc);
  const m = run.chart.notes[1];
  const wrong = press(run, m.midi + 1, m.at, timing, sc);
  ok(wrong.kind === 'wrong' && run.combo === 0 && run.wrong === 1, 'wrong key');
  ok(press(run, n.midi, n.at, timing, sc).kind === 'stray', 'already hit');
});

test('notes past the good window become misses; the run finishes when all are judged', () => {
  const run = fresh();
  ok(sweep(run, 0, timing) === 0, 'nothing missed at the start');
  const last = run.chart.notes[run.chart.notes.length - 1];
  const until = Math.max(last.at, last.releaseAt) + timing.goodMs + 1;
  const missed = sweep(run, until, timing);
  ok(missed === judgementCount(run.chart) && run.miss === missed && run.combo === 0, 'all missed');
  ok(isFinished(run), 'finished');
});

test('perfect run: accuracy 1, max score matches, three stars', () => {
  const run = fresh();
  for (const n of run.chart.notes) {
    press(run, n.midi, n.at, timing, sc);
    if (n.hold) ok(release(run, n.id, n.releaseAt, timing, sc).kind === 'perfect', `${n.id} release`);
  }
  const judgements = judgementCount(run.chart);
  ok(run.perfect === judgements && run.maxCombo === judgements, 'all perfect');
  ok(accuracy(run, sc) === 1 && run.score === maxScore(judgements, sc), 'full marks');
  ok(starsFor(1, rules.stars) === 3, 'three stars');
});

test('star thresholds', () => {
  ok(starsFor(0.49, rules.stars) === 0 && starsFor(0.5, rules.stars) === 1, 'one star at 50%');
  ok(starsFor(0.75, rules.stars) === 2 && starsFor(0.9, rules.stars) === 3, 'two and three');
  const run = fresh();
  run.perfect = 5;
  run.good = 5;
  ok(Math.abs(accuracy(run, sc) - (5 + 5 * sc.goodWeight) / judgementCount(run.chart)) < 1e-9, 'good counts partly');
});

test('chords: two keys down together both sound (two notes at the same time are separate hits)', () => {
  const run = createRun({ notes: [{ id: 0, at: 1000, midi: 60, beats: 1, durationMs: 600, releaseAt: 1600, hold: false }, { id: 1, at: 1000, midi: 64, beats: 1, durationMs: 600, releaseAt: 1600, hold: false }], endMs: 2000 });
  ok(press(run, 60, 1000, timing, sc).kind === 'perfect' && press(run, 64, 1000, timing, sc).kind === 'perfect', 'chord hits');
});

test('prefs parse safely and clamp', () => {
  ok(parsePrefs(null).octave === 4 && parsePrefs('nope').song === 'twinkle' && parsePrefs(null).metronome === true, 'defaults include metronome on');
  const p = parsePrefs(JSON.stringify({ octave: 99, muted: true, metronome: false, difficulty: 'hard', song: 'mary' }));
  ok(p.octave === 5 && p.muted && p.metronome === false && p.difficulty === 'hard' && p.song === 'mary', 'valid values');
  ok(parsePrefs(JSON.stringify({ difficulty: 'x', song: 'y' })).difficulty === 'easy', 'bad values fall back');
  ok(parsePrefs(JSON.stringify({ metronome: false })).metronome === false, 'metronome can be turned off');
});


test('the note head meets the hit line at the press time', () => {
  const fallMs = 2000;
  const laneH = 250;
  ok(Math.abs(noteHeadY(1000, 1000, fallMs, laneH) - laneH * (1 - HIT_LINE_FROM_BOTTOM)) < 1e-9, 'head at line when due');
  ok(Math.abs(noteHeadY(1000 - fallMs, 1000, fallMs, laneH)) < 1e-9, 'head at the top when it enters');
  ok(HIT_LINE_FROM_BOTTOM >= 0.15 && HIT_LINE_FROM_BOTTOM <= 0.2, 'line is 15–20% up');
});

test('falling note height matches sound duration on the same scale as fall speed', () => {
  const fallMs = 2400;
  const laneH = 430;
  const hitY = laneH * (1 - HIT_LINE_FROM_BOTTOM);
  const px = (durationMs: number, travel = fallMs) => (durationMs / travel) * hitY;
  ok(Math.abs(noteHeight(750, fallMs, laneH, false) - px(750)) < 1e-9, '1 beat');
  ok(Math.abs(noteHeight(1500, fallMs, laneH, true) - 2 * noteHeight(750, fallMs, laneH, false)) < 1e-9, '2 beats are twice 1 beat');
  ok(Math.abs(noteHeight(375, fallMs, laneH, false) - px(375)) < 1e-9, 'half beat stays above the floor');
  const short = noteHeight(1, fallMs, laneH, false);
  ok(short === MIN_NOTE_PX, 'very short notes still have a minimum visible length');
  ok(noteHeight(1, fallMs, laneH, true) < short, 'hold notes are not floored so the tail stays on time');
  const at = 3000;
  const durationMs = 1500;
  const h = noteHeight(durationMs, fallMs, laneH, true);
  const tailAtRelease = noteHeadY(at + durationMs, at, fallMs, laneH) - h;
  ok(Math.abs(tailAtRelease - hitY) < 1e-9, 'tail meets the hit line when the sound ends');
});

test('portrait lookahead shortens notes and shows about 2.25× more beats, still on the duration scale', () => {
  ok(PORTRAIT_LOOKAHEAD >= 2 && PORTRAIT_LOOKAHEAD <= 2.5, 'lookahead is 2–2.5×');
  const fallMs = 2400;
  const travel = visualFallMs(fallMs, PORTRAIT_LOOKAHEAD);
  ok(Math.abs(travel - fallMs * PORTRAIT_LOOKAHEAD) < 1e-9, 'visualFallMs');
  const laneH = 601;
  const hitY = laneH * (1 - HIT_LINE_FROM_BOTTOM);
  const pxPerBeat = (750 / travel) * hitY;
  const one = noteHeight(750, travel, laneH, false, HIT_LINE_FROM_BOTTOM, PORTRAIT_MIN_NOTE_PX);
  const half = noteHeight(375, travel, laneH, false, HIT_LINE_FROM_BOTTOM, PORTRAIT_MIN_NOTE_PX);
  const four = noteHeight(3000, travel, laneH, true, HIT_LINE_FROM_BOTTOM, PORTRAIT_MIN_NOTE_PX);
  ok(Math.abs(one - pxPerBeat) < 1e-6, `1 beat is ${one}, scale ${pxPerBeat}`);
  ok(half >= PORTRAIT_MIN_NOTE_PX, '0.5-beat meets the portrait minimum');
  ok(Math.abs(four - 4 * one) < 1e-6, '4 beats are four times 1 beat');
  ok(one * PORTRAIT_LOOKAHEAD - noteHeight(750, fallMs, laneH, false) < 1e-6, 'portrait 1-beat is 1/lookahead of the unscaled height');
  const at = 3000;
  const tailAtRelease = noteHeadY(at + 1500, at, travel, laneH) - noteHeight(1500, travel, laneH, true);
  ok(Math.abs(tailAtRelease - hitY) < 1e-9, 'tail still meets the hit line when the sound ends');
  ok(Math.abs(noteHeadY(at - travel, at, travel, laneH)) < 1e-9, 'head enters at the top earlier, at the longer lookahead');
  ok(PORTRAIT_MIN_NOTE_PX >= 36, 'portrait minimum leaves room for the note letter');
});

test('short notes are press-only; a release does nothing', () => {
  const run = createRun({ notes: [{ id: 0, at: 1000, midi: 60, beats: 1, durationMs: 600, releaseAt: 1600, hold: false }], endMs: 2000 });
  ok(!run.chart.notes[0].hold, 'short');
  ok(press(run, 60, 1000, timing, sc).kind === 'perfect' && run.combo === 1, 'press');
  ok(release(run, 0, 1600, timing, sc).kind === 'stray' && run.combo === 1, 'no release judge');
  ok(isFinished(run), 'finished after press');
});

test('hold notes judge press and release; both count in combo', () => {
  const run = createRun({
    notes: [{ id: 0, at: 1000, midi: 60, beats: 2, durationMs: 1200, releaseAt: 2200, hold: true }],
    endMs: 3000,
  });
  ok(judgementCount(run.chart) === 2, 'two judgements');
  ok(press(run, 60, 1000, timing, sc).kind === 'perfect' && run.combo === 1 && run.perfect === 1, 'press');
  ok(!isFinished(run), 'still holding');
  ok(release(run, 0, 2200, timing, sc).kind === 'perfect' && run.combo === 2 && run.perfect === 2, 'release extends combo');
  ok(isFinished(run) && run.score === maxScore(2, sc), 'hold complete');
});

test('a good hold release still extends combo; an early or missed release breaks it', () => {
  const run = createRun({
    notes: [
      { id: 0, at: 1000, midi: 60, beats: 2, durationMs: 1200, releaseAt: 2200, hold: true },
      { id: 1, at: 2800, midi: 64, beats: 2, durationMs: 1200, releaseAt: 4000, hold: true },
      { id: 2, at: 4600, midi: 67, beats: 2, durationMs: 1200, releaseAt: 5800, hold: true },
    ],
    endMs: 7000,
  });
  press(run, 60, 1000, timing, sc);
  const goodRel = release(run, 0, 2200 + timing.perfectMs + 20, timing, sc);
  ok(goodRel.kind === 'good' && run.combo === 2, 'good release extends combo');

  press(run, 64, 2800, timing, sc);
  ok(run.combo === 3, 'next press continues combo');
  const early = release(run, 1, 4000 - timing.goodMs - 20, timing, sc);
  ok(early.kind === 'miss' && run.combo === 0 && run.miss === 1, 'early release breaks combo');

  press(run, 67, 4600, timing, sc);
  ok(run.combo === 1, 'combo restarts after the miss');
  const late = sweep(run, 5800 + timing.goodMs + 1, timing);
  ok(late === 1 && run.releaseStatus[2] === 'miss' && run.combo === 0, 'held too long is a miss');
});

test('a missed hold press also misses the release', () => {
  const run = createRun({
    notes: [{ id: 0, at: 1000, midi: 60, beats: 2, durationMs: 1200, releaseAt: 2200, hold: true }],
    endMs: 3000,
  });
  ok(sweep(run, 1000 + timing.goodMs + 1, timing) === 2 && run.miss === 2, 'press and release missed together');
  ok(isFinished(run) && run.releaseStatus[0] === 'miss', 'finished');
});


test('metronome accents beat 1 of the bar after the lead-in', () => {
  const lead = 3;
  ok(!metroAccent(0, lead) && !metroAccent(1, lead) && !metroAccent(2, lead), 'lead-in has no downbeat');
  ok(metroAccent(3, lead) && !metroAccent(4, lead) && !metroAccent(5, lead) && !metroAccent(6, lead), 'first song beat is the downbeat');
  ok(metroAccent(7, lead) && metroAccent(11, lead), 'every fourth song beat is accented');
  ok(nextMetroBeat(0, 750) === 0 && nextMetroBeat(750, 750) === 1 && nextMetroBeat(751, 750) === 2, 'next beat stays in the future');
});

console.log(`piano: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
