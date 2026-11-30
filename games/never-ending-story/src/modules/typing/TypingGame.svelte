<script lang="ts">
  import { getContext, onDestroy, onMount, tick as nextTick } from 'svelte';
  import { version } from '../../../package.json';
  import { bestKey, gameCopy, HOST_KEY, readBests, recordBestScore, submitFinishedRun, WinResultDialog, type MinigameHostApi, type WinResult } from '../minigame-core';
  import { readPlayerId } from '../../lib/playerId';
  import { currentRuleset } from '../../lib/rulesetCatalog';
  import { fromShareCode, openShare, reportFinish, sessionBoardScreen, showSessionBoard, takeShareReplay, SessionBoard } from '../share';
  import { rememberTypingShare, typingShareSetting } from './share';
  import { isAssistedInput } from '../../lib/scoreTags';
  import { cellMark, cellsOf, createState, eraseChar, summarize, typeChar, wordsOf, wpm as liveWpm, accuracy as liveAccuracy, errorCount, type TypingState } from './engine';
  import { exerciseCount, exerciseFor, SETS, setById, type SetId } from './content';
  import manifest from './module.json';
  import { TYPING_DIFFICULTIES, typingRuleset, type TypingDifficulty } from './ruleset';
  import { readPrefs, writePrefs } from './prefs';
  import type { TypingPrefs } from './store';
  // Safari's autocorrect attribute is not in the textarea typings.
  const SAFARI_NO_AUTOCORRECT: Record<string, string> = { autocorrect: 'off' };

  let { onExit }: { onExit: () => void } = $props();
  const c = gameCopy('typing');
  const rs = typingRuleset(manifest.version)!;

  type Screen = 'menu' | 'play';
  type Run = { game: string; label: string; instruction: string; text: string };

  // A fresh session after เล่นต่อ (minigame-core host remount) goes straight into the chosen set.
  const host = getContext<MinigameHostApi | undefined>(HOST_KEY);
  let prefs = $state<TypingPrefs>(readPrefs());
  let screen = $state<Screen>('menu');
  let lastSessionId = $state<string | null>(null);
  let phase = $state<'play' | 'done'>('play');
  let st = $state<TypingState>(createState(''));
  let run = $state<Run | null>(null);
  let winResult = $state<WinResult | null>(null);
  let now = $state(performance.now());
  let focused = $state(false);
  let bests = $state(readBests());
  let inputEl = $state<HTMLTextAreaElement | undefined>(undefined);
  let textEl = $state<HTMLDivElement | undefined>(undefined);
  let vv = $state<{ h: number; top: number } | null>(null);
  let timer = 0;

  const rules = $derived(rs.difficulties[prefs.difficulty]);
  const cells = $derived(cellsOf(st.target));
  const words = $derived(wordsOf(cells));
  const started = $derived(st.startMs !== null);
  const wpmNow = $derived(started ? Math.round(liveWpm(st, now, rs.wordChars)) : 0);
  const accNow = $derived(Math.round(liveAccuracy(st) * 100));
  const secondsNow = $derived(started ? Math.floor(((st.endMs ?? now) - (st.startMs ?? now)) / 1000) : 0);
  const errorsLeft = $derived(errorCount(st));
  const pct = $derived(st.target.length ? Math.round((st.typed.length / st.target.length) * 100) : 0);
  const hint = $derived(
    !focused && phase === 'play'
      ? c('hint.tap')
      : !started
        ? rules.backspace
          ? c('hint.start')
          : c('hint.noback')
        : '\u00a0',
  );



  function savePrefs(next: TypingPrefs): void {
    prefs = next;
    writePrefs(next);
  }
  const pickDifficulty = (d: TypingDifficulty): void => savePrefs({ ...prefs, difficulty: d });
  const pickSet = (id: SetId): void => savePrefs({ ...prefs, set: id });

  function levelHelp(d: TypingDifficulty): string {
    const r = rs.difficulties[d];
    return c(r.backspace ? 'levelHelp.back' : 'levelHelp.noback', {
      acc: Math.round(r.minAccuracy * 100),
      w1: r.wpm[0],
      w2: r.wpm[1],
      gold: Math.round(r.goldAccuracy * 100),
    });
  }

  function starsOf(game: string): number {
    return bests[bestKey(game, prefs.difficulty)]?.stars ?? 0;
  }
  const refreshBests = (): void => {
    bests = readBests();
  };

  // ---- running a text ----
  async function beginRun(next: Run): Promise<void> {
    window.clearInterval(timer);
    winResult = null;
    run = next;
    st = createState(next.text);
    phase = 'play';
    screen = 'play';
    now = performance.now();
    timer = window.setInterval(() => (now = performance.now()), 100);
    await nextTick();
    if (inputEl) {
      inputEl.value = '';
      inputEl.focus();
    }
    if (textEl) textEl.scrollTop = 0;
  }

  function startSet(): void {
    const set = setById(prefs.set);
    const plays = prefs.plays[set.id] ?? 0;
    rememberTypingShare({ set: set.id, level: prefs.difficulty, exercise: plays });
    void beginRun({ game: `typing-${set.id}`, label: `${c('title')} · ${c(`set.${set.id}`)}`, instruction: c(`set.${set.id}.desc`), text: exerciseFor(set, plays, c) });
  }


  function restart(): void {
    if (run) void beginRun(run);
  }

  function leave(): void {
    window.clearInterval(timer);
    winResult = null;
    refreshBests();
    if (screen === 'play') {
      screen = 'menu';
    } else {
      onExit();
    }
  }

  async function finish(): Promise<void> {
    if (!run || phase === 'done') return;
    phase = 'done';
    window.clearInterval(timer);
    inputEl?.blur();
    const sum = summarize(st, st.endMs ?? performance.now(), rs, rules);
    const key = bestKey(run.game, prefs.difficulty);
    const rec = recordBestScore(key, sum.score, sum.stars, sum.timeMs);
    lastSessionId = null;
    if (sum.stars >= 1) {
      lastSessionId = crypto.randomUUID();
      const me = readPlayerId();
      const setting = typingShareSetting();
      await submitFinishedRun({
        sessionId: lastSessionId, playerId: me.playerId, nickname: me.nickname ?? '', game: 'typing', difficulty: prefs.difficulty,
        seed: setting?.seed ?? 1, score: sum.score, timeMs: Math.max(1000, sum.timeMs), version: `${version};${currentRuleset('typing')}`, ruleset: currentRuleset('typing'), timestampMs: Date.now(),
        challengerSessionId: '', challengerNickname: '', challengerScore: 0, challengerTimeMs: 0,
      });
      const code = fromShareCode();
      if (code) { await reportFinish(code, lastSessionId); showSessionBoard(code, lastSessionId); }
    }
    const id = prefs.set;
    savePrefs({ ...prefs, plays: { ...prefs.plays, [id]: (prefs.plays[id] ?? 0) + 1 } });
    refreshBests();
    if (fromShareCode() && lastSessionId) return;
    winResult = {
      game: run.game,
      gameLabel: run.label,
      difficulty: c(`diff.${prefs.difficulty}`),
      stars: sum.stars,
      timeMs: sum.timeMs,
      bestMs: rec.current.timeMs,
      previousBestMs: rec.previous?.timeMs ?? null,
      isNewRecord: rec.isNewRecord,
      metric: 'score',
      score: sum.score,
      bestScore: rec.current.score ?? sum.score,
      previousBestScore: rec.previous?.score ?? null,
      subtitle: sum.stars === 0 ? c('result.retry', { min: Math.round(rules.minAccuracy * 100) }) : undefined,
      detail: c('result.detail', { wpm: Math.round(sum.wpm), acc: Math.round(sum.accuracy * 100), err: sum.errors, combo: sum.maxCombo }),
    };
  }

  /**
   * Every keystroke arrives as a change of the hidden input's value, so physical and soft keyboards behave the same.
   * The value is diffed against what is already typed: removed tail = backspaces, new tail = typed characters.
   */
  function onInput(e: Event): void {
    if (!inputEl || phase !== 'play' || screen !== 'play') return;
    const typed = st.typed;
    const next = Array.from(inputEl.value.replace(/[\r\n]/g, ''));
    let p = 0;
    while (p < typed.length && p < next.length && typed[p] === next[p]) p++;
    // Keyboard suggestions, autocorrect, paste or a multi-character burst are tagged on the score, never blocked.
    if (isAssistedInput((e as InputEvent).inputType, next.length - p)) st.assisted += 1;
    for (let i = typed.length - p; i > 0; i--) eraseChar(st, rules);
    const t0 = performance.now();
    for (const ch of next.slice(p)) typeChar(st, ch, t0, { rules, scoring: rs.scoring });
    now = performance.now();
    const line = st.typed.join('');
    if (inputEl.value !== line) inputEl.value = line;
    inputEl.setSelectionRange(line.length, line.length);
    if (st.endMs !== null) finish();
  }

  function onInputKey(e: KeyboardEvent): void {
    if (e.key === 'Tab') {
      e.preventDefault();
      restart();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      leave();
    } else if (['Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
      e.preventDefault();
    }
  }

  /** A key pressed while focus is elsewhere moves focus to the input so the character still lands there. */
  function onWindowKey(e: KeyboardEvent): void {
    if (screen !== 'play' || phase !== 'play' || !inputEl || document.activeElement === inputEl) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') return leave();
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'BUTTON' || target.tagName === 'INPUT') && e.key.length !== 1) return;
    inputEl.focus();
  }

  function onViewport(): void {
    const v = window.visualViewport;
    vv = v && Math.abs(v.height - window.innerHeight) > 1 ? { h: v.height, top: v.offsetTop } : null;
  }

  $effect(() => {
    void st.typed.length;
    const box = textEl;
    if (!box) return;
    const cur = box.querySelector<HTMLElement>('.ch.cursor');
    if (!cur) return;
    const top = cur.offsetTop;
    const bottom = top + cur.offsetHeight;
    if (top < box.scrollTop || bottom > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, top - box.clientHeight / 3);
  });

  async function shareResult(): Promise<void> {
    const setting = typingShareSetting();
    if (!lastSessionId || !setting || !winResult) return;
    await openShare({ sessionId: lastSessionId, setting, stats: { score: winResult.score ?? 0, timeMs: winResult.timeMs }, gameLabel: winResult.gameLabel });
  }

  onMount(() => {
    window.addEventListener('keydown', onWindowKey);
    window.visualViewport?.addEventListener('resize', onViewport);
    window.visualViewport?.addEventListener('scroll', onViewport);
    onViewport();
    const replay = takeShareReplay('typing');
    if (replay) {
      const set = SETS.find((s) => s.id === replay.variant);
      const level = (TYPING_DIFFICULTIES as readonly string[]).includes(replay.level) ? replay.level as TypingDifficulty : prefs.difficulty;
      if (set) savePrefs({ ...prefs, set: set.id, difficulty: level });
      startSet();
    } else if (host?.relaunch) startSet();
  });
  onDestroy(() => {
    window.clearInterval(timer);
    window.removeEventListener('keydown', onWindowKey);
    window.visualViewport?.removeEventListener('resize', onViewport);
    window.visualViewport?.removeEventListener('scroll', onViewport);
  });

</script>

<div
  class="tp"
  style={vv ? `height:${vv.h}px;top:${vv.top}px;bottom:auto` : undefined}
  data-testid="typing"
  data-screen={screen}
  data-phase={phase}
  data-difficulty={prefs.difficulty}
  data-set={prefs.set}
  data-version={manifest.version}
>
  <header class="top">
    <button type="button" class="ib" data-testid="typing-exit" aria-label={screen === 'menu' ? c('exit') : c('back')} onclick={leave}>←</button>
    <div class="ttl">
      <h1>⌨️ {c('title')}</h1>
      <span class="ver">v{version} · typing@{manifest.version}</span>
    </div>
    {#if screen === 'play'}
      <div class="stat" aria-live="off">
        <span>{c('wpm')} <b data-testid="typing-wpm">{wpmNow}</b></span>
        <span>{c('acc')} <b data-testid="typing-acc">{accNow}%</b></span>
        <span>{c('combo')} <b data-testid="typing-combo">x{st.combo}</b></span>
        <span>{c('score')} <b data-testid="typing-score">{Math.round(st.score)}</b></span>
        <span class="opt">{c('time')} <b data-testid="typing-time">{secondsNow}s</b></span>
      </div>
      <div class="tools">
        <button type="button" class="ib txt" data-testid="typing-restart" aria-label={c('restart')} onclick={restart}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" fill="currentColor" /></svg></button>
      </div>
    {/if}
  </header>

  {#if screen === 'menu'}
    <main class="menu">
      <section class="col" aria-label={c('menu.sets')}>
        <h2>{c('menu.sets')}</h2>
        <div class="sets" role="radiogroup" aria-label={c('menu.sets')}>
          {#each SETS as s (s.id)}
            {@const stars = starsOf(`typing-${s.id}`)}
            <button type="button" role="radio" aria-checked={prefs.set === s.id} class="set" class:on={prefs.set === s.id} data-testid="typing-set-{s.id}" data-set={s.id} onclick={() => pickSet(s.id)}>
              <span class="nm">{s.icon} {c(`set.${s.id}`)}</span>
              <small>{c(`set.${s.id}.desc`)}</small>
              <i aria-label="stars">{'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</i>
            </button>
          {/each}
        </div>
      </section>
      <section class="col side">
        <h2>{c('menu.level')}</h2>
        <div class="diffs" role="radiogroup" aria-label={c('menu.level')}>
          {#each TYPING_DIFFICULTIES as d (d)}
            <button type="button" role="radio" aria-checked={prefs.difficulty === d} class="diff" class:on={prefs.difficulty === d} data-testid="typing-diff-{d}" data-diff={d} onclick={() => pickDifficulty(d)}>{c(`diff.${d}`)}</button>
          {/each}
        </div>
        <p class="how" data-testid="typing-levelhelp">{levelHelp(prefs.difficulty)}</p>
        <button type="button" class="primary" data-testid="typing-start" onclick={startSet}>{c('menu.play')}</button>
        <p class="how">{c('howto.keys')}</p>
        <p class="how">{c('howto.touch')}</p>
      </section>
    </main>
  {:else}
    <p class="instr" data-testid="typing-instruction">{run?.instruction ?? ''}</p>
    <div
      class="txt"
      bind:this={textEl}
      data-testid="typing-text"
      data-pos={st.typed.length}
      data-len={st.target.length}
      data-errors={errorsLeft}
      data-started={started ? '1' : '0'}
      role="textbox"
      aria-readonly="true"
      aria-label={c('textAria')}
      tabindex="-1"
      onclick={() => inputEl?.focus()}
      onkeydown={() => undefined}
    >
      <div class="line">{#each words as w, wi (wi)}<span class="w">{#each w as cell (cell.from)}<span class="ch {cellMark(st, cell)}" data-mark={cellMark(st, cell)}>{cell.text === ' ' ? '\u00a0' : cell.text}</span>{/each}</span>{/each}</div>
    </div>
  {/if}
  {#if screen === 'play'}
    <textarea
      bind:this={inputEl}
      class="hid"
      data-testid="typing-input"
      rows="1"
      wrap="off"
      autocomplete="off"
      data-form-type="other"
      data-lpignore="true"
      data-1p-ignore
      aria-autocomplete="none"
      autocapitalize="off"
      {...SAFARI_NO_AUTOCORRECT}
      spellcheck="false"
      inputmode="text"
      enterkeyhint="done"
      aria-label={c('inputAria')}
      oninput={onInput}
      onkeydown={onInputKey}
      onfocus={() => (focused = true)}
      onblur={() => (focused = false)}
      onpaste={(e) => e.preventDefault()}
      ondrop={(e) => e.preventDefault()}
    ></textarea>
    <footer class="foot">
      <div class="bar" role="progressbar" aria-label={c('progressAria')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct}><i style="width:{pct}%"></i></div>
      <p class="hint" data-testid="typing-hint" role="status">{hint}</p>
    </footer>
  {/if}
</div>

{#if winResult}
  {#if $sessionBoardScreen}
    <SessionBoard code={$sessionBoardScreen.code} sessionId={$sessionBoardScreen.sessionId} gameLabel={run?.label} onReplay={restart} onClose={leave} />
  {/if}
  <WinResultDialog result={winResult} onReplay={restart} onClose={leave} onShare={lastSessionId ? shareResult : undefined} />
{/if}

<style>
  .tp {
    position: fixed;
    inset: 0;
    z-index: 9;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: calc(6px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom)) calc(10px + env(safe-area-inset-left));
    box-sizing: border-box;
    background: radial-gradient(120% 120% at 50% 0%, var(--surface) 0%, var(--surface) 70%);
    color: var(--text);
    overflow: hidden;
    touch-action: manipulation;
  }
  .top {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    grid-template-areas: "back title stat tools";
    align-items: center;
    gap: 8px;
    flex: none;
    min-height: 42px;
  }
  .top > .ib:first-child { grid-area: back; flex: none; }
  .ttl { grid-area: title; min-width: 0; display: flex; flex-direction: column; }
  .ttl h1 { margin: 0; font-size: 16px; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ver { font-size: 10px; opacity: 0.65; white-space: nowrap; }
  .stat { grid-area: stat; display: flex; gap: 12px; margin-left: 6px; font-weight: 800; font-size: 13px; flex-wrap: wrap; }
  .stat b { font-variant-numeric: tabular-nums; color: var(--accent); }
  .tools { grid-area: tools; margin-left: auto; display: flex; align-items: center; gap: 6px; }
  .ib { min-width: 40px; height: 40px; border-radius: 12px; border: 2px solid var(--border); background: var(--chip); color: var(--text); font-size: 16px; font-weight: 800; padding: 0 6px; }
  .menu { flex: 1; min-height: 0; display: grid; grid-template-columns: 1.25fr 1fr; gap: 14px; overflow: auto; align-items: start; touch-action: pan-y; }
  .col { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .col h2 { margin: 0; font-size: 13px; opacity: 0.85; font-weight: 700; }
  .sets { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .set { display: flex; flex-direction: column; gap: 2px; align-items: flex-start; min-height: 74px; padding: 8px 10px; border-radius: 12px; border: 2px solid var(--border); background: var(--chip); color: var(--text); font-weight: 700; font-size: 14px; text-align: left; }
  .set small { font-weight: 500; font-size: 11px; opacity: 0.75; }
  .set i { font-style: normal; color: var(--accent); letter-spacing: 2px; }
  .set.on { border-color: var(--border); background: var(--surface-2); }
  .diffs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .diffs.small { min-width: 210px; }
  .diff { height: 40px; border-radius: 10px; border: 2px solid var(--border); background: var(--chip); color: var(--text); font-weight: 800; }
  .diff.on { border-color: var(--border); background: var(--accent); color: var(--surface); }
  .primary { height: 48px; border: 0; border-radius: 12px; background: var(--accent); color: var(--surface); font-weight: 800; font-size: 17px; }
  .how { margin: 0; font-size: 12px; line-height: 1.4; opacity: 0.8; }
  .instr { margin: 0; flex: none; font-size: 13px; opacity: 0.85; min-height: 18px; overflow-wrap: anywhere; }

  .txt {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: var(--surface);
    padding: 12px 16px;
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'Noto Sans Thai', 'Sarabun', monospace;
    font-size: clamp(20px, 4.2vw, 46px);
    line-height: 1.7;
    display: grid;
    align-content: safe center;
    cursor: text;
    user-select: none;
    -webkit-user-select: none;
  }
  .w { display: inline-block; white-space: nowrap; }
  .ch { border-radius: 3px; }
  .ch.todo { color: var(--typing-todo); }
  .ch.ok { color: var(--success); }
  .ch.bad { color: var(--text); background: var(--typing-bad); }
  .ch.cursor { color: var(--surface); background: var(--accent); animation: blink 1s steps(2, jump-none) infinite; }
  @keyframes blink { 50% { background: var(--typing-caret-flash); } }
  .hid { position: absolute; left: 0; top: 0; width: 1px; height: 1px; opacity: 0; border: 0; padding: 0; font-size: 16px; pointer-events: none; resize: none; overflow: hidden; white-space: pre; }
  .foot { flex: none; display: flex; flex-direction: column; gap: 4px; }
  .bar { height: 6px; border-radius: 3px; background: color-mix(in srgb, var(--text) 12%, transparent); overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--accent); transition: width 80ms linear; }
  .hint { margin: 0; text-align: center; font-size: 12px; opacity: 0.85; min-height: 16px; }
  @media (prefers-reduced-motion: reduce) {
    .ch.cursor { animation: none; }
    .bar i { transition: none; }
  }
  /* Short screens (landscape phones): tighter header and lists. */
  @media (max-height: 480px) {
    .tp { gap: 4px; }
    .top { min-height: 38px; }
    .ib { height: 36px; min-width: 36px; }
    .primary { height: 42px; }
    .set { min-height: 58px; padding: 6px 8px; }
    .txt { padding: 8px 12px; font-size: clamp(18px, 6vh, 30px); }
    .stat .opt { display: none; }
  }
</style>
