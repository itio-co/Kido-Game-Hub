# GDD: Settings (`settings`)

> ระบบตั้งค่ากลาง เกมหรือโมดูลไหนก็ประกาศ schema ของค่าที่ให้ God ปรับได้ หน้า God สร้างฟอร์มให้เอง ไม่ผูกกับธีมหรือเกมใด

| ฟิลด์ | ค่า |
|---|---|
| kind | feature (โมดูลกลางใช้ซ้ำ) |
| เวอร์ชัน | 0.1.2 |
| อ้างอิง | ใช้โดย `star-rules` 0.1.1 และ `connecting-star` 0.3.0; story `nes-settings-module` |

## 1. จุดประสงค์ / Pitch
หน้าแก้เงื่อนไขดาวเดิมเป็นฟอร์มเฉพาะทาง โมดูลนี้ทำให้ฟอร์มแบบเดียวกันใช้ได้กับทุกค่าที่ปรับได้ของทุกเกม: เกมประกาศ schema (ชนิดค่า ขอบเขต ค่าตั้งต้น ตัวตรวจ ตัวอย่าง) แล้วหน้า God แสดงฟอร์ม ตรวจค่า บันทึก คืนค่าตั้งต้น และเก็บประวัติเอง

## 2. แฟนตาซีของผู้เล่น
ผู้เล่นไม่เห็นโมดูลนี้ เห็นแค่ผลของค่าที่ God ตั้ง (เช่น จำนวนคำใบ้ เกณฑ์ดาว)

## 3. Core loop
1. โมดูลประกาศใน `src/modules/<module>/settings.ts`: `const s = registerSettings({ ns, id, fields, defaults, scopes?, validate?, preview? })` (หรือชั้นอย่าง star-rules ประกาศแทนทุกเกม)
2. เกมอ่านค่าด้วย `s.get(scope?)` หรือ `s.value('field', scope?)`
3. God เปิดตั้งค่าจากหน้าเกมนั้นเอง (ปุ่มเฟืองในหัวแล็บหรือในการ์ดมุมฝึกเล่น) หรือจากหน้ารายชื่อบาง `#/settings` / หน้าเงื่อนไขดาว แก้แล้วบันทึก ไคลเอนต์ดึง `GET /api/settings` มาใช้ครั้งต่อไป

## 4. กฎและ invariants
- ชนิดฟิลด์: `number` (min max step integer `better` lower/higher เป็นแค่คำใบ้ในฟอร์ม unit nullable) · `enum` (options) · `boolean` · `text` (maxLength ≤ 200, pattern ≤ 100 ตัวอักษร) · `rules` (ชุดกติกาของโมดูล rules; มี `tiers` = ตารางเกณฑ์ตัวชี้วัด x ระดับ ไม่มี = ตัวแก้กติกาเต็ม)
- ป้ายทุกตัวเป็น `{ th, en }` ในตัว หรือคีย์ locale
- การอ่านไม่ throw: ค่าที่เก็บแต่ไม่ผ่านการตรวจของฟิลด์ถูกข้ามรายฟิลด์ ถ้ารวมแล้วไม่ผ่าน `validate` ใช้ค่าตั้งต้นในโค้ดทั้งชุด
- ลำดับ: ค่าตั้งต้น(scope) ← ค่าที่เก็บแบบทุก scope ← ค่าที่เก็บของ scope นั้น (รายฟิลด์) ฟิลด์ `rules` อ่านผ่าน registry ของ rules (`id@scope` → `id` → fallback → ค่าตั้งต้น)
- ตาราง tiers: ระดับที่เข้มกว่าต้องเข้มอย่างน้อยเท่าระดับถัดไป (ตาม `better` ของตัวชี้วัด) และตั้งระดับหลวมได้ต่อเมื่อตั้งระดับเข้มด้วย

## 5. Input / การควบคุม
แผ่นแก้ไข: ตัวเลือก "ใช้กับ:" (ทุกด่าน (ค่าตั้งต้น) หรือทีละ scope) ช่องตามชนิดฟิลด์ กล่องตัวอย่างที่อัปเดตทันที บรรทัดแจ้งค่าผิด (ปุ่มบันทึกกดไม่ได้จนกว่าค่าจะถูก) ปุ่มคืนค่าตั้งต้นและบันทึก ปุ่มปิดอยู่ขวาสุด

## 6. คะแนนและความยาก
ไม่เกี่ยวโดยตรง ค่าที่กระทบคะแนนเป็นความรับผิดชอบของโมดูลที่ประกาศ

## 7. Progression
ค่าที่แก้มีผลกับการเล่นใหม่เท่านั้น ไม่คำนวณผลเก่าใหม่

## 8. Content / config surface
- `registerSettings(def)`: `ns` `id` (`[a-z0-9][a-z0-9-]*`) `label` `group` `fields[]` `defaults` (ค่า หรือฟังก์ชัน scope) `scopes?` `scopeLabel?` `public?` (false = God เท่านั้น) `validate?(values, scope)` → `[{ field?, code, message?, vars? }]` `preview?(values, scope, locale)` → บรรทัดตัวอย่าง `note?`
- โมดูลใหม่ไม่ต้องแก้โมดูลนี้: `discover.ts` โหลด `../*/settings.ts` เอง
- ที่เก็บ: D1 `god_meta` คีย์ `settings:<ns>:<id>[@scope]` ค่า `{ values, public }` (ไม่รวมฟิลด์ rules) · ฟิลด์ rules เก็บที่ `rules:<ruleSet>[@scope]` เดิม · `settings-audit` เก็บ 50 รายการล่าสุด · ไม่ต้อง migration
- สิทธิ์: `settings:configure` (super_god / a_god โดยค่าตั้งต้น) + flag `feature:settings-admin` ฟิลด์ rules ต้องมี `rules:configure` เพิ่ม

## 9. UX / หน้าจอ
- จุดเข้าหลัก: ปุ่มเฟืองของ God ในหน้าเกมนั้น (`LabHeader` / `GameSettingsButton` และปุ่มในการ์ดมุมฝึกเล่น) เห็นเมื่อมีทั้ง `feature:settings-admin` และ `settings:configure` ซ่อนจากผู้เล่น ปุ่มปิดอยู่ขวาสุด เปิด `GameSettingsSheet` รวมค่าทั้งหมดของเกมนั้น (ค่าทั่วไป + เงื่อนไขดาว + อื่น ๆ) จัดกลุ่มตาม `group` ของ schema ที่โมดูลนั้นประกาศ (`owner` เริ่มเป็น `id`) เกมใหม่แค่ประกาศ schema และใช้ `LabHeader` ไม่ต้องแก้โมดูลนี้
- God › ระบบ › ตั้งค่าเกม (`#/settings`): รายชื่อบาง ลิงก์เข้าตั้งค่าของแต่ละเกม (`#/settings/<moduleId>`) มีรายการกติกากลาง (`owner: shared` เช่น `stars:hints`)
- หน้าแอดมินของเกม แท็บเงื่อนไขดาว: เมื่อมี flag `feature:settings-admin` ใช้ `GameSettingsSheet` ของเกมนั้นเฉพาะกลุ่ม `stars` (ไม่มีปุ่มปิด เพราะเป็นทั้งแท็บ) ไม่มี flag ใช้ `StarRulesPanel` ส่ง `gameId` ของเกมนั้น กติกากลาง (`owner: shared`) เปิดจาก `#/games/hints`
- คลาส CSS `stg-*` / `labh-*` ใช้ theme token เท่านั้น

## 10. Data & telemetry (ฟิลด์บนเซิร์ฟเวอร์)
- `GET /api/settings` สาธารณะ `{ ok, settings: { 'ns:id[@scope]': values } }` เฉพาะแถว public แคช 30 วินาที ไคลเอนต์เก็บ `nesg.settings.v1` ใช้ได้ตอนออฟไลน์
- `GET /api/god/settings` → `{ settings, rules, audit }` · `PUT /api/god/settings/<ns>/<id>?scope=` body `{ schema, values }` · `DELETE …` body `{ schema }`
- Worker ไม่มี registry: หน้าเว็บส่ง wire schema (ชนิด ขอบเขต ตัวเลือก ruleSet ตัวชี้วัด tiers) มาด้วย Worker ตรวจค่าเทียบ schema นั้นและขีดจำกัด ฝั่งไคลเอนต์ตรวจซ้ำตอนอ่านกับ registry จริง

## 11. Dependencies + เวอร์ชัน
core >=0.9.3 · rules ^0.1.0

## 12. คำถามที่ยังเปิดอยู่ / Backlog
- **[backlog]** cross-field `validate` รันฝั่งไคลเอนต์เท่านั้น (Worker ตรวจรายฟิลด์และ tiers) ค่าที่ไม่ผ่านถูกข้ามตอนอ่าน
- **[backlog]** หน้า Rules และ `StarRulesPanel` ยังอยู่ ลบเมื่อ flag เลิกใช้
- **[backlog]** ย้ายคีย์ `rules:` มารวมใน `settings:` ได้ภายหลัง ตอนนี้ไม่จำเป็น

## 13. Changelog (ผูกกับเวอร์ชันโมดูล)
| เวอร์ชัน | แอป | การเปลี่ยนแปลง |
|---|---|---|
| 0.1.2 | 0.12.13 | `GameSettingsSheet` รับ `group` เพื่อแสดงเฉพาะกลุ่มนั้น (แท็บเงื่อนไขดาวของหน้าแอดมินเกมใช้ `stars`) และ `showClose` เพื่อซ่อนปุ่มปิดเมื่อแผ่นนั้นคือทั้งแท็บ (Wish #24) |
| 0.1.1 | 0.11.1 | หน้าเล่นของแล็บไม่แสดงปุ่มเฟืองตั้งค่าแล้ว (เหลือแค่แถบสถานะของแอปที่มีลูกศรกลับ ซึ่งออกจากแล็บไปที่มาที่เปิดเกม: มุมฝึกเล่นหรือห้องของผู้เล่น) · หน้ารายการมุมฝึกเล่นไม่แสดงปุ่มตั้งค่าเกมบนการ์ด จุดเข้าตั้งค่าเกมอยู่ที่หน้าแอดมินของโมดูลนั้นและรายชื่อ `#/settings` |
| 0.1.0 | 0.11.0 | โมดูลใหม่: schema registry ฟิลด์ 5 ชนิด tiers ที่เก็บและ API (`settings:configure` + `feature:settings-admin`) แคชไคลเอนต์ ฟอร์มกลาง; จุดเข้าหลักคือปุ่มเฟืองในหน้าเกม (`LabHeader`) หน้า `#/settings` เป็นรายชื่อบาง; จัดกลุ่มตาม `owner`; star rules และ Connecting Star เป็นผู้ใช้แรก ชื่อเกมในแผ่นตั้งค่าไม่มี «(แล็บ)» การ์ดไม่ซ้ำชื่อเกม ช่องว่างระหว่างหัวข้อกับการ์ดแคบลง ป้าย LAB เป็นคอมโพเนนต์ร่วม |
