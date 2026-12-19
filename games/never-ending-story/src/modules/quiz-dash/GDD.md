# ศึกตอบไว — Quiz Dash (`quiz-dash`)

| Field | Value |
|---|---|
| Module | `quiz-dash` |
| Version | `0.1.0` |
| Kind | `feature` (`tags.isLab: true`) |
| Spec | GAME-0012 |

## Overview
Timed fast-quiz minigame (2–4 choice and true/false questions) with color + shape answer badges for accessibility.
- **Solo / Practice:** Works offline with seeded shuffling and async challenge sharing via `share`.
- **Live Rooms:** Uses shared `rooms` 0.1.0 (Cloudflare Durable Objects + WebSocket Hibernation). God hosts; players join via 6-char room code, QR, or link.
- **Pass-and-Play:** Local multi-player turn-based play on a single device.
- **Profiles:** 16 fields registered on `profile` 0.1.0 (`quiz-dash-solo`, `quiz-dash-live`, `quiz-dash-family`, `quiz-dash-kids`).
- **Rules:** `quiz-dash:stars` (0–3 by accuracy) and `quiz-dash:tier` registered on `rules` 0.1.0.
- **Deck Editor:** God admin page (`#/quiz-decks`) backed by D1 (`032_quiz_dash_decks.sql`) with JSON import/export, validation, audit log, and starter decks in code.

Practice entry: the «ศึกตอบไว» card in `public/data/case-flow.json` (`flow/practice/quiz-dash`, words group) opens `#/play/quiz-dash`, only for roles with `lab:view`; normal players do not see the card. The `tags.isLab` tag alone does not put a card on this list.

## Changelog
| Version | App | Notes |
|---|---|---|
| 0.1.0 | 0.12.3 | Initial v1 implementation of GAME-0012: Solo, Async Share, Live Rooms, Pass-and-Play, 16-field Profiles, Rules, Starter Decks, and God Deck Editor. |
