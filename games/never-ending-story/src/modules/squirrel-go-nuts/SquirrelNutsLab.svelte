<script lang="ts">
  import { t } from '../../lib/i18n';
  import { LabHeader } from '../settings';
  import SquirrelNutsStage from './SquirrelNutsStage.svelte';
  import type { NutsResult } from './nuts';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same NutsResult instead. */
  let last = $state<NutsResult | null>(null);
</script>

<section class="sq-lab" data-testid="lab-squirrel-go-nuts" aria-label={t('squirrelNuts.title')}>
  <LabHeader title={t('squirrelNuts.title')} moduleId="squirrel-go-nuts" {onClose} closeLabel={t('squirrelNuts.close')} />
  <div class="sq-body">
    <SquirrelNutsStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="sq-meta" data-testid="lab-meta">{t('squirrelNuts.labMeta', { theme: last.theme, level: last.level, won: last.won ? 'won' : 'lost', stars: last.stars, steps: last.steps, hints: last.hints })}</p>{/if}
</section>

<style>
  .sq-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .sq-body { position: relative; flex: 1; min-height: 0; }
  .sq-meta { margin: 0; padding: 4px 74px 8px 12px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
