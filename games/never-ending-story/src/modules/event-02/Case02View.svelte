<script lang="ts">
  /** Case 02 «ลิ้นชักหมายเลข 7» (EVENT-0002), God-only behind feature:case-02. One linear run of GDP section 6. Text in ./locales. */
  import { t } from '../../lib/i18n';
  import { assetUrl } from '../../lib/assetUrl.ts';
  import { appStorage } from '../../lib/deployment';
  import { StirfryGrandmaStage } from '../stirfry-grandma';
  import { KnotUntangleStage } from '../knot-untangle';
  import { LanternShadowStage } from '../lantern-shadow';
  import { ConnectingStarStage } from '../connecting-star';
  import { itemBySlug, itemCopy } from '../item';
  import { MAP_FLOORS, ROOMS, SAVE_KEY, ZODIAC, roomDef, roomOf, STUDY_PHOTO, type Room, clockAngles, codeMatches, collectionProgress, newRun, nextStep, readSave, starId, unitDigit, zodiacOf, type Case02Save, type Step } from './code.ts';
  import { DISC_SLUG, starSlug } from './items.ts';
  import { ImageScene, type FlowScene, type FlowSpot } from '../event-core';
  import { CASE02_GAMES } from './clears.ts';
  import MinigameHost from '../minigame-core/MinigameHost.svelte';
  import { markDirty } from '../../lib/cloudSync';

  let { onExit, onGrant, onBook, god = false, locale = 'th' }: {
    onExit: () => void;
    /** Put an item (disc, zodiac star) into the player's bag; the app's room storage syncs to the server. */
    onGrant?: (slug: string) => void;
    /** Add Grandma's recipe book to the player's library. */
    onBook?: () => void;
    /** God sees the skip buttons. */
    god?: boolean;
    locale?: 'th' | 'en';
  } = $props();

  const img = (name: string) => assetUrl('img/case02/' + name);
  const seed = () => (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  const tt = (k: string, p?: Record<string, string | number>) => t('case02.' + k, p);

  let save = $state<Case02Save>(load());
  function load(): Case02Save {
    const s = readSave(appStorage.getItem(SAVE_KEY));
    return s && s.step !== 'done' ? s : newRun(seed(), s);
  }
  /** The run save is in the synced state keys (lineMerge SYNC_KEYS), so markDirty uploads it and another device resumes it. */
  function persist() { try { appStorage.setItem(SAVE_KEY, JSON.stringify(save)); markDirty(); } catch { /* private mode */ } }
  function go(step: Step) { save.step = step; page = 0; persist(); }
  function next() { go(nextStep(save.step)); }
  function replay() { save = newRun(seed(), save); page = 0; persist(); }

  const z = $derived(zodiacOf(save.round.zodiac));
  const star = $derived(starId(z.month));
  const starImg = $derived(z.month === 8 ? img('08-star-z08.webp') : img('star-z' + String(z.month).padStart(2, '0') + '.webp'));
  let dial = $state([0, 0, 0]);
  let dialMsg = $state('');
  let showTracker = $state(false);
  /** Sub-page inside a step: opening card / comic 1 / comic 2, memory 1 / 2, telescope: porch / house map / Uncle Mek's room. */
  let page = $state(0);
  let toast = $state('');

  type Beat = { bg: string; lines: [string, string][]; hud: string; next: string; dim?: boolean; sepia?: boolean };
  const B = (key: string, bg: string, lines: [string, number][], o: Partial<Beat> = {}): Beat => ({ bg, hud: tt(key + '.hud'), next: tt(key + '.next'), lines: lines.map(([who, n]) => [tt('who.' + who), tt(key + '.l' + n)]), ...o });
  const beat = $derived.by((): Beat | null => {
    switch (save.step) {
      case 'opening':
        if (page === 1) return B('opening', img('s03-comic-car.webp'), [['me', 1]]);
        if (page === 2) return { ...B('arrive', img('s04-comic-arrive.webp'), [['mom', 1]]), next: tt('opening.next') };
        return null;
      case 'grandma-ask': return B('grandma-ask', img('s06-kitchen-grandma.webp'), [['grandma', 1]]);
      case 'study-shelf': return B('study-shelf', img('s08-study-evening.webp'), [['me', 1]]);
      case 'disc-front': return B('disc-front', img('04-star-disc-front.webp'), [['me', 1]]);
      case 'disc-back': return B('disc-back', img('05-star-disc-back.webp'), []);
      case 'cabinet': return B('cabinet', img('03-cabinet-12-drawers.webp'), [['me', 1]]);
      case 'drawer-try': return B('drawer-try', img('s14-drawer7.webp'), [['me', 1]]);
      case 'grandma-recipe': return B('grandma-recipe', img('s15-kitchen-disc.webp'), [['grandma', 1]]);
      case 'recipe-card': return B('recipe-card', img('s17-stirfry-win.webp'), [['grandma', 1], ['grandma', 2]]);
      case 'dinner': return B('dinner', img('s21a-dinner-comic.webp'), [['mek', 1], ['mom', 2]]);
      case 'night-sound': return B('night-sound', img('11-garden-porch-night.webp'), [['sound', 1]], { dim: true });
      case 'porch-mek': return B('porch-mek', img('porch-mek.webp'), [['mek', 1], ['mek', 2]]);
      case 'lantern-lit': return B('lantern-lit', img('lantern-lit-mek.webp'), [['mek', 1]]);
      case 'disc-insert': return B('disc-insert', img('06-lantern.webp'), [['me', 1]]);
      case 'memory-1': return B('memory-1', img('s33-lantern-wall.webp'), [['me', 1]]);
      case 'memory-2': return page === 0 ? B('memory-2', img('s34-memory.webp'), [], { sepia: true }) : B('memory-3', img('s37-memory-2.webp'), [], { sepia: true });
      case 'telescope':
        if (page === 1) return null;
        if (page === 2) return B('mek-room', img('s21-mek-room.webp'), [['me', 1]]);
        return B('telescope', img('telescope-mek.webp'), [['mek', 1]]);
      case 'chair': return B('chair', img('07-porch-lounge-chair.webp'), [['me', 1]]);
      case 'star-get': return B('star-get', starImg, [['me', 1]]);
      case 'study-night': return B('study-night', img('s42-study-night.webp'), [['me', 1]], { dim: true });
      case 'photo': return B('photo', img('10-framed-photo-desk-nohands.webp'), []);
      case 'drawer-open': return B('drawer-open', img('09-recipe-book-and-notebook.webp'), [['me', 1]]);
      default: return null;
    }
  });

  function got(slug: string) {
    onGrant?.(slug);
    const item = itemBySlug(slug);
    if (item) { toast = tt('got', { name: itemCopy(item, locale).title }); setTimeout(() => (toast = ''), 2600); }
  }
  /** Visual-novel dialogue (t1113u): one line at a time; the action button shows only after the last line. */
  let lineIdx = $state(0);
  const beatKey = $derived(save.step + ':' + page);
  let lastBeatKey = '';
  $effect(() => { const k = beatKey; if (k !== lastBeatKey) { lastBeatKey = k; lineIdx = 0; } });
  const lineCount = $derived(beat?.lines.length ?? 0);
  const moreLines = $derived(lineIdx < lineCount - 1);
  function tapLine() { if (moreLines) lineIdx += 1; else if (lineCount > 0) lineIdx = lineCount; }
  const showAction = $derived(lineCount === 0 || lineIdx >= lineCount - 1 && lineIdx >= lineCount || lineIdx === lineCount);
  function advance() {
    const s = save.step;
    if (s === 'opening' && page < 2) { page += 1; return; }
    if (s === 'memory-2' && page === 0) { page = 1; return; }
    if (s === 'telescope' && page === 0) { page = 2; return; }
    if (s === 'disc-back') got(DISC_SLUG);
    if (s === 'recipe-card') { save.tracker.page = true; onBook?.(); }
    if (s === 'star-get') {
      save.tracker.zodiac = true; save.tracker.star = true;
      if (!save.stars.includes(star)) save.stars = [...save.stars, star];
      got(starSlug(z.month));
    }
    if (s === 'photo') save.tracker.hour = true;
    next();
  }
  function pickDifficulty(d: 'easy' | 'medium' | 'hard') { save.difficulty = d; page = 1; persist(); }
  /** A real win inside the case: the stage's publishResult records the first clear (GDP 4.3, unlocks it in the minigame menu). Skips never record. */
  function won(ok: boolean) { if (ok) gameWon = true; }
  /** The stage's own win screen (solved shadow, stars, first-clear page) stays up until the player closes it; then the case moves on. Leaving without a win goes back one beat. */
  function exitGame(back: Step) { if (gameWon) { gameWon = false; next(); } else go(back); }
  let gameWon = $state(false);
  function tryDial() {
    if (codeMatches(save.round, dial)) { dialMsg = ''; next(); }
    else dialMsg = tt('dial.wrong');
  }
  function finish() { save.cleared += 1; go('done'); }

  const hands = $derived(clockAngles(save.round.hour));
  const coll = $derived(collectionProgress(save.stars));
  const DIFFS: ('easy' | 'medium' | 'hard')[] = ['easy', 'medium', 'hard'];
  /** Case card difficulty for the four minigames (the stages call it 'normal'). */
  const stageDiff = $derived(save.difficulty === 'hard' ? 'hard' : save.difficulty === 'easy' ? 'easy' : 'normal');
  const isGame = $derived(['stirfry', 'knot', 'lantern', 'connecting-star'].includes(save.step));
  /** House walk (t1111u/t1118u): a scene in another room waits until the player walks there on the house map. */
  const needRoom = $derived(roomOf(save.step, page));
  const walking = $derived(!!needRoom && needRoom !== (save.room ?? 'living'));
  /** Like Case 01: the room image with door spots; the map button opens Case 01's house map. */
  let showMap = $state(false);
  let mapFloor = $state<1 | 2>(1);
  let lastNeed: string | null = null;
  $effect(() => { const n = needRoom; if (n !== lastNeed) { lastNeed = n; showMap = false; } });
  const hereRoom = $derived((save.room ?? 'living') as Room);
  const ROOM_SCENE = { contain: false } as FlowScene;
  const MAP_SCENE = $derived({ contain: true, floors: MAP_FLOORS.map((f) => ({ ...f, title: tt('map.floor' + f.floor) })) } as unknown as FlowScene);
  const spot = (id: string, to: Room, x: number, y: number): FlowSpot =>
    ({ id, x, y, action: roomDef(to).locked ? { type: 'locked', text: tt('map.lockedRoom') } : { type: 'go', screen: to } }) as unknown as FlowSpot;
  const doorSpots = $derived(roomDef(hereRoom).doors.map((d) => spot('door-' + d.to, d.to, d.x, d.y)));
  /** t1124u: the photo on the study cabinet opens the story's framed-photo detail (with the clock hands). */
  const roomSpots = $derived(hereRoom === 'study' ? [...doorSpots, { id: 'look-photo', x: STUDY_PHOTO.x, y: STUDY_PHOTO.y, action: { type: 'toast', text: '' } } as unknown as FlowSpot] : doorSpots);
  let photoOpen = $state(false);
  function tapRoomSpot(sp: FlowSpot) { if (sp.id === 'look-photo') { picked = null; photoOpen = true; return; } walkTo(spotRoom(sp)); }
  const mapSpots = $derived(ROOMS.filter((r) => r.floor === mapFloor && r.id !== hereRoom).map((r) => spot('map-' + r.id, r.id, r.map.x, r.map.y)));
  const spotRoom = (sp: FlowSpot) => sp.id.replace(/^(door|map)-/, '') as Room;
  let picked = $state<string | null>(null);
  function openMap() { mapFloor = roomDef(hereRoom).floor; picked = null; showMap = !showMap; }
  /** Tap a door or a room on the map: change room the way Case 01 changes scene, then save where the player stands. */
  function walkTo(room: Room) {
    picked = null;
    if (room === hereRoom && !showMap) return;
    if (roomDef(room).locked) { toast = tt('map.lockedRoom'); setTimeout(() => (toast = ''), 2400); return; }
    save.room = room; showMap = false; persist();
  }
</script>

<section class="c2" data-testid="case02" data-step={save.step} data-page={page}>
  {#if isGame}
    <div class="c2-game">
      <MinigameHost embedded game={(CASE02_GAMES as Record<string, string>)[save.step]} label={save.step}>
      {#snippet children()}
      {#if save.step === 'stirfry'}<StirfryGrandmaStage theme="lab" fixedDifficulty={stageDiff} onResult={(r) => won(r.won)} onExit={() => exitGame('grandma-recipe')} />
      {:else if save.step === 'knot'}<KnotUntangleStage theme="lab" fixedDifficulty={stageDiff} onResult={(r) => won(r.won)} onExit={() => exitGame('porch-mek')} />
      {:else if save.step === 'lantern'}<LanternShadowStage theme={'case02-' + z.id} fixedDifficulty={stageDiff} onResult={(r) => won(r.won)} onExit={() => exitGame('disc-insert')} />
      {:else}<ConnectingStarStage theme={'case02-' + z.id} fixedDifficulty={stageDiff} onResult={(r) => won(r.won)} onExit={() => exitGame('chair')} />{/if}
      {/snippet}
      </MinigameHost>
      {#if god}<button class="c2-skip" data-testid="case02-skip" onclick={() => { gameWon = false; next(); }}>{tt('skip')}</button>{/if}
    </div>
  {:else if walking && needRoom}
    <div class="c2-walk" data-testid="case02-walk" data-from={hereRoom} data-to={needRoom} data-view={showMap ? 'map' : 'room'}>
      <header class="c2-hud"><button class="c2-x" onclick={onExit} aria-label={tt('hud.exit')}>←</button><span>{showMap ? tt('walk.map') : tt('map.' + hereRoom)}</span>
        <button class="c2-x" data-testid="case02-map-toggle" onclick={openMap} aria-label={showMap ? tt('walk.look') : tt('walk.map')}>{showMap ? '✕' : '🗺️'}</button></header>
      <div class="c2-stage" data-testid={showMap ? 'case02-housemap' : 'case02-room-' + hereRoom} data-spots={(showMap ? mapSpots : roomSpots).map((sp) => sp.id === 'look-photo' ? 'photo' : spotRoom(sp)).join(',')}>
        {#if showMap}
          <ImageScene scene={MAP_SCENE} image={MAP_FLOORS.find((f) => f.floor === mapFloor)!.image} spots={mapSpots} selected={picked} hintId={'map-' + needRoom} evidence={[]}
            labelFor={(sp) => tt('map.' + spotRoom(sp))} onSpot={(sp) => walkTo(spotRoom(sp))} onMiss={() => (picked = null)} floor={mapFloor} onFloor={(f) => (mapFloor = f)} />
        {:else}
          <ImageScene scene={ROOM_SCENE} image={roomDef(hereRoom).image} spots={roomSpots} selected={picked} hintId={'door-' + needRoom} evidence={[]}
            labelFor={(sp) => sp.id === 'look-photo' ? tt('walk.photo') : tt('map.' + spotRoom(sp))} onSpot={tapRoomSpot} onMiss={() => (picked = null)} />
        {/if}
      </div>
      {#if photoOpen}
        <div class="c2-photo" data-testid="case02-walk-photo" role="dialog" aria-label={tt('walk.photo')}>
          <div class="c2-fit">
            <img src={img('10-framed-photo-desk-nohands.webp')} alt="" />
            <svg class="c2-clock" viewBox="0 0 720 1280" data-testid="case02-clock" data-hour={save.round.hour}>
              <g transform="translate(518 540)">
                <line x1="0" y1="0" x2="0" y2="-24" transform="rotate({hands.hour})" />
                <line class="min" x1="0" y1="0" x2="0" y2="-36" transform="rotate({hands.minute})" />
                <circle r="3.5" />
              </g>
            </svg>
          </div>
          <button class="c2-next" data-testid="case02-walk-photo-close" onclick={() => (photoOpen = false)}>{tt('walk.photoClose')}</button>
        </div>
      {/if}
      <footer class="c2-panel"><p class="c2-line">{tt('walk.title', { room: tt('map.' + needRoom) })} · {tt('walk.hint')}</p></footer>
    </div>
  {:else}
    <div class="c2-plate" class:dim={beat?.dim} class:sepia={beat?.sepia}>
      {#if save.step === 'opening' && page === 0}
        <img src={img('s02-event-card.webp')} alt="" />
      {:else if save.step === 'telescope' && page === 1}
        <img src={img('11-garden-porch-night.webp')} alt="" class="blur" />
      {:else if save.step === 'dial' || save.step === 'socket'}
        <img src={img('s14-drawer7.webp')} alt="" />
      {:else if save.step === 'collection' || save.step === 'done'}
        <img src={img('s09-study-night.webp')} alt="" />
      {:else if save.step === 'photo' && beat}
        <!-- t1116u: the clock hands live in the photo's own 720x1280 coordinate space, so the pivot stays on the dial centre
             (518, 540) at every viewport, whatever the plate's size. -->
        <div class="c2-fit">
          <img src={beat.bg} alt="" />
          <svg class="c2-clock" viewBox="0 0 720 1280" data-testid="case02-clock" data-hour={save.round.hour}>
            <g transform="translate(518 540)">
              <line x1="0" y1="0" x2="0" y2="-24" transform="rotate({hands.hour})" />
              <line class="min" x1="0" y1="0" x2="0" y2="-36" transform="rotate({hands.minute})" />
              <circle r="3.5" />
            </g>
          </svg>
        </div>
      {:else if beat}<img src={beat.bg} alt="" />{/if}

      {#if save.step === 'disc-back'}
        <div class="c2-note" data-testid="case02-riddle">
          <p>{tt('riddle.1')}</p>
          <p>{tt('riddle.2')}</p>
          <p class="hand">{tt('riddle.hand')}</p>
        </div>
      {/if}
      {#if save.step === 'recipe-card'}
        <div class="c2-card" data-testid="case02-recipe">{tt('recipe-card.card', { page: save.round.page })}</div>
      {/if}
      {#if save.step === 'star-get'}<span class="c2-glyph" data-testid="case02-glyph" aria-label={tt('zodiac.' + z.id)}></span>{/if}
    </div>

    <header class="c2-hud"><button class="c2-x" onclick={onExit} aria-label={tt('hud.exit')}>←</button><span>{beat?.hud ?? tt('hud.default')}</span><button class="c2-book" data-testid="case02-tracker-btn" onclick={() => (showTracker = !showTracker)}>{tt('hud.book')}</button></header>
    {#if toast}<p class="c2-toast" data-testid="case02-toast">{toast}</p>{/if}

    {#if showTracker}
      <div class="c2-tracker" data-testid="case02-tracker">
        <h3>{tt('tracker.title')}</h3>
        <ol>
          <li>{tt('tracker.d1')} {#if save.tracker.page}<b>{#if save.round.page >= 10}<span class="dim">1</span>{/if}<mark>{unitDigit(save.round.page)}</mark></b>{:else}—{/if}</li>
          <li>{tt('tracker.d2')} {#if save.tracker.zodiac}<b>{#if save.round.zodiac >= 10}<span class="dim">1</span>{/if}<mark>{unitDigit(save.round.zodiac)}</mark></b>{:else}—{/if}</li>
          <li>{tt('tracker.d3')} {#if save.tracker.hour}<b>{#if save.round.hour >= 10}<span class="dim">1</span>{/if}<mark>{unitDigit(save.round.hour)}</mark></b>{:else}—{/if}</li>
          <li>{tt('tracker.star')} {#if save.tracker.star}<b>{z.glyph} {star}</b>{:else}—{/if}</li>
        </ol>
      </div>
    {/if}

    <footer class="c2-panel">
      {#if save.step === 'opening' && page === 0}
        <p class="c2-line">{tt('diff.title')}</p>
        <div class="c2-row">
          {#each DIFFS as d (d)}<button class="c2-next" class:ghost={save.difficulty !== d} data-testid={'case02-diff-' + d} onclick={() => pickDifficulty(d)}>{tt('diff.' + d)}</button>{/each}
        </div>
      {:else if save.step === 'telescope' && page === 1}
        <p class="c2-line">{tt('mek-room.hud')}</p>
      {:else if beat}
        {#if lineIdx < lineCount}
          <button class="c2-say" data-testid="case02-line" data-line={lineIdx} data-lines={lineCount} onclick={tapLine}>
            <span class="who">{beat.lines[lineIdx]![0]}</span>
            <span class="txt">{beat.lines[lineIdx]![1]}</span>
            <span class="cue" aria-hidden="true">▼</span>
          </button>
        {/if}
        {#if lineIdx >= lineCount - 1 || lineCount === 0}
          <button class="c2-next" data-testid="case02-next" onclick={advance}>{beat.next}</button>
        {/if}
      {:else if save.step === 'dial'}
        <p class="c2-line">{tt('dial.prompt')}</p>
        <div class="c2-dial" data-testid="case02-dial">
          {#each dial as d, i}
            <div class="wheel"><button onclick={() => (dial[i] = (d + 1) % 10)} aria-label={tt('dial.up')}>▲</button><output data-testid={'case02-wheel-' + i}>{d}</output><button onclick={() => (dial[i] = (d + 9) % 10)} aria-label={tt('dial.down')}>▼</button></div>
          {/each}
        </div>
        {#if dialMsg}<p class="c2-warn">{dialMsg}</p>{/if}
        <button class="c2-next" data-testid="case02-dial-try" onclick={tryDial}>{tt('dial.try')}</button>
      {:else if save.step === 'socket'}
        <p class="c2-line">{tt('socket.prompt', { glyph: z.glyph })}</p>
        <button class="c2-next" data-testid="case02-socket" onclick={next}>{tt('socket.go')}</button>
      {:else if save.step === 'collection'}
        <div class="c2-coll" data-testid="case02-collection">
          <h3>{tt('collection.title', { have: coll.have })}</h3>
          <div class="grid">{#each coll.slots as s, i}<span class:own={s.owned} title={tt('zodiac.' + ZODIAC[i]!.id)}>{#if s.owned}<img src={i === 7 ? img('08-star-z08.webp') : img('star-z' + String(i + 1).padStart(2, '0') + '.webp')} alt={s.id} />{:else}·{/if}</span>{/each}</div>
        </div>
        <button class="c2-next" data-testid="case02-finish" onclick={finish}>{tt('collection.finish')}</button>
      {:else if save.step === 'done'}
        <p class="c2-line">{tt('done.l1')}</p>
        <button class="c2-next" data-testid="case02-replay" onclick={replay}>{tt('done.replay')}</button>
        <button class="c2-next ghost" onclick={onExit}>{tt('done.back')}</button>
      {/if}
    </footer>
  {/if}
</section>

<style>
  /* Dialogue-overlap fix (t1108u): header, art and the dialogue/button bar are three stacked rows, so no box or button covers the art. */
  .c2 { position: absolute; inset: 0; z-index: 40; background: var(--hud); color: var(--on-image); display: flex; flex-direction: column; overflow: hidden; }
  .c2-plate { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
  .c2-plate > img { width: 100%; height: 100%; object-fit: contain; object-position: center top; display: block; }
  .c2-plate.dim > img { filter: brightness(0.55) saturate(0.8) hue-rotate(-10deg); }
  .c2-plate.sepia > img { filter: sepia(0.85) brightness(0.9); }
  .c2-hud { position: relative; z-index: 2; flex: 0 0 auto; display: flex; gap: 8px; align-items: center; padding: 8px 12px; background: var(--hud); font-weight: 700; }
  .c2-hud span { flex: 1; }
  .c2-x, .c2-book { border: 0; border-radius: 999px; padding: 6px 12px; background: var(--chip); color: inherit; font: inherit; }
  .c2-panel { position: relative; z-index: 2; flex: 0 0 auto; max-height: 46%; overflow-y: auto; padding: 10px 14px 14px; background: var(--hud); display: flex; flex-direction: column; gap: 8px; }
  .c2-line { margin: 0; background: var(--paper); color: var(--ink); border-radius: 14px; padding: 10px 12px; }
  .c2-say { position: relative; display: block; width: 100%; text-align: left; border: 2px solid var(--accent); border-radius: 6px 18px 18px 18px; padding: 18px 34px 12px 14px; background: var(--paper); color: var(--ink); font: inherit; cursor: pointer; }
  .c2-say .who { position: absolute; top: -12px; left: 12px; background: var(--accent); color: var(--ink); border-radius: 999px; padding: 2px 10px; font-weight: 800; font-size: 0.85em; }
  .c2-say .cue { position: absolute; right: 12px; bottom: 8px; color: var(--accent-ink); animation: c2bob 1s ease-in-out infinite alternate; }
  @keyframes c2bob { from { transform: translateY(0); } to { transform: translateY(4px); } }
  .c2-next { align-self: stretch; border: 0; border-radius: 14px; padding: 12px; background: var(--accent); color: var(--ink); font: inherit; font-weight: 800; }
  .c2-next.ghost { background: var(--chip); color: inherit; }
  .c2-note { position: absolute; left: 12%; right: 12%; top: 58%; background: var(--paper); color: var(--ink); border-radius: 12px; padding: 10px 12px; font-size: 0.92em; }
  .c2-note p { margin: 0 0 6px; }
  .c2-note .hand { font-style: italic; text-align: right; color: var(--accent-ink); }
  .c2-card { position: absolute; left: 15%; right: 15%; top: 18%; background: var(--paper); color: var(--ink); border-radius: 12px; padding: 12px; text-align: center; font-size: 1.1em; box-shadow: 0 6px 20px var(--on-image-scrim); }
  .c2-wall { position: absolute; left: 20%; right: 20%; top: 12%; aspect-ratio: 1; }
  .c2-wall i { position: absolute; width: 10px; height: 10px; margin: -5px; border-radius: 50%; background: var(--lshadow-ink); box-shadow: 0 0 6px var(--lshadow-ink); }
  .c2-glyph { display: none; }
  .c2-plate { container-type: size; }
  .c2-fit { position: absolute; top: 0; left: 50%; transform: translateX(-50%); width: min(100cqw, calc(100cqh * 720 / 1280)); aspect-ratio: 720 / 1280; }
  .c2-fit > img { width: 100%; height: 100%; object-fit: fill; display: block; }
  .c2-clock { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
  .c2-clock line { stroke: var(--ink); stroke-width: 5; stroke-linecap: round; }
  .c2-clock line.min { stroke-width: 3.5; }
  .c2-clock circle { fill: var(--ink); }
  .c2-tracker { position: absolute; z-index: 3; top: 54px; right: 10px; left: 10px; background: var(--paper); color: var(--ink); border-radius: 14px; padding: 10px 14px; }
  .c2-tracker h3 { margin: 0 0 6px; font-size: 1em; }
  .c2-tracker ol { margin: 0; padding-left: 1.2em; }
  .c2-tracker mark { background: var(--accent); border-radius: 4px; padding: 0 3px; }
  .c2-tracker .dim { opacity: 0.45; }
  .c2-dial { display: flex; justify-content: center; gap: 12px; }
  .c2-dial .wheel { display: flex; flex-direction: column; align-items: center; background: var(--ink); border-radius: 12px; padding: 4px 8px; }
  .c2-dial button { border: 0; background: none; color: var(--accent); font-size: 1.2em; }
  .c2-dial output { font-size: 2em; font-weight: 800; min-width: 1.2em; text-align: center; }
  .c2-warn { margin: 0; color: var(--danger); }
  .c2-coll { background: var(--cstar-sky); border-radius: 14px; padding: 12px; }
  .c2-coll h3 { margin: 0 0 8px; }
  .c2-coll .grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
  .c2-coll .grid span { aspect-ratio: 1; display: grid; place-items: center; border-radius: 10px; background: var(--chip); font-size: 1.4em; }
  .c2-coll .grid span.own { background: var(--accent); color: var(--ink); }
  .c2-game { position: absolute; inset: 0; }
  .c2-skip { position: absolute; z-index: 60; top: 8px; left: 50%; transform: translateX(-50%); border: 0; border-radius: 999px; padding: 4px 10px; background: var(--accent); color: var(--ink); font: inherit; font-size: 0.8em; }
  .c2-plate > img.blur { filter: blur(6px) brightness(0.5); }
  .c2-row { display: flex; gap: 8px; }
  .c2-row .c2-next { flex: 1; }
  .c2-toast { position: absolute; z-index: 5; top: 56px; left: 50%; transform: translateX(-50%); margin: 0; background: var(--paper); color: var(--ink); border-radius: 999px; padding: 6px 14px; font-weight: 700; }
  .c2-walk { position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--paper); color: var(--ink); }
  .c2-stage { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
  .c2-coll .grid span img { width: 100%; height: 100%; object-fit: cover; border-radius: 10px; }
  .c2-photo { position: absolute; inset: 0; z-index: 8; background: var(--paper); display: flex; flex-direction: column; align-items: center; justify-content: center; container-type: size; }
  .c2-photo .c2-next { position: absolute; bottom: 18px; z-index: 2; }
</style>
