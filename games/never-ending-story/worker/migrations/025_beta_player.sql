-- Grant beta_player to everyone already registered as a plain player, so the waiting-list gate
-- (feature:referral-waiting-list) does not lock out people who were already playing.
-- God / super_god rows are left alone. a_god is not stored. The Worker also runs this once
-- (god_meta seed_beta_player_v1 / healBetaPlayers) if the migration is applied late.
UPDATE players
SET role = 'beta_player',
    role_updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000,
    role_updated_by = 'heal:beta_player'
WHERE role = 'player'
  AND token_hash IS NOT NULL;
