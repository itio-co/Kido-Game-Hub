<script lang="ts">
  import { t } from '../../lib/i18n';
  import LanternShadowStage from './LanternShadowStage.svelte';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="lab" data-testid="lab-lantern-shadow" aria-label={t('lanternShadow.title')}>
  <LabHeader title={t('lanternShadow.title')} moduleId="lantern-shadow" {onClose} closeLabel={t('lanternShadow.close')} />
  <div class="body">
    <LanternShadowStage theme="lab" onExit={onClose} />
  </div>
</section>

<style>
  .lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .body { position: relative; flex: 1; min-height: 0; }
</style>
