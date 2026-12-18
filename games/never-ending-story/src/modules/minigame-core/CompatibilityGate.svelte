<script lang="ts">
  /**
   * Enforces a minigame compatibility profile: overlay, optional orientation lock, and status for pause.
   * Games declare the profile; this shell stays generic. Orientation is mobile-only; the player can
   * continue in the current orientation for this session or exit via the same path as back.
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import { t } from '../../lib/i18n';
  import { currentTags } from '../../lib/scoreTags';
  import {
    issueAfterBypass,
    orientationAppliesTo,
    orientationBypassActive,
    orientationOf,
    primaryIssue,
    resolveProfile,
    createOrientationLockSession,
    currentDisplayMode,
    type CompatEnv,
    type CompatibilityIssue,
    type CompatibilityProfile,
  } from './compatibility';
  import type { CompatStatus } from './host';

  let {
    profile,
    status,
    onExit,
    allowOrientationBypass = true,
  }: {
    profile?: CompatibilityProfile;
    /** Shared $state box so the host and the game can pause when `ok` is false. */
    status: CompatStatus;
    /** Same exit path as the game's back button (hub / practice / previous screen). */
    onExit?: () => void;
    /**
     * When false, an orientation mismatch cannot be dismissed (portrait-only surfaces such as Streak).
     * A bypass remembered on another surface is kept and applies again when this turns back on.
     */
    allowOrientationBypass?: boolean;
  } = $props();

  let scrim = $state<HTMLDivElement | undefined>(undefined);
  const orientationLock = createOrientationLockSession();
  /** Once set, an orientation mismatch stays dismissed until the required orientation is met or this session ends. */
  let bypassOrientation = $state(false);
  const resolved = $derived(resolveProfile(profile));

  function env(): CompatEnv {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const mq = window.matchMedia?.('(orientation: portrait)');
    return {
      orientation: mq ? (mq.matches ? 'portrait' : 'landscape') : orientationOf(width, height),
      width,
      height,
      device: currentTags().device_type,
      touch: navigator.maxTouchPoints > 0 || 'ontouchstart' in window,
    };
  }

  function apply(issue: CompatibilityIssue | null): void {
    status.ok = issue === null;
    status.issue = issue;
  }

  function sync(): void {
    const raw = primaryIssue(profile, env());
    if (raw?.kind !== 'orientation') bypassOrientation = false;
    apply(issueAfterBypass(raw, orientationBypassActive(allowOrientationBypass, bypassOrientation)));
  }

  async function tryLock(): Promise<void> {
    if (!orientationAppliesTo(currentTags().device_type)) return;
    const mode = currentDisplayMode();
    if (resolved.orientationLock && resolved.orientation !== 'any') {
      const applied = await orientationLock.tryLock(resolved.orientation, mode);
      if (!applied) await orientationLock.ensureFree(mode);
      return;
    }
    await orientationLock.ensureFree(mode);
  }

  function continueAnyway(event?: Event): void {
    event?.stopPropagation();
    bypassOrientation = true;
    apply(issueAfterBypass(primaryIssue(profile, env()), orientationBypassActive(allowOrientationBypass, true)));
  }

  function exit(event?: Event): void {
    event?.stopPropagation();
    onExit?.();
  }

  onMount(() => {
    sync();
    void tryLock();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    const mq = window.matchMedia?.('(orientation: portrait)');
    mq?.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      mq?.removeEventListener?.('change', sync);
    };
  });

  onDestroy(() => {
    orientationLock.release();
    apply(null);
  });

  $effect(() => {
    const node = scrim;
    if (!node) return;
    const host = document.querySelector('.phone');
    if (host && node.parentElement !== host) host.appendChild(node);
    node.focus();
    return () => {
      node.remove();
    };
  });

  $effect(() => {
    void profile;
    void allowOrientationBypass;
    void tick();
    if (typeof window !== 'undefined') sync();
  });

  function title(issue: CompatibilityIssue): string {
    if (issue.kind === 'orientation') return t('minigame.compat.title.orientation');
    if (issue.kind === 'viewport') return t('minigame.compat.title.viewport');
    if (issue.kind === 'device') return t('minigame.compat.title.device');
    return t('minigame.compat.title.input');
  }

  function detail(issue: CompatibilityIssue): string {
    if (issue.kind === 'orientation') {
      return issue.need === 'landscape' ? t('minigame.compat.rotateLandscape') : t('minigame.compat.rotatePortrait');
    }
    if (issue.kind === 'viewport') return t('minigame.compat.viewport');
    if (issue.kind === 'device') return t('minigame.compat.device');
    return issue.missing.includes('touch') ? t('minigame.compat.inputTouch') : t('minigame.compat.inputKeyboard');
  }
</script>

{#if status.issue}
  <div
    bind:this={scrim}
    class="compat"
    data-testid="minigame-compat-overlay"
    data-issue={status.issue.kind}
    data-need={status.issue.kind === 'orientation' ? status.issue.need : undefined}
    data-allow-continue={allowOrientationBypass ? '1' : '0'}
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="minigame-compat-title"
    aria-describedby="minigame-compat-detail"
    tabindex="-1"
    onclick={() => void tryLock()}
    onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void tryLock(); } }}
  >
    {#if status.issue.kind === 'orientation'}
      <div class="icon" aria-hidden="true">
          <svg viewBox="0 0 128 128">
          <defs>
            <linearGradient id="mg-compat-g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="var(--accent)" />
              <stop offset="1" stop-color="var(--accent)" />
            </linearGradient>
          </defs>
          {#if status.issue.need === 'landscape'}
            <g transform="rotate(-22 64 64)">
              <rect x="40" y="18" width="48" height="92" rx="8" fill="none" stroke="url(#mg-compat-g)" stroke-width="4" />
              <circle cx="64" cy="100" r="3.5" fill="var(--accent)" />
              <rect x="56" y="24" width="16" height="3" rx="1.5" fill="var(--accent)" />
            </g>
            <path d="M98 42c12 8 16 24 10 38" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" />
            <path d="M104 76 l12 -2 -6 12" fill="var(--accent)" />
          {:else}
            <g transform="rotate(68 64 64)">
              <rect x="40" y="18" width="48" height="92" rx="8" fill="none" stroke="url(#mg-compat-g)" stroke-width="4" />
              <circle cx="64" cy="100" r="3.5" fill="var(--accent)" />
              <rect x="56" y="24" width="16" height="3" rx="1.5" fill="var(--accent)" />
            </g>
            <path d="M30 86c-12 -8 -16 -24 -10 -38" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" />
            <path d="M24 52 l-12 2 6 -12" fill="var(--accent)" />
          {/if}
        </svg>
      </div>
    {/if}
    <h2 id="minigame-compat-title">{title(status.issue)}</h2>
    <p id="minigame-compat-detail">{detail(status.issue)}</p>
    {#if status.issue.kind === 'orientation'}
      <p class="hint">{t('minigame.compat.paused')}</p>
      <div class="actions">
        {#if allowOrientationBypass}
          <button
            type="button"
            class="go"
            data-testid="minigame-compat-continue"
            onclick={continueAnyway}
            onkeydown={(e) => e.stopPropagation()}
          >
            {status.issue.need === 'landscape' ? t('minigame.compat.continuePortrait') : t('minigame.compat.continueLandscape')}
          </button>
        {/if}
        {#if onExit}
          <button type="button" class="ghost" data-testid="minigame-compat-exit" onclick={exit} onkeydown={(e) => e.stopPropagation()}>
            {t('minigame.compat.exit')}
          </button>
        {/if}
      </div>
    {:else if onExit}
      <div class="actions">
        <button type="button" class="ghost" data-testid="minigame-compat-exit" onclick={exit} onkeydown={(e) => e.stopPropagation()}>
          {t('minigame.compat.exit')}
        </button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .compat {
    position: absolute;
    inset: 0;
    z-index: 50; /* above win (36), splash (37), streak (38) */
    background: var(--surface);
    display: flex;
    flex-direction: column;
    align-items: center;
    /* safe center: when the 9:16 frame is short (phone landscape) content starts at the top and scrolls
       instead of shrinking wrapped Thai lines onto each other. */
    justify-content: safe center;
    gap: 0;
    padding: 32px 28px;
    overflow-y: auto;
    overscroll-behavior: contain;
    text-align: center;
    color: var(--text);
    box-sizing: border-box;
  }
  .icon { width: 128px; height: 128px; margin: 0 0 22px; flex: 0 0 auto; }
  .icon svg { display: block; width: 100%; height: 100%; }
  h2, p, .actions { flex: 0 0 auto; }
  h2 {
    margin: 0 0 10px;
    max-width: 100%;
    /* 8.2cqi keeps "กรุณาหมุนจอ" on one line inside the narrow 9:16 frame (landscape phone). */
    font-size: min(calc(var(--fs) + 10px), 8.2cqi);
    font-weight: 800;
    line-height: 1.45;
  }
  p { margin: 0; font-size: var(--fs); line-height: 1.5; color: var(--text-muted); max-width: min(280px, 100%); }
  .hint { margin-top: 18px; font-size: var(--fs-sm); color: var(--text-muted); }
  .actions {
    margin-top: 22px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: min(100%, 280px);
  }
  /* Landscape phone: the art-ratio frame is ~220px wide and ~390px tall, so the title would wrap
     one character onto the next line and the column would overflow. Shrink the icon and type so
     the rotate title stays one readable line and the actions stay on screen. */
  @media (max-height: 520px) {
    .compat { padding: 16px 12px; }
    .icon { width: 72px; height: 72px; margin: 0 0 12px; }
    h2 { margin-bottom: 8px; font-size: min(18px, 7.6cqi); white-space: nowrap; }
    .hint { margin-top: 12px; }
    .actions { margin-top: 14px; }
  }
  .go, .ghost {
    border-radius: 10px;
    font-weight: 700;
    width: 100%;
  }
  .go {
    min-height: 48px;
    padding: 10px 16px;
    border: 1px solid var(--border);
    background: var(--chip);
    color: var(--text);
    font-size: var(--fs);
  }
  .ghost {
    min-height: 40px;
    width: auto;
    min-width: 7.5em;
    padding: 6px 16px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    background: transparent;
    color: var(--text-muted);
    font-size: var(--fs-sm);
    font-weight: 600;
  }
</style>
