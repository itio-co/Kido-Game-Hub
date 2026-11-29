<script lang="ts">
  // Every practice/challenge minigame is mounted through this host. A play is self-contained:
  // "play again" unmounts the game (its timers, listeners and round state go with it) and mounts a new
  // session from scratch under a new key, after the streak screen (if this win counted today) and a splash
  // that doubles as the loading screen.
  import { onDestroy, setContext, tick, type Snippet } from 'svelte';
  import { t } from '../../lib/i18n';
  import { streakSettled } from '../../lib/cloudSync';
  import { beginRoundGate, endRoundGate, playHeldCelebrate } from '../../lib/streakGate';
  import { defaultReady, runNextRound, STREAK_SETTLE_MS, type RoundStep } from './nextRound';
  import { HOST_KEY, type MinigameHostApi } from './host';

  let {
    game,
    label,
    ready,
    children,
  }: {
    game: string;
    label: string;
    /** Ready signal for the next session (data/assets/lazy chunk). Defaults to fonts + two painted frames. */
    ready?: () => unknown;
    children: Snippet<[number]>;
  } = $props();

  let session = $state(1);
  let mounted = $state(true);
  let step = $state<RoundStep | null>(null);
  let alive = true;
  let busy = false;
  let handoff: Record<string, string> = {};
  onDestroy(() => {
    alive = false;
  });

  const api: MinigameHostApi = {
    get relaunch() {
      return session > 1;
    },
    get handoff() {
      return handoff;
    },
    replay(endSession, next) {
      if (busy) return;
      busy = true;
      handoff = { ...(next ?? {}) };
      step = 'settling';
      mounted = false; // tear the finished session down first
      void (async () => {
        await tick();
        try {
          endSession?.();
        } catch {
          /* session data clear is best-effort */
        }
        await runNextRound(
          {
            start: () => {
              session += 1;
              mounted = true;
            },
            ready: ready ?? defaultReady,
            onStep: (s) => {
              step = s === 'start' || s === 'cancelled' ? null : s;
            },
            alive: () => alive,
          },
          {
            settle: () => streakSettled(STREAK_SETTLE_MS),
            celebrate: playHeldCelebrate,
            beginGate: beginRoundGate,
            endGate: endRoundGate,
            wait: (ms) => new Promise((r) => setTimeout(r, ms)),
          },
        );
        busy = false;
      })();
    },
  };
  setContext(HOST_KEY, api);
</script>

<div class="mg-host" data-gameplay="minigame" data-testid="minigame-host" data-game={game} data-session={session} data-step={step ?? 'play'}>
  {#if mounted}
    {#key session}
      {@render children(session)}
    {/key}
  {/if}
  {#if step}
    <div class="mg-splash" data-testid="minigame-splash" data-step={step} role="presentation">
      {#if step === 'splash'}
        <div class="mg-splash-card" role="status" aria-live="polite" aria-busy="true">
          <p class="mg-splash-game">{label}</p>
          <p class="mg-splash-title">{t('minigame.splash.title')}</p>
          <div class="mg-splash-spinner" aria-hidden="true"></div>
          <p class="mg-splash-note">{t('minigame.splash.loading')}</p>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .mg-host { display: contents; }
  .mg-splash {
    position: absolute;
    inset: 0;
    z-index: 37; /* above the game, below the streak screen (38) */
    background: #04131d;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 16px;
    box-sizing: border-box;
  }
  .mg-splash-card {
    width: 100%;
    max-width: 300px;
    text-align: center;
    color: #eaf6ff;
    animation: mg-splash-in 220ms ease-out;
  }
  .mg-splash-game { margin: 0 0 6px; font-size: var(--fs-sm); color: #9fdcf0; letter-spacing: 0.04em; }
  .mg-splash-title { margin: 0 0 18px; font-size: calc(var(--fs) + 6px); font-weight: 800; }
  .mg-splash-note { margin: 14px 0 0; font-size: var(--fs-sm); opacity: 0.8; }
  .mg-splash-spinner {
    width: 34px;
    height: 34px;
    margin: 0 auto;
    border: 3px solid rgba(57, 224, 255, 0.25);
    border-top-color: #39e0ff;
    border-radius: 50%;
    animation: mg-spin 800ms linear infinite;
  }
  @keyframes mg-spin { to { transform: rotate(360deg); } }
  @keyframes mg-splash-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) {
    .mg-splash-card { animation: none; }
    .mg-splash-spinner { animation-duration: 2s; }
  }
</style>
