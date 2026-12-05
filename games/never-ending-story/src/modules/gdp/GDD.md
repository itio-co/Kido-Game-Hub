# GDD: Game Design Proposals (`gdp`)

| ฟิลด์ | ค่า |
|---|---|
| kind | admin |
| เวอร์ชัน | 1.0.2 |
| เทมเพลต | `docs/gdd/TEMPLATE.md` |
| อ้างอิง | `docs/modules.md`, `docs/gdp/README.md` |

## 1. จุดประสงค์ / Pitch
เก็บข้อเสนอออกแบบเกม (Game Design Proposal, GDP) และการตัดสินใจไว้เป็นรายการของตัวเอง แยกจาก GDD ของแต่ละโมดูล GDD บอกว่าโมดูลทำอะไรอยู่ตอนนี้ ส่วน GDP บอกว่าเสนอจะเปลี่ยนอะไร ตัดสินใจว่าอย่างไร และเปลี่ยน GDD ไหน คล้าย ADR แต่ใช้กับการออกแบบเกม

## 2. แฟนตาซีของผู้เล่น
ไม่ใช่หน้าของผู้เล่น ผู้ใช้คือเจ้าของเกมและทีมใน God admin: เห็นข้อเสนอทั้งหมดในที่เดียว เลือกรับหรือไม่รับ แล้วตามไปดู GDD ที่เปลี่ยน

## 3. Core loop
1. มีไอเดียใหม่ (จากเจ้าของ หรือคำขอ wish ที่จัดเป็นประเภท `gdp`) เขียนเป็น GDP สถานะ «เสนอ»
2. ทีมอ่านและแสดงความเห็นใต้ GDP
3. เจ้าของเปลี่ยนสถานะเป็น «รับแล้ว» หรือ «ไม่รับ» ข้อเสนอที่รับแล้วลิงก์ไป GDD ของโมดูลที่จะเปลี่ยน
4. ทำเสร็จเปลี่ยนเป็น «ทำแล้ว» ถ้ามีข้อเสนอใหม่มาแทน ตั้งเป็น «ถูกแทนที่» พร้อมรหัส GDP ที่มาแทน

## 4. กฎและ invariants
- รหัสเป็น `GDP-NNNN` เรียงต่อจากรหัสล่าสุด ไม่ใช้ซ้ำ ไม่มีการลบ GDP
- `type` เป็นหนึ่งใน `minigame` `event` `episode` `mode` `system` หรือว่าง ค่าอื่นตอบ 400 `bad-type`
- สถานะมี 5 ค่า: `proposed` `accepted` `rejected` `implemented` `superseded` เปลี่ยนเป็นสถานะเดิมไม่ได้ (409)
- `superseded` ต้องมี `superseded_by` เป็น GDP อื่นที่มีอยู่จริง และแทนที่ตัวเองไม่ได้ เปลี่ยนเป็นสถานะอื่นจะล้าง `superseded_by`
- `gddModules` (GDD ที่จะเปลี่ยน) แสดงเป็นลิงก์ไปหน้า GDD ของโมดูลเมื่อสถานะเป็น `accepted` หรือ `implemented` สถานะอื่นแสดงเป็นป้ายจาง
- `sourceWishIds` เก็บแค่ wish id แสดงเป็นรหัสล้วน ไม่ดึงข้อมูลผู้เล่นหรือเนื้อหา wish มาแสดง โมดูลนี้ไม่แก้ตารางของ wish
- D1 เป็นแหล่งจริง ไฟล์ `docs/gdp/GDP-NNNN-*.md` ใช้ seed เท่านั้น seed ใส่แถวใหม่ หรืออัปเดตแถวที่ยังตรงกับไฟล์เมื่อ `seed_rev` ใหม่กว่า แถวที่ถูกแก้หรือเปลี่ยนสถานะใน God แล้ว (`seed_rev` เป็น NULL) จะไม่ถูกทับ
- ความเห็นลบแบบ soft delete (`deleted_at`) เจ้าของความเห็นลบของตัวเองได้ ผู้มี `gdp:write` ลบได้ทุกความเห็น
- รหัสผู้เล่นเก็บในคอลัมน์ audit (`created_by`, `updated_by`, `author_id`) แต่ API ส่งกลับแค่บทบาท (`god`, `super_god`, `password`, `seed`, `service`) และชื่อที่แสดง บัญชีระบบเก็บผู้เขียนเป็น `service:<ชื่อบัญชี>`
- Markdown แปลงด้วย `src/lib/markdown.ts` ซึ่ง escape HTML ก่อนเสมอ

## 5. Input / การควบคุม
- รายการ: แตะชิปสถานะเพื่อกรอง (เลื่อนแนวนอนได้บนมือถือ) แตะการ์ดเพื่อเปิดรายละเอียด
- รายละเอียด: ปุ่ม «แก้ไข» เปิดฟอร์ม ฟอร์มเปลี่ยนสถานะ (เลือกสถานะ ใส่ GDP ที่มาแทนเมื่อเลือก «ถูกแทนที่» และหมายเหตุ) ช่องเขียนความเห็นท้ายหน้า
- รายการโมดูลและ wish id พิมพ์คั่นด้วยจุลภาค

## 6. คะแนนและความยาก
ไม่มี

## 7. Progression
ไม่มี

## 8. Content / config surface
- เพิ่มหรือแก้ GDP จากไฟล์: เขียน `docs/gdp/GDP-NNNN-<slug>.md` (frontmatter ตาม `docs/gdp/README.md`) แล้วรัน `node scripts/gdp-seeds.mjs` เพื่อสร้าง `seeds.generated.ts` ใหม่ ถ้าแก้ไฟล์เดิมต้องเพิ่ม `seed_rev`
- `npm test` ตรวจว่า `seeds.generated.ts` ตรงกับไฟล์ใน `docs/gdp/`
- Seed: GDP-0001 อีเวนต์ก่อนคริสต์มาสสู่ 1.0.0, GDP-0002 Connecting Star (seed_rev 3, บังคับในคดี 02), GDP-0003 River Crossing, GDP-0004 Squirrel Go Nuts, GDP-0005 Lantern Shadow (เกมเงาโคม), GDP-0006 ผัดกับย่าด่านกลางคืน, GDP-0007 หลอดไฟกะพริบ (ยังไม่ผูกอีเวนต์), GDP-0008 บ้านปริศนาของปู่ (ตอนอีเวนต์ โถงประตู ขั้นป้ายกุญแจ และทางใครทางมันเล่นได้ 1–6 คน, seed_rev 5, ยังไม่ผูกวันปล่อย), GDP-0009 ช่วยกันเล่น ช่วยกันจำ (โหมดเล่นหลายคน ลดจำนวนคนได้, seed_rev 2, ยังไม่ผูกเวอร์ชัน)

## 9. UX / หน้าจอ
- หน้า `#/gdp` ใน God admin อยู่ในกลุ่มเมนู «ออกแบบเกม» บนมือถืออยู่ในลิ้นชัก «เพิ่มเติม» ไม่เพิ่มแท็บล่าง เพราะแท็บที่ 5 จะล้นจอ 360px
- รายการเป็นการ์ด: รหัส ป้ายสถานะ เวอร์ชันเป้าหมาย ชื่อ ป้ายประเภท และเวลาแก้ล่าสุด (ไม่โชว์โมดูลที่เกี่ยวข้องในรายการ — ดูได้ในหน้ารายละเอียด) หัวรายการมีปุ่ม «+ GDP ใหม่» เมื่อมี `gdp:write`
- รายละเอียด `#/gdp/GDP-0001`: ข้อมูล (ผู้เขียน ประเภท โมดูล GDD ที่เปลี่ยน wish id ต้นทาง ถูกแทนที่ด้วย/แทนที่ เวลา) ฟอร์มสถานะ เนื้อหา Markdown ความเห็น และประวัติ
- `#/gdp/new` ฟอร์มสร้าง ผู้ไม่มี `gdp:write` เห็นข้อความว่าดูได้อย่างเดียว
- ใช้ token ของธีมเท่านั้น เลย์เอาต์มือถือ 412x915 และ 360x740 ไม่ล้นแนวนอน ท้ายหน้าไม่ถูกแท็บล่างบัง (ใช้ `--god-tabs-clear` และ `scroll-padding-bottom` ของ god 2.14.2)

## 10. Data & telemetry (ฟิลด์บนเซิร์ฟเวอร์)
Migration `worker/migrations/017_gdp.sql` (Worker สร้างตารางเองด้วยเมื่อเรียกครั้งแรก)
- `gdp_proposals`: `id`, `title`, `status`, `type` (minigame / event / episode / mode / system หรือว่าง), `superseded_by`, `modules_json`, `gdd_modules_json`, `source_wish_ids_json`, `target_version`, `author`, `body`, `created_at`, `updated_at`, `created_by`, `updated_by`, `seed_rev`. คอลัมน์ `type` มาจาก migration `019_gdp_type.sql` (Worker เติมคอลัมน์เองได้ถ้าฐานยังไม่มี)
- `gdp_events`: ประวัติ `seed` / `create` / `edit` / `status` (สถานะก่อนและหลัง หมายเหตุ)
- `gdp_comments`: `id`, `gdp_id`, `author_id`, `author_name`, `body` (ไม่เกิน 4000 ตัวอักษร), `created_at`, `deleted_at`, `deleted_by`

API ใต้ `/never/api/god` (ผ่านการยืนยันตัวตนของ God ก่อน)
| เส้นทาง | สิทธิ์ |
|---|---|
| `GET /gdp?status=` | `gdp:read` |
| `GET /gdp/:id` (มี `events`, `supersedes`) | `gdp:read` |
| `POST /gdp`, `PUT /gdp/:id` (ส่ง `updatedAt` เพื่อกันเขียนทับ 409 `conflict`) | `gdp:write` |
| `POST /gdp/:id/status` `{status, supersededBy?, note?}` | `gdp:write` |
| `GET /gdp/:id/comments` | `gdp:read` |
| `POST /gdp/:id/comments` `{body}` | `gdp:read` + `gdp:comment` |
| `DELETE /gdp/:id/comments/:cid` | ของตัวเองใช้ `gdp:comment`, ของคนอื่นใช้ `gdp:write` |

สิทธิ์: super god และเซสชันรหัสผ่านผ่านทุกสิทธิ์ นโยบาย seed `pol_seed_god_gdp` ให้บทบาท god มี `gdp:read` และ `gdp:comment` (ธง `god_meta.seed_policies_gdp_v1` ใส่ให้ฐานข้อมูลเก่าด้วย) `gdp:write` ต้องให้ผ่านตัวแก้นโยบาย บัญชีระบบ (`nessa_…`) ที่ `god` ส่งเข้า `gdpApi` ใช้ scope ของบัญชีแทนนโยบาย D1

## 11. Dependencies + เวอร์ชัน
`core >=0.9.0` (ใช้ `src/lib/markdown.ts`, `src/lib/i18n`, `src/lib/roles`) God shell (`god` ^2.15.0) import `GdpPanel` จาก `index.ts` และ `gdpApi` จาก `server.ts` โมดูลนี้ไม่ import `god` เพื่อไม่ให้พึ่งกันวน God ส่งตัวเรียก API (`request`) เข้ามาเป็น prop

## 12. คำถามที่ยังเปิดอยู่ / Backlog
- **[backlog]** ค้นหาข้อความในรายการ GDP
- **[backlog]** แก้ไขความเห็น (ตอนนี้ลบแล้วเขียนใหม่)
- **[backlog]** สร้าง GDP จาก wish ที่จัดประเภทเป็น `gdp` ได้จากหน้า wish โดยตรง

## 13. Changelog (ผูกกับเวอร์ชันโมดูล)
| เวอร์ชัน | แอป | การเปลี่ยนแปลง |
|---|---|---|
| 1.0.2 | (รอ release) | หน้ารายการแสดงป้ายประเภทแทนโมดูลที่เกี่ยวข้อง ประเภทมี `minigame` `event` `episode` `mode` `system` (ป้ายไทย: มินิเกม อีเวนต์ ตอน โหมด ระบบ) โมดูลที่เกี่ยวข้องยังอยู่ในหน้ารายละเอียด เพิ่มคอลัมน์ `type` (migration 019) และ seed GDP-0001…0009 |
| 1.0.1 | 0.9.1 | เนื้อ seed: อัปเดต GDP-0002 (seed_rev 3) เพิ่ม GDP-0005 Lantern Shadow, GDP-0006 ผัดกับย่าด่านกลางคืน, GDP-0007 หลอดไฟกะพริบ (ยังไม่ผูกอีเวนต์) และ GDP-0008 บ้านปริศนาของปู่ และบัญชีระบบที่ได้รับ scope GDP เขียนและแสดงความเห็นได้ ผู้เขียนในประวัติเป็น `service:<ชื่อบัญชี>` ชื่อที่แสดงเป็นชื่อบัญชี |
| 1.0.0 | 0.9.0 | โมดูลใหม่: GDP พร้อมสถานะ 5 ค่า ลิงก์ GDD ที่จะเปลี่ยน wish id ต้นทาง ความเห็น และประวัติ ตาราง D1 `gdp_proposals` `gdp_events` `gdp_comments` (migration 017) seed GDP-0001 ถึง GDP-0004 จาก `docs/gdp/` สิทธิ์ `gdp:read` `gdp:comment` `gdp:write` หน้า `#/gdp` ใน God admin |
