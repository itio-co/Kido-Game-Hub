# Live Rooms (`rooms`)

| Field | Value |
|---|---|
| Module | `rooms` |
| Version | `0.1.0` |
| Kind | `feature` |
| Spec | GAME-0012 §11–12 |

## Purpose
Shared real-time room infrastructure for NES multiplayer games (starting with `quiz-dash`, reusable by future games such as Crossword Duel).

## Architecture
- **Transport:** Cloudflare Durable Object (`LiveRoomDO`, binding `LIVE_ROOMS`) with WebSocket Hibernation API (`acceptWebSocket`, `webSocketMessage`, `webSocketClose`, `alarm`).
- **Lifecycle:** `lobby` → `question` → `reveal` → `board` → `podium` → `closed`.
- **Authority:** Server owns room state, question start timestamps, answer acceptance (once per participant per question), and score computation. Correct answers are never sent to clients before `reveal`.
- **Limits & hygiene:** Max 30 participants per room in v1; nicknames sanitized (control chars stripped, max 24 chars); reconnect via per-room participant token; idle auto-close after 30 minutes; host-disconnect grace timeout.
- **Authorization (v1):** God-only room creation and host controls (`start`, `next`, `reveal`, `restart`, `close`).

## Changelog
| Version | App | Notes |
|---|---|---|
| 0.1.0 | 0.12.3 | Initial shared live-rooms module (Durable Object + WebSocket Hibernation, state machine, HTTP/WS router, reconnecting client). |
