# GDD: ปริศนาอักษรไขว้ (`crossword`)

| ฟิลด์ | ค่า |
|---|---|
| kind | minigame |
| เวอร์ชัน | 1.0.1 |
| เทมเพลต | `docs/gdd/TEMPLATE.md` |
| อ้างอิง | `docs/design/never-ending-story-game-spec-v0.4-th.md` |

## 1. จุดประสงค์ / Pitch
อักษรไขว้คำไทยสั้นๆ

## 2. แฟนตาซีของผู้เล่น
หลานช่วยย่าแก้ปริศนาของเก่าในบ้าน

## 3. Core loop
1. เลือกช่อง 2. เลือกตัวอักษรจากแป้น 3. ถูกครบทุกช่อง → ผ่าน (โหมดฝึกก็เหมือนกัน ไม่มีปุ่มข้ามด่าน)

## 4. กฎและ invariants
- คำตอบอยู่ใน `CROSS_SOLUTION` · `crossCorrect()` ตรวจทุกช่อง

## 5. Input / การควบคุม
แตะช่องแล้วแตะตัวอักษรบนแป้น (`CROSS_KEYS`)

## 6. คะแนนและความยาก
สูตรอยู่ใน `challenge` ruleset 1.1.0 · โหมด challenge สุ่มคำตาม `ruleset.json` 1.0.0: จำนวนคำ 3/5/7, ตัวลวง 0/2/4, คลัง 12 คำ · par: 45/75/110 วินาที · เปลี่ยนจำนวนคำต้อง bump โมดูลนี้และเพิ่มคีย์ ruleset

## 7. Progression
ใช้ในคดีผ่าน flow engine และในโหมด challenge (คะแนนดีสุดต่อระดับ)

## 8. Content / config surface
กริด `CROSS_GRID`, หมายเลข `CROSS_NUM`, แป้น `CROSS_KEYS` ใน `puzzle.ts`

## 9. UX / หน้าจอ
บอร์ดปริศนา ปุ่มคำใบ้ หน้าผลลัพธ์ (ผ่าน challenge)

## 10. Data & telemetry (ฟิลด์บนเซิร์ฟเวอร์)
แถว `runs` game ตามคีย์ challenge (`cross`/`jig`/`slide`) difficulty easy/medium/hard

## 11. Dependencies + เวอร์ชัน
minigame-core ^1.0.0 (`crosswordGame`) ถูกใช้โดย challenge และ event-core

## 12. คำถามที่ยังเปิดอยู่ / Backlog
- **[backlog]** ปริศนาสุ่มจาก seed ทุกระดับ

## 13. Changelog (ผูกกับเวอร์ชันโมดูล)
| เวอร์ชัน | แอป | การเปลี่ยนแปลง |
|---|---|---|
| 1.0.1 | 0.8.1 | โหมดฝึกต้องตอบถูกครบก่อนจึงผ่านด่าน เอาปุ่ม "ผ่านด่าน N" ออก ruleset 1.0.1 เท่า 1.0.0 |
| 1.0.0 | 0.6.5 | แยกกฎเป็นโมดูล |
