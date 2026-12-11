<script lang="ts">
  import { t } from '../../lib/i18n';
  import KnotUntangleStage from './KnotUntangleStage.svelte';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="ku-lab" data-testid="lab-knot-untangle" aria-label={t('knotUntangle.title')}>
  <LabHeader title={t('knotUntangle.title')} moduleId="knot-untangle" {onClose} closeLabel={t('knotUntangle.close')} />
  <div class="ku-body">
    <KnotUntangleStage theme="lab" onExit={onClose} />
  </div>
</section>

<style>
  .ku-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .ku-body { position: relative; flex: 1; min-height: 0; }
</style>
