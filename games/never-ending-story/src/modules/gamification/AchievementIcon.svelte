<script lang="ts">
  /**
   * One achievement icon: a medallion with the glyph from icons.ts. `earned` = filled with the accent colour and a check
   * badge; locked = outlined, muted, with a padlock badge. Theme tokens only, no assets.
   */
  import { glyphFor } from './icons';

  let { icon, earned = false, size = 48, testid }: { icon: string; earned?: boolean; size?: number; testid?: string } = $props();
  const glyph = $derived(glyphFor(icon));
</script>

<svg class="aci" class:aci-earned={earned} class:aci-locked={!earned} viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" data-testid={testid} data-icon={icon} data-state={earned ? 'earned' : 'locked'}>
  <circle class="aci-disc" cx="24" cy="24" r="22" />
  <g class="aci-glyph">{@html glyph}</g>
  <g class="aci-badge">
    <circle cx="39" cy="39" r="8" />
    {#if earned}
      <path d="M35.2 39.2l2.7 2.7 5-5.4" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    {:else}
      <rect class="aci-lock-body" x="35.2" y="38" width="7.6" height="5.6" rx="1.2" />
      <path d="M36.8 38v-1.8a2.2 2.2 0 0 1 4.4 0V38" fill="none" stroke-width="1.8" stroke-linecap="round" />
    {/if}
  </g>
</svg>

<style>
  .aci { display: block; flex: none; overflow: visible; }
  .aci-disc { stroke-width: 2; }
  .aci-earned .aci-disc { fill: var(--accent); stroke: var(--border); }
  .aci-earned .aci-glyph { color: var(--accent-ink); }
  .aci-locked .aci-disc { fill: var(--chip); stroke: var(--text-muted); stroke-dasharray: 3.2 3.2; opacity: 0.85; }
  .aci-locked .aci-glyph { color: var(--text-muted); opacity: 0.55; }
  .aci-badge circle { fill: var(--surface); stroke-width: 2; }
  .aci-earned .aci-badge circle { stroke: var(--accent); }
  .aci-earned .aci-badge path { stroke: var(--accent); }
  .aci-locked .aci-badge circle { stroke: var(--text-muted); }
  .aci-locked .aci-badge path { stroke: var(--text-muted); }
  .aci-lock-body { fill: var(--text-muted); }
</style>
