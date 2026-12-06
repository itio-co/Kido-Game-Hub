# GDD: เกมิฟิเคชัน (`gamification`)

| ฟิลด์ | ค่า |
|---|---|
| kind | feature |
| เวอร์ชัน | 1.2.0 |
| เทมเพลต | `docs/gdd/TEMPLATE.md` |
| อ้างอิง | GDD หลัก `docs/design/never-ending-story-game-spec-v0.4-th.md` · การออกแบบที่อนุมัติแล้ว DESIGN.md / SCHEMA.md (3 ธ.ค. 2569) |

## 1. จุดประสงค์ / Pitch
ความสำเร็จ (Achievement) เหรียญตรา (Badge) และเหรียญ (Coin) ที่ได้จากการเล่นจริง ทุกเหรียญมีหลักฐานโยงกลับไปถึงรอบเล่นที่ทำให้ได้ 1.0.0 มีความสำเร็จแรก **"เก็บ streak 7 วันติดกัน"** (Collect streak 7 days in a row) จ่าย **เหรียญ Streak** เข้ากระเป๋าผู้เล่น

## 2. แฟนตาซีของผู้เล่น
เล่นทุกวันแล้วได้เหรียญจริงเก็บสะสมเป็นกองในกระเป๋า ครบทุก 7 วันได้อีก เก็บไว้แลกของรางวัลภายหลัง

## 3. Core loop
1. ชนะเกมวันละครั้ง streak เพิ่ม (กติกา streak อยู่ใน `src/lib/streak.ts`)
2. เซิร์ฟเวอร์บันทึกวันนั้นเป็นหลักฐาน (`streak_days` + `gam_events`) โยงไปที่รอบเล่น (`runs`) หรือผลชนะ (`win_reports`)
3. ชนะครบ **7 วันติดกันโดยไม่ใช้ถ่าน** ได้ความสำเร็จ **«สตรีค 7 วันติด»** (7 Streak in a Row) + เหรียญสตรีค 1 เหรียญ ถ้าไม่ขาดต่อ ไต่ขั้น 14, 30, 60, 90 วัน (ขั้นเหล่านี้ยังไม่มีรางวัล เจ้าของจะกำหนดทีหลัง) ถ้าใช้ถ่านหรือขาดวัน การนับเริ่มใหม่ และได้ใหม่ในรอบถัดไป
4. แอปแจ้ง toast และอัปเดตเหรียญในกระเป๋า เปิดดูได้จากปุ่มกระเป๋าในห้องเรา

## 4. กฎและ invariants
- **วันสะอาด (clean days)** = จำนวนวันที่ชนะติดกันตั้งแต่ใช้ถ่านครั้งล่าสุด (หรือตั้งแต่สตรีครีเซ็ต) เก็บใน `StreakRecord.clean` (`src/lib/streak.ts`) ใช้ถ่าน = กลับเป็น 0 แล้ววันชนะถัดไปเป็นวันที่ 1 สตรีคเองยังเดินต่อตามกติกาเดิม ผู้เล่นเดิมที่ยังไม่มีค่านี้เริ่มที่ 0 (ไม่ backfill ย้อนหลัง เพราะประวัติแค่ 14 วันและวันที่ใช้ถ่านก่อนหน้าไม่แน่ชัด)
- ขั้นที่ N ของรอบสะอาดที่เริ่มวัน S ได้เมื่อวันสะอาด ≥ N และทุกวัน S..S+N−1 มีหลักฐานใน `streak_days` เป็นวันชนะจริง (วันที่ถ่านช่วยไว้ไม่นับ) ได้ครั้งเดียวต่อรอบต่อขั้น ไม่ได้ซ้ำในรอบเดิมแม้ครบ 14 วัน (ขั้น 14 เป็นความสำเร็จของมันเอง ไม่ได้เหรียญ 7 วันซ้ำ) `period_key` = วันแรกของรอบสะอาด `YYYY-MM-DD`
- จ่ายครั้งเดียวต่อรอบต่อขั้น: UNIQUE `(origin_player_id, achievement_id, tier, period_key)` + ledger `idem_key` + ดัชนี `coin_ledger_earn_once` ส่งซ้ำ/รีทรายไม่ได้เพิ่มเหรียญ
- เซิร์ฟเวอร์เป็นผู้ตัดสิน ไคลเอนต์แสดงผลอย่างเดียว ยอดเหรียญในเครื่อง (`nesg.wallet.v1`) เป็นแคชเพื่อแสดงตอนออฟไลน์
- หลักฐาน append-only: แก้หรือลบไม่ได้ (ทริกเกอร์ใน DB) ยกเว้น (ก) ย้ายเจ้าของตอนรวมบัญชี LINE (ต้องมี `player_merges` ก่อน) (ข) God ลบผู้เล่น (ต้องมี `gam_audit` action `erase-player` ก่อน)
- `player_id` = เจ้าของปัจจุบัน (ย้ายตอนรวมบัญชี) · `origin_player_id` = ผู้ที่ทำได้จริง (ไม่เปลี่ยน)
- ย้อนหลัง (backfill) ได้เฉพาะวันที่ยังอยู่ในประวัติ 14 วันของ record วันที่หายไปแล้ว = ช่วงนั้นไม่จ่าย (S3)
- God ลบรอบเล่นที่เป็นหลักฐาน → void + แถวชดเชย (reversal, revoke, reverse เหรียญไม่ให้ติดลบ) ไม่ลบจริง (S4)
- ledger หลายสกุลเงิน เริ่มที่ `streak-coin` (S5)
- ฐานข้อมูลที่ยังไม่รัน migration 015a: เกมเล่นได้ปกติ แค่ไม่มีการให้รางวัล · ที่ยังไม่รัน 020: ใช้ชุดตั้งต้นใน `achievements.json` (คีย์ `1.2.0` → `rules`) จ่ายเหรียญ 7 วันตามเดิม ขั้นที่ต้องการคอลัมน์ใหม่ (unique winner) ข้ามไปก่อน

- **ผ่านเกมครั้งแรก (1.1.0):** กฎของเจ้าของ (5 ธ.ค. 2569): ผ่านมินิเกมครั้งแรก ได้ความสำเร็จปลดล็อกเกมนั้น เล่นซ้ำได้จากเมนูมินิเกม ใช้กับทุกเกม ความสำเร็จคือ `first-clear:<รหัสเกม>` (รหัสเกม = รหัสโมดูล เช่น `cross`, `stirfry`, `stirfry-grandma`) นิยามเดียวใน `achievements.json` (`first-clear`, `perGame`) ครอบทุกเกม เกมใหม่ไม่ต้องเพิ่มรายการ ไม่มีเหรียญ ไม่เข้า ledger ของเซิร์ฟเวอร์ (`authority: client`) เก็บใน `flow.achievements` ของเซฟผู้เล่น ซึ่ง sync ขึ้นคลาวด์กับเซฟและรวมแบบ union ตอนรวมบัญชี LINE ให้ซ้ำไม่ได้ (idempotent) ฟังก์ชันล้วนอยู่ใน `firstClear.ts` (`withFirstClear`, `hasFirstClear`, `cleanAchievements`) ตัวเกี่ยวเกมอยู่ที่ `minigame-core` `recordClear` เวอร์ชันนิยาม 1.1.0 ทำให้รางวัล streak ใหม่ถูกบันทึก `def_version` เป็น 1.1.0 (กติกา streak เหมือน 1.0.0 ทุกค่า)

## 5. Input / การควบคุม
ไม่มี input ใหม่ในเกม ปุ่มกระเป๋าในห้อง (`room-bag-btn`) อยู่ขวาล่าง เหนือปุ่ม streak ขนาด 64px แตะแล้วเปิดกระเป๋า

## 6. คะแนนและความยาก
ไม่กระทบคะแนนเกม จำนวนเหรียญและเงื่อนไขของสตรีคอยู่ในตาราง `achievement_defs` (ชุดตั้งต้นใน `achievements.json` คีย์ตามเวอร์ชันโมดูล)

## 7. Progression
- ความสำเร็จ `streak-7-row` «สตรีค 7 วันติด» ทำซ้ำได้ทุกรอบสะอาด ได้เหรียญสตรีค 1 เหรียญ · `streak-14-row`, `streak-30-row`, `streak-60-row`, `streak-90-row` ไต่ต่อในรอบเดียวกัน รางวัลว่าง (`null`) รอเจ้าของกำหนด (ผู้ดูแลแก้ในตาราง `achievement_defs` ได้เมื่อมีหน้า admin)
- ความสำเร็จ `first-clear:<เกม>` ได้ครั้งเดียวต่อเกม ปลดล็อกเกมนั้นในเมนูมินิเกม (หน้าเต็มจอ «ความสำเร็จใหม่!» หลังไดอะล็อกผลชนะ ไม่ใช้โทสต์)
- เหรียญตราของแต่ละขั้น (badge id = `key` ของความสำเร็จ) ได้ครั้งแรกครั้งเดียวต่อขั้น (ถ้าถูก revoke ได้ใหม่ในรอบถัดไป)

## 8. Content / config surface
- `achievements.json` — นิยามตามเวอร์ชันโมดูล เวอร์ชัน `1.2.0` มี `rules` = ชุดตั้งต้นของตาราง `achievement_defs` (migration 020 ใส่แถวเดียวกัน) รันจริงอ่านจากตาราง ถ้าไม่มีตารางใช้ชุดตั้งต้น คีย์เก่า `1.0.0`/`1.1.0` ไม่แก้
- `items.json` — ชนิดไอเทม `coin` (`stackable: true`) และไอเทม `streak-coin` (ภาพ `public/img/items/streak-coin.png`)
- `locales/{th,en}.json` — ชื่อ/คำอธิบายความสำเร็จ toast ข้อความกระเป๋า

## 9. UX / หน้าจอ
- ห้องเรา: ปุ่มกระเป๋าเหนือปุ่ม streak มีจุดตัวเลขสีเหรียญ (`--coin`) เมื่อมีเหรียญ
- กระเป๋า (`room-bag-panel`): ใช้ ItemBox กองเหรียญแสดงเป็นช่องเดียวพร้อม ×N ตามด้วยของที่เก็บไว้ (`session.storage`)
- ผ่านเกมครั้งแรก: หน้าเต็มจอ `FirstClearPage` ของ `minigame-core` (หลังกดปุ่มในไดอะล็อกผลชนะ) การ์ดเกมในเมนูมินิเกมมีเหรียญ 🏅 เมื่อผ่านแล้ว
- ได้รางวัล: toast "สตรีค 7 วันติด สำเร็จ! ได้เหรียญสตรีค +1" (ขั้นที่ไม่มีรางวัลขึ้น "สตรีค 14 วันติด สำเร็จ!") · การ์ดสตรีค (`StreakPanel`) มีแถว **เหรียญสตรีค ×N** + บรรทัด "อีก X วันได้เหรียญถัดไป (ไม่ใช้ถ่าน)" + แถวความคืบหน้าของทุกขั้น (7/14/30/60/90 แถบ จำนวนวัน ป้ายรางวัล ได้แล้วกี่ครั้ง) ด้วย `AchievementList.svelte` ซึ่งใช้ซ้ำที่อื่นได้ (รับ `rows` กรองด้วย `kinds`)

## 10. Data & telemetry (ฟิลด์บนเซิร์ฟเวอร์)
D1 migration `015a_gam_evidence.sql` (15 ตาราง + ทริกเกอร์) และ `015b_gam_runs_void.sql` (`runs.voided_at`, `runs.voided_audit_id`) ต้องรันก่อน deploy Worker
- `streak_days` — วันละแถว (win/saved) โยง `run_session_id` / `win_report_id` / `settled_by_day_id`
- `gam_events` — `streak.day:<id>` พร้อม snapshot JSON + sha256 ของแหล่งที่มา
- `achievement_defs` (migration 020) — นิยามความสำเร็จ แก้ได้โดยไม่ deploy · `player_achievements` (+ `scope_key`, `exclusive` จาก 020) + `achievement_evidence` (ขั้น N = N แถว: proof ×(N−1) + trigger) + `achievement_reversals`
- `player_badges` (grant/revoke) · `coin_ledger` (earn/spend/adjust/reverse, `balance_after`) · `player_wallet` (แคช)
- `gam_audit` — ทุกการกระทำของ God/ระบบ (void-run, erase-player, merge)
- ยังไม่ใช้ในเวอร์ชันนี้: `counter_deltas`, `player_counters` (ไว้ให้ชนิดนับต่อคนในอนาคต), `rewards`, `reward_redemptions`, `redemption_status_log`
- API: `GET /never/api/players/me/wallet` → `{ wallet: { balances, recent } }` · `GET /never/api/players/me/achievements` → `{ rows: [{ key, kind, threshold, repeatable, uniqueWinner, reward, value, earned }] }` (ความสำเร็จที่ active + ความคืบหน้า + จำนวนครั้งที่ได้ ไม่นับที่ถูก reverse) · คำตอบ streak มี `unlocks` (`{ achievementId, kind, periodKey, badge, threshold, coins|null }`)
- localStorage: `nesg.wallet.v1` (แคชยอดเหรียญของผู้เล่นปัจจุบัน แสดงอย่างเดียว)

## 11. Dependencies + เวอร์ชัน
`core >=0.8.6`, `item ^1.1.0` (ชนิดไอเทม stackable) · ผู้ใช้โมดูลนี้: `god ^2.14.0` (void), `user-admin ^1.1.1` (erase), core `lineLink` (merge), Worker (`streak.ts`, `/players/me/wallet`)

## 12. คำถามที่ยังเปิดอยู่ / Backlog
- **[backlog]** ย้าย Leaderboard และ แข่งขัน (Challenge) เข้าโมดูลนี้ (0.9.0 move-only)
- **[open]** ความสำเร็จผ่านเกมครั้งแรกเก็บฝั่งไคลเอนต์ (ในเซฟ) ยังไม่มีหลักฐานฝั่งเซิร์ฟเวอร์ ถ้าต้องกันโกงหรือให้รางวัลต้องเพิ่มตาราง/migration และเชื่อมกับ `runs`
- **[backlog]** เหรียญตราและหน้ารวมความสำเร็จ (0.9.2) · แลกของรางวัล (0.10.0)
- **[backlog]** หน้า admin และ API จัดการความสำเร็จ/รางวัล (story `nes-achievement-admin`) · เหรียญสตรีคใช้แลกของยังไม่เปิด (ยอดเก็บอย่างเดียว มีที่ให้ต่อ: `rewards`, `reward_redemptions`) · ชนิดความสำเร็จอื่นยังไม่สร้าง ดู §14.4
- **[backlog]** กระเป๋าในคดีแสดงจำนวนเหรียญ (อ่านอย่างเดียว)

## 13. Changelog (ผูกกับเวอร์ชันโมดูล)
| เวอร์ชัน | แอป | การเปลี่ยนแปลง |
|---|---|---|
| 1.2.0 | 0.9.3 | ระบบความสำเร็จแบบทั่วไป ขับด้วยตาราง `achievement_defs` (migration 020: `key`, `kind`, `threshold`, `scope`, `scope_key`, `period`, `repeatable`, `unique_winner`, `reward_type`, `reward_amount`, `active`) และ `evaluate(db, player, kind, progress)` ให้ส่วนอื่นของเกมเรียกได้ · ผู้ใช้รายแรก: **สตรีค 7 วันติด** (7 Streak in a Row) เหรียญสตรีค 1 เหรียญต่อ 7 วันชนะติดกันโดยไม่ใช้ถ่าน ขั้น 14/30/60/90 วันยังไม่มีรางวัล ใช้ถ่านหรือขาดวันเริ่มนับใหม่ (`StreakRecord.clean`) แทนกติกา 1.1.0 เดิม (ช่วง 7 วันของ streak ≥5 วันชนะ 10 เหรียญ) ที่ได้ไปแล้วคงอยู่ใน ledger · `GET /players/me/achievements` · `AchievementList.svelte` ใช้ซ้ำได้ · แถวเหรียญสตรีคและความคืบหน้าทุกขั้นในการ์ดสตรีค · `achievements.json` เพิ่มคีย์ `1.2.0` |
| 1.1.0 | 0.9.2 | ความสำเร็จ «ผ่านเกมครั้งแรก» (`first-clear`) ใช้กับทุกมินิเกม ปลดล็อกเกมในเมนูมินิเกม เก็บใน `flow.achievements` ของเซฟ (ไม่มีเหรียญ ไม่แตะ ledger) `achievements.json` เพิ่มคีย์ `1.1.0` (คีย์ `1.0.0` ไม่แก้) |
| 1.0.0 | 0.8.7 | โมดูลใหม่ ความสำเร็จ "เก็บ streak 7 วันติดกัน" (ช่วง 7 วันของ streak ≥5 วันชนะ) จ่ายเหรียญ Streak 10 เหรียญ/ช่วง + เหรียญตราครั้งแรก หลักฐาน append-only ครบ (migration 015a/015b) กระเป๋าเหรียญ `GET /players/me/wallet` ปุ่มกระเป๋าในห้อง วงจรชีวิต erase / merge / void |

## 14. ระบบความสำเร็จแบบทั่วไป (1.2.0)
ความสำเร็จเป็นข้อมูลในตาราง ไม่ใช่โค้ดเฉพาะสตรีค ฟีเจอร์ไหนในเกมก็รายงานความคืบหน้าเข้ามาได้ สตรีคเป็นผู้ใช้รายแรกเท่านั้น หน้า admin และ API จัดการ (story `nes-achievement-admin`) ทำภายหลัง โดยแก้ตารางเดียวกันนี้

### 14.1 ตาราง `achievement_defs` (migration `020_achievements.sql`)
| คอลัมน์ | ความหมาย |
|---|---|
| `id` | เลขแถว |
| `key` | รหัสคงที่ ไม่ซ้ำ เก็บใน `player_achievements.achievement_id` และเป็น badge id (เช่น `streak-7-row`) |
| `kind` | ชนิดตัวกระตุ้น ตอนนี้มีเฉพาะ `streak_days` ฟีเจอร์ใหม่เพิ่มชนิดโดยเรียก `evaluate` ด้วยชื่อชนิดนั้น |
| `threshold` | ค่าที่ความคืบหน้าต้องถึง (วัน/จำนวน) ≥ 1 |
| `scope` | `player` (ต่อคน) หรือ `global` (กระดานร่วม ใช้กับ `unique_winner`) |
| `scope_key` | ว่าง = ใช้กับทุก scope key ที่ผู้เรียกส่งมา (เช่นทุกเกม) · มีค่า = เฉพาะ key นั้น |
| `period` | `none` · `day` · `week` (เริ่มวันจันทร์) · `month` (ตามเวลาไทย UTC+7) |
| `repeatable` | 1 = ได้อีกทุกรอบ (สตรีค: รอบสะอาดใหม่) หรือทุกช่วงเวลา · 0 = ครั้งเดียว (หรือครั้งเดียวต่อช่วงเวลาถ้ามี `period`) |
| `unique_winner` | 1 = มีผู้ได้คนเดียวต่อ (`key`, scope key, ช่วงเวลา) ต้องเป็น `scope = global` |
| `reward_type`, `reward_amount` | ประเภทรางวัล (`streak_coin` ก่อน) และจำนวน ว่างทั้งคู่ = ยังไม่มีรางวัล (CHECK ให้ว่างพร้อมกันหรือมีพร้อมกัน จำนวน ≥ 1) |
| `active` | 0 = ปิด ไม่ให้ได้เพิ่ม (ของที่ได้ไปแล้วคงอยู่) |
| `sort`, `created_at`, `updated_at` | ลำดับแสดง และเวลา (ms) |

ชุดตั้งต้น (ตรงกับ `achievements.json` คีย์ `1.2.0` → `rules` และ `schema.sql`): `streak-7-row` 7 วัน ได้ `streak_coin` ×1 · `streak-14-row`, `streak-30-row`, `streak-60-row`, `streak-90-row` รางวัลว่าง ทั้งหมด `streak_days` `repeatable` `active` ใส่ด้วย `INSERT OR IGNORE` จึงไม่ทับสิ่งที่ admin แก้

ตารางที่เกี่ยวข้อง: การได้ความสำเร็จ = แถวใน `player_achievements` (เดิม) เพิ่ม `scope_key TEXT NOT NULL DEFAULT ''` และ `exclusive INTEGER NOT NULL DEFAULT 0` กับดัชนี UNIQUE บางส่วน `player_achievements_exclusive (achievement_id, tier, scope_key, period_key) WHERE exclusive = 1` ให้ unique winner ปลอดภัยเมื่อแข่งกัน (ผู้แพ้แทรกไม่ได้ คืน `null`) ความคืบหน้าของสตรีคอยู่ใน `player_streak.record_json` (`clean`) ชนิดนับต่อคนในอนาคตใช้ `counter_deltas`/`player_counters` ที่มีอยู่แล้ว

### 14.2 กุญแจ idempotency
`player_achievements.period_key` = `grantKey(rule, { runKey, scopeKey, now })` (`rules.ts`):
- มี `period` → ช่วงเวลา (`2026-12-06` / `2026-11-30` วันจันทร์ของสัปดาห์ / `2026-12`)
- ไม่มี `period` และ `repeatable` → `runKey` ที่ผู้เรียกส่ง (สตรีค: วันแรกของรอบสะอาด)
- ไม่มี `period` และไม่ `repeatable` → ว่าง (ครั้งเดียวตลอดกาล)
- มี scope key → นำหน้าด้วย `<scopeKey>@`
ซ้ำกุญแจเดิมไม่ได้ (UNIQUE เดิม + ledger `idem_key`) ส่งซ้ำ/รีทรายจึงไม่ได้ซ้ำ

### 14.3 API ฝั่งเซิร์ฟเวอร์ (`src/modules/gamification/server.ts`)
```ts
// ฟีเจอร์รายงานความคืบหน้า แล้วได้ความสำเร็จที่ถึงเกณฑ์ (ทุกกฎ active ของ kind นั้น)
evaluate(db, playerId, kind, {
  value,                 // ความคืบหน้าปัจจุบันของ kind (เช่นวันสะอาด)
  runKey?,               // ระบุรอบ สำหรับกฎ repeatable ที่ไม่มี period
  scopeKey?,             // เช่น game id สำหรับกฎต่อเกม / unique winner
  now,                   // ms
  proofFor(rule),        // { ids: gam_events id ที่เป็นหลักฐาน (ตัวสุดท้ายเป็น trigger), start?, end? } หรือ null = พิสูจน์ไม่ได้ ข้ามไว้
}) -> Promise<Unlock[]>  // { achievementId, kind, periodKey, badge, threshold, coins|null }

loadRules(db)            // แถวของ achievement_defs (ไม่มีตาราง = ชุดตั้งต้น)
playerAchievements(db, playerId, { [kind]: value })  // แถวของ GET /players/me/achievements
```
- ได้ความสำเร็จ = แถว `player_achievements` + หลักฐาน (`achievement_evidence`) + เหรียญตรา + (ถ้ามีรางวัล) แถว `coin_ledger` และอัปเดตกระเป๋า ทั้งหมดใน batch เดียว (ธุรกรรมเดียว)
- ประเภทรางวัลขยายได้: `REWARD_CURRENCY` ใน `rules.ts` แปลง `reward_type` เป็นสกุลเงินของกระเป๋า (`streak_coin` → `streak-coin`) เพิ่มประเภทใหม่ = เพิ่มแถวตรงนั้น (และไอเทมใน `items.json` ถ้าต้องโชว์ในกระเป๋า) ประเภทที่ไม่รู้จัก ได้ความสำเร็จแต่ไม่ให้รางวัล และ log เตือน
- ผู้เรียกต้องห่อด้วย try/catch ไม่ให้ล้มเกม (สตรีคทำแบบนั้น) ผู้ใช้รายแรก: `recordStreakEvidence` ส่ง `value = clean` และ `proofFor` = เหตุการณ์ `streak.day` ของ N วันสะอาดแรก

### 14.4 ชนิดที่ยังไม่สร้าง (เป็นแค่ตัวอย่างความหลากหลาย)
สคีมารองรับไว้แล้ว แต่ยังไม่มีโค้ดผู้เรียกและไม่มีแถวชุดตั้งต้น: ความสำเร็จแบบนับต่อคน (เช่นเล่นจบ X เกม ใช้ `player_counters`) และแบบแข่งกันทั้งระบบ (เช่น เล่นเกมนี้เป็นคนแรกในเดือนนี้ ใช้ `scope = global`, `period = month`, `unique_winner = 1`, `scope_key` = เกม) การทดสอบ `gamStreakCoins.test.mjs` พิสูจน์กลไก unique winner ด้วยแถวทดสอบชั่วคราว ไม่ได้เปิดในเกม

### 14.5 หน้าจอ
`AchievementList.svelte` (ส่งออกจาก `index.ts`): props `rows` (`AchievementRowData[]` จาก `fetchAchievements()` หรือของที่ส่งเอง) และ `kinds` (กรอง) ชื่อแถวมาจากข้อความ `gam.ach.<kind>.name` (`{n}` = threshold) ชนิดใหม่ต้องเพิ่มข้อความชื่อ/คำอธิบายใน `locales/{th,en}.json`
