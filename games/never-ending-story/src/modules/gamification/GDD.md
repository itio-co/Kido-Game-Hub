# GDD: เกมิฟิเคชัน (`gamification`)

| ฟิลด์ | ค่า |
|---|---|
| kind | feature |
| เวอร์ชัน | 1.5.3 |
| เทมเพลต | `docs/gdd/TEMPLATE.md` |
| อ้างอิง | GDD หลัก `docs/design/never-ending-story-game-spec-v0.4-th.md` · การออกแบบที่อนุมัติแล้ว DESIGN.md / SCHEMA.md (3 ธ.ค. 2569) |

## 1. จุดประสงค์ / Pitch
ความสำเร็จ (Achievement) เหรียญตรา (Badge) และเหรียญ (Coin) ที่ได้จากการเล่นจริง ทุกเหรียญมีหลักฐานโยงกลับไปถึงรอบเล่นที่ทำให้ได้ 1.0.0 มีความสำเร็จแรก **"เก็บ streak 7 วันติดกัน"** (Collect streak 7 days in a row) จ่าย **เหรียญ Streak** เข้ากระเป๋าผู้เล่น

## 2. แฟนตาซีของผู้เล่น
เล่นทุกวันแล้วได้เหรียญจริงเก็บสะสมเป็นกองในกระเป๋า ครบทุก 7 วันได้อีก เก็บไว้แลกของรางวัลภายหลัง

## 3. Core loop
1. ผู้เล่นที่ลงทะเบียนแล้วเข้าแอปวันละครั้ง streak เพิ่ม (daily check-in; กติกา streak อยู่ใน `src/lib/streak.ts`) การชนะมินิเกมไม่นับ streak อีก
2. เซิร์ฟเวอร์บันทึกวันนั้นเป็นหลักฐาน (`streak_days` + `gam_events`) วันจาก check-in ไม่มีรอบเล่นหรือผลชนะ จึงเก็บเป็น `source = 'backfill'` (ไม่มีแถวต้นทาง) ตาม CHECK เดิม ไม่ต้อง migration วันเก่าที่มาจากการชนะยังโยงไปที่รอบเล่น (`runs`) หรือผลชนะ (`win_reports`)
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
- ความสำเร็จ `streak-7-row` «สตรีค 7 วันติด» ทำซ้ำได้ทุกรอบสะอาด ได้เหรียญสตรีค 1 เหรียญ · `streak-14-row`, `streak-30-row`, `streak-60-row`, `streak-90-row` ไต่ต่อในรอบเดียวกัน รางวัลว่าง (`null`) รอเจ้าของกำหนด (God ตั้งในหน้า «รางวัลและความสำเร็จ» ได้เองโดยไม่ deploy ดู §14.6) · ตั้งแต่ 1.2.0 ความสำเร็จเหล่านี้คือเงื่อนไขบน metric `streak_in_a_row` (ดู §14)
- ความสำเร็จ `first-clear:<เกม>` ได้ครั้งเดียวต่อเกม ปลดล็อกเกมนั้นในเมนูมินิเกม (หน้าเต็มจอ «ความสำเร็จใหม่!» หลังไดอะล็อกผลชนะ ไม่ใช้โทสต์)
- เหรียญตราของแต่ละขั้น (badge id = `key` ของความสำเร็จ) ได้ครั้งแรกครั้งเดียวต่อขั้น (ถ้าถูก revoke ได้ใหม่ในรอบถัดไป)

## 8. Content / config surface
- `metrics.ts` — ทะเบียน metric (`METRICS`: key, label, description, unit) metric แรกคือ `streak_in_a_row` เพิ่ม metric = เพิ่มแถวที่นี่ + ข้อความ `gam.metric.<key>.label/.desc` + ให้ฟีเจอร์เรียก `setMetric`/`incrementMetric`
- `achievements.json` — นิยามตามเวอร์ชันโมดูล เวอร์ชัน `1.2.0` มี `rules` = ชุดตั้งต้นของตาราง `achievement_defs` (migration 020 ใส่แถวเดียวกัน 021 เติม metric และขั้น) รันจริงอ่านจากตาราง ถ้าไม่มีตารางใช้ชุดตั้งต้น คีย์เก่า `1.0.0`/`1.1.0` ไม่แก้
- `items.json` — ชนิดไอเทม `coin` (`stackable: true`) และไอเทม `streak-coin` (ภาพ `public/img/items/streak-coin.png`)
- `locales/{th,en}.json` — ชื่อ/คำอธิบายความสำเร็จ toast ข้อความกระเป๋า

## 9. UX / หน้าจอ
- ห้องเรา: ปุ่มกระเป๋าเหนือปุ่ม streak มีจุดตัวเลขสีเหรียญ (`--coin`) เมื่อมีเหรียญ
- กระเป๋า (`room-bag-panel`): ใช้ ItemBox กองเหรียญแสดงเป็นช่องเดียวพร้อม ×N ตามด้วยของที่เก็บไว้ (`session.storage`)
- ผ่านเกมครั้งแรก: หน้าเต็มจอ `FirstClearPage` ของ `minigame-core` (หลังกดปุ่มในไดอะล็อกผลชนะ) การ์ดเกมในเมนูมินิเกมมีเหรียญ 🏅 เมื่อผ่านแล้ว
- ได้รางวัล: toast "สตรีค 7 วันติด สำเร็จ!" (ขั้นที่ไม่มีรางวัลขึ้น "สตรีค 14 วันติด สำเร็จ!") · การ์ดสตรีค (`StreakPanel`) แสดงแถวจุดสัปดาห์ สตรีคสูงสุด ชนะทั้งหมด และปุ่มปิด — ไม่ลิสต์ขั้น 7/14/30/60/90 (ขั้นเหล่านี้อยู่ที่หน้า Achievement เท่านั้น ตั้งแต่ 1.3.1 ไม่ขึ้นกับ flag) · ถ้าผู้เล่นมี flag `feature:achievements-page` การ์ดมีลิงก์ไปหน้า Achievement พร้อมจำนวนที่ได้แล้ว ถ้าไม่มี flag ก็ซ่อนลิงก์ ไม่ดึงขั้นกลับมาแสดง · ตั้งแต่ 1.3.2 ไม่มีแถบ/ลิงก์ Achievement ในการ์ดสตรีคเลย · `AchievementList.svelte` ใช้ซ้ำที่หน้า Achievement และหน้า God (รับ `rows` กรองด้วย `kinds` หรือ `metrics`)

- หน้า God «รางวัลและความสำเร็จ» (`#/achievements`, `AchievementAdmin.svelte`): ตารางขั้นของแต่ละ metric (เงื่อนไข รางวัล จำนวนที่ได้ สวิตช์เปิดใช้ ปุ่มแก้ไข) · แผ่นแก้ไข/เพิ่มขั้น (ปุ่มปิด ✕ อยู่ขวาสุด) · แท็บ «ค่า metric รายผู้เล่น» · ดู §14.6

## 10. Data & telemetry (ฟิลด์บนเซิร์ฟเวอร์)
D1 migration `015a_gam_evidence.sql` (15 ตาราง + ทริกเกอร์) และ `015b_gam_runs_void.sql` (`runs.voided_at`, `runs.voided_audit_id`) ต้องรันก่อน deploy Worker
- `streak_days` — วันละแถว (win/saved) โยง `run_session_id` / `win_report_id` / `settled_by_day_id`
- `gam_events` — `streak.day:<id>` พร้อม snapshot JSON + sha256 ของแหล่งที่มา
- `player_metrics` (migration 021) — ค่า metric ต่อผู้เล่น (`player_id`, `metric_key`, `value` ≥ 0, `run_key`, `updated_at`) PK (`player_id`, `metric_key`)
- `achievement_defs` (migration 020 + 021: `metric_key`, `operator`, `tier`, `created_by`, `updated_by`) — นิยามความสำเร็จ แก้ได้โดยไม่ deploy · `player_achievements` (+ `scope_key`, `exclusive` จาก 020) + `achievement_evidence` (ขั้น N = N แถว: proof ×(N−1) + trigger) + `achievement_reversals`
- `player_badges` (grant/revoke) · `coin_ledger` (earn/spend/adjust/reverse, `balance_after`) · `player_wallet` (แคช)
- `gam_audit` — ทุกการกระทำของ God/ระบบ (void-run, erase-player, merge)
- ยังไม่ใช้ในเวอร์ชันนี้: `counter_deltas`, `player_counters` (ไว้ให้ชนิดนับต่อคนในอนาคต), `rewards`, `reward_redemptions`, `redemption_status_log`
- API: `GET /never/api/players/me/wallet` → `{ wallet: { balances, recent } }` · `GET /never/api/players/me/achievements` → `{ rows: [{ key, metricKey, operator, tier, threshold, repeatable, uniqueWinner, reward, value, earned }] }` (ความสำเร็จที่ active + ความคืบหน้า + จำนวนครั้งที่ได้ ไม่นับที่ถูก reverse) · คำตอบ streak มี `unlocks` (`{ achievementId, metricKey, periodKey, badge, threshold, coins|null }`)
- localStorage: `nesg.wallet.v1` (แคชยอดเหรียญของผู้เล่นปัจจุบัน แสดงอย่างเดียว)

## 11. Dependencies + เวอร์ชัน
`core >=0.8.6`, `item ^1.1.0` (ชนิดไอเทม stackable) · ผู้ใช้โมดูลนี้: `god ^2.18.0` (void, หน้า/เส้นทาง admin ความสำเร็จ), `user-admin ^1.1.1` (erase), core `lineLink` (merge), Worker (`streak.ts`, `/players/me/wallet`)

## 12. คำถามที่ยังเปิดอยู่ / Backlog
- **[backlog]** ย้าย Leaderboard และ แข่งขัน (Challenge) เข้าโมดูลนี้ (0.9.0 move-only)
- **[open]** ความสำเร็จผ่านเกมครั้งแรกเก็บฝั่งไคลเอนต์ (ในเซฟ) ยังไม่มีหลักฐานฝั่งเซิร์ฟเวอร์ ถ้าต้องกันโกงหรือให้รางวัลต้องเพิ่มตาราง/migration และเชื่อมกับ `runs`
- **[backlog]** เหรียญตราและหน้ารวมความสำเร็จ (0.9.2) · แลกของรางวัล (0.10.0)
- **[done 1.2.0]** หน้า admin และ API จัดการความสำเร็จ/รางวัล และชั้น metric (story `nes-achievement-admin`)
- **[open]** เจ้าของยังไม่กำหนดรางวัลของขั้น 14/30/60/90 (ว่างอยู่ ตั้งในหน้า admin) และยังไม่ได้ตัดสินสิทธิ์ `achievements:*` ให้บทบาท god (ตอนนี้เฉพาะ super_god และ session รหัสผ่าน)
- **[open]** metric ของสตรีคอัปเดตเมื่อผู้เล่นชนะครั้งถัดไป สตรีคที่ขาดแล้วในหน้า admin จะยังเห็นค่าเก่าจนกว่าจะชนะอีกครั้ง (การอ่านไม่เขียนข้อมูล)
- **[backlog]** เหรียญสตรีคใช้แลกของยังไม่เปิด (ยอดเก็บอย่างเดียว มีที่ให้ต่อ: `rewards`, `reward_redemptions`) · metric อื่นยังไม่สร้าง ดู §14.4
- **[backlog]** กระเป๋าในคดีแสดงจำนวนเหรียญ (อ่านอย่างเดียว)

## 13. Changelog (ผูกกับเวอร์ชันโมดูล)
| เวอร์ชัน | แอป | การเปลี่ยนแปลง |
|---|---|---|
| 1.5.3 | 0.13.6 | สตรีคเปลี่ยนเป็น daily check-in (`nes-streak-daily-checkin`): ข้อความความสำเร็จและ metric ของสตรีคบอกว่าเช็กอินแทนการชนะมินิเกม หลักฐานวันจาก check-in เก็บเป็น `backfill` ตาม CHECK เดิม ไม่ต้อง migration ชุดนิยาม `achievements.json` คีย์ `1.5.3` เท่า `1.5.2` (กติกาไม่เปลี่ยน) |
| 1.5.2 | 0.13.0 | ไอคอนผ่านครั้งแรกของเหมียวดูกุ (`first-clear:meawdoku`) ใน `icons.ts` ชุดนิยาม `achievements.json` คีย์ `1.5.2` เท่า `1.5.1` (กติกาไม่เปลี่ยน) |
| 1.5.1 | — | ไอคอนผ่านครั้งแรกของซูโดกุ (`first-clear:sudoku`) ใน `icons.ts` ชุดนิยาม `achievements.json` คีย์ `1.5.1` เท่า `1.5.0` (กติกาไม่เปลี่ยน) |
| 1.3.2 | 0.11.2 | การ์ดสตรีค (`StreakPanel`) ไม่มีแถบ/ลิงก์ Achievement อีกต่อไป ไม่ว่าจะมี flag `feature:achievements-page` หรือไม่ (คำขอ izCgydvsZK3pWi1Z3_mk9NQE) หน้า Achievement เปิดจากปุ่มในห้องของฉัน |
| 1.3.1 | 0.11.1 | การ์ดสตรีค (`StreakPanel`) ไม่ลิสต์ขั้นสตรีค 7/14/30/60/90 อีกต่อไป ไม่ว่า flag `feature:achievements-page` จะเปิดหรือปิด ขั้นเหล่านี้อยู่ที่หน้า Achievement เท่านั้น · ลิงก์ไปหน้า Achievement พร้อมจำนวนที่ได้แล้วยังแสดงเมื่อมี flag ถ้าไม่มี flag ก็ซ่อนลิงก์ ไม่ดึงรายการขั้นกลับมาบนการ์ด · ชุดนิยาม `achievements.json` 1.3.1 เท่า 1.3.0 |
| 1.3.0 | 0.11.0 | หน้า Achievement (`AchievementsPage.svelte`) รวมความสำเร็จทั้งหมดในหน้าเดียว: สตรีค 7/14/30/60/90 วัน (จากแถวกติกา ขั้นอื่นที่ admin เพิ่มขึ้นเอง) และ «ผ่านเกมครั้งแรก» ของทุกมินิเกมที่ผู้เล่นเห็น (เกมแล็บเฉพาะ God) แสดงความคืบหน้า สถานะได้แล้ว/ยังไม่ได้ และจำนวนที่ได้แล้ว เปิดจากปุ่มถ้วยในห้องเรา และจากการ์ดสตรีค (การ์ดสตรีคไม่ลิสต์ขั้นสตรีคอีก แสดงแค่ลิงก์และจำนวนที่ได้แล้ว) อยู่หลัง flag `feature:achievements-page` (God ได้ ผู้เล่นไม่ได้ ปิด flag ใช้การ์ดสตรีคแบบเดิมที่ไม่มีเหรียญ) · `catalog.ts` (`buildCatalog` รายการล้วน ไม่มี UI) · ชุดไอคอนวาดเอง `icons.ts` 1 อันต่อความสำเร็จ (สตรีค 5 ขั้น เหรียญตราสำรอง และ 14 เกม) มีสถานะได้แล้ว (เติมสีเน้น + เครื่องหมายถูก) กับยังไม่ได้ (เส้นประ + แม่กุญแจ) ด้วย `AchievementIcon.svelte` ใช้โทเคนธีมอย่างเดียว เกมใหม่ลงทะเบียนไอคอนด้วย `registerAchievementIcon` ไม่ต้องแก้โมดูลนี้ · **เลิกจ่ายและเลิกแสดงเหรียญสตรีค**: เซิร์ฟเวอร์ไม่เขียน coin_ledger อีก (`setCoinsPaid(false)` เป็นค่าเริ่มต้น แถวกติกาในตารางยังมี reward ได้แต่ไม่จ่าย) ชุดนิยาม `achievements.json` 1.3.0 เท่า 1.2.0 (ตรงกับ migration 020 ที่ตารางมี reward ไว้) กองเหรียญ ledger และ wallet เดิมไม่ถูกลบ (พักไว้) ไม่มีเหรียญในกระเป๋า ไม่มีแถว ×N ไม่มีป้ายเหรียญบนความสำเร็จ toast ไม่พูดถึงเหรียญ · ข้อความ `gam.page.*` `gam.group.*` `gam.ach.first-clear.game*` |
| 1.2.0 | 0.10.0 | ระบบความสำเร็จแบบทั่วไป ขับด้วยตาราง `achievement_defs` (migration 020: `key`, `kind`, `threshold`, `scope`, `scope_key`, `period`, `repeatable`, `unique_winner`, `reward_type`, `reward_amount`, `active`) และ `evaluate(db, player, kind, progress)` ให้ส่วนอื่นของเกมเรียกได้ · ผู้ใช้รายแรก: **สตรีค 7 วันติด** (7 Streak in a Row) เหรียญสตรีค 1 เหรียญต่อ 7 วันชนะติดกันโดยไม่ใช้ถ่าน ขั้น 14/30/60/90 วันยังไม่มีรางวัล ใช้ถ่านหรือขาดวันเริ่มนับใหม่ (`StreakRecord.clean`) แทนกติกา 1.1.0 เดิม (ช่วง 7 วันของ streak ≥5 วันชนะ 10 เหรียญ) ที่ได้ไปแล้วคงอยู่ใน ledger · `GET /players/me/achievements` · `AchievementList.svelte` ใช้ซ้ำได้ · แถวเหรียญสตรีคและความคืบหน้าทุกขั้นในการ์ดสตรีค · `achievements.json` เพิ่มคีย์ `1.2.0` · ชั้น **metrics → achievements → rewards**: ทะเบียน metric (`metrics.ts`) + ตาราง `player_metrics` (migration 021) ฟีเจอร์แค่อัปเดต metric (`setMetric`/`incrementMetric`) สตรีคเป็น metric `streak_in_a_row` ความสำเร็จเป็นเงื่อนไข `metric >= threshold` ต่อขั้น (`metric_key`, `operator`, `tier` แทน `kind`) ผ่านขั้นไหนได้รางวัลขั้นนั้นหนึ่งครั้งต่อรอบ (`run_key`) ชุดตั้งต้น 7/14/30/60/90 (7 ได้ 1 เหรียญ ที่เหลือไม่มีรางวัล) · API และหน้า God จัดการความสำเร็จ/รางวัล (`achievements:read`/`achievements:write`, audit ใน `gam_audit`, `created_by`/`updated_by`) · แคชกฎ 10 วินาที ล้างทันทีเมื่อ admin บันทึก |
| 1.1.0 | 0.9.2 | ความสำเร็จ «ผ่านเกมครั้งแรก» (`first-clear`) ใช้กับทุกมินิเกม ปลดล็อกเกมในเมนูมินิเกม เก็บใน `flow.achievements` ของเซฟ (ไม่มีเหรียญ ไม่แตะ ledger) `achievements.json` เพิ่มคีย์ `1.1.0` (คีย์ `1.0.0` ไม่แก้) |
| 1.0.0 | 0.8.7 | โมดูลใหม่ ความสำเร็จ "เก็บ streak 7 วันติดกัน" (ช่วง 7 วันของ streak ≥5 วันชนะ) จ่ายเหรียญ Streak 10 เหรียญ/ช่วง + เหรียญตราครั้งแรก หลักฐาน append-only ครบ (migration 015a/015b) กระเป๋าเหรียญ `GET /players/me/wallet` ปุ่มกระเป๋าในห้อง วงจรชีวิต erase / merge / void |

## 14. Metrics → Achievements → Rewards (1.2.0)
สามชั้น แต่ละชั้นรู้จักแค่ชั้นถัดไป:
1. **Metric** = ตัวเลขต่อผู้เล่น (`player_metrics`) ที่ **ฟีเจอร์เป็นผู้อัปเดต** เช่น `streak_in_a_row` = จำนวนวันที่ชนะติดกันโดยไม่ใช้ถ่าน นับต่อเรื่อยๆ ตราบที่ยังไม่ขาด ถ้าใช้ถ่านหรือขาดวัน การนับรอบนั้นจบและกลับเป็น 0 แล้วชนะครั้งถัดไปเริ่มรอบใหม่ที่ 1 ฟีเจอร์ไม่รู้จักความสำเร็จหรือรางวัล เรียกแค่ `setMetric` / `incrementMetric`
2. **Achievement** = เงื่อนไขบน metric เป็นขั้นๆ (`metric_key`, `operator` `>=`, `threshold`, `tier`) ไม่มีโค้ดเฉพาะฟีเจอร์ เพิ่มขั้นใหม่ได้ในหน้า admin
3. **Reward** = ของที่ได้เมื่อผ่านขั้น (`reward_type` + `reward_amount` เช่น `streak_coin` ×1 หรือว่าง) ได้ **หนึ่งครั้งต่อรอบของ metric** (`run_key`) พอ metric ขาดแล้วเริ่มใหม่ รอบใหม่ได้ขั้นเดิมซ้ำได้ (ถ้า `repeatable`)

ตัวอย่างสตรีค: ชนะวันที่ 1 ถึง 9 ติดกัน → metric = 9 → ขั้น 7 ผ่าน (ได้ 1 เหรียญ) ขั้น 14 ยังไม่ผ่าน ถ้าชนะต่อถึง 14 → ขั้น 14 ผ่าน (รางวัลตามที่เจ้าของตั้ง) ถ้าวันที่ 10 ใช้ถ่าน → metric กลับเป็น 0 ชนะครั้งถัดไป = 1 รอบใหม่ (`run_key` ใหม่) นับ 7 ใหม่ได้เหรียญอีก

ตัวอย่างความหลากหลาย (ยังไม่สร้าง ดู §14.4): metric «จำนวนเกมที่เล่นจบ» (`incrementMetric` ทุกครั้งที่จบเกม) กับขั้น 10/50/100 · ความสำเร็จแบบแข่งกันทั้งระบบ

### 14.1 ทะเบียน metric (`metrics.ts`)
`METRICS` = รายการ `{ key, label, description, unit }` (ตอนนี้มี `streak_in_a_row`, unit `days`) หน้า admin ให้เลือก metric จากทะเบียนนี้เท่านั้น (ฝั่งเซิร์ฟเวอร์ตรวจ `unknown-metric` ด้วย) ชื่อและคำอธิบายแสดงจาก `gam.metric.<key>.label/.desc` ใน `locales/{th,en}.json` · `OPERATORS` = `['>=']` · `LEGACY_KIND_METRIC` แปลง `kind` เดิม (`streak_days`) เป็น `streak_in_a_row`

### 14.2 ตาราง `player_metrics` (migration `021_achievement_admin.sql`)
| คอลัมน์ | ความหมาย |
|---|---|
| `player_id`, `metric_key` | PK ค่า metric หนึ่งแถวต่อผู้เล่นต่อ metric |
| `value` | จำนวนเต็ม ≥ 0 (CHECK) |
| `run_key` | ระบุรอบของ metric (สตรีค: วันแรกของรอบสะอาด เช่น `2026-12-01`) เปลี่ยน = เริ่มรอบใหม่ |
| `updated_at` | เวลา (ms) |

ลบผู้เล่น (God erase) ลบแถวนี้ด้วย · รวมบัญชี LINE ลบแถวของบัญชีต้นทาง (ค่ารอบเดียว ไม่รวมกัน)

### 14.3 ตาราง `achievement_defs` (migration `020_achievements.sql` + `021`)
| คอลัมน์ | ความหมาย |
|---|---|
| `id` | เลขแถว |
| `key` | รหัสคงที่ ไม่ซ้ำ เก็บใน `player_achievements.achievement_id` และเป็น badge id (เช่น `streak-7-row`) เปลี่ยนไม่ได้หลังสร้าง |
| `metric_key` (021) | metric ที่ใช้เป็นเงื่อนไข เปลี่ยนไม่ได้หลังสร้าง · `kind` (020) ยังอยู่เพื่อความเข้ากันได้ แถวใหม่เขียน `kind = metric_key` |
| `operator` (021) | `>=` (CHECK) |
| `tier` (021) | ลำดับขั้นภายใน metric ≥ 1 ไม่ซ้ำต่อ metric (UNIQUE `achievement_defs_metric_tier`) ไม่ใส่ตอนสร้าง = ขั้นถัดไป (max+1) |
| `threshold` | ค่าที่ metric ต้องถึง ≥ 1 |
| `scope` | `player` (ต่อคน) หรือ `global` (กระดานร่วม ใช้กับ `unique_winner`) |
| `scope_key` | ว่าง = ใช้กับทุก scope key ที่ผู้เรียกส่งมา · มีค่า = เฉพาะ key นั้น |
| `period` | `none` · `day` · `week` (เริ่มวันจันทร์) · `month` (ตามเวลาไทย UTC+7) |
| `repeatable` | 1 = ได้อีกทุกรอบ/ทุกช่วงเวลา · 0 = ครั้งเดียว (หรือครั้งเดียวต่อช่วงเวลาถ้ามี `period`) |
| `unique_winner` | 1 = มีผู้ได้คนเดียวต่อ (`key`, scope key, ช่วงเวลา) ต้องเป็น `scope = global` (CHECK) |
| `reward_type`, `reward_amount` | ประเภทรางวัล (`streak_coin` ก่อน) และจำนวน ว่างทั้งคู่ = ยังไม่มีรางวัล (CHECK ว่างพร้อมกันหรือมีพร้อมกัน จำนวน ≥ 1) |
| `active` | 0 = ปิด ไม่ให้ได้เพิ่ม (ของที่ได้ไปแล้วคงอยู่) นี่คือ «ลบ» แบบ soft delete |
| `sort`, `created_at`, `updated_at`, `created_by`, `updated_by` (021) | ลำดับแสดง เวลา (ms) และผู้แก้ (`บทบาท:รหัสผู้เล่น 8 ตัว` ไม่เก็บ token) |

ชุดตั้งต้น (ตรงกับ `achievements.json` คีย์ `1.2.0` → `rules` และ `schema.sql`): metric `streak_in_a_row` เงื่อนไข `>=` ขั้น 1..5 = 7/14/30/60/90 วัน · `streak-7-row` ได้ `streak_coin` ×1 · อีกสี่ขั้น **รางวัลว่าง ไม่ได้ตั้งจำนวนให้** เจ้าของจะตัดสินและตั้งเองในหน้า admin · ทั้งหมด `repeatable` `active` ใส่ด้วย `INSERT OR IGNORE` จึงไม่ทับสิ่งที่ admin แก้ migration 021 แปลงแถวของ 020 (`kind = streak_days`) เป็น `metric_key = streak_in_a_row` และเรียง `tier` ตาม threshold (รันซ้ำไม่ได้ เหมือน 014/015b/020)

การได้ความสำเร็จ = แถวใน `player_achievements` (เพิ่ม `scope_key`, `exclusive` จาก 020 + ดัชนี UNIQUE บางส่วน `player_achievements_exclusive` ให้ unique winner ปลอดภัยเมื่อแข่งกัน) ใช้ `tier = 1` ในแถวที่ได้เสมอ (`tier` ของนิยามเป็นแค่ลำดับใน metric)

### 14.4 กุญแจ idempotency และชนิดที่ยังไม่สร้าง
`player_achievements.period_key` = `grantKey(rule, { runKey, scopeKey, now })` (`rules.ts`):
- มี `period` → ช่วงเวลา (`2026-12-06` / `2026-11-30` วันจันทร์ของสัปดาห์ / `2026-12`)
- ไม่มี `period` และ `repeatable` → `runKey` ของ metric (สตรีค: วันแรกของรอบสะอาด) ได้ครั้งเดียวต่อรอบ
- ไม่มี `period` และไม่ `repeatable` → ว่าง (ครั้งเดียวตลอดกาล)
- มี scope key → นำหน้าด้วย `<scopeKey>@`
ซ้ำกุญแจเดิมไม่ได้ (UNIQUE เดิม + ledger `idem_key`) ส่งซ้ำ/รีทรายจึงไม่ได้ซ้ำ

ยังไม่สร้าง (เป็นแค่ตัวอย่างความหลากหลาย ไม่มีโค้ดผู้เรียกและไม่มีแถวชุดตั้งต้น): metric นับต่อคน (เช่นเล่นจบ X เกม ใช้ `incrementMetric`) และแบบแข่งกันทั้งระบบ (เช่น เล่นเกมนี้เป็นคนแรกในเดือนนี้ ใช้ `scope = global`, `period = month`, `unique_winner = 1`) การทดสอบ `gamStreakCoins.test.mjs` พิสูจน์กลไก unique winner ด้วยแถวทดสอบชั่วคราว ไม่ได้เปิดในเกม

### 14.5 API ฝั่งเซิร์ฟเวอร์ (`src/modules/gamification/server.ts`)
```ts
// ฟีเจอร์อัปเดต metric (ทางเดียวที่ฟีเจอร์ใช้) เก็บค่าแล้วประเมินขั้นของ metric นั้น
setMetric(db, playerId, metricKey, value, {
  runKey?,               // ระบุรอบ เปลี่ยน = รอบใหม่ (ขั้นเดิมได้อีก)
  scopeKey?,             // เช่น game id สำหรับกฎต่อเกม / unique winner
  now?,                  // ms
  proofFor?,             // (rule) => { ids: gam_events id ที่เป็นหลักฐาน (ตัวสุดท้ายเป็น trigger), start?, end? } | null
}) -> Promise<{ value, unlocks }>   // ไม่ส่ง proofFor = เก็บค่าอย่างเดียว ไม่ได้อะไร
incrementMetric(db, playerId, metricKey, by, same)  // บวกด้วย SQL คำสั่งเดียว (กันแข่งกัน) runKey ต่างจากที่เก็บ = เริ่มที่ by
getMetric(db, playerId, metricKey) -> { value, runKey, updatedAt }
evaluate(db, playerId, metricKey, { value, runKey, scopeKey, now, proofFor }) -> Promise<Unlock[]>
  // Unlock = { achievementId, metricKey, periodKey, badge, threshold, coins|null }
loadRules(db)            // แถวของ achievement_defs (ไม่มีตาราง = ชุดตั้งต้น) แคช 10 วินาทีต่อ handle
invalidateRules(db)      // admin API เรียกหลังบันทึกทุกครั้ง
playerAchievements(db, playerId, { [metricKey]: value })  // แถวของ GET /players/me/achievements
```
- metric ที่ไม่อยู่ในทะเบียน → throw `unknown metric` · ก่อน migration 021 การเก็บค่า metric ถูกข้ามเงียบๆ เกมและการให้รางวัลยังทำงานตามเดิม
- ประเมิน = ทุกกฎ active ของ metric นั้นที่ `meets(operator, value, threshold)` ได้ความสำเร็จ = แถว `player_achievements` + หลักฐาน (`achievement_evidence`) + เหรียญตรา + (ถ้ามีรางวัล) แถว `coin_ledger` และอัปเดตกระเป๋า ทั้งหมดใน batch เดียว (ธุรกรรมเดียว) ขั้นที่ไม่มีหลักฐานจะไม่ได้
- ประเภทรางวัลขยายได้: `REWARD_CURRENCY` ใน `rules.ts` แปลง `reward_type` เป็นสกุลเงินของกระเป๋า (`streak_coin` → `streak-coin`) เพิ่มประเภทใหม่ = เพิ่มแถวตรงนั้น (และไอเทมใน `items.json`) ประเภทที่ไม่รู้จักได้ความสำเร็จแต่ไม่ให้รางวัล และ log เตือน
- ผู้เรียกต้องห่อด้วย try/catch ไม่ให้ล้มเกม ผู้ใช้รายแรก: `recordStreakEvidence` เรียก `setMetric('streak_in_a_row', clean, { runKey: วันแรกของรอบสะอาด, proofFor: เหตุการณ์ streak.day })` และ `setMetric(..., 0)` เมื่อรอบจบ **ข้อจำกัด:** metric อัปเดตตอนผู้เล่นชนะ (ตอนบันทึกวัน) จึงสตรีคที่ขาดแล้วแสดงค่าเก่าในตาราง `player_metrics` จนกว่าจะชนะครั้งถัดไป (เกมเองอ่านสตรีคจากตัวนับของสตรีค ไม่ผ่านตารางนี้)

### 14.6 หน้า admin และ API (God เท่านั้น)
สิทธิ์: `achievements:read` (ดู) และ `achievements:write` (สร้าง/แก้/เปิดปิด) อยู่ในแค็ตตาล็อกนโยบาย `src/lib/policies.ts` กลุ่ม `rewards` **ไม่อยู่ใน seed ใดๆ** จึงมีเฉพาะ super_god และ session รหัสผ่านโดยปริยาย ให้บทบาท god ได้ด้วยนโยบายใน «นโยบายสิทธิ์» (อ่านกับเขียนแยกกัน) เหตุผล: รางวัลกระทบเศรษฐกิจของเกม ผู้ใช้ทั่วไปได้ 403 ไม่ล็อกอินได้ 401 ตรวจที่เซิร์ฟเวอร์ทุกครั้ง (ซ่อนปุ่มในหน้าเป็นแค่ UX)

เส้นทาง (ภายใต้ `/never/api/god`, `achievementAdminApi` ใน `adminApi.ts` ถูก mount ใน `godApi`):
| เมธอด + เส้นทาง | ทำอะไร |
|---|---|
| `GET /achievements` | ขั้นทั้งหมด + `metrics` + `operators` + `rewardTypes` + `ready` (false ก่อน migration 021: อ่านได้ เขียนไม่ได้) |
| `GET /achievements/metrics` · `/reward-types` | ทะเบียน metric · ประเภทรางวัล |
| `GET /achievements/metrics/values?metric=&player=&limit=` | ค่า metric รายผู้เล่น เรียงมากไปน้อย (`player` = รหัสหรือคำนำหน้า 4 ถึง 64 ตัว, `limit` 1..200) |
| `GET /achievements/stats` | จำนวนครั้งและจำนวนคนที่ได้ต่อขั้น (ไม่นับที่ถูก reverse) |
| `POST /achievements` | สร้างขั้น (201) · 409 `key-exists` / `tier-exists` |
| `PUT /achievements/:key` | แก้ (`key` และ `metricKey` เปลี่ยนไม่ได้ ส่งเฉพาะฟิลด์ที่แก้) |
| `DELETE /achievements/:key[?reason=]` | ปิดใช้ (`active = 0`) ไม่ลบแถว เปิดกลับด้วย `PUT { active: true }` |

การตรวจ (`admin.ts` `checkRule` ใช้ทั้งฝั่งเซิร์ฟเวอร์และฟอร์ม): รางวัลชนิดและจำนวนต้องมีทั้งคู่หรือว่างทั้งคู่ (`reward-incomplete`) จำนวน 1..10000 · `unique_winner` เฉพาะ `scope = global` · threshold จำนวนเต็ม 1..1,000,000 · tier 1..999 · metric ต้องอยู่ในทะเบียน · ประเภทรางวัลต้องอยู่ใน `REWARD_CURRENCY` · ฟิลด์ที่ไม่รู้จักถูกปฏิเสธ · ข้อผิดพลาดตอบ 400 `{ error: 'invalid', errors: [{ field, code }] }` (ทุกข้อพร้อมกัน) ข้อจำกัดของตารางยังเป็นด่านที่สอง

ทุกการเขียน = batch เดียว (แถวนิยาม + แถว `gam_audit` ที่มี `before_json`/`after_json`, action `achievement-def-create`/`-update`/`-deactivate`, reason 3..500 ตัวอักษร ไม่ใส่มีค่าเริ่มต้น) แล้วล้างแคชกฎของ isolate นั้นทันที isolate อื่นเห็นภายใน 10 วินาที (`RULES_TTL_MS`) ไม่ต้อง deploy · ก่อน migration 021 การเขียนทั้งหมดตอบ 503 `migration-missing` และ Worker เก่ายังทำงานได้

หน้าจอ `AchievementAdmin.svelte`: ตารางขั้นจัดกลุ่มตาม metric (เงื่อนไข ≥ N วัน · ป้ายรางวัล · «N ครั้ง · M คน» · สวิตช์เปิดใช้ · แก้ไข) · «เพิ่มขั้น» ในกลุ่ม metric · แผ่นแก้ไข (เลือก metric จากทะเบียน ตัวดำเนินการ ค่าเป้าหมาย ขั้น ชนิด/จำนวนรางวัล เหตุผล และ «ตั้งค่าขั้นสูง» สำหรับ scope/period/repeatable/unique winner/sort) · แท็บ «ค่า metric รายผู้เล่น» ค้นด้วยรหัสผู้เล่น · บทบาทที่อ่านได้อย่างเดียวไม่เห็นปุ่มแก้ · ก่อน migration 021 มีแถบเตือนและปุ่มเขียนถูกปิด · e2e `tests/achievementAdmin.e2e.mjs` (412×915 และ 1280×800)

### 14.7 หน้าจอผู้เล่น
`AchievementList.svelte` (ส่งออกจาก `index.ts`): props `rows` (`AchievementRowData[]` จาก `fetchAchievements()` หรือของที่ส่งเอง) และ `metrics` (กรองตาม `metricKey`) ชื่อแถวมาจากข้อความ `gam.ach.<metricKey>.name` (`{n}` = threshold) ขั้นของ metric ใหม่ต้องเพิ่มข้อความชื่อ/คำอธิบายใน `locales/{th,en}.json`

| 1.5.0 | — | เพิ่มสกุล `star` (ดาวสะสม) ใน server wallet (`achievements.json`, `items.json`), เพิ่ม `creditCurrency` / `creditCurrencyStatements` แบบ idempotent บน `coin_ledger` + `player_wallet` และแสดงดาวในกระเป๋าโดยไม่ผูกกับสวิตช์ปิดเหรียญสตรีค |
