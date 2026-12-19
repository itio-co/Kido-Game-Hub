# GDD: world · คลังโลกของเกม (`world`)

> kido story `nes-flow-editor` · ขั้นที่ 1 (ต่อจาก case-flow) · ยังไม่ต่อเข้ากับตัวเกม

| ฟิลด์ | ค่า |
|---|---|
| kind | feature |
| เวอร์ชัน | 0.1.0 |
| อ้างอิง | `docs/design/flow-editor/SCHEMA.md` หัวข้อ World library |

## 1. จุดประสงค์
เก็บ ตัวละคร สถานที่ (บ้าน > ห้อง > variant > view) และสิ่งของ เป็นไฟล์ YAML-LD แยกไฟล์ เพื่อให้ไฟล์คดีอ้างด้วย id ไม่ต้องก๊อปปี้ และรู้ว่าภาพไหนเป็นห้องเดิม/บ้านเดิม แค่คนละสถานะหรือคนละมุมกล้อง แต่ละรายการเก็บ properties, visual spec, prompt สร้างภาพ และรายการ asset เพื่อ gen ซ้ำให้เหมือนเดิม

## 2–7. ผู้เล่น / loop / กฎ / input / คะแนน / progression
ไม่ใช่โมดูลที่ผู้เล่นเห็น ไม่มีผลต่อการเล่น

## 8. Content / config surface
- `context.yaml` คอนเท็กซ์ YAML-LD กลาง (@vocab, @base, id, kind, ตัวเชื่อม)
- `shots/` ช็อต (ภาพประกอบฉาก = ฉากหลัง + ตัวละคร) และ `styles/` สไตล์ภาพกลาง (prompt + negative) `characters/` `places/` `props/` หนึ่งไฟล์ต่อหนึ่งรายการ
- id เป็น IRI แบบมี prefix ชนิด เช่น `character/grandma-mali` `place/grandma-house/study/shelf-wall/frontal` id ลูกขึ้นต้นด้วย id พ่อเสมอ
- `variant` = สถานะของห้อง (เวลา/แสง สถานะของสิ่งของ ไม่มีคนในภาพ) `view` = มุมกล้อง (ฉากหลังไม่มีคน) มี `cameraId` และ `floorPlan` (ตำแหน่งกล้องบนแปลนบ้าน) ไฟล์รูปอยู่ที่ view เดียวเท่านั้น ที่อื่นใช้ `ref`
- `validateWorld` `indexWorld` `worldStats` `composeGeneration` `viewFile` ผ่าน `index.ts` ตัวอ่านไฟล์ (`loadWorld`) รับ I/O จากภายนอก ไม่มี import ของ node

## 9–10. UX / Data
ไม่มี UI และไม่มีข้อมูลฝั่งเซิร์ฟเวอร์ [backlog] หน้า editor สำหรับดู/แก้ [backlog] ให้ทะเบียน `character` อ่านจากคลังนี้

## 11. canon, ภาพอ้างอิง, เลเยอร์
- ธง `canon: false` `needsRegen: true` `note` และ `canonical: true` บนภาพ; `composite: legacy` + `needsSplit: true` บนภาพที่อบคนไว้ในภาพ
- ชุดภาพอ้างอิง `references` ต่อรายการ และ `generation.references` ต่อภาพที่จะ gen
- แยกฉาก (plate) กับตัวละคร (sprite โปร่งใสตาม pose × expression × angle × lighting) แล้วประกอบใน `shot`; ยังไม่เปลี่ยน runtime ของเกม
- รายงาน: `world --regen`, `world --coverage` (รายละเอียดใน SCHEMA.md)

## 12. คำถามที่ยังเปิดอยู่
- (ปิดแล้ว) canon ตัดสินแล้ว (ผมย่าสั้นปล่อย, ผู้เล่นเป็นเด็กผู้หญิงแบบคดี 01, ห้องทำงานคือห้องเดิมของคดี 01, บ้านภายนอกเป็นบ้านสองชั้นสมัยใหม่); ภาพที่ไม่ตรงถูกติดธง off-canon / needs-regen
- พรอมต์ภาพส่วนใหญ่เป็น `reconstructed` มีของจริงแค่ nightstand

## Changelog

| เวอร์ชัน | การเปลี่ยนแปลง |
|---|---|
| 0.1.2 | ขั้น Publish: ฟิลด์ `published` บนภาพ; ไฟล์ใน public/ ที่ไม่ได้ติด `published: false` คือภาพที่ publish แล้ว (ภาพคดี 01/02 ที่เกมใช้อยู่ทั้งหมด) อยู่ใน dist เหมือนเดิม; ภาพที่ `published: false` และไฟล์นอก public/ (เช่น ภาพอ้างอิงใน assets-src) ไม่เข้า dist และอัปโหลดจาก repo ไป R2 แบบไม่เปิดสาธารณะตอน release เท่านั้น (`scripts/publishAssets.mjs`); build ล้มถ้าภาพเหล่านี้หลุดเข้า dist |
| 0.1.1 | เพิ่ม shots/case-01.yaml ช็อตของ Case 01 (ฉากห้องตามช่วงเวลา ภาพ close-up แผนผังบ้าน และการ์ตูนเปิด/จบ) ให้แท็บ Map / Coverage และ inspector ของ Flow Editor (nes-case01-flow) |
| 0.1.0 | canon, ภาพอ้างอิง, กล้องบนแปลนบ้าน, แยกเลเยอร์และ shot |
| 0.1.0 | รุ่นแรก: คลัง 7 ตัวละคร 2 บ้าน 22 สิ่งของ validator และเทสต์ |
