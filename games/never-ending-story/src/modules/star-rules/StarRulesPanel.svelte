<script lang="ts">
  /**
   * God page "Star rules" (module `star-rules`): every registered game with the thresholds in force, a plain-language preview,
   * and a form to change them (all levels, or one level / difficulty). A friendly view over the rules store: the Worker checks and
   * builds the rule set. Changes apply to new results only; stored best stars are not recomputed.
   * The server enforces minigame:configure and the feature flag; `canWrite` only hides buttons.
   */
  import { t, getLocale } from '../../lib/i18n';
  import { labelOf } from '../rules/engine.ts';
  import { setRuleOverrides, keyOf } from '../rules/registry.ts';
  import '../rules/discover.ts';
  import { effectiveSettings, previewStars, describeStarRule, registeredStarGames, starId, starSettingsErrors, type StarSettings } from './api.ts';
  import type { RuleSet } from '../rules/engine.ts';

  type Row = Record<string, any>;
  type Request = <T = Row>(path: string, init?: RequestInit) => Promise<T>;
  type Audit = { at: number; actor: string; key: string; action: 'set' | 'reset' };
  type Game = ReturnType<typeof registeredStarGames>[number];
  type Draft = { gameId: string; scope: string; custom: boolean; metrics: Record<string, { three: string | number | null; two: string | number | null }>; flags: string[] };
  let { request, canWrite = false, onFlash, errorCode, gameId = null, embedded = false }: {
    request: Request; canWrite?: boolean; onFlash: (msg: string) => void; errorCode: (e: unknown) => string | null;
    /** When set, only this game's card is shown (the game's own admin page). Null lists every registered game. */
    gameId?: string | null;
    /** Hide the page title when a parent tab already names this panel. */
    embedded?: boolean;
  } = $props();

  const locale = getLocale();
  let stored = $state<Record<string, RuleSet>>({});
  let audit = $state<Audit[]>([]);
  let loaded = $state(false);
  let loadErr = $state('');
  let draft = $state<Draft | null>(null);
  let formErr = $state('');
  let busy = $state(false);

  const games = $derived(registeredStarGames().filter((g) => !gameId || g.gameId === gameId).sort((a, b) => (a.gameId === 'hints' ? -1 : b.gameId === 'hints' ? 1 : a.gameId.localeCompare(b.gameId))));
  const shownAudit = $derived(gameId ? audit.filter((a) => a.key === starId(gameId) || a.key.startsWith(`${starId(gameId)}@`)) : audit);
  const game = (id: string): Game => registeredStarGames().find((g) => g.gameId === id)!;
  const name = (g: Game) => labelOf(g.def.label, locale, g.gameId);
  const isSet = (g: Game) => Object.keys(stored).some((k) => k === starId(g.gameId) || k.startsWith(`${starId(g.gameId)}@`));
  const fmt = (ms: number) => new Date(ms).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  const msg = (e: unknown) => { const c = errorCode(e); return c === null ? '' : t(`stars.err.${c}`) === `stars.err.${c}` ? t('stars.err.generic', { code: c }) : t(`stars.err.${c}`); };

  /** Text of the rule in force for a game (its own scope key is not needed: the page shows the whole-game rule, scopes are in the sheet). */
  function lines(g: Game): string[] {
    const set = stored[starId(g.gameId)];
    if (set) return describeStarRule(g.gameId, set, locale);
    const e = effectiveSettings(g.gameId, null);
    return e.settings ? previewStars(g.def, e.settings, locale) : [];
  }
  const scopedCount = (g: Game) => Object.keys(stored).filter((k) => k.startsWith(`${starId(g.gameId)}@`)).length;

  async function load() {
    loadErr = '';
    try {
      const r = await request<{ rules: Record<string, RuleSet>; audit: Audit[] }>('star-rules');
      stored = r.rules; audit = r.audit; setRuleOverrides(r.rules); loaded = true;
    } catch (e) { loadErr = msg(e); }
  }
  void load();

  const toForm = (v: number | null) => (v === null ? '' : String(v));
  function draftFor(gameId: string, scope: string): Draft {
    const g = game(gameId);
    const e = effectiveSettings(gameId, scope || null);
    if (!e.settings) return { gameId, scope, custom: true, metrics: {}, flags: [] };
    return {
      gameId, scope, custom: false,
      metrics: Object.fromEntries(g.def.metrics.map((m) => [m.id, { three: toForm(e.settings!.metrics[m.id]?.three ?? null), two: toForm(e.settings!.metrics[m.id]?.two ?? null) }])),
      flags: [...(e.settings.flags ?? [])],
    };
  }
  function open(g: Game, scope = '') { formErr = ''; draft = draftFor(g.gameId, scope); }
  function pickScope(scope: string) { if (draft) { formErr = ''; draft = draftFor(draft.gameId, scope); } }

  const num = (v: string | number | null | undefined): number | null => (v === '' || v === null || v === undefined ? null : Number(v));
  function settingsOf(d: Draft): StarSettings {
    return { metrics: Object.fromEntries(Object.entries(d.metrics).map(([id, v]) => [id, { three: num(v.three), two: num(v.two) }])), flags: d.flags };
  }
  const issue = (d: Draft): string => {
    const g = game(d.gameId);
    const problems = starSettingsErrors(g.def.metrics, settingsOf(d), (g.def.flags ?? []).map((f) => f.id));
    if (!problems.length) return '';
    return problems.some((p) => p.includes('limit must be')) ? t('stars.err.order') : problems.some((p) => p.includes('needs a 3-star')) ? t('stars.err.needThree') : t('stars.err.range');
  };
  const preview = $derived.by(() => {
    if (!draft || draft.custom) return [] as string[];
    const g = game(draft.gameId);
    return starSettingsErrors(g.def.metrics, settingsOf(draft), (g.def.flags ?? []).map((f) => f.id)).length ? [] : previewStars(g.def, settingsOf(draft), locale);
  });

  const path = (d: Draft) => `star-rules/${encodeURIComponent(d.gameId)}${d.scope ? `?scope=${encodeURIComponent(d.scope)}` : ''}`;
  async function save() {
    if (!draft || draft.custom) return;
    const problem = issue(draft);
    if (problem) { formErr = problem; return; }
    const g = game(draft.gameId);
    busy = true; formErr = '';
    const s = settingsOf(draft);
    const body = { metrics: Object.fromEntries(g.def.metrics.map((m) => [m.id, { ...s.metrics[m.id], better: m.better }])), flags: s.flags };
    try {
      await request(path(draft), { method: 'PUT', body: JSON.stringify(body) });
      onFlash(t('stars.saved')); draft = null; await load();
    } catch (e) { formErr = msg(e); } finally { busy = false; }
  }
  async function reset() {
    if (!draft) return;
    busy = true; formErr = '';
    try { await request(path(draft), { method: 'DELETE' }); onFlash(t('stars.resetDone')); draft = null; await load(); }
    catch (e) { formErr = msg(e); } finally { busy = false; }
  }
</script>

<section class="srp" data-testid="god-star-rules" data-scope={gameId ?? 'all'}>
  {#if !embedded}<h2>{t('stars.title')}</h2>{/if}
  <p class="srp-note">{t('stars.intro')}</p>
  {#if loadErr}<p class="srp-err" role="alert">{loadErr}</p>{/if}
  {#if !loaded && !loadErr}<p class="srp-note">{t('stars.loading')}</p>{/if}

  {#if loaded && gameId && !games.length}<p class="srp-note" data-testid="star-missing">{t('stars.missing')}</p>{/if}
  {#each games as g (g.gameId)}
    <article class="srp-card" data-testid="star-game" data-game={g.gameId} data-changed={String(isSet(g))}>
      <header>
        <h3>{name(g)} <code>{g.gameId}</code></h3>
        {#if isSet(g)}<span class="srp-tag" data-testid="star-changed">{t('stars.changed')}</span>{/if}
        {#if scopedCount(g)}<span class="srp-tag srp-soft">{t('stars.scoped', { n: scopedCount(g) })}</span>{/if}
        {#if canWrite}<button type="button" class="srp-btn" data-testid="star-edit" onclick={() => open(g)}>{t('stars.edit')}</button>{/if}
      </header>
      <ul class="srp-lines" data-testid="star-preview">{#each lines(g) as l (l)}<li>{l}</li>{/each}</ul>
      {#if g.def.fallback && !isSet(g)}<p class="srp-note">{t('stars.sharedFrom', { game: g.def.fallback })}</p>{/if}
    </article>
  {/each}

  {#if shownAudit.length}
    <details class="srp-audit"><summary>{t('stars.audit')}</summary>
      <ul>{#each shownAudit as a (a.at + a.key)}<li data-testid="star-audit-row"><code>{a.key.replace('stars:', '')}</code> · {t(`stars.audit.${a.action}`)} · {a.actor} · {fmt(a.at)}</li>{/each}</ul>
    </details>
  {/if}
  <p class="srp-note">{t('stars.appliesNew')}</p>
</section>

{#if draft}
  {@const g = game(draft.gameId)}
  <div class="srp-scrim" role="presentation" data-testid="star-sheet" onclick={(e) => { if (e.target === e.currentTarget && !busy) draft = null; }}>
    <div class="srp-sheet" role="dialog" aria-modal="true" aria-label={name(g)}>
      <header class="srp-shead">
        <h3>{name(g)} <code>{keyOf(g.gameId, draft.scope)}</code></h3>
        <button type="button" class="srp-close" aria-label={t('stars.close')} data-testid="star-close" onclick={() => { if (!busy) draft = null; }}>✕</button>
      </header>
      {#if g.def.scopes?.length}
        <label class="srp-scope">{t('stars.scope')}
          <select value={draft.scope} onchange={(e) => pickScope(e.currentTarget.value)} data-testid="star-scope">
            <option value="">{t('stars.allScopes')}</option>
            {#each g.def.scopes as s (s)}<option value={s}>{s}</option>{/each}
          </select>
        </label>
      {/if}
      {#if draft.custom}
        <p class="srp-note" data-testid="star-custom">{t('stars.customRule')}</p>
      {:else}
        <div class="srp-grid srp-head" aria-hidden="true"><span></span><span>{t('stars.f.three')}</span><span>{t('stars.f.two')}</span></div>
        {#each g.def.metrics as m (m.id)}
          <div class="srp-grid" data-testid="star-metric" data-metric={m.id}>
            <span class="srp-mname">{labelOf(m.label, locale, m.id)}<small>{m.better === 'lower' ? t('stars.lower') : t('stars.higher')}</small></span>
            <input type="number" inputmode="decimal" min="0" step={m.integer ? 1 : 'any'} placeholder={t('stars.f.noLimit')} bind:value={draft.metrics[m.id].three} aria-label={`${labelOf(m.label, locale, m.id)} ${t('stars.f.three')}`} data-testid="star-three" disabled={busy} />
            <input type="number" inputmode="decimal" min="0" step={m.integer ? 1 : 'any'} placeholder={t('stars.f.noLimit')} bind:value={draft.metrics[m.id].two} aria-label={`${labelOf(m.label, locale, m.id)} ${t('stars.f.two')}`} data-testid="star-two" disabled={busy} />
          </div>
        {/each}
        {#if g.def.flags?.length}
          <fieldset class="srp-flags"><legend>{t('stars.f.flags')}</legend>
            {#each g.def.flags as f (f.id)}
              <label class="srp-inline"><input type="checkbox" checked={draft.flags.includes(f.id)} disabled={busy} data-testid="star-flag" data-flag={f.id}
                onchange={(e) => { if (draft) draft.flags = e.currentTarget.checked ? [...draft.flags, f.id] : draft.flags.filter((x) => x !== f.id); }} /> {labelOf(f.label, locale, f.id)}</label>
            {/each}
          </fieldset>
        {/if}
        <div class="srp-prev" data-testid="star-sheet-preview"><b>{t('stars.f.preview')}</b>
          {#if preview.length}<ul>{#each preview as l (l)}<li>{l}</li>{/each}</ul>{/if}
        </div>
      {/if}
      {#if formErr}<p class="srp-err" role="alert" data-testid="star-error">{formErr}</p>{/if}
      <footer class="srp-foot">
        <button type="button" class="srp-btn" onclick={reset} disabled={busy} data-testid="star-reset">{t('stars.reset')}</button>
        {#if !draft.custom}<button type="button" class="srp-btn srp-pri" onclick={save} disabled={busy} data-testid="star-save">{t('stars.save')}</button>{/if}
      </footer>
    </div>
  </div>
{/if}

<style>
  .srp { display: grid; gap: 12px; min-width: 0; }
  .srp h2, .srp h3 { margin: 0; }
  .srp h3 { font-size: 1em; }
  .srp code { font-size: 0.8em; color: var(--text-muted); word-break: break-all; }
  .srp-note { margin: 0; color: var(--text-muted); font-size: 0.9em; }
  .srp-err { margin: 0; color: var(--danger); font-size: 0.9em; }
  .srp-card { display: grid; gap: 6px; padding: 12px; border-radius: 14px; border: 1px solid color-mix(in srgb, var(--border) 35%, transparent); background: var(--surface); }
  .srp-card header { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .srp-card header h3 { flex: 1; min-width: 160px; }
  .srp-lines { margin: 0; padding-left: 18px; display: grid; gap: 2px; }
  .srp-tag { padding: 1px 10px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font-size: 0.8em; font-weight: 700; }
  .srp-soft { background: var(--chip); color: var(--chip-ink); border: 1px solid var(--border); }
  .srp-btn { min-height: 36px; padding: 4px 12px; border-radius: 10px; border: 1px solid var(--accent); background: var(--chip); color: var(--chip-ink); font: inherit; font-weight: 700; cursor: pointer; }
  .srp-btn:disabled { opacity: 0.45; cursor: default; }
  .srp-pri { background: var(--accent); color: var(--accent-ink); }
  .srp-audit ul { margin: 6px 0 0; padding-left: 18px; font-size: 0.9em; }
  .srp-scrim { position: fixed; inset: 0; z-index: 60; background: var(--scrim); display: flex; align-items: center; justify-content: center; padding: 12px; }
  .srp-sheet { width: min(560px, 100%); max-height: min(92vh, 860px); overflow: auto; overscroll-behavior: contain; display: grid; gap: 12px; padding: 16px; border-radius: 16px; background: var(--surface); border: 1px solid var(--accent); color: var(--text); }
  .srp-shead { display: flex; align-items: center; gap: 10px; }
  .srp-shead h3 { flex: 1; min-width: 0; }
  .srp-close { width: 40px; height: 40px; padding: 0; display: grid; place-items: center; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--border) 45%, transparent); background: transparent; color: var(--text); font-size: 18px; cursor: pointer; }
  .srp-scope { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-weight: 600; }
  .srp-scope select, .srp-grid input { padding: 8px 10px; min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; min-width: 0; }
  .srp-grid { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr); gap: 8px; align-items: center; }
  .srp-head { color: var(--text-muted); font-size: 0.85em; font-weight: 700; }
  .srp-mname { display: grid; font-weight: 600; }
  .srp-mname small { color: var(--text-muted); font-weight: 400; }
  .srp-flags { border: 1px solid var(--border); border-radius: 12px; padding: 8px 10px; display: grid; gap: 6px; }
  .srp-inline { display: flex; align-items: center; gap: 8px; }
  .srp-prev { padding: 10px 12px; border-radius: 12px; background: var(--surface-2); border: 1px solid color-mix(in srgb, var(--border) 30%, transparent); }
  .srp-prev ul { margin: 6px 0 0; padding-left: 18px; }
  .srp-foot { display: flex; justify-content: flex-end; gap: 8px; }
</style>
