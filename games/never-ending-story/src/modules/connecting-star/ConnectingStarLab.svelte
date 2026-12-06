<script lang="ts">
  import { t } from '../../lib/i18n';
  import ConnectingStarStage from './ConnectingStarStage.svelte';
  import type { StarResult } from './puzzle';
  import { LabHeader } from '../settings';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same StarResult instead. */
  let last = $state<StarResult | null>(null);
</script>

<section class="lab" data-testid="lab-connecting-star" aria-label={t('connectingStar.title')}>
  <LabHeader title={t('connectingStar.title')} moduleId="connecting-star" {onClose} closeLabel={t('connectingStar.close')} />
  <div class="body">
    <ConnectingStarStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="meta" data-testid="lab-meta">{t('connectingStar.labMeta', { theme: last.theme, puzzle: last.puzzle, won: last.won ? 'won' : 'lost', diff: last.difficulty, stars: last.stars })}</p>{/if}
</section>

<style>
  .lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .body { position: relative; flex: 1; min-height: 0; }
  .meta { margin: 0; padding: 4px 12px 8px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
