<script lang="ts">
  import { t } from '../../lib/i18n';
  import StirfryGrandmaStage from './StirfryGrandmaStage.svelte';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="sfg-lab" data-testid="lab-stirfry-grandma" aria-label={t('stirfryGrandma.title')}>
  <LabHeader title={t('stirfryGrandma.title')} moduleId="stirfry-grandma" {onClose} closeLabel={t('stirfryGrandma.close')} />
  <div class="sfg-body">
    <StirfryGrandmaStage theme="lab" onExit={onClose} />
  </div>
</section>

<style>
  .sfg-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .sfg-body { position: relative; flex: 1; min-height: 0; }
</style>
