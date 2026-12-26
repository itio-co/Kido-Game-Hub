<script lang="ts">
  /**
   * Reusable combo badge: the praise word of the current tier (or "xN" when the combo has no tier yet),
   * an optional "+N" bonus pop, and an optional thin decay bar. Theme-agnostic: colours come only from
   * CSS tokens (--cmb-bg, --cmb-fg, --cmb-accent, --cmb-bar), each with a neutral fallback.
   * The host positions it. Hidden while combo < minCombo (default 2).
   */
  let {
    combo = 0,
    label = null,
    bonus = 0,
    fraction = null,
    minCombo = 2,
    frozen = false,
    still = false,
    testid = 'cmb-badge',
  }: {
    combo?: number;
    label?: string | null;
    /** Latest bonus to pop as "+N". 0 hides the pop. Change it (or the combo) to replay the pop. */
    bonus?: number;
    /** Decay left 1 -> 0. null hides the bar. */
    fraction?: number | null;
    minCombo?: number;
    frozen?: boolean;
    /** Turn animations off (reduced motion or the game's animation switch). */
    still?: boolean;
    testid?: string;
  } = $props();

  const show = $derived(combo >= Math.max(1, minCombo));
  const text = $derived(label ? label + '!!' : 'x' + combo);
  const pct = $derived(fraction === null ? 0 : Math.max(0, Math.min(1, fraction)) * 100);
</script>

{#if show}
  <div class="cmb" class:cmb-still={still} class:cmb-frozen={frozen} data-testid={testid} data-combo={combo} data-frozen={frozen ? 'yes' : 'no'} role="img" aria-label={'x' + combo + (label ? ' · ' + label + '!!' : '')}>
    {#key combo}
      <span class="cmb-text" data-testid={testid + '-text'}>{text}</span>
    {/key}
    {#if bonus > 0}{#key combo}<span class="cmb-pop" data-testid={testid + '-pop'}>+{bonus.toLocaleString('en-US')}</span>{/key}{/if}
    {#if fraction !== null}
      <span class="cmb-bar" aria-hidden="true"><span class="cmb-bar-fill" style:width={pct + '%'}></span></span>
    {/if}
  </div>
{/if}

<style>
  .cmb {
    position: relative;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 2px 12px;
    border-radius: 999px;
    background: var(--cmb-bg, var(--surface));
    color: var(--cmb-fg, var(--text));
    pointer-events: none;
  }
  .cmb-text {
    font-weight: 900;
    font-size: 22px;
    line-height: 1.1;
    white-space: nowrap;
    transform-origin: 50% 100%;
    animation: cmb-in 460ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
  }
  .cmb-pop {
    position: absolute;
    left: calc(100% + 4px);
    top: -4px;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--cmb-accent, var(--accent));
    color: var(--cmb-pop-fg, var(--surface));
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
    animation: cmb-pop 900ms ease forwards;
  }
  .cmb-bar { display: block; width: 100%; height: 3px; border-radius: 999px; background: color-mix(in srgb, var(--cmb-fg, var(--text)) 15%, transparent); overflow: hidden; }
  .cmb-bar-fill { display: block; height: 100%; background: var(--cmb-bar, var(--cmb-accent, var(--accent))); }
  .cmb-frozen { opacity: 0.7; }
  @keyframes cmb-in { 0% { opacity: 0; transform: scale(0.6) rotate(-4deg); } 60% { transform: scale(1.12) rotate(2deg); } 100% { opacity: 1; transform: none; } }
  @keyframes cmb-pop { 0% { opacity: 0; transform: translateY(6px) scale(0.7); } 20% { opacity: 1; transform: scale(1.1); } 35% { transform: none; } 75% { opacity: 1; } 100% { opacity: 0; transform: translateY(-10px); } }
  .cmb-still .cmb-text, .cmb-still .cmb-pop { animation: none; }
  @media (prefers-reduced-motion: reduce) {
    .cmb-text, .cmb-pop { animation: none !important; }
  }
</style>
