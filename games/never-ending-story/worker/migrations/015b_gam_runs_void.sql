-- 0.8.8 gamification: once a run is evidence (a streak day or award points at it) God voids it instead of deleting it.
-- SQLite has no ADD COLUMN IF NOT EXISTS: a second run fails with "duplicate column name" and changes nothing.
-- Run after 015a (voided_audit_id references gam_audit). Fresh installs already have the columns from worker/schema.sql.
-- Boards and player bests skip rows with voided_at set.

ALTER TABLE runs ADD COLUMN voided_at INTEGER;
ALTER TABLE runs ADD COLUMN voided_audit_id INTEGER REFERENCES gam_audit(id);
