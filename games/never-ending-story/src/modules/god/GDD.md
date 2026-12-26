# GDD: God admin (`god`)

| ฟิลด์ | ค่า |
|---|---|
| kind | admin |
| เวอร์ชัน | 2.26.0 |
| เทมเพลต | `docs/gdd/TEMPLATE.md` |
| อ้างอิง | `docs/modules.md` |

## 1. จุดประสงค์ / Pitch
หน้าแอดมิน `/never/god` และ API `/never/api/god/*` สำหรับดูผู้เล่น รอบคะแนน อีเวนต์ และทะเบียนโมดูล แยกจาก core ใน 0.6.11 โดยพฤติกรรมและการล็อกอินไม่เปลี่ยน

## 2. แฟนตาซีของผู้เล่น
ไม่มีฝั่งผู้เล่น ใช้โดยคนดูแลเกม

## 3. Core loop
1. เปิด `/never/god` 2. ถ้าโทเคนผู้เล่นมีสิทธิ์ `admin:access` เข้าได้เลยโดยไม่ต้องใส่รหัส 3. ไม่งั้นเปิดแผงรหัสผ่านผู้ดูแล (อยู่หลัง disclosure) 4. ดูแดชบอร์ด / เกม / อีเวนต์ / โมดูล (หน้าผู้ใช้ย้ายไป `user-admin`)

## 4. กฎและ invariants
- รหัสผ่านไม่ถูกเก็บใน JS เซสชันเป็นคุกกี้ `nes_god` (HttpOnly, Secure, SameSite=Strict, path `/never`) ลงนาม HMAC
- ล็อกอินผิด 5 ครั้งล็อก 15 นาทีต่อ IP (IPv6 ใช้ prefix /64) ตาราง `god_login`
- ไม่เลือกและไม่ส่ง `token_hash`
- โมดูลนี้มีแค่หน้าแอดมินและ API ไอคอนลอยในเกมอยู่ที่โมดูล `god-mode`
- ชนิดโมดูล `edition` ใน registry เก่าถูกจัดกลุ่มเป็น `pack`
- เกมย่อยแสดงกติกาที่ build นี้เล่นได้ และจำนวนรอบต่อ `ruleset` จาก D1

### บทบาทผู้ใช้และนโยบายสิทธิ์ (อัปเดต 2.12.0)
- มี 3 บทบาท เรียงจากต่ำไปสูง: `player` (ค่าเริ่มต้นของทุกคน) < `god` < `super_god` เก็บที่คอลัมน์ `players.role` เซิร์ฟเวอร์อ่านจาก D1 เสมอ ไม่เชื่อค่าที่ไคลเอนต์ส่งมา ค่าที่ไม่รู้จักถือเป็น `player`
- ผู้ที่ล็อกอินด้วย `GOD_ADMIN_PASSWORD` (คุกกี้เซสชัน) ทำหน้าที่เป็น `super_god` เหมือนเดิมทุกอย่าง ไม่ต้องมีผู้เล่นรองรับ
- ลำดับตัวตน: ถ้าคำขอมีทั้ง Bearer ของผู้เล่นที่ถูกต้องและคุกกี้รหัสผ่าน ให้ใช้ตัวตนจากโทเคนก่อน เพื่อไม่ให้คุกกี้เก่ายกสิทธิ์ผู้เล่น ถ้าไม่มีโทเคนหรือโทเคนใช้ไม่ได้ คุกกี้ยังเป็นทางสำรองได้ หลังล็อกอินด้วยรหัสผ่าน ไคลเอนต์จะไม่ส่ง Bearer ในแท็บนั้นจนกว่าจะออกจากระบบ
- `GET /me` เปิดให้ผู้ที่ล็อกอินแล้วทุกคน ส่ง `role`, `via`, `playerId`, `bootstrapEligible`, `actions[]` ไม่ส่งโทเคน เข้าหน้า `/never/god` ยังต้องมี `admin:access` ฟอร์มรหัสผ่านอยู่หลัง disclosure การล็อกอิน LINE จากหน้านี้เลื่อนไป 0.8.4 หลังออกจากระบบ แท็บนั้นเก็บธง `nesg.god.stayOut.v1` ใน sessionStorage จะไม่เข้าอัตโนมัติจนกว่าผู้เล่นจะขอเอง
- ด่านสิทธิ์ของฟีเจอร์คือ `can(principal, action, resource)` จากนโยบายใน D1 ไม่เช็กชื่อบทบาทเพื่อเปิดฟีเจอร์ Super god และเซสชันรหัสผ่านผ่านทุกอย่างเสมอ และล็อกออกไม่ได้ `rbac:manage` ให้ได้เฉพาะ super god บัญชีระบบ (`nessa_…`) เป็นหลัก RBAC แบบเดียวกับผู้ใช้ (ชนิด subject `service` รหัส `service:<ชื่อบัญชี>` บวกบทบาทเช่น `wish_grant` / `never_gdp`) `serviceApi` ยังเปิดเฉพาะเส้นทางคำขอพรกับ GDP และปฏิเสธอย่างอื่นเสมอ ค่าเริ่มต้นตอนสร้างบัญชียังเป็นบทบาท `wish_grant` (ดูคำขอที่รับแล้วและตั้งสถานะ) ไม่เปิด GDP ให้เอง การดูคำขอพรของบอทยังแคบแค่รายการที่รับแล้ว แม้จะมี `wishes:read`
- นโยบายตั้งต้นทำซ้ำสิทธิ์ในโค้ด 0.8.2: `god` ได้แดชบอร์ด, ผู้เล่น (รวมเปลี่ยนชื่อและลบ), LINE, เกม, ลบรอบ, อีเวนต์, โมดูล, สายแชร์, สร้าง/อ่าน snapshot, ส่ง/อ่าน/รับ/ปฏิเสธคำขอ, ทำเครื่องหมายว่าอ่านแล้ว, และ GOD Pet ที่จำกัดในนโยบายตั้งต้น (เทียบเท่า super_god เดิม) คือ `users:set_role`, `audit:read`, `accounts:manage`, `wishes:set_progress`, `wishes:set_released`, `rbac:manage` `GET /me` ส่ง `actions[]` สำหรับซ่อนเมนู (เซิร์ฟเวอร์เป็นด่านจริง)
- หน้าและ API จัดการผู้ใช้รวมหน้า `#/policies` อยู่ที่โมดูล `user-admin` 1.1.0 ดูรายละเอียดใน `src/modules/user-admin/GDD.md` URL เดิมไม่เปลี่ยน ตารางใหม่อยู่ใน migration `013_policies.sql` (012 สงวนไว้สำหรับแผนหนังสือ) เงื่อนไขเวลาใช้ชั่วโมง UTC
- การเปลี่ยนบทบาทใช้ `POST /players/:id/role` ตาม `checkRoleChange` ใน `src/lib/roles.ts`: เฉพาะ super_god (ยกเว้น bootstrap ครั้งเดียวเมื่อยังไม่มี super_god), ห้ามเปลี่ยนของตัวเอง, ต้องลงทะเบียนก่อนเลื่อน, การลด super_god ต้อง `confirmSuperGod: true`, **ห้ามลด SUPER GOD คนสุดท้าย** (`last-super-god`, 409)
- `super_god` ที่เป็นผู้เล่น (โทเคน) ตั้งหรือถอน `super_god` ของคนอื่นได้ถ้ามีสิทธิ์ตามนโยบายด้านบน ไม่จำกัดเฉพาะเซสชันรหัสผ่าน

## 5. Input / การควบคุม
ฟอร์มรหัสผ่าน เมนูด้านข้าง แท็บ ช่องค้นหา ปุ่มลบรอบ (มี confirm) ใช้ได้บนจอ 390px (ตารางเลื่อนข้าง)

บนมือถือ หน้าแอดมินเลื่อนที่เอกสาร (`html`/`body` ความสูงอัตโนมัติ) เพื่อให้ดึงลงรีเฟรชของเบราว์เซอร์ใช้ได้ ตาราง รายการ และบล็อก `pre` ในหน้าใช้ `overscroll-behavior-y: contain` จึงเลื่อนในกรอบได้ตามปกติโดยไม่กระทบการรีเฟรชของหน้า แท็บล่างกะทัดรัด (`minmax(0, 1fr)` กันล้นจอ) และเนื้อหาเผื่อความสูงแท็บบวก safe-area (`--god-tabs-clear`) รวม `scroll-padding-bottom` เพื่อให้ท้ายหน้า GDD ไม่ถูกแท็บบัง ตารางใน GDD ขึ้นบรรทัดใหม่ได้ ไม่ใช้ `white-space: nowrap`

## 6. คะแนนและความยาก
ไม่ให้คะแนน แสดงสถิติรายระดับและรายกติกา

## 7. Progression
ไม่มี

## 8. Content / config surface
รหัสผ่านเป็น secret ของ Worker ไม่ได้อยู่ใน repo ทะเบียนโมดูลมาจาก `dist/modules.json` ผ่าน `GET /never/api/god/modules`

## 9. UX / หน้าจอ
`God.svelte` + `GodModule.svelte` บูตจาก `main.ts` (`god.html`) ซึ่ง import `themes.css` เอง (2.9.0) หน้า god ใช้พาเลตต์คลาสสิกฟ้าอมเขียวจาก `:root` ของโมดูล theme

**โครงหน้า (2.9.0, ออกแบบเน้นมือถือ)**
- แถบบนติดหัวจอ: ปุ่มเมนู (มือถือ) · Game of Dev + ชื่อหน้า · ป้ายบทบาท · สวิตช์ภาษา ไทย | EN
- เมนูจัดกลุ่ม: ภาพรวม (แดชบอร์ด) · ผู้เล่น (ผู้เล่น, บัญชี LINE) · คำขอ (Wish) · เกมและเนื้อหา (เกม, อีเวนต์, โมดูล) · การแชร์ (ลิงก์แชร์, สายแชร์) · ระบบ (บัญชีระบบ, บันทึกบทบาท — เฉพาะ super god) ท้ายเมนูมีลิงก์กลับไปเล่นเกม (ไปที่ `APP_BASE` เช่น `/never/`) ปุ่มออกจากระบบ และเวอร์ชัน
- จอแคบกว่า 900px: แท็บล่างกะทัดรัด แดชบอร์ด · ผู้เล่น · คำขอ · เกม · เพิ่มเติม (เปิดลิ้นชักเมนูพื้นทึบพร้อมฉากมืด ปิดด้วย ✕, แตะฉากมืด, Esc หรือเมื่อเปลี่ยนหน้า) ทุกแท็บอยู่ในความกว้างจอ ตารางหลักกลายเป็นการ์ด เนื้อหาเผื่อความสูงแท็บล่างรวม safe-area
- ตั้งแต่ 900px: แถบเมนูด้านข้าง 248px ติดหัวจอ ตารางเต็ม
- ตัวเลขคำขอที่ยังไม่อ่านแสดงที่แท็บ/เมนูคำขอ และแถบลัดบนแดชบอร์ด (จาก `unreadWishes` ของแดชบอร์ด หรือ `GET /wishes?unread=1&limit=1` สำหรับ god)
- เวลาในรายการแสดงแบบสัมพัทธ์ («เมื่อกี้», «5 นาที», «3 ชม.», «2 วัน») เกิน 30 วันแสดงวันที่เต็ม ชี้ค้างหรือแตะเพื่อดูวันที่เต็ม
- ผู้เล่น: ชิปกรอง ทั้งหมด / GOD / ผูก LINE / ยังไม่ผูก LINE บนมือถือเปลี่ยนบทบาทได้เฉพาะในหน้ารายละเอียดผู้เล่น (กันกดพลาด) บนเดสก์ท็อปยังมีปุ่มในแถวตาราง

- `#/dashboard` จำนวนผู้เล่น รอบ คน active
- `#/players` และ `#/players/<id>`
- `#/line` (2.3.0) บัญชี LINE: การผูก, ผู้เล่นที่ถูกรวม (tombstone), บันทึกการรวม · หน้า `#/players/<id>` มีหัวข้อบัญชี LINE ของผู้เล่นนั้น
- แท็กคะแนน (2.4.0): ตารางรอบล่าสุดและรอบของผู้เล่นแสดงชนิดเครื่อง (มือถือ/แท็บเล็ต/เว็บ) แพลตฟอร์ม แอป/เบราว์เซอร์ และ «ช่วยพิมพ์ N ครั้ง» หรือ «พิมพ์เอง» สำหรับเกมพิมพ์ ชี้ค้างเพื่อดู User-Agent เต็ม แถวเก่าก่อน 0.7.0 ขึ้น «ไม่มีแท็ก» · หัวข้อใหม่ «ชนะล่าสุด (เกมไม่จัดอันดับ)» ในแดชบอร์ดและ «ผลชนะ» ในหน้าผู้เล่น อ่านจาก `win_reports` (เกม ระดับ คะแนน แท็ก) ก่อนรัน migration 007 หัวข้อนี้ว่างและตารางรอบแสดงโดยไม่มีแท็ก
- `#/games` และ `#/games/<moduleId>`: ภาพรวม, กระดาน, GDD, ตารางกติกา (runs / players) · Wish #24: เมนูหลักไม่มี «เงื่อนไขดาว» และ «คำถามตอบไว» แล้ว ทั้งสองอยู่ที่หน้าแอดมินของเกมนั้น (`#/games/<id>/stars` เมื่อเกมลงทะเบียน star rule และมี `minigame:configure` + `feature:rules-admin`; ถ้ามี `feature:settings-admin` ใช้ฟอร์มกลางเฉพาะกลุ่ม stars · `#/games/quiz-dash/decks` เมื่อมี `minigame:configure`) รายชื่อเกมมีการ์ดเข้าหน้าแอดมินของแต่ละเกม รวมศึกตอบไว และกติกาดาวกลางที่ `#/games/hints` ลิงก์เก่า `#/stars` `#/stars/<id>` `#/quiz-decks` ถูกส่งต่อไปหน้าเหล่านี้
- `#/events` กรวยคดี
- `#/modules` จัดกลุ่มตาม kind รวม `admin` และ `pack`
- `#/wishes` คำขอที่ส่งมาจากโหมด GOD ในเกม ใหม่สุดก่อน กรองตามสถานะได้ มีปุ่มรับ/ปฏิเสธ (god ขึ้นไป เปลี่ยนได้จนกว่าสถานะจะเป็นกำลังทำ) เปิดภาพและลิงก์ตรวจข้อมูล และกดทำเครื่องหมายว่าอ่านแล้ว (เฉพาะ super god) บัญชีระบบอยู่ที่ `#/accounts` (เฉพาะ super god: สร้าง/หมุน/เพิกถอน โทเคนแสดงครั้งเดียว)

## 10. Data & telemetry (ฟิลด์บนเซิร์ฟเวอร์)
`server.ts` ตอบใต้ `/never/api/god` (เซสชันรหัสผ่าน หรือ Bearer ของผู้เล่นตามบทบาท):

| เมธอด | เส้นทาง | ทำอะไร |
|---|---|---|
| POST | `/login` `/logout` | เซสชัน |
| GET | `/me` | ตอบ `{role, via}` ใช้ได้ตั้งแต่ `god` |
| GET | `/dashboard` `/players` `/players/:id` | อ่าน (`super_god`) ตอบ `role`, `role_updated_at` · `/dashboard` ตอบ `unreadWishes` (null ถ้ายังไม่มีตาราง `god_wishes`) · `/players?filter=all\|god\|line\|unlinked` กรอง god/super_god หรือการผูก LINE (`player_line_links`) ค่าอื่นถือเป็น all |
| POST | `/players/:id/role` | เลื่อน/ลดบทบาท (`super_god`) |
| POST | `/snapshots` | สร้างลิงก์แชร์ (ตั้งแต่ `god`) |
| PATCH/DELETE | `/players/:id` | เปลี่ยนชื่อ / ลบ |
| GET | `/games` | สถิติรายระดับ + `byRuleset` |
| GET | `/games/:game/board?difficulty=&ruleset=` | กระดาน `ruleset` ว่าง = ทุกรอบ |
| DELETE | `/runs/:sessionId` | ลบรอบ |
| GET | `/events` `/modules` | กรวยคดี / registry |
| POST | `/wishes` (และทางเข้าใช้ในเกม `POST /api/wishes`) | เก็บคำขอ + ภาพหน้าจอ + state ที่กรองความลับแล้ว ต้องมี `wishes:create` ถ้าส่งด้วย Bearer จะเก็บ playerId และบทบาทด้วย · `nes-god-wish-auto-approve` (Wish #20): ผู้ส่งที่เป็นบทบาท God (`god` `super_god` `a_god` หรือเซสชันรหัสผ่านซึ่งทำหน้าที่ super_god) ได้สถานะ `accepted` ทันที พร้อม `decided_at`/`decided_by` และแถว `god_wish_events` action `accept` (actor เดียวกับกดรับเอง) ถ้ามี flag `feature:wish-accepted-actions` จะตั้ง `read_at` ด้วย ผู้ส่งที่ไม่ใช่ God ยังเริ่มที่ `new` และดึงกลับมาแก้ได้ |
| GET | `/wishes?since=&unread=1&status=&unlinked=1&limit=&order=&page=` | รายการคำขอ (เมทาดาทาเท่านั้น) กรองสถานะได้ บัญชีระบบเห็นเฉพาะ accepted/in_progress/released และไม่เห็นข้อมูลผู้เล่น/state |
| GET | `/wishes/:id` `/wishes/:id/screenshot` `/wishes/:id/images/:n` | รายละเอียด + state / ไฟล์ภาพ (`screenshot` = ภาพที่ 0, `images/:n` = ภาพที่ 1–5) บัญชีระบบได้เมทาดาทาแคบ ไม่มี state วิวของ wish มี `imageCount` กับ `images:[{index,url}]` และ `screenshotUrl` เดิมยังอยู่ |
| PUT/DELETE | `/wishes/:id` | เจ้าของคำขอแก้ข้อความ (และภาพ) แล้วส่งใหม่ หรือลบ เฉพาะตอน status `new` (สิทธิ์ `wishes:create`) อื่น ๆ ตอบ 403 `not-author` หรือ 409 `not-pending` |
| POST | `/wishes/:id/accept` `/wishes/:id/reject` | รับหรือปฏิเสธ (god ขึ้นไป) เปลี่ยนไปมาระหว่างรับกับปฏิเสธได้จนกว่าจะเป็น in_progress |
| POST | `/wishes/:id/progress` `{storyId}` | accepted → in_progress เฉพาะ super god หรือบัญชีระบบที่มี scope `wishes:set_progress` |
| POST | `/wishes/:id/released` `{version}` | in_progress → released (เวอร์ชัน X.Y.Z) เฉพาะ super god หรือ scope `wishes:set_released` |
| POST | `/wishes/mark-read` | `{ids:[…]}` ทำเครื่องหมายว่าอ่านแล้ว (สูงสุด 100) เฉพาะ super god ไม่ใช่บัญชีระบบ |
| GET/POST | `/service-accounts` และ `.../:id/rotate` `/revoke` | บัญชีระบบ (เฉพาะ super god) โทเคน `nessa_…` แสดงครั้งเดียว เก็บแค่แฮช SHA-256 scope ได้ทั้งชุดคำขอพรและ `gdp:read` `gdp:comment` `gdp:write` |
| GET/POST/PUT/DELETE | `/gdp*` (บัญชีระบบ) | เฉพาะบัญชีที่มี scope GDP ที่ตรงกับสิทธิ์ของเส้นทางนั้น เส้นทางอื่นยัง 403 |
| GET/POST/PUT/DELETE | `/achievements*` | ความสำเร็จและรางวัลของโมดูล `gamification` (`achievementAdminApi`): รายการขั้นต่อ metric, สร้าง, แก้, ปิดใช้ (soft delete), ประเภทรางวัล, ทะเบียน metric, ค่า metric รายผู้เล่น, สถิติจำนวนที่ได้ ต้องมีสิทธิ์ `achievements:read` (GET) หรือ `achievements:write` (เขียน) ซึ่งไม่อยู่ใน seed ใด จึงมีเฉพาะ super god และ session รหัสผ่านจนกว่าจะมีนโยบายให้ทุกการเขียนมีแถว `gam_audit` ดู GDD ของ `gamification` §14.6 |

รายละเอียดการเก็บ ขีดจำกัด และสคริปต์ดึงคำขอ อยู่ใน `docs/god-wish-th.md`

## 11. Dependencies + เวอร์ชัน
core >=0.6.39, character, cutscene, share, **user-admin ^1.1.3**, **gdp ^1.0.0**, **gamification ^1.3.0** (หน้า/เส้นทาง admin ความสำเร็จ) Worker (`worker/index.ts`) เรียก `godApi` จาก public entry `server.ts` ซึ่งส่งต่อเส้นทางจัดการผู้ใช้ให้ `userAdminApi` และเส้นทาง `/gdp*` ให้ `gdpApi` ของโมดูล `gdp` (รวมเมื่อผู้เรียกเป็นบัญชีระบบที่มีสิทธิ์ GDP จากนโยบาย)

## 12. คำถามที่ยังเปิดอยู่ / Backlog
- บันทึกประวัติการเปลี่ยนบทบาทย้ายไปโมดูล `user-admin` (ตาราง `god_role_audit`, ใช้ได้ตั้งแต่ 0.8.1)

## 13. Changelog (ผูกกับเวอร์ชันโมดูล)
| เวอร์ชัน | แอป | การเปลี่ยนแปลง |
|---|---|---|
| 2.27.0 | ยังไม่ปล่อย | Wish #16 (`nes-make-a-wish-kido-ui`): ห้องพูดคุยของแต่ละคำขอ `GET`/`POST /api/god/wishes/<id|เลข>/messages` และ `POST /api/god/wishes/<id>/messages/<mid>/reactions` สลับรีแอ็กชันอีโมจิ เก็บใน `god_wish_messages` และ `god_wish_reactions` (migrations/036_wish_chat.sql, Worker สร้างเองเมื่อใช้ครั้งแรก) เจ้าของคำขอหรือผู้มี `wishes:moderate` อ่านและส่งได้ คนอื่นได้ 404 ข้อความไม่เกิน 1,000 ตัวอักษร อีโมจิจากชุดคงที่ จำกัด 20 ข้อความต่อคนต่อนาที และ 500 ข้อความต่อคำขอ ลบคำขอที่ดึงกลับแล้วลบห้องพูดคุยด้วย เหตุผล: ให้ผู้เล่นกับ God คุยกันต่อในคำขอเดิมโดยไม่ต้องส่งคำขอใหม่ |
| 2.26.0 | 0.12.13 | `nes-make-a-wish-ui-fixes` (Wish #23): คำขอมี `wishTitle` ไม่เกิน 60 ตัวอักษร เก็บในคอลัมน์ `wish_title` (migrations/034_wish_title.sql และ Worker เพิ่มคอลัมน์ให้ตอนใช้ครั้งแรก) คอลัมน์ `text` ยังเป็นรายละเอียดและโน้ตหมุด ถ้าไม่มีรายละเอียดจะเก็บหัวข้อลง `text` เพื่อให้ตัวอ่านเดิมเห็นคำขอ คำขอเก่าที่ไม่มีหัวข้อได้ `wishTitle: null` และยังแสดง `text` อย่างเดียว `title` เดิมยังเป็นชื่อหน้าจอ ไม่ใช่หัวข้อคำขอ `PUT` ที่ไม่ส่ง `wishTitle` ไม่ลบหัวข้อเดิม |
| 2.26.0 | 0.12.13 | Wish #24: เอา «เงื่อนไขดาว» และ «คำถามตอบไว» ออกจากเมนูหลักของ God ไปไว้ในหน้าแอดมินของเกมนั้น (`god` 2.26.0, `star-rules` 0.1.2, `settings` 0.1.2, `quiz-dash` 0.1.1) แท็บเงื่อนไขดาวเฉพาะเกมที่ลงทะเบียน star rule สิทธิ์เดิม `minigame:configure` + `feature:rules-admin` (ฟอร์มกลางเมื่อมี `feature:settings-admin`) แท็บคำถามตอบไวเฉพาะ `quiz-dash` สิทธิ์ `minigame:configure` รายชื่อเกมลิงก์ไปหน้าเหล่านี้ กติกาดาวกลางอยู่ที่ `#/games/hints` บุ๊กมาร์ก `#/stars` `#/stars/<เกม>` `#/quiz-decks` ถูกส่งต่อ ไม่มี migration |
| 2.25.1 | 0.12.10 | FEATURE-0005 Corporate Connect: add Corporate Tenants admin section (`#/tenants`, `/api/god/tenants*`) gated by `tenant:manage` + `feature:corporate-connect`. |
| 2.25.0 | 0.12.6 | `nes-god-wish-auto-approve` (Wish #20): คำขอที่ส่งโดยบทบาท God (`god`, `super_god`, `a_god`, หรือเซสชันรหัสผ่าน) ถูกเก็บเป็น `accepted` ทันที ไม่เริ่มที่ `new` มี `decided_at`/`decided_by` เป็นผู้ส่ง และแถว `god_wish_events` action `accept` · เมื่อมี flag `feature:wish-accepted-actions` (เปิดให้ God อยู่แล้วตั้งแต่ 0.12.3) จะตั้ง `read_at` ด้วย จึงไม่ถูกนับเป็นยังไม่อ่าน และบอท `wish_grant` เห็นคำขอนี้ได้เลย · ปิด flag แล้วยังรับอัตโนมัติแต่ไม่ตั้ง `read_at` · ผู้ส่งที่ไม่ใช่ God (เช่น `player` / `beta_player` ที่ได้สิทธิ์ `wishes:create`) ยังเริ่มที่ `new` ดึงกลับมาแก้หรือลบได้จนกว่าจะมีคนรับ · ไม่มีสิทธิ์ `wishes:accept` การรับของคนอื่นยังเป็น `wishes:moderate` การถือสิทธิ์นั้นอย่างเดียวไม่ทำให้คำขอของตัวเองถูกรับอัตโนมัติ · ไม่มี migration |
| 2.24.2 | 0.12.3 | เพิ่มหน้า God «ชุดคำถามศึกตอบไว» (`#/quiz-decks`) สำหรับจัดการชุดคำถาม Quiz Dash ใน D1 (`minigame:configure`) และชื่อเกมแล็บ `god.lab.game.quiz-dash` |
| 2.24.1 | 0.12.3 | `nes-admin-playgrounds-menu`: เมนู «Playgrounds» ในหน้า God admin (`#/playgrounds`, กลุ่มใหม่ Playgrounds) แสดงเฉพาะผู้ที่เข้าหน้า admin ได้ (`admin:access`) รายการมาจาก registry แบบ config `playgroundsRegistry.ts` (เพิ่ม playground ใหม่ = เพิ่ม object เดียว: id, name, description th/en, href, badge, openInNewTab, godOnly) รายการแรกคือ Kido UI Playground ลิงก์ไป `playgrounds/kido-ui/index.html` ซึ่งเป็นเดโมของ `packages/kido-ui` (build ด้วย `base: ./` ให้ Monaco worker ใช้ path สัมพัทธ์) ที่ build ของ NES คัดลอกไปไว้ที่ `dist/playgrounds/kido-ui/` และไม่ถูก precache โดย service worker; Worker แปลง `/never/playgrounds/<id>` และ `/never/playgrounds/<id>/` เป็น `index.html` ของโฟลเดอร์นั้น |
| 2.24.0 | 0.12.3 | `nes-wish-accepted-actions` (flag `feature:wish-accepted-actions`, God เท่านั้น): คำขอที่รับแล้ว (accepted และสถานะหลังจากนั้น รวมถึงยกเลิก) ถือว่าอ่านแล้ว ไม่มีป้ายยังไม่อ่านและปุ่มทำเครื่องหมายว่าอ่านแล้ว และตัวนับยังไม่อ่านไม่นับคำขอเหล่านี้ · รับคำขอแล้วจะตั้ง read_at ให้ · คำขอที่รับแล้วปฏิเสธไม่ได้ (ซ่อนปุ่ม และ API ตอบ 409) · หน้า God มีหน้ารายละเอียดคำขอ `#/wishes/<id>` (แตะข้อความในการ์ด) มีปุ่ม «ยกเลิกคำขอนี้» เฉพาะคำขอที่รับแล้วและยังไม่เริ่มทำ · `POST /wishes/:id/cancel` (wishes:moderate + flag) เปลี่ยน accepted → `cancelled` («ยกเลิก») สถานะใหม่ · แท็บกรอง «ยกเลิก» · ไม่ต้องแก้ D1 (status เป็น TEXT ไม่มี CHECK) · nes-god-event-detail: ความคืบหน้าคดี 02 (run save `nesg.case02.v1`) ซิงก์เป็น `PUT players/me/events/case-02` ลง `player_events` แบบเดียวกับคดี 01 · funnel แยกตามอีเวนต์ คดี 02 ใช้ขั้นตามบทของตัวเอง (`steps` ของแต่ละอีเวนต์ใน `GET /events`) · สถานะและ feature flag ในส่วนโมดูลอ่านจาก `status`/`flags` ใน module.json ของ event เอง (ไม่ใช้ค่าจาก YAML แล้ว) · หน้าอีเวนต์ (`#/events`) แสดงทุกโมดูลชนิด `event` จากทะเบียนโมดูล (modules.json) รวมกับสถิติจาก `player_events` อีเวนต์ที่ยังไม่มีผู้เล่นซิงก์ (คดี 02) จึงขึ้นด้วยค่า 0 · เดิมรายการมาจาก `player_events` อย่างเดียวจึงเห็นแค่คดี 01 · หน้ารายละเอียดอีเวนต์ `#/events/<eventId>` มีส่วนโมดูลของอีเวนต์นั้น (รหัส ชื่อ เวอร์ชัน สถานะ feature flag โมดูลที่ต้องใช้ ลิงก์ GDD) และปุ่ม «เปิด Flow Editor» เฉพาะอีเวนต์ที่มีข้อมูล flow (คดี 02) และผู้ดูมี `feature:flow-editor` · อ่านอย่างเดียว ไม่มีสคีมาใหม่ (`nes-god-event-detail`) · nes-profile-settings: หน้า «โปรไฟล์การเล่น» (`#/profiles`, โมดูล `profile` 0.1.0) ในกลุ่มระบบ แสดงเมื่อมี `profile:configure` และ flag `feature:profile-admin` · ส่งต่อ `/api/god/profiles*` ให้โมดูล profile |
| 2.23.1 | 0.12.2 | ชื่อ flag `feature:flow-editor` ในหน้านโยบาย (th/en) |
| 2.22.0 | 0.11.3 | คำขอ (wish) ทุกอันมีเลขลำดับสั้นแบบ `#15` (`nes-wish-running-number`): คอลัมน์ `wish_no` ใน `god_wishes` (migrations/028_wish_number.sql; Worker เพิ่มและเติมให้เองตอนใช้ครั้งแรกถ้ายังไม่มี) คำขอเดิมได้เลข 1..N ตามเวลาที่สร้าง (เวลาเท่ากันใช้ลำดับที่บันทึก) คำขอใหม่ได้เลขสูงสุดที่เคยให้ + 1 จากตาราง `god_wish_seq` จึงไม่ซ้ำแม้ลบคำขอล่าสุด และไม่เปลี่ยนเมื่อแก้ไขหรือส่งใหม่ · API รายการ/อ่าน/สร้าง/เปลี่ยนสถานะส่ง `number` กลับ (ทั้งมุมมองผู้ใช้และ service) · `GET /wishes/:ref` รูปภาพ และ accept/reject/progress/released รับ `:ref` เป็น id, `#N` หรือ `N` ได้ · หน้า God › คำขอ แสดง `#N` หน้าป้ายสถานะของแต่ละการ์ด |
| 2.21.0 | 0.11.2 | ไอคอนลอย GOD Pets แสดงบนหน้าแอดมินทุกหน้า (`god.html`) เมื่อเข้าสู่ระบบแล้วและมี `god_pet:use` ตามสวิตช์ GOD เดิม อยู่ในกรอบคงที่ตามจอ ไม่เลื่อนตามหน้า และไม่มีรายการ «แอดมิน» ในเมนู · เมนู «ดูในฐานะบทบาทอื่น» เปลี่ยนชื่อเป็น «เปลี่ยนบทบาท» (EN «Switch role») (wish 25XFXh289BTWgeQaqlNZA0Q2, F9a9asWsLO_WFzRXiIsYt9j9) · ผู้เขียนคำขอดึงคำขอของตัวเองกลับมาแก้แล้วส่งใหม่ (`PUT /wishes/:id` แก้ข้อความ และภาพถ้าส่ง `screenshots`) หรือลบ (`DELETE /wishes/:id`) ได้ เฉพาะเจ้าของ (บัญชีผู้เล่นที่ตรงกับ `player_id`) และเฉพาะตอน status ยังเป็น `new` ถ้า God รับหรือปฏิเสธแล้วตอบ 409 `not-pending` ส่งใหม่คือประทับเวลาส่งใหม่และล้าง `read_at` ใช้สิทธิ์ `wishes:create` ไม่มีสคีมาใหม่ บันทึก event `revise`/`withdraw` ใน `god_wish_events` · ข้อความ `god.wish.pullBack` `resend` `delete*` `change.*` · ข้อความ `god.wish.draftSaved`, `draftDiscard`, `tools`, `toolPin`, `toolPen`, `clear`, `penHint` (th/en) สำหรับร่างอัตโนมัติและปากกาในขั้นแท็กของ Make a wish (`nes-wish-composer`) · ชื่อ flag `feature:sticker-album` ในหน้าสิทธิ์ (th/en) · ป้ายชื่อ flag `feature:back-stack` ในหน้านโยบาย (th/en) |
| 2.20.1 | 0.11.1 | หน้าโมดูลมีลิงก์ไปตั้งค่าเกม (`#/settings/<id>`) เมื่อโมดูลนั้นมี schema ที่ลงทะเบียนแล้ว |
| 2.20.0 | 0.11.0 | ข้อความที่มาของผู้เล่น (ลิงก์เชิญ ลิงก์แข่งขัน หรือ LINE) · ข้อความบทบาท `beta_player` (ให้/ถอน Beta) ในหน้าผู้เล่น · God › ระบบ เพิ่มหน้า «ตั้งค่าเกม» เป็นรายชื่อบาง (`#/settings`, `#/settings/<moduleId>` โมดูล `settings`) จุดเข้าหลักคือปุ่มเฟืองในหน้าเกม เปิดด้วย `feature:settings-admin` แก้ได้ด้วย `settings:configure` หน้า «เงื่อนไขดาว» ใช้ฟอร์มกลางเดียวกันเมื่อมี flag นี้ (กติกากลาง + ลิงก์รายเกม; ไม่มี flag ใช้แผงเดิม) API `/api/god/settings` · ข้อความ `god.action.feature:achievements-page` (ชื่อ flag ในรายการ action) · ตัวแก้นโยบายแสดง flag `feature:first-run-login` (`god.action.feature:first-run-login` th/en): หน้าเข้าสู่ระบบตอนเริ่มเล่น · ตัวแก้นโยบายแสดง flag `feature:settings-menu` (`god.action.feature:settings-menu` th/en): ตั้งค่าผู้เล่นแบบหมวดของโมดูล `ui-controls` 0.1.0 · ข้อความ `god.action.feature:leaderboard-v2` สำหรับ flag กระดานคะแนนแบบใหม่ · ข้อความ `god.action.feature:block-inapp-browser` (`nes-line-ios-swipe-dismiss`) |
| 2.19.0 | 0.10.1 | เมนู «กลุ่มสิทธิ์» (`#/groups`, หลัง `feature:groups`) ในกลุ่มผู้เล่น และการ์ด GitHub (หลัง `feature:github-link`) · เส้นทาง `/never/god/github` รับ `?code&state` จาก GitHub แล้วล้างออกจาก URL · `GET /me` ส่ง `groups` `titles` `githubLinked` · เช็กสิทธิ์ GDP ต่อประเภทและต่อแถว (`checkerFor`) · ข้อความ `god.groups.*` `god.gh.*` `god.action.feature:*` `god.action.gdp:edit|status|moderate|secret_read` `god.action.release:run` `god.actionGroup.features` `god.policies.groups` · ชื่อเกมแล็บ «ทางใครทางมัน» (`god.lab.game.color-paths`) · ชื่อเกมแล็บ «กระรอกเก็บลูกไม้» (`god.lab.game.squirrel-go-nuts`) · God › ระบบ เพิ่มหน้า «กติกา» (โมดูล `rules`) และ «ดาว» (โมดูล `star-rules`) เปิดด้วย `feature:rules-admin` แก้ได้ด้วย `rules:configure` / `minigame:configure` มี API `/api/god/rules` และ `/api/god/star-rules` |
| 2.18.0 | 0.10.0 | เพิ่ม `god.float.actMenuBack` (แถวย้อนกลับของเมนูย่อย) · เอาข้อความของปุ่มแล็บที่ไม่ใช้แล้วออก (`god.float.lab` `god.lab.title` `god.lab.note` `god.lab.failed`) และ `god.float.actReturn` (เมนูย่อย «ดูในฐานะบทบาทอื่น» เลือกบทบาทจริงแทน) ชื่อเกมแล็บ `god.lab.game.*` ยังอยู่ · เพิ่มชื่อ action `god.action.lab:view` สำหรับหน้านโยบาย · ข้อความกรอง «ผู้เล่นใหม่ (7 วัน)» และตัวเรียงลำดับในหน้ารายชื่อผู้เล่น (`god.player.filter.new`, `god.player.sort.label` `last_seen` `created` `runs` `best`) · ข้อความ wizard ของหน้า Make a wish (`god.wish.placeholder` «เขียนคำขอของคุณ» แทน «บันทึกสำหรับทั้งภาพ», `god.wish.attach*`, `god.wish.step*`, `god.wish.back` `next`, `god.wish.tag*`, `god.wish.review*`, `god.wish.pinDone` `pinsCount` `removePhoto` `err.photo`) ภาษาไทยและอังกฤษ · หน้าใหม่ «รางวัลและความสำเร็จ» (`#/achievements`, กลุ่มเมนู «รางวัล», ไอคอน ★, อยู่ใน «เพิ่มเติม» บนมือถือ) ของโมดูล `gamification` (`AchievementAdmin`): ตารางขั้นต่อ metric เงื่อนไข รางวัล สวิตช์เปิดใช้ แผ่นแก้ไข และค่า metric รายผู้เล่น · `godApi` mount `/achievements*` · สิทธิ์ใหม่ `achievements:read` `achievements:write` (กลุ่ม `rewards` ในนโยบาย ไม่อยู่ใน seed) · ข้อความ `god.nav.achievements` `god.navGroup.rewards` `god.actionGroup.rewards` `god.action.achievements:*` · ส่งสิทธิ์ `users:merge` ให้ `UserAdminPanel` (`canMerge`) ข้อความ «รวมผู้เล่น» `god.merge.*` และชื่อสิทธิ์ `god.action.users:merge` (ไทย/อังกฤษ) · เมนู «รายชื่อรออนุมัติ» (`#/invites`, กลุ่มผู้เล่น) ใช้แผงจากโมดูล `invite`: กรองสถานะและคนชวน อนุมัติ/ปฏิเสธ รหัสพิเศษ และสวิตช์โหมด Beta/Public · API `/api/god/invites/*` (`invites:read` `invites:moderate` `invites:manage`) · คีย์ `god.nav.invites`, `god.actionGroup.invites`, `god.action.invites:*` · บทบาท `a_god` (env `NES_A_GOD_IDS`, ไม่เก็บใน D1): `principalFromBearer` แปลงรหัสที่อยู่ในรายการเป็น a_god ข้อความ `god.role.a_god` `god.role.aGodNote` `god.role.err.a-god-only` `god.role.err.a-god-locked` และ `god.role.help` อธิบาย A GOD |
| 2.17.0 | 0.9.3 | ข้อความ «ดูในฐานะบทบาทอื่น» ของไอคอนลอย GOD (`god.float.actAs` `god.float.actReturn` `god.float.acting` `god.float.actBack`) ใช้ชื่อบทบาทจาก `god.role.*` · เมนูแล็บมีชื่อเกม «โยงดาว» «เงาโคม» «ข้ามแม่น้ำ» «คลายปมเชือก» (`god.lab.game.connecting-star` `lantern-shadow` `river-crossing` `knot-untangle`) สำหรับโมดูลแล็บ `connecting-star` (GDP-0002) `lantern-shadow` (GDP-0005) `river-crossing` (GDP-0003) `knot-untangle` (GDP-0016) |
| 2.16.3 | 0.9.2 | ชิปที่เลือก (`.chip.on`) ใช้ `--accent-ink` บนพื้น `--cyan` / `--accent` แทน `--text` เพื่อให้อ่านได้ตาม WCAG AA |
| 2.16.2 | 0.9.2 | เมนูแล็บเพิ่มผัด เปียโน พิมพ์ดีด คำคม และปรับข้อความว่าผู้เล่นเห็นการ์ดเมนูเมื่อผ่านครั้งแรกจากโหมดท้าดวลหรืออีเวนต์ |
| 2.16.1 | 0.9.2 | ชื่อเกมแล็บ «ผัดกับย่า» ในเมนูแล็บ (`god.lab.game.stirfry-grandma`) |
| 2.16.0 | 0.9.2 | หน้าโมดูล: การ์ดและหน้าโมดูลแสดงป้าย LAB เมื่อ `module.json` มี `tags.isLab: true` · `modules.json` มีฟิลด์ `tags` ทุกโมดูล (ไม่มีให้เป็น `{}`) · คำในเมนูแล็บของบับเบิล GOD (`god.float.lab`, `god.lab.*`) |
| 2.15.3 | 0.9.1 | ปุ่ม «เข้าด้วยบัญชี» บนหน้าล็อกอินเริ่ม LINE login (ไม่แก้ kido-auth) แล้วกลับมาที่หน้าแอดมิน ถ้าผู้เล่นที่ผูก LINE มีสิทธิ์ `admin:access` จากบทบาทใน D1 จะเข้าสู่หน้าแอดมินพร้อมบทบาทนั้น 401 จาก `GET /me` ยังแสดงหน้าล็อกอินเหมือนเดิม |
| 2.15.2 | 0.9.1 | บัญชีระบบเป็นหลัก RBAC: สิทธิ์มาจากบทบาทและนโยบาย (`can()`) ไม่ใช่ `scopes_json` · บทบาทตั้งต้น `wish_grant` (นโยบาย `pol_seed_wish_grant`: `wishes:read_accepted` + ตั้งสถานะ) และ `never_gdp` (`pol_seed_never_gdp`: `gdp:read` `gdp:comment` `gdp:write`) · บัญชีเดิมที่ role เป็น `system` ถูกย้ายตาม scope ที่เก็บไว้ (migration `018_service_rbac.sql` และ heal ใน Worker) · `GET /me` ของบอตส่ง `role` กับ `actions[]` · เส้นทางอื่นของ God ยังเป็น 403 |
| 2.15.1 | 0.9.1 | บัญชีระบบ (`nessa_…`) ที่ได้รับ `gdp:read` `gdp:comment` `gdp:write` เรียกเส้นทาง `/gdp*` ได้ครบ (สร้าง แก้ เปลี่ยนสถานะ แสดงความเห็น ลบความเห็น) ผู้เขียนในประวัติเป็น `service:<ชื่อบัญชี>` เส้นทางอื่นของ God ยังเป็น 403 · บัญชีที่สร้างโดยไม่ระบุ scope ยังได้แค่ชุดคำขอพรเหมือนเดิม |
| 2.15.0 | 0.9.0 | เมนูกลุ่มใหม่ «ออกแบบเกม» มีหน้า «ข้อเสนอออกแบบ (GDP)» (`#/gdp`, `#/gdp/GDP-0001`) ของโมดูล `gdp` แสดงเมื่อมี `gdp:read` อยู่ในลิ้นชักบนมือถือ ไม่เพิ่มแท็บล่าง (แท็บที่ 5 จะล้นจอ 360px) · `godApi` ส่งเส้นทาง `/gdp*` ให้ `gdpApi` หลังยืนยันตัวตน · ตัวแปลง Markdown ย้ายไป `src/lib/markdown.ts` ให้ GDD และ GDP ใช้ร่วมกัน · ป้ายสิทธิ์ `gdp:read` `gdp:comment` `gdp:write` ในตัวแก้นโยบาย |
| 2.14.2 | 0.8.8 | แก้ GOD Pet โผล่ช้าหลังล็อกอินรหัส god: `POST /login` ตอบ `role`, `via`, `actions` ทั้งหมดมาพร้อมคุกกี้ ไคลเอนต์แสดงปุ่มลอยได้ทันที · `GET /me` ที่มีแค่คุกกี้เซสชันรหัสผ่านตอบโดยไม่แตะ D1 (super god อนุญาตทุกสิทธิ์อยู่แล้ว) · เลิกเก็บ Promise ที่ยังไม่เสร็จไว้ข้ามคำขอ (`tablesReady`, `seedReady`, `ensured` ใน `policyStore`) เก็บแค่ธงหลังทำสำเร็จ เพราะ Workers ห้าม await Promise ที่สร้างจากอีกคำขอ · ตรวจตารางด้วยการอ่านครั้งเดียว (`sqlite_master` และธง seed) แทนสั่ง CREATE ซ้ำทุก isolate ใหม่ ล็อกอินอ่าน seed กับแถวล็อกพร้อมกันและไม่ลบแถวที่ไม่มี · หน้าแอดมินบนมือถือ: เปิด pull-to-refresh ของเบราว์เซอร์ (เลิก `overscroll-behavior-y: none` ที่ `html`/`body`/`#god`) แท็บล่างกะทัดรัดไม่ล้นจอ และท้ายหน้า GDD ไม่ถูกแท็บบัง (`--god-tabs-clear` + `scroll-padding-bottom`) ตารางใน GDD ขึ้นบรรทัดใหม่ได้ · เมนูแอดมินมีลิงก์ «กลับไปเล่นเกม» ไปที่หน้าเกมตาม `APP_BASE` (เช่น `/never/`) ทั้งลิ้นชักมือถือและแถบด้านข้างเดสก์ท็อป ไม่เพิ่มแท็บล่าง |
| 2.14.0 | 0.8.7 | คำขอแนบภาพได้หลายภาพ (สูงสุด 6 ภาพ ภาพละไม่เกิน 400 KB รวมไม่เกิน 1.2 MB ถอดรหัสแล้ว) รับ `screenshots:[dataURL]` ที่ `POST /wishes` และยังรับ `screenshot` เดี่ยวของไคลเอนต์เก่า ภาพที่ 0 เก็บที่ `god_wishes.shot_*` เหมือนเดิม ภาพที่ 1–5 เก็บทีละแถวในตาราง `god_wish_images` ตรวจ magic bytes ทุกภาพ ถ้าบันทึกภาพไม่ครบจะลบคำขอทิ้ง เพิ่ม `GET /wishes/:id/images/:n` ข้อผิดพลาดใหม่ `too-many-images` `images-too-large` (413) `image-store-failed` (500) body สูงสุด 2 MB (เดิม 900 KB) migration `016_wish_images.sql` · ลบรอบเล่นที่เป็นหลักฐาน gamification (วัน streak) จะ "ยกเลิก" (void) แทนการลบจริง: ตั้ง `runs.voided_at` + `voided_audit_id` บันทึก `gam_audit` action `void-run` แล้วกลับรายการรางวัลที่รอบนั้นพิสูจน์ด้วยแถวชดเชย (reversal ของความสำเร็จ, revoke เหรียญตรา, reverse เหรียญไม่ให้ติดลบ) รอบที่ไม่ใช่หลักฐานยังลบจริงเหมือนเดิม กระดานคะแนน God ซ่อนรอบที่ void (ต้องรัน migration 015b ก่อน) |
| 2.13.3 | 0.8.4 | `GET /me` ไม่สร้างหรือ seed ตารางนโยบายใหม่ทุกคำขอ ตรวจโทเคนผู้เล่นก่อนแล้วอ่านจากตารางที่มีอยู่ |
| 2.13.2 | 0.8.4 | ข้อความหน้า Wish Request (ยืนยันหมุด / คอมเมนต์หมุด N) |
| 2.13.1 | 0.8.3 | รวมหน้าโมดูลแบบการ์ด (2.10.0) และข้อความ Make a wish (2.9.1) เข้ากับคอนโซลสิทธิ์ตามนโยบายและ SSO |
| 2.13.0 | 0.8.3 | ตัวตนใช้ Bearer ของผู้เล่นก่อนคุกกี้รหัสผ่าน `GET /me` เปิดให้ผู้ล็อกอินทุกคน เข้าหน้าแอดมินอัตโนมัติเมื่อมี `admin:access` ฟอร์มรหัสผ่านอยู่หลัง disclosure ธง sessionStorage หลังออกจากระบบ |
| 2.12.0 | 0.8.3 | สิทธิ์ฟีเจอร์ใช้ `can(principal, action)` จากนโยบายใน D1 `GET /me` ส่ง `actions[]` นโยบายตั้งต้นรวม GOD Pet ไม่แตะ SSO ของปุ่ม GOD |
| 2.11.0 | 0.8.3 | ย้ายหน้าและ API จัดการผู้ใช้ไปโมดูล `user-admin` 1.0.0 URL เดิมใช้ได้ แก้คำอธิบายสิทธิ์ใน §4 ให้ตรงกับโค้ด (god ใช้แอดมินได้เกือบทั้งหมด ยกเว้นเปลี่ยนบทบาท บัญชีระบบ บันทึกบทบาท และ progress/released ของคำขอ) กันไม่ให้ลด SUPER GOD คนสุดท้าย · เวอร์ชัน 2.10.0 สงวนไว้ให้ story หน้าโมดูล (nes-083-god-modules-ux) |
| 2.10.0 | 0.8.3 | หน้าโมดูลใหม่: การ์ด ค้นหา 5 กลุ่ม ชิปสถานะ รายละเอียดพร้อมประวัติเวอร์ชันและ «ใช้โดย» ยืนยันการลบรอบด้วย sheet สองช่องบนจอกว้าง |
| 2.9.1 | 0.8.3 | ข้อความเมนูและหน้า Make a wish ใน locales (`god.float.wish`, `god.wish.makeAWish` = Make a Wish, กลุ่ม Your Whish / the wish come true!!) |
| 2.9.0 | 0.8.2 | ออกแบบหน้าแอดมินใหม่แบบเน้นมือถือ: แถบบน แท็บล่าง ลิ้นชักเมนูจัดกลุ่ม การ์ดตัวเลขและการ์ดรายการ แถบด้านข้างบนเดสก์ท็อป แก้สีหายตั้งแต่ 0.8.0 (หน้า god ไม่ได้โหลด `themes.css` เมนูจึงโปร่งใสทับเนื้อหา) ตัวเลขคำขอที่ยังไม่อ่าน (`unreadWishes`) เวลาแบบสัมพัทธ์ ตัวกรองผู้เล่น (`filter`) เปลี่ยนบทบาทบนมือถือเฉพาะหน้ารายละเอียด เพิ่มคำแปล `god.device.desktop` ไม่มี migration |
| 2.7.0 | 0.8.1 | สถานะคำขอ ใหม่→รับ/ปฏิเสธ (เปลี่ยนได้จนกว่าจะเริ่มทำ) →กำลังทำ (story) →ปล่อยแล้ว (เวอร์ชัน) ปุ่มรับ/ปฏิเสธในหน้า god บัญชีระบบ (service_accounts) สำหรับบอท โทเคนแฮช SHA-256 แสดงครั้งเดียว ขอบเขตแคบ ไม่แก้ kido-auth |
| 2.6.0 | 0.7.5 | สลับภาษา ไทย / English แยกจากผู้เล่น บันทึกที่ `nesg.god.locale` แปลคำอังกฤษของแอดมินให้เป็นประโยคจริงแทนชื่อคีย์ ย้ายตารางข้อความไปที่ `locales/{th,en}.json` |
| 2.5.1 | 0.7.2 | หน้า Modules (`GET /modules`) อ่าน `modules.json` จาก Workers Static Assets (`<base>/modules.json` ผ่าน binding `ASSETS`) ก่อน ถ้าไม่มีจึงอ่านจาก KV แบบเดิม URL สาธารณะ `/never/modules.json` ยังตอบ 404 เหมือนเดิม หน้าตาและการล็อกอินไม่เปลี่ยน |
| 2.5.0 | 0.7.1 | แท็บสายแชร์ แสดงต้นไม้แนะนำเป็นรายการย่อหน้า ความลึก เข้าชม เล่น ผู้เล่นใหม่ เคารพการซ่อนชื่อ |
| 2.4.0 | 0.7.0 | แท็กคะแนน: `GET /dashboard` เพิ่ม `recentWins` และคอลัมน์แท็กใน `recentRuns` `GET /players/:id` เพิ่ม `wins` และแท็กในแต่ละรอบ (`device_type`, `platform`, `display_mode`, `user_agent`, `autocomplete_used`, `assisted_inputs`) UI แสดงเป็นป้ายเล็ก ชี้ค้างดู User-Agent ฐานข้อมูลก่อน migration 007 ยังเปิดได้ (อ่านโดยไม่มีแท็ก) |
| 2.3.0 | 0.6.48 | แท็บ "บัญชี LINE" (`#/line`, `GET /line`): ตารางการผูกบัญชี (LINE subject แสดงแบบปิดบางส่วน) จำนวนเครื่องเพิ่ม ผู้เล่นที่ถูกรวม (tombstone) และบันทึกการรวม (ชนิด จาก/เข้า สตรีคก่อน/หลัง ของสะสม รหัสสำรอง) หน้าผู้เล่นมีหัวข้อบัญชี LINE: การผูก (subject เต็ม) ผู้เล่นที่รวมเข้ามา และถ้าผู้เล่นนี้ถูกรวมแล้วจะบอกว่าเข้าไปที่ใคร ดูอย่างเดียว ไม่มีปุ่มรวมหรือยกเลิกการผูกจากแอดมินใน v1 ไม่ส่ง token หรือ hash ออกมา ต้องเป็น super god |
| 2.2.0 | 0.6.40 | บทบาทผู้ใช้ player / god / super_god: ป้ายบทบาทและปุ่มเลื่อน/ลดพร้อมกล่องยืนยันในหน้าผู้เล่น `POST /players/:id/role` `GET /me` ตอบบทบาท ผู้เล่นระดับ god เรียก `/me` `/snapshots` `POST /wishes` และอ่านรายการ/รายละเอียด/ภาพคำขอด้วย Bearer ได้ ที่เหลือเป็น super god ผ่าน `requireRole` — รวมกล่องคำขอ (Wish): ตาราง D1 `god_wishes` หน้า `#/wishes` ในแอดมิน และการอ่านในเกม `page`/`pageSize` 20 รายการต่อหน้า จำกัด 10 คำขอต่อ 10 นาที ภาพไม่เกิน 400 KB |
| 2.1.1 | 0.6.38 | ปิด pull-down-to-refresh ของเบราว์เซอร์ใน `/never/god` (`overscroll-behavior-y: none` ที่หน้า, `contain` ที่ตารางและกล่องเลื่อนในหน้า) รายการในหน้ายังเลื่อนได้ตามปกติ รายชื่อผู้เล่นเรียงตามวันที่สมัครล่าสุดก่อน แบ่งหน้าละ 20 คน ใช้คู่กับช่องค้นหาได้ และปุ่มแบ่งหน้ากดง่ายบนมือถือ |
| 2.1.0 | 0.6.23 | ลิงก์แชร์สถานะเกมใน KV มีอายุ 1 ชั่วโมง 24 ชั่วโมง หรือ 7 วัน เปิดด้วยโทเคนที่ลงนามโดยไม่ต้องล็อกอิน หน้าแอดมินยกเลิกได้ |
| 2.0.1 | 0.6.19 | กรวยหลักฐานครบของคดี 1 นับที่ 4 ชิ้น ไม่นับ E05 |
| 2.0.0 | 0.6.18 | เหลือหน้าแอดมินและ API ไอคอนลอยในเกมย้ายไปโมดูล `god-mode` เอา public entry `player.ts` ออก |
| 1.2.0 | 0.6.17 | ปุ่ม GOD ในตั้งค่า ไอคอนลอยแบบสัตว์เลี้ยง AI เมนูไปแอดมิน และตัวตรวจ JSON ของหน้าปัจจุบัน (ซ่อนความลับ) |
| 1.1.0 | 0.6.13 | แท็บคลังของโมดูล character และ cutscene |
| 1.0.0 | 0.6.11 | ย้ายออกจาก core, kind `admin`, แสดงกติกาและจำนวนรอบต่อเวอร์ชัน |

## การแยก deployment space
ใช้ APP_BASE จาก Worker เพื่อแยกข้อมูลในเบราว์เซอร์ของแต่ละ space โดยไม่แก้ข้อมูล production; God ใช้ชื่อและ path ของ cookie แยกตาม base และต้องตั้ง secret แยกกัน
- `2.24.4` (`nes-kido-ui-migration`): Migrate `#/playgrounds` to render from `screens/playgrounds.ui.yaml` + `playgrounds.schema.yaml` via `kido-ui-bridge` behind `feature:kido-ui-screens`, with a live Kido UI YAML / Legacy toggle.

