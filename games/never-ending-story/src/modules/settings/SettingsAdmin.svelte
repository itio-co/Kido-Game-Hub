<script lang="ts">
  /**
   * God admin "Game settings" (module `settings`): a thin index of games (and a shared/common entry).
   * Each row opens that game's own settings (GameSettingsSheet). The main entry for editing is the
   * God-only gear on the game itself; this page is only a directory. Pass `group` to list one group
   * (e.g. Star rules: shared first, then each game that has star settings).
   */
  import { t, getLocale } from '../../lib/i18n';
  import { setRuleOverrides } from '../rules/registry.ts';
  import './discover.ts';
  import { textOf } from './schema.ts';
  import { listOwners, listSettings, listSettingsFor, ownerOf, setSettingOverrides, SHARED_OWNER, isStored } from './registry.ts';
  import GameSettingsSheet from './GameSettingsSheet.svelte';
  import type { SettingsRequest } from './context.ts';

  type Row = Record<string, any>;
  type Audit = { at: number; actor: string; key: string; action: 'set' | 'reset' };
  let { request, canWrite = false, onFlash, errorCode, group, title, intro, initialOwner = null }: {
    request: SettingsRequest; canWrite?: boolean; onFlash: (msg: string) => void; errorCode: (e: unknown) => string | null;
    group?: string; title?: string; intro?: string; initialOwner?: string | null;
  } = $props();

  let owner = $state<string | null>(null);
  $effect(() => { owner = initialOwner ?? null; });

  const locale = getLocale();
  const tr = (k: string) => t(k);
  let loaded = $state(false);
  let loadErr = $state('');
  let rev = $state(0);

  const owners = $derived.by(() => {
    void rev;
    const ids = group
      ? [...new Set(listSettings(group).map(ownerOf))].sort((a, b) => (a === SHARED_OWNER ? -1 : b === SHARED_OWNER ? 1 : a.localeCompare(b)))
      : listOwners();
    return ids;
  });
  const labelOf = (id: string) => {
    if (id === SHARED_OWNER) return t('cfg.shared');
    const d = listSettingsFor(id)[0];
    return d ? textOf(d.label, locale, id, tr) : id;
  };
  const summary = (id: string) => {
    void rev;
    const defs = group ? listSettingsFor(id).filter((d) => d.group === group) : listSettingsFor(id);
    const n = defs.length;
    const changed = defs.filter((d) => isStored(d, '')).length;
    return { n, changed };
  };
  const msg = (e: unknown) => { const c = errorCode(e); return c === null ? '' : t(`cfg.err.${c}`) === `cfg.err.${c}` ? t('cfg.err.generic', { code: c }) : t(`cfg.err.${c}`); };

  async function load() {
    loadErr = '';
    try {
      const r = await request<{ settings: Record<string, unknown>; rules: Record<string, unknown>; audit: Audit[] }>('settings');
      setRuleOverrides(r.rules); setSettingOverrides(r.settings); loaded = true; rev++;
    } catch (e) { loadErr = msg(e); }
  }
  function openOwner(id: string) {
    owner = id;
    if (!group && typeof location !== 'undefined') location.hash = `#/settings/${encodeURIComponent(id)}`;
  }
  function closeOwner() {
    owner = null;
    if (!group && typeof location !== 'undefined' && location.hash.startsWith('#/settings/')) location.hash = '#/settings';
  }
  void load();
</script>

{#if owner}
  <GameSettingsSheet {owner} {request} {canWrite} {onFlash} {errorCode} embedded onClose={closeOwner} />
{:else}
  <section class="stg" data-testid="god-settings" data-group={group ?? ''}>
    <h2>{title ?? t('cfg.title')}</h2>
    <p class="stg-note">{intro ?? t('cfg.indexIntro')}</p>
    {#if loadErr}<p class="stg-err" role="alert">{loadErr}</p>{/if}
    {#if !loaded && !loadErr}<p class="stg-note">{t('cfg.loading')}</p>{/if}

    {#each owners as id (id)}
      {@const s = summary(id)}
      <button type="button" class="stg-row" data-testid="stg-owner" data-owner={id} onclick={() => openOwner(id)}>
        <span class="stg-name">{labelOf(id)} <code>{id}</code></span>
        {#if s.changed}<span class="stg-tag" data-testid="stg-changed">{t('cfg.changed')}</span>{/if}
        <small class="stg-note">{t('cfg.count', { n: s.n })}</small>
      </button>
    {:else}
      {#if loaded}<p class="stg-note">{t('cfg.none')}</p>{/if}
    {/each}
  </section>
{/if}

<style>
  .stg { display: grid; gap: 12px; min-width: 0; }
  .stg h2 { margin: 0; }
  .stg-note { margin: 0; color: var(--text-muted); font-size: 0.9em; }
  .stg-err { margin: 0; color: var(--danger); font-size: 0.9em; }
  .stg-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 12px; border-radius: 14px; border: 1px solid color-mix(in srgb, var(--border) 35%, transparent); background: var(--surface); color: var(--text); font: inherit; text-align: start; cursor: pointer; }
  .stg-name { flex: 1; min-width: 160px; font-weight: 700; }
  .stg-name code { font-size: 0.8em; color: var(--text-muted); font-weight: 400; }
  .stg-tag { padding: 1px 10px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font-size: 0.8em; font-weight: 700; }
</style>
