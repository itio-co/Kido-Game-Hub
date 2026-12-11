<script lang="ts">
  import { SettingsPage, type SettingsCategory, type SettingsMode } from '../src/modules/ui-controls';

  let {
    theme = 'house',
    width = 412,
    height = 640,
    categoryCount = 5,
    selected = null,
    forceMode = null,
    withActions = true,
    nested = false,
  }: {
    /** Theme token set (src/modules/theme); `none` = the fallback dark palette of :root. */
    theme?: 'console' | 'house' | 'case' | 'none';
    width?: number;
    height?: number;
    categoryCount?: number;
    selected?: string | null;
    forceMode?: SettingsMode | null;
    withActions?: boolean;
    nested?: boolean;
  } = $props();

  const ALL: SettingsCategory[] = [
    { id: 'look', icon: 'palette', title: 'หน้าตา', summary: 'จอคู่ในบ้าน · มาตรฐาน · กลาง' },
    { id: 'sound', icon: 'volume', title: 'เสียง', summary: 'ปิดอยู่' },
    { id: 'language', icon: 'globe', title: 'ภาษา', summary: 'ไทย' },
    { id: 'account', icon: 'user', title: 'บัญชี', summary: 'นักสืบ100 · เชื่อม LINE แล้ว' },
    { id: 'about', icon: 'info', title: 'เกี่ยวกับ', summary: 'v0.10.1' },
    { id: 'notify', icon: 'bell', title: 'การแจ้งเตือน', summary: 'เปิดอยู่' },
    { id: 'privacy', icon: 'shield', title: 'ความเป็นส่วนตัว', summary: 'ซ่อนชื่อบนลิงก์แชร์' },
    { id: 'game', title: 'การเล่น', summary: 'เมทรอนอม · ความยาก' },
    { id: 'storage', title: 'พื้นที่เก็บข้อมูล', summary: '12 MB' },
  ];
  const categories = $derived(ALL.slice(0, Math.max(1, Math.min(categoryCount, ALL.length))));
  let current = $state<string | null>(null);
  $effect(() => { current = selected; });
</script>

<div class="phone demo-frame" data-theme={theme === 'none' ? undefined : theme} style:width={`${width}px`} style:height={`${height}px`}>
  <div class="demo-sheet sheet">
    <SettingsPage
      title="ตั้งค่า"
      {categories}
      bind:selected={current}
      {forceMode}
      onClose={() => {}}
      closeLabel="ปิด"
      backLabel="กลับ"
      navLabel="หมวดการตั้งค่า"
      autofocus={false}
      actions={withActions ? god : undefined}
    >
      {#snippet detail(cat, sub)}
        {#if sub.id === 'connections'}
          <p>LINE: เชื่อมแล้ว</p>
          <p class="note">หน้าย่อยซ้อนในหมวดได้หลายชั้น ปุ่มลูกศรหรือ Escape ย้อนทีละชั้น</p>
          <button type="button" class="toggle" onclick={() => sub.push('unlink', 'ยกเลิกการเชื่อม')}>ยกเลิกการเชื่อม…</button>
        {:else if sub.id === 'unlink'}
          <p>ยืนยันการยกเลิกการเชื่อมบัญชี LINE?</p>
          <button type="button" class="toggle" onclick={() => sub.back()}>ย้อนกลับ</button>
        {:else}
          <p>{cat.summary}</p>
          <div class="row">
            <button type="button" class="choice on" aria-pressed="true">ตัวเลือก ก</button>
            <button type="button" class="choice" aria-pressed="false">ตัวเลือก ข</button>
          </div>
          <p class="note">เนื้อหาของหมวด «{cat.title}» ผู้ใช้คอนโทรลส่งมาเองผ่าน snippet</p>
          {#if nested && cat.id === 'account'}
            <button type="button" class="toggle" data-testid="demo-open-connections" onclick={() => sub.push('connections', 'การเชื่อมต่อ')}>การเชื่อมต่อ ›</button>
          {/if}
          {#each Array.from({ length: cat.id === 'about' ? 18 : 0 }) as _, i (i)}
            <p class="note">บรรทัดยาวเพื่อทดสอบการเลื่อน {i + 1}</p>
          {/each}
        {/if}
      {/snippet}
    </SettingsPage>
  </div>
</div>

{#snippet god()}
  <button type="button" class="demo-pill">GOD</button>
{/snippet}

<style>
  .demo-frame { position: relative; display: grid; place-items: center; max-width: none; max-height: none; background: var(--room-void, #1b1410); }
  .demo-sheet { width: calc(100% - 24px); height: calc(100% - 24px); max-height: none; padding: 14px; overflow: hidden; display: flex; flex-direction: column; }
  .demo-pill {
    min-height: 36px; border-radius: 999px; border: 1px solid var(--cyan); background: var(--accent); color: var(--accent-ink);
    font-weight: 800; letter-spacing: 0.06em; padding: 6px 12px;
  }
  .row { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 12px; }
</style>
