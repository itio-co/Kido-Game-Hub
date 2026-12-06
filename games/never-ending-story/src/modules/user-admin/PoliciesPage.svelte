<script lang="ts">
  import { t } from '../../lib/i18n';
  import { ApiError, fmtDate, god } from '../god/api';
  import { relAge } from '../../lib/relTime';

  type Row = Record<string, any>;
  type Draft = {
    id: string | null;
    name: string;
    effect: 'allow' | 'deny';
    roleIds: string[];
    userIds: string;
    serviceIds: string;
    groupIds: string;
    actions: string[];
    combinator: 'all' | 'any';
    clauses: { attr: string; op: string; value: string }[];
    enabled: boolean;
  };

  let {
    wide,
    onFlash,
    onAuthError,
  }: {
    wide: boolean;
    onFlash: (msg: string) => void;
    onAuthError: () => void;
  } = $props();

  const ATTRS = ['principal.id', 'principal.role', 'resource.owner', 'resource.room', 'resource.kind', 'resource.id', 'resource.tag', 'time.hour'];
  const OPS = ['eq', 'neq', 'in', 'not_in', 'gte', 'lte'];

  let data = $state<Row | null>(null);
  let loadError = $state('');
  let nowMs = $state(Date.now());
  let draft = $state<Draft | null>(null);
  let busy = $state(false);
  let roleId = $state('');
  let roleName = $state('');

  function errText(e: unknown): string {
    if (e instanceof ApiError) {
      if (e.status === 401) { onAuthError(); return t('god.err.session'); }
      return t('god.err.api', { code: e.code });
    }
    return t('god.err.api', { code: '?' });
  }
  function rel(ms: unknown): string | null {
    const a = relAge(typeof ms === 'string' ? Date.parse(ms) : ms, nowMs);
    return a ? t(`god.rel.${a.unit}`, { n: a.n }) : null;
  }
  const actionLabel = (a: string) => {
    const k = `god.action.${a}`;
    const v = t(k);
    return v === k ? a : v;
  };
  const groupLabel = (id: string) => {
    const k = `god.actionGroup.${id}`;
    const v = t(k);
    return v === k ? id : v;
  };
  const subjectLabel = (s: Row) => s.type === 'role' ? String(s.id) : `${s.type}:${s.id}`;

  async function load() {
    loadError = '';
    nowMs = Date.now();
    try {
      data = await god<Row>('policies');
    } catch (e) {
      loadError = errText(e);
    }
  }

  function emptyDraft(): Draft {
    const roles = (data?.roles ?? []).filter((r: Row) => r.id === 'god').map((r: Row) => r.id);
    return { id: null, name: '', effect: 'allow', roleIds: roles, userIds: '', serviceIds: '', groupIds: '', actions: [], combinator: 'all', clauses: [], enabled: true };
  }

  function openNew() { draft = emptyDraft(); }
  function openEdit(p: Row) {
    const roleIds = (p.subjects ?? []).filter((s: Row) => s.type === 'role').map((s: Row) => s.id);
    const userIds = (p.subjects ?? []).filter((s: Row) => s.type === 'user').map((s: Row) => s.id).join(', ');
    const serviceIds = (p.subjects ?? []).filter((s: Row) => s.type === 'service').map((s: Row) => s.id).join(', ');
    const groupIds = (p.subjects ?? []).filter((s: Row) => s.type === 'group').map((s: Row) => s.id).join(', ');
    const cond = p.conditions;
    const combinator = cond && Array.isArray(cond.any) ? 'any' : 'all';
    const clauses = cond && Array.isArray(cond[combinator])
      ? cond[combinator].map((c: Row) => ({ attr: String(c.attr), op: String(c.op), value: Array.isArray(c.value) ? c.value.join(', ') : String(c.value ?? '') }))
      : [];
    draft = {
      id: p.id,
      name: p.name,
      effect: p.effect === 'deny' ? 'deny' : 'allow',
      roleIds,
      userIds,
      serviceIds,
      groupIds,
      actions: [...(p.actions ?? [])],
      combinator,
      clauses,
      enabled: p.enabled !== false,
    };
  }

  function bodyOf(d: Draft): Row {
    const subjects = [
      ...d.roleIds.map((id) => ({ type: 'role', id })),
      ...d.userIds.split(/[, \n]+/).map((id) => id.trim()).filter(Boolean).map((id) => ({ type: 'user', id })),
      ...d.serviceIds.split(/[, \n]+/).map((id) => id.trim()).filter(Boolean).map((id) => ({ type: 'service', id })),
      ...d.groupIds.split(/[, \n]+/).map((id) => id.trim()).filter(Boolean).map((id) => ({ type: 'group', id })),
    ];
    const clauses = d.clauses.map((c) => {
      const raw = c.value.trim();
      const value = (c.op === 'in' || c.op === 'not_in')
        ? raw.split(/[, \n]+/).map((v) => v.trim()).filter(Boolean).map((v) => (/^-?\d+$/.test(v) ? Number(v) : v))
        : (/^-?\d+$/.test(raw) ? Number(raw) : raw);
      return { attr: c.attr, op: c.op, value };
    });
    return {
      name: d.name,
      effect: d.effect,
      subjects,
      actions: d.actions,
      conditions: clauses.length ? { [d.combinator]: clauses } : null,
      enabled: d.enabled,
    };
  }

  async function save() {
    if (!draft || busy) return;
    busy = true;
    try {
      if (draft.id) {
        await god(`policies/${encodeURIComponent(draft.id)}`, { method: 'PUT', body: JSON.stringify(bodyOf(draft)) });
        onFlash(t('god.policies.updated'));
      } else {
        await god('policies', { method: 'POST', body: JSON.stringify(bodyOf(draft)) });
        onFlash(t('god.policies.created'));
      }
      draft = null;
      await load();
    } catch (e) { onFlash(errText(e)); }
    finally { busy = false; }
  }

  async function toggleEnabled(p: Row) {
    if (busy) return;
    busy = true;
    try {
      const verb = p.enabled ? 'disable' : 'enable';
      await god(`policies/${encodeURIComponent(p.id)}/${verb}`, { method: 'POST', body: '{}' });
      onFlash(t('god.policies.updated'));
      await load();
    } catch (e) { onFlash(errText(e)); }
    finally { busy = false; }
  }

  async function remove(p: Row) {
    if (!confirm(t('god.policies.deleteConfirm')) || busy) return;
    busy = true;
    try {
      await god(`policies/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      onFlash(t('god.policies.deleted'));
      if (draft?.id === p.id) draft = null;
      await load();
    } catch (e) { onFlash(errText(e)); }
    finally { busy = false; }
  }

  async function addRole() {
    if (busy || !roleId.trim() || !roleName.trim()) return;
    busy = true;
    try {
      await god('policy-roles', { method: 'POST', body: JSON.stringify({ id: roleId.trim(), name: roleName.trim() }) });
      roleId = '';
      roleName = '';
      await load();
    } catch (e) { onFlash(errText(e)); }
    finally { busy = false; }
  }

  function toggleRole(id: string) {
    if (!draft) return;
    draft.roleIds = draft.roleIds.includes(id) ? draft.roleIds.filter((x) => x !== id) : [...draft.roleIds, id];
  }
  function toggleAction(id: string) {
    if (!draft || id === 'rbac:manage') return;
    draft.actions = draft.actions.includes(id) ? draft.actions.filter((x) => x !== id) : [...draft.actions, id];
  }

  $effect(() => { void load(); });
</script>

{#if loadError}<p class="gerr">{loadError}</p>
{:else if !data}<p class="note">{t('god.loading')}</p>
{:else}
  <section data-testid="god-policies">
    <h2>{t('god.policies.title')}</h2>
    <p class="note">{t('god.policies.blurb')}</p>
    <p><button type="button" data-testid="god-policy-new" onclick={openNew}>{t('god.policies.new')}</button></p>

    {#if !(data.policies ?? []).length}
      <p class="empty">{t('god.policies.empty')}</p>
    {:else if wide}
      <table class="wide" data-testid="god-policy-list">
        <thead><tr>
          <th>{t('god.policies.name')}</th>
          <th>{t('god.policies.effect')}</th>
          <th>{t('god.policies.subjects')}</th>
          <th>{t('god.policies.actions')}</th>
          <th>{t('god.policies.enabled')}</th>
          <th></th>
        </tr></thead>
        <tbody>
          {#each data.policies as p (p.id)}
            <tr>
              <td><button type="button" class="link" onclick={() => openEdit(p)}>{p.name}</button><div class="note">{#if rel(p.updated_at)}{rel(p.updated_at)}{:else}{fmtDate(p.updated_at)}{/if}</div></td>
              <td><span class="badge" class:deny={p.effect === 'deny'}>{t(`god.policies.${p.effect === 'deny' ? 'deny' : 'allow'}`)}</span></td>
              <td class="wrap">{(p.subjects ?? []).map(subjectLabel).join(', ')}</td>
              <td class="wrap">{(p.actions ?? []).slice(0, 4).map(actionLabel).join(', ')}{#if (p.actions ?? []).length > 4}…{/if}</td>
              <td>{p.enabled ? t('god.yes') : '—'}</td>
              <td class="acts">
                <button type="button" class="sm" onclick={() => openEdit(p)}>{t('god.policies.edit')}</button>
                <button type="button" class="sm" onclick={() => toggleEnabled(p)}>{p.enabled ? t('god.policies.disable') : t('god.policies.enable')}</button>
                <button type="button" class="sm danger" onclick={() => remove(p)}>{t('god.policies.delete')}</button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <ul class="pcards" data-testid="god-policy-list">
        {#each data.policies as p (p.id)}
          <li>
            <div class="pcard">
              <div class="head"><div class="t"><strong>{p.name}</strong><span class="badge" class:deny={p.effect === 'deny'}>{t(`god.policies.${p.effect === 'deny' ? 'deny' : 'allow'}`)}</span></div></div>
              <p class="note">{(p.subjects ?? []).map(subjectLabel).join(', ')}</p>
              <p class="note">{(p.actions ?? []).slice(0, 4).map(actionLabel).join(', ')}</p>
              <div class="acts">
                <button type="button" class="sm" onclick={() => openEdit(p)}>{t('god.policies.edit')}</button>
                <button type="button" class="sm" onclick={() => toggleEnabled(p)}>{p.enabled ? t('god.policies.disable') : t('god.policies.enable')}</button>
                <button type="button" class="sm danger" onclick={() => remove(p)}>{t('god.policies.delete')}</button>
              </div>
            </div>
          </li>
        {/each}
      </ul>
    {/if}

    <h3>{t('god.policies.matrix')}</h3>
    <p class="note">{t('god.policies.matrixHelp')}</p>
    {#if data.matrix && data.roles}
      <table class="wide matrix" data-testid="god-policy-matrix">
        <thead><tr><th></th>{#each data.roles as r (r.id)}<th>{r.name || r.id}</th>{/each}</tr></thead>
        <tbody>
          {#each data.catalog as action (action)}
            <tr>
              <th scope="row">{actionLabel(action)}</th>
              {#each data.roles as r (r.id)}
                {@const cell = r.id === 'super_god' || r.id === 'a_god' ? 'allow' : data.matrix[r.id]?.[action]}
                <td class:allow={cell === 'allow'} class:locked={r.id === 'super_god' || r.id === 'a_god'}>{cell === 'allow' ? '✓' : '—'}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}

    <form class="sa-create" onsubmit={(e) => { e.preventDefault(); void addRole(); }}>
      <label>{t('god.policies.roleId')}<input bind:value={roleId} autocomplete="off" /></label>
      <label>{t('god.policies.roleName')}<input bind:value={roleName} autocomplete="off" /></label>
      <button type="submit">{t('god.policies.addRole')}</button>
    </form>
  </section>
{/if}

{#if draft}
  <div class="role-scrim" data-testid="god-policy-sheet" onclick={(e) => { if (e.target === e.currentTarget && !busy) draft = null; }}>
    <form class="role-sheet policy-sheet" onsubmit={(e) => { e.preventDefault(); void save(); }}>
      <h2>{draft.id ? t('god.policies.edit') : t('god.policies.new')}</h2>
      <label>{t('god.policies.name')}<input bind:value={draft.name} required maxlength="80" /></label>
      <fieldset>
        <legend>{t('god.policies.effect')}</legend>
        <label class="inline"><input type="radio" bind:group={draft.effect} value="allow" /> {t('god.policies.allow')}</label>
        <label class="inline"><input type="radio" bind:group={draft.effect} value="deny" /> {t('god.policies.deny')}</label>
      </fieldset>
      <fieldset>
        <legend>{t('god.policies.roles')}</legend>
        {#each data?.roles ?? [] as r (r.id)}
          <label class="inline"><input type="checkbox" checked={draft.roleIds.includes(r.id)} onchange={() => toggleRole(r.id)} /> {r.name || r.id}</label>
        {/each}
      </fieldset>
      <label>{t('god.policies.users')}<input bind:value={draft.userIds} placeholder={t('god.policies.usersHint')} /></label>
      <label>{t('god.policies.services')}<input bind:value={draft.serviceIds} placeholder={t('god.policies.servicesHint')} /></label>
      <label>{t('god.policies.groups')}<input bind:value={draft.groupIds} placeholder={t('god.policies.groupsHint')} data-testid="god-policy-groups" /></label>
      <fieldset>
        <legend>{t('god.policies.actions')}</legend>
        {#each data?.groups ?? [] as g (g.id)}
          <div class="group">
            <strong>{groupLabel(g.id)}</strong>
            {#each g.actions as a (a)}
              {#if a !== 'rbac:manage'}
                <label class="inline"><input type="checkbox" checked={draft.actions.includes(a)} onchange={() => toggleAction(a)} /> {actionLabel(a)}</label>
              {/if}
            {/each}
          </div>
        {/each}
      </fieldset>
      <fieldset>
        <legend>{t('god.policies.conditions')}</legend>
        <p class="note">{t('god.policies.conditionsHint')}</p>
        <label class="inline"><input type="radio" bind:group={draft.combinator} value="all" /> {t('god.policies.all')}</label>
        <label class="inline"><input type="radio" bind:group={draft.combinator} value="any" /> {t('god.policies.any')}</label>
        {#each draft.clauses as c, i (i)}
          <div class="clause">
            <select bind:value={c.attr}>{#each ATTRS as a (a)}<option value={a}>{t(`god.policies.attr.${a}`)}</option>{/each}</select>
            <select bind:value={c.op}>{#each OPS as o (o)}<option value={o}>{t(`god.policies.op.${o}`)}</option>{/each}</select>
            <input bind:value={c.value} placeholder={t('god.policies.value')} />
            <button type="button" class="sm" onclick={() => { if (draft) draft.clauses = draft.clauses.filter((_, j) => j !== i); }}>{t('god.policies.removeCondition')}</button>
          </div>
        {/each}
        <button type="button" class="sm" onclick={() => { if (draft) draft.clauses = [...draft.clauses, { attr: 'principal.role', op: 'eq', value: 'god' }]; }}>{t('god.policies.addCondition')}</button>
      </fieldset>
      <label class="inline"><input type="checkbox" bind:checked={draft.enabled} /> {t('god.policies.enabled')}</label>
      <div class="acts">
        <button type="submit" disabled={busy}>{t('god.policies.save')}</button>
        <button type="button" disabled={busy} onclick={() => (draft = null)}>{t('god.role.cancel')}</button>
      </div>
    </form>
  </div>
{/if}

<style>
  .gerr { color: var(--danger); }
  .note { opacity: 0.7; font-size: 0.9em; }
  h2 { font-size: 1.1em; margin: 18px 0 8px; }
  h3 { font-size: 1em; margin: 20px 0 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 0.92em; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
  th { opacity: 0.7; font-weight: 700; }
  .wrap { white-space: normal; word-break: break-word; }
  .badge { display: inline-block; font-size: 0.75em; font-weight: 800; letter-spacing: 0.04em; padding: 2px 8px; border-radius: 999px; background: var(--surface); color: var(--cyan); }
  .badge.deny { color: var(--danger); }
  button { padding: 10px 14px; border-radius: 10px; border: 1px solid var(--cyan); background: var(--chip); color: var(--foam); font-weight: 700; cursor: pointer; }
  button:disabled { opacity: 0.45; cursor: default; }
  button.sm { padding: 4px 8px; font-size: 0.85em; }
  button.danger { background: var(--danger); border-color: var(--danger); }
  button.link { all: unset; cursor: pointer; color: var(--cyan); font-weight: 700; }
  .acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .pcards { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .pcard { display: grid; gap: 8px; padding: 12px; border-radius: 14px; background: color-mix(in srgb, var(--surface) 80%, transparent); border: 1px solid color-mix(in srgb, var(--border) 22%, transparent); color: var(--text); }
  .pcard .head { display: flex; align-items: center; gap: 10px; }
  .empty { padding: 10px 12px; color: var(--text-muted); }
  .matrix td.allow { color: var(--cyan); font-weight: 700; }
  .matrix td.locked { opacity: 0.9; }
  .sa-create { display: flex; gap: 8px; align-items: end; flex-wrap: wrap; margin: 16px 0; }
  label { display: grid; gap: 6px; }
  label.inline { display: inline-flex; align-items: center; gap: 6px; margin-right: 10px; }
  input, select { padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--foam); }
  .role-scrim { position: fixed; inset: 0; z-index: 60; background: var(--scrim); display: flex; align-items: center; justify-content: center; padding: 16px; }
  .role-sheet { width: min(560px, 100%); max-height: min(90vh, 800px); overflow: auto; background: var(--surface); border: 1px solid var(--cyan); border-radius: 16px; padding: 18px; display: grid; gap: 12px; }
  .role-sheet h2 { margin-top: 0; }
  fieldset { border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; display: grid; gap: 6px; }
  .group { display: grid; gap: 4px; margin: 6px 0; }
  .clause { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .clause select, .clause input { flex: 1; min-width: 90px; }
  @media (max-width: 899px) {
    table.wide { display: block; overflow-x: auto; overscroll-behavior: contain; }
  }
</style>
