-- Optional LINE profile picture URL on a linked account (nes-leaderboard-redesign).
-- Additive. Apply to prod D1 at release, before or with the Worker. Not re-runnable
-- (ALTER TABLE ADD COLUMN): a second run fails with "duplicate column name" and changes nothing.
-- Number: 025 is reserved for beta_player; 026 = this story. No dependency on 025.
ALTER TABLE player_line_links ADD COLUMN picture_url TEXT;
