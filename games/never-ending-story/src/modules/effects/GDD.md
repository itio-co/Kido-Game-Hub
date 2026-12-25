# GDD: เอฟเฟกต์กลาง (`effects`)

| ฟิลด์ | ค่า |
|---|---|
| kind | feature |
| เวอร์ชัน | 0.1.0 |
| เทมเพลต | `docs/gdd/TEMPLATE.md` |
| อ้างอิง | kido story `20261225073521_nes-meawdoku-win-effect` |

## 1. จุดประสงค์ / Pitch
ชุดเอฟเฟกต์ภาพเล็กๆ ที่ใช้ซ้ำได้ทุกมินิเกม แต่ละชิ้นใช้เดี่ยวๆ ได้ หรือประกอบกันเป็นการฉลองตอนชนะผ่าน `WinCelebration` สร้างบน `canvas-confetti` (กระดาษโปรย) และ `motion` (สปริง + stagger)

## 2. แฟนตาซีของผู้เล่น
ชนะแล้วรู้สึกอบอุ่น น่ารัก มีชีวิตชีวา โดยไม่รกตา

## 3. Core loop
เกมเรียกเอฟเฟกต์เมื่อเกิดเหตุการณ์ (เริ่มกระดาน / ชนะ) → เอฟเฟกต์เล่น → คืนค่าเดิมและเก็บกวาดเมื่อจบหรือ unmount

## 4. กฎและ invariants
- ทุกเอฟเฟกต์คืน `EffectHandle` ที่มี `stop()` ซึ่งยกเลิกและคืน style เดิม
- `disabled` หรือ `prefers-reduced-motion: reduce` ทำให้เป็น no-op ทันที
- ไม่ใช้สีตรงๆ สีทั้งหมดเป็นชื่อ CSS custom property ที่อ่านตอนรันจาก host (`getComputedStyle`) หรือ `var(--...)` ใน CSS
- ไม่ขวางการแตะ (`pointer-events: none` บนชั้น overlay, gridStagger เปลี่ยนแค่ transform/opacity)

## 5. Input / การควบคุม
ไม่มี input ของผู้เล่น

## 6. คะแนนและความยาก
ไม่เกี่ยวกับคะแนน

## 7. Progression
ไม่มี

## 8. Content / config surface
ตัวเลือกของแต่ละชิ้น (จำนวน, จังหวะ stagger, รายชื่อ token สี, preset `board` / `dialog` / `all` / `none`)

## 9. UX / หน้าจอ
| ชิ้น | ไฟล์ | ใช้ทำ |
|---|---|---|
| wave | `wave.ts` | เด้งเรียงจังหวะแบบสปริง (dom / reading / diagonal) |
| sparkles | `sparkles.ts`, `SparkleStars.svelte` | ดาวดวงเล็กๆ วิ๊งๆ 4 และ 5 แฉก รอบขอบพื้นที่ |
| confetti | `confetti.ts` | กระดาษโปรยพาสเทลบน canvas เฉพาะ host ผสมดาว 4 แฉก วงกลม สี่เหลี่ยม |
| starReveal | `starReveal.ts` | ดาวที่ได้เด้งขึ้นทีละดวงพร้อม overshoot |
| gridStagger | `gridStagger.ts` | ช่องกระดาน N×N โผล่จากตรงกลางออกไปด้านนอก (~420 ms) |
| composer | `WinCelebration.svelte`, `composition.ts` | ประกอบชิ้นที่เปิดไว้ |

## 10. Data & telemetry
ไม่มี

## 11. Dependencies + เวอร์ชัน
ไม่มีโมดูลอื่นที่ต้องพึ่ง (`dependsOn: {}`); npm: `canvas-confetti`, `motion`

## 12. คำถามที่ยังเปิดอยู่ / Backlog
- **[backlog]** หน้าทดลองเอฟเฟกต์ในแล็บ
- **[backlog]** ใช้ gridStagger / win celebration ในมินิเกมอื่น

## 13. Changelog (ผูกกับเวอร์ชันโมดูล)
| เวอร์ชัน | แอป | การเปลี่ยนแปลง |
|---|---|---|
| 0.1.0 | – | โมดูลแรก: wave, sparkles, confetti, starReveal, gridStagger และ WinCelebration |
