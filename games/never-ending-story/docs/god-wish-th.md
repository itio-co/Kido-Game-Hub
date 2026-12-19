# God Mode Wish: คำขอจากในเกมถึงห้องแชตพัฒนา (เอกสารเทคนิค)

โมดูล: `god-mode@1.12.0` (ฝั่งแอป) และ `god@2.18.0` (ฝั่ง API + หน้าแอดมิน) GDD อยู่ที่ `src/modules/god-mode/GDD.md` และ `src/modules/god/GDD.md`

## 1. ภาพรวมของโฟลว์

1. คนที่เปิดโหมด GOD แล้วแตะไอคอนลอย เลือก Make a wish เพื่อเปิดหน้ารายการคำขอ บรรทัดแรกเป็นปุ่ม Make a Wish จากนั้นกลุ่ม Your Whish (คำขอของผู้ใช้ที่ยังไม่สำเร็จ) และ the wish come true!! (คำขอที่สำเร็จแล้ว)
2. กด Make a Wish แล้วเปิดหน้า Wish Request แยกต่างหาก เป็น wizard 3 ขั้นแบบตอนโพสต์ Facebook (ตัวบอกขั้นด้านบน ปุ่มย้อนกลับ/ถัดไปด้านล่าง ปุ่มปิด × อยู่ขวาสุดของหัว):
   1. **เขียน:** ช่อง «หัวข้อ» ไม่เกิน 60 ตัวอักษร (มีตัวนับ) แล้วตามด้วยช่อง «รายละเอียด» สูงราว 4 บรรทัด คำใบ้ «เขียนคำขอของคุณ» ทั้งสองช่องมีกรอบชั้นเดียว ใต้กล่องมีปุ่ม «แนบรูป» เลือก «ถ่ายหน้าจอเกม» (ซ่อนหน้า เหลือปุ่ม Capture ที่ไอคอนลอย `capture.ts`) หรือ «เลือกรูปจากเครื่อง» (`pickImage.ts` ย่อเป็น JPEG ไม่เกิน ~150 KB) สูงสุด 6 รูป เอารูปออกได้ ถัดไปได้เมื่อมีหัวข้อ รายละเอียดเว้นว่างได้
   2. **แท็ก** (เฉพาะเมื่อมีรูป ไม่มีรูปข้ามไปขั้นสรุป): แตะรูปเพื่อปักหมุดเลขลำดับ (จุดแตะอยู่บนรูป ไม่ทะลุไปชั้นเลื่อนด้านหลัง) พิมพ์โน้ตสั้นๆ ในช่องใต้รูป กด «เสร็จ» หรือถังขยะเพื่อลบหมุด เครื่องมือ «ปากกา» ลากวาดบนรูปได้ หมุดที่ไม่มีโน้ตถูกทิ้งเมื่อออกจากขั้นนี้ ไม่แท็กก็ไปต่อได้
   3. **สรุป:** แสดงหัวข้อ รายละเอียด รูป หมุดและโน้ต การ์ดมี padding ชั้นเดียว มีปุ่ม «แก้ไข» กลับไปขั้น 1 หรือ 2 แล้วกด «ส่งคำขอ»
   ยกเลิกหรือส่งคำขอแล้วกลับไปหน้ารายการ
3. แผ่น `WishSheet.svelte` เป็นหน้าฟอร์มคำขอใหม่เท่านั้น ไม่มีรายการคำขอในหน้าเดียวกัน ตรรกะขั้นอยู่ที่ `wishWizard.ts` ร่างและหมุดอยู่ที่ `wishDraft.ts` (ขั้นปัจจุบันเก็บใน `draft.step`)
4. กดส่ง: `POST {APP_BASE}/api/wishes` ครั้งเดียว ส่ง `{text, wishTitle, screenshots, state, route, appVersion}` (`wishTitle` ไม่เกิน 60 ตัวอักษร ว่างได้สำหรับไคลเอนต์เก่า `text` คือรายละเอียดต่อท้ายด้วย `[รูป.หมุด] โน้ต` ถ้ารายละเอียดว่างจะใช้หัวข้อแทน และ `state.wishMedia` เก็บพิกัดหมุด) (`screenshots` = ภาพทั้งหมดที่แนบ สูงสุด 6 ภาพ ภาพแรกคือภาพหลัก ไคลเอนต์เก่าส่ง `screenshot` ภาพเดียวได้ยังรับอยู่) คำขอที่บันทึกก่อนมีหัวข้ออ่านได้ตามเดิม (`wishTitle` เป็น null)
5. เซิร์ฟเวอร์ตรวจสิทธิ์ `wishes:create` กรองความลับซ้ำ จำกัดขนาด ประทับเวลา สร้างลิงก์ตรวจข้อมูลอายุ 7 วัน และเก็บลง D1 ถ้าผู้ส่งเป็นบทบาท God (`god` / `super_god` / `a_god` / เซสชันรหัสผ่าน) คำขอถูกเก็บเป็น `accepted` ทันที พร้อมแถวตรวจสอบ `accept` และถือว่าอ่านแล้วเมื่อเปิด flag `feature:wish-accepted-actions` (`nes-god-wish-auto-approve`, Wish #20) ผู้ส่งที่ไม่ใช่ God ยังเริ่มที่ `new`
6. ห้องแชตพัฒนาดึงคำขอที่ยังไม่อ่านด้วย `GET /api/god/wishes?since=…&unread=1` (หรือสคริปต์ `nes-wishes.py`) แล้วนำไปทำ

## 2. การถ่ายภาพหน้าจอ (`capture.ts`)

ไม่มีไลบรารี: โคลน DOM ของกรอบโทรศัพท์พร้อม computed style แปลงรูป พื้นหลัง และ canvas เป็น data URL ฝังฟอนต์ของเกม แล้ววาดผ่าน SVG `foreignObject` ลง canvas และบีบเป็น JPEG ให้ไม่เกิน ~150 KB (ลดความกว้าง 720→360 px และคุณภาพทีละขั้น)

- องค์ประกอบที่มี `data-wish-skip` (ไอคอน GOD) ไม่อยู่ในภาพ และไอคอนถูกซ่อนระหว่างถ่าย
- ถ่ายไม่ได้ (เบราว์เซอร์ปฏิเสธ หรือ DOM ใหญ่เกิน 4000 โหนด) → แผ่นยังเปิด ส่งได้เฉพาะข้อความและ state (`screenshot: null`)
- ข้อจำกัด: ภาพของ `::before/::after`, วิดีโอ และ canvas ที่ถูกปนเปื้อนจะไม่ติดมา

## 3. API

การส่งคำขอและการอ่านรายการ/รายละเอียด/ภาพต้องผ่าน `requireRole(..., 'god')` (เซสชันรหัสผ่านแอดมินซึ่งเป็น super_god หรือ Bearer ของผู้เล่น god / super_god) การทำเครื่องหมายว่าอ่านแล้วยังต้องเป็น super_god เท่านั้น ไม่มีสิทธิ์ตอบ 401 (ไม่มีเซสชัน/โทเคน) หรือ 403 (มีแต่บทบาทไม่พอ) การเขียนข้ามไซต์ได้ 403 จากกฎ same-origin เดิมของ Worker เมื่อส่งด้วย Bearer เซิร์ฟเวอร์เก็บ `playerId` และบทบาทตอนส่งไว้ด้วย

| เมธอด | เส้นทาง | หมายเหตุ |
|---|---|---|
| POST | `/api/wishes` (ชื่อย่อของ `/api/god/wishes`) | เก็บคำขอ ตอบ `{ok, wish}` ต้องมี `wishes:create` ผู้ส่งที่เป็น God ได้ `status: accepted` ทันที |
| GET | `/api/god/wishes?since=&unread=1&limit=&order=&page=` | เมทาดาทาอย่างเดียว ไม่มีภาพและ state ค่าเริ่มต้น `page=1` ตอบ `page`, `pageSize`, `total` ต้องมีบทบาท god ขึ้นไป |
| GET | `/api/god/wishes/:id` | เมทาดาทา + `state` ที่กรองแล้ว ต้องมีบทบาท god ขึ้นไป |
| GET | `/api/god/wishes/:id/screenshot` | ไฟล์ภาพที่ 0 (`private, no-store`) ต้องมีบทบาท god ขึ้นไป |
| GET | `/api/god/wishes/:id/images/:n` | ไฟล์ภาพที่ n (1–5) ของคำขอที่แนบหลายภาพ สิทธิ์เหมือน `/screenshot` |
| POST | `/api/god/wishes/mark-read` | `{ids:[…]}` สูงสุด 100 ตอบ `{marked}` เฉพาะ super god |

- `since`: ISO เช่น `2026-11-28T09:00:00+07:00` หรือ `2026-11-28` (= 00:00 เวลากรุงเทพฯ) ค่าว่าง = ตั้งแต่ต้น เปรียบแบบ «มากกว่าหรือเท่ากับ»
- `unread=1`: เฉพาะ `read_at` ว่าง `limit` เริ่มต้น 50 สูงสุด 200 `order=desc` ใหม่สุดก่อน (หน้าแอดมิน) ค่าเริ่มต้นเก่าสุดก่อน
- ฟิลด์ของ wish: `id, createdAt (ISO UTC), createdMs, dayBangkok, text, route, screen, title, appVersion, modules, userAgent, inspectUrl, inspectExpiresAt, screenshotUrl, screenshotMime, imageCount, images, stateUrl, readAt` (`images` = `[{index,url}]` ภาพที่ 0 ถึง 5 `screenshotUrl` = ภาพที่ 0 คงไว้ให้ผู้อ่านเก่า)

ข้อผิดพลาด: `bad-json` `empty-text` `bad-screenshot` `bad-state` `bad-since` `bad-ids` (400) · `unauthorized` (401) · `not-found` (404) · `text-too-long` `screenshot-too-large` `too-many-images` `images-too-large` `state-too-large` `too-large` `too-many-ids` (413) · `rate-limited` (429) · `image-store-failed` (500)

## 4. การเก็บและขีดจำกัด

D1 ตาราง `god_wishes` และ `god_wish_images` (`worker/schema.sql`, `worker/migrations/005_wishes.sql`, `016_wish_images.sql`) Worker รัน `CREATE TABLE IF NOT EXISTS` เองตอนใช้ครั้งแรก

| เรื่อง | ค่า |
|---|---|
| ภาพ | JPEG/PNG/WebP เก็บเป็น base64 ตรวจ magic bytes ทุกภาพ ภาพละไม่เกิน 400 KB (ไคลเอนต์บีบเหลือราว 150 KB) |
| จำนวนภาพ | สูงสุด 6 ภาพต่อคำขอ รวมถอดรหัสแล้วไม่เกิน 1.2 MB ภาพที่ 0 อยู่ในคอลัมน์ `shot_b64` ของ `god_wishes` (คำขอเก่าที่มีภาพเดียวไม่ต้อง migrate) ภาพที่ 1–5 อยู่ตาราง `god_wish_images` แถวละภาพ (`worker/migrations/016_wish_images.sql`) รายการ (list) ไม่ select base64 เลย body ของ `POST` สูงสุด 2 MB |
| ข้อความ | 1–2000 ตัวอักษร |
| state | กรองความลับซ้ำ (ชื่อฟิลด์ token/password/secret/authorization/cookie/credential, JWT, `Bearer …`) ไม่เกิน 200 KB |
| body | ไม่เกิน 900 KB |
| อัตรา | ไม่เกิน 10 คำขอใน 10 นาที (นับรวมทุกคน เพราะมีแต่ผู้ดูแล) เกินตอบ 429 |
| เวลา | `created_at` (มิลลิวินาที) `created_iso` (UTC) `day_bkk` (YYYY-MM-DD กรุงเทพฯ) |
| ลิงก์ตรวจข้อมูล | ใช้กลไก snapshot เดิม (KV, ลงนามด้วย `GOD_ADMIN_PASSWORD`) อายุ 7 วัน หลังหมดอายุยังอ่าน state เดิมได้จาก `GET /api/god/wishes/:id` |

ไม่มี resource หรือ secret ใหม่ใน Cloudflare ใช้ D1 `DB`, KV `ASSETS_KV` และ `GOD_ADMIN_PASSWORD` เดิม

## 5. ดึงคำขอเข้าห้องแชตพัฒนา

สคริปต์ `/workspace/nes-tools/nes-wishes.py` (เฉพาะ production) อ่านรหัสผ่านแอดมินจาก env `NES_GOD_PASSWORD` เท่านั้น ไม่พิมพ์ ไม่เขียนลงดิสก์

```bash
export NES_GOD_PASSWORD=...             # ตั้งก่อนใช้ (ยังไม่ได้ตั้งบนเครื่องนี้)
nes-wishes.py --since 2026-11-28        # เฉพาะที่ยังไม่อ่าน บันทึกที่ /workspace/nes-wishes/<id>/
nes-wishes.py --since 2026-11-28 --all  # รวมที่อ่านแล้ว
nes-wishes.py --since 2026-11-28 --mark-read   # ดึงแล้วทำเครื่องหมายว่าอ่านแล้ว
nes-wishes.py --since 2026-11-28 --list        # แค่ดูรายการ
```

แต่ละโฟลเดอร์มี `wish.md` (ข้อความ + เมทาดาทา), `wish.json` (เมทาดาทา + state) และ `screenshot.jpg` (ถ้าแนบหลายภาพ ภาพที่เหลือเป็น `screenshot-2.jpg` …)

## 6. สิ่งที่ต้องมีตอน deploy

- D1: ไม่ต้องรันมิเกรชันก็ได้ (Worker สร้างตารางเอง) หรือรัน `005_wishes.sql` ครั้งเดียว (ตอนใช้หลายภาพ รัน `016_wish_images.sql` ก่อน deploy ด้วย)
- Secret/binding ใหม่: ไม่มี
- ใช้ได้จริงเมื่อ `GOD_ADMIN_PASSWORD` ตั้งอยู่แล้ว (เป็นเงื่อนไขของโหมด GOD อยู่แล้ว)
