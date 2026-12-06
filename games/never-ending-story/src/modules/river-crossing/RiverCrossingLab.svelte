<script lang="ts">
  import { t } from '../../lib/i18n';
  import RiverCrossingStage from './RiverCrossingStage.svelte';
  import type { CrossingResult } from './crossing';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same CrossingResult instead. */
  let last = $state<CrossingResult | null>(null);
</script>

<section class="lab" data-testid="lab-river-crossing" aria-label={t('riverCrossing.title')}>
  <LabHeader title={t('riverCrossing.title')} moduleId="river-crossing" {onClose} closeLabel={t('riverCrossing.close')} />
  <div class="body">
    <RiverCrossingStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="meta" data-testid="lab-meta">{t('riverCrossing.labMeta', { theme: last.theme, level: last.level, won: last.won ? 'won' : 'lost', trips: last.trips, stars: last.stars })}</p>{/if}
</section>

<style>
  .lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .body { position: relative; flex: 1; min-height: 0; }
  .meta { margin: 0; padding: 4px 12px 8px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
