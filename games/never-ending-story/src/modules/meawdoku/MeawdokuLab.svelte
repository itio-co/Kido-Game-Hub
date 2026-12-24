<script lang="ts">
  import { t } from '../../lib/i18n';
  import MeawdokuStage from './MeawdokuStage.svelte';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="mwd-lab" data-testid="lab-meawdoku" aria-label={t('meawdoku.title')}>
  <LabHeader title={t('meawdoku.title')} moduleId="meawdoku" {onClose} closeLabel={t('meawdoku.close')} />
  <div class="mwd-body">
    <MeawdokuStage onExit={onClose} />
  </div>
</section>

<style>
  .mwd-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .mwd-body { position: relative; flex: 1; min-height: 0; }
</style>
