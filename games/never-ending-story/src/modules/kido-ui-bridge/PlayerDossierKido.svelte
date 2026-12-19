<script lang="ts">
  import type { KidoActionEvent } from '@itio/kido-ui';
  import { t } from '../../lib/i18n';
  import { createNesKidoEngine } from './engine';
  import NesKidoRenderer from './NesKidoRenderer.svelte';
  import playerDossierUiYaml from './screens/player-dossier.ui.yaml?raw';
  import playerDossierSchemaYaml from './screens/player-dossier.schema.yaml?raw';

  export interface DossierBagRow {
    id: string;
    name: string;
    kind: string;
    qty: number;
  }

  interface Props {
    playerName: string;
    roleLabel: string;
    themeId: string;
    streakCount: number;
    streakBest: number;
    stars: number;
    solvedCaseIds: readonly string[];
    bagRows: readonly DossierBagRow[];
    achievementsEarned: number;
    achievementsTotal: number;
    achievementsEnabled: boolean;
    onOpenBag: () => void;
    onOpenStreak: () => void;
    onOpenTheme: () => void;
    onOpenAchievements: () => void;
    onClose: () => void;
  }

  let {
    playerName,
    roleLabel,
    themeId,
    streakCount,
    streakBest,
    stars,
    solvedCaseIds,
    bagRows,
    achievementsEarned,
    achievementsTotal,
    achievementsEnabled,
    onOpenBag,
    onOpenStreak,
    onOpenTheme,
    onOpenAchievements,
    onClose,
  }: Props = $props();

  let activeTab = $state('overview');
  let selectedCaseId = $state<string | null>(null);

  const knownCases = [
    { id: 'case-01', titleKey: 'kidoUi.dossier.case01Title', descKey: 'kidoUi.dossier.case01Desc' },
    { id: 'case-02', titleKey: 'kidoUi.dossier.case02Title', descKey: 'kidoUi.dossier.case02Desc' },
  ];

  const liveData = $derived.by(() => {
    const solvedSet = new Set(solvedCaseIds);
    const caseCards = knownCases.map((c) => {
      const solved = solvedSet.has(c.id);
      return {
        id: c.id,
        title: t(c.titleKey),
        description: t(c.descKey),
        badge: solved ? t('kidoUi.dossier.solved') : t('kidoUi.dossier.open'),
        meta: `${c.id} · ${solved ? t('kidoUi.dossier.caseCleared') : t('kidoUi.dossier.casePending')}`,
        actionLabel: t('kidoUi.dossier.inspect'),
        action: 'inspectCase',
        payload: c.id,
        selected: selectedCaseId === c.id,
      };
    });

    const quickActions = [
      { id: 'open-bag', label: t('hud.bag'), variant: 'primary', action: 'openBag', testid: 'kido-dossier-open-bag' },
      { id: 'open-streak', label: t('kidoUi.dossier.streakBtn'), variant: 'secondary', action: 'openStreak', testid: 'kido-dossier-open-streak' },
      { id: 'open-theme', label: t('kidoUi.dossier.themeBtn'), variant: 'secondary', action: 'openTheme', testid: 'kido-dossier-open-theme' },
      ...(achievementsEnabled
        ? [{ id: 'open-achv', label: t('gam.page.button'), variant: 'secondary', action: 'openAchievements', testid: 'kido-dossier-open-achv' }]
        : []),
    ];

    const selectedCaseNote = selectedCaseId
      ? t('kidoUi.dossier.selectedNote', {
          id: selectedCaseId,
          status: solvedSet.has(selectedCaseId) ? t('kidoUi.dossier.solved') : t('kidoUi.dossier.open'),
        })
      : t('kidoUi.dossier.selectHint');

    return {
      activeTab,
      header: {
        title: t('kidoUi.dossier.title'),
        subtitle: `${playerName} · ${roleLabel}`,
        badge: 'Kido UI YAML',
        progressText: t('kidoUi.dossier.progress', {
          solved: solvedCaseIds.length,
          total: knownCases.length,
          theme: themeId,
        }),
        status: 'active',
      },
      stats: [
        { id: 'streak', label: t('kidoUi.dossier.statStreak'), value: streakCount, hint: t('kidoUi.dossier.statBest', { n: streakBest }), tone: 'accent' },
        { id: 'stars', label: t('kidoUi.dossier.statStars'), value: stars, tone: 'success' },
        { id: 'cases', label: t('kidoUi.dossier.statCases'), value: `${solvedCaseIds.length}/${knownCases.length}` },
        { id: 'achv', label: t('kidoUi.dossier.statAchv'), value: `${achievementsEarned}/${achievementsTotal}` },
      ],
      summaryText: t('kidoUi.dossier.summary', {
        items: bagRows.length,
        solved: solvedCaseIds.length,
        streak: streakCount,
      }),
      quickActions,
      caseCards,
      selectedCaseNote,
      bagRows: bagRows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, qty: r.qty })),
    };
  });

  function handleAction(event: KidoActionEvent) {
    if (event.type === 'tabChange' && typeof event.payload === 'string') {
      activeTab = event.payload;
    } else if (event.type === 'inspectCase' && typeof event.payload === 'string') {
      selectedCaseId = event.payload;
    } else if (event.type === 'openBag') {
      onOpenBag();
    } else if (event.type === 'openStreak') {
      onOpenStreak();
    } else if (event.type === 'openTheme') {
      onOpenTheme();
    } else if (event.type === 'openAchievements') {
      onOpenAchievements();
    } else if (event.type === 'closeDossier') {
      onClose();
    }
  }

  const engine = createNesKidoEngine({
    uiSchema: playerDossierUiYaml,
    dataSchema: playerDossierSchemaYaml,
    data: {
      activeTab: 'overview',
      header: { title: '' },
      stats: [],
      quickActions: [],
      caseCards: [],
      bagRows: [],
    },
    onAction: handleAction,
  });

  $effect(() => {
    engine.setData(liveData);
  });
</script>

<div class="nkb-backdrop" role="dialog" aria-modal="true" aria-label={t('kidoUi.dossier.title')} data-testid="kido-dossier-dialog">
  <div class="nkb-sheet">
    <div class="nkb-sheet-bar">
      <span class="nkb-sheet-title">{t('kidoUi.dossier.sheetTitle')}</span>
      <button type="button" class="nkb-close" data-testid="kido-dossier-close" aria-label={t('bag.close')} onclick={onClose}>✕</button>
    </div>
    <div class="nkb-sheet-body">
      <NesKidoRenderer {engine} testid="kido-dossier-renderer" />
    </div>
  </div>
</div>

<style>
  .nkb-backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.75rem;
    background: var(--scrim);
  }
  .nkb-sheet {
    display: flex;
    flex-direction: column;
    width: min(680px, 100%);
    max-height: min(86dvh, 760px);
    border-radius: var(--radius, 16px);
    background: var(--surface);
    border: 2px solid var(--border);
    color: var(--text);
    overflow: hidden;
  }
  .nkb-sheet-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.65rem 0.9rem;
    background: var(--surface-2);
    border-bottom: 1px solid var(--border);
  }
  .nkb-sheet-title {
    font-size: 0.92rem;
    font-weight: 700;
    color: var(--text);
  }
  .nkb-close {
    width: 32px;
    height: 32px;
    border-radius: var(--radius-pill, 999px);
    border: 1px solid var(--border);
    background: var(--chip);
    color: var(--chip-ink);
    font-size: 0.95rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .nkb-sheet-body {
    padding: 0.9rem;
    overflow-y: auto;
    min-width: 0;
  }
</style>
