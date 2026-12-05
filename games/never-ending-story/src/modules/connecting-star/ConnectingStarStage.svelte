<script lang="ts">
  import { onDestroy } from 'svelte';
  import { t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { FirstClearPage, peekFirstClearPage, recordClear, takeFirstClearPage } from '../minigame-core';
  import {
    BOARD, DIFFICULTIES, GAME_ID, addLine, buildBoard, checkLines, edgeKey, hintFor, nearestStar, removeLine, segmentDistance, snapUnits, starResult, undoLine,
    type Difficulty, type Point, type StarResult,
  } from './puzzle';
  import { puzzleById, starTheme } from './themes';

  /** `theme` picks a themes.json entry; `onResult` is the seam an event uses later (the lab only logs it). */
  let { theme: themeId, onResult, onExit }: { theme: string; onResult?: (result: StarResult) => void; onExit: () => void } = $props();

  const theme = $derived(starTheme(themeId));
  const line = (key: string, vars?: Record<string, string | number>) => t(`${theme.copy}.${key}`, vars);
  const nameOf = (id: string) => t(`connectingStar.c.${id}`);

  type Phase = 'intro' | 'lie' | 'play' | 'reveal';
  let phase = $state<Phase>('intro');
  let difficulty = $state<Difficulty>('easy');
  let puzzleId = $state('');
  $effect.pre(() => { if (!puzzleId || !theme.puzzles.includes(puzzleId)) puzzleId = theme.puzzles[0]; });
  const rule = $derived(theme.rules[difficulty]);
  const board = $derived(buildBoard(puzzleId || theme.puzzles[0], puzzleById(puzzleId || theme.puzzles[0]), rule.decoys, theme.seed));

  let lines = $state<string[]>([]);
  let from = $state<number | null>(null);
  let pointer = $state<Point | null>(null);
  let dragging = false;
  let hints = $state(0);
  let blink = $state<number | null>(null);
  let outline = $state(false);
  let msg = $state('');
  let startedAt = 0;
  let result = $state<StarResult | null>(null);
  let svg = $state<SVGSVGElement | undefined>(undefined);
  let timer = 0;

  const showOutline = $derived(outline || rule.guide === 'outline');
  const title = $derived(rule.guide === 'none' && phase !== 'reveal' ? t('connectingStar.mystery') : nameOf(board.puzzle));
  const ends = (k: string) => k.split('-').map(Number) as [number, number];

  function start(): void {
    lines = []; from = null; pointer = null; hints = 0; blink = null; outline = false; msg = ''; result = null;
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
  function link(a: number, b: number): void {
    const next = addLine(lines, a, b, board.stars.length);
    if (next.length !== lines.length) { lines = next; msg = ''; if (blink === a || blink === b) blink = null; }
  }
  function down(e: PointerEvent): void {
    const hit = at(e);
    if (!hit) return;
    const star = nearestStar(board, hit.p, hit.r);
    if (star === null) {
      // tap on a line removes it (GDP §5)
      const tap = Math.max(hit.r, 24);
      const k = lines.find((key) => { const [a, b] = ends(key); return segmentDistance(hit.p, [board.stars[a].x, board.stars[a].y], [board.stars[b].x, board.stars[b].y]) <= tap; });
      if (k) { lines = removeLine(lines, k); msg = ''; }
      from = null;
      return;
    }
    if (from !== null && from !== star) { link(from, star); from = null; return; }
    from = star;
    dragging = true;
    pointer = hit.p;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }
  function move(e: PointerEvent): void {
    if (!dragging) return;
    const hit = at(e);
    if (hit) pointer = hit.p;
  }
  function up(e: PointerEvent): void {
    if (!dragging) return;
    dragging = false;
    pointer = null;
    const hit = at(e);
    const target = hit ? nearestStar(board, hit.p, hit.r) : null;
    if (from !== null && target !== null && target !== from) { link(from, target); from = null; }
    else if (target !== from) from = null; // released on empty sky: cancel; released on the same star: it was a tap, keep it picked
  }

  function hint(): void {
    if (hints >= theme.maxHints) return;
    const h = hintFor(board, lines, hints + 1);
    if (!h) return; // nothing missing: no hint spent
    hints += 1;
    if (h.step === 1) { blink = h.star; msg = t('connectingStar.msg.hint1'); }
    else if (h.step === 2) { const [a, b] = ends(h.edge); link(a, b); msg = t('connectingStar.msg.hint2'); }
    else { outline = true; msg = t('connectingStar.msg.hint3'); }
  }

  function check(): void {
    const c = checkLines(board, lines, rule);
    if (c.status === 'missing') { msg = t('connectingStar.msg.missing', { n: c.missing }); return; }
    if (c.status === 'extra') { msg = t('connectingStar.msg.extra', { n: c.extra }); return; }
    const res = starResult(themeId, theme, { puzzle: board.puzzle, difficulty, hints, ms: performance.now() - startedAt, check: c });
    result = res;
    // First-clear rule: a solved sky is the win. While the module is tagged isLab the clear is stored but no menu lists it.
    recordClear(GAME_ID, res.won);
    onResult?.(res);
    from = null; blink = null;
    phase = 'reveal';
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

  onDestroy(() => window.clearTimeout(timer));
</script>

<div class="cs" data-testid="cs-stage" data-phase={phase} data-theme={themeId} data-puzzle={board.puzzle} data-difficulty={difficulty}>
  {#if phase === 'intro'}
    <section class="card" data-testid="cs-intro">
      <div class="bubble">
        <p>{line('invite1')}</p>
        <p>{line('invite2')}</p>
      </div>
      <div class="diffs" role="radiogroup" aria-label={t('connectingStar.diffLabel')}>
        {#each DIFFICULTIES as d (d)}
          <button type="button" role="radio" aria-checked={difficulty === d} class="diff" class:on={difficulty === d} data-diff={d} onclick={() => (difficulty = d)}>{t(`connectingStar.diff.${d}`)}</button>
        {/each}
      </div>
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
  {:else if phase === 'lie'}
    <button type="button" class="lie" data-testid="cs-lie" onclick={play}>{t('connectingStar.lie')}</button>
  {:else}
    <div class="bar">
      <b class="name" data-testid="cs-name">{title}</b>
      {#if phase === 'play' && theme.maxHints > 0}
        <button type="button" class="chip" data-testid="cs-hint" disabled={hints >= theme.maxHints} onclick={hint}>{t('connectingStar.hintLeft', { n: theme.maxHints - hints })}</button>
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
        onpointercancel={() => { dragging = false; pointer = null; }}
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
              <line data-testid="cs-line" data-line={k} x1={board.stars[a].x} y1={board.stars[a].y} x2={board.stars[b].x} y2={board.stars[b].y} />
            {/each}
            {#if from !== null && pointer}
              <line class="drag" x1={board.stars[from].x} y1={board.stars[from].y} x2={pointer[0]} y2={pointer[1]} />
            {/if}
          </g>
        {/if}
        {#each board.stars as s, i (i)}
          <g class="star" class:picked={from === i} class:blink={blink === i} class:fig={phase === 'reveal' && s.figure} data-star={i} data-testid="cs-star">
            <circle class="halo" cx={s.x} cy={s.y} r="30" />
            <circle class="dot" cx={s.x} cy={s.y} r="13" />
          </g>
        {/each}
      </svg>
    </div>
    {#if phase === 'play'}
      <p class="msg" data-testid="cs-msg" aria-live="polite">{msg || t('connectingStar.help')}</p>
      <div class="row">
        <button type="button" class="ghost" data-testid="cs-undo" disabled={!lines.length} onclick={() => { lines = undoLine(lines); msg = ''; }}>{t('connectingStar.undo')}</button>
        <button type="button" class="primary" data-testid="cs-check" disabled={!lines.length} onclick={check}>{t('connectingStar.check')}</button>
      </div>
    {:else if result}
      <section class="win" data-testid="cs-reveal">
        <p class="say">{line('win', { name: nameOf(result.puzzle) })}</p>
        <p class="stars" data-testid="cs-stars" aria-label={t('connectingStar.resultLine', { stars: result.stars, hints: result.hints })}>
          {#each [1, 2, 3] as n (n)}<span class:on={n <= result.stars}>★</span>{/each}
        </p>
        <div class="sticker" data-testid="cs-sticker">
          <small>{line('cardTitle')}</small>
          <b>{t('connectingStar.sticker', { name: nameOf(result.puzzle) })}</b>
          {#if result.reveal?.kind === 'text'}<p class="value" data-testid="cs-reveal-value">{t(result.reveal.key)}</p>
          {:else if result.reveal?.kind === 'number'}<p class="value num" data-testid="cs-reveal-value">{result.reveal.value}</p>
          {:else if result.reveal?.kind === 'image'}<img class="value" data-testid="cs-reveal-value" src={imageUrl(result.reveal.src)} alt={t(result.reveal.altKey)} />{/if}
        </div>
        <p class="meta" data-testid="cs-result">{t('connectingStar.resultLine', { stars: result.stars, hints: result.hints })}{#if result.extraLines} · {t('connectingStar.msg.extraOk', { n: result.extraLines })}{/if}</p>
        <div class="row">
          <button type="button" class="primary" data-testid="cs-again" onclick={() => afterWin(() => (theme.puzzles.length > 1 ? nextPuzzle() : start()))}>{theme.puzzles.length > 1 ? t('connectingStar.next') : t('connectingStar.again')}</button>
          <button type="button" class="ghost" data-testid="cs-close" onclick={() => afterWin(onExit)}>{t('connectingStar.close')}</button>
        </div>
      </section>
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
  .card { margin: auto 2px; padding: 14px; border-radius: 18px; background: var(--hud); color: var(--text); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }
  .bubble { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 8px 12px; }
  .bubble p { margin: 4px 0; line-height: 1.45; }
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
  .star .halo { fill: var(--cstar-glow, var(--accent)); opacity: 0; transition: opacity 0.15s; }
  .star .dot { fill: var(--cstar-dot, var(--text)); }
  .star.picked .halo { opacity: 0.45; }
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
  .sticker { display: grid; justify-items: center; gap: 2px; padding: 8px; border-radius: 12px; border: 2px dashed var(--accent); background: var(--surface); }
  .sticker small { color: var(--text-muted); font-weight: 700; }
  .value { margin: 0; font-weight: 900; }
  .value.num { font-size: 48px; color: var(--accent); line-height: 1; }
  img.value { max-width: 90%; max-height: 90px; }
  .meta { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  @media (prefers-reduced-motion: reduce) { .lie, .star.blink .halo { animation: none; } .star.blink .halo { opacity: 0.6; } }
</style>
