<script lang="ts">
  import { t } from '../../lib/i18n';
  import { LabHeader } from '../settings';
  import ColorPathsStage from './ColorPathsStage.svelte';
  import type { PathsResult } from './paths';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same PathsResult instead. */
  let last = $state<PathsResult | null>(null);
</script>

<section class="cp-lab" data-testid="lab-color-paths" aria-label={t('colorPaths.title')}>
  <LabHeader title={t('colorPaths.title')} moduleId="color-paths" {onClose} closeLabel={t('colorPaths.close')} />
  <div class="cp-body">
    <ColorPathsStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="cp-meta" data-testid="lab-meta">{t('colorPaths.labMeta', { theme: last.theme, level: last.level, won: last.won ? 'won' : 'lost', stars: last.stars, moves: last.moves, hints: last.hints })}</p>{/if}
</section>

<style>
  .cp-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .cp-body { position: relative; flex: 1; min-height: 0; }
  .cp-meta { margin: 0; padding: 4px 74px 8px 12px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
