# GDD: flow-editor · Flow Editor อ่านอย่างเดียว (`flow-editor`)

> kido story `nes-flow-editor` · ขั้นที่ 2 ของแผน Scene / Game Flow Editor · สำหรับ God เท่านั้น ผู้เล่นไม่เห็น

| ฟิลด์ | ค่า |
|---|---|
| kind | admin |
| เวอร์ชัน | 0.1.7 |
| URL | `/never/editor` (ทุกขนาดจอ รวมมือถือ) |
| แฟล็ก | `feature:flow-editor` + `admin:access` (จาก `GET /api/god/me`) |
| อ้างอิง | `docs/design/flow-editor/PLAN.md`, `docs/design/flow-editor/SCHEMA.md` |

## 1. จุดประสงค์
ดูคดีทั้งเรื่องเป็นผืนผ้าใบแบบ UI Screen Flow: ทุกฉาก (ภาพจริง) ลูกศรพร้อมป้าย และจิ้มของแต่ละชิ้นเพื่อดู property โดยอ่านจากไฟล์ออกแบบ (`case02.yaml` + คลังโลก `world/*.yaml`) อย่างเดียว ยังไม่แก้ไฟล์

## 2–7. ผู้เล่น / loop / กฎ / input / คะแนน / progression
ไม่ใช่โมดูลที่ผู้เล่นเห็น ไม่มีผลต่อการเล่น

## 8. Content / config surface
- ข้อมูล: `scripts/flowEditorData.mjs` อ่าน YAML ตอน build แล้วเขียน `worker/editor-data.generated.ts` (TypeScript มี type `EditorData`, commit ไว้) ซึ่งถูก bundle เข้าไฟล์ Worker (ไม่อยู่ใน Static Assets) bundle ฝั่งเบราว์เซอร์ไม่มีข้อมูลคดี (ตั้งแต่ 0.1.2 มีตัวอ่าน YAML สำหรับโหมดช่องกรอก แต่ข้อความไฟล์มาจาก API หลังผ่านสิทธิ์)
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
| 0.1.7 | ภาพที่ยังไม่ publish และภาพเฉพาะ editor (ภาพอ้างอิง canonical, ภาพตั้งต้นใน assets-src) โหลดผ่าน `GET /api/god/asset/<file>` (God เท่านั้น, admin:access + feature:flow-editor) จาก R2 แบบไม่เปิดสาธารณะ; ภาพที่ publish แล้วยังมาจาก Static Assets เหมือนเดิม; ภาพที่ยังไม่ได้อัปโหลดแสดงเป็นกรอบว่าง |
| 0.1.6 | `nes-use-kido-ui-npm`: Device tab อ่าน scenario ของ Kido UI จาก `playgrounds/kido-ui/schemas` (ย้ายมาจาก `packages/kido-ui/demo/schemas` เพราะ `@itio/kido-ui` มาจาก npmjs.org แล้ว) |
| 0.1.4 | **เปิดใช้ได้ทุกขนาดจอ รวมมือถือ** (nes-flow-editor-mobile) ตัดข้อความ «ใช้ได้บนคอมพิวเตอร์เท่านั้น» ที่ขึ้นเมื่อจอกว้างไม่ถึง 1000px ออก · จอแคบกว่า 1000px แสดงทีละส่วน (ต้นไม้ / ผืนผ้าใบ / รายละเอียดหรือช่องกรอก) เลือกด้วยแถบสลับส่วน แตะรายการในต้นไม้แล้วเปิดส่วนรายละเอียดให้ · แถบบนและแถบแก้ไขขึ้นบรรทัดใหม่ได้ · กล่องโต้ตอบพอดีจอ · หุบนิ้วเพื่อซูมผืนผ้าใบ · จอ ≥ 1000px เหมือนเดิม |
| 0.1.3 | **PR เดียวต่อ God รวมทุกไฟล์ที่แก้** (คดีทุกคดีและ world/*.yaml อยู่ใน PR เดียวกัน) branch flow-editor/god-<login>-<เวลา UTC> จำ PR ไว้ใน D1 flow_editor_prs (แถวเดียวต่อ God) และข้อความที่ commit ล่าสุดของแต่ละไฟล์ใน flow_editor_pr_files (migration 030) · บันทึกไฟล์อื่นเพิ่ม commit เข้า PR เดิม ข้อมูล editor ที่สร้างใหม่คำนวณจากสำเนาบน branch ของ PR จึงไม่ทับไฟล์ที่ God บันทึกไว้ก่อน · กฎเดิมยังใช้: เปิดไฟล์แล้วเลือก main / PR ของตัวเอง, fork เมื่อไม่มีสิทธิ์เขียน, เลือก draft / พร้อมรีวิวตอนบันทึก, PR ปิดโดยไม่ merge ถามเปิดเดิมหรือเปิดใหม่, merge แล้วเปิด branch/PR ใหม่จาก main · ร่างยังแยกตาม God และไฟล์ · **ถ้ามีร่างค้างอยู่แล้วเลือก main หรือ PR ของตัวเอง จะเตือนก่อนเขียนทับ** ให้เลือก «ทำต่อจากร่าง» หรือ «ทิ้งร่าง แล้วเริ่มจาก main / PR» (nes-case01-flow) | · **รอบ 5:** บันทึกทีละครั้งต่อ God (lease ใน D1 flow_editor_locks) และอ่าน PR ที่จำไว้อีกครั้งใน lease ถ้า branch ขยับระหว่างบันทึก (GitHub ปฏิเสธการเลื่อน ref แบบไม่ fast-forward) จะสร้าง commit ใหม่บนหัวล่าสุดแล้วลองใหม่ ไม่ force · เริ่มบันทึกใหม่ไม่ลบ state ที่ค้างของแท็บอื่น จึงบันทึกจากสองแท็บพร้อมกันได้ · ร่างที่เริ่มจาก PR จำ head commit ของ PR ไว้ (base_sha) ถ้า PR มี commit ใหม่กว่า จะเตือนแบบเดียวกับคำเตือนร่าง พร้อมหมายเหตุว่า PR มีการแก้ไขใหม่กว่า
| 0.1.2 | **แก้ไขได้ทุกคดีใน editor (Case 01, Case 02 และคดีที่เพิ่มใน CASES) และ world/<dir>/*.yaml** ใช้สิทธิ์เดียวกัน (canEditCases ใน permission.ts: ตอนนี้ God ทุกคนที่เปิด editor ได้ แก้ได้ทุกไฟล์ ต่อไปจะเป็นระดับ Case Editor ของ God tiers ใน nes-god-plane) เลือกไฟล์ในแถบแก้ไข · แก้ได้ 2 แบบที่ให้ไฟล์เดียวกัน: **ช่องกรอก** (เลือกฉาก จุดกด step ลูกศร บท หรือรายการในคลังโลก แล้วแก้ทุกช่อง: ข้อความ จุดกด ลำดับ step ลูกศรระหว่าง step หรือ «แก้ทุกช่องของไฟล์») และ **YAML** (ข้อความทั้งไฟล์) ช่องกรอกแก้ YAML Document ในที่ (comment ลำดับ key และ quote คงเดิม ไฟล์ที่ไม่แก้ออกมาเหมือนเดิมทุกไบต์) ผืนผ้าใบและการตรวจตามที่แก้ (ไฟล์ world: ตัวตรวจคลังโลก + คดีต้องยังผ่าน) · **ร่างที่ยังไม่บันทึกเก็บบนเซิร์ฟเวอร์** แยกตาม God และไฟล์ (D1 flow_editor_drafts, migration 030 และสร้างเองตอนใช้ครั้งแรก) ทำต่อจากเครื่องอื่นได้ · เปิดไฟล์ที่มีร่างหรือ PR จาก editor ของตัวเอง ถามก่อนว่าจะเริ่มจาก **main, PR ของตัวเอง หรือร่าง** (อ่าน PR จาก GitHub สาธารณะ ไม่ใช้ token) · «บันทึกเป็น PR» เลือก **draft หรือพร้อมให้รีวิว** ทุกครั้ง แล้ว POST /api/god/editor-pr/start (God เท่านั้น: admin:access + feature:flow-editor + canEditCases, same-origin) เซิร์ฟเวอร์ตรวจก่อน ไม่ผ่าน 422 ไม่แตะ GitHub ผ่านแล้วยืนยันบัญชี GitHub ของ God (OAuth App เดียวกับการเชื่อม GitHub ในหน้า God, PKCE, scope public_repo) กลับมาที่ /never/god/github/editor แล้ว POST .../finish ตรวจซ้ำ แลก token ใช้ในคำขอนั้นเท่านั้น (ไม่เก็บ ไม่ log ไม่ส่งกลับ) ต้องเป็นบัญชีที่เชื่อมไว้ (ยังไม่เชื่อม = เชื่อมให้ และ sync ทีม PBAC ถ้าเปิด GITHUB_TEAM_SYNC) แล้ว commit เดียวมีไฟล์ที่แก้ + worker/editor-data.generated.ts ที่สร้างใหม่ **ในชื่อบัญชี GitHub ของ God** 1 PR ต่อ God ต่อไฟล์ (จำไว้ใน D1 flow_editor_prs): PR เปิดอยู่ = เพิ่ม commit (สลับ draft/ready ตามที่เลือก) · merge แล้ว = branch ใหม่จาก main · ปิดโดยไม่ merge = ถามก่อนว่า **เปิด PR เดิมกลับมา หรือเปิดใหม่** · บัญชีไม่มีสิทธิ์ push = **fork ไปที่บัญชีของ God แล้วเปิด PR จาก fork** PR ของ God คนอื่นไม่ถูกแตะ ถ้า main แก้ไฟล์หลังเวอร์ชันใน editor ก็บันทึกได้ branch เริ่มจาก commit ที่มีเวอร์ชันนั้น conflict ไปแก้ใน PR · ~~ใช้บนเดสก์ท็อปเท่านั้น~~ (0.1.4: เปิดได้ทุกขนาดจอ) · ข้อมูล editor เป็น TypeScript มี type (EditorData: caseFile, caseYaml, caseYamlSha ต่อคดี และข้อความ world) (nes-case01-flow) |
| 0.1.2 | Case 01 (event-01/case01.yaml, nes-case/0.2) เปิดได้ที่ /never/editor?event=case-01: กรอบห้องแยกตามช่วงเวลา ภาพ close-up การ์ตูนเปิด/จบและมินิเกมเป็น step ลูกศรช่วงเวลา (นาฬิกา/ปฏิทิน) และกรอบลิงก์ไป Case 02 · ฉากใช้ shot ของตัวเอง (scenes[].shot) (nes-case01-flow) |
| 0.1.1 | `/never/editor?event=<eventId>` เปิดข้อมูล flow ของอีเวนต์นั้น ถ้าไม่ส่ง `event` ใช้ค่าเริ่มต้น case-02 ถ้าไม่รู้จักหรือยังไม่มีข้อมูล แสดงข้อความภาษาไทยพร้อมลิงก์กลับไปหน้า Event Detail · ข้อมูล editor-data จัดเป็น `{ defaultEvent, events: { [eventId]: { caseDoc, worldFiles } } }` เพิ่มอีเวนต์ได้โดยเพิ่ม YAML ใน `CASES` (ยัง God เท่านั้นเหมือนเดิม) (`nes-god-event-detail`) |
| 0.1.0 | ข้อมูลคดีและคลังโลกย้ายไปอยู่หลัง `GET /api/god/editor-data` (God เท่านั้น) ไม่ฝังใน bundle ฝั่ง client; editor โหลดข้อมูลหลังผ่าน gate มีสถานะกำลังโหลดและโหลดไม่สำเร็จ (ลองใหม่) |
| 0.1.0 | รุ่นแรก: อ่านอย่างเดียว 4 แท็บ, กลุ่มตามบท, ลูกศรมีป้ายทุกเส้น, จุดกดต่อฉาก, กรอบตัวละครเปล่า |
