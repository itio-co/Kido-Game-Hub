<script lang="ts">
  import { ComicPanel } from '../modules/event-core';
  import { getLocale, t } from '../lib/i18n';
  import { readPlayerId, setNickname } from '../lib/playerId';
  import { NICK_MAX, PROLOGUE_PAGES, nicknameError } from '../lib/prologue';
  import { randomNickname } from '../lib/nickname';
  import { startLineLogin } from '../lib/lineAuth';
  import { writeLineAsk } from '../lib/lineAsk';
  import { offlineState } from '../lib/offline.svelte';
  import LineMark from './LineMark.svelte';

  // askLine: first run only. Opening scenes -> "log in with LINE?" -> name. onLineStart marks the prologue seen before we leave for LINE.
  // startAtLine: skip the comics and open the LINE step (logout resume, or feature:first-run-login).
  // loginPage: copy for the sign-in landing («เข้าสู่ระบบด้วย LINE» + «เริ่มใหม่»).
  let { onDone, askLine = false, startAtLine = false, loginPage = false, onLineStart = () => {} }: { onDone: () => void; askLine?: boolean; startAtLine?: boolean; loginPage?: boolean; onLineStart?: () => void } = $props();

  const profile = readPlayerId();
  let page = $state(0);
  let naming = $state(false);
  let asking = $state(!!(startAtLine && askLine));
  let skipped = false;
  let busy = $state(false);
  let lineFailed = $state(false);
  let nick = $state(profile.nickname ?? randomNickname(getLocale()));
  let touched = $state(false);
  const err = $derived(nicknameError(nick));
  const cut = $derived(PROLOGUE_PAGES[page]);

  function next(): void {
    if (page < PROLOGUE_PAGES.length - 1) page += 1;
    else if (askLine) asking = true;
    else naming = true;
  }

  function skip(): void {
    if (askLine) { skipped = true; asking = true; return; }
    if (profile.nickname) onDone();
    else naming = true;
  }

  function later(): void {
    writeLineAsk('later');
    asking = false;
    if (skipped && profile.nickname) onDone();
    else naming = true;
  }

  async function login(): Promise<void> {
    busy = true;
    lineFailed = false;
    // A LINE round trip leaves the page: keep the prologue done and give a first-time player a name so it never replays.
    if (!profile.nickname) setNickname(randomNickname(getLocale()));
    onLineStart();
    writeLineAsk('login');
    if ((await startLineLogin()) === 'offline') { lineFailed = true; busy = false; }
  }

  function confirm(): void {
    touched = true;
    if (err) return;
    const clean = nick.trim().replace(/\s+/g, ' ');
    if (clean !== profile.nickname) setNickname(clean);
    onDone();
  }
</script>

<div class="prologue" data-testid="prologue">
  {#if asking}
    <section class="name line" data-testid="prologue-line">
      <h1>{t(loginPage || startAtLine ? 'prologue.line.titleLogin' : 'prologue.line.title')}</h1>
      <p>{t(loginPage || startAtLine ? 'prologue.line.bodyLogin' : 'prologue.line.body')}</p>
      <button type="button" class="linebtn" data-testid="prologue-line-login" disabled={busy || offlineState.offline} onclick={login}>
        <LineMark />
        {t('settings.line.login')}
      </button>
      <button type="button" class="alt" data-testid="prologue-line-later" disabled={busy} onclick={later}>{t(loginPage || startAtLine ? 'prologue.line.startFresh' : 'prologue.line.later')}</button>
      <small class:bad={lineFailed || offlineState.offline} data-testid="prologue-line-note">{lineFailed ? t('settings.line.offline') : offlineState.offline ? t('offline.needsServer') : t('prologue.line.note')}</small>
    </section>
  {:else if !naming}
    <ComicPanel
      image={cut.image}
      lines={cut.lines.map((line) => ({ ...line, who: t(line.who), text: t(line.text) }))}
      caption={t(cut.caption)}
      tapLabel={page < PROLOGUE_PAGES.length - 1 ? t('prologue.tapNext') : t('prologue.tapName')}
      count={PROLOGUE_PAGES.length}
      index={page}
      onNext={next}
      onPrev={() => { if (page > 0) page -= 1; }}
    >
      {#snippet actions()}
        <button type="button" class="skip" data-testid="prologue-skip" onclick={skip}>{t('prologue.skip')}</button>
      {/snippet}
    </ComicPanel>
  {:else}
    <form class="name" data-testid="prologue-name" onsubmit={(event) => { event.preventDefault(); confirm(); }}>
      <h1>{t('prologue.name.title')}</h1>
      <p>{t('prologue.name.body')}</p>
      <input
        bind:value={nick}
        maxlength={NICK_MAX + 4}
        autocomplete="nickname"
        aria-label={t('prologue.name.title')}
        aria-invalid={touched && !!err}
        oninput={() => (touched = true)}
      />
      <small class:bad={touched && !!err}>{touched && err ? t(err, { max: NICK_MAX }) : t('prologue.name.hint', { max: NICK_MAX })}</small>
      <button type="button" class="alt" onclick={() => { nick = randomNickname(getLocale(), { avoid: nick }); touched = true; }}>{t('prologue.name.random')}</button>
      <button type="submit" class="go" disabled={!!err}>{t('prologue.name.start')}</button>
    </form>
  {/if}
</div>

<style>
  .prologue { position: absolute; inset: 0; z-index: 20; background: var(--surface); }
  /* In the comic footer (ComicPanel actions slot), clear of the status bar and caption. */
  .skip { background: var(--scrim); color: var(--text); border: 0; border-radius: 16px; padding: 8px 14px; font-size: var(--fs-sm); font-weight: 700; white-space: nowrap; }
  .name { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; gap: 12px; padding: 24px; padding-top: calc(var(--app-status-h) + 24px); background: linear-gradient(var(--surface), var(--surface)); color: var(--ink); }
  .name h1 { margin: 0; font-size: 1.5em; }
  .name p { margin: 0; line-height: 1.5; }
  .name input { font: inherit; font-size: 1.2em; padding: 12px 14px; border-radius: 14px; border: 3px solid var(--cyan); background: var(--surface-2); color: var(--text); }
  .name small { opacity: 0.8; }
  .name small.bad { color: var(--danger); opacity: 1; }
  .name button { font: inherit; font-weight: 700; border-radius: 14px; padding: 12px; border: 2px solid var(--cyan); }
  .alt { background: transparent; color: var(--ink); }
  .go { background: var(--cyan); color: var(--accent-ink); font-size: 1.1em; }
  .go:disabled { opacity: 0.5; }
  .linebtn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; background: var(--chip); color: var(--text); font-size: 1.1em; }
  .linebtn:disabled, .alt:disabled { opacity: 0.6; }
</style>
