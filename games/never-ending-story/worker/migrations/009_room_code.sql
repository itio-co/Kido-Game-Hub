-- 0.7.1 Challenge Room: a short public 6-character code mapped onto each share.
ALTER TABLE shares ADD COLUMN room_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS shares_room_code ON shares (room_code);
