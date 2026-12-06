<script lang="ts">
  import { t } from '../../lib/i18n';
  import RiverCrossingStage from './RiverCrossingStage.svelte';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="lab" data-testid="lab-river-crossing" aria-label={t('riverCrossing.title')}>
  <LabHeader title={t('riverCrossing.title')} moduleId="river-crossing" {onClose} closeLabel={t('riverCrossing.close')} />
  <div class="body">
    <RiverCrossingStage theme="lab" onExit={onClose} />
  </div>
</section>

<style>
  .lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .body { position: relative; flex: 1; min-height: 0; }
</style>
