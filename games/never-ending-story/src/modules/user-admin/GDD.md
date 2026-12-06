# GDD: จัดการผู้ใช้ (`user-admin`)

| ฟิลด์ | ค่า |
|---|---|
| kind | admin |
| เวอร์ชัน | 1.4.0 |
| เทมเพลต | `docs/gdd/TEMPLATE.md` |
| อ้างอิง | `src/modules/god/GDD.md` |

## 1. จุดประสงค์ / Pitch
โมดูลแอดมินสำหรับจัดการผู้ใช้ในหน้า God: รายชื่อและรายละเอียดผู้เล่น, บัญชี LINE, การเปลี่ยนบทบาท, บัญชีระบบ (บอท) บันทึกการเปลี่ยนบทบาท และหน้าแก้ไขนโยบายสิทธิ์ (PBAC) ทำงานภายใต้เปลือก `/never/god` ของโมดูล `god` URL เดิมใช้ได้ทั้งหมด

## 2. แฟนตาซีของผู้เล่น
ไม่มีฝั่งผู้เล่น ใช้โดยคนดูแลเกมที่มีบทบาท god หรือ super_god

## 3. Core loop
1. เข้า `/never/god` ผ่านโมดูล god (คุกกี้รหัสผ่านหรือ Bearer ของผู้เล่น god ขึ้นไป)
2. เปิด `#/players`, `#/players/<id>`, `#/line`, `#/accounts`, `#/roles` หรือ `#/policies`
3. ดู กรอง ค้นหา เปลี่ยนชื่อ เปลี่ยนบทบาท ลบผู้เล่น จัดการบัญชีระบบ อ่านบันทึกบทบาท หรือแก้นโยบายสิทธิ์

## 4. กฎและ invariants
- เซิร์ฟเวอร์อ่านบทบาทจาก D1 เท่านั้น ไม่เชื่อค่าที่ไคลเอนต์ส่งมา นโยบายการเปลี่ยนบทบาทอยู่ที่ `src/lib/roles.ts` (`checkRoleChange`)
- มี 3 บทบาทในตัว: `player` < `god` < `super_god` ค่าที่ไม่รู้จักถือเป็น `player`
- เปลี่ยนบทบาทได้เฉพาะ super_god (หรือเซสชันรหัสผ่านที่ทำหน้าที่เป็น super_god) ยกเว้นเส้น bootstrap ครั้งเดียว: ถ้ายังไม่มี super_god ใน D1 ผู้เล่น god จะเลื่อนตัวเองเป็น super_god ได้ครั้งเดียว
- ผู้เล่นเปลี่ยนบทบาทของตัวเองไม่ได้ (`self-change`) เลื่อนได้เฉพาะผู้ที่ลงทะเบียนแล้ว การลด `super_god` ต้องส่ง `confirmSuperGod: true`
- **ห้ามลด SUPER GOD คนสุดท้าย** (`last-super-god`, HTTP 409) เพื่อไม่ให้ระบบถูกล็อกออกจากการจัดการบทบาท
- บันทึกทุกการเปลี่ยนบทบาทใน `god_role_audit` และคอลัมน์ `role_updated_at` / `role_updated_by`
- หน้า `#/accounts` และ `#/roles` รวมถึง API ที่เกี่ยวข้อง ใช้ได้เมื่อมี action ที่เกี่ยวข้อง (`audit:read`, `accounts:manage`, `users:set_role`)
- บัญชีระบบไม่ใช่ผู้เล่น: ไม่มีแถวใน `players` โทเคน `nessa_…` แสดงครั้งเดียวตอนสร้างหรือหมุน เก็บแค่แฮช SHA-256
- บัญชีระบบเป็นหลัก RBAC: คอลัมน์ `role` ชี้บทบาทใน `rbac_roles` (ตั้งต้น `wish_grant` หรือ `never_gdp`) สิทธิ์เช็กด้วย `can()` จากนโยบาย ชนิด subject ใหม่คือ `service` (ระบุชื่อบัญชี) `scopes_json` เก็บไว้ดูอย่างเดียว ไม่ใช่ด่านสิทธิ์ ห้ามตั้งบทบาทผู้เล่น (`player` / `god` / `super_god`) ให้บัญชีระบบ ถ้าไม่ส่ง role และ scopes ตอนสร้าง จะได้ `wish_grant` (ไม่เปิด GDP ให้เอง) scope แบบผสมจะสร้างนโยบายเฉพาะบัญชีนั้น
- ไม่เลือกและไม่ส่ง `token_hash` หรือโทเคนผู้เล่น
- ลบผู้เล่นและเปลี่ยนชื่อ (PATCH/DELETE `/players/:id`) ใช้ได้ตั้งแต่ god (ยังไม่จำกัดเหลือ super_god)
- คีย์ข้อความยังเป็น `god.*` อยู่ใน locales ของโมดูล god
- สิทธิ์ของฟีเจอร์เช็กด้วย `can(principal, action)` จากนโยบายใน D1 ไม่เช็กชื่อบทบาท (ยกเว้นบายพาสของ super god, นโยบาย `rbac:manage` ที่ล็อกไว้เฉพาะ super god และกฎความปลอดภัยใน `checkRoleChange`)
- หน้า `#/policies` ใช้ได้เฉพาะผู้ที่มี `rbac:manage` (super god เท่านั้น) แก้ทุกครั้งถูกบันทึกใน `rbac_policy_audit` ไม่แสดงโทเคนหรือความลับ
- นโยบายตั้งต้นทำซ้ำสิทธิ์ของ god ในโค้ด 0.8.2 รวมนโยบาย **GOD Pet** (`god_pet:use`) ให้ god และ super_god เงื่อนไขเวลาใช้ชั่วโมง UTC

## 5. Input / การควบคุม
ช่องค้นหา ชิปกรอง ปุ่มแบ่งหน้า ปุ่มเลื่อน/ลดบทบาทพร้อมกล่องยืนยัน ฟอร์มเปลี่ยนชื่อ ฟอร์มลบที่ต้องพิมพ์รหัสย่อ ปุ่มสร้าง/หมุน/เพิกถอนบัญชีระบบและตัวเลือกบทบาท ใช้ได้บนจอ 390px (ตารางเดสก์ท็อปเลื่อนข้าง การ์ดบนมือถือ)

บนมือถือเปลี่ยนบทบาทได้เฉพาะในหน้ารายละเอียดผู้เล่น กันกดพลาด

## 6. คะแนนและความยาก
ไม่ให้คะแนน แสดงจำนวนรอบและคะแนนดีสุดของผู้เล่น

## 7. Progression
ไม่มี

## 8. Content / config surface
ไม่มีคอนฟิกแยก รหัสผ่านแอดมินเป็น secret ของ Worker ในโมดูล god
- **กลุ่มสิทธิ์ (nes-pbac, หลัง flag `feature:groups`)**: 4 โดเมน (game/event/feature/infra) × 3 ระดับ (read/write/admin) แต่ละกลุ่มตรงกับทีม GitHub ชื่อ `<โดเมน>-<ระดับ>` X GOD = admin ของโดเมน ให้/ถอนสิทธิ์อ่านและเขียนในโดเมนของตนได้ (admin ให้ได้เฉพาะ super_god) GOD of X = เขียนแบบจำกัดแท็กหรือ GDP เดียว ให้ได้เฉพาะ God ที่ลงทะเบียนแล้ว **infra ให้และถือได้เฉพาะบัญชี a_god** (ให้สิทธิ์ทีม GitHub ของ repo infra ส่วนตัว `nes-infra` เท่านั้น ไม่ใช่ GDP) (X GOD และ super_god ให้ไม่ได้ และเมนูไม่แสดง infra) ทุกการให้/ถอนบันทึกใน `rbac_group_audit`
- **เชื่อมบัญชี GitHub (หลัง flag `feature:github-link`)**: OAuth ขอ scope `read:user` (PKCE, state ครั้งเดียว 10 นาที) เก็บแค่เลขไอดีและชื่อผู้ใช้ GitHub ไม่เก็บโทเคน บัญชี GitHub หนึ่งผูกได้กับผู้เล่นหนึ่งคน สิทธิ์เขียน/แอดมินของ repo ต้องเชื่อมก่อน ไม่เชื่อมจะอ่านได้อย่างเดียวและสถานะเป็น `pending-link`
- **ซิงก์ทีม GitHub**: ทางเดียว NES → GitHub ผ่าน GitHub App ขององค์กร เปิดด้วยตัวแปร Worker `GITHUB_TEAM_SYNC=1` (ปิดไว้จนกว่าจะตั้ง secret) ไม่ทำอะไรเมื่อยังไม่ตั้งค่า ทำงานเมื่อกลุ่มหรือการเชื่อมเปลี่ยน ตามเวลา (cron) และปุ่ม «ซิงก์ตอนนี้» (super_god) super_god และ a_god ไม่ถูกเพิ่มเข้าทีมอัตโนมัติ
- ตัวแก้นโยบายรับ subject ชนิด `group` (ถ้าไม่ใส่ จะทำให้แก้นโยบาย seed ของกลุ่มแล้วสูญเสีย subject)

## 9. UX / หน้าจอ
คอมโพเนนต์ `UserAdminPanel` ถูกประกอบใน `God.svelte`

- `#/players` รายการเรียงตามที่เห็นล่าสุดเป็นค่าเริ่มต้น หน้าละ 20 คน ค้นหาได้ กรอง ทั้งหมด / GOD / ผูก LINE / ยังไม่ผูก LINE / ผู้เล่นใหม่ (7 วัน จาก `created_at` ที่มีอยู่แล้ว) เรียงลำดับได้ (เห็นล่าสุด / สมัครล่าสุด / จำนวนรอบ / คะแนนสูงสุด) แถบชิปเลื่อนแนวนอนโดยหน้าไม่ล้นจอ 412px การ์ดแสดงวันที่สมัคร เวลาแบบสัมพัทธ์ แตะเพื่อดูวันที่เต็ม
- `#/players/<id>` รายละเอียด ผู้เล่น รอบ ผลชนะ อีเวนต์ สถานะ บ้าน บัญชี LINE เปลี่ยนชื่อ เปลี่ยนบทบาท ลบ (พิมพ์รหัสย่อยืนยัน)
- `#/line` การผูกบัญชี LINE, tombstone, บันทึกการรวม ดูอย่างเดียว ไม่ส่ง subject เต็มในตารางรวม (หน้าผู้เล่นแสดงของคนนั้น)
- `#/accounts` บัญชีระบบ สร้าง/หมุน/เพิกถอน เลือกและเปลี่ยนบทบาท แสดงสิทธิ์ที่ได้จริงจากนโยบาย โทเคนโชว์ครั้งเดียว มีลิงก์ไปหน้า `#/policies`
- `#/roles` บันทึกการเปลี่ยนบทบาท
- `#/groups` (ต้องมี `feature:groups`) การ์ดเชื่อม GitHub (เชื่อมแล้ว/ยังไม่เชื่อม) กลุ่มและตำแหน่งของฉัน (X GOD, GOD of X) แบบฟอร์มให้สิทธิ์ แคตตาล็อก 4 โดเมน พร้อมสมาชิกและปุ่มถอน สถานะซิงก์ทีม (super_god) และบันทึกการเปลี่ยนแปลง GitHub ส่ง `?code&state` กลับมาที่ `/never/god/github` เปลือก god อ่านค่าครั้งเดียวแล้วล้าง URL
- `#/policies` รายการนโยบาย แก้ไข สร้าง เปิด/ปิด ลบ (ต้องยืนยัน) กำหนด subject เป็นบทบาท ผู้เล่น หรือบัญชีระบบ พร้อมตารางสิทธิ์ที่ได้จริงต่อบทบาท (แถว super god ล็อกว่าได้ทุกอย่าง)

ลิงก์ลึก `/never/god/players/<id>` ถูกแปลงเป็นแฮชโดยเปลือก god เหมือนเดิม

## 10. Data & telemetry (ฟิลด์บนเซิร์ฟเวอร์)
`userAdminApi` ตอบใต้ `/never/api/god` หลัง `godApi` ยืนยันตัวตนแล้ว แต่ละเส้นทางเช็ก `can(principal, action)`:

| เมธอด | เส้นทาง | ทำอะไร |
|---|---|---|
| GET | `/players?q=&page=&filter=&sort=` | รายการผู้เล่น (`filter=all\|god\|line\|unlinked\|new`, `sort=last_seen\|created\|runs\|best` ค่าเริ่มต้น `last_seen`; พารามิเตอร์ที่ไม่รู้จักถูกตัดทิ้ง) |
| GET | `/players/:id` | รายละเอียด ไม่มี token |
| PATCH | `/players/:id` | เปลี่ยนชื่อ |
| DELETE | `/players/:id` | ลบผู้เล่นและข้อมูลที่เกี่ยวข้อง |
| POST | `/players/:id/role` | เลื่อน/ลดบทบาท |
| POST | `/bootstrap-super` | god เลื่อนตัวเองเป็น super_god เมื่อยังไม่มี super_god |
| GET | `/line` | ภาพรวม LINE (subject ปิดบางส่วน) |
| GET | `/roles/audit` | บันทึกบทบาท (super_god) |
| GET/POST | `/service-accounts` และ `.../:id/rotate` `/revoke` `/role` | บัญชีระบบ (`accounts:manage`) โทเคนแสดงครั้งเดียว GET ส่งบทบาทที่ใช้ได้และ `actions[]` ของแต่ละบัญชี |
| GET/POST | `/policies` | รายการ/สร้างนโยบาย (`rbac:manage`) |
| PUT/DELETE | `/policies/:id` | แก้หรือลบนโยบาย |
| POST | `/policies/:id/disable` `/enable` | ปิดหรือเปิดนโยบาย |
| GET | `/policies/audit` | บันทึกการเปลี่ยนนโยบาย |
| POST | `/policy-roles` | เพิ่มบทบาทกำหนดเอง |

ตารางที่ใช้: `players`, `runs`, `player_state`, `player_events`, `player_home`, `player_line_*`, `player_merges`, `win_reports`, `god_role_audit`, `service_accounts`, และตารางใน migration `013_policies.sql` (`rbac_roles`, `rbac_policies`, `rbac_policy_audit`; 012 ถูกสงวนไว้สำหรับแผนหนังสือ) บทบาท/นโยบายของบัญชีระบบอยู่ใน migration `018_service_rbac.sql` Worker เรียก `ensurePolicyTables` ถ้ายังไม่มีตารางหรือธง seed

## 11. Dependencies + เวอร์ชัน
`core` >=0.6.39 (`i18n`, `src/lib/roles.ts`, `src/lib/policies.ts`, `src/lib/policyStore.ts`) โมดูล `god` เรียก `userAdminApi` จาก public entry `server.ts` และประกอบ `UserAdminPanel` / `PoliciesPage` ในหน้าแอดมิน

## 12. คำถามที่ยังเปิดอยู่ / Backlog
- **[backlog]** จำกัดการลบผู้เล่นหรือลบรอบไว้ที่ super_god หรือไม่ (ตอนนี้ god ทำได้)

## 13. Changelog (ผูกกับเวอร์ชันโมดูล)
| เวอร์ชัน | แอป | การเปลี่ยนแปลง |
|---|---|---|
| 1.4.0 | 0.10.2 | หน้า `#/players` แสดงรายชื่อเป็นหลัก: แผง «รวมผู้เล่น» ย้ายเป็นปุ่ม เปิดแผ่นรวมเมื่อกด (พฤติกรรมการรวมเหมือนเดิม มีป้ายจำนวนถ้ามีรายการซ้ำ) · คอลัมน์/ป้ายสถานะผูก LINE จาก `player_line_links` (`line_linked`) · รหัสผู้เล่นแบบย่อมีปุ่มคัดลอกรหัสเต็ม · ค้นหา กรอง และเรียงลำดับเหมือนเดิม |
| 1.3.0 | 0.10.1 | กลุ่มสิทธิ์ 4 โดเมน × 3 ระดับ (`/groups`, `/groups/grant`, `/groups/revoke`, หน้า `#/groups` หลัง `feature:groups`) · เชื่อมบัญชี GitHub (`/github/me|start|link|unlink`, หลัง `feature:github-link`) · ซิงก์ทีม GitHub (`/github/sync`) · ตัวแก้นโยบายรับ subject `group` · migration `024_pbac.sql` (`player_groups` `rbac_groups` `rbac_group_audit` `player_github_links` `github_link_pending` `github_sync_log`) |
| 1.2.0 | 0.10.0 | ชิปกรอง «ผู้เล่นใหม่ (7 วัน)» จาก `players.created_at` ที่มีอยู่แล้ว (ไม่มี migration) · แถบชิปเลื่อนแนวนอน หน้าไม่ล้นจอ 412×915 · เรียงลำดับฝั่งเซิร์ฟเวอร์ เห็นล่าสุด (ค่าเริ่มต้น) / สมัครล่าสุด / จำนวนรอบ / คะแนนสูงสุด (`sort=`) รวมกับค้นหา ชิป และหน้า · การ์ดแสดงวันที่สมัคร · รวมผู้เล่น (`users:merge` เฉพาะ super_god): การ์ด «รวมผู้เล่น» ในหน้า `#/players` และในหน้ารายละเอียดผู้เล่น (`PlayerMerge.svelte`) รายการผู้เล่นที่อาจซ้ำจาก LINE เดียวกัน (ซ่อนบางส่วนของ LINE id) กับฟอร์มรวมด้วย id สองช่อง (ใส่ 8 ตัวแรกได้) แล้วแผ่นดูตัวอย่างสองฝั่ง (คนที่เก็บ / คนที่รวมเข้ามา) พร้อมช่องติ๊กรับทราบว่าไม่มีปุ่มย้อนกลับ API ใหม่ `GET /api/god/player-merge/duplicates` `GET /api/god/player-merge/preview?primary=&source=` `POST /api/god/player-merge` (`confirm:true`, `nickname`, `reason`) ใช้เอนจินรวมตัวเดิม (`mergePlayers` ชนิด `admin`): God เลือกคนหลัก id ของคนหลักคงเดิม ถ้าคนหลักยังไม่มีความคืบหน้าและอีกคนมี เซฟ/บ้านของอีกคนเป็นฐาน ลิงก์ LINE ย้ายมา ย้าย `win_reports` `shares` `share_visits` `share_conversions` `god_wishes` `books_api_calls` และ `player_metrics` (ถ้ามีตาราง) เก็บ `created_at` ที่เก่าสุด ชื่อที่แสดงใช้ของคนหลัก (เลือกใช้ของอีกคนได้) tombstone เก่าที่ชี้คนที่ถูกรวมจะชี้มาคนหลักโดยตรง ทั้งหมดอยู่ใน batch เดียวกับแถวเกมิฟิเคชัน (ทำพร้อมกันหรือไม่ทำเลย) บันทึก `player_merges` ชนิด `admin` พร้อม `actor_player_id`/`reason` (migration `023_player_merge_admin.sql`) และแถว `gam_audit` ชนิด `merge` ไม่มีปุ่มย้อนกลับ มีสำเนาสำรองใน `player_merge_backups` ห้ามรวมถ้าทั้งสองคนผูก LINE (ต้องยกเลิกลิงก์ก่อน) หรือคนใดคนหนึ่งถูกรวมไปแล้ว เตือนถ้าคนที่รวมเข้ามาเพิ่งเล่นใน 15 นาที ฝั่งโมดูล gamification ไม่ได้ขึ้นเวอร์ชัน (ชุดนิยามความสำเร็จคงเดิม): `mergeGamificationStatements` คืนคำสั่งให้เรียกใน batch เดียวกัน และ `player_counters` ถูกสร้างใหม่จาก `counter_deltas` แทนการลบทิ้ง (ใช้กับการรวมด้วย LINE ด้วย) · บทบาท `a_god`: รายชื่อและหน้าผู้เล่นแสดงบทบาทที่แปลงจาก `NES_A_GOD_IDS` · เมื่อมี a_god แล้ว การให้/ถอน god และ super_god ทำได้แค่ a_god (`a-god-only` 403) บทบาทของ a_god เปลี่ยนไม่ได้ (`a-god-locked` 403) ไม่มีปุ่มเปลี่ยนบทบาทของ a_god · ตารางนโยบายมีแถว A GOD (อนุญาตทุกอย่าง ล็อก) |
| 1.1.3 | 0.9.1 | บัญชีระบบเข้าระบบ RBAC: สร้าง/เปลี่ยนบทบาท (`wish_grant`, `never_gdp` หรือบทบาทกำหนดเอง) ตัวแก้นโยบายรับ subject ชนิด `service` หน้า `#/accounts` แสดงและแก้บทบาทได้ · นโยบายตั้งต้น `pol_seed_wish_grant` และ `pol_seed_never_gdp` · ย้ายบัญชีเดิมที่ role เป็น `system` ตาม `scopes_json` (migration `018_service_rbac.sql`) · ค่าเริ่มต้นตอนสร้างยังเป็น `wish_grant` |
| 1.1.2 | 0.9.1 | เพิ่ม scope ของบัญชีระบบ `gdp:read` `gdp:comment` `gdp:write` ค่าเริ่มต้นตอนสร้างโดยไม่ระบุ scope ยังเป็นชุดคำขอพร |
| 1.1.1 | 0.8.7 | ลบผู้เล่น: บันทึก `gam_audit` action `erase-player` ก่อน แล้วลบหลักฐาน gamification ของผู้เล่นนั้นตามลำดับลูกก่อนแม่ (ทริกเกอร์ append-only ยอมให้ลบเมื่อมีแถว audit นี้เท่านั้น) แถว audit เก็บไว้ถาวร ก่อน migration 015a ไม่มีอะไรเพิ่ม |

| 1.1.0 | 0.8.3 | หน้า `#/policies` และ API นโยบาย (PBAC) migration `013_policies.sql` นโยบายตั้งต้นรวม GOD Pet บันทึกทุกการแก้ สิทธิ์ใน API เช็ก `can()` |
| 1.0.0 | 0.8.3 | แยกออกจากโมดูล god: หน้าและ API จัดการผู้ใช้ตามที่ระบุ กันไม่ให้ลด SUPER GOD คนสุดท้าย ไม่มี migration URL เดิมใช้ได้ |
