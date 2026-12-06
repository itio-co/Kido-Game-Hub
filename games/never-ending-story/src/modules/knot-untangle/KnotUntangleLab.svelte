<script lang="ts">
  import { t } from '../../lib/i18n';
  import KnotUntangleStage from './KnotUntangleStage.svelte';
  import type { KnotResult } from './knot';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same KnotResult instead. */
  let last = $state<KnotResult | null>(null);
</script>

<section class="ku-lab" data-testid="lab-knot-untangle" aria-label={t('knotUntangle.title')}>
  <LabHeader title={t('knotUntangle.title')} moduleId="knot-untangle" {onClose} closeLabel={t('knotUntangle.close')} />
  <div class="ku-body">
    <KnotUntangleStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="ku-meta" data-testid="lab-meta">{t('knotUntangle.labMeta', { theme: last.theme, level: last.level, won: last.won ? 'won' : 'lost', moves: last.moves, hints: last.hints })}</p>{/if}
</section>

<style>
  .ku-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .ku-body { position: relative; flex: 1; min-height: 0; }
  .ku-meta { margin: 0; padding: 4px 74px 8px 12px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
