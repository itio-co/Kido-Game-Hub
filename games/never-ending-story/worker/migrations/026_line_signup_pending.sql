-- 0.10.2: stash a LINE identity while a new player picks a display name (the OAuth code is already used).
CREATE TABLE IF NOT EXISTS line_signup_pending (
  ticket_hash     TEXT PRIMARY KEY,
  line_subject    TEXT NOT NULL,
  kido_sub        TEXT NOT NULL,
  suggested_name  TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL,
  expires_at      INTEGER NOT NULL
);
