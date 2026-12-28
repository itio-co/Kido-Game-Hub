<script lang="ts">
  import { onDestroy } from 'svelte';
  import { t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { FirstClearPage, peekFirstClearPage, publishResult, ShareAction, takeFirstClearPage, LabDialog } from '../minigame-core';
  import {
    GAME_ID, colOf, coveredCells, cellCount, dragTo, endAt, filled, hintFor, joinedColor, joinedCount, pathsResult, press, rowOf, solved,
    type Hint, type Paths, type PathsResult, type Shape,
  } from './paths';
  import { levelById, pathsTheme } from './themes';
  import { isLevelOpen, levelStars, nextLevelIndex, recordLevelClear } from './progress';

  /** `theme` picks a themes.json entry; `onResult` is the seam an event uses later (the lab only logs it). */
  let { theme: themeId, onResult, onExit }: { theme: string; onResult?: (result: PathsResult) => void; onExit: () => void } = $props();

  const theme = $derived(pathsTheme(themeId));
  const line = (key: string, vars?: Record<string, string | number>) => t(`${theme.copy}.${key}`, vars);
  /** Theme copy, or empty when the theme (the default lab) has no such line. Event themes may still supply invite text. */
  const spoken = (key: string, vars?: Record<string, string | number>) => {
    const s = line(key, vars);
    return s === `${theme.copy}.${key}` ? '' : s;
  };
  const invite = $derived(['invite1', 'invite2'].map((k) => spoken(k)).filter(Boolean));
  const howto = $derived(t('colorPaths.howto').split('\n').map((s) => s.trim()).filter(Boolean));
  const shapeOf = (id: string): Shape => theme.colors[id].shape;
  const shapeName = (id: string) => t(`colorPaths.shape.${shapeOf(id)}`);

  type Phase = 'intro' | 'play' | 'reveal';
  let phase = $state<Phase>('intro');
  // Sequential levels: a level opens when the one before it is cleared; cleared levels stay open for replay.
  let stars = $state<number[]>(levelStars(theme.levels.length));
  let levelId = $state('');
  $effect.pre(() => {
    if (levelId && theme.levels.includes(levelId) && isLevelOpen(stars, theme.levels.indexOf(levelId))) return;
    levelId = theme.levels[nextLevelIndex(stars)] ?? theme.levels[0];
  });
  const locked = (i: number) => !isLevelOpen(stars, i);
  let lockMsg = $state('');
  function pick(id: string, i: number): void {
    if (locked(i)) { lockMsg = t('colorPaths.levelLockedHint', { n: i }); return; }
    lockMsg = '';
    levelId = id;
  }
  const lid = $derived(levelId || theme.levels[0]);
  const level = $derived(levelById(lid));
  const levelNo = $derived(theme.levels.indexOf(lid) + 1);
  const levelOpen = $derived(!locked(theme.levels.indexOf(lid)));
  const optionOf = (id: string, i: number) => {
    const l = levelById(id);
    return t('colorPaths.levelOption', { n: i + 1, w: l.w, h: l.h, colors: l.pairs.length });
  };

  const CELL = 100;
  let paths = $state<Paths>({});
  let active = $state<string | null>(null);
  let hints = $state(0);
  let hint = $state<Hint>(null);
  let moves = $state(0);
  let msg = $state('');
  let flash = $state<string | null>(null);
  let startedAt = 0;
  let result = $state<PathsResult | null>(null);
  let svg = $state<SVGSVGElement | null>(null);
  let timer = 0;

  const center = (cell: number): [number, number] => [colOf(level, cell) * CELL + CELL / 2, rowOf(level, cell) * CELL + CELL / 2];
  const pointsOf = (cells: number[]) => cells.map((c) => center(c).join(',')).join(' ');
  const joined = $derived(joinedCount(level, paths));
  const covered = $derived(coveredCells(paths));
  const ownerAt = $derived.by(() => {
    const m = new Map<number, string>();
    for (const [id, cells] of Object.entries(paths)) for (const c of cells) m.set(c, id);
    return m;
  });
  const cells = $derived(Array.from({ length: cellCount(level) }, (_, i) => i));

  function shapeD(shape: Shape, cx: number, cy: number, r: number): string {
    const p = (pts: [number, number][]) => `M${pts.map(([x, y]) => `${(cx + x * r).toFixed(1)} ${(cy + y * r).toFixed(1)}`).join('L')}Z`;
    switch (shape) {
      case 'circle': return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
      case 'square': return p([[-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]]);
      case 'triangle': return p([[0, -1], [1, 0.8], [-1, 0.8]]);
      case 'diamond': return p([[0, -1.1], [1, 0], [0, 1.1], [-1, 0]]);
      case 'star': {
        const pts: [number, number][] = [];
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? 0.45 : 1.1; pts.push([Math.cos(a) * k, Math.sin(a) * k]); }
        return p(pts);
      }
      default: return p([[-0.3, -1], [0.3, -1], [0.3, -0.3], [1, -0.3], [1, 0.3], [0.3, 0.3], [0.3, 1], [-0.3, 1], [-0.3, 0.3], [-1, 0.3], [-1, -0.3], [-0.3, -0.3]]);
    }
  }

  function start(): void {
    if (!levelOpen) return;
    window.clearTimeout(timer);
    paths = {}; active = null; hints = 0; hint = null; moves = 0; msg = ''; flash = null; result = null;
    phase = 'play';
    startedAt = performance.now();
  }
  function resetBoard(): void {
    // a fresh try; hints used so far stay counted
    paths = {}; active = null; hint = null; msg = t('colorPaths.msg.reset'); flash = null;
  }

  /** The cell under the finger, through the SVG's own transform (so the letterboxed board maps exactly). */
  function cellAt(e: PointerEvent): number | null {
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    const c = Math.floor(p.x / CELL), r = Math.floor(p.y / CELL);
    return c < 0 || r < 0 || c >= level.w || r >= level.h ? null : r * level.w + c;
  }
  function note(kind: string, id?: string): void {
    window.clearTimeout(timer);
    flash = id ?? null;
    msg = kind;
    timer = window.setTimeout(() => { flash = null; }, 500);
  }
  function down(e: PointerEvent): void {
    if (phase !== 'play') return;
    const cell = cellAt(e);
    if (cell === null) return;
    const touch = press(level, paths, cell);
    if (!touch.active) return;
    paths = touch.paths; active = touch.active; hint = null; msg = '';
    moves += 1;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    e.preventDefault();
  }
  function move(e: PointerEvent): void {
    if (phase !== 'play' || !active) return;
    const cell = cellAt(e);
    if (cell === null) return;
    const r = dragTo(level, paths, active, cell);
    if (r.paths === paths) {
      // the finger tried to enter another colour's end
      const e2 = endAt(level, cell);
      if (r.steps.includes('blocked') && e2 && e2.id !== active) note(t('colorPaths.msg.blocked'), e2.id);
      return;
    }
    paths = r.paths;
    if (r.cut.length) note(t('colorPaths.msg.cut'), r.cut[0]);
    else if (joinedColor(level, paths, active) && r.steps.includes('join')) msg = t('colorPaths.msg.joined', { shape: shapeName(active) });
    else msg = '';
    if (solved(level, paths)) win();
  }
  function up(e: PointerEvent): void {
    active = null;
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
  }

  function askHint(): void {
    if (phase !== 'play') return;
    const h = hintFor(level, paths);
    if (!h) return;
    hints += 1;
    hint = h;
    msg = h.clear.length ? t('colorPaths.msg.hintClear', { shape: shapeName(h.color) }) : t('colorPaths.msg.hint', { shape: shapeName(h.color) });
  }

  function win(): void {
    const res = pathsResult(themeId, theme, { level: lid, def: level, paths, hints, moves, ms: performance.now() - startedAt });
    result = res;
    // First-clear rule: every pair joined is the win, with any number of stars (GDP unlock rule).
    publishResult({ game: GAME_ID, won: res.won, theme: themeId, puzzle: res.level, stars: res.stars, hints: res.hints, ms: res.ms });
    if (res.won) {
      // any star count clears the level and opens the next one
      recordLevelClear(levelNo, res.stars, res.ms);
      const next = stars.slice();
      next[levelNo - 1] = Math.max(next[levelNo - 1] ?? 0, res.stars, 1);
      stars = next;
    }
    onResult?.(res);
    active = null; hint = null; msg = '';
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
  function nextLevel(): void {
    const i = theme.levels.indexOf(lid);
    const n = (i + 1) % theme.levels.length;
    if (locked(n)) {
      // the last level, or a replayed earlier level whose next is still locked: back to the level picker
      levelId = theme.levels[nextLevelIndex(stars)] ?? theme.levels[0];
      phase = 'intro';
      return;
    }
    levelId = theme.levels[n];
    start();
  }

  onDestroy(() => window.clearTimeout(timer));
</script>

<div class="cp" data-gameplay="minigame" data-testid="cp-stage" data-phase={phase} data-theme={themeId} data-level={lid} data-joined={joined} data-covered={covered} data-hints={hints}>
  {#if phase === 'intro'}
    <LabDialog testid="mg-howto-intro">
    <section class="cp-card" data-testid="cp-intro">
      {#if invite.length}
        <div class="cp-bubble">
          {#each invite as row, i (i)}<p>{row}</p>{/each}
        </div>
      {/if}
      <ul class="cp-howto" data-testid="cp-howto">
        {#each howto as row, i (i)}<li>{row}</li>{/each}
      </ul>
      {#if theme.levels.length > 1}
        <div class="cp-pick">
          <span id="cp-pick-label">{t('colorPaths.levelLabel')} · {optionOf(lid, levelNo - 1)}</span>
          <div class="cp-levels" role="listbox" aria-labelledby="cp-pick-label" aria-label={t('colorPaths.levelGridLabel')} data-testid="cp-level" data-selected={lid}>
            {#each theme.levels as id, i (id)}
              <button
                type="button"
                role="option"
                class="cp-lv"
                class:sel={id === lid}
                class:locked={locked(i)}
                class:done={(stars[i] ?? 0) > 0}
                aria-selected={id === lid}
                aria-disabled={locked(i)}
                aria-label={locked(i) ? `${t('colorPaths.levelName', { n: i + 1 })} · ${t('colorPaths.levelLocked')}` : optionOf(id, i)}
                title={optionOf(id, i)}
                data-testid="cp-level-btn"
                data-level={id}
                data-locked={locked(i)}
                data-stars={stars[i] ?? 0}
                onclick={() => pick(id, i)}
              >
                <b>{i + 1}</b>
                {#if locked(i)}<span class="cp-lock" aria-hidden="true">🔒</span>
                {:else if (stars[i] ?? 0) > 0}<span class="cp-lvstars" aria-label={t('colorPaths.levelStars', { n: stars[i] })}>{'★'.repeat(stars[i])}</span>{/if}
              </button>
            {/each}
          </div>
          {#if lockMsg}<p class="cp-lockmsg" data-testid="cp-lock-msg" aria-live="polite">{lockMsg}</p>{/if}
        </div>
      {/if}
      <button type="button" class="cp-primary" data-testid="cp-accept" disabled={!levelOpen} onclick={start}>{line('accept')}</button>
      <button type="button" class="cp-ghost" onclick={onExit}>{t('colorPaths.later')}</button>
    </section>
    </LabDialog>
  {:else}
    <div class="cp-bar">
      <b class="cp-name">{t('colorPaths.levelName', { n: levelNo })}</b>
      {#if phase === 'play' && theme.hints}
        <button type="button" class="cp-chip" data-testid="cp-hint" onclick={askHint}>{t('colorPaths.hint')}</button>
      {/if}
    </div>
    <p class="cp-status" data-testid="cp-status">
      <span>{t('colorPaths.status.joined', { n: joined, total: level.pairs.length })}</span>
      <span>{t('colorPaths.status.cells', { n: covered, total: cellCount(level) })}</span>
    </p>
    <div class="cp-board-wrap">
      <svg
        bind:this={svg}
        class="cp-board"
        viewBox="0 0 {level.w * CELL} {level.h * CELL}"
        role="application"
        aria-label={t('colorPaths.boardLabel')}
        data-testid="cp-board"
        data-w={level.w}
        data-h={level.h}
        data-paths={JSON.stringify(paths)}
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={up}
      >
        {#each cells as c (c)}
          {@const owner = ownerAt.get(c)}
          <rect data-testid="cp-cell" data-cell={c} data-owner={owner ?? ''} x={colOf(level, c) * CELL + 2} y={rowOf(level, c) * CELL + 2} width={CELL - 4} height={CELL - 4} rx="10" class="cp-cell" />
          {#if owner}<rect x={colOf(level, c) * CELL + 2} y={rowOf(level, c) * CELL + 2} width={CELL - 4} height={CELL - 4} rx="10" class="cp-tint" style="fill: var(--cpath-{owner})" />{/if}
        {/each}
        {#each Object.entries(paths) as [id, cs] (id)}
          {#if cs.length > 1}<polyline class="cp-path" class:flash={flash === id} data-testid="cp-path" data-color={id} points={pointsOf(cs)} style="stroke: var(--cpath-{id})" />{/if}
        {/each}
        {#if hint}
          <polyline class="cp-ghost-line" data-testid="cp-hint-line" data-color={hint.color} points={pointsOf(hint.cells)} style="stroke: var(--cpath-ghost)" />
        {/if}
        {#each level.pairs as p (p.id)}
          {#each [p.a, p.b] as c (c)}
            {@const [cx, cy] = center(c)}
            <g class="cp-end" class:on={joinedColor(level, paths, p.id)} class:flash={flash === p.id} class:hinted={hint?.color === p.id} data-testid="cp-end" data-color={p.id} data-cell={c} data-shape={shapeOf(p.id)}>
              <circle cx={cx} cy={cy} r="37" style="fill: var(--cpath-{p.id})" class="cp-disc" />
              <path d={shapeD(shapeOf(p.id), cx, cy, 19)} class="cp-glyph" />
            </g>
          {/each}
        {/each}
      </svg>
    </div>
    {#if phase === 'play'}
      <p class="cp-msg" data-testid="cp-msg" aria-live="polite">{msg || t('colorPaths.help')}</p>
      <div class="cp-row">
        <button type="button" class="cp-ghost" data-testid="cp-reset" disabled={!covered} onclick={resetBoard}>{t('colorPaths.reset')}</button>
      </div>
    {:else if result}
      <LabDialog testid="mg-lab-win">
      <section class="cp-win" data-testid="cp-reveal">
        <p class="cp-say">{line('win')}</p>
        <p class="cp-stars" data-testid="cp-stars" aria-label={t('colorPaths.resultLine', { stars: result.stars, n: result.joined })}>
          {#each [1, 2, 3] as n (n)}<span class:on={n <= result.stars}>★</span>{/each}
        </p>
        {#if result.reveal?.kind === 'text'}<p class="cp-value" data-testid="cp-reveal-value">{t(result.reveal.key)}</p>
        {:else if result.reveal?.kind === 'number'}<p class="cp-value num" data-testid="cp-reveal-value">{result.reveal.value}</p>
        {:else if result.reveal?.kind === 'image'}<img class="cp-value" data-testid="cp-reveal-value" src={imageUrl(result.reveal.src)} alt={t(result.reveal.altKey)} />{/if}
        <p class="cp-meta" data-testid="cp-result">{t('colorPaths.resultLine', { stars: result.stars, n: result.joined })}{#if level.fill}{' · '}{result.filled ? t('colorPaths.result.filled') : t('colorPaths.result.notFilled')}{/if}</p>
        <div class="cp-row">
          <ShareAction payload={{ module: GAME_ID, gameLabel: t('colorPaths.title'), stars: result.stars, isLab: true }} />
          <button type="button" class="cp-ghost" data-testid="cp-retry" onclick={() => afterWin(start)}>{t('colorPaths.retry')}</button>
          <button type="button" class="cp-primary" data-testid="cp-again" onclick={() => afterWin(() => (theme.levels.length > 1 ? nextLevel() : start()))}>{theme.levels.length > 1 ? t('colorPaths.next') : t('colorPaths.again')}</button>
        </div>
        <button type="button" class="cp-ghost" data-testid="cp-close" onclick={() => afterWin(onExit)}>{t('colorPaths.close')}</button>
      </section>
      </LabDialog>
    {/if}
  {/if}
</div>
{#if clearPage}
  <FirstClearPage gameLabel={t('colorPaths.title')} onContinue={finishClear} />
{/if}

<style>
  .cp {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px 10px;
    box-sizing: border-box;
    background: var(--cpath-board, var(--surface));
    color: var(--cpath-ink, var(--text));
    overflow: hidden;
  }
  /* right inset keeps the 64px GOD bubble off the how-to card (like the other labs) */
  .cp-card { margin: auto 16px; padding: 14px; border-radius: 18px; background: var(--hud); color: var(--text); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }
  .cp-bubble { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 8px 12px; }
  .cp-bubble p { margin: 4px 0; line-height: 1.45; }
  .cp-howto { margin: 0; padding: 6px 10px 6px 26px; border-radius: 10px; border: 1px dashed var(--accent); font-size: var(--fs-sm, 13px); line-height: 1.45; color: var(--text); }
  .cp-howto li { margin: 4px 0; }
  .cp-pick { display: grid; gap: 4px; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .cp-levels { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; max-height: min(34vh, 260px); overflow-y: auto; padding: 2px; }
  .cp-lv { position: relative; min-height: 44px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; font-weight: 800; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.05; padding: 3px 0; }
  .cp-lv b { font-size: var(--fs, 16px); }
  .cp-lv.sel { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
  .cp-lv.done { border-color: var(--accent); }
  .cp-lvstars { font-size: 9px; letter-spacing: 0; color: var(--coin, var(--accent)); }
  .cp-lock { font-size: 10px; }
  .cp-lv.locked { opacity: 0.45; background: var(--hud); color: var(--text-muted); cursor: not-allowed; }
  .cp-lockmsg { margin: 0; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .cp-primary, .cp-ghost { min-height: 44px; border-radius: 12px; font-weight: 800; border: 1px solid var(--border); padding: 0 14px; }
  .cp-primary { background: var(--accent); color: var(--accent-ink); }
  .cp-ghost { background: var(--hud); color: var(--text); }
  button:disabled { opacity: 0.5; }
  .cp-bar { display: flex; align-items: center; gap: 8px; min-height: 40px; }
  .cp-name { flex: 1; min-width: 0; font-size: calc(var(--fs, 16px) + 1px); }
  .cp-chip { min-height: 40px; padding: 0 14px; border-radius: var(--radius-pill, 999px); border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink); font-weight: 800; }
  .cp-status { margin: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 12px; font-size: var(--fs-sm, 13px); font-weight: 700; color: var(--cpath-ink-muted, var(--text-muted)); font-variant-numeric: tabular-nums; }
  .cp-board-wrap { flex: 1; min-height: 0; display: flex; }
  .cp-board { flex: 1; width: 100%; height: 100%; min-width: 0; min-height: 0; touch-action: none; user-select: none; -webkit-user-select: none; }
  .cp-cell { fill: var(--cpath-cell, var(--surface-2)); stroke: var(--cpath-grid, var(--border)); stroke-width: 2; }
  .cp-tint { opacity: 0.2; pointer-events: none; }
  .cp-path { fill: none; stroke-width: 40; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
  .cp-path.flash { stroke: var(--cpath-warn, var(--accent)) !important; }
  .cp-ghost-line { fill: none; stroke-width: 12; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 4 22; pointer-events: none; animation: cp-blink 0.9s ease-in-out infinite; }
  .cp-end { pointer-events: none; }
  .cp-disc { stroke: var(--cpath-board, var(--surface)); stroke-width: 5; }
  .cp-end.on .cp-disc { stroke: var(--cpath-ink, var(--text)); }
  .cp-end.flash .cp-disc { stroke: var(--cpath-warn, var(--accent)); stroke-width: 9; }
  .cp-end.hinted .cp-disc { stroke: var(--cpath-ghost, var(--text)); stroke-width: 8; }
  .cp-glyph { fill: var(--cpath-board, var(--surface)); pointer-events: none; }
  @keyframes cp-blink { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
  .cp-msg { margin: 0; min-height: 1.4em; text-align: center; font-size: var(--fs-sm, 13px); color: var(--cpath-ink-muted, var(--text-muted)); }
  .cp-row { display: flex; gap: 8px; }
  .cp-row > * { flex: 1; }
  /* right inset (72px = the 64px GOD bubble + its edge gap) keeps the bubble parked on the right edge off the result card and its close button, like stirfry-grandma */
  .cp-win { margin-right: 72px; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 16px; background: var(--hud); color: var(--text); border: 1px solid var(--border); }
  .cp-say { margin: 0; font-weight: 800; text-align: center; }
  .cp-stars { margin: 0; text-align: center; font-size: 28px; letter-spacing: 4px; color: var(--text-muted); }
  .cp-stars .on { color: var(--coin, var(--accent)); }
  .cp-value { margin: 0; font-weight: 900; text-align: center; }
  .cp-value.num { font-size: 48px; color: var(--accent); line-height: 1; }
  img.cp-value { max-width: 90%; max-height: 90px; align-self: center; }
  .cp-meta { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  @media (prefers-reduced-motion: reduce) { .cp-ghost-line { animation: none; } }
</style>
