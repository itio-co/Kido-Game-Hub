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
- `styles/` สไตล์ภาพกลาง (prompt + negative) `characters/` `places/` `props/` หนึ่งไฟล์ต่อหนึ่งรายการ
- id เป็น IRI แบบมี prefix ชนิด เช่น `character/grandma-mali` `place/grandma-house/study/library/frontal` id ลูกขึ้นต้นด้วย id พ่อเสมอ
- `variant` = สถานะของห้อง (เวลา คนในห้อง) `view` = มุมกล้อง ไฟล์รูปอยู่ที่ view เดียวเท่านั้น ที่อื่นใช้ `ref`
- `validateWorld` `indexWorld` `worldStats` `composeGeneration` `viewFile` ผ่าน `index.ts` ตัวอ่านไฟล์ (`loadWorld`) รับ I/O จากภายนอก ไม่มี import ของ node

## 9–10. UX / Data
ไม่มี UI และไม่มีข้อมูลฝั่งเซิร์ฟเวอร์ [backlog] หน้า editor สำหรับดู/แก้ [backlog] ให้ทะเบียน `character` อ่านจากคลังนี้

## 12. คำถามที่ยังเปิดอยู่
- ย่ามะลิ: ภาพคดี 02 วาดมวยผม แต่ canon คือผมสั้นปล่อย (แยกเป็น variant `elder-bun`)
- บ้านย่า: ภายนอกและห้องทำงานของคดี 01 กับ 02 วาดไม่ตรงกัน (แยกเป็น variant)
- พรอมต์ภาพส่วนใหญ่เป็น `reconstructed` มีของจริงแค่ nightstand

## Changelog

| เวอร์ชัน | การเปลี่ยนแปลง |
|---|---|
| 0.1.0 | รุ่นแรก: คลัง 7 ตัวละคร 2 บ้าน 22 สิ่งของ validator และเทสต์ |
