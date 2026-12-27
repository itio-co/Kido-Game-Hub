<script lang="ts">
  import LabTag from '../../components/LabTag.svelte';
  import { tick } from 'svelte';
  import { imageUrl } from '../../lib/imageUrl';
  import { LEVEL_COUNT, LEVEL_THEME } from './puzzles';
  import type { FlowSession } from './session.svelte';
  import type { FlowSpot } from './types';
  import { CASE_KEY_ID } from './progress';
  import { endingIdFor, primaryEventId } from './story';
  import { getLocale, t } from '../../lib/i18n';
  import { storyField } from './storyText';
  import { PRACTICE_GROUPS, practiceGroup } from './types';
  import { cardIsNew } from './practiceUnlock';
  import { readRecentPlays, recordPracticePlay, sortByRecentPlay, withSeenFallback } from './practiceRecent';
  import { SeasonEntryCard } from '../season-fish';
  import { case02Cleared } from '../../lib/case02Merge';
  import { appStorage } from '../../lib/deployment';
  import { flowDifficulty } from '../../lib/flowDifficulty';
  import { itemCopy, itemForBagId } from '../item';
  import { HelperBagTab, onBagChange, readBag, syncBag } from '../item-bag';
  import { onMount } from 'svelte';
  import { readEggs } from '../../lib/eggs';
  import { hasFirstClear } from '../gamification/firstClear';
  import { readStirFry } from '../stirfry';
  import { readPianoStars } from '../piano';
  import { readTypingStars } from '../typing';
  import { readTypistStars } from '../typist';
  import { portraitFile } from '../character';
  import { artworkFile } from '../cutscene';
  import { ItemBox } from '../item-box';
  import { dockRuntime } from '../dock';
  import { resetShellScroll, scrollChildToCenter } from './scrollShell';
  import LeaveEventHost from './LeaveEventHost.svelte';
  import EventBack from './EventBack.svelte';
  import ComicPanel from './ComicPanel.svelte';
  import ImageScene from './ImageScene.svelte';
  import MapLockedPlaceholder from './MapLockedPlaceholder.svelte';
  import NoteInspect from './NoteInspect.svelte';
  import Minigames from './Minigames.svelte';

  let { session }: {
    session: FlowSession;
  } = $props();

  const storyId = $derived(primaryEventId(session.flow));
  /** t1117u: read the synced Case 02 save whenever the event picker shows, so a finished Case 02 gets «ไขแล้ว · เล่นซ้ำได้». */
  const case02Done = $derived.by(() => {
    if (session.screen !== 'event-select') return false;
    try { return case02Cleared(appStorage.getItem('nesg.case02.v1')); } catch { return false; }
  });
  /** Whether the event named by id is finished: case-01 from the flow save, case-02 from its own synced run save. */
  const eventDone = (id: string | null) => (id === storyId ? session.cleared : id === 'case-02' ? case02Done : false);
  const introPages = $derived(session.flow?.pages.filter((item) => item.eventId === storyId) ?? []);
  const endingPages = $derived(session.flow?.pages.filter((item) => item.eventId === endingIdFor(storyId)) ?? []);
  const pages = $derived(session.screen === 'ending-comic' ? endingPages : introPages);
  const cut = $derived(pages[session.page] ?? null);
  function locField(entity: unknown, field: string): string {
    return storyField(entity, field, getLocale(), t);
  }
  const groups = PRACTICE_GROUPS;
  const livingMarks: Record<number, string> = { 12: '💐', 22: '⭕' };
  const firstWeekday = new Date(2026, 9, 1).getDay();
  const dayCount = 31;

  function labelFor(spot: FlowSpot): string {
    if (spot.slug !== 'flow/star-box/lock') return locField(spot, 'title');
    if (session.bag.includes(CASE_KEY_ID)) return t('box.useKey');
    return t('box.needCase');
  }

  const mapFloors = $derived(session.flow?.scenes.find((item) => item.screen === 'house-map')?.floors ?? []);

  function sceneImage(): string {
    const scene = session.scene;
    if (!scene) return '';
    if (scene.screen === 'house-map' && !session.mapUnlocked) return '';
    if (scene.floors) return scene.floors.find((item) => item.floor === session.mapFloor)?.image ?? scene.image;
    if (scene.images && session.slot in scene.images) return scene.images[session.slot];
    return scene.image;
  }

  const levelHeight = LEVEL_COUNT * 110 + 160;
  function levelX(index: number): number { return 50 + 30 * Math.sin(index * 0.9); }
  function levelY(index: number): number { return levelHeight - 110 - index * 110; }

  /** First unfinished unlocked level, or the last level when the path is cleared. */
  function playableLevelIndex(): number {
    const row = session.levels[session.lvGame] ?? [];
    for (let index = 0; index < LEVEL_COUNT; index += 1) {
      const open = index === 0 || (row[index - 1] ?? 0) > 0;
      const stars = row[index] ?? 0;
      if (open && stars === 0) return index;
    }
    return LEVEL_COUNT - 1;
  }

  let lvWrapEl: HTMLDivElement | undefined = $state();

  // Center the current/next playable node in the map scroller only. Never use
  // Element.scrollIntoView — that also scrolls `.phone` (overflow:hidden is still
  // a scroll container) and hides the shared status bar.
  $effect(() => {
    const onMap = session.screen === 'level-map';
    const index = onMap ? playableLevelIndex() : -1;
    void session.levels[session.lvGame];
    void session.lvGame;
    let cancelled = false;
    void tick().then(() => {
      if (cancelled) return;
      resetShellScroll(lvWrapEl);
      if (!onMap || !lvWrapEl) return;
      const node = lvWrapEl.querySelector<HTMLElement>(`[data-level="${index}"]`);
      if (!node) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scrollChildToCenter(lvWrapEl, node, reduce ? 'auto' : 'smooth');
      resetShellScroll(lvWrapEl);
    });
    return () => { cancelled = true; };
  });
  // item-bag 0.1.0: helper items in the event bag's ตัวช่วย tab.
  let helperCounts = $state<Record<string, number>>(readBag().counts);
  onMount(() => {
    const off = onBagChange(() => { helperCounts = readBag().counts; });
    void syncBag().then((b) => (helperCounts = b.counts));
    return off;
  });
</script>

<div class="flow">
  {#if session.scene}
    {#if session.screen === 'house-map' && !session.mapUnlocked}
      <MapLockedPlaceholder />
    {:else}
      <ImageScene
        scene={session.scene}
        image={sceneImage()}
        spots={session.spots}
        selected={session.selected}
        hintId={session.hintSpot}
        evidence={session.evidence}
        {labelFor}
        onSpot={(spot) => session.tapSpot(spot)}
        onMiss={() => session.clearSpot()}
        floor={session.mapFloor}
        onFloor={(floor) => session.setMapFloor(floor)}
      />
    {/if}
    {#if session.screen === 'star-box' && session.solved}
      <p class="box-state" data-testid="star-box-open">{t('box.opened')}</p>
    {/if}
  {:else if session.screen === 'event-select'}
    <div class="evlist">
      <p class="evh">{t('event.leftRoom')}</p>
      {#each session.flow?.events ?? [] as event (event.id)}
        {@const prevDone = eventDone(event.unlockAfter)}
        {@const open = !event.unlockAfter || (event.unlockAfter === storyId && session.cleared)}
        {@const solved = eventDone(event.eventId)}
        <button type="button" class="evcard" class:off={!open} onclick={() => session.openEvent(event.eventId)}>
          <img src={imageUrl(event.cover)} alt="" />
          {#if open}
            <span class="badge" data-event={event.eventId}>{solved ? t('event.solvedReplay') : t('event.new')}</span>
          {:else}
            <span class="lock"><span class="lock-icon" aria-hidden="true">🔒</span>{t('event.lock')}</span>
          {/if}
          <span class="evt">
            <b>{open ? locField(event, 'title') : '???'}</b>
            <small>{open ? locField(event, 'subtitle') : prevDone ? t('event.comingSoon') : locField(event, 'lockedHint')}</small>
          </span>
        </button>
      {/each}
    </div>
  {:else if (session.screen === 'cutscene' || session.screen === 'ending-comic') && cut}
    <ComicPanel
      image={cut.image}
      lines={cut.lines.map((line) => ({ ...line, who: locField(line, 'who'), text: locField(line, 'text') }))}
      caption={locField(cut, 'caption')}
      tapLabel={session.screen === 'ending-comic'
        ? (session.page < pages.length - 1 ? t('ending.tapNext') : t('ending.tapDone'))
        : (session.page < pages.length - 1 ? t('event.tapRead') : t('event.tapStartCase'))}
      count={pages.length}
      index={session.page}
      faces={cut.faces ?? []}
      onNext={() => session.nextPage()}
      onPrev={() => session.prevPage()}
    >
      {#snippet actions()}
        {#if session.screen === 'ending-comic' || session.cleared}
          <button type="button" class="skip" data-testid="comic-skip" class:loud={session.cleared && session.screen !== 'ending-comic'} disabled={session.loading} aria-busy={session.loading} onclick={() => session.skipCutscene()}>
            {session.screen === 'ending-comic' ? t('ending.skip') : t('skip.intro')}
          </button>
        {/if}
      {/snippet}
    </ComicPanel>
  {:else if session.screen === 'difficulty'}
    <div class="pick" data-testid="difficulty-pick">
      <h1>{t('event.pickDifficultyTitle')}</h1>
      <p>{t('event.pickDifficultyBody')}</p>
      {#each session.flow?.difficulties ?? [] as name (name)}
        <button type="button" onclick={() => session.pickDifficulty(name)}>{t(`challenge.diff.${flowDifficulty(name)}`)}</button>
      {/each}
    </div>
  {:else if session.screen === 'practice'}
    {@const stirBest = readStirFry()}
    {@const pianoStars = readPianoStars()}
    {@const typingStars = readTypingStars()}
    {@const typistStars = readTypistStars()}
    {@const menu = (session.flow?.practice ?? []).filter((game) => session.cardVisible(game))}
    {@const unlockedCount = menu.filter((game) => session.cardUnlocked(game)).length}
    {@const totalCount = menu.length}
    {@const labChip = session.labAccess}
    {@const category = session.category === 'lab' && !labChip ? 'all' : session.category}
    {@const recent = withSeenFallback(readRecentPlays(appStorage), session.seen)}
    <div class="pgrid">
      <p class="punlock">{t('event.unlockedCount', { unlocked: unlockedCount, total: totalCount })}</p>
      <button type="button" class="boardbtn" onclick={() => (window.location.hash = '#/leaderboard')}>{t('practice.board')}</button>
      <!-- Season & fish collection (season 0.1.0): game-wide entry to the Season Fish Album. -->
      <SeasonEntryCard />
      <div class="chips" data-testid="practice-chips">
        {#each groups as group (group)}
          <button type="button" class:on={category === group} data-chip={group} onclick={() => session.setCategory(group)}>{t(`event.group.${group}`)}</button>
        {/each}
        {#if labChip}<button type="button" class:on={category === 'lab'} data-chip="lab" data-testid="practice-chip-lab" onclick={() => session.setCategory('lab')}>{t('event.group.lab')}</button>{/if}
      </div>
      <div class="cards">
        {#each sortByRecentPlay(menu.filter((game) => category === 'all' || (category === 'lab' ? session.cardIsLab(game) : practiceGroup(game.group) === category)), recent) as game (game.id)}
          {@const unlocked = session.cardUnlocked(game)}
          {@const cleared = hasFirstClear(session.achievements, game.game)}
          {@const isNew = cardIsNew(game, { played: session.played, achievements: session.achievements, seen: session.seen, levels: session.levels }, unlocked)}
          {@const labCard = session.cardIsLab(game)}
          {@const row = game.game === 'cross' || game.game === 'jig' || game.game === 'slide' ? session.levels[game.game] : []}
          {@const total = row.reduce((sum, value) => sum + (value || 0), 0)}
          <div class="gcardwrap" data-game={game.game}>
            <button type="button" class="gcard" class:off={!unlocked} onclick={() => session.openPractice(game.slug)}>
              {#if isNew}<i class="new" data-testid="gcard-new">{t('event.new')}</i>{/if}
              {#if cleared}<i class="medal" data-testid="gcard-cleared" title={t('event.firstClear')} aria-label={t('event.firstClear')}>🏅</i>{/if}
              <span class="gic">{unlocked ? game.icon : '🔒'}</span>
              <b>{locField(game, 'title')}{game.future ? t('event.preview') : ''}</b>
              <small>{t(`event.group.${practiceGroup(game.group)}`)}{#if labCard} <LabTag testid="gcard-lab" />{/if}</small>
              {#if !unlocked}
                {#if game.caseNo === 'soon' || game.future}
                  <small>{t('practice.comingSoon')}</small>
                {:else if game.caseNo === 'hub' || game.caseNo === 'lab' || game.game === 'stirfry' || game.game === 'piano' || game.game === 'typing' || game.game === 'typist' || game.game === 'stirfry-grandma'}
                  <small>{t('event.unlockFromChallenge')}</small>
                {:else}
                  <small>{t('event.unlockFromCase', { n: game.caseNo })}</small>
                {/if}
              {:else if labCard}
                <small>{t('event.labGame')}</small>
              {:else if game.game === 'stirfry'}
                <small>⭐ {stirBest.bestStars}/3 · {Math.round(stirBest.bestScore)}</small>
              {:else if game.game === 'piano'}
                <small>⭐ {pianoStars.stars}/{pianoStars.max}</small>
              {:else if game.game === 'typing'}
                <small>⭐ {typingStars.stars}/{typingStars.max}</small>
              {:else if game.game === 'typist'}
                <small>⭐ {typistStars.stars}</small>
              {:else}
                <small>⭐ {total}/{3 * LEVEL_COUNT}</small>
              {/if}
            </button>
            {#if unlocked && (game.game === 'cross' || game.game === 'jig' || game.game === 'slide')}
              <div class="modes">
                <button type="button" class="mode" onclick={() => session.openPractice(game.slug)}>{t('practice.modePractice')}</button>
                <button type="button" class="mode ch" onclick={() => { recordPracticePlay(appStorage, game.slug); window.location.hash = `#/challenge/${game.game}`; }}>⚔️ {t('practice.modeChallenge')}</button>
              </div>
            {:else if unlocked && !labCard}
              <button type="button" class="share" onclick={() => session.copyPracticeLink(game.slug)}>{t('practice.share')}</button>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {:else if session.screen === 'level-map'}
    {@const theme = LEVEL_THEME[session.lvGame]}
    <div class="lvwrap" style="background:{theme.bg}" bind:this={lvWrapEl}>
      <div class="lvboard" style="height:{levelHeight}px">
        {#each Array.from({ length: LEVEL_COUNT }, (_, index) => index) as index (index)}
          {@const stars = session.levels[session.lvGame][index] ?? 0}
          {@const open = index === 0 || (session.levels[session.lvGame][index - 1] ?? 0) > 0}
          <button
            type="button"
            class="lvn"
            class:done={stars > 0}
            class:open={stars === 0 && open}
            class:lock={!open}
            data-level={index}
            style="left:{levelX(index)}%;top:{levelY(index)}px"
            onclick={() => session.openLevel(index)}
          >
            <b>{open ? index + 1 : t('event.lock')}</b>
            {#if stars}<span>{'⭐'.repeat(stars)}{'☆'.repeat(3 - stars)}</span>{/if}
          </button>
        {/each}
        <p class="lvtitle" style="top:{levelHeight - 60}px">{theme.icon} {t('event.levelStart')}</p>
      </div>
    </div>
  {:else if session.screen === 'notebook'}
    <div class="note-list">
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
  {:else if session.screen === 'case-board'}
    <div class="deduce" data-testid="case-board">
      <div class="deduce-scroll">
      {#each session.flow?.questions ?? [] as question, index (question.id)}
        <section class:ok={session.marks[index] === 1} class:bad={session.marks[index] === -1}>
          <h2 id="case-q-{question.id}">{locField(question, 'prompt')} {session.marks[index] === 1 ? t('event.correct') : ''}</h2>
          {#if question.mode === 'portrait'}
            <div class="row portraits" role="radiogroup" aria-labelledby="case-q-{question.id}">
              {#each question.answers as answer (answer.id)}
                {@const selected = session.picks[index] === answer.value}
                <button type="button" class="por" class:sel={selected} role="radio" aria-checked={selected} data-testid="case-suspect" onclick={() => session.pickAnswer(index, answer.value ?? '')}>
                  <span class="por-face" style="background-image:url('{answer.image ? imageUrl(answer.image) : ''}')">
                    {#if selected}<span class="por-check" aria-hidden="true">✓</span>{/if}
                  </span>
                  <span class="por-name">{locField(answer, 'title')}</span>
                </button>
              {/each}
            </div>
          {:else if question.mode === 'chips'}
            <div class="row" role="radiogroup" aria-labelledby="case-q-{question.id}">
              {#each question.answers as answer (answer.id)}
                {@const selected = session.picks[index] === answer.value}
                <button type="button" class="ch" class:sel={selected} role="radio" aria-checked={selected} data-testid="case-reason" onclick={() => session.pickAnswer(index, answer.value ?? '')}>{locField(answer, 'title')}</button>
              {/each}
            </div>
          {:else}
            <div class="minis">
              <div class="mini" style="background-image:url('{imageUrl(artworkFile('prologue.house-map'))}')">
                <span class="fl">{mapFloors[0] ? locField(mapFloors[0], 'title') : '1'}</span>
                <button type="button" class:sel={session.picks[index] === 'living'} style="left:10.5%;top:34%;width:53.5%;height:28.7%" aria-label={t('event.room.living')} onclick={() => session.pickAnswer(index, 'living')}></button>
                <button type="button" class:sel={session.picks[index] === 'kitchen'} style="left:64%;top:49.3%;width:25.5%;height:22.9%" aria-label={t('event.room.kitchen')} onclick={() => session.pickAnswer(index, 'kitchen')}></button>
              </div>
              <div class="mini" style="background-image:url('{imageUrl(artworkFile('house.map-2f'))}')">
                <span class="fl">{mapFloors[1] ? locField(mapFloors[1], 'title') : '2'}</span>
                <button type="button" class:sel={session.picks[index] === 'study'} style="left:64%;top:49.3%;width:25.5%;height:22.9%" aria-label={t('event.room.study')} onclick={() => session.pickAnswer(index, 'study')}></button>
              </div>
            </div>
            <p>{locField(question.answers.find((answer) => answer.value === session.picks[index]), 'title') || t('event.tapRoom')}</p>
          {/if}
          <div class="row proof" role="radiogroup" aria-labelledby="case-proof-{question.id}">
            <span id="case-proof-{question.id}">{t('event.evidenceLabel')}</span>
            {#each session.evidence as code (code)}
              <button type="button" class="evc" class:sel={session.proof[index] === code} role="radio" aria-checked={session.proof[index] === code} data-testid="case-evidence" onclick={() => session.pickProof(index, code)}>{code}</button>
            {/each}
          </div>
        </section>
      {/each}
      </div>
      <div class="deduce-footer" data-testid="case-board-footer">
        <p class="deduce-hint" data-testid="case-board-hint">{t('case.confirmHint')}</p>
        <button type="button" class="mgbtn" data-testid="case-board-confirm" onclick={() => session.gradeCase()}>{t('event.confirmSummary')}</button>
      </div>
    </div>
  {:else if session.screen === 'crossword' || session.screen === 'jigsaw' || session.screen === 'slide'}
    <Minigames {session} />
  {/if}

  {#if session.note}
    <NoteInspect note={session.note} onClose={() => session.closeNote()} />
  {/if}

  {#if session.talk}
    <div class="dlg" class:notice={session.talk.notice} data-testid={session.talk.notice ? 'bottom-notice' : 'dialog'}>
      {#if session.talk.notice}
        <p>{session.talk.text}</p>
      {:else}
        <p><b>{session.talk.who}:</b> “{session.talk.text}”</p>
      {/if}
      <div class="btns">
        {#each session.talk.choices as choice, index (index)}
          <button type="button" data-testid={session.talk.notice ? 'bottom-notice-close' : undefined} onclick={() => choice.run()}>{choice.title}</button>
        {/each}
      </div>
    </div>
  {/if}

  {#if session.overlay === 'bag' && !dockRuntime.wide}
    <ItemBox
      title={t('bag.title')}
      ownedIds={session.bag}
      freshId={session.bagFreshId}
      emptyText={t('bag.empty')}
      closeLabel={t('bag.close')}
      testid="bag-panel"
      onClose={() => session.closeOverlay()}
    >
        {#snippet helperTab()}<HelperBagTab counts={helperCounts} />{/snippet}
      </ItemBox>
  {:else if session.overlay === 'storage'}
    <ItemBox
      title={t('storage.title')}
      ownedIds={session.storage}
      emptyText={t('storage.empty')}
      closeLabel={t('storage.close')}
      testid="storage-panel"
      onClose={() => session.closeOverlay()}
    />
  {:else if session.overlay === 'trip-summary'}
    <div class="trip" data-testid="trip-summary" role="dialog" aria-label={t('trip.title')}>
      <div class="trip-card">
        <h2>{t('trip.title')}</h2>
        <p>{t('trip.body')}</p>
        <ul>
          {#each session.tripLoot as id (id)}
            {@const item = itemForBagId(id)}
            <li data-testid="trip-item-{id}">{item ? itemCopy(item, getLocale()).title : id}</li>
          {/each}
        </ul>
        <button type="button" data-testid="trip-continue" onclick={() => session.confirmTrip()}>{t('trip.continue')}</button>
      </div>
    </div>
  {:else if session.overlay}
    <div class="time-sheet" data-testid={session.overlay === 'clock' ? 'clock-panel' : session.overlay === 'calendar' ? 'calendar-panel' : 'day-panel'}>
      <button type="button" class="calx" aria-label={t('sheet.close')} onclick={() => session.closeOverlay()}>✕</button>
      <div class="calc">
        {#if session.overlay === 'calendar'}
          <div class="calh"><span>{t('event.grandmaCal.title')}</span><small>{t('event.grandmaCal.month')}</small></div>
          <div class="calg">
            {#each [0, 1, 2, 3, 4, 5, 6] as dow (dow)}<div class="dw">{t(`calendar.dow.${dow}`)}</div>{/each}
            {#each Array.from({ length: firstWeekday }) as _, index (index)}<div></div>{/each}
            {#each Array.from({ length: dayCount }, (_, index) => index + 1) as day (day)}
              <div class="d" class:m={livingMarks[day]} class:t={day === 22}>{day}{#if livingMarks[day]}<i>{livingMarks[day]}</i>{/if}</div>
            {/each}
          </div>
          <ul>
            <li><b>{t('event.grandmaCal.annivDate')}</b> {t('event.grandmaCal.anniv')}</li>
            <li class="clue"><button type="button" onclick={() => session.showToast(t('event.grandmaCal.clueToast'))}>⭕ <b>{t('event.grandmaCal.clueDate')}</b> {t('event.grandmaCal.clue')}</button></li>
          </ul>
          <button type="button" class="link locked" data-testid="calendar-travel" onclick={() => session.openDayTravel()}>{t('time.calendarTravel')}</button>
        {:else}
          <div class="calh"><span>{session.overlay === 'clock' ? t('event.clockTitle') : t('event.calRewindTitle')}</span><small>{t('event.timePower')}</small></div>
          <ul>
            {#each (session.flow?.slots ?? []).filter((item) => session.overlay === 'day' || item.part === 'hour') as item (item.id)}
              {@const open = session.slotUnlocked(item.unlockBy)}
              <li>
                {#if open}
                  <button type="button" data-testid={'clock-slot-' + item.slot} onclick={() => session.chooseSlot(item.slot)}>
                    {item.slot === session.slot ? '▶ ' : ''}{locField(item, 'title')}
                  </button>
                {:else if session.overlay === 'day'}
                  <button type="button" class="locked" data-testid={'clock-slot-' + item.slot} onclick={() => session.chooseSlot(item.slot)}>{locField(item, 'title')}</button>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </div>
  {/if}

  {#if session.eggReveal}
    <div class="egg-modal" role="dialog" aria-label={t('egg.revealTitle')}>
      <div class="egg-card">
        <img src={imageUrl(portraitFile('grandpa-young'))} alt="" />
        <h2>{t('egg.revealTitle')}</h2>
        <p>{t('egg.revealBody')}</p>
        <button type="button" onclick={() => session.closeEgg()}>{t('egg.close')}</button>
      </div>
    </div>
  {/if}

  <EventBack {session} />
  <LeaveEventHost {session} />
</div>

<style>
  .flow { position: absolute; inset: 0; color: var(--text); font-size: var(--fs); overscroll-behavior-y: none; }
  .box-state {
    position: absolute;
    z-index: 6;
    left: 50%;
    top: var(--app-status-h, calc(64px + env(safe-area-inset-top)));
    transform: translateX(-50%);
    margin: 0;
    max-width: min(88%, 320px);
    padding: 8px 12px;
    border-radius: 12px;
    background: var(--surface);
    border: 1px solid var(--border);
    text-align: center;
    font-weight: 800;
    pointer-events: none;
  }
  .evlist, .pgrid, .note-list, .pick, .lvwrap { position: absolute; inset: 0; overflow: auto; overscroll-behavior-y: contain; padding: var(--app-status-h, 78px) 12px 96px; }
  .evlist { background: linear-gradient(170deg, var(--surface), var(--surface)); display: flex; flex-direction: column; gap: 12px; }
  .evh, .pick p, .note-list p { text-align: center; margin: 0; }
  .evcard { position: relative; border: 0; border-radius: 16px; overflow: hidden; min-height: 150px; background: var(--surface-2); text-align: left; padding: 0; color: var(--on-image); }
  .evcard img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .evcard.off img { filter: grayscale(1) brightness(0.18); }
  .evt { position: absolute; left: 0; right: 0; bottom: 0; padding: 40px 12px 12px; background: linear-gradient(to top, var(--on-image-scrim) 0%, color-mix(in srgb, var(--on-image-scrim) 70%, transparent) 55%, transparent 100%); color: var(--on-image); text-shadow: 0 1px 2px color-mix(in srgb, var(--shade) 80%, transparent); }
  .evt b { display: block; font-size: calc(var(--fs) + 2px); }
  .evt small { font-size: var(--fs-sm); color: var(--on-image-muted); }
  .badge, .lock { position: absolute; z-index: 1; top: 8px; left: 8px; background: var(--accent); color: var(--accent-ink); border-radius: 8px; padding: 2px 8px; font-weight: 800; font-size: var(--fs-sm); }
  .lock { top: 36%; left: 50%; transform: translate(-50%, -50%); background: transparent; color: var(--on-image-muted); font-size: var(--fs); display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 0; text-shadow: 0 1px 2px color-mix(in srgb, var(--shade) 80%, transparent); }
  .lock-icon { font-size: calc(var(--fs) + 10px); line-height: 1; }
  .skip { background: var(--scrim); color: var(--text); border: 0; border-radius: 16px; padding: 8px 14px; font-size: var(--fs-sm); font-weight: 700; white-space: nowrap; }
  .pick { background: linear-gradient(160deg, var(--surface), var(--surface-2)); color: var(--text); }
  .pick h1 { margin: 12px 0 8px; text-align: center; font-size: calc(var(--fs) + 6px); }
  .pick button, .mgbtn, .chips button, .link { min-height: 48px; border-radius: 12px; border: 1px solid var(--border); background: var(--chip); color: var(--text); font-weight: 800; font-size: var(--fs); padding: 10px 14px; }
  .pick button { display: block; width: min(100%, 280px); margin: 10px auto; }
  .pgrid { background: var(--surface); }
  .punlock { margin: 0 0 10px; text-align: center; font-size: var(--fs-sm); font-weight: 700; color: var(--text-muted); }
  .chips { display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; }
  .chips button.on { background: var(--accent); color: var(--accent-ink); }
  .cards { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .boardbtn { display: block; margin: 0 auto 10px; min-height: 40px; padding: 0 18px; border-radius: 20px; border: 2px solid var(--accent); background: var(--chip); color: var(--accent); font-weight: 800; }
  .modes { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .mode { min-height: 38px; font-size: var(--fs-sm); border-radius: 10px; border: 1px solid var(--border); background: var(--chip); color: var(--text); font-weight: 800; padding: 0 2px; }
  .mode.ch { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .gcardwrap { display: flex; flex-direction: column; gap: 4px; }
  .gcardwrap .share { min-height: 36px; font-size: var(--fs-sm); border-radius: 10px; border: 1px dashed var(--border); background: var(--chip); color: var(--text); font-weight: 700; }
  .gcard { position: relative; background: var(--surface-2); color: var(--text); border: 0; border-radius: 14px; padding: 12px 8px; display: flex; flex-direction: column; align-items: center; gap: 3px; text-align: center; width: 100%; }
  .gcard.off { background: var(--surface-2); color: var(--text-muted); }
  .gic { font-size: calc(var(--fs) + 16px); }
  .medal { position: absolute; top: 6px; left: 6px; font-style: normal; font-size: var(--fs-sm); line-height: 1; }
  .new { position: absolute; top: 6px; right: 6px; background: var(--danger); color: var(--text); font-style: normal; font-size: var(--fs-sm); border-radius: 8px; padding: 1px 6px; }
  .lvwrap { color: var(--text); }
  .lvboard { position: relative; }
  .lvn { position: absolute; transform: translate(-50%, -50%); box-sizing: border-box; width: 64px; height: 64px; padding: 0; border-radius: 50%; border: 3px solid var(--border); background: var(--chip); color: var(--text); font-size: var(--fs); display: flex; align-items: center; justify-content: center; }
  .lvn b { font-size: calc(var(--fs) + 2px); line-height: 1.25; margin: 0; font-weight: 800; text-align: center; }
  .lvn span { position: absolute; top: 66px; left: 50%; transform: translateX(-50%); white-space: nowrap; font-size: var(--fs-sm); }
  .lvn.done { background: var(--accent); }
  .lvn.open { background: var(--accent); }
  .lvtitle { position: absolute; left: 50%; transform: translateX(-50%); background: var(--surface-2); border-radius: 12px; padding: 4px 10px; font-weight: 800; margin: 0; }
  .note-list, .deduce { background: var(--surface); }
  .note-list h1, .deduce h2 { font-size: calc(var(--fs) + 2px); margin: 0 0 8px; }
  .note-list ul { list-style: none; padding: 0; margin: 0 0 12px; }
  .note-list li { margin: 8px 0; padding: 8px 10px; border-radius: 10px; background: color-mix(in srgb, var(--text) 6%, transparent); opacity: 0.55; }
  .note-list li.have { opacity: 1; }
  .note-list li span, .deduce p { display: block; font-size: var(--fs-sm); margin-top: 4px; }
  .deduce {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 0;
    overflow: hidden;
    /* Start the scroll area below the HUD + version badge; padding here does not scroll away. */
    padding: var(--app-status-h, 96px) 12px 0;
    box-sizing: border-box;
  }
  .deduce-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior-y: contain; display: flex; flex-direction: column; gap: 8px; padding: 0 0 12px; }
  .deduce-footer {
    flex: 0 0 auto;
    padding: 8px 4px calc(var(--hud-btn-bottom, 14px) + var(--hud-btn-size, 64px) + 12px);
    background: linear-gradient(180deg, transparent, var(--surface) 18%);
  }
  .deduce-hint { margin: 0 0 8px; text-align: center; color: var(--text); font-size: var(--fs-sm); }
  .deduce-footer .mgbtn { display: block; width: 100%; }
  .deduce section { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 8px 10px; }
  .deduce section.ok { border-color: var(--success); }
  .deduce section.bad { border-color: var(--danger); }
  .row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .row.portraits { align-items: flex-start; justify-content: space-around; gap: 8px; margin: 2px 0 8px; }
  .ch, .evc { border: 2px solid var(--border); background: var(--surface-2); color: var(--text); border-radius: 10px; padding: 6px 8px; font-size: var(--fs-sm); }
  .ch.sel, .evc.sel {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 22%, var(--surface-2));
    color: var(--text);
    font-weight: 800;
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 40%, transparent);
  }
  .por {
    flex: 1 1 0;
    min-width: 0;
    max-width: 104px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 2px 2px 0;
    border: 0;
    background: transparent;
    color: var(--text);
    position: relative;
  }
  .por-face {
    position: relative;
    width: 72px;
    height: 72px;
    border-radius: 50%;
    background-color: var(--surface-2);
    background-size: cover;
    background-position: 50% 18%;
    border: 3px solid var(--border);
    box-sizing: border-box;
  }
  .por.sel .por-face {
    border-width: 4px;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 40%, transparent);
  }
  .por-check {
    position: absolute;
    right: -2px;
    bottom: -2px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 13px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    border: 2px solid var(--surface);
    box-sizing: border-box;
    pointer-events: none;
  }
  .por-name {
    display: block;
    width: 100%;
    text-align: center;
    font-size: var(--fs-sm);
    font-weight: 600;
    line-height: 1.25;
    color: var(--text);
    overflow-wrap: anywhere;
  }
  .por.sel .por-name { font-weight: 800; color: var(--accent); }
  .mini { position: relative; width: 120px; aspect-ratio: 3 / 4; background-color: var(--surface-2); background-repeat: no-repeat; background-position: center; background-size: contain; border-radius: 6px; }
  .minis { display: flex; gap: 8px; }
  .mini .fl { position: absolute; left: 4px; top: 3px; z-index: 1; font-size: 11px; line-height: 1.4; padding: 0 5px; border-radius: 4px; background: color-mix(in srgb, var(--surface) 85%, transparent); color: var(--text); pointer-events: none; }
  .mini button { position: absolute; border: 0; background: transparent; }
  .mini button.sel { background: color-mix(in srgb, var(--accent) 35%, transparent); outline: 2px solid var(--border); }
  .proof { margin-top: 6px; }
  .dlg { position: absolute; z-index: 7; left: 4%; right: 4%; bottom: 96px; background: var(--surface); border: 2px solid var(--border); border-radius: 12px; padding: 12px 14px; font-size: var(--fs); line-height: 1.5; }
  .dlg b { color: var(--accent); }
  .btns { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .btns button { background: var(--chip); border: 1px solid var(--border); color: var(--text); border-radius: 8px; padding: 8px 12px; font-size: var(--fs-sm); font-weight: 700; }
  .time-sheet { position: absolute; inset: 0; z-index: 6; background: var(--scrim); padding: var(--app-status-h, 72px) 14px 96px; overflow: auto; overscroll-behavior-y: contain; }
  .calc { background: repeating-linear-gradient(0deg, var(--surface) 0 6px, var(--surface-2) 6px 7px); color: var(--text); border: 8px solid var(--border); border-radius: 14px; padding: 12px; }
  .calh { display: flex; justify-content: space-between; align-items: center; background: linear-gradient(90deg, var(--border), var(--border)); color: var(--text); border-radius: 10px; padding: 8px 10px; font-weight: 800; }
  .calh small { font-weight: 500; font-size: var(--fs-sm); }
  .calg { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; margin: 8px 0; text-align: center; font-size: var(--fs-sm); }
  .dw { font-weight: 800; }
  .d { aspect-ratio: 1; border-radius: 6px; background: color-mix(in srgb, var(--surface-2) 55%, transparent); display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.1; }
  .d.m { font-weight: 800; }
  .d.t { box-shadow: inset 0 0 0 2px currentColor; }
  .d i { font-style: normal; }
  .calc ul { list-style: none; padding: 0; margin: 8px 0; }
  .calc li { margin: 4px 0; }
  .calc li button, .link { width: 100%; text-align: left; background: color-mix(in srgb, var(--surface-2) 55%, transparent); color: inherit; border: 0; border-radius: 8px; padding: 8px; font-size: var(--fs-sm); }
  .calc li button.locked { background: var(--surface-2); color: var(--text-muted); }
  .clue button { background: color-mix(in srgb, var(--accent) 35%, var(--surface-2)); }
  .calx { position: absolute; right: 22px; top: 78px; width: 36px; height: 36px; border-radius: 50%; border: 0; background: var(--surface-2); color: var(--text); font-size: 18px; }
  .link { margin-top: 8px; background: var(--surface-2); color: var(--text); border: 1px solid var(--border); }
  .link.locked { background: var(--surface-2); color: var(--text-muted); }
  .skip.loud { background: var(--accent); color: var(--accent-ink); font-weight: 800; }
  .egg-modal { position: absolute; inset: 0; z-index: 20; background: var(--scrim); display: grid; place-items: center; padding: 24px; }
  .egg-card { width: min(100%, 320px); background: var(--surface); border: 2px solid var(--border); border-radius: 16px; padding: 16px; text-align: center; }
  .egg-card img { width: 160px; height: 160px; object-fit: contain; margin: 0 auto 10px; display: block; }
  .egg-card h2 { margin: 0 0 8px; font-size: calc(var(--fs) + 4px); }
  .egg-card p { margin: 0 0 12px; font-size: var(--fs-sm); line-height: 1.4; }
  .egg-card button { min-height: 44px; border-radius: 12px; border: 0; background: var(--accent); color: var(--accent-ink); font-weight: 800; padding: 8px 16px; }
  .trip {
    position: absolute;
    inset: 0;
    z-index: 9;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 16px calc(var(--hud-btn-bottom, 14px) + var(--hud-btn-size, 64px) + 16px);
    background: color-mix(in srgb, var(--surface) 72%, transparent);
  }
  .trip-card {
    width: min(92%, 360px);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 18px 16px 16px;
    color: var(--text);
  }
  .trip-card h2 { margin: 0 0 8px; font-size: calc(var(--fs) + 4px); }
  .trip-card p { margin: 0 0 12px; font-size: var(--fs-sm); }
  .trip-card ul { margin: 0 0 16px; padding: 0 0 0 18px; }
  .trip-card li { margin: 0 0 6px; }
  .trip-card button {
    width: 100%;
    min-height: 48px;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: var(--chip);
    color: var(--text);
    font-weight: 800;
  }
</style>
