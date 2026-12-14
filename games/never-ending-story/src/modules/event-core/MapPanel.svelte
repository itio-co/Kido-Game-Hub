<script lang="ts">
  import { getLocale, t } from '../../lib/i18n';
  import { localizedField } from '../../lib/localized';
  import type { FlowSession } from './session.svelte';
  import type { FlowSpot } from './types';
  import ImageScene from './ImageScene.svelte';
  import MapLockedPlaceholder from './MapLockedPlaceholder.svelte';
  import { CASE_KEY_ID } from './progress';

  let { session }: { session: FlowSession } = $props();

  const mapScene = $derived(session.flow?.scenes.find((item) => item.screen === 'house-map') ?? null);
  const mapImage = $derived((() => {
    if (!session.mapUnlocked || !mapScene) return '';
    if (mapScene.floors) return mapScene.floors.find((item) => item.floor === session.mapFloor)?.image ?? mapScene.image;
    return mapScene.image;
  })());
  const mapSpots = $derived((() => {
    if (!session.mapUnlocked || !mapScene) return [];
    return mapScene.spots.filter((item) => {
      if (item.when !== 'always' && item.when !== session.slot) return false;
      if (mapScene.floors && item.floor && item.floor !== session.mapFloor) return false;
      if (!session.spotFlagOk(item)) return false;
      return true;
    });
  })());

  function locField(entity: unknown, field: string): string {
    const value = localizedField(entity, field, getLocale());
    if (value && value.includes('.') && !value.includes(' ')) return t(value);
    return value;
  }

  function labelFor(spot: FlowSpot): string {
    if (spot.slug !== 'flow/star-box/lock') return locField(spot, 'title');
    if (session.bag.includes(CASE_KEY_ID)) return t('box.useKey');
    return t('box.needCase');
  }

  function onSpot(spot: FlowSpot): void {
    if (!session.mapUnlocked) return;
    session.tapSpot(spot);
  }
</script>

<div class="map-panel" class:is-locked={!session.mapUnlocked} data-testid="dock-map">
  {#if mapScene}
    {#if session.mapUnlocked}
      <ImageScene
        scene={mapScene}
        image={mapImage}
        spots={mapSpots}
        selected={session.selected}
        hintId={session.hintSpot}
        evidence={session.evidence}
        {labelFor}
        {onSpot}
        onMiss={() => session.clearSpot()}
        floor={session.mapFloor}
        onFloor={(floor) => session.setMapFloor(floor)}
      />
    {:else}
      <MapLockedPlaceholder testid="dock-map-locked" />
    {/if}
  {:else}
    <p class="empty">{t('dock.map.empty')}</p>
  {/if}
</div>

<style>
  .map-panel { position: relative; height: 100%; min-height: 0; }
  .map-panel :global(.photo) { position: absolute; inset: 0; }
  .map-panel :global(.floors) { top: 8px; transform: translateX(-50%) scale(0.92); transform-origin: top center; }
  .empty { margin: 12px 8px; line-height: 1.45; }
</style>
