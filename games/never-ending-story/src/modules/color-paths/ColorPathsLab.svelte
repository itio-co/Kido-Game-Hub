<script lang="ts">
  import { t } from '../../lib/i18n';
  import { LabHeader } from '../settings';
  import ColorPathsStage from './ColorPathsStage.svelte';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="cp-lab" data-testid="lab-color-paths" aria-label={t('colorPaths.title')}>
  <LabHeader title={t('colorPaths.title')} moduleId="color-paths" {onClose} closeLabel={t('colorPaths.close')} />
  <div class="cp-body">
    <ColorPathsStage theme="lab" onExit={onClose} />
  </div>
</section>

<style>
  .cp-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .cp-body { position: relative; flex: 1; min-height: 0; }
</style>
