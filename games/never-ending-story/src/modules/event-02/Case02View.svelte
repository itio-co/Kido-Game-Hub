<script lang="ts">
  /** Case 02 «ลิ้นชักหมายเลข 7» (EVENT-0002), God-only behind feature:case-02. One linear run of GDP section 6. */
  import { assetUrl } from '../../lib/assetUrl.ts';
  import { appStorage } from '../../lib/deployment';
  import { StirfryGrandmaStage } from '../stirfry-grandma';
  import { KnotUntangleStage } from '../knot-untangle';
  import { LanternShadowStage } from '../lantern-shadow';
  import { ConnectingStarStage, puzzleById, BOARD } from '../connecting-star';
  import { SAVE_KEY, STEPS, ZODIAC, clockAngles, codeMatches, collectionProgress, newRun, nextStep, readSave, starId, unitDigit, zodiacOf, type Case02Save, type Step } from './code.ts';

  let { onExit }: { onExit: () => void } = $props();

  const img = (name: string) => assetUrl('img/case02/' + name);
  const old = (name: string) => assetUrl('img/' + name);
  const seed = () => (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;

  let save = $state<Case02Save>(load());
  function load(): Case02Save {
    const s = readSave(appStorage.getItem(SAVE_KEY));
    return s && s.step !== 'done' ? s : newRun(seed(), s);
  }
  function persist() { try { appStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } }
  function go(step: Step) { save.step = step; persist(); }
  function next() { go(nextStep(save.step)); }
  function replay() { save = newRun(seed(), save); persist(); }

  const z = $derived(zodiacOf(save.round.zodiac));
  const star = $derived(starId(z.month));
  let dial = $state([0, 0, 0]);
  let dialMsg = $state('');
  let socketTried = $state(false);
  let showTracker = $state(false);

  type Line = { who: string; text: string };
  type Beat = { bg: string; lines: Line[]; hud: string; next?: string; dim?: boolean; sepia?: boolean };
  const beats = $derived<Partial<Record<Step, Beat>>>({
    opening: { bg: old('cutscene-01-p2.jpg'), hud: 'การ์ตูนเปิด · เย็นวันศุกร์', lines: [{ who: 'หนู', text: 'หนูหิวแล้ว อยากกินของโปรด' }, { who: 'แม่', text: 'งั้นก็ต้องไปช่วยย่าทำนะ' }], next: 'เข้าบ้าน' },
    'grandma-ask': { bg: old('kitchen-wide.jpg'), hud: 'ครัว · ตอนเย็น', lines: [{ who: 'ย่ามะลิ', text: 'จะกินข้าวผัดไข่ใช่ไหมจ๊ะ ขึ้นไปหยิบสมุดสูตรที่ห้องทำงานของปู่ชั้น 2 ให้ย่าหน่อย' }], next: 'ขึ้นไปห้องทำงาน' },
    'study-shelf': { bg: old('study-wide.jpg'), hud: 'ห้องทำงานชั้น 2 · มุมหนังสือ', lines: [{ who: 'หนู', text: 'ชั้นหนังสือเต็มเลย สมุดสูตรน่าจะอยู่ตรงนี้' }], next: 'แตะชั้นหนังสือ' },
    'disc-front': { bg: img('04-star-disc-front.webp'), hud: 'ได้สมุดสูตร · แผ่นหมุนดาวหล่นลงมา', lines: [{ who: 'หนู', text: 'ได้สมุดสูตรแล้ว… อ้าว มีแผ่นอะไรหล่นมาด้วย' }], next: 'พลิกดูด้านหลัง' },
    'disc-back': { bg: img('05-star-disc-back.webp'), hud: 'แผ่นหมุนดาวของปู่ · ด้านหลัง', lines: [], next: 'เก็บใส่กระเป๋า' },
    cabinet: { bg: img('03-cabinet-12-drawers.webp'), hud: 'ตู้เอกสาร 12 ชั้นของปู่', lines: [{ who: 'หนู', text: 'ลิ้นชักหมายเลข 7 มีแป้นรหัสกับเบ้ารูปดาว' }], next: 'ลองเปิดลิ้นชัก 7' },
    'drawer-try': { bg: img('03-cabinet-12-drawers.webp'), hud: 'ลิ้นชัก 7 ยังเปิดไม่ได้', lines: [{ who: 'หนู', text: 'ล็อกอยู่ ต้องมีเลขสามตัว แล้วก็ดาวหนึ่งดวง' }], next: 'เอาสูตรไปให้ย่า' },
    'grandma-recipe': { bg: old('kitchen-wide.jpg'), hud: 'ครัว · ย่าดูแผ่นหมุนดาว', lines: [{ who: 'ย่ามะลิ', text: 'แผ่นของปู่นี่นา… ผัดข้าวกับย่าให้ชนะก่อน แล้วย่าจะใบ้ให้' }], next: 'ผัดกับย่า' },
    'recipe-card': { bg: img('09-recipe-book-and-notebook.webp'), hud: 'การ์ดสูตร · หลักที่ 1', lines: [{ who: 'ย่ามะลิ', text: 'เก่งมากจ้ะ ลองดูเลขหน้าของเมนูโปรดของเราในสมุดสูตรสิ' }, { who: 'ย่ามะลิ', text: 'แล้วหนังสือ «จานอร่อยจากปู่ย่า สูตรโบราณ 100 ปี» เล่มนี้ ย่าให้หนูนะ' }], next: 'ไปกินข้าว' },
    dinner: { bg: old('kitchen-wide.jpg'), hud: 'คัตซีน · ครอบครัวกินข้าวผัดไข่ด้วยกัน', lines: [{ who: 'ลุงเมฆ', text: 'อ้าว หลานมาแล้ว ข้าวผัดไข่ฝีมือหลานอร่อยนะเนี่ย' }, { who: 'แม่', text: 'กินเสร็จแล้วแยกย้ายกันไปพักนะ' }], next: 'ค่ำลง…' },
    'night-sound': { bg: img('11-garden-porch-night.webp'), dim: true, hud: 'ค่ำ · มีเสียงดังจากชานบ้าน', lines: [{ who: 'เสียง', text: 'ก๊อก… ก๊อก… ก๊อก…' }], next: 'ออกไปชานกับลุงเมฆ' },
    'porch-mek': { bg: img('06-lantern.webp'), hud: 'ชานบ้าน · โคมไม้ของปู่แกว่งกระแทกเสา', lines: [{ who: 'ลุงเมฆ', text: 'เมื่อคืนย่าสะดุดเชือกโคมจนหลุด เชือกเลยหย่อน โคมแกว่งไปชนเสา ไม่ใช่ผีหรอก' }, { who: 'ลุงเมฆ', text: 'ช่วยลุงคลายเชือกแล้วคล้องเข้าตะขอหน่อยนะ' }], next: 'แก้เชือก' },
    'lantern-lit': { bg: img('06-lantern.webp'), hud: 'โคมหยุดแกว่ง เสียงหาย โคมติดไฟอีกครั้ง', lines: [{ who: 'ลุงเมฆ', text: 'หน้าโคมมีช่องเสียบนะ ปู่ทำไว้รับแผ่นอะไรสักอย่าง' }], next: 'เสียบแผ่นหมุนดาว' },
    'disc-insert': { bg: img('06-lantern.webp'), hud: 'เสียบแผ่นหมุนดาวเข้าหน้าโคม', lines: [{ who: 'หนู', text: 'พอดีเลย! ลองหมุนให้เงาบนผนังเป็นรูปดู' }], next: 'หมุนแผ่น (เงาโคม)' },
    'memory-1': { bg: img('11-garden-porch-night.webp'), dim: true, hud: 'เงาบนผนังเป็นรูปกลุ่มดาวราศี', lines: [{ who: 'หนู', text: 'เงาจุดบนผนังเป็นรูปกลุ่มดาว! ราศีนี้ตรงกับเดือนไหนนะ…' }], next: 'มองเงานาน ๆ…' },
    'memory-2': { bg: img('s34-memory.webp'), sepia: true, hud: 'ความทรงจำ · ปู่ตอนหนุ่มกับย่าบนชานนี้', lines: [], next: 'กลับสู่ปัจจุบัน' },
    telescope: { bg: img('11-garden-porch-night.webp'), hud: 'ชานบ้าน · ลุงเมฆ', lines: [{ who: 'ลุงเมฆ', text: 'กล้องส่องดาวของปู่อยู่ในห้องลุง หลานไปหยิบมาสิ ลุงรออยู่ตรงนี้' }, { who: 'หนู', text: '(ไปห้องลุงคนเดียว หยิบกล้อง แล้วกลับมาที่ชาน)' }], next: 'กลับมาที่ชาน' },
    chair: { bg: img('07-porch-lounge-chair.webp'), hud: 'นอนเก้าอี้บนชาน มองดาว', lines: [{ who: 'หนู', text: 'ลองหาราศีเดียวกับเงาโคมบนฟ้าดีกว่า' }], next: 'โยงดาว' },
    'star-get': { bg: img('08-star-z08.webp'), hud: 'ได้ดาวดวงจริงมาเก็บ!', lines: [{ who: 'หนู', text: 'ดาวเรืองแสงดวงเล็ก ๆ มีรูปราศีอยู่ข้างใน' }], next: 'กลับห้องทำงาน' },
    'study-night': { bg: old('study-wide.jpg'), dim: true, hud: 'ห้องทำงานชั้น 2 · ตอนค่ำ', lines: [{ who: 'หนู', text: '«เวลาที่ไม่เคยเดินต่อ ซ่อนอยู่ข้างหลังคนสองคน»… รูปบนโต๊ะนั่นไง' }], next: 'ดูรูปบนโต๊ะ' },
    photo: { bg: img('10-framed-photo-desk-nohands.webp'), hud: 'รูปถ่ายเก่าของปู่กับย่า · หลักที่ 3', lines: [], next: 'ไปที่ลิ้นชัก 7' },
    'drawer-open': { bg: img('09-recipe-book-and-notebook.webp'), hud: 'ลิ้นชัก 7 เปิดแล้ว · สมุดคืนเงาของปู่', lines: [{ who: 'หนู', text: 'สมุดของปู่… แล้วดาวก็หลุดจากเบ้ากลับมาที่หนู' }], next: 'ดูชุดสะสม' },
  });
  const beat = $derived(beats[save.step]);

  function advance() {
    const s = save.step;
    if (s === 'recipe-card') save.tracker.page = true;
    if (s === 'star-get') { save.tracker.zodiac = true; save.tracker.star = true; if (!save.stars.includes(star)) save.stars = [...save.stars, star]; }
    if (s === 'photo') save.tracker.hour = true;
    next();
  }
  function won(ok: boolean) { if (ok) next(); }
  function tryDial() {
    if (codeMatches(save.round, dial)) { dialMsg = ''; next(); }
    else dialMsg = 'ยังไม่ถูก ลองดูตัวติดตามในสมุดคดีอีกที';
  }
  function insertStar() { socketTried = true; next(); }
  function finish() { save.cleared += 1; go('done'); }

  /** Zodiac shadow dots: the connecting-star constellation of this round, scaled to the wall. */
  const shadow = $derived(puzzleById(z.id).stars.map(([x, y]) => ({ x: (x / BOARD) * 100, y: (y / BOARD) * 100 })));
  const hands = $derived(clockAngles(save.round.hour));
  const coll = $derived(collectionProgress(save.stars));
  const full = (v: number) => String(v);
  const isGame = $derived(['stirfry', 'knot', 'lantern', 'connecting-star'].includes(save.step));
</script>

<section class="c2" data-testid="case02" data-step={save.step}>
  {#if isGame}
    <div class="c2-game">
      {#if save.step === 'stirfry'}<StirfryGrandmaStage theme="lab" onResult={(r) => won(r.won)} onExit={() => go('grandma-recipe')} />
      {:else if save.step === 'knot'}<KnotUntangleStage theme="lab" onResult={(r) => won(r.won)} onExit={() => go('porch-mek')} />
      {:else if save.step === 'lantern'}<LanternShadowStage theme="lab" onResult={(r) => won(r.won)} onExit={() => go('disc-insert')} />
      {:else}<ConnectingStarStage theme={'case02-' + z.id} onResult={(r) => won(r.won)} onExit={() => go('chair')} />{/if}
      <button class="c2-skip" data-testid="case02-skip" onclick={next}>ข้ามด่าน (God)</button>
    </div>
  {:else}
    <div class="c2-plate" class:dim={beat?.dim} class:sepia={beat?.sepia}>
      {#if save.step === 'dial' || save.step === 'socket'}
        <img src={img('s14-drawer7.webp')} alt="" />
      {:else if save.step === 'collection' || save.step === 'done'}
        <img src={img('03-cabinet-12-drawers.webp')} alt="" />
      {:else if beat}<img src={beat.bg} alt="" />{/if}

      {#if save.step === 'disc-back'}
        <div class="c2-note" data-testid="case02-riddle">
          <p>«สามเลขซ่อนอยู่ในบ้าน ดาวหนึ่งดวงซ่อนอยู่บนฟ้า ครบเมื่อไหร่ลิ้นชักหมายเลข 7 จะเปิด»</p>
          <p>«เวลาที่ไม่เคยเดินต่อ ซ่อนอยู่ข้างหลังคนสองคน»</p>
          <p class="hand">ใช้แค่หลักหน่วย</p>
        </div>
      {/if}
      {#if save.step === 'recipe-card'}
        <div class="c2-card" data-testid="case02-recipe">การ์ดสูตร · ข้าวผัดไข่ <b>หน้า {save.round.page}</b></div>
      {/if}
      {#if save.step === 'memory-1'}
        <div class="c2-wall" data-testid="case02-shadow">
          {#each shadow as d}<i style="left:{d.x}%;top:{d.y}%"></i>{/each}
        </div>
      {/if}
      {#if save.step === 'star-get' && z.month !== 8}
        <span class="c2-glyph" data-testid="case02-glyph">{z.glyph}</span>
      {/if}
      {#if save.step === 'photo'}
        <svg class="c2-clock" viewBox="-50 -50 100 100" data-testid="case02-clock" data-hour={save.round.hour}>
          <line x1="0" y1="0" x2="0" y2="-26" transform="rotate({hands.hour})" />
          <line class="min" x1="0" y1="0" x2="0" y2="-38" transform="rotate({hands.minute})" />
          <circle r="3" />
        </svg>
      {/if}
    </div>

    <header class="c2-hud"><button class="c2-x" onclick={onExit} aria-label="ออกจากคดี">←</button><span>{beat?.hud ?? 'ลิ้นชักหมายเลข 7'}</span><button class="c2-book" data-testid="case02-tracker-btn" onclick={() => (showTracker = !showTracker)}>สมุดคดี</button></header>

    {#if showTracker}
      <div class="c2-tracker" data-testid="case02-tracker">
        <h3>ตัวติดตาม · ลิ้นชัก 7</h3>
        <ol>
          <li>หลักที่ 1 · เลขหน้าเมนูโปรด {#if save.tracker.page}<b>{#if save.round.page >= 10}<span class="dim">1</span>{/if}<mark>{unitDigit(save.round.page)}</mark></b>{:else}—{/if}</li>
          <li>หลักที่ 2 · ราศีจากเงาโคม {#if save.tracker.zodiac}<b>{#if save.round.zodiac >= 10}<span class="dim">1</span>{/if}<mark>{unitDigit(save.round.zodiac)}</mark></b>{:else}—{/if}</li>
          <li>หลักที่ 3 · นาฬิกาในรูป {#if save.tracker.hour}<b>{#if save.round.hour >= 10}<span class="dim">1</span>{/if}<mark>{unitDigit(save.round.hour)}</mark></b>{:else}—{/if}</li>
          <li>ดาว {#if save.tracker.star}<b>{z.glyph} {star}</b>{:else}—{/if}</li>
        </ol>
      </div>
    {/if}

    <footer class="c2-panel">
      {#if beat}
        {#each beat.lines as l}<p class="c2-line"><b>{l.who}</b> {l.text}</p>{/each}
        <button class="c2-next" data-testid="case02-next" onclick={advance}>{beat.next ?? 'ต่อไป'}</button>
      {:else if save.step === 'dial'}
        <p class="c2-line">หมุนแป้นรหัส 3 หลักของลิ้นชัก 7</p>
        <div class="c2-dial" data-testid="case02-dial">
          {#each dial as d, i}
            <div class="wheel"><button onclick={() => (dial[i] = (d + 1) % 10)} aria-label="เพิ่ม">▲</button><output data-testid={'case02-wheel-' + i}>{d}</output><button onclick={() => (dial[i] = (d + 9) % 10)} aria-label="ลด">▼</button></div>
          {/each}
        </div>
        {#if dialMsg}<p class="c2-warn">{dialMsg}</p>{/if}
        <button class="c2-next" data-testid="case02-dial-try" onclick={tryDial}>ลองเปิด</button>
      {:else if save.step === 'socket'}
        <p class="c2-line">รหัสถูกแล้ว! เสียบดาว {z.glyph} ลงเบ้ารูปดาว</p>
        <button class="c2-next" data-testid="case02-socket" onclick={insertStar}>เสียบดาว</button>
      {:else if save.step === 'collection'}
        <div class="c2-coll" data-testid="case02-collection">
          <h3>Collect Zodiac Stars · {coll.have}/12</h3>
          <div class="grid">{#each coll.slots as s, i}<span class:own={s.owned} title={s.id}>{s.owned ? ZODIAC[i]!.glyph : '·'}</span>{/each}</div>
        </div>
        <button class="c2-next" data-testid="case02-finish" onclick={finish}>จบคดี 02</button>
      {:else if save.step === 'done'}
        <p class="c2-line">ปิดคดีแล้ว! เล่นซ้ำจะได้รหัสและราศีใหม่ เพื่อสะสมดาวให้ครบ 12 ดวง</p>
        <button class="c2-next" data-testid="case02-replay" onclick={replay}>เล่นอีกรอบ</button>
        <button class="c2-next ghost" onclick={onExit}>กลับ</button>
      {/if}
    </footer>
  {/if}
</section>

<style>
  .c2 { position: absolute; inset: 0; z-index: 40; background: var(--hud); color: var(--on-image); display: flex; flex-direction: column; overflow: hidden; }
  .c2-plate { position: absolute; inset: 0; }
  .c2-plate > img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .c2-plate.dim > img { filter: brightness(0.55) saturate(0.8) hue-rotate(-10deg); }
  .c2-plate.sepia > img { filter: sepia(0.85) brightness(0.9); }
  .c2-hud { position: relative; z-index: 2; display: flex; gap: 8px; align-items: center; padding: 10px 12px; background: linear-gradient(var(--on-image-scrim), transparent); font-weight: 700; }
  .c2-hud span { flex: 1; }
  .c2-x, .c2-book { border: 0; border-radius: 999px; padding: 6px 12px; background: var(--chip); color: inherit; font: inherit; }
  .c2-panel { position: absolute; left: 0; right: 0; bottom: 0; z-index: 2; padding: 14px 14px 20px; background: linear-gradient(transparent, var(--on-image-scrim) 30%); display: flex; flex-direction: column; gap: 8px; }
  .c2-line { margin: 0; background: var(--paper); color: var(--ink); border-radius: 14px; padding: 10px 12px; }
  .c2-next { align-self: stretch; border: 0; border-radius: 14px; padding: 12px; background: var(--accent); color: var(--ink); font: inherit; font-weight: 800; }
  .c2-next.ghost { background: var(--chip); color: inherit; }
  .c2-note { position: absolute; left: 12%; right: 12%; top: 58%; background: var(--paper); color: var(--ink); border-radius: 12px; padding: 10px 12px; font-size: 0.92em; }
  .c2-note p { margin: 0 0 6px; }
  .c2-note .hand { font-style: italic; text-align: right; color: var(--accent-ink); }
  .c2-card { position: absolute; left: 15%; right: 15%; top: 18%; background: var(--paper); color: var(--ink); border-radius: 12px; padding: 12px; text-align: center; font-size: 1.1em; box-shadow: 0 6px 20px var(--on-image-scrim); }
  .c2-wall { position: absolute; left: 20%; right: 20%; top: 12%; aspect-ratio: 1; }
  .c2-wall i { position: absolute; width: 10px; height: 10px; margin: -5px; border-radius: 50%; background: var(--lshadow-ink); box-shadow: 0 0 6px var(--lshadow-ink); }
  .c2-glyph { position: absolute; left: 50.7%; top: 48.8%; transform: translate(-50%, -50%); width: 26%; aspect-ratio: 1; display: grid; place-items: center; border-radius: 50%; background: radial-gradient(var(--coin) 55%, transparent 72%); color: var(--coin-ink); font-size: 4.2rem; text-shadow: 0 0 12px var(--coin); }
  .c2-clock { position: absolute; left: 71.9%; top: 42.7%; width: 11.5%; transform: translate(-50%, -50%); overflow: visible; }
  .c2-clock line { stroke: var(--ink); stroke-width: 5; stroke-linecap: round; }
  .c2-clock line.min { stroke-width: 3.5; }
  .c2-clock circle { fill: var(--ink); }
  .c2-tracker { position: absolute; z-index: 3; top: 54px; right: 10px; left: 10px; background: var(--paper); color: var(--ink); border-radius: 14px; padding: 10px 14px; }
  .c2-tracker h3 { margin: 0 0 6px; font-size: 1em; }
  .c2-tracker ol { margin: 0; padding-left: 1.2em; }
  .c2-tracker mark { background: var(--accent); border-radius: 4px; padding: 0 3px; }
  .c2-tracker .dim { opacity: 0.45; }
  .c2-dial { display: flex; justify-content: center; gap: 12px; }
  .c2-dial .wheel { display: flex; flex-direction: column; align-items: center; background: var(--ink); border-radius: 12px; padding: 4px 8px; }
  .c2-dial button { border: 0; background: none; color: var(--accent); font-size: 1.2em; }
  .c2-dial output { font-size: 2em; font-weight: 800; min-width: 1.2em; text-align: center; }
  .c2-warn { margin: 0; color: var(--danger); }
  .c2-coll { background: var(--cstar-sky); border-radius: 14px; padding: 12px; }
  .c2-coll h3 { margin: 0 0 8px; }
  .c2-coll .grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
  .c2-coll .grid span { aspect-ratio: 1; display: grid; place-items: center; border-radius: 10px; background: var(--chip); font-size: 1.4em; }
  .c2-coll .grid span.own { background: var(--accent); color: var(--ink); }
  .c2-game { position: absolute; inset: 0; }
  .c2-skip { position: absolute; z-index: 60; top: 8px; left: 50%; transform: translateX(-50%); border: 0; border-radius: 999px; padding: 4px 10px; background: var(--accent); color: var(--ink); font: inherit; font-size: 0.8em; }
</style>
