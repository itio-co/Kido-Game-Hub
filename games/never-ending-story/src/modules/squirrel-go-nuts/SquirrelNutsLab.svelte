<script lang="ts">
  import { t } from '../../lib/i18n';
  import { LabHeader } from '../settings';
  import SquirrelNutsStage from './SquirrelNutsStage.svelte';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="sq-lab" data-testid="lab-squirrel-go-nuts" aria-label={t('squirrelNuts.title')}>
  <LabHeader title={t('squirrelNuts.title')} moduleId="squirrel-go-nuts" {onClose} closeLabel={t('squirrelNuts.close')} />
  <div class="sq-body">
    <SquirrelNutsStage theme="lab" onExit={onClose} />
  </div>
</section>

<style>
  .sq-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .sq-body { position: relative; flex: 1; min-height: 0; }
</style>
