# สตอรี่บอร์ดคดี 02 — ห้องสมุดวันวาน ลิ้นชักหมายเลข 7

เอกสารนี้เตรียมไว้สำหรับสร้างภาพ ตาม GDP-0010 seed_rev 28 (The Seventh Drawer) ภาพความทรงจำตาม GDP-0013 / GDP-0014 ยังไม่สร้างภาพในรอบนี้ เลขช็อต S01–S47 คงไว้ มี S21a S21b เพิ่มหลังขั้น 6, S18 ตัดแล้ว ช็อตที่มีผล 48 ภาพใหม่ที่ต้องสร้าง 44 รวมแผ่นหมุนสองด้าน ในอีเวนต์เป็นมุมมองบุคคลที่ 1 ของน้องหนู เห็นตัวน้องหนูเฉพาะฉากคัตซีน (t141u)

| ฟิลด์ | ค่า |
|---|---|
| คดี | คดี 02 (`case-02`) «ห้องสมุดวันวาน — ลิ้นชักหมายเลข 7» |
| ที่มา | GDP-0010, GDP-0013 Echo Sense, GDP-0014 Timeline Bar |
| สตอรี่ | kido `nes-090-gdp-catalog` |
| วันที่ | 5 ธันวาคม 2026 (Asia/Bangkok) |
| ขนาดภาพมาตรฐาน | แนวตั้ง 9:16 ที่ **720×1280** เท่าภาพการ์ตูนและพื้นหลังห้องที่มีในเกม (`cutscene-01-p*.jpg`, `kitchen-wide.jpg`, `ComicPanel.svelte` ใช้ `aspect-ratio: 720 / 1280`) |
| สถานะ | ร่างสำหรับเจนภาพ ยังไม่ลงสินทรัพย์ในเกม |

เครื่องหมาย **«เสนอ»** ใช้กับหน้าตาหรือฉากที่ยังไม่มีในคลังเกมหรือยังเป็นข้อเสนอใน GDP

พรอมต์ภาษาอังกฤษท้ายแต่ละช็อตใช้ได้เดี่ยว ๆ ซ้ำสไตล์และหน้าตาตัวละครทุกครั้ง

---

## 1. คู่มือสไตล์

### 1.1 ลายเส้น

ใช้ลายเดียวกับภาพที่มีในเกมแล้ว (โมดูล `cutscene` และ `character` ที่ `src/modules/cutscene/` และ `src/modules/character/`): **ภาพประกอบ 3D โลว์โพลีแนวสตอรี่บุ๊ก** พื้นผิวเหลี่ยมคล้ายดินปั้น ตาโตมีประกาย เส้นคมไม่ใช่ภาพถ่าย ไม่ใช่เส้นหมึก 2D

สไตล์นี้ตรงกับที่เจ้าของเรียก **A «ลายเส้นบ้านย่า»** สำหรับพื้นหลังครัวผัด (ตัวเลือก A ของงานพื้นหลังผัด เป็นลายบ้านย่าโลว์โพลี ไม่ใช่ตัวเลือกภาพถ่ายจริง B/C) และตรงกับ `kitchen-wide.jpg`, `living-grandma.jpg`, `cutscene-01-p1.jpg` ถึง `p3.jpg`

ประโยคสไตล์มาตรฐานสำหรับพรอมต์:

> Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, warm cozy lighting, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 composition at 720×1280.

เนกาทีฟมาตรฐาน: photorealistic pores, extra fingers, deformed hands, text, watermark, logo, blurry, horror, anime lineart, grandma hair bun, grandma topknot, Scrabble logo or official Scrabble board.

บ้านภายนอกอ้าง `cutscene-01-p2.jpg`: บ้านสองชั้นครีม หลังคากระเบื้องน้ำตาล ระเบียงชั้น 2 มีราวโลหะ ประตูไม้ ต้นมะม่วง กระถางต้นไม้ รถแฮทช์แบ็กสีเงินในภาพอ้างอิง (การ์ตูนเปิดคดีนี้เป็นตอนเย็น จะเปลี่ยนแสง แต่ทรงบ้านต้องเหมือน)

ครัวอ้าง `kitchen-wide.jpg`: เคาน์เตอร์รูปตัว L มุมจากประตู หน้าต่างและซิงก์ซ้าย เตาขวา ตู้เขียวมิ้นต์สลับชมพูพีช ผ้าม่านครีม ผ้าเช็ดมือลายหยดน้ำ แจกันดอกไม้ พรมสามเหลี่ยมพาสเทล พื้นไม้

### 1.2 โทนสีและแสงตามเวลา

| เวลา | แสงและสี |
|---|---|
| เย็น (ขั้น 1–6) | แสงทองปลายวัน ท้องฟ้าส้มอมชมพูนอกหน้าต่าง เงายาวอุ่น โคมไฟตั้งโต๊ะเริ่มติด |
| ค่ำ/กลางคืน (ขั้น 7–11) | ท้องฟ้าน้ำเงินเข้ม มีดาว แสงอุ่นจากโคมไม้และไฟในบ้าน สะท้อนบนเสาไม้และผนัง |
| ภาพความทรงจำ (Echo Sense) | **«เสนอ»** แสงอำพันอุ่นกว่าปัจจุบันเล็กน้อย คอนทราสต์นุ่มกว่า ไม่ซีเปียเต็มใบ (GDP-0013 ยังไม่ล็อกโทนภาพ) ขอบภาพนุ่ม เหมือนดูอดีตได้แต่เปลี่ยนอะไรไม่ได้ |

ห้ามใส่ตัวหนังสือในภาพ (ข้อความบนแผ่นหมุนดาวหรือรหัสให้เป็นพื้นผิวเลือน หรือติดทีหลังในเกม)

### 1.3 สัดส่วน

ทุกช็อตในเอกสารนี้เตรียมที่ **720×1280 (9:16)** เท่าการ์ตูน `ComicPanel` และพื้นหลังห้องที่มีอยู่ การ์ตูนเปิดใช้แบบหน้าการ์ตูน 3 แถบในเฟรม 9:16 เดียว เหมือน `cutscene-01-p1.jpg` ถึง `p3.jpg` ภาพความทรงจำแต่ละจุดบนแถบไทม์ไลน์เป็น**เฟรมเต็ม 9:16 หนึ่งจังหวะ** ไม่ยัดหลายแถบในภาพเดียว เพื่อให้แตะจุดบน GDP-0014 แล้วย้อนดูได้ทีละช่วง

---

## 2. ชีทตัวละคร

หน้าตาที่ล็อกแล้วมาจาก `src/modules/character/registry.ts` และภาพอ้างอิงใน `public/img/` ในเกมตัวเอกชื่อ «หนู» ในเอกสาร GDP เรียก **น้องหนู**

### น้องหนู (`player`) — มีในเกม

เด็กไทยอายุราวแปดขวบ ผมดำทรงบอบตัดหน้าม้าตรง เสื้อยืดเหลืองสด กางเกงขาสั้นน้ำเงิน หน้ากลมยิ้มง่าย ตาโตมีประกาย อ้าง `cutscene-01-p1.jpg`, `cutscene-01-p3.jpg`

> A Thai child about eight years old, short black bowl-cut hair with straight bangs, bright yellow t-shirt, blue shorts, round cheerful face, large glossy eyes.

### ย่ามะลิ (`grandma`) — มีในเกม

ย่าไทยใจดี ผมสั้นสีเงินปล่อยหลวมระดับหู **ห้ามมวย ห้ามจุก** ตาสีน้ำตาลอุ่น เสื้อคลุมกระดุมสีลาเวนเดอร์ ผ้าซิ่นม่วงลายเรขาคณิต อ้าง `living-grandma.jpg`, `cutscene-01-p2.jpg`

> Grandma Mali, a kind Thai grandmother, short loose silver hair in a soft bob that sits around the ears, never a bun and never a topknot, warm brown eyes, lavender button cardigan, long purple geometric pha sin skirt.

### แม่ (`mom`) — มีในเกม

ผู้หญิงไทยวัยสามสิบ ผมดำมวยเรียบ เสื้อแขนยาวครีมกระดุมหน้า กระโปรงลายม่วง ยิ้มอุ่น อ้าง `cutscene-01-p1.jpg` (การ์ตูนเปิดคดีนี้แม่ปรากฏตอนลงรถ ไม่บังคับให้อยู่ในฉากครัว)

> Mom, a Thai woman in her thirties, black hair in a neat bun, cream long-sleeve blouse, purple patterned skirt, warm smile.

### ลุงเมฆ (`uncle-mek`) — มีในเกม

ผู้ชายไทยวัยสี่สิบ ผมสั้นดำ แว่นเหลี่ยม เสื้อโปโลฟ้าอ่อน กางเกงเบจ รองเท้าน้ำตาล อ้าง `uncle-mek.jpg` (ในคดี 01 ลุงนั่งเก้าอี้เขียวถือปริศนาอักษรไขว้ ในคดี 02 ลุงเล่น River Crossing และเล่าเรื่องบนชาน ไม่ต้องถือปริศนาในช็อตคดีนี้ เว้นแต่ระบุ)

> Uncle Mek, a friendly Thai man in his forties, short black hair, rectangular glasses, light blue polo shirt, beige trousers, brown shoes.

### ปู่ตอนหนุ่ม (`grandpa-young`) — มีแค่รูปสติกเกอร์ ตัวเต็ม «เสนอ»

ในเกมมีแต่สติกเกอร์วงกลม `egg-young-grandpa.webp`: ชายไทยวัยยี่สิบ ผมสั้นตั้งเล็กน้อย คิ้วหนา เสื้อเชิ้ตสีส้มสนิมทับเสื้อยืดขาว ยิ้มกว้าง เป็นแค่หัวและไหล่ **ยังไม่มีตัวเดินในห้อง** ช็อตความทรงจำต้องใช้ตัวเต็ม «เสนอ»: ร่างกายสมส่วน ใส่ชุดเดียวกับสติกเกอร์ (เสื้อเชิ้ตส้มสนิมทับเสื้อขาว กางเกงน้ำตาลอ่อน «เสนอ») ใบหน้าต้องจำจากสติกเกอร์ได้

> Young Grandpa as a living person (proposed full body, based on the existing sticker portrait): Thai man in his twenties, short slightly spiky black hair, thick eyebrows, rust-orange collared shirt over a white tee, light brown trousers (proposed), wide friendly smile, same face as the circular sticker, not elderly, no grey hair, no glasses.

### ย่ามะลิตอนสาว — ไม่มีในคลัง «เสนอ»

ยังไม่มีภาพย่าตอนสาว ให้จำได้ว่าย่ามะลิคนเดียวกัน: ผมสั้นปล่อยหลวม **ห้ามมวย** แต่สีน้ำตาลเข้มเกือบดำ ใบหน้ารุ่นกว่า เสื้อสีลาเวนเดอร์อ่อนหรือชมพูและผ้าซิ่นลายเรียบกว่า «เสนอ»

> Young Grandma Mali (proposed): Thai woman in her twenties, short loose dark-brown almost-black bob around the ears, never a bun, recognizable as a younger Grandma Mali, light lavender or soft pink blouse, a simpler purple pha sin, warm brown eyes, gentle smile.

### ของประกอบหลักที่ยังไม่มีภาพ «เสนอ»

- **ตู้เอกสารไม้สูง 12 ชั้น** ลิ้นชักซ้อนแถวเดียว ติดเลข 1–12 จากบนลงล่าง ลิ้นชัก 7 อยู่กลางค่อนล่าง มีแป้นรหัส 3 หลักและเบ้ารูปดาว
- **แผ่นหมุนดาวของปู่** พลาสติกทึบ 3 ชั้น หมุนได้ มีหมุดยึดตรงกลาง ขอบทองหุ้มทั้ง 3 แผ่น มีรอยฉลุแปลกตาที่แสงส่องผ่านได้ ขอบมีชื่อเดือน (ข้อเสนอ: เลือนอ่านไม่ออก) ด้านหลังมีข้อความปริศนา (ในภาพให้เป็นรอยเลือน ไม่ใส่ตัวอักษรอ่านได้) ไม่ใช่จานไม้
- **โคมไม้ของปู่** โคมแขวนฉลุลาย หน้าโคมมีช่องเสียบแผ่นหมุนดาว แขวนที่เสาชาน
- **เก้าอี้ผืนผ้า/ไม้บนชาน** สำหรับโยงดาว
- **ดาวสะสม Z08** ชิ้นเล็กเรืองแสง มีรูปราศีสิงห์อยู่ข้างใน «เสนอ» รูปแบบของเราเอง ไม่ลอกรางวัลเกมอื่น
- **สมุดสูตร (E30)** และ **สมุดคืนเงาของปู่ (E25)** หนังสือปกผ้าหรือปกหนังน้ำตาลอุ่น
- **ชานบ้านชั้นล่าง** ยังไม่มีในคลัง (บ้าน v2 มีระเบียงชั้น 2 ด้านหน้า) «เสนอ» ให้เป็นชานไม้พื้นล่างฝั่งสวน เสาไม้ ผนังปูนครีมสำหรับฉายเงา กระถางต้นไม้ เห็นสวนและฟ้า

---


**มุมมอง (มติ t141u):** ในอีเวนต์เป็นมุมมองบุคคลที่ 1 ของน้องหนู เห็นตัวน้องหนู (ใบหน้าหรือทั้งตัว) เฉพาะฉากคัตซีน เช่น การ์ตูนเปิด ความทรงจำบน `ComicPanel` และคัตซีนกินข้าว ฉากในเกม (สำรวจ ดูไอเท็ม มินิเกม บทสนทนา) ใช้ระดับสายตาของน้องหนู คนอื่นหันมาทางกล้องเมื่อพูดกับหนู ไม่เห็นตัวน้องหนู คำถามเปิด: มือของน้องหนูโผล่ในเฟรมบุคคลที่ 1 หรือไม่ — ช็อตที่เคยเขียนมือหรือนิ้วไว้แล้วยังเป็นทางเลือกตามเดิม ไม่เพิ่มมือใหม่ในช็อตที่ยังไม่มี

## 3. ช็อตทีละขั้น

### ขั้น 1 — ทางเข้าและการ์ตูนเปิด

ครอบครัวขับรถมาค้างบ้านย่าตอนเย็น ลงรถแล้วน้องหนูบอกว่าหิวแล้ว อยากกินของโปรด แม่บอกว่างั้นก็ต้องไปช่วยย่าทำ แล้วตัดเข้าเกมผัดกับย่า (GDP-0006) ของโปรดยังไม่ตั้งชื่อในเอกสารนี้

### S01 — ห้องของฉัน ประตูไปหน้าอีเวนต์

- **ชนิด:** พื้นหลังห้อง (room background)
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ห้องของฉัน (ฮับ)
- **กล้อง:** มุมกว้างจากด้านในห้อง มองไปประตู เหมือน `player-room-wide.jpg`
- **ตัวละคร:** ไม่มีในภาพพื้นหลังเปล่า
- **ของประกอบ:** เตียง ตู้ข้างเตียง ปฏิทิน ชั้นของที่ระลึก ประตู
- **แสงและอารมณ์:** แสงบ่ายอุ่นตามภาพเดิม (ฮับไม่ต้องเป็นตอนเย็น)
- **บทพูด / คำบรรยาย:** ไม่มี (UI เลือกอีเวนต์ทับภาพ)
- **ผูกกับ:** ทางเข้าอีเวนต์ หลังจบคดี 01
- **ใช้ซ้ำ:** ใช้ภาพที่มีแล้ว `public/img/player-room-wide.jpg` ไม่ต้องวาดใหม่
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Wide view of a child's bedroom game hub: bed, nightstand, calendar, souvenir shelf, wooden door, warm afternoon light, empty of people. Match existing player-room-wide.jpg.

### S02 — การ์ดอีเวนต์ «ห้องสมุดวันวาน — ลิ้นชักหมายเลข 7»

- **ชนิด:** ภาพประกอบการ์ด / close-up ของ
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** หน้าเลือกอีเวนต์ (ศิลป์การ์ด)
- **กล้อง:** ใกล้ ๆ เห็นการ์ดแนวตั้งในมือหรือบนหน้าจอ มีภาพตู้เอกสาร 12 ชั้นเบลอเป็นพื้น ไม่มีตัวอักษรในภาพ (ชื่อการ์ดติดใน UI)
- **ตัวละคร:** ไม่มี
- **ของประกอบ:** ตู้เอกสารไม้สูงเบลอ แสงโทนห้องสมุดเย็น
- **แสงและอารมณ์:** แสงอุ่นเข้ม ชวนสงสัย
- **บทพูด / คำบรรยาย:** ชื่อการ์ดเป็น UI ไม่เบิร์นในภาพ
- **ผูกกับ:** ทางเข้าคดี 02
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Illustration for an event-select card: a tall wooden 12-drawer filing cabinet in a cozy home library, drawer 7 mid-lower with a faint 3-digit dial and star-shaped keyhole, warm lamp light, no readable text, no people, mysterious inviting mood.

### S03 — การ์ตูนเปิดหน้า 1 — รถครอบครัวตอนเย็น

- **ชนิด:** หน้าการ์ตูน 3 แถบ (cutscene panel) แบบ `cutscene-01-p1.jpg`
- **มุมมอง:** คัตซีน
- **สถานที่:** ในรถ และถนนชานเมืองตอนเย็น
- **กล้อง:** สามแถบแนวนอนในเฟรม 9:16: บน = นอกหน้ารถวิ่งบนถนนมีท้องฟ้าสีส้ม; กลาง = ในรถแม่ถือพวงมาลัย น้องหนูมองนอกหน้าต่าง; ล่าง = น้องหนูยิ้มกอดกระเป๋าเดินทางเล็ก
- **ตัวละคร:** แม่ (Thai woman in her thirties) น้องหนู
- **ของประกอบ:** รถครอบครัว (แฮทช์แบ็กหรือรถเก๋งสีเงินโทนเดียวกับรถใน `cutscene-01-p2.jpg`) กระเป๋าเดินทาง ตะกร้าผลไม้ได้
- **แสงและอารมณ์:** แสงทองเย็นผ่านกระจกรถ อารมณ์เดินทางมาค้าง
- **บทพูด / คำบรรยาย:** แถบกลางหรือล่าง (UI บทพูด): แม่บอกว่าใกล้ถึงบ้านย่าแล้ว
- **ผูกกับ:** การ์ตูนเปิดขั้น 1
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. A 9:16 comic page with three equal horizontal panels like a children's storybook page. Top: a silver hatchback on a suburban Thai road at golden evening, orange-pink sky, mango and palm trees. Middle: inside the car, Thai woman in her thirties, black hair in a neat bun, cream long-sleeve blouse, purple patterned skirt, smiling, driving; beside her Thai child about eight, short black bowl-cut with straight bangs, bright yellow t-shirt, blue shorts, round cheerful face looking out the window excitedly. Bottom: the same child hugging a small grey travel bag, fruit basket nearby. Warm evening light, no text in the art.

### S04 — การ์ตูนเปิดหน้า 2 — ถึงบ้านย่าตอนเย็น

- **ชนิด:** หน้าการ์ตูน 3 แถบ (cutscene panel)
- **มุมมอง:** คัตซีน
- **สถานที่:** หน้าบ้านย่า (ทรงเดียวกับ `cutscene-01-p2.jpg`) ตอนเย็น
- **กล้อง:** สามแถบ: บน = มุมกว้างบ้านสองชั้นครีม หลังคาน้ำตาล รถจอด ฟ้าส้ม; กลาง = ย่ามะลิเปิดประตูโบกมือ แสงในบ้านลอดออกมา; ล่าง = แม่และน้องหนูลงจากรถ มีกระเป๋า
- **ตัวละคร:** ย่ามะลิ แม่ น้องหนู
- **ของประกอบ:** บ้านสองชั้นครีม ระเบียงชั้น 2 ราวโลหะ ประตูไม้ ต้นมะม่วง กระถางต้นไม้ รถสีเงิน กระเป๋าเดินทาง
- **แสงและอารมณ์:** แสงทองเย็น หน้าต่างบ้านเริ่มมีไฟอุ่น อารมณ์ถึงบ้านอบอุ่น
- **บทพูด / คำบรรยาย:** ย่า: คำทักทายอุ่น ๆ
- **ผูกกับ:** การ์ตูนเปิดขั้น 1
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. A 9:16 comic page with three horizontal panels. Top: wide evening view of the same modern Thai two-storey cream house as the existing cutscene (brown tiled roof, wooden front door, second-floor balcony with metal railing, mango tree, potted plants), a silver hatchback parked, orange evening sky. Middle: Grandma Mali, short loose silver bob around the ears (never a bun), lavender button cardigan, long purple geometric pha sin standing in the open wooden front door with arms open, warm interior light behind her. Bottom: Thai woman in her thirties, black hair in a neat bun, cream long-sleeve blouse, purple patterned skirt and Thai child about eight, short black bowl-cut with straight bangs, bright yellow t-shirt, blue shorts, round cheerful face stepping out of the car with a small travel bag. Golden hour, no text in the art. Do not change the house architecture.

### S05 — การ์ตูนเปิดหน้า 3 — หิว อยากกินของโปรด เลยไปช่วยย่าทำ

- **ชนิด:** หน้าการ์ตูน 3 แถบ (cutscene panel)
- **มุมมอง:** คัตซีน
- **สถานที่:** บันไดหน้าบ้าน / ธรณีประตูตอนเย็น
- **กล้อง:** สามแถบ: บน = น้องหนูกอดย่าที่ประตู (โทนเดียวกับแถบล่างของ `cutscene-01-p2.jpg` แต่แสงเย็น) น้องหนูพูดว่าหิว; กลาง = แม่ก้มพูดกับน้องหนู ชี้เข้าบ้านทางครัว; ล่าง = น้องหนูเดินเข้าบ้าน มองไปทางครัว ตัดเข้าเกมผัดกับย่า
- **ตัวละคร:** น้องหนู ย่ามะลิ แม่
- **ของประกอบ:** ประตูไม้ กระถางต้นไม้ บันไดหน้าบ้าน แสงครัวลอดจากในบ้าน ไม่ระบุจานอาหารในภาพ
- **แสงและอารมณ์:** แสงเย็นอุ่น ปิดการ์ตูนด้วยความหิวเล็กน้อยแล้วกลายเป็นภารกิจเบา ๆ
- **บทพูด / คำบรรยาย:** น้องหนู: หนูหิวแล้ว อยากกินของโปรด; แม่: งั้นก็ต้องไปช่วยย่าทำ; จากนั้นตัดเข้าเกมผัดกับย่า (GDP-0006) ของโปรดยังไม่ตั้งชื่อ
- **ผูกกับ:** การ์ตูนเปิดขั้น 1 แล้วตัดเข้าเกมผัดกับย่า (GDP-0006)
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. A 9:16 comic page with three horizontal panels at the front steps of the cream two-storey Thai house at evening. Top: Thai child about eight, short black bowl-cut with straight bangs, bright yellow t-shirt, blue shorts, round cheerful face hugging Grandma Mali, short loose silver bob around the ears (never a bun), lavender button cardigan, long purple geometric pha sin in the doorway, the child looking hungry and hopeful, both smiling, warm interior light. Middle: Thai woman in her thirties, black hair in a neat bun, cream long-sleeve blouse, purple patterned skirt kneeling to the child's height, gentle smile, pointing toward the kitchen inside the house. Bottom: the child walking into the house, a glimpse of the mint-and-peach kitchen down the hall. Golden evening light, no text in the art, no specific dish shown.

### ขั้น 2 — ย่าให้ขึ้นไปหยิบสมุดสูตร

ห้องทำงานชั้น 2 ไม่ล็อก

### S06 — ครัวตอนเย็น ย่าขอให้ไปหยิบสูตร

- **ชนิด:** พื้นหลังห้อง + ตัวละครในฉาก / หรือพื้นหลังครัวแล้วตัวละครซ้อน
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ครัวบ้านย่า มุมจากประตูเหมือน `kitchen-wide.jpg`
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู จากประตูครัวมองเข้าไป หน้าต่างและซิงก์อยู่ซ้าย เตาอยู่ขวา ย่าอยู่ที่เคาน์เตอร์หันมาทางกล้องเมื่อพูดกับหนู ไม่เห็นตัวน้องหนู
- **ตัวละคร:** ย่ามะลิยืนที่เคาน์เตอร์หันมาทางกล้อง ไม่มีตัวน้องหนูในเฟรม
- **ของประกอบ:** เคาน์เตอร์ L ตู้เขียวมิ้นต์สลับชมพูพีช หม้อ แจกัน ผ้าเช็ดมือลายหยดน้ำ พรมสามเหลี่ยม
- **แสงและอารมณ์:** แสงเย็นทองจากหน้าต่างซ้าย ไฟใต้ตู้เริ่มติด อารมณ์ชวนทำอาหาร
- **บทพูด / คำบรรยาย:** ย่า: ขึ้นไปหยิบสมุดสูตรที่ห้องทำงานของปู่ชั้น 2 ให้ย่าหน่อย
- **ผูกกับ:** ขั้น 2 ก่อน E30
- **ใช้ซ้ำ:** ผังห้องใช้ของ `kitchen-wide.jpg` (ลายเส้นบ้านย่า ตัวเลือก A) ต้องทาแสงเย็นใหม่ และมีตัวละคร — นับเป็นภาพใหม่ ใช้เรขาคณิตเดิม
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old looking into Grandma's kitchen from the doorway, same layout as the existing kitchen: L-shaped counter, window and sink on the left, stove on the right, mint-green and peach cabinets, cream curtain, geometric pastel rug, wood floor. Grandma Mali, short loose silver bob around the ears (never a bun), lavender button cardigan, long purple geometric pha sin standing at the counter facing the camera as she speaks to the child. No child's body or face in frame. Golden evening light through the left window, warm under-cabinet glow, no text.

### ขั้น 3 — หันไปมุมหนังสือในห้องทำงานชั้น 2 (เย็น) สูตร แผ่นหมุนดาว และตู้

ห้องทำงานชั้น 2 เคยขึ้นไปแล้ว แต่ยังไม่ได้หันไปมุมหนังสือ ครั้งนี้หันไปมุมหนังสือเป็นครั้งแรก เจอ E29 E30 และเห็นลิ้นชัก 7

S09–S12 ใช้เพลทมุมหนังสือเดียวกัน พอแผ่นหมุนดาวหล่น (S10) แผ่นเข้ากระเป๋า (`item-box`) แล้วเปิดหน้ารายละเอียด (`ItemDetail` ในโมดูล `item`) โดยเบลอฉากหลัง S09 S14 เป็นการลองเปิดลิ้นชัก 7 แล้วยังเปิดไม่ได้ ต้องได้ดาวมาก่อน

### S07 — โถงชั้น 2 ตอนเย็น

- **ชนิด:** พื้นหลังห้อง
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** โถงชั้น 2 ตามผังบ้าน v2: บันไดขึ้นมา ห้องทำงานอยู่เหนือครัว ห้องลุงอยู่ถัดไป «เสนอ» ผังจาก `house-map-2f.jpg`
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู ที่หัวบันไดมองลงโถง เห็นประตูห้องทำงานด้านหนึ่ง ประตูห้องลุงไกลออกไป (ยังไม่เข้า) ไม่ใช่ครั้งแรกที่ขึ้นชั้น 2
- **ตัวละคร:** ไม่มีตัวน้องหนูในเฟรม พื้นหลังโถงว่าง
- **ของประกอบ:** ราวไม้ เบาะ มุมต้นไม้ พรม แสงเย็นจากหน้าต่างหรือระเบียง
- **แสงและอารมณ์:** แสงทองเย็น เงายาว โถงคุ้นตา เพราะเคยขึ้นห้องทำงานชั้น 2 แล้ว
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** ขั้น 3 เดินทาง
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old at the top of the stairs looking down the evening upstairs hallway of the modern cream Thai house, wooden banister, a bench and plant, two wooden doors: the study door closer on one side, Uncle Mek's bedroom door farther along the hall. Warm golden light, wood floor, no text, no people, no child's body or face in frame. Empty hall as a reusable background.

### S08 — ห้องสมุดในบ้านของปู่ มุมกว้างตอนเย็น

- **ชนิด:** พื้นหลังห้อง
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ห้องทำงานชั้น 2 ที่เคยขึ้นแล้ว กล้องที่ประตูมองเข้าไป หลักเดียวกับ `study-wide.jpg` (โต๊ะซ้าย หน้าต่างผนังตรงข้าม ชั้นขวา) แต่ขยายเป็นห้องสมุด: ชั้นหนังสือเพิ่มรอบผนัง และตู้เอกสาร 12 ชั้น มุมหนังสือคือมุมที่ยังไม่เคยหันไป
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู ยืนที่ประตูมองเข้าห้องที่คุ้น โต๊ะโคมไฟซ้าย หน้าต่างผ้าม่านพีชตรงกลาง ชั้นขวาซึ่งเป็นมุมหนังสือที่ยังจะหันไป ตู้สูงชิดผนังที่ยังว่างในภาพเดิม
- **ตัวละคร:** ไม่มีในพื้นหลังเปล่า ไม่ซ้อนตัวน้องหนูตอนเล่น
- **ของประกอบ:** โต๊ะไม้ โคมไฟตั้งโต๊ะ เก้าอี้ ชั้นหนังสือมีสมุด ต้นไม้เล็ก กล่องดาว/ใบไม้ของเดิมได้ ตู้เอกสารไม้สูง 12 ชั้นเห็นเต็มตัวด้านในห้อง
- **แสงและอารมณ์:** แสงเย็นทองจากหน้าต่าง โคมไฟโต๊ะติด อารมณ์ห้องสมุดบ้านอบอุ่นแต่ลึกลับเล็กน้อย
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** ขั้น 3 เข้าห้องทำงานที่เคยขึ้นแล้ว แล้วยังจะหันไปมุมหนังสือ
- **ใช้ซ้ำ:** ใช้มุมกล้องและภาษาภาพของ `study-wide.jpg` แต่ต้องวาดใหม่เพราะเพิ่มชั้นหนังสือรอบห้องกับตู้ 12 ชั้น — ใช้ซ้ำเป็นพื้นหลังห้องสมุดเย็นได้หลายช็อต
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old at the door looking into Grandpa's upstairs home library in the evening (same camera idea as the existing study, at a child's height: wooden desk and lamp on the left, peach-curtained window on the far wall, bookshelf on the right). Add wall-to-wall bookshelves and a tall wooden 12-drawer filing cabinet in one vertical column, drawers numbered only as faint carved marks not readable digits if needed, drawer 7 mid-lower. Golden evening window light plus a warm desk lamp, wood floor, no people, no readable text. Do not leave the room as sparse as the current study-wide.jpg.

### S09 — ชั้นหนังสือและสมุดสูตร (เพลทหลักของ S09–S12)

- **ชนิด:** พื้นหลังมุมหนังสือ (เพลทร่วม S10–S12)
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** มุมหนังสือในห้องทำงานชั้น 2 ที่หันไปเป็นครั้งแรก
- **กล้อง:** มุมมองบุคคลที่ 1 หันไปมุมหนังสือเป็นครั้งแรก ใกล้ ๆ ระดับสายตาของน้องหนู มองชั้นไม้มีหนังสือปกผ้า มุมนี้ใช้ร่วมกับ S10–S12
- **ตัวละคร:** ไม่เห็นใบหน้าหรือทั้งตัวของน้องหนู มือชักสมุดสูตรเป็นทางเลือกตามที่เคยเขียนไว้ คำถามเปิดว่ามือโผล่ในเฟรมบุคคลที่ 1 หรือไม่
- **ของประกอบ:** สมุดสูตรปกผ้าน้ำตาลหรือเขียวอ่อน (E30) หนังสือเล่มอื่น ต้นไม้เล็ก
- **แสงและอารมณ์:** แสงอุ่นจากโคมโต๊ะ สะท้อนปกหนังสือ
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** E30 สมุดสูตร ที่มุมหนังสือซึ่งหันไปเป็นครั้งแรก
- **ใช้ซ้ำ:** เป็นเพลทพื้นหลังร่วมของ S10 (ซ้อนแผ่นหล่น) และ S11–S12 (เบลอเป็นฉากหลังหน้ารายละเอียด)
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person close-up of a wooden bookshelf in a cozy Thai home library at a child's eye level, a cloth-bound recipe book on the shelf, optional small child's hands reaching for the book but no child's face or body and no profile view, warm desk-lamp light, faceted clay books, no readable titles or text. This plate is the shared background for S09–S12. Whether hands appear in first-person frame is an open question.

### S10 — แผ่นหมุนดาวหล่นจากชั้น (ฉากเดียวกับ S09)

- **ชนิด:** ช่วงในฉากบนเพลท S09
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** มุมหนังสือในห้องทำงานชั้น 2 เพลทเดียวกับ S09
- **กล้อง:** มุมมองบุคคลที่ 1 มุมเดียวกับ S09 ระดับสายตาของน้องหนู เห็นแผ่นกลมหล่นจากชั้นหนังสือ มีเส้นเคลื่อนหรือฝุ่นเบา ไม่เห็นใบหน้าหรือตัวน้องหนู
- **ตัวละคร:** ไม่มีตัวน้องหนูในเฟรม มือเหยียดไม่ใส่เพิ่ม เพราะเป็นคำถามเปิด
- **ของประกอบ:** แผ่นหมุนดาวพลาสติกทึบ 3 ชั้น ขอบทอง หมุดกลาง (E29) ชั้นหนังสือ
- **แสงและอารมณ์:** แสงเย็นโคมโต๊ะ จังหวะประหลาดใจ ไม่น่ากลัว
- **บทพูด / คำบรรยาย:** ไม่มี หรือเสียงเอฟเฟกต์ในเกม
- **ผูกกับ:** E29 แผ่นหล่นโดยไม่ตั้งใจ จากนั้นแผ่นเข้ากระเป๋า (`item-box`) แล้วเปิดหน้ารายละเอียด (`ItemDetail` ในโมดูล `item`)
- **ใช้ซ้ำ:** ใช้เพลทมุมหนังสือ S09 ซ้อนแผ่นหล่น ไม่สร้างพื้นหลังใหม่ ไม่ซ้อนตัวน้องหนู
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view, same bookshelf-corner background as S09 in Grandpa's home library at evening. No child's body or face in frame. A three-layer opaque plastic star-wheel disc with gold rims on all three layers and a centre pivot pin slips off the bookshelf and falls through the air toward the viewer, strange cut-out patterns visible in the discs, warm lamp light, motion suggested by a short blur, cozy not scary, no readable text on the disc. Not wood, not cardboard, not metal. Composite on the S09 plate, not a new unique background.

### S11 — แผ่นหมุนดาวด้านหน้า (หน้ารายละเอียดบนฉากหลัง S09 ที่เบลอ)

- **ชนิด:** หน้ารายละเอียดไอเท็ม (`ItemDetail` ในโมดูล `item`) ซ้อนบนฉากหลัง S09 ที่เบลอ ไม่ใช่ฉากเต็มใหม่
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** โหมดดูไอเท็มหลังแผ่นเข้ากระเป๋า (`item-box`) ฉากหลังคือเพลทมุมหนังสือ S09 เบลอ
- **กล้อง:** แผ่นด้านหน้าอยู่กลางเฟรม เห็นทั้ง 3 ชั้น หมุดยึดตรงกลาง และขอบทอง ฉากหลังเบลอ
- **ตัวละคร:** ไม่ต้องวาดมือถือแผ่นเป็นฉากใหม่ ใช้ภาพรายละเอียดของชิ้นไอเท็ม
- **ของประกอบ:** แผ่นหมุนเป็นพลาสติกทึบ 3 ชั้น หมุนได้ มีหมุดยึดตรงกลาง ขอบทองหุ้มทั้ง 3 แผ่น มีรอยฉลุแปลกตาที่แสงส่องผ่านได้ (ข้อเสนอ: ชื่อเดือนรอบขอบเลือนอ่านไม่ออก) ไม่ใช่จานไม้ เป็นแอสเซ็ตไอเท็มด้านหน้า (ภาพรายละเอียดของชิ้นในโมดูล `item`)
- **แสงและอารมณ์:** แสงโคมอุ่น แสงลอดรอยฉลุ เงาบนพลาสติกทึบและขอบทอง ฉากหลังเบลอ
- **บทพูด / คำบรรยาย:** ชื่อและคำอธิบายอยู่ในหน้ารายละเอียด ไม่มีตัวอักษรอ่านได้ในภาพแผ่น
- **ผูกกับ:** E29 ด้านหน้าแผ่น หลังเข้ากระเป๋าแล้วเปิดหน้ารายละเอียด โมดูล `ItemDetail` ตอนนี้มีภาพรายละเอียดช่องเดียว ไม่มีปุ่มพลิกหรือหมุนแผ่นในตัวดูของเดิม
- **ใช้ซ้ำ:** ฉากหลังเบลอจากเพลท S09 แผ่นเป็นแอสเซ็ตแยก ไม่สร้างฉากเต็ม
- **พรอมต์ (EN):** Isolated item detail asset, no full room: a round three-layer opaque plastic star-wheel disc on a plain or transparent ground, the three stacked layers can rotate independently, a centre pivot pin holds them together, a gold rim wraps every layer, strange decorative cut-out patterns let warm lamp light shine through the discs, months suggested only as faint worn marks around the rim that cannot be read, no readable text, no numbers, no hands, no furniture. Not wood, not cardboard, not metal, not a single solid plate. For the storyboard frame, composite this asset front-and-centre over a blurred copy of the S09 bookshelf-corner plate, as the item detail view (`ItemDetail` in the `item` module) after the disc enters the bag (`item-box`).

### S12 — แผ่นหมุนดาวด้านหลัง ข้อความปริศนา (หน้ารายละเอียดบนฉากหลัง S09 ที่เบลอ)

- **ชนิด:** หน้ารายละเอียดไอเท็ม (`ItemDetail` ในโมดูล `item`) ซ้อนบนฉากหลัง S09 ที่เบลอ ไม่ใช่ฉากพลิกแผ่นบนโต๊ะ
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** โหมดดูไอเท็มต่อจาก S11 ฉากหลังคือเพลทมุมหนังสือ S09 เบลอ
- **กล้อง:** แผ่นด้านหลังอยู่กลางเฟรม เห็นขอบทอง หมุดยึดโผล่ตรงกลาง ฉากหลังเบลอ
- **ตัวละคร:** ไม่ต้องวาดมือเป็นฉากใหม่
- **ของประกอบ:** แอสเซ็ตไอเท็มด้านหลังของแผ่นพลาสติกทึบ 3 ชั้น ขอบทองหุ้มทั้ง 3 แผ่น หมุดยึดโผล่ตรงกลาง มีรอยหรือเส้นลายเป็นปริศนาให้นึกถึงข้อความ «สามเลขซ่อนอยู่ในบ้าน ดาวหนึ่งดวงซ่อนอยู่บนฟ้า…» แต่ในภาพเป็นรอยเลือน ไม่ใช่ตัวพิมพ์อ่านได้ (ตัวหนังสือจริงเป็นคำอธิบายในหน้ารายละเอียด) ไม่ใช่จานไม้
- **แสงและอารมณ์:** แสงเฉียงโคม เห็นขอบทอง หมุดกลาง และรอยเลือนด้านหลัง แสงลอดรอยฉลุได้เล็กน้อย ฉากหลังเบลอ
- **บทพูด / คำบรรยาย:** คำปริศนาโชว์ในคำอธิบายของหน้ารายละเอียด ไม่เบิร์นในภาพ
- **ผูกกับ:** E29 ด้านหลังแผ่น โมดูล `item` ตอนนี้มีช่องภาพรายละเอียดช่องเดียว (`image`) ไม่มีปุ่มพลิกหรือหมุนใน `ItemDetail` การที่ผู้เล่นเห็นด้านหลังได้เป็นคำถามเปิด ไม่คิดคอนโทรลพลิกใหม่ในเอกสารนี้
- **ใช้ซ้ำ:** ฉากหลังเบลอจากเพลท S09 แผ่นด้านหลังเป็นแอสเซ็ตแยก ไม่สร้างฉากเต็ม
- **พรอมต์ (EN):** Isolated item detail asset, no full room: the back of a round three-layer opaque plastic star-wheel disc on a plain or transparent ground, gold rims wrapping all three layers, a centre pivot pin visible through the back, faint worn riddle marks that are not legible letters, a little lamp light leaking through strange cut-out patterns, no readable text, no hands, no furniture. Not wood, not carved timber. For the storyboard frame, composite this asset front-and-centre over a blurred copy of the S09 bookshelf-corner plate, as a second item-detail frame. Do not invent a flip or rotate control that the current ItemDetail does not have.

### S13 — ตู้เอกสาร 12 ชั้น

- **ชนิด:** object close-up / มุมตู้ในห้อง
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ห้องสมุดชั้น 2
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู มองตู้สูงจากด้านล่างขึ้นไป ตู้พาดตั้งในเฟรม เห็นลิ้นชัก 1 ถึง 12 ซ้อนแถวเดียว จากบนลงล่าง ลิ้นชัก 7 อยู่กลางค่อนล่าง ความสูงของตู้เห็นจากระดับสายตาเด็ก ไม่ต้องมีคนยืนเทียบสเกล
- **ตัวละคร:** ไม่มีตัวน้องหนูในเฟรม
- **ของประกอบ:** ตู้ไม้สูงแบบตู้เอกสาร ไม่ใช่ตู้บัตรตาราง ลิ้นชัก 7 มีแป้นรหัส 3 หลักและเบ้ารูปดาว
- **แสงและอารมณ์:** แสงเย็นโคม เงาตั้งของตู้ อารมณ์ตะขอคดี
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** เห็นตู้ครั้งแรกเมื่อหันไปมุมหนังสือ ยังเปิดลิ้นชัก 7 ไม่ได้
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old looking up at a tall wooden filing cabinet in a home library, twelve drawers stacked in a single column from top to bottom, drawer 7 sitting mid-lower, a 3-digit combination dial and a star-shaped keyhole on the face of drawer 7, no child's body or face in frame, the cabinet's height is felt from a child's viewpoint, evening lamp light, no readable numbers or letters on the drawers (numbers can be added in-game), no other furniture crowding the cabinet.

### S14 — หน้าลิ้นชัก 7 — ลองเปิดแล้วยังไม่ได้ ต้องรอได้ดาวก่อน

- **ชนิด:** object close-up / ฉากลองเปิดแล้วไม่สำเร็จ
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** หน้าลิ้นชัก 7 ในห้องทำงานชั้น 2 ตอนเย็น
- **กล้อง:** มุมมองบุคคลที่ 1 ใกล้ ๆ ตรงหน้า เห็นแป้น 3 หลักและเบ้ารูปดาวว่าง ลิ้นชักไม่เปิด นิ้วเด็กเป็นทางเลือกตามที่เคยเขียนไว้ คำถามเปิดว่ามือโผล่ในเฟรมหรือไม่
- **ตัวละคร:** ปลายนิ้วเด็กที่แป้นหรือหน้าลิ้นชัก
- **ของประกอบ:** แป้นหมุนสามวง เบ้าเว้าเป็นดาวห้าแฉกว่างเปล่า ลายไม้ ลิ้นชักยังปิด
- **แสงและอารมณ์:** แสงโคมชัดที่โลหะแป้นและเบ้าว่าง รู้สึกยังเปิดไม่ได้ ต้องได้ดาวมาก่อน
- **บทพูด / คำบรรยาย:** ยังเปิดไม่ได้ ต้องรอได้ดาวมาก่อน (โชว์ในเกมได้ ไม่เบิร์นในภาพ)
- **ผูกกับ:** ลองเปิดตอนเย็นแล้วยังไม่ได้ ต้องได้ดาว `Z08` จากโยงดาวแล้วค่อยเปิดตอน S43–S45 พร้อมรหัส ลิ้นชัก 7 ไม่เปิดก่อนได้ดาว
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Extreme close-up of the face of a wooden filing-cabinet drawer that will not open yet: a three-digit combination dial, an empty star-shaped socket/keyhole, a child's fingertips trying the dial or the drawer, the drawer stays shut, warm evening lamp highlights on metal and wood, no readable numerals, feeling of a locked attempt that must wait for a star, no logo. This is not the opening of the drawer.

### ขั้น 4 — นำสูตรให้ย่า และให้ย่าดูด้านหลังแผ่น

### S15 — ครัว ย่าดูสมุดสูตรและแผ่นหมุนดาว

- **ชนิด:** ฉากในห้องครัว
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ครัวบ้านย่า มุมเดียวกับ S06
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู ใกล้กว่า S06 เล็กน้อย มองย่าที่เคาน์เตอร์ ย่าหันมาทางกล้องหรือก้มดูของที่หนูยื่นให้ มุมนี้ใช้ร่วมกับ S17 ไม่เห็นตัวน้องหนู
- **ตัวละคร:** ย่ามะลิที่เคาน์เตอร์ ดูสมุดสูตรและแผ่นหมุนดาว ไม่มีตัวน้องหนูในเฟรม
- **ของประกอบ:** สมุดสูตร E30 แผ่นหมุนดาวด้านหลัง E29 (พลาสติกทึบ 3 ชั้น ขอบทอง หมุดกลาง) เคาน์เตอร์มิ้นต์/พีช
- **แสงและอารมณ์:** แสงเย็นต่อจาก S06 อบอุ่น มีปริศนา
- **บทพูด / คำบรรยาย:** น้องหนูให้ย่าดูข้อความด้านหลัง; ย่าให้เงื่อนไขว่าผัดชนะแล้วจะใบ้; ผู้เล่นเก็บแผ่นไว้
- **ผูกกับ:** ขั้น 4 ก่อนผัด E28
- **ใช้ซ้ำ:** ใช้เรขาคณิตครัวจาก S06 ได้ มุมกล้องนี้เป็นเพลทร่วมกับ S17 เปลี่ยนเฉพาะท่าตัวละครใน S17
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old at the mint-and-peach L-shaped kitchen counter in the evening, a closer view than S06, the same camera angle later reused by S17. Grandma Mali, short loose silver bob around the ears (never a bun), lavender button cardigan, long purple geometric pha sin at the counter facing the camera or leaning to look at a cloth recipe book and the back of a three-layer opaque plastic star-wheel disc with gold rims and a centre pivot pin that the child has held out. No child's body or face in frame. Warm evening kitchen light, no text.

### ขั้น 5 — ผัดกับย่า แล้วใบ้หลักที่ 1

### S16 — พื้นหลังมินิเกมผัด `stirfry-dinner`

- **ชนิด:** minigame background
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ครัว มุมเคาน์เตอร์/เตา ว่างกลางสำหรับกระทะ
- **กล้อง:** มุมมองบุคคลที่ 1 ของน้องหนูในฐานะคนปรุง เตาและเคาน์เตอร์อยู่กลางล่าง หน้าต่างแสงเย็นซ้ายตามผังครัว
- **ตัวละคร:** ไม่มีในพื้นหลังเปล่า (ย่าอยู่นอกกรอบหรือมุมตามดีไซน์เกมผัด)
- **ของประกอบ:** เตา หม้อ ตู้มิ้นต์/พีช ผ้าม่านครีม ที่ว่างกลางเคาน์เตอร์
- **แสงและอารมณ์:** แสงเย็นทอง ลายเส้นบ้านย่า ตัวเลือก A
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** GDP-0006 Stir-Fry ด่าน `stirfry-dinner` อยู่ระหว่าง S15 กับ S17 เป็นมุมคนปรุงที่เตา ต่างจากมุมเคาน์เตอร์ของ S15/S17 แล้วกลับไปมุม S15 ใน S17
- **ใช้ซ้ำ:** งานพื้นหลังผัดสไตล์ A ลายเส้นบ้านย่า ใช้เป็นจอเล่นได้โดยตรง
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Vertical 9:16 kitchen background for a stir-fry minigame in Grandma's house style (option A, same mint and peach cabinets as kitchen-wide.jpg): stove and a soft empty counter in the lower center for a wok overlay, window with cream curtain and golden evening light on the left, no people, no text, no photorealism.

### S17 — ย่าใบ้หลักที่ 1 แล้วให้ไปหาลุง

- **ชนิด:** ฉากในห้องครัว
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ครัวบ้านย่า มุมเดียวกับ S15
- **กล้อง:** มุมมองบุคคลที่ 1 มุมเดียวกับ S15 ระดับสายตาของน้องหนู มองย่าที่เคาน์เตอร์ ย่าหันมาทางกล้องขณะใบ้ เปลี่ยนเฉพาะท่าของย่า ไม่เห็นตัวน้องหนู
- **ตัวละคร:** ย่ามะลิยิ้มพึงพอใจหันมาทางกล้อง ไม่มีตัวน้องหนูในเฟรม
- **ของประกอบ:** จานผัด หรือผ้าเช็ดมือ ได้สมุดสูตรวางบนเคาน์เตอร์
- **แสงและอารมณ์:** แสงเย็นต่อเนื่อง อบอุ่นได้รางวัล
- **บทพูด / คำบรรยาย:** ย่าใบ้หลักที่ 1 (ตัวอย่าง 4 โชว์ใน UI); ย่า: ไปหาลุงเมฆที่ห้องของลุงชั้น 2 นะ
- **ผูกกับ:** E28 หลักที่ 1 แล้วปลดล็อกห้องลุง
- **ใช้ซ้ำ:** ใช้พื้นหลังและมุมกล้องเดียวกับ S15 เปลี่ยนเฉพาะท่าตัวละคร ไม่สร้างพื้นหลังใหม่
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view after cooking, same camera angle and kitchen background as S15 (closer view of the mint-and-peach L-shaped kitchen at the counter, not a new unique plate). Grandma Mali, short loose silver bob around the ears (never a bun), lavender button cardigan, long purple geometric pha sin facing the camera, smiling warmly and speaking the first-digit hint, warm evening light, no child's body or face in frame, no text.

### ขั้น 6 — ห้องลุงเมฆ และ River Crossing

หลังผัดชนะ ห้องลุงปลดล็อก เดินผ่านหน้าห้องทำงาน

### S18 — ตัดแล้ว — ใช้แผนผังบ้านเดินทาง ไม่สร้างภาพ

เลขช็อตนี้คงไว้ ไม่นับเป็นช็อตที่มีผลและไม่สร้างภาพ ของเดิมคือฉากโถงชั้น 2 เดินผ่านหน้าห้องทำงานไปห้องลุง (มุมเดียวกับ S07 แต่แสงพลบค่ำ น้องหนูเดินในโถง)

- **ชนิด:** ตัดแล้ว แทนด้วยแผนผังบ้านในเกม (`house-map` / `MapPanel` ในโมดูล `event-core` ปุ่มแผนผังบ้านที่แถบล่าง `dock-map`)
- **มุมมอง:** ตัดแล้ว (แผนผังบ้านในเกมเป็นมุมมองบุคคลที่ 1 แต่ไม่สร้างภาพ)
- **สถานที่:** ไม่มีฉากเดินโถง ผู้เล่นแตะห้องบนแผนผังบ้านเพื่อไปห้องนอนลุงเมฆหลังห้องปลดล็อก
- **กล้อง:** ไม่มีภาพใหม่
- **ตัวละคร:** ไม่มี
- **ของประกอบ:** ใช้แผนผังบ้านที่มีในเกม (เช่น `house-map-2f.jpg` ถ้าเป็นชั้น 2) ไม่วาดโถงพลบค่ำ
- **แสงและอารมณ์:** ไม่มี
- **บทพูด / คำบรรยาย:** ข้อความในเกมเช่น «แตะห้องบนแผนผัง»
- **ผูกกับ:** ขั้น 6 เดินทางด้วยแผนผังบ้าน (t135u) ไม่ใช่ภาพเดินในโถง
- **ใช้ซ้ำ:** ไม่สร้างภาพ สองช็อต S07 โถงเย็นยังอยู่ S18 ไม่ทาแสงใหม่

### S19 — ห้องนอนลุงเมฆ มุมกว้าง (เพลทร่วมกับ S20)

- **ชนิด:** พื้นหลังห้อง
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ห้องนอนลุงเมฆชั้น 2 ตามผังบ้าน v2: เตียงคู่ หัวเตียงชิดผนัง ตู้เสื้อผ้า โต๊ะข้างเตียง «เสนอ» ห้องนี้ยังไม่มีภาพในเกม
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู จากประตูมองเข้าห้อง เตียงกลางห้อง หน้าต่างด้านหนึ่ง เก้าอี้หรือโต๊ะสำหรับเกม ถ้าลุงอยู่ในฉากให้หันมาทางกล้อง
- **ตัวละคร:** ลุงเมฆนั่งที่โต๊ะหรือเก้าอี้หันมาทางกล้องได้ หรือพื้นหลังเปล่า ไม่มีตัวน้องหนูในเฟรม
- **ของประกอบ:** เตียงคู่ ตู้ไม้ โคมไฟข้างเตียง «เสนอ» กล้องส่องดาวของปู่ตั้งที่มุมห้อง
- **แสงและอารมณ์:** แสงโคมอุ่นในห้อง ฟ้ามืดลงนอกหน้าต่าง อารมณ์ห้องผู้ใหญ่ที่เป็นมิตร
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** ขั้น 6 ห้องลุง
- **ใช้ซ้ำ:** เป็นเพลทพื้นหลังของ S20 ด้วย S20 ไม่สร้างฉากใหม่ แค่เปิดเกมทับฉากนี้
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level doorway view of an eight-year-old looking into Uncle Mek's upstairs bedroom in the cream Thai house at dusk: a double bed, wooden wardrobe, bedside lamps, a small table, optional brass telescope in a corner (proposed prop), warm lamp light, wood floor, no people, no text. New room, same house style as the living room and study.

### S20 — เปิดเล่น River Crossing ทับฉาก S19 (ไม่สร้างภาพใหม่)

- **ชนิด:** ช่วงเปิดมินิเกมบนเพลท S19 ไม่ใช่พื้นหลังเกมใหม่
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ห้องนอนลุงเมฆ เพลทเดียวกับ S19
- **กล้อง:** มุมมองบุคคลที่ 1 มุมเดียวกับ S19 แค่เปิดเล่น GDP-0003 River Crossing ทับฉากห้องลุง
- **ตัวละคร:** ตาม S19 ไม่ต้องวาดฉากโต๊ะใหม่
- **ของประกอบ:** ไม่มีเพลทโต๊ะใหม่ UI ของเกมข้ามแม่น้ำเปิดทับฉาก S19
- **แสงและอารมณ์:** แสงเดียวกับ S19
- **บทพูด / คำบรรยาย:** ไม่มี (เป็นจังหวะเปิดเล่นเกม)
- **ผูกกับ:** GDP-0003 River Crossing (E31) t136u t137u ใช้ฉาก S19 เพราะแค่เปิดเล่นเกม ไม่สร้างภาพใหม่
- **ใช้ซ้ำ:** ใช้เพลท S19 ทั้งแผ่น เปลี่ยนเฉพาะการเปิดเกมทับ ไม่มีแอสเซ็ตฉากใหม่
- **พรอมต์ (EN):** No new art. Reuse the S19 wide doorway view of Uncle Mek's upstairs bedroom. This shot is only the moment River Crossing starts, with the minigame UI opening on top of that same scene.

### S21 — กล้องส่องดาวของปู่ «เสนอ»

- **ชนิด:** object close-up
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** มุมห้องลุง
- **กล้อง:** มุมมองบุคคลที่ 1 ใกล้ ๆ กล้องทองเหลืองหรือโลหะตั้งบนขา ระดับสายตาของน้องหนู ลุงยื่นกล้องมาทางกล้องได้ มือน้องหนูเป็นทางเลือกตามที่เคยเขียนไว้
- **ตัวละคร:** ลุงเมฆยื่นกล้องให้ได้ ไม่เห็นใบหน้าหรือทั้งตัวของน้องหนู มือเป็นคำถามเปิดตามที่เคยเขียนไว้
- **ของประกอบ:** กล้องส่องดาวโบราณของปู่
- **แสงและอารมณ์:** แสงโคมอุ่น เงาโลหะ
- **บทพูด / คำบรรยาย:** ลุงอาจบอกให้ยืมไปดูดาวบนชาน
- **ผูกกับ:** ข้อเสนอ: ยืมกล้องสำหรับ GDP-0002
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Close-up of a vintage brass telescope, a proposed heirloom of Grandpa, standing in a warm wooden bedroom corner, optional hands of Uncle Mek, Thai man in his forties, short black hair, rectangular glasses, light blue polo, beige trousers, brown shoes offering it, lamp light, no text.


### คัตซีนระหว่างขั้น 6 กับขั้น 7 — กินข้าวแล้วขึ้นไปพักผ่อนชั้น 2

หลังคุยกับลุงเมฆและจบ River Crossing ในห้องลุง ยังไม่ตัดเข้าค่ำทันที มีคัตซีนครอบครัวกินข้าวด้วยกัน แล้วกินเสร็จขึ้นไปพักผ่อนชั้น 2 (t140u) มื้อนี้คืออาหารที่ผัดในด่าน `stirfry-dinner` ขั้น 5 ไม่ใช่มื้อใหม่ เลขช็อตหลัก S22 เป็นต้นไปไม่เลื่อน ใช้ S21a S21b ต่อจากช็อตสุดท้ายของขั้น 6

### S21a — คัตซีน ครอบครัวกินข้าวด้วยกัน (มื้อจากผัดกับย่า)

- **ชนิด:** คัตซีนเต็มเฟรม 9:16 (`cutscene` / `ComicPanel` ใน `event-core`) ไม่บังคับสามแถบ
- **มุมมอง:** คัตซีน
- **สถานที่:** ครัวชั้นล่าง โต๊ะกินข้าวในครัว «เสนอ» มุมโต๊ะ มุมนี้ไม่ใช้เพลทเคาน์เตอร์ S15
- **กล้อง:** มุมกว้างพอเห็นคนรอบโต๊ะ นั่งกินด้วยกัน
- **ตัวละคร:** น้องหนู แม่ ย่ามะลิ ลุงเมฆ ไม่มีปู่ในฉากปัจจุบัน ป้าภรรยาของลุงไม่ใส่ในช็อตนี้ เพราะบทในคืนนี้ยังไม่ล็อก
- **ของประกอบ:** โต๊ะกินข้าวในครัว จานอาหารที่ผัดกับย่าเมื่อกี้ ไม่เขียนชื่อจาน (ของโปรดยังไม่ตั้งชื่อ) ชาม น้ำ แสงไฟครัวอุ่น
- **แสงและอารมณ์:** ยังเป็นตอนเย็น ไฟในบ้านอุ่น ฟ้าข้างนอกเริ่มมืดแต่ยังไม่ใช่ค่ำของขั้น 7 อารมณ์อบอุ่นหลังช่วยย่าทำกับข้าวและคุยกับลุง
- **บทพูด / คำบรรยาย:** ได้มีบทสั้น ๆ แบบครอบครัวกินข้าวด้วยกัน ไม่ต้องตั้งชื่ออาหาร
- **ผูกกับ:** คัตซีนระหว่างขั้น 6 กับขั้น 7 (t140u) มื้อนี้คือด่าน `stirfry-dinner` ที่ผัดในขั้น 5 ย่าให้ไปหาลุงก่อน นั่งกินด้วยกันหลังคุยกับลุงแล้ว
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. A warm evening family dinner in the mint-and-peach kitchen of the cream Thai house, four people around a simple kitchen table: a Thai child about eight, short black bowl-cut with straight bangs, bright yellow t-shirt, blue shorts, round cheerful face; Thai woman in her thirties, black hair in a neat bun, cream long-sleeve blouse, purple patterned skirt (the mother); Grandma Mali, Thai woman in her sixties, short loosely worn hair not in a bun, soft floral blouse; Uncle Mek, Thai man in his forties, short black hair, rectangular glasses, light blue polo, beige trousers, brown shoes. Home-cooked stir-fry dishes on the table but no readable labels or dish names, warm kitchen lamplight, sky outside just beginning to darken, cozy togetherness, no logos.

### S21b — กินเสร็จแล้วขึ้นไปพักผ่อนชั้น 2

- **ชนิด:** คัตซีนเต็มเฟรม 9:16 (`cutscene` / `ComicPanel`)
- **มุมมอง:** คัตซีน
- **สถานที่:** บันไดขึ้นชั้น 2 จากครัวหรือโถงชั้นล่าง ยังไม่สมมติห้องพักแขกใหม่
- **กล้อง:** เห็นบันไดไม้ในบ้านครีม คนเดินขึ้นชั้น 2 หลังกินข้าว
- **ตัวละคร:** อย่างน้อยน้องหนูกับแม่ซึ่งมาค้าง ลุงเมฆขึ้นได้เพราะห้องลุงอยู่ชั้น 2 ว่าย่าขึ้นไปด้วยหรือกลับห้องนอนชั้น 1 ยังเปิดอยู่ (คดีนี้ไม่เข้าห้องนอนย่า)
- **ของประกอบ:** บันไดไม้ ราว แสงไฟในบ้าน ขอบโถง
- **แสงและอารมณ์:** ไฟในบ้านอุ่น ฟ้าข้างนอกมืดลงกว่า S21a แต่ยังก่อนหน้าต่างค่ำของ S22 อารมณ์อิ่มแล้วไปพัก
- **บทพูด / คำบรรยาย:** ได้มีบทสั้น ๆ ว่ากินเสร็จแล้วขึ้นไปพักผ่อนชั้น 2
- **ผูกกับ:** คัตซีนระหว่างขั้น 6 กับขั้น 7 (t140u) ห้องที่นอนพักบนชั้น 2 ยังเปิดอยู่ เพราะรายการห้องของคดีนี้ยังไม่มีห้องพักแขก
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. After dinner, a wooden indoor staircase in the cream Thai house, warm lamps, evening sky darker through a small window. A Thai child about eight, short black bowl-cut with straight bangs, bright yellow t-shirt, blue shorts, round cheerful face climbing the stairs with the mother, Thai woman in her thirties, black hair in a neat bun, cream long-sleeve blouse, purple patterned skirt, optional Uncle Mek, Thai man in his forties, short black hair, rectangular glasses, light blue polo, following toward the second floor to rest, quiet full-and-sleepy mood, no text, no logos.

### ขั้น 7 — ค่ำลง เสียงจากชานบ้าน


### S22 — ค่ำลงที่หน้าต่างหรือบันได

- **ชนิด:** room background / ช่วงตัดฉาก
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** โถงหรือหน้าต่างชั้น 2 มองออกไป
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู มองออกนอกหน้าต่าง ฟ้าเปลี่ยนเป็นน้ำเงิน มีดาวดวงแรก ไม่เห็นตัวน้องหนูที่ยืนข้างหน้าต่าง
- **ตัวละคร:** ไม่มีตัวน้องหนูในเฟรม เห็นกรอบหน้าต่างและฟ้า
- **ของประกอบ:** ผ้าม่าน ขอบหน้าต่างไม้
- **แสงและอารมณ์:** แสงในบ้านอุ่น ฟ้าเย็น อารมณ์เปลี่ยนเวลา
- **บทพูด / คำบรรยาย:** ไม่มี หรือเสียงโคมแกว่งดังจากข้างนอก
- **ผูกกับ:** ขั้น 7 ค่ำลง หลังจากคัตซีนกินข้าว (S21a) แล้วขึ้นไปพักผ่อนชั้น 2 (S21b) ไม่ใช่ตัดเข้าค่ำทันทีหลัง E31
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old looking out a wooden window in the cream Thai house as night falls, warm interior light at the window frame, deep blue evening sky with the first stars, no child's body or face in frame, quiet transitional mood, no text.

### S23 — ชานบ้านค่ำ โคมแกว่งกระแทกเสา

- **ชนิด:** room background / ฉากนอกบ้าน
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ชานไม้พื้นล่างฝั่งสวน «เสนอ» เสาไม้ โคมแขวน ผนังครีมของบ้าน
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู จากประตูบ้านมองออกไปที่ชาน เห็นโคมแกว่งชนเสา ไม่ใช้มุมจากสวนมองเข้าชาน เพราะจะกลายเป็นมุมนอกตัว
- **ตัวละคร:** ไม่มีคนและไม่เงาน้องหนูที่ประตู
- **ของประกอบ:** โคมไม้ฉลุของปู่แขวนเชือกหย่อน เสาไม้ เก้าอี้ผืนผ้า ต้นไม้กระถาง สวนมืด
- **แสงและอารมณ์:** ท้องฟ้าน้ำเงินดาว โคมยังไม่ติดไฟเต็มที่ ส่ายไปมา มีไฮไลต์ตอนกระแทกเสา อารมณ์ลึกลับแต่ไม่สยอง
- **บทพูด / คำบรรยาย:** ได้ยินเสียงโคมกระทบเสา
- **ผูกกับ:** E21 เสียงและโคมแกว่ง
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old looking out from the house door onto a proposed wooden ground-floor porch on the garden side of the cream two-storey Thai house: a carved wooden hanging lantern on a loose cord swinging and bumping a wooden post, a rattan deck chair, potted plants, deep blue starry sky, the lantern mostly dark, mysterious but not horror, no people, no child's body, face, or silhouette in frame, no text.

### ขั้น 8 — ลุงเล่า ภาพย่าสะดุดเชือก (บทสอนแถบไทม์ไลน์) แล้วเล่นเกมคลายปมเชือก

ภาพความทรงจำครั้งที่ 1 มี 4 เฟรมเต็ม 9:16 (S25–S28) จุดสำคัญคือ S27 เชือกหลุดจากตะขอ

### S24 — ลุงเมฆเล่าเรื่องบนชาน

- **ชนิด:** ฉากบนชาน (ปัจจุบัน)
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ชานบ้านค่ำ
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู มองลุงเมฆที่กำลังเล่า ลุงหันมาทางกล้อง โคมแกว่งเบลอหลัง ไม่เห็นตัวน้องหนู
- **ตัวละคร:** ลุงเมฆยืนหรือนั่งเล่าหันมาทางกล้อง ไม่มีตัวน้องหนูในเฟรม
- **ของประกอบ:** โคมแกว่ง เสา เก้าอี้
- **แสงและอารมณ์:** แสงจากบ้านลอดออกมา โคมยังไม่เสถียร อารมณ์ตั้งใจฟัง
- **บทพูด / คำบรรยาย:** ลุงเล่าว่าเมื่อคืนย่าสะดุดเชือกโคม
- **ผูกกับ:** GDP-0013 ครั้งที่ 1 ชนวนแบบ ก + E21
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old on the wooden porch at night, looking at Uncle Mek, Thai man in his forties, short black hair, rectangular glasses, light blue polo, beige trousers, brown shoes facing the camera and telling a story with a serious gentle expression, a dark wooden lantern swinging loosely behind him, warm light from the house doorway, starry sky, no child's body or face in frame, no text.

### S25 — ความทรงจำ 1/4 — เมื่อคืนย่าเดินบนชาน

- **ชนิด:** flashback snapshot (เฟรมเต็ม 9:16)
- **มุมมอง:** คัตซีน
- **สถานที่:** ชานบ้านเมื่อคืน (อดีต)
- **กล้อง:** มุมกว้างชาน ย่าเดินผ่าน โคมแขวนปกติที่ตะขอ
- **ตัวละคร:** ย่ามะลิเดินบนชาน ท่าทางปกติ
- **ของประกอบ:** โคมไม้แขวนแน่นที่ตะขอเสา เก้าอี้ สวนมืด
- **แสงและอารมณ์:** แสงอำพันความทรงจำ «เสนอ» โคมติดไฟนิ่ง
- **บทพูด / คำบรรยาย:** ไม่มี หรือบรรยายสั้น: เมื่อคืนบนชาน
- **ผูกกับ:** E22 จุดต้นเรื่อง แถบ GDP-0014 จุดที่ 1
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Flashback snapshot, slightly warmer amber memory lighting, softer contrast than the present night, not full sepia, no text: last night on the same wooden porch, Grandma Mali, short loose silver bob around the ears (never a bun), lavender button cardigan, long purple geometric pha sin walking calmly past a wooden hanging lantern that is properly hooked on the post and glowing steadily, starry sky, no other people, no text.

### S26 — ความทรงจำ 2/4 — เท้าของย่าสะดุดเชือก

- **ชนิด:** flashback snapshot
- **มุมมอง:** คัตซีน
- **สถานที่:** ชานบ้านเมื่อคืน
- **กล้อง:** กล้องต่ำจับเท้าและเชือกใกล้พื้น ย่าอยู่ในเฟรมบน
- **ตัวละคร:** ย่าสะดุด ก้าวผิด จุดเท้าที่เชือก
- **ของประกอบ:** เชือกโคมพาดใกล้พื้น ปลายตะขอ
- **แสงและอารมณ์:** แสงอำพัน โคมยังติด เริ่มสั่น อารมณ์จังหวะอุบัติเหตุ
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** E22 จุดที่ 2
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Flashback snapshot, slightly warmer amber memory lighting, softer contrast than the present night, not full sepia, no text: low camera on the porch floor, Grandma Mali, short loose silver bob around the ears (never a bun), lavender button cardigan, long purple geometric pha sin's foot catching a lantern cord, her body slightly off-balance, the hanging wooden lantern starting to jerk, no text, not gory, not horror.

### S27 — ความทรงจำ 3/4 — เชือกหลุดจากตะขอ (จุดสำคัญของบทสอน)

- **ชนิด:** flashback snapshot
- **มุมมอง:** คัตซีน
- **สถานที่:** เสาและตะขอโคม
- **กล้อง:** ใกล้ ๆ ตะขอโลหะบนเสา เชือกหลุดออก
- **ตัวละคร:** ไม่มีคน หรือแค่เงาย่าเบลอ
- **ของประกอบ:** ตะขอ เชือกที่หลุด โคมเริ่มแกว่งออก
- **แสงและอารมณ์:** แสงอำพัน ไฮไลต์ที่ตะขอว่าง ช็อตที่ผู้เล่นต้องหาบนแถบไทม์ไลน์
- **บทพูด / คำบรรยาย:** ไม่มี (เกมชี้ว่านี่คือช่วงที่เชือกหลุด)
- **ผูกกับ:** E22 จุดสำคัญก่อน E26
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Flashback snapshot, slightly warmer amber memory lighting, softer contrast than the present night, not full sepia, no text: close-up of a metal hook on a wooden porch post, the lantern cord slipping off the hook, the carved wooden lantern beginning to swing away, clearly the moment the rope comes loose, no people required, no text. This is the key tutorial beat.

### S28 — ความทรงจำ 4/4 — โคมแกว่ง ย่าตกใจ

- **ชนิด:** flashback snapshot
- **มุมมอง:** คัตซีน
- **สถานที่:** ชานเมื่อคืน
- **กล้อง:** มุมกลาง โคมส่าย ย่ายืนจับเสาหรืออกมือ
- **ตัวละคร:** ย่าตกใจแต่ไม่บาดเจ็บ
- **ของประกอบ:** โคมแกว่งแรง เชือกหย่อน
- **แสงและอารมณ์:** แสงอำพันกระพริบตามโคมที่ส่าย จบเรื่องสั้น
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** E22 จุดจบภาพ แถบหายเมื่อจบ
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Flashback snapshot, slightly warmer amber memory lighting, softer contrast than the present night, not full sepia, no text: Grandma Mali, short loose silver bob around the ears (never a bun), lavender button cardigan, long purple geometric pha sin startled but unhurt on the porch, one hand on the post, the wooden lantern swinging hard on a loose cord, flickering warm light, starry sky, no text.

### S29 — ปัจจุบัน — เชือกหย่อนและตะขอว่าง

- **ชนิด:** object close-up / จุดโต้ตอบ
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** เสาชานปัจจุบันหลังภาพจบ
- **กล้อง:** มุมมองบุคคลที่ 1 ใกล้ ๆ ตะขอและเชือก เหมือน S27 แต่แสงปัจจุบัน (ไม่ใช่โทนความทรงจำ) มือเป็นทางเลือกตามที่เคยเขียนไว้
- **ตัวละคร:** ไม่เห็นใบหน้าหรือทั้งตัวของน้องหนู มือเข้ามาในเฟรมได้ตามที่เคยเขียนไว้ คำถามเปิดว่ามือโผล่หรือไม่
- **ของประกอบ:** ตะขอว่าง เชือกหย่อน โคมยังแกว่งเบา
- **แสงและอารมณ์:** แสงกลางคืนปัจจุบัน ฟ้าน้ำเงิน ไม่ใช่แสงอำพัน
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** หลัง E22 ก่อนผูก E26
- **ใช้ซ้ำ:** ของชิ้นเดียวกับ S27 แต่เกรดแสงเป็นปัจจุบัน
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person present-night close-up of the porch post hook and a loose lantern cord, cooler blue night light from the sky plus house-door warmth, not amber flashback grading, optional small child's hands reaching for the cord but no child's face or body, no text. Whether hands appear in first-person frame is an open question.

### S30 — เกมคลายปมเชือกที่ชานบ้าน (มติแล้ว)

- **ชนิด:** พื้นหลังมินิเกมคลายปม
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** พื้นชานบ้านริมเสาและตะขอ
- **กล้อง:** มุมมองบุคคลที่ 1 มองลงมาที่เชือกโคมพันกันยุ่งบนพื้นชาน ใกล้เสาไม้กับตะขอ มือลากจุดเป็นทางเลือกตามที่เคยเขียนไว้
- **ตัวละคร:** ไม่เห็นใบหน้าหรือทั้งตัวของน้องหนู มือลากจุดบนเชือกได้ตามที่เคยเขียนไว้ คำถามเปิดว่ามือโผล่หรือไม่
- **ของประกอบ:** เชือกที่พันกันตอนย่าสะดุด ตะขอที่เสา โคมที่ยังดับหรือแกว่งเบา ข้อเสนอ: ระดับง่าย 6 จุด ทับกัน 3 จุด (GDP-0016)
- **แสงและอารมณ์:** แสงค่ำบนชาน โทนลงมือแก้
- **บทพูด / คำบรรยาย:** ไม่มี (ลากจุดในเกมจนไม่มีเส้นทับ แล้วคล้องปลายเชือกเข้าตะขอ)
- **ผูกกับ:** E26 GDP-0016 เกมคลายปม `knot-untangle` (มติ t109u t115u) เมื่อคลายเสร็จคล้องตะขอ โคมติดใน S31
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person present-night view looking down at a tangled lantern cord on the wooden porch deck by a porch post and metal hook, several rope segments crossing, optional small child's hands reaching toward a point on the rope but no child's face or body, the carved wooden lantern hangs nearby unlit or barely swinging, no readable text. Whether hands appear in first-person frame is an open question.

### S31 — โคมติดไฟอีกครั้ง แสงลอดฉลุบนผนัง

- **ชนิด:** ฉากบนชาน
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ชานบ้านหลังผูกเชือก
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู มองโคมนิ่งติดไฟ และจุดแสงฉลุตกบนผนังครีม ลุงเมฆอยู่ในเฟรมได้แต่ไม่บังโคม ไม่เห็นตัวน้องหนู
- **ตัวละคร:** ลุงเมฆยืนดูโคมได้ ไม่มีตัวน้องหนูในเฟรม
- **ของประกอบ:** โคมไม้ติดไฟ ลายฉลุเป็นจุดบนผนัง เก้าอี้
- **แสงและอารมณ์:** โคมสว่างอุ่น เสียงหาย โล่งอก ไม่มีผี
- **บทพูด / คำบรรยาย:** ลุงหรือน้องหนู: ไม่มีผี แค่เชือกหลุด
- **ผูกกับ:** E26 จบ นำเข้าเงาโคม
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old on the porch at night after the lantern is retied: the carved wooden lantern hangs still and glows warmly, decorative light dots from the stencil fall on the cream house wall, optional Uncle Mek, Thai man in his forties, short black hair, rectangular glasses, light blue polo, beige trousers, brown shoes also looking at the lantern, relief, starry sky, no child's body or face in frame, no text.

### ขั้น 9 — เสียบแผ่นหมุนดาว เงาโคม และภาพปู่ตอนหนุ่ม

ภาพความทรงจำครั้งที่ 2 มี 4 เฟรม (S34–S37) จุดสำคัญคือ S36 ปู่พูดถึงเดือนสิงหาคม «เสนอ»

### S32 — เสียบแผ่นหมุนดาวเข้าหน้าโคม

- **ชนิด:** object close-up / ฉากกระทำ
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** หน้าโคมบนชาน
- **กล้อง:** มุมมองบุคคลที่ 1 ใกล้ ๆ ช่องหน้าโคม มือเด็กเสียบจานกลมเป็นทางเลือกตามที่เคยเขียนไว้ ลุงอยู่ในเฟรมได้
- **ตัวละคร:** ลุงเมฆยืนดูได้ ไม่เห็นใบหน้าหรือทั้งตัวของน้องหนู มือเป็นทางเลือกตามที่เคยเขียนไว้
- **ของประกอบ:** โคมไม้ติดไฟ ช่องเสียบแผ่น แผ่นหมุนดาว E29 เป็นพลาสติกทึบ 3 ชั้น ขอบทอง หมุดกลาง รอยฉลุที่แสงส่องผ่านได้
- **แสงและอารมณ์:** แสงโคมอุ่น จังหวะของกลับเข้าที่
- **บทพูด / คำบรรยาย:** ลุงอาจพูดว่าปู่ทำโคมรับแผ่นนี้
- **ผูกกับ:** E29 เสียบโคม ก่อน GDP-0005
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person close-up of the front of Grandpa's carved wooden lantern, a slot that fits the round three-layer opaque plastic star-wheel disc with gold rims on all three layers and a centre pivot pin, strange cut-out patterns in the discs, optional small child's hands sliding the disc in but no child's face or body, Uncle Mek, Thai man in his forties, short black hair, rectangular glasses, light blue polo, beige trousers, brown shoes watching in the background, warm lantern light beginning to shine through the cut-outs, present night, no readable text on the disc. The disc is not wood.

### S33 — พื้นหลัง / ภาพมินิเกมเงาโคม ราศีบนผนัง

- **ชนิด:** minigame background
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ผนังครีมของชาน มีเงาจากโคม
- **กล้อง:** จับผนังเป็นพื้นหลัง โคมหรือขอบโคมอยู่มุมเฟรม ที่ว่างกลางสำหรับเงาที่หมุนได้
- **ตัวละคร:** ไม่มีในพื้นหลังเปล่า
- **ของประกอบ:** เงาราศีสิงห์เป็นรูปกลุ่มดาว (ไม่มีชื่อเขียน) โคม ผนัง
- **แสงและอารมณ์:** กลางคืน แสงโคมตัดเงาคมบนผนัง อารมณ์ปริศนาสวย
- **บทพูด / คำบรรยาย:** ไม่มีชื่อราศีในภาพ
- **ผูกกับ:** GDP-0005 Lantern Shadow, E32 **ข้อเสนอ:** เงาราศีเกิดจากแสงโคมส่องผ่านรอยฉลุแปลกตาของแผ่นพลาสติกทึบ 3 ชั้น ยังไม่ล็อกเป็นกติกา
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Vertical 9:16 minigame background: the cream stucco wall of the porch at night, a warm sharp lantern shadow of a lion zodiac constellation (Leo as a simple star-figure silhouette, no labels or text), carved lantern glow at the edge of the frame, empty space to rotate the shadow, no people, no logos.

### S34 — ความทรงจำ 2/1 — ปู่ตอนหนุ่มกับย่าตอนสาวบนชาน

- **ชนิด:** flashback snapshot
- **มุมมอง:** คัตซีน
- **สถานที่:** ชานบ้านในอดีต คืนเดียวกับที่ปู่ขอแต่งงาน «เสนอ»
- **กล้อง:** มุมกว้างชาน โคมติด ฟ้ามีดาว
- **ตัวละคร:** Young Grandpa as a living person (proposed full body from the existing sticker): twenties, short slightly spiky black hair, thick eyebrows, rust-orange collared shirt over a white tee, light brown trousers, wide friendly smile, not elderly, no glasses และ Young Grandma Mali (proposed): twenties, short loose dark-brown almost-black bob (never a bun), light lavender blouse, simpler purple pha sin, recognizable as younger Mali ยืนด้วยกันบนชาน ยิ้ม
- **ของประกอบ:** โคมไม้ของปู่ เก้าอี้ สวน
- **แสงและอารมณ์:** แสงอำพันความทรงจำ อบอุ่นโรแมนติกแบบบ้าน ไม่หวานเกิน
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** GDP-0013 ครั้งที่ 2 ชนวนแบบ ข, จุดที่ 1
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Flashback snapshot, slightly warmer amber memory lighting, softer contrast than the present night, not full sepia, no text: night on the same wooden porch, Young Grandpa as a living person (proposed full body from the existing sticker): twenties, short slightly spiky black hair, thick eyebrows, rust-orange collared shirt over a white tee, light brown trousers, wide friendly smile, not elderly, no glasses standing beside Young Grandma Mali (proposed): twenties, short loose dark-brown almost-black bob (never a bun), light lavender blouse, simpler purple pha sin, recognizable as younger Mali, both smiling gently, the carved wooden lantern glowing steadily, starry sky, tender but understated, no text.

### S35 — ความทรงจำ 2/2 — ปู่กับแผ่นหมุนดาวที่โคม

- **ชนิด:** flashback snapshot
- **มุมมอง:** คัตซีน
- **สถานที่:** หน้าโคมในอดีต
- **กล้อง:** ใกล้ค่อนกลาง ปู่ตอนหนุ่มจับแผ่นหรือโคม
- **ตัวละคร:** ปู่ตอนหนุ่มกำลังใช้โคม ย่าตอนสาวยืนดู
- **ของประกอบ:** แผ่นหมุนดาวพลาสติกทึบ 3 ชั้น ขอบทอง หมุดกลาง รอยฉลุ โคมที่มีช่องเสียบ
- **แสงและอารมณ์:** แสงอำพัน จากโคมที่ปู่ประดิษฐ์
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** E32 บริบทของกลับสู่สภาพที่ปู่ใช้, จุดที่ 2
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Flashback snapshot, slightly warmer amber memory lighting, softer contrast than the present night, not full sepia, no text: Young Grandpa as a living person (proposed full body from the existing sticker): twenties, short slightly spiky black hair, thick eyebrows, rust-orange collared shirt over a white tee, light brown trousers, wide friendly smile, not elderly, no glasses fitting or turning the three-layer opaque plastic star-wheel disc with gold rims and a centre pivot pin in the front of the carved lantern, light may shine through the disc's cut-outs, Young Grandma Mali (proposed): twenties, short loose dark-brown almost-black bob (never a bun), light lavender blouse, simpler purple pha sin, recognizable as younger Mali watching beside him, warm lantern light on their faces, no readable text.

### S36 — ความทรงจำ 2/3 — ปู่ชี้ฟ้า พูดถึงเดือนสิงหาคม «เสนอ»

- **ชนิด:** flashback snapshot
- **มุมมอง:** คัตซีน
- **สถานที่:** ชาน มองขึ้นฟ้า
- **กล้อง:** ปู่ชี้ขึ้นท้องฟ้า ใบหน้าอยู่ในเฟรม ย่ามองตาม
- **ตัวละคร:** ปู่ตอนหนุ่มชี้ ท่าทางอธิบาย ย่าตอนสาวฟัง
- **ของประกอบ:** ท้องฟ้าดาว โคมอยู่ขอบล่างได้
- **แสงและอารมณ์:** แสงอำพัน หน้าปู่ชัด เพราะเป็นจุดที่ผู้เล่นต้องหาบนแถบ
- **บทพูด / คำบรรยาย:** บทใน UI: «ดาวสิงห์ขึ้นเดือนสิงหาคม คืนที่ปู่ขอย่าแต่งงาน» (ตัวอย่าง E33 = 8) ไม่เบิร์นตัวหนังสือในภาพ
- **ผูกกับ:** ข้อเสนอ E33 จุดสำคัญของแถบครั้งที่ 2
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Flashback snapshot, slightly warmer amber memory lighting, softer contrast than the present night, not full sepia, no text: Young Grandpa as a living person (proposed full body from the existing sticker): twenties, short slightly spiky black hair, thick eyebrows, rust-orange collared shirt over a white tee, light brown trousers, wide friendly smile, not elderly, no glasses pointing up at the starry sky, explaining something warmly, Young Grandma Mali (proposed): twenties, short loose dark-brown almost-black bob (never a bun), light lavender blouse, simpler purple pha sin, recognizable as younger Mali looking up with him, the lion constellation suggested as a gentle arrangement of stars, lantern glow from below, this is the key memory beat, no readable text in the art.

### S37 — ความทรงจำ 2/4 — สองคนใต้ดาว

- **ชนิด:** flashback snapshot
- **มุมมอง:** คัตซีน
- **สถานที่:** ชานในอดีต
- **กล้อง:** มุมกว้างขึ้น เห็นสองคนและฟ้า
- **ตัวละคร:** ปู่ตอนหนุ่มกับย่าตอนสาวนั่งหรือยืนใกล้กันอย่างสงบ
- **ของประกอบ:** เก้าอี้โคม สวน
- **แสงและอารมณ์:** แสงอำพัน จบภาพอบอุ่น
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** จบภาพครั้งที่ 2
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Flashback snapshot, slightly warmer amber memory lighting, softer contrast than the present night, not full sepia, no text: wide porch view, Young Grandpa as a living person (proposed full body from the existing sticker): twenties, short slightly spiky black hair, thick eyebrows, rust-orange collared shirt over a white tee, light brown trousers, wide friendly smile, not elderly, no glasses and Young Grandma Mali (proposed): twenties, short loose dark-brown almost-black bob (never a bun), light lavender blouse, simpler purple pha sin, recognizable as younger Mali sitting or standing close together under the stars after the talk, carved lantern glowing, quiet warmth, no text.

### S38 — ปัจจุบัน — น้องหนูหลังเห็นภาพปู่

- **ชนิด:** ฉากบนชานปัจจุบัน
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ชานหลังภาพจบ
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู มองโคมที่มีแผ่นอยู่หรือมองฟ้าหลังเห็นภาพความทรงจำ ลุงอยู่ไกลได้ ไม่เห็นหน้าหรือตัวน้องหนู
- **ตัวละคร:** ลุงเมฆอยู่ไกลได้ ไม่มีตัวน้องหนูในเฟรม
- **ของประกอบ:** โคมติด แผ่นอยู่ในช่อง
- **แสงและอารมณ์:** แสงปัจจุบัน ฟ้าน้ำเงิน ไม่ใช่โทนอำพัน
- **บทพูด / คำบรรยาย:** ไม่มี หรือคิดถึงคำของปู่ (UI)
- **ผูกกับ:** หลัง E32 และข้อเสนอ E33
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old on the porch at present night, looking thoughtfully at the glowing lantern or the sky after a memory vision, optional Uncle Mek, Thai man in his forties, short black hair, rectangular glasses, light blue polo, beige trousers, brown shoes quietly in the background, cooler present-night grading not amber, no child's body or face in frame, no text.

### ขั้น 10 — นอนเก้าอี้โยงดาว ได้ดาว Z08

### S39 — น้องหนูนอนเก้าอี้บนชานมองดาว

- **ชนิด:** ฉากบนชาน
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ชานบ้าน เก้าอี้ผืนผ้า
- **กล้อง:** มุมมองบุคคลที่ 1 นอนหงายบนเก้าอี้ ระดับสายตาของน้องหนู มองขึ้นฟ้า มีขอบเก้าอี้หรือที่พักแขนอยู่ในเฟรมได้ ไม่เห็นหน้าหรือตัวน้องหนู
- **ตัวละคร:** ไม่มีตัวน้องหนูในเฟรม อาจเห็นขอบเก้าอี้และกล้องส่องดาวข้างเก้าอี้ถ้าใช้ข้อเสนอ S21
- **ของประกอบ:** เก้าอี้ผืนผ้า/ไม้ โคมนิ่งติดไฟ ฟ้าดาว
- **แสงและอารมณ์:** กลางคืนสงบ แสงโคมอุ่นที่หน้า ฟ้ากว้าง
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** ก่อน GDP-0002
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person view of an eight-year-old lying back on a rattan or wooden porch deck chair at present night, looking up at a wide starry sky, a sliver of the chair arm in the foreground, Grandpa's lantern glowing steadily at the edge, optional vintage telescope beside the chair, peaceful, no child's body or face in frame, no text.

### S40 — พื้นหลังมินิเกม Connecting Star

- **ชนิด:** minigame background
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ท้องฟ้าเหนือชาน
- **กล้อง:** มุมมองบุคคลที่ 1 มองขึ้นฟ้าเกือบเต็มเฟรมจากเก้าอี้ ขอบชานหรือโคมอยู่ล่างบางส่วน สำหรับวางจุดดาว
- **ตัวละคร:** ไม่มี
- **ของประกอบ:** ท้องฟ้าน้ำเงินเข้ม ดาว กลุ่มดาวสิงห์เป็นจุดให้โยง (ไม่มีชื่อ)
- **แสงและอารมณ์:** กลางคืน ลึก ไหวเล็กน้อย
- **บทพูด / คำบรรยาย:** ไม่มีชื่อราศีในภาพ
- **ผูกกับ:** GDP-0002 Connecting Star
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Vertical 9:16 night-sky minigame background above a Thai porch: deep blue sky, stars, a faint lion-constellation arrangement of dots to connect, a sliver of porch roof or lantern glow at the very bottom, no people, no labels, no text.

### S41 — ดาวสะสม Z08 ในมือ

- **ชนิด:** object close-up
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** บนชานหลังโยงดาวผ่าน
- **กล้อง:** มุมมองบุคคลที่ 1 ใกล้ ๆ มือถือดาวชิ้นเล็กเรืองแสง มือและท่อนแขนเป็นทางเลือกตามที่เคยเขียนไว้ ไม่เห็นใบหน้า
- **ตัวละคร:** ไม่เห็นใบหน้าหรือทั้งตัวของน้องหนู มือและท่อนแขนตามที่เคยเขียนไว้ คำถามเปิดว่ามือโผล่หรือไม่
- **ของประกอบ:** ดาวโลหะหรือแก้วเล็ก มีเงาราศีสิงห์อยู่ข้างใน เรืองแสงอุ่น «เสนอ» รูปแบบของเราเอง
- **แสงและอารมณ์:** เรืองแสงบนฝ่ามือ รู้สึกได้ของสำคัญ
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** Z08 ของสะสมและกุญแจเบ้า
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person close-up of a small glowing collectible star token, optional child's hands and forearms holding it but no child's face or body, a tiny lion-zodiac motif inside the star, original design not copied from any board-game brand, warm glow, porch night behind, no text, no logos. Whether hands appear in first-person frame is an open question.

### ขั้น 11 — กลับขึ้นห้องสมุด เปิดลิ้นชัก 7

รหัสตัวอย่าง 4-6-8 แล้วเสียบดาว มติแล้ว: ดาวกลับคอลเลกชันแล้วเด้งการ์ด Collect Zodiac Stars ข้อเสนอ: ย่าอยู่ด้วยตอนเปิด

### S42 — ห้องสมุดชั้น 2 ตอนค่ำ

- **ชนิด:** พื้นหลังห้อง
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ห้องทำงานชั้น 2 มุมเดียวกับ S08
- **กล้อง:** กล้องที่ประตูเหมือน S08 แสงเป็นกลางคืน
- **ตัวละคร:** ไม่มีในพื้นหลังเปล่า
- **ของประกอบ:** ชั้นหนังสือ โต๊ะ ตู้ 12 ชั้น ผ้าม่านปิดหรือฟ้ามืดนอกหน้าต่าง โคมโต๊ะติด
- **แสงและอารมณ์:** ไฟในห้องอุ่น ฟ้ามืด อารมณ์กลับมาปิดคดี
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** ขั้น 11
- **ใช้ซ้ำ:** ใช้เรขาคณิต S08 ทาแสงกลางคืน
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Night version of Grandpa's upstairs home library, same camera as the evening library: desk and lamp on the left, window with dark blue night outside, bookshelves, tall 12-drawer wooden cabinet, warm lamp light, no people, no text.

### S43 — หมุนแป้นรหัส 4-6-8

- **ชนิด:** object close-up
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** หน้าลิ้นชัก 7
- **กล้อง:** มุมมองบุคคลที่ 1 ใกล้ ๆ แป้น 3 หลัก นิ้วเด็กหมุนเป็นทางเลือกตามที่เคยเขียนไว้
- **ตัวละคร:** ไม่เห็นใบหน้าหรือทั้งตัวของน้องหนู มือเป็นทางเลือกตามที่เคยเขียนไว้ คำถามเปิดว่ามือโผล่หรือไม่
- **ของประกอบ:** แป้นรหัส เบ้าดาวยังว่าง
- **แสงและอารมณ์:** แสงโคมกลางคืน ชัดที่แป้น
- **บทพูด / คำบรรยาย:** ตัวเลขจริงเป็น UI บนแป้นในเกม ไม่ต้องเบิร์น 4-6-8 ในภาพเจน
- **ผูกกับ:** รหัส 3 หลัก ตัวอย่าง 4-6-8
- **ใช้ซ้ำ:** ของเดียวกับ S14 แสงกลางคืนและมีมือ
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person night close-up of the three-digit combination dial on drawer 7, optional small child's hands turning the wheels but no child's face or body, empty star socket beside the dial, warm lamp light, no painted numerals in the artwork (UI can overlay), no logos. Whether hands appear in first-person frame is an open question.

### S44 — เสียบดาว Z08 ลงเบ้า

- **ชนิด:** object close-up
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** หน้าลิ้นชัก 7
- **กล้อง:** มุมมองบุคคลที่ 1 ใกล้ ๆ เบ้ารูปดาว มือเสียบดาวเรืองแสงเป็นทางเลือกตามที่เคยเขียนไว้
- **ตัวละคร:** ไม่เห็นใบหน้าหรือทั้งตัวของน้องหนู มือเป็นทางเลือกตามที่เคยเขียนไว้ คำถามเปิดว่ามือโผล่หรือไม่
- **ของประกอบ:** ดาว Z08 เบ้าดาว ขอบลิ้นชักไม้
- **แสงและอารมณ์:** ดาวสว่างตอนเข้าเบ้า จังหวะไขกุญแจ
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** E25 เงื่อนไขเบ้าดาว
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. Close-up of the star-shaped socket on wooden drawer 7, the small glowing star token being inserted by a child's hands, warm night lamp light, satisfying key-in-lock feeling, no text, original token design.

### S45 — ลิ้นชัก 7 เปิด มีสมุดคืนเงาของปู่

- **ชนิด:** object close-up / ฉากเปิดลิ้นชัก
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ตู้เอกสาร ลิ้นชัก 7 เปิดออก
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู มองลงในลิ้นชักที่เปิด เห็นสมุดข้างใน ไม่เห็นไหล่หรือใบหน้าด้านข้างของน้องหนู
- **ตัวละคร:** ไม่มีตัวน้องหนูในเฟรม
- **ของประกอบ:** สมุดปกหนังหรือผ้าน้ำตาล (E25) ของจุกจิกของปู่เล็กน้อยในลิ้นชัก
- **แสงและอารมณ์:** แสงโคมตกในลิ้นชัก อบอุ่นได้ของ
- **บทพูด / คำบรรยาย:** ไม่มี
- **ผูกกับ:** E25 สมุดคืนเงา
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old looking down into drawer 7 of the tall wooden cabinet as it slides open at night, a cloth- or leather-bound notebook (Grandpa's journal) inside, warm lamp light into the drawer, cozy discovery, no child's body, shoulder, or face in frame, no readable text on the cover.

### S46 — ดาวหลุดจากเบ้า แล้วเด้งการ์ด Collect Zodiac Stars (มติแล้ว)

- **ชนิด:** object close-up / ช่วงสั้น แล้วทับด้วย UI การ์ด Achievement
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** หน้าลิ้นชักที่เปิดแล้ว
- **กล้อง:** มุมมองบุคคลที่ 1 ใกล้ ๆ เบ้า ดาวค่อย ๆ หลุดหรือลอยกลับเป็นของสะสม จากนั้นเด้งการ์ดทับจอ มือรับดาวเป็นทางเลือกตามที่เคยเขียนไว้
- **ตัวละคร:** ไม่เห็นใบหน้าหรือทั้งตัวของน้องหนู มือรับดาวได้ตามที่เคยเขียนไว้ คำถามเปิดว่ามือโผล่หรือไม่
- **ของประกอบ:** ดาว Z08 เบ้าว่างอีกครั้ง ลิ้นชักเปิด การ์ด UI ของความสำเร็จ Collect Zodiac Stars (`kind: collections`) ในโมดูล gamification มี 12 ช่อง `Z01`–`Z12` ช่อง `Z08` เพิ่งเติม ช่องอื่นโชว์ว่าเก็บแล้วหรือยังว่าง และมีตัวนับ x/12 การ์ดเป็น UI ของ Never Ending Game ไม่ต้องเบิร์นตัวหนังสือในภาพวาด
- **แสงและอารมณ์:** แสงนุ่ม ช่วงสั้นเชิงพิธีเล็กน้อย แล้วเป็นการ์ดที่เด้งชัด
- **บทพูด / คำบรรยาย:** ชื่อชุด Collect Zodiac Stars และ x/12 อยู่บนการ์ด UI ไม่เบิร์นในภาพ
- **ผูกกับ:** มติ GDP-0010 (t103u t104u t105u t106u) ดาวกลับชุดสะสม แล้วเด้งการ์ดความสำเร็จชนิด collections
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. The glowing star token gently leaves the socket on open drawer 7 and returns to the child's hands as a collectible again, warm night library light, no readable text in the painted art (the Achievement card UI overlay is separate).

### S47 — ย่าอยู่ด้วยตอนเปิดลิ้นชัก จบอบอุ่น «เสนอ»

- **ชนิด:** ฉากในห้องสมุดค่ำ
- **มุมมอง:** บุคคลที่ 1
- **สถานที่:** ห้องทำงานชั้น 2
- **กล้อง:** มุมมองบุคคลที่ 1 ระดับสายตาของน้องหนู ที่ตู้ลิ้นชัก 7 ที่เปิดแล้ว ย่าหันมาทางกล้องอย่างอ่อนโยน ขอดูสมุด ไม่เห็นตัวน้องหนู
- **ตัวละคร:** ย่ามะลิหันมาทางกล้องที่ลิ้นชักเปิด ไม่มีตัวน้องหนูในเฟรม สมุดอยู่ในลิ้นชักหรือที่ย่าถือได้
- **ของประกอบ:** ตู้ 12 ชั้น ลิ้นชักเปิด สมุด E25 โคมโต๊ะ
- **แสงและอารมณ์:** แสงอุ่นทั้งห้อง จบคดีอบอุ่น เพราะเป็นตู้ของปู่
- **บทพูด / คำบรรยาย:** ย่าขอดูสมุด มีทางเลือกให้ย่าดู จากนั้นคำชวนไปคืนเงาเดือนธันวาคม (บทเป็น UI)
- **ผูกกับ:** ข้อเสนอตอนจบ GDP-0010
- **พรอมต์ (EN):** Stylized low-poly 3D storybook illustration, faceted clay-like surfaces, large glossy cartoon eyes, modern Thai two-storey cream family house with a brown tiled roof, no text, no watermark, vertical 9:16 720x1280. First-person eye-level view of an eight-year-old in Grandpa's night library at the warm proposed ending: Grandma Mali, short loose silver bob around the ears (never a bun), lavender button cardigan, long purple geometric pha sin facing the camera at the open drawer 7, gently asking to see the bound notebook, tender quiet smile, tall wooden cabinet, warm lamps, no child's body or face in frame, no text, no tears of melodrama.


---

## 4. ภาพที่ใช้ซ้ำได้ และชุดภาพไม่ซ้ำ

เลขช็อตยังเป็น S01–S47 มี S21a S21b ระหว่างขั้น 6 กับขั้น 7 และ S18 ตัดแล้ว (ใช้แผนผังบ้าน) ช็อตที่มีผลจึงเป็น **48**

### มุมมองรายช็อต (มติ t141u)

คัตซีน (เห็นตัวน้องหนูได้): S03 S04 S05 (การ์ตูนเปิด), S21a S21b (กินข้าวแล้วขึ้นพักผ่อน), S25–S28 และ S34–S37 (ความทรงจำ)

บุคคลที่ 1 (ไม่เห็นใบหน้าหรือทั้งตัวของน้องหนู): S01 S02, S06–S17, S19–S21, S22–S24, S29–S33, S38–S47 — รวมฉากสำรวจ ดูไอเท็ม มินิเกม และบทสนทนา

S18 ตัดแล้ว ใช้แผนผังบ้าน ซึ่งเป็นมุมมองบุคคลที่ 1 แต่ไม่สร้างภาพ

ช็อตที่เคยมีตัวหรือหน้าของน้องหนูในฉากในเกม แล้วปรับเป็นมุมมองบุคคลที่ 1: S06 S07 S08 S10 S13 S15 S17 S22 S23 S24 S31 S38 S39 S45 S47

คำถามเปิด: มือของน้องหนูโผล่ในเฟรมบุคคลที่ 1 หรือไม่



### ใช้ของที่มีในเกมแล้ว

| ช็อต | ไฟล์ที่มี | หมายเหตุ |
|---|---|---|
| S01 | `public/img/player-room-wide.jpg` | ใช้ได้เลย ไม่ต้องวาดใหม่ |

ทรงบ้านภายนอกใน S04–S05 ต้อง**เหมือน** `cutscene-01-p2.jpg` แต่แสงเป็นตอนเย็น จึงเป็นภาพใหม่ อ้างทรงบ้านเดิม

ผังครัวใน S06 S15 S16 S17 ใช้เรขาคณิต `kitchen-wide.jpg` (ลายเส้นบ้านย่า ตัวเลือก A) แต่ต้องทาแสงเย็นและ/หรือมีตัวละคร

มุมกล้องห้องสมุด S08 / S42 สืบจาก `study-wide.jpg` แต่ต้องวาดใหม่เพราะเป็นห้องสมุดมีชั้นรอบผนังและตู้ 12 ชั้น

### ภาพที่แชร์เพลทหรือทาแสงใหม่ได้

| เพลทหลัก | ช็อตที่ใช้ร่วม | วิธีใช้ |
|---|---|---|
| ครัวเย็นมุมประตู (จาก `kitchen-wide.jpg`) | S06 | มุมมองบุคคลที่ 1 จากประตูระดับสายตาเด็ก มองย่าที่เคาน์เตอร์ |
| ครัวเย็นมุมเคาน์เตอร์ (ใกล้กว่า S06) | S15, S17 | มุมมองบุคคลที่ 1 มองย่าที่เคาน์เตอร์ มุมกล้องเดียวกัน เปลี่ยนเฉพาะท่าของย่า (t134u t141u) |
| มุมหนังสือห้องทำงาน | S09, S10, S11, S12 | S09 เป็นเพลทหลัก S10 ซ้อนแผ่นหล่น S11–S12 เบลอเพลทนี้เป็นฉากหลังหน้ารายละเอียด (t132u) |
| โถงชั้น 2 | S07 | S18 ตัดแล้ว ใช้แผนผังบ้าน ไม่ทาแสงพลบค่ำ (t135u) |
| ห้องสมุดบ้านปู่ | S08, S42 | S42 ทาแสงกลางคืน |
| หน้าลิ้นชัก 7 (แป้น+เบ้า) | S14, S43 | S14 ตอนเย็นลองเปิดแล้วยังไม่ได้ ต้องรอได้ดาว S43 เป็นกลางคืนหลังได้ดาว |
| ห้องนอนลุงเมฆ | S19, S20 | S20 ใช้ฉาก S19 แล้วเปิดเกมทับ ไม่สร้างภาพใหม่ (t136u t137u) |
| ตะขอและเชือก | S27, S29 | สัดส่วนของเดียวกัน S27 โทนความทรงจำ S29 แสงปัจจุบัน |
| ชานบ้านค่ำ (เพลทว่าง) | S23 และเป็นฉากหลัง S24 S31 S32 S38 | มุมมองบุคคลที่ 1 มองโคมหรือลุงจากระดับสายตาเด็ก โคมแกว่ง/นิ่ง และท่าของลุงต่างกัน S39 เป็นมุมนอนมองฟ้า จากเก้าอี้ จึงใกล้ S40 มากกว่าเพลทชานกว้าง |

### รายการภาพที่ต้องสร้าง (ไม่นับ S01)

นับแบบ **เพลทพื้นหลังที่ไม่ซ้ำและแอสเซ็ตของแยก** ช็อตที่ทับเพลทเดิม หรือเป็นแค่เปิดเกม/UI ไม่นับเป็นภาพใหม่

**การ์ตูนเปิดและทางเข้า (4):** S02 การ์ดอีเวนต์, S03 S04 S05 หน้าการ์ตูน 3 แถบ

**ครัวและผัด (3 เพลท):** S06 มุมประตู, S15 มุมเคาน์เตอร์ (S17 ใช้เพลทนี้ เปลี่ยนท่า), S16 พื้นหลังมินิเกมผัด (มุมคนปรุง อยู่ระหว่าง S15 กับ S17)

**ห้องสมุดตอนเย็น (5 เพลท + 2 แอสเซ็ต):** S07 โถงเย็น, S08 ห้องสมุดกว้าง, S09 มุมหนังสือ (เพลทร่วม S10–S12), S13 ตู้ 12 ชั้น, S14 หน้าลิ้นชัก 7 (ลองเปิดแล้วยังไม่ได้) และแอสเซ็ตแผ่นหมุนดาวด้านหน้า/ด้านหลังสำหรับหน้ารายละเอียด S11–S12

**ห้องลุงและค่ำลง (3 เพลท):** S19 ห้องลุง (S20 ใช้ฉากนี้แล้วเปิดเกมทับ ไม่มีภาพใหม่), S21 กล้องส่องดาว «เสนอ», S22 หน้าต่างค่ำลง — S18 ตัดแล้วใช้แผนผังบ้าน

**คัตซีนกินข้าวแล้วขึ้นพักผ่อนชั้น 2 (2 เพลท):** S21a ครอบครัวกินข้าวด้วยกันที่โต๊ะครัว (มื้อ `stirfry-dinner`), S21b ขึ้นบันไดไปพักผ่อนชั้น 2 — เลข S22 เป็นต้นไปไม่เลื่อน

**ชานบ้านปัจจุบัน (8):** S23 โคมแกว่ง, S24 ลุงเล่า, S29 ตะขอปัจจุบัน, S30 เกมคลายปม (มติแล้ว), S31 โคมติดและแสงฉลุ, S32 เสียบแผ่น, S38 หลังภาพปู่, S39 นอนเก้าอี้

**ภาพความทรงจำครั้งที่ 1 (4 เฟรมเต็ม):** S25 S26 S27 S28

**มินิเกมเงาโคมและดาว (3):** S33 พื้นหลังเงาราศี, S40 พื้นหลังโยงดาว, S41 ดาว Z08 ในมือ

**ภาพความทรงจำครั้งที่ 2 (4 เฟรมเต็ม):** S34 S35 S36 S37 — มีปู่ตอนหนุ่มตัวเต็มและย่าตอนสาว «เสนอ»

**เปิดลิ้นชักตอนค่ำ (6):** S42 ห้องสมุดค่ำ, S43 หมุนรหัส, S44 เสียบดาว, S45 ลิ้นชักเปิดมีสมุด, S46 ดาวกลับคอลเลกชันแล้วเด้งการ์ด Collect Zodiac Stars (มติแล้ว), S47 ย่าอยู่ด้วย «เสนอ»

**รวมเพลทพื้นหลังใหม่ที่ไม่ซ้ำ: 42** (เดิม 46 ภาพแบบหนึ่งไฟล์ต่อช็อต หัก S10/S11/S12 ที่ไม่ใช่เพลทใหม่, S17 ที่ใช้เพลท S15, S18 ที่ตัด, S20 ที่ใช้ฉาก S19 แล้วบวก S21a S21b)  
**แอสเซ็ตไอเท็มแยก: 2** (แผ่นหมุนดาวด้านหน้า และด้านหลัง สำหรับหน้ารายละเอียด)  
**รวมไฟล์ที่ต้องสร้าง: 44**  
**ใช้ของเดิม: 1 (S01)**  
**ช็อตที่มีผล: 48** (เลขยังเป็น S01–S47, มี S21a S21b, S18 ตัดแล้ว)  

ถ้าลดจำนวนไฟล์ด้วยการทาแสงและซ้อนตัวละครบนเพลทว่าง จะประหยัดได้ราวห้องสมุด (S08/S42) หน้าลิ้นชัก (S14/S43) ตะขอ (S27/S29) และครัว (S06 มุมประตู, S15/S17 มุมเคาน์เตอร์) แต่เฟรมความทรงจำทั้ง 8 และหน้าการ์ตูนเปิดทั้ง 3 ต้องเป็นไฟล์แยกเสมอ

---

## 5. หน้าตาที่ต้องเสนอใหม่ (ไม่มีในคลังเกม)

สิ่งที่มีนิยามใน `character` / ภาพเกมแล้ว: น้องหนู, ย่ามะลิ, แม่, ลุงเมฆ, ทรงบ้านสองชั้นครีม, ลายครัวมิ้นต์–พีช, สไตล์โลว์โพลีสตอรี่บุ๊ก, ขนาด 720×1280, ปู่ตอนหนุ่มเฉพาะหน้าสติกเกอร์

| รายการ | สถานะ | หมายเหตุ |
|---|---|---|
| ปู่ตอนหนุ่มตัวเต็ม (เสื้อผ้าท่อนล่าง ท่าทางเดิน/ยืน) | «เสนอ» | มีแต่ `egg-young-grandpa.webp` เป็นหัวในวงกลม |
| ย่ามะลิตอนสาว | «เสนอ» | ไม่มีภาพในคลัง ต้องจำได้ว่าย่าคนเดียวกัน ผมสั้นปล่อย ห้ามมวย |
| ชานบ้านชั้นล่างฝั่งสวน | «เสนอ» | บ้าน v2 มีระเบียงชั้น 2 ด้านหน้า แต่คดีนี้ใช้ชานข้างนอกชั้นล่าง |
| ตู้เอกสารไม้ 12 ชั้น ลิ้นชัก 7 มีแป้นและเบ้าดาว | «เสนอ» | ของใหม่ตาม GDP-0010 |
| แผ่นหมุนดาวของปู่ ทั้งสองด้าน | «เสนอ» รูปทรง | พลาสติกทึบ 3 ชั้น หมุนได้ หมุดยึดตรงกลาง ขอบทองหุ้มทั้ง 3 แผ่น รอยฉลุที่แสงส่องผ่านได้ (t131u ทับจานไม้) ขอบเดือนเลือนเป็นข้อเสนอใน GDP |
| โคมไม้ฉลุของปู่และช่องเสียบแผ่น | «เสนอ» | |
| เก้าอี้บนชาน | «เสนอ» | |
| ดาวสะสม Z08 | «เสนอ» | ออกแบบของเราเอง |
| สมุดสูตร E30 และสมุดคืนเงา E25 | «เสนอ» | |
| กล้องส่องดาวของปู่ | «เสนอ» | ข้อเสนอใน GDP-0010 |
| โทนแสงภาพความทรงจำสีอำพันนุ่ม | «เสนอ» | GDP-0013 ยังไม่ล็อกโทน (เช่น ซีเปีย) |
| ห้องนอนลุงเมฆและโถงชั้น 2 | «เสนอ» | มีแต่ผัง `house-map-2f.jpg` ยังไม่มีมุมกล้องห้อง |
| โต๊ะกินข้าวในครัว และบันไดขึ้นชั้น 2 | «เสนอ» | คัตซีน S21a S21b (t140u) มื้อจาก `stirfry-dinner` ห้องพักแขกชั้น 2 ยังไม่มีในรายการห้องของคดีนี้ |
| ย่าอยู่ด้วยตอนเปิดลิ้นชัก | «เสนอ» | ยังเป็นข้อเสนอใน GDP-0010 ข้อ 10 ข้อ 24 |
| ดาวกลับคอลเลกชันแล้วเด้งการ์ด Collect Zodiac Stars (`Z08` เป็นหนึ่งใน 12 ช่อง โชว์ x/12) | มติแล้ว | GDP-0010 t103u–t106u S46 |
| เชือกโคมพันกันบนพื้นชานสำหรับเกมคลายปม (S30) | มติแล้ว | GDP-0010 t109u GDP-0016 ฉากเกม `knot-untangle`; ข้อเสนอระดับง่าย 6 จุด ทับกัน 3 จุด |
| คำพูดปู่เรื่องเดือนสิงหาคม (S36, E33) | «เสนอ» | ยังไม่ล็อกใน GDP-0010 |

---

## 6. หมายเหตุสำหรับคนวาด

- ห้ามใส่ตัวอักษรอ่านได้ในภาพ (ชื่อ เดือน รหัส ปริศนา) ให้เกมติดเป็น UI
- ย่าห้ามมวยผมทุกช่วงอายุ
- ภาพความทรงจำแต่ละจุดบนแถบไทม์ไลน์เป็นคนละไฟล์ 9:16 ห้ามยัดหลายจังหวะในหน้าเดียว
- การ์ตูนเปิดเท่านั้นที่ใช้หน้า 3 แถบแบบคดี 01
- อย่าลอกโลโก้หรือของมีเครื่องหมายการค้า
