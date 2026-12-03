-- 0.8.8: a wish can carry up to 6 images. Image 0 stays in god_wishes.shot_* (older readers keep working);
-- images 1..5 are one row each here, so no row passes the 2 MB D1 limit (each image is <= 400 KB decoded).
-- Idempotent; the Worker also creates it on first wish request (src/modules/god/wish.ts). Existing wishes need no backfill.
CREATE TABLE IF NOT EXISTS god_wish_images (
  wish_id    TEXT NOT NULL,
  idx        INTEGER NOT NULL,
  mime       TEXT NOT NULL,
  b64        TEXT NOT NULL,
  bytes      INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wish_id, idx)
);
