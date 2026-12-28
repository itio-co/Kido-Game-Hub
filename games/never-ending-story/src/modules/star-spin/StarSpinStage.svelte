<script lang="ts">
  import { onMount } from 'svelte';
  import { getLocale, t } from '../../lib/i18n';
  import { LabDialog } from '../minigame-core';
  import { godCall } from '../settings';
  import { readWallet, WALLET_EVENT } from '../gamification';
  import { itemBySlug, itemCopy, itemIconFile } from '../item';
  import { imageUrl } from '../../lib/imageUrl';
  import { qrSvg } from '../share';
  import { centralShareUrl } from '../share/challengeRoom';
  import WheelCanvas from './WheelCanvas.svelte';
  import WheelAdmin from './WheelAdmin.svelte';
  import {
    DEFAULT_SLICE_COLORS,
    pickWeightedIndex,
    removeSliceAt,
    resetPartySlices,
    sliceProbabilities,
    type SpinRecord,
    type WheelKind,
    type WheelPreset,
    type WheelSlice,
  } from './engine';
  import { BUILTIN_PRESETS, clonePreset } from './presets';
  import { settingsForWheel, starSpinProfiles } from './profiles';
  import { emitPartyWheelShared, emitRewardGranted, emitSpun } from './events';
  import {
    appendLocalHistory,
    copySharedPartyWheel,
    createPartyShareLink,
    deletePartyWheel,
    fetchSharedPartyWheel,
    fetchWheelCatalog,
    markSpinShown,
    partyShareUrlFor,
    readLocalHistory,
    requestPrizeSpin,
    revokePartyShareLink,
    savePartyWheel,
    type QuotaInfo,
  } from './client';

  let { onExit }: { onExit?: () => void } = $props();

  let showIntro = $state(true);
  let mode = $state<WheelKind>('prize');
  let systemPresets = $state<WheelPreset[]>(BUILTIN_PRESETS.map(clonePreset));
  let myPartyWheels = $state<WheelPreset[]>([]);
  let sharedPreset = $state<{ code: string; preset: WheelPreset } | null>(null);
  let quotas = $state<Record<string, QuotaInfo>>({});
  let selectedPresetId = $state<string>(BUILTIN_PRESETS[0]!.id);
  let selectedProfileId = $state<string | null>(null);

  // Active working slices (party mode can remove winning slices or edit inline)
  let partyWorkingSlices = $state<WheelSlice[]>([]);
  let removeOnWin = $state(false);
  let partyEditOpen = $state(false);
  let partyTitleDraft = $state('');
  let newSliceLabel = $state('');

  // Wheel & spin state
  let wheelRef = $state<ReturnType<typeof WheelCanvas> | null>(null);
  let spinning = $state(false);
  let pendingSpin = $state<{
    preset: WheelPreset;
    sliceIndex: number;
    slice: WheelSlice;
    starsGranted: number;
    starBalance: number | null;
    itemSlug: string | null;
    spinId?: number;
    offlinePreview?: boolean;
  } | null>(null);
  let resultCard = $state<{
    slice: WheelSlice;
    kind: WheelKind;
    starsGranted: number;
    starBalance: number | null;
    itemSlug: string | null;
    offlinePreview?: boolean;
  } | null>(null);

  // Modals & status
  let historyOpen = $state(false);
  let history = $state<SpinRecord[]>(readLocalHistory());
  let shareModal = $state<{ code: string; url: string; qr: string; copied: boolean } | null>(null);
  let godModalOpen = $state(false);
  let toast = $state<string | null>(null);
  let starBalance = $state<number>(readWallet().balances['star'] ?? 0);

  const visiblePresets = $derived<WheelPreset[]>(
    mode === 'prize'
      ? systemPresets.filter((p) => p.kind === 'prize' && p.active)
      : [...systemPresets.filter((p) => p.kind === 'party' && p.active), ...myPartyWheels],
  );

  const activePreset = $derived<WheelPreset>(
    (mode === 'party' && sharedPreset ? sharedPreset.preset : null)
      ?? visiblePresets.find((p) => p.id === selectedPresetId)
      ?? visiblePresets[0]
      ?? BUILTIN_PRESETS[0]!,
  );

  const resolvedProfile = $derived(
    settingsForWheel(mode, selectedProfileId ?? activePreset.profileId),
  );
  const profileSettings = $derived(resolvedProfile.settings);
  const profileList = $derived(starSpinProfiles.list());

  const displayedSlices = $derived<WheelSlice[]>(
    mode === 'party' && partyWorkingSlices.length ? partyWorkingSlices : activePreset.slices,
  );
  const probs = $derived(sliceProbabilities(displayedSlices));
  const showProbs = $derived(mode === 'prize' && profileSettings.showProbabilities);
  const activeQuota = $derived<QuotaInfo | null>(mode === 'prize' ? (quotas[activePreset.id] ?? null) : null);

  function showToast(msg: string): void {
    toast = msg;
    setTimeout(() => { if (toast === msg) toast = null; }, 3200);
  }

  function syncPartySlicesFromPreset(p: WheelPreset): void {
    partyWorkingSlices = p.slices.map((s) => ({ ...s }));
    partyTitleDraft = p.titleTh;
    removeOnWin = settingsForWheel('party', p.profileId).settings.removeOnWin;
  }

  function switchMode(next: WheelKind): void {
    if (spinning) return;
    mode = next;
    sharedPreset = null;
    partyEditOpen = false;
    const list = next === 'prize'
      ? systemPresets.filter((p) => p.kind === 'prize' && p.active)
      : [...systemPresets.filter((p) => p.kind === 'party' && p.active), ...myPartyWheels];
    if (list[0]) {
      selectedPresetId = list[0].id;
      selectedProfileId = null;
      if (next === 'party') syncPartySlicesFromPreset(list[0]);
    }
  }

  function selectPreset(id: string): void {
    if (spinning) return;
    sharedPreset = null;
    selectedPresetId = id;
    selectedProfileId = null;
    const p = visiblePresets.find((x) => x.id === id);
    if (p && mode === 'party') syncPartySlicesFromPreset(p);
  }

  async function triggerSpin(extraTurns = 0): Promise<void> {
    if (spinning || resultCard) return;
    const preset = activePreset;
    const slices = displayedSlices;
    if (slices.length < 2) {
      showToast(t('starSpin.party.emptySlices'));
      return;
    }

    if (mode === 'party') {
      const idx = pickWeightedIndex(slices);
      if (idx < 0) return;
      const chosen = slices[idx]!;
      spinning = true;
      pendingSpin = {
        preset,
        sliceIndex: idx,
        slice: chosen,
        starsGranted: 0,
        starBalance: null,
        itemSlug: null,
      };
      wheelRef?.spinTo(idx, extraTurns);
      return;
    }

    // Prize mode: server-authoritative POST /api/wheel/spin.
    // Start turning on tap; the wheel keeps turning while the server decides, then lands on the server result.
    spinning = true;
    wheelRef?.startWaitingSpin();
    const requestId = typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `spin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const reply = await requestPrizeSpin(preset.id, requestId);

    if (reply.ok) {
      const idx = preset.slices.findIndex((s) => s.id === reply.spin.sliceId);
      const safeIdx = idx >= 0 ? idx : Math.min(preset.slices.length - 1, Math.max(0, reply.spin.sliceOrdinal));
      const chosen = preset.slices[safeIdx]!;
      if (reply.quotaRemaining !== undefined) {
        quotas = {
          ...quotas,
          [preset.id]: {
            remaining: reply.quotaRemaining,
            nextAvailableAt: reply.nextAvailableAt,
            used: (quotas[preset.id]?.used ?? 0) + 1,
          },
        };
      }
      if (typeof reply.starBalance === 'number') starBalance = reply.starBalance;
      pendingSpin = {
        preset,
        sliceIndex: safeIdx,
        slice: chosen,
        starsGranted: reply.spin.starsGranted,
        starBalance: reply.starBalance,
        itemSlug: reply.spin.itemEntitlement,
        spinId: reply.spin.id,
      };
      wheelRef?.landAfterWait(safeIdx, extraTurns);
      return;
    }

    // If quota/auth error from server, stop and inform player
    if (reply.error === 'quota-exhausted') {
      wheelRef?.stopWaitingSpin();
      spinning = false;
      showToast(t('starSpin.quota.exhausted'));
      return;
    }
    if (reply.error === 'forbidden' || reply.error === 'unauthorized') {
      wheelRef?.stopWaitingSpin();
      spinning = false;
      showToast(t('starSpin.err.forbidden'));
      return;
    }

    // Offline / local preview fallback (no server Worker attached): run visual preview spin without crediting wallet
    const localIdx = pickWeightedIndex(preset.slices);
    if (localIdx < 0) {
      wheelRef?.stopWaitingSpin();
      spinning = false;
      return;
    }
    const localSlice = preset.slices[localIdx]!;
    pendingSpin = {
      preset,
      sliceIndex: localIdx,
      slice: localSlice,
      starsGranted: localSlice.outcomeType === 'star' ? Number(localSlice.outcomeValue) || 0 : 0,
      starBalance,
      itemSlug: localSlice.outcomeType === 'item' ? localSlice.outcomeValue : null,
      offlinePreview: true,
    };
    wheelRef?.landAfterWait(localIdx, extraTurns);
  }

  function handleWheelStop(stoppedIdx: number): void {
    spinning = false;
    const p = pendingSpin;
    pendingSpin = null;
    if (!p) return;

    const chosen = p.slice;
    const rec: SpinRecord = {
      id: p.spinId,
      presetId: p.preset.id,
      sliceId: chosen.id,
      sliceOrdinal: stoppedIdx,
      sliceLabel: chosen.label,
      outcomeType: chosen.outcomeType,
      outcomeValue: chosen.outcomeValue,
      starsGranted: p.starsGranted,
      starBalance: p.starBalance,
      itemEntitlement: p.itemSlug,
      requestId: `hist-${Date.now()}`,
      createdAt: Date.now(),
    };
    history = appendLocalHistory(rec);
    emitSpun({
      kind: mode,
      preset: p.preset.id,
      slice: chosen.id,
      outcomeType: chosen.outcomeType,
      profile: resolvedProfile.id,
    });
    if (mode === 'prize' && !p.offlinePreview && (p.starsGranted > 0 || p.itemSlug)) {
      emitRewardGranted({
        preset: p.preset.id,
        slice: chosen.id,
        stars: p.starsGranted,
        starBalance: p.starBalance,
        item: p.itemSlug,
        value: chosen.outcomeValue,
      });
    }
    if (p.spinId) void markSpinShown(p.spinId);

    resultCard = {
      slice: chosen,
      kind: mode,
      starsGranted: p.starsGranted,
      starBalance: p.starBalance,
      itemSlug: p.itemSlug,
      offlinePreview: p.offlinePreview,
    };

    // Party mode: remove winning slice when removeOnWin is enabled
    if (mode === 'party' && removeOnWin && partyWorkingSlices.length > 0) {
      partyWorkingSlices = removeSliceAt(partyWorkingSlices, p.sliceIndex);
    }
  }

  function createCustomPartyWheel(): void {
    const id = `party-${Date.now().toString(36)}`;
    const fresh: WheelPreset = {
      id,
      ownerPlayerId: 'me',
      titleTh: t('starSpin.party.defaultTitle'),
      titleEn: 'My Party Wheel',
      kind: 'party',
      theme: 'storybook',
      profileId: 'star-spin-party',
      eventTag: null,
      active: true,
      startsAt: null,
      endsAt: null,
      quotaMode: 'unlimited',
      quotaLimit: 0,
      cooldownSec: 0,
      slices: [
        { id: `${id}-1`, ordinal: 0, label: t('starSpin.party.defaultOption', { n: 1 }), color: DEFAULT_SLICE_COLORS[0]!, icon: '🎯', outcomeType: 'text', outcomeValue: t('starSpin.party.defaultOption', { n: 1 }), weight: 1, stock: null, stockRemaining: null },
        { id: `${id}-2`, ordinal: 1, label: t('starSpin.party.defaultOption', { n: 2 }), color: DEFAULT_SLICE_COLORS[1]!, icon: '🎉', outcomeType: 'text', outcomeValue: t('starSpin.party.defaultOption', { n: 2 }), weight: 1, stock: null, stockRemaining: null },
        { id: `${id}-3`, ordinal: 2, label: t('starSpin.party.defaultOption', { n: 3 }), color: DEFAULT_SLICE_COLORS[2]!, icon: '⭐', outcomeType: 'text', outcomeValue: t('starSpin.party.defaultOption', { n: 3 }), weight: 1, stock: null, stockRemaining: null },
      ],
    };
    myPartyWheels = [...myPartyWheels, fresh];
    selectedPresetId = fresh.id;
    sharedPreset = null;
    syncPartySlicesFromPreset(fresh);
    partyEditOpen = true;
  }

  function addPartySlice(): void {
    if (partyWorkingSlices.length >= 24) return;
    const label = newSliceLabel.trim() || t('starSpin.party.defaultSlice', { n: partyWorkingSlices.length + 1 });
    const idx = partyWorkingSlices.length;
    partyWorkingSlices = [
      ...partyWorkingSlices,
      {
        id: `ps-${Date.now().toString(36)}-${idx}`,
        ordinal: idx,
        label,
        color: DEFAULT_SLICE_COLORS[idx % DEFAULT_SLICE_COLORS.length]!,
        icon: '🎯',
        outcomeType: 'text',
        outcomeValue: label,
        weight: 1,
        stock: null,
        stockRemaining: null,
      },
    ];
    newSliceLabel = '';
  }

  function removePartySlice(idx: number): void {
    if (partyWorkingSlices.length <= 2) return;
    partyWorkingSlices = removeSliceAt(partyWorkingSlices, idx);
  }

  function resetPartyWheel(): void {
    partyWorkingSlices = resetPartySlices(activePreset.slices);
  }

  async function saveCurrentPartyWheel(): Promise<void> {
    if (partyWorkingSlices.length < 2) return;
    const isOwn = myPartyWheels.some((p) => p.id === activePreset.id);
    const id = isOwn ? activePreset.id : `party-${Date.now().toString(36)}`;
    const toSave: WheelPreset = {
      ...activePreset,
      id,
      ownerPlayerId: 'me',
      kind: 'party',
      titleTh: partyTitleDraft.trim() || activePreset.titleTh || t('starSpin.party.fallbackTitle'),
      slices: partyWorkingSlices.map((s, i) => ({ ...s, ordinal: i, outcomeType: 'text', outcomeValue: s.label })),
    };
    const res = await savePartyWheel(toSave);
    myPartyWheels = [...myPartyWheels.filter((p) => p.id !== res.preset.id), res.preset];
    selectedPresetId = res.preset.id;
    sharedPreset = null;
    showToast(res.synced ? t('starSpin.party.saved') : t('starSpin.party.savedOffline'));
  }

  async function openSharePartyWheel(): Promise<void> {
    // Ensure saved as caller's own party wheel first
    if (!myPartyWheels.some((p) => p.id === activePreset.id)) {
      await saveCurrentPartyWheel();
    }
    const res = await createPartyShareLink(selectedPresetId);
    const code = res.ok && res.code ? res.code : `LOCAL-${selectedPresetId.slice(-6).toUpperCase()}`;
    const legacyUrl = partyShareUrlFor(code);
    // Central short link /never/c/XXXXXX (and its QR); legacy link when the API is unreachable or the code is local-only.
    const url = res.ok && res.code ? await centralShareUrl(legacyUrl, 'star-spin') : legacyUrl;
    shareModal = { code, url, qr: qrSvg(url, { module: 5 }), copied: false };
    emitPartyWheelShared(selectedPresetId, code);
  }

  async function copyShareUrl(): Promise<void> {
    if (!shareModal) return;
    try {
      await navigator.clipboard.writeText(shareModal.url);
      shareModal = { ...shareModal, copied: true };
    } catch {
      showToast(shareModal.url);
    }
  }

  async function handleRevokeShare(): Promise<void> {
    await revokePartyShareLink(selectedPresetId);
    shareModal = null;
    showToast(t('starSpin.party.linkRevoked'));
  }

  async function handleCopySharedToMine(): Promise<void> {
    if (!sharedPreset) return;
    const res = await copySharedPartyWheel(sharedPreset.code);
    const copied = res.ok && res.preset ? res.preset : {
      ...clonePreset(sharedPreset.preset),
      id: `party-${Date.now().toString(36)}`,
      ownerPlayerId: 'me',
    };
    myPartyWheels = [...myPartyWheels.filter((p) => p.id !== copied.id), copied];
    sharedPreset = null;
    selectedPresetId = copied.id;
    syncPartySlicesFromPreset(copied);
    showToast(t('starSpin.party.saved'));
  }

  async function handleDeleteMyWheel(id: string): Promise<void> {
    await deletePartyWheel(id);
    myPartyWheels = myPartyWheels.filter((p) => p.id !== id);
    if (selectedPresetId === id) {
      const next = systemPresets.find((p) => p.kind === 'party');
      if (next) selectPreset(next.id);
    }
  }

  onMount(() => {
    const onWallet = () => { starBalance = readWallet().balances['star'] ?? 0; };
    window.addEventListener(WALLET_EVENT, onWallet);

    void fetchWheelCatalog().then((cat) => {
      systemPresets = cat.presets;
      myPartyWheels = cat.myPartyWheels;
      quotas = cat.quotas;
      if (cat.unshownSpin) {
        const p = cat.presets.find((x) => x.id === cat.unshownSpin!.presetId);
        const s = p?.slices.find((x) => x.id === cat.unshownSpin!.sliceId);
        if (s) {
          resultCard = {
            slice: s,
            kind: 'prize',
            starsGranted: cat.unshownSpin.starsGranted,
            starBalance: cat.unshownSpin.starBalance,
            itemSlug: cat.unshownSpin.itemEntitlement,
          };
          if (cat.unshownSpin.id) void markSpinShown(cat.unshownSpin.id);
        }
      }
    });

    // Check if opened via party share link (?share=CODE)
    const hashQuery = window.location.hash.split('?')[1] ?? '';
    const shareCode = new URLSearchParams(hashQuery).get('share');
    if (shareCode) {
      mode = 'party';
      showIntro = false;
      void fetchSharedPartyWheel(shareCode).then((res) => {
        if (res.ok && res.preset) {
          sharedPreset = { code: shareCode, preset: res.preset };
          syncPartySlicesFromPreset(res.preset);
        }
      });
    }

    return () => { window.removeEventListener(WALLET_EVENT, onWallet); };
  });
</script>

<div class="ssp-stage" data-testid="star-spin-stage">
  <!-- Lab intro: short how-to-play ONLY, NO story text -->
  {#if showIntro}
    <LabDialog testid="ssp-intro">
      <div class="ssp-howto-card">
        <h2 class="ssp-howto-title">{t('starSpin.howTo.title')}</h2>
        <p class="ssp-howto-text">{t('starSpin.howTo.body')}</p>
        <div class="ssp-howto-actions">
          <button type="button" class="ssp-btn-spin" data-testid="ssp-start" onclick={() => (showIntro = false)}>
            {t('starSpin.howTo.play')}
          </button>
        </div>
      </div>
    </LabDialog>
  {/if}

  <!-- Top Controls: Mode Switch + God Editor button -->
  <div class="ssp-topbar">
    <div class="ssp-mode-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'prize'}
        class:active={mode === 'prize'}
        data-testid="ssp-mode-prize"
        onclick={() => switchMode('prize')}
      >
        ⭐ {t('starSpin.mode.prize')}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'party'}
        class:active={mode === 'party'}
        data-testid="ssp-mode-party"
        onclick={() => switchMode('party')}
      >
        🎉 {t('starSpin.mode.party')}
      </button>
    </div>

    <button
      type="button"
      class="ssp-btn-ghost"
      data-testid="ssp-open-god"
      onclick={() => (godModalOpen = true)}
    >
      ⚙ {t('starSpin.god.open')}
    </button>
  </div>

  <!-- Preset & Profile Selector Row -->
  <div class="ssp-selector-row">
    <label class="ssp-field">
      <span>{t('starSpin.preset')}</span>
      <select
        data-testid="ssp-preset-select"
        value={selectedPresetId}
        onchange={(e) => selectPreset((e.currentTarget as HTMLSelectElement).value)}
        disabled={spinning}
      >
        {#each visiblePresets as p (p.id)}
          <option value={p.id}>{p.ownerPlayerId ? '★ ' : ''}{p.titleTh}</option>
        {/each}
      </select>
    </label>

    <label class="ssp-field">
      <span>{t('starSpin.profile')}</span>
      <select
        data-testid="ssp-profile-select"
        value={resolvedProfile.id}
        onchange={(e) => (selectedProfileId = (e.currentTarget as HTMLSelectElement).value)}
        disabled={spinning}
      >
        {#each profileList as pr (pr.id)}
          <option value={pr.id}>{typeof pr.label === 'string' ? pr.label : (pr.label?.th ?? pr.id)}</option>
        {/each}
      </select>
    </label>
  </div>

  <!-- Status Strip (Prize quota + Star Balance OR Shared Read-Only banner) -->
  {#if mode === 'prize'}
    <div class="ssp-status-strip">
      <span class="ssp-pill" data-testid="ssp-star-balance">{t('starSpin.starBalance', { n: starBalance })}</span>
      <span class="ssp-pill" data-testid="ssp-quota-pill">
        {#if activePreset.quotaMode === 'unlimited' || activeQuota?.remaining === null}
          {t('starSpin.quota.unlimited')}
        {:else if (activeQuota?.remaining ?? activePreset.quotaLimit) > 0}
          {t('starSpin.quota.remaining', { n: activeQuota?.remaining ?? activePreset.quotaLimit })}
        {:else}
          {t('starSpin.quota.exhausted')}
        {/if}
      </span>
    </div>
  {:else if sharedPreset}
    <div class="ssp-shared-banner">
      <span>🔗 {t('starSpin.party.sharedReadOnly')}</span>
      <button type="button" class="ssp-btn-sm" onclick={handleCopySharedToMine}>{t('starSpin.party.copy')}</button>
    </div>
  {/if}

  {#if toast}
    <div class="ssp-toast" role="status">{toast}</div>
  {/if}

  <!-- Main Wheel Stage -->
  <div class="ssp-wheel-area">
    <WheelCanvas
      bind:this={wheelRef}
      slices={displayedSlices}
      sizeMode={profileSettings.sliceSize}
      showProbabilities={showProbs}
      spinDurationSec={profileSettings.spinDurationSec}
      animationStyle={profileSettings.animationStyle}
      nearMiss={profileSettings.nearMiss}
      sound={profileSettings.sound}
      haptics={profileSettings.haptics}
      disabled={spinning}
      size={320}
      onFlick={(extra) => void triggerSpin(extra)}
      onStop={handleWheelStop}
    />
  </div>

  <!-- Primary Spin Button -->
  <div class="ssp-primary-cta">
    <button
      type="button"
      class="ssp-btn-spin"
      data-testid="ssp-spin-btn"
      disabled={spinning || displayedSlices.length < 2}
      onclick={() => void triggerSpin(0)}
    >
      {spinning ? t('starSpin.spinning') : t('starSpin.spin')}
    </button>
  </div>

  <!-- Secondary Actions -->
  <div class="ssp-secondary-bar">
    {#if mode === 'party'}
      {#if profileSettings.allowCustomEdit && !sharedPreset}
        <button type="button" class="ssp-btn-sm" data-testid="ssp-party-edit-btn" onclick={() => (partyEditOpen = !partyEditOpen)}>
          ✎ {t('starSpin.party.edit')}
        </button>
        <button type="button" class="ssp-btn-sm" onclick={createCustomPartyWheel}>
          + {t('starSpin.party.new')}
        </button>
      {/if}
      <label class="ssp-toggle-pill">
        <input type="checkbox" bind:checked={removeOnWin} data-testid="ssp-remove-on-win" />
        <span>{t('starSpin.party.removeOnWin')}</span>
      </label>
      {#if partyWorkingSlices.length !== activePreset.slices.length}
        <button type="button" class="ssp-btn-sm" data-testid="ssp-party-reset" onclick={resetPartyWheel}>
          ↺ {t('starSpin.party.reset')}
        </button>
      {/if}
      {#if !sharedPreset}
        <button type="button" class="ssp-btn-sm" data-testid="ssp-party-save" onclick={saveCurrentPartyWheel}>
          💾 {t('starSpin.party.save')}
        </button>
        <button type="button" class="ssp-btn-sm" data-testid="ssp-party-share" onclick={openSharePartyWheel}>
          🔗 {t('starSpin.party.share')}
        </button>
      {/if}
    {/if}
    {#if profileSettings.showHistory}
      <button type="button" class="ssp-btn-sm" data-testid="ssp-history-btn" onclick={() => (historyOpen = !historyOpen)}>
        📜 {t('starSpin.history')} ({history.length})
      </button>
    {/if}
  </div>

  <!-- Prize Probability Legend (when profile.showProbabilities is true; never shown in Party mode) -->
  {#if showProbs}
    <div class="ssp-prob-legend" data-testid="ssp-prob-legend">
      <div class="ssp-prob-title">{t('starSpin.probabilities')}</div>
      <div class="ssp-prob-chips">
        {#each displayedSlices as s, i (s.id)}
          <span class="ssp-prob-chip">
            <i class="ssp-dot" style="background:{s.color}"></i>
            <span>{s.icon} {s.label}</span>
            <strong>{(probs[i] ?? 0).toFixed(1)}%</strong>
          </span>
        {/each}
      </div>
    </div>
  {/if}

  <!-- Party Inline Quick Slice Editor -->
  {#if mode === 'party' && partyEditOpen && !sharedPreset}
    <section class="ssp-party-editor" data-testid="ssp-party-editor">
      <div class="ssp-party-editor-hd">
        <input type="text" class="ssp-party-title-in" bind:value={partyTitleDraft} placeholder={t('starSpin.party.titlePlaceholder')} />
        <button type="button" class="ssp-btn-sm" onclick={saveCurrentPartyWheel}>💾 {t('starSpin.party.save')}</button>
      </div>
      <div class="ssp-party-add-row">
        <input
          type="text"
          bind:value={newSliceLabel}
          placeholder={t('starSpin.party.slicePlaceholder')}
          onkeydown={(e) => { if (e.key === 'Enter') addPartySlice(); }}
        />
        <button type="button" class="ssp-btn-sm" data-testid="ssp-party-add-slice" onclick={addPartySlice}>+ {t('starSpin.party.addSlice')}</button>
      </div>
      <ul class="ssp-party-slice-list">
        {#each partyWorkingSlices as s, idx (s.id)}
          <li>
            <input type="color" bind:value={s.color} class="ssp-color" />
            <input type="text" bind:value={s.label} class="ssp-slice-in" />
            <button type="button" class="ssp-btn-del" onclick={() => removePartySlice(idx)} disabled={partyWorkingSlices.length <= 2}>🗑</button>
          </li>
        {/each}
      </ul>
      {#if myPartyWheels.length > 0}
        <div class="ssp-my-wheels">
          <strong>{t('starSpin.party.myWheels')}:</strong>
          {#each myPartyWheels as mw (mw.id)}
            <span class="ssp-mw-chip">
              <button type="button" class="ssp-mw-pick" onclick={() => selectPreset(mw.id)}>{mw.titleTh}</button>
              <button type="button" class="ssp-mw-del" onclick={() => handleDeleteMyWheel(mw.id)} aria-label="Delete">×</button>
            </span>
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  <!-- History Drawer -->
  {#if historyOpen}
    <section class="ssp-history-box" data-testid="ssp-history-box">
      <h3>{t('starSpin.history')}</h3>
      {#if history.length === 0}
        <p class="ssp-muted">{t('starSpin.history.empty')}</p>
      {:else}
        <ul>
          {#each history.slice(0, 15) as h (h.requestId + h.createdAt)}
            <li>
              <span>{h.sliceLabel}</span>
              {#if h.starsGranted > 0}<strong>+{h.starsGranted} ⭐</strong>{/if}
              <small>{new Date(h.createdAt).toLocaleTimeString()}</small>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  <!-- Result Card Overlay (large text readable from across the table) -->
  {#if resultCard}
    {@const itemObj = resultCard.itemSlug ? itemBySlug(resultCard.itemSlug) : null}
    <div class="ssp-modal-backdrop" role="dialog" aria-modal="true" data-testid="ssp-result-card">
      <div class="ssp-result-card">
        <div class="ssp-res-icon">{resultCard.slice.icon || '⭐'}</div>
        <h2 class="ssp-res-label">{resultCard.slice.label}</h2>
        {#if resultCard.kind === 'prize'}
          {#if resultCard.starsGranted > 0}
            <p class="ssp-res-reward">{t('starSpin.result.stars', { n: resultCard.starsGranted })}</p>
            {#if resultCard.starBalance !== null}
              <p class="ssp-res-balance">{t('starSpin.starBalance', { n: resultCard.starBalance })}</p>
            {/if}
          {:else if resultCard.slice.outcomeType === 'free_spin'}
            <p class="ssp-res-reward">{t('starSpin.result.freeSpin')}</p>
          {:else if resultCard.slice.outcomeType === 'nothing'}
            <p class="ssp-res-muted">{t('starSpin.result.nothing')}</p>
          {:else if itemObj}
            <div class="ssp-res-item">
              <div class="ssp-item-badge">{#if itemIconFile(itemObj)}<img src={imageUrl(itemIconFile(itemObj)!)} alt="" width="48" height="48" />{/if}<strong>{itemCopy(itemObj, getLocale()).title}</strong></div>
            </div>
          {/if}
          {#if resultCard.offlinePreview}
            <p class="ssp-res-note">(Lab local preview — server not connected)</p>
          {/if}
        {/if}
        <button type="button" class="ssp-btn-spin" data-testid="ssp-result-ok" onclick={() => (resultCard = null)}>
          {t('starSpin.result.ok')}
        </button>
      </div>
    </div>
  {/if}

  <!-- Share Party Wheel Modal (Link + QR) -->
  {#if shareModal}
    <div class="ssp-modal-backdrop" role="dialog" aria-modal="true" data-testid="ssp-share-modal">
      <div class="ssp-share-card">
        <header class="ssp-share-hd">
          <h3>{t('starSpin.party.shareTitle')}</h3>
          <button type="button" class="ssp-btn-close" onclick={() => (shareModal = null)} aria-label={t('starSpin.close')}>✕</button>
        </header>
        <div class="ssp-qr-box">{@html shareModal.qr}</div>
        <input type="text" readonly value={shareModal.url} class="ssp-share-url" />
        <div class="ssp-share-actions">
          <button type="button" class="ssp-btn-spin" onclick={copyShareUrl}>
            {shareModal.copied ? t('starSpin.party.copied') : t('starSpin.party.copyLink')}
          </button>
          <button type="button" class="ssp-btn-sm" onclick={handleRevokeShare}>
            {t('starSpin.party.revokeLink')}
          </button>
        </div>
      </div>
    </div>
  {/if}

  <!-- God Wheel Editor Modal (accessible right from Lab screen!) -->
  {#if godModalOpen}
    <div class="ssp-modal-backdrop ssp-god-backdrop" role="dialog" aria-modal="true" data-testid="ssp-god-modal">
      <div class="ssp-god-sheet">
        <WheelAdmin
          request={godCall}
          onClose={() => (godModalOpen = false)}
          onSaved={(updated) => { systemPresets = updated; }}
        />
      </div>
    </div>
  {/if}
</div>

<style>
  .ssp-stage {
    position: relative;
    height: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 12px 14px 28px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: 760px;
    margin: 0 auto;
    box-sizing: border-box;
    background: var(--surface);
    color: var(--text);
  }
  .ssp-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .ssp-mode-tabs {
    display: inline-flex;
    background: var(--surface-2);
    padding: 3px;
    border-radius: 12px;
    gap: 4px;
  }
  .ssp-mode-tabs button {
    border: none;
    background: transparent;
    color: var(--text);
    padding: 7px 14px;
    border-radius: 9px;
    font-weight: 700;
    cursor: pointer;
    font-size: 0.9rem;
  }
  .ssp-mode-tabs button.active {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .ssp-btn-ghost {
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    padding: 7px 12px;
    border-radius: 10px;
    cursor: pointer;
    font-weight: 600;
    font-size: 0.85rem;
  }
  .ssp-selector-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .ssp-field {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 0.78rem;
    color: var(--text-muted);
  }
  .ssp-field select {
    padding: 7px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
    font-size: 0.9rem;
  }
  .ssp-status-strip {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .ssp-pill {
    padding: 4px 12px;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    font-size: 0.85rem;
    font-weight: 700;
  }
  .ssp-shared-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    border-radius: 10px;
    background: var(--surface-2);
    border: 1px solid var(--accent);
    font-size: 0.85rem;
  }
  .ssp-toast {
    text-align: center;
    padding: 7px 12px;
    border-radius: 10px;
    background: var(--surface-2);
    border: 1px solid var(--accent);
    font-size: 0.85rem;
    font-weight: 600;
  }
  .ssp-wheel-area {
    padding: 8px 0 2px;
    display: flex;
    justify-content: center;
  }
  .ssp-primary-cta {
    display: flex;
    justify-content: center;
  }
  .ssp-btn-spin {
    min-width: 180px;
    padding: 13px 28px;
    border-radius: 999px;
    border: none;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 1.15rem;
    font-weight: 800;
    cursor: pointer;
    box-shadow: 0 4px 12px color-mix(in srgb, var(--shade) 16%, transparent);
    transition: transform 0.1s ease;
  }
  .ssp-btn-spin:active:not(:disabled) { transform: scale(0.97); }
  .ssp-btn-spin:disabled { opacity: 0.55; cursor: not-allowed; }
  .ssp-secondary-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 8px;
  }
  .ssp-btn-sm {
    padding: 6px 12px;
    border-radius: 9px;
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    cursor: pointer;
    font-size: 0.84rem;
    font-weight: 600;
  }
  .ssp-toggle-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border-radius: 9px;
    border: 1px solid var(--border);
    background: var(--surface-2);
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }
  .ssp-prob-legend {
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--surface-2);
    border: 1px solid var(--border);
  }
  .ssp-prob-title { font-size: 0.8rem; font-weight: 700; margin-bottom: 6px; color: var(--text-muted); }
  .ssp-prob-chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .ssp-prob-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px;
    border-radius: 8px;
    background: var(--surface);
    border: 1px solid var(--border);
    font-size: 0.78rem;
  }
  .ssp-dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
  .ssp-party-editor, .ssp-history-box {
    padding: 12px;
    border-radius: 12px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .ssp-party-editor-hd, .ssp-party-add-row { display: flex; gap: 8px; }
  .ssp-party-title-in, .ssp-party-add-row input, .ssp-slice-in {
    flex: 1;
    padding: 7px 10px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
  }
  .ssp-party-slice-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
  .ssp-party-slice-list li { display: flex; align-items: center; gap: 6px; }
  .ssp-color { width: 32px; height: 32px; border: none; background: transparent; cursor: pointer; }
  .ssp-btn-del { border: none; background: transparent; cursor: pointer; font-size: 1rem; }
  .ssp-my-wheels { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 0.82rem; }
  .ssp-mw-chip { display: inline-flex; align-items: center; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
  .ssp-mw-pick { border: none; background: transparent; padding: 4px 8px; cursor: pointer; font-weight: 600; color: var(--text); }
  .ssp-mw-del { border: none; background: transparent; padding: 4px 6px; cursor: pointer; color: var(--danger); font-weight: 700; }
  .ssp-history-box h3 { margin: 0; font-size: 0.95rem; }
  .ssp-history-box ul { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 4px; }
  .ssp-history-box li { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 6px; background: var(--surface); font-size: 0.85rem; }
  .ssp-muted { color: var(--text-muted); margin: 0; font-size: 0.85rem; }
  .ssp-howto-card { background: var(--surface); color: var(--text); border-radius: 16px; padding: 18px; text-align: center; box-shadow: 0 10px 28px color-mix(in srgb, var(--shade) 25%, transparent); }
  .ssp-howto-title { margin: 0 0 8px; font-size: 1.15rem; }
  .ssp-howto-text { margin: 0 0 14px; font-size: 0.95rem; line-height: 1.5; }
  .ssp-item-badge { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px; border-radius: 12px; border: 2px dashed var(--accent); }
  .ssp-howto-actions { display: flex; justify-content: center; }
  .ssp-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
    background: var(--scrim);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .ssp-result-card, .ssp-share-card {
    width: min(92vw, 380px);
    background: var(--surface);
    color: var(--text);
    border-radius: 18px;
    padding: 22px 20px;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    box-shadow: 0 14px 36px color-mix(in srgb, var(--shade) 28%, transparent);
  }
  .ssp-res-icon { font-size: 3rem; line-height: 1; }
  .ssp-res-label { margin: 0; font-size: 1.8rem; line-height: 1.2; }
  .ssp-res-reward { margin: 0; font-size: 1.2rem; font-weight: 800; color: var(--accent); }
  .ssp-res-balance { margin: 0; font-size: 0.95rem; font-weight: 700; }
  .ssp-res-muted, .ssp-res-note { margin: 0; font-size: 0.85rem; color: var(--text-muted); }
  .ssp-res-item { width: 100%; }
  .ssp-share-hd { width: 100%; display: flex; align-items: center; justify-content: space-between; }
  .ssp-share-hd h3 { margin: 0; }
  .ssp-btn-close { border: 1px solid var(--border); background: transparent; color: var(--text); border-radius: 8px; width: 32px; height: 32px; cursor: pointer; }
  .ssp-qr-box { padding: 8px; background: var(--foam); border-radius: 12px; }
  .ssp-qr-box :global(svg) { width: 170px; height: 170px; display: block; }
  .ssp-share-url { width: 100%; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--border); font-size: 0.8rem; box-sizing: border-box; }
  .ssp-share-actions { display: flex; flex-direction: column; gap: 8px; width: 100%; }
  .ssp-god-backdrop { align-items: flex-start; overflow-y: auto; }
  .ssp-god-sheet { width: min(96vw, 960px); max-height: 92vh; overflow-y: auto; border-radius: 16px; }
</style>
