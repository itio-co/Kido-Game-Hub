# GDD: Game Design Proposals (`gdp`)

| ฟิลด์ | ค่า |
|---|---|
| kind | admin |
| เวอร์ชัน | 1.2.1 (มากับเกม 0.11.0) |
| เทมเพลต | `docs/gdd/TEMPLATE.md` |
| อ้างอิง | `docs/modules.md`, [itio-co/nes-gdp](https://github.com/itio-co/nes-gdp) |

## 1. จุดประสงค์ / Pitch
เก็บข้อเสนอออกแบบเกม (Game Design Proposal, GDP) และการตัดสินใจไว้เป็นรายการของตัวเอง แยกจาก GDD ของแต่ละโมดูล GDD บอกว่าโมดูลทำอะไรอยู่ตอนนี้ ส่วน GDP บอกว่าเสนอจะเปลี่ยนอะไร ตัดสินใจว่าอย่างไร และเปลี่ยน GDD ไหน คล้าย ADR แต่ใช้กับการออกแบบเกม

## 2. แฟนตาซีของผู้เล่น
ไม่ใช่หน้าของผู้เล่น ผู้ใช้คือเจ้าของเกมและทีมใน God admin: เห็นข้อเสนอทั้งหมดในที่เดียว เลือกรับหรือไม่รับ แล้วตามไปดู GDD ที่เปลี่ยน

## 3. Core loop
1. มีไอเดียใหม่ (จากเจ้าของ หรือคำขอ wish ที่จัดเป็นประเภท `gdp`) เขียนเป็น GDP สถานะ «เสนอ»
2. ทีมอ่านและคุยกันใน Pull Request ของ GDP นั้นบน GitHub (หนึ่ง GDP ต่อหนึ่ง PR: แก้ไขเป็นคอมมิต พูดคุยเป็นความเห็นใน PR merge เมื่อรับ ปิดเมื่อไม่รับ) หน้า GDP ดึงความเห็นนั้นมาแสดงให้อ่าน
3. เจ้าของเปลี่ยนสถานะเป็น «รับแล้ว» หรือ «ไม่รับ» ข้อเสนอที่รับแล้วลิงก์ไป GDD ของโมดูลที่จะเปลี่ยน
4. ทำเสร็จเปลี่ยนเป็น «ทำแล้ว» ถ้ามีข้อเสนอใหม่มาแทน ตั้งเป็น «ถูกแทนที่» พร้อมรหัส GDP ที่มาแทน

## 4. กฎและ invariants
- รหัสเป็น `GAME-` `EVENT-` `FEATURE-` + เลข 4 หลัก (`nes-pbac`) **เลขเท่ากับเลข PR ใน repo ของประเภทนั้น** (`nes-gdp-game` `nes-gdp-event` และ `nes-gdp-feature`) ไม่ใช้ซ้ำ (`itio-co/nes-infra` ไม่ใช่ repo GDP เป็น repo infra ส่วนตัวที่ a_god ดูแลเท่านั้น ไม่มีรหัส `INFRA-`) ไม่มีการลบ GDP ประเภทดูจากคำนำหน้ารหัสเสมอ (`type` ของ GDP ต่างหากจากประเภท repo) รหัสเดิม `GDP-NNNN` ใช้ค้นหาได้ต่อ (คอลัมน์ `legacy_id` และตารางตรึง `legacyIds.json`: GAME-0001…0009, FEATURE-0001…0004, GDP-0001 → EVENT-0004, GDP-0008 → EVENT-0005, GDP-0010 → EVENT-0002) เลข EVENT เรียงตามลำดับเนื้อเรื่อง (มติ t174u): EVENT-0001 เยี่ยมบ้านย่า (คดี 01) และ EVENT-0003 Halloween เป็น GDP ใหม่ไม่มีรหัสเดิม repo event ชุดแรกเปลี่ยนชื่อเป็น `nes-gdp-event-old` frontmatter มี `previous_id` (เลข EVENT ชุดแรก) แถวที่เคยเขียนด้วยเลขชุดแรกถูกย้ายให้ทั้งใน migration และตอน Worker เริ่มทำงาน
- **สิทธิ์ต่อ GDP** (PBAC): ผู้ที่ไม่มี `gdp:read` เลยได้ 403 GDP ที่อ่านไม่ได้ตอบ 404 (ไม่บอกว่ามีอยู่) อ่านได้แต่แก้ไม่ได้ได้ 403 แถวในรายการถูกกรองรายแถวและมี `access` ต่อแถว God ทั่วไปอ่าน GDP ประเภท game และ feature ตามเดิม **ไม่อ่านประเภท event** (อ่านได้เฉพาะสมาชิกกลุ่ม `event:*`) สร้าง GDP ต้องมี `gdp:edit` ของประเภทนั้นแบบไม่จำกัดขอบเขต
- ส่วนที่อยู่ระหว่าง `<!-- secret:start -->` และ `<!-- secret:end -->` ใน body ถูกแทนด้วย `[secret redacted]` สำหรับผู้ไม่มี `gdp:secret_read` ส่ง body ที่ถูกซ่อนกลับมาเหมือนเดิมได้ แต่ body อื่นถูกปฏิเสธ 403 `secret-protected`
- `type` เป็นหนึ่งใน `minigame` `event` `episode` `mode` `system` หรือว่าง ค่าอื่นตอบ 400 `bad-type`
- สถานะมี 5 ค่า: `proposed` `accepted` `rejected` `implemented` `superseded` เปลี่ยนเป็นสถานะเดิมไม่ได้ (409)
- `superseded` ต้องมี `superseded_by` เป็น GDP อื่นที่มีอยู่จริง และแทนที่ตัวเองไม่ได้ เปลี่ยนเป็นสถานะอื่นจะล้าง `superseded_by`
- `gddModules` (GDD ที่จะเปลี่ยน) แสดงเป็นลิงก์ไปหน้า GDD ของโมดูลเมื่อสถานะเป็น `accepted` หรือ `implemented` สถานะอื่นแสดงเป็นป้ายจาง
- `sourceWishIds` เก็บแค่ wish id แสดงเป็นรหัสล้วน ไม่ดึงข้อมูลผู้เล่นหรือเนื้อหา wish มาแสดง โมดูลนี้ไม่แก้ตารางของ wish
- D1 เป็นแหล่งจริง ไฟล์ GDP ใน repo สาธารณะ [itio-co/nes-gdp](https://github.com/itio-co/nes-gdp) (`gdp/GDP-NNNN-slug/GDP-NNNN-slug.md`) ถูกคอมไพล์เป็น `seeds.generated.ts` ด้วย `scripts/gdp-sync.sh` แล้วใช้ seed เท่านั้น seed ใส่แถวใหม่ หรืออัปเดตแถวที่ยังตรงกับไฟล์เมื่อ `seed_rev` ใหม่กว่า แถวที่ถูกแก้หรือเปลี่ยนสถานะใน God แล้ว (`seed_rev` เป็น NULL) จะไม่ถูกทับ ไฟล์ `seeds.generated.ts` คอมมิตไว้ในเกมเพื่อให้ build ออฟไลน์ได้
- ความเห็นลบแบบ soft delete (`deleted_at`) เจ้าของความเห็นลบของตัวเองได้ ผู้มี `gdp:write` ลบได้ทุกความเห็น
- รหัสผู้เล่นเก็บในคอลัมน์ audit (`created_by`, `updated_by`, `author_id`) แต่ API ส่งกลับแค่บทบาท (`god`, `super_god`, `password`, `seed`, `service`) และชื่อที่แสดง บัญชีระบบเก็บผู้เขียนเป็น `service:<ชื่อบัญชี>`
- Markdown แปลงด้วย `src/lib/markdown.ts` ซึ่ง escape HTML ก่อนเสมอ
- ความเห็นหลักของ GDP คือความเห็นใน PR บน GitHub (repo `itio-co/Kido-Game-Hub` เป็นสาธารณะ) ความเห็นที่เคยเขียนไว้ใน D1 ยังอยู่ครบ แสดงแยกเป็นส่วนเล็กชื่อ «ความเห็นเดิมในระบบ»
- หา PR ของ GDP-XXXX จากชื่อ PR ที่ขึ้นต้น `GDP-XXXX:` หรือชื่อ branch ที่ขึ้นต้น `gdp/XXXX-` เท่านั้น และต้องเป็น branch ใน repo เดียวกัน (PR จาก fork ไม่นับ กันคนนอกอ้าง GDP) ถ้ามีหลาย PR ให้เลือกที่เปิดอยู่ก่อน แล้ว merge แล้ว แล้วปิดแล้ว และใหม่สุดก่อน
- ดึงเฉพาะความเห็นสนทนา (`issues/{n}/comments`) และความเห็นในโค้ด (`pulls/{n}/comments`) ไม่เกิน 100 รายการต่ออย่าง อ่านอย่างเดียว ไม่เขียนกลับไป GitHub
- แคชใน Cloudflare Cache API 5 นาที (ล้มเหลวแคช 1 นาที เพื่อไม่ยิงซ้ำตอนติด rate limit 60 ครั้งต่อชั่วโมงของการเรียกแบบไม่ใช้ token) ถ้า GitHub ผิดพลาดหน้าไม่พัง แสดงข้อความแจ้งพร้อมลิงก์ไป PR หรือหน้าค้นหา PR
- Token อ่านอย่างเดียวเป็นทางเลือก ตั้งเป็น Worker secret ชื่อ `GDP_GITHUB_TOKEN` (อ้างอิงด้วยชื่อเท่านั้น) ไม่ตั้งก็ทำงานได้ ห้ามใส่ค่าในโค้ดหรือบันทึก log
- ลิงก์ที่ส่งไปหน้าเว็บต้องขึ้นต้น `https://github.com/` เท่านั้น

## 5. Input / การควบคุม
- รายการ: แตะชิปสถานะเพื่อกรอง (เลื่อนแนวนอนได้บนมือถือ) แตะการ์ดเพื่อเปิดรายละเอียด ป้าย «PR #n» มุมขวาบนของการ์ดเปิด PR บน GitHub
- รายละเอียด: ปุ่ม «แก้ไข» เปิดฟอร์ม ฟอร์มเปลี่ยนสถานะ (เลือกสถานะ ใส่ GDP ที่มาแทนเมื่อเลือก «ถูกแทนที่» และหมายเหตุ) ช่องเขียนความเห็นท้ายหน้า (ส่วนความเห็นเดิมในระบบ)
- รายการโมดูลและ wish id พิมพ์คั่นด้วยจุลภาค

## 6. คะแนนและความยาก
ไม่มี

## 7. Progression
ไม่มี

## 8. Content / config surface
- เพิ่มหรือแก้ GDP จากไฟล์ใน [itio-co/nes-gdp](https://github.com/itio-co/nes-gdp) เลย์เอาต์คือ `gdp/GDP-NNNN-<slug>/GDP-NNNN-<slug>.md` วางไฟล์ประกอบไว้ข้างกันได้ สคริปต์อ่านเฉพาะไฟล์ข้อเสนอที่รหัสตรงกับชื่อโฟลเดอร์ แล้วรัน `scripts/gdp-sync.sh` (shallow clone ลง `.gdp-src/` ที่ gitignore ไว้ แล้วสร้าง `seeds.generated.ts`) ถ้าแก้ไฟล์เดิมต้องเพิ่ม `seed_rev` ถ้าคลอนว่าง สคริปต์จะไม่ทับไฟล์ seed ที่คอมมิตไว้
- Frontmatter ของไฟล์ข้อเสนอ:

```yaml
---
id: GDP-0002
title: ชื่อข้อเสนอ
type: minigame              # minigame | event | episode | mode | system (optional)
status: proposed            # proposed | accepted | rejected | implemented | superseded
superseded_by:              # GDP-NNNN, required when status is superseded
modules: [event-core]       # related modules
gdd_modules: []             # GDDs an accepted proposal changes
source_wish_ids: []         # wish ids this came from (ids only)
target_version: 1.0.0
author: ชื่อผู้เขียน
created: 2026-12-05T14:35:00+07:00
seed_rev: 1
---
```

- `npm test` ตรวจว่า `seeds.generated.ts` ที่คอมมิตไว้ยังใช้ได้ และทดสอบสคริปต์ด้วยโฟลเดอร์ fixture (ไม่ต้องมีคลอน nes-gdp)
- Seed: GDP-0001 อีเวนต์ก่อนคริสต์มาสสู่ 1.0.0, GDP-0002 Connecting Star (seed_rev 3, บังคับในคดี 02), GDP-0003 River Crossing, GDP-0004 Squirrel Go Nuts, GDP-0005 Lantern Shadow (เกมเงาโคม), GDP-0006 ผัดกับย่าด่านกลางคืน, GDP-0007 หลอดไฟกะพริบ (ยังไม่ผูกอีเวนต์), GDP-0008 บ้านปริศนาของปู่ (ตอนอีเวนต์ โถงประตู ขั้นป้ายกุญแจ และทางใครทางมันเล่นได้ 1–6 คน, seed_rev 5, ยังไม่ผูกวันปล่อย), GDP-0009 ช่วยกันเล่น ช่วยกันจำ (โหมดเล่นหลายคน ลดจำนวนคนได้, seed_rev 2, ยังไม่ผูกเวอร์ชัน)

## 9. UX / หน้าจอ
- หน้า `#/gdp` ใน God admin อยู่ในกลุ่มเมนู «ออกแบบเกม» บนมือถืออยู่ในลิ้นชัก «เพิ่มเติม» ไม่เพิ่มแท็บล่าง เพราะแท็บที่ 5 จะล้นจอ 360px
- รายการเป็นการ์ด: รหัส ป้ายสถานะ เวอร์ชันเป้าหมาย ชื่อ ป้ายประเภท ป้าย «PR #n» เมื่อมี PR และเวลาแก้ล่าสุด (ไม่โชว์โมดูลที่เกี่ยวข้องในรายการ — ดูได้ในหน้ารายละเอียด) หัวรายการมีปุ่ม «+ GDP ใหม่» เมื่อมี `gdp:write`
- รายละเอียด `#/gdp/GDP-0001`: ข้อมูล (ผู้เขียน ประเภท โมดูล GDD ที่เปลี่ยน wish id ต้นทาง ถูกแทนที่ด้วย/แทนที่ เวลา) ฟอร์มสถานะ เนื้อหา Markdown ความเห็นจาก PR (ผู้เขียน เวลา Asia/Bangkok เนื้อหา Markdown ป้ายสถานะ PR ปุ่ม «ดู/ตอบใน PR #n» ลิงก์ «ดูใน GitHub» ต่อความเห็น และบอกที่ตำแหน่งไฟล์สำหรับความเห็นในโค้ด) ความเห็นเดิมในระบบ และประวัติ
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
| `GET /gdp/:id/comments` (ความเห็นเดิมใน D1) | `gdp:read` |
| `GET /gdp/:id/pr-comments` → `{status: ok / no-pr / unavailable, pr, comments, fetchedAt, cached, pullsUrl}` ความเห็นจาก PR บน GitHub (อ่านอย่างเดียว แคช 5 นาที) | `gdp:read` |
| `GET /gdp/pr-links?ids=GDP-0001,…` → `{links: {id: {number, url, state}}}` สำหรับป้าย PR บนรายการ (ใช้แคชเดียวกัน) | `gdp:read` |
| `POST /gdp/:id/comments` `{body}` | `gdp:read` + `gdp:comment` |
| `DELETE /gdp/:id/comments/:cid` | ของตัวเองใช้ `gdp:comment`, ของคนอื่นใช้ `gdp:write` |

สิทธิ์: super god และเซสชันรหัสผ่านผ่านทุกสิทธิ์ นโยบาย seed `pol_seed_god_gdp` ให้บทบาท god มี `gdp:read` และ `gdp:comment` (ธง `god_meta.seed_policies_gdp_v1` ใส่ให้ฐานข้อมูลเก่าด้วย) `gdp:write` ต้องให้ผ่านตัวแก้นโยบาย บัญชีระบบ (`nessa_…`) ที่ `god` ส่งเข้า `gdpApi` ใช้ scope ของบัญชีแทนนโยบาย D1

## 11. Dependencies + เวอร์ชัน
`core >=0.9.0` (ใช้ `src/lib/markdown.ts`, `src/lib/i18n`, `src/lib/roles`) God shell (`god` ^2.15.0) import `GdpPanel` จาก `index.ts` และ `gdpApi` จาก `server.ts` โมดูลนี้ไม่ import `god` เพื่อไม่ให้พึ่งกันวน God ส่งตัวเรียก API (`request`) เข้ามาเป็น prop

## 12. คำถามที่ยังเปิดอยู่ / Backlog
- **[backlog]** ค้นหาข้อความในรายการ GDP
- **[backlog]** แก้ไขความเห็น (ตอนนี้ลบแล้วเขียนใหม่)
- **[backlog]** เขียนความเห็นจากหน้า God แล้วโพสต์ไปที่ PR บน GitHub (ตอนนี้อ่านอย่างเดียว ต้องตอบใน PR) ต้องมี token แบบเขียนได้และตัดสินใจเรื่องชื่อผู้เขียน
- **[backlog]** ความเห็นใน PR เกิน 100 รายการต่ออย่าง (ยังไม่แบ่งหน้า) และ review ทั้งก้อน (Approve / Request changes)
- **[backlog]** สร้าง GDP จาก wish ที่จัดประเภทเป็น `gdp` ได้จากหน้า wish โดยตรง

## 13. Changelog (ผูกกับเวอร์ชันโมดูล)
| เวอร์ชัน | แอป | การเปลี่ยนแปลง |
|---|---|---|
| 1.2.1 | 0.11.0 | รีซิงก์ seed_rev ของ GAME-0001…0009 จาก nes-gdp-game · `applySeed` ไม่ทับ `status`/`superseded_by` · heal ครั้งเดียว (`god_meta.gdp_game_null_seed_rev_heal_v1`) ตั้ง `seed_rev=0` ให้แถว GAME ที่ถูกเคลียร์ (God เปลี่ยนสถานะ หรือ PUT ผ่าน never-gdp) เพื่อให้ seed ชุดใหม่เข้าตอน deploy โดยไม่ย้อนสถานะที่รับแล้ว |
| 1.2.0 | 0.10.1 | แยก GDP เป็น 3 repo: รหัส `GAME-/EVENT-/FEATURE-NNNN` (เลขเท่าเลข PR) พร้อม `legacy_id` และ migration `024_pbac.sql` (สร้างตารางใหม่ ย้าย id ใน events/comments ย้ายแถว EVENT จากเลขชุดแรกไปเลขตามเนื้อเรื่อง) · API กรองสิทธิ์ต่อประเภทและต่อแถว (`kind` `kinds` `access`) · `gdp:edit` `gdp:status` `gdp:moderate` `gdp:secret_read` (`gdp:write` ยังเป็นนามแฝง) · ส่วนลับใน body · PR ผูกด้วยเลข PR ใน repo ของประเภท · `scripts/gdp-sync.sh` ดึง 3 repo (ไม่รวม `nes-infra`) (repo ส่วนตัวใช้ `GDP_GITHUB_TOKEN` ผ่านชื่อ env เท่านั้น) seed ที่ commit มีเฉพาะ GAME · หน้า GDP มีตัวกรองประเภท ป้ายประเภท รหัสเดิม และปุ่มตามสิทธิ์ของแต่ละ GDP |
| 1.1.0 | 0.9.2 | หน้า GDP แสดงความเห็นจาก Pull Request ของ GDP นั้นบน GitHub (`GET /gdp/:id/pr-comments`, ดึงแบบอ่านอย่างเดียว แคช 5 นาที ล้มเหลวแล้วแสดงข้อความพร้อมลิงก์ PR) ป้าย «PR #n» บนรายการ (`GET /gdp/pr-links`) ความเห็นเดิมใน D1 ย้ายเป็นส่วนเล็ก «ความเห็นเดิมในระบบ» Token อ่านอย่างเดียวเป็นทางเลือก (`GDP_GITHUB_TOKEN`) ไม่มี migration ใหม่ |
| 1.0.2 | 0.9.2 | หน้ารายการแสดงป้ายประเภทแทนโมดูลที่เกี่ยวข้อง ประเภทมี `minigame` `event` `episode` `mode` `system` (ป้ายไทย: มินิเกม อีเวนต์ ตอน โหมด ระบบ) โมดูลที่เกี่ยวข้องยังอยู่ในหน้ารายละเอียด เพิ่มคอลัมน์ `type` (migration 019) และ seed GDP-0001…0009 |
| 1.0.1 | 0.9.1 | เนื้อ seed: อัปเดต GDP-0002 (seed_rev 3) เพิ่ม GDP-0005 Lantern Shadow, GDP-0006 ผัดกับย่าด่านกลางคืน, GDP-0007 หลอดไฟกะพริบ (ยังไม่ผูกอีเวนต์) และ GDP-0008 บ้านปริศนาของปู่ และบัญชีระบบที่ได้รับ scope GDP เขียนและแสดงความเห็นได้ ผู้เขียนในประวัติเป็น `service:<ชื่อบัญชี>` ชื่อที่แสดงเป็นชื่อบัญชี |
| 1.0.0 | 0.9.0 | โมดูลใหม่: GDP พร้อมสถานะ 5 ค่า ลิงก์ GDD ที่จะเปลี่ยน wish id ต้นทาง ความเห็น และประวัติ ตาราง D1 `gdp_proposals` `gdp_events` `gdp_comments` (migration 017) seed GDP-0001 ถึง GDP-0004 จาก `docs/gdp/` สิทธิ์ `gdp:read` `gdp:comment` `gdp:write` หน้า `#/gdp` ใน God admin |
