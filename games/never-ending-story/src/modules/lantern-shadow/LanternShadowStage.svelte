<script lang="ts">
  import { t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { FirstClearPage, LockWheel, nearestIndex, peekFirstClearPage, publishResult, ShareAction, takeFirstClearPage, LabDialog } from '../minigame-core';
  import {
    BOARD, CENTER, DIFFICULTIES, GAME_ID, STEP_DEG, buildLantern, checkPlates, figureDots, hintFor, norm, settle, shadowResult, snapRule, spot,
    type Difficulty, type ShadowResult,
  } from './puzzle';
  import { figureById, lanternTheme } from './themes';

  /** `theme` picks a themes.json entry; `onResult` is the seam an event uses later (the lab only logs it). */
  let { theme: themeId, onResult, onExit, fixedDifficulty }: { theme: string; onResult?: (result: ShadowResult) => void; onExit: () => void; /** An event picked the difficulty (Case 02 card): play it and hide the picker. */ fixedDifficulty?: Difficulty } = $props();

  const theme = $derived(lanternTheme(themeId));
  const line = (key: string, vars?: Record<string, string | number>) => t(`${theme.copy}.${key}`, vars);
  const spoken = (key: string, vars?: Record<string, string | number>) => {
    const s = line(key, vars);
    return s === `${theme.copy}.${key}` ? '' : s;
  };
  const invite = $derived(['invite1', 'invite2'].map((k) => spoken(k)).filter(Boolean));
  const howto = $derived(t('lanternShadow.howto').split('\n').map((s) => s.trim()).filter(Boolean));
  const nameOf = (id: string) => t(`lanternShadow.f.${id}`);

  type Phase = 'intro' | 'light' | 'play' | 'reveal';
  let phase = $state<Phase>('intro');
  let difficulty = $state<Difficulty>('easy');
  $effect.pre(() => { if (fixedDifficulty) difficulty = fixedDifficulty; });
  let puzzleId = $state('');
  $effect.pre(() => { if (!puzzleId || !theme.puzzles.includes(puzzleId)) puzzleId = theme.puzzles[0]; });
  const rule = $derived(theme.rules[difficulty]);
  const figId = $derived(puzzleId || theme.puzzles[0]);
  const lantern = $derived(buildLantern(figId, figureById(figId), rule.plates, theme.seed));
  const figure = $derived(figureById(figId));
  const target = $derived(figureDots(figure));
  /** Where plates click: 0°, plus 180° on hard (decoy) or for a figure that reads the same upside down. */
  const snap = $derived(snapRule(rule, figure));

  let angles = $state<number[]>([]);
  let locked = $state<boolean[]>([]);
  let sel = $state(0);
  let hints = $state(0);
  let blink = $state<number | null>(null);
  let ghost = $state(false);
  let msg = $state('');
  let startedAt = 0;
  let result = $state<ShadowResult | null>(null);

  /**
   * Win flash: on a solve the lamp light pulses a few gentle times and the finished shadow glows on the wall,
   * then the win dialog opens. A tap skips ahead. Reduced motion gets a slow fade glow instead of pulses.
   */
  const FLASH_MS = 1600;
  let flash = $state(false);
  let reduced = $state(false);
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  function endFlash(): void {
    clearTimeout(flashTimer);
    flashTimer = undefined;
    flash = false;
  }

  /** Dial: plate k is a ring around the lantern body, inner plate first. */
  const DIAL = 400;
  const ringR = (k: number) => (lantern.plates === 1 ? 150 : 92 + (k * 92) / (lantern.plates - 1));
  const title = $derived(phase === 'reveal' ? nameOf(figId) : t('lanternShadow.mystery'));
  const wheelClicks = 360 / STEP_DEG;

  function start(): void {
    angles = [...lantern.start];
    locked = lantern.start.map(() => false);
    sel = 0; hints = 0; blink = null; ghost = false; msg = ''; result = null;
    endFlash();
    if (theme.lit === 'tap') phase = 'light';
    else play();
  }
  function play(): void {
    phase = 'play';
    startedAt = performance.now();
  }

  function turnTo(k: number, angle: number): void {
    const next = [...angles];
    next[k] = angle;
    angles = next;
    if (blink === k) blink = null;
  }
  function settleAndCheck(k: number): void {
    turnTo(k, settle(angles[k], snap));
    const c = checkPlates(lantern, figure, angles, rule);
    if (c.status === 'solved') { win(c); return; }
    if (c.status === 'decoy') { msg = t('lanternShadow.msg.decoy'); return; }
    msg = norm(angles[k]) === 0 ? t('lanternShadow.msg.click', { n: k + 1 }) : '';
  }
  function pick(k: number): void {
    sel = k;
    msg = locked[k] ? t('lanternShadow.msg.locked') : '';
  }

  function hint(): void {
    if (hints >= theme.maxHints) return;
    const h = hintFor(rule, angles, locked, hints + 1, ghost);
    if (!h) return; // nothing left to hint: no hint spent
    hints += 1;
    if (h.kind === 'blink') { blink = h.plate; sel = h.plate; msg = t('lanternShadow.msg.hintBlink', { n: h.plate + 1 }); }
    else if (h.kind === 'lock') {
      const next = [...locked];
      next[h.plate] = true;
      locked = next;
      sel = h.plate;
      turnTo(h.plate, 0);
      settleAndCheck(h.plate);
      if (phase === 'play') msg = t('lanternShadow.msg.hintLock', { n: h.plate + 1 });
    } else { ghost = true; msg = t('lanternShadow.msg.hintGhost'); }
  }

  function win(c: ReturnType<typeof checkPlates>): void {
    const res = shadowResult(themeId, theme, { puzzle: figId, difficulty, hints, ms: performance.now() - startedAt, check: c });
    result = res;
    // First-clear rule: a readable shadow is the win. While the module is tagged isLab the clear is stored but no menu lists it.
    publishResult({ game: GAME_ID, won: res.won, theme: themeId, puzzle: res.puzzle, stars: res.stars, hints: res.hints, ms: res.ms });
    onResult?.(res);
    blink = null; ghost = false; msg = '';
    phase = 'reveal';
    reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    flash = true;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(endFlash, FLASH_MS);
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
  $effect(() => () => clearTimeout(flashTimer));

  function nextPuzzle(): void {
    const i = theme.puzzles.indexOf(figId);
    puzzleId = theme.puzzles[(i + 1) % theme.puzzles.length];
    start();
  }
</script>

<div class="ls" data-gameplay="minigame" data-testid="ls-stage" data-phase={phase} data-flash={flash ? (reduced ? 'reduced' : 'on') : 'off'} data-theme={themeId} data-puzzle={figId} data-difficulty={difficulty}>
  {#if phase === 'intro'}
    <LabDialog testid="mg-howto-intro">
    <section class="card" data-testid="ls-intro">
      {#if invite.length}
        <div class="bubble">
          {#each invite as row, i (i)}<p>{row}</p>{/each}
        </div>
      {/if}
      <ul class="howto" data-testid="ls-howto">
        {#each howto as row, i (i)}<li>{row}</li>{/each}
      </ul>
      {#if !fixedDifficulty}
      <div class="diffs" role="radiogroup" aria-label={t('lanternShadow.diffLabel')}>
        {#each DIFFICULTIES as d (d)}
          <button type="button" role="radio" aria-checked={difficulty === d} class="diff" class:on={difficulty === d} data-diff={d} onclick={() => (difficulty = d)}>{t(`lanternShadow.diff.${d}`)}</button>
        {/each}
      </div>
      {/if}
      {#if theme.puzzles.length > 1}
        <label class="pick">
          <span>{t('lanternShadow.puzzleLabel')}</span>
          <select bind:value={puzzleId} data-testid="ls-puzzle">
            {#each theme.puzzles as id (id)}<option value={id}>{t(`lanternShadow.group.${figureById(id).group}`)} · {nameOf(id)}</option>{/each}
          </select>
        </label>
      {/if}
      <button type="button" class="primary" data-testid="ls-accept" onclick={start}>{line('accept')}</button>
      <button type="button" class="ghost" onclick={onExit}>{t('lanternShadow.later')}</button>
    </section>
    </LabDialog>
  {:else if phase === 'light'}
    <button type="button" class="wick" data-testid="ls-wick" onclick={play}>
      <svg viewBox="0 0 {DIAL} {DIAL}" aria-hidden="true" class="dial dark">
        {#each Array.from({ length: lantern.plates }, (_, k) => k) as k (k)}<circle class="ls-ring" cx={DIAL / 2} cy={DIAL / 2} r={ringR(k)} />{/each}
        <circle class="body" cx={DIAL / 2} cy={DIAL / 2} r="56" />
        <circle class="wickdot" cx={DIAL / 2} cy={DIAL / 2} r="12" />
      </svg>
      <span>{line('light')}</span>
    </button>
  {:else}
    <div class="bar">
      <b class="name" data-testid="ls-name">{title}</b>
      {#if phase === 'play' && theme.maxHints > 0}
        <button type="button" class="chip" data-testid="ls-hint" disabled={hints >= theme.maxHints} onclick={hint}>{t('lanternShadow.hintLeft', { n: theme.maxHints - hints })}</button>
      {/if}
    </div>
    <div class="wall-wrap">
      <svg
        class="wall"
        class:done={phase === 'reveal'}
        class:flash
        class:reduced
        viewBox="0 0 {BOARD} {BOARD}"
        role="img"
        aria-label={t('lanternShadow.wall')}
        data-testid="ls-wall"
      >
        <defs>
          <radialGradient id="ls-lamp-beam" cx="50%" cy="100%" r="90%">
            <stop offset="0" stop-color="var(--lshadow-glow, var(--accent))" stop-opacity="0.55" />
            <stop offset="1" stop-color="var(--lshadow-glow, var(--accent))" stop-opacity="0" />
          </radialGradient>
        </defs>
        <circle class="pool" cx={CENTER} cy={CENTER} r="460" />
        {#if flash}<circle class="beam" cx={CENTER} cy={CENTER} r="500" fill="url(#ls-lamp-beam)" data-testid="ls-flash-beam" />{/if}
        {#if ghost && phase === 'play'}
          <g class="ghostfig" data-testid="ls-ghost">
            {#each target as [x, y], i (i)}<circle cx={CENTER + x} cy={CENTER + y} r="30" />{/each}
          </g>
        {/if}
        {#each lantern.dots as _, i (i)}
          {@const k = lantern.plateOf[i]}
          {@const [x, y] = spot(lantern, i, angles[k] ?? 0)}
          <circle class="ls-spot" class:sel={phase === 'play' && k === sel} class:blink={blink === k} cx={x} cy={y} r="28" data-plate={k} data-testid="ls-spot" />
        {/each}
        {#if flash}
          <g class="sparkles" aria-hidden="true" data-testid="ls-sparkles">
            {#each [[-330, -300], [340, -250], [-300, 260], [320, 300], [0, -420]] as [x, y], i (i)}
              <path class="sparkle" style="--i:{i}" transform="translate({CENTER + x} {CENTER + y})" d="M0 -26 L7 -7 L26 0 L7 7 L0 26 L-7 7 L-26 0 L-7 -7 Z" />
            {/each}
          </g>
        {/if}
      </svg>
    </div>
    {#if flash}
      <!-- tap anywhere to skip the win flash -->
      <button type="button" class="skip" data-testid="ls-flash-skip" aria-label={t('lanternShadow.skipFlash')} onclick={endFlash}></button>
    {/if}
    {#if phase === 'play'}
      <div class="ls-wheels" role="group" aria-label={t('lanternShadow.dial')}>
        {#each angles as a, k (k)}
          <LockWheel
            value={a}
            detents={wheelClicks}
            step={STEP_DEG}
            disabled={locked[k]}
            highlight={blink === k}
            label={locked[k] ? `${t('lanternShadow.plate', { n: k + 1 })} · ${t('lanternShadow.lockedTag')}` : t('lanternShadow.plate', { n: k + 1 })}
            valueText={t('lanternShadow.wheelValue', { n: k + 1, pos: nearestIndex(a, wheelClicks, STEP_DEG) + 1, total: wheelClicks })}
            testId="ls-plate"
            data-plate={k}
            data-angle={norm(a)}
            data-locked={locked[k] ? 'true' : 'false'}
            onPreview={(v) => { pick(k); if (!locked[k]) turnTo(k, norm(v)); }}
            onSettle={(v) => { pick(k); if (!locked[k]) { turnTo(k, v); settleAndCheck(k); } }}
          />
        {/each}
      </div>
      <p class="msg" data-testid="ls-msg" aria-live="polite">{msg || t('lanternShadow.help', { n: sel + 1, total: lantern.plates })}</p>
    {:else if result && !flash}
      <LabDialog testid="mg-lab-win">
      <section class="win" data-testid="ls-reveal">
        <p class="say">{line('win', { name: nameOf(result.puzzle) })}</p>
        <p class="stars" data-testid="ls-stars" aria-label={t('lanternShadow.resultLine', { stars: result.stars, hints: result.hints })}>
          {#each [1, 2, 3] as n (n)}<span class:on={n <= result.stars}>★</span>{/each}
        </p>
        <div class="sticker" data-testid="ls-sticker">
          <small>{line('cardTitle')}</small>
          <b>{t('lanternShadow.sticker', { name: nameOf(result.puzzle) })}</b>
          {#if result.reveal?.kind === 'text'}<p class="value" data-testid="ls-reveal-value">{t(result.reveal.key)}</p>
          {:else if result.reveal?.kind === 'number'}<p class="value num" data-testid="ls-reveal-value">{result.reveal.value}</p>
          {:else if result.reveal?.kind === 'image'}<img class="value" data-testid="ls-reveal-value" src={imageUrl(result.reveal.src)} alt={t(result.reveal.altKey)} />{/if}
        </div>
        <p class="meta" data-testid="ls-result">{t('lanternShadow.resultLine', { stars: result.stars, hints: result.hints })}</p>
        <div class="row">
          <ShareAction payload={{ module: GAME_ID, gameLabel: t('lanternShadow.title'), stars: result.stars, isLab: true }} />
          <button type="button" class="primary" data-testid="ls-again" onclick={() => afterWin(() => (theme.puzzles.length > 1 ? nextPuzzle() : start()))}>{theme.puzzles.length > 1 ? t('lanternShadow.next') : t('lanternShadow.again')}</button>
          <button type="button" class="ghost" data-testid="ls-close" onclick={() => afterWin(onExit)}>{t('lanternShadow.close')}</button>
        </div>
      </section>
      </LabDialog>
    {/if}
  {/if}
</div>
{#if clearPage}
  <FirstClearPage gameLabel={t('lanternShadow.title')} onContinue={finishClear} />
{/if}

<style>
  .ls {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 10px 10px;
    box-sizing: border-box;
    background: linear-gradient(180deg, var(--lshadow-wall, var(--room-void)), var(--lshadow-wall-2, var(--surface)));
    color: var(--lshadow-ink, var(--text));
    overflow: hidden;
  }
  /* right inset keeps the 64px GOD bubble off the how-to card (like the Lab header fix keeps it off the title) */
  .card { margin: auto 16px; padding: 14px; border-radius: 18px; background: var(--hud); color: var(--text); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }
  .bubble { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 8px 12px; }
  .bubble p { margin: 4px 0; line-height: 1.45; }
  .howto { margin: 0; padding: 6px 10px 6px 26px; border-radius: 10px; border: 1px dashed var(--accent); font-size: var(--fs-sm, 13px); line-height: 1.45; color: var(--text); }
  .howto li { margin: 4px 0; }
  .ls-note { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .diffs { display: flex; gap: 8px; }
  .diff { flex: 1; border-radius: var(--radius-pill, 999px); padding: 8px 6px; border: 1px solid var(--border); background: transparent; color: var(--text); font-weight: 700; min-height: 40px; }
  .diff.on { background: var(--accent); color: var(--accent-ink); }
  .pick { display: grid; gap: 4px; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .pick select { min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; padding: 0 8px; }
  .primary, .ghost { min-height: 44px; border-radius: 12px; font-weight: 800; border: 1px solid var(--border); }
  .primary { background: var(--accent); color: var(--accent-ink); }
  .ghost { background: var(--hud); color: var(--text); }
  button:disabled { opacity: 0.5; }
  .wick { margin: auto; display: grid; justify-items: center; gap: 12px; background: none; border: 0; color: inherit; font: inherit; font-weight: 700; text-align: center; padding: 16px; }
  .wick svg { width: min(60vw, 220px); height: auto; }
  .wick .wickdot { fill: var(--lshadow-ink-muted, var(--text-muted)); animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }
  .bar { display: flex; align-items: center; gap: 8px; min-height: 40px; }
  .name { flex: 1; min-width: 0; font-size: calc(var(--fs, 16px) + 1px); overflow-wrap: anywhere; }
  .chip { min-height: 40px; padding: 0 14px; border-radius: var(--radius-pill, 999px); border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink); font-weight: 800; }
  .wall-wrap { flex: 1; min-height: 0; display: grid; place-items: center; container-type: size; }
  .wall { width: min(100cqw, 100cqh); height: min(100cqw, 100cqh); user-select: none; border-radius: 16px; }
  .pool { fill: var(--lshadow-glow, var(--accent)); opacity: 0.08; }
  .ghostfig circle { fill: none; stroke: var(--lshadow-ghost, var(--text-muted)); stroke-width: 5; stroke-dasharray: 6 8; opacity: 0.8; }
  .ls-spot { fill: var(--lshadow-spot, var(--accent)); opacity: 0.82; transition: opacity 0.15s; }
  .ls-spot.sel { opacity: 1; stroke: var(--lshadow-glow, var(--accent)); stroke-width: 6; }
  .ls-spot.blink { animation: blink 0.8s ease-in-out infinite; }
  /* win flash: 3 soft pulses of the lamp light (about 1.9 Hz, never dark) while the finished shadow glows warm and bright */
  .beam { pointer-events: none; animation: lamp-pulse 1.6s ease-in-out both; }
  .flash .pool { animation: pool-pulse 1.6s ease-in-out both; }
  .flash .ls-spot { opacity: 1; animation: shadow-glow 1.6s ease-in-out both; }
  .sparkle { fill: var(--lshadow-ink, var(--text)); opacity: 0; transform-box: fill-box; transform-origin: center; animation: sparkle 1.6s ease-in-out both; animation-delay: calc(var(--i) * 90ms); }
  .skip { position: absolute; inset: 0; z-index: 5; border: 0; padding: 0; background: transparent; cursor: pointer; }
  @keyframes lamp-pulse { 0% { opacity: 0; } 16% { opacity: 1; } 33% { opacity: 0.35; } 50% { opacity: 1; } 66% { opacity: 0.35; } 83% { opacity: 1; } 100% { opacity: 0.6; } }
  @keyframes pool-pulse { 0% { opacity: 0.08; } 16% { opacity: 0.3; } 33% { opacity: 0.14; } 50% { opacity: 0.3; } 66% { opacity: 0.14; } 83% { opacity: 0.3; } 100% { opacity: 0.22; } }
  @keyframes shadow-glow { 0% { filter: drop-shadow(0 0 6px var(--lshadow-glow, var(--accent))); } 16% { filter: drop-shadow(0 0 26px var(--lshadow-spot, var(--accent))) drop-shadow(0 0 8px var(--lshadow-ink, var(--text))); } 33% { filter: drop-shadow(0 0 12px var(--lshadow-glow, var(--accent))); } 50% { filter: drop-shadow(0 0 26px var(--lshadow-spot, var(--accent))) drop-shadow(0 0 8px var(--lshadow-ink, var(--text))); } 66% { filter: drop-shadow(0 0 12px var(--lshadow-glow, var(--accent))); } 83%, 100% { filter: drop-shadow(0 0 26px var(--lshadow-spot, var(--accent))) drop-shadow(0 0 8px var(--lshadow-ink, var(--text))); } }
  @keyframes sparkle { 0%, 20% { opacity: 0; scale: 0.4; } 45% { opacity: 0.95; scale: 1; } 70% { opacity: 0.2; scale: 0.7; } 100% { opacity: 0.6; scale: 1; } }
  /* reduced motion: no pulses, a slow gentle fade to the warm glow */
  .flash.reduced .beam { animation: fade-in 1.2s ease-out both; }
  .flash.reduced .pool { animation: fade-pool 1.2s ease-out both; }
  .flash.reduced .ls-spot { animation: fade-glow 1.2s ease-out both; }
  .flash.reduced .sparkle { animation: fade-sparkle 1.2s ease-out both; animation-delay: 0ms; }
  @keyframes fade-in { from { opacity: 0; } to { opacity: 0.6; } }
  @keyframes fade-pool { from { opacity: 0.08; } to { opacity: 0.22; } }
  @keyframes fade-glow { from { filter: drop-shadow(0 0 6px var(--lshadow-glow, var(--accent))); } to { filter: drop-shadow(0 0 26px var(--lshadow-spot, var(--accent))) drop-shadow(0 0 8px var(--lshadow-ink, var(--text))); } }
  @keyframes fade-sparkle { from { opacity: 0; } to { opacity: 0.6; } }
  .done .ls-spot { opacity: 1; filter: drop-shadow(0 0 12px var(--lshadow-glow, var(--accent))); }
  @keyframes blink { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
  .ls-wheels { display: flex; align-items: flex-start; justify-content: center; gap: 8px; padding: 0 70px; box-sizing: border-box; }
  .ls-ring { fill: none; stroke: var(--lshadow-plate, var(--text-muted)); stroke-width: 26; opacity: 0.55; }
  .body { fill: var(--lshadow-wood, var(--surface-2)); }
  .dial.dark .ls-ring { opacity: 0.3; }
  .msg { margin: 0; min-height: 1.4em; text-align: center; font-size: var(--fs-sm, 13px); color: var(--lshadow-ink-muted, var(--text-muted)); }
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
  @media (prefers-reduced-motion: reduce) { .wick .wickdot, .ls-spot.blink { animation: none; } }
</style>
