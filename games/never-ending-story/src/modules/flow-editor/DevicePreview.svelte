<script lang="ts">
  // kido-ui-device-preview: Flow Editor "Device" tab. Previews a Kido UI YAML schema (bundled Kido UI scenarios incl. NES Game /
  // NES Admin, the open case / story YAML, or pasted YAML) inside the shared KidoDeviceViewport from @itio/kido-ui.
  import { parse as parseYaml } from 'yaml';
  import {
    KidoDeviceViewport,
    KidoCodeEditor,
  } from '@itio/kido-ui/svelte';
  import {
    cssVarsStyleAdapter,
    kidoDefaultTheme,
    nesTheme,
  } from '@itio/kido-ui';
  // NES ships no Tailwind build: always use the CSS-variables style adapter + its stylesheet.
  import '@itio/kido-ui/style/kido-vars.css';

  let { caseYaml = '', caseLabel = 'case' }: { caseYaml?: string; caseLabel?: string } = $props();

  type Trio = { ui: string; data?: string; schema?: string };
  type Scenario = Trio & { id: string; label: string; category: string };

  // Bundled Kido UI scenarios (packages/kido-ui/demo/schemas/<id>.{ui,data,schema}.yaml), loaded lazily per chunk.
  const uiFiles = import.meta.glob('../../../../../packages/kido-ui/demo/schemas/*.ui.yaml', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
  const dataFiles = import.meta.glob('../../../../../packages/kido-ui/demo/schemas/*.data.yaml', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
  const schemaFiles = import.meta.glob('../../../../../packages/kido-ui/demo/schemas/*.schema.yaml', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

  const CATEGORY_ORDER = ['NES Game', 'NES Admin', 'Kido UI / Enterprise'];
  function categoryOf(id: string): string {
    if (id.startsWith('nes-admin-')) return 'NES Admin';
    if (id.startsWith('nes-')) return 'NES Game';
    return 'Kido UI / Enterprise';
  }
  function labelOf(ui: string, id: string): string {
    const m = /^title:\s*(.+)$/m.exec(ui);
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : id;
  }

  let scenarios = $state<Scenario[]>([]);
  const CASE_ID = '__case__';
  const CUSTOM_ID = '__custom__';
  let sourceId = $state<string>('');
  let custom = $state<Trio>({ ui: '', data: '', schema: '' });
  let customTab = $state<'ui' | 'data' | 'schema'>('ui');
  let showYaml = $state(false);
  let themeId = $state<'auto' | 'kido-default' | 'nes-parchment'>('auto');
  let loadError = $state('');

  $effect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list: Scenario[] = [];
        for (const [path, load] of Object.entries(uiFiles)) {
          const id = path.split('/').pop()!.replace(/\.ui\.yaml$/, '');
          const dir = path.slice(0, path.lastIndexOf('/') + 1);
          const ui = await load();
          const data = dataFiles[dir + id + '.data.yaml'] ? await dataFiles[dir + id + '.data.yaml']() : undefined;
          const schema = schemaFiles[dir + id + '.schema.yaml'] ? await schemaFiles[dir + id + '.schema.yaml']() : undefined;
          list.push({ id, label: labelOf(ui, id), category: categoryOf(id), ui, data, schema });
        }
        list.sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || a.id.localeCompare(b.id));
        if (cancelled) return;
        scenarios = list;
        if (!sourceId) sourceId = list.find((s) => s.category === 'NES Game')?.id ?? list[0]?.id ?? CUSTOM_ID;
      } catch (e) {
        loadError = e instanceof Error ? e.message : String(e);
      }
    })();
    return () => { cancelled = true; };
  });

  function looksLikeKidoUi(yaml: string): boolean {
    try {
      const doc = parseYaml(yaml) as Record<string, unknown> | null;
      return !!doc && typeof doc === 'object' && 'root' in doc && ('schema' in doc ? String(doc.schema).startsWith('kido-ui') : true);
    } catch {
      return false;
    }
  }

  const active = $derived.by<Trio | null>(() => {
    if (sourceId === CUSTOM_ID) return custom;
    if (sourceId === CASE_ID) return { ui: caseYaml };
    return scenarios.find((s) => s.id === sourceId) ?? null;
  });
  const activeCategory = $derived(scenarios.find((s) => s.id === sourceId)?.category ?? '');
  const useNes = $derived(themeId === 'nes-parchment' || (themeId === 'auto' && (activeCategory.startsWith('NES') || sourceId === CASE_ID)));

  const notKidoUi = $derived(!!active && sourceId === CASE_ID && !looksLikeKidoUi(caseYaml));

  function startCustomFromCurrent() {
    if (active && sourceId !== CUSTOM_ID) custom = { ui: active.ui, data: active.data ?? '', schema: active.schema ?? '' };
    sourceId = CUSTOM_ID;
    showYaml = true;
  }
  function onCustomEdit(text: string) {
    custom = { ...custom, [customTab]: text };
  }
  const customText = $derived(customTab === 'ui' ? custom.ui : customTab === 'data' ? (custom.data ?? '') : (custom.schema ?? ''));
</script>

<div class="fe-device" data-testid="fe-device">
  <div class="fe-device-bar" data-testid="fe-device-bar">
    <label>
      <span>UI Schema</span>
      <select data-testid="fe-device-source" value={sourceId} onchange={(e) => (sourceId = e.currentTarget.value)} aria-label="Kido UI schema to preview">
        {#each CATEGORY_ORDER as cat (cat)}
          {@const items = scenarios.filter((s) => s.category === cat)}
          {#if items.length}
            <optgroup label={cat}>
              {#each items as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
            </optgroup>
          {/if}
        {/each}
        <optgroup label="Flow Editor">
          <option value={CASE_ID}>ไฟล์ที่เปิดอยู่ · {caseLabel}</option>
          <option value={CUSTOM_ID}>วาง / แก้ YAML เอง (custom)</option>
        </optgroup>
      </select>
    </label>
    <label>
      <span>Theme</span>
      <select data-testid="fe-device-theme" value={themeId} onchange={(e) => (themeId = e.currentTarget.value as typeof themeId)} aria-label="Theme">
        <option value="auto">Auto</option>
        <option value="kido-default">Kido</option>
        <option value="nes-parchment">NES</option>
      </select>
    </label>
    {#if sourceId !== CUSTOM_ID}
      <button type="button" data-testid="fe-device-customize" onclick={startCustomFromCurrent}>แก้เป็น YAML เอง</button>
    {:else}
      <button type="button" class:fe-on={showYaml} data-testid="fe-device-yaml-toggle" onclick={() => (showYaml = !showYaml)}>{showYaml ? 'ซ่อน YAML' : 'แสดง YAML'}</button>
    {/if}
    <span class="fe-device-note">Kido UI · device-viewport</span>
  </div>

  <div class="fe-device-body" class:fe-device-split={sourceId === CUSTOM_ID && showYaml}>
    {#if sourceId === CUSTOM_ID && showYaml}
      <div class="fe-device-yaml" data-testid="fe-device-yaml">
        <div class="fe-device-ytabs" role="tablist" aria-label="YAML">
          <button role="tab" aria-selected={customTab === 'ui'} class:fe-on={customTab === 'ui'} onclick={() => (customTab = 'ui')}>UI Schema</button>
          <button role="tab" aria-selected={customTab === 'data'} class:fe-on={customTab === 'data'} onclick={() => (customTab = 'data')}>Data</button>
          <button role="tab" aria-selected={customTab === 'schema'} class:fe-on={customTab === 'schema'} onclick={() => (customTab = 'schema')}>Schema</button>
        </div>
        <div class="fe-device-yhost">
          {#key customTab}
            <KidoCodeEditor value={customText} language="yaml" readOnly={false} height="100%" theme={useNes ? 'nes-parchment' : 'kido-dark'} ariaLabel="Custom Kido UI YAML" onChange={onCustomEdit} />
          {/key}
        </div>
      </div>
    {/if}
    <div class="fe-device-stage">
      {#if loadError}
        <p class="fe-device-msg">โหลด scenario ไม่สำเร็จ: {loadError}</p>
      {:else if notKidoUi}
        <p class="fe-device-msg" data-testid="fe-device-not-kido">ไฟล์ «{caseLabel}» ไม่ใช่ Kido UI Schema (ต้องมี <code>root:</code> ของ Kido UI) — เลือก scenario จากรายการ หรือกด «แก้เป็น YAML เอง» เพื่อวาง UI Schema</p>
      {:else if !active || !active.ui.trim()}
        <p class="fe-device-msg">ยังไม่มี UI Schema — วาง YAML ในช่อง UI Schema</p>
      {:else}
        <KidoDeviceViewport
          uiYaml={active.ui}
          dataYaml={active.data}
          schemaYaml={active.schema}
          theme={useNes ? nesTheme : kidoDefaultTheme}
          styleAdapter={cssVarsStyleAdapter}
          preset="iphone-se"
        />
      {/if}
    </div>
  </div>
</div>

<style>
  .fe-device { display: flex; flex-direction: column; height: 100%; min-height: 0; min-width: 0; background: var(--fe-white); }
  .fe-device-bar { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 6px 10px; border-bottom: 1px solid var(--fe-line); font-size: 12px; }
  .fe-device-bar label { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
  .fe-device-bar label span { color: var(--fe-muted); }
  .fe-device-bar select { font: inherit; font-size: 12px; max-width: 280px; min-width: 0; padding: 3px 6px; }
  .fe-device-bar button { font: inherit; font-size: 12px; padding: 3px 9px; cursor: pointer; border: 1px solid var(--fe-line); border-radius: 6px; background: var(--fe-white); color: var(--fe-ink); }
  .fe-device-bar button.fe-on { background: var(--fe-blue); border-color: var(--fe-blue); color: var(--fe-white); }
  .fe-device-note { margin-left: auto; color: var(--fe-muted); font-size: 11px; }
  .fe-device-body { flex: 1; min-height: 0; display: flex; min-width: 0; }
  .fe-device-stage { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; }
  .fe-device-yaml { flex: 0 0 38%; min-width: 0; display: flex; flex-direction: column; border-right: 1px solid var(--fe-line); }
  .fe-device-ytabs { flex: none; display: flex; gap: 4px; padding: 4px 6px; }
  .fe-device-ytabs button { font: inherit; font-size: 12px; padding: 3px 8px; cursor: pointer; border: 1px solid var(--fe-line); border-radius: 5px; background: var(--fe-white); }
  .fe-device-ytabs button.fe-on { background: var(--fe-blue); color: var(--fe-white); border-color: var(--fe-blue); }
  .fe-device-yhost { flex: 1; min-height: 0; position: relative; }
  .fe-device-msg { margin: auto; padding: 16px; max-width: 520px; text-align: center; color: var(--fe-muted); font-size: 13px; }
  .fe-device-err { color: var(--fe-red); }
  @media (max-width: 999px) {
    .fe-device-bar select { max-width: 100%; flex: 1 1 160px; }
    .fe-device-bar label { flex: 1 1 200px; }
    .fe-device-note { display: none; }
    .fe-device-body.fe-device-split { flex-direction: column; }
    .fe-device-split .fe-device-yaml { flex: 0 0 40%; border-right: 0; border-bottom: 1px solid var(--fe-line); }
  }
</style>
