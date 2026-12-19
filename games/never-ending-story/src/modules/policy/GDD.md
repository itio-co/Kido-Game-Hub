# GDD: นโยบายบทบาท (`policy`)

| ฟิลด์ | ค่า |
|---|---|
| kind | feature |
| เวอร์ชัน | 1.2.0 (มากับเกม 0.11.0) |
| อ้างอิง | `lib/policies.ts` (action และนโยบาย PBAC เดิมของ NES), `lib/roles.ts` (player = beta_player < god < super_god < a_god), `nes-pbac` (ทำใน release ถัดไป) |
| อ้างอิง | `lib/policies.ts` (action และนโยบาย PBAC เดิมของ NES), `lib/roles.ts` (player < god < super_god < a_god), `nes-pbac` (ทำใน release ถัดไป) |

## 1. จุดประสงค์

ไม่สร้างระบบสิทธิ์ใหม่ ใช้ **action ของนโยบายเดิม** (`lib/policies.ts`) เป็นคำศัพท์เดียว (`admin:access`, `inspect:use`, `wishes:create`, `wishes:read`, `lab:view`, `feature:<ชื่อ>`) ฝั่งเซิร์ฟเวอร์ตัดสินจากนโยบายใน D1 แล้วส่งรายการ action ที่ได้ใน `GET /api/god/me` โมดูลนี้มีแค่ `can(role, action, actions?)` ให้ทุกจุดในหน้าจอเช็กทางเดียว ไม่ต้องมีปุ่มหรือเงื่อนไข God กระจายหลายที่ เป็นชั้นแบบง่ายก่อน PBAC เต็มรูปแบบ

## 2. กฎและ invariants

- **ตารางสิทธิ์ในโค้ด** คือ `BUILTIN_ACTIONS` ใน `lib/policies.ts`: `player` = ทุกคนได้ (ตอนนี้ว่าง) `god` = god ได้เพิ่ม (ตอนนี้ `lab:view` กับ feature flag ทุกตัว) เซิร์ฟเวอร์ `evaluate()` นับ built-in เป็น allow โดยปริยาย **ไม่ต้องมี migration หรือแถว seed ใน D1** นโยบาย deny ใน D1 ยังชนะ และหน้าแอดมินนโยบายให้สิทธิ์ action เหล่านี้กับบทบาทอื่นได้ super god ได้ทุกอย่างเหมือนเดิม บัญชีระบบ (service) ไม่ได้ built-in
- `can(role, action, actions)`: ถ้าส่ง `actions` (จาก `effectiveAccess().actions`) คำตอบคือ action นั้นอยู่ในรายการหรือไม่ ดังนั้นนโยบายฝั่งเซิร์ฟเวอร์ลดสิ่งที่เห็นได้ ไม่เคยเพิ่ม ถ้าไม่ส่ง ใช้ค่าปริยายของบทบาท (`defaultActionsFor`: seed + built-in) บทบาทว่าง ไม่รู้จัก หรือกำหนดเอง ถือเป็น `player`
- ส่ง **บทบาทที่หน้ากำลังแสดงอยู่** (acting role) เสมอ ตอน «ดูในฐานะผู้เล่น» `effectiveAccess` ให้ action สาธารณะอย่างเดียว ของที่เป็น God ทั้งหมดจึงหาย ตอนดูในฐานะ god จาก super god ได้เฉพาะ `defaultActionsFor('god')` ที่เซสชันจริงมีด้วย
- ตารางนี้ **ตัดสินแค่สิ่งที่หน้าจอแสดง** เซิร์ฟเวอร์ตรวจสิทธิ์จริงทุกคำขอจากนโยบาย D1 ไม่เชื่อค่าจากไคลเอนต์ ไม่แตะรหัสผ่านหรือการยืนยันตัวตน

## 3. Action ที่ใช้อยู่

| action | god ได้โดย | ใช้ที่ |
|---|---|---|
| `lab:view` (ใหม่) | built-in | เกมแล็บในมุมฝึกเล่น ชิปกรอง «แล็บ» และ deep link `#/play/<lab>` (ไม่มีปุ่มแล็บในเมนู God แล้ว) |
| `admin:access` | seed `pol_seed_god_pet` | เมนู God «แอดมิน» |
| `inspect:use` | seed เดิม | เมนู God «ตรวจข้อมูล» |
| `wishes:create` / `wishes:read` | seed เดิม | ปุ่มเขียนคำขอใหม่ / รายการคำขอ (เมนู «Make a wish» แสดงเมื่อมีอย่างใดอย่างหนึ่ง) |

ไอคอนลอย GOD เองยังแสดงตาม `god_pet:use` เหมือนเดิม ชื่อ action ที่หน้านโยบายอยู่ใน `god.action.*` (เพิ่ม `lab:view`)

## 4. Feature flag แบบ trunk-based

งานที่ยังไม่เสร็จ merge เข้า `main` ได้เลยโดยซ่อนจากผู้เล่น flag คือ action ชื่อ `feature:<ชื่อ>` ในระบบเดียวกัน:

1. เพิ่ม `'feature:wish_wizard'` ใน `FEATURE_ACTIONS` (`lib/policies.ts`) ได้ผลทั้ง: ขึ้นทะเบียนเป็น action, God ได้โดยปริยาย (อยู่ใน `BUILTIN_ACTIONS.god`), ผู้เล่นไม่ได้ แล้วเพิ่มข้อความ `god.action.feature:wish_wizard` และ `god.actionGroup.features` ใน locales ของ `god`
2. หน้าจอครอบส่วนใหม่ด้วย `can(actingRole, 'feature:wish_wizard', actions)` และคงทางเดิมไว้เมื่อ flag ปิด
3. วันเปิดให้ทุกคน ย้ายชื่อจาก `BUILTIN_ACTIONS.god` ไป `BUILTIN_ACTIONS.player` (หรือให้สิทธิ์กับบทบาท player ผ่านหน้านโยบาย ไม่ต้อง deploy) หน้าจอไม่ต้องแก้
4. เมื่อเปิดถาวรแล้ว ลบ flag และเงื่อนไขทิ้ง
5. ถ้า flag ต้องกัน API ด้วย ให้เช็กที่ Worker ผ่าน `canFor(...)` ด้วย ห้ามเชื่อแค่ `can()` ฝั่งหน้าจอ

ตอนนี้มี flag 5 ตัว God ได้โดยปริยาย ผู้เล่นไม่ได้: `feature:groups` (`nes-pbac`, เมนู «กลุ่มสิทธิ์» ใน God และ API `/groups*`), `feature:github-link` (`nes-pbac`, การ์ดเชื่อมบัญชี GitHub และ API `/github/me|start|link|unlink`) และ `feature:rules-admin` (`nes-star-rules-admin`, หน้า «กติกา» และ «ดาว» ใน God และ API ของโมดูล `rules` / `star-rules`) และ `feature:settings-menu` (`nes-settings-menu-control`, ตั้งค่าผู้เล่นแบบหมวด/master-detail ของโมดูล `ui-controls` ฝั่งไคลเอนต์ล้วน ไม่มี API) และ `feature:first-run-login` (`nes-settings-menu-control`, หน้าเข้าสู่ระบบตอนเริ่มเล่นหรือหลัง logout: เข้าด้วย LINE หรือเริ่มใหม่ แล้วเข้าห้องตัวเอง)
ตอนนี้มี flag 4 ตัว God ได้โดยปริยาย ผู้เล่นไม่ได้: `feature:block-inapp-browser` (`nes-line-ios-swipe-dismiss`, ดู `docs/gdd/core.md` §9.8: ไม่ให้เล่นในเบราว์เซอร์ในแอป), `feature:groups` (`nes-pbac`, เมนู «กลุ่มสิทธิ์» ใน God และ API `/groups*`), `feature:github-link` (`nes-pbac`, การ์ดเชื่อมบัญชี GitHub และ API `/github/me|start|link|unlink`) และ `feature:rules-admin` (`nes-star-rules-admin`, หน้า «กติกา» และ «ดาว» ใน God และ API ของโมดูล `rules` / `star-rules`)

นอกจากนั้นมี **flag แบบทั้งระบบ** ใน `GLOBAL_FEATURE_FLAGS` (`lib/policies.ts`) เก็บใน `god_meta` ที่คีย์ชื่อ flag ค่าเริ่มต้นเปิด (ไม่ผ่อนเกตตอน deploy) super_god / a_god เป็นคนสลับ รายการแรกคือ `feature:referral-waiting-list` (โมดูล `invite` 1.0.1): เปิด = ผู้เล่นใหม่ต้องมีรหัสและรออนุมัติ ปิด = เข้าเล่นได้ทันทีแต่ยังจดคนชวน ค่าเดิม `god_meta.invite_mode` และ Worker var `INVITE_MODE` ยังถูกอ่านถ้ายังไม่มีแถวใหม่

## 4.1 PBAC แบบกลุ่ม (nes-pbac)

- subject ชนิดใหม่ `group` (รหัสกลุ่ม `<โดเมน>:<ระดับ>` เช่น `event:read`) ตัวแก้นโยบายรับช่อง «กลุ่มสิทธิ์» และเงื่อนไข `resource.kind` `resource.id` `resource.tag` resource ของ GDP คือ `{kind, id, tags}`
- action ใหม่: `gdp:edit` `gdp:status` `gdp:moderate` `gdp:secret_read` `release:run` (`gdp:write` ยังเป็นนามแฝงของ edit+status+moderate เพื่อบัญชีระบบ `never_gdp`) ไม่ให้ `release:run` กับ God โดยปริยาย
- 4 โดเมน × 3 ระดับ: game/event/feature/infra × read/write/admin X GOD = `<โดเมน>:admin` แบบไม่จำกัด GOD of X = `<โดเมน>:write` ที่จำกัดด้วยแท็ก (`tag:<x>`) หรือ GDP เดียว (`gdp:<รหัส>`) ระดับเขียน/แอดมินต้องเชื่อมบัญชี GitHub ถ้ายังไม่เชื่อมจะลดเป็นสิทธิ์อ่านของโดเมนและขอบเขตเดิม และสถานะ `pending-link`
- **infra ไม่ใช่ GDP**: `itio-co/nes-infra` เป็น repo infra ส่วนตัว ไม่มี GDP ประเภท infra และไม่มีกฎ infra ใน `evaluate()` กลุ่ม `infra:*` มีไว้ให้สิทธิ์ทีม GitHub ของ nes-infra ผ่าน team sync เท่านั้น ถือและให้ได้เฉพาะ a_god ไม่มี seed ของ infra
- นโยบาย seed `pol_seed_god_gdp` จำกัดที่ประเภท game และ feature (ไม่รวม event) และ `pol_seed_group_<โดเมน>_<ระดับ>` อีก 9 ตัว (Worker เพิ่มให้ตอนคำขอแรก)

## 5. ขอบเขตที่ไม่ทำ

ไม่มีเงื่อนไขตามเวลา เจ้าของทรัพยากร หรือผู้ใช้รายคนเพิ่มเอง (ใช้ของ PBAC เดิม) ตาราง D1 ของกลุ่มอยู่ใน migration `024_pbac.sql` (โมดูล policy เองไม่มีตาราง)

## 6. เวอร์ชัน

| โมดูล | เกม | หมายเหตุ |
|---|---|---|
| 1.3.3 | Add `feature:kido-ui-screens` feature flag (God only by default) for real NES screens migrated to Kido UI YAML. |
| 1.3.2 | 0.12.3 | flag `feature:wish-accepted-actions` ใน `FEATURE_ACTIONS` (God ได้โดยปริยาย ผู้เล่นไม่ได้): พฤติกรรมใหม่ของหน้าคำขอ God (`nes-wish-accepted-actions`) · nes-profile-settings: action `profile:configure` (กลุ่ม config ไม่อยู่ใน god seed เหมือน `settings:configure`) และ flag `feature:profile-admin` (God ได้โดยปริยาย ผู้เล่นไม่ได้) สำหรับโมดูล `profile` 0.1.0 |
| 1.3.1 | 0.12.2 | flag `feature:flow-editor` ใน `FEATURE_ACTIONS` (God ได้โดยปริยาย ผู้เล่นไม่ได้): เปิด Flow Editor อ่านอย่างเดียวที่ `/never/editor` (โมดูล flow-editor 0.1.0) |
| 1.2.1 | 0.11.2 | flag `feature:sticker-album` ใน `FEATURE_ACTIONS` (God ได้โดยปริยาย ผู้เล่นไม่ได้): สติกเกอร์ในกล่องเก็บของ/กระเป๋ารวมเป็นสมุดสะสมจัดกลุ่มตามชุด (`item-box` 1.3.0, `list-view` 0.1.0) ปิด flag = ตารางเดิม · flag `feature:back-stack` (`nes-back-navigation-stack`): ปุ่ม Back และปุ่มย้อนกลับของเครื่องย้อนทีละหน้าตามหน้าต่างที่เปิดไว้ (God ได้โดยปริยาย ผู้เล่นยังไม่ได้) ดู `docs/gdd/core.md` §9.9 |
| 1.2.0 | 0.11.0 | นโยบายที่กำหนด subject เป็น role `player` ครอบคลุม `beta_player` ด้วย (สิทธิ์เดียวกัน) · flag `feature:achievements-page` ใน `FEATURE_ACTIONS` (God ได้โดยปริยาย ผู้เล่นไม่ได้) เปิดหน้า Achievement และปุ่มในห้อง (`gamification` 1.3.0) · flag `feature:first-run-login` (หน้าเข้าสู่ระบบตอนเริ่มเล่น/หลัง logout: เข้าด้วย LINE หรือเริ่มใหม่ แล้วเข้าห้องตัวเอง; God ได้โดยปริยาย ผู้เล่นไม่ได้) · flag `feature:settings-menu` (ตั้งค่าผู้เล่นแบบหมวด โมดูล `ui-controls` 0.1.0; God ได้โดยปริยาย ผู้เล่นไม่ได้) · flag `feature:share-every-game` (เปิดให้ God ปิดให้ผู้เล่น) สำหรับปุ่มแชร์มาตรฐานบนหน้าผลที่ยังไม่มีปุ่มแชร์ · flag `feature:leaderboard-v2` (God เห็น ผู้เล่นไม่เห็น) เปิดกระดานคะแนนแบบใหม่ของ challenge 1.3.7 · flag `feature:block-inapp-browser` (`nes-line-ios-swipe-dismiss`): เกมไม่เริ่มในเบราว์เซอร์ในแอป LINE/Facebook ฯลฯ God ได้โดยปริยาย ผู้เล่นยังไม่ได้ (ย้ายไป `BUILTIN_ACTIONS.player` เมื่อพร้อมเปิดให้ทุกคน) ดู `docs/gdd/core.md` §9.8 · action `settings:configure` (super_god ขึ้นไป ไม่อยู่ใน god seed) flag `feature:settings-admin` (God มีโดยค่าตั้งต้น ผู้เล่นไม่มี) |
| 1.1.0 | 0.10.1 | subject `group` เงื่อนไข `resource.kind|id|tag` action `gdp:edit|status|moderate|secret_read` `release:run` flag `feature:groups` `feature:github-link` นโยบาย seed กลุ่ม 9 ตัว กลุ่ม infra เฉพาะ a_god (สิทธิ์ทีม GitHub ของ nes-infra ไม่ใช่ GDP) (`nes-pbac`) · `GLOBAL_FEATURE_FLAGS`: flag ทั้งระบบใน `god_meta` รายการแรก `feature:referral-waiting-list` (invite 1.0.1) ค่าเริ่มต้นเปิด · action `rules:configure` และ `minigame:configure` (super_god ขึ้นไป) flag `feature:rules-admin` |
| 1.0.0 | 0.10.0 | `can()` บน action ของนโยบายเดิม · action `lab:view` · `BUILTIN_ACTIONS` และ `FEATURE_ACTIONS` ใน `lib/policies.ts` · `defaultActionsFor('a_god')` และแถว `a_god` ในตารางนโยบายได้ทุก action เหมือน super_god (a_god มาจาก env `NES_A_GOD_IDS` ไม่ใช่ D1) |
| 1.3.4 | 2026-12-19 | FEATURE-0005 Corporate Connect: add `feature:corporate-connect` flag and `tenant:manage` / `tenant:audit` actions. |
