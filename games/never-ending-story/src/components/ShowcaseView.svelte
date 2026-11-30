<script lang="ts">
  import type { NightstandEntity, PlayerRoom } from '../lib/types';
  import CompareSlider from './CompareSlider.svelte';
  import NightstandView from './NightstandView.svelte';
  import type { NightstandVariant } from '../lib/nightstandStage';
  import { findAsset } from '../lib/showcaseAssets';
  import { assetUrl } from '../lib/assetUrl.ts';

  let { room }: { room: PlayerRoom } = $props();

  const nightstand = $derived.by((): NightstandEntity | null => {
    const found = room.objects.find((obj) => obj.kind === 'nightstand');
    return found && found.kind === 'nightstand' ? found : null;
  });

  const mock = assetUrl('showcase/nightstand-ref.png');

  const initial: NightstandVariant = location.hash.includes('model=master') ? 'master' : 'lowpoly';
  let variant = $state<NightstandVariant>(initial);
  const variants = (findAsset('player-room/nightstand')?.variants ?? []).map((v) => ({
    id: v.id as NightstandVariant,
    label: v.label,
  }));
</script>

<div class="showcase">
  <header>
    <p class="kicker"><a href="#/assets">← Asset browser</a> · มุมออกแบบ</p>
    <h1>{nightstand?.title ?? 'ตู้ข้างเตียง'}</h1>
  </header>

  {#if nightstand}
    <dl>
      <div><dt>id</dt><dd>{nightstand.id}</dd></div>
      <div><dt>kind</dt><dd>{nightstand.kind}</dd></div>
      <div><dt>title</dt><dd>{nightstand.title}</dd></div>
      <div><dt>slug</dt><dd>{nightstand.slug}</dd></div>
    </dl>

    <div class="toggle" role="radiogroup" aria-label="รุ่นโมเดล">
      {#each variants as v (v.id)}
        <button
          type="button"
          role="radio"
          aria-checked={variant === v.id}
          class:on={variant === v.id}
          data-variant={v.id}
          onclick={() => (variant = v.id)}>{v.label}</button
        >
      {/each}
    </div>

    <section>
      <h2>ตู้ข้างเตียง</h2>
      <div class="frame table-frame">
        {#key variant}
          <CompareSlider src={mock}>
            <NightstandView {variant} />
          </CompareSlider>
        {/key}
      </div>
    </section>

    <a class="edit-link" href="#/editor?asset=player-room/nightstand&model={variant}" data-editor-link>✎ แก้โมเดลนี้ (3D editor)</a>

    <section>
      <h2>หมุนดู</h2>
      <p class="hint">ลากเพื่อหมุน ภาพไม่หมุนเอง</p>
      <div class="frame orbit-frame">
        {#key variant}
          <NightstandView {variant} orbit />
        {/key}
      </div>
    </section>
  {/if}
</div>

<style>
  .showcase {
    position: absolute;
    inset: 0;
    overflow: auto;
    background: var(--surface);
    color: var(--text);
    padding: 16px 14px 28px;
  }
  .kicker {
    margin: 0;
    font-size: 13px;
    letter-spacing: 0.04em;
    color: var(--accent);
  }
  h1 {
    margin: 2px 0 12px;
    font-size: 28px;
    line-height: 1.2;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 18px;
  }
  dl {
    margin: 0 0 18px;
    display: grid;
    gap: 6px;
  }
  dl div { display: grid; grid-template-columns: 52px 1fr; gap: 8px; }
  dt { color: var(--accent); font-size: 13px; }
  dd {
    margin: 0;
    font-size: 13px;
    word-break: break-all;
  }
  section { margin: 0 0 22px; }
  .frame {
    position: relative;
    width: 100%;
    border-radius: 12px;
    overflow: hidden;
  }
  .table-frame { aspect-ratio: 252 / 284; }
  .orbit-frame { aspect-ratio: 1; }
  .toggle {
    display: flex;
    gap: 8px;
    margin: 0 0 14px;
  }
  .toggle button {
    flex: 1;
    min-height: 44px;
    border-radius: 10px;
    border: 2px solid var(--text-muted);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 15px;
    font-weight: 700;
  }
  .toggle button.on {
    background: var(--accent);
    border-color: var(--border);
    color: var(--surface-2);
  }
  .edit-link {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 48px;
    margin: 0 0 22px;
    border-radius: 10px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 17px;
    font-weight: 700;
    text-decoration: none;
  }
  .hint { margin: 0 0 8px; font-size: 14px; color: var(--text-muted); }
</style>
