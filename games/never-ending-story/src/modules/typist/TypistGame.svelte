<script lang="ts">
  import { getContext, onDestroy, onMount, tick as nextTick } from 'svelte';
  import { version } from '../../../package.json';
  import { bestKey, gameCopy, HOST_KEY, STATUS_BAR_KEY, publishResult, readBests, recordBestScore, submitFinishedRun, WinResultDialog, type MinigameHostApi, type StatusBarApi, type WinResult } from '../minigame-core';
  import { readPlayerId } from '../../lib/playerId';
  import { currentRuleset } from '../../lib/rulesetCatalog';
  import { t } from '../../lib/i18n';
  import { closestReplay, fromShareCode, openShare, peekShareReplay, reportFinish, sessionBoardScreen, setClosestReplay, showSessionBoard, takeShareReplay, SessionBoard } from '../share';
  import { rememberTypistShare, typistShareSetting } from './share';
  import { TYPIST_DIFFICULTIES, typistRuleset, type TypistDifficulty } from './ruleset';
  import { isAssistedInput } from '../../lib/scoreTags';
  import {
    cellMark,
    cellsOf,
    createState,
    eraseChar,
    summarize,
    typeChar,
    wordsOf,
    wpm as liveWpm,
    accuracy as liveAccuracy,
    errorCount,
    type TypingState,
  } from '../typing';
  import manifest from './module.json';
  import { readPrefs, writePrefs } from './prefs';
  import type { TypistPrefs } from './store';
  import { SourceError, quotesSource, sampleSource, type Drill, type Lesson } from './sources';
  import { cardForDrill, type QuoteCard } from './quote';
  import { findPortrait } from './portrait';
  import { pickStockPhoto, type StockPhoto } from './stock';
  import { pickRandomDrill } from './shuffle';

  function quoteLessons(list: Lesson[]): Lesson[] {
    return list.map((l) => ({ ...l, drills: l.drills.filter((d) => cardForDrill(d)) })).filter((l) => l.drills.length);
  }
  import Portrait from './Portrait.svelte';
  // Safari's autocorrect attribute is not in the textarea typings.
  const SAFARI_NO_AUTOCORRECT: Record<string, string> = { autocorrect: 'off' };

  let { onExit }: { onExit: () => void } = $props();
  const host = getContext<MinigameHostApi | undefined>(HOST_KEY);
  const statusBar = getContext<StatusBarApi | undefined>(STATUS_BAR_KEY);
  $effect(() => { statusBar?.setTitle(run?.category ?? null); });
  $effect(() => { statusBar?.setBack(leave); });

  const c = gameCopy('typist');
  const rs = typistRuleset(manifest.version)!;

  type Run = { game: string; label: string; category: string; instruction: string; text: string; card: QuoteCard; drillId: string; lessonId: string; stockRoll: number };

  let prefs = $state<TypistPrefs>(readPrefs());
  let screen = $state<'load' | 'play'>('load');
  let phase = $state<'play' | 'done'>('play');
  let st = $state<TypingState>(createState(''));
  let run = $state<Run | null>(null);
  let winResult = $state<WinResult | null>(null);
  let now = $state(performance.now());
  let focused = $state(false);
  let inputEl = $state<HTMLTextAreaElement | undefined>(undefined);
  let textEl = $state<HTMLDivElement | undefined>(undefined);
  let vv = $state<{ h: number; top: number } | null>(null);
  let timer = 0;
  let loadState = $state<'loading' | 'ready' | 'error'>('loading');
  let loadReason = $state('network');
  let lessons = $state<Lesson[]>([]);
  let loadCtl: AbortController | null = null;
  let usingSample = $state(false);
  let sourceId = $state('quotes');
  let lastSessionId = $state<string | null>(null);

  const rules = $derived(rs.difficulties[prefs.difficulty]);
  const cells = $derived(cellsOf(st.target));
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
  const quoteWords = $derived.by(() => {
    const card = run?.card;
    if (!card) return [];
    return wordsOf(cells.filter((cell) => cell.from < card.authorFrom));
  });
  const authorWords = $derived.by(() => {
    const card = run?.card;
    if (!card) return [];
    return wordsOf(cells.filter((cell) => cell.from >= card.authorFrom));
  });
  const backdrop = $derived.by(() => {
    const author = run?.card?.author ?? '';
    const person = author ? findPortrait(author) : null;
    if (person) return { kind: 'photo' as const, entry: person };
    const stock: StockPhoto | null = run ? pickStockPhoto(run.category, run.stockRoll) : null;
    if (stock) return { kind: 'stock' as const, entry: stock };
    return { kind: 'silhouette' as const };
  });
  const photoCredit = $derived.by(() => {
    if (backdrop.kind === 'photo') return c('photoCredit', { artist: backdrop.entry.artist, license: backdrop.entry.license });
    if (backdrop.kind === 'stock') return c('photoCredit', { artist: backdrop.entry.photographer, license: backdrop.entry.license });
    return '';
  });

  function isAuthorLead(cell: { from: number; text: string }): boolean {
    const from = run?.card?.authorFrom;
    if (from == null) return false;
    return (cell.from === from && cell.text === '-') || (cell.from === from + 1 && cell.text === ' ');
  }

  function savePrefs(next: TypistPrefs): void {
    prefs = next;
    writePrefs(next);
  }

  function cycleDifficulty(): void {
    const i = TYPIST_DIFFICULTIES.indexOf(prefs.difficulty);
    const next = TYPIST_DIFFICULTIES[(i + 1) % TYPIST_DIFFICULTIES.length]!;
    savePrefs({ ...prefs, difficulty: next });
    if (run && screen === 'play') startDrillByIds(run.lessonId, run.drillId);
  }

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

  function startDrill(lesson: Lesson, drill: Drill): void {
    const kind = c(`kind.${drill.kind}`);
    const card = cardForDrill(drill);
    if (!card) return;
    rememberTypistShare({ variant: sourceId, level: prefs.difficulty, lessonId: lesson.id, drillId: drill.id });
    void beginRun({
      game: `typist-${sourceId}-${drill.id}`,
      label: `${c('title')} · ${lesson.title}`,
      category: lesson.title,
      instruction: drill.instruction || kind,
      text: card.text,
      card,
      drillId: drill.id,
      lessonId: lesson.id,
      stockRoll: (Math.random() * 0x100000000) >>> 0,
    });
  }

  function startDrillByIds(lessonId: string, drillId: string): void {
    const lesson = lessons.find((l) => l.id === lessonId);
    const drill = lesson?.drills.find((d) => d.id === drillId);
    if (lesson && drill) startDrill(lesson, drill);
  }

  function shuffleQuote(): void {
    const picked = pickRandomDrill(lessons, { avoid: run?.drillId });
    if (!picked) return;
    startDrill(picked.lesson, picked.drill);
  }

  function restart(): void {
    if (run) startDrillByIds(run.lessonId, run.drillId);
  }

  function leave(): void {
    window.clearInterval(timer);
    winResult = null;
    onExit();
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
      const setting = typistShareSetting();
      await submitFinishedRun({
        sessionId: lastSessionId,
        playerId: me.playerId,
        nickname: me.nickname ?? '',
        game: 'typist',
        difficulty: prefs.difficulty,
        seed: setting?.seed ?? 1,
        score: sum.score,
        timeMs: Math.max(1000, sum.timeMs),
        version: `${version};${currentRuleset('typist')}`,
        ruleset: currentRuleset('typist'),
        timestampMs: Date.now(),
        challengerSessionId: '',
        challengerNickname: '',
        challengerScore: 0,
        challengerTimeMs: 0,
      });
      const code = fromShareCode();
      if (code) {
        await reportFinish(code, lastSessionId);
        showSessionBoard(code, lastSessionId);
      }
    } else publishResult({ game: 'typist', won: false, puzzle: run.game, stars: sum.stars, ms: sum.timeMs });
    if (!fromShareCode() || !lastSessionId) {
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
  }

  async function shareResult(): Promise<void> {
    const setting = typistShareSetting();
    if (!lastSessionId || !setting || !winResult) return;
    await openShare({
      sessionId: lastSessionId,
      setting,
      stats: { score: winResult.score ?? 0, timeMs: winResult.timeMs, wpm: undefined },
      gameLabel: winResult.gameLabel,
    });
  }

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

  async function loadAndStart(useSample = false): Promise<void> {
    loadCtl?.abort();
    const mine = new AbortController();
    loadCtl = mine;
    loadState = 'loading';
    screen = 'load';
    lessons = [];
    const queued = peekShareReplay('typist');
    const sample = queued?.variant === 'sample' ? true : useSample;
    usingSample = sample;
    sourceId = sample ? 'sample' : 'quotes';
    try {
      const got = await (sample ? sampleSource : quotesSource).load(mine.signal);
      if (mine.signal.aborted) return;
      lessons = quoteLessons(got);
      loadState = 'ready';
      const replay = takeShareReplay('typist');
      if (replay?.level && (TYPIST_DIFFICULTIES as readonly string[]).includes(replay.level)) {
        savePrefs({ ...prefs, difficulty: replay.level as TypistDifficulty });
      }
      if (replay?.contentId) {
        const [lessonId, drillId] = replay.contentId.split('/');
        const lesson = lessons.find((l) => l.id === lessonId);
        const drill = lesson?.drills.find((d) => d.id === drillId);
        if (lesson && drill) {
          startDrill(lesson, drill);
          return;
        }
        setClosestReplay(true);
      }
      // A fresh session after สุ่มบทใหม่ avoids the quote the last session just played.
      const picked = pickRandomDrill(lessons, { avoid: host?.handoff.avoidDrill });
      if (!picked) throw new SourceError('empty', 'no drills found');
      startDrill(picked.lesson, picked.drill);
    } catch (e) {
      if (mine.signal.aborted) return;
      loadReason = e instanceof SourceError ? e.reason : 'network';
      loadState = 'error';
      screen = 'load';
    }
  }

  function onShowSessionBoard(event: Event): void {
    const detail = (event as CustomEvent<{ code?: string; sessionId?: string }>).detail;
    if (detail?.code && detail?.sessionId) showSessionBoard(detail.code, detail.sessionId);
  }

  onMount(() => {
    window.addEventListener('keydown', onWindowKey);
    window.addEventListener('nes-show-session-board', onShowSessionBoard);
    window.visualViewport?.addEventListener('resize', onViewport);
    window.visualViewport?.addEventListener('scroll', onViewport);
    onViewport();
    void loadAndStart(false);
  });
  onDestroy(() => {
    window.clearInterval(timer);
    loadCtl?.abort();
    window.removeEventListener('keydown', onWindowKey);
    window.removeEventListener('nes-show-session-board', onShowSessionBoard);
    window.visualViewport?.removeEventListener('resize', onViewport);
    window.visualViewport?.removeEventListener('scroll', onViewport);
  });
</script>

<div
  class="tp"
  style={vv ? `height:${vv.h}px;top:${vv.top}px;bottom:auto` : undefined}
  data-testid="typist"
  data-screen={screen}
  data-phase={phase}
  data-difficulty={prefs.difficulty}
  data-author={run?.card?.author ?? ''}
  data-lesson={run?.lessonId ?? ''}
  data-drill={run?.drillId ?? ''}
  data-card={run ? 'quote' : ''}
  data-kind={backdrop.kind}
  data-stock={backdrop.kind === 'stock' ? backdrop.entry.id : ''}
  data-version={manifest.version}
>
  <header class="top">
    <h1 class="sr-only" data-testid="typist-category">{run?.category ?? c('title')}</h1>
    {#if screen === 'play'}
      <div class="stat" aria-live="off">
        <span>{c('wpm')} <b data-testid="typist-wpm">{wpmNow}</b></span>
        <span>{c('acc')} <b data-testid="typist-acc">{accNow}%</b></span>
        <span>{c('combo')} <b data-testid="typist-combo">x{st.combo}</b></span>
        <span>{c('score')} <b data-testid="typist-score">{Math.round(st.score)}</b></span>
        <span class="opt">{c('time')} <b data-testid="typist-time">{secondsNow}s</b></span>
      </div>
      <div class="tools">
        <button type="button" class="ib txt diff-btn" data-testid="typist-diff" aria-label={c('level')} title={c('level')} onclick={cycleDifficulty}>{c(`diff.${prefs.difficulty}`)}</button>
        <button type="button" class="ib txt" data-testid="typist-shuffle" aria-label={c('shuffle')} title={c('shuffle')} onclick={shuffleQuote}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zm3.91-5.17 2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/></svg></button>
        <button type="button" class="ib txt" data-testid="typist-restart" aria-label={c('restart')} onclick={restart}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" fill="currentColor" /></svg></button>
      </div>
    {/if}
  </header>

  {#if screen === 'load'}
    {#if loadState === 'error'}
      <div class="state err" data-testid="typist-error" role="alert">
        <p>{c('error', { reason: c(`reason.${loadReason}`) })}</p>
        <p>{c('errorHint')}</p>
        <div class="btns">
          <button type="button" class="primary sm" data-testid="typist-retry" onclick={() => loadAndStart(usingSample)}>{c('retry')}</button>
          {#if !usingSample}
            <button type="button" class="ghost sm" data-testid="typist-use-sample" onclick={() => loadAndStart(true)}>{c('useSample')}</button>
          {/if}
        </div>
      </div>
    {:else}
      <p class="state" data-testid="typist-loading" role="status">{c('loading')}</p>
    {/if}
  {:else if run}
    <div class="quote-card" data-testid="typist-quote-card" role="presentation" onclick={() => inputEl?.focus()} onkeydown={() => undefined}>
      <div
        class="quote-col"
        bind:this={textEl}
        data-testid="typist-text"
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
        <p class="q" data-testid="typist-quote">{#each quoteWords as w, wi (wi)}<span class="w">{#each w as cell (cell.from)}<span class="ch {cellMark(st, cell)}" data-mark={cellMark(st, cell)}>{cell.text === ' ' ? '\u00a0' : cell.text}</span>{/each}</span>{/each}</p>
        <p class="a" data-testid="typist-author">{#each authorWords as w, wi ('a'+wi)}<span class="w">{#each w as cell (cell.from)}<span class="ch {cellMark(st, cell)}{isAuthorLead(cell) ? ' lead' : ''}" data-mark={cellMark(st, cell)}>{cell.text === ' ' ? '\u00a0' : cell.text}</span>{/each}</span>{/each}</p>
      </div>
      <aside class="portrait-col" data-testid="typist-portrait-col">
        <Portrait author={run.card.author} backdrop={backdrop} />
        {#if photoCredit}<p class="photo-credit" data-testid="typist-photo-credit">{photoCredit}</p>{/if}
      </aside>
    </div>
    <textarea
      bind:this={inputEl}
      class="hid"
      data-testid="typist-input"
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
      <p class="hint" data-testid="typist-hint" role="status">{hint}</p>
    </footer>
  {/if}
</div>

{#if $closestReplay}
  <p class="share-banner" data-testid="share-closest">{t('share.banner.closest')}</p>
{/if}
{#if $sessionBoardScreen}
  <SessionBoard code={$sessionBoardScreen.code} sessionId={$sessionBoardScreen.sessionId} gameLabel={run?.label} onReplay={() => (host ? host.replay(null, { avoidDrill: run?.drillId ?? '' }) : restart())} onClose={leave} />
{/if}
{#if winResult}
  <WinResultDialog result={winResult} onReplay={restart} onClose={leave} extraFirst onShare={lastSessionId ? shareResult : undefined}>
    <button type="button" class="win-extra-primary" data-win-default data-testid="typist-shuffle-again" onclick={() => (host ? host.replay(null, { avoidDrill: run?.drillId ?? '' }) : shuffleQuote())}>{c('shuffle')}</button>
  </WinResultDialog>
{/if}

<style>
  .tp {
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
  .ttl h1 { margin: 0; font-size: 16px; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ver { font-size: 10px; opacity: 0.65; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .stat { grid-area: stat; display: flex; gap: 12px; margin-left: 6px; font-weight: 800; font-size: 13px; flex-wrap: wrap; }
  .stat b { font-variant-numeric: tabular-nums; color: var(--accent); }
  .tools { grid-area: tools; margin-left: auto; display: flex; align-items: center; gap: 6px; }
  .ib { min-width: 40px; height: 40px; border-radius: 12px; border: 2px solid var(--border); background: var(--chip); color: var(--text); font-size: 13px; font-weight: 800; padding: 0 6px; }
  .ib.diff-btn { min-width: auto; padding: 0 8px; font-size: 12px; }
  .primary { height: 48px; border: 0; border-radius: 12px; background: var(--accent); color: var(--surface); font-weight: 800; font-size: 17px; }
  .ghost { min-height: 46px; border-radius: 12px; border: 2px solid var(--border); background: transparent; color: var(--text); font-weight: 700; font-size: 15px; display: flex; flex-direction: column; justify-content: center; padding: 4px 8px; }
  .sm { height: 40px; min-height: 40px; padding: 0 14px; font-size: 14px; }
  .state { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; margin: 0; font-size: 15px; }
  .state.err { border: 2px solid var(--danger); border-radius: 12px; background: color-mix(in srgb, var(--danger) 35%, transparent); padding: 12px; margin-top: 6px; }
  .state p { margin: 0; }
  .btns { display: flex; gap: 8px; }
  .instr { margin: 0; flex: none; font-size: 13px; opacity: 0.85; min-height: 18px; overflow-wrap: anywhere; }

  .quote-card {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1.62fr) minmax(0, 1fr);
    gap: 0;
    align-items: stretch;
    padding: 0;
    overflow: hidden;
    background: var(--typist-quote-paper);
    border-radius: 16px;
    color: var(--typist-quote-ink);
    cursor: text;
  }
  .quote-col {
    min-width: 0;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    text-align: center;
    padding: 28px 36px 32px;
    box-sizing: border-box;
  }
  .q {
    margin: 0;
    max-width: 22em;
    font-family: "Noto Sans", "Segoe UI", sans-serif;
    font-style: italic;
    font-weight: 300;
    font-size: clamp(20px, 2.6vw, 36px);
    line-height: 1.55;
    letter-spacing: 0.01em;
    color: var(--typist-quote-muted);
  }
  .a {
    margin: 22px 0 0;
    max-width: 22em;
    font-family: "Great Vibes", Itim, cursive;
    font-weight: 400;
    font-size: clamp(24px, 3vw, 42px);
    line-height: 1.35;
    color: var(--typist-quote-ink);
  }
  .quote-card .ch.todo { color: var(--typist-quote-muted); }
  .quote-card .ch.ok { color: var(--typist-quote-ok); }
  .quote-card .ch.bad { color: var(--text); background: var(--typist-quote-bad); }
  .quote-card .ch.cursor { color: var(--typist-quote-caret-ink); background: var(--accent); }
  .quote-card .a .ch.lead.todo { color: var(--typist-lead-todo); }
  .quote-card .a .ch.lead.ok { color: var(--typist-lead-ok); }
  .portrait-col {
    position: relative;
    min-width: 0;
    min-height: 0;
    align-self: stretch;
    padding: 0;
    overflow: hidden;
  }
  .photo-credit {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 1;
    margin: 0;
    padding: 18px 10px 8px;
    font-size: 9px;
    line-height: 1.25;
    text-align: center;
    color: color-mix(in srgb, var(--foam) 92%, transparent);
    text-shadow: 0 1px 2px var(--scrim);
    background: linear-gradient(180deg, transparent 0%, var(--scrim) 70%);
    overflow-wrap: anywhere;
    pointer-events: none;
  }
  /* Phone landscape: same two-column split (photo on the right), smaller type. */
  @media (max-height: 480px) and (orientation: landscape) {
    .quote-card { grid-template-columns: minmax(0, 1.62fr) minmax(0, 1fr); border-radius: 10px; }
    .quote-col { padding: 10px 14px 12px; }
    .q { font-size: clamp(14px, 4.2vh, 22px); max-width: none; }
    .a { margin-top: 10px; font-size: clamp(16px, 4.8vh, 26px); }
    .photo-credit { font-size: 8px; padding: 12px 6px 5px; }
  }
  /* Narrow portrait: dim full-bleed photo behind a readable quote panel. HUD on its own row. */
  @media (max-width: 700px) and (orientation: portrait) {
    .tp[data-screen='play'] .top {
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-areas: "back title tools"
        "stat stat stat";
      gap: 4px 8px;
    }
    .ttl h1 {
      white-space: normal;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      font-size: 14px;
      line-height: 1.2;
    }
    .stat {
      margin: 0;
      justify-content: space-between;
      flex-wrap: nowrap;
      gap: 6px;
      font-size: 11px;
      padding: 3px 6px 2px;
      border-radius: 8px;
      background: var(--typist-stage-veil);
    }
    .quote-card {
      position: relative;
      grid-template-columns: 1fr;
      grid-template-rows: minmax(0, 1fr);
      background: var(--surface);
    }
    .portrait-col {
      position: absolute;
      inset: 0;
      z-index: 0;
      min-height: 0;
      pointer-events: none;
    }
    .portrait-col::after {
      content: "";
      position: absolute;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      background: linear-gradient(180deg, var(--typist-stage-veil), var(--typist-stage-veil));
    }
    .portrait-col :global(.photo),
    .portrait-col :global(.sil) {
      object-position: center 18%;
      filter: brightness(0.55) saturate(0.85);
    }
    .quote-col {
      position: relative;
      z-index: 2;
      width: calc(100% - 28px);
      max-height: calc(100% - 28px);
      margin: auto;
      background: var(--typist-quote-panel-bg);
      backdrop-filter: none;
      border-radius: 14px;
      padding: 18px 16px 16px;
      box-shadow: 0 8px 24px color-mix(in srgb, var(--scrim) 51%, transparent);
      /* flex-start + spacers: short quotes stay centered, long quotes can scroll to the first line. */
      justify-content: flex-start;
    }
    .quote-col::before,
    .quote-col::after {
      content: "";
      flex: 1 1 0;
    }
    .q { font-size: clamp(16px, 4.4vw, 22px); color: var(--typist-quote-ink); font-weight: 400; text-shadow: 0 0 6px var(--typist-on-photo-glow), 0 1px 0 var(--text); }
    .a { margin-top: 14px; font-size: clamp(20px, 5.4vw, 28px); color: var(--typist-on-photo-ink); text-shadow: 0 0 6px var(--typist-on-photo-glow), 0 1px 0 var(--text); }
    .quote-card .ch.todo { color: var(--typist-quote-ink); }
    .quote-card .a .ch.todo { color: var(--typist-on-photo-ink); }
    .photo-credit { z-index: 3; }
  }
  /* Keyboard-open / short portrait: shrink type and keep the panel scrollable. */
  @media (max-width: 700px) and (orientation: portrait) and (max-height: 500px) {
    .stat { font-size: 10px; padding: 2px 6px; }
    .quote-col { width: calc(100% - 20px); max-height: calc(100% - 40px); margin: 6px auto 32px; padding: 10px 14px; }
    .q { font-size: clamp(14px, 3.6vh, 18px); line-height: 1.4; }
    .a { margin-top: 8px; font-size: clamp(16px, 4.2vh, 22px); }
  }
  @media (min-width: 900px) and (min-height: 520px) {
    .quote-col { padding: 36px 48px 40px; }
    .q { font-size: clamp(22px, 2.5vw, 38px); }
    .a { font-size: clamp(28px, 3.2vw, 44px); }
  }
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
  .share-banner { margin: 0; padding: 6px 10px; background: var(--chip); color: var(--accent); font-size: 0.85rem; text-align: center; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); }
</style>
