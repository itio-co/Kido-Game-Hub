<script lang="ts">
  import { t } from '../../lib/i18n';
  import LanternShadowStage from './LanternShadowStage.svelte';
  import type { ShadowResult } from './puzzle';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same ShadowResult instead. */
  let last = $state<ShadowResult | null>(null);
</script>

<section class="lab" data-testid="lab-lantern-shadow" aria-label={t('lanternShadow.title')}>
  <LabHeader title={t('lanternShadow.title')} moduleId="lantern-shadow" {onClose} closeLabel={t('lanternShadow.close')} />
  <div class="body">
    <LanternShadowStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="meta" data-testid="lab-meta">{t('lanternShadow.labMeta', { theme: last.theme, puzzle: last.puzzle, won: last.won ? 'won' : 'lost', diff: last.difficulty, stars: last.stars })}</p>{/if}
</section>

<style>
  .lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .body { position: relative; flex: 1; min-height: 0; }
  .meta { margin: 0; padding: 4px 12px 8px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
