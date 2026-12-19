<script lang="ts">
  import type { KidoAdapterRenderContext, KidoResolvedNode } from "../../core/index.js";

  export interface KidoUploadedFileMeta {
    name: string;
    size: number;
    type: string;
    lastModified: number;
  }

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
  }

  let { node, context }: Props = $props();

  const accept = $derived(typeof node.props.accept === "string" ? node.props.accept : "");
  const multiple = $derived(Boolean(node.props.multiple));
  const maxSizeBytes = $derived(
    typeof node.props.maxSizeBytes === "number" && node.props.maxSizeBytes > 0
      ? node.props.maxSizeBytes
      : 10 * 1024 * 1024
  );
  const label = $derived(
    typeof node.props.label === "string"
      ? node.props.label
      : "Drop files here or click to browse"
  );
  const hint = $derived(
    typeof node.props.hint === "string"
      ? node.props.hint
      : `${accept ? `Accepted: ${accept} · ` : ""}Max ${formatBytes(maxSizeBytes)}`
  );

  const files = $derived<KidoUploadedFileMeta[]>(
    Array.isArray(node.value) ? (node.value as KidoUploadedFileMeta[]) : []
  );

  let dragActive = $state(false);
  let errorMessage = $state("");
  let inputEl: HTMLInputElement | undefined = $state();

  function slotClass(name: string): string {
    return node.slots[name]?.className ?? "";
  }

  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function commitFiles(next: KidoUploadedFileMeta[]) {
    if (node.bindPath) {
      context.setValue(node.bindPath, next);
    }
    const action = typeof node.props.action === "string" ? node.props.action : "fileChange";
    context.dispatch({
      type: action,
      nodeId: node.id,
      component: node.component,
      payload: next,
    });
  }

  function ingestFileList(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    errorMessage = "";
    const accepted: KidoUploadedFileMeta[] = [];
    const rejected: string[] = [];

    for (const f of Array.from(fileList)) {
      if (f.size > maxSizeBytes) {
        rejected.push(`${f.name} exceeds ${formatBytes(maxSizeBytes)}`);
        continue;
      }
      accepted.push({
        name: f.name,
        size: f.size,
        type: f.type || "application/octet-stream",
        lastModified: f.lastModified,
      });
    }

    if (rejected.length > 0) {
      errorMessage = rejected.join("; ");
    }

    if (accepted.length > 0) {
      const next = multiple ? [...files, ...accepted] : [accepted[0]!];
      commitFiles(next);
    }
  }

  function handleInputChange(e: Event) {
    const target = e.currentTarget as HTMLInputElement;
    ingestFileList(target.files);
    target.value = "";
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    dragActive = false;
    if (node.disabled) return;
    ingestFileList(e.dataTransfer?.files ?? null);
  }

  function removeFile(index: number) {
    const next = files.filter((_, idx) => idx !== index);
    commitFiles(next);
  }

  function clearAll() {
    errorMessage = "";
    commitFiles([]);
  }
</script>

<div class={slotClass("root")} data-kido-id={node.id} data-kido-component="file-upload">
  <div
    class={dragActive ? slotClass("dropzoneActive") : slotClass("dropzone")}
    role="button"
    tabindex={node.disabled ? -1 : 0}
    aria-disabled={node.disabled}
    onclick={() => !node.disabled && inputEl?.click()}
    onkeydown={(e) => {
      if (!node.disabled && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        inputEl?.click();
      }
    }}
    ondragover={(e) => {
      e.preventDefault();
      if (!node.disabled) dragActive = true;
    }}
    ondragleave={() => {
      dragActive = false;
    }}
    ondrop={handleDrop}
  >
    <input
      bind:this={inputEl}
      type="file"
      {accept}
      {multiple}
      disabled={node.disabled}
      onchange={handleInputChange}
      style="display: none;"
      aria-label={label}
    />
    <span class={slotClass("label")}>{label}</span>
    <span class={slotClass("hint")}>{hint}</span>
  </div>

  {#if errorMessage}
    <div class={slotClass("error")} role="alert">{errorMessage}</div>
  {/if}

  {#if files.length > 0}
    <div class={slotClass("list")}>
      {#each files as file, idx (file.name + "-" + idx)}
        <div class={slotClass("item")}>
          <div style="min-width: 0; display: flex; flex-direction: column;">
            <span style="font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
              {file.name}
            </span>
            <span style="color: var(--kido-text-muted); font-size: 0.7rem;">
              {formatBytes(file.size)} · {file.type}
            </span>
          </div>
          <button
            type="button"
            onclick={() => removeFile(idx)}
            aria-label={`Remove ${file.name}`}
            style="border: none; background: transparent; color: var(--kido-text-muted); cursor: pointer; font-size: 0.85rem; padding: 0.15rem 0.35rem;"
          >
            ✕
          </button>
        </div>
      {/each}
      <div style="display: flex; justify-content: flex-end;">
        <button
          type="button"
          onclick={clearAll}
          style="border: none; background: transparent; color: var(--kido-text-danger); font-size: 0.75rem; font-weight: 600; cursor: pointer;"
        >
          Clear files
        </button>
      </div>
    </div>
  {/if}
</div>
