<script lang="ts">
  /**
   * God page "Rules" (module `rules`): every rule set registered in the app, with its stored override (if any) and the audit trail.
   * Edit with the generic editor, save or go back to the code default. The server enforces rules:configure; `canWrite` only hides buttons.
   */
  import { t, getLocale } from '../../lib/i18n';
  import RuleSetEditor from './RuleSetEditor.svelte';
  import { describeSet } from './describe.ts';
  import { labelOf, validateRuleSet, type RuleSet } from './engine.ts';
  import { defaultsOf, keyOf, listRuleSets, setRuleOverrides, type RuleSetDef } from './registry.ts';
  import './discover.ts';

  type Row = Record<string, any>;
  type Request = <T = Row>(path: string, init?: RequestInit) => Promise<T>;
  type Audit = { at: number; actor: string; key: string; action: 'set' | 'reset' };
  let { request, canWrite = false, onFlash, errorCode }: { request: Request; canWrite?: boolean; onFlash: (msg: string) => void; errorCode: (e: unknown) => string | null } = $props();

  const locale = getLocale();
  let stored = $state<Record<string, RuleSet>>({});
  let audit = $state<Audit[]>([]);
  let loaded = $state(false);
  let loadErr = $state('');
  let editing = $state<{ def: RuleSetDef; scope: string; draft: RuleSet; seq: number } | null>(null);
  let formErr = $state('');
  let busy = $state(false);
  let seq = 0;

  const defs = $derived(listRuleSets().sort((a, b) => a.id.localeCompare(b.id)));
  const name = (d: RuleSetDef) => labelOf(d.label, locale, d.id);
  const effective = (d: RuleSetDef, scope = ''): RuleSet => stored[keyOf(d.id, scope)] ?? stored[d.id] ?? defaultsOf(d, scope || undefined);
  const lines = (d: RuleSetDef) => describeSet(effective(d), d, locale);
  const fmt = (ms: number) => new Date(ms).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  const msg = (e: unknown) => { const c = errorCode(e); return c === null ? '' : t(`rules.err.${c}`) === `rules.err.${c}` ? t('rules.err.generic', { code: c }) : t(`rules.err.${c}`); };

  async function load() {
    loadErr = '';
    try {
      const r = await request<{ rules: Record<string, RuleSet>; audit: Audit[] }>('rules');
      stored = r.rules; audit = r.audit; setRuleOverrides(r.rules); loaded = true;
    } catch (e) { loadErr = msg(e); }
  }
  void load();

  function open(d: RuleSetDef, scope = '') { formErr = ''; editing = { def: d, scope, draft: structuredClone(effective(d, scope)), seq: ++seq }; }
  function pickScope(scope: string) { if (editing) { formErr = ''; editing = { ...editing, scope, draft: structuredClone(effective(editing.def, scope)), seq: ++seq }; } }
  async function save() {
    if (!editing) return;
    const bad = validateRuleSet(editing.draft, { metrics: editing.def.metrics, outcomes: editing.def.outcomes });
    if (bad.length) { formErr = t('rules.err.invalid'); return; }
    busy = true; formErr = '';
    try {
      await request(`rules/${encodeURIComponent(keyOf(editing.def.id, editing.scope))}`, { method: 'PUT', body: JSON.stringify({ ruleSet: editing.draft }) });
      onFlash(t('rules.saved')); editing = null; await load();
    } catch (e) { formErr = msg(e); } finally { busy = false; }
  }
  async function reset() {
    if (!editing) return;
    busy = true; formErr = '';
    try {
      await request(`rules/${encodeURIComponent(keyOf(editing.def.id, editing.scope))}`, { method: 'DELETE' });
      onFlash(t('rules.resetDone')); editing = null; await load();
    } catch (e) { formErr = msg(e); } finally { busy = false; }
  }
  const isCustom = (d: RuleSetDef) => Object.keys(stored).some((k) => k === d.id || k.startsWith(`${d.id}@`));
</script>

<section class="rsa" data-testid="god-rules">
  <h2>{t('rules.admin.title')}</h2>
  <p class="rsa-note">{t('rules.admin.intro')}</p>
  {#if loadErr}<p class="rsa-err" role="alert">{loadErr}</p>{/if}
  {#if !loaded && !loadErr}<p class="rsa-note">{t('rules.admin.loading')}</p>{/if}

  {#each defs as d (d.id)}
    {@const view = lines(d)}
    <article class="rsa-card" data-testid="rule-set" data-id={d.id} data-custom={String(isCustom(d))}>
      <header>
        <h3>{name(d)} <code>{d.id}</code></h3>
        {#if isCustom(d)}<span class="rsa-tag" data-testid="rule-set-custom">{t('rules.admin.custom')}</span>{/if}
        {#if canWrite}<button type="button" class="rsa-btn" data-testid="rule-set-edit" onclick={() => open(d)}>{t('rules.admin.edit')}</button>{/if}
      </header>
      <ul class="rsa-lines">{#each view.lines as l (l)}<li>{l}</li>{/each}<li>{view.otherwise}</li></ul>
    </article>
  {:else}
    {#if loaded}<p class="rsa-note">{t('rules.admin.empty')}</p>{/if}
  {/each}

  {#if audit.length}
    <details class="rsa-audit"><summary>{t('rules.admin.audit')}</summary>
      <ul>{#each audit as a (a.at + a.key)}<li data-testid="rule-audit-row"><code>{a.key}</code> · {t(`rules.admin.audit.${a.action}`)} · {a.actor} · {fmt(a.at)}</li>{/each}</ul>
    </details>
  {/if}
</section>

{#if editing}
  <div class="rsa-scrim" role="presentation" data-testid="rule-sheet" onclick={(e) => { if (e.target === e.currentTarget && !busy) editing = null; }}>
    <div class="rsa-sheet" role="dialog" aria-modal="true" aria-label={name(editing.def)}>
      <header class="rsa-shead">
        <h3>{name(editing.def)} <code>{keyOf(editing.def.id, editing.scope)}</code></h3>
        <button type="button" class="rsa-close" aria-label={t('rules.close')} data-testid="rule-close" onclick={() => { if (!busy) editing = null; }}>✕</button>
      </header>
      {#if editing.def.scopes?.length}
        <label class="rsa-scope">{t('rules.admin.scope')}
          <select value={editing.scope} onchange={(e) => pickScope(e.currentTarget.value)} data-testid="rule-scope">
            <option value="">{t('rules.admin.allScopes')}</option>
            {#each editing.def.scopes as s (s)}<option value={s}>{s}</option>{/each}
          </select>
        </label>
      {/if}
      {#key editing.seq}
        <RuleSetEditor def={editing.def} value={editing.draft} onChange={(s) => { if (editing) editing.draft = s; }} disabled={busy} />
      {/key}
      {#if formErr}<p class="rsa-err" role="alert">{formErr}</p>{/if}
      <footer class="rsa-foot">
        <button type="button" class="rsa-btn" onclick={reset} disabled={busy} data-testid="rule-reset">{t('rules.reset')}</button>
        <button type="button" class="rsa-btn rsa-pri" onclick={save} disabled={busy} data-testid="rule-save">{t('rules.save')}</button>
      </footer>
    </div>
  </div>
{/if}

<style>
  .rsa { display: grid; gap: 12px; min-width: 0; }
  .rsa h2, .rsa h3 { margin: 0; }
  .rsa h3 { font-size: 1em; }
  .rsa code { font-size: 0.8em; color: var(--text-muted); word-break: break-all; }
  .rsa-note { margin: 0; color: var(--text-muted); font-size: 0.9em; }
  .rsa-err { margin: 0; color: var(--danger); font-size: 0.9em; }
  .rsa-card { display: grid; gap: 6px; padding: 12px; border-radius: 14px; border: 1px solid color-mix(in srgb, var(--border) 35%, transparent); background: var(--surface); }
  .rsa-card header { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .rsa-card header h3 { flex: 1; min-width: 160px; }
  .rsa-lines { margin: 0; padding-left: 18px; display: grid; gap: 2px; }
  .rsa-tag { padding: 1px 10px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font-size: 0.8em; font-weight: 700; }
  .rsa-btn { min-height: 36px; padding: 4px 12px; border-radius: 10px; border: 1px solid var(--accent); background: var(--chip); color: var(--chip-ink); font: inherit; font-weight: 700; cursor: pointer; }
  .rsa-btn:disabled { opacity: 0.45; cursor: default; }
  .rsa-pri { background: var(--accent); color: var(--accent-ink); }
  .rsa-audit ul { margin: 6px 0 0; padding-left: 18px; font-size: 0.9em; }
  .rsa-scrim { position: fixed; inset: 0; z-index: 60; background: var(--scrim); display: flex; align-items: center; justify-content: center; padding: 12px; }
  .rsa-sheet { width: min(620px, 100%); max-height: min(92vh, 860px); overflow: auto; overscroll-behavior: contain; display: grid; gap: 12px; padding: 16px; border-radius: 16px; background: var(--surface); border: 1px solid var(--accent); color: var(--text); }
  .rsa-shead { display: flex; align-items: center; gap: 10px; }
  .rsa-shead h3 { flex: 1; min-width: 0; }
  .rsa-close { width: 40px; height: 40px; padding: 0; display: grid; place-items: center; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--border) 45%, transparent); background: transparent; color: var(--text); font-size: 18px; cursor: pointer; }
  .rsa-scope { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-weight: 600; }
  .rsa-scope select { padding: 8px 10px; min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; }
  .rsa-foot { display: flex; justify-content: flex-end; gap: 8px; }
</style>
