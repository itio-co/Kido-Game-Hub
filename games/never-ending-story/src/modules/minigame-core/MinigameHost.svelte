<script lang="ts">
  // Every practice/challenge minigame is mounted through this host. A play is self-contained:
  // "play again" unmounts the game (its timers, listeners and round state go with it) and mounts a new
  // session from scratch under a new key, after the streak screen (if this win counted today) and a splash
  // that doubles as the loading screen.
  import { getContext, onDestroy, setContext, tick, type Snippet } from 'svelte';
  import { t } from '../../lib/i18n';
  import { streakSettled } from '../../lib/cloudSync';
  import { beginRoundGate, endRoundGate, playHeldCelebrate } from '../../lib/streakGate';
  import { defaultReady, runNextRound, STREAK_SETTLE_MS, type RoundStep } from './nextRound';
  import { COMPAT_KEY, HOST_KEY, STATUS_BAR_KEY, type CompatStatus, type MetroControl, type MinigameHostApi, type PlayMeta, type StatusBarApi } from './host';
  import { type CompatibilityProfile } from './compatibility';
  import { profileFor } from './define';
  import CompatibilityGate from './CompatibilityGate.svelte';
  import GameStatusBar from './GameStatusBar.svelte';
  import GamePlayHeader from './GamePlayHeader.svelte';
  import MinigameSettingsSheet from './MinigameSettingsSheet.svelte';

  let {
    game,
    label,
    ready,
    compatibility,
    onExit,
    embedded = false,
    children,
  }: {
    game: string;
    label: string;
    /** Ready signal for the next session (data/assets/lazy chunk). Defaults to fonts + two painted frames. */
    ready?: () => unknown;
    /** Overrides the profile registered on `defineMinigame`. */
    compatibility?: CompatibilityProfile;
    /** Same exit path the game's back button uses; offered on the compatibility overlay. */
    onExit?: () => void;
    /**
     * Embedded form (lab games, case puzzles): the game keeps its own layout, chrome and replay. The host only
     * mounts it through the core, with no box of its own.
     */
    embedded?: boolean;
    children: Snippet<[number]>;
  } = $props();

  const profile = $derived(compatibility ?? profileFor(game));
  const compat: CompatStatus = $state({ ok: true, issue: null });

  let session = $state(1);
  let mounted = $state(true);
  let step = $state<RoundStep | null>(null);
  let alive = true;
  let busy = false;
  let handoff: Record<string, string> = {};
  let timer = $state<string | null>(null);
  let metronome = $state<MetroControl | null>(null);
  let detail = $state<string | null>(null);
  let playMeta = $state<PlayMeta | null>(null);
  let settingsOpen = $state(false);
  let backOverride = $state<(() => void) | null>(null);
  let titleOverride = $state<string | null>(null);
  onDestroy(() => {
    alive = false;
  });

  const parentBar = getContext<StatusBarApi | undefined>(STATUS_BAR_KEY);
  // svelte-ignore state_referenced_locally
  const inline = embedded;
  const ownsBar = !parentBar && !inline;
  const localBar: StatusBarApi = {
    setTimer(label) { timer = label; },
    setMetronome(ctrl) { metronome = ctrl; },
    setDetail(text) { detail = text; },
    setBack(fn) { backOverride = fn; },
    setTitle(text) { titleOverride = text; },
    setMeta(next) { playMeta = next; },
  };
  const statusBar = parentBar ?? localBar;
  if (ownsBar) setContext(STATUS_BAR_KEY, localBar);

  $effect(() => {
    if (!parentBar || inline) return;
    return () => {
      parentBar.setTimer(null);
      parentBar.setMetronome(null);
      parentBar.setDetail(null);
      parentBar.setBack(null);
      parentBar.setTitle(null);
      parentBar.setMeta(null);
    };
  });

  const api: MinigameHostApi = {
    get compatible() {
      return compat.ok;
    },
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
  if (!inline) {
    setContext(HOST_KEY, api);
    setContext(COMPAT_KEY, compat);
  }
</script>

{#if inline}
<div class="mg-embed" data-testid="minigame-host" data-embedded="1" data-game={game} data-session={session} data-step="play" data-compatible="1">
  {@render children(session)}
</div>
{:else}
<div class="mg-host" class:app-chrome={!ownsBar} data-gameplay="minigame" data-testid="minigame-host" data-game={game} data-session={session} data-step={step ?? 'play'} data-compatible={compat.ok ? '1' : '0'}>
  {#if ownsBar}
    <GameStatusBar
      title={titleOverride ?? label}
      onBack={() => (backOverride ?? onExit)?.()}
      onSettings={() => (settingsOpen = true)}
    />
    <GamePlayHeader {timer} meta={playMeta} />
  {/if}
  <div class="mg-body">
  {#if mounted}
    {#key session}
      {@render children(session)}
    {/key}
  {/if}
  </div>
  {#key session}
    <CompatibilityGate {profile} status={compat} {onExit} />
  {/key}
  {#if ownsBar}
    <MinigameSettingsSheet
      open={settingsOpen}
      {metronome}
      {detail}
      onClose={() => (settingsOpen = false)}
    />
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
{/if}

<style>
  .mg-embed { display: contents; }
  .mg-host {
    position: absolute;
    inset: 0;
    z-index: 9;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--surface);
    color: var(--text);
  }
  .mg-host.app-chrome {
    top: var(--app-status-h, calc(48px + env(safe-area-inset-top, 0px)));
  }
  .mg-body {
    flex: 1;
    min-height: 0;
    position: relative;
    overflow: hidden;
  }
  .mg-splash {
    position: absolute;
    inset: 0;
    z-index: 37; /* above the game, below the streak screen (38) */
    background: var(--surface);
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
    color: var(--text);
    animation: mg-splash-in 220ms ease-out;
  }
  .mg-splash-game { margin: 0 0 6px; font-size: var(--fs-sm); color: var(--text-muted); letter-spacing: 0.04em; }
  .mg-splash-title { margin: 0 0 18px; font-size: calc(var(--fs) + 6px); font-weight: 800; }
  .mg-splash-note { margin: 14px 0 0; font-size: var(--fs-sm); opacity: 0.8; }
  .mg-splash-spinner {
    width: 34px;
    height: 34px;
    margin: 0 auto;
    border: 3px solid color-mix(in srgb, var(--accent) 25%, transparent);
    border-top-color: var(--border);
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
