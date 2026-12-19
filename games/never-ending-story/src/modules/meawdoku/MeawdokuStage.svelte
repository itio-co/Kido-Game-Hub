<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { appStorage } from '../../lib/deployment';
  import { getLocale, t } from '../../lib/i18n';
  import { FirstClearPage, LabDialog, formatTime, peekFirstClearPage, takeFirstClearPage } from '../minigame-core';
  import { labPuzzle, tutorialPuzzle } from './boards.ts';
  import { colOf, rowOf } from './engine.ts';
  import { finishRun } from './events.ts';
  import {
    TAP_MS, acceptHint, autoX, clearX, dragX, erase, highlights, hintsLeft, livesLeft, newRun, placeCat, runFacts,
    select, setMode, showHint, tick, toggleX, undo, type Hint, type Run,
  } from './game.ts';
  import { DIFFICULTIES, SIZE, type Difficulty } from './generator.ts';
  import { dur, motionOn } from './motion.ts';
  import { settingsFor, meawdokuProfiles, type MeawdokuSettings } from './profiles.ts';
  import { liveScore } from './ruleSets.ts';
  import {
    buzz, playCatBad, playCatOk, playClearX, playDragX, playHintAccept, playHintCancel, playHintOpen,
    playLose, playLoseLife, playPlaceX, playRemoveX, playTap, playUndo, playWin, preloadSfx, resumeSfx, sfxEnabled, sfxPrepared,
  } from './sfx.ts';

  let { onExit, onResult }: { onExit: () => void; onResult?: (r: { won: boolean; stars: number; difficulty: Difficulty; board: number }) => void } = $props();

  const PREFS_KEY = 'nes.meawdoku.lab.v1';
  const RUN_KEY = 'nes.meawdoku.run.v1';
  const CUSHION = ['var(--mwd-c0)', 'var(--mwd-c1)', 'var(--mwd-c2)', 'var(--mwd-c3)', 'var(--mwd-c4)', 'var(--mwd-c5)', 'var(--mwd-c6)', 'var(--mwd-c7)', 'var(--mwd-c8)', 'var(--mwd-c9)'];
  type Prefs = { difficulty: Difficulty; profile: string; boards: Record<Difficulty, number> };
  type Saved = { run: Run; profile: string; pick: string };
  type Phase = 'intro' | 'building' | 'play' | 'end';
  type Fx = { id: number; kind: 'xin' | 'xout' | 'drag' | 'cat' | 'bad' | 'clear' | 'auto' | 'undo'; cells: number[]; focus: number };

  function readJson<T>(key: string): T | null {
    try { const s = appStorage.getItem(key); return s ? (JSON.parse(s) as T) : null; } catch { return null; }
  }
  function writeJson(key: string, v: unknown): void {
    try { if (v === null) appStorage.removeItem(key); else appStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ }
  }

  const stored = readJson<Prefs>(PREFS_KEY);
  let difficulty = $state<Difficulty>(stored && DIFFICULTIES.includes(stored.difficulty) ? stored.difficulty : 'easy');
  let pick = $state(stored?.profile ?? '');
  let boards = $state<Record<Difficulty, number>>({ easy: 1, normal: 1, hard: 1, ...(stored?.boards ?? {}) });
  let saved = $state<Saved | null>(readJson<Saved>(RUN_KEY));
  $effect(() => { writeJson(PREFS_KEY, { difficulty, profile: pick, boards }); });

  let phase = $state<Phase>('intro');
  let run = $state<Run | null>(null);
  let profileId = $state('');
  let settings = $state<MeawdokuSettings>(settingsFor('easy').values);
  let hint = $state<Hint | null>(null);
  let msg = $state('');
  let result = $state<{ stars: number; score: number; won: boolean; tutorial: boolean } | null>(null);
  let fx = $state<Fx | null>(null);
  let sfxReady = $state(false);
  let boardEl = $state<HTMLDivElement | null>(null);
  let fxId = 0;
  let endTimer = 0;
  let arm: { cell: number; at: number; timer: number } | null = null;
  let drag: { pointer: number; cells: number[]; erase: boolean; moved: boolean; origin: Run } | null = null;

  const preview = $derived(settingsFor(difficulty, pick || null));
  const profileChoices = $derived(meawdokuProfiles.list().filter((p) => !p.hidden));
  const howto = $derived(t('meawdoku.howto').split('\n').map((s) => s.trim()).filter(Boolean));
  const n = $derived(run?.puzzle.size ?? SIZE[difficulty]);
  const hl = $derived(run ? highlights(run, settings) : null);
  const left = $derived(run ? hintsLeft(run, settings) : 0);
  const fish = $derived(run ? livesLeft(run, settings) : settings.lives === 'off' ? null : Number(settings.lives));
  const live = $derived(run ? (run.status === 'lost' ? 0 : liveScore(runFacts(run, profileId, settings))) : 0);
  const clock = $derived(!run || settings.timer === 'hidden' ? '' : formatTime(run.elapsedMs));
  const still = $derived(!motionOn(settings.animations));
  const hear = (): boolean => sfxEnabled(settings.sound);

  function textOf(l: unknown, fallback: string): string {
    if (typeof l === 'string') return l;
    if (l && typeof l === 'object') { const o = l as { th?: string; en?: string }; return (getLocale() === 'en' ? o.en : o.th) || o.th || o.en || fallback; }
    return fallback;
  }
  function rulesLine(s: MeawdokuSettings, d: Difficulty): string {
    const lives = s.lives === 'off' ? t('meawdoku.rule.noLose') : t('meawdoku.rule.lives', { n: s.lives });
    const hints = s.maxHints === null ? t('meawdoku.rule.hintsUnlimited') : s.maxHints === 0 ? t('meawdoku.rule.hintsNone') : t('meawdoku.rule.hints', { n: s.maxHints });
    return `${t('meawdoku.board', { n: boards[d] })} · ${t('meawdoku.size', { n: SIZE[d] })} · ${lives} · ${hints}`;
  }
  function warm(): void {
    preloadSfx();
    sfxReady = sfxPrepared();
  }
  function wake(): void { resumeSfx(); warm(); }

  function flash(kind: Fx['kind'], cells: number[], focus = cells[0] ?? -1, ms = 160): void {
    const id = ++fxId;
    fx = { id, kind, cells, focus };
    window.setTimeout(() => { if (fx?.id === id) fx = null; }, still ? 0 : ms);
  }
  function changed(prev: number[], next: number[]): number[] {
    const out: number[] = [];
    for (let i = 0; i < next.length; i++) if (next[i] !== prev[i]) out.push(i);
    return out;
  }
  function commit(next: Run): void {
    if (!run || next === run) return;
    const prev = run.marks;
    const cells = changed(prev, next.marks);
    const was = run.status;
    const gainedCat = cells.filter((i) => next.marks[i] === 2);
    const lostLife = next.mistakes > run.mistakes;
    run = next;
    if (lostLife) {
      const focus = cells[0] ?? next.selected;
      const shake = conflictOf(next, focus);
      flash('bad', shake, focus, 400);
      playCatBad(hear());
      playLoseLife(hear());
      buzz(settings.haptics, 25);
    } else if (gainedCat.length) {
      flash('cat', gainedCat, gainedCat[0], 350);
      playCatOk(hear());
      buzz(settings.haptics, 10);
    } else if (cells.some((i) => next.marks[i] === 0 && prev[i] === 1)) {
      flash('xout', cells.filter((i) => next.marks[i] === 0), cells[0], 100);
      playRemoveX(hear());
    } else if (cells.some((i) => next.marks[i] === 1)) {
      flash('xin', cells.filter((i) => next.marks[i] === 1), cells[0], 120);
      playPlaceX(hear());
    }
    if (was === 'play' && next.status !== 'play') finish();
  }
  function conflictOf(r: Run, cell: number): number[] {
    if (cell < 0) return [];
    const size = r.puzzle.size;
    const row = Math.floor(cell / size);
    const col = cell % size;
    const rg = r.puzzle.regions[cell];
    const out = [cell];
    for (let i = 0; i < r.marks.length; i++) {
      if (r.marks[i] !== 2) continue;
      const rr = Math.floor(i / size);
      const cc = i % size;
      if (rr === row || cc === col || r.puzzle.regions[i] === rg || (Math.abs(rr - row) <= 1 && Math.abs(cc - col) <= 1)) out.push(i);
    }
    return out;
  }

  function begin(d: Difficulty, board: number, tutorial = false): void {
    difficulty = d;
    phase = 'building';
    hint = null; msg = ''; result = null; fx = null;
    warm();
    window.setTimeout(() => {
      const p = tutorial ? { ...tutorialPuzzle(), board: 0, tutorial: true } : { ...labPuzzle(d, board), tutorial: false };
      const chosen = settingsFor(d, pick || null);
      profileId = chosen.id;
      settings = chosen.values;
      run = newRun(p);
      phase = 'play';
      last = performance.now();
    }, 20);
  }
  function start(): void { wake(); playTap(hear()); begin(difficulty, boards[difficulty]); }
  function lesson(): void { wake(); playTap(hear()); begin(difficulty, boards[difficulty], true); }
  function resume(): void {
    if (!saved) return;
    wake(); playTap(hear());
    const s = saved;
    run = s.run; pick = s.pick; difficulty = s.run.puzzle.difficulty;
    const chosen = settingsFor(difficulty, s.profile);
    profileId = chosen.id; settings = chosen.values;
    hint = null; msg = ''; result = null;
    phase = 'play';
    last = performance.now();
  }
  function finish(): void {
    if (!run) return;
    hint = null;
    const tutorial = !!run.puzzle.tutorial;
    if (!tutorial) {
      const facts = runFacts(run, profileId, settings);
      const out = finishRun(facts, run.puzzle.difficulty + '-' + (run.puzzle.board ?? 0));
      result = { stars: out.stars, score: out.score, won: facts.won, tutorial: false };
      onResult?.({ won: facts.won, stars: out.stars, difficulty: run.puzzle.difficulty, board: run.puzzle.board ?? 0 });
    } else result = { stars: 0, score: 0, won: run.status === 'won', tutorial: true };
    writeJson(RUN_KEY, null); saved = null;
    if (run.status === 'won') playWin(hear()); else playLose(hear());
    const wait = dur(settings.animations, run.status === 'won' ? 900 : 500);
    if (wait <= 0) phase = 'end';
    else endTimer = window.setTimeout(() => { phase = 'end'; }, wait);
  }
  function nextBoard(): void {
    const d = run?.puzzle.difficulty ?? difficulty;
    if (run?.puzzle.tutorial) { begin(d, boards[d], true); return; }
    boards = { ...boards, [d]: (run?.puzzle.board ?? boards[d]) + 1 };
    begin(d, boards[d]);
  }
  function replay(): void {
    if (!run) return;
    if (run.puzzle.tutorial) begin(run.puzzle.difficulty, 0, true);
    else begin(run.puzzle.difficulty, run.puzzle.board ?? boards[run.puzzle.difficulty]);
  }

  $effect(() => {
    if (phase === 'play' && run && run.status === 'play') {
      const s: Saved = { run: $state.snapshot(run) as Run, profile: profileId, pick };
      writeJson(RUN_KEY, s); saved = s;
    }
  });

  function cellAt(x: number, y: number): number | null {
    const b = boardEl?.getBoundingClientRect();
    if (!b || !run) return null;
    if (x < b.left || y < b.top || x >= b.right || y >= b.bottom) return null;
    const size = run.puzzle.size;
    const c = Math.min(size - 1, Math.max(0, Math.floor(((x - b.left) / b.width) * size)));
    const r = Math.min(size - 1, Math.max(0, Math.floor(((y - b.top) / b.height) * size)));
    return r * size + c;
  }
  function clearArm(): void {
    if (!arm) return;
    window.clearTimeout(arm.timer);
    arm = null;
  }
  function down(e: PointerEvent): void {
    if (!run || phase !== 'play' || run.status !== 'play' || hint) return;
    wake();
    e.preventDefault();
    const cell = cellAt(e.clientX, e.clientY);
    if (cell == null) return;
    if (settings.controls === 'hamdoku' && arm && arm.cell === cell && performance.now() - arm.at < TAP_MS) {
      clearArm();
      run = select(run, cell);
      commit(placeCat(run, settings, cell));
      return;
    }
    clearArm();
    boardEl?.setPointerCapture(e.pointerId);
    drag = { pointer: e.pointerId, cells: [cell], erase: run.marks[cell] === 1, moved: false, origin: run };
  }
  function move(e: PointerEvent): void {
    if (!drag || !run || e.pointerId !== drag.pointer) return;
    const cell = cellAt(e.clientX, e.clientY);
    if (cell == null || drag.cells.includes(cell)) return;
    drag.moved = true;
    clearArm();
    drag.cells.push(cell);
    const next = dragX(drag.origin, drag.cells, drag.erase);
    if (next !== drag.origin) {
      run = next;
      flash(drag.erase ? 'xout' : 'drag', drag.cells.slice(), cell, 80);
      if (drag.erase) playRemoveX(hear()); else playDragX(hear(), drag.cells.length - 1);
    }
  }
  function up(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointer || !run) return;
    const d = drag;
    drag = null;
    if (d.moved) return;
    const cell = d.cells[0];
    if (settings.controls === 'modeToggle') {
      run = select(run, cell);
      if (run.marks[cell] === 2) return;
      if (run.mode === 'cat') commit(placeCat(run, settings, cell));
      else commit(toggleX(run));
      return;
    }
    if (run.marks[cell] === 2) { run = select(run, cell); return; }
    if (arm && arm.cell === cell) {
      clearArm();
      run = select(run, cell);
      commit(placeCat(run, settings, cell));
      return;
    }
    clearArm();
    run = select(run, cell);
    arm = { cell, at: performance.now(), timer: window.setTimeout(() => { arm = null; if (run && run.status === 'play') commit(toggleX(select(run, cell))); }, TAP_MS) };
  }

  function back(): void {
    if (!run) return;
    const next = undo(run, settings);
    if (next === run) return;
    const cells = changed(run.marks, next.marks);
    run = next;
    flash('undo', cells, cells[0] ?? -1, 150);
    playUndo(hear());
  }
  function wipe(): void {
    if (!run) return;
    const next = clearX(run);
    if (next === run) return;
    const cells = changed(run.marks, next.marks);
    run = next;
    flash('clear', cells, -1, 150);
    playClearX(hear());
  }
  function fill(): void {
    if (!run) return;
    const next = autoX(run);
    if (next === run) return;
    const cells = changed(run.marks, next.marks);
    run = next;
    flash('auto', cells, cells[0] ?? -1, 60 * Math.min(cells.length, 8));
    cells.forEach((_, i) => playDragX(hear(), i));
  }
  function askHint(): void {
    if (!run || hint) return;
    const got = showHint(run, settings);
    if (!got) { msg = t('meawdoku.msg.noHints'); return; }
    run = got.run; hint = got.hint; msg = '';
    playHintOpen(hear());
  }
  function cancelHint(): void { hint = null; playHintCancel(hear()); }
  function takeHint(): void {
    if (!run || !hint) return;
    const h = hint;
    hint = null;
    commit(acceptHint(run, settings, h));
    playHintAccept(hear());
  }
  function flipMode(): void {
    if (!run) return;
    run = setMode(run, run.mode === 'x' ? 'cat' : 'x');
    playTap(hear());
  }
  function onKey(e: KeyboardEvent): void {
    if (phase !== 'play' || !run || hint || run.status !== 'play') return;
    const size = run.puzzle.size;
    if ((e.key === 'z' || e.key === 'Z') && !e.metaKey && !e.ctrlKey && !e.altKey) { back(); e.preventDefault(); return; }
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'Backspace') {
      if (run.selected < 0) run = select(run, 0);
      if (e.key === ' ') commit(toggleX(run));
      else if (e.key === 'Enter') commit(placeCat(run, settings));
      else commit(erase(run));
      e.preventDefault();
      return;
    }
    if (!e.key.startsWith('Arrow')) return;
    const cur = run.selected < 0 ? 0 : run.selected;
    const r = rowOf(size, cur);
    const c = colOf(size, cur);
    const [dr, dc] = e.key === 'ArrowUp' ? [-1, 0] : e.key === 'ArrowDown' ? [1, 0] : e.key === 'ArrowLeft' ? [0, -1] : [0, 1];
    run = select(run, ((r + dr + size) % size) * size + ((c + dc + size) % size));
    e.preventDefault();
  }
  function why(h: Hint): string {
    if (h.technique === 'single') return t('meawdoku.why.single.' + (h.unit ?? 'region'), { n: (h.index ?? 0) + 1 });
    if (h.technique === 'regionInLine') return t('meawdoku.why.regionInLine');
    if (h.technique === 'lineInRegion') return t('meawdoku.why.lineInRegion');
    if (h.technique === 'regionSet') return t('meawdoku.why.regionSet');
    if (h.technique === 'lineSet') return t('meawdoku.why.lineSet');
    return t('meawdoku.why.contradiction');
  }

  let last = 0;
  let timer = 0;
  onMount(() => {
    warm();
    timer = window.setInterval(() => {
      const now = performance.now();
      const dt = now - last; last = now;
      if (phase === 'play' && run && run.status === 'play' && document.visibilityState === 'visible') {
        const next = tick(run, dt);
        if (next !== run) run = next;
      }
    }, 250);
  });
  onDestroy(() => { window.clearInterval(timer); window.clearTimeout(endTimer); clearArm(); });

  let clearPage = $state(false);
  let afterClear = $state<(() => void) | null>(null);
  function afterWin(action: () => void): void {
    if (result?.tutorial || !peekFirstClearPage()) { action(); return; }
    afterClear = action;
    clearPage = true;
  }
  function finishClear(): void {
    takeFirstClearPage();
    clearPage = false;
    const action = afterClear;
    afterClear = null;
    action?.();
  }
  const label = (c: number) => run ? t('meawdoku.cellLabel', { r: rowOf(run.puzzle.size, c) + 1, c: colOf(run.puzzle.size, c) + 1 }) : '';
  function mood(i: number): string {
    if (!run) return 'normal';
    if (run.status === 'won') return 'happy';
    if (run.status === 'lost') return 'sad';
    if (fx?.kind === 'cat' && fx.cells.includes(i)) return 'happy';
    if (fx?.kind === 'bad' && fx.focus === i) return 'startled';
    return 'normal';
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="mwd" class:mwd-still={still} data-gameplay="minigame" data-testid="mwd-stage" data-phase={phase} data-difficulty={run?.puzzle.difficulty ?? difficulty} data-board={run?.puzzle.board ?? boards[difficulty]} data-mistakes={run?.mistakes ?? 0} data-hints={run?.hintsUsed ?? 0} data-profile={profileId} data-sfx={sfxReady ? 'ready' : 'wait'} data-controls={settings.controls}>
  {#if phase === 'intro'}
    <LabDialog testid="mg-howto-intro">
      <section class="mwd-card" data-testid="mwd-intro">
        <div class="mwd-hello" aria-hidden="true">{@render catFace('happy')}</div>
        <ul class="mwd-howto" data-testid="mwd-howto">
          {#each howto as line}<li>{line}</li>{/each}
        </ul>
        <div class="mwd-field">
          <span id="mwd-diff-label">{t('meawdoku.diffLabel')}</span>
          <div class="mwd-seg" role="radiogroup" aria-labelledby="mwd-diff-label" data-testid="mwd-diff">
            {#each DIFFICULTIES as d (d)}
              <button type="button" role="radio" aria-checked={d === difficulty} class:sel={d === difficulty} data-testid="mwd-diff-btn" data-diff={d} onclick={() => (difficulty = d)}>{t('meawdoku.diff.' + d)}</button>
            {/each}
          </div>
        </div>
        <label class="mwd-field">{t('meawdoku.profileLabel')}
          <select bind:value={pick} data-testid="mwd-profile">
            <option value="">{t('meawdoku.profileAuto')}</option>
            {#each profileChoices as p (p.id)}<option value={p.id}>{textOf(p.label, p.id)}</option>{/each}
          </select>
        </label>
        <p class="mwd-rulesum" data-testid="mwd-rules">{rulesLine(preview.values, difficulty)}</p>
        <div class="mwd-row">
          {#if saved}<button type="button" class="mwd-ghost" data-testid="mwd-resume" onclick={resume}>{t('meawdoku.resume', { diff: t('meawdoku.diff.' + saved.run.puzzle.difficulty), n: saved.run.puzzle.tutorial ? 0 : saved.run.puzzle.board ?? 1 })}</button>{/if}
          <button type="button" class="mwd-ghost" data-testid="mwd-tutorial" onclick={lesson}>{t('meawdoku.tutorial')}</button>
        </div>
        <button type="button" class="mwd-primary" data-testid="mwd-start" onclick={start}>{t('meawdoku.start')}</button>
      </section>
    </LabDialog>
  {:else if phase === 'building'}
    <p class="mwd-building" data-testid="mwd-building" aria-live="polite">{t('meawdoku.building')}</p>
  {:else if run}
    <div class="mwd-info" data-testid="mwd-info">
      {#if settings.lives === 'off'}
        <span data-testid="mwd-lives" data-left="off">{t('meawdoku.livesOff', { n: run.mistakes })}</span>
      {:else}
        <span class="mwd-fish" data-testid="mwd-lives" data-left={fish} aria-label={t('meawdoku.lives')}>
          {#each Array.from({ length: Number(settings.lives) }, (_, i) => i) as i (i)}
            <svg class="mwd-mack" class:gone={i >= (fish ?? 0)} class:flip={fx?.kind === 'bad' && i === run.mistakes - 1} viewBox="0 0 48 24" aria-hidden="true">
              <ellipse cx="20" cy="12" rx="13" ry="7" fill="var(--mwd-fish)" stroke="var(--mwd-fish-ink)" stroke-width="1.6"/>
              <path d="M32 12l12-8v16z" fill="var(--mwd-fish-deep)" stroke="var(--mwd-fish-ink)" stroke-width="1.6" stroke-linejoin="round"/>
              <circle cx="12" cy="10" r="1.3" fill="var(--mwd-fish-ink)"/>
              <path d="M16 7c3 2 3 6 0 8" fill="none" stroke="var(--mwd-fish-ink)" stroke-width="1.2"/>
            </svg>
          {/each}
        </span>
      {/if}
      {#if clock}<span class="mwd-clock" data-testid="mwd-clock">{clock}</span>{/if}
      <span class="mwd-score" data-testid="mwd-score">{t('meawdoku.score', { n: phase === 'end' && result ? result.score : live })}</span>
    </div>
    <div class="mwd-info mwd-info2"><b>{run.puzzle.tutorial ? t('meawdoku.tutorialPlay') : t('meawdoku.diff.' + run.puzzle.difficulty) + ' · ' + t('meawdoku.board', { n: run.puzzle.board ?? 1 })}</b><span>{t('meawdoku.size', { n: run.puzzle.size })}</span></div>
    <ol class="mwd-strip" data-testid="mwd-strip">
      <li>{t('meawdoku.rule.row')}</li><li>{t('meawdoku.rule.col')}</li><li>{t('meawdoku.rule.region')}</li><li>{t('meawdoku.rule.touch')}</li>
    </ol>
    <div class="mwd-tray">
      <div class="mwd-board" class:mwd-borders={settings.showRegionBorders} class:mwd-patterns={settings.regionPatterns} class:win={run.status === 'won'} class:lose={run.status === 'lost'} bind:this={boardEl} role="grid" tabindex="0" aria-label={t('meawdoku.boardLabel')} data-testid="mwd-board" style="--n: {run.puzzle.size}" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
        {#each run.marks as mark, i (i)}
          {@const reg = run.puzzle.regions[i]}
          {@const c = i % run.puzzle.size}
          {@const r = Math.floor(i / run.puzzle.size)}
          <div
            class="mwd-cell p{reg}"
            class:bR={settings.showRegionBorders && c < run.puzzle.size - 1 && run.puzzle.regions[i + 1] !== reg}
            class:bB={settings.showRegionBorders && r < run.puzzle.size - 1 && run.puzzle.regions[i + run.puzzle.size] !== reg}
            class:area={hl?.area.has(i)}
            class:around={hl?.around.has(i)}
            class:sel={run.selected === i}
            class:hinted={!!hint && (hint.kind === 'cat' ? hint.cell === i : hint.cells.includes(i))}
            class:hintrel={!!hint && hint.kind === 'cat' && hint.cell !== i && hint.cells.includes(i)}
            class:pop={fx?.kind === 'cat' && fx.cells.includes(i)}
            class:bad={fx?.kind === 'bad' && fx.cells.includes(i)}
            role="gridcell"
            aria-label={label(i)}
            data-testid="mwd-cell"
            data-cell={i}
            data-mark={mark}
            data-region={reg}
            style="--cushion: {CUSHION[reg % CUSHION.length]}; --d: {(fx?.cells.indexOf(i) ?? 0) * (fx?.kind === 'drag' ? 80 : fx?.kind === 'auto' ? 60 : 0)}ms"
          >
            {#if mark === 2 || (fx?.kind === 'bad' && fx.focus === i)}
              {@render catFace(mood(i))}
            {:else if mark === 1}
              <span class="mwd-x" class:draw={!!fx && fx.cells.includes(i) && (fx.kind === 'xin' || fx.kind === 'drag' || fx.kind === 'auto')} class:out={!!fx && fx.kind === 'xout' && fx.cells.includes(i)} aria-hidden="true"></span>
            {/if}
          </div>
        {/each}
        {#if run.status === 'won' && !still}<div class="mwd-spark" aria-hidden="true"></div>{/if}
      </div>
    </div>
    <p class="mwd-msg" data-testid="mwd-msg" aria-live="polite">{msg}</p>
    {#if phase === 'play' && run.status === 'play'}
      {#if hint}
        <section class="mwd-hint" data-testid="mwd-hint" aria-live="polite">
          <p data-testid="mwd-hint-why">{why(hint)}</p>
          <div class="mwd-row">
            <button type="button" class="mwd-ghost" data-testid="mwd-hint-cancel" onclick={cancelHint}>{t('meawdoku.cancel')}</button>
            <button type="button" class="mwd-primary" data-testid="mwd-hint-accept" onclick={takeHint}>{t('meawdoku.accept')}</button>
          </div>
        </section>
      {:else}
        <div class="mwd-tools" data-testid="mwd-tools">
          {#if settings.undo}<button type="button" class="mwd-tool" data-testid="mwd-undo" disabled={!run.history.length} onclick={back}>{t('meawdoku.undo')}</button>{/if}
          {#if settings.maxHints !== 0}<button type="button" class="mwd-tool" data-testid="mwd-hint-btn" disabled={left <= 0} onclick={askHint}>{left === Infinity ? t('meawdoku.hint') : t('meawdoku.hintLeft', { n: left })}</button>{/if}
          <button type="button" class="mwd-tool" data-testid="mwd-clear" onclick={wipe}>{t('meawdoku.clearX')}</button>
          {#if settings.autoX}<button type="button" class="mwd-tool" data-testid="mwd-autox" onclick={fill}>{t('meawdoku.autoX')}</button>{/if}
          {#if settings.controls === 'modeToggle'}
            <button type="button" class="mwd-tool" class:on={run.mode === 'cat'} aria-pressed={run.mode === 'cat'} data-testid="mwd-mode" onclick={flipMode}>{run.mode === 'cat' ? t('meawdoku.modeCat') : t('meawdoku.modeX')}</button>
          {/if}
        </div>
      {/if}
    {:else if phase === 'end' && result}
      <LabDialog testid="mg-lab-win">
        <section class="mwd-end" data-testid={result.won ? 'mwd-win' : 'mwd-lose'}>
          <div class="mwd-hello" aria-hidden="true">{@render catFace(result.won ? 'happy' : 'sad')}</div>
          <p class="mwd-say">{result.tutorial ? t('meawdoku.tutorialDone') : result.won ? t('meawdoku.win') : t('meawdoku.lose')}</p>
          {#if !result.tutorial}
            <p class="mwd-stars" data-testid="mwd-stars" data-stars={result.stars} aria-label={t('meawdoku.starsLabel', { n: result.stars })}>
              {#each [1, 2, 3] as s (s)}<span class:on={s <= result.stars}>★</span>{/each}
            </p>
            <p class="mwd-final" data-testid="mwd-final-score">{t('meawdoku.score', { n: result.score })}</p>
            <p class="mwd-meta" data-testid="mwd-result">{settings.lives === 'off' ? t('meawdoku.resultLineFree', { time: formatTime(run.elapsedMs), m: run.mistakes, h: run.hintsUsed }) : t('meawdoku.resultLine', { time: formatTime(run.elapsedMs), m: run.mistakes, h: run.hintsUsed, life: fish ?? 0 })}</p>
          {/if}
          <div class="mwd-row">
            <button type="button" class="mwd-ghost" data-testid="mwd-retry" onclick={() => afterWin(replay)}>{t('meawdoku.retry')}</button>
            {#if !result.tutorial}<button type="button" class="mwd-primary" data-testid="mwd-next" onclick={() => afterWin(nextBoard)}>{result.won ? t('meawdoku.next') : t('meawdoku.newBoard')}</button>{/if}
          </div>
          <button type="button" class="mwd-ghost" data-testid="mwd-close" onclick={() => afterWin(onExit)}>{t('meawdoku.close')}</button>
        </section>
      </LabDialog>
    {/if}
  {/if}
</div>
{#if clearPage}
  <FirstClearPage gameLabel={t('meawdoku.title')} onContinue={finishClear} />
{/if}

{#snippet catFace(kind: string)}
  <svg class="mwd-cat {kind}" viewBox="0 0 64 64" aria-hidden="true">
    <path class="ear" d="M14 28 10 10l16 10z"/>
    <path class="ear" d="M50 28 54 10 38 20z"/>
    <circle class="head" cx="32" cy="36" r="20"/>
    <ellipse class="eye" cx="24" cy="34" rx="3" ry="3.6"/>
    <ellipse class="eye" cx="40" cy="34" rx="3" ry="3.6"/>
    <path class="nose" d="M32 40 30 43h4z"/>
    <path class="mouth flat" d="M26 46c2 3 10 3 12 0"/>
    <path class="mouth smile" d="M24 44c2.5 6 13.5 6 16 0"/>
    <path class="mouth frown" d="M26 50c2-4 10-4 12 0"/>
  </svg>
{/snippet}

<style>
  .mwd {
    position: absolute; inset: 0; display: flex; flex-direction: column; gap: 6px; padding: 8px 8px 10px; box-sizing: border-box;
    background: var(--surface); color: var(--text); overflow: hidden;
  }
  .mwd-card { margin: auto 8px; padding: 14px; border-radius: 18px; background: var(--hud); color: var(--text); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; box-shadow: 0 10px 24px color-mix(in srgb, var(--shade) 18%, transparent); }
  .mwd-hello { display: flex; justify-content: center; }
  .mwd-hello .mwd-cat { width: 72px; height: 72px; }
  .mwd-howto { margin: 0; padding: 6px 10px 6px 22px; border-radius: 12px; border: 1px dashed color-mix(in srgb, var(--accent) 70%, var(--border)); font-size: var(--fs-sm, 13px); line-height: 1.45; }
  .mwd-howto li { margin: 4px 0; }
  .mwd-field { display: grid; gap: 4px; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .mwd-field select { min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit; padding: 0 8px; }
  .mwd-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .mwd-seg button { min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2, var(--surface)); color: var(--text); font: inherit; font-weight: 800; }
  .mwd-seg button.sel { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
  .mwd-rulesum, .mwd-msg, .mwd-meta, .mwd-say { margin: 0; }
  .mwd-rulesum, .mwd-msg, .mwd-meta { font-size: var(--fs-sm, 13px); color: var(--text-muted); text-align: center; }
  .mwd-say { font-weight: 800; text-align: center; }
  .mwd-primary, .mwd-ghost, .mwd-tool { min-height: 44px; border-radius: 12px; font: inherit; font-weight: 800; border: 1px solid var(--border); padding: 0 12px; }
  .mwd-primary { background: var(--accent); color: var(--accent-ink); }
  .mwd-ghost, .mwd-tool { background: var(--hud); color: var(--text); }
  .mwd-tool { font-size: var(--fs-sm, 13px); }
  .mwd-tool.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  button:disabled { opacity: 0.45; }
  button:focus-visible, .mwd-cell:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .mwd-row { display: flex; gap: 8px; }
  .mwd-row > * { flex: 1; }
  .mwd-building { margin: auto; color: var(--text-muted); }
  .mwd-info { display: flex; align-items: center; gap: 8px; min-height: 28px; padding: 0 68px 0 2px; font-size: var(--fs-sm, 13px); font-variant-numeric: tabular-nums; }
  .mwd-info b { flex: 1; min-width: 0; }
  .mwd-info2 { min-height: 22px; }
  .mwd-clock, .mwd-score { font-weight: 800; white-space: nowrap; }
  .mwd-score, .mwd-final { color: var(--coin, var(--accent)); }
  .mwd-final { margin: 0; text-align: center; font-size: 20px; font-weight: 800; }
  .mwd-fish { display: flex; gap: 2px; }
  .mwd-mack { width: 28px; height: 16px; }
  .mwd-mack.gone { opacity: 0.25; }
  .mwd-mack.flip { animation: mwd-flip 400ms ease; }
  .mwd-strip { list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin: 0; padding: 0; }
  .mwd-strip li { margin: 0; padding: 4px 6px; border-radius: 8px; background: color-mix(in srgb, var(--accent) 12%, var(--surface)); font-size: 12px; font-weight: 700; text-align: center; }
  .mwd-tray { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 8px; border-radius: 18px; background: var(--mwd-wood); box-shadow: inset 0 0 0 3px var(--mwd-wood-edge), 0 8px 18px var(--mwd-ink-16); }
  .mwd-board {
    position: relative; width: min(100%, 100%); aspect-ratio: 1; max-height: 100%;
    display: grid; grid-template-columns: repeat(var(--n), 1fr); grid-template-rows: repeat(var(--n), 1fr);
    border-radius: 10px; overflow: hidden; background: var(--mwd-paper); touch-action: none; user-select: none;
  }
  .mwd-cell {
    position: relative; min-width: 0; min-height: 0; display: flex; align-items: center; justify-content: center;
    background-color: var(--cushion); border-right: 1px solid var(--mwd-ink-18); border-bottom: 1px solid var(--mwd-ink-18);
  }
  .mwd-borders .bR { border-right: 3px solid var(--mwd-ink); }
  .mwd-borders .bB { border-bottom: 3px solid var(--mwd-ink); }
  .mwd-patterns .p0 { background-image: repeating-linear-gradient(45deg, transparent 0 6px, var(--mwd-ink-16) 6px 7px); }
  .mwd-patterns .p1 { background-image: radial-gradient(circle, var(--mwd-ink-28) 1px, transparent 1.5px); background-size: 8px 8px; }
  .mwd-patterns .p2 { background-image: repeating-linear-gradient(0deg, transparent 0 5px, var(--mwd-ink-16) 5px 6px); }
  .mwd-patterns .p3 { background-image: repeating-linear-gradient(90deg, transparent 0 5px, var(--mwd-ink-16) 5px 6px); }
  .mwd-patterns .p4 { background-image: repeating-linear-gradient(-45deg, transparent 0 7px, var(--mwd-ink-16) 7px 8px); }
  .mwd-patterns .p5 { background-image: radial-gradient(circle at 30% 30%, var(--mwd-ink-20) 1.2px, transparent 1.6px); background-size: 9px 9px; }
  .mwd-patterns .p6 { background-image: repeating-linear-gradient(45deg, transparent 0 3px, var(--mwd-ink-12) 3px 4px), repeating-linear-gradient(-45deg, transparent 0 3px, var(--mwd-ink-12) 3px 4px); }
  .mwd-patterns .p7 { background-image: linear-gradient(var(--mwd-ink-14) 1px, transparent 1px); background-size: 100% 6px; }
  .mwd-patterns .p8 { background-image: linear-gradient(90deg, var(--mwd-ink-14) 1px, transparent 1px); background-size: 6px 100%; }
  .mwd-patterns .p9 { background-image: repeating-radial-gradient(circle at 50% 50%, transparent 0 3px, var(--mwd-ink-14) 3px 4px); }
  .mwd-cell.area { box-shadow: inset 0 0 0 100px color-mix(in srgb, var(--foam) 28%, transparent); }
  .mwd-cell.around { box-shadow: inset 0 0 0 100px color-mix(in srgb, var(--mwd-ink) 10%, transparent); }
  .mwd-cell.sel { box-shadow: inset 0 0 0 3px var(--accent); }
  .mwd-cell.hintrel { box-shadow: inset 0 0 0 100px color-mix(in srgb, var(--success) 28%, transparent); }
  .mwd-cell.hinted { box-shadow: inset 0 0 0 3px var(--success); animation: mwd-blink 0.9s ease-in-out infinite; }
  .mwd-cell.pop { animation: mwd-squash 350ms ease; }
  .mwd-cell.bad { animation: mwd-shake 400ms ease; }
  .mwd-x {
    width: 42%; height: 42%;
    background: linear-gradient(var(--mwd-x), var(--mwd-x)) center / 100% 3px no-repeat, linear-gradient(var(--mwd-x), var(--mwd-x)) center / 3px 100% no-repeat;
    transform: rotate(45deg);
  }
  .mwd-x.draw { animation: mwd-xin 120ms cubic-bezier(.2, .8, .2, 1) both; animation-delay: var(--d); }
  .mwd-x.out { animation: mwd-xout 100ms ease both; }
  .mwd-cat { width: 78%; height: 78%; overflow: visible; }
  .mwd-cat .ear, .mwd-cat .head { fill: var(--mwd-cream); stroke: var(--mwd-ink); stroke-width: 2.2; stroke-linejoin: round; }
  .mwd-cat .eye, .mwd-cat .nose { fill: var(--mwd-ink); }
  .mwd-cat .mouth { fill: none; stroke: var(--mwd-ink); stroke-width: 2; stroke-linecap: round; }
  .mwd-cat .smile, .mwd-cat .frown { display: none; }
  .mwd-cat.happy .flat, .mwd-cat.sad .flat { display: none; }
  .mwd-cat.happy .smile, .mwd-cat.sad .frown { display: inline; }
  .mwd-cat.happy .eye { transform: scaleY(0.35); transform-box: fill-box; transform-origin: center; }
  .mwd-cat.startled .eye { transform: scale(1.35); transform-box: fill-box; transform-origin: center; }
  .mwd-cell.pop .mwd-cat { animation: mwd-pop 350ms cubic-bezier(.2, .8, .2, 1); }
  .mwd-board.win .mwd-cat { animation: mwd-wave 900ms ease; }
  .mwd-board.lose { filter: saturate(0.7) brightness(0.92); }
  .mwd-spark { position: absolute; inset: 6%; pointer-events: none; background:
    radial-gradient(circle, var(--foam) 0 2px, transparent 3px) 10% 16% / 12px 12px,
    radial-gradient(circle, var(--mwd-spark) 0 2px, transparent 3px) 84% 20% / 14px 14px,
    radial-gradient(circle, var(--foam) 0 2px, transparent 3px) 20% 80% / 12px 12px,
    radial-gradient(circle, var(--mwd-spark) 0 2px, transparent 3px) 78% 76% / 14px 14px;
    animation: mwd-spark 900ms ease; }
  .mwd-tools { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; }
  .mwd-hint { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 14px; border: 2px solid var(--success, var(--accent)); background: var(--hud); }
  .mwd-hint p { margin: 0; line-height: 1.45; }
  .mwd-end { margin-right: 72px; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 16px; background: var(--hud); color: var(--text); border: 1px solid var(--border); box-shadow: 0 10px 24px color-mix(in srgb, var(--shade) 18%, transparent); }
  .mwd-stars { margin: 0; text-align: center; font-size: 28px; letter-spacing: 4px; color: var(--text-muted); }
  .mwd-stars .on { color: var(--coin, var(--accent)); }
  @keyframes mwd-xin { from { transform: rotate(45deg) scale(0.4); opacity: 0; } to { transform: rotate(45deg) scale(1); opacity: 1; } }
  @keyframes mwd-xout { to { transform: rotate(45deg) scale(0.4); opacity: 0; } }
  @keyframes mwd-pop { 0% { transform: translateY(-20%) scale(0.55); } 60% { transform: translateY(0) scale(1.08); } 100% { transform: none; } }
  @keyframes mwd-squash { 40% { transform: scale(0.96, 0.92); } 100% { transform: none; } }
  @keyframes mwd-shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-3px); } 75% { transform: translateX(3px); } }
  @keyframes mwd-flip { 0% { transform: rotate(0); opacity: 1; } 100% { transform: rotate(-50deg); opacity: 0.3; } }
  @keyframes mwd-blink { 0%, 100% { box-shadow: inset 0 0 0 3px var(--success); } 50% { box-shadow: inset 0 0 0 1px var(--success); } }
  @keyframes mwd-wave { 0%, 100% { transform: translateY(0); } 40% { transform: translateY(-12%); } }
  @keyframes mwd-spark { from { opacity: 0; transform: scale(0.8); } 40% { opacity: 1; } to { opacity: 0; transform: scale(1.15); } }
  .mwd-still .mwd-x, .mwd-still .mwd-cell, .mwd-still .mwd-cat, .mwd-still .mwd-mack, .mwd-still .mwd-spark { animation: none !important; }
  @media (prefers-reduced-motion: reduce) {
    .mwd-x, .mwd-cell, .mwd-cat, .mwd-mack, .mwd-spark { animation: none !important; }
  }
</style>
