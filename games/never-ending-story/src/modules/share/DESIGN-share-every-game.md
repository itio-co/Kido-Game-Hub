# DESIGN: share every game (`feature:share-every-game`)

## Schema / contract

- Standard payload (`ResultSharePayload` in minigame-core `shareHook.ts`): `module`, `gameLabel`, optional `stars`, `score`, `timeMs`, `difficulty`, `eventTheme`, `customText`, `customImage`, `isLab`, `sessionId`, `setting`.
- A game may opt in to custom text or an image with `registerShareCopy(module, { text, image } | fn)` in the share module. Defaults stay in code: game name, stars, score or time, event theme if any.
- No new storage table. Existing `shares` rows still require a verified run. Games without a run (labs, event practice) share the player's invite link instead.

## Link generation

- Verified-run shares still create `/r/<room>` (and `/s/<code>`) as today. The URL always gains `?invite=<player invite code>` when the player has one, so recipients are invited. Share-code referral (`referred_by_share_code`) is unchanged. Compatible with `cursor/nes-waitlist-invite-only`, which adds `findShareReferrer` on the same codes (`normalizeAnyCode` / `loadShare` are untouched).
- Lab shares never put `#/play/<lab-id>` in the link. Play hash is `#/`. Landing "Play" for a lab module goes home, not into the lab. App already bounces non-God lab deep links; this is the explicit rule.
- Fallback presenter: Web Share API when the user gesture can call it; otherwise the in-app sheet (copy link, QR, LINE `https://social-plugins.line.me/lineit/share?url=`).

## API

- `registerWinShareHandler` + `ShareAction` / `WinResultDialog` auto-button live in minigame-core (no import of share, to avoid a cycle). The share module registers the handler on import.
- `openResultShare(payload)` in the share client builds text, attaches the invite, creates a room when a verified session exists and the game is not a lab, then presents the sheet.

## Gating

- New buttons (event/practice win dialog without an existing `onShare`, and lab result screens) are behind `feature:share-every-game` (FEATURE_ACTIONS: on for God, off for players). Existing piano / typing / typist / stirfry / challenge share buttons stay as they are.
