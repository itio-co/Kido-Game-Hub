# GDD: เกมิฟิเคชัน (`gamification`)

| ฟิลด์ | ค่า |
|---|---|
| kind | feature |
| เวอร์ชัน | 1.1.0 |
| เทมเพลต | `docs/gdd/TEMPLATE.md` |
| อ้างอิง | GDD หลัก `docs/design/never-ending-story-game-spec-v0.4-th.md` · การออกแบบที่อนุมัติแล้ว DESIGN.md / SCHEMA.md (3 ธ.ค. 2569) |

## 1. จุดประสงค์ / Pitch
ความสำเร็จ (Achievement) เหรียญตรา (Badge) และเหรียญ (Coin) ที่ได้จากการเล่นจริง ทุกเหรียญมีหลักฐานโยงกลับไปถึงรอบเล่นที่ทำให้ได้ 1.0.0 มีความสำเร็จแรก **"เก็บ streak 7 วันติดกัน"** (Collect streak 7 days in a row) จ่าย **เหรียญ Streak** เข้ากระเป๋าผู้เล่น

## 2. แฟนตาซีของผู้เล่น
เล่นทุกวันแล้วได้เหรียญจริงเก็บสะสมเป็นกองในกระเป๋า ครบทุก 7 วันได้อีก เก็บไว้แลกของรางวัลภายหลัง

## 3. Core loop
1. ชนะเกมวันละครั้ง streak เพิ่ม (กติกา streak อยู่ใน `src/lib/streak.ts`)
2. เซิร์ฟเวอร์บันทึกวันนั้นเป็นหลักฐาน (`streak_days` + `gam_events`) โยงไปที่รอบเล่น (`runs`) หรือผลชนะ (`win_reports`)
3. ครบช่วง 7 วันของ streak รอบเดียวกัน (วันที่ 1–7, 8–14, …) ได้ความสำเร็จ + เหรียญ Streak 10 เหรียญ (ครั้งแรกได้เหรียญตราด้วย)
4. แอปแจ้ง toast และอัปเดตเหรียญในกระเป๋า เปิดดูได้จากปุ่มกระเป๋าในห้องเรา

## 4. กฎและ invariants
- นับ 7 วันติดกัน เริ่มวันไหนก็ได้ (rolling) นับตามช่วงของ streak รอบปัจจุบัน: ช่วงที่ k คือวันที่ 7k−6 ถึง 7k ของรอบ (`period_key` = `<วันเริ่มรอบ>#<k>`)
- ทั้ง 7 วันต้องมีหลักฐานใน `streak_days` และต้องเป็นวันชนะจริงอย่างน้อย **5 วัน** (วันที่แบตเตอรี่ช่วยไว้ `saved` นับใน 7 แต่ไม่นับเป็นวันชนะ) (S1)
- จ่ายครั้งเดียวต่อช่วง: UNIQUE `(origin_player_id, achievement_id, tier, period_key)` + ledger `idem_key` + ดัชนี `coin_ledger_earn_once` ส่งซ้ำ/รีทรายไม่ได้เพิ่ม
- เซิร์ฟเวอร์เป็นผู้ตัดสิน ไคลเอนต์แสดงผลอย่างเดียว ยอดเหรียญในเครื่อง (`nesg.wallet.v1`) เป็นแคชเพื่อแสดงตอนออฟไลน์
- หลักฐาน append-only: แก้หรือลบไม่ได้ (ทริกเกอร์ใน DB) ยกเว้น (ก) ย้ายเจ้าของตอนรวมบัญชี LINE (ต้องมี `player_merges` ก่อน) (ข) God ลบผู้เล่น (ต้องมี `gam_audit` action `erase-player` ก่อน)
- `player_id` = เจ้าของปัจจุบัน (ย้ายตอนรวมบัญชี) · `origin_player_id` = ผู้ที่ทำได้จริง (ไม่เปลี่ยน)
- ย้อนหลัง (backfill) ได้เฉพาะวันที่ยังอยู่ในประวัติ 14 วันของ record วันที่หายไปแล้ว = ช่วงนั้นไม่จ่าย (S3)
- God ลบรอบเล่นที่เป็นหลักฐาน → void + แถวชดเชย (reversal, revoke, reverse เหรียญไม่ให้ติดลบ) ไม่ลบจริง (S4)
- ledger หลายสกุลเงิน เริ่มที่ `streak-coin` (S5)
- ฐานข้อมูลที่ยังไม่รัน migration 015a: เกมเล่นได้ปกติ แค่ไม่มีการให้รางวัล

- **ผ่านเกมครั้งแรก (1.1.0):** กฎของเจ้าของ (5 ธ.ค. 2569): ผ่านมินิเกมครั้งแรก ได้ความสำเร็จปลดล็อกเกมนั้น เล่นซ้ำได้จากเมนูมินิเกม ใช้กับทุกเกม ความสำเร็จคือ `first-clear:<รหัสเกม>` (รหัสเกม = รหัสโมดูล เช่น `cross`, `stirfry`, `stirfry-grandma`) นิยามเดียวใน `achievements.json` (`first-clear`, `perGame`) ครอบทุกเกม เกมใหม่ไม่ต้องเพิ่มรายการ ไม่มีเหรียญ ไม่เข้า ledger ของเซิร์ฟเวอร์ (`authority: client`) เก็บใน `flow.achievements` ของเซฟผู้เล่น ซึ่ง sync ขึ้นคลาวด์กับเซฟและรวมแบบ union ตอนรวมบัญชี LINE ให้ซ้ำไม่ได้ (idempotent) ฟังก์ชันล้วนอยู่ใน `firstClear.ts` (`withFirstClear`, `hasFirstClear`, `cleanAchievements`) ตัวเกี่ยวเกมอยู่ที่ `minigame-core` `recordClear` เวอร์ชันนิยาม 1.1.0 ทำให้รางวัล streak ใหม่ถูกบันทึก `def_version` เป็น 1.1.0 (กติกา streak เหมือน 1.0.0 ทุกค่า)

## 5. Input / การควบคุม
ไม่มี input ใหม่ในเกม ปุ่มกระเป๋าในห้อง (`room-bag-btn`) อยู่ขวาล่าง เหนือปุ่ม streak ขนาด 64px แตะแล้วเปิดกระเป๋า

## 6. คะแนนและความยาก
ไม่กระทบคะแนนเกม จำนวนเหรียญต่อช่วงและเงื่อนไขอยู่ใน `achievements.json` (คีย์ตามเวอร์ชันโมดูล)

## 7. Progression
- ความสำเร็จ `streak-7-row` ทำซ้ำได้ทุกช่วง 7 วัน ได้ 10 เหรียญ Streak ต่อช่วง
- ความสำเร็จ `first-clear:<เกม>` ได้ครั้งเดียวต่อเกม ปลดล็อกเกมนั้นในเมนูมินิเกม (หน้าเต็มจอ «ความสำเร็จใหม่!» หลังไดอะล็อกผลชนะ ไม่ใช้โทสต์)
- เหรียญตรา `streak-7-row` ได้ครั้งแรกครั้งเดียว (ถ้าถูก revoke ได้ใหม่ในช่วงถัดไป)

## 8. Content / config surface
- `achievements.json` — นิยามตามเวอร์ชัน (`"1.0.0"`): สกุลเงิน + ความสำเร็จ (`blockDays`, `minWinDays`, `reward`) เปลี่ยนค่าต้อง bump เวอร์ชันโมดูลและเพิ่มคีย์ใหม่ เวอร์ชันที่ใช้ให้รางวัลถูกเก็บใน `gam_definitions` (JSON + sha256) ทุกแถวอ้าง `def_version`
- `items.json` — ชนิดไอเทม `coin` (`stackable: true`) และไอเทม `streak-coin` (ภาพ `public/img/items/streak-coin.png`)
- `locales/{th,en}.json` — ชื่อ/คำอธิบายความสำเร็จ toast ข้อความกระเป๋า

## 9. UX / หน้าจอ
- ห้องเรา: ปุ่มกระเป๋าเหนือปุ่ม streak มีจุดตัวเลขสีเหรียญ (`--coin`) เมื่อมีเหรียญ
- กระเป๋า (`room-bag-panel`): ใช้ ItemBox กองเหรียญแสดงเป็นช่องเดียวพร้อม ×N ตามด้วยของที่เก็บไว้ (`session.storage`)
- ผ่านเกมครั้งแรก: หน้าเต็มจอ `FirstClearPage` ของ `minigame-core` (หลังกดปุ่มในไดอะล็อกผลชนะ) การ์ดเกมในเมนูมินิเกมมีเหรียญ 🏅 เมื่อผ่านแล้ว
- ได้รางวัล: toast "เก็บ streak 7 วันติดกัน สำเร็จ! ได้เหรียญ Streak +10"

## 10. Data & telemetry (ฟิลด์บนเซิร์ฟเวอร์)
D1 migration `015a_gam_evidence.sql` (15 ตาราง + ทริกเกอร์) และ `015b_gam_runs_void.sql` (`runs.voided_at`, `runs.voided_audit_id`) ต้องรันก่อน deploy Worker
- `streak_days` — วันละแถว (win/saved) โยง `run_session_id` / `win_report_id` / `settled_by_day_id`
- `gam_events` — `streak.day:<id>` พร้อม snapshot JSON + sha256 ของแหล่งที่มา
- `player_achievements` + `achievement_evidence` (7 แถว: proof ×6 + trigger) + `achievement_reversals`
- `player_badges` (grant/revoke) · `coin_ledger` (earn/spend/adjust/reverse, `balance_after`) · `player_wallet` (แคช)
- `gam_audit` — ทุกการกระทำของ God/ระบบ (void-run, erase-player, merge)
- ยังไม่ใช้ในเวอร์ชันนี้: `counter_deltas`, `player_counters`, `rewards`, `reward_redemptions`, `redemption_status_log`
- API: `GET /never/api/players/me/wallet` → `{ wallet: { balances, recent } }` · คำตอบ streak มี `unlocks`
- localStorage: `nesg.wallet.v1` (แคชยอดเหรียญของผู้เล่นปัจจุบัน แสดงอย่างเดียว)

## 11. Dependencies + เวอร์ชัน
`core >=0.8.6`, `item ^1.1.0` (ชนิดไอเทม stackable) · ผู้ใช้โมดูลนี้: `god ^2.14.0` (void), `user-admin ^1.1.1` (erase), core `lineLink` (merge), Worker (`streak.ts`, `/players/me/wallet`)

## 12. คำถามที่ยังเปิดอยู่ / Backlog
- **[backlog]** ย้าย Leaderboard และ แข่งขัน (Challenge) เข้าโมดูลนี้ (0.9.0 move-only)
- **[open]** ความสำเร็จผ่านเกมครั้งแรกเก็บฝั่งไคลเอนต์ (ในเซฟ) ยังไม่มีหลักฐานฝั่งเซิร์ฟเวอร์ ถ้าต้องกันโกงหรือให้รางวัลต้องเพิ่มตาราง/migration และเชื่อมกับ `runs`
- **[backlog]** เหรียญตราและหน้ารวมความสำเร็จ (0.9.2) · แลกของรางวัล (0.10.0)
- **[backlog]** ตัวนับ (`counter_deltas`/`player_counters`) ยังไม่เขียน
- **[backlog]** กระเป๋าในคดีแสดงจำนวนเหรียญ (อ่านอย่างเดียว)

## 13. Changelog (ผูกกับเวอร์ชันโมดูล)
| เวอร์ชัน | แอป | การเปลี่ยนแปลง |
|---|---|---|
| 1.1.0 | 0.9.2 | ความสำเร็จ «ผ่านเกมครั้งแรก» (`first-clear`) ใช้กับทุกมินิเกม ปลดล็อกเกมในเมนูมินิเกม เก็บใน `flow.achievements` ของเซฟ (ไม่มีเหรียญ ไม่แตะ ledger) `achievements.json` เพิ่มคีย์ `1.1.0` (คีย์ `1.0.0` ไม่แก้) |
| 1.0.0 | 0.8.7 | โมดูลใหม่ ความสำเร็จ "เก็บ streak 7 วันติดกัน" (ช่วง 7 วันของ streak ≥5 วันชนะ) จ่ายเหรียญ Streak 10 เหรียญ/ช่วง + เหรียญตราครั้งแรก หลักฐาน append-only ครบ (migration 015a/015b) กระเป๋าเหรียญ `GET /players/me/wallet` ปุ่มกระเป๋าในห้อง วงจรชีวิต erase / merge / void |
