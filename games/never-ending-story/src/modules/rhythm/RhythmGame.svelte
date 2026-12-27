<script lang="ts">
  import { getContext, onDestroy, onMount } from 'svelte';
  import { version } from '../../../package.json';
  import { readPlayerId, setNickname } from '../../lib/playerId';
  import { bestFor, clearRun, defaultRun, readRun, recordBest, starsFor, writeRun, type RhythmRun } from './store';
  import type { Judgement, RhythmPack, RhythmStory, StageProps } from './types';
  import { APPROACH_BEATS, APPROACH_STROKE_PX, HIT_STROKE_PX, METRO_LOOKAHEAD_MS, approachMarks, mapHitRim, metroAccent, nextMetroBeat, type ApproachMark, type RimPx } from './metro';
  import { disposeClick, playMetroClick, resumeClick } from './click';
  import { mashBand, mashPhase, tapAction, tapGain, type MashBand, type MashPhase } from './mash';
  import { readRhythmPrefs, writeRhythmPrefs } from './prefs';
  import { readSave } from '../../lib/save.ts';
  import manifest from './module.json';
  import { rhythmRuleset } from './ruleset';
  import { buildChart, chartId, isChartSeed, newChartSeed, paramsFor, parseRhythmHash, rhythmHash, RHYTHM_DIFFICULTIES, type RhythmDifficulty, type RhythmLink } from './chart';
  import { currentRuleset, resolveGame, versionIn } from '../../lib/rulesetCatalog';
  import { centralShareUrl, copyTextWhenReady } from '../share/challengeRoom';
  import { bestKey, gameCopy, HOST_KEY, STATUS_BAR_KEY, nextPhase, readBest, recordBestScore, submitFinishedRun, UnsupportedRuleset, WinResultDialog, type MinigameHostApi, type StatusBarApi, type WinResult } from '../minigame-core';

  let { pack, onExit, onShare, onRememberShare, story }: { pack: RhythmPack; onExit: () => void; onShare?: (sessionId: string) => void | Promise<void>; onRememberShare?: (info: { level: string; seed: number; ruleset: string }) => void; story?: RhythmStory } = $props();
  const host = getContext<MinigameHostApi | undefined>(HOST_KEY);
  const statusBar = getContext<StatusBarApi | undefined>(STATUS_BAR_KEY);
  let run = $state<RhythmRun>(defaultRun());
  let lastSessionId = $state<string | null>(null);
  let link = $state<RhythmLink>({ difficulty: null, seed: null, ruleset: null, from: null });
  const resolution = $derived(resolveGame(pack.leaderboardId, link.ruleset));
  const rulesetKey = $derived(resolution.ok ? resolution.key : currentRuleset(pack.leaderboardId));
  const engineVersion = $derived(resolution.ok ? versionIn(resolution, manifest.id) : manifest.version);
  const packVersion = $derived(resolution.ok ? versionIn(resolution, pack.id) : pack.version);
  const engineRules = $derived(rhythmRuleset(engineVersion) ?? rhythmRuleset(manifest.version)!);
  const packRules = $derived(pack.rulesets[packVersion] ?? pack.rulesets[pack.version]);
  const P = $derived(paramsFor(packRules.params, run.difficulty, engineRules.tuning));
  const S = $derived(engineRules.scoring);
  /** Extra-lane cue times (ms from start), fixed by pack + difficulty + seed + the active params. */
  const chart = $derived(engineRules.chart === 'v1' ? buildChart(pack.id, run.difficulty, run.seed, P) : []);
  let playStart = 0;
  const c = gameCopy(pack.copy);
  let last = $state<Judgement | null>(null);
  let pulse = $state(0);

  let nickname = $state('');
  let needNick = $state(false);
  let beatFlash = $state(false);
  let beatPulse = $state(false);
  let ringGlow = $state(0); // 0..1 proximity to beat
  let marks = $state<ApproachMark[]>([]);
  let metroPref = $state(true);
  let msg = $state('');
  let raf = 0;
  let lastTs = 0;
  let nextBeatAt = 0;
  let nextIngAt = 0;
  let nextMetro = 0;
  let pulseTimer = 0;
  let shareNote = $state('');
  let onlineNote = $state('');
  let winResult = $state<WinResult | null>(null);

  // Mash beat (story mode only, see mash.ts): one input, a timed ring per ingredient cue.
  const mash = $derived(story?.mash);
  let mashUntil = $state<number | null>(null);
  let mashStartAt = $state<number | null>(null);
  let mashTaps = $state(0);
  let mashGain = $state(0);
  let mashPh = $state<MashPhase>('stir');
  let mashSoonFired = false;
  let mashBandView = $state<MashBand | null>(null);
  let wokEl = $state<HTMLButtonElement | null>(null);
  let rimPx = $state<RimPx>({ cx: 0, cy: 0, r: 0, span: 0 });
  let rimObs: ResizeObserver | null = null;

  function measureRim(): void {
    const wok = wokEl;
    if (!wok) return;
    const w = wok.clientWidth;
    const h = wok.clientHeight;
    if (w <= 0 || h <= 0) return;
    const img = wok.querySelector<HTMLImageElement>('[data-testid="wok-pan"] img.on, [data-testid="wok-pan"] img');
    const pan = wok.querySelector<HTMLElement>('[data-testid="wok-pan"]');
    // Layout box only (ignore the beat-pulse scale transform on the pan).
    const imgBox = img
      ? { x: (pan?.offsetLeft ?? 0) + img.offsetLeft, y: (pan?.offsetTop ?? 0) + img.offsetTop, w: img.clientWidth, h: img.clientHeight, natW: img.naturalWidth, natH: img.naturalHeight }
      : pan
        ? { x: pan.offsetLeft, y: pan.offsetTop, w: pan.clientWidth, h: pan.clientHeight, natW: pan.clientWidth, natH: pan.clientHeight }
        : null;
    rimPx = mapHitRim({ w, h }, pack.hitRim, imgBox);
  }

  function soundEnabled(): boolean {
    try {
      return readSave().player.soundEnabled === true;
    } catch {
      return false;
    }
  }

  function toggleMetronome(): void {
    metroPref = !metroPref;
    writeRhythmPrefs({ metronome: metroPref });
    if (metroPref && run.phase === 'play') {
      resumeClick();
      nextMetro = nextMetroBeat(performance.now() - playStart, P.beatMs);
    }
  }

  function scheduleMetro(now: number): void {
    if (!metroPref || !soundEnabled() || run.phase !== 'play' || !playStart) return;
    // Clicks stay silent when the global player sound toggle is off.
    const t = now - playStart;
    const beatMs = P.beatMs;
    while (nextMetro * beatMs <= t + METRO_LOOKAHEAD_MS) {
      const delaySec = (nextMetro * beatMs - t) / 1000;
      playMetroClick(metroAccent(nextMetro, 0), delaySec);
      nextMetro += 1;
    }
  }

  function pulseBeat(): void {
    window.clearTimeout(pulseTimer);
    beatPulse = true;
    pulseTimer = window.setTimeout(() => (beatPulse = false), 140);
  }

  const stageProps = $derived<StageProps>({
    progress: run.progress, pressure: run.heat, pressureZone: P.pressureZone, combo: run.combo,
    beat: ringGlow, extraDue: run.ingredientDue !== null || mashUntil !== null, last, pulse, packVersion,
  });

  function judge(j: Judgement): void {
    last = j;
    pulse += 1;
    pack.hooks?.onJudge?.(j, stageProps);
  }

  async function submitOnline(): Promise<void> {
    const me = readPlayerId();
    const elapsed = Math.round((P.durationSec - run.timeLeft) * 1000);
    const sessionId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `sf-${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
    lastSessionId = sessionId;
    onRememberShare?.({ level: run.difficulty, seed: run.seed, ruleset: rulesetKey });
    const token = await submitFinishedRun({
      sessionId, playerId: me.playerId, nickname: me.nickname ?? '', game: pack.leaderboardId, difficulty: run.difficulty,
      seed: run.seed, score: Math.round(run.score), timeMs: Math.max(engineRules.submit.minMs, elapsed), version: `${version};${rulesetKey}`, ruleset: rulesetKey, timestampMs: Date.now(),
      challengerSessionId: '', challengerNickname: '', challengerScore: 0, challengerTimeMs: 0,
    });
    if (token) onlineNote = c('onlineSaved');
  }

  const prompt = $derived(
    mash ? (mashUntil !== null ? mash.labels.cue : c('prompt.stir')) : run.ingredientDue !== null ? c('prompt.add') : c('prompt.stir'),
  );
  const adding = $derived(mash ? mashUntil !== null : run.ingredientDue !== null);
  const timeLabel = $derived(String(Math.max(0, Math.ceil(run.timeLeft))).padStart(2, '0'));
  const scoreLabel = $derived(String(Math.round(run.score)).padStart(4, '0'));

  $effect(() => {
    statusBar?.setTimer(run.phase === 'result' ? null : `${timeLabel}s`);
  });
  $effect(() => {
    statusBar?.setMetronome({
      on: metroPref,
      toggle: toggleMetronome,
      onLabel: c('metro.on'),
      offLabel: c('metro.off'),
    });
  });
  $effect(() => {
    const key = resolution.ok ? rulesetKey : (link.ruleset ?? '');
    statusBar?.setDetail(key || `${engineVersion}+${packVersion}`);
  });

  function persist(): void {
    writeRun(pack.storageKey, run);
  }

  let msgTimer = 0;
  /** Show a judgement label; a newer label always replaces the previous one at once. */
  let msgJudgement = $state('');
  function flash(text: string, judgement = ''): void {
    window.clearTimeout(msgTimer);
    msg = text;
    msgJudgement = judgement;
    msgTimer = window.setTimeout(() => {
      msg = '';
      msgJudgement = '';
    }, 700);
  }

  /** Schedule the next chart cue (never sooner than `minGap` from now). */
  function scheduleCue(now: number, minGap: number): void {
    const at = chart[run.cue];
    nextIngAt = at === undefined ? Infinity : Math.max(playStart + at, now + minGap);
  }

  function pickDifficulty(d: RhythmDifficulty): void {
    run = { ...run, difficulty: d };
  }
  function newChart(): void {
    run = { ...run, seed: newChartSeed() };
    link = { ...link, from: null };
  }

  function bumpProgress(amount: number): void {
    run.progress = Math.max(0, Math.min(100, run.progress + amount));
  }

  function start(): void {
    const difficulty = run.difficulty;
    const standing = bestFor(run.bests, difficulty);
    const bests = run.bests;
    const seed = story ? story.seed : isChartSeed(run.seed) ? run.seed : newChartSeed();
    const phase = nextPhase('ready', 'start');
    if (phase !== 'play') return;
    winResult = null;
    run = { ...defaultRun(), timeLeft: P.durationSec, phase, startedAt: Date.now(), bestScore: standing.bestScore, bestStars: standing.bestStars, bests, difficulty, seed, cue: 0 };
    playStart = performance.now();
    nextBeatAt = playStart + P.beatMs;
    nextIngAt = playStart + (chart[0] ?? Infinity);
    nextMetro = 0;
    mashUntil = null;
    mashStartAt = null;
    mashTaps = 0;
    mashPh = 'stir';
    mashSoonFired = false;
    mashBandView = null;
    resumeClick();
    scheduleMetro(playStart);
    persist();
    lastTs = 0;
  }

  function presentWin(record: boolean, reason: 'done' | 'time' | null): void {
    const starCount = starsFor(run.score, run.progress, P.stars);
    const score = Math.round(run.score);
    const timeMs = Math.round((P.durationSec - run.timeLeft) * 1000);
    const key = bestKey(pack.leaderboardId, run.difficulty);
    const rec = record
      ? recordBestScore(key, score, starCount, timeMs)
      : (() => {
          const standing = readBest(key);
          return { previous: standing, current: standing ?? { timeMs, stars: starCount, score }, isNewRecord: false };
        })();
    winResult = {
      game: pack.leaderboardId,
      gameLabel: c('title'),
      difficulty: c(`diff.${run.difficulty}`),
      stars: starCount,
      timeMs,
      bestMs: rec.current.timeMs,
      previousBestMs: rec.previous?.timeMs ?? null,
      isNewRecord: rec.isNewRecord,
      metric: 'score',
      score,
      bestScore: rec.current.score ?? score,
      previousBestScore: rec.previous?.score ?? null,
      subtitle: reason === 'done' ? c('resultDone') : reason === 'time' ? c('resultTime') : c('resultTitle'),
      detail: c('resultDetail', { p: Math.round(run.progress), hits: run.ingredientHits, miss: run.ingredientMiss }),
    };
  }

  function finish(reason: 'done' | 'time'): void {
    if (run.phase !== 'play') return;
    const phase = nextPhase(run.phase, 'end');
    if (phase !== 'result') return;
    const best = recordBest(pack.storageKey, run.score, run.progress, P.stars);
    pack.hooks?.onFinish?.(run.score, run.progress);
    run = {
      ...run,
      phase,
      timeLeft: reason === 'time' ? 0 : run.timeLeft,
      bestScore: best.bestScore,
      bestStars: best.bestStars,
      bests: best.bests,
      endReason: reason,
    };
    persist();
    if (story) {
      // Story mode: the host shows its own result; no online submit, no nickname prompt.
      story.onResult({ difficulty: run.difficulty, seed: run.seed, score: Math.round(run.score), stars: starsFor(run.score, run.progress, P.stars), progress: Math.round(run.progress), endReason: reason });
      return;
    }
    presentWin(true, reason);
    void submitOnline();
    const profile = readPlayerId();
    needNick = !profile.nickname;
    nickname = profile.nickname ?? '';
  }

  function retry(): void {
    const { difficulty, seed } = run;
    clearRun(pack.storageKey);
    run = { ...run, difficulty, seed };
    needNick = false;
    start();
  }

  /** The session ends: drop the saved result so a fresh session starts from the menu; keep bests and the chosen difficulty. */
  function endSession(): void {
    const difficulty = readRun(pack.storageKey).difficulty;
    clearRun(pack.storageKey);
    writeRun(pack.storageKey, { ...readRun(pack.storageKey), difficulty });
  }

  function saveNick(): void {
    if (!nickname.trim()) return;
    setNickname(nickname);
    needNick = false;
  }

  async function shareLink(): Promise<void> {
    const me = readPlayerId();
    const from = run.phase === 'result'
      ? { nick: me.nickname || '?', score: Math.round(run.score), time: Math.round((P.durationSec - run.timeLeft) * 10) / 10 }
      : undefined;
    const hash = rhythmHash(pack.route, run.difficulty, run.seed, from, rulesetKey);
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    // Start the clipboard write inside the tap (Safari drops writes made after an awaited fetch).
    const shortUrl = centralShareUrl(url, pack.id ?? 'rhythm');
    try {
      await copyTextWhenReady(shortUrl);
      shareNote = c('shared');
    } catch {
      shareNote = await shortUrl;
    }
    window.setTimeout(() => (shareNote = ''), 1600);
  }

  function onStir(): void {
    if (run.phase !== 'play') return;
    // If ingredient is due, prefer that action — don't punish stir, just ignore timing miss lightly
    if (run.ingredientDue !== null) {
      flash(c('prompt.add'));
      return;
    }
    const now = performance.now();
    const delta = Math.abs(now - nextBeatAt);
    if (delta <= P.perfectMs) {
      const bonus = Math.round((1 - delta / P.perfectMs) * S.perfectBonus) + run.combo * S.perfectCombo;
      run.score += S.perfectBase + bonus;
      run.combo = Math.min(run.combo + 1, S.perfectComboCap);
      bumpProgress(S.perfectProgress);
      beatFlash = true;
      window.setTimeout(() => (beatFlash = false), 140);
      judge('perfect');
      flash(c('perfect'), 'perfect');
    } else if (delta <= P.goodMs) {
      run.score += S.goodBase + run.combo * S.goodCombo;
      run.combo = Math.min(run.combo + 1, S.goodComboCap);
      bumpProgress(S.goodProgress);
      judge('good');
      flash(c('good'), 'good');
    } else {
      run.combo = 0;
      run.score = Math.max(0, run.score - S.missPenalty);
      judge('miss');
      flash(c('miss'), 'miss');
    }
    run.heat = Math.max(0, Math.min(100, run.heat - P.pressureDropPerTap));
    persist();
    if (run.progress >= 100) finish('done');
  }

  /** The single input of the mash mode: the current moment decides between stir and mash. */
  function onAct(): void {
    if (run.phase !== 'play' || !mash) return;
    const phase = mashPhase(performance.now(), nextIngAt, mashUntil, mash.soonMs);
    if (tapAction(phase) === 'mash') onMash();
    else onStir();
  }
  function onActPointer(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    onAct();
  }
  /** Keyboard / assistive click on the wok button (a real pointer tap already ran on pointerdown). */
  function onActKey(e: MouseEvent): void {
    if (e.detail === 0) onAct();
  }

  function onMash(): void {
    if (!mash || mashUntil === null) return;
    const g = tapGain(mash, mashTaps);
    mashTaps += 1;
    mashGain += g.score;
    run.score += g.score;
    bumpProgress(S.extraProgress * g.progress);
    run.heat = Math.max(0, run.heat - mash.coolPerTap);
    judge('extra-hit');
    mash.hooks?.onTap?.(mashTaps);
    persist();
    if (run.progress >= 100) finish('done');
  }

  function startMash(startAt: number): void {
    if (!mash) return;
    mashStartAt = startAt;
    mashUntil = startAt + mash.durationMs;
    mashTaps = 0;
    mashGain = 0;
    msg = '';
    mash.hooks?.onStart?.();
  }

  function endMash(ts: number): void {
    if (!mash) return;
    const taps = mashTaps;
    mashUntil = null;
    mashStartAt = null;
    mashBandView = null;
    mashSoonFired = false;
    if (taps > 0) {
      run.ingredientHits += 1;
      flash(c('ingHit'), 'extra-hit');
    } else {
      run.ingredientMiss += 1;
      run.combo = 0;
      judge('extra-miss');
      flash(c('ingMiss'), 'extra-miss');
    }
    run.cue += 1;
    scheduleCue(ts, mash.restMs);
    mash.hooks?.onEnd?.(taps);
    persist();
  }

  function onIngredient(): void {
    if (run.phase !== 'play' || run.ingredientDue === null) return;
    const now = performance.now();
    if (Math.abs(now - run.ingredientDue) <= P.extraWindowMs) {
      run.score += S.extraHitBase + run.combo * S.extraHitCombo;
      run.ingredientHits += 1;
      bumpProgress(S.extraProgress);
      judge('extra-hit');
      flash(c('ingHit'), 'extra-hit');
    } else {
      run.ingredientMiss += 1;
      run.combo = 0;
      judge('extra-miss');
      flash(c('ingMiss'), 'extra-miss');
    }
    run.ingredientDue = null;
    run.cue += 1;
    scheduleCue(now, S.cueMinGapMs);
    persist();
    if (run.progress >= 100) finish('done');
  }

  function tick(ts: number): void {
    if (run.phase !== 'play') {
      ringGlow = 0;
      marks = [];
      raf = requestAnimationFrame(tick);
      return;
    }
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    run.timeLeft = Math.max(0, run.timeLeft - dt);
    // heat rises slowly; good stirs cool it (no extra heat buttons)
    run.heat = Math.max(0, Math.min(100, run.heat + dt * P.pressureRise));

    const dist = Math.min(Math.abs(ts - nextBeatAt), P.beatMs - Math.abs(ts - nextBeatAt));
    ringGlow = Math.max(0, 1 - dist / (P.beatMs * 0.5));
    if (ts >= nextBeatAt) {
      pulseBeat();
      nextBeatAt += P.beatMs;
      pack.hooks?.onBeat?.();
    }
    marks = approachMarks(ts, nextBeatAt, P.beatMs, run.ingredientDue, APPROACH_BEATS);
    scheduleMetro(ts);

    if (mash) {
      if (mashUntil === null && Number.isFinite(nextIngAt) && ts >= nextIngAt) startMash(nextIngAt);
      else if (mashUntil !== null && ts >= mashUntil) endMash(ts);
      else if (mashUntil === null && nextIngAt - ts <= mash.soonMs && !mashSoonFired) {
        mashSoonFired = true;
        mash.hooks?.onSoon?.();
      }
      const startAt = mashStartAt ?? (Number.isFinite(nextIngAt) ? nextIngAt : null);
      mashBandView = startAt !== null ? mashBand(ts, startAt, mash.durationMs, P.beatMs) : null;
      mashPh = mashPhase(ts, nextIngAt, mashUntil, mash.soonMs);
    } else if (run.ingredientDue === null && ts >= nextIngAt) {
      run.ingredientDue = ts + P.extraLeadMs;
    }
    if (!mash && run.ingredientDue !== null && ts > run.ingredientDue + S.extraMissGraceMs) {
      run.ingredientMiss += 1;
      run.combo = 0;
      run.ingredientDue = null;
      run.cue += 1;
      scheduleCue(ts, S.cueMissGapMs);
      judge('extra-miss');
      flash(c('ingMiss'), 'extra-miss');
    }

    const inZone = run.heat >= P.pressureZone[0] && run.heat <= P.pressureZone[1];
    if (inZone) {
      run.score += dt * S.zoneScorePerSec;
      bumpProgress(dt * S.zoneProgressPerSec);
    } else {
      run.score = Math.max(0, run.score - dt * S.outZonePenaltyPerSec);
    }

    if (Math.floor(ts / 300) % 2 === 0) persist();

    if (run.progress >= 100) {
      finish('done');
    } else if (run.timeLeft <= 0) {
      finish('time');
    }
    raf = requestAnimationFrame(tick);
  }

  onMount(() => {
    if (story) {
      // Story mode: fixed chart from the host, fresh run every mount, no links or resume.
      const saved = readRun(pack.storageKey);
      run = { ...defaultRun(), bestScore: saved.bestScore, bestStars: saved.bestStars, bests: saved.bests, difficulty: story.difficulty, seed: story.seed };
      metroPref = readRhythmPrefs().metronome;
      raf = requestAnimationFrame(tick);
      start();
      return;
    }
    const saved = readRun(pack.storageKey);
    if (saved.phase === 'play' && saved.timeLeft > 1 && saved.progress < 100) {
      if (!isChartSeed(saved.seed)) saved.seed = newChartSeed();
      run = saved;
      const now = performance.now();
      playStart = now - (P.durationSec - run.timeLeft) * 1000;
      nextBeatAt = now + P.beatMs;
      nextMetro = nextMetroBeat(now - playStart, P.beatMs);
      run.ingredientDue = null;
      scheduleCue(now, 1600);
    } else if (saved.phase === 'result') {
      run = saved;
      const profile = readPlayerId();
      needNick = !profile.nickname;
      nickname = profile.nickname ?? '';
      presentWin(false, saved.endReason);
    } else {
      run = { ...defaultRun(), bestScore: saved.bestScore, bestStars: saved.bestStars, bests: saved.bests, difficulty: saved.difficulty, seed: newChartSeed() };
    }
    metroPref = readRhythmPrefs().metronome;
    applyLink();
    addEventListener('hashchange', applyLink);
    readPlayerId();
    raf = requestAnimationFrame(tick);
    // A fresh session booted by "play again" starts its round at once (same difficulty), after the host's splash.
    if (host?.relaunch && run.phase === 'ready') start();
  });

  /** A challenge link fixes the chart; it wins over a saved run that is not in progress. Unsupported rulesets do not start. */
  function applyLink(): void {
    link = parseRhythmHash(pack.route, location.hash);
    const resolved = resolveGame(pack.leaderboardId, link.ruleset);
    if (!resolved.ok || !link.difficulty || !link.seed) return;
    if (run.phase === 'play' && run.difficulty === link.difficulty && run.seed === link.seed) return;
    if (run.phase === 'play' || run.phase === 'result') run = { ...defaultRun(), bestScore: run.bestScore, bestStars: run.bestStars, bests: run.bests };
    run = { ...run, difficulty: link.difficulty, seed: link.seed };
  }

  $effect(() => {
    // Re-measure when the wok button is bound or the window resizes; pack.hitRim is stable per pack.
    const wok = wokEl;
    rimObs?.disconnect();
    rimObs = null;
    if (!wok) return;
    measureRim();
    if (typeof ResizeObserver !== 'undefined') {
      rimObs = new ResizeObserver(() => measureRim());
      rimObs.observe(wok);
    }
    const img = wok.querySelector('img');
    if (img && !img.complete) img.addEventListener('load', measureRim, { once: true });
    return () => rimObs?.disconnect();
  });

  onDestroy(() => {
    removeEventListener('hashchange', applyLink);
    rimObs?.disconnect();
    window.clearTimeout(msgTimer);
    window.clearTimeout(pulseTimer);
    cancelAnimationFrame(raf);
    disposeClick();
    statusBar?.setTimer(null);
    statusBar?.setMetronome(null);
    statusBar?.setDetail(null);
    if (run.phase === 'play') persist();
  });

  function playCurrent(): void {
    const diff = link.difficulty ?? run.difficulty;
    const seed = link.seed && link.seed > 0 ? link.seed : run.seed;
    const from = link.from ? { nick: link.from.nick, score: link.from.score, time: link.from.time } : undefined;
    const key = currentRuleset(pack.leaderboardId);
    location.hash = link.difficulty && link.seed ? rhythmHash(pack.route, diff, seed, from, key) : `${pack.route}`;
  }
</script>

<div class="sf" data-pack={pack.id} data-edition={pack.id} data-ruleset={resolution.ok ? rulesetKey : ''} data-difficulty={run.difficulty} data-seed={run.seed} data-chart={chartId(chart)} data-cues={chart.length} style="--kitchen:url('{new URL(pack.theme.background, document.baseURI).href}')">

  {#if !resolution.ok}
    <UnsupportedRuleset ruleset={resolution.requested} onPlayCurrent={playCurrent} {onExit} exitLabel={c('exit')} />
  {:else if run.phase === 'ready'}
    <div class="panel howto">
      <p class="line">{c('howto1')}</p>
      <p class="line">{c('howto2')}</p>
      <p class="line">{c('howto3')}</p>
      {#if link.from}<p class="vs" data-testid="rhythm-vs">{c('vs', { nick: link.from.nick, score: link.from.score })}</p>{/if}
      <div class="diffs" role="radiogroup" aria-label={c('diffLabel')}>
        {#each RHYTHM_DIFFICULTIES as d (d)}
          <button type="button" role="radio" aria-checked={run.difficulty === d} class="diff" class:on={run.difficulty === d} data-diff={d} onclick={() => pickDifficulty(d)}>{c(`diff.${d}`)}</button>
        {/each}
      </div>
      <p class="chartline"><span data-testid="rhythm-seed">{c('chart', { seed: run.seed })}</span> <button type="button" class="ghost mini" onclick={newChart}>{c('newChart')}</button> <button type="button" class="ghost mini" onclick={shareLink}>{c('share')}</button></p>
      {#if shareNote}<p class="chartline">{shareNote}</p>{/if}
      <button type="button" class="primary" onclick={start}>{c('start')}</button>
    </div>
  {:else if run.phase === 'play'}
    <!-- svelte-ignore a11y_no_static_element_interactions -- single-input mode: tap anywhere; the wok button below is the keyboard path -->
    <div class="play" class:single={!!mash} onpointerdown={mash ? onActPointer : undefined} data-testid={mash ? 'rhythm-play' : undefined} data-mash-phase={mash ? mashPh : undefined}>
      <div class="meters">
        <div class="meter">
          <div class="meter-label">
            <span>{c('goal')}</span>
            <span class="num">{Math.round(run.progress)}%</span>
          </div>
          <div class="bar dish"><i style="width:{run.progress}%"></i></div>
        </div>
        <div class="meter row">
          <span class="score">{c('score')} <b class="num">{scoreLabel}</b></span>
          <span class="combo">x{run.combo}</span>
          <span class="heatlab">{c('heat')}</span>
          <div class="bar heat"><i style="width:{run.heat}%"></i><em style="left:{P.pressureZone[0]}%"></em><em style="left:{P.pressureZone[1]}%"></em></div>
        </div>
      </div>

      <div class="sf-stage">
        <p class="prompt" class:add={adding} role="status">{prompt}</p>
        <div class="msgslot" aria-live="polite" data-testid="rhythm-judgement" data-judgement={msg ? msgJudgement : ''}>{msg || '\u00a0'}</div>
        <button
          type="button"
          class="wok"
          class:ready={rimPx.r > 0}
          bind:this={wokEl}
          class:flash={beatFlash}
          class:pulse={beatPulse}
          class:due={adding}
          class:mashing={mash && mashUntil !== null}
          style="--glow:{ringGlow};--rim-cx:{rimPx.cx}px;--rim-cy:{rimPx.cy}px;--rim-r:{rimPx.r}px;--approach-span:{rimPx.span}px;--hit-stroke:{HIT_STROKE_PX}px;--approach-stroke:{APPROACH_STROKE_PX}px"
          data-testid="rhythm-wok"
          data-rim-cx={rimPx.cx.toFixed(2)}
          data-rim-cy={rimPx.cy.toFixed(2)}
          data-rim-r={rimPx.r.toFixed(2)}
          data-judgement={msg ? msgJudgement : ''}
          onclick={mash ? onActKey : run.ingredientDue !== null ? onIngredient : onStir}
          aria-label={mash ? (mashUntil !== null ? mash.labels.mash : mash.labels.stir) : run.ingredientDue !== null ? c('add') : c('stir')}
        >
          <pack.Stage {...stageProps} />
          <span class="lane" aria-hidden="true">
            {#each marks as mark (mark.id)}
              <span
                class="approach"
                class:ing={mark.ingredient}
                class:past={mark.p > 1}
                style="--p:{mark.p};--op:{mark.op}"
                data-testid="rhythm-approach"
                data-p={mark.p.toFixed(3)}
                data-past={mark.p > 1 ? '1' : '0'}
              ></span>
            {/each}
            <span
              class="hit-zone"
              class:pulse={beatPulse}
              data-testid="rhythm-hit-zone"
              data-judgement={msg ? msgJudgement : ''}
            ></span>
          </span>
          {#if mashBandView}
            <span
              class="mash-band"
              data-testid="rhythm-mash-band"
              data-inner={mashBandView.innerP.toFixed(3)}
              data-outer={mashBandView.outerP.toFixed(3)}
              data-over-hit={mashBandView.overHit ? '1' : '0'}
              style="--inner-p:{mashBandView.innerP};--outer-p:{mashBandView.outerP}"
              aria-hidden="true"
            ></span>
          {/if}
          {#if mash && mashUntil !== null}
            <span class="mash" data-testid="rhythm-mash" data-taps={mashTaps} data-gain={mashGain} aria-hidden="true">
              {#key mashTaps}<b class="mash-count" data-testid="rhythm-mash-count">×{mashTaps}</b>{/key}
              <span class="mash-gain" data-testid="rhythm-mash-gain">+{mashGain}</span>
            </span>
          {/if}
        </button>
      </div>

      {#if mash}
        <div class="assist" data-testid="rhythm-assist" data-phase={mashPh} role="status">
          <span class="chip" class:on={mashPh === 'stir'} data-step="stir">{mash.labels.stir}</span>
          <span class="chip chip-mash" class:on={mashPh !== 'stir'} class:go={mashPh === 'mash'} data-step="mash">{mashPh === 'soon' ? mash.labels.soon : mash.labels.mash}</span>
        </div>
      {:else}
        <div class="controls">
          <button type="button" class="stir" onclick={onStir}>{c('stir')}</button>
          <button
            type="button"
            class="ing"
            class:due={run.ingredientDue !== null}
            disabled={run.ingredientDue === null}
            onclick={onIngredient}
          >{c('add')}</button>
        </div>
      {/if}
    </div>
  {:else if winResult}
    <WinResultDialog result={winResult} onReplay={retry} onClose={onExit} onEndSession={endSession} onShare={lastSessionId && onShare ? () => onShare(lastSessionId!) : undefined}>
      {#if needNick}
        <label class="win-nick">
          <span>{c('nickname')}</span>
          <input bind:value={nickname} maxlength="24" placeholder={c('nicknamePh')} />
        </label>
        <button type="button" class="win-extra-primary" onclick={saveNick}>{c('saveNick')}</button>
      {:else}
        {#if onlineNote}<p class="win-extra-note">🌐 {onlineNote}</p>{/if}
        <button type="button" class="win-extra-ghost" onclick={() => (window.location.hash = '#/leaderboard')}>{c('board')}</button>
        {#if !onShare}
          <button type="button" class="win-extra-ghost" onclick={shareLink}>{c('share')}</button>
          {#if shareNote}<p class="win-extra-note">{shareNote}</p>{/if}
        {/if}
      {/if}
    </WinResultDialog>
  {/if}
</div>

<style>
  .diffs { display: flex; gap: 8px; justify-content: center; margin: 10px 0 4px; }
  .diff { flex: 1; border-radius: 999px; padding: 8px 6px; border: 1px solid var(--border); background: transparent; color: var(--text); font-weight: 700; }
  .diff.on { background: var(--accent); color: var(--accent-ink); }
  .chartline { text-align: center; font-size: 0.78em; opacity: 0.9; margin: 6px 0; overflow-wrap: anywhere; }
  .ghost.mini { padding: 3px 10px; font-size: 0.85em; }
  .vs { text-align: center; font-weight: 700; color: var(--accent); }
  .ver.ruleset { display: block; font-size: 0.72em; opacity: 0.85; word-break: break-all; }
  .sf {
    position: absolute;
    inset: 0;
    z-index: 9;
    height: 100%;
    max-height: 100%;
    background-color: var(--surface);
    background-size: cover;
    background-position: center;
    background-image: linear-gradient(var(--surface), var(--surface)), var(--kitchen);
    color: var(--text);
    display: flex;
    flex-direction: column;
    padding: 8px 12px calc(10px + env(safe-area-inset-bottom));
    box-sizing: border-box;
    overflow: hidden;
  }
  .play {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: 8px;
    position: relative;
  }
  .meters { display: grid; gap: 6px; }
  .meter-label { display: flex; justify-content: space-between; font-size: var(--fs-sm); font-weight: 700; margin-bottom: 2px; }
  .num { font-variant-numeric: tabular-nums; }
  .bar { position: relative; height: 14px; border-radius: 8px; background: var(--surface); border: 1px solid var(--border); overflow: hidden; }
  .bar i { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, var(--accent), var(--success)); }
  .bar.heat i { background: linear-gradient(90deg, var(--surface), var(--accent), var(--danger)); }
  .bar em { position: absolute; top: 0; bottom: 0; width: 2px; background: color-mix(in srgb, var(--foam) 65%, transparent); }
  .meter.row { display: grid; grid-template-columns: auto auto 28px 1fr; gap: 8px; align-items: center; font-size: var(--fs-sm); font-weight: 700; }
  .combo { min-width: 28px; text-align: center; opacity: 0.9; }
  .sf-stage {
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  .prompt {
    margin: 0;
    min-height: 1.35em;
    font-weight: 800;
    font-size: calc(var(--fs) + 1px);
    text-align: center;
  }
  .prompt.add { color: var(--success); }
  .msgslot {
    min-height: 1.4em;
    font-weight: 900;
    font-size: calc(var(--fs) + 6px);
    color: var(--accent);
    text-align: center;
  }
  .msgslot[data-judgement='perfect'],
  .msgslot[data-judgement='extra-hit'] { color: var(--success); }
  .msgslot[data-judgement='good'] { color: var(--accent); }
  .msgslot[data-judgement='miss'],
  .msgslot[data-judgement='extra-miss'] { color: var(--danger); }
  .wok {
    position: relative;
    width: min(86vw, 52dvh, 340px);
    aspect-ratio: 1;
    border-radius: 24px;
    border: 0;
    background: transparent;
    padding: 0;
    flex: none;
    overflow: visible;
  }
  .wok.flash :global(.pan) { box-shadow: 0 0 0 4px var(--accent), 0 14px 30px var(--scrim); }
  .wok.due :global(.pan) { box-shadow: 0 0 0 4px var(--success), 0 14px 30px var(--scrim); }
  .lane {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .approach {
    --rad: calc(var(--rim-r) + (1 - var(--p)) * var(--approach-span));
    position: absolute;
    left: calc(var(--rim-cx) - var(--rad) - var(--approach-stroke) / 2);
    top: calc(var(--rim-cy) - var(--rad) - var(--approach-stroke) / 2);
    width: calc(var(--rad) * 2 + var(--approach-stroke));
    height: calc(var(--rad) * 2 + var(--approach-stroke));
    border-radius: 50%;
    border: var(--approach-stroke) solid color-mix(in srgb, var(--text) 55%, var(--accent));
    opacity: var(--op, calc(0.28 + var(--p) * 0.72));
    box-sizing: border-box;
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--surface) 70%, transparent);
  }
  .approach.ing {
    border-color: var(--success);
    box-shadow: 0 0 10px color-mix(in srgb, var(--success) 55%, transparent);
  }
  .hit-zone {
    position: absolute;
    left: calc(var(--rim-cx) - var(--rim-r) - var(--hit-stroke) / 2);
    top: calc(var(--rim-cy) - var(--rim-r) - var(--hit-stroke) / 2);
    width: calc(var(--rim-r) * 2 + var(--hit-stroke));
    height: calc(var(--rim-r) * 2 + var(--hit-stroke));
    border-radius: 50%;
    border: var(--hit-stroke) solid var(--accent);
    box-sizing: border-box;
    box-shadow:
      0 0 0 3px var(--surface),
      0 0 0 6px color-mix(in srgb, var(--accent) 65%, transparent),
      0 0 18px color-mix(in srgb, var(--accent) 50%, transparent);
    transition: transform 80ms ease-out, box-shadow 80ms ease-out, border-color 80ms ease-out;
  }
  .hit-zone.pulse,
  .wok.pulse .hit-zone {
    transform: scale(1.05);
    box-shadow:
      0 0 0 7px var(--accent),
      0 0 28px color-mix(in srgb, var(--accent) 80%, transparent);
  }
  .hit-zone[data-judgement='perfect'] {
    border-color: var(--success);
    box-shadow: 0 0 0 7px var(--success), 0 0 24px color-mix(in srgb, var(--success) 70%, transparent);
  }
  .hit-zone[data-judgement='good'] {
    border-color: var(--accent);
    box-shadow: 0 0 0 7px var(--accent), 0 0 24px color-mix(in srgb, var(--accent) 70%, transparent);
  }
  .hit-zone[data-judgement='miss'],
  .hit-zone[data-judgement='extra-miss'] {
    border-color: var(--danger);
    box-shadow: 0 0 0 7px var(--danger), 0 0 24px color-mix(in srgb, var(--danger) 70%, transparent);
  }
  .controls {
    display: grid;
    grid-template-columns: 1.25fr 1fr;
    gap: 10px;
    min-height: 64px;
    padding-top: 4px;
  }
  .controls button {
    height: 64px;
    min-height: 64px;
    max-height: 64px;
    border-radius: 16px;
    border: 2px solid var(--border);
    background: var(--chip);
    color: var(--text);
    font-weight: 800;
    font-size: calc(var(--fs) + 2px);
  }
  .play.single { touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
  .wok { touch-action: manipulation; }
  .wok .lane { visibility: hidden; }
  .wok.ready .lane { visibility: visible; }
  .wok.mashing :global(.pan) { box-shadow: 0 0 0 4px var(--success), 0 14px 30px var(--scrim); }
  .mash-band {
    --outer-rad: calc(var(--rim-r) + (1 - var(--outer-p)) * var(--approach-span));
    --inner-rad: calc(var(--rim-r) + (1 - var(--inner-p)) * var(--approach-span));
    position: absolute;
    left: calc(var(--rim-cx) - var(--outer-rad));
    top: calc(var(--rim-cy) - var(--outer-rad));
    width: calc(var(--outer-rad) * 2);
    height: calc(var(--outer-rad) * 2);
    border-radius: 50%;
    pointer-events: none;
    background: color-mix(in srgb, var(--success) 38%, transparent);
    -webkit-mask-image: radial-gradient(circle closest-side at center, transparent calc(var(--inner-rad) / var(--outer-rad) * 100%), var(--text) calc(var(--inner-rad) / var(--outer-rad) * 100%));
    mask-image: radial-gradient(circle closest-side at center, transparent calc(var(--inner-rad) / var(--outer-rad) * 100%), var(--text) calc(var(--inner-rad) / var(--outer-rad) * 100%));
  }
  .mash { position: absolute; left: calc(var(--rim-cx) - var(--rim-r)); top: calc(var(--rim-cy) - var(--rim-r)); width: calc(var(--rim-r) * 2); height: calc(var(--rim-r) * 2); pointer-events: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; }
  .mash-count { position: relative; background: var(--hud); color: var(--text); border: 2px solid var(--success); border-radius: 999px; font-weight: 900; padding: 2px 16px; }
  .mash-gain { position: relative; background: var(--hud); color: var(--success); border-radius: 999px; font-weight: 900; font-size: calc(var(--fs) + 2px); padding: 0 12px; font-variant-numeric: tabular-nums; }
  .mash-count { font-size: calc(var(--fs) + 22px); font-variant-numeric: tabular-nums; line-height: 1.15; animation: mash-pop 120ms ease-out; }
  @keyframes mash-pop { from { transform: scale(1.35); } to { transform: scale(1); } }
  .assist { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; min-height: 64px; padding-top: 4px; }
  .chip { display: flex; align-items: center; justify-content: center; text-align: center; border-radius: 16px; border: 2px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 800; font-size: var(--fs); padding: 6px 10px; opacity: 0.6; }
  .chip.on { opacity: 1; color: var(--accent-ink); background: var(--accent); border-color: var(--accent); }
  .chip-mash.on { background: var(--success); border-color: var(--success); color: var(--surface); }
  .chip-mash.on:not(.go) { animation: chip-soon 420ms ease-in-out infinite alternate; }
  .chip-mash.go { box-shadow: 0 0 0 3px color-mix(in srgb, var(--success) 35%, transparent); }
  @keyframes chip-soon { from { transform: scale(1); } to { transform: scale(1.05); } }
  @media (prefers-reduced-motion: reduce) { .mash-count, .chip-mash.on:not(.go) { animation: none; } }
  .stir { background: var(--accent) !important; color: var(--accent-ink) !important; border-color: var(--accent) !important; }
  .ing:disabled { opacity: 0.4; }
  .ing.due { background: var(--accent); color: var(--accent-ink); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 35%, transparent); }
  .panel {
    margin: auto 0;
    background: var(--surface);
    border: 2px solid var(--border);
    border-radius: 16px;
    padding: 18px;
    text-align: center;
  }
  .howto .line { margin: 0 0 10px; line-height: 1.45; text-align: left; font-weight: 700; }
  .primary {
    display: block;
    width: 100%;
    margin-top: 12px;
    height: 52px;
    border: 0;
    border-radius: 12px;
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 800;
    font-size: var(--fs);
  }
  .ghost {
    display: block;
    width: 100%;
    margin-top: 8px;
    height: 48px;
    background: transparent;
    border: 1px solid var(--border);
    color: var(--text);
    border-radius: 12px;
    font-weight: 700;
  }
</style>
