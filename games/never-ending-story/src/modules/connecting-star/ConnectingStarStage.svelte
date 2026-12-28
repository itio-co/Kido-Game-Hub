<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { FirstClearPage, peekFirstClearPage, publishResult, ShareAction, takeFirstClearPage, LabDialog } from '../minigame-core';
  import { RewardCard } from '../item';
  import './rewards'; // the standalone lab bundle has its own item copy
  import {
    BOARD, DIFFICULTIES, GAME_ID, buildBoard, checkLines, drawLine, edgeKey, hintFor, nearestStar, snapUnits, starResult, startStroke, strokeLines, undoStroke,
    type Difficulty, type Point, type StarResult,
  } from './puzzle';
  import { puzzleById, starTheme } from './themes';
  import { connectingStarSettings } from './settings.ts';

  /** `theme` picks a themes.json entry; `onResult` is the seam an event uses later (the lab only logs it). */
  let { theme: themeId, onResult, onExit, fixedDifficulty }: { theme: string; onResult?: (result: StarResult) => void; onExit: () => void; /** An event picked the difficulty (Case 02 card): play it and hide the picker. */ fixedDifficulty?: Difficulty } = $props();

  const theme = $derived(starTheme(themeId));
  const line = (key: string, vars?: Record<string, string | number>) => t(`${theme.copy}.${key}`, vars);
  /** Theme copy, or empty when the theme (the default lab) has no such line. Event themes may still supply invite text. */
  const spoken = (key: string, vars?: Record<string, string | number>) => {
    const s = line(key, vars);
    return s === `${theme.copy}.${key}` ? '' : s;
  };
  const invite = $derived(['invite1', 'invite2'].map((k) => spoken(k)).filter(Boolean));
  const howto = $derived(t('connectingStar.howto').split('\n').map((s) => s.trim()).filter(Boolean));
  const nameOf = (id: string) => t(`connectingStar.c.${id}`);

  type Phase = 'intro' | 'lie' | 'play' | 'reveal';
  let phase = $state<Phase>('intro');
  /** God settings (module settings, `lab:connecting-star`): read once per mount. Code defaults = what the game did before. */
  const cfg = connectingStarSettings.get();
  let difficulty = $state<Difficulty>(cfg.startDifficulty);
  $effect.pre(() => { if (fixedDifficulty) difficulty = fixedDifficulty; });
  /** Hint steps: the theme's count, capped by the setting. */
  const maxHints = $derived(Math.min(theme.maxHints, cfg.maxHints));
  let puzzleId = $state('');
  $effect.pre(() => { if (!puzzleId || !theme.puzzles.includes(puzzleId)) puzzleId = theme.puzzles[0]; });
  const rule = $derived(theme.rules[difficulty]);
  const board = $derived(buildBoard(puzzleId || theme.puzzles[0], puzzleById(puzzleId || theme.puzzles[0]), rule.decoys, theme.seed));

  /** One stroke: the stars visited in order. `lines` are its lines, `tip` the end star the next line starts from. */
  let stroke = $state<number[]>([]);
  const lines = $derived(strokeLines(stroke));
  const tip = $derived(stroke.length ? stroke[stroke.length - 1] : null);
  let pointer = $state<Point | null>(null);
  /** Finger or mouse is down. `live`: it started on the end star (or began the stroke), so crossing stars draws lines. */
  let drag = $state<{ origin: number; live: boolean } | null>(null);
  /** Star whose line was just refused; ignored until the pointer leaves every star so a hover does not nag. */
  let refused: number | null = null;
  let hints = $state(0);
  let blink = $state<number | null>(null);
  let guide = $state<[number, number] | null>(null);
  let outline = $state(false);
  let msg = $state('');
  let flashLine = $state<string | null>(null);
  let flashStar = $state<number | null>(null);
  let startedAt = 0;
  let result = $state<StarResult | null>(null);
  let svg = $state<SVGSVGElement | undefined>(undefined);
  let timer = 0;
  let flashTimer = 0;
  /** Extra lines marked after a failing «ตรวจ». Cleared on undo, restart, or a new draw. */
  let wrongKeys = $state<string[]>([]);

  const showOutline = $derived(outline || rule.guide === 'outline');
  const title = $derived(rule.guide === 'none' && phase !== 'reveal' ? t('connectingStar.mystery') : nameOf(board.puzzle));

  const ends = (k: string) => k.split('-').map(Number) as [number, number];
  function clearAids(): void { blink = null; guide = null; }
  function start(): void {
    stroke = []; drag = null; refused = null; pointer = null; hints = 0; outline = false; msg = ''; result = null; flashLine = null; flashStar = null; wrongKeys = [];
    clearAids();
    phase = 'lie';
    window.clearTimeout(timer);
    timer = window.setTimeout(play, 900);
  }
  function play(): void {
    window.clearTimeout(timer);
    phase = 'play';
    startedAt = performance.now();
  }

  /** Pointer position in board units, plus the snap radius for this board size. */
  function at(e: PointerEvent): { p: Point; r: number } | null {
    if (!svg) return null;
    const box = svg.getBoundingClientRect();
    if (!box.width) return null;
    return { p: [((e.clientX - box.left) / box.width) * BOARD, ((e.clientY - box.top) / box.height) * BOARD], r: snapUnits(rule.snapPx, box.width) };
  }

  /** Gentle "no": a short message, a flash on the line or star in question and a small shake of the sky. Nothing is drawn. */
  function refuse(text: string, line: string | null, star: number | null): void {
    msg = text; flashLine = line; flashStar = star;
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      svg?.animate?.([{ transform: 'translateX(0)' }, { transform: 'translateX(-10px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(0)' }], { duration: 320, easing: 'ease-out' });
    }
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => { flashLine = null; flashStar = null; }, 700);
  }
  /** Try one line from `from` to `to` under the one-stroke rule. */
  function draw(from: number, to: number): boolean {
    const move = drawLine(stroke, from, to, board.stars.length);
    if (move.ok) { stroke = move.stroke; msg = ''; flashLine = null; flashStar = null; wrongKeys = []; clearAids(); maybeSolve(); return true; }
    if (move.reason === 'reuse') { refused = to; refuse(t('connectingStar.msg.reuse'), edgeKey(from, to), null); }
    else if (move.reason === 'notEnd') { refused = to; refuse(t('connectingStar.msg.notEnd'), null, tip); }
    return false;
  }

  function down(e: PointerEvent): void {
    const hit = at(e);
    const star = hit ? nearestStar(board, hit.p, hit.r) : null;
    if (!hit || star === null) return;
    if (!stroke.length) { stroke = startStroke(stroke, star, board.stars.length); msg = ''; wrongKeys = []; clearAids(); }
    drag = { origin: star, live: star === tip };
    refused = null;
    pointer = hit.p;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }
  function move(e: PointerEvent): void {
    if (!drag) return;
    const hit = at(e);
    if (!hit) return;
    pointer = hit.p;
    // crossing a star while dragging: a little tighter than the release radius so passing by does not draw a line
    const star = nearestStar(board, hit.p, hit.r * 0.6);
    if (star === null) { refused = null; return; }
    if (star === refused || star === drag.origin && !drag.live) return;
    if (drag.live) { if (star !== tip && draw(tip!, star) && drag) drag.origin = star; return; }
    // the drag began on a star that is not the end star: a line must start at the end star
    refused = star;
    refuse(t('connectingStar.msg.notEnd'), null, tip);
    drag = null; pointer = null;
  }
  function up(e: PointerEvent): void {
    if (!drag) return;
    const was = drag;
    drag = null;
    pointer = null;
    const hit = at(e);
    const target = hit ? nearestStar(board, hit.p, hit.r) : null;
    if (target === null || target === refused) return;
    // lifting is fine: the stroke stays, the end star stays lit, the next line goes on from it
    if (was.live) { if (target !== tip) draw(tip!, target); return; }
    // a tap on a star that is not the end star goes on from the end star
    if (target === was.origin) draw(tip!, target);
  }
  function cancel(): void { drag = null; pointer = null; }

  function undo(): void { stroke = undoStroke(stroke); msg = ''; clearAids(); flashLine = null; flashStar = null; wrongKeys = []; }
  function restart(): void { stroke = []; msg = ''; clearAids(); flashLine = null; flashStar = null; wrongKeys = []; }

  function hint(): void {
    if (hints >= maxHints) return;
    const h = hintFor(board, stroke, hints + 1);
    if (!h) return; // already complete: no hint spent
    hints += 1;
    clearAids();
    if (h.step === 1) { blink = h.star; msg = t(h.undo ? 'connectingStar.msg.hintBack' : stroke.length ? 'connectingStar.msg.hint1Go' : 'connectingStar.msg.hint1'); }
    else if (h.step === 2) { blink = h.from; guide = [h.from, h.to]; msg = t(h.undo ? 'connectingStar.msg.hintBack' : 'connectingStar.msg.hint2'); }
    else { outline = true; msg = t('connectingStar.msg.hint3'); }
  }

  /** Auto-check: when the stroke already solves the figure, settle the win. Incomplete or blocked-extra strokes stay in play (no nag). */
  function settleWin(c: ReturnType<typeof checkLines>): void {
    const res = starResult(themeId, theme, { puzzle: board.puzzle, difficulty, hints, ms: performance.now() - startedAt, check: c });
    result = res;
    // First-clear rule: a solved sky is the win. While the module is tagged isLab the clear is stored but no menu lists it.
    publishResult({ game: GAME_ID, won: res.won, theme: themeId, puzzle: res.puzzle, stars: res.stars, hints: res.hints, ms: res.ms });
    onResult?.(res);
    drag = null; clearAids();
    phase = 'reveal';
  }
  function maybeSolve(): void {
    if (phase !== 'play') return;
    const c = checkLines(board, strokeLines(stroke), rule);
    if (c.status === 'solved') settleWin(c);
  }

  let clearPage = $state(false);
  let afterClear = $state<(() => void) | null>(null);
  function afterWin(action: () => void): void {
    if (!peekFirstClearPage()) { action(); return; }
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
  function nextPuzzle(): void {
    const i = theme.puzzles.indexOf(board.puzzle);
    puzzleId = theme.puzzles[(i + 1) % theme.puzzles.length];
    start();
  }

  /** e2e / result shots: show a win screen without playing. Does not record a first clear. */
  function previewResult(hintCount = 0): void {
    window.clearTimeout(timer);
    window.clearTimeout(flashTimer);
    const id = puzzleId || theme.puzzles[0];
    const res = starResult(themeId, theme, {
      puzzle: id,
      difficulty,
      hints: hintCount,
      ms: 40000,
      check: { status: 'solved', extra: 0 },
    });
    result = res;
    phase = 'reveal';
  }
  onMount(() => {
    const w = window as Window & { __csPreviewResult?: typeof previewResult };
    w.__csPreviewResult = previewResult;
    return () => { if (w.__csPreviewResult === previewResult) delete w.__csPreviewResult; };
  });

  onDestroy(() => { window.clearTimeout(timer); window.clearTimeout(flashTimer); });
</script>

<div class="cs" data-gameplay="minigame" data-testid="cs-stage" data-phase={phase} data-theme={themeId} data-puzzle={board.puzzle} data-difficulty={difficulty}>
  {#if phase === 'intro'}
    <LabDialog testid="mg-howto-intro">
    <section class="card" data-testid="cs-intro">
      {#if invite.length}
        <div class="bubble">
          {#each invite as row, i (i)}<p>{row}</p>{/each}
        </div>
      {/if}
      <ul class="howto" data-testid="cs-howto">
        {#each howto as row, i (i)}<li>{row}</li>{/each}
      </ul>
      {#if !fixedDifficulty}
      <div class="diffs" role="radiogroup" aria-label={t('connectingStar.diffLabel')}>
        {#each DIFFICULTIES as d (d)}
          <button type="button" role="radio" aria-checked={difficulty === d} class="diff" class:on={difficulty === d} data-diff={d} onclick={() => (difficulty = d)}>{t(`connectingStar.diff.${d}`)}</button>
        {/each}
      </div>
      {/if}
      {#if theme.puzzles.length > 1}
        <label class="pick">
          <span>{t('connectingStar.puzzleLabel')}</span>
          <select bind:value={puzzleId} data-testid="cs-puzzle">
            {#each theme.puzzles as id (id)}<option value={id}>{t(`connectingStar.group.${puzzleById(id).group}`)} · {nameOf(id)}</option>{/each}
          </select>
        </label>
      {/if}
      <button type="button" class="primary" data-testid="cs-accept" onclick={start}>{line('accept')}</button>
      <button type="button" class="ghost" onclick={onExit}>{t('connectingStar.later')}</button>
    </section>
    </LabDialog>
  {:else if phase === 'lie'}
    <button type="button" class="lie" data-testid="cs-lie" onclick={play}>{t('connectingStar.lie')}</button>
  {:else}
    <div class="bar">
      <b class="name" data-testid="cs-name">{title}</b>
      {#if phase === 'play' && maxHints > 0}
        <button type="button" class="chip" data-testid="cs-hint" disabled={hints >= maxHints} onclick={hint}>{t('connectingStar.hintLeft', { n: maxHints - hints })}</button>
      {/if}
    </div>
    <div class="sky-wrap">
      <svg
        bind:this={svg}
        class="sky"
        class:done={phase === 'reveal'}
        viewBox="0 0 {BOARD} {BOARD}"
        role="application"
        aria-label={t('connectingStar.sky')}
        data-testid="cs-sky"
        onpointerdown={phase === 'play' ? down : undefined}
        onpointermove={phase === 'play' ? move : undefined}
        onpointerup={phase === 'play' ? up : undefined}
        onpointercancel={cancel}
      >
        {#if showOutline || phase === 'reveal'}
          <g class="outline" class:win={phase === 'reveal'} data-testid="cs-outline">
            {#each board.edges as [a, b] (edgeKey(a, b))}
              <line x1={board.stars[a].x} y1={board.stars[a].y} x2={board.stars[b].x} y2={board.stars[b].y} />
            {/each}
          </g>
        {/if}
        {#if phase === 'play'}
          <g class="lines">
            {#each lines as k (k)}
              {@const [a, b] = ends(k)}
              <line data-testid="cs-line" data-line={k} class:flash={flashLine === k} class:wrong={wrongKeys.includes(k)} data-wrong={wrongKeys.includes(k) ? '1' : undefined} x1={board.stars[a].x} y1={board.stars[a].y} x2={board.stars[b].x} y2={board.stars[b].y} />
            {/each}
            {#if guide}
              <line class="guide" data-testid="cs-guide" x1={board.stars[guide[0]].x} y1={board.stars[guide[0]].y} x2={board.stars[guide[1]].x} y2={board.stars[guide[1]].y} />
            {/if}
            {#if tip !== null && pointer && drag?.live}
              <line class="drag" x1={board.stars[tip].x} y1={board.stars[tip].y} x2={pointer[0]} y2={pointer[1]} />
            {/if}
          </g>
        {/if}
        {#each board.stars as s, i (i)}
          <g class="star" class:picked={tip === i} class:bad={flashStar === i} class:blink={blink === i} class:fig={phase === 'reveal' && s.figure} data-star={i} data-testid="cs-star">
            <circle class="halo" cx={s.x} cy={s.y} r="30" />
            <circle class="dot" cx={s.x} cy={s.y} r="13" />
          </g>
        {/each}
      </svg>
    </div>
    {#if phase === 'play'}
      <p class="msg" data-testid="cs-msg" aria-live="polite">{msg || t('connectingStar.help')}</p>
      <div class="row">
        <button type="button" class="ghost" data-testid="cs-undo" disabled={!stroke.length} onclick={undo}>{t('connectingStar.undo')}</button>
        <button type="button" class="ghost" data-testid="cs-restart" disabled={!stroke.length} onclick={restart}>{t('connectingStar.restart')}</button>
      </div>
    {:else if result}
      <LabDialog testid="mg-lab-win">
      <section class="win" data-testid="cs-reveal">
        <p class="say">{line('win', { name: nameOf(result.puzzle) })}</p>
        <p class="stars" data-testid="cs-stars" aria-label={t('connectingStar.resultLine', { stars: result.stars, hints: result.hints })}>
          {#each [1, 2, 3] as n (n)}<span class:on={n <= result.stars}>★</span>{/each}
        </p>
        <RewardCard event={{ game: GAME_ID, won: result.won, theme: result.theme, puzzle: result.puzzle }} />
        {#if result.reveal?.kind === 'text'}<p class="value" data-testid="cs-reveal-value">{t(result.reveal.key)}</p>
        {:else if result.reveal?.kind === 'number'}<p class="value num" data-testid="cs-reveal-value">{result.reveal.value}</p>
        {:else if result.reveal?.kind === 'image'}<img class="value" data-testid="cs-reveal-value" src={imageUrl(result.reveal.src)} alt={t(result.reveal.altKey)} />{/if}
        <p class="meta" data-testid="cs-result">{t('connectingStar.resultLine', { stars: result.stars, hints: result.hints })}{#if result.extraLines} · {t('connectingStar.msg.extraOk', { n: result.extraLines })}{/if}</p>
        <div class="row">
          <ShareAction payload={{ module: GAME_ID, gameLabel: t('connectingStar.title'), stars: result.stars, isLab: true }} />
          <button type="button" class="primary" data-testid="minigame-win-replay" onclick={() => afterWin(() => start())}>{t('minigame.winReplay')}</button>
          {#if theme.puzzles.length > 1}
            <button type="button" class="ghost" data-testid="cs-again" onclick={() => afterWin(nextPuzzle)}>{t('connectingStar.next')}</button>
          {/if}
          <button type="button" class="ghost" data-testid="cs-close" onclick={() => afterWin(onExit)}>{t('connectingStar.close')}</button>
        </div>
      </section>
      </LabDialog>
    {/if}
  {/if}
</div>
{#if clearPage}
  <FirstClearPage gameLabel={t('connectingStar.title')} onContinue={finishClear} />
{/if}

<style>
  .cs {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 10px 10px;
    box-sizing: border-box;
    background: linear-gradient(180deg, var(--cstar-sky, var(--room-void)), var(--cstar-sky-2, var(--surface)));
    color: var(--cstar-ink, var(--text));
    overflow: hidden;
  }
  /* right inset keeps the 64px GOD bubble off the how-to card (like the Lab header fix keeps it off the title) */
  .card { margin: auto 16px; padding: 14px; border-radius: 18px; background: var(--hud); color: var(--text); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }
  .bubble { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 8px 12px; }
  .bubble p { margin: 4px 0; line-height: 1.45; }
  .howto { margin: 0; padding: 6px 10px 6px 26px; border-radius: 10px; border: 1px dashed var(--accent); font-size: var(--fs-sm, 13px); line-height: 1.45; color: var(--text); }
  .howto li { margin: 4px 0; }
  .diffs { display: flex; gap: 8px; }
  .diff { flex: 1; border-radius: var(--radius-pill, 999px); padding: 8px 6px; border: 1px solid var(--border); background: transparent; color: var(--text); font-weight: 700; min-height: 40px; }
  .diff.on { background: var(--accent); color: var(--accent-ink); }
  .pick { display: grid; gap: 4px; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .pick select { min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; padding: 0 8px; }
  .primary, .ghost { min-height: 44px; border-radius: 12px; font-weight: 800; border: 1px solid var(--border); }
  .primary { background: var(--accent); color: var(--accent-ink); }
  .ghost { background: var(--hud); color: var(--text); }
  button:disabled { opacity: 0.5; }
  .lie { margin: auto; background: none; border: 0; color: inherit; font: inherit; font-weight: 700; text-align: center; padding: 24px; animation: fade 0.9s ease-out; }
  @keyframes fade { from { opacity: 0; transform: translateY(-12px); } to { opacity: 1; transform: none; } }
  .bar { display: flex; align-items: center; gap: 8px; min-height: 40px; }
  .name { flex: 1; min-width: 0; font-size: calc(var(--fs, 16px) + 1px); overflow-wrap: anywhere; }
  .chip { min-height: 40px; padding: 0 14px; border-radius: var(--radius-pill, 999px); border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink); font-weight: 800; }
  .sky-wrap { flex: 1; min-height: 0; display: grid; place-items: center; container-type: size; }
  .sky { width: min(100cqw, 100cqh); height: min(100cqw, 100cqh); touch-action: none; user-select: none; -webkit-user-select: none; border-radius: 16px; }
  .outline line { stroke: var(--cstar-guide, var(--text-muted)); stroke-width: 6; stroke-linecap: round; stroke-dasharray: 2 18; opacity: 0.7; }
  .outline.win line { stroke: var(--cstar-line, var(--accent)); stroke-width: 9; stroke-dasharray: none; opacity: 1; filter: drop-shadow(0 0 10px var(--cstar-glow, var(--accent))); }
  .lines line { stroke: var(--cstar-line, var(--accent)); stroke-width: 8; stroke-linecap: round; }
  .lines line.drag { stroke-dasharray: 16 14; opacity: 0.8; }
  .lines line.flash { stroke: var(--danger, var(--accent)); stroke-width: 11; }
  .lines line.wrong { stroke: var(--danger, var(--accent)); stroke-width: 11; animation: wrongFlash 0.55s ease-in-out 2; }
  @keyframes wrongFlash { 0%, 100% { opacity: 1; } 50% { opacity: 0.2; } }
  .lines line.guide { stroke: var(--cstar-glow, var(--accent)); stroke-dasharray: 8 14; opacity: 0.9; animation: blink 0.8s ease-in-out infinite; }
  .star .halo { fill: var(--cstar-glow, var(--accent)); opacity: 0; transition: opacity 0.15s; }
  .star .dot { fill: var(--cstar-dot, var(--text)); }
  .star.picked .halo { opacity: 0.6; }
  .star.bad .halo { fill: var(--danger, var(--accent)); opacity: 0.8; }
  .star.blink .halo { animation: blink 0.8s ease-in-out infinite; }
  .star.fig .dot { fill: var(--cstar-line, var(--accent)); }
  @keyframes blink { 0%, 100% { opacity: 0; } 50% { opacity: 0.7; } }
  .msg { margin: 0; min-height: 1.4em; text-align: center; font-size: var(--fs-sm, 13px); color: var(--cstar-ink-muted, var(--text-muted)); }
  .row { display: flex; gap: 8px; }
  .row > * { flex: 1; }
  .win { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 16px; background: var(--hud); color: var(--text); border: 1px solid var(--border); }
  .say { margin: 0; font-weight: 800; text-align: center; }
  .stars { margin: 0; text-align: center; font-size: 28px; letter-spacing: 4px; color: var(--text-muted); }
  .stars .on { color: var(--coin, var(--accent)); }
  .value { margin: 0; font-weight: 900; }
  .value.num { font-size: 48px; color: var(--accent); line-height: 1; }
  img.value { max-width: 90%; max-height: 90px; }
  .meta { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  @media (prefers-reduced-motion: reduce) { .lie, .star.blink .halo, .lines line.guide, .lines line.wrong { animation: none; } .star.blink .halo { opacity: 0.6; } }
</style>
