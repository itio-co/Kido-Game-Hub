# GDD: flow-editor · Flow Editor อ่านอย่างเดียว (`flow-editor`)

> kido story `nes-flow-editor` · ขั้นที่ 2 ของแผน Scene / Game Flow Editor · สำหรับ God เท่านั้น ผู้เล่นไม่เห็น

| ฟิลด์ | ค่า |
|---|---|
| kind | admin |
| เวอร์ชัน | 0.1.1 |
| URL | `/never/editor` (desktop) |
| แฟล็ก | `feature:flow-editor` + `admin:access` (จาก `GET /api/god/me`) |
| อ้างอิง | `docs/design/flow-editor/PLAN.md`, `docs/design/flow-editor/SCHEMA.md` |

## 1. จุดประสงค์
ดูคดีทั้งเรื่องเป็นผืนผ้าใบแบบ UI Screen Flow: ทุกฉาก (ภาพจริง) ลูกศรพร้อมป้าย และจิ้มของแต่ละชิ้นเพื่อดู property โดยอ่านจากไฟล์ออกแบบ (`case02.yaml` + คลังโลก `world/*.yaml`) อย่างเดียว ยังไม่แก้ไฟล์

## 2–7. ผู้เล่น / loop / กฎ / input / คะแนน / progression
ไม่ใช่โมดูลที่ผู้เล่นเห็น ไม่มีผลต่อการเล่น

## 8. Content / config surface
- ข้อมูล: `scripts/flowEditorData.mjs` อ่าน YAML ตอน build แล้วเขียน `worker/editor-data.generated.js` ซึ่งถูก bundle เข้าไฟล์ Worker (ไม่อยู่ใน Static Assets) ฝั่งเบราว์เซอร์ไม่มีตัวอ่าน YAML และไม่มีข้อมูลคดี
- API: `GET /api/god/editor-data` (`server.ts`) ตรวจ session แบบเดียวกับ `/api/god/me` ต้องมี `admin:access` และ `feature:flow-editor` ไม่มี session ตอบ 401 ไม่มีสิทธิ์ตอบ 403 สำเร็จตอบ `{ ok, data: { caseDoc, worldFiles } }` พร้อม `cache-control: no-store`
- ตรวจ bundle: `scripts/checkEditorBundle.mjs` ทำงานหลัง `vite build` ทุกครั้ง ค้นทุกไฟล์ใน `dist/` หาข้อความไทยของคดี 02 และ id ของคลังโลก ถ้าเจอ build ไม่ผ่าน
- `model.ts` (pure): `buildModel({ caseDoc, worldFiles })` คืนเฟรม กลุ่มตามบท ลูกศร ต้นไม้คดี/คลังโลก กล้องบนผัง และ `inspect(key)`
- กลุ่มบนผืนผ้าใบ = `chapters[]` ในไฟล์คดี (ตรวจโดย case-flow) + กลุ่ม «ฉากสำรวจห้อง» จาก `scenes[]`
- ลูกศรทุกเส้นมีป้าย: ไปฉากถัดไปใช้ป้ายปุ่มของขั้นนั้น (ไม่มีปุ่มใช้ «ต่อไป») หน้า→หน้า ชนะ/แพ้ รหัสถูก/ผิด ประตู และเดินไปห้อง
- จุดกดผูกกับฉากที่มันอยู่ (scene / step / page) วาดบนเฟรมนั้นเท่านั้น
- ตัวละครที่ยังไม่มี sprite แสดงเป็นกรอบเปล่ากับชื่อ

## 9. UX
แท็บบน: Flow / World / Map / Coverage · Flow: ซ้าย Component Tree ของคดี กลางผืนผ้าใบ (ลากเลื่อน Ctrl+ล้อซูม ปุ่มพอดีจอ minimap) ขวา Inspector · World: ต้นไม้คลังโลก ภาพ และ Inspector · Map: ผังบ้านกับจุดกล้องและลูกศรทิศ · Coverage: ตารางมุมกล้อง × เวลา · ลิงก์ deep link `?tab=&sel=`

## 10. Data
ไม่มีข้อมูลฝั่งเซิร์ฟเวอร์ Worker เสิร์ฟ `editor.html` ที่ `/never/editor` (noindex, frame DENY, no-referrer) ไม่ precache [backlog] แก้ไขแล้วบันทึกกลับเป็น YAML

## Changelog

| เวอร์ชัน | การเปลี่ยนแปลง |
|---|---|
| 0.1.2 | แก้ไข Case 01 ได้: ปุ่ม «แก้ไข» เปิดข้อความ case01.yaml ให้แก้ แล้ว «บันทึกเป็น PR» ส่งไป POST /api/god/editor-pr (God เท่านั้น: admin:access + feature:flow-editor, same-origin) เซิร์ฟเวอร์ตรวจ YAML ด้วยตัวตรวจ case-flow ก่อน ถ้าไม่ผ่านตอบ 422 และไม่แตะ GitHub ถ้าผ่านจะสร้าง branch ใหม่จาก main เขียน case01.yaml และ editor-data.generated.js ที่สร้างใหม่ แล้วเปิด PR เข้า main ให้รีวิว ใช้ GitHub App เดิมของ team sync (GITHUB_APP_ID / GITHUB_APP_PRIVATE_KEY อ้างด้วยชื่อเท่านั้น) ถ้ายังไม่ตั้งค่าหรือ App ไม่มีสิทธิ์เขียน ตอบ 503/502 และไม่เขียนอะไร ค่าเริ่มต้นชั่วคราว (รอเจ้าของตัดสิน): branch ใหม่ + PR ใหม่ทุกครั้งที่บันทึก, PR เป็นชื่อ GitHub App, base = main |
| 0.1.2 | Case 01 (event-01/case01.yaml, nes-case/0.2) เปิดได้ที่ /never/editor?event=case-01: กรอบห้องแยกตามช่วงเวลา ภาพ close-up การ์ตูนเปิด/จบและมินิเกมเป็น step ลูกศรช่วงเวลา (นาฬิกา/ปฏิทิน) และกรอบลิงก์ไป Case 02 · ฉากใช้ shot ของตัวเอง (scenes[].shot) (nes-case01-flow) |
| 0.1.1 | `/never/editor?event=<eventId>` เปิดข้อมูล flow ของอีเวนต์นั้น ถ้าไม่ส่ง `event` ใช้ค่าเริ่มต้น case-02 ถ้าไม่รู้จักหรือยังไม่มีข้อมูล แสดงข้อความภาษาไทยพร้อมลิงก์กลับไปหน้า Event Detail · ข้อมูล editor-data จัดเป็น `{ defaultEvent, events: { [eventId]: { caseDoc, worldFiles } } }` เพิ่มอีเวนต์ได้โดยเพิ่ม YAML ใน `CASES` (ยัง God เท่านั้นเหมือนเดิม) (`nes-god-event-detail`) |
| 0.1.0 | ข้อมูลคดีและคลังโลกย้ายไปอยู่หลัง `GET /api/god/editor-data` (God เท่านั้น) ไม่ฝังใน bundle ฝั่ง client; editor โหลดข้อมูลหลังผ่าน gate มีสถานะกำลังโหลดและโหลดไม่สำเร็จ (ลองใหม่) |
| 0.1.0 | รุ่นแรก: อ่านอย่างเดียว 4 แท็บ, กลุ่มตามบท, ลูกศรมีป้ายทุกเส้น, จุดกดต่อฉาก, กรอบตัวละครเปล่า |
