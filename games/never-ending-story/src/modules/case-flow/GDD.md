# GDD: case-flow · ข้อมูลออกแบบคดีแบบมีโครงสร้าง (`case-flow`)

> kido story `nes-flow-editor` · ขั้นที่ 1 ของแผน Scene / Game Flow Editor · ยังไม่ต่อเข้ากับตัวเกม

| ฟิลด์ | ค่า |
|---|---|
| kind | feature |
| เวอร์ชัน | 0.1.0 |
| อ้างอิง | `docs/design/flow-editor/PLAN.md`, `docs/design/flow-editor/SCHEMA.md` |

## 1. จุดประสงค์
อ่าน ตรวจ และสร้างเอกสารจากไฟล์ออกแบบคดี `nes-case/0.1` (YAML) เพื่อให้ editor แก้คดีเป็นข้อมูล ไม่ต้องแก้โค้ด

## 2–7. ผู้เล่น / loop / กฎ / input / คะแนน / progression
ไม่ใช่โมดูลที่ผู้เล่นเห็น ไม่มีผลต่อการเล่น

## 8. Content / config surface
- `yaml.ts`: ตัวโหลด YAML บาง ๆ บนไลบรารีมาตรฐาน `yaml` (eemeli/yaml) syntax ผิดจะได้ `YamlError` พร้อมเลขบรรทัด และคีย์ซ้ำถือเป็น error
- `validate.ts`: `validateCase(doc)` คืนรายการปัญหา (error / warning) ไม่ throw
- `docs.ts`: `generateCaseMarkdown(doc)` และ `spliceGenerated(md, generated)` เขียนเฉพาะระหว่าง `<!-- generated:case.yaml -->` กับ `<!-- /generated:case.yaml -->`
- `validateCase(doc, world)` และ `generateCaseMarkdown(doc, world)` รับดัชนีของโมดูล `world` เพื่ออ่านตัวละคร ห้อง และสิ่งของที่อ้างด้วย id (`ref` `place` `view` `prop`) ถ้าไม่ส่งมาจะเตือนว่าไม่ได้ตรวจลิงก์
- ข้อมูลคดี 02: `src/modules/event-02/case02.yaml`

## 9–10. UX / Data
ไม่มี UI และไม่มีข้อมูลฝั่งเซิร์ฟเวอร์ [backlog] editor, compile เป็น runtime pack, case-runner

## Changelog

| เวอร์ชัน | การเปลี่ยนแปลง |
|---|---|
| 0.1.1 | schema nes-case/0.2 (ยังรับ 0.1 ได้): ห้องหนึ่งมีหลายฉากได้ แยกตามหน้าจอ ช่วงเวลา (scenes[].time: now / afternoon / yesterday) และชั้น · ฉากมี title screen floor shot enter · จุดกดมี when doneEvidence flag unlessFlag toEvent (ลิงก์ไปอีเวนต์อื่น) และ action แบบ Case 01 · ส่วนใหม่ timeSlots[] dialogues[] goals[] · ฉาก close-up ใช้ภาพตัวละครหรือสิ่งของได้ (nes-case01-flow) |
| 0.1.0 | รุ่นแรก: reader, validator, md generator, case02.yaml (ลิงก์ไปคลัง `world` ด้วย id) · `chapters[]` (ทุกขั้นอยู่ในบทเดียวตามลำดับ) · `scenes[]` ฉากสำรวจห้อง (ภาพ + จุดกด) · จุดกดผูกกับฉาก (scene / step / page) ห้องมีจุดกดหรือภาพไม่ได้ |
