<script lang="ts">
  /**
   * God page "Settings" (module `settings`): every registered settings schema (optionally one `group`, e.g. the Star rules page is
   * group `stars`) with the values in force, and a sheet with the generic form: scope picker, live example, validation, reset to the
   * code default, save, and the last changes. The Worker enforces settings:configure + feature:settings-admin; `canWrite` only hides buttons.
   */
  import { t, getLocale } from '../../lib/i18n';
  import { setRuleOverrides } from '../rules/registry.ts';
  import './discover.ts';
  import { textOf, type SettingsDef, type Values } from './schema.ts';
  import { isStored, listSettings, resolveSettings, setSettingOverrides, storedScopes, wireSchema, defsKey } from './registry.ts';
  import { draftProblems, fromDraft, problemText, toDraft, type Draft } from './form.ts';
  import SettingsForm from './SettingsForm.svelte';

  type Row = Record<string, any>;
  type Request = <T = Row>(path: string, init?: RequestInit) => Promise<T>;
  type Audit = { at: number; actor: string; key: string; action: 'set' | 'reset' };
  let { request, canWrite = false, onFlash, errorCode, group, title, intro, note }: {
    request: Request; canWrite?: boolean; onFlash: (msg: string) => void; errorCode: (e: unknown) => string | null;
    group?: string; title?: string; intro?: string; note?: string;
  } = $props();

  const locale = getLocale();
  const tr = (k: string) => t(k);
  let audit = $state<Audit[]>([]);
  let loaded = $state(false);
  let loadErr = $state('');
  /** Bumped after every load so derived text re-reads the (non-reactive) registries. */
  let rev = $state(0);
  let sheet = $state<{ key: string; scope: string } | null>(null);
  let draft = $state<Draft>({});
  let formErr = $state('');
  let busy = $state(false);

  const defs = $derived(listSettings(group).sort((a, b) => (a.group ?? '').localeCompare(b.group ?? '') || a.id.localeCompare(b.id)));
  const defOf = (key: string) => listSettings().find((d) => defsKey(d.ns, d.id) === key)!;
  const name = (d: SettingsDef<any>) => textOf(d.label, locale, d.id, tr);
  const scopeName = (d: SettingsDef<any>, s: string) => (d.scopeLabel ? d.scopeLabel(s, locale) : s);
  const fmt = (ms: number) => new Date(ms).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  const msg = (e: unknown) => { const c = errorCode(e); return c === null ? '' : t(`cfg.err.${c}`) === `cfg.err.${c}` ? t('cfg.err.generic', { code: c }) : t(`cfg.err.${c}`); };
  const ownAudit = $derived(audit.filter((a) => defs.some((d) => a.key === defsKey(d.ns, d.id) || a.key.startsWith(`${defsKey(d.ns, d.id)}@`))));

  /** Example lines for values (the def's own preview, else "field: value" per field). */
  function lines(d: SettingsDef<any>, values: Values, scope: string): string[] {
    if (d.preview) return d.preview(values, scope || undefined, locale);
    return d.fields.filter((f) => f.type !== 'rules').map((f) => {
      const v = values[f.id];
      const shown = f.type === 'enum' ? textOf(f.options.find((o) => o.value === v)?.label, locale, String(v), tr) : f.type === 'boolean' ? t(v ? 'cfg.on' : 'cfg.off') : v === null ? t('cfg.noLimit') : String(v);
      return `${textOf(f.label, locale, f.id, tr)}: ${shown}`;
    });
  }
  const current = (d: SettingsDef<any>) => { void rev; return lines(d, resolveSettings(d.ns, d.id, null), ''); };
  const changed = (d: SettingsDef<any>) => { void rev; return isStored(d, ''); };
  const scoped = (d: SettingsDef<any>) => { void rev; return storedScopes(d).length; };

  async function load() {
    loadErr = '';
    try {
      const r = await request<{ settings: Record<string, unknown>; rules: Record<string, unknown>; audit: Audit[] }>('settings');
      setRuleOverrides(r.rules); setSettingOverrides(r.settings); audit = r.audit; loaded = true; rev++;
    } catch (e) { loadErr = msg(e); }
  }
  void load();

  function open(d: SettingsDef<any>, scope = '') {
    formErr = '';
    draft = toDraft(d, resolveSettings(d.ns, d.id, scope || null));
    sheet = { key: defsKey(d.ns, d.id), scope };
  }
  const close = () => { if (!busy) sheet = null; };

  const problems = $derived(sheet ? draftProblems(defOf(sheet.key), draft, sheet.scope || null) : []);
  const problemLine = $derived(sheet && problems.length ? problemText(defOf(sheet.key), problems[0], locale, t) : '');
  const preview = $derived(sheet && !problems.length ? lines(defOf(sheet.key), fromDraft(defOf(sheet.key), draft), sheet.scope) : []);

  const path = (d: SettingsDef<any>, scope: string) => `settings/${encodeURIComponent(d.ns)}/${encodeURIComponent(d.id)}${scope ? `?scope=${encodeURIComponent(scope)}` : ''}`;
  async function save() {
    if (!sheet || problems.length) return;
    const d = defOf(sheet.key);
    busy = true; formErr = '';
    try {
      await request(path(d, sheet.scope), { method: 'PUT', body: JSON.stringify({ schema: wireSchema(d), values: fromDraft(d, draft) }) });
      onFlash(t('cfg.saved')); sheet = null; await load();
    } catch (e) { formErr = msg(e); } finally { busy = false; }
  }
  async function reset() {
    if (!sheet) return;
    const d = defOf(sheet.key);
    busy = true; formErr = '';
    try {
      await request(path(d, sheet.scope), { method: 'DELETE', body: JSON.stringify({ schema: wireSchema(d) }) });
      onFlash(t('cfg.resetDone')); sheet = null; await load();
    } catch (e) { formErr = msg(e); } finally { busy = false; }
  }
</script>

<section class="stg" data-testid="god-settings" data-group={group ?? ''}>
  <h2>{title ?? t('cfg.title')}</h2>
  <p class="stg-note">{intro ?? t('cfg.intro')}</p>
  {#if loadErr}<p class="stg-err" role="alert">{loadErr}</p>{/if}
  {#if !loaded && !loadErr}<p class="stg-note">{t('cfg.loading')}</p>{/if}

  {#each defs as d (defsKey(d.ns, d.id))}
    <article class="stg-card" data-testid="stg-def" data-key={defsKey(d.ns, d.id)} data-changed={String(changed(d))}>
      <header>
        <h3>{name(d)} <code>{defsKey(d.ns, d.id)}</code></h3>
        {#if changed(d)}<span class="stg-tag" data-testid="stg-changed">{t('cfg.changed')}</span>{/if}
        {#if scoped(d)}<span class="stg-tag stg-soft">{t('cfg.scoped', { n: scoped(d) })}</span>{/if}
        {#if canWrite}<button type="button" class="stg-btn" data-testid="stg-edit" onclick={() => open(d)}>{t('cfg.edit')}</button>{/if}
      </header>
      <ul class="stg-lines" data-testid="stg-current">{#each current(d) as l, i (i)}<li>{l}</li>{/each}</ul>
    </article>
  {:else}
    {#if loaded}<p class="stg-note">{t('cfg.none')}</p>{/if}
  {/each}

  {#if ownAudit.length}
    <details class="stg-audit"><summary>{t('cfg.audit')}</summary>
      <ul>{#each ownAudit as a (a.at + a.key)}<li data-testid="stg-audit-row"><code>{a.key}</code> · {t(`settings.audit.${a.action}`)} · {a.actor} · {fmt(a.at)}</li>{/each}</ul>
    </details>
  {/if}
  {#if note}<p class="stg-note">{note}</p>{/if}
</section>

{#if sheet}
  {@const d = defOf(sheet.key)}
  <div class="stg-scrim" role="presentation" data-testid="stg-sheet" onclick={(e) => { if (e.target === e.currentTarget) close(); }}>
    <div class="stg-sheet" role="dialog" aria-modal="true" aria-label={name(d)}>
      <header class="stg-shead">
        <h3>{name(d)} <code>{d.id}{sheet.scope ? `@${sheet.scope}` : ''}</code></h3>
        <button type="button" class="stg-close" aria-label={t('cfg.close')} data-testid="stg-close" onclick={close}>✕</button>
      </header>
      {#if d.scopes?.length}
        <label class="stg-scope">{t('cfg.scope')}
          <select value={sheet.scope} onchange={(e) => open(d, e.currentTarget.value)} data-testid="stg-scope" disabled={busy}>
            <option value="">{t('cfg.allScopes')}</option>
            {#each d.scopes as s (s)}<option value={s}>{scopeName(d, s)}</option>{/each}
          </select>
        </label>
      {/if}
      {#key sheet.key + '@' + sheet.scope}
        <SettingsForm def={d} bind:draft disabled={busy || !canWrite} invalid={problems.map((p) => p.field ?? '')} />
      {/key}
      <div class="stg-prev" data-testid="stg-preview"><b>{t('cfg.preview')}</b>
        {#if preview.length}<ul>{#each preview as l, i (i)}<li>{l}</li>{/each}</ul>{/if}
      </div>
      {#if problemLine}<p class="stg-err" role="alert" data-testid="stg-error">{problemLine}</p>{/if}
      {#if formErr}<p class="stg-err" role="alert" data-testid="stg-server-error">{formErr}</p>{/if}
      {#if d.note}<p class="stg-note">{textOf(d.note, locale, '', tr)}</p>{/if}
      <footer class="stg-foot">
        <button type="button" class="stg-btn" onclick={reset} disabled={busy || !canWrite} data-testid="stg-reset">{t('cfg.reset')}</button>
        <button type="button" class="stg-btn stg-pri" onclick={save} disabled={busy || !canWrite || problems.length > 0} data-testid="stg-save">{t('cfg.save')}</button>
      </footer>
    </div>
  </div>
{/if}

<style>
  .stg { display: grid; gap: 12px; min-width: 0; }
  .stg h2, .stg h3, .stg-sheet h3 { margin: 0; }
  .stg h3, .stg-sheet h3 { font-size: 1em; }
  .stg code, .stg-sheet code { font-size: 0.8em; color: var(--text-muted); word-break: break-all; }
  .stg-note { margin: 0; color: var(--text-muted); font-size: 0.9em; }
  .stg-err { margin: 0; color: var(--danger); font-size: 0.9em; }
  .stg-card { display: grid; gap: 6px; padding: 12px; border-radius: 14px; border: 1px solid color-mix(in srgb, var(--border) 35%, transparent); background: var(--surface); }
  .stg-card header { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .stg-card header h3 { flex: 1; min-width: 160px; }
  .stg-lines { margin: 0; padding-left: 18px; display: grid; gap: 2px; }
  .stg-tag { padding: 1px 10px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font-size: 0.8em; font-weight: 700; }
  .stg-soft { background: var(--chip); color: var(--chip-ink); border: 1px solid var(--border); }
  .stg-btn { min-height: 36px; padding: 4px 12px; border-radius: 10px; border: 1px solid var(--accent); background: var(--chip); color: var(--chip-ink); font: inherit; font-weight: 700; cursor: pointer; }
  .stg-btn:disabled { opacity: 0.45; cursor: default; }
  .stg-pri { background: var(--accent); color: var(--accent-ink); }
  .stg-audit ul { margin: 6px 0 0; padding-left: 18px; font-size: 0.9em; }
  .stg-scrim { position: fixed; inset: 0; z-index: 60; background: var(--scrim); display: flex; align-items: center; justify-content: center; padding: 12px; }
  .stg-sheet { width: min(560px, 100%); max-height: min(92vh, 860px); overflow: auto; overscroll-behavior: contain; display: grid; gap: 12px; padding: 16px; border-radius: 16px; background: var(--surface); border: 1px solid var(--accent); color: var(--text); box-sizing: border-box; }
  .stg-shead { display: flex; align-items: center; gap: 10px; }
  .stg-shead h3 { flex: 1; min-width: 0; }
  .stg-close { width: 40px; height: 40px; padding: 0; display: grid; place-items: center; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--border) 45%, transparent); background: transparent; color: var(--text); font-size: 18px; cursor: pointer; flex: none; }
  .stg-scope { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-weight: 600; }
  .stg-scope select { padding: 8px 10px; min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; min-width: 0; }
  .stg-prev { padding: 10px 12px; border-radius: 12px; background: var(--surface-2); border: 1px solid color-mix(in srgb, var(--border) 30%, transparent); }
  .stg-prev ul { margin: 6px 0 0; padding-left: 18px; }
  .stg-foot { display: flex; justify-content: flex-end; gap: 8px; }
</style>
