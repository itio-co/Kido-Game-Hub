-- gamification 1.2.0 (0.10.0), part 2: metrics layer + achievement admin. Additive. Apply to prod D1 only at release, AFTER 020_achievements.sql.
-- NOT re-runnable (ALTER TABLE ADD COLUMN), like 014, 015b and 020.
--
-- 1. player_metrics: one number per player and metric (registry: src/modules/gamification/metrics.ts). Features only update
--    these (setMetric / incrementMetric); achievements are conditions on a metric. run_key identifies the current run of the metric
--    (a streak: its first clean day); a new run_key lets every tier be earned again.
-- 2. achievement_defs becomes "metric_key operator threshold" tiers: new columns metric_key, operator, tier (+ created_by / updated_by
--    for the admin audit). The old `kind` column stays (NOT NULL, legacy); new rows write kind = metric_key. Seed rows are migrated:
--    kind 'streak_days' -> metric_key 'streak_in_a_row', tier = rank by threshold within the metric.
-- The admin API (God, achievements:write) refuses to write until these columns exist (503 migration-missing); the game keeps working
-- before this runs (the engine falls back to the 020 columns).

CREATE TABLE IF NOT EXISTS player_metrics (
  player_id   TEXT NOT NULL,
  metric_key  TEXT NOT NULL,
  value       INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0),
  run_key     TEXT NOT NULL DEFAULT '',
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (player_id, metric_key)
);
CREATE INDEX IF NOT EXISTS player_metrics_metric ON player_metrics (metric_key, value DESC);

ALTER TABLE achievement_defs ADD COLUMN metric_key TEXT;
ALTER TABLE achievement_defs ADD COLUMN operator TEXT NOT NULL DEFAULT '>=' CHECK (operator IN ('>='));
ALTER TABLE achievement_defs ADD COLUMN tier INTEGER NOT NULL DEFAULT 1 CHECK (tier >= 1);
ALTER TABLE achievement_defs ADD COLUMN created_by TEXT;   -- actor label, e.g. 'super_god:password' or 'god:1eebd11c'; NULL for seeded rows
ALTER TABLE achievement_defs ADD COLUMN updated_by TEXT;

UPDATE achievement_defs SET metric_key = CASE kind WHEN 'streak_days' THEN 'streak_in_a_row' ELSE kind END;
UPDATE achievement_defs SET tier = (
  SELECT count(*) FROM achievement_defs d
  WHERE d.metric_key = achievement_defs.metric_key
    AND (d.threshold < achievement_defs.threshold OR (d.threshold = achievement_defs.threshold AND d.id <= achievement_defs.id))
);
CREATE UNIQUE INDEX IF NOT EXISTS achievement_defs_metric_tier ON achievement_defs (metric_key, tier);
