-- Wish #16 (nes-make-a-wish-kido-ui): a Slack-like thread per wish. Messages and emoji reactions on the in-game wish detail.
-- The Worker also creates these tables on first use (src/modules/god/wishChat.ts), so applying this file is optional.
CREATE TABLE IF NOT EXISTS god_wish_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  wish_id     TEXT NOT NULL,
  author_key  TEXT NOT NULL,                       -- 'password' | '<role>:<playerId>' (never returned)
  author_name TEXT NOT NULL DEFAULT '',            -- nickname at post time
  author_side TEXT NOT NULL DEFAULT 'author',      -- 'author' (the wish author) | 'god' (a wish moderator)
  body        TEXT NOT NULL,                       -- plain text, up to 1000 characters
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS god_wish_messages_wish ON god_wish_messages (wish_id, id);

CREATE TABLE IF NOT EXISTS god_wish_reactions (
  message_id INTEGER NOT NULL,
  wish_id    TEXT NOT NULL,
  actor_key  TEXT NOT NULL,
  emoji      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, actor_key, emoji)
);
CREATE INDEX IF NOT EXISTS god_wish_reactions_wish ON god_wish_reactions (wish_id);
