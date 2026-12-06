# GDD: นโยบายบทบาท (`policy`)

| ฟิลด์ | ค่า |
|---|---|
| kind | feature |
| เวอร์ชัน | 1.0.1 (มากับเกม 0.10.1) |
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

ตอนนี้ **ยังไม่มี flag แบบต่อบทบาท** (`FEATURE_ACTIONS` ว่าง)

นอกจากนั้นมี **flag แบบทั้งระบบ** ใน `GLOBAL_FEATURE_FLAGS` (`lib/policies.ts`) เก็บใน `god_meta` ที่คีย์ชื่อ flag ค่าเริ่มต้นเปิด (ไม่ผ่อนเกตตอน deploy) super_god / a_god เป็นคนสลับ รายการแรกคือ `feature:referral-waiting-list` (โมดูล `invite` 1.0.1): เปิด = ผู้เล่นใหม่ต้องมีรหัสและรออนุมัติ ปิด = เข้าเล่นได้ทันทีแต่ยังจดคนชวน ค่าเดิม `god_meta.invite_mode` และ Worker var `INVITE_MODE` ยังถูกอ่านถ้ายังไม่มีแถวใหม่

## 5. ขอบเขตที่ไม่ทำ

ไม่มีเงื่อนไขตามเวลา เจ้าของทรัพยากร หรือผู้ใช้รายคนเพิ่มเอง (ใช้ของ PBAC เดิม และงานต่อใน `nes-pbac`) ไม่เปลี่ยนตาราง D1 ไม่มี migration

## 6. เวอร์ชัน

| โมดูล | เกม | หมายเหตุ |
|---|---|---|
| 1.0.1 | 0.10.1 | `GLOBAL_FEATURE_FLAGS`: flag ทั้งระบบใน `god_meta` รายการแรก `feature:referral-waiting-list` (invite 1.0.1) ค่าเริ่มต้นเปิด |
| 1.0.0 | 0.10.0 | `can()` บน action ของนโยบายเดิม · action `lab:view` · `BUILTIN_ACTIONS` และ `FEATURE_ACTIONS` ใน `lib/policies.ts` · `defaultActionsFor('a_god')` และแถว `a_god` ในตารางนโยบายได้ทุก action เหมือน super_god (a_god มาจาก env `NES_A_GOD_IDS` ไม่ใช่ D1) |
