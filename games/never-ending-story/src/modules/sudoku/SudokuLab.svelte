<script lang="ts">
  import { t } from '../../lib/i18n';
  import SudokuStage from './SudokuStage.svelte';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="sdk-lab" data-testid="lab-sudoku" aria-label={t('sudoku.title')}>
  <LabHeader title={t('sudoku.title')} moduleId="sudoku" {onClose} closeLabel={t('sudoku.close')} />
  <div class="sdk-body">
    <SudokuStage onExit={onClose} />
  </div>
</section>

<style>
  .sdk-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .sdk-body { position: relative; flex: 1; min-height: 0; }
</style>
