<script lang="ts">
  import { t } from '../../lib/i18n';
  import KnotUntangleStage from './KnotUntangleStage.svelte';
  import type { KnotResult } from './knot';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same KnotResult instead. */
  let last = $state<KnotResult | null>(null);
</script>

<section class="ku-lab" data-testid="lab-knot-untangle" aria-label={t('knotUntangle.title')}>
  <header class="ku-head">
    <h2>{t('knotUntangle.title')} <span class="ku-badge" data-testid="lab-badge">LAB</span></h2>
    <button type="button" class="ku-btn" data-testid="lab-close" onclick={onClose}>{t('knotUntangle.close')}</button>
  </header>
  <div class="ku-body">
    <KnotUntangleStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="ku-meta" data-testid="lab-meta">{t('knotUntangle.labMeta', { theme: last.theme, level: last.level, won: last.won ? 'won' : 'lost', moves: last.moves, hints: last.hints })}</p>{/if}
</section>

<style>
  .ku-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .ku-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--border); }
  h2 { margin: 0; font-size: calc(var(--fs, 16px) + 2px); }
  .ku-badge { display: inline-block; vertical-align: middle; background: var(--accent); color: var(--accent-ink); border-radius: var(--radius-pill, 999px); padding: 1px 8px; font-size: var(--fs-sm, 13px); font-weight: 800; letter-spacing: 0.06em; }
  .ku-btn { background: var(--chip); color: var(--chip-ink); border: 1px solid var(--border); border-radius: 10px; padding: 8px 12px; font-weight: 700; min-height: 40px; }
  .ku-body { position: relative; flex: 1; min-height: 0; }
  .ku-meta { margin: 0; padding: 4px 74px 8px 12px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
