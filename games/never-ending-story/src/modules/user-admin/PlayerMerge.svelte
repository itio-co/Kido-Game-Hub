<script lang="ts">
  /** God "merge players" (users:merge, super_god by default): LINE-duplicate list, manual merge by two ids, preview + confirm sheet. No one-click undo. */
  import { t } from '../../lib/i18n';
  import { ApiError, fmtDate, god, short } from '../god/api';

  type Row = Record<string, any>;
  let { source = '', onFlash, onAuthError, onDone }: { source?: string; onFlash: (msg: string) => void; onAuthError: () => void; onDone?: () => void } = $props();

  let groups = $state<Row[] | null>(null);
  let listError = $state('');
  let primaryIn = $state('');
  let sourceIn = $state(source);
  let preview = $state<Row | null>(null);
  let busy = $state(false);
  let ack = $state(false);
  let nickChoice = $state<'primary' | 'source'>('primary');
  let reason = $state('');
  let formError = $state('');
  let open = $state(false);

  function errText(e: unknown): string {
    if (e instanceof ApiError) {
      if (e.status === 401) { onAuthError(); return t('god.err.session'); }
      const key = `god.merge.err.${e.code}`;
      const msg = t(key);
      return msg === key ? t('god.err.api', { code: e.code }) : msg;
    }
    return t('god.err.api', { code: '?' });
  }
  async function loadGroups() {
    listError = '';
    try { groups = (await god<{ groups: Row[] }>('player-merge/duplicates')).groups; } catch (e) { listError = errText(e); groups = []; }
  }
  void loadGroups();

  function closePanel() {
    if (preview) preview = null;
    else open = false;
  }
  function openPanel() {
    open = true;
    if (groups === null) void loadGroups();
  }

  async function openPreview(p: string, s: string) {
    formError = ''; ack = false; nickChoice = 'primary'; busy = true;
    try {
      preview = await god<Row>(`player-merge/preview?primary=${encodeURIComponent(p.trim())}&source=${encodeURIComponent(s.trim())}`);
      primaryIn = String(preview.primary.playerId); sourceIn = String(preview.source.playerId);
    } catch (e) { formError = errText(e); preview = null; } finally { busy = false; }
  }
  const swap = () => openPreview(String(preview?.source.playerId), String(preview?.primary.playerId));
  async function confirm() {
    if (!preview || !ack) return;
    busy = true; formError = '';
    try {
      const r = await god<Row>('player-merge', { method: 'POST', body: JSON.stringify({ primary: preview.primary.playerId, source: preview.source.playerId, confirm: true, nickname: nickChoice, reason: reason.trim() }) });
      onFlash(t(r.noop ? 'god.merge.noop' : 'god.merge.done', { from: short(preview.source.playerId), to: short(preview.primary.playerId) }));
      preview = null; reason = ''; sourceIn = ''; primaryIn = '';
      void loadGroups(); onDone?.();
    } catch (e) { formError = errText(e); } finally { busy = false; }
  }
  const nick = (p: Row) => p.nickname || t('god.noName');
  const wallet = (w: Row) => Object.entries(w ?? {}).map(([c, n]) => `${n} ${c}`).join(', ') || '–';
  const kindLabel = (k: string) => t(`god.merge.kind.${k}`);
</script>

<button type="button" class="pm-open" data-testid="merge-open" onclick={openPanel}>
  {t('god.merge.title')}
  {#if groups && groups.length}<span class="pm-badge" data-testid="merge-badge">{groups.length}</span>{/if}
</button>

{#if open}
<div class="pm-scrim" role="presentation" onclick={closePanel}>
  <section class="pm-sheet pm-panel" role="dialog" aria-modal="true" aria-label={t('god.merge.title')} data-testid="merge-card" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => { if (e.key === 'Escape') closePanel(); }}>
  <div class="pm-head">
    <h2>{t('god.merge.title')}</h2>
    <button type="button" class="pm-btn pm-icon" data-testid="merge-close" aria-label={t('god.close')} onclick={closePanel}>✕</button>
  </div>
  <p class="pm-note">{t('god.merge.help')}</p>

  <h3>{t('god.merge.dupes')}</h3>
  {#if listError}<p class="pm-err">{listError}</p>
  {:else if groups === null}<p class="pm-note">…</p>
  {:else if groups.length === 0}<p class="pm-note" data-testid="merge-dupes-empty">{t('god.merge.dupesNone')}</p>
  {:else}
    <ul class="pm-list" data-testid="merge-dupes">
      {#each groups as g, i (i)}
        <li class="pm-dupe">
          <div class="pm-line"><span class="pm-tag">{kindLabel(g.kind)}</span> <code>{g.line}</code></div>
          <div class="pm-cands">
            {#each g.candidates as c (c.playerId)}
              <span class="pm-cand"><b>{nick(c)}</b> <code>{short(c.playerId)}</code> · {t('god.merge.runs', { n: c.runs })}{#if c.linked} · <span class="pm-tag">LINE</span>{/if}</span>
            {/each}
          </div>
          <button type="button" class="pm-btn" data-testid="merge-dupe-open"
            onclick={() => { const [a, b] = g.candidates; const pr = g.suggestedPrimary ?? a.playerId; openPreview(pr, pr === a.playerId ? b.playerId : a.playerId); }}>{t('god.merge.review')}</button>
        </li>
      {/each}
    </ul>
  {/if}

  <h3>{t('god.merge.manual')}</h3>
  <form class="pm-form" onsubmit={(e) => { e.preventDefault(); void openPreview(primaryIn, sourceIn); }}>
    <label>{t('god.merge.primary')}<input bind:value={primaryIn} maxlength="64" placeholder="1eebd11c" data-testid="merge-primary" autocomplete="off" /></label>
    <label>{t('god.merge.source')}<input bind:value={sourceIn} maxlength="64" placeholder="97b775f4" data-testid="merge-source" autocomplete="off" /></label>
    <button type="submit" class="pm-btn" data-testid="merge-preview-btn" disabled={busy || primaryIn.trim().length < 8 || sourceIn.trim().length < 8}>{t('god.merge.preview')}</button>
  </form>
  {#if formError && !preview}<p class="pm-err" data-testid="merge-error">{formError}</p>{/if}
  </section>
</div>
{/if}

{#if preview}
  <div class="pm-scrim pm-preview-scrim" role="presentation" onclick={() => (preview = null)}>
    <div class="pm-sheet" role="alertdialog" aria-modal="true" aria-label={t('god.merge.sheetTitle')} data-testid="merge-sheet" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => { if (e.key === 'Escape') preview = null; }}>
      <h2>{t('god.merge.sheetTitle')}</h2>
      <div class="pm-sides" data-testid="merge-sides">
        {#each [['primary', preview.primary], ['source', preview.source]] as [which, p] (which)}
          <div class="pm-side" class:pm-keep={which === 'primary'}>
            <div class="pm-role">{which === 'primary' ? t('god.merge.keeps') : t('god.merge.folds')}</div>
            <b>{nick(p)}</b> <code>{short(p.playerId)}</code>
            <dl>
              <dt>{t('god.merge.runsLbl')}</dt><dd>{p.runs} · {t('god.merge.best', { n: p.bestScore })}</dd>
              <dt>{t('god.merge.streak')}</dt><dd>{p.streak}</dd>
              <dt>{t('god.merge.coins')}</dt><dd>{wallet(p.wallet)}</dd>
              <dt>{t('god.merge.ach')}</dt><dd>{p.achievements}</dd>
              <dt>{t('god.merge.wins')}</dt><dd>{p.winReports} · {t('god.merge.shares', { n: p.shares })}</dd>
              <dt>{t('god.merge.devices')}</dt><dd>{p.devices}{#if p.linked} · LINE{/if}</dd>
              <dt>{t('god.merge.created')}</dt><dd>{fmtDate(p.createdAt)}</dd>
              <dt>{t('god.merge.seen')}</dt><dd>{fmtDate(p.lastSeen)}</dd>
            </dl>
          </div>
        {/each}
      </div>
      <div class="pm-result" data-testid="merge-result">
        <b>{t('god.merge.result')}</b>
        {t('god.merge.resultLine', { runs: preview.result.runs, streak: preview.result.streak, ach: preview.result.achievements })}
        · {t('god.merge.base', { who: t(`god.merge.base.${preview.result.docBase}`) })}
        {#if preview.result.lineLink === 'from-source'} · {t('god.merge.lineMoves')}{/if}
      </div>
      <div class="pm-nick" role="group" aria-label={t('god.merge.nickname')}>
        <label><input type="radio" bind:group={nickChoice} value="primary" />{t('god.merge.nickKeep', { n: nick(preview.primary) })}</label>
        <label><input type="radio" bind:group={nickChoice} value="source" />{t('god.merge.nickUse', { n: nick(preview.source) })}</label>
      </div>
      {#each preview.blockers as b (b)}<p class="pm-err" data-testid="merge-blocker">{t(`god.merge.blocker.${b}`)}</p>{/each}
      {#each preview.warnings as w (w)}<p class="pm-warn">{t(`god.merge.warn.${w}`)}</p>{/each}
      <label class="pm-reason">{t('god.merge.reason')}<input bind:value={reason} maxlength="300" data-testid="merge-reason" /></label>
      <label class="pm-ack"><input type="checkbox" bind:checked={ack} data-testid="merge-ack" />{t('god.merge.ack')}</label>
      {#if formError}<p class="pm-err">{formError}</p>{/if}
      <div class="pm-row">
        <button type="button" class="pm-btn pm-danger" data-testid="merge-confirm" disabled={busy || !ack || !preview.canMerge} onclick={confirm}>{t('god.merge.confirm')}</button>
        <button type="button" class="pm-btn" data-testid="merge-swap" disabled={busy} onclick={swap}>{t('god.merge.swap')}</button>
        <button type="button" class="pm-btn" data-testid="merge-cancel" onclick={() => (preview = null)}>{t('god.role.cancel')}</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .pm-open { display: inline-flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--cyan); background: var(--chip); color: var(--foam); font-weight: 700; cursor: pointer; }
  .pm-badge { min-width: 1.25em; padding: 0 6px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font-size: 0.8em; text-align: center; }
  .pm-panel { display: grid; gap: 8px; }
  .pm-head { display: flex; align-items: center; gap: 8px; }
  .pm-head h2 { flex: 1; min-width: 0; margin: 0; }
  .pm-icon { flex: none; padding: 8px 12px; }
  .pm-preview-scrim { z-index: 61; }
  .pm-panel h3 { font-size: 1em; margin: 6px 0 0; }
  .pm-note { opacity: 0.7; font-size: 0.88em; margin: 0; }
  .pm-err { color: var(--danger); margin: 0; }
  .pm-warn { color: var(--text); margin: 0; font-size: 0.9em; border-left: 3px solid var(--accent); padding-left: 8px; }
  .pm-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .pm-dupe { border: 1px solid var(--border); border-radius: 10px; padding: 10px; display: grid; gap: 6px; background: var(--surface); }
  .pm-cands { display: grid; gap: 4px; font-size: 0.92em; }
  .pm-tag { border: 1px solid var(--cyan); border-radius: 999px; padding: 0 8px; font-size: 0.8em; }
  .pm-form { display: grid; gap: 8px; grid-template-columns: 1fr; }
  .pm-form label, .pm-reason { display: grid; gap: 4px; font-size: 0.9em; }
  .pm-form input, .pm-reason input { padding: 10px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit; }
  .pm-btn { padding: 10px 14px; border-radius: 10px; border: 1px solid var(--cyan); background: var(--chip); color: var(--foam); font-weight: 700; cursor: pointer; }
  .pm-btn:disabled { opacity: 0.45; cursor: default; }
  .pm-danger { background: var(--danger); border-color: var(--danger); }
  .pm-scrim { position: fixed; inset: 0; z-index: 60; background: var(--scrim); display: flex; align-items: center; justify-content: center; padding: 12px; }
  .pm-sheet { width: min(640px, 100%); max-height: 92vh; overflow-y: auto; background: var(--surface); border: 1px solid var(--cyan); border-radius: 16px; padding: 16px; display: grid; gap: 10px; }
  .pm-sheet h2 { margin: 0; }
  .pm-sides { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .pm-side { border: 1px solid var(--border); border-radius: 12px; padding: 10px; background: var(--surface-2); min-width: 0; }
  .pm-side.pm-keep { border-color: var(--accent); }
  .pm-role { font-size: 0.78em; opacity: 0.75; text-transform: uppercase; }
  .pm-side dl { margin: 6px 0 0; display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; font-size: 0.85em; }
  .pm-side dt { opacity: 0.7; }
  .pm-side dd { margin: 0; overflow-wrap: anywhere; }
  .pm-result { padding: 10px; border-radius: 10px; background: var(--chip); font-size: 0.92em; }
  .pm-nick { display: grid; gap: 4px; font-size: 0.9em; }
  .pm-ack { display: flex; gap: 8px; align-items: flex-start; font-size: 0.92em; }
  .pm-row { display: flex; gap: 8px; flex-wrap: wrap; }
  .pm-row .pm-danger { flex: 1; min-width: 140px; }
</style>
