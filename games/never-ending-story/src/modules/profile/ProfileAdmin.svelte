<script lang="ts">
  /**
   * God admin "Profiles" (module `profile`): profile schemas grouped by owning game, the profiles of one schema, and one profile's
   * form (label, conditions, and the schema's number / enum / boolean fields). God can edit, copy and add profiles, reset an edited
   * default profile to its code values, and remove a profile God added. Values are checked against the schema before saving.
   * Players never see this page. Theme tokens only, `prf-` classes.
   */
  import { t, getLocale } from '../../lib/i18n';
  import { textOf } from '../settings/schema.ts';
  import './discover.ts';
  import { NAME_RE, PROFILE_LIMITS, WHEN_RE, type Problem, type ProfileField, type Values } from './schema.ts';
  import { listProfileSchemas, listProfiles, ownerOf, setProfileOverrides, validateProfile, wireSchema, type Profile } from './registry.ts';

  type Request = <T = Record<string, unknown>>(path: string, init?: RequestInit) => Promise<T>;
  type Audit = { at: number; actor: string; key: string; action: 'set' | 'reset' | 'remove' };
  let { request, canWrite = false, onFlash, errorCode, initialOwner = null }: {
    request: Request; canWrite?: boolean; onFlash: (msg: string) => void; errorCode: (e: unknown) => string | null; initialOwner?: string | null;
  } = $props();

  const locale = getLocale();
  const tr = (k: string) => t(k);
  let loaded = $state(false);
  let loadErr = $state('');
  let rev = $state(0);
  let audit = $state<Audit[]>([]);
  let owner = $state<string | null>(null);
  $effect(() => { owner = initialOwner ?? null; });
  let edit = $state<{ pid: string; isNew: boolean; copiedFrom?: string } | null>(null);
  let label = $state('');
  let when = $state('');
  let newId = $state('');
  let draft = $state<Record<string, string | number | boolean>>({});
  let formErr = $state<string[]>([]);
  let busy = $state(false);

  const owners = $derived.by(() => { void rev; return [...new Set(listProfileSchemas().map(ownerOf))].sort(); });
  const schemasOf = (o: string) => listProfileSchemas().filter((d) => ownerOf(d) === o);
  const schemaName = (d: { id: string; label?: any }) => textOf(d.label, locale, d.id, tr);
  const ownerName = (o: string) => { const d = schemasOf(o)[0]; return d ? schemaName(d) : o; };
  const def = $derived.by(() => { void rev; return owner ? schemasOf(owner)[0] : undefined; });
  const profiles = $derived.by((): Profile[] => { void rev; return def ? listProfiles(def.ns, def.id) : []; });
  const profileName = (p: Profile) => (typeof p.label === 'string' ? p.label : textOf(p.label, locale, p.id, tr));
  const fieldName = (f: ProfileField) => textOf(f.label, locale, f.id, tr);
  const msg = (e: unknown) => { const c = errorCode(e); return c === null ? '' : t(`prf.err.${c}`) === `prf.err.${c}` ? t('prf.err.generic', { code: c }) : t(`prf.err.${c}`); };
  const fmt = (ms: number) => new Date(ms).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  const ownAudit = $derived(def ? audit.filter((a) => a.key.startsWith(`${def.ns}:${def.id}:`)) : []);

  function shown(f: ProfileField, v: unknown): string {
    if (f.type === 'enum') return textOf(f.options.find((o) => o.value === v)?.label, locale, String(v), tr);
    if (f.type === 'boolean') return t(v ? 'prf.on' : 'prf.off');
    return String(v);
  }

  async function load() {
    loadErr = '';
    try {
      const r = await request<{ profiles: Record<string, unknown>; audit: Audit[] }>('profiles');
      setProfileOverrides(r.profiles); audit = r.audit ?? []; loaded = true; rev++;
    } catch (e) { loadErr = msg(e); }
  }

  function openOwner(o: string) { owner = o; edit = null; location.hash = `#/profiles/${encodeURIComponent(o)}`; }
  function closeOwner() { owner = null; edit = null; if (location.hash.startsWith('#/profiles/')) location.hash = '#/profiles'; }

  function fill(p: Profile | undefined, values?: Values) {
    label = p ? (typeof p.label === 'string' ? p.label : textOf(p.label, locale, '', tr)) : '';
    when = p ? p.when.join(', ') : '';
    const v = values ?? p?.values ?? {};
    draft = Object.fromEntries((def?.fields ?? []).map((f) => [f.id, f.type === 'number' ? (v[f.id] as number) : f.type === 'boolean' ? v[f.id] === true : String(v[f.id] ?? '')]));
    formErr = [];
  }
  function openEdit(p: Profile) { edit = { pid: p.id, isNew: false }; newId = p.id; fill(p); }
  function openCopy(p: Profile) {
    edit = { pid: '', isNew: true, copiedFrom: p.id }; newId = '';
    fill(p, p.values); label = `${profileName(p)} (${t('prf.copySuffix')})`; when = '';
  }
  function openAdd() {
    const base = profiles[0];
    edit = { pid: '', isNew: true }; newId = '';
    fill(undefined, base?.values); label = '';
  }
  function closeEdit() { edit = null; formErr = []; }

  const parseWhen = () => when.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
  function valuesOf(): Values {
    return Object.fromEntries((def?.fields ?? []).map((f) => {
      const d = draft[f.id];
      if (f.type === 'number') return [f.id, d === '' || d === null || d === undefined ? null : Number(d)];
      return [f.id, d];
    }));
  }
  function problemText(p: Problem): string {
    const f = def?.fields.find((x) => x.id === p.field);
    const vars = { ...(p.vars ?? {}), field: f ? fieldName(f) : p.field ?? '' };
    for (const key of [`prf.err.${p.code}`, `cfg.err.${p.code}`]) { const s = t(key, vars); if (s !== key) return s; }
    return t('prf.err.generic', { code: p.code });
  }

  async function save() {
    if (!def || !edit) return;
    const pid = edit.isNew ? newId.trim() : edit.pid;
    const errs: string[] = [];
    if (!NAME_RE.test(pid)) errs.push(t('prf.err.id'));
    else if (edit.isNew && profiles.some((p) => p.id === pid)) errs.push(t('prf.err.idTaken'));
    const w = parseWhen();
    if (w.length > PROFILE_LIMITS.when || w.some((x) => !WHEN_RE.test(x))) errs.push(t('prf.err.when'));
    if (label.length > PROFILE_LIMITS.label) errs.push(t('prf.err.label'));
    const values = valuesOf();
    errs.push(...validateProfile(def, values).map(problemText));
    formErr = errs;
    if (errs.length) return;
    busy = true;
    try {
      await request(`profiles/${def.ns}/${def.id}/${pid}`, { method: 'PUT', body: JSON.stringify({ schema: wireSchema(def), profile: { label: label.trim() || null, when: w, values } }) });
      onFlash(t('prf.saved', { id: pid }));
      edit = null;
      await load();
    } catch (e) { formErr = [msg(e)]; } finally { busy = false; }
  }

  async function remove(p: Profile) {
    if (!def) return;
    busy = true;
    try {
      await request(`profiles/${def.ns}/${def.id}/${p.id}`, { method: 'DELETE', body: JSON.stringify({ schema: wireSchema(def) }) });
      onFlash(t(p.source === 'added' ? 'prf.removed' : 'prf.resetDone', { id: p.id }));
      edit = null;
      await load();
    } catch (e) { formErr = [msg(e)]; } finally { busy = false; }
  }

  void load();
</script>

{#if owner && def}
  {#if edit}
    <section class="prf" data-testid="prf-edit" data-profile={edit.pid} data-new={edit.isNew}>
      <div class="prf-head">
        <h2>{edit.isNew ? (edit.copiedFrom ? t('prf.copyTitle', { id: edit.copiedFrom }) : t('prf.addTitle')) : t('prf.editTitle', { id: edit.pid })}</h2>
        <button type="button" class="prf-btn" data-testid="prf-back" onclick={closeEdit}>{t('prf.back')}</button>
      </div>
      <p class="prf-note">{schemaName(def)} <code>{def.ns}:{def.id}</code></p>
      {#if edit.isNew}
        <label class="prf-row"><span>{t('prf.id')}</span><input type="text" bind:value={newId} maxlength="41" disabled={!canWrite} data-testid="prf-id" /></label>
      {/if}
      <label class="prf-row"><span>{t('prf.label')}</span><input type="text" bind:value={label} maxlength={PROFILE_LIMITS.label} disabled={!canWrite} data-testid="prf-label" /></label>
      <label class="prf-row"><span>{t('prf.when')}</span><input type="text" bind:value={when} disabled={!canWrite} data-testid="prf-when" placeholder={t('prf.whenHint')} /></label>
      {#each def.fields as f (f.id)}
        <div class="prf-field" data-testid="prf-field" data-field={f.id} data-type={f.type}>
          {#if f.type === 'boolean'}
            <label class="prf-inline"><input type="checkbox" checked={draft[f.id] === true} onchange={(e) => { draft[f.id] = e.currentTarget.checked; }} disabled={!canWrite} data-testid="prf-input" /> <span>{fieldName(f)}</span></label>
          {:else}
            <label class="prf-row"><span>{fieldName(f)}</span>
              {#if f.type === 'number'}
                <input type="number" inputmode="decimal" min={f.min} max={f.max} step={f.step ?? (f.integer ? 1 : 'any')} value={draft[f.id] ?? ''} oninput={(e) => { draft[f.id] = e.currentTarget.value; }} disabled={!canWrite} data-testid="prf-input" />
              {:else}
                <select value={draft[f.id]} onchange={(e) => { draft[f.id] = e.currentTarget.value; }} disabled={!canWrite} data-testid="prf-input">
                  {#each f.options as o (o.value)}<option value={o.value}>{textOf(o.label, locale, o.value, tr)}</option>{/each}
                </select>
              {/if}
            </label>
          {/if}
        </div>
      {/each}
      {#if formErr.length}<ul class="prf-err" role="alert" data-testid="prf-form-err">{#each formErr as e, i (i)}<li>{e}</li>{/each}</ul>{/if}
      {#if canWrite}
        <div class="prf-actions">
          <button type="button" class="prf-btn prf-primary" data-testid="prf-save" disabled={busy} onclick={save}>{t('prf.save')}</button>
          {#if !edit.isNew}
            {@const p = profiles.find((x) => x.id === edit?.pid)}
            {#if p && p.source === 'override'}<button type="button" class="prf-btn" data-testid="prf-reset" disabled={busy} onclick={() => remove(p)}>{t('prf.reset')}</button>{/if}
            {#if p && p.source === 'added'}<button type="button" class="prf-btn prf-danger" data-testid="prf-remove" disabled={busy} onclick={() => remove(p)}>{t('prf.remove')}</button>{/if}
          {/if}
        </div>
      {/if}
    </section>
  {:else}
    <section class="prf" data-testid="prf-schema" data-owner={owner}>
      <div class="prf-head">
        <h2>{ownerName(owner)}</h2>
        <button type="button" class="prf-btn" data-testid="prf-back" onclick={closeOwner}>{t('prf.back')}</button>
      </div>
      <p class="prf-note">{t('prf.schemaIntro')} <code>{def.ns}:{def.id}</code></p>
      {#if loadErr}<p class="prf-err" role="alert">{loadErr}</p>{/if}
      {#each profiles as p (p.id)}
        <div class="prf-card" data-testid="prf-profile" data-profile={p.id} data-source={p.source}>
          <div class="prf-cardhead">
            <span class="prf-name">{profileName(p)} <code>{p.id}</code></span>
            {#if p.source !== 'default'}<span class="prf-tag" data-testid="prf-source">{t(`prf.source.${p.source}`)}</span>{/if}
          </div>
          <p class="prf-note">{t('prf.when')}: {p.when.length ? p.when.join(', ') : '–'}</p>
          <ul class="prf-values">{#each def.fields as f (f.id)}<li>{fieldName(f)}: {shown(f, p.values[f.id])}</li>{/each}</ul>
          <div class="prf-actions">
            <button type="button" class="prf-btn" data-testid="prf-edit-btn" onclick={() => openEdit(p)}>{canWrite ? t('prf.edit') : t('prf.view')}</button>
            {#if canWrite}<button type="button" class="prf-btn" data-testid="prf-copy-btn" onclick={() => openCopy(p)}>{t('prf.copy')}</button>{/if}
          </div>
        </div>
      {/each}
      {#if canWrite}<button type="button" class="prf-btn prf-primary" data-testid="prf-add-btn" onclick={openAdd}>{t('prf.add')}</button>{/if}
      {#if ownAudit.length}
        <h3>{t('prf.audit')}</h3>
        <ul class="prf-values" data-testid="prf-audit">{#each ownAudit.slice(0, 10) as a, i (i)}<li>{fmt(a.at)} · {a.actor} · {t(`prf.action.${a.action}`)} <code>{a.key}</code></li>{/each}</ul>
      {/if}
    </section>
  {/if}
{:else}
  <section class="prf" data-testid="god-profiles">
    <h2>{t('prf.title')}</h2>
    <p class="prf-note">{t('prf.intro')}</p>
    {#if loadErr}<p class="prf-err" role="alert">{loadErr}</p>{/if}
    {#if !loaded && !loadErr}<p class="prf-note">{t('prf.loading')}</p>{/if}
    {#each owners as o (o)}
      {@const n = schemasOf(o).reduce((s, d) => { void rev; return s + listProfiles(d.ns, d.id).length; }, 0)}
      <button type="button" class="prf-index" data-testid="prf-owner" data-owner={o} onclick={() => openOwner(o)}>
        <span class="prf-name">{ownerName(o)} <code>{o}</code></span>
        <small class="prf-note">{t('prf.count', { n })}</small>
      </button>
    {:else}
      {#if loaded}<p class="prf-note" data-testid="prf-none">{t('prf.none')}</p>{/if}
    {/each}
  </section>
{/if}

<style>
  .prf { display: grid; gap: 12px; min-width: 0; }
  .prf h2, .prf h3 { margin: 0; }
  .prf-head { display: flex; align-items: center; gap: 8px; }
  .prf-head h2 { flex: 1; min-width: 0; }
  .prf-note { margin: 0; color: var(--text-muted); font-size: 0.9em; }
  .prf-err { margin: 0; color: var(--danger); font-size: 0.9em; padding-left: 18px; }
  p.prf-err { padding-left: 0; }
  .prf-index, .prf-card { display: grid; gap: 6px; padding: 12px; border-radius: 14px; border: 1px solid color-mix(in srgb, var(--border) 35%, transparent); background: var(--surface); color: var(--text); font: inherit; text-align: start; min-width: 0; }
  .prf-index { cursor: pointer; grid-template-columns: minmax(0, 1fr) auto; align-items: center; }
  .prf-cardhead { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .prf-name { flex: 1; min-width: 0; font-weight: 700; overflow-wrap: anywhere; }
  .prf-name code, code { font-size: 0.8em; color: var(--text-muted); font-weight: 400; }
  .prf-tag { padding: 1px 10px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font-size: 0.8em; font-weight: 700; }
  .prf-values { margin: 0; padding-left: 18px; font-size: 0.9em; }
  .prf-actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .prf-btn { padding: 8px 14px; min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; cursor: pointer; }
  .prf-primary { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); justify-self: start; }
  .prf-danger { color: var(--danger); }
  .prf-row { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 8px; align-items: center; font-weight: 600; }
  .prf-inline { display: flex; align-items: center; gap: 8px; font-weight: 600; }
  .prf-inline input { width: 22px; height: 22px; accent-color: var(--accent); }
  .prf-row input, .prf-row select { padding: 8px 10px; min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; min-width: 0; width: 100%; box-sizing: border-box; }
</style>
