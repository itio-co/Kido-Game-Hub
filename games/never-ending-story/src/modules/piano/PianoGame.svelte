<script lang="ts">
  import { getContext, onDestroy, onMount } from 'svelte';
  import { version } from '../../../package.json';
  import { bestKey, COMPAT_KEY, gameCopy, HOST_KEY, STATUS_BAR_KEY, publishResult, readBest, recordBestScore, submitFinishedRun, WinResultDialog, type CompatStatus, type MinigameHostApi, type StatusBarApi, type WinResult } from '../minigame-core';
  import { readPlayerId } from '../../lib/playerId';
  import { currentRuleset } from '../../lib/rulesetCatalog';
  import { fromShareCode, openShare, reportFinish, sessionBoardScreen, showSessionBoard, takeShareReplay, SessionBoard } from '../share';
  import { clearPianoShare, pianoShareSetting, rememberPianoShare } from './share';
  import { PianoAudio } from './audio';
  import { accuracy, buildChart, createRun, HIT_LINE_FROM_BOTTOM, MIN_NOTE_PX, PORTRAIT_LOOKAHEAD, PORTRAIT_MIN_NOTE_PX, isFinished, noteHeadY, noteHeight, press, release, starsFor, sweep, visualFallMs, type Run } from './engine';
  import { autoKeyboardOctave, clampKeyboardOctave, isPianoCode, keyboardRangeLabel, labelForMidi, midiForCode, SHIFT_DOWN_CODES, SHIFT_UP_CODES } from './keymap';
  import { buildKeys, clampOctave, noteName, octaveStart, songStartOctave, spanForWidth, type KeyDef } from './notes';
  import manifest from './module.json';
  import { PIANO_DIFFICULTIES, pianoRuleset, type PianoDifficulty } from './ruleset';
  import { SONGS, songById, type SongId } from './songs';
  import { METRO_LOOKAHEAD_MS, metroAccent, nextMetroBeat } from './metro';
  import { readPrefs, writePrefs } from './prefs';
  import type { PianoPrefs } from './store.ts';

  let { onExit }: { onExit: () => void } = $props();
  const c = gameCopy('piano');
  const rules = pianoRuleset(manifest.version)!;
  const audio = new PianoAudio();

  /** Songs sit on this octave's scale (C4..C5). */
  const SONG_OCTAVE = 4;
  const finePointer = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

  let prefs = $state<PianoPrefs>(readPrefs());
  let kbOctave = $state(clampKeyboardOctave(prefs.octave));
  let lastSessionId = $state<string | null>(null);
  // A fresh session after เล่นต่อ (minigame-core host remount) goes straight into the chosen song.
  const host = getContext<MinigameHostApi | undefined>(HOST_KEY);
  const statusBar = getContext<StatusBarApi | undefined>(STATUS_BAR_KEY);
  const compat = getContext<CompatStatus | undefined>(COMPAT_KEY);
  let blockedByCompat = false;
  let screen = $state<'menu' | 'song' | 'free'>('menu');
  let phase = $state<'play' | 'paused' | 'done'>('play');
  let labels = $state(finePointer);
  let kbUsed = $state(false);
  /** Inner width of the keyboard row, used to pick how many octaves fit. */
  let boardW = $state(typeof window === 'undefined' ? 824 : Math.max(320, window.innerWidth - 24));
  let hostEl = $state<HTMLDivElement | undefined>(undefined);
  const readPortrait = (): boolean => typeof window !== 'undefined' && window.matchMedia('(orientation: portrait)').matches;
  let portrait = $state(readPortrait());

  const span = $derived(spanForWidth(boardW));
  const octave = $derived(
    screen === 'song' ? songStartOctave(SONG_OCTAVE, span) : clampOctave(prefs.octave, span),
  );
  const viewStart = $derived(octaveStart(octave));
  const kbStart = $derived(octaveStart(kbOctave));
  const kbRangeLabel = $derived(keyboardRangeLabel(kbOctave));
  const layout = $derived(buildKeys(viewStart, span));
  const whites = $derived(layout.keys.filter((k) => !k.black));
  const blacks = $derived(layout.keys.filter((k) => k.black));
  const timing = $derived(rules.difficulties[prefs.difficulty]);
  const visFall = $derived(visualFallMs(timing.fallMs, portrait ? PORTRAIT_LOOKAHEAD : 1));
  const noteMinPx = $derived(portrait ? PORTRAIT_MIN_NOTE_PX : MIN_NOTE_PX);
  const song = $derived(songById(prefs.song));

  let pressed = $state<Record<number, number>>({});
  let held = new Map<string, number>();
  /** Pointer/key id → hold-note index waiting for a release judgement. */
  let heldNote = new Map<string, number>();
  let tick = $state(0);
  let score = $state(0);
  let combo = $state(0);
  let msg = $state('');
  let msgKind = $state('');
  let msgTimer = 0;
  let wrongMidi = $state(-1);
  let fallH = $state(240);
  let winResult = $state<WinResult | null>(null);

  let run = null as Run | null;
  let startAt = 0;
  let pausedTotal = 0;
  let pauseStart = 0;
  let raf = 0;
  let nextMetro = 0;
  let doneTimer = 0;
  let finishing = false;
  let resizeObs: ResizeObserver | null = null;

  /** When `?pianoE2e=1`, screenshots and tests drive this clock instead of the wall clock. */
  const pianoE2e = typeof location !== 'undefined' && new URLSearchParams(location.search).has('pianoE2e');
  let e2eNow: number | null = null;
  const clock = (): number => (e2eNow != null ? e2eNow : performance.now());
  const songTime = (): number => (phase === 'paused' ? pauseStart : clock()) - startAt - pausedTotal;

  function flash(kind: string, text: string): void {
    window.clearTimeout(msgTimer);
    msg = text;
    msgKind = kind;
    msgTimer = window.setTimeout(() => (msg = ''), 650);
  }

  function noteDown(id: string, midi: number): void {
    if (held.has(id)) return;
    held.set(id, midi);
    pressed = { ...pressed, [midi]: (pressed[midi] ?? 0) + 1 };
    audio.noteOn(id, midi);
    if (screen === 'song' && phase === 'play' && run) {
      const res = press(run, midi, songTime(), timing, rules.scoring);
      if (res.kind === 'perfect' || res.kind === 'good') {
        flash(res.kind, c(res.kind));
        if (run.chart.notes[res.index]?.hold) heldNote.set(id, res.index);
      } else if (res.kind === 'wrong') {
        flash('wrong', c('wrong'));
        wrongMidi = midi;
        window.setTimeout(() => (wrongMidi = -1), 220);
      }
      score = Math.round(run.score);
      combo = run.combo;
    }
  }

  function noteUp(id: string, musical = true): void {
    const midi = held.get(id);
    if (midi === undefined) return;
    held.delete(id);
    const left = (pressed[midi] ?? 1) - 1;
    const next = { ...pressed };
    if (left <= 0) delete next[midi];
    else next[midi] = left;
    pressed = next;
    audio.release(id);
    const index = heldNote.get(id);
    if (index !== undefined) heldNote.delete(id);
    if (musical && screen === 'song' && phase === 'play' && run && index !== undefined) {
      const res = release(run, index, songTime(), timing, rules.scoring);
      if (res.kind === 'perfect' || res.kind === 'good') flash(res.kind, c(`release.${res.kind}`));
      else if (res.kind === 'miss') flash('miss', c('release.miss'));
      score = Math.round(run.score);
      combo = run.combo;
    }
  }

  const onWindowBlur = () => releaseAll();
  function releaseAll(musical = false): void {
    for (const id of [...held.keys()]) noteUp(id, musical);
    audio.releaseAll();
  }

  function shiftOctave(delta: number): void {
    if (screen === 'menu') return;
    const next = clampKeyboardOctave(kbOctave + delta);
    if (next === kbOctave) return;
    kbOctave = next;
    if (screen === 'free') {
      prefs = { ...prefs, octave: clampOctave(next, span) };
      writePrefs(prefs);
    }
  }

  function measureBoard(): void {
    const nextPortrait = readPortrait();
    if (nextPortrait !== portrait) portrait = nextPortrait;
    const el = hostEl;
    if (!el) return;
    const cs = getComputedStyle(el);
    const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const next = Math.max(0, el.clientWidth - (Number.isFinite(pad) ? pad : 0));
    if (Math.abs(next - boardW) >= 1) boardW = next;
  }

  function toggleMute(): void {
    prefs = { ...prefs, muted: !prefs.muted };
    audio.setMuted(prefs.muted);
    writePrefs(prefs);
  }

  function toggleMetronome(): void {
    prefs = { ...prefs, metronome: !prefs.metronome };
    writePrefs(prefs);
    if (prefs.metronome && screen === 'song' && phase === 'play') nextMetro = nextMetroBeat(songTime(), timing.beatMs);
  }

  const metroOn = $derived(prefs.metronome && prefs.difficulty === 'easy' && !prefs.muted);

  $effect(() => {
    statusBar?.setBack(() => (screen === 'menu' ? onExit() : toMenu()));
  });
  $effect(() => {
    statusBar?.setMetronome({
      on: prefs.metronome,
      toggle: toggleMetronome,
      onLabel: c('metro.on'),
      offLabel: c('metro.off'),
    });
  });
  $effect(() => {
    statusBar?.setDetail(`piano@${manifest.version}`);
  });

  function scheduleMetro(t: number): void {
    if (!metroOn || screen !== 'song' || phase !== 'play') return;
    const beatMs = timing.beatMs;
    while (nextMetro * beatMs <= t + METRO_LOOKAHEAD_MS) {
      const delaySec = (nextMetro * beatMs - t) / 1000;
      audio.click(metroAccent(nextMetro, rules.leadInBeats), delaySec);
      nextMetro += 1;
    }
  }

  function pickSong(id: SongId): void {
    prefs = { ...prefs, song: id };
    writePrefs(prefs);
  }
  function pickDifficulty(d: PianoDifficulty): void {
    prefs = { ...prefs, difficulty: d };
    writePrefs(prefs);
  }

  function startSong(): void {
    releaseAll();
    window.clearTimeout(doneTimer);
    winResult = null;
    screen = 'song';
    phase = 'play';
    finishing = false;
    rememberPianoShare({ song: song.id, level: prefs.difficulty });
    const chart = buildChart(song, timing, rules.leadInBeats, octaveStart(SONG_OCTAVE));
    run = createRun(chart);
    kbOctave = autoKeyboardOctave(chart.notes.map((n) => n.midi));
    heldNote.clear();
    score = 0;
    combo = 0;
    msg = '';
    if (pianoE2e) {
      e2eNow = 1_000_000;
      startAt = e2eNow;
    } else {
      startAt = performance.now();
    }
    pausedTotal = 0;
    pauseStart = 0;
  }

  function startFree(): void {
    releaseAll();
    window.clearTimeout(doneTimer);
    winResult = null;
    run = null;
    clearPianoShare();
    lastSessionId = null;
    screen = 'free';
    phase = 'play';
    msg = '';
    kbOctave = clampKeyboardOctave(prefs.octave);
  }

  async function sharePiano(): Promise<void> {
    const setting = pianoShareSetting();
    if (!lastSessionId || !setting || !winResult) return;
    await openShare({ sessionId: lastSessionId, setting, stats: { score: winResult.score ?? 0, timeMs: winResult.timeMs }, gameLabel: winResult.gameLabel });
  }

  function toMenu(): void {
    releaseAll();
    window.clearTimeout(doneTimer);
    winResult = null;
    run = null;
    screen = 'menu';
  }

  function togglePause(): void {
    if (screen !== 'song') return;
    if (phase === 'play') {
      phase = 'paused';
      pauseStart = clock();
      releaseAll();
    } else if (phase === 'paused') {
      pausedTotal += clock() - pauseStart;
      phase = 'play';
      nextMetro = nextMetroBeat(songTime(), timing.beatMs);
    }
  }

  // The host publishes compatibility; this game pauses itself when the profile is not met.
  $effect(() => {
    const ok = compat?.ok ?? true;
    if (!ok) {
      if (screen === 'song' && phase === 'play') {
        togglePause();
        blockedByCompat = true;
      } else {
        releaseAll();
      }
    } else if (blockedByCompat) {
      blockedByCompat = false;
      if (screen === 'song' && phase === 'paused') togglePause();
    }
  });

  async function finishSong(): Promise<void> {
    if (!run || phase === 'done') return;
    phase = 'done';
    const stars = starsFor(accuracy(run, rules.scoring), rules.stars);
    const finalScore = Math.round(run.score);
    const game = `piano-${song.id}`;
    const key = bestKey(game, prefs.difficulty);
    const timeMs = Math.round(run.chart.endMs);
    const rec = recordBestScore(key, finalScore, stars, timeMs);
    lastSessionId = null;
    if (stars >= 1) {
      lastSessionId = crypto.randomUUID();
      const me = readPlayerId();
      const setting = pianoShareSetting();
      await submitFinishedRun({
        sessionId: lastSessionId, playerId: me.playerId, nickname: me.nickname ?? '', game: 'piano', difficulty: prefs.difficulty,
        seed: setting?.seed ?? 1, score: finalScore, timeMs: Math.max(1000, timeMs), version: `${version};${currentRuleset('piano')}`, ruleset: currentRuleset('piano'), timestampMs: Date.now(),
        challengerSessionId: '', challengerNickname: '', challengerScore: 0, challengerTimeMs: 0,
      });
      const code = fromShareCode();
      if (code) { await reportFinish(code, lastSessionId); showSessionBoard(code, lastSessionId); }
    } else publishResult({ game: 'piano', won: false, puzzle: song.id, stars, ms: timeMs });
    if (fromShareCode() && lastSessionId) return;
    winResult = {
      game,
      gameLabel: `${c('title')} · ${c(`song.${song.id}`)}`,
      difficulty: c(`diff.${prefs.difficulty}`),
      stars,
      timeMs,
      bestMs: rec.current.timeMs,
      previousBestMs: rec.previous?.timeMs ?? null,
      isNewRecord: rec.isNewRecord,
      metric: 'score',
      score: finalScore,
      bestScore: rec.current.score ?? finalScore,
      previousBestScore: rec.previous?.score ?? null,
      subtitle: stars === 0 ? c('result.retry') : undefined,
      detail: c('result.detail', { p: run.perfect, g: run.good, m: run.miss, c: run.maxCombo }),
    };
  }

  function frame(): void {
    raf = requestAnimationFrame(frame);
    if (screen !== 'song' || !run || phase !== 'play') return;
    const t = songTime();
    scheduleMetro(t);
    if (sweep(run, t, timing) > 0) {
      flash('miss', c('miss'));
      combo = run.combo;
    }
    tick = (tick + 1) % 1_000_000;
    if (isFinished(run) && !finishing) {
      finishing = true;
      doneTimer = window.setTimeout(finishSong, Math.max(450, Math.round(visFall * HIT_LINE_FROM_BOTTOM + 250)));
    }
  }

  function isEditable(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (screen === 'menu' || isEditable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!isPianoCode(e.code)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (SHIFT_UP_CODES.includes(e.code)) return shiftOctave(1);
    if (SHIFT_DOWN_CODES.includes(e.code)) return shiftOctave(-1);
    if (phase === 'paused') return;
    if (!kbUsed) {
      kbUsed = true;
      labels = true;
    }
    const midi = midiForCode(e.code, kbStart);
    if (midi !== null) noteDown(`kb:${e.code}`, midi);
  }
  function onKeyUp(e: KeyboardEvent): void {
    if (isPianoCode(e.code)) noteUp(`kb:${e.code}`);
  }
  function onHide(): void {
    if (document.hidden) {
      if (screen === 'song' && phase === 'play') togglePause();
      else releaseAll();
    }
  }

  onMount(() => {
    const replay = takeShareReplay('piano');
    if (replay?.variant) {
      prefs = { ...prefs, song: replay.variant as typeof prefs.song, difficulty: (replay.level as typeof prefs.difficulty) ?? prefs.difficulty };
      startSong();
    }

    audio.setMuted(prefs.muted);
    if (host?.relaunch) startSong();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onHide);
    measureBoard();
    requestAnimationFrame(measureBoard);
    window.addEventListener('resize', measureBoard);
    window.addEventListener('orientationchange', measureBoard);
    if (typeof ResizeObserver === 'function' && hostEl) {
      resizeObs = new ResizeObserver(measureBoard);
      resizeObs.observe(hostEl);
    }
    raf = requestAnimationFrame(frame);
    if (pianoE2e) {
      (window as unknown as { __pianoE2e?: unknown }).__pianoE2e = {
        setTime: (ms: number) => {
          e2eNow = startAt + pausedTotal + ms;
          tick = (tick + 1) % 1_000_000;
        },
        time: () => songTime(),
        press: (midi: number) => noteDown(`e2e:${midi}`, midi),
        release: (midi: number) => noteUp(`e2e:${midi}`),
        snapshot: () =>
          run
            ? {
                combo: run.combo,
                score: Math.round(run.score),
                perfect: run.perfect,
                good: run.good,
                miss: run.miss,
                status: [...run.status],
                releaseStatus: [...run.releaseStatus],
                notes: run.chart.notes.map((n) => ({ id: n.id, at: n.at, midi: n.midi, releaseAt: n.releaseAt, hold: n.hold, beats: n.beats })),
              }
            : null,
      };
    }
  });

  onDestroy(() => {
    statusBar?.setBack(null);
    statusBar?.setMetronome(null);
    statusBar?.setDetail(null);
    cancelAnimationFrame(raf);
    window.clearTimeout(msgTimer);
    window.clearTimeout(doneTimer);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('resize', measureBoard);
    window.removeEventListener('orientationchange', measureBoard);
    resizeObs?.disconnect();
    resizeObs = null;
    audio.dispose();
    if (pianoE2e) delete (window as unknown as { __pianoE2e?: unknown }).__pianoE2e;
  });

  const keyByMidi = $derived(new Map(layout.keys.map((k) => [k.midi, k] as const)));

  /** Falling notes currently on screen: `bottom` px from the top of the lane area, `h` px tall. */
  const falling = $derived.by(() => {
    void tick;
    if (screen !== 'song' || !run) return [];
    const t = songTime();
    const out: { id: number; left: number; width: number; y: number; h: number; status: string; name: string; beats: number }[] = [];
    for (const note of run.chart.notes) {
      const status = run.status[note.id];
      const released = run.releaseStatus[note.id];
      const key = keyByMidi.get(note.midi);
      if (!key) continue;
      const bottom = noteHeadY(t, note.at, visFall, fallH);
      const h = noteHeight(note.durationMs, visFall, fallH, note.hold, HIT_LINE_FROM_BOTTOM, noteMinPx);
      if (bottom < 0 || bottom - h > fallH) continue;
      const width = (100 / layout.whites) * 0.86;
      let look = status ?? 'wait';
      if (note.hold && (status === 'perfect' || status === 'good') && released === null) look = 'holding';
      else if (status === 'miss' || released === 'miss') look = 'miss';
      else if (status === 'perfect' || status === 'good') look = status;
      out.push({ id: note.id, left: key.center - width / 2, width, y: bottom - h, h, status: look, name: noteName(note.midi).replace(/\d/, ''), beats: note.beats });
    }
    return out;
  });

  const progress = $derived.by(() => {
    void tick;
    if (screen !== 'song' || !run) return 0;
    return Math.min(100, Math.max(0, (songTime() / run.chart.endMs) * 100));
  });
  const progressPct = $derived(Math.round(progress));

  const heldNames = $derived(Object.keys(pressed).map((m) => noteName(Number(m))).join(' '));

  function bestStars(id: SongId): number {
    return readBest(bestKey(`piano-${id}`, prefs.difficulty))?.stars ?? 0;
  }

  function keyLabel(k: KeyDef): string | null {
    return labels ? labelForMidi(k.midi, kbStart) : null;
  }
  const showNames = $derived(screen === 'song' && timing.names);

  function down(e: PointerEvent, k: KeyDef): void {
    e.preventDefault();
    noteDown(`p${e.pointerId}`, k.midi);
  }
  function up(e: PointerEvent): void {
    noteUp(`p${e.pointerId}`);
  }
</script>

<div
  bind:this={hostEl}
  class="pn"
  data-testid="piano"
  data-screen={screen}
  data-phase={phase}
  data-difficulty={prefs.difficulty}
  data-song={prefs.song}
  data-span={span}
  data-octave={octave}
  data-kb-octave={kbOctave}
  data-board={Math.round(boardW)}
  data-labels={labels ? 'on' : 'off'}
  data-version={manifest.version}
  data-lookahead={portrait ? PORTRAIT_LOOKAHEAD : 1}
>
  <header class="top">
    {#if screen === 'song'}
      <div class="stat" aria-live="off"><span>{c('score')} <b data-testid="piano-score">{score}</b></span><span>{c('combo')} <b data-testid="piano-combo">x{combo}</b></span></div>
    {/if}
    <div class="tools">
      {#if screen !== 'menu'}
        <div class="oct" role="group" aria-label={c('range', { range: kbRangeLabel })}>
          <button type="button" class="ib" data-testid="piano-oct-down" aria-label={c('octaveDown')} disabled={kbOctave <= clampKeyboardOctave(0)} onclick={() => shiftOctave(-1)}>◀</button>
          <b class="rng" data-testid="piano-range">{kbRangeLabel}</b>
          <button type="button" class="ib" data-testid="piano-oct-up" aria-label={c('octaveUp')} disabled={kbOctave >= clampKeyboardOctave(99)} onclick={() => shiftOctave(1)}>▶</button>
        </div>
      {/if}
      {#if screen !== 'menu'}
        <button type="button" class="ib txt" class:on={labels} data-testid="piano-labels" aria-pressed={labels} aria-label={labels ? c('labelsOn') : c('labelsOff')} onclick={() => (labels = !labels)}>⌨</button>
      {/if}
      {#if screen === 'song'}
        <button type="button" class="ib" data-testid="piano-pause" aria-label={phase === 'paused' ? c('resume') : c('pause')} onclick={togglePause}>{phase === 'paused' ? '▶' : '⏸'}</button>
      {/if}
      <button type="button" class="ib" data-testid="piano-mute" aria-pressed={prefs.muted} aria-label={prefs.muted ? c('unmute') : c('mute')} onclick={toggleMute}>{prefs.muted ? '🔇' : '🔊'}</button>
    </div>
  </header>
  {#if screen === 'menu'}
    <main class="menu">
      <section class="songs-wrap" aria-label={c('menu.songs')}>
        <h2>{c('menu.songs')}</h2>
        <div class="songs" role="radiogroup" aria-label={c('menu.songs')} data-testid="piano-songs">
          {#each SONGS as s (s.id)}
            {@const st = bestStars(s.id)}
            <button type="button" role="radio" aria-checked={prefs.song === s.id} class="song" class:on={prefs.song === s.id} data-song={s.id} data-testid="piano-song-{s.id}" onclick={() => pickSong(s.id)}>
              <span>{c(`song.${s.id}`)}</span><i aria-label="stars">{'★'.repeat(st)}{'☆'.repeat(3 - st)}</i>
            </button>
          {/each}
        </div>
      </section>
      <section class="controls" aria-label={c('menu.level')}>
        <details class="how-box">
          <summary>{c('howto.title')}</summary>
          <p class="how">{c('howto.touch')}</p>
          <p class="how keys">{c('howto.keys')}</p>
        </details>
        <h2>{c('menu.level')}</h2>
        <div class="diffs" role="radiogroup" aria-label={c('menu.level')}>
          {#each PIANO_DIFFICULTIES as d (d)}
            <button type="button" role="radio" aria-checked={prefs.difficulty === d} class="diff" class:on={prefs.difficulty === d} data-diff={d} onclick={() => pickDifficulty(d)}>{c(`diff.${d}`)}</button>
          {/each}
        </div>
        <div class="plays">
          <button type="button" class="primary" data-testid="piano-start" onclick={startSong}>{c('menu.play')}</button>
          <button type="button" class="ghost" data-testid="piano-free" onclick={startFree}>{c('menu.free')}</button>
        </div>
      </section>
    </main>
  {:else}
    <div class="fall" bind:clientHeight={fallH} data-testid="piano-fall">
      {#if screen === 'song'}
        <div class="prog"><i style="width:{progress}%"></i></div>
        {#each falling as n (n.id)}
          <div class="note {n.status}" data-note={n.id} data-beats={n.beats} data-h={Math.round(n.h)} style="left:{n.left}%;width:{n.width}%;height:{n.h}px;transform:translateY({n.y}px)">{showNames ? n.name : ''}</div>
        {/each}
        <div class="hitline"></div>
        <div class="msg {msgKind}" data-testid="piano-judgement" data-judgement={msg ? msgKind : ''} role="status">{msg || '\u00a0'}</div>
        {#if phase === 'paused'}<div class="paused">⏸ {c('pause')}</div>{/if}
        <span class="sr" data-testid="piano-progress" data-pct={progressPct}></span>
      {:else}
        <div class="freehint">
          <p>{c('free.hint')}</p>
          <p class="held" data-testid="piano-held">{heldNames || '\u00a0'}</p>
          <p class="how keys">{c('howto.keys')}</p>
        </div>
      {/if}
    </div>
    <div class="kbd" role="group" aria-label={c('keysAria')} data-testid="piano-keys" style="--whites:{layout.whites};--pn-white-w:{Math.max(24, boardW / layout.whites)}px">
      {#each whites as k (k.midi)}
        {@const lab = keyLabel(k)}
        <button type="button" class="key white" class:down={!!pressed[k.midi]} class:bad={wrongMidi === k.midi} data-midi={k.midi} data-note={k.name} style="left:{k.left}%;width:{k.width}%" aria-label={k.name} onpointerdown={(e) => down(e, k)} onpointerup={up} onpointercancel={up} onpointerleave={up} oncontextmenu={(e) => e.preventDefault()}>
          {#if showNames || k.name.startsWith('C')}<small class="nm">{showNames ? k.name.replace(/\d/, '') : k.name}</small>{/if}
          {#if lab}<b class="lb">{lab}</b>{/if}
        </button>
      {/each}
      {#each blacks as k (k.midi)}
        {@const lab = keyLabel(k)}
        <button type="button" class="key black" class:down={!!pressed[k.midi]} class:bad={wrongMidi === k.midi} data-midi={k.midi} data-note={k.name} style="left:{k.left}%;width:{k.width}%" aria-label={k.name} onpointerdown={(e) => down(e, k)} onpointerup={up} onpointercancel={up} onpointerleave={up} oncontextmenu={(e) => e.preventDefault()}>
          {#if lab}<b class="lb">{lab}</b>{/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

{#if winResult}
  {#if $sessionBoardScreen}
    <SessionBoard code={$sessionBoardScreen.code} sessionId={$sessionBoardScreen.sessionId} gameLabel={winResult?.gameLabel} onReplay={startSong} onClose={toMenu} />
  {/if}
  <WinResultDialog result={winResult} onReplay={startSong} onClose={toMenu} onShare={lastSessionId ? sharePiano : undefined} />
{/if}

<style>
  .pn {
    position: absolute;
    inset: 0;
    z-index: 9;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px calc(10px + env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom)) calc(10px + env(safe-area-inset-left));
    box-sizing: border-box;
    background: radial-gradient(120% 120% at 50% 0%, var(--surface) 0%, var(--surface) 70%);
    color: var(--text);
    overflow: hidden;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .top { display: flex; align-items: center; gap: 8px; flex: none; min-height: 42px; min-width: 0; }
  .ttl { min-width: 0; display: flex; flex-direction: column; }
  .ttl h1 { margin: 0; font-size: 16px; line-height: 1.1; white-space: nowrap; }
  .ver { font-size: 10px; opacity: 0.65; white-space: nowrap; }
  .stat { display: flex; gap: 14px; margin-left: 6px; font-weight: 800; font-size: 14px; }
  .stat b { font-variant-numeric: tabular-nums; color: var(--accent); }
  .tools { margin-left: auto; display: flex; align-items: center; gap: 6px; }
  .oct { display: flex; align-items: center; gap: 4px; }
  .rng { min-width: 74px; text-align: center; font-size: 14px; font-variant-numeric: tabular-nums; }
  .ib {
    min-width: 40px;
    height: 40px;
    border-radius: 12px;
    border: 2px solid var(--border);
    background: var(--chip);
    color: var(--text);
    font-size: 16px;
    font-weight: 800;
    padding: 0 6px;
  }
  .ib.on { background: var(--border); color: var(--accent-ink); }
  .ib:disabled { opacity: 0.35; }
  .menu { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; overflow: hidden; touch-action: pan-y; }
  .controls, .songs-wrap { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .songs-wrap { flex: 1 1 auto; min-height: 0; }
  .controls {
    flex: 0 0 auto;
    border-top: 1px solid var(--border);
    padding-top: 8px;
    background: var(--surface);
  }
  .controls h2, .songs-wrap h2 { margin: 0; font-size: 13px; color: var(--text-muted); font-weight: 700; }
  .plays { display: flex; flex-direction: column; gap: 6px; }
  .songs { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 6px; touch-action: pan-y; }
  .song { display: flex; flex-direction: row; align-items: center; justify-content: space-between; gap: 10px; width: 100%; min-height: 48px; padding: 8px 12px; border-radius: 12px; border: 2px solid var(--border); background: var(--chip); color: var(--text); font-weight: 700; font-size: 15px; text-align: left; }
  .song span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .song i { font-style: normal; color: var(--accent); letter-spacing: 2px; flex: 0 0 auto; }
  .song.on { border-color: var(--accent); background: var(--surface-2); color: var(--text); }
  .diffs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .diff { height: 40px; border-radius: 10px; border: 2px solid var(--border); background: var(--chip); color: var(--text); font-weight: 800; }
  .diff.on { border-color: var(--accent); background: var(--accent); color: var(--accent-ink); }
  .primary { height: 48px; border: 0; border-radius: 12px; background: var(--accent); color: var(--accent-ink); font-weight: 800; font-size: 17px; }
  .ghost { height: 42px; border-radius: 12px; border: 2px solid var(--border); background: transparent; color: var(--text); font-weight: 700; font-size: 15px; }
  .metro {
    height: 40px;
    border-radius: 10px;
    border: 2px solid var(--border);
    background: var(--chip);
    color: var(--text);
    font-weight: 700;
    font-size: 15px;
  }
  .metro.on {
    border-color: var(--piano-metro);
    background: var(--piano-metro);
    color: var(--piano-metro-ink);
  }
  .how-box { color: var(--text-muted); font-size: 12px; line-height: 1.35; }
  .how-box summary { cursor: pointer; font-weight: 700; color: var(--text); }
  .how { margin: 6px 0 0; font-size: 12px; line-height: 1.35; color: var(--text-muted); }
  @media (orientation: landscape) {
    .controls {
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-areas:
        "how how"
        "title title"
        "level plays"
        "metro metro";
      gap: 6px 10px;
      align-items: end;
    }
    .how-box { grid-area: how; }
    .controls h2 { grid-area: title; }
    .diffs { grid-area: level; }
    .metro { grid-area: metro; }
    .plays { grid-area: plays; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .primary, .ghost { height: 40px; font-size: 15px; }
    .diff { height: 36px; }
    .song { min-height: 40px; padding: 6px 12px; }
  }
  .fall { position: relative; flex: 1; min-height: 0; border-radius: 12px; background: linear-gradient(var(--surface-2), var(--surface)); overflow: hidden; border: 1px solid var(--border); --piano-hitline-from-bottom: 18%; }
  .prog { position: absolute; left: 0; right: 0; top: 0; height: 4px; background: color-mix(in srgb, var(--text) 12%, transparent); }
  .prog i { display: block; height: 100%; background: var(--accent); }
  .note { position: absolute; top: 0; border-radius: 8px; background: var(--piano-note); color: var(--accent-ink); font-weight: 800; font-size: 13px; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 3px; box-sizing: border-box; border: 2px solid color-mix(in srgb, var(--surface-2) 55%, transparent); will-change: transform; }
  .note.miss { background: var(--surface-2); color: var(--text-muted); border-color: transparent; opacity: 0.55; }
  .note.holding, .note.perfect, .note.good {
    background: var(--piano-note-hit);
    box-shadow: 0 0 14px var(--piano-note-hit);
    border-color: var(--piano-hitline);
  }
  .note.holding { outline: 2px solid var(--piano-hitline); }
  .hitline {
    position: absolute;
    left: 0;
    right: 0;
    bottom: var(--piano-hitline-from-bottom);
    height: 6px;
    background: var(--piano-hitline);
    box-shadow: 0 0 12px var(--piano-hitline), 0 0 2px var(--piano-hitline);
    border-radius: 2px;
    z-index: 3;
    pointer-events: none;
  }
  .msg { position: absolute; left: 0; right: 0; top: 14px; text-align: center; font-size: 22px; font-weight: 900; pointer-events: none; }
  .msg.perfect { color: var(--accent); }
  .msg.good { color: var(--success); }
  .msg.miss, .msg.wrong { color: var(--danger); }
  .paused { position: absolute; inset: 0; display: grid; place-items: center; background: var(--scrim); font-size: 22px; font-weight: 800; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; }
  .freehint { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 6px; padding: 8px 18px; text-align: center; }
  .freehint p { margin: 0; font-size: 13px; opacity: 0.85; }
  .held { font-size: 26px !important; font-weight: 900; color: var(--accent); min-height: 34px; opacity: 1 !important; }
  .kbd { position: relative; flex: none; height: clamp(120px, 42%, 46vh); border-radius: 10px; touch-action: none; }
  @media (orientation: portrait) {
    .kbd { height: clamp(120px, calc(var(--pn-white-w, 48px) * 4), 28vh); }
  }
  .key { position: absolute; top: 0; margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 2px; touch-action: none; transition: background 60ms linear, transform 60ms linear; }
  .key.white { height: 100%; background: var(--piano-key-white); border: 1px solid var(--piano-key-white-edge); border-radius: 0 0 8px 8px; color: var(--piano-key-white-ink); box-sizing: border-box; padding-bottom: 6px; z-index: 1; }
  .key.black { height: 62%; background: var(--piano-key-black); border-radius: 0 0 6px 6px; color: var(--piano-key-black-ink); z-index: 2; padding-bottom: 6px; border: 1px solid var(--piano-key-edge); box-sizing: border-box; }
  .key.white.down { background: var(--piano-key-white-down); }
  .key.black.down { background: var(--piano-key-black-down); }
  .key.bad { background: var(--danger) !important; }
  .key .nm { font-size: 11px; font-weight: 700; opacity: 0.7; }
  .key .lb { font-size: 14px; font-weight: 900; background: var(--piano-key-label); border-radius: 6px; padding: 1px 6px; }
  .key.black .lb { background: var(--piano-key-label-on-black); font-size: 12px; padding: 1px 4px; }
  @media (max-width: 480px) {
    .top { gap: 4px; min-height: 32px; }
    .stat { gap: 6px; margin-left: 0; font-size: 12px; flex: 0 1 auto; min-width: 0; }
    .tools { gap: 3px; flex: 1 0 auto; min-width: 0; justify-content: flex-end; }
    .oct { gap: 2px; min-width: 0; }
    .rng { min-width: 0; font-size: 12px; }
    .ib { min-width: 28px; width: 28px; height: 28px; padding: 0; font-size: 13px; border-width: 1px; border-radius: 8px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .key { transition: none; }
  }
</style>
