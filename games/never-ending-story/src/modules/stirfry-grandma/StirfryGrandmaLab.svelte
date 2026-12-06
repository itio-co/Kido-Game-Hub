<script lang="ts">
  import { t } from '../../lib/i18n';
  import StirfryGrandmaStage from './StirfryGrandmaStage.svelte';
  import type { StageResult } from './stage';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same StageResult instead. */
  let last = $state<StageResult | null>(null);
</script>

<section class="sfg-lab" data-testid="lab-stirfry-grandma" aria-label={t('stirfryGrandma.title')}>
  <LabHeader title={t('stirfryGrandma.title')} moduleId="stirfry-grandma" {onClose} closeLabel={t('stirfryGrandma.close')} />
  <div class="sfg-body">
    <StirfryGrandmaStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="sfg-labmeta" data-testid="lab-meta">{t('stirfryGrandma.labMeta', { theme: last.theme, won: last.won ? 'won' : 'lost', diff: last.difficulty, stars: last.stars, seed: last.seed })}</p>{/if}
</section>

<style>
  .sfg-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .sfg-body { position: relative; flex: 1; min-height: 0; }
  .sfg-labmeta { margin: 0; padding: 4px 74px 8px 12px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
