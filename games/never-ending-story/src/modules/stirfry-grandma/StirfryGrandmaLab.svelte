<script lang="ts">
  import { t } from '../../lib/i18n';
  import StirfryGrandmaStage from './StirfryGrandmaStage.svelte';
  import type { StageResult } from './stage';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same StageResult instead. */
  let last = $state<StageResult | null>(null);
</script>

<section class="sfg-lab" data-testid="lab-stirfry-grandma" aria-label={t('stirfryGrandma.title')}>
  <header class="sfg-head">
    <h2>{t('stirfryGrandma.title')} <span class="sfg-badge" data-testid="lab-badge">LAB</span></h2>
    <button type="button" class="sfg-btn" data-testid="lab-close" onclick={onClose}>{t('stirfryGrandma.close')}</button>
  </header>
  <div class="sfg-body">
    <StirfryGrandmaStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="sfg-labmeta" data-testid="lab-meta">{t('stirfryGrandma.labMeta', { theme: last.theme, won: last.won ? 'won' : 'lost', diff: last.difficulty, stars: last.stars, seed: last.seed })}</p>{/if}
</section>

<style>
  .sfg-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .sfg-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--border); }
  h2 { margin: 0; font-size: calc(var(--fs, 16px) + 2px); }
  .sfg-badge { display: inline-block; vertical-align: middle; background: var(--accent); color: var(--accent-ink); border-radius: var(--radius-pill, 999px); padding: 1px 8px; font-size: var(--fs-sm, 13px); font-weight: 800; letter-spacing: 0.06em; }
  .sfg-btn { background: var(--chip); color: var(--chip-ink); border: 1px solid var(--border); border-radius: 10px; padding: 8px 12px; font-weight: 700; min-height: 40px; }
  .sfg-body { position: relative; flex: 1; min-height: 0; }
  .sfg-labmeta { margin: 0; padding: 4px 74px 8px 12px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
