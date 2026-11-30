<script lang="ts">
  import { t } from '../lib/i18n';
  import { cancelMerge, confirmMerge, type PendingMerge } from '../lib/lineAuth';

  let { pending, onDone }: { pending: PendingMerge; onDone: (merged: boolean) => void } = $props();
  let busy = $state(false);
  let error = $state('');
  const p = $derived(pending.preview);

  async function merge(): Promise<void> {
    busy = true;
    error = '';
    const out = await confirmMerge();
    busy = false;
    if (out.ok) onDone(true);
    else error = t('line.merge.failed', { code: out.error ?? '?' });
  }

  function cancel(): void {
    cancelMerge();
    onDone(false);
  }
</script>

<div class="scrim" role="presentation">
  <dialog class="sheet merge" aria-label={t('line.merge.title')} open data-testid="line-merge-sheet">
    <h2>{t('line.merge.title')}</h2>
    <p class="lead">{t('line.merge.lead')}</p>
    <div class="compare">
      {#each [{ side: p.primary, tag: t('line.merge.primaryTag'), id: 'primary' }, { side: p.source, tag: t('line.merge.sourceTag'), id: 'source' }] as c (c.id)}
        <div class="card" data-testid="line-merge-{c.id}">
          <small class="tag">{c.tag}</small>
          <strong>{c.side.nickname || t('line.merge.noName')}</strong>
          <span>{t('line.merge.streak', { n: c.side.streak })}</span>
          <span>{t('line.merge.best', { n: c.side.best })}</span>
          <span>{t('line.merge.items', { n: c.side.items })}</span>
        </div>
      {/each}
    </div>
    <p class="keep" data-testid="line-merge-result">{t('line.merge.keepBefore')} <b>{t('line.merge.keepDays', { n: p.result.streak })}</b> {t('line.merge.keepAfter')}</p>
    <p class="warn">{t('line.merge.warn')}</p>
    {#if error}<p class="err" data-testid="line-merge-error">{error}</p>{/if}
    <div class="actions">
      <button type="button" class="ghost" data-testid="line-merge-cancel" disabled={busy} onclick={cancel}>{t('line.merge.cancel')}</button>
      <button type="button" class="go" data-testid="line-merge-confirm" disabled={busy} onclick={merge}>{busy ? t('line.merge.busy') : t('line.merge.confirm')}</button>
    </div>
  </dialog>
</div>

<style>
  .lead { font-size: 1.05em; }
  .compare { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 8px 0 12px; }
  .card { display: flex; flex-direction: column; background: var(--surface-2); border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent); border-radius: 12px; padding: 10px 10px 12px; min-width: 0; }
  .card .tag { font-size: 0.72em; opacity: 0.75; margin: 0 0 4px; }
  .card strong { font-size: 1em; margin: 0 0 8px; overflow-wrap: anywhere; }
  .card span { font-size: 0.78em; opacity: 0.9; line-height: 1.45; }
  .keep { padding: 10px 12px; border-radius: 12px; background: var(--surface-2); border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent); font-size: 0.85em; }
  .keep b { color: var(--cyan); }
  .warn { font-size: 0.78em; opacity: 0.85; line-height: 1.45; }
  .err { color: var(--danger); font-size: 0.85em; }
  .actions { display: flex; gap: 8px; }
  .actions button { flex: 1; min-height: 44px; border-radius: 10px; font: inherit; font-weight: 800; border: 1px solid var(--cyan); }
  .ghost { background: transparent; color: var(--ink); }
  .go { background: var(--accent); border-color: var(--accent) !important; color: var(--accent-ink); }
  .actions button:disabled { opacity: 0.6; }
</style>
