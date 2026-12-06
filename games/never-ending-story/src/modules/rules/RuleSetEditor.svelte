<script lang="ts">
  /**
   * Generic rule set editor (module `rules`): ordered rules, each one `all` / `any` of comparisons over the registered metrics and an
   * outcome, plus the fallback. Knows nothing about what the outcome means. A rule whose condition nests deeper than one group is shown
   * as text and kept as it is (it can be moved or removed, not edited). Remount with `{#key}` to load a different value.
   */
  import { untrack } from 'svelte';
  import { t, getLocale } from '../../lib/i18n';
  import { OPS, labelOf, type Cond, type Op, type Outcome, type RuleSet, type Value } from './engine.ts';
  import { describeCond, OP_TEXT, outcomeText } from './describe.ts';
  import type { RuleSetDef } from './registry.ts';

  type Row = { mode: 'all' | 'any'; conds: { metric: string; op: Op; value: string | number }[]; then: Outcome; frozen: Cond | null };
  let { def, value, onChange, disabled = false }: { def: Pick<RuleSetDef, 'metrics' | 'outcomes' | 'outcomeLabel'>; value: RuleSet; onChange: (set: RuleSet) => void; disabled?: boolean } = $props();

  const locale = getLocale();
  const isLeaf = (c: Cond): c is { metric: string; op: Op; value: Value } => 'metric' in c;
  const spec = (id: string) => def.metrics.find((m) => m.id === id);
  const isBool = (id: string) => spec(id)?.type === 'boolean';

  function toRow(r: { when: Cond; then: Outcome }): Row {
    const w = r.when;
    const group = isLeaf(w) ? { mode: 'all' as const, list: [w] } : 'all' in w ? { mode: 'all' as const, list: w.all } : { mode: 'any' as const, list: w.any };
    if (!group.list.every(isLeaf)) return { mode: 'all', conds: [], then: r.then, frozen: w };
    return { mode: group.mode, conds: group.list.map((c) => ({ metric: c.metric, op: c.op, value: String(c.value) })), then: r.then, frozen: null };
  }
  let rows = $state<Row[]>(untrack(() => value.rules).map(toRow));
  let otherwise = $state<Outcome>(untrack(() => value.otherwise));

  const leafOf = (c: Row['conds'][number]): Cond => ({ metric: c.metric, op: c.op, value: isBool(c.metric) ? c.value === 'true' : Number(c.value) });
  function build(): RuleSet {
    return {
      rules: rows.map((r) => ({
        when: r.frozen ?? (r.conds.length === 1 ? leafOf(r.conds[0]) : ({ [r.mode]: r.conds.map(leafOf) } as Cond)),
        then: r.then,
      })),
      otherwise,
    };
  }
  const emit = () => onChange(build());
  const addRule = () => { rows.push({ mode: 'all', conds: [{ metric: def.metrics[0].id, op: isBool(def.metrics[0].id) ? '==' : '<=', value: isBool(def.metrics[0].id) ? 'true' : '0' }], then: def.outcomes[0], frozen: null }); emit(); };
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= rows.length) return; [rows[i], rows[j]] = [rows[j], rows[i]]; emit(); };
  const dropRule = (i: number) => { rows.splice(i, 1); emit(); };
  const addCond = (r: Row) => { const m = def.metrics[0].id; r.conds.push({ metric: m, op: isBool(m) ? '==' : '<=', value: isBool(m) ? 'true' : '0' }); emit(); };
  const dropCond = (r: Row, k: number) => { r.conds.splice(k, 1); emit(); };
  function pickMetric(c: Row['conds'][number]) {
    if (isBool(c.metric)) { c.op = '=='; c.value = 'true'; } else if (c.value === 'true' || c.value === 'false') { c.op = '<='; c.value = '0'; }
    emit();
  }
  const outcomeName = (o: Outcome) => outcomeText(def, o, locale);
  const metricName = (id: string) => labelOf(spec(id)?.label, locale, id);
</script>

<div class="rse" data-testid="rule-editor">
  {#each rows as r, i (i)}
    <div class="rse-rule" data-testid="rule-row">
      <div class="rse-head">
        <b>{t('rules.edit.rule', { n: i + 1 })}</b>
        {#if !r.frozen && r.conds.length > 1}
          <select bind:value={r.mode} onchange={emit} {disabled} aria-label={t('rules.edit.mode')} data-testid="rule-mode">
            <option value="all">{t('rules.edit.all')}</option><option value="any">{t('rules.edit.any')}</option>
          </select>
        {/if}
        <span class="rse-tools">
          <button type="button" class="rse-ic" onclick={() => move(i, -1)} disabled={disabled || i === 0} aria-label={t('rules.edit.up')}>↑</button>
          <button type="button" class="rse-ic" onclick={() => move(i, 1)} disabled={disabled || i === rows.length - 1} aria-label={t('rules.edit.down')}>↓</button>
          <button type="button" class="rse-ic" onclick={() => dropRule(i)} {disabled} aria-label={t('rules.edit.removeRule')} data-testid="rule-remove">✕</button>
        </span>
      </div>
      {#if r.frozen}
        <p class="rse-note" data-testid="rule-frozen">{t('rules.edit.complex')}: {describeCond(r.frozen, def, locale)}</p>
      {:else}
        {#each r.conds as c, k (k)}
          <div class="rse-cond" data-testid="cond-row">
            <select bind:value={c.metric} onchange={() => pickMetric(c)} {disabled} aria-label={t('rules.edit.metric')} data-testid="cond-metric">
              {#each def.metrics as m (m.id)}<option value={m.id}>{metricName(m.id)}</option>{/each}
            </select>
            {#if isBool(c.metric)}
              <select class="rse-wide" bind:value={c.value} onchange={emit} {disabled} aria-label={t('rules.edit.value')} data-testid="cond-value">
                <option value="true">{t('rules.edit.yes')}</option><option value="false">{t('rules.edit.no')}</option>
              </select>
            {:else}
              <select bind:value={c.op} onchange={emit} {disabled} aria-label={t('rules.edit.op')} data-testid="cond-op">
                {#each OPS as o (o)}<option value={o}>{OP_TEXT[o]}</option>{/each}
              </select>
              <input type="number" inputmode="decimal" bind:value={c.value} oninput={emit} {disabled} aria-label={t('rules.edit.value')} data-testid="cond-value" />
            {/if}
            <button type="button" class="rse-ic" onclick={() => dropCond(r, k)} disabled={disabled || r.conds.length < 2} aria-label={t('rules.edit.removeCond')}>−</button>
          </div>
        {/each}
        <button type="button" class="rse-add" onclick={() => addCond(r)} {disabled}>＋ {t('rules.edit.addCond')}</button>
      {/if}
      <label class="rse-then">{t('rules.edit.then')}
        <select bind:value={r.then} onchange={emit} {disabled} data-testid="rule-then">{#each def.outcomes as o (String(o))}<option value={o}>{outcomeName(o)}</option>{/each}</select>
      </label>
    </div>
  {/each}
  <button type="button" class="rse-add" onclick={addRule} {disabled} data-testid="rule-add">＋ {t('rules.edit.addRule')}</button>
  <label class="rse-then">{t('rules.edit.otherwise')}
    <select bind:value={otherwise} onchange={emit} {disabled} data-testid="rule-otherwise">{#each def.outcomes as o (String(o))}<option value={o}>{outcomeName(o)}</option>{/each}</select>
  </label>
</div>

<style>
  .rse { display: grid; gap: 10px; min-width: 0; }
  .rse-rule { display: grid; gap: 8px; padding: 10px; border-radius: 12px; border: 1px solid color-mix(in srgb, var(--border) 40%, transparent); background: var(--surface-2); }
  .rse-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .rse-tools { margin-left: auto; display: flex; gap: 6px; }
  .rse-cond { display: grid; grid-template-columns: minmax(0, 1.4fr) 70px minmax(0, 1fr) 36px; gap: 6px; align-items: center; }
  .rse-wide { grid-column: span 2; }
  .rse select, .rse input { padding: 8px 10px; min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit; min-width: 0; }
  .rse-ic { width: 36px; height: 36px; padding: 0; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--border) 45%, transparent); background: transparent; color: var(--text); cursor: pointer; font: inherit; }
  .rse-ic:disabled { opacity: 0.4; cursor: default; }
  .rse-add { justify-self: start; min-height: 36px; padding: 4px 12px; border-radius: 10px; border: 1px dashed var(--accent); background: transparent; color: var(--text); font: inherit; cursor: pointer; }
  .rse-add:disabled { opacity: 0.45; }
  .rse-then { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-weight: 600; }
  .rse-note { margin: 0; color: var(--text-muted); font-size: 0.9em; }
</style>
