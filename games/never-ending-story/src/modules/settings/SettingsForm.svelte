<script lang="ts">
  /**
   * Generic settings form (module `settings`): renders every field of a registered schema. number / enum / boolean / text inputs,
   * and a `rules` field as a metric x tier grid (tiers) or the generic rule editor. Edits `draft` in place (bind:draft).
   * Knows nothing about any game. Theme tokens only.
   */
  import { t, getLocale } from '../../lib/i18n';
  import { labelOf, type Outcome } from '../rules/engine.ts';
  import { outcomeText } from '../rules/describe.ts';
  import { ruleSetDef } from '../rules/registry.ts';
  import RuleSetEditor from '../rules/RuleSetEditor.svelte';
  import { textOf, type Field, type SettingsDef } from './schema.ts';
  import { tierTitle, type Draft, type TierDraft } from './form.ts';

  let { def, draft = $bindable(), disabled = false, invalid = [] }: { def: SettingsDef<any>; draft: Draft; disabled?: boolean; invalid?: string[] } = $props();
  const locale = getLocale();
  const tr = (k: string) => t(k);
  const name = (f: Field) => textOf(f.label, locale, f.id, tr);
  const hint = (better?: 'lower' | 'higher') => (better === 'lower' ? t('cfg.lower') : better === 'higher' ? t('cfg.higher') : '');
  const numbers = (f: Extract<Field, { type: 'rules' }>) => (ruleSetDef(f.ruleSet)?.metrics ?? []).filter((m) => m.type !== 'boolean');
  const flags = (f: Extract<Field, { type: 'rules' }>) => (ruleSetDef(f.ruleSet)?.metrics ?? []).filter((m) => m.type === 'boolean');
  const outcomeOf = (f: Extract<Field, { type: 'rules' }>, o: Outcome) => { const rd = ruleSetDef(f.ruleSet); return rd ? outcomeText(rd, o, locale) : String(o); };
  const tiers = (id: string) => draft[id] as TierDraft;
  function toggleFlag(id: string, flag: string, on: boolean) {
    const d = tiers(id);
    d.flags = on ? [...d.flags, flag] : d.flags.filter((x) => x !== flag);
  }
</script>

<div class="stg-form" data-testid="stg-form">
  {#each def.fields as f (f.id)}
    <div class="stg-field" class:stg-bad={invalid.includes(f.id)} data-testid="stg-field" data-field={f.id} data-type={f.type}>
      {#if f.type === 'rules'}
        {@const d = draft[f.id] as TierDraft | { kind: 'set' }}
        {#if f.tiers && d.kind === 'tiers'}
          {@const cols = f.tiers.outcomes.length}
          <div class="stg-grid stg-ghead" style:--stg-cols={cols} aria-hidden="true"><span></span>{#each f.tiers.outcomes as _o, i (i)}<span>{tierTitle(f, i, locale, t)}</span>{/each}</div>
          {#each numbers(f) as m (m.id)}
            <div class="stg-grid" style:--stg-cols={cols} data-testid="stg-metric" data-metric={m.id}>
              <span class="stg-name">{labelOf(m.label, locale, m.id)}{#if m.better}<small>({hint(m.better)})</small>{/if}</span>
              {#each f.tiers.outcomes as _o, i (i)}
                <input type="number" inputmode="decimal" min={m.min ?? 0} max={m.max} step={m.integer ? 1 : 'any'} placeholder={t('cfg.noLimit')}
                  value={tiers(f.id).limits[m.id][i] ?? ''} oninput={(e) => { tiers(f.id).limits[m.id][i] = e.currentTarget.value; }} aria-label={`${labelOf(m.label, locale, m.id)} ${tierTitle(f, i, locale, t)}`}
                  data-testid="stg-tier-input" data-tier={i} {disabled} />
              {/each}
            </div>
          {/each}
          {#if flags(f).length}
            <fieldset class="stg-flags"><legend>{t('cfg.flagsAt', { outcome: outcomeOf(f, f.tiers.flagsAt ?? f.tiers.outcomes[0]) })}</legend>
              {#each flags(f) as fl (fl.id)}
                <label class="stg-inline"><input type="checkbox" checked={tiers(f.id).flags.includes(fl.id)} {disabled} data-testid="stg-flag" data-flag={fl.id}
                  onchange={(e) => toggleFlag(f.id, fl.id, e.currentTarget.checked)} /> {labelOf(fl.label, locale, fl.id)}</label>
              {/each}
            </fieldset>
          {/if}
        {:else}
          {@const rd = ruleSetDef(f.ruleSet)}
          <span class="stg-label">{name(f)}</span>
          {#if f.tiers}<p class="stg-note" data-testid="stg-custom-rule">{t('cfg.customRule')}</p>{/if}
          {#if rd}
            {#key f.id}<RuleSetEditor def={rd} value={(draft[f.id] as { kind: 'set'; set: any }).set} {disabled} onChange={(set) => { draft[f.id] = { kind: 'set', set }; }} />{/key}
          {/if}
        {/if}
      {:else if f.type === 'boolean'}
        <label class="stg-inline stg-toggle"><input type="checkbox" checked={draft[f.id] === true} onchange={(e) => { draft[f.id] = e.currentTarget.checked; }} {disabled} data-testid="stg-input" /> <span class="stg-label">{name(f)}</span></label>
      {:else}
        <label class="stg-row">
          <span class="stg-name">{name(f)}{#if f.type === 'number' && f.better}<small>({hint(f.better)})</small>{/if}</span>
          {#if f.type === 'number'}
            <span class="stg-inline">
              <input type="number" inputmode="decimal" min={f.min} max={f.max} step={f.step ?? (f.integer ? 1 : 'any')} placeholder={f.nullable ? t('cfg.noLimit') : ''} value={draft[f.id] ?? ''} oninput={(e) => { draft[f.id] = e.currentTarget.value; }} {disabled} data-testid="stg-input" />
              {#if f.unit}<small>{textOf(f.unit, locale, '', tr)}</small>{/if}
            </span>
          {:else if f.type === 'enum'}
            <select value={draft[f.id]} onchange={(e) => { draft[f.id] = e.currentTarget.value; }} {disabled} data-testid="stg-input">
              {#each f.options as o (o.value)}<option value={o.value}>{textOf(o.label, locale, o.value, tr)}</option>{/each}
            </select>
          {:else if f.type === 'text'}
            <input type="text" maxlength={f.maxLength ?? 200} value={draft[f.id] ?? ''} oninput={(e) => { draft[f.id] = e.currentTarget.value; }} {disabled} data-testid="stg-input" />
          {/if}
        </label>
      {/if}
      {#if f.help}<p class="stg-note">{textOf(f.help, locale, '', tr)}</p>{/if}
    </div>
  {/each}
</div>

<style>
  .stg-form { display: grid; gap: 12px; min-width: 0; }
  .stg-field { display: grid; gap: 8px; min-width: 0; }
  .stg-grid { display: grid; grid-template-columns: minmax(0, 1.3fr) repeat(var(--stg-cols, 2), minmax(0, 1fr)); gap: 8px; align-items: center; }
  .stg-ghead { color: var(--text-muted); font-size: 0.85em; font-weight: 700; }
  .stg-name { display: grid; font-weight: 600; }
  .stg-name small { color: var(--text-muted); font-weight: 400; }
  .stg-label { font-weight: 600; }
  .stg-row { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 8px; align-items: center; }
  .stg-inline { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .stg-inline small { color: var(--text-muted); }
  .stg-toggle input { width: 22px; height: 22px; accent-color: var(--accent); }
  .stg-form input[type='number'], .stg-form input[type='text'], .stg-form select { padding: 8px 10px; min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; min-width: 0; width: 100%; box-sizing: border-box; }
  .stg-bad input, .stg-bad select { border-color: var(--danger); }
  .stg-flags { border: 1px solid var(--border); border-radius: 12px; padding: 8px 10px; display: grid; gap: 6px; margin: 0; }
  .stg-note { margin: 0; color: var(--text-muted); font-size: 0.9em; }
</style>
