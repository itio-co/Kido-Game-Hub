<script lang="ts">
  import { centralShareUrl } from '../share/challengeRoom';
  import { onDestroy, onMount } from 'svelte';
  import { appBase, appStorage } from '../../lib/deployment';
  import { getLocale, t } from '../../lib/i18n';
  import { StartCountdown } from '../minigame-core';
  import { QrFrame, openResultShare } from '../share';
  import {
    LiveRoomClient,
    loadRoomSession,
    saveRoomSession,
    clearRoomSession,
    type RoomConnectionStatus,
    type RoomSnapshot,
  } from '../rooms';
  import { STARTER_DECKS, pickText, type QuizDeck, type QuizDifficulty } from './decks.ts';
  import {
    ANSWER_BADGES,
    createPassPlayRun,
    createSoloRun,
    nextPassTurn,
    nextSoloQuestion,
    passPlayStandings,
    prepareQuestions,
    soloRunFacts,
    startPassTurn,
    submitPassAnswer,
    submitSoloAnswer,
    toRoomQuestions,
    type PassPlayRun,
    type SoloRun,
  } from './engine.ts';
  import { createLiveReporter, finishRun } from './events.ts';
  import { quizDashProfiles, settingsFor, type QuizDashSettings } from './profiles.ts';
  import { rememberQuizDashShare } from './share.ts';
  import type { QuizDashTier } from './ruleSets.ts';

  let { onExit }: { onExit?: () => void } = $props();

  const locale = $derived<'th' | 'en'>(getLocale() === 'en' ? 'en' : 'th');
  const apiBase = $derived(`${appBase()}/api`);

  type Mode = 'solo' | 'live' | 'pass';
  type Screen = 'intro' | 'countdown' | 'solo' | 'solo-result' | 'pass' | 'pass-result' | 'live';

  let screen = $state<Screen>('intro');
  let mode = $state<Mode>('solo');
  let decks = $state<QuizDeck[]>(STARTER_DECKS.map((d) => ({ ...d })));
  let selectedDeckId = $state<string>(STARTER_DECKS[0]?.id ?? '');
  let difficulty = $state<QuizDifficulty | 'all'>('all');
  let selectedProfileId = $state<string>('auto');
  let challengeSeed = $state<number | null>(null);

  // Solo state
  let soloRun = $state<SoloRun | null>(null);
  let soloResult = $state<{ stars: number; tier: QuizDashTier; firstClear: boolean } | null>(null);

  // Question timer (shared by Solo & Pass-and-Play)
  let qStartedAt = $state<number>(0);
  let qRemainingMs = $state<number>(0);
  let qLimitMs = $state<number>(20000);
  let timerHandle: ReturnType<typeof setInterval> | null = null;

  // Pass-and-play state
  let passNames = $state<string[]>([t('quizDash.pass.playerN', { n: 1 }), t('quizDash.pass.playerN', { n: 2 })]);
  let passRun = $state<PassPlayRun | null>(null);

  // Live room state
  let liveTab = $state<'host' | 'join'>('host');
  let joinCode = $state<string>('');
  let joinNickname = $state<string>('');
  let liveError = $state<string>('');
  let liveBusy = $state<boolean>(false);
  let liveJoinUrl = $state<string>('');
  let liveCopied = $state<boolean>(false);
  let roomStatus = $state<RoomConnectionStatus>('idle');
  let roomSnap = $state<RoomSnapshot | null>(null);
  let roomClient: LiveRoomClient | null = null;
  const reportLive = createLiveReporter();
  let liveRemainingMs = $state<number>(0);

  const selectedDeck = $derived(decks.find((d) => d.id === selectedDeckId) ?? decks[0] ?? STARTER_DECKS[0]!);
  const availableProfiles = $derived(quizDashProfiles.list().filter((p) => !p.hidden));
  const resolvedProfile = $derived(
    settingsFor(
      {
        mode: mode === 'live' ? 'live' : 'solo',
        difficulty: difficulty === 'all' ? undefined : difficulty,
      },
      selectedProfileId === 'auto' ? null : selectedProfileId,
    ),
  );

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function startQuestionTimer(limitSec: number, onExpire: () => void) {
    stopTimer();
    qLimitMs = Math.max(1000, limitSec * 1000);
    qStartedAt = Date.now();
    qRemainingMs = qLimitMs;
    timerHandle = setInterval(() => {
      const left = Math.max(0, qLimitMs - (Date.now() - qStartedAt));
      qRemainingMs = left;
      if (left <= 0) {
        stopTimer();
        onExpire();
      }
    }, 80);
  }

  function playerAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    try {
      const token = appStorage.getItem('nesg.playerToken') || appStorage.getItem('nesg.token');
      if (token) headers.authorization = `Bearer ${token}`;
    } catch { /* ignore */ }
    return headers;
  }

  async function fetchDecks() {
    try {
      const res = await fetch(`${apiBase}/quiz-dash/decks`);
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; decks?: QuizDeck[] };
      if (data.ok && Array.isArray(data.decks) && data.decks.length) {
        decks = data.decks;
        if (!decks.some((d) => d.id === selectedDeckId)) selectedDeckId = decks[0].id;
      }
    } catch {
      /* offline: keep STARTER_DECKS */
    }
  }

  function handleStart() {
    if (mode === 'solo') {
      screen = 'countdown';
      return;
    }
    if (mode === 'pass') {
      const run = createPassPlayRun(selectedDeck, resolvedProfile.values, passNames, {
        profileId: resolvedProfile.id,
        difficulty,
      });
      passRun = run;
      screen = 'pass';
      return;
    }
    liveError = '';
    screen = 'live';
  }

  function beginSoloAfterCountdown() {
    const seed = challengeSeed ?? ((Date.now() & 0x7fffffff) || 1);
    challengeSeed = null;
    const run = createSoloRun(selectedDeck, resolvedProfile.values, {
      profileId: resolvedProfile.id,
      difficulty,
      seed,
    });
    soloRun = run;
    soloResult = null;
    screen = 'solo';
    const q = run.questions[0];
    if (q) startQuestionTimer(q.timeSec, () => chooseSoloAnswer(null));
  }

  function chooseSoloAnswer(answerIndex: number | null) {
    if (!soloRun || soloRun.phase !== 'question') return;
    stopTimer();
    const elapsed = Date.now() - qStartedAt;
    soloRun = submitSoloAnswer(soloRun, answerIndex, elapsed);
  }

  function advanceSolo() {
    if (!soloRun) return;
    const next = nextSoloQuestion(soloRun);
    soloRun = next;
    if (next.phase === 'done') {
      const facts = soloRunFacts(next, true);
      soloResult = finishRun(facts, `${next.deckId}:${next.seed}`);
      rememberQuizDashShare({
        deckId: next.deckId,
        difficulty: next.difficulty,
        profileId: next.profileId,
        seed: next.seed,
      });
      screen = 'solo-result';
      return;
    }
    const q = next.questions[next.index];
    if (q) startQuestionTimer(q.timeSec, () => chooseSoloAnswer(null));
  }

  function shareSoloChallenge() {
    if (!soloRun || !soloResult) return;
    void openResultShare({
      module: 'quiz-dash',
      gameLabel: pickText(selectedDeck.title, locale),
      stars: soloResult.stars,
      score: soloRun.score,
      difficulty: soloRun.difficulty,
      isLab: true,
    });
  }

  // Pass-and-Play actions
  function beginPassQuestion() {
    if (!passRun || passRun.phase !== 'handoff') return;
    const next = startPassTurn(passRun);
    passRun = next;
    const q = next.questions[next.questionIndex];
    if (q) startQuestionTimer(q.timeSec, () => choosePassAnswer(null));
  }

  function choosePassAnswer(answerIndex: number | null) {
    if (!passRun || passRun.phase !== 'question') return;
    stopTimer();
    const elapsed = Date.now() - qStartedAt;
    passRun = submitPassAnswer(passRun, answerIndex, elapsed);
  }

  function advancePass() {
    if (!passRun) return;
    const next = nextPassTurn(passRun);
    passRun = next;
    if (next.phase === 'done') {
      const top = passPlayStandings(next)[0];
      if (top) {
        finishRun({
          finished: true,
          mode: 'pass',
          correct: top.correct,
          total: next.questions.length,
          accuracyPct: Math.round((top.correct / Math.max(1, next.questions.length)) * 100),
          score: top.score,
          scorePct: 100,
          bestStreak: top.bestStreak,
          avgAnswerMs: Math.round(top.totalAnswerMs / Math.max(1, next.questions.length)),
          profile: next.profileId,
          deck: next.deckId,
          rank: 1,
          players: next.players.length,
        });
      }
      screen = 'pass-result';
    }
  }

  // Live Room actions
  function connectRoom(wsUrl: string) {
    roomClient?.disconnect();
    roomClient = new LiveRoomClient({
      wsUrl,
      onSnapshot: (snap) => {
        roomSnap = snap;
        reportLive(snap);
        if (snap.phase === 'question' && snap.currentQuestion) {
          liveRemainingMs = Math.max(0, snap.currentQuestion.endsAtMs - Date.now());
        }
      },
      onStatus: (st) => {
        roomStatus = st;
      },
      onError: (code) => {
        liveError = code;
      },
    });
    roomClient.connect();
  }

  async function openLiveRoom() {
    liveError = '';
    liveBusy = true;
    try {
      const cfg: QuizDashSettings = resolvedProfile.values;
      const prepared = prepareQuestions(selectedDeck, cfg, { difficulty });
      const res = await fetch(`${apiBase}/rooms`, {
        method: 'POST',
        headers: playerAuthHeaders(),
        body: JSON.stringify({
          config: {
            game: 'quiz-dash',
            deckId: selectedDeck.id,
            deckTitle: selectedDeck.title,
            profileId: resolvedProfile.id,
            questionTimeSec: cfg.questionTimeSec,
            pointsMode: cfg.pointsMode,
            maxPoints: cfg.maxPoints,
            streakBonus: cfg.streakBonus,
            streakBonusPoints: cfg.streakBonusPoints,
            streakBonusCap: cfg.streakBonusCap,
            showLeaderboard: cfg.showLeaderboard,
            showAnswersOnPlayer: cfg.showAnswersOnPlayer,
            allowLateJoin: cfg.allowLateJoin,
            revealSec: cfg.revealSec,
            autoAdvance: cfg.autoAdvance,
            hostPlays: cfg.hostPlays,
            showExplain: cfg.showExplain,
          },
          questions: toRoomQuestions(prepared),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        hostId?: string;
        hostToken?: string;
        joinUrl?: string;
        wsUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.wsUrl || !data.code) {
        liveError = data.error === 'live_rooms_unavailable' ? t('quizDash.live.offlineNotice') : String(data.error || 'open_failed');
        return;
      }
      liveJoinUrl = data.joinUrl ? await centralShareUrl(data.joinUrl, 'quiz-dash') : '';
      saveRoomSession({
        code: data.code,
        participantId: data.hostId ?? 'host',
        token: data.hostToken ?? '',
        wsUrl: data.wsUrl,
        isHost: true,
      });
      connectRoom(data.wsUrl);
    } catch {
      liveError = t('quizDash.live.offlineNotice');
    } finally {
      liveBusy = false;
    }
  }

  async function joinLiveRoom() {
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    liveError = '';
    liveBusy = true;
    try {
      const saved = loadRoomSession(code);
      const res = await fetch(`${apiBase}/rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        headers: playerAuthHeaders(),
        body: JSON.stringify({
          nickname: joinNickname.trim() || 'Player',
          ...(saved ? { participantId: saved.participantId, token: saved.token } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        participantId?: string;
        token?: string;
        wsUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.wsUrl) {
        liveError = data.error === 'live_rooms_unavailable' ? t('quizDash.live.offlineNotice') : String(data.error || 'join_failed');
        return;
      }
      saveRoomSession({
        code,
        participantId: data.participantId ?? '',
        token: data.token ?? '',
        wsUrl: data.wsUrl,
        isHost: false,
      });
      connectRoom(data.wsUrl);
    } catch {
      liveError = t('quizDash.live.offlineNotice');
    } finally {
      liveBusy = false;
    }
  }

  function leaveLiveRoom() {
    if (roomSnap?.code) clearRoomSession(roomSnap.code);
    roomClient?.disconnect();
    roomClient = null;
    roomSnap = null;
    roomStatus = 'idle';
    liveJoinUrl = '';
  }

  async function copyJoinLink() {
    if (!liveJoinUrl) return;
    try {
      await navigator.clipboard.writeText(liveJoinUrl);
      liveCopied = true;
      setTimeout(() => { liveCopied = false; }, 1800);
    } catch { /* ignore */ }
  }

  function backToIntro() {
    stopTimer();
    leaveLiveRoom();
    soloRun = null;
    passRun = null;
    screen = 'intro';
  }

  onMount(() => {
    void fetchDecks();
    // Parse hash query params (?deck=&diff=&profile=&seed=&room=)
    if (typeof window !== 'undefined') {
      const qIdx = window.location.hash.indexOf('?');
      if (qIdx >= 0) {
        const params = new URLSearchParams(window.location.hash.slice(qIdx + 1));
        const d = params.get('deck');
        const df = params.get('diff');
        const pr = params.get('profile');
        const sd = params.get('seed');
        const rm = params.get('room');
        if (d) selectedDeckId = d;
        if (df === 'easy' || df === 'normal' || df === 'hard' || df === 'all') difficulty = df;
        if (pr) selectedProfileId = pr;
        if (sd && Number.isFinite(Number(sd))) challengeSeed = Number(sd);
        if (rm) {
          mode = 'live';
          liveTab = 'join';
          joinCode = rm.toUpperCase();
          screen = 'live';
        }
      }
    }
    const liveTick = setInterval(() => {
      if (roomSnap?.phase === 'question' && roomSnap.currentQuestion) {
        liveRemainingMs = Math.max(0, roomSnap.currentQuestion.endsAtMs - Date.now());
      }
    }, 150);
    return () => clearInterval(liveTick);
  });

  onDestroy(() => {
    stopTimer();
    roomClient?.disconnect();
  });
</script>

<div class="qd-stage" data-testid="qd-stage">
  {#if screen === 'intro'}
    <div class="qd-card qd-intro" data-testid="qd-intro">
      <p class="qd-howto">{t('quizDash.howto')}</p>

      <div class="qd-group">
        <span class="qd-label">{t('quizDash.mode')}</span>
        <div class="qd-seg">
          <button type="button" class="qd-seg-btn" class:active={mode === 'solo'} onclick={() => { mode = 'solo'; }}>
            {t('quizDash.mode.solo')}
          </button>
          <button type="button" class="qd-seg-btn" class:active={mode === 'live'} onclick={() => { mode = 'live'; }}>
            {t('quizDash.mode.live')}
          </button>
          <button type="button" class="qd-seg-btn" class:active={mode === 'pass'} onclick={() => { mode = 'pass'; }}>
            {t('quizDash.mode.pass')}
          </button>
        </div>
      </div>

      <div class="qd-group">
        <label class="qd-label" for="qd-deck-select">{t('quizDash.deck')}</label>
        <select id="qd-deck-select" class="qd-select" bind:value={selectedDeckId}>
          {#each decks as d}
            <option value={d.id}>{pickText(d.title, locale)} ({d.questions.length})</option>
          {/each}
        </select>
      </div>

      <div class="qd-two">
        <div class="qd-group">
          <label class="qd-label" for="qd-diff-select">{t('quizDash.difficulty')}</label>
          <select id="qd-diff-select" class="qd-select" bind:value={difficulty}>
            <option value="all">{t('quizDash.diff.all')}</option>
            <option value="easy">{t('quizDash.diff.easy')}</option>
            <option value="normal">{t('quizDash.diff.normal')}</option>
            <option value="hard">{t('quizDash.diff.hard')}</option>
          </select>
        </div>

        <div class="qd-group">
          <label class="qd-label" for="qd-prof-select">{t('quizDash.profile')}</label>
          <select id="qd-prof-select" class="qd-select" bind:value={selectedProfileId}>
            <option value="auto">{t('quizDash.profile.auto')} ({resolvedProfile.id})</option>
            {#each availableProfiles as p}
              <option value={p.id}>{typeof p.label === 'string' ? p.label : pickText(p.label, locale) || p.id}</option>
            {/each}
          </select>
        </div>
      </div>

      {#if mode === 'pass'}
        <div class="qd-group">
          <span class="qd-label">{t('quizDash.pass.players')}</span>
          <div class="qd-pass-list">
            {#each passNames as _, idx}
              <div class="qd-pass-row">
                <input
                  type="text"
                  class="qd-input"
                  value={passNames[idx]}
                  maxlength={20}
                  oninput={(e) => {
                    const v = e.currentTarget.value;
                    passNames = passNames.map((n, i) => (i === idx ? v : n));
                  }}
                />
                {#if passNames.length > 2}
                  <button type="button" class="qd-btn qd-btn-sm" onclick={() => { passNames = passNames.filter((_, i) => i !== idx); }}>✕</button>
                {/if}
              </div>
            {/each}
            {#if passNames.length < 6}
              <button type="button" class="qd-btn qd-btn-sm" onclick={() => { passNames = [...passNames, t('quizDash.pass.playerN', { n: passNames.length + 1 })]; }}>
                + {t('quizDash.pass.addPlayer')}
              </button>
            {/if}
          </div>
        </div>
      {/if}

      <div class="qd-meta-bar">
        <span>{Math.min(resolvedProfile.values.questionCount, selectedDeck.questions.length)} Q</span>
        <span>·</span>
        <span>{resolvedProfile.values.questionTimeSec}s</span>
        <span>·</span>
        <span>{resolvedProfile.values.pointsMode}</span>
      </div>

      <button type="button" class="qd-btn qd-btn-primary qd-start" data-testid="qd-start" onclick={handleStart}>
        {t('quizDash.start')}
      </button>
    </div>

  {:else if screen === 'countdown'}
    <div class="qd-countdown-wrap">
      <StartCountdown active={true} onDone={beginSoloAfterCountdown} />
    </div>

  {:else if screen === 'solo' && soloRun}
    {@const q = soloRun.questions[soloRun.index]}
    {@const lastRec = soloRun.phase === 'reveal' ? soloRun.records[soloRun.records.length - 1] : null}
    <div class="qd-play" data-testid="qd-solo-play">
      <header class="qd-hud">
        <span class="qd-hud-pill">{t('quizDash.questionOf', { n: soloRun.index + 1, total: soloRun.questions.length })}</span>
        <span class="qd-hud-pill">{t('quizDash.score')}: <strong>{soloRun.score}</strong></span>
        {#if soloRun.streak >= 2}
          <span class="qd-hud-pill qd-streak">🔥 {t('quizDash.streak', { n: soloRun.streak })}</span>
        {/if}
      </header>

      <div class="qd-timer-track" role="progressbar" aria-valuenow={Math.ceil(qRemainingMs / 1000)} aria-valuemax={Math.ceil(qLimitMs / 1000)}>
        <div class="qd-timer-fill" style={`width:${Math.max(0, Math.min(100, (qRemainingMs / qLimitMs) * 100))}%`}></div>
      </div>

      {#if q}
        <div class="qd-question-card">
          <div class="qd-time-num">{Math.ceil(qRemainingMs / 1000)}s</div>
          <h2 class="qd-prompt" data-testid="qd-prompt">{pickText(q.prompt, locale)}</h2>
        </div>

        <div class="qd-answers" data-testid="qd-answers">
          {#each q.answers as ans, idx}
            {@const badge = ANSWER_BADGES[idx % ANSWER_BADGES.length]}
            {@const isCorrect = soloRun.phase === 'reveal' && idx === q.correctIndex}
            {@const isWrongPick = soloRun.phase === 'reveal' && lastRec?.answerIndex === idx && !lastRec.correct}
            <button
              type="button"
              class={`qd-pad qd-pad-${badge.key}`}
              class:correct={isCorrect}
              class:wrong={isWrongPick}
              class:dim={soloRun.phase === 'reveal' && !isCorrect && !isWrongPick}
              disabled={soloRun.phase !== 'question'}
              data-testid={`qd-answer-${idx}`}
              onclick={() => chooseSoloAnswer(idx)}
            >
              <span class="qd-shape" aria-hidden="true">{badge.shape}</span>
              <span class="qd-ans-text">{pickText(ans.text, locale)}</span>
            </button>
          {/each}
        </div>

        {#if soloRun.phase === 'reveal' && lastRec}
          <div class="qd-reveal-box" data-testid="qd-reveal">
            <div class="qd-reveal-head">
              <strong>
                {#if lastRec.correct}
                  ✓ {t('quizDash.correct')} (+{lastRec.points + lastRec.streakBonus})
                {:else if lastRec.answerIndex === null}
                  ⏱ {t('quizDash.timeout')}
                {:else}
                  ✕ {t('quizDash.wrong')}
                {/if}
              </strong>
            </div>
            {#if soloRun.settings.showExplain && q.explain && pickText(q.explain, locale)}
              <p class="qd-explain">{pickText(q.explain, locale)}</p>
            {/if}
            <button type="button" class="qd-btn qd-btn-primary" data-testid="qd-next" onclick={advanceSolo}>
              {soloRun.index + 1 >= soloRun.questions.length ? t('quizDash.finish') : t('quizDash.next')}
            </button>
          </div>
        {/if}
      {/if}
    </div>

  {:else if screen === 'solo-result' && soloRun && soloResult}
    <div class="qd-card qd-result" data-testid="qd-result">
      <h2>{t('quizDash.result.title')}</h2>
      <div class="qd-stars" aria-label={`${soloResult.stars} stars`}>
        {#each [1, 2, 3] as s}
          <span class="qd-star" class:lit={s <= soloResult.stars}>★</span>
        {/each}
      </div>
      <p class="qd-tier">{t(`quizDash.tier.${soloResult.tier}`)}</p>

      <div class="qd-stat-grid">
        <div class="qd-stat">
          <span>{t('quizDash.score')}</span>
          <strong>{soloRun.score}</strong>
        </div>
        <div class="qd-stat">
          <span>{t('quizDash.result.accuracy')}</span>
          <strong>{t('quizDash.result.correctCount', { correct: soloRun.correct, total: soloRun.questions.length })}</strong>
        </div>
        <div class="qd-stat">
          <span>{t('quizDash.result.bestStreak')}</span>
          <strong>{soloRun.bestStreak}</strong>
        </div>
      </div>

      <div class="qd-result-actions">
        <button type="button" class="qd-btn qd-btn-primary" onclick={() => { screen = 'countdown'; }}>
          {t('quizDash.result.playAgain')}
        </button>
        <button type="button" class="qd-btn" onclick={shareSoloChallenge}>
          {t('quizDash.result.share')}
        </button>
        <button type="button" class="qd-btn" onclick={backToIntro}>
          {t('quizDash.result.back')}
        </button>
      </div>
    </div>

  {:else if screen === 'pass' && passRun}
    {@const curPlayer = passRun.players[passRun.playerIndex]}
    {@const q = passRun.questions[passRun.questionIndex]}
    <div class="qd-play" data-testid="qd-pass-play">
      <header class="qd-hud">
        <span class="qd-hud-pill">{curPlayer?.name}</span>
        <span class="qd-hud-pill">{t('quizDash.questionOf', { n: passRun.questionIndex + 1, total: passRun.questions.length })}</span>
        <span class="qd-hud-pill">{t('quizDash.score')}: <strong>{curPlayer?.score ?? 0}</strong></span>
      </header>

      {#if passRun.phase === 'handoff'}
        <div class="qd-card qd-handoff">
          <h2>{t('quizDash.pass.handoff', { name: curPlayer?.name ?? '' })}</h2>
          <button type="button" class="qd-btn qd-btn-primary" onclick={beginPassQuestion}>{t('quizDash.pass.ready')}</button>
        </div>
      {:else if q}
        <div class="qd-timer-track">
          <div class="qd-timer-fill" style={`width:${Math.max(0, Math.min(100, (qRemainingMs / qLimitMs) * 100))}%`}></div>
        </div>
        <div class="qd-question-card">
          <div class="qd-time-num">{Math.ceil(qRemainingMs / 1000)}s</div>
          <h2 class="qd-prompt">{pickText(q.prompt, locale)}</h2>
        </div>
        <div class="qd-answers">
          {#each q.answers as ans, idx}
            {@const badge = ANSWER_BADGES[idx % ANSWER_BADGES.length]}
            {@const isCorrect = passRun.phase === 'reveal' && idx === q.correctIndex}
            <button
              type="button"
              class={`qd-pad qd-pad-${badge.key}`}
              class:correct={isCorrect}
              disabled={passRun.phase !== 'question'}
              onclick={() => choosePassAnswer(idx)}
            >
              <span class="qd-shape" aria-hidden="true">{badge.shape}</span>
              <span class="qd-ans-text">{pickText(ans.text, locale)}</span>
            </button>
          {/each}
        </div>
        {#if passRun.phase === 'reveal' && passRun.lastAnswer}
          <div class="qd-reveal-box">
            <strong>{passRun.lastAnswer.correct ? `✓ ${t('quizDash.correct')} (+${passRun.lastAnswer.points + passRun.lastAnswer.streakBonus})` : `✕ ${t('quizDash.wrong')}`}</strong>
            <button type="button" class="qd-btn qd-btn-primary" onclick={advancePass}>{t('quizDash.next')}</button>
          </div>
        {/if}
      {/if}
    </div>

  {:else if screen === 'pass-result' && passRun}
    <div class="qd-card qd-result">
      <h2>{t('quizDash.pass.podium')}</h2>
      <ol class="qd-board">
        {#each passPlayStandings(passRun) as p}
          <li>
            <span class="qd-rank">#{p.rank}</span>
            <span class="qd-bname">{p.name}</span>
            <strong>{p.score}</strong>
          </li>
        {/each}
      </ol>
      <div class="qd-result-actions">
        <button type="button" class="qd-btn qd-btn-primary" onclick={backToIntro}>{t('quizDash.result.back')}</button>
      </div>
    </div>

  {:else if screen === 'live'}
    <div class="qd-card qd-live" data-testid="qd-live">
      {#if !roomSnap}
        <div class="qd-seg">
          <button type="button" class="qd-seg-btn" class:active={liveTab === 'host'} onclick={() => { liveTab = 'host'; liveError = ''; }}>
            {t('quizDash.live.hostTab')}
          </button>
          <button type="button" class="qd-seg-btn" class:active={liveTab === 'join'} onclick={() => { liveTab = 'join'; liveError = ''; }}>
            {t('quizDash.live.joinTab')}
          </button>
        </div>

        {#if liveTab === 'host'}
          <div class="qd-group">
            <span class="qd-label">{t('quizDash.deck')}: <strong>{pickText(selectedDeck.title, locale)}</strong></span>
            <span class="qd-label">{t('quizDash.profile')}: <strong>{resolvedProfile.id}</strong></span>
          </div>
          <button type="button" class="qd-btn qd-btn-primary" disabled={liveBusy} onclick={openLiveRoom}>
            {liveBusy ? '…' : t('quizDash.live.openRoom')}
          </button>
        {:else}
          <div class="qd-group">
            <label class="qd-label" for="qd-room-code">{t('quizDash.live.roomCode')}</label>
            <input id="qd-room-code" class="qd-input qd-code-in" type="text" maxlength={8} placeholder="ABC123" bind:value={joinCode} />
          </div>
          <div class="qd-group">
            <label class="qd-label" for="qd-nick">{t('quizDash.live.nickname')}</label>
            <input id="qd-nick" class="qd-input" type="text" maxlength={24} bind:value={joinNickname} />
          </div>
          <button type="button" class="qd-btn qd-btn-primary" disabled={liveBusy || !joinCode.trim()} onclick={joinLiveRoom}>
            {liveBusy ? '…' : t('quizDash.live.join')}
          </button>
        {/if}

        {#if liveError}
          <p class="qd-error" data-testid="qd-live-error">{liveError}</p>
        {/if}

        <button type="button" class="qd-btn" onclick={backToIntro}>{t('quizDash.result.back')}</button>
      {:else}
        <header class="qd-hud">
          <span class="qd-hud-pill">{t('quizDash.live.roomCode')}: <strong>{roomSnap.code}</strong></span>
          <span class="qd-hud-pill">{roomStatus}</span>
        </header>

        {#if roomSnap.phase === 'lobby'}
          {#if roomSnap.selfIsHost && liveJoinUrl}
            <div class="qd-qr-wrap">
              <QrFrame value={liveJoinUrl} size={152} />
              <button type="button" class="qd-btn qd-btn-sm" onclick={copyJoinLink}>
                {liveCopied ? t('quizDash.live.copied') : t('quizDash.live.copyLink')}
              </button>
            </div>
          {/if}
          <p class="qd-label">{t('quizDash.live.waiting', { n: roomSnap.participants.length })}</p>
          <ul class="qd-player-chips">
            {#each roomSnap.participants as p}
              <li class:offline={!p.connected}>{p.nickname}</li>
            {/each}
          </ul>
          {#if roomSnap.selfIsHost}
            <div class="qd-result-actions">
              <button type="button" class="qd-btn qd-btn-primary" onclick={() => roomClient?.send({ type: 'start' })}>
                {t('quizDash.live.startGame')}
              </button>
              <button type="button" class="qd-btn" onclick={() => { roomClient?.send({ type: 'close' }); leaveLiveRoom(); }}>
                {t('quizDash.live.closeRoom')}
              </button>
            </div>
          {:else}
            <p class="qd-muted">{t('quizDash.live.waitingHost')}</p>
          {/if}

        {:else if roomSnap.phase === 'question' && roomSnap.currentQuestion}
          <div class="qd-hud">
            <span class="qd-hud-pill">{t('quizDash.questionOf', { n: roomSnap.currentQuestion.index + 1, total: roomSnap.currentQuestion.total })}</span>
            <span class="qd-hud-pill">{Math.ceil(liveRemainingMs / 1000)}s</span>
            <span class="qd-hud-pill">{t('quizDash.live.answeredCount', { done: roomSnap.answeredCount, total: roomSnap.eligibleCount })}</span>
          </div>
          {#if roomSnap.selfIsHost || roomSnap.config.showAnswersOnPlayer}
            <h2 class="qd-prompt">{pickText(roomSnap.currentQuestion.prompt, locale)}</h2>
          {/if}
          {#if roomSnap.selfAnswered}
            <p class="qd-answered-msg">{t('quizDash.live.answered')}</p>
          {:else if !roomSnap.selfIsHost || roomSnap.config.hostPlays}
            <div class="qd-answers">
              {#each roomSnap.currentQuestion.answers as ans, idx}
                {@const badge = ANSWER_BADGES[idx % ANSWER_BADGES.length]}
                <button
                  type="button"
                  class={`qd-pad qd-pad-${badge.key}`}
                  onclick={() => roomClient?.send({ type: 'answer', questionIndex: roomSnap!.currentQuestion!.index, answerIndex: idx })}
                >
                  <span class="qd-shape" aria-hidden="true">{badge.shape}</span>
                  {#if roomSnap.config.showAnswersOnPlayer || roomSnap.selfIsHost}
                    <span class="qd-ans-text">{pickText(ans.text, locale)}</span>
                  {/if}
                </button>
              {/each}
            </div>
          {/if}
          {#if roomSnap.selfIsHost}
            <button type="button" class="qd-btn" onclick={() => roomClient?.send({ type: 'reveal' })}>
              {t('quizDash.live.reveal')}
            </button>
          {/if}

        {:else if roomSnap.phase === 'reveal' && roomSnap.reveal}
          <div class="qd-reveal-box">
            {#if roomSnap.reveal.self}
              <strong>
                {roomSnap.reveal.self.correct
                  ? `✓ ${t('quizDash.correct')} (+${roomSnap.reveal.self.pointsAwarded + roomSnap.reveal.self.streakBonusAwarded})`
                  : `✕ ${t('quizDash.wrong')}`}
              </strong>
              <span>#{roomSnap.reveal.self.rank} · {roomSnap.reveal.self.totalScore}</span>
            {/if}
            {#if roomSnap.reveal.explain && pickText(roomSnap.reveal.explain, locale)}
              <p class="qd-explain">{pickText(roomSnap.reveal.explain, locale)}</p>
            {/if}
            {#if roomSnap.selfIsHost}
              <button type="button" class="qd-btn qd-btn-primary" onclick={() => roomClient?.send({ type: 'next' })}>
                {t('quizDash.next')}
              </button>
            {/if}
          </div>

        {:else if (roomSnap.phase === 'board' || roomSnap.phase === 'podium') && roomSnap.reveal}
          <h2>{roomSnap.phase === 'podium' ? t('quizDash.live.podium') : t('quizDash.live.leaderboard')}</h2>
          <ol class="qd-board">
            {#each roomSnap.reveal.leaderboard.slice(0, roomSnap.phase === 'podium' ? 30 : 5) as p}
              <li>
                <span class="qd-rank">#{p.rank}</span>
                <span class="qd-bname">{p.nickname}</span>
                <strong>{p.score}</strong>
              </li>
            {/each}
          </ol>
          {#if roomSnap.selfIsHost}
            <div class="qd-result-actions">
              {#if roomSnap.phase === 'board'}
                <button type="button" class="qd-btn qd-btn-primary" onclick={() => roomClient?.send({ type: 'next' })}>
                  {t('quizDash.next')}
                </button>
              {:else}
                <button type="button" class="qd-btn qd-btn-primary" onclick={() => roomClient?.send({ type: 'restart' })}>
                  {t('quizDash.live.playAgain')}
                </button>
                <button type="button" class="qd-btn" onclick={() => { roomClient?.send({ type: 'close' }); leaveLiveRoom(); }}>
                  {t('quizDash.live.closeRoom')}
                </button>
              {/if}
            </div>
          {/if}
        {:else if roomSnap.phase === 'closed'}
          <p class="qd-muted">{t('quizDash.live.closeRoom')}</p>
          <button type="button" class="qd-btn" onclick={backToIntro}>{t('quizDash.result.back')}</button>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .qd-stage {
    width: 100%;
    max-width: 720px;
    margin: 0 auto;
    padding: 0.9rem;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    color: var(--text);
  }
  .qd-card {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    box-sizing: border-box;
  }
  .qd-howto { margin: 0; font-size: 0.95rem; line-height: 1.45; opacity: 0.92; }
  .qd-group { display: flex; flex-direction: column; gap: 0.35rem; }
  .qd-label { font-size: 0.85rem; font-weight: 600; opacity: 0.85; }
  .qd-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.4rem; }
  .qd-seg-btn {
    padding: 0.55rem 0.4rem; border-radius: 10px; border: 1px solid var(--line);
    background: var(--surface); color: inherit; font: inherit; font-weight: 600; font-size: 0.88rem; cursor: pointer;
  }
  .qd-seg-btn.active { background: var(--accent); color: var(--foam); border-color: transparent; }
  .qd-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.65rem; }
  .qd-select, .qd-input {
    width: 100%; box-sizing: border-box; padding: 0.55rem 0.65rem; border-radius: 10px;
    border: 1px solid var(--line); background: var(--surface); color: inherit; font: inherit;
  }
  .qd-code-in { text-transform: uppercase; letter-spacing: 0.14em; font-weight: 700; text-align: center; font-size: 1.1rem; }
  .qd-meta-bar { display: flex; gap: 0.5rem; justify-content: center; font-size: 0.85rem; opacity: 0.8; }
  .qd-btn {
    padding: 0.65rem 1rem; border-radius: 12px; border: 1px solid var(--line);
    background: var(--surface); color: inherit; font: inherit; font-weight: 700; cursor: pointer;
  }
  .qd-btn-sm { padding: 0.35rem 0.65rem; font-size: 0.85rem; }
  .qd-btn-primary { background: var(--accent); color: var(--foam); border-color: transparent; }
  .qd-btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .qd-start { width: 100%; font-size: 1.05rem; padding: 0.8rem; }
  .qd-countdown-wrap { min-height: 260px; display: flex; align-items: center; justify-content: center; }

  .qd-play { display: flex; flex-direction: column; gap: 0.75rem; }
  .qd-hud { display: flex; flex-wrap: wrap; gap: 0.45rem; justify-content: space-between; align-items: center; }
  .qd-hud-pill {
    padding: 0.3rem 0.65rem; border-radius: 999px; font-size: 0.85rem;
    background: var(--chip); border: 1px solid var(--line);
  }
  .qd-streak { font-weight: 700; color: var(--accent); }
  .qd-timer-track { width: 100%; height: 8px; border-radius: 999px; background: var(--chip); overflow: hidden; }
  .qd-timer-fill { height: 100%; background: var(--accent); transition: width 80ms linear; }
  .qd-question-card {
    background: var(--panel); border: 1px solid var(--line);
    border-radius: 16px; padding: 1rem; text-align: center;
  }
  .qd-time-num { font-size: 0.85rem; font-weight: 700; opacity: 0.75; margin-bottom: 0.35rem; }
  .qd-prompt { margin: 0; font-size: clamp(1.05rem, 3.8vw, 1.35rem); line-height: 1.4; }

  .qd-answers { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.65rem; }
  .qd-pad {
    min-height: 76px; padding: 0.75rem; border-radius: 14px; border: 2px solid transparent;
    color: var(--foam); font: inherit; font-weight: 700; cursor: pointer;
    display: flex; align-items: center; gap: 0.55rem; text-align: left;
    transition: transform 0.12s ease, opacity 0.15s ease, box-shadow 0.15s ease;
  }
  .qd-pad:active:not(:disabled) { transform: scale(0.98); }
  .qd-pad-lotus { background: var(--danger); }
  .qd-pad-lantern { background: var(--cyan); color: var(--foam); }
  .qd-pad-star { background: var(--success); }
  .qd-pad-leaf { background: var(--accent); }
  .qd-pad.correct { outline: 3px solid var(--success); outline-offset: 2px; border-color: var(--foam); }
  .qd-pad.wrong { opacity: 0.75; border-color: var(--danger); }
  .qd-pad.dim { opacity: 0.42; }
  .qd-shape { font-size: 1.25rem; flex: 0 0 auto; }
  .qd-ans-text { font-size: 0.95rem; line-height: 1.3; word-break: break-word; }

  .qd-reveal-box {
    background: var(--panel); border: 1px solid var(--line);
    border-radius: 14px; padding: 0.85rem; display: flex; flex-direction: column; gap: 0.55rem; align-items: center; text-align: center;
  }
  .qd-explain { margin: 0; font-size: 0.9rem; opacity: 0.88; }

  .qd-result { align-items: center; text-align: center; }
  .qd-result h2 { margin: 0; }
  .qd-stars { display: flex; gap: 0.35rem; font-size: 2rem; }
  .qd-star { opacity: 0.25; }
  .qd-star.lit { opacity: 1; color: var(--accent); }
  .qd-tier { margin: 0; font-size: 1.1rem; font-weight: 700; }
  .qd-stat-grid { width: 100%; display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.5rem; }
  .qd-stat {
    padding: 0.6rem 0.4rem; border-radius: 12px; background: var(--surface);
    border: 1px solid var(--line); display: flex; flex-direction: column; gap: 0.2rem;
  }
  .qd-stat span { font-size: 0.78rem; opacity: 0.78; }
  .qd-stat strong { font-size: 1.05rem; }
  .qd-result-actions { display: flex; flex-wrap: wrap; gap: 0.55rem; justify-content: center; width: 100%; }

  .qd-pass-list { display: flex; flex-direction: column; gap: 0.45rem; }
  .qd-pass-row { display: flex; gap: 0.4rem; align-items: center; }
  .qd-handoff { align-items: center; text-align: center; padding: 1.5rem 1rem; }

  .qd-qr-wrap { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; }
  .qd-player-chips { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .qd-player-chips li {
    padding: 0.3rem 0.65rem; border-radius: 999px; font-size: 0.85rem;
    background: var(--surface); border: 1px solid var(--line);
  }
  .qd-player-chips li.offline { opacity: 0.45; }
  .qd-board { list-style: none; margin: 0; padding: 0; width: 100%; display: flex; flex-direction: column; gap: 0.4rem; }
  .qd-board li {
    display: flex; align-items: center; gap: 0.6rem; padding: 0.55rem 0.75rem; border-radius: 10px;
    background: var(--surface); border: 1px solid var(--line);
  }
  .qd-rank { font-weight: 700; min-width: 2rem; }
  .qd-bname { flex: 1; text-align: left; }
  .qd-error { margin: 0; padding: 0.6rem 0.75rem; border-radius: 10px; background: var(--chip); color: var(--danger); font-size: 0.88rem; }
  .qd-answered-msg { text-align: center; font-weight: 700; padding: 1rem 0; }
  .qd-muted { opacity: 0.75; text-align: center; }
</style>
