<script lang="ts">
  /**
   * Collectible fish art (season-fish), redrawn in the same storybook style as Meawdoku's ปลาทู:
   * warm brown rounded outline, soft body colour over a cream belly, a pale highlight on the back,
   * a closed happy eye, pink blush and cream fins with fine rays. Every species keeps that pose and
   * face, and is told apart by its silhouette (tail, fins, body shape) and markings.
   * Colours come only from --ssn-fish-* theme tokens.
   */
  import type { FishSpecies } from './catalog.ts';
  let { species, locked = false, size = 56 }: { species: FishSpecies; locked?: boolean; size?: number } = $props();
  const uid = $props.id();

  type Pal = { body: string; fin: string; belly: string; accent: string; mark: string };
  const PAL: Record<string, Pal> = {
    goldfish: { body: 'var(--ssn-fish-goldfish-body)', fin: 'var(--ssn-fish-goldfish-fin)', belly: 'var(--ssn-fish-cream)', accent: 'var(--ssn-fish-goldfish-fin)', mark: 'var(--ssn-fish-spot)' },
    betta: { body: 'var(--ssn-fish-betta-body)', fin: 'var(--ssn-fish-betta-fin)', belly: 'var(--ssn-fish-betta-belly)', accent: 'var(--ssn-fish-betta-fin)', mark: 'var(--ssn-fish-spot)' },
    guppy: { body: 'var(--ssn-fish-guppy-body)', fin: 'var(--ssn-fish-guppy-fin)', belly: 'var(--ssn-fish-cream)', accent: 'var(--ssn-fish-guppy-accent)', mark: 'var(--ssn-fish-guppy-stripe)' },
    platy: { body: 'var(--ssn-fish-platy-body)', fin: 'var(--ssn-fish-platy-fin)', belly: 'var(--ssn-fish-cream)', accent: 'var(--ssn-fish-platy-fin)', mark: 'var(--ssn-fish-spot)' },
    koi: { body: 'var(--ssn-fish-koi-body)', fin: 'var(--ssn-fish-koi-fin)', belly: 'var(--ssn-fish-cream)', accent: 'var(--ssn-fish-koi-accent)', mark: 'var(--ssn-fish-koi-accent)' },
    angelfish: { body: 'var(--ssn-fish-angelfish-body)', fin: 'var(--ssn-fish-angelfish-fin)', belly: 'var(--ssn-fish-cream)', accent: 'var(--ssn-fish-angelfish-fin)', mark: 'var(--ssn-fish-stripe)' },
    puffer: { body: 'var(--ssn-fish-puffer-body)', fin: 'var(--ssn-fish-puffer-fin)', belly: 'var(--ssn-fish-cream)', accent: 'var(--ssn-fish-puffer-accent)', mark: 'var(--ssn-fish-puffer-accent)' },
    'emperor-koi': { body: 'var(--ssn-fish-emperor-koi-body)', fin: 'var(--ssn-fish-emperor-koi-fin)', belly: 'var(--ssn-fish-cream)', accent: 'var(--ssn-fish-emperor-koi-accent)', mark: 'var(--ssn-fish-emperor-gold)' },
  };
  const LOCKED: Pal = { body: 'var(--ssn-fish-locked-body)', fin: 'var(--ssn-fish-locked-fin)', belly: 'var(--ssn-fish-locked-belly)', accent: 'var(--ssn-fish-locked-accent)', mark: 'var(--ssn-fish-locked-mark)' };
  const p = $derived(locked ? LOCKED : (PAL[species.id] ?? PAL.goldfish));
  const kind = $derived(species.id in PAL ? species.id : species.shape);

  const CURVE = 'M14 62 C12 40 30 18 56 16 C80 14 96 30 92 50 C90 62 80 70 68 72 C56 74 48 80 44 90 C40 98 30 98 28 90 C26 82 30 74 24 70 C18 68 15 66 14 62 Z';
  const BETTA = 'M16 58 C14 38 30 20 52 18 C72 16 86 30 84 48 C82 60 72 66 62 68 C52 70 46 76 42 84 C38 92 30 92 28 84 C26 76 28 70 22 66 C18 64 16 62 16 58 Z';
  const GUPPY = 'M16 56 C14 38 28 22 48 20 C66 18 80 30 78 46 C76 58 66 64 56 66 C48 68 42 74 40 82 C36 90 28 90 26 82 C24 74 26 68 20 64 C17 62 16 60 16 56 Z';
  const PLATY = 'M22 56 C20 40 32 26 50 24 C66 22 80 34 78 50 C76 62 66 68 56 70 C48 72 44 78 42 84 C38 92 30 92 28 84 C26 76 28 70 24 66 C22 62 22 60 22 56 Z';
  const KOI = 'M12 60 C10 40 28 18 54 16 C78 14 94 30 90 50 C88 62 78 70 66 72 C54 74 46 80 42 90 C38 98 28 98 26 90 C24 82 28 74 22 70 C16 68 13 64 12 60 Z';
  const ANGEL = 'M28 62 C30 40 42 22 58 18 C74 22 86 40 88 62 C86 84 74 100 58 104 C42 100 30 84 28 62 Z';
</script>

<svg class="ssn-fish" class:locked viewBox="0 0 120 120" width={size} height={size} aria-hidden="true" data-species={species.id} data-locked={locked ? 'yes' : 'no'}>
  {#if kind === 'goldfish'}
    <defs><clipPath id="{uid}-c"><path d={CURVE} /></clipPath></defs>
    <path d="M38 90 C26 92 14 98 6 108 C4 112 8 116 14 114 C22 110 28 108 32 106 C30 112 34 118 42 116 C48 114 50 108 48 102 C54 106 62 104 64 98 C58 94 50 90 44 90 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <path d="M30 98 C22 102 16 106 12 110 M40 100 C40 106 41 110 42 113 M48 98 C52 100 56 100 59 99" class="ray" />
    <path d="M50 17 C56 4 76 2 86 10 C76 12 68 15 64 20 Z" style="fill:var(--ssn-fish-cream)" class="ln" stroke-width="3" />
    <path d="M62 13 C68 9 76 8 80 9" class="ray" />
    <path d={CURVE} style="fill:{p.body}" class="ln" stroke-width="3.2" />
    <g clip-path="url(#{uid}-c)">
      <path d="M8 56 C26 66 50 62 70 50 C80 44 88 44 98 48 L98 104 L8 104 Z" style="fill:{p.belly}" />
      <path d="M34 26 C46 19 62 18 74 23" class="hi" />
    </g>
    <path d={CURVE} class="ln only" stroke-width="3.2" />
    <path d="M56 66 C60 76 70 78 74 70 C68 68 62 66 58 64 Z" style="fill:var(--ssn-fish-cream)" class="ln" stroke-width="2.6" />
    <g class="face" transform="translate(31 50)">
      <path d="M-5 -2 C-3 -7 3 -7 5 -2" class="eye" />
      <ellipse cx="-1" cy="6" rx="5" ry="3.2" class="blush" />
      <path d="M-14 4 C-12 7 -9 7 -7 4" class="mouth" />
    </g>
  {:else if kind === 'betta'}
    <defs><clipPath id="{uid}-c"><path d={BETTA} /></clipPath></defs>
    <path d="M36 84 C22 92 8 96 6 108 C4 116 14 118 22 112 C26 118 36 118 42 112 C48 118 60 116 64 108 C74 110 86 104 84 94 C76 96 66 92 58 86 C50 82 42 82 36 84 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <path d="M30 92 C22 98 16 104 14 110 M42 94 C42 102 42 108 40 112 M54 92 C58 100 62 104 66 106 M66 92 C72 98 76 100 80 100" class="ray" />
    <path d="M46 19 C50 6 70 2 86 8 C78 12 70 16 66 22 C60 18 52 18 46 19 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <path d={BETTA} style="fill:{p.body}" class="ln" stroke-width="3.2" />
    <g clip-path="url(#{uid}-c)">
      <path d="M10 54 C28 62 50 58 68 46 C78 40 84 42 92 46 L92 100 L10 100 Z" style="fill:{p.belly}" />
      <path d="M32 30 C44 22 60 20 72 25" class="hi" />
    </g>
    <path d={BETTA} class="ln only" stroke-width="3.2" />
    <path d="M52 64 C56 74 66 76 70 68 C64 66 58 64 54 62 Z" style="fill:{p.belly}" class="ln" stroke-width="2.6" />
    <g class="face" transform="translate(31 48)">
      <path d="M-5 -2 C-3 -7 3 -7 5 -2" class="eye" />
      <ellipse cx="-1" cy="6" rx="5" ry="3.2" class="blush" />
      <path d="M-14 4 C-12 7 -9 7 -7 4" class="mouth" />
    </g>
  {:else if kind === 'guppy'}
    <defs><clipPath id="{uid}-c"><path d={GUPPY} /></clipPath></defs>
    <path d="M34 80 C22 78 8 84 6 96 C4 108 16 116 28 112 C34 118 46 116 50 108 C60 112 70 104 66 94 C60 86 48 80 40 80 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <circle cx="22" cy="98" r="3" style="fill:{p.accent}" /><circle cx="36" cy="104" r="3" style="fill:{p.accent}" /><circle cx="50" cy="98" r="2.6" style="fill:{p.accent}" />
    <path d="M44 21 C48 10 62 8 70 14 C64 16 58 18 54 22 Z" style="fill:var(--ssn-fish-cream)" class="ln" stroke-width="3" />
    <path d={GUPPY} style="fill:{p.body}" class="ln" stroke-width="3.2" />
    <g clip-path="url(#{uid}-c)">
      <path d="M10 52 C26 60 46 56 62 46 C72 40 78 42 86 46 L86 98 L10 98 Z" style="fill:{p.belly}" />
      <path d="M30 30 C40 23 54 22 64 26" class="hi" />
      <path d="M40 28 C42 32 42 34 40 36 M50 26 C52 30 52 33 50 35 M60 28 C61 31 61 34 60 36" class="mark" style="stroke:{p.mark}" />
    </g>
    <path d={GUPPY} class="ln only" stroke-width="3.2" />
    <path d="M48 62 C52 72 62 74 66 66 C60 64 54 62 50 60 Z" style="fill:var(--ssn-fish-cream)" class="ln" stroke-width="2.6" />
    <g class="face" transform="translate(30 46)">
      <path d="M-5 -2 C-3 -7 3 -7 5 -2" class="eye" />
      <ellipse cx="-1" cy="6" rx="5" ry="3.2" class="blush" />
      <path d="M-14 4 C-12 7 -9 7 -7 4" class="mouth" />
    </g>
  {:else if kind === 'platy'}
    <defs><clipPath id="{uid}-c"><path d={PLATY} /></clipPath></defs>
    <path d="M36 82 C28 80 16 84 14 94 C12 104 22 110 32 106 C40 110 50 104 48 96 C46 88 42 84 36 82 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <path d="M16 92 C14 100 20 108 30 107" class="mark thick" style="stroke:{p.mark}" />
    <path d="M46 25 C48 14 60 10 68 16 C62 18 56 21 54 26 Z" style="fill:var(--ssn-fish-cream)" class="ln" stroke-width="3" />
    <path d={PLATY} style="fill:{p.body}" class="ln" stroke-width="3.2" />
    <g clip-path="url(#{uid}-c)">
      <path d="M16 54 C30 62 50 58 64 48 C74 42 80 44 86 48 L86 100 L16 100 Z" style="fill:{p.belly}" />
      <ellipse cx="64" cy="56" rx="7" ry="6" style="fill:{p.mark}" />
      <path d="M34 32 C44 26 56 25 66 29" class="hi" />
    </g>
    <path d={PLATY} class="ln only" stroke-width="3.2" />
    <path d="M50 64 C54 74 64 76 68 68 C62 66 56 64 52 62 Z" style="fill:var(--ssn-fish-cream)" class="ln" stroke-width="2.6" />
    <g class="face" transform="translate(34 46)">
      <path d="M-5 -2 C-3 -7 3 -7 5 -2" class="eye" />
      <ellipse cx="-1" cy="6" rx="5" ry="3.2" class="blush" />
      <path d="M-14 4 C-12 7 -9 7 -7 4" class="mouth" />
    </g>
  {:else if kind === 'koi' || kind === 'emperor-koi'}
    <defs><clipPath id="{uid}-c"><path d={KOI} /></clipPath></defs>
    {#if kind === 'emperor-koi'}
      <path d="M36 88 C22 92 10 100 6 112 C16 114 24 110 30 106 C30 114 40 118 48 114 C46 106 44 98 42 92 C50 98 60 98 66 92 C58 88 48 86 40 88 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
      <path d="M28 100 C20 104 14 108 10 110 M40 102 C40 108 42 112 44 113 M50 94 C54 96 58 96 62 94" class="ray" />
    {:else}
      <path d="M36 88 C24 94 14 104 12 114 C22 112 30 108 34 104 C36 112 46 116 54 110 C50 102 46 96 42 90 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
      <path d="M30 100 C24 104 18 108 16 111 M42 102 C44 106 47 109 50 110" class="ray" />
    {/if}
    <path d="M50 17 C56 6 74 4 84 10 C76 12 68 15 64 20 Z" style="fill:{kind === 'emperor-koi' ? 'var(--ssn-fish-cream-warm)' : 'var(--ssn-fish-cream)'}" class="ln" stroke-width="3" />
    <path d={KOI} style="fill:{p.body}" class="ln" stroke-width="3.2" />
    <g clip-path="url(#{uid}-c)">
      <path d="M8 56 C26 66 50 62 70 50 C80 44 88 44 98 48 L98 104 L8 104 Z" style="fill:{p.belly}" />
      {#if kind === 'emperor-koi'}
        <path d="M38 18 C52 14 64 22 58 32 C50 40 36 34 36 26 Z" style="fill:{p.accent}" />
        <path d="M70 26 C84 24 92 36 84 46 C76 52 66 44 68 34 Z" style="fill:{p.accent}" />
        <path d="M46 40 C54 38 58 46 52 52 C46 54 42 48 46 40 Z" style="fill:{p.mark}" />
      {:else}
        <path d="M40 18 C52 16 62 22 58 32 C52 38 40 34 38 26 C37 22 38 20 40 18 Z" style="fill:{p.accent}" />
        <path d="M70 28 C82 26 90 36 84 46 C78 50 68 44 68 36 Z" style="fill:{p.accent}" />
      {/if}
      <path d="M34 26 C46 19 62 18 74 23" class="hi" />
    </g>
    <path d={KOI} class="ln only" stroke-width="3.2" />
    <path d="M54 66 C58 76 68 78 72 70 C66 68 60 66 56 64 Z" style="fill:{kind === 'emperor-koi' ? 'var(--ssn-fish-cream-warm)' : 'var(--ssn-fish-cream)'}" class="ln" stroke-width="2.6" />
    <path d="M14 66 C8 70 6 74 8 78 M18 70 C14 76 14 80 16 82" class="whisker" />
    {#if kind === 'emperor-koi'}
      <path d="M62 16 L66 4 L72 12 L80 2 L84 12 L92 8 L88 20 Z" style="fill:{locked ? 'var(--ssn-fish-locked-accent)' : 'var(--ssn-crown)'}" class="ln" stroke-width="2.6" />
      <circle cx="78" cy="12" r="1.8" style="fill:{p.accent}" />
    {/if}
    <g class="face" transform="translate(29 50)">
      <path d="M-5 -2 C-3 -7 3 -7 5 -2" class="eye" />
      <ellipse cx="-1" cy="6" rx="5" ry="3.2" class="blush" />
      <path d="M-14 4 C-12 7 -9 7 -7 4" class="mouth" />
    </g>
  {:else if kind === 'angelfish'}
    <defs><clipPath id="{uid}-c"><path d={ANGEL} /></clipPath></defs>
    <path d="M52 20 C48 8 40 4 30 6 C36 12 42 18 46 26 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <path d="M58 18 C62 6 74 2 88 6 C78 10 70 16 66 24 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <path d="M50 100 C42 110 30 116 18 114 C28 106 38 100 46 94 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <path d="M66 100 C78 112 94 116 106 110 C94 104 82 98 74 92 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <path d="M84 54 C96 46 108 44 114 50 C108 56 108 68 114 74 C106 78 96 74 84 68 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <path d={ANGEL} style="fill:{p.body}" class="ln" stroke-width="3.2" />
    <g clip-path="url(#{uid}-c)">
      <path d="M24 78 C44 88 74 88 94 76 L94 110 L24 110 Z" style="fill:{p.belly}" />
      <path d="M46 16 C48 40 48 80 46 106" class="stripe" style="stroke:{p.mark}" />
      <path d="M68 16 C70 40 70 82 68 106" class="stripe" style="stroke:{p.mark}" />
      <path d="M36 30 C42 24 50 22 56 24" class="hi" />
    </g>
    <path d={ANGEL} class="ln only" stroke-width="3.2" />
    <path d="M40 70 C36 80 40 88 48 86 C46 80 44 74 44 70 Z" style="fill:var(--ssn-fish-cream)" class="ln" stroke-width="2.4" />
    <g class="face" transform="translate(40 56)">
      <path d="M-5 -2 C-3 -7 3 -7 5 -2" class="eye" />
      <ellipse cx="-1" cy="6" rx="4.6" ry="3" class="blush" />
      <path d="M-12 3 C-10 6 -8 6 -6 3" class="mouth" />
    </g>
  {:else}
    <defs><clipPath id="{uid}-c"><circle cx="56" cy="62" r="36" /></clipPath></defs>
    <g class="ln" stroke-width="2.4" style="fill:{p.fin}">
      <path d="M30 36 L24 26 L36 32 Z" />
      <path d="M48 26 L48 14 L56 26 Z" />
      <path d="M68 28 L74 16 L76 30 Z" />
      <path d="M84 42 L96 36 L88 48 Z" />
      <path d="M28 84 L16 90 L28 92 Z" />
      <path d="M46 96 L44 108 L54 98 Z" />
      <path d="M70 94 L76 106 L78 92 Z" />
    </g>
    <path d="M86 54 C98 46 110 46 114 54 C108 60 108 68 114 74 C104 78 94 74 86 68 Z" style="fill:{p.fin}" class="ln" stroke-width="3" />
    <circle cx="56" cy="62" r="36" style="fill:{p.body}" class="ln" stroke-width="3.2" />
    <g clip-path="url(#{uid}-c)">
      <path d="M16 70 C36 84 76 86 96 68 L96 104 L16 104 Z" style="fill:{p.belly}" />
      <circle cx="62" cy="46" r="3.2" style="fill:{p.mark}" />
      <circle cx="76" cy="56" r="3.2" style="fill:{p.mark}" />
      <circle cx="70" cy="40" r="2.4" style="fill:{p.mark}" />
      <path d="M34 40 C42 32 54 30 64 32" class="hi" />
    </g>
    <circle cx="56" cy="62" r="36" class="ln only" stroke-width="3.2" />
    <path d="M48 74 C46 84 54 90 62 84 C58 80 54 76 52 72 Z" style="fill:var(--ssn-fish-cream)" class="ln" stroke-width="2.6" />
    <g class="face" transform="translate(40 58)">
      <path d="M-5 -2 C-3 -7 3 -7 5 -2" class="eye" />
      <ellipse cx="-1" cy="6" rx="5" ry="3.2" class="blush" />
      <path d="M-14 4 C-12 7 -9 7 -7 4" class="mouth" />
    </g>
  {/if}
</svg>

<style>
  .ssn-fish { display: block; overflow: visible; }
  .ln { stroke: var(--ssn-fish-outline); stroke-linejoin: round; stroke-linecap: round; }
  .only { fill: none; }
  .ray { fill: none; stroke: var(--ssn-fish-outline); stroke-width: 1.5; stroke-linecap: round; opacity: 0.5; }
  .hi { fill: none; stroke: var(--ssn-fish-highlight); stroke-width: 2.6; stroke-linecap: round; opacity: 0.85; }
  .mark { fill: none; stroke-width: 2; stroke-linecap: round; }
  .mark.thick { stroke-width: 3.4; }
  .stripe { fill: none; stroke-width: 5; stroke-linecap: round; }
  .whisker { fill: none; stroke: var(--ssn-fish-outline); stroke-width: 2; stroke-linecap: round; }
  .eye { fill: none; stroke: var(--ssn-fish-outline); stroke-width: 3; stroke-linecap: round; }
  .mouth { fill: none; stroke: var(--ssn-fish-outline); stroke-width: 2.2; stroke-linecap: round; }
  .blush { fill: var(--ssn-fish-blush); }
  .locked .blush { opacity: 0.55; }
</style>
