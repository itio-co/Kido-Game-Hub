<script lang="ts">
  import { t } from '../../lib/i18n';
  import MeawdokuStage from './MeawdokuStage.svelte';
  import { LabHeader } from '../settings';
  import { CompatibilityGate, SCENE_PORTRAIT_PROFILE, type CompatStatus } from '../minigame-core';

  let { onClose }: { onClose: () => void } = $props();

  /** Set by the stage: Back from a board / lesson / result goes to Meawdoku's Lobby; Back from the Lobby leaves the game. */
  let stageBack = $state<(() => void) | undefined>(undefined);
  const exitBack = (): void => (stageBack ?? onClose)();

  /** Portrait only on phones: the shared gate asks to rotate back (no "continue in landscape"). Tablets and desktop are not gated. */
  const compat: CompatStatus = $state({ ok: true, issue: null });
</script>

<section class="mwd-lab" data-testid="lab-meawdoku" data-portrait-ok={compat.ok ? 'yes' : 'no'} aria-label={t('meawdoku.title')}>
  <LabHeader title={t('meawdoku.title')} moduleId="meawdoku" onClose={exitBack} closeLabel={t('meawdoku.close')} />
  <div class="mwd-body">
    <MeawdokuStage onExit={onClose} bind:backHandler={stageBack} paused={!compat.ok} />
  </div>
  <CompatibilityGate profile={SCENE_PORTRAIT_PROFILE} status={compat} onExit={exitBack} allowOrientationBypass={false} />
</section>

<style>
  .mwd-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .mwd-body { position: relative; flex: 1; min-height: 0; }
  /*
   * The Lobby (intro) and result dialogs portal onto .phone above the status bar (z-index 220), which would
   * swallow taps on the top bar Back (←). Let taps on their dimmed backdrop pass through to what is below
   * (the status bar; the board ignores input once the run ended) while the card itself stays tappable.
   * The scrim still covers the whole frame, so the Lobby looks the same.
   */
  :global(.mg-lab-dialog[data-testid="mg-howto-intro"]:has([data-testid="mwd-intro"])),
  :global(.mg-lab-dialog[data-testid="mg-howto-intro"]:has([data-testid="mwd-challenge-intro"])),
  :global(.mg-lab-dialog[data-testid="mg-lab-win"]:has(.mwd-end)) { pointer-events: none; }
  :global(.mg-lab-dialog[data-testid="mg-howto-intro"]:has([data-testid="mwd-intro"]) > .mg-lab-dialog-panel),
  :global(.mg-lab-dialog[data-testid="mg-howto-intro"]:has([data-testid="mwd-challenge-intro"]) > .mg-lab-dialog-panel),
  :global(.mg-lab-dialog[data-testid="mg-lab-win"]:has(.mwd-end) > .mg-lab-dialog-panel) { pointer-events: auto; }
</style>
