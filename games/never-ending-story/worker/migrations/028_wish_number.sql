-- nes-wish-running-number: every wish gets a short stable running number (#1, #2, ...) in creation order.
-- Additive. `wish_no` is stored, so it never changes when other wishes are deleted or edited.
-- Backfill: existing wishes are numbered 1..N by created_at, then rowid (insertion order breaks ties).
-- `god_wish_seq` holds the highest number ever handed out, so a deleted newest wish never lets its number be reused.
-- The Worker also adds and backfills these on first wish request (src/modules/god/wish.ts).
-- Not re-runnable (ALTER TABLE ADD COLUMN): a second run fails with "duplicate column name" and changes nothing.
-- Number: 028 = this story. No dependency on 025-027.
ALTER TABLE god_wishes ADD COLUMN wish_no INTEGER;
UPDATE god_wishes SET wish_no = (
  SELECT count(*) FROM god_wishes w2
  WHERE w2.created_at < god_wishes.created_at
     OR (w2.created_at = god_wishes.created_at AND w2.rowid <= god_wishes.rowid)
) WHERE wish_no IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS god_wishes_wish_no ON god_wishes (wish_no);
CREATE TABLE IF NOT EXISTS god_wish_seq (
  id      INTEGER PRIMARY KEY CHECK (id = 1),
  last_no INTEGER NOT NULL
);
INSERT INTO god_wish_seq (id, last_no) VALUES (1, (SELECT COALESCE(MAX(wish_no), 0) FROM god_wishes))
  ON CONFLICT(id) DO UPDATE SET last_no = MAX(last_no, excluded.last_no);
