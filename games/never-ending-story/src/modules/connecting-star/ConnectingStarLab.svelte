<script lang="ts">
  import { t } from '../../lib/i18n';
  import ConnectingStarStage from './ConnectingStarStage.svelte';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="lab" data-testid="lab-connecting-star" aria-label={t('connectingStar.title')}>
  <LabHeader title={t('connectingStar.title')} moduleId="connecting-star" {onClose} closeLabel={t('connectingStar.close')} />
  <div class="body">
    <ConnectingStarStage theme="lab" onExit={onClose} />
  </div>
</section>

<style>
  .lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .body { position: relative; flex: 1; min-height: 0; }
</style>
