<script lang="ts">
  import { flushSync, onDestroy } from 'svelte';
  import { t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { FirstClearPage, peekFirstClearPage, publishResult, ShareAction, takeFirstClearPage, LabDialog } from '../minigame-core';
  import { BOARD, GAME_ID, NODE_R, PHYS, RopeSim, SETTLE_STEPS, hintFor, hintsLeft, knotResult, scramble, type Difficulty, type KnotResult, type Pt } from './knot';
  import { knotTheme, levelById } from './themes';

  /** `theme` picks a themes.json entry; `onResult` is the seam an event uses later (the lab only logs it). */
  let { theme: themeId, onResult, onExit, fixedDifficulty }: { theme: string; onResult?: (result: KnotResult) => void; onExit: () => void; /** An event picked the difficulty (Case 02 card): play the theme's first level of it and hide the level picker. */ fixedDifficulty?: Difficulty } = $props();

  const theme = $derived(knotTheme(themeId));
  const line = (key: string, vars?: Record<string, string | number>) => t(`${theme.copy}.${key}`, vars);
  const spoken = (key: string, vars?: Record<string, string | number>) => {
    const s = line(key, vars);
    return s === `${theme.copy}.${key}` ? '' : s;
  };
  const invite = $derived(['invite1', 'invite2'].map((k) => spoken(k)).filter(Boolean));
  const howto = $derived(t('knotUntangle.howto').split('\n').map((s) => s.trim()).filter(Boolean));

  type Phase = 'intro' | 'play' | 'reveal';
  let phase = $state<Phase>('intro');
  let levelId = $state('');
  $effect.pre(() => {
    if (fixedDifficulty) { const want = theme.levels.find((id) => levelById(id).difficulty === fixedDifficulty) ?? theme.levels[0]; if (levelId !== want) levelId = want; return; }
    if (!levelId || !theme.levels.includes(levelId)) levelId = theme.levels[0];
  });
  const lid = $derived(levelId || theme.levels[0]);
  const level = $derived(levelById(lid));
  const pinned = $derived(new Set(level.pins));

  // ---- run state (the sim is plain JS; the view copies what it draws once per frame) ----
  let sim: RopeSim | null = null;
  let seed = $state(0);
  let ropes = $state<string[]>([]);
  let nodes = $state<Pt[]>([]);
  let crossEdges = $state<Set<number>>(new Set());
  let crossPts = $state<Pt[]>([]);
  let crossings = $state(0);
  let startCrossings = 0;
  let taut = $state<boolean[]>([]);
  let dragging = $state(-1);
  let hooked = $state(false);
  let hint = $state<{ node: number; to: Pt } | null>(null);
  let hintsUsed = $state(0);
  let moves = $state(0);
  let rearranged = 0;
  let msg = $state('');
  let frameMs = $state(0);
  let frames = $state(0);
  /** Frame cost (sim + crossings + view) as an average, for the e2e and a quick look on a phone. */
  let result = $state<KnotResult | null>(null);
  let startedAt = 0;
  let clearFrames = 0;
  let gliding = false;
  let target: Pt | null = null;
  let movedThisDrag = false;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let svgEl = $state<SVGSVGElement | null>(null);

  const left = $derived(hintsLeft(level, hintsUsed));

  function begin(fresh: boolean): void {
    seed = Math.floor(Math.random() * 1e9);
    const start = scramble(level, seed);
    sim = new RopeSim(level, start);
    // let the ropes settle so the first frame already hangs
    for (let i = 0; i < SETTLE_STEPS; i++) sim.step();
    dragging = -1; hooked = false; hint = null; gliding = false; target = null; clearFrames = 0;
    msg = '';
    draw();
    // the count the player first sees (on the hanging rope)
    if (fresh) startCrossings = crossings;
    loop();
  }
  function start(): void {
    hintsUsed = 0; moves = 0; rearranged = 0; result = null;
    phase = 'play';
    startedAt = performance.now();
    begin(true);
  }
  /** GDP §5: rearrange is a fresh tangle, never a loss. */
  function rearrange(): void {
    if (phase !== 'play') return;
    rearranged += 1;
    begin(false);
    msg = t('knotUntangle.msg.rearranged');
  }

  function draw(): void {
    if (!sim) return;
    const lines = sim.lines();
    ropes = lines.map((l) => 'M' + l.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L'));
    nodes = sim.pos.map((p) => [p[0], p[1]] as Pt);
    const c = sim.crossings();
    crossings = c.count; crossEdges = c.edges; crossPts = c.points;
    taut = level.edges.map((_, i) => sim!.tension(i) > 0.995);
  }

  function tick(now: number): void {
    raf = 0;
    if (phase !== 'play' || !sim) return;
    const t0 = performance.now();
    acc = Math.min(acc + (last ? (now - last) / 1000 : PHYS.dt), PHYS.dt * 4);
    last = now;
    if (dragging >= 0 && target) sim.moveNode(dragging, target[0], target[1]);
    if (gliding && level.hook !== null) glideHook();
    while (acc >= PHYS.dt) { sim.step(); acc -= PHYS.dt; }
    draw();
    checkWin();
    // include the view update in the measured cost
    flushSync();
    const cost = performance.now() - t0;
    frameMs = frames ? frameMs * 0.9 + cost * 0.1 : cost;
    frames += 1;
    loop();
  }
  function loop(): void {
    if (!raf && phase === 'play') raf = requestAnimationFrame(tick);
  }

  function glideHook(): void {
    const h = level.hook!;
    const to = level.nodes[h], at = sim!.pos[h];
    const dx = to[0] - at[0], dy = to[1] - at[1], d = Math.hypot(dx, dy);
    const stepLen = Math.min(d, 18);
    sim!.moveNode(h, at[0] + (dx / (d || 1)) * stepLen, at[1] + (dy / (d || 1)) * stepLen);
    if (d < 1) { sim!.pos[h] = [to[0], to[1]]; gliding = false; }
  }

  function checkWin(): void {
    if (dragging >= 0 || !sim) { clearFrames = 0; return; }
    if (crossings > 0) {
      clearFrames = 0; gliding = false;
      return;
    }
    if (!sim.hookReached()) {
      if (sim.hookNear()) gliding = true;
      else if (!gliding) msg = line('hook');
      clearFrames = 0;
      return;
    }
    hooked = true;
    clearFrames += 1;
    if (clearFrames >= 24) win();
  }

  // ---- input ----
  function toBoard(e: PointerEvent): Pt | null {
    const m = svgEl?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  }
  function down(e: PointerEvent): void {
    if (phase !== 'play' || !sim) return;
    const p = toBoard(e);
    if (!p) return;
    const scale = svgEl ? BOARD.w / svgEl.getBoundingClientRect().width : 1;
    const reach = Math.max(NODE_R * 1.9, 26 * scale);
    let best = -1, bd = Infinity;
    sim.pos.forEach((q, i) => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < reach && d < bd) { bd = d; best = i; }
    });
    if (best < 0) return;
    if (pinned.has(best)) { msg = t('knotUntangle.msg.pinned'); return; }
    if (hooked && best === level.hook) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    dragging = best; target = p; gliding = false; movedThisDrag = false;
    msg = '';
  }
  function move(e: PointerEvent): void {
    if (dragging < 0) return;
    const p = toBoard(e);
    if (p) { target = p; movedThisDrag = true; }
  }
  function up(): void {
    if (dragging < 0) return;
    if (sim && target) sim.moveNode(dragging, target[0], target[1]);
    if (movedThisDrag) moves += 1;
    if (hint && dragging === hint.node && sim && Math.hypot(sim.pos[dragging][0] - hint.to[0], sim.pos[dragging][1] - hint.to[1]) < 60) hint = null;
    dragging = -1; target = null;
  }

  function askHint(): void {
    if (phase !== 'play' || !sim || left <= 0) return;
    const h = hintFor(level, sim.pos, crossEdges);
    if (!h) { msg = t('knotUntangle.msg.hintNone'); return; }
    hintsUsed += 1;
    hint = h;
    msg = t('knotUntangle.msg.hint');
  }

  function win(): void {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    const res = knotResult(themeId, theme, { level: lid, def: level, won: true, startCrossings, moves, hints: hintsUsed, rearranged, ms: performance.now() - startedAt });
    result = res;
    // First-clear rule: an untangled rope with the end hooked is the win (GDP unlock rule).
    publishResult({ game: GAME_ID, won: res.won, theme: themeId, puzzle: res.level, hints: res.hints, ms: res.ms });
    onResult?.(res);
    hint = null; msg = '';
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
    levelId = theme.levels[(i + 1) % theme.levels.length];
    start();
  }
  const levelLabel = (id: string) => {
    const l = levelById(id);
    return t('knotUntangle.levelOption', { diff: t(`knotUntangle.diff.${l.difficulty}`), n: l.nodes.length });
  };
  const hookPt = $derived(level.hook === null ? null : level.nodes[level.hook]);

  onDestroy(() => { if (raf) cancelAnimationFrame(raf); });
</script>

<div class="ku" data-gameplay="minigame" data-testid="ku-stage" data-phase={phase} data-theme={themeId} data-level={lid} data-difficulty={level.difficulty} data-seed={seed} data-crossings={crossings} data-moves={moves} data-hooked={hooked} data-frame-ms={frameMs.toFixed(3)} data-frames={frames}>
  {#if phase === 'intro'}
    <LabDialog testid="mg-howto-intro">
    <section class="ku-card" data-testid="ku-intro">
      {#if invite.length}
        <div class="ku-bubble">
          {#each invite as row, i (i)}<p>{row}</p>{/each}
        </div>
      {/if}
      <ul class="ku-howto" data-testid="ku-howto">
        {#each howto as row, i (i)}<li>{row}</li>{/each}
      </ul>
      {#if theme.levels.length > 1 && !fixedDifficulty}
        <label class="ku-pick">
          <span>{t('knotUntangle.levelLabel')}</span>
          <select bind:value={levelId} data-testid="ku-level">
            {#each theme.levels as id (id)}<option value={id}>{levelLabel(id)}</option>{/each}
          </select>
        </label>
      {/if}
      <button type="button" class="ku-primary" data-testid="ku-accept" onclick={start}>{line('accept')}</button>
      <button type="button" class="ku-ghost" onclick={onExit}>{t('knotUntangle.later')}</button>
    </section>
    </LabDialog>
  {:else}
    <div class="ku-bar">
      <b class="ku-name">{levelLabel(lid)}</b>
      {#if phase === 'play' && level.hints !== 0}
        <button type="button" class="ku-chip" data-testid="ku-hint" disabled={left <= 0} onclick={askHint}>
          {level.hints < 0 ? t('knotUntangle.hint') : t('knotUntangle.hintLeft', { n: left })}
        </button>
      {/if}
    </div>
    <p class="ku-count" class:ku-zero={crossings === 0} data-testid="ku-count" aria-live="polite">{t('knotUntangle.count', { n: crossings })}</p>
    <div class="ku-board">
      <svg
        bind:this={svgEl}
        viewBox="0 0 {BOARD.w} {BOARD.h}"
        preserveAspectRatio="xMidYMid meet"
        data-testid="ku-svg"
        role="application"
        aria-label={t('knotUntangle.boardLabel')}
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={up}
      >
        <rect class="ku-bg" x="0" y="0" width={BOARD.w} height={BOARD.h} rx="36" />
        {#if hookPt}
          <g class="ku-hook" class:ku-on={hooked} data-testid="ku-hook" transform="translate({hookPt[0]} {hookPt[1]})">
            <circle r="52" class="ku-hook-ring" />
            <path d="M0 -58 V8 a18 18 0 1 1 -18 18" />
          </g>
        {/if}
        {#if hint}
          <g class="ku-hint-to" data-testid="ku-hint-to">
            <line x1={nodes[hint.node]?.[0]} y1={nodes[hint.node]?.[1]} x2={hint.to[0]} y2={hint.to[1]} />
            <circle cx={hint.to[0]} cy={hint.to[1]} r={NODE_R + 6} />
          </g>
        {/if}
        {#each ropes as d, i (i)}<path class="ku-shadow" {d} transform="translate(8 14)" />{/each}
        {#each ropes as d, i (i)}
          <path class="ku-rope" class:ku-x={level.highlight && crossEdges.has(i)} class:ku-taut={taut[i]} {d} data-testid="ku-rope" data-crossing={crossEdges.has(i)} />
          <path class="ku-twist" {d} />
        {/each}
        {#if level.highlight}
          {#each crossPts as p, i (i)}<circle class="ku-xpt" cx={p[0]} cy={p[1]} r="16" data-testid="ku-xpt" />{/each}
        {/if}
        {#each nodes as p, i (i)}
          <g
            class="ku-node"
            class:ku-pin={pinned.has(i)}
            class:ku-drag={dragging === i}
            class:ku-hinted={hint?.node === i}
            data-testid="ku-node"
            data-node={i}
            data-x={p[0].toFixed(1)}
            data-y={p[1].toFixed(1)}
            data-pinned={pinned.has(i)}
          >
            <circle cx={p[0]} cy={p[1]} r={NODE_R} />
            {#if pinned.has(i)}<circle class="ku-nail" cx={p[0]} cy={p[1]} r="13" />{/if}
          </g>
        {/each}
      </svg>
    </div>
    {#if phase === 'play'}
      <p class="ku-msg" data-testid="ku-msg" aria-live="polite">{msg || t('knotUntangle.help')}</p>
      <div class="ku-row">
        <button type="button" class="ku-ghost" data-testid="ku-rearrange" onclick={rearrange}>{t('knotUntangle.rearrange')}</button>
      </div>
    {:else if result}
      <LabDialog testid="mg-lab-win">
      <section class="ku-win" data-testid="ku-reveal">
        <p class="ku-say">{line('win')}</p>
        {#if result.reveal?.kind === 'text'}<p class="ku-value" data-testid="ku-reveal-value">{t(result.reveal.key)}</p>
        {:else if result.reveal?.kind === 'number'}<p class="ku-value ku-num" data-testid="ku-reveal-value">{result.reveal.value}</p>
        {:else if result.reveal?.kind === 'image'}<img class="ku-value" data-testid="ku-reveal-value" src={imageUrl(result.reveal.src)} alt={t(result.reveal.altKey)} />{/if}
        <p class="ku-meta" data-testid="ku-result">{t('knotUntangle.resultLine', { start: result.startCrossings, moves: result.moves, hints: result.hints })}</p>
        <div class="ku-row">
          <button type="button" class="ku-ghost" data-testid="ku-retry" onclick={() => afterWin(start)}>{t('knotUntangle.retry')}</button>
          <ShareAction payload={{ module: GAME_ID, gameLabel: t('knotUntangle.title'), timeMs: result.ms, isLab: true }} />
          <button type="button" class="ku-primary" data-testid="ku-again" onclick={() => afterWin(() => (theme.levels.length > 1 ? nextLevel() : start()))}>{theme.levels.length > 1 ? t('knotUntangle.next') : t('knotUntangle.again')}</button>
        </div>
        <button type="button" class="ku-ghost" data-testid="ku-close" onclick={() => afterWin(onExit)}>{t('knotUntangle.close')}</button>
      </section>
      </LabDialog>
    {/if}
  {/if}
</div>
{#if clearPage}
  <FirstClearPage gameLabel={t('knotUntangle.title')} onContinue={finishClear} />
{/if}

<style>
  .ku {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px 10px;
    box-sizing: border-box;
    --ku-god-inset: 70px;
    background: var(--surface);
    color: var(--knot-ink, var(--text));
    overflow: hidden;
  }
  /* right inset keeps the 64px GOD bubble off the how-to card (like the Lab header fix keeps it off the title) */
  .ku-card { margin: auto 16px; padding: 14px; border-radius: 18px; background: var(--hud); color: var(--text); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }
  .ku-bubble { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 8px 12px; }
  .ku-bubble p { margin: 4px 0; line-height: 1.45; }
  .ku-howto { margin: 0; padding: 6px 10px 6px 26px; border-radius: 10px; border: 1px dashed var(--accent); font-size: var(--fs-sm, 13px); line-height: 1.45; color: var(--text); }
  .ku-howto li { margin: 4px 0; }
  .ku-note { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .ku-pick { display: grid; gap: 4px; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .ku-pick select { min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; padding: 0 8px; }
  .ku-primary, .ku-ghost { min-height: 44px; border-radius: 12px; font-weight: 800; border: 1px solid var(--border); }
  .ku-primary { background: var(--accent); color: var(--accent-ink); }
  .ku-ghost { background: var(--hud); color: var(--text); }
  button:disabled { opacity: 0.5; }
  .ku-bar { display: flex; align-items: center; gap: 8px; min-height: 40px; }
  .ku-name { flex: 1; min-width: 0; font-size: calc(var(--fs, 16px) + 1px); }
  .ku-chip { min-height: 40px; padding: 0 14px; border-radius: var(--radius-pill, 999px); border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink); font-weight: 800; }
  .ku-count { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); font-weight: 800; color: var(--knot-cross, var(--accent)); font-variant-numeric: tabular-nums; }
  .ku-count.ku-zero { color: var(--knot-ok, var(--text)); }
  .ku-board { position: relative; flex: 1; min-height: 0; display: flex; justify-content: center; }
  .ku-board svg { width: 100%; height: 100%; touch-action: none; user-select: none; -webkit-user-select: none; display: block; }
  .ku-bg { fill: var(--knot-board, var(--surface-2)); stroke: var(--border); stroke-width: 3; }
  .ku-shadow { fill: none; stroke: var(--knot-shadow, var(--border)); stroke-width: 16; stroke-linecap: round; stroke-linejoin: round; opacity: 0.45; }
  .ku-rope { fill: none; stroke: var(--knot-rope, var(--text)); stroke-width: 15; stroke-linecap: round; stroke-linejoin: round; }
  .ku-rope.ku-x { stroke: var(--knot-cross, var(--accent)); }
  /* 2D twist: short light dashes over the rope read as the lay of a twisted rope */
  .ku-twist { fill: none; stroke: var(--knot-rope-twist, var(--surface)); stroke-width: 6; stroke-dasharray: 7 11; stroke-linecap: round; opacity: 0.7; pointer-events: none; }
  .ku-xpt { fill: none; stroke: var(--knot-cross, var(--accent)); stroke-width: 5; }
  .ku-node circle { fill: var(--knot-node, var(--hud)); stroke: var(--knot-node-ring, var(--text)); stroke-width: 6; }
  .ku-node.ku-pin circle { fill: var(--knot-pin, var(--text-muted)); }
  .ku-node .ku-nail { fill: var(--knot-node-ring, var(--text)); stroke: none; }
  .ku-node.ku-drag circle { stroke: var(--knot-ok, var(--accent)); stroke-width: 9; }
  /* glow only (no transform), so the hinted point stays put under the finger */
  .ku-node.ku-hinted circle { stroke: var(--knot-hook, var(--accent)); animation: ku-pulse 0.9s ease-in-out infinite; }
  @keyframes ku-pulse { 0%, 100% { stroke-width: 6; } 50% { stroke-width: 16; } }
  .ku-hint-to line { stroke: var(--knot-hook, var(--accent)); stroke-width: 5; stroke-dasharray: 14 12; }
  .ku-hint-to circle { fill: none; stroke: var(--knot-hook, var(--accent)); stroke-width: 5; stroke-dasharray: 10 8; }
  .ku-hook path { fill: none; stroke: var(--knot-hook, var(--accent)); stroke-width: 12; stroke-linecap: round; }
  .ku-hook-ring { fill: none; stroke: var(--knot-hook, var(--accent)); stroke-width: 4; stroke-dasharray: 10 10; opacity: 0.8; }
  .ku-hook.ku-on path, .ku-hook.ku-on .ku-hook-ring { stroke: var(--knot-ok, var(--accent)); }
  /* right inset for the GOD bubble (64px) on everything that sits at the bottom, like the Lab header fix keeps it off the title */
  .ku-msg { margin: 0 var(--ku-god-inset) 0 0; min-height: 1.4em; text-align: center; font-size: var(--fs-sm, 13px); color: var(--knot-ink-muted, var(--text-muted)); }
  .ku-row { display: flex; gap: 8px; margin-right: var(--ku-god-inset); }
  .ku-row > * { flex: 1; }
  .ku-win { margin-right: var(--ku-god-inset); display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 16px; background: var(--hud); color: var(--text); border: 1px solid var(--border); }
  .ku-say { margin: 0; font-weight: 800; text-align: center; }
  .ku-value { margin: 0; font-weight: 900; text-align: center; }
  .ku-value.ku-num { font-size: 48px; color: var(--accent); line-height: 1; }
  img.ku-value { max-width: 90%; max-height: 90px; align-self: center; }
  .ku-meta { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  @media (prefers-reduced-motion: reduce) { .ku-node.ku-hinted circle { animation: none; stroke-width: 12; } }
</style>
