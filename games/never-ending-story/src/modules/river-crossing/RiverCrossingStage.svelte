<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import { imageUrl } from '../../lib/imageUrl';
  import { FirstClearPage, peekFirstClearPage, publishResult, ShareAction, takeFirstClearPage } from '../minigame-core';
  import HowToCard from '../minigame-core/HowToCard.svelte';
  import LabDialog from '../minigame-core/LabDialog.svelte';
  import { howtoCard, resolveRules, type HowToCard as HowToCardModel, type HowToRule } from '../minigame-core/howto.ts';
  import { readSeenRules, rememberSeenRules } from '../minigame-core/howtoStore.ts';
  import { GAME_ID, cargoWeight, cross, crossingResult, hintFor, initState, itemWeight, load, overload, solved, unload, type CrossingResult, type Hint, type State } from './crossing';
  import { RIVER_HOWTO, RIVER_HOWTO_LEVELS } from './howto.ts';
  import { levelById, riverTheme } from './themes';

  /** `theme` picks a themes.json entry; `onResult` is the seam an event uses later (the lab only logs it). */
  let { theme: themeId, onResult, onExit }: { theme: string; onResult?: (result: CrossingResult) => void; onExit: () => void } = $props();

  const theme = $derived(riverTheme(themeId));
  const line = (key: string, vars?: Record<string, string | number>) => t(`${theme.copy}.${key}`, vars);
  const spoken = (key: string, vars?: Record<string, string | number>) => {
    const s = line(key, vars);
    return s === `${theme.copy}.${key}` ? '' : s;
  };
  const nameOf = (id: string) => t(`riverCrossing.item.${id}`);
  const iconOf = (id: string) => theme.items[id]?.icon ?? '•';

  type Phase = 'intro' | 'play' | 'reveal';
  let phase = $state<Phase>('intro');
  let levelId = $state('');
  $effect.pre(() => { if (!levelId || !theme.levels.includes(levelId)) levelId = theme.levels[0]; });
  const lid = $derived(levelId || theme.levels[0]);
  const level = $derived(levelById(lid));
  const levelNo = $derived(theme.levels.indexOf(lid) + 1);
  const riverName = $derived(spoken('river'));
  const invite = $derived(['invite1', 'invite2'].map((k) => spoken(k)).filter(Boolean));
  let card = $state<HowToCardModel | null>(null);
  let overlayRules = $state<HowToRule[] | null>(null);
  let booted = $state(false);

  let s = $state<State>({ near: [], far: [], boat: [], side: 'near', trips: 0 });
  let hints = $state(0);
  let hint = $state<Hint>(null);
  let msg = $state('');
  let moving = $state(false);
  let wobble = $state(false);
  let startedAt = 0;
  let result = $state<CrossingResult | null>(null);
  let timer = 0;

  const caps = $derived(overload(s, level));
  const over = $derived(caps.count || caps.weight);
  const weighed = $derived(level.weightCap != null);
  const boatW = $derived(cargoWeight(s.boat, level));
  const capMsg = (): string => {
    if (caps.count && caps.weight) return t('riverCrossing.msg.overBoth', { n: level.capacity, w: level.weightCap! });
    if (caps.weight) return t('riverCrossing.msg.overWeight', { w: level.weightCap! });
    if (caps.count) return t('riverCrossing.msg.over', { n: level.capacity });
    return '';
  };
  const optionOf = (id: string, i: number) => {
    const l = levelById(id);
    return l.weightCap != null
      ? t('riverCrossing.levelOptionWeight', { n: i + 1, items: l.items.length, cap: l.capacity, wcap: l.weightCap })
      : t('riverCrossing.levelOption', { n: i + 1, items: l.items.length, cap: l.capacity });
  };
  const labelOf = (id: string) => weighed ? t('riverCrossing.weightOf', { name: nameOf(id), w: itemWeight(level, id) }) : nameOf(id);
  const hinted = (id: string) => (hint?.kind === 'load' || hint?.kind === 'unload') && hint.items.includes(id);

  function start(): void {
    window.clearTimeout(timer);
    overlayRules = null;
    s = initState(level);
    hints = 0; hint = null; msg = ''; moving = false; wobble = false; result = null;
    phase = 'play';
    startedAt = performance.now();
  }
  function restart(): void {
    // a fresh try at more stars (GDP §2.6); hints used so far stay counted in the result but do not cap stars
    window.clearTimeout(timer);
    s = initState(level);
    hint = null; moving = false; wobble = false;
    msg = t('riverCrossing.msg.restart');
  }
  function rulesOf(id: string): string[] {
    return [...(RIVER_HOWTO_LEVELS[id] ?? [])];
  }
  function cardOf(id: string, previousId = ''): HowToCardModel {
    return howtoCard(
      rulesOf(id),
      readSeenRules(GAME_ID),
      RIVER_HOWTO.catalog,
      previousId ? rulesOf(previousId) : undefined,
      RIVER_HOWTO.families,
    );
  }
  function acceptHowto(): void {
    rememberSeenRules(GAME_ID, rulesOf(lid));
    start();
  }
  function beginLevel(id: string): void {
    const from = lid;
    levelId = id;
    overlayRules = null;
    const next = cardOf(id, from);
    if (next.kind === 'skip') start();
    else { card = next; phase = 'intro'; }
  }
  function openHowto(): void {
    overlayRules = resolveRules(rulesOf(lid), RIVER_HOWTO.catalog);
  }

  /** A hinted item was moved: keep glowing the rest of the hint, drop it when done or when the player went another way. */
  function followed(id: string): Hint {
    if ((hint?.kind === 'load' || hint?.kind === 'unload') && hint.items.includes(id)) {
      const rest = hint.items.filter((i) => i !== id);
      return rest.length ? { ...hint, items: rest } : null;
    }
    return null;
  }
  function tapBank(id: string, side: 'near' | 'far'): void {
    if (moving || phase !== 'play') return;
    if (side !== s.side) { msg = t('riverCrossing.msg.otherSide'); return; }
    s = load(s, id);
    hint = followed(id);
    msg = capMsg();
  }
  function tapBoat(id: string): void {
    if (moving || phase !== 'play') return;
    s = unload(s, id);
    hint = followed(id);
    msg = '';
  }
  function go(): void {
    if (moving || phase !== 'play') return;
    const r = cross(s, level);
    if (!r.ok) {
      msg = capMsg();
      wobble = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (wobble = false), 450);
      return;
    }
    hint = null;
    moving = true;
    const cargo = s.boat.length;
    // the boat sails with its cargo, then unloads on arrival
    s = { ...s, side: r.state.side };
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      s = r.state;
      moving = false;
      if (solved(s, level)) { win(); return; }
      msg = cargo ? t('riverCrossing.msg.landed', { n: cargo }) : '';
    }, 450);
  }
  function askHint(): void {
    if (phase !== 'play' || moving) return;
    const h = hintFor(s, level);
    if (!h) return;
    hints += 1;
    hint = h;
    if (h.kind === 'load') msg = t('riverCrossing.msg.hintLoad', { n: h.items.length });
    else if (h.kind === 'unload') msg = t('riverCrossing.msg.hintUnload');
    else msg = t(h.toward === 'far' ? 'riverCrossing.msg.hintCross' : 'riverCrossing.msg.hintBack');
  }

  function win(): void {
    const res = crossingResult(themeId, theme, { level: lid, def: level, state: s, hints, ms: performance.now() - startedAt });
    result = res;
    // First-clear rule: everything across is the win, with any number of stars (GDP unlock rule).
    publishResult({ game: GAME_ID, won: res.won, theme: themeId, puzzle: res.level, stars: res.stars, hints: res.hints, ms: res.ms });
    onResult?.(res);
    hint = null; msg = '';
    phase = 'reveal';
  }
  let clearPage = $state(false);
  let afterClear = $state<(() => void) | null>(null);
  function afterWin(action: () => void): void {
    if (!peekFirstClearPage()) { action(); return; }
    afterClear = action;
    clearPage = true;
  }
  function finishClear(): void {
    takeFirstClearPage();
    clearPage = false;
    const action = afterClear;
    afterClear = null;
    action?.();
  }
  function nextLevel(): void {
    const i = theme.levels.indexOf(lid);
    beginLevel(theme.levels[(i + 1) % theme.levels.length]);
  }


  /** e2e / result shots: show a win screen for a given trip count without playing. Does not record a first clear. */
  function previewResult(trips: number, hintCount = 0): void {
    window.clearTimeout(timer);
    s = { near: [], far: [...level.items], boat: [], side: 'far', trips };
    hints = hintCount;
    const res = crossingResult(themeId, theme, { level: lid, def: level, state: s, hints, ms: 0 });
    result = res;
    onResult?.(res);
    hint = null; msg = ''; moving = false; wobble = false;
    phase = 'reveal';
  }
  onMount(() => {
    const w = window as Window & { __rcPreviewResult?: typeof previewResult };
    w.__rcPreviewResult = previewResult;
    if (!booted) {
      booted = true;
      const next = cardOf(lid);
      if (next.kind === 'skip') start();
      else card = next;
    }
    return () => { if (w.__rcPreviewResult === previewResult) delete w.__rcPreviewResult; };
  });

  onDestroy(() => window.clearTimeout(timer));
</script>

<div class="rc" data-gameplay="minigame" data-testid="rc-stage" data-phase={phase} data-theme={themeId} data-level={lid} data-side={s.side} data-trips={s.trips} data-weight-cap={level.weightCap ?? ''} data-boat-weight={boatW}>
  {#if phase === 'intro' && card && card.kind !== 'skip'}
    <LabDialog testid="mg-howto-intro">
    <section class="card" data-testid="rc-intro">
      {#if invite.length}
        <div class="bubble">
          {#each invite as row, i (i)}<p>{row}</p>{/each}
        </div>
      {/if}
      <HowToCard
        kind={card.kind}
        rules={card.rules}
        changed={card.kind === 'new' ? card.changed : []}
        startLabel={line('accept')}
        laterLabel={t('riverCrossing.later')}
        listTestId="rc-howto"
        startTestId="rc-accept"
        onStart={acceptHowto}
        onLater={onExit}
      >
        {#if theme.levels.length > 1}
          <label class="pick">
            <span>{t('riverCrossing.levelLabel')}</span>
            <select bind:value={levelId} data-testid="rc-level" onchange={() => (card = cardOf(levelId))}>
              {#each theme.levels as id, i (id)}<option value={id}>{optionOf(id, i)}</option>{/each}
            </select>
          </label>
        {/if}
      </HowToCard>
    </section>
    </LabDialog>
  {:else}
    <div class="bar">
      <b class="name">{t('riverCrossing.levelName', { n: levelNo })}</b>
      <button type="button" class="chip rc-howto-btn" data-testid="rc-howto-btn" aria-label={t('minigame.howto.help')} onclick={openHowto}>?</button>
      {#if phase === 'play' && theme.hints}
        <button type="button" class="chip" data-testid="rc-hint" disabled={moving} onclick={askHint}>{t('riverCrossing.hint')}</button>
      {/if}
    </div>
    <p class="rc-status" data-testid="rc-status">
      <span>{t('riverCrossing.status.done', { n: s.far.length, total: level.items.length })}</span>
      <span class:warn={caps.count}>{t('riverCrossing.status.boat', { n: s.boat.length, cap: level.capacity })}</span>
      {#if weighed}<span class:warn={caps.weight} data-testid="rc-status-weight">{t('riverCrossing.status.weight', { w: boatW, cap: level.weightCap! })}</span>{/if}
      <span>{t('riverCrossing.status.trips', { n: s.trips })}</span>
    </p>
    <div class="board">
      <section class="bank far" class:here={s.side === 'far' && !moving} aria-label={line('far')} data-testid="rc-far">
        <small>{line('far')}</small>
        <div class="items">
          {#each s.far as id (id)}
            <button type="button" class="item" class:hinted={hinted(id)} data-testid="rc-item" data-item={id} data-where="far" aria-label={labelOf(id)} disabled={phase !== 'play'} onclick={() => tapBank(id, 'far')}><span aria-hidden="true">{iconOf(id)}</span>{#if weighed}<span class="rc-weight" data-testid="rc-weight" data-item={id}>{itemWeight(level, id)}</span>{/if}<small>{nameOf(id)}</small></button>
          {/each}
        </div>
      </section>
      <div class="river" data-testid="rc-river">
        {#if riverName}<small class="river-name" data-testid="rc-river-name">{riverName}</small>{/if}
        <div class="boat" class:at-far={s.side === 'far'} class:over class:wobble data-testid="rc-boat" data-load={s.boat.length} data-weight={boatW}>
          <div class="slots">
            {#each s.boat as id (id)}
              <button type="button" class="item in" class:hinted={hinted(id)} data-testid="rc-boat-item" data-item={id} aria-label={t('riverCrossing.takeOff', { name: labelOf(id) })} disabled={phase !== 'play'} onclick={() => tapBoat(id)}><span aria-hidden="true">{iconOf(id)}</span>{#if weighed}<span class="rc-weight" data-testid="rc-weight" data-item={id}>{itemWeight(level, id)}</span>{/if}</button>
            {/each}
            {#each Array.from({ length: Math.max(0, level.capacity - s.boat.length) }) as _, i (i)}<span class="slot" aria-hidden="true"></span>{/each}
          </div>
        </div>
      </div>
      <section class="bank near" class:here={s.side === 'near' && !moving} aria-label={line('near')} data-testid="rc-near">
        <div class="items">
          {#each s.near as id (id)}
            <button type="button" class="item" class:hinted={hinted(id)} data-testid="rc-item" data-item={id} data-where="near" aria-label={labelOf(id)} disabled={phase !== 'play'} onclick={() => tapBank(id, 'near')}><span aria-hidden="true">{iconOf(id)}</span>{#if weighed}<span class="rc-weight" data-testid="rc-weight" data-item={id}>{itemWeight(level, id)}</span>{/if}<small>{nameOf(id)}</small></button>
          {/each}
        </div>
        <small>{line('near')}</small>
      </section>
    </div>
    {#if phase === 'play'}
      <p class="msg" data-testid="rc-msg" aria-live="polite">{msg || (weighed ? t('riverCrossing.helpWeight', { cap: level.capacity, wcap: level.weightCap! }) : t('riverCrossing.help', { cap: level.capacity }))}</p>
      <div class="rc-row">
        <button type="button" class="ghost" data-testid="rc-restart" disabled={moving || s.trips === 0 && s.boat.length === 0} onclick={restart}>{t('riverCrossing.restart')}</button>
        <button type="button" class="primary" class:hinted={hint?.kind === 'cross'} data-testid="rc-cross" disabled={moving} onclick={go}>{s.side === 'near' ? t('riverCrossing.cross') : t('riverCrossing.back')}</button>
      </div>
    {:else if result}
      <LabDialog testid="mg-lab-win">
      <section class="win" data-testid="rc-reveal">
        <p class="say">{line('win')}</p>
        <p class="stars" data-testid="rc-stars" aria-label={t('riverCrossing.resultLine', { stars: result.stars, trips: result.trips, par: result.par })}>
          {#each [1, 2, 3] as n (n)}<span class:on={n <= result.stars}>★</span>{/each}
        </p>
        {#if result.reveal?.kind === 'text'}<p class="value" data-testid="rc-reveal-value">{t(result.reveal.key)}</p>
        {:else if result.reveal?.kind === 'number'}<p class="value num" data-testid="rc-reveal-value">{result.reveal.value}</p>
        {:else if result.reveal?.kind === 'image'}<img class="value" data-testid="rc-reveal-value" src={imageUrl(result.reveal.src)} alt={t(result.reveal.altKey)} />{/if}
        <p class="meta" data-testid="rc-result">{t('riverCrossing.resultLine', { stars: result.stars, trips: result.trips, par: result.par })}</p>
        <div class="rc-row">
          <button type="button" class="ghost" data-testid="rc-retry" onclick={() => afterWin(start)}>{t('riverCrossing.retry')}</button>
          <ShareAction payload={{ module: GAME_ID, gameLabel: t('riverCrossing.title'), stars: result.stars, isLab: true }} />
          <button type="button" class="primary" data-testid="rc-again" onclick={() => afterWin(() => (theme.levels.length > 1 ? nextLevel() : start()))}>{theme.levels.length > 1 ? t('riverCrossing.next') : t('riverCrossing.again')}</button>
        </div>
        <button type="button" class="ghost" data-testid="rc-close" onclick={() => afterWin(onExit)}>{t('riverCrossing.close')}</button>
      </section>
      </LabDialog>
    {/if}
  {/if}
</div>
{#if overlayRules}
  <LabDialog testid="mg-howto-overlay">
    <HowToCard kind="full" rules={overlayRules} showClose onClose={() => (overlayRules = null)} />
  </LabDialog>
{/if}
{#if clearPage}
  <FirstClearPage gameLabel={t('riverCrossing.title')} onContinue={finishClear} />
{/if}

<style>
  .rc {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px 10px;
    box-sizing: border-box;
    background: var(--river-sky, var(--surface));
    /* one size for a boat slot and every bank item block */
    --rc-slot: 48px;
    color: var(--river-ink, var(--text));
    overflow: hidden;
  }
  .card { margin: 0; padding: 0; background: transparent; border: 0; display: flex; flex-direction: column; gap: 10px; }
  .bubble { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 8px 12px; }
  .bubble p { margin: 4px 0; line-height: 1.45; }
  .rc-howto-btn { width: 40px; padding: 0; font-size: 18px; flex: none; }
  .pick { display: grid; gap: 4px; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .pick select { min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; padding: 0 8px; }
  .primary, .ghost { min-height: 44px; border-radius: 12px; font-weight: 800; border: 1px solid var(--border); }
  .primary { background: var(--accent); color: var(--accent-ink); }
  .ghost { background: var(--hud); color: var(--text); }
  button:disabled { opacity: 0.5; }
  .bar { display: flex; align-items: center; gap: 8px; min-height: 40px; }
  .name { flex: 1; min-width: 0; font-size: calc(var(--fs, 16px) + 1px); }
  .chip { min-height: 40px; padding: 0 14px; border-radius: var(--radius-pill, 999px); border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink); font-weight: 800; }
  .rc-status { margin: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 12px; font-size: var(--fs-sm, 13px); font-weight: 700; color: var(--river-ink-muted, var(--text-muted)); font-variant-numeric: tabular-nums; }
  .rc-status .warn { color: var(--river-warn, var(--accent)); }
  .board { flex: 1; min-height: 0; display: grid; grid-template-rows: 1fr minmax(120px, 1.1fr) 1fr; border-radius: 16px; overflow: hidden; border: 1px solid var(--border); }
  .bank { display: flex; flex-direction: column; gap: 4px; padding: 6px 8px; min-height: 0; transition: box-shadow 0.2s; }
  .bank.far { background: var(--river-bank-2, var(--surface-2)); }
  .bank.near { background: var(--river-bank, var(--surface-2)); justify-content: flex-end; }
  .bank.here { box-shadow: inset 0 0 0 3px var(--river-boat, var(--accent)); }
  .bank > small { font-weight: 800; color: var(--river-ink-muted, var(--text-muted)); text-align: center; }
  /* same look as the bank labels; top-left of the band, where the centred boat never reaches */
  .river-name { position: absolute; top: 6px; left: 8px; font-weight: 800; color: var(--river-ink-muted, var(--text-muted)); pointer-events: none; }
  /* bank items are fixed squares of one boat slot (--rc-slot), laid out as a centred wrapping row */
  .items { flex: 1; min-height: 0; display: flex; flex-wrap: wrap; justify-content: center; align-content: center; align-items: center; gap: 6px; overflow: hidden; }
  .item { position: relative; display: grid; justify-items: center; align-content: center; gap: 0; flex: none; width: var(--rc-slot); height: var(--rc-slot); padding: 2px 1px; border-radius: 10px; border: 1px solid var(--border); background: var(--hud); color: var(--text); font: inherit; box-sizing: border-box; overflow: hidden; }
  .rc-weight { display: inline-block; min-width: 16px; padding: 0 5px; margin-top: 1px; border-radius: var(--radius-pill, 999px); background: var(--chip, var(--surface-2)); color: var(--chip-ink, var(--text)); border: 1px solid var(--border); font-size: 10px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 16px; }
  .item.in .rc-weight { margin-top: 0; }
  /* on the bank the badge sits in the corner, so the emoji and the name both fit inside the 48px square */
  .item:not(.in) .rc-weight { position: absolute; top: 1px; right: 1px; min-width: 12px; padding: 0 2px; margin: 0; border-width: 1px; font-size: 8px; line-height: 11px; }
  .item:not(.in) > span:first-child { margin-top: 3px; }
  .item span { font-size: 18px; line-height: 1.1; }
  .item small { font-size: 9px; font-weight: 700; line-height: 1.1; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  .item.in { place-items: center; background: var(--river-slot, var(--surface)); }
  /* glow only (no transform), so the hinted thing stays put under the finger */
  .hinted { animation: pulse 0.9s ease-in-out infinite; box-shadow: 0 0 0 3px var(--river-boat, var(--accent)); }
  @keyframes pulse { 0%, 100% { box-shadow: 0 0 0 2px var(--river-boat, var(--accent)); } 50% { box-shadow: 0 0 0 7px var(--river-boat, var(--accent)); } }
  .river { position: relative; background: linear-gradient(180deg, var(--river-water, var(--cyan)), var(--river-water-2, var(--surface-2))); }
  .boat { position: absolute; left: 50%; top: calc(100% - 72px); transform: translateX(-50%); min-width: 140px; padding: 6px 12px; border-radius: var(--radius-pill); background: var(--river-boat, var(--accent)); color: var(--river-boat-ink, var(--accent-ink)); transition: top 0.45s ease-in-out; box-sizing: border-box; }
  .boat.at-far { top: 8px; }
  .boat.over { outline: 3px solid var(--river-warn, var(--accent)); }
  .boat.wobble { animation: wobble 0.45s ease-in-out; }
  @keyframes wobble { 0%, 100% { transform: translateX(-50%); } 25% { transform: translateX(calc(-50% - 6px)) rotate(-3deg); } 75% { transform: translateX(calc(-50% + 6px)) rotate(3deg); } }
  .slots { display: flex; gap: 6px; justify-content: center; }
  .slot { width: var(--rc-slot); height: var(--rc-slot); border-radius: 12px; border: 2px dashed var(--river-boat-ink, var(--accent-ink)); opacity: 0.5; box-sizing: border-box; }
  .msg { margin: 0; min-height: 1.4em; text-align: center; font-size: var(--fs-sm, 13px); color: var(--river-ink-muted, var(--text-muted)); }
  .rc-row { display: flex; gap: 8px; }
  .rc-row > * { flex: 1; }
  .win { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 16px; background: var(--hud); color: var(--text); border: 1px solid var(--border); }
  .say { margin: 0; font-weight: 800; text-align: center; }
  .stars { margin: 0; text-align: center; font-size: 28px; letter-spacing: 4px; color: var(--text-muted); }
  .stars .on { color: var(--coin, var(--accent)); }
  .value { margin: 0; font-weight: 900; text-align: center; }
  .value.num { font-size: 48px; color: var(--accent); line-height: 1; }
  img.value { max-width: 90%; max-height: 90px; align-self: center; }
  .meta { margin: 0; text-align: center; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  @media (prefers-reduced-motion: reduce) { .boat { transition: none; } .hinted, .boat.wobble { animation: none; } }
</style>
