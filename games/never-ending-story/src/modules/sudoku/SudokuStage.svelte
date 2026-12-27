<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { appStorage } from '../../lib/deployment';
  // item-bag 0.1.0: when the free per-board hints run out, the hint button spends หลอดไฟคำใบ้ from the shared bag.
  import { consumeHintBulb, hintBulbs, hintButtonState, onBagChange, settingsForHint, syncBag } from '../item-bag';
  import { getLocale, t } from '../../lib/i18n';
  import { FirstClearPage, LabDialog, ShareAction, formatTime, peekFirstClearPage, takeFirstClearPage } from '../minigame-core';
  import { labPuzzle } from './boards.ts';
  import { colOf, rowOf } from './engine.ts';
  import { DIFFICULTIES, type Difficulty } from './generator.ts';
  import type { Hint } from './logic.ts';
  import { acceptHint, erase, highlights, hintsLeft, input, newRun, runFacts, select, showHint, tick, togglePencil, undo, valueCounts, type Run } from './game.ts';
  import { settingsFor, sudokuProfiles, type SudokuSettings } from './profiles.ts';
  import { GAME_ID, finishRun } from './events.ts';
  import { liveScore } from './ruleSets.ts';
  import { variantById } from './variants.ts';

  /** onResult is the seam an event theme uses later; the lab only shows the result. */
  let { onExit, onResult }: { onExit: () => void; onResult?: (r: { won: boolean; stars: number; difficulty: Difficulty; board: number }) => void } = $props();

  const PREFS_KEY = 'nes.sudoku.lab.v1';
  const RUN_KEY = 'nes.sudoku.run.v1';
  type Prefs = { difficulty: Difficulty; profile: string; boards: Record<Difficulty, number> };
  type Saved = { run: Run; profile: string; pick: string };

  function readJson<T>(key: string): T | null {
    try { const s = appStorage.getItem(key); return s ? (JSON.parse(s) as T) : null; } catch { return null; }
  }
  function writeJson(key: string, v: unknown): void {
    try { if (v === null) appStorage.removeItem(key); else appStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ }
  }

  const stored = readJson<Prefs>(PREFS_KEY);
  let difficulty = $state<Difficulty>(stored && DIFFICULTIES.includes(stored.difficulty) ? stored.difficulty : 'easy');
  let pick = $state<string>(stored?.profile ?? '');
  let boards = $state<Record<Difficulty, number>>({ easy: 1, normal: 1, hard: 1, ...(stored?.boards ?? {}) });
  let saved = $state<Saved | null>(readJson<Saved>(RUN_KEY));
  $effect(() => { writeJson(PREFS_KEY, { difficulty, profile: pick, boards }); });

  type Phase = 'intro' | 'building' | 'play' | 'end';
  let phase = $state<Phase>('intro');
  let run = $state<Run | null>(null);
  let profileId = $state('');
  let settings = $state<SudokuSettings>(settingsFor('easy').values);
  let hint = $state<Hint | null>(null);
  let msg = $state('');
  let result = $state<{ stars: number; score: number; won: boolean } | null>(null);

  const variant = $derived(variantById(run?.puzzle.variant ?? 'classic'));
  const n = $derived(variant.size);
  const noteCols = $derived(Math.ceil(Math.sqrt(n)));
  const regionOf = $derived.by(() => {
    const m = new Array(n * n).fill(-1);
    variant.regions.forEach((r, i) => r.forEach((c) => { m[c] = i; }));
    return m;
  });
  const hl = $derived(run ? highlights(run, settings) : null);
  const counts = $derived(run ? valueCounts(run) : []);
  const left = $derived(run ? hintsLeft(run, settings) : 0);
  /** item-bag: หลอดไฟคำใบ้ in the shared bag (client cache, refreshed from the server). */
  let bulbs = $state(hintBulbs());
  const hintBtn = $derived(hintButtonState(left, settings.maxHints, bulbs));
  /** The open hint preview came from a bag bulb (spent when the player accepts it). */
  let hintFromBag = $state(false);
  let hintBusy = $state(false);
  let offBag: (() => void) | null = null;
  const hintCells = $derived(new Set(hint?.cells ?? []));
  const preview = $derived(settingsFor(difficulty, pick || null));
  const profileChoices = $derived(sudokuProfiles.list().filter((p) => !p.hidden));
  const howto = $derived(t('sudoku.howto').split('\n').map((s) => s.trim()).filter(Boolean));

  function textOf(l: unknown, fallback: string): string {
    if (typeof l === 'string') return l;
    if (l && typeof l === 'object') { const o = l as { th?: string; en?: string }; return (getLocale() === 'en' ? o.en : o.th) || o.th || o.en || fallback; }
    return fallback;
  }
  function rulesLine(s: SudokuSettings): string {
    const lose = s.mistakesAllowed === 'off' ? t('sudoku.rule.noLose') : t('sudoku.rule.lose', { n: s.mistakesAllowed });
    const time = s.timer === 'countDown' ? ' · ' + t('sudoku.rule.time', { time: formatTime(s.timeLimitSec * 1000) }) : '';
    const hints = s.maxHints === null ? t('sudoku.rule.hintsUnlimited') : s.maxHints === 0 ? t('sudoku.rule.hintsNone') : t('sudoku.rule.hints', { n: s.maxHints });
    return lose + time + ' · ' + hints;
  }

  // ---- run lifecycle ----
  function begin(d: Difficulty, board: number): void {
    difficulty = d;
    phase = 'building';
    hint = null; msg = ''; result = null;
    // let the "building" line paint before a (rare) slow board past the stored pack
    setTimeout(() => {
      const p = labPuzzle(d, board);
      const chosen = settingsFor(d, pick || null);
      profileId = chosen.id; settings = chosen.values;
      run = newRun({ seed: p.seed, difficulty: d, variant: p.variant, givens: p.givens, solution: p.solution, board });
      phase = 'play';
      last = performance.now();
    }, 20);
  }
  function start(): void { begin(difficulty, boards[difficulty]); }
  function resume(): void {
    if (!saved) return;
    const s = saved;
    run = s.run; pick = s.pick; difficulty = s.run.puzzle.difficulty;
    const chosen = settingsFor(difficulty, s.profile);
    profileId = chosen.id; settings = chosen.values;
    hint = null; msg = ''; result = null;
    phase = 'play';
    last = performance.now();
  }
  function setRun(next: Run): void {
    if (!run || next === run) return;
    const was = run.status;
    run = next;
    if (was === 'play' && next.status !== 'play') finish();
    else if (next.values.every((x) => x) && next.status === 'play') msg = t('sudoku.msg.full');
  }
  function finish(): void {
    if (!run) return;
    hint = null;
    const facts = runFacts(run, profileId);
    const out = finishRun(facts, run.puzzle.difficulty + '-' + (run.puzzle.board ?? 0));
    result = { stars: out.stars, score: out.score, won: facts.won };
    onResult?.({ won: facts.won, stars: out.stars, difficulty: run.puzzle.difficulty, board: run.puzzle.board ?? 0 });
    writeJson(RUN_KEY, null); saved = null;
    phase = 'end';
  }
  function nextBoard(): void {
    const d = run?.puzzle.difficulty ?? difficulty;
    boards = { ...boards, [d]: (run?.puzzle.board ?? boards[d]) + 1 };
    begin(d, boards[d]);
  }
  function replay(): void { if (run) begin(run.puzzle.difficulty, run.puzzle.board ?? boards[run.puzzle.difficulty]); }

  // keep the board on the device while playing (GDP section 7: continue where you left off)
  $effect(() => {
    if (phase === 'play' && run && run.status === 'play') { const s: Saved = { run: $state.snapshot(run) as Run, profile: profileId, pick }; writeJson(RUN_KEY, s); saved = s; }
  });

  // ---- input ----
  function tap(cell: number): void {
    if (!run || phase !== 'play' || hint) return;
    msg = run.puzzle.givens[cell] && run.selected === cell ? t('sudoku.msg.given') : '';
    run = select(run, cell);
  }
  function key(d: number): void { if (run && !hint) setRun(input(run, settings, d)); }
  function clearCell(): void { if (run && !hint) setRun(erase(run)); }
  function back(): void { if (run && !hint) setRun(undo(run, settings)); }
  function pencil(): void { if (run) run = togglePencil(run, settings); }
  function askHint(): void {
    if (!run || hint) return;
    const source = hintBtn.source;
    if (source !== 'free' && source !== 'bag') { msg = t(source === 'empty' ? 'itemBag.hintEmpty' : 'sudoku.msg.noHints'); return; }
    const got = showHint(run, settingsForHint(settings, source));
    if (!got) { msg = t('sudoku.msg.noHints'); return; }
    run = got.run; hint = got.hint; hintFromBag = source === 'bag'; msg = '';
  }
  function cancelHint(): void { hint = null; hintFromBag = false; }
  async function takeHint(): Promise<void> {
    if (!run || !hint || hintBusy) return;
    const h = hint;
    const fromBag = hintFromBag;
    if (fromBag) {
      // Spend one bulb only when the hint is accepted (cancelling the preview costs nothing).
      hintBusy = true;
      const spent = await consumeHintBulb('sudoku');
      hintBusy = false;
      bulbs = hintBulbs();
      if (!spent.ok) { hint = null; hintFromBag = false; msg = t('itemBag.hintEmpty'); return; }
    }
    if (!run) return;
    hint = null; hintFromBag = false;
    setRun(acceptHint(run, settingsForHint(settings, fromBag ? 'bag' : 'free'), h));
  }
  function onKey(e: KeyboardEvent): void {
    if (phase !== 'play' || !run) return;
    if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) { key(Number(e.key)); e.preventDefault(); }
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') { clearCell(); e.preventDefault(); }
    else if (e.key.startsWith('Arrow') && run.selected >= 0) {
      const r = rowOf(variant, run.selected), c = colOf(variant, run.selected);
      const [dr, dc] = e.key === 'ArrowUp' ? [-1, 0] : e.key === 'ArrowDown' ? [1, 0] : e.key === 'ArrowLeft' ? [0, -1] : [0, 1];
      run = select(run, ((r + dr + n) % n) * n + ((c + dc + n) % n));
      e.preventDefault();
    }
  }

  function why(h: Hint): string {
    const d = variant.symbols[h.value - 1];
    const main = h.technique === 'answer' ? t('sudoku.why.answer', { d })
      : h.technique === 'hiddenSingle' ? t('sudoku.why.hiddenSingle', { d, unit: t('sudoku.unit.' + (h.unitKind ?? 'box')) })
      : t('sudoku.why.nakedSingle', { d });
    if (!h.via.length || h.technique === 'answer') return main;
    return t('sudoku.why.via', { list: h.via.map((x) => t('sudoku.tech.' + x)).join(', ') }) + ' ' + main;
  }

  // ---- timer ----
  let last = 0;
  let timer = 0;
  onMount(() => {
    offBag = onBagChange(() => { bulbs = hintBulbs(); });
    void syncBag().then(() => { bulbs = hintBulbs(); });
    timer = window.setInterval(() => {
      const now = performance.now();
      const dt = now - last; last = now;
      if (phase === 'play' && run && run.status === 'play' && document.visibilityState === 'visible') setRun(tick(run, settings, dt));
    }, 250);
  });
  onDestroy(() => { window.clearInterval(timer); offBag?.(); });
  const live = $derived(run ? (phase === 'end' && run.status !== 'won' ? 0 : liveScore(runFacts(run, profileId))) : 0);
  const clock = $derived(!run || settings.timer === 'hidden' ? '' : settings.timer === 'countDown' ? t('sudoku.timeLeft', { time: formatTime(Math.max(0, settings.timeLimitSec * 1000 - run.elapsedMs)) }) : formatTime(run.elapsedMs));

  // ---- first clear page after the result ----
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
  const cellLabel = (c: number) => t('sudoku.cellLabel', { r: rowOf(variant, c) + 1, c: colOf(variant, c) + 1 });
</script>

<svelte:window onkeydown={onKey} />

<div class="sdk" data-gameplay="minigame" data-testid="sdk-stage" data-phase={phase} data-difficulty={run?.puzzle.difficulty ?? difficulty} data-board={run?.puzzle.board ?? boards[difficulty]} data-mistakes={run?.mistakes ?? 0} data-hints={run?.hintsUsed ?? 0} data-profile={profileId}>
  {#if phase === 'intro'}
    <LabDialog testid="mg-howto-intro">
      <section class="sdk-card" data-testid="sdk-intro">
        <ul class="sdk-howto" data-testid="sdk-howto">
          {#each howto as row, i (i)}<li>{row}</li>{/each}
        </ul>
        <div class="sdk-field">
          <span id="sdk-diff-label">{t('sudoku.diffLabel')}</span>
          <div class="sdk-seg" role="radiogroup" aria-labelledby="sdk-diff-label" data-testid="sdk-diff">
            {#each DIFFICULTIES as d (d)}
              <button type="button" role="radio" aria-checked={d === difficulty} class:sel={d === difficulty} data-testid="sdk-diff-btn" data-diff={d} onclick={() => (difficulty = d)}>{t('sudoku.diff.' + d)}</button>
            {/each}
          </div>
        </div>
        <label class="sdk-field">
          <span>{t('sudoku.profileLabel')}</span>
          <select bind:value={pick} data-testid="sdk-profile">
            <option value="">{t('sudoku.profileAuto')}</option>
            {#each profileChoices as p (p.id)}<option value={p.id}>{textOf(p.label, p.id)}</option>{/each}
          </select>
        </label>
        <p class="sdk-rules" data-testid="sdk-rules">{t('sudoku.board', { n: boards[difficulty] })} · {rulesLine(preview.values)}</p>
        {#if saved}
          <button type="button" class="sdk-ghost" data-testid="sdk-resume" onclick={resume}>{t('sudoku.resume', { diff: t('sudoku.diff.' + saved.run.puzzle.difficulty), n: saved.run.puzzle.board ?? 1 })}</button>
        {/if}
        <button type="button" class="sdk-primary" data-testid="sdk-start" onclick={start}>{t('sudoku.start')}</button>
        <button type="button" class="sdk-ghost" onclick={onExit}>{t('sudoku.later')}</button>
      </section>
    </LabDialog>
  {:else if phase === 'building'}
    <p class="sdk-building" data-testid="sdk-building" aria-live="polite">{t('sudoku.building')}</p>
  {:else if run && hl}
    <div class="sdk-info" data-testid="sdk-info">
      <span data-testid="sdk-mistakes" class:warn={run.mistakes > 0}>{settings.mistakesAllowed === 'off' ? t('sudoku.mistakesFree', { n: run.mistakes }) : t('sudoku.mistakes', { n: run.mistakes, max: settings.mistakesAllowed })}</span>
      {#if clock}<span data-testid="sdk-clock" class="sdk-clock">{clock}</span>{/if}
    </div>
    <div class="sdk-info sdk-info2"><b>{t('sudoku.diff.' + run.puzzle.difficulty)} · {t('sudoku.board', { n: run.puzzle.board ?? 1 })}</b><span data-testid="sdk-score" class="sdk-score">{t('sudoku.score', { n: live })}</span></div>
    <div class="sdk-board-wrap">
      <div class="sdk-board" role="grid" aria-label={t('sudoku.boardLabel')} data-testid="sdk-board" style="--n: {n}">
        {#each run.values as v, c (c)}
          {@const r = rowOf(variant, c)}
          {@const col = colOf(variant, c)}
          <button
            type="button"
            role="gridcell"
            class="sdk-cell"
            class:given={run.puzzle.givens[c] !== 0}
            class:sel={run.selected === c}
            class:unit={hl.unit.has(c)}
            class:same={hl.same.has(c)}
            class:conflict={hl.conflict.has(c)}
            class:wrong={hl.wrong.has(c)}
            class:hinted={hint?.cell === c}
            class:hintrel={hintCells.has(c)}
            class:br={col < n - 1 && regionOf[c] !== regionOf[c + 1]}
            class:bb={r < n - 1 && regionOf[c] !== regionOf[c + n]}
            aria-label={cellLabel(c) + (v ? ' ' + variant.symbols[v - 1] : '')}
            aria-selected={run.selected === c}
            data-testid="sdk-cell"
            data-cell={c}
            data-value={v}
            onclick={() => tap(c)}
          >
            {#if v}<span class="sdk-v">{variant.symbols[v - 1]}</span>
            {:else if run.notes[c]}
              <span class="sdk-notes" style="--nc: {noteCols}" data-testid="sdk-notes">
                {#each variant.symbols as s, i (i)}<i>{run.notes[c] & (1 << (i + 1)) ? s : ''}</i>{/each}
              </span>
            {/if}
          </button>
        {/each}
      </div>
    </div>
    {#if phase === 'play'}
      {#if hint}
        <section class="sdk-hint" data-testid="sdk-hint" aria-live="polite">
          <b>{t('sudoku.hint')}</b>
          <p data-testid="sdk-hint-why">{why(hint)}</p>
          <div class="sdk-row">
            <button type="button" class="sdk-ghost" data-testid="sdk-hint-cancel" onclick={cancelHint}>{t('sudoku.cancel')}</button>
            <button type="button" class="sdk-primary" data-testid="sdk-hint-accept" onclick={takeHint}>{t('sudoku.accept')}</button>
          </div>
        </section>
      {:else}
        <p class="sdk-msg" data-testid="sdk-msg" aria-live="polite">{msg}</p>
        <div class="sdk-tools">
          {#if settings.undo}<button type="button" class="sdk-tool" data-testid="sdk-undo" disabled={!run.history.length} onclick={back}><span aria-hidden="true">↶</span>{t('sudoku.undo')}</button>{/if}
          <button type="button" class="sdk-tool" data-testid="sdk-erase" onclick={clearCell}><span aria-hidden="true">⌫</span>{t('sudoku.erase')}</button>
          {#if settings.pencil}<button type="button" class="sdk-tool" class:on={run.pencil} aria-pressed={run.pencil} data-testid="sdk-pencil" onclick={pencil}><span aria-hidden="true">✎</span>{t('sudoku.pencil')}</button>{/if}
          {#if settings.maxHints !== 0}<button type="button" class="sdk-tool" class:sdk-hint-bag={hintBtn.source === 'bag'} data-testid="sdk-hint-btn" data-hint-source={hintBtn.source} disabled={hintBtn.disabled || !!hint} onclick={askHint} aria-label={hintBtn.source === 'bag' ? t('itemBag.hintFromBag', { n: hintBtn.badge }) : hintBtn.source === 'empty' ? t('itemBag.hintEmpty') : undefined}><span aria-hidden="true">{hintBtn.source === 'bag' ? '💡🎒' : '💡'}</span><span data-testid="sdk-hint-count">{hintBtn.source === 'bag' ? t('itemBag.bagLeft', { n: hintBtn.badge }) : left === Infinity ? t('sudoku.hint') : t('sudoku.hintLeft', { n: left })}</span></button>{/if}
        </div>
        <div class="sdk-keys" data-testid="sdk-keys" style="--n: {n}">
          {#each variant.symbols as s, i (i)}
            {@const rest = n - (counts[i + 1] ?? 0)}
            <button type="button" class="sdk-key" class:done={rest <= 0} data-testid="sdk-key" data-value={i + 1} aria-label={t('sudoku.keyLeft', { d: s, n: rest })} onclick={() => key(i + 1)}>
              <b>{s}</b><small>{rest > 0 ? rest : ''}</small>
            </button>
          {/each}
        </div>
      {/if}
    {:else if phase === 'end' && result}
      <LabDialog testid="mg-lab-win">
        <section class="sdk-end" data-testid={result.won ? 'sdk-win' : 'sdk-lose'}>
          <p class="sdk-say">{result.won ? t('sudoku.win') : run.lostBy === 'time' ? t('sudoku.lose.time') : t('sudoku.lose.mistakes', { n: run.mistakes })}</p>
          <p class="sdk-stars" data-testid="sdk-stars" data-stars={result.stars} aria-label={t('sudoku.starsLabel', { n: result.stars })}>
            {#each [1, 2, 3] as k (k)}<span class:on={k <= result.stars}>★</span>{/each}
          </p>
          <p class="sdk-final" data-testid="sdk-final-score">{t('sudoku.score', { n: result.score })}</p>
          <p class="sdk-meta" data-testid="sdk-result">{t('sudoku.resultLine', { time: formatTime(run.elapsedMs), m: run.mistakes, h: run.hintsUsed })}</p>
          <div class="sdk-row">
            {#if result.won}<ShareAction payload={{ module: GAME_ID, gameLabel: t('sudoku.title'), stars: result.stars, isLab: true }} />{/if}
            <button type="button" class="sdk-ghost" data-testid="sdk-retry" onclick={() => afterWin(replay)}>{t('sudoku.retry')}</button>
            <button type="button" class="sdk-primary" data-testid="sdk-next" onclick={() => afterWin(nextBoard)}>{result.won ? t('sudoku.next') : t('sudoku.newBoard')}</button>
          </div>
          <button type="button" class="sdk-ghost" data-testid="sdk-close" onclick={() => afterWin(onExit)}>{t('sudoku.close')}</button>
        </section>
      </LabDialog>
    {/if}
  {/if}
</div>
{#if clearPage}
  <FirstClearPage gameLabel={t('sudoku.title')} onContinue={finishClear} />
{/if}

<style>
  .sdk {
    position: absolute; inset: 0; display: flex; flex-direction: column; gap: 6px; padding: 8px 8px 10px; box-sizing: border-box;
    background: var(--sdk-paper, var(--surface)); color: var(--sdk-ink, var(--text)); overflow: hidden;
  }
  /* right inset keeps the 64px GOD bubble off the how-to card (like the other labs) */
  .sdk-card { margin: auto 16px; padding: 14px; border-radius: 18px; background: var(--hud); color: var(--text); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }
  .sdk-howto { margin: 0; padding: 6px 10px 6px 26px; border-radius: 10px; border: 1px dashed var(--accent); font-size: var(--fs-sm, 13px); line-height: 1.45; }
  .sdk-howto li { margin: 4px 0; }
  .sdk-field { display: grid; gap: 4px; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .sdk-field select { min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit; padding: 0 8px; }
  .sdk-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .sdk-seg button { min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2, var(--surface)); color: var(--text); font: inherit; font-weight: 800; }
  .sdk-seg button.sel { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
  .sdk-rules { margin: 0; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .sdk-primary, .sdk-ghost { min-height: 44px; border-radius: 12px; font: inherit; font-weight: 800; border: 1px solid var(--border); padding: 0 14px; }
  .sdk-primary { background: var(--accent); color: var(--accent-ink); }
  .sdk-ghost { background: var(--hud); color: var(--text); }
  button:disabled { opacity: 0.45; }
  .sdk-building { margin: auto; color: var(--text-muted); }
  /* right inset (68px) keeps the GOD bubble parked on the right edge off the mistake counter and clock */
  .sdk-info { display: flex; align-items: center; gap: 10px; min-height: 28px; padding: 0 68px 0 4px; font-size: var(--fs-sm, 13px); font-variant-numeric: tabular-nums; }
  .sdk-info b { flex: 1; min-width: 0; font-size: var(--fs, 16px); white-space: nowrap; }
  .sdk-info2 { min-height: 22px; }
  .sdk-info .warn { color: var(--danger); font-weight: 800; }
  .sdk-clock { font-weight: 800; }
  .sdk-score { font-weight: 800; color: var(--coin, var(--accent)); white-space: nowrap; }
  .sdk-final { margin: 0; text-align: center; font-size: 20px; font-weight: 800; color: var(--coin, var(--accent)); }
  .sdk-board-wrap { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; container-type: size; }
  .sdk-board {
    width: min(100cqw, 100cqh); aspect-ratio: 1; display: grid; grid-template-columns: repeat(var(--n), 1fr); grid-template-rows: repeat(var(--n), 1fr);
    border: 2.5px solid var(--sdk-line-strong, var(--text)); border-radius: 6px; overflow: hidden; background: var(--sdk-cell, var(--surface)); box-sizing: border-box;
    touch-action: manipulation; user-select: none; -webkit-user-select: none;
  }
  .sdk-cell {
    position: relative; min-width: 0; min-height: 0; padding: 0; margin: 0; border: 0; border-radius: 0;
    border-right: 1px solid var(--sdk-line, var(--border)); border-bottom: 1px solid var(--sdk-line, var(--border));
    background: transparent; color: var(--sdk-entry, var(--accent)); font: inherit; font-weight: 700; display: flex; align-items: center; justify-content: center;
  }
  .sdk-cell.br { border-right: 2.5px solid var(--sdk-line-strong, var(--text)); }
  .sdk-cell.bb { border-bottom: 2.5px solid var(--sdk-line-strong, var(--text)); }
  .sdk-cell.unit { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  .sdk-cell.same { background: color-mix(in srgb, var(--accent) 26%, transparent); }
  .sdk-cell.hintrel { background: color-mix(in srgb, var(--success, var(--accent)) 18%, transparent); }
  .sdk-cell.sel { background: color-mix(in srgb, var(--accent) 40%, transparent); box-shadow: inset 0 0 0 2px var(--accent); }
  .sdk-cell.hinted { background: color-mix(in srgb, var(--success, var(--accent)) 38%, transparent); box-shadow: inset 0 0 0 3px var(--success, var(--accent)); animation: sdk-blink 0.9s ease-in-out infinite; }
  .sdk-cell.given { color: var(--sdk-ink, var(--text)); font-weight: 900; }
  .sdk-cell.conflict .sdk-v, .sdk-cell.wrong .sdk-v { color: var(--danger); }
  .sdk-cell.conflict { background: color-mix(in srgb, var(--danger) 16%, transparent); }
  .sdk-v { font-size: min(7cqw, 7cqh, 30px); line-height: 1; }
  .sdk-notes { position: absolute; inset: 2px; display: grid; grid-template-columns: repeat(var(--nc), 1fr); align-items: center; justify-items: center; color: var(--text-muted); }
  .sdk-notes i { font-style: normal; font-size: min(2.6cqw, 2.6cqh, 11px); line-height: 1; }
  @keyframes sdk-blink { 0%, 100% { box-shadow: inset 0 0 0 3px var(--success, var(--accent)); } 50% { box-shadow: inset 0 0 0 1px var(--success, var(--accent)); } }
  .sdk-msg { margin: 0; min-height: 1.3em; text-align: center; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .sdk-tools { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; }
  .sdk-tool { min-height: 48px; border-radius: 12px; border: 1px solid var(--border); background: var(--hud); color: var(--text); font: inherit; font-size: var(--fs-sm, 13px); font-weight: 800; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; }
  .sdk-tool span { font-size: 18px; line-height: 1; }
  /* item-bag: bag fallback (bulbs left in the bag) is outlined in the coin colour. */
  .sdk-hint-bag { border-color: var(--coin, var(--accent)); box-shadow: inset 0 0 0 1px var(--coin, var(--accent)); }
  .sdk-tool.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .sdk-keys { display: grid; grid-template-columns: repeat(var(--n), 1fr); gap: 4px; }
  .sdk-key { min-height: 58px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2, var(--hud)); color: var(--text); font: inherit; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 0; }
  .sdk-key b { font-size: 24px; line-height: 1.1; }
  .sdk-key small { font-size: 10px; min-height: 12px; color: var(--text-muted); }
  .sdk-key.done { opacity: 0.35; }
  .sdk-hint { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 14px; border: 2px solid var(--success, var(--accent)); background: var(--hud); }
  .sdk-hint p { margin: 0; line-height: 1.45; }
  .sdk-row { display: flex; gap: 8px; }
  .sdk-row > * { flex: 1; }
  /* right inset (72px = the 64px GOD bubble + its edge gap) keeps the bubble off the result card, like the other labs */
  .sdk-end { margin-right: 72px; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 16px; background: var(--hud); color: var(--text); border: 1px solid var(--border); }
  .sdk-say { margin: 0; font-weight: 800; text-align: center; }
  .sdk-stars { margin: 0; text-align: center; font-size: 28px; letter-spacing: 4px; color: var(--text-muted); }
  .sdk-stars .on { color: var(--coin, var(--accent)); }
  .sdk-meta { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  @media (prefers-reduced-motion: reduce) { .sdk-cell.hinted { animation: none; } }
</style>
