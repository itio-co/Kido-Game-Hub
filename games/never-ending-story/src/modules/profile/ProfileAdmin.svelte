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
  import { COND_KEY_RE, COND_VALUE_RE, NAME_RE, PROFILE_LIMITS, PROFILE_LIMITS_KEYS, type Condition, type Problem, type ProfileField, type Values } from './schema.ts';
  import { conditionKey, conditionOverlaps, listProfileSchemas, listProfiles, ownerOf, setProfileOverrides, validateProfile, wireSchema, type Profile } from './registry.ts';

  type Request = <T = Record<string, unknown>>(path: string, init?: RequestInit) => Promise<T>;
  type Audit = { id?: string; at: number; actor: string; key: string; action: 'set' | 'reset' | 'remove' | 'hide' | 'restore' | 'revert'; before: unknown };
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
  /** Conditions being edited; each pair is kept as text until save. */
  let conds = $state<{ key: string; value: string }[][]>([]);
  let condHidden = $state(false);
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
  const profileName = (p: Profile) => textOf(p.label, locale, p.id, tr);
  const fieldName = (f: ProfileField) => textOf(f.label, locale, f.id, tr);
  const msg = (e: unknown) => { const c = errorCode(e); return c === null ? '' : t(`prf.err.${c}`) === `prf.err.${c}` ? t('prf.err.generic', { code: c }) : t(`prf.err.${c}`); };
  const fmt = (ms: number) => new Date(ms).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  const overlaps = $derived.by(() => { void rev; return conditionOverlaps(profiles); });
  const condText = (w: Condition) => Object.entries(w).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + String(v)).join(', ');
  /** Overlaps that involve the conditions currently in the form of the profile being edited. */
  const editOverlaps = $derived.by(() => {
    if (!edit) return [];
    const pid = (edit.isNew ? newId.trim() : edit.pid) || '?';
    const mine = parsedConds().conds;
    const others = profiles.filter((x) => x.id !== edit?.pid && !x.hidden);
    const out: { condition: Condition; profiles: string[] }[] = [];
    for (const w of mine) {
      const k = conditionKey(w);
      const ids = others.filter((x) => x.when.some((y) => conditionKey(y) === k)).map((x) => x.id);
      const dupInForm = mine.filter((x) => conditionKey(x) === k).length > 1;
      if (ids.length || dupInForm) {
        const order = profiles.filter((x) => ids.includes(x.id)).map((x) => x.id);
        const all = edit.isNew ? [...order, pid] : profiles.filter((x) => ids.includes(x.id) || x.id === edit?.pid).map((x) => x.id);
        if (!out.some((o) => conditionKey(o.condition) === k)) out.push({ condition: w, profiles: all.length > 1 ? all : [pid, pid] });
      }
    }
    return out;
  });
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
    label = p ? textOf(p.label, locale, '', tr) : '';
    conds = p ? p.when.map((w) => Object.entries(w).map(([k, v]) => ({ key: k, value: String(v) }))) : [];
    condHidden = !!p?.hidden;
    const v = values ?? p?.values ?? {};
    draft = Object.fromEntries((def?.fields ?? []).map((f) => [f.id, f.type === 'number' ? (v[f.id] as number) : f.type === 'boolean' ? v[f.id] === true : String(v[f.id] ?? '')]));
    formErr = [];
  }
  function openEdit(p: Profile) { edit = { pid: p.id, isNew: false }; newId = p.id; fill(p); }
  function openCopy(p: Profile) {
    edit = { pid: '', isNew: true, copiedFrom: p.id }; newId = '';
    fill(p, p.values); label = `${profileName(p)} (${t('prf.copySuffix')})`; conds = [];
  }
  function openAdd() {
    const base = profiles[0];
    edit = { pid: '', isNew: true }; newId = '';
    fill(undefined, base?.values); label = '';
  }
  function closeEdit() { edit = null; formErr = []; }

  /** Conditions from the form: numbers stay numbers when the text is numeric, true/false become booleans. */
  function parsedConds(): { conds: Condition[]; bad: boolean } {
    const out: Condition[] = [];
    let bad = conds.length > PROFILE_LIMITS.when;
    for (const pairs of conds) {
      const c: Condition = {};
      if (!pairs.length || pairs.length > PROFILE_LIMITS_KEYS) bad = true;
      for (const { key, value } of pairs) {
        const k = key.trim(), v = value.trim();
        if (!COND_KEY_RE.test(k) || !COND_VALUE_RE.test(v) || k in c) bad = true;
        c[k] = v === 'true' ? true : v === 'false' ? false : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
      }
      out.push(c);
    }
    return { conds: out, bad };
  }
  const addCond = () => { conds = [...conds, [{ key: '', value: '' }]]; };
  const addPair = (i: number) => { conds[i] = [...conds[i], { key: '', value: '' }]; };
  const dropCond = (i: number) => { conds = conds.filter((_, j) => j !== i); };
  const dropPair = (i: number, j: number) => { conds[i] = conds[i].filter((_, k) => k !== j); if (!conds[i].length) dropCond(i); };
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
    const parsed = parsedConds();
    const w = parsed.conds;
    if (parsed.bad) errs.push(t('prf.err.when'));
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

  async function toggleHidden(p: Profile) {
    if (!def) return;
    busy = true;
    try {
      await request("profiles/" + def.ns + "/" + def.id + "/" + p.id, { method: 'PUT', body: JSON.stringify({ schema: wireSchema(def), action: p.hidden ? 'restore' : 'hide' }) });
      onFlash(t(p.hidden ? 'prf.restored' : 'prf.hiddenDone', { id: p.id }));
      await load();
    } catch (e) { loadErr = msg(e); } finally { busy = false; }
  }

  async function revert(a: Audit) {
    if (!def || !a.id) return;
    busy = true;
    try {
      await request('profiles/revert', { method: 'POST', body: JSON.stringify({ auditId: a.id, schema: wireSchema(def) }) });
      onFlash(t('prf.reverted'));
      await load();
    } catch (e) { loadErr = msg(e); } finally { busy = false; }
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
      <div class="prf-conds" data-testid="prf-conds">
        <span class="prf-label">{t('prf.when')}</span>
        <p class="prf-note">{t('prf.whenHint')}</p>
        {#each conds as pairs, i (i)}
          <div class="prf-cond" data-testid="prf-cond" data-index={i}>
            {#each pairs as pair, j (j)}
              <span class="prf-chip prf-chip-edit">
                <input type="text" bind:value={pair.key} disabled={!canWrite} placeholder={t('prf.condKey')} aria-label={t('prf.condKey')} data-testid="prf-cond-key" />
                <span>=</span>
                <input type="text" bind:value={pair.value} disabled={!canWrite} placeholder={t('prf.condValue')} aria-label={t('prf.condValue')} data-testid="prf-cond-value" />
                {#if canWrite}<button type="button" class="prf-x" aria-label={t('prf.condRemovePair')} data-testid="prf-cond-drop-pair" onclick={() => dropPair(i, j)}>×</button>{/if}
              </span>
            {/each}
            {#if canWrite}<button type="button" class="prf-btn prf-small" data-testid="prf-cond-add-pair" onclick={() => addPair(i)}>{t('prf.condAddPair')}</button>{/if}
          </div>
        {/each}
        {#if canWrite}<button type="button" class="prf-btn prf-small" data-testid="prf-cond-add" onclick={addCond}>{t('prf.condAdd')}</button>{/if}
      </div>
      {#if editOverlaps.length}
        <ul class="prf-warn" role="status" data-testid="prf-overlap-edit">{#each editOverlaps as o, i (i)}<li>{t('prf.overlap', { cond: condText(o.condition), ids: o.profiles.join(', '), first: o.profiles[0] })}</li>{/each}</ul>
      {/if}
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
      {#if overlaps.length}
        <ul class="prf-warn" role="status" data-testid="prf-overlap">{#each overlaps as o, i (i)}<li>{t('prf.overlap', { cond: condText(o.condition), ids: o.profiles.join(', '), first: o.profiles[0] })}</li>{/each}</ul>
      {/if}
      {#each profiles as p (p.id)}
        <div class="prf-card" class:prf-hidden={p.hidden} data-testid="prf-profile" data-profile={p.id} data-source={p.source} data-hidden={p.hidden ? 'true' : 'false'}>
          <div class="prf-cardhead">
            <span class="prf-name">{profileName(p)} <code>{p.id}</code></span>
            {#if p.source !== 'default'}<span class="prf-tag" data-testid="prf-source">{t(`prf.source.${p.source}`)}</span>{/if}
            {#if p.hidden}<span class="prf-tag prf-tag-hidden" data-testid="prf-hidden-tag">{t('prf.hidden')}</span>{/if}
          </div>
          <div class="prf-chips"><span class="prf-note">{t('prf.when')}:</span>
            {#each p.when as w, i (i)}<span class="prf-chip" data-testid="prf-when-chip">{#each Object.entries(w).sort(([a], [b]) => a.localeCompare(b)) as [k, v], j (k)}{#if j}<span class="prf-plus">+</span>{/if}<span>{k}={String(v)}</span>{/each}</span>{:else}<span class="prf-note">–</span>{/each}
          </div>
          <ul class="prf-values">{#each def.fields as f (f.id)}<li>{fieldName(f)}: {shown(f, p.values[f.id])}</li>{/each}</ul>
          <div class="prf-actions">
            <button type="button" class="prf-btn" data-testid="prf-edit-btn" onclick={() => openEdit(p)}>{canWrite ? t('prf.edit') : t('prf.view')}</button>
            {#if canWrite}<button type="button" class="prf-btn" data-testid="prf-copy-btn" onclick={() => openCopy(p)}>{t('prf.copy')}</button>{/if}
            {#if canWrite && p.source !== 'added'}<button type="button" class="prf-btn" data-testid={p.hidden ? 'prf-restore-btn' : 'prf-hide-btn'} disabled={busy} onclick={() => toggleHidden(p)}>{p.hidden ? t('prf.restore') : t('prf.hide')}</button>{/if}
          </div>
        </div>
      {/each}
      {#if canWrite}<button type="button" class="prf-btn prf-primary" data-testid="prf-add-btn" onclick={openAdd}>{t('prf.add')}</button>{/if}
      {#if ownAudit.length}
        <h3>{t('prf.audit')}</h3>
        <ul class="prf-values" data-testid="prf-audit">{#each ownAudit.slice(0, 10) as a, i (i)}<li>{fmt(a.at)} · {a.actor} · {t(`prf.action.${a.action}`)} <code>{a.key}</code>
              {#if canWrite && a.id}<button type="button" class="prf-btn prf-small" data-testid="prf-revert-btn" data-audit={a.id} disabled={busy} onclick={() => revert(a)}>{t('prf.revert')}</button>{/if}</li>{/each}</ul>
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
  .prf-hidden { opacity: 0.55; }
  .prf-tag-hidden { background: var(--surface-2); color: var(--text-muted); border: 1px solid var(--border); }
  .prf-label { font-weight: 600; }
  .prf-conds, .prf-cond { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-width: 0; }
  .prf-conds { flex-direction: column; align-items: stretch; }
  .prf-cond { padding: 6px; border: 1px dashed var(--border); border-radius: 12px; }
  .prf-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .prf-chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface-2); font-size: 0.85em; max-width: 100%; flex-wrap: wrap; }
  .prf-chip-edit { padding: 2px 6px; border-radius: 10px; }
  .prf-chip input { width: 84px; min-height: 32px; padding: 4px 6px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit; }
  .prf-plus { color: var(--text-muted); }
  .prf-x { border: 0; background: transparent; color: var(--text-muted); font: inherit; font-size: 1.1em; cursor: pointer; padding: 0 4px; }
  .prf-small { padding: 4px 10px; min-height: 32px; font-size: 0.9em; }
  .prf-warn { margin: 0; padding: 8px 10px 8px 26px; border-radius: 12px; border: 1px solid var(--warning, var(--accent)); color: var(--text); font-size: 0.9em; }
  .prf-row { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 8px; align-items: center; font-weight: 600; }
  .prf-inline { display: flex; align-items: center; gap: 8px; font-weight: 600; }
  .prf-inline input { width: 22px; height: 22px; accent-color: var(--accent); }
  .prf-row input, .prf-row select { padding: 8px 10px; min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; min-width: 0; width: 100%; box-sizing: border-box; }
</style>
