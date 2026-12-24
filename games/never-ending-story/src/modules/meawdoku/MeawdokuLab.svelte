<script lang="ts">
  import { t } from '../../lib/i18n';
  import MeawdokuStage from './MeawdokuStage.svelte';
  import { LabHeader } from '../settings';
  import { CompatibilityGate, SCENE_PORTRAIT_PROFILE, type CompatStatus } from '../minigame-core';

  let { onClose }: { onClose: () => void } = $props();

  /** Portrait only on phones: the shared gate asks to rotate back (no "continue in landscape"). Tablets and desktop are not gated. */
  const compat: CompatStatus = $state({ ok: true, issue: null });
</script>

<section class="mwd-lab" data-testid="lab-meawdoku" data-portrait-ok={compat.ok ? 'yes' : 'no'} aria-label={t('meawdoku.title')}>
  <LabHeader title={t('meawdoku.title')} moduleId="meawdoku" {onClose} closeLabel={t('meawdoku.close')} />
  <div class="mwd-body">
    <MeawdokuStage onExit={onClose} paused={!compat.ok} />
  </div>
  <CompatibilityGate profile={SCENE_PORTRAIT_PROFILE} status={compat} onExit={onClose} allowOrientationBypass={false} />
</section>

<style>
  .mwd-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .mwd-body { position: relative; flex: 1; min-height: 0; }
</style>
