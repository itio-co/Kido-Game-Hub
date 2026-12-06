<script lang="ts">
  import { t } from '../../lib/i18n';
  import ConnectingStarStage from './ConnectingStarStage.svelte';
  import type { StarResult } from './puzzle';

  let { onClose }: { onClose: () => void } = $props();
  /** Lab only shows the last result; an event would consume the same StarResult instead. */
  let last = $state<StarResult | null>(null);
</script>

<section class="lab" data-testid="lab-connecting-star" aria-label={t('connectingStar.title')}>
  <header class="head">
    <h2>{t('connectingStar.title')} <span class="badge" data-testid="lab-badge">LAB</span></h2>
    <button type="button" class="btn" data-testid="lab-close" onclick={onClose}>{t('connectingStar.close')}</button>
  </header>
  <div class="body">
    <ConnectingStarStage theme="lab" onResult={(r) => (last = r)} onExit={onClose} />
  </div>
  {#if last}<p class="meta" data-testid="lab-meta">{t('connectingStar.labMeta', { theme: last.theme, puzzle: last.puzzle, won: last.won ? 'won' : 'lost', diff: last.difficulty, stars: last.stars })}</p>{/if}
</section>

<style>
  .lab { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--text); }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--border); }
  h2 { margin: 0; font-size: calc(var(--fs, 16px) + 2px); }
  .badge { display: inline-block; vertical-align: middle; background: var(--accent); color: var(--accent-ink); border-radius: var(--radius-pill, 999px); padding: 1px 8px; font-size: var(--fs-sm, 13px); font-weight: 800; letter-spacing: 0.06em; }
  .btn { background: var(--chip); color: var(--chip-ink); border: 1px solid var(--border); border-radius: 10px; padding: 8px 12px; font-weight: 700; min-height: 40px; }
  .body { position: relative; flex: 1; min-height: 0; }
  .meta { margin: 0; padding: 4px 12px 8px; text-align: center; font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
</style>
