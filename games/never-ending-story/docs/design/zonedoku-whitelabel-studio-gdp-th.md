---
id: (ยังไม่มีเลข — GDP ฉบับนี้อยู่ใน Kido-Game-Hub เพื่อรีวิวใน PR ถ้าจะลงทะเบียนเป็น GDP ให้ย้ายไป itio-co/nes-gdp-feature และใช้เลข PR ของ repo นั้นเป็น FEATURE-NNNN)
title: zonedoku และ White-Label God Studio — แยกเอนจินเชิงความหมายออกจากสกิน Meawdoku และให้ God of Meawdoku ทำเกมเวอร์ชันของตัวเอง
title_en: zonedoku + White-Label God Studio
type: system
status: proposed
superseded_by:
modules: [meawdoku, zonedoku, theme, profile, rules, kido-ui-bridge, flow-editor, god, policy, share, minigame-core, event-core, case-flow]
gdd_modules: [meawdoku]
source_wish_ids: []
target_version:
author: "Grok Bot (draft from owner requests t1379u, t1380u, t1382u, t1383u; owner decisions: semantic name zonedoku, zonedoku as core module with meawdoku as skin, player access by direct slug and Flow Editor binding, spec first then split after the v0.13.2 Meawdoku PRs)"
created: 2026-12-25T10:30:00+07:00
seed_rev: 1
uses: [GAME-0014]
used_by: []
pr_url:
kido_story: https://gitlab.com/itio-io/kido-brain/-/tree/never-ending-story/never-ending-story/202612/20261225031320_nes-meawdoku-whitelabel-studio
kido_impl:
---

# zonedoku และ White-Label God Studio

| ฟิลด์ | ค่า |
|---|---|
| ประเภท | ระบบ (`system`) — สถาปัตยกรรมโมดูล ระบบตั้งค่า white-label หน้าแอดมิน และทางเข้าของผู้เล่น ข้ามหลายโมดูล |
| สถานะ | `proposed` — ร่างแรกให้เจ้าของรีวิวใน PR ยังไม่เปลี่ยนสถานะ |
| วันที่ | 25 ธันวาคม 2026 (revision 1) |
| ฐานโค้ดที่ตรวจ | `origin/main` `4db90aae` (แอป 0.13.1, `meawdoku` 0.1.1) และดูไฟล์ใน PR ที่เปิดอยู่ #175, #176, #177 |
| รหัสที่เสนอ | โมดูลหลัก `zonedoku` ที่ `src/modules/zonedoku/` · สกินต้นแบบ `meawdoku` ที่ `src/modules/meawdoku/` · โมดูลตั้งค่าและหน้าสตูดิโอตามข้อ 9 และข้อ 11 |
| Story | [`nes-meawdoku-whitelabel-studio`](https://gitlab.com/itio-io/kido-brain/-/tree/never-ending-story/never-ending-story/202612/20261225031320_nes-meawdoku-whitelabel-studio) |
| ขอบเขต PR นี้ | เอกสารอย่างเดียว (เฟส 0) ไม่แก้โค้ดที่รันจริง ไม่ bump เวอร์ชันโมดูล จึงไม่ชนกับ PR ของ Meawdoku ที่รอรวมใน v0.13.2 |

## มติที่เจ้าของตัดสินแล้ว

| ข้อ | มติ | ที่มา |
|---|---|---|
| 1 | ชื่อเชิงความหมายของเอนจินคือ **`zonedoku`** ส่วน **Meawdoku** เป็นสกินต้นแบบตัวแรกบนเอนจินนี้ | t1380u |
| 2 | ทำ `zonedoku` เป็น **โมดูลหลัก** และให้ `meawdoku` ใช้ `zonedoku` เป็นฐาน | t1382u |
| 3 | ผู้เล่นเข้าเวอร์ชัน white-label ได้ **ทั้งสองทาง**: ลิงก์ตรง/slug ของแต่ละเวอร์ชัน และผูกเป็นโหนดใน Flow Editor | t1381s7629 |
| 4 | **เขียนสเปก/GDP ไว้ก่อน** แล้วค่อยแยกโมดูลหลังรวม PR ชุด Meawdoku รอบนี้ | t1382s7634 |
| 5 | หน้าแอดมินให้ God ปรับ theme, custom profile, ภาพเบื้องหลังเบาะ และ background ทั้งเกมได้ โดยใช้ **Kido UI Editor + Flow Editor** | t1379u |
| 6 | **แต่ละเกมมี Landing / Lobby ของตัวเอง** และออกจากการเล่นแต่ละด่านต้องกลับมาที่ Lobby ของเกมนั้น | t1383u |

---

## 1. แนวคิด / Pitch

Meawdoku เป็นปริศนาวางตัวหนึ่งตัวต่อแถว คอลัมน์ และพื้นที่สี (GAME-0014) ตอนนี้ทุกอย่างอยู่ในโมดูล `meawdoku` ทั้งกติกา ตัวสร้างกระดาน หน้าจอ และหน้าตาแบบน้องแมว เจ้าของอยากใช้ Meawdoku เป็น **ต้นแบบ white-label** ให้ **God of Meawdoku** (และ God ของ white-label อื่นในอนาคต) สร้างเกมเวอร์ชันของตัวเองในหน้าแอดมินได้ โดยเปลี่ยนชุดสี พื้นผิวเบาะ พื้นหลังทั้งเกม โปรไฟล์การเล่น และข้อความ โดยไม่ต้องแก้โค้ด

ข้อเสนอนี้แยกสองชั้น:

- **`zonedoku`** คือเอนจินและเปลือกเกม (shell) ที่เรียกทุกชิ้นด้วยชื่อเชิงความหมาย: `token` (ตัวที่วาง), `tile` (ช่อง/เบาะ), `mark` (เครื่องหมายตัดออก), `life` (ชีวิต), `frame` (กรอบกระดาน), `backdrop` (พื้นหลังทั้งเกม), `lobby` (หน้าแรกของเกม)
- **สกิน (skin)** คือชุดค่าที่ใส่ลงในช่องเหล่านั้น `meawdoku` คือสกินแมว/เบาะ/X/ปลาทู/ถาดไม้ พร้อมข้อความไทย-อังกฤษของ Meawdoku ส่วนเวอร์ชันที่ God สร้างในแอดมินคือ **variant** ซึ่งเป็นข้อมูล (ไม่ใช่โค้ด) ที่ชี้ไปสกินฐานแล้วทับบางส่วน

## 2. แฟนตาซี

- **ผู้เล่น:** เปิดเกมแล้วเจอหน้า Lobby ของเกมนั้นเอง มีชื่อเกม ตัวนำ และบรรยากาศตามเวอร์ชันที่เปิด เล่นจบหรือออกจากด่านก็กลับมาที่ Lobby เดิม เลือกด่านต่อได้ทันที
- **God of Meawdoku:** เหมือนเจ้าของสตูดิโอเล็กๆ เลือกสกินตั้งต้น เปลี่ยนสีเบาะ อัปโหลดลายผ้าและพื้นหลัง ตั้งความยากและคะแนน ลองเล่นในหน้าตัวอย่าง แล้วเผยแพร่เป็นลิงก์ของตัวเอง หรือเอาไปผูกกับฉากในเรื่อง

## 3. สภาพปัจจุบัน (ตรวจจากไฟล์จริงบน `4db90aae`)

| ส่วน | สภาพตอนนี้ | ผลต่อข้อเสนอ |
|---|---|---|
| `src/modules/meawdoku/` | ไฟล์เอนจิน `engine.ts`, `logic.ts`, `solver.ts`, `generator.ts`, `boards.ts`, `boardPack.generated.ts`, `rng.ts`, `hintEngine.ts`, `game.ts`, `ruleSets.ts`, `profiles.ts`, `events.ts` อยู่รวมกับหน้าจอ `MeawdokuStage.svelte` (993 บรรทัด), `MeawdokuLab.svelte`, `sfx.ts`, `motion.ts`, `assets/platu-opt-2-clean.webp` | เฟส 1 ย้ายไฟล์เอนจินไป `zonedoku` และแยกส่วนหน้าตาออกจาก `MeawdokuStage.svelte` |
| ชื่อในโค้ด | ใช้คำว่าแมวในชื่อฟังก์ชันและชนิด เช่น `placeCat`, `placeCats`, `Cats`, `setMode(r, 'cat')`, `HintAction = 'place_cat'` | เปลี่ยนเป็นชื่อเชิงความหมายใน `zonedoku` ได้โดยไม่เปลี่ยนพฤติกรรม (ชื่อภายใน ไม่กระทบเซฟ) |
| สีพื้นที่ | โทเคน `--mwd-c0..c9` ใน `theme/themes.css` (เจ้าของสีทั้งหมดคือโมดูล `theme`) และ `CUSHION` ใน `MeawdokuStage.svelte` อ่าน `var(--mwd-cN)` · ชื่อสีในคำใบ้อยู่ที่ `COLOR_NAMES` ใน `hintEngine.ts` | PR #177 เพิ่ม `regionColors.ts` (จัดสีเพื่อนบ้านตามระยะห่างสี) และเปลี่ยนชุดสีเป็นชุด A เฟส 1 ต้องย้ายตามหลัง PR นี้ |
| โปรไฟล์ | `profiles.ts` ลงทะเบียน `ns: 'lab', id: 'meawdoku'` มี `meawdoku-easy/normal/hard` ฟิลด์ `lives`, `controls`, `timer`, `autoX`, `regionHighlight`, `regionPatterns`, `showRegionBorders`, `undo`, `maxHints`, `animations`, `sound`, `haptics` · โมดูล `profile` รับเฉพาะฟิลด์ชนิด number, enum, boolean | PR #176 เพิ่ม `timeBonus` (`none` / `speed-tiers` / `smooth-decay`, ค่าเริ่มต้น ง่าย none · กลาง speed-tiers · ยาก smooth-decay) · สีและรูปภาพเก็บในโปรไฟล์ไม่ได้ จึงต้องมีที่เก็บ variant แยก (ข้อ 9) |
| ขนาดกระดาน | ผูกกับระดับ: ง่าย 6×6, กลาง 8×8, ยาก 10×10 (`SIZE` ใน `generator.ts`) ไม่อยู่ในโปรไฟล์ | `minRegionSize` (ง่าย 1 / กลาง 2 / ยาก 3) กำลังทำเป็น policy ของตัวสร้างกระดานในอีกงานหนึ่ง ให้ถือเป็นส่วนของโปรไฟล์/นโยบายกระดานใน `zonedoku` เมื่อรวมแล้ว |
| ทางเข้า | เกมทดลอง `tags.isLab: true` เปิดที่ `#/play/meawdoku` ผ่าน `src/lib/labGames.ts` (`loadLab` ต้องผ่าน `lab:view`) GOD เท่านั้น · `App.svelte` ส่งผู้ที่ไม่ใช่ GOD ที่เปิด deep link ของแล็บกลับไปมุมฝึกเล่น | ลิงก์ white-label สำหรับผู้เล่นต้องเป็น route ใหม่ที่ไม่อยู่ใต้กติกาแล็บ (ข้อ 10) |
| หน้าแรกของเกม | `MeawdokuStage.svelte` มี `phase = 'intro'`: การ์ดวิธีเล่น เลือกระดับ เลือกโปรไฟล์ บรรทัดสรุปกติกา ปุ่มเล่นต่อ วิธีเล่น บทสอน และเริ่ม | ใช้เป็นฐานของ Lobby ได้ แต่ยังไม่มีหัวแบรนด์ และยังไม่ใช่ที่ที่ปุ่มออกกลับมา |
| การออกจากเกม | ปุ่มปิดของ `LabHeader` และปุ่ม «ปิด» ในหน้าผล (`mwd-close` → `onExit`) เรียก `onClose` ของ `MeawdokuLab` ซึ่งคือ `leaveLab()` ใน `App.svelte` กลับไปมุมฝึกเล่นหรือห้องผู้เล่น · ปุ่มย้อนกลับของแถบบนแอปก็เรียก `leaveLab()` | **ยังไม่ตรงมติข้อ 6**: ออกจากด่านแล้วหลุดออกจากเกมไปเลย ต้องแก้ให้กลับ Lobby ก่อน (ข้อ 7) |
| การแชร์ | `share/DESIGN-share-every-game.md`: เกมแล็บที่ไม่มีรอบที่ยืนยันแล้วจะแชร์ลิงก์เชิญ `?invite=<code>` และลิงก์แล็บไม่ใส่ `#/play/<lab-id>` · `main.ts` เก็บ `?invite=` แล้วลบออกจากแถบที่อยู่ | อธิบายอาการลิงก์แชร์ Meawdoku ที่กลายเป็น `?invite=` (story `nes-meawdoku-share-challenge-link`) · ลิงก์ white-label ต้องไม่พึ่ง `?invite=` |
| ลิงก์เกม | hash route แบบอ่านได้ เช่น `#/challenge/<game>/<difficulty>/<seed>`, `#/play/quiz-dash?deck=…&diff=…` · `share/contract.ts` มี `ShareSettingV1` และ `playHash(setting)` ต่อเกม | ใช้รูปแบบ hash route เดียวกันสำหรับ slug (ข้อ 10) |
| Kido UI | `kido-ui-bridge` 0.1.2 ต่อ `@itio/kido-ui` เข้ากับ NES วาดหน้าจอจาก `.ui.yaml` + `.schema.yaml` ด้วย `NesKidoRenderer` และลงทะเบียนคอมโพเนนต์ NES เพิ่ม (`nes-case-header`, `nes-stat-strip`, `nes-evidence-card`, `nes-action-bar`, `nes-textarea`, `nes-image-annotator`, …) หลังแฟล็ก `feature:kido-ui-screens` · หน้าจริงที่ใช้แล้ว: `#/playgrounds` และแฟ้มคดีผู้เล่น | หน้าสตูดิโอเขียนเป็นเอกสาร Kido UI ได้ |
| Kido UI Editor | `@itio/kido-ui/editor` มี `KidoEditorEngine` จัดการชุดเอกสาร `{ uiSchema, data, dataSchema }` และ `KidoUiEditor` (ใช้อยู่ใน `playgrounds/kido-ui`) | ใช้แก้หน้าจอสตูดิโอและฟอร์ม variant แบบประกาศได้ (ข้อ 11) |
| Flow Editor | `flow-editor` 0.1.7 ที่ `/never/editor` (God, `admin:access` + `feature:flow-editor`) อ่านไฟล์คดี YAML-LD · ขั้น `kind: minigame` อ้าง `minigame: <id>` และ `minigames[]` มี `inputs{difficulty, theme}` · `GAME_SCHEMA` ของไฟล์ `nes-minigame/*` ยังเป็นตัวตั้งต้นและ editor ยังไม่เปิดไฟล์เหล่านั้น · การบันทึกเป็น PR ของ GitHub ต่อ God | การผูก variant ต้องเพิ่มฟิลด์ในขั้นมินิเกม/รายการ `minigames[]` และเพิ่มในฟอร์มของ editor (ข้อ 10.3) |
| สิทธิ์ | บทบาท `player < beta_player < god < super_god < a_god` · กลุ่ม `<domain>:read/write/admin` โดย write แบบมี scope เรียกว่า «GOD of X» แต่ scope ตอนนี้เป็นรหัส GDP เท่านั้น · `flow-editor/permission.ts` รวมสิทธิ์แก้คดีไว้ที่ `canEditCases` รอ God tiers | สิทธิ์ «God of Meawdoku» แบบจำกัดขอบเขตยังไม่มี ต้องออกแบบในเฟส 3 (ข้อ 12) |
| ไฟล์ภาพ | R2 `nes-editor-assets` (binding `EDITOR_ASSETS`) เป็น bucket **ส่วนตัว** สำหรับภาพที่ยังไม่ publish และภาพเฉพาะ editor อ่านผ่าน `GET /api/god/asset/<file>` แบบ God เท่านั้น (`cache-control: private, no-store`) · ภาพที่ผู้เล่นใช้มาจาก Static Assets ใน repo · ภาพคำขอพรเก็บใน D1 (ไม่เกิน 400 KB ต่อภาพ) | อัปโหลดจากแอดมินไป R2 ได้ แต่ยังไม่มีทางเสิร์ฟภาพให้ผู้เล่น และยังไม่มี API อัปโหลดจากหน้าแอดมิน (ข้อ 9.3) |
| ที่เก็บข้อมูล | D1 migration ล่าสุด `034_wish_title.sql` · `profiles` (029), `flow_editor_prs` (030) · KV `ASSETS_KV` | variant ใช้ D1 ตารางใหม่ (migration ถัดไป) และภาพใช้ R2 |

## 4. สถาปัตยกรรมโมดูล

```
src/modules/zonedoku/            เอนจิน + เปลือกเกมเชิงความหมาย (ไม่มีคำว่าแมว/เบาะ)
  engine.ts solver.ts logic.ts generator.ts boards.ts boardPack.generated.ts rng.ts
  regionColors.ts                (มาจาก PR #177)
  hintEngine.ts                  เหตุผลของคำใบ้ ใช้ชื่อสีจากสกิน
  game.ts                        สถานะรอบเล่น (token / mark)
  profiles.ts ruleSets.ts        โปรไฟล์และคะแนนของ zonedoku (สกินลงทะเบียนชุดตั้งต้นของตัวเองได้)
  events.ts
  skin.ts                        สัญญาของสกิน (ข้อ 5)
  variant.ts                     รวมค่า: ค่าตั้งต้นของสกิน ← variant ที่เผยแพร่ ← ค่าที่บังคับจากลิงก์/โหนด
  ZonedokuStage.svelte           กระดาน + HUD ที่วาดผ่าน slot
  ZonedokuLobby.svelte           Lobby ของเกม (ข้อ 7)
  ZonedokuShell.svelte           คุมสถานะ lobby ↔ play ↔ result และสัญญาการย้อนกลับ
src/modules/meawdoku/            สกินต้นแบบ: skin.ts (ภาพ โทเคน เสียง ข้อความ), locales/, assets/, lab.ts
src/modules/zonedoku-studio/     (เฟส 2–3) ที่เก็บ variant, API, route slug, หน้าสตูดิโอในแอดมิน
```

กติกาการพึ่งพา:

- `meawdoku` → `zonedoku` ทางเดียว `zonedoku` ไม่รู้จัก `meawdoku`
- `zonedoku` พึ่ง `minigame-core`, `profile`, `rules`, `settings`, `theme` เหมือนที่ `meawdoku` พึ่งอยู่ตอนนี้
- โมดูลอื่นเรียกผ่าน `publicEntries` เท่านั้นตามกติกาโมดูลของ repo
- ชื่อที่ผู้เล่นและระบบอื่นเห็นของ Meawdoku ไม่เปลี่ยน: route `#/play/meawdoku`, คีย์ `nes.meawdoku.lab.v1` / `nes.meawdoku.run.v1`, เหตุการณ์ `meawdoku.run_finished` / `meawdoku.first_clear`, `recordClear('meawdoku')`, โปรไฟล์ `ns: 'lab', id: 'meawdoku'`, ชุดกติกา `meawdoku:stars` / `meawdoku:score`, การ์ดฝึกเล่น `flow/practice/meawdoku`

## 5. ช่องเชิงความหมายของสกิน (Skin contract)

| ช่อง | ความหมาย | สกิน Meawdoku | variant เปลี่ยนได้ |
|---|---|---|---|
| `token` | ตัวที่วางหนึ่งตัวต่อแถว คอลัมน์ พื้นที่ | น้องแมว (มีสีหน้าดีใจ/ตกใจ) | ภาพหรือชุดภาพสถานะ (ภายหลัง) · v1 เลือกจากสกินฐาน |
| `tile` | ช่องในพื้นที่สี | เบาะหมอนสีพาสเทล + ลายช่วยแยกสี | **ภาพพื้นผิวเบื้องหลังเบาะ** + สี 10 ช่อง |
| `mark` | เครื่องหมายตัดช่องออก | X | สี/รูปเครื่องหมาย |
| `life` | ชีวิต | ปลาทู | ภาพชีวิต |
| `frame` | กรอบ/ถาดรอบกระดาน | ถาดไม้ | สีกรอบ ขอบ |
| `backdrop` | พื้นหลังทั้งเกม (Lobby และหน้าเล่น) | พื้นครีมของธีม | **ภาพพื้นหลังทั้งเกม** + สีพื้น |
| `lobby` | หน้าแรกของเกม | หัว «เหมียวดูกุ» + แมว | ชื่อเกม โลโก้/มาสคอต ข้อความต้อนรับ |
| palette | สีพื้นที่ 10 ช่อง + สี UI ของเกม | `--mwd-c0..c9`, `--mwd-wood`, … | ชุดสี 10 ช่อง, สีกรอบ, สีเน้น |
| audio | เสียงวาง เสียงผิด เสียงชนะ เสียงแพ้ | เสียงสังเคราะห์ใน `sfx.ts` | เปิด/ปิด · ไฟล์เสียงเป็นงานภายหลัง |
| copy | ข้อความไทย/อังกฤษ | locales ของ `meawdoku` | ชื่อเกม ชื่อระดับ ข้อความวิธีเล่น (แทนคำว่าแมว/เบาะ) |

```ts
// zonedoku/skin.ts (ข้อเสนอ)
export type ZonedokuSkin = {
  id: string;                                  // 'meawdoku'
  tokens: Partial<Record<ZonedokuToken, string>>; // ค่า CSS ของโทเคน --zd-* ที่สกินกำหนด
  art: Partial<Record<'token' | 'tile' | 'mark' | 'life' | 'frame' | 'backdrop' | 'mascot', string>>; // URL ภาพ
  regionColorNames: readonly { th: string; en: string }[]; // 10 ชื่อ ใช้ในคำใบ้
  localePrefix: string;                        // 'meawdoku' → คีย์ข้อความของสกิน
  profileOwner: { ns: string; id: string };    // ชุดโปรไฟล์ที่สกินลงทะเบียน
  storagePrefix: string;                       // 'nes.meawdoku' → เซฟเดิมไม่หาย
  gameId: string;                              // 'meawdoku' → เหตุการณ์และ first clear เดิม
};
```

โทเคน: `zonedoku` อ่าน `--zd-c0..c9`, `--zd-frame`, `--zd-mark`, `--zd-backdrop` ฯลฯ สกิน Meawdoku กำหนดค่าเหล่านี้ให้เท่ากับ `--mwd-*` เดิม (หรือส่งต่อด้วย `var(--mwd-cN)`) เพื่อให้หน้าตาเดิมทุกพิกเซล และยังคงกติกาว่าค่าสีอยู่ในโมดูล `theme` ส่วน variant ใส่ค่าทับเป็น style ระดับ element ของ shell เฉพาะตอนเล่นเวอร์ชันนั้น ไม่เขียนทับธีมทั้งแอป

## 6. Lobby ของแต่ละเกม (มาตรฐานสถาปัตยกรรม)

**ทุกเกม white-label รวมถึง Meawdoku มีหน้า Landing / Lobby ของตัวเอง** Lobby เป็นของเปลือกเกมใน `zonedoku` (`ZonedokuLobby.svelte`) และรับหน้าตาจากสกิน/variant

ส่วนประกอบของ Lobby:

1. **หัวแบรนด์**: ชื่อเกมของเวอร์ชันนั้น โลโก้หรือมาสคอต (Meawdoku: น้องแมว) บน `backdrop` ของเวอร์ชัน
2. **วิธีเล่น**: กติกาสั้น (การ์ดวิธีเล่นเดิมของหน้า intro)
3. **บทสอน**: ปุ่มเข้ากระดานสอน
4. **เลือกระดับ/ด่าน**: ง่าย กลาง ยาก และเลขกระดาน
5. **เลือกโปรไฟล์**: รายการโปรไฟล์ของเวอร์ชันนั้น
6. **เริ่ม / เล่นต่อ**: เริ่มกระดานใหม่ หรือเล่นกระดานค้างต่อ
7. **ปุ่มออกจากเกม**: กลับไปที่ที่เปิดเกมมา (ข้อ 7)

หน้า intro ปัจจุบันของ Meawdoku มีข้อ 2–6 อยู่แล้ว เฟส 1 ยกให้เป็น Lobby อย่างเป็นทางการโดยเพิ่มหัวแบรนด์และจัดปุ่มออกให้ตรงสัญญา โดยไม่เปลี่ยนสิ่งที่ผู้เล่นเห็นเกินจำเป็น

## 7. สัญญาการนำทาง ย้อนกลับ / ออก (Navigation contract)

**กฎหลัก:** ออกหรือย้อนกลับจากด่าน/กระดานที่กำลังเล่น **กลับไปที่ Lobby ของเกมนั้นเสมอ** ไม่พาผู้เล่นหลุดออกจากเกมไปที่ hub หรือห้องของ NES การออกจากเกมเกิดขึ้นได้จาก Lobby เท่านั้น

| สถานะปัจจุบัน | การกระทำ | ปลายทาง |
|---|---|---|
| Lobby | เริ่ม / เล่นต่อ / บทสอน | กระดานของเกมนั้น |
| กระดาน (กำลังเล่น) | ปุ่มย้อนกลับของแถบบน, ปุ่มปิดของหัวเกม, ปุ่มย้อนกลับของระบบ/เบราว์เซอร์, ปัดกลับ | **Lobby ของเกมนั้น** (เก็บบอร์ดค้างไว้ให้กดเล่นต่อได้ ตามพฤติกรรมเซฟรอบเล่นเดิม) |
| หน้าผล (ชนะ/แพ้) | «เล่นกระดานนี้ใหม่» / «กระดานถัดไป» | กระดานถัดไปในเกมนั้น (ไม่ออก) |
| หน้าผล (ชนะ/แพ้) | «ปิด» | **Lobby ของเกมนั้น** |
| หน้าต่างวิธีเล่น / บทสอนที่เปิดจาก Lobby | ปิด | Lobby |
| Lobby | ปุ่มออก / ย้อนกลับ | ที่ที่เปิดเกมมา: มุมฝึกเล่น หรือห้องผู้เล่น (ตาม `leaveLab()` เดิม) |
| Lobby | ย้อนกลับ เมื่อเปิดจากลิงก์ white-label แบบเดี่ยว | **อยู่ที่ Lobby** (ไม่มีหน้า NES ให้กลับ) หรือแสดงทางกลับหน้าแรกของเวอร์ชันนั้นถ้ามี |
| Lobby | ย้อนกลับ เมื่อเปิดจากโหนดใน Flow Editor | กลับไปฉาก/ขั้นของเรื่องที่เรียกเกม ตามทางออกของมินิเกมในอีเวนต์ |
| ทุกสถานะ | หน้าต่างให้หมุนจอเป็นแนวตั้ง | ไม่เปลี่ยนสถานะ · ปุ่มออกของหน้าต่างนี้ทำตามสถานะปัจจุบัน (จากกระดาน → Lobby) |

การทำให้เป็นจริง:

- `ZonedokuShell.svelte` เป็นเจ้าของสถานะ `lobby | play | result` และเป็นผู้ตัดสินปลายทางของการย้อนกลับที่เดียว สกินไม่ต้องเขียนเอง
- เปลือกแอป (`App.svelte`) ส่ง «ทางออกจากเกม» (`onExitGame`) ให้ shell ใช้เฉพาะเมื่ออยู่ที่ Lobby ส่วนปุ่มย้อนกลับของแถบบนและปุ่มย้อนกลับของระบบระหว่างเล่นต้องถาม shell ก่อน ไม่เรียก `leaveLab()` ตรงๆ
- `feature:back-stack`: เมื่อเข้ากระดานจาก Lobby ให้เพิ่ม history entry ของกระดานไว้เหนือ Lobby เพื่อให้ปุ่มย้อนกลับของระบบ/เบราว์เซอร์กลับ Lobby ก่อน แล้วค่อยออกจากเกมเมื่อกดย้อนกลับที่ Lobby
- สัญญานี้เป็นมาตรฐานของเกม white-label ทุกตัวบน `zonedoku` และเสนอให้ใช้เป็นแนวทางของมินิเกมอื่นในภายหลัง (นอกขอบเขต GDP นี้)

```
มุมฝึกเล่น / ห้องผู้เล่น ─┐
ลิงก์ slug ของเวอร์ชัน ───┼─► [ Lobby ของเกม ] ──เริ่ม/เล่นต่อ──► [ กระดาน ] ──จบ──► [ ผล ]
โหนด Flow Editor ────────┘        ▲                                   │              │
                                  └──────── ออก/ย้อนกลับ/ปิด ─────────┴──────────────┘
[ Lobby ] ──ออก/ย้อนกลับ──► ที่ที่เปิดเกมมา (หรืออยู่ที่ Lobby ถ้าเป็นลิงก์เดี่ยว)
```

## 8. White-Label God Studio: สิ่งที่ God ปรับได้

| หมวด | ปรับได้ | ตรวจก่อนบันทึก |
|---|---|---|
| Theme | ชุดสีพื้นที่ 10 ช่อง, สีกรอบ/ถาด, สีเน้นและสี UI ของเกม | รูปแบบสีถูกต้อง · คอนทราสต์ของเครื่องหมาย `mark` และตัวอักษรบนแต่ละสี ≥ 3:1 (เตือนถ้าต่ำกว่า) · **จัดสีเพื่อนบ้านอัตโนมัติ** ด้วยอัลกอริทึมระยะห่างสีจาก PR #177 ทุกครั้งที่ชุดสีหรือกระดานเปลี่ยน |
| Custom profile | ระดับและความยาก, โบนัสเวลา `timeBonus` (`none` / `speed-tiers` / `smooth-decay`), นโยบายกระดาน `minRegionSize`, ชีวิต, คำใบ้, วิธีแตะ, ตัวช่วยบนกระดาน | ใช้ schema ของโปรไฟล์ `zonedoku` ตรวจชนิดและช่วงค่าแบบเดียวกับ `profile` |
| Visual assets | ภาพพื้นผิวเบื้องหลังเบาะ (`tile`) และภาพพื้นหลังทั้งเกม (`backdrop`) | ชนิดไฟล์ (PNG/JPEG/WebP), ขนาดไฟล์, ขนาดภาพ, ไม่มี SVG ที่มีสคริปต์ |
| Lobby / copy | ชื่อเกม โลโก้/มาสคอต ข้อความต้อนรับ ข้อความวิธีเล่น ไทย/อังกฤษ | ความยาว ข้อความว่างใช้ค่าของสกินฐาน |
| การเผยแพร่ | slug, สถานะ ฉบับร่าง/เผยแพร่, ย้อนรุ่น | slug ไม่ซ้ำและไม่อยู่ในรายการสงวน |

## 9. ข้อมูลของ variant

### 9.1 เอกสาร variant (ข้อเสนอ)

```json
{
  "schema": "nes-zonedoku-variant/0.1",
  "slug": "meawdoku-sakura",
  "baseSkin": "meawdoku",
  "owner": "<player id ของ God>",
  "status": "draft",
  "revision": 3,
  "publishedRevision": 2,
  "title": { "th": "ซากุระดูกุ", "en": "Sakura Doku" },
  "theme": { "regions": ["#f8b3c6", "…10 สี"], "frame": "#e7c89a", "accent": "#…" },
  "assets": { "tile": "zonedoku/<slug>/tile-<hash>.webp", "backdrop": "zonedoku/<slug>/backdrop-<hash>.webp", "logo": null },
  "profiles": { "easy": { "…ค่าโปรไฟล์ zonedoku…" }, "normal": {}, "hard": {} },
  "copy": { "lobbyWelcome": { "th": "…", "en": "…" } }
}
```

- ค่าที่ไม่ใส่ใช้ของสกินฐาน จึงสร้างเวอร์ชันใหม่ได้ด้วยการเปลี่ยนแค่ชุดสี
- ผู้เล่นได้เฉพาะ `publishedRevision` ส่วน God เห็นฉบับร่างในหน้าตัวอย่าง

### 9.2 ที่เก็บ

- **D1** ตารางใหม่ `zonedoku_variants` (slug, base_skin, owner, status, revision, published_revision, draft_json, published_json, updated_at, updated_by) และ `zonedoku_variant_audit` สำหรับย้อนรุ่น (แบบเดียวกับ `profile_audit`) · migration ใหม่ ต้อง apply ตอน release เท่านั้น
- **โปรไฟล์ของ variant** เก็บในเอกสาร variant ไม่ใช้ตาราง `profiles` โดยตรง เพราะโปรไฟล์ในตารางนั้นเป็นของเกมทั้งเกมและ God ทุกคนแก้ได้ แต่ใช้ตัวตรวจ schema เดียวกัน
- อ่านแบบสาธารณะ: `GET /api/zonedoku/variants/<slug>` คืนเฉพาะฉบับที่เผยแพร่ (cache สั้นแบบ `GET /api/profiles`)

### 9.3 ภาพ

- อัปโหลดจากหน้าสตูดิโอผ่าน Worker ไปที่ R2 `nes-editor-assets` ใต้คีย์ `zonedoku/<slug>/…` (ใช้ binding `EDITOR_ASSETS` เดิม)
- ฉบับร่างเสิร์ฟผ่านทาง God เท่านั้น แบบเดียวกับ `GET /api/god/asset/<file>`
- **ช่องว่างที่ต้องตัดสิน:** bucket นี้เป็นส่วนตัวและภาพผู้เล่นปัจจุบันมาจาก Static Assets ใน repo จึงต้องมีทางเสิร์ฟภาพที่เผยแพร่แล้วให้ผู้เล่น เช่น `GET /api/zonedoku/assets/<slug>/<file>` ที่เสิร์ฟเฉพาะไฟล์ของ revision ที่เผยแพร่ พร้อม cache ยาวและชื่อไฟล์มี hash (คำถามข้อ 3)
- ย่อและแปลงเป็น WebP ฝั่งเบราว์เซอร์ก่อนอัปโหลด และจำกัดขนาดไฟล์ฝั่งเซิร์ฟเวอร์

## 10. ทางเข้าของผู้เล่น

### 10.1 ลิงก์ตรง / slug

เสนอใช้ hash route ตามแบบลิงก์เกมที่มีอยู่:

| URL | ความหมาย |
|---|---|
| `/never/#/zonedoku/<slug>` | Lobby ของเวอร์ชันนั้น |
| `/never/#/zonedoku/<slug>/<difficulty>` | Lobby โดยเลือกระดับไว้ให้ |
| `/never/#/zonedoku/<slug>/<difficulty>/<board>` | เข้ากระดานนั้นโดยตรง (ต่อยอดเป็นลิงก์ Challenge ของเวอร์ชันได้) · ออกจากกระดานยังกลับ Lobby ของเวอร์ชันนั้น |

เหตุผลที่ไม่ใช้ `?game=<slug>` หรือ `?zonedoku=<slug>` ใน query: `main.ts` ใช้ query `?invite=` และลบออกจากแถบที่อยู่ และลิงก์แชร์ของเกมแล็บตอนนี้กลายเป็นลิงก์เชิญ hash route ไม่ชนกับสองเรื่องนี้ และ `?invite=` ยังต่อท้ายได้เพื่อเชิญผู้รับ

Meawdoku เองได้ slug สงวน `meawdoku` ที่ชี้ไปสกินต้นแบบ เพื่อให้ทุกลิงก์ใช้รูปแบบเดียวกัน

route นี้ **ไม่ใช่แล็บ**: ผู้เล่นที่ได้รับลิงก์ต้องเปิดได้ตามนโยบายการเปิดเกม (ตอนนี้ผู้เล่นทั่วไปติดประตูเชิญ beta อยู่แล้ว) โดยไม่ผ่าน `lab:view` ส่วนฉบับร่างเปิดได้เฉพาะ God เจ้าของ (คำถามข้อ 4)

### 10.2 การแชร์

ปุ่มแชร์ในเวอร์ชัน white-label ใช้ `ShareSettingV1` โดยใส่ slug ใน `variant` หรือ `params` และ `playHash` คืน `#/zonedoku/<slug>/…` ลิงก์เชิญ `?invite=` ต่อท้ายได้ แต่ต้องไม่แทนที่ปลายทางของเกม

### 10.3 ผูกใน Flow Editor

- เพิ่มฟิลด์ `variant: <slug>` (ไม่บังคับ) ในรายการ `minigames[]` ของไฟล์คดี หรือในขั้น `kind: minigame` ถ้าไม่ใส่ใช้สกินของโมดูลตามเดิม
- เพิ่มฟิลด์นี้ในฟอร์มของ Flow Editor (`formSchema.ts`) เป็นตัวเลือกจากรายการ variant ที่เผยแพร่แล้ว และให้ตัวตรวจของ `case-flow` เตือนเมื่อ slug ไม่มีอยู่
- เมื่อเรื่องเรียกมินิเกมที่มี `variant` ให้เปิด Lobby ของเวอร์ชันนั้น (หรือเข้ากระดานตรงถ้าขั้นกำหนดระดับตายตัว) และเมื่อออกจาก Lobby ให้กลับไปขั้นของเรื่อง
- การบันทึกยังใช้ทางเดิมของ Flow Editor (PR ของ GitHub ต่อ God)

## 11. หน้าสตูดิโอในแอดมิน (Kido UI Editor + Flow Editor)

- เมนูใหม่ในหน้า God (`#/zonedoku-studio`) แสดงเมื่อมีสิทธิ์ตามข้อ 12
- หน้าจอเขียนเป็นเอกสาร Kido UI (`.ui.yaml` + `.schema.yaml` + `.data.yaml`) วาดด้วย `NesKidoRenderer` ของ `kido-ui-bridge` หลังแฟล็กใหม่ `feature:zonedoku-studio` (God เท่านั้นในตอนแรก)
- **Kido UI Editor** (`KidoUiEditor` / `KidoEditorEngine` จาก `@itio/kido-ui/editor`) ใช้สองแบบ:
  1. ใช้สร้างและแก้หน้าจอสตูดิโอเอง (ผังรายการ variant, ฟอร์ม theme, ฟอร์ม profile, ช่องอัปโหลด) โดยข้อมูลของฟอร์มคือเอกสาร variant และ `dataSchema` คือ schema ของ variant
  2. ในระยะยาว ให้ God ใช้ตัวแก้แบบเดียวกันจัดหน้า Lobby ของเวอร์ชันตัวเองจากชิ้นส่วนที่อนุญาต (หัวแบรนด์ วิธีเล่น ปุ่มเริ่ม) โดยไม่ใส่โค้ด
- คอมโพเนนต์ NES ที่ต้องเพิ่มใน `kido-ui-bridge`: ตัวเลือกสี 10 ช่องพร้อมค่าคอนทราสต์, ช่องอัปโหลดภาพพร้อมตัวอย่าง, และ **ตัวอย่างเกมสด** ที่ฝัง `ZonedokuShell` (Lobby + กระดาน) ของ variant ที่กำลังแก้
- **Flow Editor** ใช้ผูกเวอร์ชันเข้ากับเรื่อง (ข้อ 10.3) และดูว่าเวอร์ชันไหนถูกใช้ที่ขั้นไหน
- ขั้นตอนของ God: สร้างเวอร์ชันจากสกิน Meawdoku → ปรับ theme / profile / ภาพ → ลองเล่นในตัวอย่าง (เริ่มที่ Lobby) → เผยแพร่ → คัดลอกลิงก์ slug หรือผูกใน Flow Editor

## 12. สิทธิ์ «God of Meawdoku»

| การกระทำ | เสนอให้ทำได้ |
|---|---|
| เปิดสตูดิโอ | God ขึ้นไป ที่มีสิทธิ์สตูดิโอ |
| สร้าง / แก้ / เผยแพร่ variant ของตัวเอง | เจ้าของ variant และ God ระดับสูงกว่า |
| แก้ variant ของ God คนอื่น | `super_god` ขึ้นไป |
| ผูก variant ใน Flow Editor | ผู้ที่แก้คดีใน Flow Editor ได้ (`canEditCases`) |

ข้อเสนอเฟส 3: เพิ่มสิทธิ์ `zonedoku:studio` ใน policy และจำกัดขอบเขตด้วยรายชื่อสกิน/slug ที่ God คนนั้นดูแล โดยต่อกับกลุ่มแบบมี scope ที่มีอยู่ (write แบบมี scope = «GOD of X») หรือ God tiers ที่ออกแบบไว้ ต้องเลือกแนวทางกับเจ้าของ (คำถามข้อ 5) ทุกการเขียนตรวจสิทธิ์ที่ Worker ไม่ใช่แค่ซ่อนปุ่ม

## 13. แผนเป็นเฟส

| เฟส | งาน | เกณฑ์เสร็จ |
|---|---|---|
| **0 (PR นี้)** | GDP / สเปกสถาปัตยกรรมเท่านั้น | เจ้าของรีวิวและตอบคำถามที่เปิดอยู่ |
| **1** | แยก `zonedoku` เป็นโมดูลหลัก ย้ายเอนจินและเปลือกเกม ทำ `meawdoku` เป็นสกินบน `zonedoku` · ยกหน้า intro เป็น Lobby และใช้สัญญาการนำทางข้อ 7 | ผู้เล่นไม่เห็นความต่างของหน้าตา กติกา เซฟ โปรไฟล์ คะแนน ยกเว้นการออกจากด่านที่กลับ Lobby ตามมติข้อ 6 · เริ่มหลังรวม PR ชุด Meawdoku v0.13.2 |
| **2** | schema ของ variant (D1 + R2 สำหรับภาพเบาะและพื้นหลัง) · route slug · ผูกใน Flow Editor · API อ่านฉบับเผยแพร่ | เปิดลิงก์ slug แล้วเจอ Lobby ของเวอร์ชัน · ขั้นมินิเกมที่ระบุ `variant` เปิดเวอร์ชันนั้น |
| **3** | หน้า White-Label Studio ในแอดมินด้วย Kido UI Editor + Flow Editor · อัปโหลดภาพ · ตัวอย่างสด · เผยแพร่/ย้อนรุ่น · สิทธิ์ God of Meawdoku แบบจำกัดขอบเขต | God of Meawdoku สร้าง ลองเล่น และเผยแพร่เวอร์ชันของตัวเองได้จากมือถือและคอมพิวเตอร์ |

แต่ละเฟสเป็น kido story แยกตามหัวข้อ และรวมเข้า main หลังแฟล็กตามแนวทาง trunk-based

## 14. โมดูลที่เกี่ยวข้อง

| โมดูล | เวอร์ชันบน main | ใช้ทำอะไร |
|---|---|---|
| `meawdoku` | 0.1.1 | สกินต้นแบบ (GAME-0014) |
| `zonedoku` | ใหม่ | เอนจิน เปลือกเกม Lobby และสัญญาการนำทาง |
| `theme` | 1.3.7 | โทเคนสี `--mwd-*` และโทเคน `--zd-*` ที่เสนอ |
| `profile` | 0.1.0 | schema และตัวตรวจค่าโปรไฟล์ |
| `rules` | 0.1.0 | ดาวและคะแนน |
| `kido-ui-bridge` | 0.1.2 | วาดหน้าสตูดิโอจากเอกสาร Kido UI และลงทะเบียนคอมโพเนนต์เพิ่ม |
| `flow-editor` | 0.1.7 | ผูก variant กับขั้นมินิเกม และภาพ God จาก R2 |
| `case-flow` | 0.1.1 | ตรวจไฟล์คดีและ `minigames[]` |
| `god` | 2.26.0 | เมนูแอดมิน |
| `policy` | 1.3.4 | แฟล็กและสิทธิ์ |
| `share` | 1.3.4 | ลิงก์แชร์ของเวอร์ชัน |
| `minigame-core` | 1.13.6 | host, หน้าต่างผล, การแชร์ผล |

## 15. ความพยายาม (ประมาณ)

| เฟส | ประมาณ |
|---|---|
| 1 แยกโมดูล + สกิน + Lobby และสัญญาการนำทาง | 3–5 วัน |
| 2 variant schema + R2 + slug + Flow Editor | 3–5 วัน |
| 3 หน้าสตูดิโอ + อัปโหลด + สิทธิ์ | 5–8 วัน |

## 16. ความเสี่ยง

- **ชนกับ PR ที่เปิดอยู่:** #175, #176, #177 และงาน `minRegionSize` กับลิงก์แชร์ Challenge แก้ไฟล์ใน `meawdoku` การแยกโมดูลก่อนรวมจะทำให้ conflict มาก จึงล็อกให้เฟส 1 เริ่มหลัง v0.13.2
- **เซฟและสถิติเดิมหาย:** ถ้าเปลี่ยนคีย์ที่เก็บ รหัสเกม หรือรหัสโปรไฟล์ ต้องคงชื่อเดิมของ Meawdoku ทั้งหมด (ข้อ 4)
- **ภาพที่ผู้เล่นต้องเห็นอยู่ใน bucket ส่วนตัว:** ต้องมีทางเสิร์ฟที่ปลอดภัยและไม่เปิดภาพฉบับร่าง (ข้อ 9.3)
- **ภาพอัปโหลดทำให้เกมอ่านยาก:** พื้นผิวเบาะหรือพื้นหลังที่ลายเยอะทำให้แยกสีพื้นที่หรือเห็น X ยาก ต้องตรวจคอนทราสต์และมีลายช่วยแยกสี
- **เนื้อหาไม่เหมาะสมในภาพหรือข้อความ:** variant ที่เผยแพร่ให้ผู้เล่นเห็น ควรมีขั้นตรวจหรือจำกัดผู้เผยแพร่
- **ปุ่มย้อนกลับของระบบ:** ถ้า back-stack ไม่เพิ่ม entry ของกระดาน ผู้เล่นกดย้อนกลับแล้วอาจหลุดออกจากเกม ต้องมีเทสต์ทุกทางออก
- **ขนาด bundle:** สกินและสตูดิโอต้องโหลดแบบ lazy เหมือนแล็บ ไม่เพิ่มขนาดโหลดครั้งแรกของผู้เล่น

## 17. คำถามและการตัดสินใจ

ข้อ 1–6 ในตารางมติด้านบนตัดสินแล้ว

| ข้อ | คำถาม | ข้อเสนอ |
|---|---|---|
| 1 | ที่อยู่ของ GDP นี้ | เก็บใน `games/never-ending-story/docs/design/` ของ Kido-Game-Hub ตามที่สั่งให้เปิด PR ที่นี่ ถ้าต้องการเลข FEATURE-NNNN ให้คัดลอกไปที่ itio-co/nes-gdp-feature |
| 2 | รูปแบบลิงก์ slug | `/never/#/zonedoku/<slug>` (ข้อ 10.1) |
| 3 | ทางเสิร์ฟภาพที่เผยแพร่ให้ผู้เล่น | Worker เสิร์ฟเฉพาะไฟล์ของ revision ที่เผยแพร่จาก `nes-editor-assets` (ข้อ 9.3) |
| 4 | ผู้เล่นทั่วไปเปิดเวอร์ชัน white-label ได้เมื่อไร | เปิดได้เมื่อมีลิงก์และผ่านประตูเชิญ beta ส่วน Meawdoku ในแล็บยังเป็น GOD เท่านั้น |
| 5 | รูปแบบสิทธิ์ God of Meawdoku | สิทธิ์ `zonedoku:studio` + ขอบเขตตามสกิน/slug (ข้อ 12) |
| 6 | Lobby แสดงตอนเปิดจากขั้นในเรื่องหรือไม่ | แสดง Lobby สั้นของเวอร์ชันนั้น ยกเว้นขั้นที่กำหนดระดับตายตัวให้เข้ากระดานตรง แต่เมื่อออกจากกระดานยังกลับ Lobby ก่อนกลับเรื่อง |
| 7 | ปุ่มย้อนกลับระหว่างเล่นเก็บกระดานค้างไว้หรือไม่ | เก็บไว้ ให้ Lobby แสดงปุ่มเล่นต่อ |

## เครดิต

แนวคิด white-label และการแยกเอนจินออกจากสกินเป็นแนวปฏิบัติทั่วไปของการทำผลิตภัณฑ์หลายแบรนด์ ใช้เป็นความรู้ในการออกแบบโดยไม่ผูกกับผลิตภัณฑ์ใด · กติกาของเกมตาม GAME-0014
