<script lang="ts">
  /** Drawn collectible fish icon (season-fish 0.1.0). Distinct from Meawdoku's ปลาทู life icon: bright ornamental pond fish. */
  import type { FishSpecies } from './catalog.ts';
  let { species, locked = false, size = 56 }: { species: FishSpecies; locked?: boolean; size?: number } = $props();
  const c = $derived(species.colors);
</script>

<svg class="ssn-fish" class:locked viewBox="0 0 64 44" width={size} height={size * 44 / 64} aria-hidden="true" data-shape={species.shape}>
  {#if species.shape === 'flowing'}
    <path d="M22 22C14 8 4 6 2 12c4 4 4 16 0 20 2 6 12 4 20-10z" style={`fill: ${c.fin}; stroke: var(--ssn-outline)`} stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M30 12C34 2 46 2 48 8c-6 2-8 5-10 8z" style={`fill: ${c.fin}; stroke: var(--ssn-outline)`} stroke-width="1.4"/>
    <ellipse cx="38" cy="23" rx="16" ry="10" style={`fill: ${c.body}; stroke: var(--ssn-outline)`} stroke-width="1.8"/>
  {:else if species.shape === 'fan'}
    <path d="M24 22C16 6 2 4 4 22c-2 18 12 16 20 0z" style={`fill: ${c.fin}; stroke: var(--ssn-outline)`} stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="12" cy="16" r="2.2" style={`fill: ${c.accent}`}/><circle cx="11" cy="28" r="2.2" style={`fill: ${c.accent}`}/>
    <ellipse cx="38" cy="22" rx="15" ry="9" style={`fill: ${c.body}; stroke: var(--ssn-outline)`} stroke-width="1.8"/>
  {:else if species.shape === 'angel'}
    <path d="M36 14L30 1l14 11zM36 30l-6 13 14-11z" style={`fill: ${c.fin}; stroke: var(--ssn-outline)`} stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M24 22l-14-8v16z" style={`fill: ${c.fin}; stroke: var(--ssn-outline)`} stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M24 22c4-12 22-12 28 0-6 12-24 12-28 0z" style={`fill: ${c.body}; stroke: var(--ssn-outline)`} stroke-width="1.8"/>
    <path d="M36 12v20M43 14v16" style={`stroke: ${c.accent}`} stroke-width="2.2" stroke-linecap="round"/>
  {:else if species.shape === 'puffer'}
    <path d="M18 22l-12-7v14z" style={`fill: ${c.fin}; stroke: var(--ssn-outline)`} stroke-width="1.5" stroke-linejoin="round"/>
    <circle cx="37" cy="22" r="15" style={`fill: ${c.body}; stroke: var(--ssn-outline)`} stroke-width="1.8"/>
    <path d="M26 10l-2-4M34 7l0-4M43 8l2-4M50 14l4-2M24 34l-2 4M40 37l1 4M50 30l4 2" style={`stroke: ${c.accent}`} stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="32" cy="26" r="1.5" style={`fill: ${c.accent}`}/><circle cx="40" cy="29" r="1.5" style={`fill: ${c.accent}`}/><circle cx="36" cy="17" r="1.3" style={`fill: ${c.accent}`}/>
  {:else if species.shape === 'koi' || species.shape === 'emperor'}
    <path d="M20 22C12 12 4 10 3 16c5 2 5 10 0 12 1 6 9 4 17-6z" style={`fill: ${c.fin}; stroke: var(--ssn-outline)`} stroke-width="1.6" stroke-linejoin="round"/>
    <ellipse cx="37" cy="22" rx="18" ry="10" style={`fill: ${c.body}; stroke: var(--ssn-outline)`} stroke-width="1.8"/>
    <path d="M30 14c4 2 5 6 2 9-4-1-5-6-2-9z" style={`fill: ${c.accent}`}/>
    <path d="M42 20c3-3 8-2 8 2s-5 4-8 1z" style={`fill: ${c.accent}`}/>
    {#if species.shape === 'emperor'}<path d="M46 8l2-5 3 3 3-4 2 5 3-2-1 5z" style="fill: var(--ssn-crown); stroke: var(--ssn-outline)" stroke-width="1.2" stroke-linejoin="round"/>{/if}
  {:else if species.shape === 'slim'}
    <path d="M20 22l-14-8 3 8-3 8z" style={`fill: ${c.fin}; stroke: var(--ssn-outline)`} stroke-width="1.5" stroke-linejoin="round"/>
    <ellipse cx="37" cy="22" rx="18" ry="8" style={`fill: ${c.body}; stroke: var(--ssn-outline)`} stroke-width="1.8"/>
  {:else}
    <path d="M22 22C14 10 6 8 4 14c5 3 5 13 0 16 2 6 10 4 18-8z" style={`fill: ${c.fin}; stroke: var(--ssn-outline)`} stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M34 13c2-6 10-7 12-3-4 1-6 3-7 5z" style={`fill: ${c.fin}; stroke: var(--ssn-outline)`} stroke-width="1.3"/>
    <ellipse cx="38" cy="23" rx="17" ry="11" style={`fill: ${c.body}; stroke: var(--ssn-outline)`} stroke-width="1.8"/>
    <circle cx="34" cy="22" r="3" style={`fill: ${c.accent}`} opacity="0.8"/>
  {/if}
  <circle cx="48" cy="20" r="2.6" style="fill: var(--ssn-white); stroke: var(--ssn-outline)" stroke-width="1"/>
  <circle cx="48.6" cy="20.2" r="1.3" style="fill: var(--ssn-eye)"/>
  <circle cx="45" cy="25" r="1.8" style="fill: var(--ssn-blush)" opacity="0.7"/>
</svg>

<style>
  .ssn-fish { display: block; overflow: visible; }
  .ssn-fish.locked { filter: grayscale(1) brightness(0.55) opacity(0.55); }
</style>
