<script lang="ts">
  import { onDestroy } from 'svelte';
  import { t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { FirstClearPage, peekFirstClearPage, publishResult, ShareAction, takeFirstClearPage, LabDialog } from '../minigame-core';
  import {
    GAME_ID, adjacent, cellCount, colOf, dragTo, hintFor, kindOf, nutsResult, parse, rowOf, shortfall, stepInto, tally, tipOf, undo,
    type Hint, type NutsResult, type Plan,
  } from './nuts';
  import { levelById, nutsTheme } from './themes';
  import { isLevelOpen, levelStars, nextLevelIndex, recordLevelClear } from './progress';

  /** `theme` picks a themes.json entry; `onResult` is the seam an event uses later (the lab only logs it). */
  let { theme: themeId, onResult, onExit }: { theme: string; onResult?: (result: NutsResult) => void; onExit: () => void } = $props();

  const theme = $derived(nutsTheme(themeId));
  const line = (key: string, vars?: Record<string, string | number>) => t(`${theme.copy}.${key}`, vars);
  /** Theme copy, or empty when the theme (the default lab) has no such line. Event themes may still supply invite text. */
  const spoken = (key: string, vars?: Record<string, string | number>) => {
    const s = line(key, vars);
    return s === `${theme.copy}.${key}` ? '' : s;
  };
  const invite = $derived(['invite1', 'invite2'].map((k) => spoken(k)).filter(Boolean));
  const howto = $derived(t('squirrelNuts.howto').split('\n').map((s) => s.trim()).filter(Boolean));

  type Phase = 'intro' | 'play' | 'run' | 'reveal';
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
    if (locked(i)) { lockMsg = t('squirrelNuts.levelLockedHint', { n: i }); return; }
    lockMsg = '';
    levelId = id;
  }
  const lid = $derived(levelId || theme.levels[0]);
  const level = $derived(levelById(lid));
  const parsed = $derived(parse(level));
  const levelNo = $derived(theme.levels.indexOf(lid) + 1);
  const levelOpen = $derived(!locked(theme.levels.indexOf(lid)));
  const optionOf = (id: string, i: number) => {
    const l = levelById(id), p = parse(l);
    return t('squirrelNuts.levelOption', { n: i + 1, w: p.w, h: p.h, nuts: p.nuts.length, steps: l.steps });
  };

  const CELL = 100;
  const RUN_MS = 260;
  let plan = $state<Plan>([]);
  let gesture = $state<{ moved: boolean; onTip: boolean } | null>(null);
  let hints = $state(0);
  let hint = $state<Hint>(null);
  let runs = $state(0);
  /** Steps of the plan the squirrel has walked while running. */
  let runStep = $state(0);
  let msg = $state('');
  let flash = $state(false);
  let startedAt = 0;
  let result = $state<NutsResult | null>(null);
  let svg = $state<SVGSVGElement | null>(null);
  let timer = 0;
  let walker = 0;

  const center = (cell: number): [number, number] => [colOf(level, cell) * CELL + CELL / 2, rowOf(level, cell) * CELL + CELL / 2];
  const pointsOf = (cells: number[]) => cells.map((c) => center(c).join(',')).join(' ');
  const cells = $derived(Array.from({ length: cellCount(level) }, (_, i) => i));
  const running = $derived(phase === 'run');
  /** What the squirrel has in its paws: the whole plan while planning (a preview), the walked part while running. */
  const shown = $derived(tally(level, plan, running ? runStep : plan.length));
  const taken = $derived(new Set(plan.slice(0, running ? runStep : plan.length)));
  const squirrelAt = $derived(running && runStep > 0 ? plan[runStep - 1] : parsed.start);
  const tip = $derived(tipOf(level, plan));

  function start(): void {
    if (!levelOpen) return;
    window.clearTimeout(timer);
    window.clearInterval(walker);
    plan = []; gesture = null; hints = 0; hint = null; runs = 0; runStep = 0; msg = ''; flash = false; result = null;
    phase = 'play';
    startedAt = performance.now();
  }
  function clearPlan(): void {
    if (phase !== 'play') return;
    // a fresh plan; hints and runs so far stay counted
    plan = []; hint = null; msg = t('squirrelNuts.msg.cleared');
  }
  function undoStep(): void {
    if (phase !== 'play' || !plan.length) return;
    plan = undo(plan); hint = null; msg = '';
  }

  /** The cell under the finger, through the SVG's own transform (so the letterboxed board maps exactly). */
  function cellAt(e: PointerEvent): number | null {
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    const c = Math.floor(p.x / CELL), r = Math.floor(p.y / CELL);
    return c < 0 || r < 0 || c >= parsed.w || r >= parsed.h ? null : r * parsed.w + c;
  }
  function note(text: string): void {
    window.clearTimeout(timer);
    flash = true;
    msg = text;
    timer = window.setTimeout(() => { flash = false; }, 500);
  }
  function complain(kinds: string[]): void {
    if (kinds.includes('blocked')) note(t('squirrelNuts.msg.tree'));
    else if (kinds.includes('full')) note(t('squirrelNuts.msg.full'));
  }
  function down(e: PointerEvent): void {
    if (phase !== 'play') return;
    const cell = cellAt(e);
    if (cell === null) return;
    if (cell === tip) gesture = { moved: false, onTip: true };
    else if (adjacent(level, tip, cell) || parse(level).trees.has(cell)) {
      const s = stepInto(level, plan, cell);
      if (s.kind === 'extend') { plan = s.plan; hint = null; msg = ''; }
      else complain([s.kind]);
      gesture = { moved: s.kind === 'extend', onTip: false };
    } else return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    e.preventDefault();
  }
  function move(e: PointerEvent): void {
    if (phase !== 'play' || !gesture) return;
    const cell = cellAt(e);
    if (cell === null || cell === tip) return;
    // the finger left the tip: this is a drag, not a tap (so lifting it never takes a step back)
    gesture = { ...gesture, moved: true };
    const r = dragTo(level, plan, cell);
    if (r.plan !== plan) { plan = r.plan; hint = null; msg = ''; }
    else complain(r.steps);
  }
  function up(e: PointerEvent): void {
    // a tap on the tip takes the last step back
    if (gesture && !gesture.moved && gesture.onTip && phase === 'play' && plan.length) { plan = undo(plan); hint = null; msg = ''; }
    gesture = null;
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
  }

  function askHint(): void {
    if (phase !== 'play') return;
    const h = hintFor(level, plan);
    if (!h) return;
    hints += 1;
    hint = h;
    msg = h.restart ? t('squirrelNuts.msg.hintRestart') : t('squirrelNuts.msg.hint');
  }

  function run(): void {
    if (phase !== 'play' || !plan.length) return;
    hint = null; msg = ''; gesture = null;
    runs += 1; runStep = 0;
    phase = 'run';
    window.clearInterval(walker);
    walker = window.setInterval(() => {
      if (runStep < plan.length) { runStep += 1; return; }
      window.clearInterval(walker);
      finish();
    }, RUN_MS);
  }
  function finish(): void {
    const res = nutsResult(themeId, theme, { level: lid, def: level, plan, hints, runs, ms: performance.now() - startedAt });
    if (res.won) {
      result = res;
      // First-clear rule: every nut collected (and home on a home level) is the win, with any number of stars (GDP unlock rule).
      publishResult({ game: GAME_ID, won: true, theme: themeId, puzzle: res.level, stars: res.stars, hints: res.hints, ms: res.ms });
      // any star count clears the level and opens the next one
      recordLevelClear(levelNo, res.stars, res.ms);
      const next = stars.slice();
      next[levelNo - 1] = Math.max(next[levelNo - 1] ?? 0, res.stars, 1);
      stars = next;
      onResult?.(res);
      phase = 'reveal';
      return;
    }
    // fell short: the squirrel is back in the nest with the plan kept to edit (GDP §2 step 6), nothing is lost
    const why = shortfall(level, plan);
    runStep = 0;
    phase = 'play';
    msg = t(`squirrelNuts.msg.short.${why ?? 'nuts'}`);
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
      // only if the next level (or level 1 after the last) were locked: back to the level picker
      levelId = theme.levels[nextLevelIndex(stars)] ?? theme.levels[0];
      phase = 'intro';
      return;
    }
    levelId = theme.levels[n];
    start();
  }

  onDestroy(() => { window.clearTimeout(timer); window.clearInterval(walker); });
</script>

<div class="sq" data-gameplay="minigame" data-testid="sq-stage" data-phase={phase} data-theme={themeId} data-level={lid} data-steps={plan.length} data-nuts={shown.nuts} data-hints={hints} data-runs={runs}>
  {#if phase === 'intro'}
    <LabDialog testid="mg-howto-intro">
    <section class="sq-card" data-testid="sq-intro">
      {#if invite.length}
        <div class="sq-bubble">
          {#each invite as row, i (i)}<p>{row}</p>{/each}
        </div>
      {/if}
      <ul class="sq-howto" data-testid="sq-howto">
        {#each howto as row, i (i)}<li>{row}</li>{/each}
      </ul>
      {#if theme.levels.length > 1}
        <div class="sq-pick">
          <span id="sq-pick-label">{t('squirrelNuts.levelLabel')} · {optionOf(lid, levelNo - 1)}</span>
          <div class="sq-levels" role="listbox" aria-labelledby="sq-pick-label" aria-label={t('squirrelNuts.levelGridLabel')} data-testid="sq-level" data-selected={lid}>
            {#each theme.levels as id, i (id)}
              <button
                type="button"
                role="option"
                class="sq-lv"
                class:sel={id === lid}
                class:locked={locked(i)}
                class:done={(stars[i] ?? 0) > 0}
                aria-selected={id === lid}
                aria-disabled={locked(i)}
                aria-label={locked(i) ? `${t('squirrelNuts.levelName', { n: i + 1 })} · ${t('squirrelNuts.levelLocked')}` : optionOf(id, i)}
                title={optionOf(id, i)}
                data-testid="sq-level-btn"
                data-level={id}
                data-locked={locked(i)}
                data-stars={stars[i] ?? 0}
                onclick={() => pick(id, i)}
              >
                <b>{i + 1}</b>
                {#if locked(i)}<span class="sq-lock" aria-hidden="true">🔒</span>
                {:else if (stars[i] ?? 0) > 0}<span class="sq-lvstars" aria-label={t('squirrelNuts.levelStars', { n: stars[i] })}>{'★'.repeat(stars[i])}</span>{/if}
              </button>
            {/each}
          </div>
          {#if lockMsg}<p class="sq-lockmsg" data-testid="sq-lock-msg" aria-live="polite">{lockMsg}</p>{/if}
        </div>
      {/if}
      <button type="button" class="sq-primary" data-testid="sq-accept" disabled={!levelOpen} onclick={start}>{line('accept')}</button>
      <button type="button" class="sq-ghost" onclick={onExit}>{t('squirrelNuts.later')}</button>
    </section>
    </LabDialog>
  {:else}
    <div class="sq-bar">
      <b class="sq-name">{t('squirrelNuts.levelName', { n: levelNo })}</b>
      {#if phase === 'play' && theme.hints}
        <button type="button" class="sq-chip" data-testid="sq-hint" onclick={askHint}>{t('squirrelNuts.hint')}</button>
      {/if}
    </div>
    <p class="sq-status" data-testid="sq-status">
      <span class:over={!running && plan.length >= level.steps}>{t('squirrelNuts.status.steps', { n: running ? runStep : plan.length, total: level.steps })}</span>
      <span>{t('squirrelNuts.status.nuts', { n: shown.nuts, total: parsed.nuts.length })}</span>
      {#if parsed.bonus.length}<span data-testid="sq-bonus-count">{t('squirrelNuts.status.bonus', { n: shown.bonus, total: parsed.bonus.length })}</span>{/if}
      {#if level.home}<span data-testid="sq-home-count" class:ok={shown.atNest && shown.steps > 0}>{t('squirrelNuts.status.home')} {shown.atNest && shown.steps > 0 ? '✓' : '·'}</span>{/if}
    </p>
    <div class="sq-board-wrap">
      <svg
        bind:this={svg}
        class="sq-board"
        viewBox="0 0 {parsed.w * CELL} {parsed.h * CELL}"
        role="application"
        aria-label={t('squirrelNuts.boardLabel')}
        data-testid="sq-board"
        data-w={parsed.w}
        data-h={parsed.h}
        data-plan={JSON.stringify(plan)}
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={up}
      >
        {#each cells as c (c)}
          {@const kind = kindOf(level, c)}
          {@const [cx, cy] = center(c)}
          <rect data-testid="sq-cell" data-cell={c} data-kind={kind} x={colOf(level, c) * CELL + 2} y={rowOf(level, c) * CELL + 2} width={CELL - 4} height={CELL - 4} rx="10" class="sq-cell" class:tree={kind === 'tree'} class:nest={kind === 'nest'} />
          {#if kind === 'tree'}
            <text x={cx} y={cy} class="sq-art" data-testid="sq-tree">{theme.art.tree}</text>
          {:else if kind === 'nest'}
            <text x={cx} y={cy + 24} class="sq-art nest" data-testid="sq-nest">{theme.art.nest}</text>
          {:else if kind === 'nut' || kind === 'bonus'}
            {#if !(running && taken.has(c))}
              <g data-testid={kind === 'nut' ? 'sq-nut' : 'sq-bonus'} data-cell={c} class:planned={taken.has(c)}>
                {#if kind === 'bonus'}<circle cx={cx} cy={cy} r="42" class="sq-ring" />{/if}
                <text x={cx} y={cy} class="sq-art">{kind === 'nut' ? theme.art.nut : theme.art.bonus}</text>
                {#if taken.has(c)}
                  <circle cx={cx + 30} cy={cy - 30} r="15" class="sq-badge" />
                  <path d="M{cx + 23} {cy - 30} l5 6 l10 -12" class="sq-tick" />
                {/if}
              </g>
            {/if}
          {/if}
        {/each}
        {#if plan.length}
          <polyline class="sq-path" class:faded={running} class:flash data-testid="sq-path" points={pointsOf([parsed.start, ...plan])} />
        {/if}
        {#if hint}
          <polyline class="sq-ghost-line" data-testid="sq-hint-line" points={pointsOf(hint.cells)} />
        {/if}
        {#if phase === 'play'}
          {@const [tx, ty] = center(tip)}
          <g class="sq-tip" data-testid="sq-tip" data-cell={tip} class:flash>
            <circle cx={tx} cy={ty} r="38" class="sq-tip-ring" />
            {#if plan.length}<text x={tx} y={ty + 2} class="sq-tip-n">{plan.length}</text>{/if}
          </g>
        {/if}
        <g class="sq-hero" class:walking={running} style="transform: translate({center(squirrelAt)[0]}px, {center(squirrelAt)[1]}px)" data-testid="sq-squirrel" data-cell={squirrelAt}>
          <text x="0" y={squirrelAt === parsed.start ? -8 : 0} class="sq-art hero">{theme.art.squirrel}</text>
        </g>
      </svg>
    </div>
    {#if phase === 'play' || phase === 'run'}
      <p class="sq-msg" data-testid="sq-msg" aria-live="polite">{msg || t(running ? 'squirrelNuts.msg.running' : 'squirrelNuts.help')}</p>
      <div class="sq-controls">
        <div class="sq-row">
          <button type="button" class="sq-ghost" data-testid="sq-undo" disabled={running || !plan.length} onclick={undoStep}>{t('squirrelNuts.undo')}</button>
          <button type="button" class="sq-ghost" data-testid="sq-clear" disabled={running || !plan.length} onclick={clearPlan}>{t('squirrelNuts.clear')}</button>
        </div>
        <button type="button" class="sq-primary" data-testid="sq-run" disabled={running || !plan.length} onclick={run}>{t('squirrelNuts.run')}</button>
      </div>
    {:else if result}
      <LabDialog testid="mg-lab-win">
      <section class="sq-win" data-testid="sq-reveal">
        <p class="sq-say">{line('win')}</p>
        <p class="sq-stars" data-testid="sq-stars" aria-label={t('squirrelNuts.resultLine', { stars: result.stars, steps: result.steps, max: result.stepsMax })}>
          {#each [1, 2, 3] as n (n)}<span class:on={n <= result.stars}>★</span>{/each}
        </p>
        {#if result.reveal?.kind === 'text'}<p class="sq-value" data-testid="sq-reveal-value">{t(result.reveal.key)}</p>
        {:else if result.reveal?.kind === 'number'}<p class="sq-value num" data-testid="sq-reveal-value">{result.reveal.value}</p>
        {:else if result.reveal?.kind === 'image'}<img class="sq-value" data-testid="sq-reveal-value" src={imageUrl(result.reveal.src)} alt={t(result.reveal.altKey)} />{/if}
        <p class="sq-meta" data-testid="sq-result">{t('squirrelNuts.resultLine', { stars: result.stars, steps: result.steps, max: result.stepsMax })}{#if result.bonusTotal}{' · '}{t('squirrelNuts.result.bonus', { n: result.bonus, total: result.bonusTotal })}{/if}</p>
        <div class="sq-row">
          <button type="button" class="sq-ghost" data-testid="sq-retry" onclick={() => afterWin(start)}>{t('squirrelNuts.retry')}</button>
          <ShareAction payload={{ module: GAME_ID, gameLabel: t('squirrelNuts.title'), stars: result.stars, isLab: true }} />
          <button type="button" class="sq-primary" data-testid="sq-again" onclick={() => afterWin(() => (theme.levels.length > 1 ? nextLevel() : start()))}>{theme.levels.length > 1 ? t('squirrelNuts.next') : t('squirrelNuts.again')}</button>
        </div>
        <button type="button" class="sq-ghost" data-testid="sq-close" onclick={() => afterWin(onExit)}>{t('squirrelNuts.close')}</button>
      </section>
      </LabDialog>
    {/if}
  {/if}
</div>
{#if clearPage}
  <FirstClearPage gameLabel={t('squirrelNuts.title')} onContinue={finishClear} />
{/if}

<style>
  .sq {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px 10px;
    box-sizing: border-box;
    background: var(--squirrel-board, var(--surface));
    color: var(--squirrel-ink, var(--text));
    overflow: hidden;
  }
  /* right inset keeps the 64px GOD bubble off the how-to card (like the other labs) */
  .sq-card { margin: auto 16px; padding: 14px; border-radius: 18px; background: var(--hud); color: var(--text); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }
  .sq-bubble { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 8px 12px; }
  .sq-bubble p { margin: 4px 0; line-height: 1.45; }
  .sq-howto { margin: 0; padding: 6px 10px 6px 26px; border-radius: 10px; border: 1px dashed var(--accent); font-size: var(--fs-sm, 13px); line-height: 1.45; color: var(--text); }
  .sq-howto li { margin: 4px 0; }
  .sq-pick { display: grid; gap: 4px; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .sq-levels { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; max-height: min(34vh, 260px); overflow-y: auto; padding: 2px; }
  .sq-lv { position: relative; min-height: 44px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; font-weight: 800; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.05; padding: 3px 0; }
  .sq-lv b { font-size: var(--fs, 16px); }
  .sq-lv.sel { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
  .sq-lv.done { border-color: var(--accent); }
  .sq-lvstars { font-size: 9px; letter-spacing: 0; color: var(--coin, var(--accent)); }
  .sq-lock { font-size: 10px; }
  .sq-lv.locked { opacity: 0.45; background: var(--hud); color: var(--text-muted); cursor: not-allowed; }
  .sq-lockmsg { margin: 0; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .sq-primary, .sq-ghost { min-height: 44px; border-radius: 12px; font-weight: 800; border: 1px solid var(--border); padding: 0 14px; }
  .sq-primary { background: var(--accent); color: var(--accent-ink); }
  .sq-ghost { background: var(--hud); color: var(--text); }
  button:disabled { opacity: 0.5; }
  .sq-bar { display: flex; align-items: center; gap: 8px; min-height: 40px; }
  .sq-name { flex: 1; min-width: 0; font-size: calc(var(--fs, 16px) + 1px); }
  .sq-chip { min-height: 40px; padding: 0 14px; border-radius: var(--radius-pill, 999px); border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink); font-weight: 800; }
  .sq-status { margin: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 12px; font-size: var(--fs-sm, 13px); font-weight: 700; color: var(--squirrel-ink-muted, var(--text-muted)); font-variant-numeric: tabular-nums; }
  .sq-status .over { color: var(--squirrel-warn, var(--accent)); }
  .sq-status .ok { color: var(--squirrel-path, var(--accent)); }
  .sq-board-wrap { flex: 1; min-height: 0; display: flex; }
  .sq-board { flex: 1; width: 100%; height: 100%; min-width: 0; min-height: 0; touch-action: none; user-select: none; -webkit-user-select: none; }
  .sq-cell { fill: var(--squirrel-cell, var(--surface-2)); stroke: var(--squirrel-grid, var(--border)); stroke-width: 2; }
  .sq-cell.tree { fill: var(--squirrel-tree, var(--surface)); }
  .sq-cell.nest { stroke: var(--squirrel-nest, var(--accent)); stroke-width: 5; stroke-dasharray: 10 8; }
  .sq-art { font-size: 62px; text-anchor: middle; dominant-baseline: central; pointer-events: none; }
  .sq-art.nest { font-size: 48px; }
  .sq-art.hero { font-size: 66px; }
  .sq-ring { fill: none; stroke: var(--squirrel-bonus, var(--accent)); stroke-width: 6; pointer-events: none; }
  .sq-badge { fill: var(--squirrel-path, var(--accent)); stroke: var(--squirrel-board, var(--surface)); stroke-width: 3; pointer-events: none; }
  .sq-tick { fill: none; stroke: var(--squirrel-board, var(--surface)); stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
  .sq-path { fill: none; stroke: var(--squirrel-path, var(--accent)); stroke-width: 14; stroke-linecap: round; stroke-linejoin: round; opacity: 0.85; pointer-events: none; }
  .sq-path.faded { opacity: 0.35; }
  .sq-path.flash { stroke: var(--squirrel-warn, var(--accent)); }
  .sq-tip { pointer-events: none; }
  .sq-tip-ring { fill: var(--squirrel-path, var(--accent)); fill-opacity: 0.18; stroke: var(--squirrel-path, var(--accent)); stroke-width: 6; }
  .sq-tip.flash .sq-tip-ring { stroke: var(--squirrel-warn, var(--accent)); }
  .sq-tip-n { font-size: 30px; font-weight: 900; text-anchor: middle; dominant-baseline: central; fill: var(--squirrel-ink, var(--text)); paint-order: stroke; stroke: var(--squirrel-board, var(--surface)); stroke-width: 6px; }
  .sq-hero { pointer-events: none; }
  .sq-hero.walking { transition: transform 240ms linear; }
  .sq-ghost-line { fill: none; stroke: var(--squirrel-ghost, var(--text)); stroke-width: 12; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 4 22; pointer-events: none; animation: sq-blink 0.9s ease-in-out infinite; }
  @keyframes sq-blink { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
  .sq-msg { margin: 0; min-height: 1.4em; text-align: center; font-size: var(--fs-sm, 13px); color: var(--squirrel-ink-muted, var(--text-muted)); }
  /* right inset keeps the GOD bubble parked in the corner off the buttons */
  .sq-controls { display: flex; flex-direction: column; gap: 6px; padding-right: 62px; }
  .sq-row { display: flex; gap: 8px; }
  .sq-row > * { flex: 1; }
  /* right inset (72px = the 64px GOD bubble + its edge gap) keeps the bubble parked on the right edge off the result card and its close button, like stirfry-grandma */
  .sq-win { margin-right: 72px; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 16px; background: var(--hud); color: var(--text); border: 1px solid var(--border); }
  .sq-say { margin: 0; font-weight: 800; text-align: center; }
  .sq-stars { margin: 0; text-align: center; font-size: 28px; letter-spacing: 4px; color: var(--text-muted); }
  .sq-stars .on { color: var(--coin, var(--accent)); }
  .sq-value { margin: 0; font-weight: 900; text-align: center; }
  .sq-value.num { font-size: 48px; color: var(--accent); line-height: 1; }
  img.sq-value { max-width: 90%; max-height: 90px; align-self: center; }
  .sq-meta { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  @media (prefers-reduced-motion: reduce) { .sq-ghost-line { animation: none; } .sq-hero.walking { transition: none; } }
</style>
