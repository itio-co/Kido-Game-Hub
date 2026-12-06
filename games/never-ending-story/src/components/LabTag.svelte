<script lang="ts">
  /** Shared LAB tag: theme tokens only. Shown next to a game name; the name itself never includes «(แล็บ)» / «(Lab)». */
  import { t } from '../lib/i18n';
  let { testid = 'lab-badge' }: { testid?: string } = $props();
</script>

<span class="lab-tag" data-testid={testid}>{t('event.labBadge')}</span>

<style>
  .lab-tag {
    display: inline-block;
    vertical-align: middle;
    background: var(--accent);
    color: var(--accent-ink);
    border-radius: var(--radius-pill, 999px);
    padding: 1px 8px;
    font-size: var(--fs-sm, 13px);
    font-weight: 800;
    letter-spacing: 0.06em;
  }
</style>
