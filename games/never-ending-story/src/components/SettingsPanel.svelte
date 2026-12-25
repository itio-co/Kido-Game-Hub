<script lang="ts">
  import { version } from '../../package.json';
  import { t, getLocale, setLocale, type Locale } from '../lib/i18n';
  import { NICK_MAX, cleanNickname, nicknameError, randomNickname } from '../lib/nickname';
  import { readPlayerId, setNickname } from '../lib/playerId';
  import { shortPlayerId } from '../lib/freshLogin';
  import LineAccount from './LineAccount.svelte';
  import type { LineStatus } from '../lib/lineAuth';
  import LogoutControl from './LogoutControl.svelte';
  import { InviteCard } from '../modules/invite';
  import { CorporateConnectPanel } from '../modules/corporate-connect';
  import ReleaseNotesPanel from './ReleaseNotesPanel.svelte';
  import { readHideName, syncHideName } from '../modules/share';
  import type { TextSize } from '../lib/types';
  import type { ThemeId } from '../lib/themeIds';
  import type { DockPrefs, DockPresetId } from '../modules/dock/types';
  import { ThemePicker } from '../modules/theme';
  import { SoundSettingsControls } from '../modules/sound';
  import { DockSettings } from '../modules/dock';
  import { SettingsPage, type SettingsCategory } from '../modules/ui-controls';
  import type { MetroControl } from '../modules/minigame-core';

  let {
    textSize,
    soundEnabled,
    locale = getLocale(),
    onTextSize,
    onSound,
    onLocale,
    onClose,
    onJoinRoom,
    onReplayPrologue,
    showGod = false,
    godOn = false,
    onGodToggle,
    uiTheme,
    eventLocked = false,
    eventTheme = null,
    dockPrefs,
    onTheme,
    onDockPreset,
    metronome = null,
    detail = null,
    menu = false,
    showCorporate = false,
  }: {
    textSize: TextSize;
    soundEnabled: boolean;
    locale?: Locale;
    onTextSize: (size: TextSize) => void;
    onSound: (enabled: boolean) => void;
    onLocale?: (locale: Locale) => void;
    onClose: () => void;
    onJoinRoom?: () => void;
    onReplayPrologue?: () => void;
    /** Shown only when this device already has a God admin session. */
    showGod?: boolean;
    godOn?: boolean;
    onGodToggle?: () => void;
    uiTheme: ThemeId;
    eventLocked?: boolean;
    eventTheme?: ThemeId | null;
    dockPrefs: DockPrefs;
    onTheme: (id: ThemeId) => void;
    onDockPreset: (preset: DockPresetId) => void;
    metronome?: MetroControl | null;
    detail?: string | null;
    /** feature:settings-menu: categories (list, then a detail page) instead of one long sheet. */
    menu?: boolean;
    /** feature:corporate-connect: show Corporate Connect panel inside Account. */
    showCorporate?: boolean;
  } = $props();

  const sizes = $derived<{ id: TextSize; label: string }[]>([
    { id: 'sm', label: t('settings.size.sm') },
    { id: 'md', label: t('settings.size.md') },
    { id: 'lg', label: t('settings.size.lg') },
  ]);
  const currentLocale = $derived(locale ?? getLocale());

  function pickLocale(next: Locale): void {
    setLocale(next);
    onLocale?.(next);
  }

  const profile = readPlayerId();
  let name = $state(profile.nickname ?? '');
  const playerId = profile.playerId;
  let idOpen = $state(false);
  let idCopied = $state(false);
  let lineState = $state<LineStatus | null | undefined>(undefined);
  let editing = $state(false);
  let draft = $state('');
  let touched = $state(false);
  let savedFlash = $state(false);
  let hideName = $state(readHideName());
  let notesOpen = $state(false);
  const err = $derived(nicknameError(draft));

  // feature:settings-menu: the same controls, grouped into categories with a one-line summary each.
  let category = $state<string | null>(null);
  const categories = $derived<SettingsCategory[]>([
    { id: 'look', icon: 'palette', title: t('settings.cat.look'), summary: [t(`theme.name.${uiTheme}`), t(`dock.preset.${dockPrefs.preset}`), sizes.find((s) => s.id === textSize)?.label].filter(Boolean).join(' · ') },
    { id: 'sound', icon: 'volume', title: t('settings.cat.sound'), summary: soundEnabled ? t('settings.sound.on') : t('settings.sound.off') },
    { id: 'language', icon: 'globe', title: t('settings.cat.language'), summary: t(`settings.lang.${currentLocale}`) },
    { id: 'account', icon: 'user', title: t('settings.cat.account'), summary: [name || t('settings.name.empty'), lineState === undefined ? '' : lineState?.linked ? t('settings.line.linked') : lineState === null ? t('settings.connect.offline') : t('settings.connect.notLinked')].filter(Boolean).join(' · ') },
    { id: 'about', icon: 'info', title: t('settings.cat.about'), summary: 'v' + version },
  ]);

  function startEdit(): void {
    draft = name || randomNickname(getLocale());
    touched = false;
    savedFlash = false;
    editing = true;
  }

  function cancelEdit(): void {
    editing = false;
    draft = name;
    touched = false;
  }

  function saveName(): void {
    touched = true;
    if (err) return;
    const clean = cleanNickname(draft);
    setNickname(clean);
    name = clean;
    editing = false;
    savedFlash = true;
  }

  function toggleHideName(): void {
    hideName = !hideName;
    void syncHideName(hideName);
  }

  async function copyPlayerId(): Promise<void> {
    try {
      await navigator.clipboard.writeText(playerId);
      idCopied = true;
      setTimeout(() => (idCopied = false), 2000);
    } catch { /* clipboard blocked */ }
  }
</script>

{#snippet godPill()}
  <button
    type="button"
    class="god"
    class:on={godOn}
    data-testid="god-mode-toggle"
    aria-pressed={godOn}
    onclick={onGodToggle}
  >{t('god.float.toggle')}</button>
{/snippet}

{#snippet themeBlock()}
  <ThemePicker value={uiTheme} {eventLocked} {eventTheme} onPick={onTheme} />
{/snippet}

{#snippet dockBlock()}
  <DockSettings prefs={dockPrefs} onPreset={onDockPreset} />
{/snippet}

{#snippet langBlock()}
  <section class="lang" data-testid="settings-language">
    <div class="lang-row">
      <p>{t('settings.language')}</p>
      <div class="row">
        <button type="button" class="choice" class:on={currentLocale === 'th'} aria-pressed={currentLocale === 'th'} data-testid="settings-lang-th" onclick={() => pickLocale('th')}>{t('settings.lang.th')}</button>
        <button type="button" class="choice" class:on={currentLocale === 'en'} aria-pressed={currentLocale === 'en'} data-testid="settings-lang-en" onclick={() => pickLocale('en')}>{t('settings.lang.en')}</button>
      </div>
    </div>
  </section>
{/snippet}

{#snippet nameBlock()}
  <section class="name" data-testid="settings-name">
    <p>{t('settings.name')}</p>
    {#if !editing}
      <div class="name-row">
        <strong class="who" data-testid="settings-name-value">{name || t('settings.name.empty')}</strong>
        <button type="button" class="toggle" data-testid="settings-name-edit" onclick={startEdit}>{t('settings.name.edit')}</button>
      </div>
      {#if savedFlash}<small class="ok" data-testid="settings-name-saved">{t('settings.name.saved')}</small>{/if}
    {:else}
      <input
        bind:value={draft}
        maxlength={NICK_MAX + 4}
        autocomplete="nickname"
        data-testid="settings-name-input"
        aria-label={t('settings.name')}
        aria-invalid={touched && !!err}
        oninput={() => (touched = true)}
      />
      <small class:bad={touched && !!err} data-testid="settings-name-error">{touched && err ? t(err, { max: NICK_MAX }) : t('prologue.name.hint', { max: NICK_MAX })}</small>
      <div class="name-row">
        <button type="button" class="toggle" data-testid="settings-name-random" onclick={() => { draft = randomNickname(getLocale(), { avoid: draft }); touched = true; }}>{t('settings.name.random')}</button>
        <button type="button" class="toggle" data-testid="settings-name-cancel" onclick={cancelEdit}>{t('settings.name.cancel')}</button>
        <button type="button" class="toggle save" data-testid="settings-name-save" disabled={!!err} onclick={saveName}>{t('settings.name.save')}</button>
      </div>
    {/if}
  </section>
{/snippet}

{#snippet idBlock()}
  <section class="spid" data-testid="settings-player-id">
    <p>{t('settings.playerId')}</p>
    <div class="spid-row">
      <button
        type="button"
        class="spid-id"
        data-testid="settings-player-id-value"
        title={playerId}
        aria-label={t('settings.playerId')}
        onclick={() => (idOpen = !idOpen)}
      ><code class="spid-code">{shortPlayerId(playerId, idOpen)}</code></button>
      <button type="button" class="toggle" data-testid="settings-player-id-copy" onclick={() => void copyPlayerId()}>{idCopied ? t('settings.playerId.copied') : t('settings.playerId.copy')}</button>
    </div>
  </section>
{/snippet}

{#snippet connectBlock()}
  <LineAccount onStatus={(s) => (lineState = s)} />

  <LogoutControl />

  <InviteCard />

  {#if showCorporate}
    <CorporateConnectPanel />
  {/if}
{/snippet}

{#snippet shareBlock()}
  <section class="share-priv" data-testid="settings-share-name">
    <p>{t('settings.shareName')}</p>
    <div class="row">
      <button
        type="button"
        class="toggle"
        class:on={!hideName}
        aria-pressed={!hideName}
        data-testid="settings-share-name-toggle"
        onclick={toggleHideName}
      >
        {hideName ? t('settings.shareName.off') : t('settings.shareName.on')}
      </button>
    </div>
    <p class="note">{t('settings.shareName.note')}</p>
    <button type="button" class="join-room" data-testid="settings-join-room" onclick={() => onJoinRoom?.()}>{t('share.room.settings')}</button>
  </section>
{/snippet}

{#snippet sizeBlock()}
  <p>{t('settings.size')}</p>
  <div class="row">
    {#each sizes as size (size.id)}
      <button
        type="button"
        class="choice"
        class:on={textSize === size.id}
        aria-pressed={textSize === size.id}
        onclick={() => onTextSize(size.id)}
      >
        {size.label}
      </button>
    {/each}
  </div>
{/snippet}

{#snippet soundBlock()}
  <p>{t('settings.sound')}</p>
  <div class="row">
    <button
      type="button"
      class="toggle"
      class:on={soundEnabled}
      aria-pressed={soundEnabled}
      data-testid="minigame-sound"
      onclick={() => onSound(!soundEnabled)}
    >
      {soundEnabled ? t('settings.sound.on') : t('settings.sound.off')}
    </button>
  </div>
  <p class="note">{t('settings.sound.note')}</p>
  <div class="settings-sound-levels" data-testid="settings-sound-levels">
    <SoundSettingsControls />
  </div>
  {#if metronome}
    <p>{t('minigame.bar.metro')}</p>
    <div class="row">
      <button
        type="button"
        class="toggle"
        class:on={metronome.on}
        role="switch"
        aria-checked={metronome.on}
        data-testid="rhythm-metronome"
        onclick={metronome.toggle}
      >{metronome.on ? metronome.onLabel : metronome.offLabel}</button>
    </div>
  {/if}
  {#if detail}
    <p class="note">{detail}</p>
  {/if}
{/snippet}

{#snippet replayBlock()}
  {#if onReplayPrologue}
    <button type="button" class="toggle" data-testid="replay-prologue" onclick={onReplayPrologue}>{t('settings.replayPrologue')}</button>
  {/if}
{/snippet}

{#snippet versionButton()}
  <button
    type="button"
    class="version-notes"
    data-testid="settings-version"
    aria-label={'v' + version + ' · ' + t('settings.releaseNotes')}
    onclick={() => (notesOpen = true)}
  >v{version} · {t('settings.releaseNotes')}</button>
{/snippet}

{#snippet categoryPage(cat: SettingsCategory)}
  {#if cat.id === 'look'}
    {@render themeBlock()}
    {@render dockBlock()}
    {@render sizeBlock()}
  {:else if cat.id === 'sound'}
    {@render soundBlock()}
  {:else if cat.id === 'language'}
    {@render langBlock()}
  {:else if cat.id === 'account'}
    {@render nameBlock()}
    {@render idBlock()}
    {@render connectBlock()}
    {@render shareBlock()}
  {:else if cat.id === 'about'}
    {@render versionButton()}
    {@render replayBlock()}
  {/if}
{/snippet}

<div class="scrim settings-scrim" data-testid="minigame-settings" onclick={() => { if (notesOpen) notesOpen = false; else onClose(); }} role="presentation">
  {#if menu}
    <dialog class="sheet settings-sheet snm-sheet" aria-label={t('settings.title')} open data-testid="settings-menu-sheet" onclick={(event) => event.stopPropagation()}>
      <SettingsPage
        title={t('settings.title')}
        {categories}
        bind:selected={category}
        detail={categoryPage}
        actions={showGod ? godPill : undefined}
        {onClose}
        closeLabel={t('settings.close')}
        backLabel={t('settings.menu.back')}
        navLabel={t('settings.menu.nav')}
        escape={!notesOpen}
        testId="settings-menu"
      />
      {#if notesOpen}
        <ReleaseNotesPanel locale={currentLocale} onClose={() => (notesOpen = false)} />
      {/if}
    </dialog>
  {:else}
  <dialog class="sheet settings-sheet" aria-label={t('settings.title')} open onclick={(event) => event.stopPropagation()}>
    <header class="head">
      <h2>{t('settings.title')}</h2>
      {#if showGod}
        {@render godPill()}
      {/if}
    </header>
    <div class="sheet-body">
    {@render themeBlock()}
    {@render dockBlock()}
    {@render langBlock()}
    {@render nameBlock()}
    {@render idBlock()}
    {@render connectBlock()}
    {@render shareBlock()}
    {@render sizeBlock()}
    {@render soundBlock()}
    {@render replayBlock()}
    </div>
    <div class="sheet-foot">
    <button type="button" class="close" onclick={onClose}>{t('settings.close')}</button>
    {@render versionButton()}
    </div>
    {#if notesOpen}
      <ReleaseNotesPanel locale={currentLocale} onClose={() => (notesOpen = false)} />
    {/if}
  </dialog>
  {/if}
</div>

<style>
  .settings-scrim { z-index: 40; }
  /* feature:settings-menu: the sheet is a fixed-height master-detail (phone: list or detail; wide: rail + detail). */
  .snm-sheet {
    width: min(100%, 420px);
    height: min(680px, calc(100dvh - 164px - env(safe-area-inset-top, 0px) - var(--safe-bottom)));
    max-height: none;
    padding-bottom: 14px;
  }
  @media (min-width: 720px) {
    .snm-sheet {
      width: min(100%, 880px);
      height: min(560px, calc(100dvh - 164px - env(safe-area-inset-top, 0px) - var(--safe-bottom)));
    }
  }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 8px; }
  .head h2 { margin: 0; }
  .god {
    margin-left: auto;
    min-height: 36px;
    border-radius: 999px;
    border: 1px solid var(--cyan);
    background: var(--surface-2);
    color: var(--text);
    font-weight: 800;
    letter-spacing: 0.06em;
    padding: 6px 12px;
  }
  .god.on { background: var(--accent); color: var(--accent-ink); }
  .name { margin: 0 0 14px; }
  .name p { margin: 0 0 6px; }
  .name-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .who { flex: 1; min-width: 0; font-size: 1.15em; overflow-wrap: anywhere; }
  .name input {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    font-size: 1.1em;
    padding: 10px 12px;
    border-radius: 12px;
    border: 2px solid var(--cyan);
    background: var(--paper, var(--surface-2));
    color: var(--ink, var(--text));
  }
  .name small { display: block; margin: 6px 0 8px; opacity: 0.8; }
  .name small.bad { color: var(--danger); opacity: 1; }
  .name small.ok { color: var(--success); opacity: 1; }
  .name .save { background: var(--cyan); color: var(--accent-ink); font-weight: 800; }
  .name .save:disabled { opacity: 0.5; }
  .share-priv { margin: 0 0 14px; }
  .join-room {
    margin-top: 12px;
    width: 100%;
    min-height: 44px;
    border-radius: 999px;
    border: 2px solid var(--line, var(--border));
    background: transparent;
    color: var(--ink, var(--accent));
    font: inherit;
    font-weight: 800;
  }
  .share-priv .note { margin: 8px 0 0; }
  .lang { margin: 0 0 10px; }
  .lang-row { display: flex; align-items: center; gap: 8px; }
  .lang-row p { margin: 0; flex: 0 0 auto; }
  .lang-row .row { margin: 0; flex: 1; }
  /* Footer layout lives in app.css (.sheet.settings-sheet) so global .sheet .close
     (position: sticky) cannot win on specificity/order and paint over the last controls. */
  .spid { margin: 0 0 14px; }
  .spid p { margin: 0 0 6px; }
  .spid-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .spid-id {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    text-align: left;
    border-radius: 12px;
    border: 1px solid var(--line, var(--border));
    background: var(--surface-2);
    color: var(--text);
    padding: 8px 12px;
    cursor: pointer;
  }
  .spid-code {
    display: block;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.92em;
    overflow-wrap: anywhere;
    word-break: break-all;
  }
  .version-notes {
    display: block;
    width: 100%;
    margin-top: 8px;
    min-height: 44px;
    border: 0;
    background: transparent;
    color: var(--ink);
    opacity: 0.8;
    font: inherit;
    font-size: 0.9em;
    font-weight: 700;
    text-align: center;
    cursor: pointer;
    padding: 8px 4px 0;
  }
</style>
