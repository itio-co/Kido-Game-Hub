<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import { allItems } from '../item';
  import WheelCanvas from './WheelCanvas.svelte';
  import {
    DEFAULT_SLICE_COLORS,
    OUTCOME_TYPES,
    QUOTA_MODES,
    pickWeightedIndex,
    sliceProbabilities,
    validatePreset,
    type WheelPreset,
    type WheelSlice,
  } from './engine';
  import { BUILTIN_PRESETS, clonePreset } from './presets';
  import { starSpinProfiles } from './profiles';

  type GodRequestFn = (path: string, init?: RequestInit) => Promise<Response>;

  let {
    request,
    onClose,
    onSaved,
  }: {
    /** Authenticated God API requester (e.g. god() from God.svelte or godCall() from settings). */
    request?: GodRequestFn;
    onClose?: () => void;
    onSaved?: (presets: WheelPreset[]) => void;
  } = $props();

  type Tab = 'presets' | 'spins' | 'audit';
  let tab = $state<Tab>('presets');
  let presets = $state<WheelPreset[]>(BUILTIN_PRESETS.map(clonePreset));
  let selectedId = $state<string>(BUILTIN_PRESETS[0]!.id);
  let draft = $state<WheelPreset>(clonePreset(BUILTIN_PRESETS[0]!));
  let ready = $state(false);
  let saving = $state(false);
  let flash = $state<string | null>(null);
  let testSpinMsg = $state<string | null>(null);
  let previewWheel = $state<ReturnType<typeof WheelCanvas> | null>(null);

  // Spin log state
  type SpinLogRow = {
    id: number; player_id: string; preset_id: string; slice_label: string;
    outcome_type: string; outcome_value: string; stars_granted: number; created_at: number;
  };
  let spins = $state<SpinLogRow[]>([]);
  let totalStars = $state(0);
  let filterPlayer = $state('');
  let filterPreset = $state('');

  // Audit log state
  type AuditRow = { id: number; actor: string; action: string; preset_id: string; created_at: number };
  let audit = $state<AuditRow[]>([]);

  const knownItemSlugs = $derived(new Set(allItems().map((i) => i.slug)));
  const problems = $derived(validatePreset(draft, knownItemSlugs));
  const errors = $derived(problems.filter((p) => p.severity === 'error'));
  const warnings = $derived(problems.filter((p) => p.severity === 'warning'));
  const probs = $derived(sliceProbabilities(draft.slices));
  const profileChoices = $derived(starSpinProfiles.list());

  function showFlash(msg: string): void {
    flash = msg;
    setTimeout(() => { if (flash === msg) flash = null; }, 3500);
  }

  async function loadAll(): Promise<void> {
    if (!request) return;
    try {
      const res = await request('/wheels');
      if (res.ok) {
        const body = (await res.json()) as { ready?: boolean; presets?: WheelPreset[]; audit?: AuditRow[] };
        ready = !!body.ready;
        if (Array.isArray(body.presets) && body.presets.length) {
          presets = body.presets;
          const keep = presets.find((p) => p.id === selectedId) ?? presets[0]!;
          selectedId = keep.id;
          draft = clonePreset(keep);
        }
        if (Array.isArray(body.audit)) audit = body.audit;
      }
    } catch { /* keep built-ins */ }
  }

  async function loadSpins(): Promise<void> {
    if (!request) return;
    try {
      const q = new URLSearchParams();
      if (filterPlayer.trim()) q.set('playerId', filterPlayer.trim());
      if (filterPreset.trim()) q.set('presetId', filterPreset.trim());
      const res = await request(`/wheels/spins?${q.toString()}`);
      if (res.ok) {
        const body = (await res.json()) as { spins?: SpinLogRow[]; totalStars?: number };
        spins = Array.isArray(body.spins) ? body.spins : [];
        totalStars = Number(body.totalStars ?? 0);
      }
    } catch { /* ignore */ }
  }

  function selectPreset(id: string): void {
    const found = presets.find((p) => p.id === id);
    if (!found) return;
    selectedId = found.id;
    draft = clonePreset(found);
    testSpinMsg = null;
  }

  function createNewPreset(): void {
    const id = `wheel-${Date.now().toString(36)}`;
    const next: WheelPreset = {
      id,
      ownerPlayerId: null,
      titleTh: t('starSpin.god.defaultTitle'),
      titleEn: 'New Wheel',
      kind: 'prize',
      theme: 'storybook',
      profileId: 'star-spin-prize-lab',
      eventTag: null,
      active: true,
      startsAt: null,
      endsAt: null,
      quotaMode: 'unlimited',
      quotaLimit: 1,
      cooldownSec: 0,
      slices: [
        { id: `${id}-s1`, ordinal: 0, label: t('starSpin.god.defaultStar', { n: 1 }), color: DEFAULT_SLICE_COLORS[0]!, icon: '⭐', outcomeType: 'star', outcomeValue: '1', weight: 60, stock: null, stockRemaining: null },
        { id: `${id}-s2`, ordinal: 1, label: t('starSpin.god.defaultStar', { n: 3 }), color: DEFAULT_SLICE_COLORS[1]!, icon: '🌟', outcomeType: 'star', outcomeValue: '3', weight: 40, stock: null, stockRemaining: null },
      ],
    };
    presets = [...presets, next];
    selectedId = id;
    draft = clonePreset(next);
  }

  function duplicatePreset(): void {
    const id = `${draft.id}-copy-${Date.now().toString(36).slice(-4)}`;
    const copy: WheelPreset = {
      ...clonePreset(draft),
      id,
      titleTh: `${draft.titleTh} ${t('starSpin.god.copySuffix')}`,
      titleEn: draft.titleEn ? `${draft.titleEn} (Copy)` : '',
      slices: draft.slices.map((s, i) => ({ ...s, id: `${id}-s${i + 1}`, ordinal: i })),
    };
    presets = [...presets, copy];
    selectedId = id;
    draft = clonePreset(copy);
  }

  function addSlice(): void {
    if (draft.slices.length >= 24) return;
    const idx = draft.slices.length;
    const nextSlice: WheelSlice = {
      id: `${draft.id}-s${Date.now().toString(36)}`,
      ordinal: idx,
      label: t('starSpin.party.defaultSlice', { n: idx + 1 }),
      color: DEFAULT_SLICE_COLORS[idx % DEFAULT_SLICE_COLORS.length]!,
      icon: draft.kind === 'prize' ? '⭐' : '🎯',
      outcomeType: draft.kind === 'prize' ? 'star' : 'text',
      outcomeValue: draft.kind === 'prize' ? '1' : t('starSpin.party.defaultSlice', { n: idx + 1 }),
      weight: 10,
      stock: null,
      stockRemaining: null,
    };
    draft = { ...draft, slices: [...draft.slices, nextSlice] };
  }

  function removeSlice(idx: number): void {
    if (draft.slices.length <= 2) return;
    const next = draft.slices.filter((_, i) => i !== idx).map((s, i) => ({ ...s, ordinal: i }));
    draft = { ...draft, slices: next };
  }

  async function saveDraft(): Promise<void> {
    if (errors.length) {
      showFlash(errors[0]!.message);
      return;
    }
    saving = true;
    try {
      if (request && ready) {
        const res = await request(`/wheels/${encodeURIComponent(draft.id)}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(draft),
        });
        const body = (await res.json()) as { ok?: boolean; preset?: WheelPreset; error?: string };
        if (res.ok && body.ok && body.preset) {
          presets = [...presets.filter((p) => p.id !== body.preset!.id), body.preset];
          draft = clonePreset(body.preset);
          onSaved?.(presets);
          showFlash(t('starSpin.god.savedD1'));
          await loadAll();
          return;
        }
        showFlash(body.error ?? 'Save failed');
      } else {
        // Local preview fallback when migration 031 or God API is not connected
        presets = [...presets.filter((p) => p.id !== draft.id), clonePreset(draft)];
        onSaved?.(presets);
        showFlash(t('starSpin.god.savedPreview'));
      }
    } finally {
      saving = false;
    }
  }

  async function deleteCurrent(): Promise<void> {
    if (presets.length <= 1) return;
    if (request && ready) {
      const res = await request(`/wheels/${encodeURIComponent(draft.id)}`, { method: 'DELETE' });
      if (!res.ok) {
        showFlash('Delete failed');
        return;
      }
      await loadAll();
    } else {
      presets = presets.filter((p) => p.id !== draft.id);
      selectPreset(presets[0]!.id);
    }
    onSaved?.(presets);
    showFlash(t('starSpin.god.deleted'));
  }

  async function runTestSpin(): Promise<void> {
    let idx = -1;
    if (request && ready) {
      try {
        const res = await request(`/wheels/${encodeURIComponent(draft.id)}/test-spin`, { method: 'POST' });
        if (res.ok) {
          const body = (await res.json()) as { sliceIndex?: number };
          if (typeof body.sliceIndex === 'number') idx = body.sliceIndex;
        }
      } catch { /* fall back to local weighted pick */ }
    }
    if (idx < 0) idx = pickWeightedIndex(draft.slices);
    if (idx < 0) return;
    const chosen = draft.slices[idx]!;
    previewWheel?.spinTo(idx, 1);
    testSpinMsg = t('starSpin.god.testSpinResult', { label: `${chosen.icon} ${chosen.label}`.trim() });
  }

  onMount(() => {
    void loadAll();
  });
</script>

<div class="ssp-admin" data-testid="star-spin-god-admin">
  <header class="ssp-admin-hd">
    <h2>{t('starSpin.god.title')}</h2>
    <div class="ssp-admin-tabs">
      <button type="button" class:active={tab === 'presets'} onclick={() => (tab = 'presets')}>{t('starSpin.god.presets')}</button>
      <button type="button" class:active={tab === 'spins'} onclick={() => { tab = 'spins'; void loadSpins(); }}>{t('starSpin.god.spins')}</button>
      <button type="button" class:active={tab === 'audit'} onclick={() => (tab = 'audit')}>{t('starSpin.god.audit')}</button>
    </div>
    {#if onClose}
      <button type="button" class="ssp-btn-close" onclick={onClose} aria-label={t('starSpin.close')}>✕</button>
    {/if}
  </header>

  {#if flash}
    <div class="ssp-flash" role="status">{flash}</div>
  {/if}

  {#if tab === 'presets'}
    <div class="ssp-admin-grid">
      <!-- Left: preset list -->
      <aside class="ssp-preset-list">
        <div class="ssp-preset-actions">
          <button type="button" class="ssp-btn-sm" onclick={createNewPreset}>+ {t('starSpin.god.newPreset')}</button>
          <button type="button" class="ssp-btn-sm" onclick={duplicatePreset}>{t('starSpin.god.copyPreset')}</button>
        </div>
        {#each presets as p (p.id)}
          <button
            type="button"
            class="ssp-preset-item"
            class:selected={p.id === selectedId}
            onclick={() => selectPreset(p.id)}
          >
            <span class="ssp-badge">{p.kind === 'prize' ? '🎁' : '🎉'}</span>
            <span class="ssp-preset-name">{p.titleTh}</span>
            {#if !p.active}<span class="ssp-off">OFF</span>{/if}
          </button>
        {/each}
      </aside>

      <!-- Right: editor + live preview -->
      <div class="ssp-editor">
        <div class="ssp-editor-top">
          <div class="ssp-meta-form">
            <label>
              <span>{t('starSpin.god.field.titleTh')}</span>
              <input type="text" bind:value={draft.titleTh} />
            </label>
            <label>
              <span>{t('starSpin.god.field.titleEn')}</span>
              <input type="text" bind:value={draft.titleEn} />
            </label>
            <label>
              <span>{t('starSpin.god.field.kind')}</span>
              <select bind:value={draft.kind}>
                <option value="prize">{t('starSpin.god.field.kindPrize')}</option>
                <option value="party">{t('starSpin.god.field.kindParty')}</option>
              </select>
            </label>
            <label>
              <span>{t('starSpin.god.field.profile')}</span>
              <select bind:value={draft.profileId}>
                <option value={null}>{t('starSpin.god.field.profileAuto')}</option>
                {#each profileChoices as pr (pr.id)}
                  <option value={pr.id}>{pr.id}</option>
                {/each}
              </select>
            </label>
            <label>
              <span>{t('starSpin.god.field.quota')}</span>
              <select bind:value={draft.quotaMode}>
                {#each QUOTA_MODES as qm (qm)}
                  <option value={qm}>{qm}</option>
                {/each}
              </select>
            </label>
            <label>
              <span>{t('starSpin.god.field.quotaLimit')}</span>
              <input type="number" min="0" bind:value={draft.quotaLimit} />
            </label>
            <label>
              <span>{t('starSpin.god.field.cooldown')}</span>
              <input type="number" min="0" bind:value={draft.cooldownSec} />
            </label>
            <label class="ssp-check">
              <input type="checkbox" bind:checked={draft.active} />
              <span>{t('starSpin.god.field.active')}</span>
            </label>
          </div>

          <div class="ssp-preview-box">
            <WheelCanvas
              bind:this={previewWheel}
              slices={draft.slices}
              sizeMode={draft.kind === 'prize' ? 'byWeight' : 'equal'}
              showProbabilities={draft.kind === 'prize'}
              spinDurationSec={2.5}
              sound={false}
              haptics={false}
              size={200}
            />
            <button type="button" class="ssp-btn-sm ssp-test-btn" data-testid="god-test-spin" onclick={runTestSpin}>
              🎯 {t('starSpin.god.testSpin')}
            </button>
            {#if testSpinMsg}
              <p class="ssp-test-msg">{testSpinMsg}</p>
            {/if}
          </div>
        </div>

        {#if warnings.length}
          <div class="ssp-warn-box">
            {#each warnings as w, idx (idx)}
              <div>⚠ {w.message}</div>
            {/each}
          </div>
        {/if}
        {#if errors.length}
          <div class="ssp-err-box">
            {#each errors as e, idx (idx)}
              <div>✖ {e.message}</div>
            {/each}
          </div>
        {/if}

        <div class="ssp-slices-hd">
          <h3>{t('starSpin.god.slicesCount', { n: draft.slices.length })}</h3>
          <button type="button" class="ssp-btn-sm" onclick={addSlice} disabled={draft.slices.length >= 24}>+ {t('starSpin.party.addSlice')}</button>
        </div>

        <div class="ssp-slice-table-wrap">
          <table class="ssp-slice-table">
            <thead>
              <tr>
                <th>{t('starSpin.god.col.color')}</th>
                <th>{t('starSpin.god.col.icon')}</th>
                <th>{t('starSpin.god.col.label')}</th>
                <th>{t('starSpin.god.col.outcome')}</th>
                <th>{t('starSpin.god.col.value')}</th>
                <th>{t('starSpin.god.col.weight')}</th>
                <th>%</th>
                <th>Stock</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {#each draft.slices as s, i (s.id)}
                <tr>
                  <td><input type="color" bind:value={s.color} class="ssp-color" /></td>
                  <td><input type="text" bind:value={s.icon} class="ssp-icon-in" maxlength="6" /></td>
                  <td><input type="text" bind:value={s.label} class="ssp-lbl-in" /></td>
                  <td>
                    <select bind:value={s.outcomeType} class="ssp-sel">
                      {#each OUTCOME_TYPES as ot (ot)}
                        <option value={ot}>{ot}</option>
                      {/each}
                    </select>
                  </td>
                  <td><input type="text" bind:value={s.outcomeValue} class="ssp-val-in" /></td>
                  <td><input type="number" min="1" step="1" bind:value={s.weight} class="ssp-num-in" /></td>
                  <td class="ssp-pct-cell">{(probs[i] ?? 0).toFixed(1)}%</td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      placeholder="∞"
                      value={s.stock ?? ''}
                      oninput={(e) => {
                        const raw = (e.currentTarget as HTMLInputElement).value;
                        s.stock = raw === '' ? null : Math.max(0, Math.floor(Number(raw)));
                        s.stockRemaining = s.stock;
                      }}
                      class="ssp-num-in"
                    />
                  </td>
                  <td>
                    <button type="button" class="ssp-btn-del" onclick={() => removeSlice(i)} disabled={draft.slices.length <= 2} aria-label="Remove">🗑</button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <footer class="ssp-editor-ft">
          <button type="button" class="ssp-btn-primary" data-testid="god-wheel-save" onclick={saveDraft} disabled={saving || errors.length > 0}>
            {t('starSpin.god.save')}
          </button>
          <button type="button" class="ssp-btn-danger" onclick={deleteCurrent} disabled={presets.length <= 1}>
            {t('starSpin.god.deletePreset')}
          </button>
        </footer>
      </div>
    </div>
  {:else if tab === 'spins'}
    <div class="ssp-log-pane">
      <div class="ssp-log-filters">
        <input type="text" placeholder="Player ID" bind:value={filterPlayer} />
        <input type="text" placeholder="Preset ID" bind:value={filterPreset} />
        <button type="button" class="ssp-btn-sm" onclick={loadSpins}>{t('starSpin.god.filter')}</button>
        <span class="ssp-total-stars">{t('starSpin.god.totalStars', { n: totalStars })}</span>
      </div>
      {#if spins.length === 0}
        <p class="ssp-empty">{t('starSpin.history.empty')}</p>
      {:else}
        <table class="ssp-slice-table">
          <thead><tr><th>{t('starSpin.god.col.time')}</th><th>{t('starSpin.god.col.player')}</th><th>{t('starSpin.god.col.preset')}</th><th>{t('starSpin.god.col.slice')}</th><th>{t('starSpin.god.col.stars')}</th></tr></thead>
          <tbody>
            {#each spins as r (r.id)}
              <tr>
                <td>{new Date(r.created_at).toLocaleString()}</td>
                <td>{r.player_id.slice(0, 8)}</td>
                <td>{r.preset_id}</td>
                <td>{r.slice_label}</td>
                <td>{r.stars_granted > 0 ? `+${r.stars_granted} ⭐` : '—'}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </div>
  {:else}
    <div class="ssp-log-pane">
      {#if audit.length === 0}
        <p class="ssp-empty">{t('starSpin.god.auditEmpty')}</p>
      {:else}
        <table class="ssp-slice-table">
          <thead><tr><th>{t('starSpin.god.col.time')}</th><th>{t('starSpin.god.col.actor')}</th><th>{t('starSpin.god.col.action')}</th><th>{t('starSpin.god.col.wheel')}</th></tr></thead>
          <tbody>
            {#each audit as a (a.id)}
              <tr>
                <td>{new Date(a.created_at).toLocaleString()}</td>
                <td>{a.actor}</td>
                <td>{a.action}</td>
                <td>{a.preset_id}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </div>
  {/if}
</div>

<style>
  .ssp-admin {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
    background: var(--surface, #fffaf0);
    color: var(--text, #2b2118);
    border-radius: 14px;
    max-width: 100%;
    overflow-x: hidden;
  }
  .ssp-admin-hd {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    border-bottom: 1px solid var(--border, #e5d8c3);
    padding-bottom: 8px;
  }
  .ssp-admin-hd h2 { margin: 0; font-size: 1.1rem; }
  .ssp-admin-tabs { display: flex; gap: 6px; margin-left: auto; }
  .ssp-admin-tabs button {
    padding: 5px 10px;
    border-radius: 8px;
    border: 1px solid var(--border, #d8c8b0);
    background: var(--surface-2, #f5ede0);
    color: var(--text, #2b2118);
    cursor: pointer;
    font-size: 0.85rem;
  }
  .ssp-admin-tabs button.active {
    background: var(--accent, #d97706);
    color: var(--accent-ink, #fff);
    border-color: transparent;
  }
  .ssp-btn-close {
    border: 1px solid var(--border, #d8c8b0);
    background: transparent;
    color: var(--text, #2b2118);
    border-radius: 8px;
    width: 32px;
    height: 32px;
    cursor: pointer;
  }
  .ssp-flash {
    padding: 8px 12px;
    border-radius: 8px;
    background: var(--surface-2, #fef3c7);
    border: 1px solid var(--accent, #d97706);
    font-size: 0.88rem;
  }
  .ssp-admin-grid {
    display: grid;
    grid-template-columns: 200px 1fr;
    gap: 14px;
  }
  @media (max-width: 720px) {
    .ssp-admin-grid { grid-template-columns: 1fr; }
  }
  .ssp-preset-list { display: flex; flex-direction: column; gap: 6px; }
  .ssp-preset-actions { display: flex; gap: 6px; margin-bottom: 4px; }
  .ssp-preset-item {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid var(--border, #e5d8c3);
    background: var(--surface-2, #f8f2e7);
    color: var(--text, #2b2118);
    cursor: pointer;
    text-align: left;
  }
  .ssp-preset-item.selected {
    border-color: var(--accent, #d97706);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent, #d97706) 28%, transparent);
  }
  .ssp-preset-name { flex: 1; font-weight: 600; font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ssp-off { font-size: 0.7rem; padding: 1px 5px; border-radius: 6px; background: #fee2e2; color: #991b1b; }
  .ssp-editor { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .ssp-editor-top { display: grid; grid-template-columns: 1fr 220px; gap: 12px; align-items: start; }
  @media (max-width: 720px) {
    .ssp-editor-top { grid-template-columns: 1fr; }
  }
  .ssp-meta-form { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .ssp-meta-form label { display: flex; flex-direction: column; gap: 3px; font-size: 0.8rem; }
  .ssp-meta-form input, .ssp-meta-form select {
    padding: 6px 8px;
    border-radius: 8px;
    border: 1px solid var(--border, #d8c8b0);
    background: var(--surface, #fff);
    color: var(--text, #2b2118);
  }
  .ssp-meta-form label.ssp-check { flex-direction: row; align-items: center; gap: 6px; align-self: end; padding-bottom: 6px; }
  .ssp-preview-box { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 10px; border-radius: 12px; background: var(--surface-2, #f8f2e7); }
  .ssp-test-msg { margin: 0; font-size: 0.82rem; font-weight: 600; text-align: center; }
  .ssp-warn-box { padding: 8px 10px; border-radius: 8px; background: #fef3c7; color: #92400e; font-size: 0.82rem; }
  .ssp-err-box { padding: 8px 10px; border-radius: 8px; background: #fee2e2; color: #991b1b; font-size: 0.82rem; }
  .ssp-slices-hd { display: flex; align-items: center; justify-content: space-between; }
  .ssp-slices-hd h3 { margin: 0; font-size: 0.95rem; }
  .ssp-slice-table-wrap { overflow-x: auto; }
  .ssp-slice-table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
  .ssp-slice-table th, .ssp-slice-table td { padding: 4px 5px; border-bottom: 1px solid var(--border, #e5d8c3); text-align: left; }
  .ssp-color { width: 30px; height: 28px; padding: 0; border: none; background: transparent; cursor: pointer; }
  .ssp-icon-in { width: 38px; padding: 4px; text-align: center; border-radius: 6px; border: 1px solid var(--border, #d8c8b0); }
  .ssp-lbl-in { width: 120px; padding: 4px 6px; border-radius: 6px; border: 1px solid var(--border, #d8c8b0); }
  .ssp-val-in { width: 88px; padding: 4px 6px; border-radius: 6px; border: 1px solid var(--border, #d8c8b0); }
  .ssp-num-in { width: 56px; padding: 4px 6px; border-radius: 6px; border: 1px solid var(--border, #d8c8b0); }
  .ssp-sel { padding: 4px; border-radius: 6px; border: 1px solid var(--border, #d8c8b0); }
  .ssp-pct-cell { font-variant-numeric: tabular-nums; font-weight: 600; white-space: nowrap; }
  .ssp-btn-sm { padding: 6px 10px; border-radius: 8px; border: 1px solid var(--border, #d8c8b0); background: var(--surface-2, #f5ede0); color: var(--text, #2b2118); cursor: pointer; font-size: 0.82rem; }
  .ssp-btn-del { border: none; background: transparent; cursor: pointer; font-size: 0.95rem; }
  .ssp-editor-ft { display: flex; gap: 8px; justify-content: flex-end; padding-top: 6px; }
  .ssp-btn-primary { padding: 8px 16px; border-radius: 10px; border: none; background: var(--accent, #d97706); color: var(--accent-ink, #fff); font-weight: 700; cursor: pointer; }
  .ssp-btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
  .ssp-btn-danger { padding: 8px 14px; border-radius: 10px; border: 1px solid #ef4444; background: transparent; color: #dc2626; cursor: pointer; }
  .ssp-log-pane { display: flex; flex-direction: column; gap: 10px; }
  .ssp-log-filters { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .ssp-log-filters input { padding: 6px 8px; border-radius: 8px; border: 1px solid var(--border, #d8c8b0); }
  .ssp-total-stars { margin-left: auto; font-weight: 700; }
  .ssp-empty { color: var(--text-muted, #7a6a58); text-align: center; padding: 20px 0; }
</style>
