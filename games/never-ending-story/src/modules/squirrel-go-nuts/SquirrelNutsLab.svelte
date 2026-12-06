<script lang="ts">
  import { t } from '../../lib/i18n';
  import SquirrelNutsStage from './SquirrelNutsStage.svelte';
  import type { NutsResult } from './nuts';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same NutsResult instead. */
  let last = $state<NutsResult | null>(null);
</script>

<section class="sq-lab" data-testid="lab-squirrel-go-nuts" aria-label={t('squirrelNuts.title')}>
  <header class="sq-head">
    <h2>{t('squirrelNuts.title')} <span class="sq-badge" data-testid="lab-badge">LAB</span></h2>
    <button type="button" class="sq-btn" data-testid="lab-close" onclick={onClose}>{t('squirrelNuts.close')}</button>
  </header>
  <div class="sq-body">
    <SquirrelNutsStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="sq-meta" data-testid="lab-meta">{t('squirrelNuts.labMeta', { theme: last.theme, level: last.level, won: last.won ? 'won' : 'lost', stars: last.stars, steps: last.steps, hints: last.hints })}</p>{/if}
</section>

<style>
  .sq-lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .sq-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--border); }
  h2 { margin: 0; font-size: calc(var(--fs, 16px) + 2px); }
  .sq-badge { display: inline-block; vertical-align: middle; background: var(--accent); color: var(--accent-ink); border-radius: var(--radius-pill, 999px); padding: 1px 8px; font-size: var(--fs-sm, 13px); font-weight: 800; letter-spacing: 0.06em; }
  .sq-btn { background: var(--chip); color: var(--chip-ink); border: 1px solid var(--border); border-radius: 10px; padding: 8px 12px; font-weight: 700; min-height: 40px; }
  .sq-body { position: relative; flex: 1; min-height: 0; }
  .sq-meta { margin: 0; padding: 4px 74px 8px 12px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
