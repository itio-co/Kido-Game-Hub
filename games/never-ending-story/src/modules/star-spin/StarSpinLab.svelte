<script lang="ts">
  import { t } from '../../lib/i18n';
  import { LabHeader } from '../settings';
  import StarSpinStage from './StarSpinStage.svelte';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="ssp-lab" data-testid="lab-star-spin" aria-label={t('starSpin.title')}>
  <LabHeader title={t('starSpin.title')} moduleId="star-spin" {onClose} closeLabel={t('starSpin.close')} />
  <div class="ssp-body">
    <StarSpinStage onExit={onClose} />
  </div>
</section>

<style>
  .ssp-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .ssp-body { position: relative; flex: 1; min-height: 0; }
</style>
