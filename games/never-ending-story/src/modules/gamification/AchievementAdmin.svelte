<script lang="ts">
  /**
   * God page "Achievements" (gamification 1.3.0): metrics -> achievements (tiers) -> rewards.
   * Tab 1 lists the achievement tiers of every metric (condition, reward, grants, active switch) and edits them;
   * tab 2 shows stored metric values per player. All calls go through `request` (the God shell client, same auth as every
   * admin call); the server enforces achievements:read / achievements:write, `canWrite` only hides the buttons.
   */
  import { t } from '../../lib/i18n';
  import { checkRule, type FieldIssue } from './admin';
  import type { MetricDef } from './metrics';

  type Row = Record<string, any>;
  type Request = <T = Row>(path: string, init?: RequestInit) => Promise<T>;
  type Tier = {
    key: string; metricKey: string; operator: '>='; threshold: number; tier: number; scope: 'player' | 'global'; scopeKey: string | null;
    period: 'none' | 'day' | 'week' | 'month'; repeatable: boolean; uniqueWinner: boolean; reward: { type: string; amount: number } | null;
    active: boolean; sort: number; updatedBy: string | null; updatedAt: number | null;
  };
  type Stat = { key: string; grants: number; players: number; reversed: number; lastAt: number | null };
  type Draft = {
    editing: boolean; key: string; metricKey: string; operator: string; threshold: string; tier: string; rewardType: string; rewardAmount: string;
    scope: string; scopeKey: string; period: string; repeatable: boolean; uniqueWinner: boolean; active: boolean; sort: string; reason: string;
  };

  let { request, canWrite = false, onFlash, errorCode }: {
    request: Request;
    canWrite?: boolean;
    onFlash: (msg: string) => void;
    /** Map an API error to its code, or null when the shell already handled it (401). */
    errorCode: (e: unknown) => string | null;
  } = $props();

  let tab = $state<'tiers' | 'values'>('tiers');
  let tiers = $state<Tier[]>([]);
  let metrics = $state<MetricDef[]>([]);
  let rewardTypes = $state<{ type: string; currency: string }[]>([]);
  let stats = $state<Record<string, Stat>>({});
  let ready = $state(true);
  let loaded = $state(false);
  let loadErr = $state('');
  let draft = $state<Draft | null>(null);
  let fieldErrs = $state<Record<string, string>>({});
  let formErr = $state('');
  let busy = $state(false);
  let valuesMetric = $state('');
  let valuesPlayer = $state('');
  let values = $state<{ playerId: string; nickname: string; value: number; runKey: string; updatedAt: number }[] | null>(null);
  let valuesErr = $state('');

  const label = (m: MetricDef) => (t(`gam.metric.${m.key}.label`) === `gam.metric.${m.key}.label` ? m.label : t(`gam.metric.${m.key}.label`));
  const describe = (m: MetricDef) => (t(`gam.metric.${m.key}.desc`) === `gam.metric.${m.key}.desc` ? m.description : t(`gam.metric.${m.key}.desc`));
  const unit = (key: string) => metrics.find((m) => m.key === key)?.unit ?? 'count';
  const cond = (r: Tier) => t(`gam.admin.cond.${unit(r.metricKey)}`, { n: r.threshold });
  const rewardName = (type: string) => (t(`gam.admin.reward.${type}`) === `gam.admin.reward.${type}` ? type : t(`gam.admin.reward.${type}`));
  const groups = $derived(metrics.map((m) => ({ metric: m, rows: tiers.filter((r) => r.metricKey === m.key).sort((a, b) => a.tier - b.tier) })));
  const fmt = (ms: number | null) => (typeof ms === 'number' && ms > 0 ? new Date(ms).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' }) : '–');
  const short = (id: string) => id.slice(0, 8);

  function msg(e: unknown): string {
    const code = errorCode(e);
    if (!code) return '';
    return t(`gam.admin.err.${code}`) === `gam.admin.err.${code}` ? t('gam.admin.err.generic', { code }) : t(`gam.admin.err.${code}`);
  }

  async function load(): Promise<void> {
    loadErr = '';
    try {
      const [list, st] = await Promise.all([request<Row>('achievements'), request<Row>('achievements/stats')]);
      tiers = list.rows as Tier[];
      metrics = list.metrics as MetricDef[];
      rewardTypes = list.rewardTypes;
      ready = list.ready !== false;
      stats = Object.fromEntries((st.stats as Stat[]).map((s) => [s.key, s]));
      if (!valuesMetric) valuesMetric = metrics[0]?.key ?? '';
    } catch (e) { loadErr = msg(e); }
    loaded = true;
  }
  $effect(() => { void load(); });

  function open(r: Tier | null, metricKey?: string): void {
    fieldErrs = {}; formErr = '';
    const mk = r?.metricKey ?? metricKey ?? metrics[0]?.key ?? '';
    const top = Math.max(0, ...tiers.filter((x) => x.metricKey === mk).map((x) => x.tier));
    draft = r ? {
      editing: true, key: r.key, metricKey: r.metricKey, operator: r.operator, threshold: String(r.threshold), tier: String(r.tier),
      rewardType: r.reward?.type ?? '', rewardAmount: r.reward ? String(r.reward.amount) : '', scope: r.scope, scopeKey: r.scopeKey ?? '',
      period: r.period, repeatable: r.repeatable, uniqueWinner: r.uniqueWinner, active: r.active, sort: String(r.sort), reason: '',
    } : {
      editing: false, key: '', metricKey: mk, operator: '>=', threshold: '', tier: String(top + 1), rewardType: '', rewardAmount: '', scope: 'player', scopeKey: '',
      period: 'none', repeatable: true, uniqueWinner: false, active: true, sort: String((top + 1) * 10), reason: '',
    };
  }

  const num = (s: string): number | string => (/^\d+$/.test(s.trim()) ? Number(s) : s || '');
  /** The request body, built from the form. The same checkRule the server uses says what is wrong before anything is sent. */
  function payloadOf(d: Draft): Record<string, unknown> {
    const p: Record<string, unknown> = {
      operator: d.operator, threshold: num(d.threshold), tier: num(d.tier), scope: d.scope, scopeKey: d.scopeKey.trim() || null, period: d.period,
      repeatable: d.repeatable, uniqueWinner: d.uniqueWinner, active: d.active, sort: num(d.sort),
      reward: d.rewardType || d.rewardAmount ? { type: d.rewardType || null, amount: d.rewardAmount === '' ? null : num(d.rewardAmount) } : null,
    };
    if (d.reason.trim()) p.reason = d.reason.trim();
    if (!d.editing) { p.key = d.key.trim(); p.metricKey = d.metricKey; }
    return p;
  }
  function showIssues(issues: FieldIssue[]): void {
    fieldErrs = {};
    for (const i of issues) fieldErrs[i.field.split('.')[0]!] = t(`gam.admin.err.${i.code}`) === `gam.admin.err.${i.code}` ? i.code : t(`gam.admin.err.${i.code}`);
  }

  async function save(): Promise<void> {
    if (!draft || busy) return;
    const body = payloadOf(draft);
    const base = draft.editing ? (tiers.find((r) => r.key === draft!.key) ?? null) : null;
    const checked = checkRule(body, base as never);
    if (!checked.ok) { showIssues(checked.errors); return; }
    busy = true; formErr = ''; fieldErrs = {};
    try {
      if (draft.editing) await request(`achievements/${encodeURIComponent(draft.key)}`, { method: 'PUT', body: JSON.stringify(body) });
      else await request('achievements', { method: 'POST', body: JSON.stringify(body) });
      draft = null;
      onFlash(t('gam.admin.saved'));
      await load();
    } catch (e) {
      const issues = (e as { data?: { errors?: FieldIssue[] } }).data?.errors;
      if (issues?.length) showIssues(issues); else formErr = msg(e);
    } finally { busy = false; }
  }

  async function toggle(r: Tier): Promise<void> {
    if (!canWrite || busy) return;
    busy = true;
    try {
      await request(`achievements/${encodeURIComponent(r.key)}`, { method: 'PUT', body: JSON.stringify({ active: !r.active, reason: r.active ? 'deactivated from the admin page' : 'activated from the admin page' }) });
      onFlash(t(r.active ? 'gam.admin.deactivated' : 'gam.admin.activated'));
      await load();
    } catch (e) { onFlash(msg(e)); } finally { busy = false; }
  }

  async function loadValues(): Promise<void> {
    valuesErr = '';
    if (!valuesMetric) return;
    try {
      const q = new URLSearchParams({ metric: valuesMetric, limit: '50' });
      if (valuesPlayer.trim()) q.set('player', valuesPlayer.trim());
      const out = await request<Row>(`achievements/metrics/values?${q}`);
      values = out.rows;
      if (out.ready === false) valuesErr = t('gam.admin.err.migration-missing');
    } catch (e) { values = null; valuesErr = msg(e); }
  }
  $effect(() => { if (tab === 'values' && valuesMetric) void loadValues(); });
</script>

<section class="achad" data-testid="god-achievements">
  <h2>{t('gam.admin.title')}</h2>
  <p class="achad-note">{t('gam.admin.intro')}</p>
  {#if !ready}<p class="achad-warn" role="status" data-testid="achad-not-ready">{t('gam.admin.notReady')}</p>{/if}
  {#if loadErr}<p class="achad-err" role="alert">{loadErr}</p>{/if}

  <div class="achad-tabs" role="tablist">
    <button type="button" role="tab" class="achad-chip" class:on={tab === 'tiers'} aria-selected={tab === 'tiers'} data-testid="achad-tab-tiers" onclick={() => (tab = 'tiers')}>{t('gam.admin.tab.tiers')}</button>
    <button type="button" role="tab" class="achad-chip" class:on={tab === 'values'} aria-selected={tab === 'values'} data-testid="achad-tab-values" onclick={() => (tab = 'values')}>{t('gam.admin.tab.values')}</button>
  </div>

  {#if tab === 'tiers'}
    {#if !loaded}<p class="achad-note">{t('gam.admin.loading')}</p>{/if}
    {#each groups as g (g.metric.key)}
      <section class="achad-group" data-testid="achad-metric" data-metric={g.metric.key}>
        <header class="achad-ghead">
          <div class="achad-gtext"><h3>{label(g.metric)} <code>{g.metric.key}</code></h3><p class="achad-note">{describe(g.metric)}</p></div>
          {#if canWrite}<button type="button" class="achad-btn" data-testid="achad-new" disabled={!ready} onclick={() => open(null, g.metric.key)}>＋ {t('gam.admin.newTier')}</button>{/if}
        </header>
        <div class="achad-table" role="table" aria-label={label(g.metric)}>
          <div class="achad-tr achad-th" role="row">
            <span role="columnheader">{t('gam.admin.col.tier')}</span><span role="columnheader">{t('gam.admin.col.condition')}</span><span role="columnheader">{t('gam.admin.col.reward')}</span><span role="columnheader">{t('gam.admin.col.grants')}</span><span role="columnheader">{t('gam.admin.col.active')}</span><span role="columnheader"></span>
          </div>
          {#each g.rows as r (r.key)}
            {@const s = stats[r.key]}
            <div class="achad-tr" class:off={!r.active} role="row" data-testid="achad-row" data-key={r.key} data-active={String(r.active)}>
              <span role="cell" class="achad-tier" data-label={t('gam.admin.col.tier')}><b>{r.tier}</b><code>{r.key}</code></span>
              <span role="cell" data-label={t('gam.admin.col.condition')}>{cond(r)}</span>
              <span role="cell" data-label={t('gam.admin.col.reward')} data-testid="achad-reward">
                {#if r.reward}<span class="achad-reward">{r.reward.amount} × {rewardName(r.reward.type)}</span>{:else}<span class="achad-none">{t('gam.admin.noReward')}</span>{/if}
              </span>
              <span role="cell" data-label={t('gam.admin.col.grants')} data-testid="achad-grants">{t('gam.admin.grantsOf', { n: s?.grants ?? 0, p: s?.players ?? 0 })}</span>
              <span role="cell" data-label={t('gam.admin.col.active')}>
                <button type="button" role="switch" class="achad-switch" aria-checked={r.active} aria-label={t('gam.admin.activeFor', { key: r.key })} data-testid="achad-active" disabled={!canWrite || !ready || busy} onclick={() => toggle(r)}><i></i></button>
              </span>
              <span role="cell" class="achad-act">{#if canWrite}<button type="button" class="achad-btn" data-testid="achad-edit" disabled={!ready} onclick={() => open(r)}>{t('gam.admin.edit')}</button>{/if}</span>
            </div>
          {:else}
            <p class="achad-note achad-empty">{t('gam.admin.empty')}</p>
          {/each}
        </div>
      </section>
    {/each}
  {:else}
    <form class="achad-values-bar" onsubmit={(e) => { e.preventDefault(); void loadValues(); }}>
      <label>{t('gam.admin.metric')}
        <select bind:value={valuesMetric} data-testid="achad-values-metric">{#each metrics as m (m.key)}<option value={m.key}>{label(m)}</option>{/each}</select>
      </label>
      <label>{t('gam.admin.player')}
        <input bind:value={valuesPlayer} placeholder={t('gam.admin.playerHint')} data-testid="achad-values-player" />
      </label>
      <button type="submit" class="achad-btn">{t('gam.admin.find')}</button>
    </form>
    {#if valuesErr}<p class="achad-err" role="alert">{valuesErr}</p>{/if}
    <p class="achad-note">{t('gam.admin.valuesNote')}</p>
    <div class="achad-table achad-vtable" role="table">
      <div class="achad-tr achad-th" role="row"><span role="columnheader">{t('gam.admin.player')}</span><span role="columnheader">{t('gam.admin.value')}</span><span role="columnheader">{t('gam.admin.run')}</span><span role="columnheader">{t('gam.admin.updated')}</span></div>
      {#each values ?? [] as v (v.playerId)}
        <div class="achad-tr" role="row" data-testid="achad-value-row">
          <span role="cell" data-label={t('gam.admin.player')}>{v.nickname || '–'} <code>{short(v.playerId)}</code></span>
          <span role="cell" data-label={t('gam.admin.value')}><b>{v.value}</b></span>
          <span role="cell" data-label={t('gam.admin.run')}><code>{v.runKey || '–'}</code></span>
          <span role="cell" data-label={t('gam.admin.updated')}>{fmt(v.updatedAt)}</span>
        </div>
      {:else}
        <p class="achad-note achad-empty">{t('gam.admin.noValues')}</p>
      {/each}
    </div>
  {/if}
</section>

{#if draft}
  <div class="achad-scrim" data-testid="achad-sheet" role="presentation" onclick={(e) => { if (e.target === e.currentTarget && !busy) draft = null; }}>
    <div class="achad-sheet" role="dialog" aria-modal="true" aria-label={draft.editing ? t('gam.admin.editTitle', { key: draft.key }) : t('gam.admin.newTitle')}>
    <form class="achad-form" onsubmit={(e) => { e.preventDefault(); void save(); }}>
      <header class="achad-shead">
        <h3>{draft.editing ? t('gam.admin.editTitle', { key: draft.key }) : t('gam.admin.newTitle')}</h3>
        <button type="button" class="achad-close" aria-label={t('gam.admin.close')} data-testid="achad-close" onclick={() => { if (!busy) draft = null; }}>✕</button>
      </header>
      <label>{t('gam.admin.f.key')}
        <input bind:value={draft.key} readonly={draft.editing} data-testid="achad-f-key" maxlength="48" autocomplete="off" />
        {#if fieldErrs.key}<small class="achad-err">{fieldErrs.key}</small>{/if}
      </label>
      <label>{t('gam.admin.f.metric')}
        <select bind:value={draft.metricKey} disabled={draft.editing} data-testid="achad-f-metric">{#each metrics as m (m.key)}<option value={m.key}>{label(m)}</option>{/each}</select>
        {#if fieldErrs.metricKey}<small class="achad-err">{fieldErrs.metricKey}</small>{/if}
      </label>
      <div class="achad-pair">
        <label>{t('gam.admin.f.operator')}
          <select bind:value={draft.operator} data-testid="achad-f-operator"><option value=">=">≥</option></select>
        </label>
        <label>{t('gam.admin.f.threshold')}
          <input bind:value={draft.threshold} inputmode="numeric" data-testid="achad-f-threshold" />
          {#if fieldErrs.threshold}<small class="achad-err">{fieldErrs.threshold}</small>{/if}
        </label>
        <label>{t('gam.admin.f.tier')}
          <input bind:value={draft.tier} inputmode="numeric" data-testid="achad-f-tier" />
          {#if fieldErrs.tier}<small class="achad-err">{fieldErrs.tier}</small>{/if}
        </label>
      </div>
      <fieldset class="achad-reward-box">
        <legend>{t('gam.admin.f.reward')}</legend>
        <div class="achad-pair">
          <label>{t('gam.admin.f.rewardType')}
            <select bind:value={draft.rewardType} data-testid="achad-f-reward-type">
              <option value="">{t('gam.admin.noReward')}</option>
              {#each rewardTypes as r (r.type)}<option value={r.type}>{rewardName(r.type)}</option>{/each}
            </select>
          </label>
          <label>{t('gam.admin.f.rewardAmount')}
            <input bind:value={draft.rewardAmount} inputmode="numeric" data-testid="achad-f-reward-amount" disabled={!draft.rewardType} />
          </label>
        </div>
        {#if fieldErrs.reward}<small class="achad-err" data-testid="achad-f-reward-err">{fieldErrs.reward}</small>{/if}
        <p class="achad-note">{t('gam.admin.f.rewardHint')}</p>
      </fieldset>
      <label class="achad-inline"><input type="checkbox" bind:checked={draft.active} data-testid="achad-f-active" /> {t('gam.admin.f.active')}</label>
      <details class="achad-adv">
        <summary>{t('gam.admin.f.advanced')}</summary>
        <div class="achad-pair">
          <label>{t('gam.admin.f.scope')}
            <select bind:value={draft.scope} data-testid="achad-f-scope"><option value="player">{t('gam.admin.scope.player')}</option><option value="global">{t('gam.admin.scope.global')}</option></select>
          </label>
          <label>{t('gam.admin.f.period')}
            <select bind:value={draft.period} data-testid="achad-f-period">{#each ['none', 'day', 'week', 'month'] as p (p)}<option value={p}>{t(`gam.admin.period.${p}`)}</option>{/each}</select>
          </label>
        </div>
        <label>{t('gam.admin.f.scopeKey')}
          <input bind:value={draft.scopeKey} maxlength="40" />
          {#if fieldErrs.scopeKey}<small class="achad-err">{fieldErrs.scopeKey}</small>{/if}
        </label>
        <label class="achad-inline"><input type="checkbox" bind:checked={draft.repeatable} /> {t('gam.admin.f.repeatable')}</label>
        <label class="achad-inline"><input type="checkbox" bind:checked={draft.uniqueWinner} disabled={draft.scope !== 'global'} data-testid="achad-f-unique" /> {t('gam.admin.f.uniqueWinner')}</label>
        {#if fieldErrs.uniqueWinner}<small class="achad-err">{fieldErrs.uniqueWinner}</small>{/if}
        <label>{t('gam.admin.f.sort')}
          <input bind:value={draft.sort} inputmode="numeric" />
          {#if fieldErrs.sort}<small class="achad-err">{fieldErrs.sort}</small>{/if}
        </label>
      </details>
      <label>{t('gam.admin.f.reason')}
        <input bind:value={draft.reason} maxlength="500" placeholder={t('gam.admin.f.reasonHint')} data-testid="achad-f-reason" />
        {#if fieldErrs.reason}<small class="achad-err">{fieldErrs.reason}</small>{/if}
      </label>
      {#if formErr}<p class="achad-err" role="alert" data-testid="achad-form-err">{formErr}</p>{/if}
      <footer class="achad-foot">
        <button type="button" class="achad-btn" disabled={busy} onclick={() => (draft = null)}>{t('gam.admin.cancel')}</button>
        <button type="submit" class="achad-btn achad-pri" data-testid="achad-save" disabled={busy}>{busy ? t('gam.admin.saving') : t('gam.admin.save')}</button>
      </footer>
    </form>
    </div>
  </div>
{/if}

<style>
  .achad { display: grid; gap: 12px; min-width: 0; container-type: inline-size; }
  .achad h2, .achad h3 { margin: 0; }
  .achad h3 { font-size: 1em; display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; }
  .achad code { font-size: 0.8em; color: var(--text-muted); word-break: break-all; }
  .achad-note { margin: 0; color: var(--text-muted); font-size: 0.9em; }
  .achad-warn { margin: 0; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--accent); color: var(--text); background: color-mix(in srgb, var(--accent) 14%, transparent); }
  .achad-err { margin: 0; color: var(--danger); font-size: 0.9em; }
  .achad-tabs { display: flex; gap: 8px; flex-wrap: wrap; }
  .achad-chip { min-height: 36px; padding: 4px 14px; border-radius: 999px; border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink); font: inherit; font-weight: 600; cursor: pointer; }
  .achad-chip.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .achad-group { display: grid; gap: 8px; padding: 12px; border-radius: 14px; border: 1px solid color-mix(in srgb, var(--border) 35%, transparent); background: var(--surface); }
  .achad-ghead { display: flex; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
  .achad-gtext { flex: 1; min-width: 200px; display: grid; gap: 4px; }
  .achad-btn { min-height: 36px; padding: 4px 12px; border-radius: 10px; border: 1px solid var(--accent); background: var(--chip); color: var(--chip-ink); font: inherit; font-weight: 700; cursor: pointer; }
  .achad-btn:disabled { opacity: 0.45; cursor: default; }
  .achad-pri { background: var(--accent); color: var(--accent-ink); }
  .achad-table { display: grid; gap: 6px; }
  .achad-tr { display: grid; gap: 4px 12px; align-items: center; padding: 8px 10px; border-radius: 10px; background: var(--surface-2); border: 1px solid color-mix(in srgb, var(--border) 25%, transparent); }
  .achad-tr.off { opacity: 0.6; }
  .achad-th { display: none; background: transparent; border: 0; padding-block: 0; color: var(--text-muted); font-size: 0.85em; font-weight: 700; }
  .achad-tr > span[data-label]::before { content: attr(data-label) ': '; color: var(--text-muted); font-size: 0.85em; }
  .achad-tier { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .achad-tier::before { content: none !important; }
  .achad-reward { display: inline-block; padding: 1px 10px; border-radius: 999px; background: var(--coin); color: var(--coin-ink); font-weight: 800; font-size: 0.9em; }
  .achad-none { color: var(--text-muted); }
  .achad-act { justify-self: start; }
  .achad-empty { padding: 6px 2px; }
  .achad-switch { width: 46px; height: 26px; padding: 2px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface); cursor: pointer; display: inline-flex; align-items: center; }
  .achad-switch i { width: 20px; height: 20px; border-radius: 50%; background: var(--text-muted); transition: transform 0.15s; }
  .achad-switch[aria-checked='true'] { background: var(--accent); border-color: var(--accent); }
  .achad-switch[aria-checked='true'] i { transform: translateX(20px); background: var(--accent-ink); }
  .achad-switch:disabled { opacity: 0.5; cursor: default; }
  .achad-values-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; }
  .achad-values-bar label { display: grid; gap: 4px; }
  @container (min-width: 640px) {
    .achad-tr { grid-template-columns: minmax(130px, 1.3fr) 1fr 1.2fr 1.1fr 70px auto; }
    .achad-vtable .achad-tr { grid-template-columns: 1.6fr 0.6fr 1fr 1fr; }
    .achad-th { display: grid; }
    .achad-tr > span[data-label]::before { content: none; }
  }
  .achad-scrim { position: fixed; inset: 0; z-index: 60; background: var(--scrim); display: flex; align-items: center; justify-content: center; padding: 12px; }
  .achad-sheet { width: min(560px, 100%); max-height: min(92vh, 860px); overflow: auto; overscroll-behavior: contain; padding: 16px; border-radius: 16px; background: var(--surface); border: 1px solid var(--accent); color: var(--text); }
  .achad-form { display: grid; gap: 10px; }
  .achad-shead { display: flex; align-items: center; gap: 10px; }
  .achad-shead h3 { flex: 1; min-width: 0; word-break: break-all; }
  .achad-close { width: 40px; height: 40px; padding: 0; display: grid; place-items: center; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--border) 45%, transparent); background: transparent; color: var(--text); font-size: 18px; cursor: pointer; }
  .achad-form label, .achad-values-bar label { display: grid; gap: 4px; font-size: 0.95em; }
  .achad-form input:not([type='checkbox']), .achad-form select, .achad-values-bar input, .achad-values-bar select { padding: 9px 10px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; min-width: 0; }
  .achad-form input[readonly], .achad-form select:disabled { opacity: 0.65; }
  .achad-pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }
  .achad-reward-box { border: 1px solid var(--border); border-radius: 12px; padding: 8px 10px; display: grid; gap: 6px; }
  .achad-inline { display: flex !important; align-items: center; gap: 8px; }
  .achad-adv { border: 1px solid var(--border); border-radius: 12px; padding: 8px 10px; display: grid; gap: 8px; }
  .achad-adv summary { cursor: pointer; font-weight: 700; }
  .achad-foot { display: flex; justify-content: flex-end; gap: 8px; }
</style>
