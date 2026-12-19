<script lang="ts">
  import { onMount } from 'svelte';
  import { getLocale, t } from '../../lib/i18n';
  import {
    STARTER_DECKS,
    exportDeckJson,
    importDeckJson,
    pickText,
    validateDeck,
    type QuizDeck,
    type QuizDifficulty,
    type QuizQuestion,
  } from './decks.ts';
  import type { QuizDeckAuditEntry } from './server.ts';

  /** `god()` returns the JSON body (`{ ok, decks, audit, deck }`) and throws on failure. A wrapper that nests `data` is accepted too. */
  type GodBody = Record<string, unknown>;
  type GodRequest = (path: string, init?: RequestInit) => Promise<GodBody>;

  let {
    request,
    canWrite = false,
    onFlash,
  }: {
    request: GodRequest;
    canWrite?: boolean;
    onFlash?: (msg: string, isError?: boolean) => void;
  } = $props();

  const locale = $derived(getLocale() === 'en' ? 'en' : 'th');
  let decks = $state<QuizDeck[]>(STARTER_DECKS.map((d) => ({ ...d })));
  let audit = $state<QuizDeckAuditEntry[]>([]);
  let loading = $state(false);
  let saving = $state(false);
  let selectedId = $state<string>(STARTER_DECKS[0]?.id ?? '');
  let draft = $state<QuizDeck>(structuredClone(STARTER_DECKS[0]!));
  let importOpen = $state(false);
  let importText = $state('');
  let importErrors = $state<string[]>([]);

  const validationErrors = $derived(validateDeck(draft));

  function unwrap(res: GodBody): GodBody {
    const inner = res.data;
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) return inner as GodBody;
    return res;
  }
  async function call(path: string, init?: RequestInit): Promise<GodBody | null> {
    try {
      const res = await request(path, init);
      if (res.ok === false) {
        const body = unwrap(res);
        onFlash?.(String(body.error ?? 'error'), true);
        return null;
      }
      return unwrap(res);
    } catch (e) {
      const code = e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : 'error';
      onFlash?.(code, true);
      return null;
    }
  }

  async function loadDecks() {
    loading = true;
    try {
      const body = await call('/quiz-decks');
      if (body && Array.isArray(body.decks)) {
        decks = body.decks as QuizDeck[];
        audit = Array.isArray(body.audit) ? (body.audit as QuizDeckAuditEntry[]) : [];
        const match = decks.find((d) => d.id === selectedId) ?? decks[0];
        if (match) selectDeck(match);
      }
    } finally {
      loading = false;
    }
  }

  function selectDeck(deck: QuizDeck) {
    selectedId = deck.id;
    draft = structuredClone(deck);
  }

  function createNewDeck() {
    const id = `quiz-dash-custom-${Date.now().toString(36).slice(-4)}`;
    const next: QuizDeck = {
      id,
      title: { th: t('quizDash.admin.defaultTitle'), en: 'New Quiz Deck' },
      theme: 'lab',
      tags: ['custom'],
      isStarter: false,
      hidden: false,
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: { th: t('quizDash.admin.defaultPrompt'), en: 'Question 1' },
          answers: [
            { text: { th: t('quizDash.admin.defaultChoice', { n: 1 }), en: 'Choice 1' }, correct: true },
            { text: { th: t('quizDash.admin.defaultChoice', { n: 2 }), en: 'Choice 2' }, correct: false },
            { text: { th: t('quizDash.admin.defaultChoice', { n: 3 }), en: 'Choice 3' }, correct: false },
            { text: { th: t('quizDash.admin.defaultChoice', { n: 4 }), en: 'Choice 4' }, correct: false },
          ],
          explain: { th: '', en: '' },
          difficulty: 'easy',
        },
      ],
    };
    selectedId = id;
    draft = next;
  }

  function addQuestion() {
    const n = draft.questions.length + 1;
    const q: QuizQuestion = {
      id: `q${n}-${Date.now().toString(36).slice(-3)}`,
      type: 'choice',
      prompt: { th: '', en: '' },
      answers: [
        { text: { th: '', en: '' }, correct: true },
        { text: { th: '', en: '' }, correct: false },
        { text: { th: '', en: '' }, correct: false },
        { text: { th: '', en: '' }, correct: false },
      ],
      explain: { th: '', en: '' },
      difficulty: 'normal',
    };
    draft = { ...draft, questions: [...draft.questions, q] };
  }

  function removeQuestion(idx: number) {
    if (draft.questions.length <= 1) return;
    draft = { ...draft, questions: draft.questions.filter((_, i) => i !== idx) };
  }

  function setCorrectAnswer(qIdx: number, aIdx: number) {
    const qs = draft.questions.map((q, qi) =>
      qi !== qIdx
        ? q
        : { ...q, answers: q.answers.map((a, ai) => ({ ...a, correct: ai === aIdx })) },
    );
    draft = { ...draft, questions: qs };
  }

  function setQuestionType(qIdx: number, nextType: 'choice' | 'truefalse') {
    const qs = draft.questions.map((q, qi) => {
      if (qi !== qIdx) return q;
      if (nextType === 'truefalse') {
        return {
          ...q,
          type: 'truefalse' as const,
          answers: [
            { text: { th: t('quizDash.admin.trueLabel'), en: 'True' }, correct: true },
            { text: { th: t('quizDash.admin.falseLabel'), en: 'False' }, correct: false },
          ],
        };
      }
      const padded = q.answers.slice(0, 4);
      while (padded.length < 4) padded.push({ text: { th: '', en: '' }, correct: false });
      return { ...q, type: 'choice' as const, answers: padded };
    });
    draft = { ...draft, questions: qs };
  }

  async function saveDeck() {
    if (!canWrite || validationErrors.length > 0) return;
    saving = true;
    try {
      const body = await call(`/quiz-decks/${encodeURIComponent(draft.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ deck: draft, hidden: draft.hidden === true }),
      });
      if (body) {
        onFlash?.(t('quizDash.admin.saved'));
        await loadDecks();
      }
    } finally {
      saving = false;
    }
  }

  async function duplicateDeck(deck: QuizDeck) {
    if (!canWrite) return;
    const body = await call(`/quiz-decks/${encodeURIComponent(deck.id)}/duplicate`, { method: 'POST', body: '{}' });
    if (body) {
      onFlash?.(t('quizDash.admin.duplicated'));
      const created = body.deck as QuizDeck | undefined;
      if (created?.id) selectedId = created.id;
      await loadDecks();
    }
  }

  async function toggleHidden(deck: QuizDeck) {
    if (!canWrite) return;
    const nextHidden = !deck.hidden;
    const body = await call(`/quiz-decks/${encodeURIComponent(deck.id)}/hidden`, {
      method: 'PATCH',
      body: JSON.stringify({ hidden: nextHidden }),
    });
    if (body) {
      onFlash?.(nextHidden ? t('quizDash.admin.hiddenToast') : t('quizDash.admin.shownToast'));
      await loadDecks();
    }
  }

  async function deleteOrReset(deck: QuizDeck) {
    if (!canWrite) return;
    const body = await call(`/quiz-decks/${encodeURIComponent(deck.id)}`, { method: 'DELETE' });
    if (body) {
      onFlash?.(deck.isStarter ? t('quizDash.admin.resetToast') : t('quizDash.admin.deletedToast'));
      await loadDecks();
    }
  }

  function downloadExport() {
    const jsonText = exportDeckJson(draft);
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function applyImport() {
    const res = importDeckJson(importText);
    if (!res.ok) {
      importErrors = res.errors;
      return;
    }
    importErrors = [];
    selectedId = res.deck.id;
    draft = res.deck;
    importOpen = false;
    importText = '';
    onFlash?.(t('quizDash.admin.importedToast'));
  }

  onMount(() => {
    void loadDecks();
  });
</script>

<div class="qd-admin" data-testid="quiz-decks-admin">
  <header class="qd-admin-head">
    <div>
      <h2>{t('quizDash.admin.title')}</h2>
      <p class="qd-admin-intro">{t('quizDash.admin.intro')}</p>
    </div>
    <div class="qd-admin-actions">
      {#if canWrite}
        <button type="button" class="qd-btn qd-btn-primary" onclick={createNewDeck}>{t('quizDash.admin.newDeck')}</button>
        <button type="button" class="qd-btn" onclick={() => { importOpen = !importOpen; importErrors = []; }}>{t('quizDash.admin.importJson')}</button>
      {/if}
      <button type="button" class="qd-btn" onclick={downloadExport}>{t('quizDash.admin.exportJson')}</button>
    </div>
  </header>

  {#if importOpen}
    <div class="qd-import-box">
      <textarea bind:value={importText} rows={6} placeholder={'{"id":"quiz-dash-...","title":{"th":"..."},"theme":"lab","tags":[],"questions":[...]}'}></textarea>
      {#if importErrors.length}
        <ul class="qd-err-list">
          {#each importErrors as err}<li>{err}</li>{/each}
        </ul>
      {/if}
      <div class="qd-row-gap">
        <button type="button" class="qd-btn qd-btn-primary" onclick={applyImport}>{t('quizDash.admin.importJson')}</button>
        <button type="button" class="qd-btn" onclick={() => { importOpen = false; }}>{t('quizDash.close')}</button>
      </div>
    </div>
  {/if}

  <div class="qd-admin-grid">
    <aside class="qd-deck-list">
      {#if loading}
        <p class="qd-muted">Loading…</p>
      {/if}
      {#each decks as deck}
        <button
          type="button"
          class="qd-deck-item"
          class:active={deck.id === draft.id}
          onclick={() => selectDeck(deck)}
        >
          <span class="qd-deck-title">{pickText(deck.title, locale)}</span>
          <span class="qd-deck-meta">
            <code>{deck.id}</code> · {deck.questions.length} Q
            {#if deck.isStarter}<span class="qd-pill">starter</span>{/if}
            {#if deck.hidden}<span class="qd-pill warn">hidden</span>{/if}
          </span>
        </button>
      {/each}
    </aside>

    <section class="qd-editor">
      <div class="qd-editor-bar">
        <label class="qd-field">
          <span>ID</span>
          <input type="text" bind:value={draft.id} disabled={!canWrite || draft.isStarter} />
        </label>
        <label class="qd-field">
          <span>Title (TH)</span>
          <input type="text" value={draft.title.th ?? ''} disabled={!canWrite} oninput={(e) => { draft = { ...draft, title: { ...draft.title, th: e.currentTarget.value } }; }} />
        </label>
        <label class="qd-field">
          <span>Title (EN)</span>
          <input type="text" value={draft.title.en ?? ''} disabled={!canWrite} oninput={(e) => { draft = { ...draft, title: { ...draft.title, en: e.currentTarget.value } }; }} />
        </label>
      </div>

      {#if canWrite}
        <div class="qd-row-gap">
          <button type="button" class="qd-btn" onclick={() => duplicateDeck(draft)}>{t('quizDash.admin.duplicate')}</button>
          <button type="button" class="qd-btn" onclick={() => toggleHidden(draft)}>{draft.hidden ? t('quizDash.admin.show') : t('quizDash.admin.hide')}</button>
          <button type="button" class="qd-btn" onclick={() => deleteOrReset(draft)}>{draft.isStarter ? t('quizDash.admin.reset') : t('quizDash.admin.delete')}</button>
        </div>
      {/if}

      {#if validationErrors.length}
        <ul class="qd-err-list" data-testid="qd-validation-errors">
          {#each validationErrors as err}<li>{err}</li>{/each}
        </ul>
      {/if}

      <div class="qd-questions">
        {#each draft.questions as q, qi}
          <article class="qd-q-card">
            <div class="qd-q-head">
              <strong>#{qi + 1} ({q.id})</strong>
              <div class="qd-row-gap">
                <select value={q.type} disabled={!canWrite} onchange={(e) => setQuestionType(qi, e.currentTarget.value as 'choice' | 'truefalse')}>
                  <option value="choice">Choice (2-4)</option>
                  <option value="truefalse">True / False</option>
                </select>
                <select
                  value={q.difficulty}
                  disabled={!canWrite}
                  onchange={(e) => {
                    const next = e.currentTarget.value as QuizDifficulty;
                    draft = { ...draft, questions: draft.questions.map((item, i) => (i === qi ? { ...item, difficulty: next } : item)) };
                  }}
                >
                  <option value="easy">easy</option>
                  <option value="normal">normal</option>
                  <option value="hard">hard</option>
                </select>
                {#if canWrite && draft.questions.length > 1}
                  <button type="button" class="qd-btn qd-btn-sm" onclick={() => removeQuestion(qi)}>✕</button>
                {/if}
              </div>
            </div>

            <div class="qd-two-col">
              <label class="qd-field">
                <span>Prompt (TH)</span>
                <input
                  type="text"
                  value={q.prompt.th ?? ''}
                  disabled={!canWrite}
                  oninput={(e) => {
                    const val = e.currentTarget.value;
                    draft = { ...draft, questions: draft.questions.map((item, i) => (i === qi ? { ...item, prompt: { ...item.prompt, th: val } } : item)) };
                  }}
                />
              </label>
              <label class="qd-field">
                <span>Prompt (EN)</span>
                <input
                  type="text"
                  value={q.prompt.en ?? ''}
                  disabled={!canWrite}
                  oninput={(e) => {
                    const val = e.currentTarget.value;
                    draft = { ...draft, questions: draft.questions.map((item, i) => (i === qi ? { ...item, prompt: { ...item.prompt, en: val } } : item)) };
                  }}
                />
              </label>
            </div>

            <div class="qd-ans-list">
              {#each q.answers as ans, ai}
                <div class="qd-ans-row">
                  <input
                    type="radio"
                    name={`correct-${qi}`}
                    checked={ans.correct}
                    disabled={!canWrite}
                    onchange={() => setCorrectAnswer(qi, ai)}
                    aria-label="Correct answer"
                  />
                  <input
                    type="text"
                    placeholder="TH"
                    value={ans.text.th ?? ''}
                    disabled={!canWrite}
                    oninput={(e) => {
                      const val = e.currentTarget.value;
                      draft = {
                        ...draft,
                        questions: draft.questions.map((item, i) =>
                          i !== qi
                            ? item
                            : { ...item, answers: item.answers.map((a, j) => (j === ai ? { ...a, text: { ...a.text, th: val } } : a)) },
                        ),
                      };
                    }}
                  />
                  <input
                    type="text"
                    placeholder="EN"
                    value={ans.text.en ?? ''}
                    disabled={!canWrite}
                    oninput={(e) => {
                      const val = e.currentTarget.value;
                      draft = {
                        ...draft,
                        questions: draft.questions.map((item, i) =>
                          i !== qi
                            ? item
                            : { ...item, answers: item.answers.map((a, j) => (j === ai ? { ...a, text: { ...a.text, en: val } } : a)) },
                        ),
                      };
                    }}
                  />
                </div>
              {/each}
            </div>
          </article>
        {/each}
      </div>

      {#if canWrite}
        <div class="qd-footer-bar">
          <button type="button" class="qd-btn" onclick={addQuestion}>+ {t('quizDash.admin.addQuestion')}</button>
          <button type="button" class="qd-btn qd-btn-primary" disabled={saving || validationErrors.length > 0} onclick={saveDeck}>
            {saving ? '…' : t('quizDash.admin.save')}
          </button>
        </div>
      {/if}

      {#if audit.length}
        <details class="qd-audit">
          <summary>{t('quizDash.admin.audit')} ({audit.length})</summary>
          <ul>
            {#each audit.slice(0, 15) as row}
              <li><code>{row.action}</code> <strong>{row.deckId}</strong> · {row.actor} · {new Date(row.at).toLocaleString()}</li>
            {/each}
          </ul>
        </details>
      {/if}
    </section>
  </div>
</div>

<style>
  .qd-admin { display: flex; flex-direction: column; gap: 1rem; color: var(--text); min-width: 0; }
  .qd-admin-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 0.75rem; }
  .qd-admin-head h2 { margin: 0; font-size: 1.25rem; }
  .qd-admin-intro { margin: 0.25rem 0 0; opacity: 0.8; font-size: 0.9rem; }
  .qd-admin-actions, .qd-row-gap { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
  .qd-admin-grid { display: grid; grid-template-columns: minmax(210px, 260px) 1fr; gap: 1rem; align-items: start; }
  @media (max-width: 760px) { .qd-admin-grid { grid-template-columns: 1fr; } }
  .qd-deck-list { display: flex; flex-direction: column; gap: 0.45rem; }
  .qd-deck-item {
    text-align: left; padding: 0.65rem 0.75rem; border-radius: 10px;
    border: 1px solid var(--line); background: var(--panel);
    color: inherit; cursor: pointer; display: flex; flex-direction: column; gap: 0.2rem;
  }
  .qd-deck-item.active { border-color: var(--accent); outline: 2px solid var(--accent); }
  .qd-deck-title { font-weight: 600; }
  .qd-deck-meta { font-size: 0.8rem; opacity: 0.8; display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
  .qd-pill { font-size: 0.7rem; padding: 0.1rem 0.4rem; border-radius: 999px; background: var(--chip); }
  .qd-pill.warn { color: var(--danger); }
  .qd-editor { display: flex; flex-direction: column; gap: 0.85rem; min-width: 0; }
  .qd-editor-bar, .qd-two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.6rem; }
  .qd-field { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.85rem; }
  .qd-field input, .qd-ans-row input[type="text"], .qd-q-head select, .qd-import-box textarea {
    padding: 0.45rem 0.55rem; border-radius: 8px; border: 1px solid var(--line);
    background: var(--surface); color: inherit; font: inherit; width: 100%; box-sizing: border-box;
  }
  .qd-questions { display: flex; flex-direction: column; gap: 0.75rem; }
  .qd-q-card { padding: 0.75rem; border-radius: 12px; border: 1px solid var(--line); background: var(--panel); display: flex; flex-direction: column; gap: 0.6rem; }
  .qd-q-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; }
  .qd-ans-list { display: flex; flex-direction: column; gap: 0.4rem; }
  .qd-ans-row { display: grid; grid-template-columns: auto 1fr 1fr; gap: 0.45rem; align-items: center; }
  @media (max-width: 520px) {
    .qd-ans-row { grid-template-columns: auto minmax(0, 1fr); }
    .qd-ans-row input:last-of-type { grid-column: 2; }
  }
  .qd-footer-bar { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem; }
  .qd-btn {
    padding: 0.48rem 0.85rem; border-radius: 9px; border: 1px solid var(--line);
    background: var(--surface); color: inherit; cursor: pointer; font: inherit; font-weight: 600;
  }
  .qd-btn-sm { padding: 0.25rem 0.5rem; }
  .qd-btn-primary { background: var(--accent); color: var(--foam); border-color: transparent; }
  .qd-btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .qd-err-list { margin: 0; padding: 0.6rem 1rem; border-radius: 9px; background: var(--chip); color: var(--danger); font-size: 0.85rem; }
  .qd-import-box { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.75rem; border-radius: 10px; border: 1px solid var(--line); }
  .qd-audit { font-size: 0.85rem; opacity: 0.85; }
  .qd-muted { opacity: 0.7; }
</style>
