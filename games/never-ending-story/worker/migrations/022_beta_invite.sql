-- 0.10.0 Open Beta invites + waiting list (module `invite`). Number 022 sits between the in-flight
-- migrations (021 nes-achievement-admin; 023 nes-player-merge). Applying order does not matter: nothing here
-- references another migration's objects. The Worker also creates all of this on first use (ensureInviteTables).

-- Invite codes. kind 'player' = a player's personal code (one per player, unlimited uses);
-- kind 'special' = made by a God/super god (max uses, expiry, note, optional auto-approve). `code` is stored upper-case.
CREATE TABLE IF NOT EXISTS invite_codes (
  code            TEXT PRIMARY KEY,
  kind            TEXT NOT NULL DEFAULT 'player',
  owner_player_id TEXT,                       -- the inviter (referrer); NULL for a code made from a password session
  max_uses        INTEGER,                    -- NULL = unlimited
  uses            INTEGER NOT NULL DEFAULT 0,
  expires_at      INTEGER,                    -- ms, NULL = never
  revoked_at      INTEGER,
  auto_approve    INTEGER NOT NULL DEFAULT 0, -- 1 = skip the waiting list (special codes only)
  note            TEXT NOT NULL DEFAULT '',
  created_by      TEXT,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS invite_codes_owner ON invite_codes (owner_player_id, kind);

-- The waiting list. One row per prospective player id; no `players` row exists until approval + register.
-- ticket_hash = SHA-256 of the secret the invitee's device keeps to read its own status and to register once approved.
CREATE TABLE IF NOT EXISTS invite_requests (
  id                 TEXT PRIMARY KEY,
  player_id          TEXT NOT NULL UNIQUE,
  nickname           TEXT NOT NULL DEFAULT '',
  code               TEXT NOT NULL,
  referrer_player_id TEXT,
  status             TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  ticket_hash        TEXT NOT NULL,
  ip_hash            TEXT,
  created_at         INTEGER NOT NULL,
  decided_at         INTEGER,
  decided_by         TEXT,
  decision_note      TEXT NOT NULL DEFAULT '',
  registered_at      INTEGER
);
CREATE INDEX IF NOT EXISTS invite_requests_status ON invite_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS invite_requests_referrer ON invite_requests (referrer_player_id, status);

-- Failed-guess and poll throttle (per hashed IP / player id). Old rows are pruned by the Worker.
CREATE TABLE IF NOT EXISTS invite_attempts (
  key  TEXT NOT NULL,
  kind TEXT NOT NULL,
  at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS invite_attempts_key ON invite_attempts (key, kind, at);

-- The referrer on the new player, kept for a future Referrals Program.
ALTER TABLE players ADD COLUMN referred_by_player_id TEXT;
ALTER TABLE players ADD COLUMN referred_by_invite_code TEXT;
ALTER TABLE players ADD COLUMN referred_at INTEGER;
