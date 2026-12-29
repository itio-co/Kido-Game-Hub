<script lang="ts">
  let {
    title,
    description,
    imageUrl,
    closeLabel,
    onClose,
    extra,
    art,
  }: {
    title: string;
    description: string;
    imageUrl: string;
    closeLabel: string;
    onClose: () => void;
    /** Optional content under the description (e.g. «ใช้ได้ใน» line, rarity). */
    extra?: import('svelte').Snippet;
    /** Optional art shown where the image goes (e.g. an inline SVG). */
    art?: import('svelte').Snippet;
  } = $props();
</script>

<div class="item-detail" data-testid="item-detail" role="dialog" aria-label={title}>
  <button type="button" class="close" data-god-avoid data-testid="item-detail-close" aria-label={closeLabel} onclick={onClose}>✕</button>
  {#if art}
    <div class="art">{@render art()}</div>
  {:else if imageUrl}
    <img src={imageUrl} alt="" />
  {/if}
  <h2>{title}</h2>
  <p>{description}</p>
  {#if extra}{@render extra()}{/if}
</div>

<style>
  .item-detail {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 12px;
    padding: 8px 8px 4px;
    text-align: center;
  }
  .art {
    width: min(100%, 240px);
    aspect-ratio: 1;
    display: grid;
    place-items: center;
  }
  .art :global(svg) {
    width: 100%;
    height: 100%;
  }
  .item-detail img {
    width: min(100%, 240px);
    aspect-ratio: 1;
    object-fit: contain;
  }
  .item-detail h2 {
    margin: 0;
    font-size: 1.25rem;
    line-height: 1.35;
    font-weight: 800;
  }
  .item-detail p {
    margin: 0;
    font-size: var(--fs);
    line-height: 1.5;
  }
  .close {
    position: absolute;
    top: 0;
    right: 0;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: 0;
    background: var(--surface-2);
    color: var(--text);
    font-size: 18px;
  }
</style>
