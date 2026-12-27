# ย้าย D1 ของเกมจริงจาก ENAM ไป APAC (แผน + runbook)

สถานะ: **เตรียมไว้เท่านั้น ยังไม่สลับ** · kido story `nes-d1-apac-move` · ตรวจเมื่อ 27 ธ.ค. 2026 (เวลาไทย)

## สรุปสำหรับผู้ใช้

- ฐานข้อมูลเกมจริง D1 `nes-game` อยู่ฝั่งตะวันออกของอเมริกาเหนือ (ENAM) ผู้เล่นในไทยเข้าผ่าน colo กรุงเทพฯ ทุกคำสั่งที่คุยกับ D1 จึงต้องวิ่งข้ามมหาสมุทร การหมุนวงล้อลุ้นดาวหนึ่งครั้งคุยกับ D1 ต่อกันราว 12 รอบ จึงใช้เวลา 3.6–4.8 วินาที ทั้งที่เซิร์ฟเวอร์ประมวลผลแค่ราว 10 มิลลิวินาที
- แผนคือย้าย **ข้อมูลทั้งหมดทุกตาราง** ไปฐานข้อมูลใหม่ชื่อ `nes-game-apac` ที่สร้างด้วย `--location apac` แล้วย้ายฐานข้อมูลทดสอบ `nes-game-dev` ไม่ถูกแตะ
- การย้ายจริงจะทำ **หลังคุณตรวจแผนนี้และอนุมัติ** เท่านั้น
- ช่วงที่ผู้เล่นใช้งานเซิร์ฟเวอร์ไม่ได้ คาดว่า **ราว 10–20 นาที** (หยุดเขียนข้อมูล → คัดลอก → ตรวจ → สลับ binding → เปิดใช้งาน) ระหว่างนั้นหน้าเกมยังเปิดได้จากแคช แต่ทุก API ตอบ 503 และข้อมูลที่เกมเก็บคิวไว้ในเครื่อง (เซฟ สถิติ ชัยชนะ) จะส่งเองหลังเปิดใช้งาน
- ฐานข้อมูลเดิมเก็บไว้ ไม่ลบ ใช้ย้อนกลับได้

## 1. จุดที่อ้างถึง D1 เกมจริง

| ที่ | อ้างถึง | ต้องแก้ตอนสลับไหม |
|---|---|---|
| `games/never-ending-story/wrangler.jsonc` `d1_databases[0]` | `nes-game` / `65eaf360-4c9b-4a55-a8ec-e4d0be0e9d18` | **ใช่** Workers Builds deploy ด้วย `wrangler deploy -c games/never-ending-story/wrangler.jsonc` ไฟล์นี้คือตัวกำหนด binding จริง |
| `games/never-ending-story/.agents/tools/lib/common.sh:13` | `PROD_D1_ID` | ใช่ |
| `games/never-ending-story/.agents/tools/lib/deploy_prepare.py:18` | `PROD_D1_ID` (ใช้ใน `put_worker_js` บรรทัด ~219, 223, 254 และสรุปผลบรรทัด ~310) | ใช่ |
| `games/never-ending-story/.agents/tools/lib/deploy_assets.py:34, 93, 108` | import `PROD_D1_ID` และใช้เป็นค่า fallback เมื่อ binding `DB` หาย | ใช่ (ตามค่าใน deploy_prepare) |
| `games/never-ending-story/.agents/tools/README.md:48, 51` | id ของฐานข้อมูลที่ apply migration | ใช่ |
| `games/never-ending-story/docs/deploy-cloudflare.md:9` | ตารางทรัพยากร production | ใช่ |
| สำเนานอก repo `/workspace/nes-tools` (`lib/common.sh`, `lib/deploy_prepare.py`, `README.md`) | `PROD_D1_ID` เดียวกัน | ใช่ (ยังไม่ได้แก้) |
| `.github/workflows` | ไม่มี | — |
| `tests/deployMetadata.test.mjs` | ตรวจแค่ชื่อ binding `DB` ไม่ได้ตรึง id | ไม่ต้อง |

หมายเหตุเครื่องมือ deploy แบบตรง (ไม่ผ่าน wrangler): `put_worker_js` และ `deploy_assets.py` อ่าน binding ปัจจุบันของ Worker แล้วใช้ต่อ ถ้า binding `DB` ยังอยู่จะคง id ที่ใช้งานอยู่ ใช้ `PROD_D1_ID` เฉพาะเมื่อ binding `DB` หายไป แต่ก็ต้องอัปเดตให้ตรง

Cloudflare (ตรวจแบบอ่านอย่างเดียว 27 ธ.ค. 2026): Worker ที่ผูก D1 `nes-game` (`65eaf360-…`) มีแค่ `nes-game` (binding `DB`) · `nes-game-dev` ผูก `nes-game-dev` · `eldercare` ผูก `alai-care-log` · Worker อื่น (`itio-space`, `kido-auth-spike`, `kido-auth-ts`, `kido-design-studio`, `kido-ui-editor`, `nes-game-build-test-e99f27b`, `omega-factory*`) ไม่มี D1 · ไม่มี Pages project · ไม่มี cron ที่เขียน D1 นอกจาก GitHub team sync ของ `nes-game` เอง (ถูกหยุดด้วยสวิตช์ด้านล่าง)

## 2. สิ่งที่ตรวจใน schema (อ่านอย่างเดียวจาก `sqlite_master`)

| รายการ | ผล | ผลต่อการย้าย |
|---|---|---|
| ขนาด / ภูมิภาค | 6,500,352 ไบต์ · ENAM · read replication ปิด | เล็ก คัดลอกได้เร็ว |
| ตาราง | 86 ตารางผู้ใช้ (+ `sqlite_sequence`, + `_cf_KV` ของระบบที่อ่านไม่ได้และไม่ต้องคัดลอก) · 822 แถว | ตารางใหญ่สุดคือ `runs` 100 แถว |
| index | 169 | สร้างจาก SQL ใน `sqlite_master` |
| view / virtual table (FTS) | ไม่มี | export ได้ |
| trigger | 33 ตัว เป็นแบบ append-only (`BEFORE UPDATE`/`BEFORE DELETE` → `RAISE(ABORT)`) บนตารางหลักฐาน gamification และ `player_book_events` | INSERT ไม่โดน trigger แต่ถ้าต้องนำเข้าซ้ำ **ห้ามล้างด้วย DELETE** ให้ลบฐานใหม่ที่ยังไม่ใช้งานแล้วสร้างใหม่ |
| foreign key | เปิดอยู่ (`PRAGMA foreign_keys = 1`) · 28 ตารางมี REFERENCES · `foreign_key_check` ไม่พบแถวผิด | ใช้ `PRAGMA defer_foreign_keys` หรือสร้างตารางตามลำดับ |
| AUTOINCREMENT | 26 ตาราง · `sqlite_sequence` มี 19 แถว | ต้องคัดลอก `sqlite_sequence` ด้วย ไม่อย่างนั้น id ใหม่อาจซ้ำของเดิมที่ถูกลบไปแล้ว |
| **แถวใหญ่** | `god_wish_images.b64` ยาวสุด 194,092 ตัวอักษร (9 จาก 11 แถวเกิน 100 KB) · `god_wishes.shot_b64` ยาวสุด 195,712 (แถวรวมยาวสุด 214,209; 18 แถวเกิน 90 KB) | **สำคัญ:** D1 จำกัดคำสั่ง SQL ไว้ 100,000 ไบต์ ไฟล์ dump ที่มี INSERT แบบข้อความตรง ๆ ของแถวเหล่านี้จะนำเข้าไม่ได้ (`Statement too long`) ต้องส่งค่าแบบ bind parameter ซึ่งรับได้ถึง 2 MB ต่อค่า |

## 3. วิธีคัดลอกและตรวจ (สคริปต์)

ไม่ใช้ `wrangler d1 export` เพราะระหว่าง export ฐานต้นทางจะถูกบล็อก สคริปต์อ่าน schema จาก `sqlite_master` ผ่าน D1 `/query` แทน

| สคริปต์ | หน้าที่ |
|---|---|
| `scripts/d1-move/copy.mjs` | คัดลอกทั้งฐาน: สร้างตาราง → ใส่ข้อมูลทุกตารางด้วย bind parameter (แบ่งหน้าอ่านทีละ 50 แถว เขียนเป็นชุดไม่เกิน ~4 MB หรือ 200 คำสั่ง บน D1 แต่ละชุดนำหน้าด้วย `PRAGMA defer_foreign_keys = ON`) → ปรับ `sqlite_sequence` ให้เท่าต้นทาง → สร้าง index → สร้าง trigger (หลังใส่ข้อมูล จึงไม่ชน trigger แบบ append-only) · ค่าทุกค่ายังส่งเป็น bind parameter แต่ตัวเลขที่ bind มาถึง SQLite เป็น REAL (ทั้ง D1 REST และ node:sqlite) คอลัมน์ที่ไม่มี INTEGER affinity จะเก็บเป็น REAL ต่อไป โดยเฉพาะ `sqlite_sequence.seq` ที่ไม่มีชนิดข้อมูล สคริปต์จึงอ่าน `typeof()` จากต้นทาง และถ้าต้นทางเก็บเป็น INTEGER จะเขียนด้วย `CAST(? AS INTEGER)` เพื่อให้ชนิดการเก็บตรงกับ production |
| `scripts/d1-move/verify.mjs` | เทียบต้นทางกับปลายทาง: object ทุกตัวใน `sqlite_master` (ตาราง index trigger view), จำนวนแถวและแฮชเนื้อหา SHA-256 ต่อตาราง (เรียงแถวแล้วแฮช ไม่ขึ้นกับลำดับ แยกชนิดค่า null/ตัวเลข/ข้อความ), ชนิดการเก็บของทุกค่า (`typeof()` ต่อตาราง เพราะแฮชที่ผ่าน JSON มองไม่เห็นความต่างระหว่าง INTEGER 5 กับ REAL 5.0), `sqlite_sequence` รวมชนิดการเก็บของ `seq`, และ `PRAGMA foreign_key_check` บนปลายทาง · ไม่ผ่านจะจบด้วย exit 1 |
| `scripts/d1-move/lib.mjs` | ตัวเชื่อมฐานข้อมูล: `local:<ไฟล์>` (SQLite ในเครื่อง) หรือ `d1:<uuid>` (REST API `/query`) |

- ต้นทางเปิดแบบอ่านอย่างเดียว สคริปต์ยอมส่งเฉพาะ `SELECT` และ `PRAGMA` ที่อ่านค่า และเปิดไฟล์ในเครื่องแบบ read-only
- ปฏิเสธถ้าต้นทางกับปลายทางเป็นฐานเดียวกัน ถ้าปลายทางคือ production `nes-game` (`65eaf360-…`) หรือ dev `nes-game-dev` (`6a7404ed-…`) โดยไม่มีตัวเลือกใดปลดการปฏิเสธนี้ และถ้าปลายทางมี object อยู่แล้ว (ปลายทางต้องเป็นฐานใหม่ที่ว่าง)
- ข้อมูลรับรองของ D1 อ่านจาก env เท่านั้น: `CLOUDFLARE_ACCOUNT_ID` และ `CLOUDFLARE_API_TOKEN` (ต้นทางใช้สิทธิ์อ่าน D1 ได้ ปลายทางต้องมีสิทธิ์แก้ D1) ไม่พิมพ์ค่าออกมา
- ข้าม `_cf_KV` ซึ่งเป็นตารางภายในของ D1

```bash
cd games/never-ending-story
# คัดลอก production -> ฐาน APAC ใหม่
node scripts/d1-move/copy.mjs   --source d1:65eaf360-4c9b-4a55-a8ec-e4d0be0e9d18 --target d1:<NEW_APAC_ID>
# ตรวจ
node scripts/d1-move/verify.mjs --source d1:65eaf360-4c9b-4a55-a8ec-e4d0be0e9d18 --target d1:<NEW_APAC_ID>
```

### ผลซ้อมในเครื่อง (28 ธ.ค. 2026, หลังแก้ชนิดการเก็บ INTEGER)

อ่าน schema และข้อมูลทั้งหมดของ production `nes-game` แบบอ่านอย่างเดียว แล้วสร้างเป็นไฟล์ SQLite ในเครื่อง (`/tmp/nes-d1-apac-rehearsal/source.sqlite` ไม่อยู่ใน repo) ไฟล์ต้นทางนี้เคยเก็บ `sqlite_sequence.seq` เป็น REAL เพราะตอนสร้างไฟล์ bind ตัวเลขผ่าน node:sqlite จึงแปลงกลับเป็น INTEGER ก่อนซ้อม ให้ตรงกับ production จากนั้นคัดลอกไปไฟล์ใหม่และตรวจ

- copy: 86 ตาราง, 822 แถว, 94 index (อีก 75 index เป็นของ PRIMARY KEY/UNIQUE ที่ SQLite สร้างเองพร้อมตาราง), 33 trigger, `sqlite_sequence` 19 แถว ใช้เวลา ~0.15 วินาที
- verify: ทุกตาราง ok ทั้งแฮชเนื้อหาและชนิดการเก็บ, schema object ต้นทาง 213 = ปลายทาง 213, `sqlite_sequence` ตรงกันทั้งค่าและชนิดการเก็บ (`seq` เป็น INTEGER ทั้ง 19 แถว), `foreign_key_check` ไม่พบข้อผิด → `VERIFY OK`
- ลองทำให้ `seq` ปลายทางเป็น REAL: verify จับได้และจบด้วย `VERIFY FAILED` (exit 1) ส่วนผลซ้อมรอบก่อนหน้าซึ่งปลายทางเก็บ `seq` เป็น REAL ก็ถูกจับได้เช่นกัน
- รูป wish ขนาดใหญ่สุด (195,712 ตัวอักษร) คัดลอกครบ
- ไฟล์ต้นทางไม่เปลี่ยน (sha256 ก่อนและหลังเท่ากัน)
- การปฏิเสธทำงาน: ปลายทางที่ไม่ว่าง, ต้นทางกับปลายทางเป็นฐานเดียวกัน, ปลายทางเป็น dev
- เทสต์ `tests/d1Move.test.mjs` ผ่าน

ยังไม่ได้ซ้อมกับ D1 จริงบน Cloudflare เพราะยังไม่ได้รับอนุมัติให้สร้างฐานข้อมูล

## 4. สวิตช์หยุดเขียน `NES_MAINTENANCE` (ปิดไว้เป็นค่าเริ่มต้น)

- ตัวแปร plain-text บน Worker `nes-game` ชื่อ `NES_MAINTENANCE` ถ้าเป็น `"1"`: ทุก request ตอบ 503 `{"ok":false,"error":"maintenance"}` ยกเว้น `GET/HEAD /never/api/health` และ cron ข้ามการทำงาน ไม่ตั้งค่าหรือค่าอื่น = ทำงานปกติ
- ครอบคลุมหน้าแชร์ `/never/s/*` และ `/never/r/*` ที่บันทึกการเข้าชมลง D1 ด้วย และไฟล์หน้าเว็บก็ไม่ถูกส่ง (service worker ใช้สำเนาในแคชแทน)
- `/api/health` ยังตอบ 200 เกมจึงไม่เข้าโหมดออฟไลน์จาก health แต่คำตอบ 5xx ทำให้คิวเซฟ สถิติ และชัยชนะในเครื่องเก็บไว้ส่งทีหลัง (เซฟค้าง `dirty` แล้วส่งใหม่ครั้งถัดไป)
- **ไม่อยู่ใน `wrangler.jsonc`** เพราะ `wrangler deploy` ลบตัวแปรที่ไม่อยู่ใน config (ถ้าไม่ใช้ `--keep-vars`) ดังนั้น deploy ครั้งถัดไปจะปิดสวิตช์เอง ระหว่างช่วงหยุด ห้ามมี merge เข้า `main`
- ตั้งค่าโดยเพิ่ม binding `plain_text` `NES_MAINTENANCE=1` ใน settings ของ Worker (คง binding อื่นไว้ทั้งหมด) หรือผ่านหน้า dashboard แล้วตรวจว่า binding `DB` และ secret ยังอยู่ครบ
- โค้ดนี้อยู่ใน PR เตรียมงาน ต้อง merge และ deploy ขึ้น production ก่อนวันสลับจริง

## 5. ขั้นตอนสลับจริง (ทำหลังได้รับอนุมัติเท่านั้น)

เวลาเป็นค่าประมาณ ข้อมูลเล็กจึงน่าจะเร็วกว่านี้

0. **ก่อนวันสลับ (ไม่มีการหยุด):** merge PR นี้ผ่าน release ตามปกติ เพื่อให้โค้ดสวิตช์ขึ้น production · ซ้อมกับ D1 จริงหนึ่งรอบ: สร้างฐานซ้อม `nes-game-apac-rehearsal` (`--location apac`) รัน `copy.mjs` จาก production ไปฐานซ้อมโดยไม่หยุดเขียน แล้วรัน `verify.mjs` (จำนวนแถวอาจต่างเล็กน้อยเพราะ production ยังมีการเขียน แต่เป็นการทดสอบว่า REST API, bind parameter ของแถวใหญ่ และ batch ทำงานจริง) จากนั้นลบฐานซ้อมได้เมื่อคุณอนุมัติการลบ
1. **สร้างฐานใหม่** (ถ้ายังไม่ได้สร้างตอนซ้อม): `npx wrangler d1 create nes-game-apac --location apac` แล้วจด id ใหม่ ตรวจ `running_in_region` เป็น APAC ห้ามใช้ `--update-config`
2. **หยุดการเขียน** เลือกช่วงคนเล่นน้อย บันทึกเวลา ตั้ง `NES_MAINTENANCE=1` บน `nes-game` ตรวจ `GET /never/api/health` = 200 และ `GET /never/api/rules` = 503 `maintenance` รอ ~30 วินาทีให้ request ที่ค้างอยู่จบ
3. **คัดลอกทั้งฐาน:** `node scripts/d1-move/copy.mjs --source d1:65eaf360-4c9b-4a55-a8ec-e4d0be0e9d18 --target d1:<NEW_APAC_ID>` (schema, ข้อมูลทุกตาราง, `sqlite_sequence`, index, trigger)
4. **ตรวจ:** `node scripts/d1-move/verify.mjs --source d1:65eaf360-4c9b-4a55-a8ec-e4d0be0e9d18 --target d1:<NEW_APAC_ID>` ต้องได้ `VERIFY OK`
5. **ถ้าไม่ผ่าน:** ลบ `nes-game-apac` สร้างใหม่ แล้วทำข้อ 3–4 ซ้ำ (ห้าม DELETE เพราะ trigger append-only และสคริปต์ปฏิเสธปลายทางที่ไม่ว่าง) หรือยกเลิกโดยปิดสวิตช์ ระบบเดิมยังอยู่ครบ
6. **สลับ binding** ทำ PR สลับที่เปลี่ยน `database_name`/`database_id` ใน `wrangler.jsonc` เป็น `nes-game-apac` และ id ใหม่ พร้อมอัปเดตเครื่องมือใน repo และเอกสารตามตารางข้อ 1 แล้ว merge เข้า `main` ให้ Workers Builds deploy · ตรวจ settings ของ Worker ว่า binding `DB` เป็น id ใหม่ และ secret ยังอยู่ · อัปเดต `/workspace/nes-tools` ให้ตรงกัน
7. **เปิดใช้งาน** deploy ของขั้น 6 ลบ `NES_MAINTENANCE` ให้เองเพราะไม่อยู่ใน config ตรวจว่าไม่มี binding นี้แล้ว ถ้ายังอยู่ให้ลบ แล้วตรวจ `GET /never/api/rules` = 200
8. **ตรวจหลังสลับ** เข้าสู่ระบบ อ่านเซฟ หมุนวงล้อลุ้นดาวหนึ่งครั้ง เปิดหน้า GOD ดูรายการ wish และรูป ดูเวลา `POST /api/wheel/spin` ใน observability เทียบกับ 3.6–4.8 วินาทีเดิม และดูว่ามี error D1 หรือไม่
9. **เก็บฐานเดิม** `nes-game` (`65eaf360-…`) ไว้ไม่ลบอย่างน้อย 30 วัน (และอยู่ในช่วง Time Travel) ห้ามเขียนลงฐานเดิมหลังสลับ

เวลาหยุดโดยประมาณ: ข้อ 2 ~1 นาที · ข้อ 3 คัดลอก ~1–3 นาที · ข้อ 4 ตรวจ ~1–3 นาที · ข้อ 5 เฉพาะเมื่อไม่ผ่าน · ข้อ 6 ~3–6 นาที (รอ Workers Builds) · ข้อ 7–8 ~2 นาที รวมราว 10–20 นาที

## 6. ย้อนกลับ

- **ก่อนเปิดใช้งาน (ขั้น 7):** ปิดสวิตช์ ระบบยังใช้ฐานเดิม ไม่มีข้อมูลหาย
- **หลังเปิดใช้งานและยังไม่มีการเขียนใหม่บนฐานใหม่:** เปลี่ยน `wrangler.jsonc` กลับเป็น `nes-game` / `65eaf360-…` แล้ว deploy
- **หลังเปิดใช้งานและมีข้อมูลใหม่บนฐานใหม่แล้ว:** การกลับไปฐานเดิมจะทำให้ข้อมูลที่เขียนหลังสลับหาย ต้องหยุดเขียนอีกครั้ง คัดลอกข้อมูลจาก `nes-game-apac` กลับไปฐานเดิม (หรือฐาน ENAM ใหม่) แล้วจึงสลับ binding กลับ ทางเลือกนี้ต้องให้คุณตัดสินใจก่อนทำ
- Worker version rollback อย่างเดียวไม่พอ เพราะ binding ผูกกับเวอร์ชัน ให้ย้อนด้วยการเปลี่ยน config แล้ว deploy

## 7. ความเสี่ยง

- แถวรูป wish ใหญ่เกิน 100 KB ถ้าใช้ dump SQL ตรง ๆ จะนำเข้าไม่ได้ จึงใช้ bind parameter
- trigger append-only ทำให้การนำเข้าซ้ำทับของเดิมล้มเหลว ให้สร้างฐานใหม่แทน
- `sqlite_sequence` ถ้าไม่คัดลอก id ใหม่อาจซ้ำ
- deploy ระหว่างช่วงหยุดจะปิดสวิตช์และอาจคืน binding เดิม ห้าม merge เข้า `main` ระหว่างนั้น
- ตั้งตัวแปรผ่าน settings/dashboard อาจทำ binding อื่นหลุด ต้องตรวจ binding และ secret หลังตั้งและหลังลบ
- ข้อมูลที่ผู้เล่นทำระหว่างหยุดซึ่งเกมไม่ได้เก็บคิว (เช่น ส่ง wish หรือหมุนวงล้อ) จะไม่ถูกบันทึก ผู้เล่นต้องทำใหม่
- APAC เป็นแค่คำแนะนำตำแหน่ง ไม่รับประกันว่าอยู่สิงคโปร์ แต่ยังใกล้ไทยกว่า ENAM มาก
- Durable Objects (`LIVE_ROOMS`, `BOARD_LEADERBOARD`) ไม่ได้ย้ายและไม่เกี่ยวกับ D1 นี้

## 8. การตัดสินใจที่บันทึกไว้

- เตรียมแผนและ PR ก่อน ยังไม่สลับจริง (27 ธ.ค. 2026)
- การย้ายจริงทำหลังคุณตรวจแผนและอนุมัติ
- ย้ายข้อมูล D1 ของเกมทั้งหมด ทุกตาราง
