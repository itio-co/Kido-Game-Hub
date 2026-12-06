<script lang="ts">
  import { getLocale, t } from '../../lib/i18n';
  import { ruleLine, type HowToCardKind, type HowToRule } from './howto.ts';

  let {
    kind,
    rules,
    changed = [],
    showClose = false,
    startLabel = '',
    laterLabel = '',
    listTestId = 'mg-howto-list',
    startTestId = 'mg-howto-start',
    onStart,
    onLater,
    onClose,
    children,
  }: {
    kind: HowToCardKind;
    rules: HowToRule[];
    changed?: HowToRule[];
    showClose?: boolean;
    startLabel?: string;
    laterLabel?: string;
    listTestId?: string;
    startTestId?: string;
    onStart?: () => void;
    onLater?: () => void;
    onClose?: () => void;
    children?: import('svelte').Snippet;
  } = $props();

  const locale = $derived(getLocale() === 'en' ? 'en' : 'th');
  const title = $derived(kind === 'new' ? t('minigame.howto.newTitle') : t('minigame.howto.title'));
  const go = $derived(startLabel || (kind === 'new' ? t('minigame.howto.gotIt') : t('minigame.howto.start')));
</script>

<div
  class="mg-howto"
  data-testid="mg-howto"
  data-kind={kind}
  role="dialog"
  aria-modal="true"
  aria-labelledby="mg-howto-title"
>
  <header class="mg-howto-head">
    <h2 id="mg-howto-title" class="mg-howto-title">{title}</h2>
    {#if showClose && onClose}
      <button type="button" class="mg-howto-x" data-testid="mg-howto-close" aria-label={t('minigame.howto.close')} onclick={onClose}>{t('minigame.howto.close')}</button>
    {/if}
  </header>
  <ul class="mg-howto-list" data-testid={listTestId}>
    {#each rules as rule (rule.id)}
      <li class="mg-howto-item" data-testid="mg-howto-rule" data-rule={rule.id} data-tone="new">
        {#if rule.icon}<span class="mg-howto-icon" aria-hidden="true">{rule.icon}</span>{/if}
        <div class="mg-howto-body">
          <p class="mg-howto-text">{ruleLine(rule, locale)}</p>
          {#if rule.slots && rule.slots > 0 && rule.slots <= 8}
            <span class="mg-howto-slots" aria-hidden="true">
              {#each Array.from({ length: rule.slots }) as _, i (i)}<i class="mg-howto-slot"></i>{/each}
            </span>
          {/if}
        </div>
      </li>
    {/each}
    {#each changed as rule (rule.id)}
      <li class="mg-howto-item" data-testid="mg-howto-rule" data-rule={rule.id} data-tone="changed">
        {#if rule.icon}<span class="mg-howto-icon" aria-hidden="true">{rule.icon}</span>{/if}
        <div class="mg-howto-body">
          <p class="mg-howto-text">{ruleLine(rule, locale)}</p>
          {#if rule.slots && rule.slots > 0 && rule.slots <= 8}
            <span class="mg-howto-slots" aria-hidden="true">
              {#each Array.from({ length: rule.slots }) as _, i (i)}<i class="mg-howto-slot"></i>{/each}
            </span>
          {/if}
          <p class="mg-howto-note" data-testid="mg-howto-changed-note">{t('minigame.howto.changed')}</p>
        </div>
      </li>
    {/each}
  </ul>
  {@render children?.()}
  {#if onStart || onLater}
    <div class="mg-howto-actions">
      {#if onStart}
        <button type="button" class="mg-howto-start" data-testid={startTestId} onclick={onStart}>{go}</button>
      {/if}
      {#if onLater}
        <button type="button" class="mg-howto-later" data-testid="mg-howto-later" onclick={onLater}>{laterLabel || t('minigame.howto.later')}</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .mg-howto {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    border-radius: 18px;
    background: var(--hud);
    color: var(--text);
    border: 1px solid var(--border);
    box-sizing: border-box;
    max-width: 100%;
  }
  .mg-howto-head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
  }
  .mg-howto-title {
    margin: 0;
    flex: 1;
    min-width: 0;
    font-size: calc(var(--fs, 16px) + 2px);
    line-height: 1.2;
  }
  /* close is rightmost in the header */
  .mg-howto-x {
    flex: none;
    margin-left: auto;
    min-height: 40px;
    padding: 0 12px;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: var(--chip, var(--surface-2));
    color: var(--chip-ink, var(--text));
    font-weight: 700;
  }
  .mg-howto-list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .mg-howto-item {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 12px;
    border: 1px dashed var(--accent);
    background: var(--surface);
  }
  .mg-howto-icon {
    flex: none;
    width: 28px;
    text-align: center;
    font-size: 22px;
    line-height: 1.2;
  }
  .mg-howto-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
  .mg-howto-text { margin: 0; font-size: var(--fs-sm, 13px); line-height: 1.45; }
  .mg-howto-note { margin: 0; font-size: 11px; line-height: 1.3; font-weight: 700; color: var(--text-muted); }
  .mg-howto-slots { display: flex; gap: 6px; }
  .mg-howto-slot {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: 2px dashed var(--accent);
    box-sizing: border-box;
    opacity: 0.7;
  }
  .mg-howto-actions { display: flex; flex-direction: column; gap: 8px; }
  .mg-howto-start, .mg-howto-later {
    min-height: 44px;
    border-radius: 12px;
    font-weight: 800;
    border: 1px solid var(--border);
  }
  .mg-howto-start { background: var(--accent); color: var(--accent-ink); }
  .mg-howto-later { background: var(--hud); color: var(--text); }
  @media (prefers-reduced-motion: reduce) {
    .mg-howto, .mg-howto-item { transition: none; }
  }
</style>
