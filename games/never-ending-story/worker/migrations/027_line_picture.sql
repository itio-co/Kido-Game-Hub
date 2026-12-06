-- Optional LINE profile picture URL on a linked account (nes-leaderboard-redesign).
-- Additive. Apply to prod D1 at release, before or with the Worker. Not re-runnable
-- (ALTER TABLE ADD COLUMN): a second run fails with "duplicate column name" and changes nothing.
-- Number: 025 = beta_player, 026 = line_signup_pending, 027 = this story (0.11.0). No dependency on 025 or 026.
ALTER TABLE player_line_links ADD COLUMN picture_url TEXT;
