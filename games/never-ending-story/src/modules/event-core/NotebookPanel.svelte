<script lang="ts">
  import { getLocale, t } from '../../lib/i18n';
  import { localizedField } from '../../lib/localized';
  import type { FlowSession } from './session.svelte';

  let { session }: { session: FlowSession } = $props();

  function locField(entity: unknown, field: string): string {
    const value = localizedField(entity, field, getLocale());
    if (value && value.includes('.') && !value.includes(' ')) return t(value);
    return value;
  }
</script>

<div class="note-panel" data-testid="dock-notebook">
  <h1>{t('event.caseBoardTitle')}</h1>
  <ul>
    {#each session.flow?.evidence ?? [] as item (item.id)}
      <li class:have={session.evidence.includes(item.code)}>
        {session.evidence.includes(item.code) ? t('event.foundCode', { code: item.code }) : t('event.notFoundCode', { code: item.code })}
        {#if session.evidence.includes(item.code)}<span>{locField(item, 'text')}</span>{/if}
      </li>
    {/each}
  </ul>
  {#if session.deduced}
    <p>{t('event.caseSolvedGoBox')}</p>
  {:else if session.canSolve}
    <button type="button" class="mgbtn" data-testid="solve-case" onclick={() => session.go('case-board')}>{t('notebook.solve')}</button>
  {:else}
    <p>{t('notebook.need', { n: session.evidenceTotal })}</p>
  {/if}
</div>

<style>
  .note-panel h1 { font-size: calc(var(--fs) + 2px); margin: 0 0 8px; font-family: var(--title-font, inherit); }
  .note-panel ul { list-style: none; padding: 0; margin: 0 0 12px; }
  .note-panel li { margin: 8px 0; padding: 8px 10px; border-radius: var(--radius, 10px); background: color-mix(in srgb, var(--ink) 8%, transparent); opacity: 0.7; }
  .note-panel li.have { opacity: 1; }
  .note-panel span { display: block; margin-top: 4px; }
  .mgbtn {
    min-height: 44px;
    width: 100%;
    border-radius: var(--radius-pill, 999px);
    border: 2px solid var(--line, var(--cyan));
    background: var(--accent, var(--cyan));
    color: var(--accent-ink, var(--accent-ink));
    font: inherit;
    font-weight: 800;
  }
</style>
