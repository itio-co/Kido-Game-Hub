-- 0.10.0 admin "merge players" (nes-player-merge). Additive. Apply to prod D1 at release BEFORE deploying the Worker.
-- NOT re-runnable (ALTER TABLE ADD COLUMN): a second run fails with "duplicate column name" and changes nothing. If the Worker
-- already ran its own ensureLineTables (it adds the same columns on first use), skip the two ALTERs and run only the indexes.
-- Number: 021 = nes-achievement-admin (in flight), 022 left free for nes-beta-invite, 023 = this story. They do not depend on each other.
--
-- player_merges.kind 'admin' needs no schema change (no CHECK on kind). actor_player_id / reason record who merged and why.
ALTER TABLE player_merges ADD COLUMN actor_player_id TEXT;
ALTER TABLE player_merges ADD COLUMN reason TEXT;
CREATE INDEX IF NOT EXISTS player_merges_source ON player_merges (source_id);
CREATE INDEX IF NOT EXISTS player_line_pending_player ON player_line_pending (playerId);
CREATE INDEX IF NOT EXISTS player_line_links_kido ON player_line_links (kido_sub);
