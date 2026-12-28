# ศึกตอบไว — Quiz Dash (`quiz-dash`)

| Field | Value |
|---|---|
| Module | `quiz-dash` |
| Version | `0.1.2` |
| Kind | `feature` (`tags.isLab: true`) |
| Spec | GAME-0012 |

## Overview
Timed fast-quiz minigame (2–4 choice and true/false questions) with color + shape answer badges for accessibility.
- **Solo / Practice:** Works offline with seeded shuffling and async challenge sharing via `share`.
- **Live Rooms:** Uses shared `rooms` 0.1.0 (Cloudflare Durable Objects + WebSocket Hibernation). God hosts; players join via 6-char room code, QR, or link.
- **Pass-and-Play:** Local multi-player turn-based play on a single device.
- **Profiles:** 16 fields registered on `profile` 0.1.0 (`quiz-dash-solo`, `quiz-dash-live`, `quiz-dash-family`, `quiz-dash-kids`).
- **Rules:** `quiz-dash:stars` (0–3 by accuracy) and `quiz-dash:tier` registered on `rules` 0.1.0.
- **Deck Editor:** on the Quiz Dash game admin page (`#/games/quiz-dash/decks`, `minigame:configure`). `#/quiz-decks` redirects there. Backed by D1 (`032_quiz_dash_decks.sql`) with JSON import/export, validation, audit log, and starter decks in code. The admin client reads the JSON body `god()` returns.

## Changelog
| Version | App | Notes |
|---|---|---|
| 0.1.2 | 0.13.7 | ลิงก์เข้าร่วมห้องสดและ QR ใช้ลิงก์สั้นกลาง `/never/c/XXXXXX` ที่เปิด `#/play/quiz-dash?room=<code>` · API ใช้ไม่ได้ใช้ลิงก์เดิม · แชร์ผลใช้ลิงก์สั้นผ่านโมดูล share · แก้ตามรีวิว PR #217 (แก้ที่เปลือกแอป ไม่เปลี่ยนโมดูลนี้): เปิดลิงก์เข้าร่วมห้องสด `#/play/quiz-dash?room=` แบบ cold load จะรอการตรวจสิทธิ์ God ครั้งแรกก่อนตัดสิน ไม่เด้งไปมุมฝึกเล่น · ยังเป็นเกม Lab เฉพาะ God · เหตุผล: ผู้รับที่เป็น God ต้องเข้าห้องได้จากลิงก์ · ถ้าการตรวจสิทธิ์ God ครั้งแรกไม่ตอบภายใน 8 วินาที จะใช้พฤติกรรมเดิมของผู้ที่ไม่ใช่ God (กลับมุมฝึกเล่น) แทนการรอไม่รู้จบ และถ้าคำตอบที่มาช้าบอกว่าเป็น God จะเปิดลิงก์นั้นให้เอง ตราบใดที่ผู้รับยังอยู่หน้าเดิม |
| 0.1.2 | 0.13.7 | Registers with minigame-core (`defineMinigame`) and reports each finished round once through `publishResult`, which also records the first clear. A live room that reaches the podium reports once for each participant who played, with their own facts; a host who does not play reports nothing. |
| 0.1.1 | 0.12.13 | Deck editor lives on the Quiz Dash admin page (`#/games/quiz-dash/decks`). The client accepts the God API body (`{ ok, decks, audit, deck }`) that `god()` returns, and a nested `data` wrapper. Narrow screens stack the Thai/English answer fields. |
| 0.1.0 | 0.12.3 | Initial v1 implementation of GAME-0012: Solo, Async Share, Live Rooms, Pass-and-Play, 16-field Profiles, Rules, Starter Decks, and God Deck Editor. |
